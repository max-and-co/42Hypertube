"""fakenet: every upstream the app talks to, served locally.

The QA compose network gives this container the real hostnames as aliases
(archive.org, sepiasearch.org, the trusted PeerTube instances, OMDb, TMDb,
OpenSubtitles, 42 intra, GitHub) and a test CA the app trusts, so the app's
own code paths run unchanged. It also runs the BitTorrent tracker and a
libtorrent seeder for the fixture films.

Control endpoints (Host: fakenet): /__qa/log, /__qa/clear, /__qa/health.
"""
import asyncio
import json
import os
import re
import threading
import time
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlparse

import libtorrent as lt
import uvicorn
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, PlainTextResponse, RedirectResponse, Response, StreamingResponse
from starlette.routing import Route

from catalog import ARCHIVE_DOCS, FIXTURE_ITEMS, PEERTUBE_VIDEOS, omdb_record, tmdb_by_imdb

ITEMS = Path("/fixtures/items")
TORRENTS = Path("/fixtures/torrents")
LOG: list[dict] = []

FT_CLIENT_ID = os.getenv("FT_CLIENT_ID", "")
FT_CLIENT_SECRET = os.getenv("FT_CLIENT_SECRET", "")
GH_CLIENT_ID = os.getenv("GITHUB_CLIENT_ID", "")
GH_CLIENT_SECRET = os.getenv("GITHUB_CLIENT_SECRET", "")
OMDB_KEY = os.getenv("OMDB_API_KEY", "")
TMDB_KEY = os.getenv("TMDB_API_KEY", "")
OPENSUB_KEY = os.getenv("OPENSUBTITLES_API_KEY", "")

FT_USER = {"id": 424242, "login": "qa_ft_user", "email": "qa.ft.user@student.42.fr",
           "first_name": "Ada", "last_name": "Fortytwo"}
GH_USER = {"id": 777001, "login": "qa-gh-user", "name": "Grace Hub"}
GH_EMAILS = [{"email": "qa.gh.user@example.com", "verified": True, "primary": True}]
CODES: dict[str, str] = {}  # code -> provider


def j(data, status=200):
    return JSONResponse(data, status_code=status)


# ── archive.org ───────────────────────────────────────────────────────────────

def _range_ok(value: str, lo: str, hi: str) -> bool:
    return lo <= value <= hi


def archive_matches(doc: dict, q: str) -> bool:
    if "mediatype:(movies)" in q and doc.get("mediatype") != "movies":
        return False
    m = re.search(r"collection:\(([^)]*)\)", q)
    if m and not set(c.strip() for c in m.group(1).split(" OR ")) & set(doc.get("collection") or []):
        return False
    m = re.search(r"licenseurl:\*([a-z]+)\*", q)
    if m and m.group(1) not in (doc.get("licenseurl") or "").lower():
        return False
    for lo, hi in re.findall(r"year:\[(\d+) TO (\d+)\]", q):
        if not doc.get("year") or not int(lo) <= int(doc["year"]) <= int(hi):
            return False
    m = re.search(r"publicdate:\[(\S+) TO (\S+)\]", q)
    if m and not _range_ok(doc.get("publicdate", "")[:10], m.group(1), m.group(2)):
        return False
    m = re.search(r'\("((?:[^"\\]|\\.)*)" OR title:', q)
    if m:
        phrase = m.group(1).replace('\\"', '"').lower()
        blob = " ".join([doc.get("title", ""), doc.get("description", ""), doc.get("creator", "")]).lower()
        if phrase not in blob:
            return False
    m = re.search(r"-title:\(([^)]*)\)", q)
    if m and any(w.strip().lower() in doc["title"].lower() for w in m.group(1).split(" OR ")):
        return False
    m = re.search(r'subject:"((?:[^"\\]|\\.)*)"', q)
    if m:
        want = re.sub(r"[^a-z0-9]+", " ", m.group(1).lower()).strip()
        subjects = [re.sub(r"[^a-z0-9]+", " ", s.lower()).strip() for s in doc.get("subject") or []]
        if not any(want in s for s in subjects):
            return False
    return True


def _sort_value(doc: dict, field: str):
    if field == "titleSorter":
        return doc["title"].lower()
    if field == "year":
        return int(doc.get("year") or 0)
    if field == "downloads":
        return int(doc.get("downloads") or 0)
    return doc.get(field) or ""


async def advancedsearch(request: Request):
    params = parse_qsl(request.url.query, keep_blank_values=True)
    q = next((v for k, v in params if k == "q"), "")
    rows = int(next((v for k, v in params if k == "rows"), "50"))
    page = int(next((v for k, v in params if k == "page"), "1"))
    sorts = [v for k, v in params if k == "sort[]"]
    docs = [d for d in ARCHIVE_DOCS if archive_matches(d, q)]
    for clause in reversed(sorts):  # stable sort: last key first
        field, _, direction = clause.partition(" ")
        docs.sort(key=lambda d: _sort_value(d, field), reverse=direction == "desc")
    start = (page - 1) * rows
    public = [{k: v for k, v in d.items() if k != "fixture"} for d in docs[start:start + rows]]
    return j({"responseHeader": {"status": 0}, "response": {"numFound": len(docs), "start": start, "docs": public}})


async def archive_metadata(request: Request):
    ident = request.path_params["ident"]
    doc = next((d for d in ARCHIVE_DOCS if d["identifier"] == ident), None)
    if doc is None:
        return j({})
    files = [{"name": f"{ident}.thumbs/{ident}_000001.jpg"}]
    if doc.get("fixture"):
        files = [{"name": p.name} for p in sorted((ITEMS / ident).iterdir())] + [{"name": f"{ident}_archive.torrent"}]
    metadata = {k: v for k, v in doc.items() if k not in ("downloads", "fixture")}
    return j({"metadata": metadata, "files": files, "is_dark": False})


def _serve_file(request: Request, path: Path, media_type: str):
    size = path.stat().st_size
    header = request.headers.get("range")
    start, end, status = 0, size - 1, 200
    if header and header.startswith("bytes="):
        a, _, b = header[6:].partition("-")
        start = int(a) if a else size - int(b)
        end = int(b) if (a and b) else size - 1
        status = 206
    with path.open("rb") as f:
        f.seek(start)
        body = f.read(end - start + 1)
    headers = {"Accept-Ranges": "bytes"}
    if status == 206:
        headers["Content-Range"] = f"bytes {start}-{end}/{size}"
    return Response(body, status_code=status, media_type=media_type, headers=headers)


async def archive_download(request: Request):
    ident, rest = request.path_params["ident"], request.path_params["rest"]
    if rest == f"{ident}_archive.torrent" and (TORRENTS / rest).is_file():
        return Response((TORRENTS / rest).read_bytes(), media_type="application/x-bittorrent")
    target = (ITEMS / ident / rest).resolve()
    if ITEMS.resolve() not in target.parents or not target.is_file():
        return PlainTextResponse("not found", status_code=404)
    return _serve_file(request, target, "application/octet-stream")


async def archive_img(request: Request):
    return Response(b"\xff\xd8\xff\xe0" + b"0" * 64, media_type="image/jpeg")


# ── PeerTube / SepiaSearch ────────────────────────────────────────────────────

async def sepiasearch(request: Request):
    params = parse_qsl(request.url.query, keep_blank_values=True)
    get = lambda k, d=None: next((v for kk, v in params if kk == k), d)  # noqa: E731
    licences = {int(v) for k, v in params if k == "licenceOneOf"}
    categories = {int(v) for k, v in params if k == "categoryOneOf"}
    host, search = get("host"), (get("search") or "").lower()
    duration_min = int(get("durationMin") or 0)
    start_date, end_date = get("originallyPublishedStartDate"), get("originallyPublishedEndDate")
    videos = []
    for v in PEERTUBE_VIDEOS:
        if host and v["account"]["host"] != host:
            continue
        if licences and v["licence"]["id"] not in licences:
            continue
        if categories and v["category"]["id"] not in categories:
            continue
        if v["duration"] < duration_min:
            continue
        if search and search not in (v["name"] + " " + v["description"]).lower():
            continue
        published = v["originallyPublishedAt"] or v["publishedAt"]
        if start_date and published < start_date:
            continue
        if end_date and published > end_date:
            continue
        videos.append(v)
    sort = get("sort", "-views")
    key = {"name": lambda v: v["name"].lower(), "publishedAt": lambda v: v["publishedAt"], "views": lambda v: v["views"]}[sort.lstrip("-")]
    videos.sort(key=key, reverse=sort.startswith("-"))
    start, count = int(get("start") or 0), int(get("count") or 10)
    return j({"total": len(videos), "data": videos[start:start + count]})


async def peertube_video(request: Request):
    host = request.headers.get("host", "").split(":")[0]
    uuid = request.path_params["uuid"]
    video = next((v for v in PEERTUBE_VIDEOS if v["uuid"] == uuid and v["account"]["host"] == host), None)
    if video is None:
        return j({"error": "not found"}, 404)
    return j({**video, "files": [], "streamingPlaylists": []})


async def peertube_captions(request: Request):
    return j({"total": 0, "data": []})


# ── OMDb / TMDb / OpenSubtitles ───────────────────────────────────────────────

async def omdb(request: Request):
    if request.query_params.get("apikey") != OMDB_KEY:
        return j({"Response": "False", "Error": "Invalid API key!"}, 401)
    title, imdb_id = request.query_params.get("t"), request.query_params.get("i")
    record = None
    if title:
        record = omdb_record(title)
        year = request.query_params.get("y")
        if record and year and record["Year"] != year:
            record = None
    elif imdb_id:
        found = tmdb_by_imdb(imdb_id)
        record = found["record"] if found else None
    return j(record or {"Response": "False", "Error": "Movie not found!"})


async def tmdb(request: Request):
    if request.query_params.get("api_key") != TMDB_KEY:
        return j({"status_message": "Invalid API key"}, 401)
    path = request.path_params["rest"]
    if path == "search/movie":
        return j({"results": []})  # only exact imdb-id finds are used here
    m = re.fullmatch(r"find/(tt\d+)", path)
    if m:
        found = tmdb_by_imdb(m.group(1))
        return j({"movie_results": [{"id": found["id"], "title": found["title"]}] if found else []})
    m = re.fullmatch(r"movie/(\d+)(/credits)?", path)
    if m:
        n = int(m.group(1)) - 700000
        found = tmdb_by_imdb(f"tt{9000000 + n:07d}")
        if not found:
            return j({"status_message": "not found"}, 404)
        title = found["title"]
        if m.group(2):
            return j({"crew": [{"job": "Director", "name": f"Director {title.split()[0]}"},
                               {"job": "Producer", "name": f"Producer {title.split()[0]}"}],
                      "cast": [{"name": f"Actor {title.split()[-1]}"}, {"name": "Actress One"}, {"name": "Supporting Two"}]})
        return j({"id": found["id"], "title": title, "overview": f"Summary of {title}.", "runtime": 72,
                  "genres": [{"name": "Drama"}], "poster_path": f"/{n}.jpg", "vote_average": 7.0, "original_language": "en"})
    return j({"status_message": "not found"}, 404)


async def opensubtitles(request: Request):
    if request.headers.get("api-key") != OPENSUB_KEY:
        return j({"message": "bad key"}, 401)
    rest = request.path_params["rest"]
    if rest == "subtitles" and request.method == "GET":
        languages = (request.query_params.get("languages") or "").split(",")
        data = [{"attributes": {"language": lang, "files": [{"file_id": 100 + i}]}} for i, lang in enumerate(["en", "fr", "es"]) if lang in languages]
        return j({"data": data})
    if rest == "download" and request.method == "POST":
        body = await request.json()
        return j({"link": f"https://api.opensubtitles.com/dl/{int(body['file_id'])}.srt"})
    return j({"message": "not found"}, 404)


async def opensubtitles_dl(request: Request):
    """Temporary download link: no API key, like the real one."""
    m = re.fullmatch(r"(10[0-2])\.srt", request.path_params["rest"])
    if not m:
        return j({"message": "not found"}, 404)
    lang = ["en", "fr", "es"][int(m.group(1)) - 100]
    text = {"en": "Converted reel, English.", "fr": "Bobine convertie, français.", "es": "Bobina convertida, español."}[lang]
    return PlainTextResponse(f"1\n00:00:01,000 --> 00:00:05,000\n{text}\n")


# ── OAuth providers ───────────────────────────────────────────────────────────

def _authorize(request: Request, provider: str, client_id: str):
    params = request.query_params
    if params.get("client_id") != client_id or not params.get("redirect_uri") or not params.get("state"):
        return PlainTextResponse("bad authorize request", status_code=400)
    code = f"{provider}-code-{len(CODES) + 1}"
    CODES[code] = provider
    target = f"{params['redirect_uri']}?{urlencode({'code': code, 'state': params['state']})}"
    # A real consent page: the browser follows the redirect.
    return RedirectResponse(target, status_code=302)


async def ft_authorize(request: Request):
    return _authorize(request, "ft", FT_CLIENT_ID)


async def ft_token(request: Request):
    form = await request.form()
    if (form.get("client_id"), form.get("client_secret"), form.get("grant_type")) != (FT_CLIENT_ID, FT_CLIENT_SECRET, "authorization_code"):
        return j({"error": "invalid_client"}, 401)
    if CODES.pop(str(form.get("code")), None) != "ft":
        return j({"error": "invalid_grant"}, 400)
    return j({"access_token": "ft-access-token", "token_type": "bearer"})


async def ft_me(request: Request):
    if request.headers.get("authorization") != "Bearer ft-access-token":
        return j({"error": "unauthorized"}, 401)
    return j(FT_USER)


async def gh_authorize(request: Request):
    return _authorize(request, "gh", GH_CLIENT_ID)


async def gh_token(request: Request):
    form = await request.form()
    if (form.get("client_id"), form.get("client_secret")) != (GH_CLIENT_ID, GH_CLIENT_SECRET):
        return j({"error": "incorrect_client_credentials"})
    if CODES.pop(str(form.get("code")), None) != "gh":
        return j({"error": "bad_verification_code"})
    return j({"access_token": "gh-access-token", "token_type": "bearer"})


async def gh_api(request: Request):
    if request.headers.get("authorization") != "Bearer gh-access-token":
        return j({"message": "Bad credentials"}, 401)
    return j(GH_EMAILS if request.url.path == "/user/emails" else GH_USER)


# ── Tracker (BEP 3, compact peers) ────────────────────────────────────────────
PEERS: dict[bytes, dict[tuple[str, int], float]] = {}


async def announce(request: Request):
    raw = dict(parse_qsl(request.url.query.encode("latin-1").decode("latin-1"), encoding="latin-1"))
    info_hash = raw.get("info_hash", "").encode("latin-1")
    port = int(raw.get("port", "0"))
    ip = request.client.host
    swarm = PEERS.setdefault(info_hash, {})
    if raw.get("event") == "stopped":
        swarm.pop((ip, port), None)
    else:
        swarm[(ip, port)] = time.time()
    peers = b"".join(bytes(map(int, h.split("."))) + p.to_bytes(2, "big") for (h, p) in swarm if (h, p) != (ip, port))
    return Response(lt.bencode({"interval": 10, "peers": peers}), media_type="text/plain")


# ── Dispatch by Host ──────────────────────────────────────────────────────────

ROUTES = {
    "archive.org": [Route("/advancedsearch.php", advancedsearch), Route("/metadata/{ident}", archive_metadata),
                    Route("/download/{ident}/{rest:path}", archive_download), Route("/services/img/{ident}", archive_img)],
    "sepiasearch.org": [Route("/api/v1/search/videos", sepiasearch)],
    "peertube": [Route("/api/v1/videos/{uuid}/captions", peertube_captions), Route("/api/v1/videos/{uuid}", peertube_video)],
    "www.omdbapi.com": [Route("/", omdb)],
    "api.themoviedb.org": [Route("/3/{rest:path}", tmdb)],
    "api.opensubtitles.com": [Route("/api/v1/{rest:path}", opensubtitles, methods=["GET", "POST"]),
                              Route("/dl/{rest:path}", opensubtitles_dl)],
    "api.intra.42.fr": [Route("/oauth/authorize", ft_authorize), Route("/oauth/token", ft_token, methods=["POST"]),
                        Route("/v2/me", ft_me)],
    "github.com": [Route("/login/oauth/authorize", gh_authorize), Route("/login/oauth/access_token", gh_token, methods=["POST"])],
    "api.github.com": [Route("/user", gh_api), Route("/user/emails", gh_api)],
    "tracker": [Route("/announce", announce)],
}


PEERTUBE_HOSTS = {v["account"]["host"] for v in PEERTUBE_VIDEOS}
APPS = {host: Starlette(routes=routes) for host, routes in ROUTES.items()}


async def control(request: Request):
    if request.url.path == "/__qa/log":
        return j(LOG)
    if request.url.path == "/__qa/clear":
        LOG.clear()
        return j({"ok": True})
    if request.url.path == "/__qa/health":
        # Healthy only once the seeder is in the tracker's swarm for every
        # fixture: the app must find a peer on its very first announce.
        announced = all(PEERS.get(h) for h in SEEDER.info_hashes)
        return j({"ok": announced, "seeding": SEEDER.status()}, 200 if announced else 503)
    return j({"error": "unknown"}, 404)


async def app(scope, receive, send):
    if scope["type"] != "http":
        return
    headers = dict(scope["headers"])
    host = headers.get(b"host", b"").decode().split(":")[0].lower()
    path = scope["path"]
    if path.startswith("/__qa/"):
        response = await control(Request(scope, receive))
        return await response(scope, receive, send)
    LOG.append({"host": host, "method": scope["method"], "path": path,
                "query": scope.get("query_string", b"").decode("latin-1"), "at": time.time()})
    target = APPS.get(host) or (APPS["peertube"] if host in PEERTUBE_HOSTS else None)
    if target is None:
        return await PlainTextResponse(f"fakenet: unknown host {host}", status_code=421)(scope, receive, send)
    await target(scope, receive, send)


# ── Seeder ────────────────────────────────────────────────────────────────────

class Seeder:
    def __init__(self) -> None:
        self.session = None
        self.handles = {}
        self.info_hashes: list[bytes] = []

    def start(self) -> None:
        settings = {
            "listen_interfaces": "0.0.0.0:6881",
            "enable_dht": False, "enable_lsd": False, "enable_upnp": False, "enable_natpmp": False,
            "alert_mask": 0,
        }
        self.session = lt.session(settings)
        for ident, spec in FIXTURE_ITEMS.items():
            params = lt.add_torrent_params()
            params.ti = lt.torrent_info(str(TORRENTS / f"{ident}_archive.torrent"))
            self.info_hashes.append(bytes.fromhex(str(params.ti.info_hashes().v1)))
            params.save_path = str(ITEMS.parent / "items")
            params.flags |= lt.torrent_flags.seed_mode
            handle = self.session.add_torrent(params)
            if spec["rate"]:
                handle.set_upload_limit(spec["rate"])
            self.handles[ident] = handle

    def status(self) -> dict:
        out = {}
        for ident, h in self.handles.items():
            st = h.status()
            out[ident] = {"state": str(st.state), "peers": st.num_peers, "uploaded": st.total_upload,
                          "peer_ips": [f"{p.ip[0]}:{p.ip[1]}" for p in h.get_peer_info()]}
        return out


SEEDER = Seeder()


async def main() -> None:
    SEEDER.start()
    servers = [
        uvicorn.Server(uvicorn.Config(app, host="0.0.0.0", port=80, log_level="warning", access_log=False)),
        uvicorn.Server(uvicorn.Config(app, host="0.0.0.0", port=443, log_level="warning", access_log=False,
                                      ssl_certfile="/certs/fakenet.crt", ssl_keyfile="/certs/fakenet.key")),
    ]
    await asyncio.gather(*(s.serve() for s in servers))


if __name__ == "__main__":
    asyncio.run(main())

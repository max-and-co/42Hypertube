"""General instructions (II), legality of sources (I) and repository hygiene."""
import re

import httpx

from conftest import BASE_URL, OUT, REPO

FORBIDDEN_STREAM_LIBS = ["webtorrent", "peerflix", "pulsar", "torrent-stream", "torrentstream", "stream-torrent",
                         "magnet-stream", "torrent-to-stream", "parse-torrent-stream", "videostream"]

# The only video sources this project may use (subject I: royalty-free or
# legally distributable). archive.org is named by the subject; the PeerTube
# instances are public-domain film archives (videos.domainepublic.net, fedi.video).
LEGAL_VIDEO_SOURCES = {"archive.org", "sepiasearch.org", "videos.domainepublic.net", "fedi.video",
                       "legittorrents.info", "www.legittorrents.info", "publicdomaintorrents.info"}
# Metadata / identity / mail services: carry no video.
NON_VIDEO_SERVICES = {"www.omdbapi.com", "api.themoviedb.org", "api.opensubtitles.com", "api.intra.42.fr",
                      "github.com", "api.github.com", "tracker"}


def tracked_files() -> list[str]:
    # `git ls-files`, written by run.sh on the host (the worktree's git
    # directory lives outside the mounted repository).
    return [line for line in (OUT / "git-ls-files.txt").read_text().splitlines() if line]


def test_GEN_1_GEN_3_SUB_1_stack_is_served_by_one_web_server():
    home = httpx.get(f"{BASE_URL}/login", timeout=30)
    assert home.status_code == 200 and "text/html" in home.headers["content-type"]
    assert home.headers.get("server") == "nginx"
    for path in ("/api/torrent/health", "/api/users/health"):
        r = httpx.get(f"{BASE_URL}{path}", timeout=30)
        assert r.status_code == 200 and r.json()["status"] == "ok"


def test_SUB_1_every_app_service_is_built_from_the_repository():
    compose = (REPO / "docker-compose.yml").read_text()
    for service in ("frontend", "user-service", "torrent-service"):
        assert f"build: ./{service}" in compose
        assert (REPO / service / "Dockerfile").is_file()
        assert f"{service}/Dockerfile" in tracked_files()


def test_GEN_2_ELIM_3_no_library_that_turns_a_torrent_into_a_stream():
    manifests = ["frontend/package.json", "frontend/package-lock.json", "user-service/requirements.txt",
                 "torrent-service/requirements.txt"]
    for manifest in manifests:
        text = (REPO / manifest).read_text().lower()
        for lib in FORBIDDEN_STREAM_LIBS:
            assert not re.search(rf'["/\s]{re.escape(lib)}["@=<>\s/]', text), f"{lib} in {manifest}"
    for path in tracked_files():
        # A tracked file deleted but not committed yet is still listed by git: nothing to scan.
        if path.endswith((".py", ".ts", ".tsx", ".js")) and not path.startswith("tests/") and (REPO / path).is_file():
            source = (REPO / path).read_text(errors="ignore").lower()
            for lib in ("webtorrent", "peerflix", "pulsar"):
                assert not re.search(rf"(import|require|from)\s*\(?\s*['\"]?{lib}", source), f"{lib} imported in {path}"
    # The BitTorrent client is libtorrent (a protocol library, not a streamer).
    assert "libtorrent" in (REPO / "torrent-service/requirements.txt").read_text()


def test_INTRO_5_INTRO_6_INTRO_7_INTRO_10_LIB_6_configured_sources_are_on_the_legal_allowlist():
    config = (REPO / "torrent-service/config.py").read_text()
    hosts = set(re.findall(r"https?://([a-z0-9.-]+)", config))
    trusted = re.search(r'"PEERTUBE_TRUSTED_HOSTS", "([^"]+)"', config).group(1).split(",")
    hosts |= set(trusted)
    hosts -= {"bt1.archive.org", "bt2.archive.org"}  # archive.org's own trackers
    unknown = {h for h in hosts if h not in LEGAL_VIDEO_SOURCES | NON_VIDEO_SERVICES}
    assert not unknown, f"sources not on the legal allowlist: {unknown}"
    for env in ("tests/.env.test", ".env.example"):
        line = next(l for l in (REPO / env).read_text().splitlines() if l.startswith("PEERTUBE_TRUSTED_HOSTS="))
        assert set(line.split("=", 1)[1].split(",")) <= LEGAL_VIDEO_SOURCES, env
    # archive.org is restricted to the public-domain feature films.
    assert 'ARCHIVE_COLLECTIONS = ("feature_films",)' in config
    assert 'ARCHIVE_LICENCE_MARKER = "publicdomain"' in config


def test_GEN_16_GEN_17_env_file_is_local_and_ignored_by_git():
    ignored = [l.strip() for l in (REPO / ".gitignore").read_text().splitlines()]
    assert ".env" in ignored
    tracked = tracked_files()
    env_files = [p for p in tracked if re.search(r"(^|/)\.env($|\.)", p)]
    assert set(env_files) <= {".env.example", "tests/.env.test"}, env_files
    # The services read their credentials from the environment (.env), not from code.
    compose = (REPO / "docker-compose.yml").read_text()
    assert compose.count("- .env") >= 3


SECRET_PATTERNS = {
    "private key": r"-----BEGIN [A-Z ]*PRIVATE KEY-----",
    "AWS key": r"AKIA[0-9A-Z]{16}",
    "GitHub token": r"gh[pousr]_[A-Za-z0-9]{30,}",
    "42 app secret": r"s-s4t2(ud|af)-[a-f0-9]{40,}",
    "Slack token": r"xox[baprs]-[A-Za-z0-9-]{10,}",
    "Google key": r"AIza[0-9A-Za-z_-]{35}",
    "SendGrid key": r"SG\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}",
    "JWT": r"eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}",
}
PLACEHOLDER = re.compile(r"^(|your_[a-z0-9_]+|.*placeholder.*|.*change_me.*|qa[-_].*dummy.*|qa-[a-z0-9-]+|hypertube(_qa)?|"
                         r"https?://\S+|\S+@\S+|[0-9]+|true|false|/\S*|[a-z0-9.,:/_-]*)$", re.IGNORECASE)


def test_GEN_18_no_credentials_are_tracked_in_git():
    for path in tracked_files():
        file = REPO / path
        if not file.is_file() or file.suffix in {".pdf", ".png", ".jpg", ".ico", ".woff", ".woff2"}:
            continue
        text = file.read_text(errors="ignore")
        for name, pattern in SECRET_PATTERNS.items():
            assert not re.search(pattern, text), f"{name} in {path}"
    # Env templates only hold placeholders.
    for path in (".env.example", "tests/.env.test"):
        for line in (REPO / path).read_text().splitlines():
            if "=" in line and not line.startswith("#"):
                key, value = line.split("=", 1)
                if re.search(r"SECRET|PASSWORD|KEY|TOKEN", key):
                    assert PLACEHOLDER.match(value) or "dummy" in value.lower(), f"{path}: {key} looks like a real value"


def test_LIB_5_INTRO_8_archive_query_is_restricted_to_public_domain_videos(user):
    """Closest automated check for 'sources exclusively provide video content'
    and 'no copyrighted material': the fake index also holds a Blu-ray rip, a
    2014 'public domain' claim, an audio item, an untrusted PeerTube host and an
    all-rights-reserved video. None may come back, whatever the query."""
    forbidden = {"bluray-rip-2016", "fake-pd-2014", "harbor-podcast"}
    seen = set()
    for params in ({}, {"q": "harbor"}, {"sort_by": "year", "sort_dir": "desc"}, {"q": "harbor", "sort_by": "title", "sort_dir": "desc"}):
        results = user.http.get("/api/movies/discover", params={"limit": 50, **params}).json()["results"]
        seen |= {m["id"] for m in results}
        for movie in results:
            assert movie["id"] not in forbidden
            if movie["source"] == "peertube":
                host = movie["id"].split(":", 1)[0]
                assert host in LEGAL_VIDEO_SOURCES
                assert "All Rights Reserved" not in movie["title"]
    assert "aurora-harbor-1931" in seen
    r = user.http.post("/api/movies/external/ingest", json={"source": "archive", "external_id": "bluray-rip-2016"})
    assert r.json()["ok"] is False
    r = user.http.post("/api/torrent/sessions", json={"source": "peertube", "external_id": "pony.tube:44444444-dddd-4ddd-8ddd-000000000001"})
    assert r.status_code == 422


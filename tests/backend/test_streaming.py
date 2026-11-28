"""I / III.3 video: BitTorrent download on the server, streaming while it
downloads, background work, files kept, monthly purge, subtitles, mkv."""
import json
import time
from datetime import datetime, timedelta, timezone

import httpx

from conftest import MEDIA, db_one, fixture_bytes, open_session, register, seeder, wait_session

FILM = "qa-stream-api"
VIDEO = f"{FILM}.webm"


def test_INTRO_2_INTRO_4_INTRO_11_INTRO_12_INTRO_13_VID_13_VID_14_stream_starts_before_download_completes():
    viewer = register("viewer").login()
    session = open_session(viewer.http, FILM)
    assert session["status"] in ("queued", "preparing")  # nothing downloaded before opening

    ready = wait_session(viewer.http, session["session_id"], lambda s: s["status"] in ("ready", "complete"))
    assert ready["status"] == "ready", "the film must be playable before its download ends"
    assert ready["progress"] < 0.9 and ready["stream_url"] == f"/api/stream/{session['session_id']}"

    original = fixture_bytes(FILM, VIDEO)
    first = viewer.http.get(ready["stream_url"], headers={"Range": "bytes=0-262143"})
    assert first.status_code == 206
    assert first.headers["content-range"] == f"bytes 0-262143/{len(original)}"
    assert first.headers["content-type"] == "video/webm"
    assert first.content == original[:262144]
    still = viewer.http.get(f"/api/torrent/sessions/{session['session_id']}").json()
    assert still["status"] == "ready" and still["progress"] < 1.0, "bytes were served while still downloading"

    # The bytes came from a BitTorrent peer (the local seeder), not a plain HTTP copy.
    assert seeder()[FILM]["uploaded"] >= 0.8 * ready["progress"] * len(original)


def test_VID_15_BONUS_1_download_runs_in_the_background_without_blocking():
    viewer = register("busy").login()
    session = open_session(viewer.http, "qa-busy-reel")  # throttled film, ~30 s download
    started = time.time()
    latencies = []
    while time.time() - started < 6:
        t = time.time()
        assert viewer.http.get("/api/torrent/health").status_code == 200
        assert viewer.http.get(f"/api/torrent/sessions/{session['session_id']}").status_code == 200
        assert viewer.http.get("/api/movies/discover", params={"q": "harbor"}).status_code == 200
        latencies.append(time.time() - t)
    assert max(latencies) < 2.0, latencies
    state = viewer.http.get(f"/api/torrent/sessions/{session['session_id']}").json()
    assert state["status"] in ("buffering", "ready") and state["progress"] < 1.0


def test_VID_16_complete_download_is_kept_on_the_server():
    viewer = register("keeper").login()
    session = open_session(viewer.http, FILM)
    done = wait_session(viewer.http, session["session_id"], lambda s: s["status"] == "complete", timeout=180)
    assert done["progress"] == 1.0
    folder = MEDIA / f"archive-{FILM}"
    marker = json.loads((folder / ".complete.json").read_text())
    kept = folder / marker["video"]
    assert kept.read_bytes() == fixture_bytes(FILM, VIDEO)
    movie_id = done["movie_id"]
    status, path = db_one("SELECT stream_status, video_path FROM movies WHERE id = %s", movie_id)
    assert status == "ready" and path.endswith(VIDEO)
    # Played again: served from disk at once, full range support.
    again = viewer.http.post("/api/torrent/sessions", json={"source": "archive", "external_id": FILM}).json()
    assert again["status"] == "complete"
    tail = viewer.http.get(again["stream_url"], headers={"Range": "bytes=-1000"})
    assert tail.status_code == 206 and tail.content == kept.read_bytes()[-1000:]


def test_VID_16_VID_17_files_unwatched_for_a_month_are_erased_others_kept():
    viewer = register("purge").login()
    sessions = {ident: open_session(viewer.http, ident) for ident in ("qa-keep-reel", "qa-purge-reel")}
    for ident, session in sessions.items():
        wait_session(viewer.http, session["session_id"], lambda s: s["status"] == "complete", timeout=120)
        assert (MEDIA / f"archive-{ident}/.complete.json").is_file()

    now = datetime.now(timezone.utc)
    # Inject time: one film last watched 31 days ago, the other 29 days ago.
    for ident, age in (("qa-purge-reel", 31), ("qa-keep-reel", 29)):
        db_one("UPDATE movies SET last_watched_at = %s, last_accessed_at = %s WHERE external_id = %s RETURNING id",
               now - timedelta(days=age), now - timedelta(days=age), ident)

    deadline = time.time() + 40  # the cleanup runs every 5 s in the QA stack
    while time.time() < deadline and (MEDIA / "archive-qa-purge-reel").exists():
        time.sleep(1)
    assert not (MEDIA / "archive-qa-purge-reel").exists()
    assert db_one("SELECT stream_status, video_path FROM movies WHERE external_id = 'qa-purge-reel'") == ("not_started", None)
    assert (MEDIA / "archive-qa-keep-reel/.complete.json").is_file()
    assert db_one("SELECT video_path FROM movies WHERE external_id = 'qa-keep-reel'")[0] is not None

    # Opening the erased film downloads it again.
    fresh = viewer.http.post("/api/torrent/sessions", json={"source": "archive", "external_id": "qa-purge-reel"}).json()
    assert fresh["session_id"] != sessions["qa-purge-reel"]["session_id"]
    wait_session(viewer.http, fresh["session_id"], lambda s: s["status"] == "complete", timeout=120)
    assert (MEDIA / "archive-qa-purge-reel/.complete.json").is_file()


def tracks(state):
    return {t["language"] for t in state["subtitle_tracks"]}


def test_VID_18_VID_19_english_subtitles_and_preferred_language_per_user():
    english = register("suben", language="en").login()
    s_en = open_session(english.http, "qa-subs-reel")
    done_en = wait_session(english.http, s_en["session_id"], lambda s: s["status"] == "complete", timeout=180)
    assert "en" in tracks(done_en)
    assert done_en["default_subtitle_language"] is None  # film is in English: subtitles off by default

    # The English file shipped in the torrent, converted to WebVTT for the player.
    english_files = [english.http.get(t["url"]) for t in done_en["subtitle_tracks"] if t["language"] == "en"]
    vtt = next(r for r in english_files if "This line is in English." in r.text)
    assert vtt.status_code == 200 and vtt.headers["content-type"].startswith("text/vtt")
    assert vtt.text.startswith("WEBVTT") and "00:00:01.000 --> 00:00:08.000" in vtt.text

    # Another viewer of the same film, who prefers French, gets French
    # subtitles selectable and selected, even though the film was opened first
    # by someone else.
    french = register("subfr", language="fr").login()
    s_fr = open_session(french.http, "qa-subs-reel")
    state = wait_session(french.http, s_fr["session_id"], lambda s: "fr" in tracks(s) and s["status"] == "complete", timeout=60)
    assert {"en", "fr"} <= tracks(state)
    assert state["default_subtitle_language"] == "fr"
    french_track = next(t for t in state["subtitle_tracks"] if t["language"] == "fr")
    assert "Cette ligne est en français." in french.http.get(french_track["url"]).text
    # And the English viewer's view is unchanged.
    assert english.http.get(f"/api/torrent/sessions/{s_en['session_id']}").json()["default_subtitle_language"] is None


def test_VID_20_VID_21_mkv_is_converted_on_the_fly_to_a_browser_format():
    viewer = register("mkv").login()
    session = open_session(viewer.http, "qa-mkv-reel")
    ready = wait_session(viewer.http, session["session_id"], lambda s: s["status"] in ("ready", "complete"), timeout=120)
    assert ready["mode"] == "live"
    head = b""
    with viewer.http.stream("GET", ready["stream_url"]) as response:
        assert response.status_code == 200 and response.headers["content-type"] == "video/mp4"
        for chunk in response.iter_bytes():
            head += chunk
            if len(head) > 64 * 1024:
                break
    assert head[4:8] == b"ftyp", "browser-playable MP4, not the Matroska source"
    assert not head.startswith(b"\x1a\x45\xdf\xa3")
    assert b"avc1" in head and b"mp4a" in head  # H.264 video + AAC audio
    assert ready["status"] == "ready" and ready["progress"] < 1.0, "converted while still downloading"

    # Read front to back, it cannot be seeked (Chrome snaps every jump to 0:00).
    # For a jump, the player asks for what has arrived as a seekable file.
    jump = viewer.http.get(ready["stream_url"] + "?seekable=1", headers={"Range": "bytes=0-"})
    assert jump.status_code == 206 and jump.headers["accept-ranges"] == "bytes"
    total = int(jump.headers["content-range"].rsplit("/", 1)[1])
    assert jump.headers["content-range"] == f"bytes 0-{total - 1}/{total}" and len(jump.content) == total
    assert jump.content[4:8] == b"ftyp" and b"moov" in jump.content[:4096]
    boxes, position = [], 0  # it ends on a whole fragment, so it plays to its end
    while position < total:
        boxes.append(jump.content[position + 4:position + 8])
        position += int.from_bytes(jump.content[position:position + 4], "big")
    assert position == total and boxes[-1] != b"moof", boxes[-3:]
    tail = viewer.http.get(ready["stream_url"] + "?seekable=2", headers={"Range": f"bytes={total - 100}-"})
    assert tail.status_code == 206 and tail.content == jump.content[-100:]

    done = wait_session(viewer.http, session["session_id"], lambda s: s["status"] == "complete", timeout=180)
    # Once remuxed, the session serves the regular mp4: it seeks anywhere, no reload needed.
    assert done["mode"] == "direct"
    end = viewer.http.get(done["stream_url"], headers={"Range": "bytes=-1000"})
    kept = (MEDIA / "archive-qa-mkv-reel" / json.loads((MEDIA / "archive-qa-mkv-reel/.complete.json").read_text())["video"]).read_bytes()
    assert end.status_code == 206 and end.headers["accept-ranges"] == "bytes" and end.content == kept[-1000:]
    marker = json.loads((MEDIA / "archive-qa-mkv-reel/.complete.json").read_text())
    assert marker["converted"] is True and marker["video"].endswith(".mp4")
    assert (MEDIA / "archive-qa-mkv-reel" / marker["video"]).read_bytes()[4:8] == b"ftyp"
    assert done["progress"] == 1.0


def test_VID_18_VID_19_subtitles_fetched_from_subtitle_provider_for_preferred_language():
    spanish = register("subes", language="es").login()
    session = open_session(spanish.http, "qa-mkv-reel")  # its torrent ships no subtitles
    state = wait_session(spanish.http, session["session_id"], lambda s: {"en", "es"} <= tracks(s), timeout=120)
    assert state["default_subtitle_language"] == "es"
    spanish_track = next(t for t in state["subtitle_tracks"] if t["language"] == "es")
    assert "Bobina convertida, español." in spanish.http.get(spanish_track["url"]).text
    movie_id = state["movie_id"]
    assert {"en", "es"} <= set(httpx.get(f"http://nginx/api/movies/{movie_id}").json()["available_subtitles"])

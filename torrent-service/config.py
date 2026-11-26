import os
from pathlib import Path

DATABASE_URL = os.getenv("DATABASE_URL")

# ── Sources ───────────────────────────────────────────────────────────────────
# Both sources are royalty-free / legally distributable, as required by the
# subject. Archive.org is one of the two sources the subject names explicitly;
# PeerTube results are filtered to Creative Commons / public-domain licences.

ARCHIVE_ADVANCEDSEARCH_URL = "https://archive.org/advancedsearch.php"
ARCHIVE_METADATA_URL = "https://archive.org/metadata"
ARCHIVE_TRACKERS = [
    "http://bt1.archive.org:6969/announce",
    "http://bt2.archive.org:6969/announce",
]

# SepiaSearch is the official cross-instance PeerTube search index.
PEERTUBE_SEARCH_URL = os.getenv(
    "PEERTUBE_SEARCH_URL", "https://sepiasearch.org/api/v1/search/videos"
).strip()
# archive.org: only the Feature Films collection, and only items marked public
# domain (PD mark, CC0, legacy "publicdomain"). The open community uploads
# (opensource_movies...) are excluded, and so are Creative Commons claims:
# uploaders put "CC BY 4.0" on Blu-ray rips of recent films.
ARCHIVE_COLLECTIONS = ("feature_films",)
ARCHIVE_LICENCE_MARKER = "publicdomain"
# Even the "public domain" mark is claimed on recent rips (Haider 2014, 1080p
# kung-fu re-uploads from 2025). Public-domain films are older works: produced
# before 1978 and uploaded while the collection was still curated.
ARCHIVE_MAX_YEAR = 1977
ARCHIVE_UPLOADED_BEFORE = "2020-01-01"

# PeerTube licences are declared by the uploader and are not checked by
# anyone (pony.tube labels whole My Little Pony films "Public Domain"). Only
# instances that publish their own free content are searched and played.
PEERTUBE_TRUSTED_HOSTS = tuple(
    host.strip().lower()
    for host in os.getenv(
        "PEERTUBE_TRUSTED_HOSTS", "video.blender.org,peertube.debian.social,framatube.org"
    ).split(",")
    if host.strip()
)

# PeerTube licence ids: 1 CC-BY, 2 CC-BY-SA, 3 CC-BY-ND, 4 CC-BY-NC,
# 5 CC-BY-NC-SA, 6 CC-BY-NC-ND, 7 Public Domain. Anything outside this set
# ("Unknown" / "All Rights Reserved") is never surfaced.
PEERTUBE_FREE_LICENCES = [1, 2, 3, 4, 5, 6, 7]
# When browsing (no search term) only show feature-length content, so the
# catalogue reads like a film library rather than a pile of short clips.
PEERTUBE_BROWSE_MIN_DURATION = int(os.getenv("PEERTUBE_BROWSE_MIN_DURATION", "600"))

OMDB_BASE_URL = "https://www.omdbapi.com/"
OMDB_API_KEY = os.getenv("OMDB_API_KEY", "").strip()

DEFAULT_SEARCH_LIMIT = 24
MAX_SEARCH_LIMIT = 50

DEFAULT_SOURCE = "archive"
SUPPORTED_SOURCES = ("archive", "peertube")

MEDIA_ROOT = Path(os.getenv("TORRENT_MEDIA_DIR", "/data/media"))
SUBTITLES_ROOT = Path(os.getenv("TORRENT_SUBTITLES_DIR", "/data/subtitles"))
RETENTION_DAYS = int(os.getenv("MEDIA_RETENTION_DAYS", "30"))
# When the retention cleanup runs: first pass after startup, then every interval.
RETENTION_FIRST_RUN_SECONDS = float(os.getenv("MEDIA_RETENTION_FIRST_RUN_SECONDS", "60"))
RETENTION_INTERVAL_SECONDS = float(os.getenv("MEDIA_RETENTION_INTERVAL_SECONDS", str(6 * 60 * 60)))

# Played while downloading: ready once this many bytes from the START of the
# film are on disk (pieces are fetched in order, see session_service).
BUFFER_READY_BYTES = int(os.getenv("STREAM_BUFFER_BYTES", str(20 * 1024 * 1024)))
# A converted (mkv...) stream is ready once FFmpeg has written this much.
LIVE_READY_BYTES = int(os.getenv("STREAM_LIVE_READY_BYTES", str(1024 * 1024)))
# How long a player request may wait for a piece before the response ends.
STREAM_WAIT_SECONDS = float(os.getenv("STREAM_WAIT_SECONDS", "120"))

# archive.org items whose MKV original is played (and converted on the fly)
# instead of their MP4 copy: the film to open to show MKV support (III.3).
MKV_DEMO_ITEMS = tuple(
    item.strip() for item in os.getenv("MKV_DEMO_ITEMS", "InTheParktinted").split(",") if item.strip()
)

# Optional: English / preferred-language subtitles for films with an IMDb id.
OPENSUBTITLES_API_KEY = os.getenv("OPENSUBTITLES_API_KEY", "").strip()
TORRENT_POLL_SECONDS = float(os.getenv("TORRENT_POLL_SECONDS", "1.0"))
# A session must not sit at "buffering" forever with no explanation.
METADATA_TIMEOUT_SECONDS = float(os.getenv("STREAM_METADATA_TIMEOUT", "90"))
STALL_TIMEOUT_SECONDS = float(os.getenv("STREAM_STALL_TIMEOUT", "240"))

NOISY_ARCHIVE_TERMS = {
    "template",
    "test file",
    "graphics",
    "stock footage",
    "capcut",
    "tutorial",
    "how to",
}

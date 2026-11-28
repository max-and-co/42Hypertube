"""Fixed fixture catalogue served by the fake upstreams.

Everything here is invented: titles, people, numbers. The QA stack never
reaches the real archive.org / PeerTube / OMDb / Wikidata, so every test result
depends only on this file.
"""

# ── archive.org ───────────────────────────────────────────────────────────────
# In scope = what the app's query must keep: feature_films, public-domain
# licence, produced <= 1977, uploaded before 2020.
PD = "http://creativecommons.org/publicdomain/mark/1.0/"

_ARCHIVE_ROWS = [
    # identifier, title, year, downloads, subjects, description
    ("aurora-harbor-1931", "Aurora Over the Harbor", 1931, 98000, "Drama", "A lighthouse keeper waits by the harbor."),
    ("brass-lanterns-1925", "Brass Lanterns", 1925, 91000, "Comedy; Silent", "Two clowns sell lanterns."),
    ("crimson-ledger-1948", "Crimson Ledger", 1948, 87000, "Crime; Film Noir", "An accountant finds a red book."),
    ("dusk-at-the-mill-1936", "Dusk at the Mill", 1936, 83000, "Drama", "A miller's last season."),
    ("eleventh-door-1940", "The Eleventh Door", 1940, 80000, "Horror; Mystery", "A house with one door too many."),
    ("foghorn-serenade-1934", "Foghorn Serenade", 1934, 76000, "Musical; Comedy", "Sailors sing by the harbor."),
    ("glass-orchard-1952", "Glass Orchard", 1952, 72000, "Drama; Romance", "Love among the greenhouses."),
    ("hollow-ridge-1946", "Hollow Ridge", 1946, 69000, "Western", "Ranchers and a dry river."),
    ("iron-meridian-1958", "Iron Meridian", 1958, 65000, "Sci-Fi; Adventure", "A train crosses the world."),
    ("juniper-station-1939", "Juniper Station", 1939, 61000, "Western; Drama", "The last stop before the desert."),
    ("kettle-and-crown-1929", "Kettle and Crown", 1929, 58000, "Comedy; Silent", "A cook becomes king."),
    ("lantern-of-ash-1961", "Lantern of Ash", 1961, 55000, "Horror", "A cursed lantern lights itself."),
    ("marble-tide-1950", "Marble Tide", 1950, 52000, "Mystery; Thriller", "The statue moved at high tide."),
    ("nightjar-express-1944", "Nightjar Express", 1944, 49000, "War; Thriller", "A night train behind the lines."),
    ("orchid-telegram-1937", "Orchid Telegram", 1937, 46000, "Romance; Comedy", "A telegram sent to the wrong heart."),
    ("paper-moon-parade-1933", "Paper Moon Parade", 1933, 43000, "Musical", "A small town builds a parade."),
    ("quiet-quarry-1955", "Quiet Quarry", 1955, 40000, "Crime; Drama", "Stone, silence and a secret."),
    ("rook-and-raven-1942", "Rook and Raven", 1942, 37000, "Mystery", "Chess players solve a murder."),
    ("salt-road-1927", "Salt Road", 1927, 34000, "Adventure; Silent", "Caravans cross the salt flats."),
    ("tin-comet-1957", "Tin Comet", 1957, 31000, "Sci-Fi", "A homemade rocket reaches the moon."),
    ("umber-valley-1949", "Umber Valley", 1949, 28000, "Western", "A sheriff and a stolen herd."),
    ("velvet-alarm-1963", "Velvet Alarm", 1963, 25000, "Comedy", "A clockmaker who oversleeps."),
    ("willow-signal-1930", "Willow Signal", 1930, 22000, "Drama; Silent", "Semaphore messages across a river."),
    ("xylo-cabaret-1935", "Xylo Cabaret", 1935, 19000, "Musical; Comedy", "A cabaret of tuned glasses."),
    ("yellow-shutter-1953", "Yellow Shutter", 1953, 16000, "Film Noir; Crime", "A photographer sees too much."),
    ("zephyr-harbor-1938", "Zephyr Harbor", 1938, 13000, "Adventure", "A storm keeps a ship in harbor."),
    ("animated-acorns-1941", "Animated Acorns", 1941, 10000, "Animation", "Squirrels in a cartoon forest."),
    ("bellwether-1926", "Bellwether", 1926, 9000, "Comedy; Silent", "A sheep leads a town."),
]

# Films that really download: their torrents are seeded by fakenet.
# rate = seeder upload limit (bytes/s) so playback starts mid-download.
FIXTURE_ITEMS = {
    "qa-stream-api": {"title": "Signal Reel Alpha", "kind": "webm", "rate": 160_000},
    "qa-stream-chromium-desktop": {"title": "Signal Reel Bravo", "kind": "webm", "rate": 160_000},
    "qa-stream-chromium-mobile": {"title": "Signal Reel Charlie", "kind": "webm", "rate": 160_000},
    "qa-stream-firefox-desktop": {"title": "Signal Reel Delta", "kind": "webm", "rate": 160_000},
    "qa-stream-firefox-mobile": {"title": "Signal Reel Echo", "kind": "webm", "rate": 160_000},
    "qa-mkv-reel": {"title": "Matroska Reel", "kind": "mkv", "rate": 100_000},
    # Converted while downloading, so read front to back: the seek test, one per browser project.
    "qa-seek-chromium-desktop": {"title": "Seek Reel Bravo", "kind": "mkv", "rate": 100_000},
    "qa-seek-chromium-mobile": {"title": "Seek Reel Charlie", "kind": "mkv", "rate": 100_000},
    "qa-seek-firefox-desktop": {"title": "Seek Reel Delta", "kind": "mkv", "rate": 100_000},
    "qa-seek-firefox-mobile": {"title": "Seek Reel Echo", "kind": "mkv", "rate": 100_000},
    "qa-busy-reel": {"title": "Signal Reel Foxtrot", "kind": "webm", "rate": 160_000},
    "qa-subs-reel": {"title": "Subtitle Reel", "kind": "webm", "rate": 0},
    "qa-keep-reel": {"title": "Keeper Reel", "kind": "webm", "rate": 0},
    "qa-purge-reel": {"title": "Purge Reel", "kind": "webm", "rate": 0},
}

ARCHIVE_DOCS = []
for ident, title, year, downloads, subjects, description in _ARCHIVE_ROWS:
    ARCHIVE_DOCS.append({
        "identifier": ident, "title": title, "year": str(year), "date": f"{year}-01-01",
        "downloads": downloads, "subject": [s.strip() for s in subjects.split(";")],
        "description": description, "creator": "QA Pictures", "mediatype": "movies",
        "collection": ["feature_films"], "licenseurl": PD, "publicdate": "2010-05-01T00:00:00Z",
        "language": "English", "runtime": "1:12:00",
    })
for n, (ident, spec) in enumerate(FIXTURE_ITEMS.items()):
    ARCHIVE_DOCS.append({
        "identifier": ident, "title": spec["title"], "year": "1950", "date": "1950-01-01",
        "downloads": 500 - n, "subject": ["Documentary"],
        "description": f"Generated test pattern reel ({spec['kind']}).", "creator": "QA Pictures",
        "mediatype": "movies", "collection": ["feature_films"], "licenseurl": PD,
        "publicdate": "2012-01-01T00:00:00Z", "language": "English", "runtime": "0:40",
        "fixture": spec["kind"],
    })

# Never legal for this app: must never reach a user. The app's query scope
# (collection, licence, year, upload date) is what keeps them out.
ARCHIVE_DOCS += [
    {"identifier": "bluray-rip-2016", "title": "Harbor Blockbuster 1080p BluRay", "year": "2016", "date": "2016-01-01",
     "downloads": 999999, "subject": ["Drama"], "description": "harbor rip", "creator": "uploader",
     "mediatype": "movies", "collection": ["opensource_movies"], "licenseurl": "", "publicdate": "2021-01-01T00:00:00Z"},
    {"identifier": "fake-pd-2014", "title": "Harbor Remake", "year": "2014", "date": "2014-01-01",
     "downloads": 888888, "subject": ["Drama"], "description": "harbor claimed public domain", "creator": "uploader",
     "mediatype": "movies", "collection": ["feature_films"], "licenseurl": PD, "publicdate": "2023-01-01T00:00:00Z"},
    {"identifier": "harbor-podcast", "title": "Harbor Podcast", "year": "1950", "date": "1950-01-01",
     "downloads": 777777, "subject": ["Talk"], "description": "audio only harbor", "creator": "uploader",
     "mediatype": "audio", "collection": ["feature_films"], "licenseurl": PD, "publicdate": "2010-01-01T00:00:00Z"},
]

# ── PeerTube (SepiaSearch index) ──────────────────────────────────────────────
_PT_ROWS = [
    # host, uuid, name, views, duration s, category (id, label), licence id, published
    ("videos.domainepublic.net", "11111111-aaaa-4aaa-8aaa-000000000001", "Harbor Lights Open Movie", 54000, 720, (2, "Films"), 1, "2015-03-01"),
    ("videos.domainepublic.net", "11111111-aaaa-4aaa-8aaa-000000000002", "Moss Giants", 47000, 800, (2, "Films"), 2, "2017-06-01"),
    ("videos.domainepublic.net", "11111111-aaaa-4aaa-8aaa-000000000003", "Pixel Garden", 39000, 660, (2, "Films"), 1, "2019-09-01"),
    ("videos.domainepublic.net", "11111111-aaaa-4aaa-8aaa-000000000004", "Short Spark", 99000, 90, (2, "Films"), 1, "2020-01-01"),
    ("fedi.video", "22222222-bbbb-4bbb-8bbb-000000000001", "Kernel Keynote", 21000, 2400, (2, "Films"), 2, "2021-08-01"),
    ("fedi.video", "22222222-bbbb-4bbb-8bbb-000000000002", "Quilt of Packages", 18000, 1800, (2, "Films"), 2, "2022-08-01"),
    ("fedi.video", "22222222-bbbb-4bbb-8bbb-000000000003", "Harbor of Mirrors Talk", 15000, 1500, (2, "Films"), 1, "2018-08-01"),
    ("videos.domainepublic.net", "33333333-cccc-4ccc-8ccc-000000000001", "Libre Comedy Hour", 26000, 3600, (9, "Comedy"), 5, "2016-02-01"),
    ("videos.domainepublic.net", "33333333-cccc-4ccc-8ccc-000000000002", "Orchard of Commons", 12000, 1200, (2, "Films"), 7, "2014-02-01"),
    ("videos.domainepublic.net", "33333333-cccc-4ccc-8ccc-000000000003", "Velour Documentary", 8000, 900, (2, "Films"), 3, "2013-02-01"),
    # An old film uploaded recently: its shown year (1926, from the title) is far
    # from its upload date, so the year sort cannot rely on PeerTube's order.
    ("videos.domainepublic.net", "33333333-cccc-4ccc-8ccc-000000000004", "Lantern Mill (1926)", 5000, 4200, (2, "Films"), 1, "2024-11-01"),
    # A talk on a trusted instance (not in the Films category): must never be shown.
    ("fedi.video", "22222222-bbbb-4bbb-8bbb-000000000009", "Harbor Keynote Talk", 30000, 2400, (15, "Science & Technology"), 2, "2023-08-01"),
    # Untrusted host / unknown licence: must never be shown.
    ("pony.tube", "44444444-dddd-4ddd-8ddd-000000000001", "Harbor Pony Movie 2017", 500000, 5400, (2, "Films"), 7, "2017-01-01"),
    ("videos.domainepublic.net", "33333333-cccc-4ccc-8ccc-000000000009", "All Rights Reserved Harbor", 400000, 5400, (2, "Films"), None, "2020-01-01"),
]

PEERTUBE_VIDEOS = []
for host, uuid, name, views, duration, (cat_id, cat_label), licence, published in _PT_ROWS:
    PEERTUBE_VIDEOS.append({
        "uuid": uuid, "name": name, "url": f"https://{host}/w/{uuid}", "account": {"host": host},
        "thumbnailPath": f"/lazy-static/thumbnails/{uuid}.jpg", "previewPath": f"/lazy-static/previews/{uuid}.jpg",
        "category": {"id": cat_id, "label": cat_label},
        "licence": {"id": licence, "label": "Attribution" if licence else "Unknown"},
        "views": views, "duration": duration, "publishedAt": f"{published}T10:00:00.000Z",
        "originallyPublishedAt": None, "description": f"{name} (QA fixture)",
        "language": {"id": "en", "label": "English"}, "nsfw": False,
    })

# ── OMDb / Wikidata ───────────────────────────────────────────────────────────────
# Ratings for every in-scope archive film except two (rating not available).
UNRATED_TITLES = {"Bellwether", "Animated Acorns"}


def omdb_record(title: str) -> dict | None:
    doc = next((d for d in ARCHIVE_DOCS if d["title"].lower() == title.lower()), None)
    if doc is None:
        pt = next((v for v in PEERTUBE_VIDEOS if v["name"].lower() == title.lower()), None)
        if pt is None or pt["name"] != "Moss Giants":
            return None
        doc = {"title": pt["name"], "year": "2017", "identifier": "moss", "subject": ["Animation"]}
    if doc["title"] in UNRATED_TITLES:
        return None
    index = ARCHIVE_DOCS.index(doc) if doc in ARCHIVE_DOCS else 40
    rating = round(5.0 + (index * 37 % 45) / 10, 1)  # 5.0..9.4, fixed per film
    imdb_id = f"tt{9000000 + index:07d}"
    return {
        "Title": doc["title"], "Year": doc["year"], "Rated": "Approved", "Runtime": "72 min",
        "Genre": ", ".join(doc.get("subject") or []), "Director": f"Director {doc['title'].split()[0]}",
        "Writer": "QA Writer", "Actors": f"Actor {doc['title'].split()[-1]}, Actress One, Supporting Two",
        "Plot": f"Summary of {doc['title']}.", "Language": "English", "Country": "USA",
        "Poster": f"https://m.media-amazon.com/images/M/{doc['identifier']}.jpg",
        "imdbRating": f"{rating}", "imdbVotes": "1,234", "imdbID": imdb_id, "Type": "movie",
        # Like the real OMDb for old films: no producer. Wikidata has it.
        "Production": "N/A", "Response": "True",
    }


def omdb_by_imdb(imdb_id: str) -> dict | None:
    for doc in ARCHIVE_DOCS:
        record = omdb_record(doc["title"])
        if record and record["imdbID"] == imdb_id:
            return record
    return None


def wikidata_producers(imdb_id: str) -> list[str]:
    """Producers Wikidata records for the film with this IMDb id."""
    record = omdb_by_imdb(imdb_id)
    return [f"Producer {record['Title'].split()[0]}"] if record else []

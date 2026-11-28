"""III.2 library: access, search over two sources, thumbnails data, order,
pagination, sorting, filtering, watched flag."""
import pytest

from conftest import client, fake_clear, fake_log
from test_general import LEGAL_VIDEO_SOURCES

PRIVATE = [
    ("GET", "/api/movies/discover"), ("GET", "/api/movies/watched"), ("POST", "/api/movies/external/ingest"),
    ("POST", "/api/movies/aurora-harbor-1931/watched-toggle"), ("GET", "/api/movies/thumbnail?url=https://archive.org/x"),
    ("POST", "/api/torrent/sessions"), ("GET", "/api/torrent/sessions/x"), ("GET", "/api/stream/x"),
    ("GET", "/api/subtitles/x"), ("GET", "/api/subtitles/x/y.vtt"), ("GET", "/api/users"), ("GET", "/api/users/1"),
    ("GET", "/api/users/me"), ("GET", "/api/users/search?q=ab"), ("GET", "/api/users/profile/1"),
    ("GET", "/api/comments"), ("GET", "/api/comments/1"), ("GET", "/api/movies/1/comments"),
    # Refused for lack of identity before any payload is looked at (401, not 422).
    ("PATCH", "/api/users/1"), ("POST", "/api/comments"), ("PATCH", "/api/comments/1"), ("DELETE", "/api/comments/1"),
    ("POST", "/api/movies/1/comments"), ("POST", "/api/users/me/avatar"), ("GET", "/api/movies/discover?page=0"),
    ("GET", "/api/movies/1/comments?limit=0"),
]


@pytest.mark.parametrize("method,path", PRIVATE)
def test_LIB_1_VID_1_API_3_library_video_and_api_refuse_anonymous_requests(method, path):
    anonymous = client()
    r = anonymous.request(method, path, json={} if method == "POST" else None)
    assert r.status_code == 401, (path, r.status_code, r.text)
    forged = client(headers={"Authorization": "Bearer not.a.token"})
    assert forged.request(method, path, json={} if method == "POST" else None).status_code == 401
    expired_cookie = client(cookies={"access_token": "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.bad"})
    assert expired_cookie.request(method, path, json={} if method == "POST" else None).status_code == 401


def discover(user, **params):
    r = user.http.get("/api/movies/discover", params={"limit": 24, **params})
    assert r.status_code == 200, r.text
    return r.json()


def test_INTRO_9_LIB_4_LIB_6_search_queries_two_legal_sources(user):
    fake_clear()
    data = discover(user, q="orchard")
    hosts = {entry["host"] for entry in fake_log()}
    assert "archive.org" in hosts and "sepiasearch.org" in hosts
    assert set(data["sources"]) == {"archive", "peertube"}
    assert {m["source"] for m in data["results"]} == {"archive", "peertube"}
    queried = {e["host"] for e in fake_log() if e["path"].startswith(("/advancedsearch", "/api/v1/search"))}
    assert queried <= LEGAL_VIDEO_SOURCES
    # The PeerTube index is only asked about trusted instances.
    pt_queries = [e["query"] for e in fake_log() if e["host"] == "sepiasearch.org"]
    pt_hosts = {q.split("host=")[1].split("&")[0] for q in pt_queries}
    assert pt_hosts <= LEGAL_VIDEO_SOURCES
    # Films only: a talk on a trusted instance never reaches the library.
    assert pt_queries and all("categoryOneOf=2" in q for q in pt_queries)


def test_INTRO_1_LIB_7_LIB_11_LIB_12_LIB_13_LIB_14_results_carry_thumbnail_data(user):
    data = discover(user, q="harbor")
    titles = {m["title"]: m for m in data["results"]}
    assert set(titles) == {"Aurora Over the Harbor", "Foghorn Serenade", "Harbor Lights Open Movie",
                           "Harbor of Mirrors Talk", "Zephyr Harbor"}
    aurora = titles["Aurora Over the Harbor"]
    assert aurora["year"] == 1931
    assert aurora["imdb_rating"] == 5.0  # fixed in the OMDb fixture
    assert aurora["thumbnail"] == "https://archive.org/services/img/aurora-harbor-1931"
    peertube = titles["Harbor Lights Open Movie"]
    assert peertube["year"] == 2015 and peertube["thumbnail"].startswith("https://videos.domainepublic.net/")
    assert peertube["imdb_rating"] is None  # "if available": no OMDb entry
    for movie in data["results"]:
        assert {"id", "source", "title", "year", "imdb_rating", "thumbnail", "watched"} <= set(movie)
    # Covers are served same-origin through the image proxy.
    proxied = user.http.get("/api/movies/thumbnail", params={"url": aurora["thumbnail"]})
    assert proxied.status_code == 200 and proxied.headers["content-type"].startswith("image/")


def test_LIB_13_rating_absent_when_not_available(user):
    data = discover(user, q="bellwether")
    assert [(m["title"], m["imdb_rating"]) for m in data["results"]] == [("Bellwether", None)]


def titles_of(pages):
    return [m["title"] for page in pages for m in page["results"]]


def all_pages(user, max_pages=10, **params):
    pages, cursor, page = [], None, 1
    while page <= max_pages:
        extra = {"cursor": cursor} if cursor else {}
        data = discover(user, page=page, **params, **extra)
        pages.append(data)
        if not data["has_more"]:
            break
        cursor, page = data.get("next_cursor"), page + 1
    return pages


def test_LIB_8_LIB_16_search_results_are_sorted_by_name_across_pages(user):
    pages = all_pages(user, q="qa")  # every fixture film mentions "QA"
    assert len(pages) >= 2, "the fixture search must span several pages"
    titles = titles_of(pages)
    assert len(titles) >= 40 and len(titles) == len(set(titles))
    assert titles == sorted(titles, key=str.lower)
    assert pages[0]["applied_sort"] == {"sort_by": "title", "sort_dir": "asc"}
    assert pages[-1]["has_more"] is False


def test_LIB_9_LIB_10_without_search_the_most_popular_videos_come_first(user):
    data = discover(user)
    results = data["results"]
    # Half a page per source; PeerTube has fewer feature-length videos.
    assert len(results) > 12 and data["has_more"] is True
    assert results[0]["title"] == "Aurora Over the Harbor"  # most downloaded archive.org film
    for source in ("archive", "peertube"):
        counts = [m["downloads"] for m in results if m["source"] == source]
        assert counts and counts == sorted(counts, reverse=True), source
    assert data["applied_sort"]["sort_by"] == "downloads"


def test_LIB_16_LIB_17_pagination_returns_new_items_until_the_end(user):
    pages = all_pages(user)
    ids = [f"{m['source']}:{m['id']}" for page in pages for m in page["results"]]
    assert len(pages) >= 2 and len(ids) == len(set(ids))
    assert len(ids) >= 40


@pytest.mark.parametrize("sort_by,direction", [("title", "asc"), ("title", "desc"), ("year", "asc"), ("year", "desc")])
def test_LIB_19_LIB_21_sort_by_name_and_year_both_ways(user, sort_by, direction):
    pages = all_pages(user, sort_by=sort_by, sort_dir=direction, max_pages=3)
    values = [m["title"].lower() if sort_by == "title" else (m["year"] or 0) for page in pages for m in page["results"]]
    assert len(values) >= 30
    assert values == sorted(values, reverse=direction == "desc")



@pytest.mark.parametrize("direction", ["asc", "desc"])
def test_LIB_21_peertube_year_sort_uses_the_shown_year(user, direction):
    # "Lantern Mill (1926)" was uploaded in 2024: sorting by upload date would
    # put it among the recent films.
    pages = all_pages(user, source="peertube", sort_by="year", sort_dir=direction)
    movies = [m for page in pages for m in page["results"]]
    years = [m["year"] or 0 for m in movies]
    assert years == sorted(years, reverse=direction == "desc")
    lantern = next(m for m in movies if m["title"] == "Lantern Mill (1926)")
    assert lantern["year"] == 1926

def test_LIB_20_sort_by_imdb_grade(user):
    data = discover(user, sort_by="imdb_rating", sort_dir="desc")
    rated = [m["imdb_rating"] for m in data["results"] if m["imdb_rating"] is not None]
    assert len(rated) >= 10 and rated == sorted(rated, reverse=True)
    first_unrated = next(i for i, m in enumerate(data["results"]) if m["imdb_rating"] is None)
    assert all(m["imdb_rating"] is None for m in data["results"][first_unrated:])


def test_LIB_22_filter_by_genre(user):
    for genre, expected in (("horror", {"The Eleventh Door", "Lantern of Ash"}), ("western", {"Hollow Ridge", "Juniper Station", "Umber Valley"})):
        results = discover(user, genre=genre, source="archive")["results"]
        assert {m["title"] for m in results} == expected
        assert all(any(genre in g.lower() for g in m["genres"]) for m in results)


def test_LIB_23_filter_by_minimum_imdb_grade(user):
    results = discover(user, imdb_min=8.5, source="archive", limit=50)["results"]
    assert results and all(m["imdb_rating"] >= 8.5 for m in results)


def test_LIB_24_filter_by_production_year(user):
    results = discover(user, year_min=1930, year_max=1939, source="archive", limit=50)["results"]
    years = [m["year"] for m in results]
    assert len(years) >= 8 and all(1930 <= y <= 1939 for y in years)


@pytest.mark.parametrize("params", [{"year_min": "abc"}, {"imdb_min": "11"}, {"sort_by": "evil"}, {"page": "0"}, {"limit": "500"}])
def test_GEN_10_LIB_19_invalid_filters_are_refused(user, params):
    assert user.http.get("/api/movies/discover", params=params).status_code == 422


def test_LIB_15_watched_flag_is_per_user_and_reversible(user, other):
    ident = "brass-lanterns-1925"
    find = lambda u: next(m for m in discover(u, q="brass lanterns")["results"] if m["id"] == ident)  # noqa: E731
    assert find(user)["watched"] is False
    r = user.http.post(f"/api/movies/{ident}/watched-toggle", params={"source": "archive"}, json={"watched": True})
    assert r.json() == {"source": "archive", "id": ident, "watched": True}
    assert find(user)["watched"] is True
    assert find(other)["watched"] is False
    user.http.post(f"/api/movies/{ident}/watched-toggle", params={"source": "archive"}, json={"watched": False})
    assert find(user)["watched"] is False

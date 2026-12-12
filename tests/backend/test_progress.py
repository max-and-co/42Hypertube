"""Bonus: "Continue watching", where each viewer stopped in each film."""
import pytest

from conftest import client, db_one
from test_library import discover

FILM = "brass-lanterns-1925"


def known_film(user) -> dict:
    """A film the server knows (its search cache holds it)."""
    return next(m for m in discover(user, q="brass lanterns")["results"] if m["id"] == FILM)


def save(user, position, duration=600.0, ident=FILM, source="archive"):
    return user.http.put(f"/api/movies/{ident}/progress", params={"source": source},
                         json={"position": position, "duration": duration})


def continuing(user) -> list[dict]:
    r = user.http.get("/api/movies/continue")
    assert r.status_code == 200, r.text
    return r.json()


@pytest.mark.parametrize("method,path", [
    ("GET", "/api/movies/continue"),
    ("GET", f"/api/movies/{FILM}/progress"),
    ("PUT", f"/api/movies/{FILM}/progress"),
    ("DELETE", f"/api/movies/{FILM}/progress"),
])
def test_BONUS_3_progress_refuses_anonymous_requests(method, path):
    r = client().request(method, path, json={"position": 60, "duration": 600} if method == "PUT" else None)
    assert r.status_code == 401, (path, r.status_code, r.text)


def test_BONUS_3_progress_is_saved_listed_and_updated_in_place(user):
    film = known_film(user)
    assert continuing(user) == []
    r = save(user, 120.5)
    assert r.status_code == 200, r.text
    assert r.json() == {"source": "archive", "id": FILM, "finished": False, "position": 120.5, "duration": 600.0}

    [item] = continuing(user)
    assert item["id"] == FILM and item["source"] == "archive"
    assert item["position"] == 120.5 and item["duration"] == 600.0
    # The card's text comes from the server's own record of the film.
    assert item["title"] == film["title"] and item["year"] == film["year"]
    assert user.http.get(f"/api/movies/{FILM}/progress").json()["position"] == 120.5

    save(user, 240)
    assert [i["position"] for i in continuing(user)] == [240]
    assert db_one("SELECT count(*) FROM watch_progress WHERE user_id = %s", user.id)[0] == 1


def test_BONUS_3_a_look_under_30_seconds_is_not_listed(user):
    known_film(user)
    assert save(user, 12).status_code == 200
    assert continuing(user) == []
    # Still resumable from the film itself.
    assert user.http.get(f"/api/movies/{FILM}/progress").json()["position"] == 12


def test_BONUS_3_a_finished_film_leaves_the_list(user):
    known_film(user)
    save(user, 300)
    r = save(user, 590)
    assert r.json() == {"source": "archive", "id": FILM, "finished": True}
    assert continuing(user) == []
    assert user.http.get(f"/api/movies/{FILM}/progress").json()["position"] is None


def test_BONUS_3_progress_is_per_user_and_can_be_removed(user, other):
    known_film(user)
    save(user, 200)
    assert continuing(other) == []
    assert other.http.get(f"/api/movies/{FILM}/progress").json() == {"id": FILM, "source": "archive", "position": None, "duration": None}
    # Another viewer removing it touches only their own (absent) entry.
    assert other.http.delete(f"/api/movies/{FILM}/progress").status_code == 204
    assert len(continuing(user)) == 1

    assert user.http.delete(f"/api/movies/{FILM}/progress").status_code == 204
    assert continuing(user) == []


@pytest.mark.parametrize("body", [
    {"position": -1, "duration": 600},
    {"position": 10, "duration": 0},
    {"position": 10, "duration": 100_000},
    {"position": "soon", "duration": 600},
    {"duration": 600},
])
def test_BONUS_3_invalid_progress_is_refused(user, body):
    r = user.http.put(f"/api/movies/{FILM}/progress", params={"source": "archive"}, json=body)
    assert r.status_code == 422, r.text


def test_BONUS_3_progress_of_an_unknown_film_or_source_is_refused(user):
    assert save(user, 60, ident="no-such-film-anywhere").status_code == 404
    assert save(user, 60, source="netflix").status_code == 422
    assert continuing(user) == []

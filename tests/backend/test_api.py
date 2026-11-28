"""III.4 RESTful API with OAuth2: every documented route and status code."""
import httpx
import pytest

from conftest import BASE_URL, PASSWORD, client, ingest, register

PRIVATE_KEYS = {"email", "hashed_password", "password", "video_path", "torrent_hash", "password_reset_token",
                "magnet", "info_hash", "local_path"}


def leaks(payload) -> set[str]:
    """Private keys found anywhere in a JSON document."""
    found = set()
    if isinstance(payload, dict):
        found |= PRIVATE_KEYS & set(payload)
        for value in payload.values():
            found |= leaks(value)
    elif isinstance(payload, list):
        for value in payload:
            found |= leaks(value)
    return found


def is_json(r: httpx.Response) -> bool:
    return r.headers.get("content-type", "").startswith("application/json")


# ── POST oauth/token ──────────────────────────────────────────────────────────

def test_API_2_API_11_token_endpoint_trades_client_and_secret_for_a_bearer_token():
    u = register("api")
    r = httpx.post(f"{BASE_URL}/api/oauth/token", data={"client_id": u.username, "client_secret": u.password,
                                                         "grant_type": "client_credentials"})
    assert r.status_code == 200 and is_json(r)
    body = r.json()
    assert body["token_type"].lower() == "bearer" and body["access_token"] and body["expires_in"] > 0
    as_json = httpx.post(f"{BASE_URL}/api/oauth/token", json={"client_id": u.email, "client_secret": u.password})
    assert as_json.status_code == 200
    me = httpx.get(f"{BASE_URL}/api/users", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.status_code == 200


@pytest.mark.parametrize("data,status", [({"client_id": "nobody", "client_secret": "Wrong1234"}, 401),
                                         ({"client_id": "x"}, 400), ({}, 400)])
def test_API_11_API_25_token_endpoint_refusals(data, status):
    r = httpx.post(f"{BASE_URL}/api/oauth/token", data=data)
    assert r.status_code == status and is_json(r)
    if status == 401:
        assert r.headers["www-authenticate"].lower().startswith("bearer")
    assert httpx.get(f"{BASE_URL}/api/oauth/token").status_code == 405


# ── /users ────────────────────────────────────────────────────────────────────

def test_API_12_list_users_returns_id_and_username_only():
    u = register("lister")
    r = u.bearer().get("/api/users")
    assert r.status_code == 200 and is_json(r)
    users = r.json()
    assert any(entry == {"id": entry["id"], "username": u.username} for entry in users)
    assert all(set(entry) == {"id", "username"} for entry in users)


def test_API_3_API_13_API_14_get_user_hides_email_from_other_users():
    owner, visitor = register("owner"), register("visitor")
    owner_api, visitor_api = owner.bearer(), visitor.bearer()
    owner_id = owner_api.get("/api/users").json()
    owner_id = next(e["id"] for e in owner_id if e["username"] == owner.username)

    own = owner_api.get(f"/api/users/{owner_id}")
    assert own.status_code == 200 and own.json()["username"] == owner.username
    assert "profile_picture" in own.json() and own.json()["email"] == owner.email

    seen = visitor_api.get(f"/api/users/{owner_id}")
    assert seen.status_code == 200
    assert seen.json()["username"] == owner.username and "profile_picture" in seen.json()
    assert "email" not in seen.json() and owner.email not in seen.text
    assert visitor_api.get("/api/users/999999").status_code == 404


def test_API_4_API_15_patch_own_profile_updates_every_documented_field():
    u = register("patcher")
    api = u.bearer()
    my_id = next(e["id"] for e in api.get("/api/users").json() if e["username"] == u.username)
    new = {"username": f"{u.username}x", "email": f"new.{u.email}", "password": "Changed2024",
           "profile_picture": "https://example.org/avatar.png"}
    r = api.patch(f"/api/users/{my_id}", json=new)
    assert r.status_code == 200 and is_json(r)
    assert {k: r.json()[k] for k in ("username", "email", "profile_picture")} == {k: new[k] for k in ("username", "email", "profile_picture")}
    assert "password" not in r.json() and "hashed_password" not in r.json()
    assert client().post("/api/auth/login", json={"identifier": new["username"], "password": "Changed2024"}).json()["ok"] is True


@pytest.mark.parametrize("payload", [{"username": "hijacked"}, {"profile_picture": "https://example.org/x.png"},
                                     {"email": "hijack@example.com"}, {"password": "Hijack2024"}])
def test_API_4_API_16_patch_another_profile_is_forbidden(payload):
    victim, attacker = register("victim"), register("attacker")
    victim_id = next(e["id"] for e in victim.bearer().get("/api/users").json() if e["username"] == victim.username)
    r = attacker.bearer().patch(f"/api/users/{victim_id}", json=payload)
    assert r.status_code == 403 and is_json(r)
    after = victim.bearer().get(f"/api/users/{victim_id}").json()
    assert after["username"] == victim.username and after["email"] == victim.email and after["profile_picture"] is None
    assert client().post("/api/auth/login", json={"identifier": victim.username, "password": PASSWORD}).json()["ok"] is True


@pytest.mark.parametrize("payload", [{"email": "nope"}, {"password": "short"}, {"username": "<b>x</b>"},
                                     {"profile_picture": "javascript:alert(1)"}, {"profile_picture": "http://insecure/x.png"}])
def test_API_15_GEN_10_patch_validates_payload(payload):
    u = register("valid")
    api = u.bearer()
    my_id = next(e["id"] for e in api.get("/api/users").json() if e["username"] == u.username)
    assert api.patch(f"/api/users/{my_id}", json=payload).status_code == 422


# ── /movies ───────────────────────────────────────────────────────────────────

def test_API_5_API_17_front_page_movies_are_public_with_id_and_name():
    r = httpx.get(f"{BASE_URL}/api/movies", timeout=60)
    assert r.status_code == 200 and is_json(r)
    movies = r.json()
    assert len(movies) >= 10
    assert all(isinstance(m["id"], int) and isinstance(m["name"], str) and m["name"] for m in movies)
    assert not leaks(movies)
    assert movies[0]["name"] == "Aurora Over the Harbor"  # most popular first


def test_API_6_API_18_get_movie_returns_documented_fields():
    u = register("moviefan").login()
    movie_id = ingest(u.http, "glass-orchard-1952")
    r = httpx.get(f"{BASE_URL}/api/movies/{movie_id}")
    assert r.status_code == 200 and is_json(r)
    movie = r.json()
    documented = {"id", "name", "imdb_rating", "year", "length", "available_subtitles", "comment_count"}
    assert documented <= set(movie), documented - set(movie)
    assert movie["id"] == movie_id and movie["name"] == "Glass Orchard" and movie["year"] == 1952
    assert float(movie["imdb_rating"]) == 9.2 and movie["length"] == 72
    assert isinstance(movie["available_subtitles"], list) and movie["comment_count"] == 0
    # "all the relevant information previously collected" (III.4)
    assert movie["director"] and movie["producer"] and movie["main_cast"] and movie["description"]
    # OMDb names no producer for old films: this one is Wikidata's, a person, not a studio.
    assert movie["producer"] == "Producer Glass" and "tmdb_id" not in movie
    assert not leaks(movie)
    assert httpx.get(f"{BASE_URL}/api/movies/999999").status_code == 404


# ── /comments ─────────────────────────────────────────────────────────────────

@pytest.fixture(scope="module")
def film():
    u = register("commenter").login()
    return ingest(u.http, "dusk-at-the-mill-1936")


def test_API_9_API_23_API_25_VID_11_post_comment_fills_author_and_returns_location(film):
    u = register("poster")
    api = u.bearer()
    r = api.post("/api/comments", json={"comment": "A fine mill.", "movie_id": film, "username": "spoofed", "author_id": 1})
    assert r.status_code == 201 and is_json(r)
    created = r.json()
    assert created["comment"] == "A fine mill." and created["movie_id"] == film
    assert r.headers["location"].endswith(f"/api/comments/{created['id']}")
    fetched = api.get(r.headers["location"].replace("http://nginx", "") if r.headers["location"].startswith("http") else r.headers["location"])
    assert fetched.status_code == 200 and fetched.json()["author_username"] == u.username


def test_API_8_API_24_API_25_VID_11_VID_12_post_and_list_comments_of_a_movie(film):
    u = register("moviecomm")
    api = u.bearer()
    r = api.post(f"/api/movies/{film}/comments", json={"comment": "Second take."})
    assert r.status_code == 201 and r.headers["location"].endswith(f"/api/comments/{r.json()['id']}")
    listing = api.get(f"/api/movies/{film}/comments")
    assert listing.status_code == 200
    first = listing.json()[0]
    assert first["comment"] == "Second take." and first["author_username"] == u.username and first["created_at"]
    assert httpx.get(f"{BASE_URL}/api/movies/{film}").json()["comment_count"] >= 1
    assert api.post("/api/movies/999999/comments", json={"comment": "x"}).status_code == 404


@pytest.mark.parametrize("payload,status", [({"comment": "x"}, 400), ({"comment": "", "movie_id": 1}, 422),
                                            ({"comment": "x" * 1001, "movie_id": 1}, 422), ({"movie_id": 1}, 422),
                                            ({"comment": "x", "movie_id": 999999}, 404)])
def test_API_23_GEN_10_post_comment_validation(payload, status):
    assert register("badpost").bearer().post("/api/comments", json=payload).status_code == status


def test_API_7_API_19_API_20_comment_listing_and_detail_fields(film):
    u = register("reader")
    api = u.bearer()
    made = api.post("/api/comments", json={"comment": "Latest words.", "movie_id": film}).json()
    latest = api.get("/api/comments")
    assert latest.status_code == 200
    head = latest.json()[0]
    assert head["id"] == made["id"] and head["comment"] == "Latest words."
    assert head["author_username"] == u.username and head["created_at"]
    detail = api.get(f"/api/comments/{made['id']}")
    assert detail.status_code == 200
    assert {k: detail.json()[k] for k in ("id", "comment", "author_username")} == {"id": made["id"], "comment": "Latest words.", "author_username": u.username}
    assert detail.json()["created_at"]
    assert not leaks(latest.json()) and not leaks(detail.json())
    assert api.get("/api/comments/999999").status_code == 404


def test_API_21_API_22_patch_and_delete_comment_author_only(film):
    author, stranger = register("author"), register("stranger")
    a_api, s_api = author.bearer(), stranger.bearer()
    made = a_api.post("/api/comments", json={"comment": "Draft.", "movie_id": film}).json()
    url = f"/api/comments/{made['id']}"
    assert s_api.patch(url, json={"comment": "Vandalised", "username": stranger.username}).status_code == 403
    edited = a_api.patch(url, json={"comment": "Final.", "username": author.username})
    assert edited.status_code == 200 and edited.json()["comment"] == "Final."
    assert a_api.get(url).json()["comment"] == "Final."
    assert a_api.patch(url, json={"comment": ""}).status_code == 422
    assert s_api.delete(url).status_code == 403
    gone = a_api.delete(url)
    assert gone.status_code == 204 and gone.content == b""
    assert a_api.get(url).status_code == 404
    assert a_api.delete(url).status_code == 404


# ── Everything else ───────────────────────────────────────────────────────────

@pytest.mark.parametrize("path", ["/api/nope", "/api/admin", "/api/docs", "/api/openapi.json", "/api/users/1/secrets",
                                  "/api/torrent/search", "/api/torrent/details", "/api/movies/1/delete", "/api/comments/abc"])
def test_API_10_ELIM_3_unknown_routes_return_404(path):
    u = register("lost")
    r = u.bearer().get(path)
    assert r.status_code == 404 and is_json(r), (path, r.status_code)


@pytest.mark.parametrize("method,path", [("DELETE", "/api/movies"), ("PUT", "/api/movies/1"), ("POST", "/api/movies/1"),
                                         ("DELETE", "/api/users"), ("PUT", "/api/users/1"), ("DELETE", "/api/users/1"),
                                         ("PUT", "/api/comments/1"), ("POST", "/api/comments/1"), ("PATCH", "/api/comments"),
                                         ("PUT", "/api/oauth/token")])
def test_API_10_API_25_wrong_methods_return_405_with_allow(method, path):
    u = register("method")
    r = u.bearer().request(method, path, json={})
    assert r.status_code == 405 and is_json(r), (method, path, r.status_code)
    assert r.headers.get("allow")


def test_API_1_API_25_restful_evidence_verbs_status_codes_and_content_types(film):
    """Resources are nouns, verbs carry the action, codes follow RFC 9110."""
    u = register("rest")
    api = u.bearer()
    created = api.post(f"/api/movies/{film}/comments", json={"comment": "REST."})
    assert created.status_code == 201 and "location" in created.headers
    resource = created.headers["location"]
    path = resource[resource.index("/api/"):]
    assert api.get(path).status_code == 200
    assert api.patch(path, json={"comment": "REST!"}).status_code == 200
    assert api.delete(path).status_code == 204
    assert api.get(path).status_code == 404
    for r in (api.get("/api/users"), api.get("/api/comments"), httpx.get(f"{BASE_URL}/api/movies")):
        assert is_json(r)
    assert client().get("/api/users").status_code == 401
    # Same resource, same representation for repeated GETs (safe and idempotent).
    first, second = httpx.get(f"{BASE_URL}/api/movies/{film}").json(), httpx.get(f"{BASE_URL}/api/movies/{film}").json()
    assert first == second


"""II / V.1 security: SQL injection, HTML/JS injection, uploads."""
import io
import json

import httpx
import pytest
from PIL import Image

from conftest import BASE_URL, PASSWORD, client, db_one, ingest, register

SQLI = ["' OR '1'='1", "' OR 1=1 --", "admin'--", "\" OR \"\"=\"", "1; DROP TABLE users; --",
        "' UNION SELECT hashed_password FROM users --", "%' OR '%'='", "1' AND SLEEP(5)--", "') OR ('a'='a"]
XSS = ["<script>alert(1)</script>", "<img src=x onerror=alert(1)>", "\"><svg onload=alert(1)>", "javascript:alert(1)"]


def counts():
    return db_one("SELECT (SELECT count(*) FROM users), (SELECT count(*) FROM movies), (SELECT count(*) FROM comments)")


@pytest.fixture(scope="module")
def victim():
    return register("sqlvictim")


@pytest.mark.parametrize("payload", SQLI)
def test_GEN_15_ELIM_5_sql_injection_in_every_form(payload, victim):
    before = counts()
    http = client()
    # Login (identifier and password), with and without a real username.
    for identifier, password in ((payload, payload), (victim.username, payload), (payload, PASSWORD), (f"{victim.username}{payload}", PASSWORD)):
        r = http.post("/api/auth/login", json={"identifier": identifier, "password": password})
        assert r.status_code == 200 and r.json()["ok"] is False
    assert http.get("/api/auth/session").json()["authenticated"] is False
    # Registration: every field.
    for field in ("email", "username", "first_name", "last_name", "password"):
        body = {"email": "x@example.com", "username": "sqlx", "first_name": "Sql", "last_name": "Ix", "password": "Abcdef123", field: payload}
        r = http.post("/api/auth/register", json=body)
        assert r.status_code == 200
    # Forgot / reset password.
    assert http.post("/api/auth/forgot-password", json={"email": payload}).json()["ok"] is False
    assert http.post("/api/auth/reset-password", json={"token": payload, "new_password": "Abcdef123"}).json()["ok"] is False
    # OAuth token endpoint.
    assert httpx.post(f"{BASE_URL}/api/oauth/token", data={"client_id": payload, "client_secret": payload}).status_code == 401
    assert counts()[0] - before[0] <= 1  # at most the one legitimate "sqlx" registration


@pytest.mark.parametrize("payload", SQLI)
def test_GEN_15_ELIM_5_sql_injection_in_query_parameters_and_ids(payload, user):
    before = counts()
    for params in ({"q": payload}, {"genre": payload}, {"q": payload, "sort_by": "title"}):
        r = user.http.get("/api/movies/discover", params=params)
        assert r.status_code == 200
        assert all("bluray" not in m["id"] for m in r.json()["results"])
    assert user.http.get("/api/movies/discover", params={"sort_by": payload}).status_code == 422
    assert user.http.get("/api/movies/discover", params={"cursor": payload}).status_code == 422
    found = user.http.get("/api/users/search", params={"q": payload[:30]})
    assert found.status_code in (200, 422)
    if found.status_code == 200:
        assert all(payload[:30].lower() in m["username"].lower() for m in found.json())
    for path in (f"/api/users/{payload}", f"/api/movies/{payload}", f"/api/comments/{payload}", f"/api/users/profile/{payload}"):
        r = user.http.get(path)
        # 400: nginx itself refuses a malformed percent-encoded path.
        assert r.status_code in (200, 400, 404, 422)
        assert "hashed_password" not in r.text and "$2b$" not in r.text
    r = user.http.post(f"/api/movies/{payload}/watched-toggle", params={"source": "archive"}, json={})
    assert r.status_code < 500
    r = user.http.post("/api/movies/external/ingest", json={"source": "archive", "external_id": payload})
    assert r.json()["ok"] is False
    r = user.http.post("/api/torrent/sessions", json={"source": "archive", "external_id": payload})
    assert r.status_code == 422
    after = counts()
    assert after[0] == before[0] and after[2] == before[2]
    assert db_one("SELECT count(*) FROM users WHERE username = %s", user.username)[0] == 1


def test_GEN_15_sql_injection_in_comment_is_stored_as_text(user):
    movie_id = ingest(user.http, "rook-and-raven-1942")
    payload = "x'); DELETE FROM comments; --"
    r = user.http.post(f"/api/movies/{movie_id}/comments", json={"comment": payload})
    assert r.status_code == 201
    assert user.http.get(f"/api/comments/{r.json()['id']}").json()["comment"] == payload
    assert db_one("SELECT count(*) FROM comments")[0] >= 1


@pytest.mark.parametrize("payload", XSS)
def test_GEN_13_ELIM_4_html_and_script_refused_in_identity_fields(payload, user):
    for field in ("username", "first_name", "last_name"):
        assert client().post("/api/auth/register", json={"email": "xss@example.com", "username": "xssuser", "first_name": "Xs",
                                                         "last_name": "Ss", "password": "Abcdef123", field: payload}).json()["ok"] is False
        assert user.http.patch("/api/users/me", json={field: payload}).json()["ok"] is False
    me = user.http.get("/api/auth/session").json()["user"]
    assert payload not in str(me)


def test_GEN_13_stored_comment_xss_is_kept_as_inert_json_text(user):
    movie_id = ingest(user.http, "rook-and-raven-1942")
    payload = XSS[0] + XSS[1]
    r = user.http.post(f"/api/movies/{movie_id}/comments", json={"comment": payload})
    assert r.status_code == 201
    listing = user.http.get(f"/api/movies/{movie_id}/comments")
    assert listing.headers["content-type"].startswith("application/json")
    assert "nosniff" in listing.headers["x-content-type-options"]
    assert listing.json()[0]["comment"] == payload  # rendered as text by the page (see e2e GEN-13)


def test_GEN_13_reflected_search_is_json_not_html(user):
    r = user.http.get("/api/movies/discover", params={"q": XSS[0]})
    assert r.headers["content-type"].startswith("application/json") and r.json()["query"] == XSS[0]
    page = httpx.get(f"{BASE_URL}/home", params={"q": XSS[0]})
    assert XSS[0] not in page.text


def test_GEN_13_profile_picture_url_cannot_be_a_script(user):
    api = user.bearer()
    my_id = user.id
    for url in ("javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "http://evil.example/x.png", "/etc/passwd"):
        assert api.patch(f"/api/users/{my_id}", json={"profile_picture": url}).status_code == 422


def image_bytes(fmt="PNG", size=(16, 16)) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", size, (10, 120, 200)).save(out, fmt)
    return out.getvalue()


@pytest.mark.parametrize("name,content,mime", [
    ("evil.png", b"<?php system($_GET['c']); ?>", "image/png"),
    ("page.html", b"<html><script>alert(1)</script></html>", "text/html"),
    ("vector.svg", b'<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', "image/svg+xml"),
    ("fake.png", b"\x89PNG\r\n\x1a\n" + b"not really a png", "image/png"),
    ("empty.png", b"", "image/png"),
    ("doc.pdf", b"%PDF-1.4\n1 0 obj<<>>endobj", "application/pdf"),
])
def test_GEN_14_ELIM_6_upload_refuses_non_images(name, content, mime, user):
    r = user.http.post("/api/users/me/avatar", files={"file": (name, content, mime)})
    assert r.json()["ok"] is False
    assert user.http.get("/api/auth/session").json()["user"]["profile_picture"] is None


def test_GEN_14_ELIM_6_upload_refuses_oversized_and_huge_images(user):
    big = image_bytes() + b"\0" * (2 * 1024 * 1024)
    assert user.http.post("/api/users/me/avatar", files={"file": ("big.png", big, "image/png")}).json()["ok"] is False
    huge = image_bytes(size=(5000, 10))
    assert user.http.post("/api/users/me/avatar", files={"file": ("wide.png", huge, "image/png")}).json()["ok"] is False


@pytest.mark.parametrize("suffix", [b"<script>alert(1)</script>", b"<?php echo 1; ?>", b"PK\x03\x04polyglot-zip"])
def test_GEN_14_ELIM_6_polyglot_upload_is_reencoded_and_payload_dropped(suffix, user):
    polyglot = image_bytes() + suffix
    r = user.http.post("/api/users/me/avatar", files={"file": ("poly.png", polyglot, "image/png")})
    assert r.json()["ok"] is True
    served = httpx.get(f"{BASE_URL}{r.json()['profile_picture']}")
    assert served.headers["content-type"] == "image/png" and "nosniff" in served.headers["x-content-type-options"]
    assert suffix not in served.content
    Image.open(io.BytesIO(served.content)).verify()


@pytest.mark.parametrize("name", ["..%2F..%2Fetc%2Fpasswd", "..%2Fmain.py", "x.html", "%2e%2e%2fauth.py"])
def test_GEN_11_avatar_route_refuses_path_traversal(name):
    r = httpx.get(f"{BASE_URL}/api/users/avatars/{name}")
    assert r.status_code in (400, 404) and "root:" not in r.text and "import" not in r.text


def test_GEN_11_security_headers_and_cookie_flags():
    r = httpx.get(f"{BASE_URL}/login")
    assert r.headers["x-content-type-options"] == "nosniff" and r.headers["x-frame-options"] == "DENY"
    u = register("cookie")
    login = client().post("/api/auth/login", json={"identifier": u.username, "password": u.password})
    cookie = login.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie


# ── Hostile input never reaches a 500 ─────────────────────────────────────────
# Found by fuzzing every route: ids past Postgres' INTEGER range, a NUL byte
# (Postgres refuses it in text) and a lone surrogate (valid JSON, not UTF-8)
# each made a 500. A 500 is an error on the server: it must be a refusal.

NUL, SURROGATE = "ab\u0000cd", "\ud800"
HUGE_IDS = ["2147483648", "99999999999999999999"]


def no_server_error(response: httpx.Response) -> httpx.Response:
    assert response.status_code < 500, f"{response.request.method} {response.request.url} -> {response.status_code}"
    return response


@pytest.mark.parametrize("huge", HUGE_IDS)
def test_GEN_10_ELIM_3_ids_past_the_database_range_are_unknown_not_errors(huge, user):
    api = user.bearer()
    for method, path, body in [
        ("GET", f"/api/users/{huge}", None), ("PATCH", f"/api/users/{huge}", {"username": "zz"}),
        ("GET", f"/api/movies/{huge}", None), ("GET", f"/api/movies/{huge}/comments", None),
        ("POST", f"/api/movies/{huge}/comments", {"comment": "hi"}),
        ("GET", f"/api/comments/{huge}", None), ("PATCH", f"/api/comments/{huge}", {"comment": "x"}),
        ("DELETE", f"/api/comments/{huge}", None),
    ]:
        assert no_server_error(api.request(method, path, json=body)).status_code == 404
    for movie_id in (2**31, 2**63, 10**30):
        r = no_server_error(api.post("/api/comments", json={"comment": "hi", "movie_id": movie_id}))
        assert r.status_code == 422


def raw_json(obj) -> dict:
    """The body as an attacker sends it: json.dumps escapes a lone surrogate
    as \\ud800, which httpx's own json= cannot encode at all."""
    return {"content": json.dumps(obj), "headers": {"Content-Type": "application/json"}}


@pytest.mark.parametrize("bad", [NUL, SURROGATE], ids=["nul", "surrogate"])
def test_GEN_10_ELIM_6_text_postgres_cannot_store_is_refused(bad, user):
    movie_id = ingest(user.http, "aurora-harbor-1931")
    api = user.bearer()
    login = no_server_error(client().post("/api/auth/login", **raw_json({"identifier": bad, "password": PASSWORD})))
    assert login.json()["ok"] is False
    token = no_server_error(httpx.post(f"{BASE_URL}/api/oauth/token", **raw_json({"client_id": bad, "client_secret": PASSWORD})))
    assert token.status_code == 401
    for field in ("username", "email", "password", "profile_picture"):
        assert no_server_error(api.patch(f"/api/users/{user.id}", **raw_json({field: bad}))).status_code in (400, 422)
    assert no_server_error(api.post("/api/comments", **raw_json({"comment": bad, "movie_id": movie_id}))).status_code in (400, 422)
    assert no_server_error(api.post(f"/api/movies/{movie_id}/comments", **raw_json({"comment": bad}))).status_code in (400, 422)
    mine = api.post("/api/comments", json={"comment": "clean", "movie_id": movie_id}).json()
    assert no_server_error(api.patch(f"/api/comments/{mine['id']}", **raw_json({"comment": bad}))).status_code in (400, 422)
    assert api.get(f"/api/comments/{mine['id']}").json()["comment"] == "clean"
    for body in ({"watched": bad}, {"source": bad, "external_id": "x"}, {"source": "archive", "external_id": bad}):
        no_server_error(user.http.post("/api/movies/aurora-harbor-1931/watched-toggle", **raw_json(body)))
        no_server_error(user.http.post("/api/torrent/sessions", **raw_json(body)))
    # Nothing of it was stored.
    assert db_one("SELECT count(*) FROM comments WHERE author_id = %s AND content <> 'clean'", user.id)[0] == 0

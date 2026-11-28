"""III.1 registration, login, logout, password reset by e-mail (+ II validation, hashing)."""
import hashlib
from urllib.parse import parse_qs, urlparse

import httpx
import pytest

from conftest import BASE_URL, FRONTEND_URL, PASSWORD, client, db_one, link_in, mail_count, register, unique, wait_for_mail

REQUIRED = ["email", "username", "last_name", "first_name", "password"]


def body(**overrides):
    name = unique("reg")
    data = {"email": f"{name}@example.com", "username": name, "first_name": "Grace", "last_name": "Hopper",
            "password": PASSWORD}
    data.update(overrides)
    return data


@pytest.mark.parametrize("field", REQUIRED)
def test_UI_1_UI_2_UI_3_UI_4_UI_5_GEN_10_registration_requires_each_field(field):
    data = body()
    missing = {k: v for k, v in data.items() if k != field}
    r = client().post("/api/auth/register", json=missing)
    assert r.status_code == 200 and r.json()["ok"] is False and field in r.json()["detail"]
    blank = {**data, field: "   "}
    assert client().post("/api/auth/register", json=blank).json()["ok"] is False
    assert db_one("SELECT count(*) FROM users WHERE username = %s", data["username"])[0] == 0


def test_UI_1_UI_2_UI_3_UI_4_UI_5_registration_stores_every_field():
    data = body(first_name="Zoé", last_name="Saint-Exupéry")
    assert client().post("/api/auth/register", json=data).json()["ok"] is True
    row = db_one("SELECT email, username, first_name, last_name FROM users WHERE username = %s", data["username"])
    assert row == (data["email"], data["username"], "Zoé", "Saint-Exupéry")


@pytest.mark.parametrize("field,value", [
    ("email", "not-an-email"), ("email", "a@b"), ("username", "ab"), ("username", "<script>x</script>"),
    ("username", "has space"), ("first_name", "Ada2"), ("last_name", "<b>x</b>"), ("first_name", "x" * 51),
    ("password", "short1"), ("password", "lettersonly"), ("password", "1234567890"), ("password", "a1" * 65),
])
def test_GEN_10_ELIM_6_registration_rejects_invalid_values(field, value):
    data = body(**{field: value})
    assert client().post("/api/auth/register", json=data).json()["ok"] is False
    assert db_one("SELECT count(*) FROM users WHERE email = %s", data["email"])[0] == 0


def test_GEN_10_registration_rejects_duplicates_case_insensitively():
    first = register("dup")
    clash_email = body(email=first.email.upper())
    assert client().post("/api/auth/register", json=clash_email).json() == {"ok": False, "detail": "Email already registered"}
    clash_name = body(username=first.username.upper())
    assert client().post("/api/auth/register", json=clash_name).json() == {"ok": False, "detail": "Username already taken"}


def test_UI_6_GEN_12_ELIM_4_password_is_stored_hashed_never_in_plain_text():
    data = body(password="PlainText99")
    client().post("/api/auth/register", json=data)
    (stored,) = db_one("SELECT hashed_password FROM users WHERE username = %s", data["username"])
    assert stored != "PlainText99" and "PlainText99" not in stored
    assert stored.startswith(("$2b$", "$2a$", "$argon2")) and len(stored) >= 59
    with_same_password = body(password="PlainText99")
    client().post("/api/auth/register", json=with_same_password)
    (other,) = db_one("SELECT hashed_password FROM users WHERE username = %s", with_same_password["username"])
    assert other != stored  # salted
    # No column anywhere holds the plain password.
    (dump,) = db_one("SELECT row_to_json(u)::text FROM users u WHERE username = %s", data["username"])
    assert "PlainText99" not in dump


def test_UI_11_login_with_username_and_password():
    u = register("login")
    http = client()
    assert http.get("/api/auth/session").json()["authenticated"] is False
    r = http.post("/api/auth/login", json={"identifier": u.username, "password": u.password})
    assert r.json()["ok"] is True
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie
    session = http.get("/api/auth/session").json()
    assert session["authenticated"] is True and session["user"]["username"] == u.username


@pytest.mark.parametrize("identifier,password", [("{name}", "Wrong12345"), ("nobody-{name}", PASSWORD), ("{name}", ""), ("", PASSWORD)])
def test_UI_11_GEN_10_login_refuses_bad_credentials(identifier, password):
    u = register("badlogin")
    http = client()
    r = http.post("/api/auth/login", json={"identifier": identifier.format(name=u.username), "password": password})
    assert r.status_code == 200 and r.json()["ok"] is False
    assert "set-cookie" not in r.headers
    assert http.get("/api/auth/session").json()["authenticated"] is False


def test_UI_14_logout_ends_the_session_in_one_request(user):
    assert user.http.get("/api/auth/session").json()["authenticated"] is True
    r = user.http.post("/api/auth/logout")
    assert r.status_code == 200 and r.json()["ok"] is True
    assert user.http.get("/api/auth/session").json()["authenticated"] is False
    assert user.http.get("/api/users/me").status_code == 401


def test_UI_12_UI_13_password_reset_by_email():
    u = register("reset")
    http = client()
    r = http.post("/api/auth/forgot-password", json={"email": u.email})
    assert r.json()["ok"] is True
    mail = wait_for_mail(u.email)
    assert u.email in [to["Address"] for to in mail["To"]]
    link = link_in(mail["Text"])
    assert link.startswith(f"{FRONTEND_URL}/reset-password?token=")
    token = parse_qs(urlparse(link).query)["token"][0]

    # The link opens the reset page of the site.
    page = http.get(urlparse(link).path, params={"token": token})
    assert page.status_code == 200 and "text/html" in page.headers["content-type"]

    # Only a digest of the token is stored.
    (stored,) = db_one("SELECT password_reset_token FROM users WHERE username = %s", u.username)
    assert stored == hashlib.sha256(token.encode()).hexdigest()

    assert http.post("/api/auth/reset-password", json={"token": token, "new_password": "weak"}).json()["ok"] is False
    assert http.post("/api/auth/reset-password", json={"token": token, "new_password": "BrandNew2024"}).json()["ok"] is True
    # Single use.
    assert http.post("/api/auth/reset-password", json={"token": token, "new_password": "Another2024"}).json()["ok"] is False
    assert client().post("/api/auth/login", json={"identifier": u.username, "password": PASSWORD}).json()["ok"] is False
    assert client().post("/api/auth/login", json={"identifier": u.username, "password": "BrandNew2024"}).json()["ok"] is True


def test_UI_12_reset_for_unknown_email_answers_the_same_and_sends_nothing():
    address = f"{unique('ghost')}@example.com"
    r = client().post("/api/auth/forgot-password", json={"email": address})
    assert r.json() == {"ok": True, "message": "If this email is registered, you will receive a reset link."}
    assert mail_count(address) == 0


def test_UI_13_GEN_10_reset_refuses_forged_and_expired_tokens():
    u = register("expired")
    client().post("/api/auth/forgot-password", json={"email": u.email})
    token = parse_qs(urlparse(link_in(wait_for_mail(u.email)["Text"])).query)["token"][0]
    assert client().post("/api/auth/reset-password", json={"token": "forged", "new_password": "BrandNew2024"}).json()["ok"] is False
    db_one("UPDATE users SET password_reset_expires = now() - interval '1 minute' WHERE username = %s RETURNING id", u.username)
    assert client().post("/api/auth/reset-password", json={"token": token, "new_password": "BrandNew2024"}).json()["ok"] is False


# bcrypt reads at most 72 bytes and bcrypt 5 raises past that: an over-long
# password was a 500 on every route that takes one. Accented letters and emoji
# take several bytes each, so 40 "é" are 80 bytes in 41 characters.
LONG_PASSWORDS = ["a" * 72 + "1", "é" * 40 + "1", "💥" * 20 + "a1"]


@pytest.mark.parametrize("password", LONG_PASSWORDS, ids=["73-ascii", "81-bytes-accents", "82-bytes-emoji"])
def test_GEN_10_ELIM_6_password_past_bcrypt_limit_is_refused_never_a_500(password):
    data = body(password=password)
    r = client().post("/api/auth/register", json=data)
    assert r.status_code == 200 and r.json()["ok"] is False and "password" in r.json()["detail"]

    u = register("longpw").login()
    r = client().post("/api/auth/login", json={"identifier": u.username, "password": password})
    assert r.status_code == 200 and r.json()["ok"] is False  # wrong password, not an error
    r = httpx.post(f"{BASE_URL}/api/oauth/token", data={"client_id": u.username, "client_secret": password})
    assert r.status_code == 401
    r = u.http.post("/api/users/me/password", json={"current_password": password, "new_password": "Fine12345"})
    assert r.status_code < 500 and r.json().get("ok") is not True
    r = u.http.post("/api/users/me/password", json={"current_password": u.password, "new_password": password})
    assert r.status_code < 500 and r.json().get("ok") is not True
    r = u.bearer().patch(f"/api/users/{u.id}", json={"password": password})
    assert r.status_code == 422
    r = client().post("/api/auth/reset-password", json={"token": "x" * 40, "new_password": password})
    assert r.status_code == 200 and r.json()["ok"] is False
    # Still the old password.
    assert client().post("/api/auth/login", json={"identifier": u.username, "password": u.password}).json()["ok"] is True


def test_GEN_10_longest_allowed_password_works():
    password = "é" * 35 + "1a"  # 72 bytes exactly
    u = register("maxpw", password=password)
    assert client().post("/api/auth/login", json={"identifier": u.username, "password": password}).json()["ok"] is True

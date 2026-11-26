"""III.1 preferred language, profile edits, other users' profiles."""
import io

from PIL import Image

from conftest import PASSWORD, client, db_one, register, unique


def png(size=(32, 32), color=(200, 30, 30)) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", size, color).save(out, "PNG")
    return out.getvalue()


def test_UI_15_UI_16_preferred_language_defaults_to_english_and_can_be_changed():
    u = register("lang").login()  # registered without choosing a language
    assert u.http.get("/api/auth/session").json()["user"]["preferred_language"] == "en"
    assert db_one("SELECT preferred_language FROM users WHERE id = %s", u.id)[0] == "en"
    for language in ("fr", "es", "en"):
        r = u.http.patch("/api/users/me", json={"preferred_language": language})
        assert r.json()["ok"] is True
        assert u.http.get("/api/auth/session").json()["user"]["preferred_language"] == language
    assert u.http.patch("/api/users/me", json={"preferred_language": "xx"}).json()["ok"] is False
    chosen = register("langfr", language="fr").login()
    assert chosen.http.get("/api/auth/session").json()["user"]["preferred_language"] == "fr"


def test_UI_17_UI_19_user_can_modify_email_and_information(user):
    new_email = f"{unique('new')}@Example.com"
    new_name = unique("renamed")
    r = user.http.patch("/api/users/me", json={"email": new_email, "first_name": "Katherine", "last_name": "Johnson",
                                               "username": new_name})
    assert r.json()["ok"] is True
    me = user.http.get("/api/auth/session").json()["user"]
    assert (me["email"], me["first_name"], me["last_name"], me["username"]) == (new_email.lower(), "Katherine", "Johnson", new_name)
    # The new e-mail logs in.
    assert client().post("/api/auth/login", json={"identifier": new_email, "password": PASSWORD}).json()["ok"] is True


def test_UI_17_GEN_10_profile_edits_are_validated(user, other):
    for bad in ({"email": "nope"}, {"email": other.email}, {"username": other.username.upper()},
                {"first_name": "<img src=x>"}, {"username": "a b"}, {"last_name": ""}):
        assert user.http.patch("/api/users/me", json=bad).json()["ok"] is False, bad
    assert user.http.get("/api/auth/session").json()["user"]["email"] == user.email


def test_UI_18_user_can_change_profile_picture(user):
    r = user.http.post("/api/users/me/avatar", files={"file": ("me.png", png(), "image/png")})
    assert r.json()["ok"] is True
    picture = r.json()["profile_picture"]
    assert picture.startswith("/api/users/avatars/") and picture.endswith(".png")
    assert user.http.get("/api/auth/session").json()["user"]["profile_picture"] == picture
    image = client().get(picture)
    assert image.status_code == 200 and image.headers["content-type"] == "image/png"
    assert Image.open(io.BytesIO(image.content)).size == (32, 32)
    # Replacing it works too.
    second = user.http.post("/api/users/me/avatar", files={"file": ("me.jpg", png(color=(0, 0, 255)), "image/jpeg")})
    assert second.json()["ok"] is True and second.json()["profile_picture"] != picture


def test_UI_20_UI_21_UI_22_UI_23_other_profiles_show_picture_and_information_but_never_the_email(user, other):
    other.http.post("/api/users/me/avatar", files={"file": ("o.png", png(), "image/png")})
    r = user.http.get(f"/api/users/profile/{other.id}")
    profile = r.json()
    assert profile["ok"] is True
    assert profile["username"] == other.username
    assert profile["first_name"] == "Ada" and profile["last_name"] == "Lovelace"
    assert profile["profile_picture"].startswith("/api/users/avatars/")
    assert "email" not in profile and other.email not in r.text
    # Member search (used to find a profile) does not expose e-mails either.
    found = user.http.get("/api/users/search", params={"q": other.username[:8]}).json()
    assert any(m["id"] == other.id for m in found)
    assert other.email not in str(found)


def test_UI_20_unknown_profile_is_a_clean_answer(user):
    assert user.http.get("/api/users/profile/999999").json()["ok"] is False
    assert user.http.get("/api/users/profile/abc").json()["ok"] is False

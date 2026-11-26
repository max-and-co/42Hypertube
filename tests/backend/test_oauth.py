"""III.1 OmniAuth: the 42 strategy and GitHub, against the local stub provider."""
import os
from urllib.parse import parse_qs, urlparse

import httpx
import pytest

from conftest import BASE_URL, FRONTEND_URL, client, db_one, qa_tls

PROVIDERS = {
    "42": {"host": "api.intra.42.fr", "path": "/oauth/authorize", "client_id": os.environ["FT_CLIENT_ID"],
           "callback": os.environ["FT_REDIRECT_URI"], "email": "qa.ft.user@student.42.fr", "username": "qa_ft_user"},
    "github": {"host": "github.com", "path": "/login/oauth/authorize", "client_id": os.environ["GITHUB_CLIENT_ID"],
               "callback": os.environ["GITHUB_REDIRECT_URI"], "email": "qa.gh.user@example.com", "username": "qa-gh-user"},
}


def authorize(http: httpx.Client, provider: str) -> httpx.Response:
    r = http.get(f"/api/oauth/{provider}/login")
    assert r.status_code in (302, 307), r.text
    return r


def sign_in(provider: str) -> tuple[httpx.Client, httpx.Response]:
    """Browser-like round trip: app -> provider (stub) -> app callback."""
    http = client()
    start = authorize(http, provider)
    consent = httpx.get(start.headers["location"], verify=qa_tls(), follow_redirects=False)
    assert consent.status_code == 302
    back = urlparse(consent.headers["location"])
    assert f"{back.scheme}://{back.netloc}" == FRONTEND_URL
    callback = http.get(back.path, params=parse_qs(back.query))
    return http, callback


@pytest.mark.parametrize("provider", ["42", "github"])
def test_UI_7_UI_8_UI_9_UI_10_authorize_redirect_names_provider_client_and_callback(provider):
    spec = PROVIDERS[provider]
    http = client()
    r = authorize(http, provider)
    target = urlparse(r.headers["location"])
    query = parse_qs(target.query)
    assert target.scheme == "https" and target.hostname == spec["host"] and target.path == spec["path"]
    assert query["client_id"] == [spec["client_id"]]
    assert query["redirect_uri"] == [spec["callback"]]
    assert urlparse(spec["callback"]).path == f"/api/oauth/{provider}/callback"
    assert len(query["state"][0]) >= 32
    assert query["state"][0] in r.headers["set-cookie"] and "httponly" in r.headers["set-cookie"].lower()


@pytest.mark.parametrize("provider", ["42", "github"])
def test_UI_7_UI_8_UI_9_UI_10_callback_registers_then_logs_in_the_same_user(provider):
    spec = PROVIDERS[provider]
    http, callback = sign_in(provider)
    assert callback.status_code == 302 and callback.headers["location"] == f"{FRONTEND_URL}/home"
    session = http.get("/api/auth/session").json()
    assert session["authenticated"] is True
    assert session["user"]["email"] == spec["email"] and session["user"]["username"] == spec["username"]
    user_id = session["user"]["id"]
    row = db_one("SELECT oauth_provider, hashed_password, first_name, last_name FROM users WHERE id = %s", user_id)
    assert row[0] == provider and row[1] is None and row[2] and row[3]

    # Second time: logs in to the same account, no duplicate.
    again, _ = sign_in(provider)
    assert again.get("/api/auth/session").json()["user"]["id"] == user_id
    assert db_one("SELECT count(*) FROM users WHERE email = %s", spec["email"])[0] == 1


@pytest.mark.parametrize("provider", ["42", "github"])
def test_UI_7_GEN_11_callback_refuses_forged_state_or_denied_consent(provider):
    http = client()
    authorize(http, provider)
    for params in ({"code": "anything", "state": "forged"}, {"error": "access_denied"}, {"code": "", "state": ""}):
        r = http.get(f"/api/oauth/{provider}/callback", params=params)
        assert r.status_code == 302 and r.headers["location"] == f"{FRONTEND_URL}/login?error=oauth_failed"
        assert "access_token=" not in r.headers.get("set-cookie", "")
    assert http.get("/api/auth/session").json()["authenticated"] is False


def test_UI_8_oauth_login_page_offers_both_strategies():
    page = httpx.get(f"{BASE_URL}/login").text
    assert "/api/oauth/42/login" in page and "/api/oauth/github/login" in page

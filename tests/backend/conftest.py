"""Shared helpers for the backend suite.

Every test name carries the subject requirement IDs it covers
(test_UI_1_... -> UI-1); tests/tools/report.py maps results back to
tests/SUBJECT_MATRIX.md. Data is fixed: users are created by the tests, films
and ratings come from tests/stack/fakenet/catalog.py.
"""
import functools
import itertools
import os
import re
import ssl
import time
import uuid
from pathlib import Path

import httpx
import psycopg
import pytest

BASE_URL = os.environ.get("BASE_URL", "http://nginx")
FRONTEND_URL = os.environ["FRONTEND_URL"]
REPO = Path(os.environ.get("REPO", "/repo"))
OUT = Path(os.environ.get("OUT", "/out"))
MEDIA = Path("/qa-media")
CA = REPO / "tests/.qa/certs/ca.crt"
MAILPIT = "http://mailpit:8025"
PASSWORD = "Sesame1234"

_RUN = uuid.uuid4().hex[:6]
_counter = itertools.count(1)


def unique(prefix: str) -> str:
    return f"{prefix}{_RUN}{next(_counter)}"


@functools.cache
def qa_tls() -> ssl.SSLContext:
    """Trusts the QA certificate authority of the fake upstreams."""
    return ssl.create_default_context(cafile=str(CA))


def client(**kwargs) -> httpx.Client:
    return httpx.Client(base_url=BASE_URL, timeout=90.0, **kwargs)


class User:
    def __init__(self, username: str, email: str, password: str, language: str):
        self.username, self.email, self.password, self.language = username, email, password, language
        self.http = client()
        self.id: int | None = None

    def login(self) -> "User":
        r = self.http.post("/api/auth/login", json={"identifier": self.username, "password": self.password})
        assert r.json() == {"ok": True, "message": "Login successful"}, r.text
        self.id = self.http.get("/api/auth/session").json()["user"]["id"]
        return self

    def token(self) -> str:
        r = httpx.post(f"{BASE_URL}/api/oauth/token", data={"client_id": self.username, "client_secret": self.password})
        assert r.status_code == 200, r.text
        return r.json()["access_token"]

    def bearer(self) -> httpx.Client:
        return client(headers={"Authorization": f"Bearer {self.token()}"})


def register(prefix: str = "user", language: str | None = None, **overrides) -> User:
    name = unique(prefix)
    body = {"email": f"{name}@example.com", "username": name, "first_name": "Ada", "last_name": "Lovelace",
            "password": PASSWORD}
    if language:
        body["preferred_language"] = language
    body.update(overrides)
    r = client().post("/api/auth/register", json=body)
    assert r.json().get("ok") is True, r.text
    return User(body["username"], body["email"], body["password"], language or "en")


@pytest.fixture
def user() -> User:
    return register().login()


@pytest.fixture
def other() -> User:
    return register("other").login()


# ── Database (read for evidence, write only to inject time) ───────────────────

def db() -> psycopg.Connection:
    return psycopg.connect(host="db", dbname=os.environ["POSTGRES_DB"], user=os.environ["POSTGRES_USER"],
                           password=os.environ["POSTGRES_PASSWORD"], autocommit=True)


def db_one(sql: str, *params):
    with db() as conn:
        return conn.execute(sql, params).fetchone()


# ── Fakes ─────────────────────────────────────────────────────────────────────

def fake_log() -> list[dict]:
    return httpx.get("http://fakenet/__qa/log", headers={"Host": "fakenet"}).json()


def fake_clear() -> None:
    httpx.get("http://fakenet/__qa/clear", headers={"Host": "fakenet"})


def seeder() -> dict:
    return httpx.get("http://fakenet/__qa/health", headers={"Host": "fakenet"}).json()["seeding"]


def fixture_bytes(ident: str, name: str) -> bytes:
    """The fixture file as the source publishes it (fake archive.org)."""
    r = httpx.get(f"https://archive.org/download/{ident}/{name}", verify=qa_tls(), timeout=60)
    r.raise_for_status()
    return r.content


def wait_for_mail(to: str, timeout: float = 30) -> dict:
    deadline = time.time() + timeout
    while time.time() < deadline:
        found = httpx.get(f"{MAILPIT}/api/v1/search", params={"query": f"to:{to}"}).json()
        if found.get("messages"):
            return httpx.get(f"{MAILPIT}/api/v1/message/{found['messages'][0]['ID']}").json()
        time.sleep(0.5)
    raise AssertionError(f"no mail for {to} within {timeout}s")


def mail_count(to: str) -> int:
    return len(httpx.get(f"{MAILPIT}/api/v1/search", params={"query": f"to:{to}"}).json().get("messages") or [])


def link_in(text: str) -> str:
    match = re.search(r"https?://\S+", text)
    assert match, text
    return match.group(0)


# ── Films ─────────────────────────────────────────────────────────────────────

def ingest(http: httpx.Client, ident: str, source: str = "archive") -> int:
    r = http.post("/api/movies/external/ingest", json={"source": source, "external_id": ident})
    assert r.status_code == 201 and r.json().get("ok") is True, r.text
    return r.json()["movie_id"]


def open_session(http: httpx.Client, ident: str) -> dict:
    ingest(http, ident)
    r = http.post("/api/torrent/sessions", json={"source": "archive", "external_id": ident})
    assert r.status_code == 200, r.text
    return r.json()


def wait_session(http: httpx.Client, session_id: str, done, timeout: float = 120, every: float = 0.5) -> dict:
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        last = http.get(f"/api/torrent/sessions/{session_id}").json()
        assert last["status"] != "error", last
        if done(last):
            return last
        time.sleep(every)
    raise AssertionError(f"session never reached the expected state: {last}")

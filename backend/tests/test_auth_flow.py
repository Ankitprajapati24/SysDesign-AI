"""End-to-end auth, session and limit checks through the real FastAPI app."""
import uuid

import pytest
from fastapi.testclient import TestClient

from backend.app.core import rate_limit
from backend.app.core.config import settings
from backend.app.routes import auth as auth_routes
from backend.app.services import design_pipeline
from backend.main import app
from backend.tests.sample_models import FOOD_DELIVERY, FOOD_DELIVERY_HLD

assert settings.DATABASE_URL.startswith("sqlite:///"), "tests must use the throwaway database"

client = TestClient(app)


@pytest.fixture(autouse=True)
def _fresh_rate_limits():
    rate_limit._hits.clear() if hasattr(rate_limit, "_hits") else None
    yield


def _signup(password="password123"):
    email = f"u{uuid.uuid4().hex[:8]}@Example.com"
    assert client.post("/api/auth/register", json={"email": email, "password": password}).status_code == 201
    tokens = client.post("/api/auth/login", json={"email": email.lower(), "password": password}).json()
    return email.lower(), tokens


def _auth(tokens):
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def test_email_is_case_insensitive():
    email, _ = _signup()
    r = client.post("/api/auth/login", json={"email": email.upper(), "password": "password123"})
    assert r.status_code == 200
    r = client.post("/api/auth/register", json={"email": email.upper(), "password": "password123"})
    assert r.status_code == 400


def test_refresh_rotates_and_logout_revokes_via_body():
    _, tokens = _signup()
    r = client.post("/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert r.status_code == 200
    new = r.json()
    # the old refresh token cannot be reused
    assert client.post("/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401
    assert client.post("/api/auth/logout", json={"refresh_token": new["refresh_token"]}).status_code == 200
    assert client.post("/api/auth/refresh", json={"refresh_token": new["refresh_token"]}).status_code == 401


def _send(email):
    return client.post("/api/auth/forgot-password", json={"email": email})


def _verify(email, code):
    return client.post("/api/auth/verify-reset-code", json={"email": email, "code": code})


def _reset(reset_token, password="brand-new-pass"):
    return client.post("/api/auth/reset-password", json={"reset_token": reset_token, "password": password})


def _wrong(code):
    return f"{(int(code) + 1) % 1_000_000:06d}"


@pytest.fixture
def outbox(monkeypatch):
    sent = []
    monkeypatch.setattr(auth_routes, "send_password_reset", lambda to, code: sent.append((to, code)) or True)
    return sent


def test_unregistered_email_is_told(outbox):
    r = _send("nobody@example.com")
    assert r.status_code == 404 and "No ArcFlow account" in r.json()["detail"] and not outbox
    guest = client.post("/api/auth/guest?name=Tester").json()
    me = client.get("/api/auth/me", headers=_auth(guest)).json()
    assert _send(me["email"]).status_code == 404 and not outbox


def test_full_otp_reset_flow(outbox):
    email, tokens = _signup()
    r = _send(email.upper())
    assert r.status_code == 200 and r.json()["resend_after"] == 60
    to, code = outbox[0]
    assert to == email and len(code) == 6 and code.isdigit()

    # password can't be set without a verified code
    assert _reset("x" * 40).status_code == 400
    assert _verify(email, "12a456").status_code == 422
    r = _verify(email, _wrong(code))
    assert r.status_code == 400 and r.json()["detail"] == "Incorrect code. 4 tries left."
    # pasted with a space: accepted, gives a reset token
    r = _verify(email, f"{code[:3]} {code[3:]}")
    assert r.status_code == 200
    reset_token = r.json()["reset_token"]
    # the code can't be used twice
    assert _verify(email, code).status_code == 400
    # a normal access token is not a reset token
    assert _reset(tokens["access_token"]).status_code == 400

    assert _reset(reset_token, "short").status_code == 422
    assert _reset(reset_token).status_code == 200
    # the reset token works once
    assert _reset(reset_token, "another-pass1").status_code == 400
    # old password fails, new works
    assert client.post("/api/auth/login", json={"email": email, "password": "password123"}).status_code == 400
    assert client.post("/api/auth/login", json={"email": email, "password": "brand-new-pass"}).status_code == 200
    # every existing session is signed out
    assert client.get("/api/auth/me", headers=_auth(tokens)).status_code == 401
    assert client.post("/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401


def test_resend_waits_a_minute_and_replaces_the_code(outbox):
    email, _ = _signup()
    assert _send(email).status_code == 200
    r = _send(email)
    assert r.status_code == 429 and "wait a minute" in r.json()["detail"]
    rate_limit._hits.pop(f"forgot:wait:{email}")  # pretend the minute passed
    assert _send(email).status_code == 200
    first, second = outbox[0][1], outbox[1][1]
    if first != second:  # 1-in-a-million chance they match
        assert _verify(email, first).status_code == 400
    assert _verify(email, second).status_code == 200


def test_five_wrong_codes_cancel_the_code(outbox):
    email, tokens = _signup()
    _send(email)
    code = outbox[0][1]
    for left in (4, 3, 2, 1):
        assert _verify(email, _wrong(code)).json()["detail"].startswith(f"Incorrect code. {left} tr")
    assert "Too many" in _verify(email, _wrong(code)).json()["detail"]
    # even the right code no longer works
    assert _verify(email, code).status_code == 400
    # wrong tries don't use up the AI quota
    assert client.get("/api/auth/usage", headers=_auth(tokens)).json()["ai_used"] == 0


def test_expired_code_is_rejected(outbox, monkeypatch):
    monkeypatch.setattr(settings, "PASSWORD_RESET_MINUTES", -1)
    email, _ = _signup()
    _send(email)
    r = _verify(email, outbox[0][1])
    assert r.status_code == 400 and "expired" in r.json()["detail"]


def test_email_failure_is_reported(monkeypatch):
    monkeypatch.setattr(auth_routes, "send_password_reset", lambda to, code: False)
    email, _ = _signup()
    assert _send(email).status_code == 502


def _fake_llm(monkeypatch):
    import json
    payload = json.dumps({
        "model": {**FOOD_DELIVERY, **FOOD_DELIVERY_HLD},
        "sequence_diagram_mermaid": "sequenceDiagram\n  A->>B: hi",
        "flowchart_mermaid": "flowchart TD\n  a --> b",
        "activity_diagram_mermaid": "flowchart TD\n  a --> b",
        "dfd_mermaid": "flowchart LR\n  a --> b",
    })
    monkeypatch.setattr(design_pipeline, "PROVIDERS", (("Fake", lambda prompt: payload),))


def test_daily_ai_limit_and_project_limit_for_guest(monkeypatch):
    _fake_llm(monkeypatch)
    monkeypatch.setattr(settings, "DAILY_AI_LIMIT_GUEST", 2)
    monkeypatch.setattr(settings, "MAX_PROJECTS_GUEST", 1)
    guest = client.post("/api/auth/guest?name=Limits").json()
    h = _auth(guest)

    usage = client.get("/api/auth/usage", headers=h).json()
    assert usage["ai_used"] == 0 and usage["ai_limit"] == 2 and usage["project_limit"] == 1

    r = client.post("/api/generate", json={"description": "A food delivery app for a small town"}, headers=h)
    assert r.status_code == 200, r.text
    pid = r.json()["Project ID"]

    # project limit reached: a second generate is refused before calling the AI
    r = client.post("/api/generate", json={"description": "Another app for testing limits"}, headers=h)
    assert r.status_code == 403 and "limit of 1 projects" in r.json()["detail"]
    r = client.post("/api/projects/", json={"title": "manual"}, headers=h)
    assert r.status_code == 403

    # edits use the AI allowance
    r = client.post(f"/api/projects/{pid}/edit", json={"instruction": "add a wallet"}, headers=h)
    assert r.status_code == 200, r.text
    r = client.post(f"/api/projects/{pid}/edit", json={"instruction": "add a coupon"}, headers=h)
    assert r.status_code == 429 and "Sign up" in r.json()["detail"]

    usage = client.get("/api/auth/usage", headers=h).json()
    assert usage["ai_used"] == 2 and usage["projects"] == 1 and usage["ai_resets_at"]


def test_admin_is_unlimited():
    from backend.app.core.database import SessionLocal
    from backend.app.db_models.user import User
    email, tokens = _signup()
    db = SessionLocal()
    db.query(User).filter(User.email == email).update({"role": "admin"})
    db.commit()
    db.close()
    usage = client.get("/api/auth/usage", headers=_auth(tokens)).json()
    assert usage["ai_limit"] is None and usage["project_limit"] is None

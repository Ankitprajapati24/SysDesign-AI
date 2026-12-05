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


def _reset(email, code, password="brand-new-pass"):
    return client.post("/api/auth/reset-password", json={"email": email, "code": code, "password": password})


def _wrong(code):
    return f"{(int(code) + 1) % 1_000_000:06d}"


def test_forgot_and_reset_password(monkeypatch):
    sent = []
    monkeypatch.setattr(auth_routes, "send_password_reset", lambda to, code: sent.append((to, code)))
    email, tokens = _signup()

    # unknown email: same answer, nothing sent
    r = client.post("/api/auth/forgot-password", json={"email": "nobody@example.com"})
    assert r.status_code == 200 and not sent
    r2 = client.post("/api/auth/forgot-password", json={"email": email.upper()})
    assert r2.json() == r.json() and len(sent) == 1
    to, code = sent[0]
    assert to == email and len(code) == 6 and code.isdigit()

    assert _reset(email, code, "short").status_code == 422
    assert _reset(email, "12345").status_code == 422
    assert _reset(email, "12a456").status_code == 422
    # wrong code or wrong email is rejected
    assert _reset(email, _wrong(code)).status_code == 400
    assert _reset("nobody@example.com", code).status_code == 400
    # pasted with a space, email in another case: accepted
    r = _reset(email.upper(), f"{code[:3]} {code[3:]}")
    assert r.status_code == 200
    # code is single use
    assert _reset(email, code, "another-pass1").status_code == 400
    # old password fails, new works
    assert client.post("/api/auth/login", json={"email": email, "password": "password123"}).status_code == 400
    assert client.post("/api/auth/login", json={"email": email, "password": "brand-new-pass"}).status_code == 200
    # every existing session is signed out
    assert client.get("/api/auth/me", headers=_auth(tokens)).status_code == 401
    assert client.post("/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401


def test_newest_reset_code_replaces_older(monkeypatch):
    sent = []
    monkeypatch.setattr(auth_routes, "send_password_reset", lambda to, code: sent.append(code))
    email, _ = _signup()
    client.post("/api/auth/forgot-password", json={"email": email})
    client.post("/api/auth/forgot-password", json={"email": email})
    first, second = sent
    if first != second:  # 1-in-a-million chance they match
        assert _reset(email, first).status_code == 400
    assert _reset(email, second).status_code == 200


def test_five_wrong_codes_cancel_the_code(monkeypatch):
    sent = []
    monkeypatch.setattr(auth_routes, "send_password_reset", lambda to, code: sent.append(code))
    email, tokens = _signup()
    client.post("/api/auth/forgot-password", json={"email": email})
    code = sent[0]
    for _ in range(4):
        assert "wrong" in _reset(email, _wrong(code)).json()["detail"]
    assert "Too many" in _reset(email, _wrong(code)).json()["detail"]
    # even the right code no longer works
    assert _reset(email, code).status_code == 400
    # wrong tries don't use up the AI quota
    assert client.get("/api/auth/usage", headers=_auth(tokens)).json()["ai_used"] == 0
    # a new code works
    client.post("/api/auth/forgot-password", json={"email": email})
    assert _reset(email, sent[1]).status_code == 200


def test_expired_code_is_rejected(monkeypatch):
    sent = []
    monkeypatch.setattr(auth_routes, "send_password_reset", lambda to, code: sent.append(code))
    monkeypatch.setattr(settings, "PASSWORD_RESET_MINUTES", -1)
    email, _ = _signup()
    client.post("/api/auth/forgot-password", json={"email": email})
    assert _reset(email, sent[0]).status_code == 400


def test_guest_has_no_reset(monkeypatch):
    sent = []
    monkeypatch.setattr(auth_routes, "send_password_reset", lambda to, code: sent.append(code))
    guest = client.post("/api/auth/guest?name=Tester").json()
    me = client.get("/api/auth/me", headers=_auth(guest)).json()
    client.post("/api/auth/forgot-password", json={"email": me["email"]})
    assert not sent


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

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


def test_forgot_and_reset_password(monkeypatch):
    sent = []
    monkeypatch.setattr(auth_routes, "send_password_reset", lambda to, link: sent.append((to, link)))
    email, tokens = _signup()

    # unknown email: same answer, nothing sent
    r = client.post("/api/auth/forgot-password", json={"email": "nobody@example.com"})
    assert r.status_code == 200 and not sent
    r2 = client.post("/api/auth/forgot-password", json={"email": email.upper()})
    assert r2.json() == r.json() and len(sent) == 1
    to, link = sent[0]
    assert to == email and link.startswith("http://localhost:3000/reset-password?token=")
    raw = link.split("token=")[1]

    assert client.post("/api/auth/reset-password", json={"token": raw, "password": "short"}).status_code == 422
    r = client.post("/api/auth/reset-password", json={"token": raw, "password": "brand-new-pass"})
    assert r.status_code == 200
    # link is single use
    assert client.post("/api/auth/reset-password", json={"token": raw, "password": "another-pass1"}).status_code == 400
    # old password fails, new works
    assert client.post("/api/auth/login", json={"email": email, "password": "password123"}).status_code == 400
    assert client.post("/api/auth/login", json={"email": email, "password": "brand-new-pass"}).status_code == 200
    # every existing session is signed out
    assert client.get("/api/auth/me", headers=_auth(tokens)).status_code == 401
    assert client.post("/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401


def test_newest_reset_link_replaces_older(monkeypatch):
    sent = []
    monkeypatch.setattr(auth_routes, "send_password_reset", lambda to, link: sent.append(link))
    email, _ = _signup()
    client.post("/api/auth/forgot-password", json={"email": email})
    client.post("/api/auth/forgot-password", json={"email": email})
    first, second = (l.split("token=")[1] for l in sent)
    assert client.post("/api/auth/reset-password", json={"token": first, "password": "brand-new-pass"}).status_code == 400
    assert client.post("/api/auth/reset-password", json={"token": second, "password": "brand-new-pass"}).status_code == 200


def test_guest_has_no_reset(monkeypatch):
    sent = []
    monkeypatch.setattr(auth_routes, "send_password_reset", lambda to, link: sent.append(link))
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

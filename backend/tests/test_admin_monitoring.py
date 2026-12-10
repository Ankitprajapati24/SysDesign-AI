"""Owner monitoring: failed generations become admin reports (with an email at most
every 30 minutes), every user report emails the owner, and admins can open a
user's project read-only."""
import json
import uuid

import pytest
from fastapi.testclient import TestClient

from backend.app.core import rate_limit
from backend.app.core.config import settings
from backend.app.core.database import SessionLocal
from backend.app.db_models.user import User
from backend.app.routes import feedback as fb_routes
from backend.app.services import design_pipeline
from backend.main import app
from backend.tests.sample_models import FOOD_DELIVERY, FOOD_DELIVERY_HLD

client = TestClient(app)


@pytest.fixture(autouse=True)
def _fresh_rate_limits():
    rate_limit._hits.clear()
    yield


@pytest.fixture
def alerts(monkeypatch):
    sent = []
    record = lambda subject, lines: sent.append((subject, lines)) or True

    class NowThread:  # run the "background" email immediately in tests
        def __init__(self, target, args=(), daemon=None):
            self.target, self.args = target, args

        def start(self):
            self.target(*self.args)

    from backend.app.services import email as email_service, feedback_service
    monkeypatch.setattr(email_service, "send_admin_alert", record)
    monkeypatch.setattr(feedback_service.threading, "Thread", NowThread)
    monkeypatch.setattr(fb_routes, "send_admin_alert", record)
    return sent


def _user(role="user"):
    email = f"m{uuid.uuid4().hex[:8]}@example.com"
    client.post("/api/auth/register", json={"email": email, "password": "password123"})
    if role != "user":
        db = SessionLocal()
        db.query(User).filter(User.email == email).update({"role": role})
        db.commit()
        db.close()
    t = client.post("/api/auth/login", json={"email": email, "password": "password123"}).json()
    return email, {"Authorization": f"Bearer {t['access_token']}"}


def _failing_ai(monkeypatch, message="model returned invalid JSON"):
    def boom(prompt):
        raise ValueError(message)
    monkeypatch.setattr(design_pipeline, "PROVIDERS", (("Fake", boom),))


def test_failed_generation_is_reported_to_admin(monkeypatch, alerts):
    _failing_ai(monkeypatch)
    email, h = _user()
    _, admin = _user("admin")
    r = client.post("/api/generate", json={"description": "A hospital booking system for a clinic"}, headers=h)
    assert r.status_code == 502

    items = client.get("/api/feedback/admin/reports?source=server", headers=admin).json()["items"]
    row = next(i for i in items if "Generation failed" in i["summary"] and i["user_email"] == email)
    d = client.get(f"/api/feedback/admin/reports/{row['id']}", headers=admin).json()
    assert "A hospital booking system for a clinic" in d["error_details"]
    assert "model returned invalid JSON" in d["error_details"]

    assert len(alerts) == 1 and "generation failed" in alerts[0][0]
    assert any(email in line for line in alerts[0][1])

    # a second failure is still recorded, but the owner isn't emailed again for 30 minutes
    client.post("/api/generate", json={"description": "Another hospital booking system"}, headers=h)
    assert len(alerts) == 1
    items = client.get("/api/feedback/admin/reports?source=server", headers=admin).json()["items"]
    assert sum(1 for i in items if i["user_email"] == email) == 2


def test_every_user_report_emails_the_owner(alerts):
    email, h = _user()
    r = client.post("/api/feedback", json={"kind": "bug", "message": "Export to Word does nothing", "context": {"page": "/app"}},
                    headers=h)
    assert r.status_code == 201
    subject, lines = alerts[-1]
    assert f"#{r.json()['id']}" in subject and any(email in l for l in lines)
    assert any("Export to Word does nothing" in l for l in lines)
    # automatic browser errors don't email (they can come in bursts)
    n = len(alerts)
    client.post("/api/feedback", json={"source": "auto", "context": {"error_message": "TypeError: x is undefined"}})
    assert len(alerts) == n


def test_admin_alert_needs_an_address(monkeypatch):
    from backend.app.services import email as email_service
    monkeypatch.setattr(settings, "ADMIN_NOTIFY_EMAIL", None)
    assert email_service.send_admin_alert("x", ["y"]) is False


def test_admin_can_open_a_users_project_read_only(monkeypatch):
    payload = json.dumps({"model": {**FOOD_DELIVERY, **FOOD_DELIVERY_HLD},
                          "sequence_diagram_mermaid": "sequenceDiagram\n  A->>B: hi",
                          "flowchart_mermaid": "flowchart TD\n  a --> b",
                          "activity_diagram_mermaid": "flowchart TD\n  a --> b",
                          "dfd_mermaid": "flowchart LR\n  a --> b"})
    monkeypatch.setattr(design_pipeline, "PROVIDERS", (("Fake", lambda prompt: payload),))
    email, h = _user()
    pid = client.post("/api/generate", json={"description": "A food delivery app for a small town"}, headers=h).json()["Project ID"]
    _, admin = _user("admin")

    listed = client.get(f"/api/admin/projects?q={email}", headers=admin).json()["data"]["items"]
    assert [p["id"] for p in listed] == [pid]
    d = client.get(f"/api/admin/projects/{pid}", headers=admin).json()["data"]
    assert d["owner_email"] == email and d["description"] == "A food delivery app for a small town"
    assert "srs" in d["artifacts"] and isinstance(d["chat"], list)

    # other users can't
    _, other = _user()
    assert client.get(f"/api/admin/projects/{pid}", headers=other).status_code == 403


def test_failed_chat_is_reported_too(monkeypatch, alerts):
    from backend.app.services import chat_service
    def boom(*a, **k):
        raise chat_service.ChatFailed("Gemini: 500 internal | Groq: timeout")
    monkeypatch.setattr(chat_service, "chat", boom)
    email, h = _user()
    _, admin = _user("admin")
    r = client.post("/api/chat", json={"message": "Design a parking lot booking system"}, headers=h)
    assert r.status_code == 503
    items = client.get("/api/feedback/admin/reports?source=server", headers=admin).json()["items"]
    row = next(i for i in items if i["user_email"] == email)
    d = client.get(f"/api/feedback/admin/reports/{row['id']}", headers=admin).json()
    assert "Design a parking lot booking system" in d["error_details"] and "Groq: timeout" in d["error_details"]
    assert alerts and "chat failed" in alerts[-1][0]

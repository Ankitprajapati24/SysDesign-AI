"""Feedback & bug reports: submit, context, grouping, redaction, server crashes,
admin inbox, replies, fixed email, rating, and access control."""
import uuid

import pytest
from fastapi.testclient import TestClient

from backend.app.core import rate_limit
from backend.app.core.database import SessionLocal
from backend.app.db_models.user import User
from backend.app.routes import feedback as fb_routes
from backend.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def _fresh_rate_limits():
    rate_limit._hits.clear()
    yield


@pytest.fixture
def outbox(monkeypatch):
    sent = []
    monkeypatch.setattr(fb_routes, "send_feedback_fixed", lambda to, rid, summary: sent.append(("fixed", to, rid)) or True)
    monkeypatch.setattr(fb_routes, "send_feedback_reply", lambda to, rid, body: sent.append(("reply", to, body)) or True)
    return sent


def _user(role="user"):
    email = f"f{uuid.uuid4().hex[:8]}@example.com"
    client.post("/api/auth/register", json={"email": email, "password": "password123"})
    if role != "user":
        db = SessionLocal()
        db.query(User).filter(User.email == email).update({"role": role})
        db.commit()
        db.close()
    t = client.post("/api/auth/login", json={"email": email, "password": "password123"}).json()
    return email, {"Authorization": f"Bearer {t['access_token']}"}


CONTEXT = {
    "page": "/app", "action": "clicked Generate",
    "error_message": "Request failed with status 500",
    "breadcrumbs": [{"t": "2026-12-05T10:00:00Z", "type": "click", "msg": "Generate"},
                    {"t": "2026-12-05T10:00:01Z", "type": "api", "msg": "POST /api/generate → 500"}],
    "timezone": "Asia/Kolkata", "client_time": "2026-12-05 15:30:01", "screen": "1440x900", "app_version": "0.1.0",
}


def _submit(h=None, **body):
    return client.post("/api/feedback", json=body, headers=h or {}, )


def test_signed_in_report_keeps_full_context():
    email, h = _user()
    _, admin = _user("admin")
    r = _submit(h, kind="bug", message="Generate failed for my app", context=CONTEXT)
    assert r.status_code == 201
    d = client.get(f"/api/feedback/admin/reports/{r.json()['id']}", headers=admin).json()
    assert d["user"]["email"] == email and d["contact_email"] == email
    assert d["page"] == "/app" and d["action"] == "clicked Generate" and d["timezone"] == "Asia/Kolkata"
    assert d["ip"] and d["user_agent"] and len(d["breadcrumbs"]) == 2 and d["status"] == "new"


def test_signed_out_report_and_validation():
    assert _submit(kind="idea", message="hi").status_code == 422  # too short
    assert _submit(kind="nope", message="a valid message").status_code == 422
    r = _submit(kind="idea", message="Please add dark PDF export", contact_email="someone@example.com")
    assert r.status_code == 201


def test_secrets_are_redacted():
    _, admin = _user("admin")
    ctx = dict(CONTEXT, error_details='token=abc123 Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig12345678',
               action='password: hunter2')
    rid = _submit(kind="bug", message="My password=hunter2 doesn't work", context=ctx).json()["id"]
    d = client.get(f"/api/feedback/admin/reports/{rid}", headers=admin).json()
    blob = str(d)
    assert "hunter2" not in blob and "abc123" not in blob and "eyJhbGci" not in blob


def test_repeated_automatic_errors_are_grouped():
    _, admin = _user("admin")
    ctx = dict(CONTEXT, error_message="TypeError: cannot read 'x' of undefined at line 120")
    first = _submit(source="auto", context=ctx).json()["id"]
    ctx2 = dict(ctx, error_message="TypeError: cannot read 'x' of undefined at line 121")  # numbers differ
    second = _submit(source="auto", context=ctx2).json()["id"]
    assert first == second
    d = client.get(f"/api/feedback/admin/reports/{first}", headers=admin).json()
    assert d["occurrences"] == 2 and d["kind"] == "error" and d["source"] == "auto"
    assert _submit(source="auto", context={"page": "/app"}).status_code == 422  # needs an error message


def test_server_crash_is_recorded(monkeypatch):
    _, admin = _user("admin")

    def boom():
        raise RuntimeError("database exploded")
    app.add_api_route("/api/_test_boom", boom)
    try:
        r = client.get("/api/_test_boom?token=supersecret")
        assert r.status_code == 500
        client.get("/api/_test_boom")
    finally:
        app.router.routes = [rt for rt in app.router.routes if getattr(rt, "path", "") != "/api/_test_boom"]
    items = client.get("/api/feedback/admin/reports?source=server", headers=admin).json()["items"]
    hit = [i for i in items if i["page"] == "/api/_test_boom"]
    assert len(hit) == 1 and hit[0]["occurrences"] == 2
    d = client.get(f"/api/feedback/admin/reports/{hit[0]['id']}", headers=admin).json()
    assert "database exploded" in d["error_message"] and "supersecret" not in str(d)


def test_only_admins_see_the_inbox():
    _, h = _user()
    assert client.get("/api/feedback/admin/reports", headers=h).status_code == 403
    assert client.get("/api/feedback/admin/reports").status_code == 401


def test_full_loop_reply_fixed_rating(outbox):
    email, h = _user()
    _, admin = _user("admin")
    rid = _submit(h, kind="bug", message="PDF export cuts off the diagram", context=CONTEXT).json()["id"]

    # admin replies → status in progress, user emailed, unread badge
    r = client.post(f"/api/feedback/admin/reports/{rid}/reply", json={"body": "Thanks, looking into it"}, headers=admin)
    assert r.json() == {"status": "in_progress", "emailed": True}
    assert outbox[-1] == ("reply", email, "Thanks, looking into it")
    assert client.get("/api/feedback/unread", headers=h).json()["count"] == 1

    # user sees it in "My reports" (and that clears the badge), and answers
    mine = client.get("/api/feedback/mine", headers=h).json()
    assert mine[0]["messages"][0]["body"] == "Thanks, looking into it"
    assert client.get("/api/feedback/unread", headers=h).json()["count"] == 0
    assert client.post(f"/api/feedback/{rid}/reply", json={"body": "It happens on Chrome"}, headers=h).status_code == 200

    # can't rate before it's fixed
    assert client.post(f"/api/feedback/{rid}/rate", json={"rating": "up"}, headers=h).status_code == 400

    # admin marks fixed → user emailed
    r = client.patch(f"/api/feedback/admin/reports/{rid}", json={"status": "fixed", "admin_note": "fixed in v0.2"}, headers=admin)
    assert r.json() == {"status": "fixed", "emailed": True} and outbox[-1][:2] == ("fixed", email)

    # 👎 reopens it; 👍 after the next fix is kept
    client.post(f"/api/feedback/{rid}/rate", json={"rating": "down", "comment": "still broken"}, headers=h)
    d = client.get(f"/api/feedback/admin/reports/{rid}", headers=admin).json()
    assert d["status"] == "in_progress" and d["rating"] == "down" and d["rating_comment"] == "still broken"
    client.patch(f"/api/feedback/admin/reports/{rid}", json={"status": "fixed"}, headers=admin)
    client.post(f"/api/feedback/{rid}/rate", json={"rating": "up"}, headers=h)
    d = client.get(f"/api/feedback/admin/reports/{rid}", headers=admin).json()
    assert d["status"] == "fixed" and d["rating"] == "up" and d["admin_note"] == "fixed in v0.2"
    assert [m["author"] for m in d["messages"]] == ["admin", "user"]


def test_users_cannot_touch_other_peoples_reports():
    _, alice = _user()
    _, bob = _user()
    rid = _submit(alice, kind="bug", message="Alice's private problem").json()["id"]
    assert client.post(f"/api/feedback/{rid}/reply", json={"body": "hi"}, headers=bob).status_code == 404
    assert client.post(f"/api/feedback/{rid}/rate", json={"rating": "up"}, headers=bob).status_code == 404
    assert client.get("/api/feedback/mine", headers=bob).json() == []


def test_admin_filters_and_counts():
    _, admin = _user("admin")
    _submit(kind="idea", message="Add Kubernetes diagrams please")
    res = client.get("/api/feedback/admin/reports?kind=idea&q=kubernetes", headers=admin).json()
    assert res["total"] >= 1 and all(i["kind"] == "idea" for i in res["items"])
    assert res["counts"].get("new", 0) >= 1


def test_submit_is_rate_limited():
    for _ in range(10):
        assert _submit(kind="idea", message="spam spam spam").status_code == 201
    assert _submit(kind="idea", message="spam spam spam").status_code == 429


# ---- voice notes and screenshots ---------------------------------------------

WEBM = b"\x1a\x45\xdf\xa3" + b"\x00" * 200          # starts like a real WebM recording
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 200


def _with_files(payload, headers=None, **files):
    import json
    data = {"payload": json.dumps(payload)}
    if "voice_seconds" in files:
        data["voice_seconds"] = str(files.pop("voice_seconds"))
    multipart = {name: (f"{name}.bin", content, "application/octet-stream") for name, content in files.items()}
    return client.post("/api/feedback/with-files", data=data, files=multipart, headers=headers or {})


def test_voice_note_can_replace_the_written_message():
    _, admin = _user("admin")
    r = _with_files({"kind": "idea", "message": ""}, voice=WEBM, voice_seconds=42)
    assert r.status_code == 201, r.text
    rid = r.json()["id"]

    d = client.get(f"/api/feedback/admin/reports/{rid}", headers=admin).json()
    assert [(a["kind"], a["mime"], a["duration_sec"]) for a in d["attachments"]] == [("voice", "audio/webm", 42)]
    listed = client.get("/api/feedback/admin/reports?q=", headers=admin).json()["items"]
    row = next(i for i in listed if i["id"] == rid)
    assert row["has_voice"] is True and row["summary"] == "(voice note)"

    f = client.get(f"/api/feedback/admin/attachments/{d['attachments'][0]['id']}", headers=admin)
    assert f.status_code == 200 and f.content == WEBM and f.headers["content-type"] == "audio/webm"
    assert f.headers["x-content-type-options"] == "nosniff"


def test_screenshot_with_message():
    _, admin = _user("admin")
    r = _with_files({"kind": "bug", "message": "The export button does nothing"}, screenshot=PNG)
    assert r.status_code == 201, r.text
    d = client.get(f"/api/feedback/admin/reports/{r.json()['id']}", headers=admin).json()
    assert [(a["kind"], a["mime"]) for a in d["attachments"]] == [("image", "image/png")]


def test_files_are_checked_by_content_not_name():
    # an HTML file pretending to be a screenshot, and a PNG sent as the voice note
    r = _with_files({"kind": "bug", "message": "hello there"}, screenshot=b"<html><script>alert(1)</script>")
    assert r.status_code == 400
    r = _with_files({"kind": "bug", "message": "hello there"}, voice=PNG)
    assert r.status_code == 400


def test_size_limits_and_empty_reports(monkeypatch):
    from backend.app.services import feedback_service
    monkeypatch.setattr(feedback_service, "MAX_VOICE_BYTES", 100)
    r = _with_files({"kind": "idea", "message": ""}, voice=WEBM)
    assert r.status_code == 413 and "3 minutes" in r.json()["detail"]
    # no voice and no message: refused
    r = _with_files({"kind": "idea", "message": ""}, screenshot=PNG)
    assert r.status_code == 422
    # the JSON route can't skip the message by claiming a voice note
    r = client.post("/api/feedback", json={"kind": "idea", "message": "", "has_voice": True, "context": {}})
    assert r.status_code == 422


def test_only_admins_open_attachments():
    _, admin = _user("admin")
    _, user = _user()
    rid = _with_files({"kind": "idea", "message": ""}, voice=WEBM).json()["id"]
    aid = client.get(f"/api/feedback/admin/reports/{rid}", headers=admin).json()["attachments"][0]["id"]
    assert client.get(f"/api/feedback/admin/attachments/{aid}", headers=user).status_code == 403
    assert client.get(f"/api/feedback/admin/attachments/{aid}").status_code in (401, 403)

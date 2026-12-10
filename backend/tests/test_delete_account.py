"""Delete my account: removes the user and everything they own, and nothing else."""
import json
import uuid

import pytest
from fastapi.testclient import TestClient

from backend.app.core import rate_limit
from backend.app.core.database import SessionLocal
from backend.app.db_models.feedback import FeedbackAttachment, FeedbackReport
from backend.app.db_models.project import Project
from backend.app.db_models.user import RefreshToken, User, UserSettings
from backend.app.db_models.workspace import Workspace
from backend.main import app

client = TestClient(app)
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 200


@pytest.fixture(autouse=True)
def _fresh_rate_limits():
    rate_limit._hits.clear()
    yield


def _signup():
    email = f"d{uuid.uuid4().hex[:8]}@example.com"
    assert client.post("/api/auth/register", json={"email": email, "password": "password123"}).status_code == 201
    t = client.post("/api/auth/login", json={"email": email, "password": "password123"}).json()
    return email, {"Authorization": f"Bearer {t['access_token']}"}, t


def _fill(h):
    """A project with a share link, an extra workspace, a name and a report with a screenshot."""
    pid = client.post("/api/projects/", json={"title": "Library", "description": "books"}, headers=h).json()["id"]
    assert client.post(f"/api/projects/{pid}/share", headers=h).status_code in (200, 201)
    assert client.post("/api/workspaces", json={"name": "College"}, headers=h).status_code == 201
    client.patch("/api/account/profile", json={"display_name": "Asha"}, headers=h)
    r = client.post("/api/feedback/with-files", headers=h,
                    data={"payload": json.dumps({"kind": "bug", "message": "Export is broken"})},
                    files={"screenshot": ("s.png", PNG, "application/octet-stream")})
    assert r.status_code in (200, 201), r.text
    return pid


def test_delete_account_removes_everything_it_owns():
    email, h, tokens = _signup()
    _, other_h, _ = _signup()
    other_pid = _fill(other_h)
    _fill(h)
    with SessionLocal() as db:
        uid = db.query(User).filter_by(email=email).one().id

    r = client.post("/api/account/delete", json={"confirm_email": email.upper()}, headers=h)
    assert r.status_code == 200, r.text

    with SessionLocal() as db:
        assert db.get(User, uid) is None
        for model, col in ((Project, Project.user_id), (Workspace, Workspace.owner_id),
                           (FeedbackReport, FeedbackReport.user_id), (RefreshToken, RefreshToken.user_id),
                           (UserSettings, UserSettings.user_id)):
            assert db.query(model).filter(col == uid).count() == 0, model.__name__
        assert db.query(FeedbackAttachment).join(FeedbackReport).filter(FeedbackReport.user_id == uid).count() == 0
        assert db.get(Project, other_pid) is not None  # other users are untouched
    # the old session and password no longer work
    assert client.get("/api/auth/me", headers=h).status_code == 401
    assert client.post("/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401
    assert client.post("/api/auth/login", json={"email": email, "password": "password123"}).status_code == 400


def test_wrong_confirmation_keeps_the_account():
    email, h, _ = _signup()
    r = client.post("/api/account/delete", json={"confirm_email": "someone@else.com"}, headers=h)
    assert r.status_code == 400
    assert client.get("/api/auth/me", headers=h).status_code == 200


def test_needs_sign_in():
    assert client.post("/api/account/delete", json={"confirm_email": "x@y.com"}).status_code == 401

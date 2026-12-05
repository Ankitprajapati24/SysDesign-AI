"""Workspaces: create, list, filter, move, rename, delete, and ownership checks."""
import uuid

import pytest
from fastapi.testclient import TestClient

from backend.app.core import rate_limit
from backend.app.core.config import settings
from backend.main import app
from backend.tests.test_auth_flow import _fake_llm

client = TestClient(app)


@pytest.fixture(autouse=True)
def _fresh_rate_limits():
    rate_limit._hits.clear()
    yield


def _user():
    email = f"w{uuid.uuid4().hex[:8]}@example.com"
    client.post("/api/auth/register", json={"email": email, "password": "password123"})
    t = client.post("/api/auth/login", json={"email": email, "password": "password123"}).json()
    return {"Authorization": f"Bearer {t['access_token']}"}


def _project(h, title, workspace_id=None):
    body = {"title": title}
    if workspace_id:
        body["workspace_id"] = workspace_id
    r = client.post("/api/projects/", json=body, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def _titles(h, workspace_id):
    return sorted(p["title"] for p in client.get(f"/api/projects/?workspace_id={workspace_id}", headers=h).json())


def test_default_workspace_holds_existing_projects():
    h = _user()
    old = _project(h, "old project")  # created without a workspace, like every project before this feature
    ws = client.get("/api/workspaces", headers=h).json()
    assert len(ws) == 1 and ws[0]["is_default"] and ws[0]["name"] == "My Workspace"
    assert ws[0]["project_count"] == 1 and old["workspace_id"] == ws[0]["id"]
    # listing twice never creates a second default
    assert len(client.get("/api/workspaces", headers=h).json()) == 1


def test_create_filter_and_move():
    h = _user()
    default = client.get("/api/workspaces", headers=h).json()[0]
    college = client.post("/api/workspaces", json={"name": "  College  "}, headers=h).json()
    assert college["name"] == "College" and college["is_default"] is False
    _project(h, "library", college["id"])
    a = _project(h, "personal blog")
    assert _titles(h, college["id"]) == ["library"]
    assert _titles(h, default["id"]) == ["personal blog"]
    assert len(client.get("/api/projects/", headers=h).json()) == 2  # no filter = all

    # move into College, then back to the default
    assert client.put(f"/api/workspaces/{college['id']}/projects/{a['id']}", headers=h).status_code == 200
    assert _titles(h, college["id"]) == ["library", "personal blog"]
    counts = {w["name"]: w["project_count"] for w in client.get("/api/workspaces", headers=h).json()}
    assert counts == {"My Workspace": 0, "College": 2}
    client.put(f"/api/workspaces/{default['id']}/projects/{a['id']}", headers=h)
    assert _titles(h, default["id"]) == ["personal blog"]


def test_names_validated_and_unique():
    h = _user()
    assert client.post("/api/workspaces", json={"name": "   "}, headers=h).status_code == 422
    assert client.post("/api/workspaces", json={"name": "x" * 51}, headers=h).status_code == 422
    client.post("/api/workspaces", json={"name": "Work"}, headers=h)
    r = client.post("/api/workspaces", json={"name": "work"}, headers=h)
    assert r.status_code == 400 and "already have" in r.json()["detail"]
    assert client.post("/api/workspaces", json={"name": "my workspace"}, headers=h).status_code == 400


def test_rename_and_delete_moves_projects_to_default():
    h = _user()
    default = client.get("/api/workspaces", headers=h).json()[0]
    ws = client.post("/api/workspaces", json={"name": "Temp"}, headers=h).json()
    _project(h, "keep me", ws["id"])
    assert client.patch(f"/api/workspaces/{ws['id']}", json={"name": "Freelance"}, headers=h).json()["name"] == "Freelance"
    r = client.delete(f"/api/workspaces/{ws['id']}", headers=h)
    assert r.status_code == 200 and r.json()["projects_moved_to_default"] == 1
    assert _titles(h, default["id"]) == ["keep me"]  # the project was not deleted
    # the default workspace can be renamed but not deleted
    assert client.patch(f"/api/workspaces/{default['id']}", json={"name": "Personal"}, headers=h).status_code == 200
    assert client.delete(f"/api/workspaces/{default['id']}", headers=h).status_code == 400


def test_workspace_limit_and_guests(monkeypatch):
    monkeypatch.setattr(settings, "MAX_WORKSPACES", 2)
    h = _user()
    assert client.post("/api/workspaces", json={"name": "One"}, headers=h).status_code == 201
    assert client.post("/api/workspaces", json={"name": "Two"}, headers=h).status_code == 403  # default + One = 2
    guest = client.post("/api/auth/guest?name=G").json()
    gh = {"Authorization": f"Bearer {guest['access_token']}"}
    r = client.post("/api/workspaces", json={"name": "Mine"}, headers=gh)
    assert r.status_code == 403 and "free account" in r.json()["detail"]
    assert len(client.get("/api/workspaces", headers=gh).json()) == 1  # guests still have the default


def test_other_users_workspaces_are_invisible():
    alice, bob = _user(), _user()
    a_ws = client.post("/api/workspaces", json={"name": "Alice only"}, headers=alice).json()
    a_proj = _project(alice, "alice project", a_ws["id"])
    b_ws = client.post("/api/workspaces", json={"name": "Bob"}, headers=bob).json()
    b_proj = _project(bob, "bob project")

    # Bob can't list, rename, delete or use Alice's workspace: 404, as if it didn't exist
    assert client.get(f"/api/projects/?workspace_id={a_ws['id']}", headers=bob).status_code == 404
    assert client.patch(f"/api/workspaces/{a_ws['id']}", json={"name": "hacked"}, headers=bob).status_code == 404
    assert client.delete(f"/api/workspaces/{a_ws['id']}", headers=bob).status_code == 404
    assert client.post("/api/projects/", json={"title": "x", "workspace_id": a_ws["id"]}, headers=bob).status_code == 404
    # nor move his project into it, nor move her project into his
    assert client.put(f"/api/workspaces/{a_ws['id']}/projects/{b_proj['id']}", headers=bob).status_code == 404
    assert client.put(f"/api/workspaces/{b_ws['id']}/projects/{a_proj['id']}", headers=bob).status_code == 404
    # Alice's data is unchanged
    assert [w["name"] for w in client.get("/api/workspaces", headers=alice).json()] == ["My Workspace", "Alice only"]
    assert _titles(alice, a_ws["id"]) == ["alice project"]


def test_generate_into_workspace(monkeypatch):
    _fake_llm(monkeypatch)
    h = _user()
    ws = client.post("/api/workspaces", json={"name": "Startup"}, headers=h).json()
    r = client.post("/api/generate", json={"description": "A food delivery app", "workspace_id": ws["id"]}, headers=h)
    assert r.status_code == 200, r.text
    assert len(_titles(h, ws["id"])) == 1
    # someone else's workspace is refused before the AI runs (no AI request used)
    other = _user()
    r = client.post("/api/generate", json={"description": "A food delivery app", "workspace_id": ws["id"]}, headers=other)
    assert r.status_code == 404
    assert client.get("/api/auth/usage", headers=other).json()["ai_used"] == 0


def test_deleting_a_project_removes_its_workspace_link():
    h = _user()
    ws = client.post("/api/workspaces", json={"name": "Scratch"}, headers=h).json()
    p = _project(h, "temp", ws["id"])
    assert client.delete(f"/api/projects/{p['id']}", headers=h).status_code == 200
    counts = {w["name"]: w["project_count"] for w in client.get("/api/workspaces", headers=h).json()}
    assert counts == {"My Workspace": 0, "Scratch": 0}

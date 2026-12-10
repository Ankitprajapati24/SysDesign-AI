"""Account page: profile, preferences, change password, sign out everywhere."""
import uuid

import pytest
from fastapi.testclient import TestClient

from backend.app.core import rate_limit
from backend.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def _fresh_rate_limits():
    rate_limit._hits.clear()
    yield


def _signup(password="password123"):
    email = f"a{uuid.uuid4().hex[:8]}@example.com"
    assert client.post("/api/auth/register", json={"email": email, "password": password}).status_code == 201
    return email, client.post("/api/auth/login", json={"email": email, "password": password}).json()


def _h(tokens):
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def test_account_defaults():
    email, t = _signup()
    a = client.get("/api/account", headers=_h(t)).json()
    assert a["email"] == email and a["display_name"] is None and a["email_verified"] is False
    assert a["preferences"] is None  # nothing saved yet: the browser keeps its own choices
    assert client.get("/api/account").status_code == 401


def test_display_name_is_cleaned_and_shown_in_me():
    _, t = _signup()
    r = client.patch("/api/account/profile", json={"display_name": "  Ankit   Kumar  "}, headers=_h(t))
    assert r.status_code == 200 and r.json()["display_name"] == "Ankit Kumar"
    assert client.get("/api/auth/me", headers=_h(t)).json()["display_name"] == "Ankit Kumar"
    assert client.patch("/api/account/profile", json={"display_name": "x" * 51}, headers=_h(t)).status_code == 422
    # empty clears it
    client.patch("/api/account/profile", json={"display_name": ""}, headers=_h(t))
    assert client.get("/api/account", headers=_h(t)).json()["display_name"] is None


def test_preferences_partial_update_and_validation():
    _, t = _signup()
    r = client.patch("/api/account/preferences", json={"chat_side": "right"}, headers=_h(t))
    assert r.status_code == 200 and r.json() == {"chat_side": "right", "default_tab": "srs", "doc_nav": "tabs"}
    r = client.patch("/api/account/preferences", json={"default_tab": "erd"}, headers=_h(t))
    assert r.json() == {"chat_side": "right", "default_tab": "erd", "doc_nav": "tabs"}
    r = client.patch("/api/account/preferences", json={"doc_nav": "side"}, headers=_h(t))
    assert r.json()["doc_nav"] == "side"
    assert client.patch("/api/account/preferences", json={"doc_nav": "bottom"}, headers=_h(t)).status_code == 422
    # first save fills in defaults for fields never sent
    _, t2 = _signup()
    r = client.patch("/api/account/preferences", json={"default_tab": "sql"}, headers=_h(t2))
    assert r.json() == {"chat_side": "left", "default_tab": "sql", "doc_nav": "tabs"}
    # one account's choices never appear in another's
    assert client.get("/api/account", headers=_h(t)).json()["preferences"]["default_tab"] == "erd"
    assert client.patch("/api/account/preferences", json={"chat_side": "top"}, headers=_h(t)).status_code == 422
    # theme / brand colour are not user settings: ignored, never stored
    r = client.patch("/api/account/preferences", json={"theme": "light", "accent": "green"}, headers=_h(t))
    assert r.status_code == 200 and "accent" not in r.json() and "theme" not in r.json()
    assert client.get("/api/account", headers=_h(t)).json()["preferences"]["default_tab"] == "erd"


def test_change_password_needs_current_and_signs_out_other_devices():
    email, laptop = _signup()
    phone = client.post("/api/auth/login", json={"email": email, "password": "password123"}).json()
    bad = client.post("/api/account/change-password",
                      json={"current_password": "wrong-pass", "new_password": "newpassword9"}, headers=_h(laptop))
    assert bad.status_code == 400 and "current password is incorrect" in bad.json()["detail"]
    same = client.post("/api/account/change-password",
                       json={"current_password": "password123", "new_password": "password123"}, headers=_h(laptop))
    assert same.status_code == 400
    r = client.post("/api/account/change-password",
                    json={"current_password": "password123", "new_password": "newpassword9"}, headers=_h(laptop))
    assert r.status_code == 200
    fresh = r.json()
    # this device continues with the fresh tokens
    assert client.get("/api/account", headers=_h(fresh)).status_code == 200
    # every other session is gone
    assert client.get("/api/account", headers=_h(phone)).status_code == 401
    assert client.post("/api/auth/refresh", json={"refresh_token": phone["refresh_token"]}).status_code == 401
    assert client.post("/api/auth/login", json={"email": email, "password": "newpassword9"}).status_code == 200


def test_sign_out_other_devices():
    email, laptop = _signup()
    phone = client.post("/api/auth/login", json={"email": email, "password": "password123"}).json()
    r = client.post("/api/account/sign-out-others", headers=_h(laptop))
    assert r.status_code == 200
    fresh = r.json()
    assert client.get("/api/account", headers=_h(fresh)).status_code == 200
    assert client.get("/api/account", headers=_h(laptop)).status_code == 401  # old token of this device too
    assert client.get("/api/account", headers=_h(phone)).status_code == 401
    assert client.post("/api/auth/refresh", json={"refresh_token": phone["refresh_token"]}).status_code == 401
    # refreshing the fresh session keeps working
    renewed = client.post("/api/auth/refresh", json={"refresh_token": fresh["refresh_token"]}).json()
    assert client.get("/api/account", headers=_h(renewed)).status_code == 200


def test_guest_cannot_change_password():
    guest = client.post("/api/auth/guest?name=Tester").json()
    r = client.post("/api/account/change-password",
                    json={"current_password": "x", "new_password": "newpassword9"}, headers=_h(guest))
    assert r.status_code == 400 and "Guest" in r.json()["detail"]

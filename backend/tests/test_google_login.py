"""Continue with Google: ID tokens are signed here with a test RSA key that
stands in for Google's, so no network call is made."""
import base64
import time
import uuid

import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives import serialization
from fastapi.testclient import TestClient
from jose import jwt

from backend.app.core import rate_limit
from backend.app.core.config import settings
from backend.app.services import google_auth
from backend.main import app

assert settings.DATABASE_URL.startswith("sqlite:///"), "tests must use the throwaway database"

client = TestClient(app)
CLIENT_ID = "test-client.apps.googleusercontent.com"
KID = "test-kid"


def _b64(n: int) -> str:
    return base64.urlsafe_b64encode(n.to_bytes((n.bit_length() + 7) // 8, "big")).rstrip(b"=").decode()


_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
_pem = _key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
_pub = _key.public_key().public_numbers()
JWKS = {"keys": [{"kty": "RSA", "alg": "RS256", "use": "sig", "kid": KID, "n": _b64(_pub.n), "e": _b64(_pub.e)}]}

_other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
_other_pem = _other.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())


@pytest.fixture(autouse=True)
def _google(monkeypatch):
    rate_limit._hits.clear()
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", CLIENT_ID)
    monkeypatch.setattr(google_auth, "_fetch_jwks", lambda: (JWKS, 3600.0))
    google_auth._jwks_cache.update(keys=None, expires=0.0)
    yield


def _token(email=None, sub=None, key=_pem, **over):
    now = int(time.time())
    claims = {
        "iss": "https://accounts.google.com", "aud": CLIENT_ID,
        "sub": sub or str(uuid.uuid4().int)[:21], "email": email or f"g{uuid.uuid4().hex[:8]}@gmail.com",
        "email_verified": True, "name": "Asha Rao", "given_name": "Asha", "iat": now, "exp": now + 600,
    }
    claims.update(over)
    return jwt.encode(claims, key, algorithm="RS256", headers={"kid": KID})


def _google_login(token):
    return client.post("/api/auth/google", json={"credential": token})


def _me(tokens):
    return client.get("/api/auth/me", headers={"Authorization": f"Bearer {tokens['access_token']}"}).json()


def test_config_exposes_only_the_public_client_id():
    assert client.get("/api/auth/google/config").json() == {"client_id": CLIENT_ID}


def test_new_google_user_is_created_verified_with_name():
    r = _google_login(_token(email="Asha.Test@gmail.com"))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["new_account"] is True
    me = _me(body)
    assert me["email"] == "asha.test@gmail.com"
    assert me["role"] == "user" and me["email_verified"] is True and me["display_name"] == "Asha"


def test_same_google_account_signs_into_same_user():
    sub, email = "1111222233334444", f"g{uuid.uuid4().hex[:6]}@gmail.com"
    first = _google_login(_token(email=email, sub=sub)).json()
    second = _google_login(_token(email=email, sub=sub)).json()
    assert second["new_account"] is False
    assert _me(first)["id"] == _me(second)["id"]


def test_links_to_existing_verified_password_account_and_keeps_password():
    from backend.app.core.database import SessionLocal
    from backend.app.db_models.user import EmailVerification, User
    from datetime import datetime
    email = f"p{uuid.uuid4().hex[:6]}@example.com"
    client.post("/api/auth/register", json={"email": email, "password": "password123"})
    with SessionLocal() as db:
        uid = db.query(User).filter_by(email=email).first().id
        db.add(EmailVerification(user_id=uid, verified_at=datetime.utcnow()))
        db.commit()
    r = _google_login(_token(email=email))
    assert r.json()["new_account"] is False and _me(r.json())["id"] == uid
    assert client.post("/api/auth/login", json={"email": email, "password": "password123"}).status_code == 200


def test_unverified_password_account_loses_old_password_and_sessions():
    """Pre-account takeover: someone registered the email before its owner."""
    email = f"p{uuid.uuid4().hex[:6]}@example.com"
    client.post("/api/auth/register", json={"email": email, "password": "attacker123"})
    attacker = client.post("/api/auth/login", json={"email": email, "password": "attacker123"}).json()
    r = _google_login(_token(email=email))
    assert r.status_code == 200
    assert _me(r.json())["email_verified"] is True
    assert client.post("/api/auth/login", json={"email": email, "password": "attacker123"}).status_code == 400
    assert client.post("/api/auth/refresh", json={"refresh_token": attacker["refresh_token"]}).status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {attacker['access_token']}"}).status_code == 401


@pytest.mark.parametrize("bad", [
    {"aud": "someone-elses-app.apps.googleusercontent.com"},
    {"iss": "https://evil.example.com"},
    {"exp": int(time.time()) - 60},
    {"email_verified": False},
])
def test_rejects_bad_claims(bad):
    assert _google_login(_token(**bad)).status_code == 401


def test_rejects_token_not_signed_by_google():
    assert _google_login(_token(key=_other_pem)).status_code == 401


def test_rejects_garbage():
    assert _google_login("x" * 40).status_code == 401


def test_off_when_no_client_id(monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", None)
    assert client.get("/api/auth/google/config").json() == {"client_id": None}
    assert _google_login(_token()).status_code == 503


def test_google_account_is_a_normal_account():
    """A Google account gets the normal account usage and limits."""
    tokens = _google_login(_token()).json()
    usage = client.get("/api/auth/usage", headers={"Authorization": f"Bearer {tokens['access_token']}"})
    assert usage.status_code == 200

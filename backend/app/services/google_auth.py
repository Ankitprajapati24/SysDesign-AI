"""Sign in with Google (OpenID Connect, ID-token flow).

The browser shows Google's own button (Google Identity Services). After the
person picks an account, Google gives the browser an ID token: a JWT signed by
Google. We check it here:
  - the signature, against Google's public keys (JWKS, cached and refreshed
    when Google rotates keys);
  - `aud` is our Client ID (the token was made for ArchFlow, not another app);
  - `iss` is Google, and the token has not expired;
  - `email_verified` is true.
No client secret is needed for this flow, and Google never sees our users' data.
"""
import json
import logging
import re
import secrets
import time
import urllib.request
from datetime import datetime
from typing import Optional

from fastapi import HTTPException
from jose import JWTError, jwt
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.core.security import get_password_hash
from backend.app.db_models.user import EmailVerification, OAuthAccount, User, UserSettings
from backend.app.services.auth_service import revoke_all_refresh_tokens

logger = logging.getLogger(__name__)

CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs"
ISSUERS = ("accounts.google.com", "https://accounts.google.com")
PROVIDER = "google"
FAILED = "Google sign-in failed. Please try again."

_jwks_cache = {"keys": None, "expires": 0.0}


def _fetch_jwks() -> tuple[dict, float]:
    """Google's current public keys and how long they may be cached (Cache-Control max-age)."""
    with urllib.request.urlopen(CERTS_URL, timeout=5) as res:
        body = json.loads(res.read())
        match = re.search(r"max-age=(\d+)", res.headers.get("Cache-Control", ""))
    return body, float(match.group(1)) if match else 3600.0


def _google_keys(kid: Optional[str]) -> dict:
    now = time.time()
    cached = _jwks_cache["keys"]
    known = cached and any(k.get("kid") == kid for k in cached.get("keys", []))
    if not cached or now >= _jwks_cache["expires"] or not known:
        try:
            keys, max_age = _fetch_jwks()
        except Exception as e:  # network error: fall back to cached keys if we have them
            logger.warning("Could not fetch Google sign-in keys: %s", e)
            if cached:
                return cached
            raise HTTPException(status_code=503, detail="Google sign-in is unavailable right now. Please try again.")
        _jwks_cache.update(keys=keys, expires=now + max_age)
    return _jwks_cache["keys"]


def verify_id_token(token: str) -> dict:
    """Checks a Google ID token and returns its claims, or raises 401."""
    client_id = settings.GOOGLE_CLIENT_ID
    if not client_id:
        raise HTTPException(status_code=503, detail="Google sign-in is not set up on this server.")
    try:
        kid = jwt.get_unverified_header(token).get("kid")
        claims = jwt.decode(
            token, _google_keys(kid), algorithms=["RS256"], audience=client_id,
            options={"verify_at_hash": False},
        )
    except JWTError as e:
        logger.info("Rejected Google ID token: %s", e)
        raise HTTPException(status_code=401, detail=FAILED)
    if claims.get("iss") not in ISSUERS or not claims.get("sub") or not claims.get("email"):
        raise HTTPException(status_code=401, detail=FAILED)
    if claims.get("email_verified") not in (True, "true"):
        raise HTTPException(status_code=401, detail="This Google account's email is not verified.")
    return claims


def _mark_verified(db: Session, user: User) -> None:
    row = db.get(EmailVerification, user.id)
    if not row:
        row = EmailVerification(user_id=user.id)
        db.add(row)
    if not row.verified_at:
        row.verified_at = datetime.utcnow()
        row.code_hash = None


def sign_in(db: Session, claims: dict) -> tuple[User, bool]:
    """Finds, links or creates the account for a verified Google identity.
    Returns (user, created)."""
    sub, email = str(claims["sub"]), claims["email"].lower()
    created = False

    link = db.query(OAuthAccount).filter_by(provider=PROVIDER, subject=sub).first()
    if link:
        user = db.get(User, link.user_id)
    else:
        user = db.query(User).filter(func.lower(User.email) == email).first()
        if user:
            # Linking to an account someone made earlier with a password.
            # If that email was never verified, anyone could have registered it
            # ("pre-account takeover"), so the old password stops working and
            # its sessions end. The owner signs in with Google from now on (or
            # sets a password with "Forgot password").
            verified = db.get(EmailVerification, user.id)
            if user.role != "admin" and not (verified and verified.verified_at):
                user.hashed_password = get_password_hash(secrets.token_urlsafe(32))
                revoke_all_refresh_tokens(db, user.id)
        else:
            # New account. It gets a random password nobody knows; "Forgot
            # password" can set a real one later.
            user = User(email=email, hashed_password=get_password_hash(secrets.token_urlsafe(32)),
                        role="user", is_active=True)
            db.add(user)
            db.flush()
            name = (claims.get("given_name") or claims.get("name") or "").strip()[:50]
            if name:
                db.add(UserSettings(user_id=user.id, display_name=name))
            created = True
        db.add(OAuthAccount(user_id=user.id, provider=PROVIDER, subject=sub, email=email))

    if not user or not user.is_active:
        db.rollback()
        raise HTTPException(status_code=400, detail="This account is disabled.")
    if user.email.lower() == email:
        _mark_verified(db, user)  # Google has confirmed this address
    db.commit()
    db.refresh(user)
    return user, created

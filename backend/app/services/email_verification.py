"""Soft email verification ("verify later").

Signing up never needs a code. Afterwards the user can ask for a 6-digit
code and confirm it. Until then the account works, with a lower project
limit and a reminder in the app.
"""
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.db_models.user import EmailVerification, UsageEvent, User

CODE_MINUTES = 10
MAX_ATTEMPTS = 5


def _hash(user_id: int, code: str) -> str:
    msg = f"verify-email:{user_id}:{code}".encode()  # prefix: a reset code can never verify an email
    return hmac.new(settings.SECRET_KEY.encode(), msg, hashlib.sha256).hexdigest()


def is_verified(db: Session, user: User) -> bool:
    if user.role == "admin":
        return True
    row = db.get(EmailVerification, user.id)
    return bool(row and row.verified_at)


def _row(db: Session, user: User) -> EmailVerification:
    row = db.get(EmailVerification, user.id)
    if not row:
        row = EmailVerification(user_id=user.id)
        db.add(row)
    return row


def create_code(db: Session, user: User) -> str:
    """New 6-digit code; replaces any earlier one."""
    if user.role == "guest":
        raise HTTPException(status_code=400, detail="Create an account first to verify an email.")
    if is_verified(db, user):
        raise HTTPException(status_code=400, detail="Your email is already verified.")
    code = f"{secrets.randbelow(1_000_000):06d}"
    row = _row(db, user)
    now = datetime.utcnow()
    row.code_hash = _hash(user.id, code)
    row.code_created_at = now
    row.code_expires_at = now + timedelta(minutes=CODE_MINUTES)
    db.commit()
    return code


def confirm_code(db: Session, user: User, code: str) -> None:
    row = db.get(EmailVerification, user.id)
    if row and row.verified_at:
        return  # already verified: confirming again is harmless
    if not row or not row.code_hash or row.code_expires_at < datetime.utcnow():
        raise HTTPException(status_code=400, detail="This code has expired or was replaced. Please send a new code.")
    if not hmac.compare_digest(row.code_hash, _hash(user.id, code)):
        db.add(UsageEvent(user_id=user.id, kind="verify_fail"))
        db.flush()
        fails = db.query(func.count(UsageEvent.id)).filter(
            UsageEvent.user_id == user.id, UsageEvent.kind == "verify_fail",
            UsageEvent.created_at >= row.code_created_at,
        ).scalar()
        left = MAX_ATTEMPTS - fails
        if left <= 0:
            row.code_hash = None  # cancel the code
            db.commit()
            raise HTTPException(status_code=400, detail="Too many wrong codes. Please send a new code.")
        db.commit()
        raise HTTPException(status_code=400, detail=f"Incorrect code. {left} {'try' if left == 1 else 'tries'} left.")
    row.verified_at = datetime.utcnow()
    row.code_hash = None
    db.commit()


def reset_on_email_change(db: Session, user: User) -> None:
    """A new email address must be verified again."""
    row = db.get(EmailVerification, user.id)
    if row:
        db.delete(row)

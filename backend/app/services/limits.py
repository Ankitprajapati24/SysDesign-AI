"""Per-account limits: daily AI calls and number of projects.

Guests may look around the app, but every AI call and new project needs an account."""
from datetime import datetime, timedelta
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.db_models.project import Project
from backend.app.db_models.user import UsageEvent, User
from backend.app.services import email_verification

WINDOW = timedelta(hours=24)
AI_KINDS = ("generate", "edit")  # usage_events also holds non-AI rows (e.g. reset_fail)


def ai_limit(user: User) -> Optional[int]:
    if user.role == "admin":
        return None
    return 0 if user.role == "guest" else settings.DAILY_AI_LIMIT_USER


def chat_limit(user: User) -> Optional[int]:
    if user.role == "admin":
        return None
    return 0 if user.role == "guest" else settings.DAILY_CHAT_LIMIT_USER


GUEST_BLOCKED = "Create a free account to generate designs. Guests can look around, but can't use the AI or create projects."


def require_account(user: User) -> None:
    """Guests are refused before any AI call or new project (403, with the sign-up hint)."""
    if user.role == "guest":
        raise HTTPException(status_code=403, detail=GUEST_BLOCKED)


def check_chat(db: Session, user: User) -> None:
    require_account(user)
    limit = chat_limit(user)
    if limit is None:
        return
    since = datetime.utcnow() - WINDOW
    used = db.query(func.count(UsageEvent.id)).filter(
        UsageEvent.user_id == user.id, UsageEvent.kind == "chat", UsageEvent.created_at >= since).scalar()
    if used >= limit:
        raise HTTPException(status_code=429, detail=f"You have used all {limit} chat messages for today. "
                                                    "The limit resets 24 hours after each message.")


def project_limit(db: Session, user: User) -> Optional[int]:
    if user.role == "admin":
        return None
    if user.role == "guest":
        return 0
    if not email_verification.is_verified(db, user):
        return settings.MAX_PROJECTS_UNVERIFIED
    return settings.MAX_PROJECTS_USER


def _window_events(db: Session, user: User):
    since = datetime.utcnow() - WINDOW
    return db.query(UsageEvent).filter(
        UsageEvent.user_id == user.id, UsageEvent.created_at >= since, UsageEvent.kind.in_(AI_KINDS),
    )


def usage(db: Session, user: User) -> dict:
    events = _window_events(db, user)
    used = events.count()
    oldest = events.with_entities(func.min(UsageEvent.created_at)).scalar()
    projects = db.query(Project).filter(Project.user_id == user.id).count()
    return {
        "role": user.role,
        "ai_used": used,
        "ai_limit": ai_limit(user),
        "ai_resets_at": (oldest + WINDOW).isoformat() + "Z" if oldest else None,
        "projects": projects,
        "project_limit": project_limit(db, user),
        "email_verified": email_verification.is_verified(db, user),
    }


def check_ai(db: Session, user: User) -> None:
    require_account(user)
    limit = ai_limit(user)
    if limit is None:
        return
    if _window_events(db, user).count() >= limit:
        raise HTTPException(
            status_code=429,
            detail=f"You have used all {limit} AI designs and edits for today. "
                   "The limit resets 24 hours after each use.",
        )


def record_ai(db: Session, user: User, kind: str) -> None:
    db.add(UsageEvent(user_id=user.id, kind=kind))
    db.commit()


def check_new_project(db: Session, user: User) -> None:
    require_account(user)
    limit = project_limit(db, user)
    if limit is None:
        return
    if db.query(Project).filter(Project.user_id == user.id).count() >= limit:
        unverified = user.role == "user" and limit == settings.MAX_PROJECTS_UNVERIFIED \
            and settings.MAX_PROJECTS_UNVERIFIED < settings.MAX_PROJECTS_USER \
            and not email_verification.is_verified(db, user)
        if unverified:
            raise HTTPException(status_code=403, detail="You have reached the project limit for unverified "
                                "accounts. Verify your email to create more projects.")
        raise HTTPException(status_code=403, detail=f"You have reached the limit of {limit} projects. "
                            "Delete a project you no longer need to create a new one.")

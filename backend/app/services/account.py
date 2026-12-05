"""Profile, preferences and account security (change password, sign out everywhere)."""
import json

from fastapi import HTTPException
from sqlalchemy.orm import Session

from backend.app.core.security import get_password_hash, verify_password
from backend.app.db_models.user import User, UserSettings
from backend.app.schemas.account import Preferences, PreferencesUpdate
from backend.app.schemas.auth import Token
from backend.app.services.auth_service import create_user_tokens, revoke_all_refresh_tokens


def _row(db: Session, user: User) -> UserSettings:
    row = db.get(UserSettings, user.id)
    if not row:
        row = UserSettings(user_id=user.id)
        db.add(row)
    return row


def display_name(db: Session, user: User):
    row = db.get(UserSettings, user.id)
    return row.display_name if row and row.display_name else None


def preferences(db: Session, user: User) -> Preferences:
    row = db.get(UserSettings, user.id)
    try:
        saved = json.loads(row.preferences) if row and row.preferences else {}
        return Preferences(**saved)
    except (ValueError, TypeError):
        return Preferences()  # corrupt or outdated JSON: fall back to defaults


def saved_preferences(db: Session, user: User):
    row = db.get(UserSettings, user.id)
    return preferences(db, user) if row and row.preferences else None


def set_display_name(db: Session, user: User, name: str) -> None:
    _row(db, user).display_name = name or None
    db.commit()


def update_preferences(db: Session, user: User, changes: PreferencesUpdate) -> Preferences:
    merged = preferences(db, user).model_copy(update=changes.model_dump(exclude_none=True))
    _row(db, user).preferences = merged.model_dump_json()
    db.commit()
    return merged


def _sign_out_everywhere(db: Session, user: User) -> Token:
    """Ends every session, then returns fresh tokens so this device stays signed in."""
    revoke_all_refresh_tokens(db, user.id)
    row = _row(db, user)
    row.session_version = (row.session_version or 0) + 1
    db.commit()
    return create_user_tokens(db, user.id)


def sign_out_other_devices(db: Session, user: User) -> Token:
    return _sign_out_everywhere(db, user)


def change_password(db: Session, user: User, current: str, new: str) -> Token:
    if user.role == "guest":
        raise HTTPException(status_code=400, detail="Guest accounts don't have a password. Create an account first.")
    if not verify_password(current, user.hashed_password):
        raise HTTPException(status_code=400, detail="Your current password is incorrect.")
    if verify_password(new, user.hashed_password):
        raise HTTPException(status_code=400, detail="The new password must be different from the current one.")
    user.hashed_password = get_password_hash(new)
    db.commit()
    return _sign_out_everywhere(db, user)

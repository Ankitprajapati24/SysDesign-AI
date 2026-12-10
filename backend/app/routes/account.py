from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from backend.app.core import rate_limit
from backend.app.core.database import get_db
from backend.app.core.dependencies import get_current_user
from backend.app.db_models.user import User
from backend.app.schemas.account import (
    AccountOut, ChangePasswordRequest, DeleteAccountRequest, Preferences, PreferencesUpdate, ProfileUpdate,
)
from backend.app.schemas.auth import Token
from backend.app.services import account, email_verification

router = APIRouter()


@router.get("", response_model=AccountOut)
def get_account(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return AccountOut(
        email=user.email,
        display_name=account.display_name(db, user),
        role=user.role,
        email_verified=email_verification.is_verified(db, user),
        created_at=user.created_at,
        preferences=account.saved_preferences(db, user),
    )


@router.patch("/profile")
def update_profile(body: ProfileUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    account.set_display_name(db, user, body.display_name)
    return {"display_name": body.display_name or None}


@router.patch("/preferences", response_model=Preferences)
def update_preferences(body: PreferencesUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return account.update_preferences(db, user, body)


@router.post("/change-password", response_model=Token)
def change_password(
    body: ChangePasswordRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user),
):
    # Re-authentication: guessing the current password is limited per account.
    rate_limit.enforce(f"change-password:{user.id}", 5, 900,
                       "Too many attempts. Please wait a few minutes and try again.")
    return account.change_password(db, user, body.current_password, body.new_password)


@router.post("/sign-out-others", response_model=Token)
def sign_out_others(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return account.sign_out_other_devices(db, user)


@router.post("/delete")
def delete_account(
    body: DeleteAccountRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user),
):
    """Deletes the signed-in user's account and all of its data. Cannot be undone."""
    rate_limit.enforce(f"delete-account:{user.id}", 5, 900,
                       "Too many attempts. Please wait a few minutes and try again.")
    account.delete_account(db, user, body.confirm_email)
    return {"message": "Your account and all its data have been deleted."}

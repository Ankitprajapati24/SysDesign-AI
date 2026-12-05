import hashlib
import hmac
import secrets
from typing import Optional
from datetime import datetime, timedelta
from fastapi import HTTPException, status
from jose import jwt, JWTError
from sqlalchemy import func
from sqlalchemy.orm import Session
from backend.app.core.config import settings
from backend.app.core.security import get_password_hash, verify_password, create_access_token, create_refresh_token, password_version
from backend.app.db_models.user import User, RefreshToken, PasswordResetToken, UsageEvent, UserSettings
from backend.app.schemas.auth import UserCreate, UserLogin, Token

def register_user(db: Session, user_in: UserCreate) -> User:
    email = user_in.email.lower()
    existing_user = db.query(User).filter(func.lower(User.email) == email).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered"
        )
    
    db_user = User(
        email=email,
        hashed_password=get_password_hash(user_in.password),
        is_active=True
    )
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user

def create_guest_user(db: Session, name: str = "Guest") -> User:
    import uuid
    import secrets
    
    unique_id = uuid.uuid4().hex[:8]
    # Clean the name: keep only alphanumeric, spaces, underscores, hyphens
    cleaned_name = "".join(c for c in name if c.isalnum() or c in " _-")
    cleaned_name = cleaned_name.replace(" ", "_").strip("_")
    if not cleaned_name:
        cleaned_name = "Guest"
        
    guest_email = f"guest_{cleaned_name}_{unique_id}@archflow.guest"
    random_password = secrets.token_urlsafe(16)
    
    db_user = User(
        email=guest_email,
        hashed_password=get_password_hash(random_password),
        role="guest",
        is_active=True
    )
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user

def authenticate_user(db: Session, user_in: UserLogin) -> User:
    user = db.query(User).filter(func.lower(User.email) == user_in.email.lower()).first()
    if not user or not verify_password(user_in.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Incorrect email or password"
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Inactive user"
        )
    return user

def _access_token(db: Session, user_id: int) -> str:
    user = db.query(User).filter(User.id == user_id).first()
    settings_row = db.get(UserSettings, user_id)
    return create_access_token(
        subject=user_id,
        pv=password_version(user.hashed_password) if user else "",
        sv=settings_row.session_version if settings_row else 0,
    )


def create_user_tokens(db: Session, user_id: int) -> Token:
    access_token = _access_token(db, user_id)
    refresh_token_str = create_refresh_token(subject=user_id)
    
    expires_at = datetime.utcnow() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    
    db_refresh_token = RefreshToken(
        token=refresh_token_str,
        user_id=user_id,
        expires_at=expires_at
    )
    db.add(db_refresh_token)
    db.commit()
    
    return Token(
        access_token=access_token,
        refresh_token=refresh_token_str
    )

def refresh_user_token(db: Session, refresh_token: str) -> Token:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate refresh token"
    )
    
    try:
        payload = jwt.decode(refresh_token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        user_id: str = payload.get("sub")
        token_type: str = payload.get("type")
        if user_id is None or token_type != "refresh":
            raise credentials_exception
    except JWTError:
        raise credentials_exception
        
    db_token = db.query(RefreshToken).filter(
        RefreshToken.token == refresh_token,
        RefreshToken.is_revoked == False
    ).first()
    
    if not db_token or db_token.expires_at < datetime.utcnow():
        if db_token:
            db_token.is_revoked = True
            db.commit()
        raise credentials_exception
        
    user_id_int = int(user_id)
    user = db.query(User).filter(User.id == user_id_int).first()
    if not user or not user.is_active:
        db_token.is_revoked = True
        db.commit()
        raise credentials_exception
    new_access_token = _access_token(db, user_id_int)
    new_refresh_token_str = create_refresh_token(subject=user_id_int)
    
    db_token.is_revoked = True
    
    new_expires_at = datetime.utcnow() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    db_new_refresh_token = RefreshToken(
        token=new_refresh_token_str,
        user_id=user_id_int,
        expires_at=new_expires_at
    )
    db.add(db_new_refresh_token)
    db.commit()
    
    return Token(
        access_token=new_access_token,
        refresh_token=new_refresh_token_str
    )

def revoke_refresh_token(db: Session, refresh_token: str) -> bool:
    db_token = db.query(RefreshToken).filter(RefreshToken.token == refresh_token).first()
    if db_token:
        db_token.is_revoked = True
        db.commit()
        return True
    return False


def revoke_all_refresh_tokens(db: Session, user_id: int) -> None:
    db.query(RefreshToken).filter(
        RefreshToken.user_id == user_id, RefreshToken.is_revoked == False  # noqa: E712
    ).update({"is_revoked": True})


RESET_MAX_ATTEMPTS = 5
RESET_TOKEN_MINUTES = 10
CODE_EXPIRED = "This code has expired or was replaced. Please request a new code."
CODE_LOCKED = "Too many wrong codes. Please request a new code."
RESET_SESSION_INVALID = "Your reset session has expired. Please start again."


def _code_hash(user_id: int, code: str) -> str:
    # Keyed with SECRET_KEY: a leaked table alone can't be brute-forced
    # (only 1,000,000 possible codes).
    return hmac.new(settings.SECRET_KEY.encode(), f"{user_id}:{code}".encode(), hashlib.sha256).hexdigest()


def find_resettable_user(db: Session, email: str) -> Optional[User]:
    """A registered, active, non-guest account with this email, or None."""
    user = db.query(User).filter(func.lower(User.email) == email.strip().lower()).first()
    if not user or not user.is_active or user.role == "guest":
        return None
    return user


def create_password_reset(db: Session, user: User) -> str:
    """Returns a 6-digit code (sent by email). Only its keyed hash is stored,
    and only the newest code for a user exists."""
    code = f"{secrets.randbelow(1_000_000):06d}"
    db.query(PasswordResetToken).filter(PasswordResetToken.user_id == user.id).delete()
    db.add(PasswordResetToken(
        user_id=user.id,
        token_hash=_code_hash(user.id, code),
        expires_at=datetime.utcnow() + timedelta(minutes=settings.PASSWORD_RESET_MINUTES),
    ))
    db.commit()
    return code


def verify_reset_code(db: Session, email: str, code: str) -> str:
    """Step 2: checks the code. Returns a short-lived reset token that step 3
    needs; the code itself can't be used again."""
    user = find_resettable_user(db, email)
    if not user:
        raise HTTPException(status_code=404, detail="No ArcFlow account is registered with this email.")
    row = db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.used_at.is_(None),
        PasswordResetToken.expires_at > datetime.utcnow(),
    ).first()
    if not row:
        raise HTTPException(status_code=400, detail=CODE_EXPIRED)
    if not hmac.compare_digest(row.token_hash, _code_hash(user.id, code)):
        # Wrong tries are counted in usage_events, so no schema change is needed.
        db.add(UsageEvent(user_id=user.id, kind="reset_fail"))
        db.flush()
        fails = db.query(func.count(UsageEvent.id)).filter(
            UsageEvent.user_id == user.id, UsageEvent.kind == "reset_fail",
            UsageEvent.created_at >= row.created_at,
        ).scalar()
        left = RESET_MAX_ATTEMPTS - fails
        if left <= 0:
            row.used_at = datetime.utcnow()
            db.commit()
            raise HTTPException(status_code=400, detail=CODE_LOCKED)
        db.commit()
        raise HTTPException(status_code=400,
                            detail=f"Incorrect code. {left} {'try' if left == 1 else 'tries'} left.")
    row.used_at = datetime.utcnow()  # the code is spent; the reset token takes over
    db.commit()
    return jwt.encode({
        "sub": str(user.id),
        "type": "password_reset",
        # Bound to the current password: once it changes, this token is dead,
        # so it works exactly once.
        "pv": password_version(user.hashed_password),
        "exp": datetime.utcnow() + timedelta(minutes=RESET_TOKEN_MINUTES),
    }, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def reset_password(db: Session, reset_token: str, new_password: str) -> User:
    """Step 3: only reachable with the token from a verified code."""
    invalid = HTTPException(status_code=400, detail=RESET_SESSION_INVALID)
    try:
        payload = jwt.decode(reset_token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except JWTError:
        raise invalid
    if payload.get("type") != "password_reset":
        raise invalid
    user = db.query(User).filter(User.id == int(payload.get("sub", 0))).first()
    if not user or not user.is_active or payload.get("pv") != password_version(user.hashed_password):
        raise invalid
    user.hashed_password = get_password_hash(new_password)
    revoke_all_refresh_tokens(db, user.id)  # sign out every device
    db.commit()
    return user


def _hash(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()

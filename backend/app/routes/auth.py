from fastapi import APIRouter, BackgroundTasks, Depends, Response, Request, HTTPException, status, Query
from sqlalchemy import func
from sqlalchemy.orm import Session
from sqlalchemy.exc import SQLAlchemyError
from backend.app.core.database import get_db
from backend.app.core.dependencies import get_current_user
from backend.app.core.config import settings
from backend.app.core import rate_limit
from backend.app.schemas.auth import (
    ForgotPasswordRequest, ResetPasswordRequest, Token, TokenRefreshRequest, UserCreate, UserLogin, UserOut,
)
from backend.app.services import limits
from backend.app.services.auth_service import (
    authenticate_user, create_guest_user, create_password_reset, create_user_tokens, refresh_user_token,
    register_user, reset_password, revoke_refresh_token,
)
from backend.app.services.email import send_password_reset
from backend.app.db_models.user import User
from backend.app.core.security import get_password_hash

router = APIRouter()

def set_auth_cookies(response: Response, request: Request, tokens):
    hostname = request.url.hostname or ""
    is_dev = "localhost" in hostname or "127.0.0.1" in hostname
    samesite = "lax" if is_dev else "none"
    secure = False if is_dev else True
    
    response.set_cookie(
        key="access_token",
        value=f"Bearer {tokens.access_token}",
        httponly=True,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        samesite=samesite,
        secure=secure
    )
    response.set_cookie(
        key="refresh_token",
        value=tokens.refresh_token,
        httponly=True,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60,
        samesite=samesite,
        secure=secure
    )

def delete_auth_cookies(response: Response, request: Request):
    hostname = request.url.hostname or ""
    is_dev = "localhost" in hostname or "127.0.0.1" in hostname
    samesite = "lax" if is_dev else "none"
    secure = False if is_dev else True
    
    response.delete_cookie(
        key="access_token",
        samesite=samesite,
        secure=secure
    )
    response.delete_cookie(
        key="refresh_token",
        samesite=samesite,
        secure=secure
    )

@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(request: Request, user_in: UserCreate, db: Session = Depends(get_db)):
    rate_limit.enforce(
        f"register:{rate_limit.client_ip(request)}",
        settings.GUEST_SIGNUP_LIMIT_PER_HOUR * 2, 3600,
        "Too many sign-ups from your network. Please try again later.",
    )
    try:
        return register_user(db, user_in)
    except HTTPException:
        raise
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database error occurred during registration"
        )

@router.post("/login", response_model=Token)
def login(request: Request, response: Response, user_in: UserLogin, db: Session = Depends(get_db)):
    rate_limit.enforce(
        f"login:{rate_limit.client_ip(request)}:{user_in.email.lower()}",
        settings.LOGIN_ATTEMPTS_PER_15_MIN, 900,
        "Too many login attempts. Please wait a few minutes and try again.",
    )
    try:
        user = authenticate_user(db, user_in)
        tokens = create_user_tokens(db, user.id)
        
        # Set cookies
        set_auth_cookies(response, request, tokens)
        
        return tokens
    except HTTPException:
        raise
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database error occurred during login"
        )

@router.post("/refresh", response_model=Token)
def refresh(
    request: Request,
    response: Response,
    refresh_in: TokenRefreshRequest = None,
    db: Session = Depends(get_db)
):
    refresh_token = None
    if refresh_in:
        refresh_token = refresh_in.refresh_token
    if not refresh_token:
        refresh_token = request.cookies.get("refresh_token")
        
    if not refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token missing"
        )
        
    try:
        tokens = refresh_user_token(db, refresh_token)
        
        # Set cookies
        set_auth_cookies(response, request, tokens)
        
        return tokens
    except HTTPException:
        raise
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database error occurred during token refresh"
        )

@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    body: TokenRefreshRequest = None,
    db: Session = Depends(get_db),
):
    # The frontend sends the refresh token in the body: browsers block the
    # cross-site cookie between Netlify and Render, so the cookie is a fallback.
    refresh_token = (body.refresh_token if body else None) or request.cookies.get("refresh_token")
    try:
        if refresh_token:
            revoke_refresh_token(db, refresh_token)
            
        delete_auth_cookies(response, request)
        
        return {"message": "Successfully logged out"}
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database error occurred during logout"
        )

@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user

@router.post("/guest", response_model=Token)
def login_as_guest(
    request: Request,
    response: Response,
    name: str = Query("Guest"),
    db: Session = Depends(get_db)
):
    rate_limit.enforce(
        f"guest:{rate_limit.client_ip(request)}",
        settings.GUEST_SIGNUP_LIMIT_PER_HOUR, 3600,
        "Too many guest sessions from your network. Please sign up or try again later.",
    )
    try:
        user = create_guest_user(db, name[:40])
        tokens = create_user_tokens(db, user.id)
        set_auth_cookies(response, request, tokens)
        return tokens
    except SQLAlchemyError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database error occurred during guest login"
        )

@router.post("/convert", response_model=UserOut)
def convert_guest(
    convert_in: UserCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if current_user.role != "guest":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only guest accounts can be converted"
        )
    
    # Check if email is already taken
    existing_user = db.query(User).filter(func.lower(User.email) == convert_in.email.lower()).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered"
        )
    
    current_user.email = convert_in.email.lower()
    current_user.hashed_password = get_password_hash(convert_in.password)
    current_user.role = "user"
    
    try:
        db.commit()
        db.refresh(current_user)
        return current_user
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to convert guest account"
        )



@router.get("/usage")
def get_usage(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return limits.usage(db, current_user)


def _forgot_message() -> str:
    return (f"If an account exists for that email, we have sent a 6-digit code to it. "
            f"The code expires in {settings.PASSWORD_RESET_MINUTES} minutes.")


@router.post("/forgot-password")
def forgot_password(
    request: Request,
    body: ForgotPasswordRequest,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
):
    email = body.email.lower()
    rate_limit.enforce(f"forgot:ip:{rate_limit.client_ip(request)}", 10, 3600,
                       "Too many reset requests. Please try again later.")
    rate_limit.enforce(f"forgot:email:{email}", 3, 3600,
                       "Too many reset requests for this email. Please check your inbox or try again later.")
    user = db.query(User).filter(func.lower(User.email) == email).first()
    # Same answer whether or not the account exists (no account enumeration).
    if user and user.is_active and user.role != "guest":
        code = create_password_reset(db, user)
        background.add_task(send_password_reset, user.email, code)
    return {"message": _forgot_message()}


@router.post("/reset-password")
def reset_password_route(request: Request, body: ResetPasswordRequest, db: Session = Depends(get_db)):
    rate_limit.enforce(f"reset:ip:{rate_limit.client_ip(request)}", 10, 900,
                       "Too many attempts. Please wait a few minutes and try again.")
    reset_password(db, body.email, body.code, body.password)
    return {"message": "Your password has been changed. Please sign in with the new password."}

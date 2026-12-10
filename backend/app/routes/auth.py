from fastapi import APIRouter, BackgroundTasks, Depends, Response, Request, HTTPException, status, Query
from sqlalchemy import func
from sqlalchemy.orm import Session
from sqlalchemy.exc import SQLAlchemyError
from backend.app.core.database import get_db
from backend.app.core.dependencies import get_current_user
from backend.app.core.config import settings
from backend.app.core import rate_limit
from backend.app.schemas.auth import (
    ForgotPasswordRequest, GoogleLoginRequest, GoogleLoginResponse, ResetPasswordRequest, Token, VerifyEmailRequest, VerifyResetCodeRequest, TokenRefreshRequest, UserCreate, UserLogin, UserOut,
)
from backend.app.services import account, email_verification, google_auth, limits
from backend.app.services.email_check import check_real_email
from backend.app.services.auth_service import (
    authenticate_user, create_guest_user, create_password_reset, find_resettable_user, verify_reset_code, create_user_tokens, refresh_user_token,
    register_user, reset_password, revoke_refresh_token,
)
from backend.app.services.email import send_password_reset, send_verification_code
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
    check_real_email(user_in.email)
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

@router.get("/google/config")
def google_config():
    """The public Client ID for Google's button; null when Google sign-in is off."""
    return {"client_id": settings.GOOGLE_CLIENT_ID or None}


@router.post("/google", response_model=GoogleLoginResponse)
def login_with_google(request: Request, response: Response, body: GoogleLoginRequest, db: Session = Depends(get_db)):
    """Sign in or sign up with a Google ID token (OpenID Connect)."""
    rate_limit.enforce(
        f"google:{rate_limit.client_ip(request)}", settings.LOGIN_ATTEMPTS_PER_15_MIN * 2, 900,
        "Too many sign-in attempts. Please wait a few minutes and try again.",
    )
    claims = google_auth.verify_id_token(body.credential)
    try:
        user, created = google_auth.sign_in(db, claims)
        tokens = create_user_tokens(db, user.id)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=500, detail="Database error occurred during Google sign-in")
    set_auth_cookies(response, request, tokens)
    return GoogleLoginResponse(**tokens.model_dump(), new_account=created)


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
def get_me(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    out = UserOut.model_validate(current_user)
    out.email_verified = email_verification.is_verified(db, current_user)
    out.display_name = account.display_name(db, current_user)
    return out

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
    
    check_real_email(convert_in.email)
    current_user.email = convert_in.email.lower()
    email_verification.reset_on_email_change(db, current_user)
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


RESEND_SECONDS = 60


@router.post("/forgot-password")
def forgot_password(request: Request, body: ForgotPasswordRequest, db: Session = Depends(get_db)):
    """Step 1: send a 6-digit code to a registered email."""
    email = body.email.lower()
    rate_limit.enforce(f"forgot:ip:{rate_limit.client_ip(request)}", 10, 3600,
                       "Too many reset requests. Please try again later.")
    user = find_resettable_user(db, email)
    if not user:
        raise HTTPException(status_code=404, detail="No ArcFlow account is registered with this email.")
    rate_limit.enforce(f"forgot:wait:{email}", 1, RESEND_SECONDS,
                       "Please wait a minute before requesting another code.")
    rate_limit.enforce(f"forgot:email:{email}", 5, 3600,
                       "Too many codes requested for this email. Please try again in an hour.")
    code = create_password_reset(db, user)
    if not send_password_reset(user.email, code):
        raise HTTPException(status_code=502, detail="We couldn't send the email right now. Please try again.")
    return {
        "message": f"We sent a 6-digit code to {user.email}. It expires in {settings.PASSWORD_RESET_MINUTES} minutes.",
        "resend_after": RESEND_SECONDS,
    }


@router.post("/verify-reset-code")
def verify_reset_code_route(request: Request, body: VerifyResetCodeRequest, db: Session = Depends(get_db)):
    """Step 2: check the code; returns the token needed to set a new password."""
    rate_limit.enforce(f"verify:ip:{rate_limit.client_ip(request)}", 20, 900,
                       "Too many attempts. Please wait a few minutes and try again.")
    return {"reset_token": verify_reset_code(db, body.email, body.code)}


@router.post("/reset-password")
def reset_password_route(request: Request, body: ResetPasswordRequest, db: Session = Depends(get_db)):
    """Step 3: set the new password (only after a verified code)."""
    rate_limit.enforce(f"reset:ip:{rate_limit.client_ip(request)}", 10, 900,
                       "Too many attempts. Please wait a few minutes and try again.")
    reset_password(db, body.reset_token, body.password)
    return {"message": "Your password has been changed. Please sign in with the new password."}



@router.post("/verify-email/send")
def send_email_verification(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Email a 6-digit code to the signed-in user's address."""
    rate_limit.enforce(f"verify-email:wait:{current_user.id}", 1, RESEND_SECONDS,
                       "Please wait a minute before requesting another code.")
    rate_limit.enforce(f"verify-email:hour:{current_user.id}", 5, 3600,
                       "Too many codes requested. Please try again in an hour.")
    code = email_verification.create_code(db, current_user)
    if not send_verification_code(current_user.email, code):
        raise HTTPException(status_code=502, detail="We couldn't send the email right now. Please try again.")
    return {"message": f"We sent a 6-digit code to {current_user.email}. It expires in 10 minutes.",
            "resend_after": RESEND_SECONDS}


@router.post("/verify-email/confirm")
def confirm_email_verification(
    request: Request, body: VerifyEmailRequest,
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user),
):
    rate_limit.enforce(f"verify-email:ip:{rate_limit.client_ip(request)}", 20, 900,
                       "Too many attempts. Please wait a few minutes and try again.")
    email_verification.confirm_code(db, current_user, body.code)
    return {"message": "Your email is verified.", "email_verified": True}

from fastapi import Depends, HTTPException, status, Request
from fastapi.security import OAuth2PasswordBearer
from jose import jwt, JWTError
from sqlalchemy.orm import Session
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.security import password_version
from backend.app.db_models.user import User, UserSettings

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login", auto_error=False)

def get_current_user(
    request: Request,
    token: str | None = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    
    # Check cookies if not provided in header
    if not token:
        token = request.cookies.get("access_token")
        # Cookie auth is sent automatically by browsers, so block cross-site
        # state-changing requests (CSRF). Header (Bearer) auth is unaffected.
        if token and request.method not in ("GET", "HEAD", "OPTIONS"):
            origin = (request.headers.get("origin") or "").rstrip("/")
            allowed = {
                settings.FRONTEND_URL.rstrip("/"),
                "http://localhost:3000", "http://127.0.0.1:3000",
                "http://localhost:5173", "http://127.0.0.1:5173",
            }
            if origin not in allowed:
                raise HTTPException(status_code=403, detail="Cross-site request blocked")
        if token and token.startswith("Bearer "):
            token = token[7:]
            
    if not token:
        raise credentials_exception

    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        user_id: str = payload.get("sub")
        token_type: str = payload.get("type")
        if user_id is None or token_type != "access":
            raise credentials_exception
    except JWTError:
        raise credentials_exception
        
    try:
        user_id_int = int(user_id)
    except ValueError:
        raise credentials_exception

    user = db.query(User).filter(User.id == user_id_int).first()
    if user is None:
        raise credentials_exception
    pv = payload.get("pv")
    if pv and pv != password_version(user.hashed_password):
        raise credentials_exception  # password changed since this token was issued
    prefs = db.get(UserSettings, user.id)
    if int(payload.get("sv") or 0) != (prefs.session_version if prefs else 0):
        raise credentials_exception  # "sign out all devices" was used after this token was issued
    if not user.is_active:
        raise HTTPException(status_code=400, detail="Inactive user")
        
    return user

def get_current_admin(
    current_user: User = Depends(get_current_user)
) -> User:
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required"
        )
    return current_user



def get_optional_user(
    request: Request,
    token: str | None = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User | None:
    """The signed-in user, or None (for endpoints that also work signed out)."""
    try:
        return get_current_user(request, token, db)
    except HTTPException:
        return None

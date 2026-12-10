from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import field_validator
from typing import Optional
import os

class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), ".env"),
        env_file_encoding="utf-8",
        extra="ignore"
    )
    
    DATABASE_URL: str
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    GEMINI_API_KEY: Optional[str] = None
    GROQ_API_KEY: Optional[str] = None
    GROQ_MODEL: str = "openai/gpt-oss-120b"
    GEMINI_MODEL: str = "gemini-2.5-flash"
    # Abuse limits (per client IP / per user, in-memory, per process)
    GENERATE_LIMIT_PER_HOUR: int = 20
    GUEST_SIGNUP_LIMIT_PER_HOUR: int = 5
    LOGIN_ATTEMPTS_PER_15_MIN: int = 10
    MAX_DESCRIPTION_CHARS: int = 5000
    FRONTEND_URL: str = "http://localhost:5173"
    # Per-account limits (admins are unlimited). AI = generate + edit calls,
    # counted over a rolling 24 hours and stored in the database.
    # Guests can look around the app but cannot use the AI or create projects:
    # they must create a free account first.
    DAILY_AI_LIMIT_USER: int = 15
    # Chat questions are cheap (no redesign), so they have their own, larger limit.
    DAILY_CHAT_LIMIT_USER: int = 80
    MAX_PROJECTS_USER: int = 3
    # Unverified accounts get this many until they verify their email. When it is not
    # lower than MAX_PROJECTS_USER, verifying gives no extra projects.
    MAX_PROJECTS_UNVERIFIED: int = 3
    MAX_WORKSPACES: int = 10
    # Approximate location (country/city) of feedback reports from the IP,
    # looked up with ipapi.co. Disclose this in the privacy policy.
    GEOIP_LOOKUP: bool = True
    # Reject made-up or temporary email domains at signup (DNS lookup).
    EMAIL_DOMAIN_CHECK: bool = True
    # Password reset email (Brevo transactional API; Render's free plan blocks SMTP).
    # Without BREVO_API_KEY the reset link is only written to the server log.
    BREVO_API_KEY: Optional[str] = None
    # Where new feedback/bug reports and failed generations are emailed (the owner).
    # Empty = no notification emails.
    ADMIN_NOTIFY_EMAIL: Optional[str] = None
    EMAIL_FROM: Optional[str] = None
    EMAIL_FROM_NAME: str = "ArcFlow"
    PASSWORD_RESET_MINUTES: int = 10
    # "Continue with Google": the OAuth Client ID from Google Cloud Console
    # (public, not a secret). Empty = Google sign-in is turned off.
    GOOGLE_CLIENT_ID: Optional[str] = None

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def validate_database_url(cls, v: str) -> str:
        if not v or "host/dbname" in v:
            backend_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
            db_path = os.path.join(backend_dir, "designdoc.db")
            # Convert Windows path backslash to forward slash for standard URL syntax
            db_path = db_path.replace("\\", "/")
            return f"sqlite:///{db_path}"
        return v

settings = Settings()

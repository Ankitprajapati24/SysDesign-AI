from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, Index, Text, UniqueConstraint
from sqlalchemy.orm import relationship
from backend.app.core.database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    role = Column(String(20), default="user", nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    # Relationships
    projects = relationship("Project", back_populates="owner", cascade="all, delete-orphan")
    refresh_tokens = relationship("RefreshToken", back_populates="user", cascade="all, delete-orphan")

class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id = Column(Integer, primary_key=True, index=True)
    token = Column(String, unique=True, index=True, nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    is_revoked = Column(Boolean, default=False)

    # Relationships
    user = relationship("User", back_populates="refresh_tokens")


class PasswordResetToken(Base):
    """One-time reset link. Only a SHA-256 hash of the token is stored."""
    __tablename__ = "password_reset_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(64), unique=True, index=True, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class EmailVerification(Base):
    """Email-ownership status, one row per user. No row means not verified
    (true for every account created before this feature). Kept out of
    `users` so production needs no ALTER TABLE."""
    __tablename__ = "email_verifications"

    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    verified_at = Column(DateTime, nullable=True)
    # The pending 6-digit code (keyed hash only), if one was sent.
    code_hash = Column(String(64), nullable=True)
    code_created_at = Column(DateTime, nullable=True)
    code_expires_at = Column(DateTime, nullable=True)


class UserSettings(Base):
    """Profile and preferences, one row per user (created on first save).
    Kept out of `users` so production needs no ALTER TABLE."""
    __tablename__ = "user_settings"

    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    display_name = Column(String(50), nullable=True)
    preferences = Column(Text, nullable=True)  # JSON: theme, accent, chat_side, default_tab
    # "Sign out all devices" bumps this; access tokens carry it as `sv`
    # and are rejected once it no longer matches.
    session_version = Column(Integer, default=0, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class UsageEvent(Base):
    """One row per successful AI call (generate / edit), for daily limits."""
    __tablename__ = "usage_events"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    kind = Column(String(20), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    __table_args__ = (Index("ix_usage_events_user_created", "user_id", "created_at"),)


class OAuthAccount(Base):
    """A sign-in provider linked to a user ("Continue with Google").
    `subject` is the provider's permanent user id (Google's `sub` claim), which
    never changes even if the person changes their Google email. Kept out of
    `users` so production needs no ALTER TABLE."""
    __tablename__ = "oauth_accounts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    provider = Column(String(20), nullable=False)
    subject = Column(String(255), nullable=False)
    email = Column(String, nullable=True)  # the provider's email when linked, for support
    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (UniqueConstraint("provider", "subject", name="uq_oauth_provider_subject"),)

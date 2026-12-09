from datetime import datetime

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Index, Integer, LargeBinary, String, Text
from backend.app.core.database import Base


class FeedbackReport(Base):
    """One report: written by a user ("user"), sent automatically by the
    browser when something breaks ("auto"), or recorded by the server when a
    request crashes ("server"). Identical automatic errors are grouped into
    one row with an occurrence counter."""
    __tablename__ = "feedback_reports"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    contact_email = Column(String(254), nullable=True)  # for reports sent while signed out

    source = Column(String(10), nullable=False, default="user")    # user | auto | server
    kind = Column(String(20), nullable=False, default="bug")       # bug | idea | question | praise | error
    status = Column(String(20), nullable=False, default="new")     # new | in_progress | fixed | closed
    message = Column(Text, nullable=True)

    # Diagnostic context
    page = Column(String(300), nullable=True)
    action = Column(String(300), nullable=True)
    error_message = Column(Text, nullable=True)
    error_details = Column(Text, nullable=True)
    breadcrumbs = Column(Text, nullable=True)      # JSON list of the last actions
    user_agent = Column(String(400), nullable=True)
    ip = Column(String(64), nullable=True)
    country = Column(String(80), nullable=True)
    city = Column(String(120), nullable=True)
    timezone = Column(String(64), nullable=True)
    client_time = Column(String(40), nullable=True)
    screen = Column(String(40), nullable=True)
    app_version = Column(String(40), nullable=True)

    # Grouping of repeated automatic errors
    fingerprint = Column(String(64), nullable=True, index=True)
    occurrences = Column(Integer, nullable=False, default=1)
    last_seen_at = Column(DateTime, default=datetime.utcnow)

    # Follow-up
    admin_note = Column(Text, nullable=True)
    has_unread_reply = Column(Boolean, nullable=False, default=False)
    resolved_at = Column(DateTime, nullable=True)
    rating = Column(String(10), nullable=True)      # up | down
    rating_comment = Column(Text, nullable=True)
    rated_at = Column(DateTime, nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (Index("ix_feedback_status_created", "status", "created_at"),)


class FeedbackMessage(Base):
    """A reply in the conversation about a report (admin ↔ user)."""
    __tablename__ = "feedback_messages"

    id = Column(Integer, primary_key=True)
    report_id = Column(Integer, ForeignKey("feedback_reports.id", ondelete="CASCADE"), nullable=False, index=True)
    author = Column(String(10), nullable=False)  # admin | user
    body = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class FeedbackAttachment(Base):
    """A voice note or screenshot sent with a user's report. Small files only
    (limits in feedback_service), stored in the database so they go wherever the
    report goes and are deleted with it. Only admins can open them."""
    __tablename__ = "feedback_attachments"

    id = Column(Integer, primary_key=True)
    report_id = Column(Integer, ForeignKey("feedback_reports.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = Column(String(10), nullable=False)       # voice | image
    mime = Column(String(40), nullable=False)       # checked against the file's first bytes
    size = Column(Integer, nullable=False)
    duration_sec = Column(Integer, nullable=True)   # voice notes: length reported by the browser
    data = Column(LargeBinary, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

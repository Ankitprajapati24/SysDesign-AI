"""Feedback & bug reports: user reports, automatic browser errors, server
crashes, the admin inbox, and closing the loop with the user."""
import hashlib
import ipaddress
import json
import logging
import re
import urllib.request
from datetime import datetime
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.core.database import SessionLocal
from backend.app.db_models.feedback import FeedbackMessage, FeedbackReport
from backend.app.db_models.user import User
from backend.app.schemas.feedback import FeedbackCreate

logger = logging.getLogger("designdoc")

# Secrets must never be stored, even if they appear in an error or breadcrumb.
_SECRETS = [
    (re.compile(r"(?i)bearer\s+[a-z0-9\-_.]+"), "Bearer [redacted]"),
    (re.compile(r"eyJ[a-zA-Z0-9_-]{8,}\.[a-zA-Z0-9_-]{8,}\.[a-zA-Z0-9_-]{8,}"), "[redacted-token]"),
    (re.compile(r"(?i)(password|passwd|token|secret|api[_-]?key|code)(\"?\s*[:=]\s*\"?)[^\s\"&,}]+"), r"\1\2[redacted]"),
]


def redact(text: Optional[str]) -> Optional[str]:
    if not text:
        return text
    for pattern, repl in _SECRETS:
        text = pattern.sub(repl, text)
    return text


def _fingerprint(source: str, message: str, page: str) -> str:
    # Numbers vary between occurrences (ids, line numbers): ignore them when grouping.
    norm = re.sub(r"\d+", "N", f"{source}|{message}|{page}")
    return hashlib.sha256(norm.encode()).hexdigest()


def _group_existing(db: Session, fingerprint: str) -> Optional[FeedbackReport]:
    """An open report for the same error: count it instead of adding a row."""
    row = db.query(FeedbackReport).filter(
        FeedbackReport.fingerprint == fingerprint, FeedbackReport.status != "closed",
    ).order_by(FeedbackReport.id.desc()).first()
    if row:
        row.occurrences = (row.occurrences or 1) + 1
        row.last_seen_at = datetime.utcnow()
        db.commit()
    return row


def create_report(db: Session, body: FeedbackCreate, user: Optional[User], ip: str, user_agent: str) -> FeedbackReport:
    c = body.context
    page = (c.page or "")[:300]
    fp = None
    if body.source == "auto":
        fp = _fingerprint("auto", c.error_message or "", page)
        existing = _group_existing(db, fp)
        if existing:
            return existing
    report = FeedbackReport(
        user_id=user.id if user else None,
        contact_email=None if user else body.contact_email,
        source=body.source,
        kind=body.kind,
        message=redact(body.message) or None,
        page=page or None,
        action=redact(c.action),
        error_message=redact(c.error_message),
        error_details=redact(c.error_details),
        breadcrumbs=redact(json.dumps([b.model_dump() for b in c.breadcrumbs])) if c.breadcrumbs else None,
        user_agent=(user_agent or "")[:400] or None,
        ip=ip[:64] if ip else None,
        timezone=c.timezone,
        client_time=c.client_time,
        screen=c.screen,
        app_version=c.app_version,
        fingerprint=fp,
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return report


def record_server_error(method: str, path: str, error: str, details: str, ip: str, user_agent: str, user_id: Optional[int]) -> None:
    """Called by the error middleware. Uses its own session and never raises."""
    db = SessionLocal()
    try:
        fp = _fingerprint("server", f"{method} {error}", path)
        if _group_existing(db, fp):
            return
        db.add(FeedbackReport(
            user_id=user_id, source="server", kind="error",
            page=path[:300], action=f"{method} {path}"[:300],
            error_message=redact(error)[:2000], error_details=redact(details)[-8000:],
            ip=(ip or "")[:64] or None, user_agent=(user_agent or "")[:400] or None, fingerprint=fp,
        ))
        db.commit()
    except Exception:  # recording an error must never cause another one
        logger.exception("Could not record server error")
    finally:
        db.close()


def lookup_location(report_id: int, ip: Optional[str]) -> None:
    """Approximate country/city from the IP (background task; never raises)."""
    if not settings.GEOIP_LOOKUP or not ip:
        return
    try:
        if not ipaddress.ip_address(ip).is_global:
            return  # localhost / private network: nothing to look up
        req = urllib.request.Request(f"https://ipapi.co/{ip}/json/", headers={"User-Agent": "arcflow-feedback"})
        with urllib.request.urlopen(req, timeout=4) as resp:
            data = json.loads(resp.read()[:20_000])
        if data.get("error"):
            return
        db = SessionLocal()
        try:
            row = db.get(FeedbackReport, report_id)
            if row:
                row.country = (data.get("country_name") or "")[:80] or None
                row.city = ", ".join(p for p in (data.get("city"), data.get("region")) if p)[:120] or None
                db.commit()
        finally:
            db.close()
    except Exception as e:
        logger.info("Location lookup skipped: %s", e)


# ---- user side -------------------------------------------------------------

def _owned(db: Session, user: User, report_id: int) -> FeedbackReport:
    row = db.query(FeedbackReport).filter(FeedbackReport.id == report_id, FeedbackReport.user_id == user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Report not found")
    return row


def _messages(db: Session, report_id: int):
    return db.query(FeedbackMessage).filter(FeedbackMessage.report_id == report_id).order_by(FeedbackMessage.id).all()


def user_view(db: Session, row: FeedbackReport) -> dict:
    return {
        "id": row.id, "kind": row.kind, "status": row.status, "message": row.message,
        "page": row.page, "created_at": row.created_at, "resolved_at": row.resolved_at,
        "rating": row.rating, "has_unread_reply": row.has_unread_reply,
        "messages": [{"author": m.author, "body": m.body, "created_at": m.created_at} for m in _messages(db, row.id)],
    }


def my_reports(db: Session, user: User) -> list:
    rows = db.query(FeedbackReport).filter(FeedbackReport.user_id == user.id, FeedbackReport.source == "user") \
        .order_by(FeedbackReport.id.desc()).limit(50).all()
    out = [user_view(db, r) for r in rows]
    for r in rows:  # opening the list marks replies as read
        r.has_unread_reply = False
    db.commit()
    return out


def unread_count(db: Session, user: User) -> int:
    return db.query(func.count(FeedbackReport.id)).filter(
        FeedbackReport.user_id == user.id, FeedbackReport.has_unread_reply.is_(True)).scalar()


def user_reply(db: Session, user: User, report_id: int, body: str) -> None:
    row = _owned(db, user, report_id)
    db.add(FeedbackMessage(report_id=row.id, author="user", body=body.strip()))
    if row.status in ("fixed", "closed"):
        row.status = "in_progress"  # the user says it's not solved: reopen
        row.resolved_at = None
    db.commit()


def rate(db: Session, user: User, report_id: int, rating: str, comment: str) -> None:
    row = _owned(db, user, report_id)
    if row.status not in ("fixed", "closed"):
        raise HTTPException(status_code=400, detail="You can rate a report once it's marked fixed.")
    row.rating = rating
    row.rating_comment = comment.strip() or None
    row.rated_at = datetime.utcnow()
    if rating == "down":
        row.status = "in_progress"  # not fixed for the user: reopen
        row.resolved_at = None
    db.commit()


# ---- admin side ------------------------------------------------------------

def contact_for(db: Session, row: FeedbackReport) -> Optional[str]:
    if row.user_id:
        u = db.get(User, row.user_id)
        if u and u.role != "guest":
            return u.email
    return row.contact_email


def admin_list(db: Session, status: Optional[str], kind: Optional[str], source: Optional[str],
               q: Optional[str], page: int, page_size: int) -> dict:
    base = db.query(FeedbackReport)
    if kind:
        base = base.filter(FeedbackReport.kind == kind)
    if source:
        base = base.filter(FeedbackReport.source == source)
    if q:
        like = f"%{q.lower()}%"
        base = base.filter(func.lower(func.coalesce(FeedbackReport.message, "") + " " +
                                      func.coalesce(FeedbackReport.error_message, "")).like(like))
    counts = dict(base.with_entities(FeedbackReport.status, func.count(FeedbackReport.id))
                  .group_by(FeedbackReport.status).all())
    if status:
        base = base.filter(FeedbackReport.status == status)
    total = base.count()
    rows = base.order_by(FeedbackReport.last_seen_at.desc(), FeedbackReport.id.desc()) \
        .offset((page - 1) * page_size).limit(page_size).all()
    emails = dict(db.query(User.id, User.email).filter(User.id.in_({r.user_id for r in rows if r.user_id})).all()) \
        if rows else {}
    items = [{
        "id": r.id, "source": r.source, "kind": r.kind, "status": r.status,
        "summary": (r.message or r.error_message or "")[:160],
        "page": r.page, "user_email": emails.get(r.user_id) or r.contact_email,
        "country": r.country, "occurrences": r.occurrences, "rating": r.rating,
        "created_at": r.created_at, "last_seen_at": r.last_seen_at,
    } for r in rows]
    return {"items": items, "total": total, "counts": counts}


def admin_detail(db: Session, report_id: int) -> dict:
    r = db.get(FeedbackReport, report_id)
    if not r:
        raise HTTPException(status_code=404, detail="Report not found")
    u = db.get(User, r.user_id) if r.user_id else None
    try:
        crumbs = json.loads(r.breadcrumbs) if r.breadcrumbs else []
    except ValueError:
        crumbs = []
    return {
        "id": r.id, "source": r.source, "kind": r.kind, "status": r.status, "message": r.message,
        "user": {"id": u.id, "email": u.email, "role": u.role} if u else None,
        "contact_email": contact_for(db, r),
        "page": r.page, "action": r.action, "error_message": r.error_message, "error_details": r.error_details,
        "breadcrumbs": crumbs, "user_agent": r.user_agent, "ip": r.ip, "country": r.country, "city": r.city,
        "timezone": r.timezone, "client_time": r.client_time, "screen": r.screen, "app_version": r.app_version,
        "occurrences": r.occurrences, "created_at": r.created_at, "last_seen_at": r.last_seen_at,
        "admin_note": r.admin_note, "resolved_at": r.resolved_at,
        "rating": r.rating, "rating_comment": r.rating_comment, "rated_at": r.rated_at,
        "messages": [{"author": m.author, "body": m.body, "created_at": m.created_at} for m in _messages(db, r.id)],
    }


def admin_update(db: Session, report_id: int, status: Optional[str], note: Optional[str]) -> tuple:
    """Returns (report, became_fixed)."""
    r = db.get(FeedbackReport, report_id)
    if not r:
        raise HTTPException(status_code=404, detail="Report not found")
    became_fixed = False
    if status and status != r.status:
        became_fixed = status == "fixed"
        r.status = status
        r.resolved_at = datetime.utcnow() if status in ("fixed", "closed") else None
        if became_fixed and r.source == "user":
            r.has_unread_reply = True
            r.rating = None  # ask for a fresh rating of this fix
    if note is not None:
        r.admin_note = note.strip() or None
    db.commit()
    return r, became_fixed


def admin_reply(db: Session, report_id: int, body: str) -> FeedbackReport:
    r = db.get(FeedbackReport, report_id)
    if not r:
        raise HTTPException(status_code=404, detail="Report not found")
    db.add(FeedbackMessage(report_id=r.id, author="admin", body=body.strip()))
    r.has_unread_reply = True
    if r.status == "new":
        r.status = "in_progress"
    db.commit()
    return r

"""Feedback & bug reports: user reports, automatic browser errors, server
crashes, the admin inbox, and closing the loop with the user."""
import hashlib
import ipaddress
import json
import logging
import re
import threading
import urllib.request
from datetime import datetime
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.core.database import SessionLocal
from backend.app.db_models.feedback import FeedbackAttachment, FeedbackMessage, FeedbackReport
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


KIND_NAMES = {"bug": "Bug report", "idea": "Idea", "question": "Question", "praise": "Praise"}


def admin_alert_for(report: FeedbackReport, user: Optional[User], files=()) -> tuple:
    """(subject, lines) for the owner's email about a new user report."""
    kind = KIND_NAMES.get(report.kind, "Report")
    who = user.email if user and user.role != "guest" else (report.contact_email or "a visitor (no email given)")
    attached = [("voice note" if f[0] == "voice" else "screenshot") for f in files]
    lines = [f"{kind} #{report.id} from {who}"]
    if report.message:
        lines.append(f"Message: {report.message[:600]}")
    if attached:
        lines.append("Attached: " + " and ".join(attached))
    if report.page:
        lines.append(f"Page: {report.page}")
    return (f"ArcFlow: new {kind.lower()} #{report.id}", lines)


def record_generation_failure(user: User, action: str, request_text: str, errors: list,
                              quota: bool, ip: str, user_agent: str) -> Optional[int]:
    """A generate/edit that the AI could not complete: saved as a server error report
    (one row per failure, not grouped) so the admin sees who, what they asked and why.
    Uses its own session and never raises. Returns the report id."""
    db = SessionLocal()
    try:
        reason = "AI providers at capacity (quota)" if quota else "AI returned an unusable design"
        details = f"User's request ({action}):\n{request_text}\n\nProvider errors:\n" + \
            "\n".join(f"- {e[:600]}" for e in errors)
        row = FeedbackReport(
            user_id=user.id, source="server", kind="error",
            page="/app", action=f"{action} failed"[:300],
            error_message=redact(f"Generation failed: {reason}")[:2000],
            error_details=redact(details)[-8000:],
            ip=(ip or "")[:64] or None, user_agent=(user_agent or "")[:400] or None,
        )
        db.add(row)
        db.commit()
        return row.id
    except Exception:
        logger.exception("Could not record generation failure")
        return None
    finally:
        db.close()


def report_ai_failure(request, user: User, action: str, text: str, errors: list, quota: bool) -> None:
    """A generation, edit or chat the AI couldn't complete: save it for the admin inbox and
    email the owner, at most once every 30 minutes (so an AI outage sends one email, not
    hundreds; every failure is still saved). Never raises."""
    from backend.app.core import rate_limit
    from backend.app.services.email import send_admin_alert
    rid = record_generation_failure(user, action, text, errors, quota,
                                    rate_limit.client_ip(request), request.headers.get("user-agent", ""))
    if rid and rate_limit.allow("admin-alert:ai-failure", 1, 1800):
        lines = [f"A {action} failed (report #{rid}).", f"User: {user.email}",
                 f"Reason: {'AI providers at capacity' if quota else 'the AI returned an unusable answer'}",
                 f"What they asked: {text[:300]}"]
        threading.Thread(target=send_admin_alert, args=(f"ArcFlow: a {action} failed", lines), daemon=True).start()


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
    with_files = dict(db.query(FeedbackAttachment.report_id, func.count(FeedbackAttachment.id))
                      .filter(FeedbackAttachment.report_id.in_([r.id for r in rows]))
                      .group_by(FeedbackAttachment.report_id).all()) if rows else {}
    kinds = {}
    if with_files:
        for rid, k in db.query(FeedbackAttachment.report_id, FeedbackAttachment.kind) \
                .filter(FeedbackAttachment.report_id.in_(list(with_files))).all():
            kinds.setdefault(rid, set()).add(k)
    items = [{
        "id": r.id, "source": r.source, "kind": r.kind, "status": r.status,
        "summary": (r.message or r.error_message or ("(voice note)" if "voice" in kinds.get(r.id, ()) else ""))[:160],
        "has_voice": "voice" in kinds.get(r.id, ()), "has_image": "image" in kinds.get(r.id, ()),
        "page": r.page, "user_email": emails.get(r.user_id) or r.contact_email,
        "country": r.country, "occurrences": r.occurrences, "rating": r.rating,
        "created_at": r.created_at, "last_seen_at": r.last_seen_at,
    } for r in rows]
    return {"items": items, "total": total, "counts": counts}


# ---- attachments: voice notes and screenshots --------------------------------

MAX_VOICE_BYTES = 3 * 1024 * 1024   # about 3 minutes of browser-recorded Opus/AAC
MAX_IMAGE_BYTES = 4 * 1024 * 1024
MAX_VOICE_SECONDS = 300


def _sniff(data: bytes) -> Optional[str]:
    """The real file type from its first bytes ("magic numbers"), whatever the
    browser claims. Anything else is refused."""
    head = data[:16]
    if head.startswith(b"\x1a\x45\xdf\xa3"):
        return "audio/webm"
    if head.startswith(b"OggS"):
        return "audio/ogg"
    if head[4:8] == b"ftyp":
        return "audio/mp4"                       # Safari records AAC in MP4
    if head.startswith(b"ID3") or head[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
        return "audio/mpeg"
    if head.startswith(b"RIFF") and head[8:12] == b"WAVE":
        return "audio/wav"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if head.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if head.startswith(b"RIFF") and head[8:12] == b"WEBP":
        return "image/webp"
    return None


def check_attachment(kind: str, data: bytes) -> str:
    """Validate one upload; returns its real MIME type or raises 400/413."""
    limit = MAX_VOICE_BYTES if kind == "voice" else MAX_IMAGE_BYTES
    if not data:
        raise HTTPException(status_code=400, detail="The attached file is empty.")
    if len(data) > limit:
        raise HTTPException(status_code=413, detail=(
            "The voice note is too long. Please keep it under 3 minutes." if kind == "voice"
            else "The screenshot is too large. Please attach an image under 4 MB."))
    mime = _sniff(data)
    if not mime or not mime.startswith("audio/" if kind == "voice" else "image/"):
        raise HTTPException(status_code=400, detail=(
            "That recording format isn't supported." if kind == "voice"
            else "Please attach a PNG, JPEG or WebP image."))
    return mime


def add_attachment(db: Session, report: FeedbackReport, kind: str, mime: str, data: bytes,
                   duration_sec: Optional[int] = None) -> None:
    if duration_sec is not None:
        duration_sec = max(0, min(int(duration_sec), MAX_VOICE_SECONDS))
    db.add(FeedbackAttachment(report_id=report.id, kind=kind, mime=mime, size=len(data),
                              duration_sec=duration_sec, data=data))
    db.commit()


def _attachments_meta(db: Session, report_id: int) -> list:
    rows = db.query(FeedbackAttachment.id, FeedbackAttachment.kind, FeedbackAttachment.mime,
                    FeedbackAttachment.size, FeedbackAttachment.duration_sec) \
        .filter(FeedbackAttachment.report_id == report_id).order_by(FeedbackAttachment.id).all()
    return [{"id": a.id, "kind": a.kind, "mime": a.mime, "size": a.size, "duration_sec": a.duration_sec}
            for a in rows]


def get_attachment(db: Session, attachment_id: int) -> FeedbackAttachment:
    a = db.get(FeedbackAttachment, attachment_id)
    if not a:
        raise HTTPException(status_code=404, detail="Attachment not found")
    return a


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
        "attachments": _attachments_meta(db, r.id),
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

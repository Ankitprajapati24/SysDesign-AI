import json
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile
from pydantic import ValidationError
from sqlalchemy.orm import Session

from backend.app.core import rate_limit
from backend.app.core.database import get_db
from backend.app.core.dependencies import get_current_admin, get_current_user, get_optional_user
from backend.app.db_models.user import User
from backend.app.schemas.feedback import AdminReply, AdminUpdate, FeedbackCreate, MessageIn, RatingIn
from backend.app.services import feedback_service as fb
from backend.app.services.email import send_admin_alert, send_feedback_fixed, send_feedback_reply

router = APIRouter()


# ---- anyone (signed in or not) ---------------------------------------------

@router.post("", status_code=201)
def submit(
    request: Request, body: FeedbackCreate, background: BackgroundTasks,
    db: Session = Depends(get_db), user: Optional[User] = Depends(get_optional_user),
):
    if body.source == "user" and len(body.message) < 3:  # has_voice only counts with a real file
        raise HTTPException(status_code=422, detail="Please describe the problem or idea in a few words")
    return _save(request, body, background, db, user)


def _save(request, body, background, db, user, files=()):
    ip = rate_limit.client_ip(request)
    if body.source == "user":
        rate_limit.enforce(f"feedback:user:{ip}", 10, 3600, "You've sent a lot of reports. Please try again later.")
    else:
        rate_limit.enforce(f"feedback:auto:{ip}", 30, 3600, "Too many automatic reports.")
    report = fb.create_report(db, body, user, ip, request.headers.get("user-agent", ""))
    for kind, mime, data, duration in files:
        fb.add_attachment(db, report, kind, mime, data, duration)
    if report.occurrences == 1:
        background.add_task(fb.lookup_location, report.id, report.ip)
    if body.source == "user":  # people writing to us: always tell the owner
        background.add_task(send_admin_alert, *fb.admin_alert_for(report, user, files))
    return {"id": report.id, "message": "Thanks! Your report was sent to the ArcFlow team."}


async def _read_limited(upload: UploadFile, limit: int) -> bytes:
    data = await upload.read(limit + 1)  # never read more than the limit allows
    return data


@router.post("/with-files", status_code=201)
async def submit_with_files(
    request: Request, background: BackgroundTasks,
    payload: str = Form(..., max_length=20000),
    voice: Optional[UploadFile] = File(None),
    voice_seconds: Optional[int] = Form(None),
    screenshot: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db), user: Optional[User] = Depends(get_optional_user),
):
    """A user report with an optional voice note and/or screenshot (multipart form)."""
    files = []
    if voice is not None:
        data = await _read_limited(voice, fb.MAX_VOICE_BYTES)
        files.append(("voice", fb.check_attachment("voice", data), data, voice_seconds))
    if screenshot is not None:
        data = await _read_limited(screenshot, fb.MAX_IMAGE_BYTES)
        files.append(("image", fb.check_attachment("image", data), data, None))
    try:
        raw = json.loads(payload)
        if not isinstance(raw, dict):
            raise ValueError
        raw["source"] = "user"
        raw["has_voice"] = any(f[0] == "voice" for f in files)
        body = FeedbackCreate.model_validate(raw)
    except (ValueError, ValidationError) as e:
        msg = e.errors()[0]["msg"].replace("Value error, ", "") if isinstance(e, ValidationError) else "Invalid report"
        raise HTTPException(status_code=422, detail=msg)
    return _save(request, body, background, db, user, files)


# ---- the signed-in user's own reports --------------------------------------

@router.get("/mine")
def my_reports(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return fb.my_reports(db, user)


@router.get("/unread")
def unread(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return {"count": fb.unread_count(db, user)}


@router.post("/{report_id}/reply")
def reply(report_id: int, body: MessageIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rate_limit.enforce(f"feedback:reply:{user.id}", 20, 3600, "Too many replies. Please try again later.")
    fb.user_reply(db, user, report_id, body.body)
    return {"ok": True}


@router.post("/{report_id}/rate")
def rate(report_id: int, body: RatingIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    fb.rate(db, user, report_id, body.rating, body.comment)
    return {"ok": True}


# ---- admin inbox -----------------------------------------------------------

@router.get("/admin/reports")
def admin_list(
    status: Optional[str] = None, kind: Optional[str] = None, source: Optional[str] = None,
    q: Optional[str] = Query(default=None, max_length=100),
    page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db), admin: User = Depends(get_current_admin),
):
    return fb.admin_list(db, status, kind, source, q, page, page_size)


@router.get("/admin/reports/{report_id}")
def admin_detail(report_id: int, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    return fb.admin_detail(db, report_id)


@router.get("/admin/attachments/{attachment_id}")
def admin_attachment(attachment_id: int, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    """The voice note or screenshot itself, for the admin inbox to play or show."""
    a = fb.get_attachment(db, attachment_id)
    return Response(content=a.data, media_type=a.mime, headers={
        "Content-Disposition": f'inline; filename="report-{a.report_id}-{a.kind}"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
    })


@router.patch("/admin/reports/{report_id}")
def admin_update(report_id: int, body: AdminUpdate, background: BackgroundTasks,
                 db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    report, became_fixed = fb.admin_update(db, report_id, body.status, body.admin_note)
    emailed = False
    if became_fixed and report.source == "user":
        to = fb.contact_for(db, report)
        if to:
            background.add_task(send_feedback_fixed, to, report.id, (report.message or "")[:500])
            emailed = True
    return {"status": report.status, "emailed": emailed}


@router.post("/admin/reports/{report_id}/reply")
def admin_reply(report_id: int, body: AdminReply, background: BackgroundTasks,
                db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    report = fb.admin_reply(db, report_id, body.body)
    to = fb.contact_for(db, report) if body.notify else None
    if to:
        background.add_task(send_feedback_reply, to, report.id, body.body)
    return {"status": report.status, "emailed": bool(to)}

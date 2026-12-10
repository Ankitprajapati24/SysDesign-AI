from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.app.core import rate_limit
from backend.app.core.database import get_db
from backend.app.core.dependencies import get_current_user
from backend.app.db_models.project import ChatMessage
from backend.app.db_models.user import User
from backend.app.services import feedback_service as fb
from backend.app.services import chat_service, design_pipeline, limits
from backend.app.services.project_service import get_project

router = APIRouter()


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    project_id: Optional[int] = None
    # Only used before a project exists (afterwards the server keeps the history).
    history: List[Turn] = Field(default=[], max_length=10)


@router.post("/chat")
def chat(request: Request, body: ChatIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rate_limit.enforce(f"chat:user:{user.id}", 20, 300, "You're sending messages very quickly. Please wait a moment.")
    message = body.message.strip()
    if not message:
        raise HTTPException(status_code=422, detail="message: Please type a message")

    project = None
    if body.project_id is not None:
        project = get_project(db, body.project_id, user.id)
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")
    limits.check_chat(db, user)

    if project:
        artifacts = design_pipeline.load_artifacts(project)
        summary = chat_service.project_summary(design_pipeline.load_model(artifacts), artifacts)
        rows = db.query(ChatMessage).filter(ChatMessage.project_id == project.id) \
            .order_by(ChatMessage.id.desc()).limit(chat_service.HISTORY_TURNS).all()
        history = [{"role": r.role, "content": r.content} for r in reversed(rows)]
    else:
        summary = None
        history = [t.model_dump() for t in body.history]

    try:
        result = chat_service.chat(message, history, summary)
    except chat_service.ChatFailed as e:
        errors = [m for m in str(e).split(" | ") if m]
        quota = bool(errors) and all(design_pipeline._is_quota_error(m) for m in errors)
        fb.report_ai_failure(request, user, "chat", (f"Project #{project.id}: " if project else "") + message, errors, quota)
        raise HTTPException(status_code=503, detail="The assistant is busy right now. Please try again in a moment.")
    limits.record_ai(db, user, "chat")

    if project:
        db.add(ChatMessage(project_id=project.id, role="user", content=message, intent=result["intent"]))
        if result["intent"] != "change":  # the edit result is saved by the edit route instead
            db.add(ChatMessage(project_id=project.id, role="assistant", content=result["reply"], intent=result["intent"]))
        db.commit()
    return result


@router.get("/projects/{project_id}/chat")
def chat_history(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if not get_project(db, project_id, user.id):
        raise HTTPException(status_code=404, detail="Project not found")
    rows = db.query(ChatMessage).filter(ChatMessage.project_id == project_id).order_by(ChatMessage.id).limit(200).all()
    return [{"role": r.role, "content": r.content, "intent": r.intent, "created_at": r.created_at} for r in rows]

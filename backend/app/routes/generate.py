import json
import logging
import traceback

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.core import rate_limit
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.dependencies import get_current_user
from backend.app.db_models.project import ChatMessage, ProjectVersion
from backend.app.db_models.user import User
from backend.app.schemas.generate import EditInput, ProjectInput
from backend.app.services import design_pipeline as pipeline
from backend.app.services import limits
from backend.app.services.design_model import diff_models
from backend.app.services.project_service import get_project
from backend.app.services.prompt_builder import build_edit_prompt, build_main_prompt
from backend.app.services import workspace_service as ws_service
from backend.app.services import generation_options
from backend.app.services import feedback_service as fb

logger = logging.getLogger("designdoc")
router = APIRouter()


def _enforce_generation_limits(request: Request, user: User) -> None:
    rate_limit.enforce(
        f"generate:user:{user.id}",
        settings.GENERATE_LIMIT_PER_HOUR, 3600,
        "You have reached the hourly generation limit. Please try again later.",
    )
    rate_limit.enforce(
        f"generate:ip:{rate_limit.client_ip(request)}",
        settings.GENERATE_LIMIT_PER_HOUR * 2, 3600,
        "Too many generations from your network. Please try again later.",
    )


def _run(build_prompt, options, request: Request = None, user: User = None, action: str = "", text: str = "") -> pipeline.GenerationResult:
    try:
        return pipeline.run_llm(build_prompt, options)
    except pipeline.GenerationFailed as e:
        if request is not None and user is not None:
            fb.report_ai_failure(request, user, action, text, e.errors, e.quota)
        if e.quota:
            raise HTTPException(
                status_code=503,
                detail="Our AI providers are at capacity right now. Please try again in a minute.",
                headers={"Retry-After": "60"},
            )
        raise HTTPException(
            status_code=502,
            detail="The AI returned an incomplete design this time. Please try again; rephrasing or adding detail often helps.",
        )


def _owned_project(db: Session, project_id: int, user: User):
    project = get_project(db, project_id, user.id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


# Plain `def` routes: FastAPI runs them in a worker thread, so slow LLM calls
# never block other requests.

@router.post("/generate")
def generate_artifacts(
    request: Request,
    project: ProjectInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _enforce_generation_limits(request, current_user)
    limits.check_new_project(db, current_user)
    limits.check_ai(db, current_user)
    # Check the workspace before the (slow, limited) AI call, not after.
    workspace = ws_service.resolve(db, current_user, project.workspace_id)
    options = project.options
    result = _run(lambda err: build_main_prompt(project.description, err, options), options,
                  request, current_user, "generation", project.description)
    limits.record_ai(db, current_user, "generate")
    try:
        saved, version = pipeline.create_project(db, current_user.id, project.description, result)
        ws_service.assign(db, saved, workspace)
        db.commit()
    except Exception:
        db.rollback()
        logger.error(f"Saving generated project failed: {traceback.format_exc()}")
        raise HTTPException(status_code=500, detail="Your design was generated but could not be saved. Please try again.")

    return {
        "success": True,
        "Project ID": saved.id,
        "title": saved.title,
        "version": version.version,
        "warnings": result.warnings,
        "data": result.artifacts,
    }


@router.post("/projects/{project_id}/edit")
def edit_project(
    project_id: int,
    request: Request,
    body: EditInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Apply a natural-language change ("add a wallet", "use UUID keys") to
    the project's design model and re-render every artifact from it."""
    project = _owned_project(db, project_id, current_user)
    _enforce_generation_limits(request, current_user)
    limits.check_ai(db, current_user)

    current = pipeline.load_artifacts(project)
    old_model = pipeline.load_model(current)
    options = generation_options.from_artifacts(current)  # keep the project's selection

    if old_model is not None:
        # Defaults left out to keep the prompt small (free-tier token limits).
        snapshot = {"model": old_model.model_dump(exclude_defaults=True)}
        snapshot.update({k: current.get(k, "") for k in options.ai_diagrams()})
        result = _run(lambda err: build_edit_prompt(snapshot, body.instruction, err, options), options,
                      request, current_user, "edit", f"Project #{project.id}: {body.instruction}")
        changes = diff_models(old_model, result.model)
    else:
        # Project created before the design model existed: rebuild it from
        # the original description and SRS, with the change applied.
        srs = json.dumps(current.get("srs", ""))[:8000]
        description = (
            f"{project.description or project.title}\n\nExisting requirements (SRS JSON):\n{srs}"
            f"\n\nAlso apply this change:\n{body.instruction}"
        )
        result = _run(lambda err: build_main_prompt(description, err, options), options,
                      request, current_user, "edit", f"Project #{project.id}: {body.instruction}")
        changes = ["Rebuilt this project with the new editable design model"]

    limits.record_ai(db, current_user, "edit")
    summary_lines = result.summary or changes or ["No changes"]
    # Keep the conversation: the change result is part of the project's chat.
    db.add(ChatMessage(project_id=project.id, role="assistant", intent="edit_result",
                       content="\n".join(summary_lines)[:4000]))
    try:
        version = pipeline.save_snapshot(db, project, result.artifacts, "\n".join(
            [f"Request: {body.instruction[:300]}"] + summary_lines
        ))
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Another change was saved at the same time. Please try again.")

    return {
        "success": True,
        "version": version.version,
        "changes": changes,
        "summary": result.summary,
        "warnings": result.warnings,
        "data": result.artifacts,
    }


@router.get("/projects/{project_id}/versions")
def list_versions(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _owned_project(db, project_id, current_user)
    versions = (
        db.query(ProjectVersion)
        .filter(ProjectVersion.project_id == project_id)
        .order_by(ProjectVersion.version.desc())
        .limit(100)
        .all()
    )
    return {
        "success": True,
        "data": [
            {"version": v.version, "summary": v.summary, "created_at": v.created_at}
            for v in versions
        ],
    }


@router.post("/projects/{project_id}/versions/{version}/restore")
def restore_version(
    project_id: int,
    version: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Restoring never deletes history: it records a new version that is a
    copy of the old one, so a restore can itself be undone."""
    project = _owned_project(db, project_id, current_user)
    old = (
        db.query(ProjectVersion)
        .filter(ProjectVersion.project_id == project_id, ProjectVersion.version == version)
        .first()
    )
    if not old:
        raise HTTPException(status_code=404, detail="Version not found")
    artifacts = pipeline.version_artifacts(old)
    try:
        new_version = pipeline.save_snapshot(db, project, artifacts, f"Restored version {version}")
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Another change was saved at the same time. Please try again.")
    return {"success": True, "version": new_version.version, "data": artifacts}

import logging
import traceback
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.dependencies import get_current_user
from backend.app.core.config import settings
from backend.app.core import rate_limit
from backend.app.db_models.user import User
from backend.app.schemas.generate import ProjectInput
from backend.app.services.prompt_builder import build_main_prompt
from backend.app.services.gemini import call_gemini
from backend.app.services.groq import call_groq
from backend.app.services.parser import parse_response
from backend.app.services.generation_services import save_generated_project

logger = logging.getLogger("designdoc")
router = APIRouter()


def validate_artifacts(a):
    required = [
        "srs",
        "erd_mermaid",
        "class_diagram_mermaid",
        "sequence_diagram_mermaid",
        "flowchart_mermaid",
        "use_case_diagram_mermaid",
        "activity_diagram_mermaid",
        "dfd_mermaid",
        "sql_schema",
    ]

    for field in required:
        if field not in a:
            raise Exception(f"{field} missing")

    if not a["erd_mermaid"].strip().startswith("erDiagram"):
        raise Exception("Invalid ERD")

    if not a["class_diagram_mermaid"].strip().startswith("classDiagram"):
        raise Exception("Invalid Class Diagram")

    if not a["sequence_diagram_mermaid"].strip().startswith("sequenceDiagram"):
        raise Exception("Invalid Sequence Diagram")

    if not (a["flowchart_mermaid"].strip().startswith("flowchart") or a["flowchart_mermaid"].strip().startswith("graph")):
        raise Exception("Invalid Flowchart Diagram")

    if not (a["use_case_diagram_mermaid"].strip().startswith("flowchart") or a["use_case_diagram_mermaid"].strip().startswith("graph")):
        raise Exception("Invalid Use Case Diagram")

    if not (a["activity_diagram_mermaid"].strip().startswith("flowchart") or a["activity_diagram_mermaid"].strip().startswith("graph")):
        raise Exception("Invalid Activity Diagram")

    if not (a["dfd_mermaid"].strip().startswith("flowchart") or a["dfd_mermaid"].strip().startswith("graph")):
        raise Exception("Invalid Data Flow Diagram (DFD)")

    for field in [
        "erd_mermaid",
        "class_diagram_mermaid",
        "sequence_diagram_mermaid",
        "flowchart_mermaid",
        "use_case_diagram_mermaid",
        "activity_diagram_mermaid",
        "dfd_mermaid",
    ]:
        if "```" in a[field]:
            raise Exception(f"{field} contains markdown fences")


def _try_provider(name: str, call, prompt: str) -> dict:
    logger.info(f"Attempting artifact generation with {name}...")
    raw_response = call(prompt)
    artifacts = parse_response(raw_response)
    validate_artifacts(artifacts)
    logger.info(f"Artifact generation successful using {name}")
    return artifacts


def _is_quota_error(err: str) -> bool:
    e = err.lower()
    return "429" in e or "quota" in e or "rate limit" in e or "resource_exhausted" in e


# Plain `def` (not async): FastAPI runs it in a worker thread, so a slow LLM
# call no longer blocks every other request on the server.
@router.post("/generate")
def generate_artifacts(
    request: Request,
    project: ProjectInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    rate_limit.enforce(
        f"generate:user:{current_user.id}",
        settings.GENERATE_LIMIT_PER_HOUR, 3600,
        "You have reached the hourly generation limit. Please try again later.",
    )
    rate_limit.enforce(
        f"generate:ip:{rate_limit.client_ip(request)}",
        settings.GENERATE_LIMIT_PER_HOUR * 2, 3600,
        "Too many generations from your network. Please try again later.",
    )

    prompt = build_main_prompt(project.description)
    errors = []
    artifacts = None
    # LLMs occasionally emit malformed JSON or an invalid diagram, so each
    # provider gets one retry. Quota errors are not retried (it would only
    # burn more quota); we move straight to the next provider.
    for name, call in (("Gemini", call_gemini), ("Groq", call_groq)):
        for attempt in (1, 2):
            try:
                artifacts = _try_provider(name, call, prompt)
                break
            except Exception as e:
                errors.append(str(e))
                logger.warning(f"{name} generation failed (attempt {attempt}): {e}")
                if _is_quota_error(str(e)):
                    break
        if artifacts is not None:
            break

    if artifacts is None:
        logger.error("All providers failed: " + " | ".join(errors))
        if errors and all(_is_quota_error(e) for e in errors):
            raise HTTPException(
                status_code=503,
                detail="Our AI providers are at capacity right now. Please try again in a minute.",
                headers={"Retry-After": "60"},
            )
        raise HTTPException(
            status_code=502,
            detail="The AI returned an incomplete design this time. Please try again; rephrasing or adding detail often helps.",
        )

    try:
        saved_project = save_generated_project(
            db=db,
            user_id=current_user.id,
            description=project.description,
            artifacts=artifacts
        )
    except Exception:
        db.rollback()
        logger.error(f"Saving generated project failed: {traceback.format_exc()}")
        raise HTTPException(status_code=500, detail="Your design was generated but could not be saved. Please try again.")

    return {
        "success": True,
        "Project ID": saved_project.id,
        "title": saved_project.title,
        "data": artifacts
    }

"""LLM -> DesignModel -> rendered artifacts, plus persistence with versions."""
import json
import logging
import re
from typing import Callable, Dict, List, Optional, Tuple

from pydantic import ValidationError
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.db_models.project import GeneratedArtifact, Project, ProjectVersion
from backend.app.services.design_model import DesignModel, normalise, traceability_gaps
from backend.app.services.generation_options import GenerationOptions
from backend.app.services.gemini import call_gemini
from backend.app.services.groq import call_groq
from backend.app.services.parser import parse_response
from backend.app.services.renderers import render_all

logger = logging.getLogger("designdoc")

JSON_ARTIFACTS = ("srs", "design_model", "generation_options")

PROVIDERS = (("Gemini", call_gemini), ("Groq", call_groq))
DEFAULT_OPTIONS = GenerationOptions()


class GenerationFailed(Exception):
    def __init__(self, quota: bool, errors: Optional[List[str]] = None):
        super().__init__("all providers failed")
        self.quota = quota
        self.errors = errors or []  # one message per failed attempt, for the admin's error report


class GenerationResult:
    def __init__(self, artifacts: Dict, model: DesignModel, warnings: List[str], summary: List[str]):
        self.artifacts = artifacts
        self.model = model
        self.warnings = warnings
        self.summary = summary


def _is_quota_error(err: str) -> bool:
    e = err.lower()
    return "429" in e or "quota" in e or "rate limit" in e or "resource_exhausted" in e


def _validation_message(e: ValidationError) -> str:
    parts = [f"{'.'.join(str(x) for x in err['loc'])}: {err['msg']}" for err in e.errors()[:6]]
    return "invalid model: " + "; ".join(parts)


# Spaces between a shape bracket and its quoted label break Mermaid:
# d1[( "D1 Books" )] -> d1[("D1 Books")]. LLMs write this often in DFDs.
_OPEN_SPACE = re.compile(r'(\[\(|\(\(|\[\[|\(\[|\[/|\{\{|\[|\(|\{)\s+"')
_CLOSE_SPACE = re.compile(r'"\s+(\)\]|\)\)|\]\]|\]\)|/\]|\}\}|\]|\)|\})')


def tidy_mermaid(code: str) -> str:
    if not code.lstrip().startswith(("flowchart", "graph")):
        return code
    return _CLOSE_SPACE.sub(r'"\1', _OPEN_SPACE.sub(r'\1"', code))


def build_from_llm_output(raw: str, options: GenerationOptions = DEFAULT_OPTIONS) -> GenerationResult:
    """Parse, validate, repair and render only what `options` asks for.
    Raises ValueError with a message short enough to feed back to the LLM."""
    data = parse_response(raw)
    if not isinstance(data, dict) or not isinstance(data.get("model"), dict):
        raise ValueError('the JSON must contain a "model" object')
    try:
        model = DesignModel.model_validate(data["model"])
    except ValidationError as e:
        raise ValueError(_validation_message(e))

    model, warnings = normalise(model)
    if not model.entities:
        raise ValueError("model.entities is empty")
    if len(model.functional_requirements) < 3:
        raise ValueError("model.functional_requirements needs at least 3 items")
    if len(model.components) < 3 or not model.connections:
        raise ValueError("model.components needs at least 3 items connected by model.connections")

    behaviour = {}
    for key, starts in options.ai_diagrams().items():
        code = data.get(key)
        if not isinstance(code, str) or not code.strip().startswith(starts) or "```" in code:
            raise ValueError(f'{key} must be raw Mermaid starting with "{starts[0]}"')
        behaviour[key] = tidy_mermaid(code.strip())

    artifacts = render_all(model, traceability_gaps(model), options.srs_standard)
    artifacts.update(behaviour)
    artifacts["design_model"] = model.model_dump()
    artifacts["generation_options"] = options.model_dump()
    keep = options.kept_keys()
    artifacts = {k: v for k, v in artifacts.items() if k in keep}

    summary = data.get("change_summary") or []
    if not isinstance(summary, list):
        summary = [str(summary)]
    return GenerationResult(artifacts, model, warnings, [str(s) for s in summary][:20])


def run_llm(build_prompt: Callable[[str], str], options: GenerationOptions = DEFAULT_OPTIONS) -> GenerationResult:
    """Try each provider twice. The second attempt tells the LLM what was
    wrong with the first. Quota errors skip straight to the next provider."""
    errors = []
    for name, call in PROVIDERS:
        previous_error = ""
        for attempt in (1, 2):
            try:
                logger.info(f"Design generation with {name} (attempt {attempt})")
                result = build_from_llm_output(call(build_prompt(previous_error)), options)
                if result.warnings:
                    logger.info(f"Model repaired: {result.warnings}")
                return result
            except Exception as e:
                msg = str(e)
                errors.append(msg)
                logger.warning(f"{name} attempt {attempt} failed: {msg[:500]}")
                if _is_quota_error(msg):
                    break
                previous_error = msg[:400]
    logger.error("All providers failed: " + " | ".join(m[:200] for m in errors))
    raise GenerationFailed(quota=bool(errors) and all(_is_quota_error(e) for e in errors), errors=errors)


# ── Persistence ─────────────────────────────────────────────────────────────

def _serialise(artifacts: Dict) -> Dict[str, str]:
    return {
        k: json.dumps(v) if k in JSON_ARTIFACTS and not isinstance(v, str) else str(v)
        for k, v in artifacts.items()
        if v not in (None, "", {})
    }


def load_artifacts(project: Project) -> Dict:
    out = {}
    for art in project.artifacts:
        if art.artifact_type in JSON_ARTIFACTS:
            try:
                out[art.artifact_type] = json.loads(art.content)
                continue
            except (TypeError, ValueError):
                pass
        out[art.artifact_type] = art.content
    return out


def load_model(artifacts: Dict) -> Optional[DesignModel]:
    raw = artifacts.get("design_model")
    if not isinstance(raw, dict):
        return None
    try:
        return DesignModel.model_validate(raw)
    except ValidationError:
        return None


def _next_version(db: Session, project_id: int) -> int:
    current = db.query(func.max(ProjectVersion.version)).filter(ProjectVersion.project_id == project_id).scalar()
    return (current or 0) + 1


def save_snapshot(db: Session, project: Project, artifacts: Dict, summary: str) -> ProjectVersion:
    """Replace the project's artifacts and record a new version. Commits."""
    rows = _serialise(artifacts)
    db.query(GeneratedArtifact).filter(GeneratedArtifact.project_id == project.id).delete()
    for artifact_type, content in rows.items():
        db.add(GeneratedArtifact(project_id=project.id, artifact_type=artifact_type, content=content))
    version = ProjectVersion(
        project_id=project.id,
        version=_next_version(db, project.id),
        artifacts_json=json.dumps(rows),
        summary=summary[:2000],
    )
    db.add(version)
    db.commit()
    db.refresh(project)
    return version


def create_project(db: Session, user_id: int, description: str, result: GenerationResult) -> Tuple[Project, ProjectVersion]:
    project = Project(title=result.model.title[:200] or "Untitled Project", description=description, user_id=user_id)
    db.add(project)
    db.flush()
    version = save_snapshot(db, project, result.artifacts, "Initial design")
    return project, version


def version_artifacts(version: ProjectVersion) -> Dict:
    rows = json.loads(version.artifacts_json)
    out = {}
    for k, v in rows.items():
        if k in JSON_ARTIFACTS:
            try:
                out[k] = json.loads(v)
                continue
            except (TypeError, ValueError):
                pass
        out[k] = v
    return out

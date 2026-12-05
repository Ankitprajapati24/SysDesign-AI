from sqlalchemy.orm import Session, joinedload
from typing import List, Optional
import json
from sqlalchemy import func
from backend.app.db_models.project import Project, GeneratedArtifact, ProjectVersion
from backend.app.schemas.project import ProjectCreate, GeneratedArtifactCreate

def create_project(db: Session, project_in: ProjectCreate, user_id: int) -> Project:
    db_project = Project(
        title=project_in.title,
        description=project_in.description,
        user_id=user_id
    )
    db.add(db_project)
    db.flush()  # Get generated ID
    
    for artifact in project_in.artifacts:
        db_artifact = GeneratedArtifact(
            project_id=db_project.id,
            artifact_type=artifact.artifact_type,
            content=artifact.content
        )
        db.add(db_artifact)
        
    db.commit()
    db.refresh(db_project)
    return db_project

def list_projects(db: Session, user_id: int, workspace=None, user=None) -> List[Project]:
    query = db.query(Project).options(joinedload(Project.artifacts), joinedload(Project.workspace_link)) \
        .filter(Project.user_id == user_id)
    if workspace is not None:
        from backend.app.services.workspace_service import filter_projects
        query = filter_projects(db, user, query, workspace)
    return query.order_by(Project.created_at.desc()).all()

def get_project(db: Session, project_id: int, user_id: int) -> Optional[Project]:
    return db.query(Project).options(joinedload(Project.artifacts)).filter(Project.id == project_id, Project.user_id == user_id).first()

def delete_project(db: Session, project_id: int, user_id: int) -> bool:
    db_project = db.query(Project).filter(Project.id == project_id, Project.user_id == user_id).first()
    if db_project:
        db.delete(db_project)
        db.commit()
        return True
    return False
def update_project(
    db: Session,
    project_id: int,
    title: Optional[str],
    artifacts: Optional[List[GeneratedArtifactCreate]],
    user_id: int
) -> Optional[Project]:
    db_project = db.query(Project).filter(Project.id == project_id, Project.user_id == user_id).first()
    if db_project:
        if title is not None:
            db_project.title = title
        if artifacts is not None:
            # Delete old artifacts for this project and insert the new ones
            db.query(GeneratedArtifact).filter(GeneratedArtifact.project_id == project_id).delete()
            for art in artifacts:
                db_artifact = GeneratedArtifact(
                    project_id=project_id,
                    artifact_type=art.artifact_type,
                    content=art.content
                )
                db.add(db_artifact)
            # Manual edits are versioned too, so they can be undone.
            latest = db.query(func.max(ProjectVersion.version)).filter(
                ProjectVersion.project_id == project_id).scalar() or 0
            db.add(ProjectVersion(
                project_id=project_id,
                version=latest + 1,
                artifacts_json=json.dumps({a.artifact_type: a.content for a in artifacts}),
                summary="Manual edit",
            ))
        db.commit()
        db.refresh(db_project)
        return db_project
    return None

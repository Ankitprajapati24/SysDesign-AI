"""Workspaces: named groups of a user's projects.

Every check here is scoped to the signed-in user: a workspace or project id
that belongs to someone else is answered with 404, exactly like one that
doesn't exist (so ids can't be probed).
"""
from typing import List, Optional

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.db_models.project import Project
from backend.app.db_models.user import User
from backend.app.db_models.workspace import Workspace, WorkspaceProject

DEFAULT_NAME = "My Workspace"
NOT_FOUND = HTTPException(status_code=404, detail="Workspace not found")


def ensure_default(db: Session, user: User) -> Workspace:
    ws = db.query(Workspace).filter(Workspace.owner_id == user.id, Workspace.is_default.is_(True)).first()
    if not ws:
        try:
            ws = Workspace(owner_id=user.id, name=DEFAULT_NAME, is_default=True)
            db.add(ws)
            db.commit()
            db.refresh(ws)
        except IntegrityError:  # another request created it first
            db.rollback()
            ws = db.query(Workspace).filter(Workspace.owner_id == user.id, Workspace.is_default.is_(True)).one()
    return ws


def get_owned(db: Session, user: User, workspace_id: int) -> Workspace:
    ws = db.query(Workspace).filter(Workspace.id == workspace_id, Workspace.owner_id == user.id).first()
    if not ws:
        raise NOT_FOUND
    return ws


def resolve(db: Session, user: User, workspace_id: Optional[int]) -> Workspace:
    """The workspace a new project goes into: the given one (if owned) or the default."""
    return get_owned(db, user, workspace_id) if workspace_id else ensure_default(db, user)


def list_workspaces(db: Session, user: User) -> List[dict]:
    default = ensure_default(db, user)
    rows = db.query(Workspace).filter(Workspace.owner_id == user.id).order_by(
        Workspace.is_default.desc(), Workspace.created_at).all()
    linked = dict(db.query(WorkspaceProject.workspace_id, func.count(WorkspaceProject.project_id))
                  .join(Project, Project.id == WorkspaceProject.project_id)
                  .filter(Project.user_id == user.id)
                  .group_by(WorkspaceProject.workspace_id).all())
    total = db.query(func.count(Project.id)).filter(Project.user_id == user.id).scalar()
    out = []
    for ws in rows:
        count = total - sum(linked.values()) if ws.id == default.id else linked.get(ws.id, 0)
        out.append({"id": ws.id, "name": ws.name, "is_default": ws.is_default, "project_count": count})
    return out


def _check_name_free(db: Session, user: User, name: str, except_id: Optional[int] = None) -> None:
    q = db.query(Workspace).filter(Workspace.owner_id == user.id, func.lower(Workspace.name) == name.lower())
    if except_id:
        q = q.filter(Workspace.id != except_id)
    if q.first():
        raise HTTPException(status_code=400, detail="You already have a workspace with this name.")


def create(db: Session, user: User, name: str) -> Workspace:
    if user.role == "guest":
        raise HTTPException(status_code=403, detail="Create a free account to use more than one workspace.")
    ensure_default(db, user)
    count = db.query(func.count(Workspace.id)).filter(Workspace.owner_id == user.id).scalar()
    if user.role != "admin" and count >= settings.MAX_WORKSPACES:
        raise HTTPException(status_code=403, detail="You have reached the maximum number of workspaces. "
                                                    "Delete one you no longer need to create a new one.")
    _check_name_free(db, user, name)
    ws = Workspace(owner_id=user.id, name=name, is_default=False)
    db.add(ws)
    db.commit()
    db.refresh(ws)
    return ws


def rename(db: Session, user: User, workspace_id: int, name: str) -> Workspace:
    ws = get_owned(db, user, workspace_id)
    _check_name_free(db, user, name, except_id=ws.id)
    ws.name = name
    db.commit()
    return ws


def delete(db: Session, user: User, workspace_id: int) -> int:
    """Deletes a workspace. Its projects are moved to the default workspace,
    never deleted. Returns how many projects were moved."""
    ws = get_owned(db, user, workspace_id)
    if ws.is_default:
        raise HTTPException(status_code=400, detail="Your default workspace can't be deleted.")
    moved = db.query(WorkspaceProject).filter(WorkspaceProject.workspace_id == ws.id).delete()
    db.delete(ws)
    db.commit()
    return moved


def assign(db: Session, project: Project, ws: Workspace) -> None:
    """Puts a project in a workspace (no commit). The default needs no row."""
    link = db.get(WorkspaceProject, project.id)
    if ws.is_default:
        if link:
            db.delete(link)
    elif link:
        link.workspace_id = ws.id
    else:
        db.add(WorkspaceProject(project_id=project.id, workspace_id=ws.id))


def filter_projects(db: Session, user: User, query, ws: Workspace):
    """Limits a Project query to one workspace."""
    if ws.is_default:
        return query.outerjoin(WorkspaceProject, WorkspaceProject.project_id == Project.id) \
            .filter(WorkspaceProject.project_id.is_(None))
    return query.join(WorkspaceProject, WorkspaceProject.project_id == Project.id) \
        .filter(WorkspaceProject.workspace_id == ws.id)

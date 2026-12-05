from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.dependencies import get_current_user
from backend.app.db_models.user import User
from backend.app.schemas.workspace import WorkspaceName, WorkspaceOut
from backend.app.services import workspace_service as ws_service
from backend.app.services.project_service import get_project

router = APIRouter()


@router.get("", response_model=List[WorkspaceOut])
def list_workspaces(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return ws_service.list_workspaces(db, user)


@router.post("", response_model=WorkspaceOut, status_code=201)
def create_workspace(body: WorkspaceName, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    ws = ws_service.create(db, user, body.name)
    return WorkspaceOut(id=ws.id, name=ws.name, is_default=False, project_count=0)


@router.patch("/{workspace_id}")
def rename_workspace(workspace_id: int, body: WorkspaceName,
                     db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    ws = ws_service.rename(db, user, workspace_id, body.name)
    return {"id": ws.id, "name": ws.name}


@router.delete("/{workspace_id}")
def delete_workspace(workspace_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    moved = ws_service.delete(db, user, workspace_id)
    return {"deleted": True, "projects_moved_to_default": moved}


@router.put("/{workspace_id}/projects/{project_id}")
def move_project(workspace_id: int, project_id: int,
                 db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Moves one of your projects into one of your workspaces."""
    ws = ws_service.get_owned(db, user, workspace_id)
    project = get_project(db, project_id, user.id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    ws_service.assign(db, project, ws)
    db.commit()
    return {"project_id": project.id, "workspace_id": ws.id}

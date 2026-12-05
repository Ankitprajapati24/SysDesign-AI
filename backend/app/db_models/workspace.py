from datetime import datetime

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Index, Integer, String
from backend.app.core.database import Base


class Workspace(Base):
    """A named group of projects ("College", "Freelance", ...). Every user has
    one default workspace, created on first use."""
    __tablename__ = "workspaces"

    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(50), nullable=False)
    is_default = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    # At most one default workspace per user, even if two requests race.
    __table_args__ = (
        Index("uq_workspaces_one_default", "owner_id", unique=True,
              postgresql_where=is_default.is_(True), sqlite_where=is_default.is_(True)),
    )


class WorkspaceProject(Base):
    """Which workspace a project is in. A project with no row is in its owner's
    default workspace, so existing projects need no data migration and the
    `projects` table needs no ALTER TABLE."""
    __tablename__ = "workspace_projects"

    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)

    __table_args__ = (Index("ix_workspace_projects_workspace", "workspace_id"),)

from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship
from backend.app.core.database import Base

class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    description = Column(String, nullable=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    # Relationships
    owner = relationship("User", back_populates="projects")
    artifacts = relationship("GeneratedArtifact", back_populates="project", cascade="all, delete-orphan")
    shared_link = relationship("SharedLink", back_populates="project", uselist=False, cascade="all, delete-orphan")
    chat_messages = relationship("ChatMessage", cascade="all, delete-orphan", order_by="ChatMessage.id")
    versions = relationship("ProjectVersion", back_populates="project", cascade="all, delete-orphan",
                            order_by="ProjectVersion.version")
    workspace_link = relationship("WorkspaceProject", uselist=False, cascade="all, delete-orphan",
                                  primaryjoin="Project.id == WorkspaceProject.project_id",
                                  foreign_keys="WorkspaceProject.project_id")

    @property
    def workspace_id(self):
        """None means the owner's default workspace."""
        return self.workspace_link.workspace_id if self.workspace_link else None

class GeneratedArtifact(Base):
    __tablename__ = "generated_artifacts"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    artifact_type = Column(String, nullable=False)  # e.g., 'srs', 'architecture', 'api', 'db'
    content = Column(Text, nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    # Relationships
    project = relationship("Project", back_populates="artifacts")


class ProjectVersion(Base):
    """Snapshot of a project's design after each generation, edit or restore."""
    __tablename__ = "project_versions"
    __table_args__ = (UniqueConstraint("project_id", "version", name="uq_project_version"),)

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    version = Column(Integer, nullable=False)
    artifacts_json = Column(Text, nullable=False)  # full artifact set, incl. design_model
    summary = Column(Text, nullable=False, default="")
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    project = relationship("Project", back_populates="versions")


class ChatMessage(Base):
    """The conversation about a project (questions, answers, change requests)."""
    __tablename__ = "chat_messages"

    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(10), nullable=False)       # user | assistant
    content = Column(Text, nullable=False)
    intent = Column(String(20), nullable=True)      # answer | change | off_topic | unclear | edit_result
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

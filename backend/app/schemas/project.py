from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field, field_validator
from typing import List, Optional

class GeneratedArtifactBase(BaseModel):
    artifact_type: str
    content: str

ALLOWED_ARTIFACT_TYPES = {
    "srs", "erd_mermaid", "class_diagram_mermaid", "sequence_diagram_mermaid",
    "flowchart_mermaid", "use_case_diagram_mermaid", "activity_diagram_mermaid",
    "dfd_mermaid", "sql_schema", "design_model",
    "architecture_mermaid",
    "dfd_level0_mermaid", "dfd_level2_mermaid", "generation_options",
}


class GeneratedArtifactCreate(GeneratedArtifactBase):
    content: str = Field(max_length=200_000)

    @field_validator("artifact_type")
    @classmethod
    def known_type(cls, v: str) -> str:
        if v not in ALLOWED_ARTIFACT_TYPES:
            raise ValueError(f"unknown artifact type '{v}'")
        return v

class GeneratedArtifactOut(GeneratedArtifactBase):
    model_config = ConfigDict(from_attributes=True)
    
    id: int
    project_id: int
    created_at: datetime

class ProjectBase(BaseModel):
    title: str
    description: Optional[str] = None

class ProjectCreate(ProjectBase):
    title: str = Field(min_length=1, max_length=200)
    description: Optional[str] = Field(default=None, max_length=20_000)
    artifacts: List[GeneratedArtifactCreate] = Field(default=[], max_length=20)
    workspace_id: Optional[int] = None  # default workspace when omitted

class ProjectOut(ProjectBase):
    model_config = ConfigDict(from_attributes=True)
    
    id: int
    user_id: int
    created_at: datetime
    updated_at: datetime
    workspace_id: Optional[int] = None  # filled in by the API; never None in responses
    artifacts: List[GeneratedArtifactOut] = []

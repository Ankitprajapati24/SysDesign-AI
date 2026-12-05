from pydantic import BaseModel, Field, field_validator


class WorkspaceName(BaseModel):
    name: str = Field(max_length=50)

    @field_validator("name")
    @classmethod
    def clean(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("Please enter a workspace name")
        return v


class WorkspaceOut(BaseModel):
    id: int
    name: str
    is_default: bool
    project_count: int

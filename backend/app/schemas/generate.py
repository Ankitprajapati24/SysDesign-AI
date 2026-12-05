from typing import Optional
# Request/Response models
from pydantic import BaseModel, Field
from backend.app.core.config import settings


class ProjectInput(BaseModel):
    description: str = Field(min_length=3, max_length=settings.MAX_DESCRIPTION_CHARS)
    workspace_id: Optional[int] = None  # default workspace when omitted


class EditInput(BaseModel):
    instruction: str = Field(min_length=2, max_length=2000)

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

Theme = Literal["dark", "light"]
Accent = Literal["orange", "blue", "green", "purple", "pink"]
ChatSide = Literal["left", "right"]
DefaultTab = Literal["srs", "architecture", "erd", "class", "sequence", "flowchart", "usecase", "activity", "dfd", "sql"]


class Preferences(BaseModel):
    theme: Theme = "dark"
    accent: Accent = "orange"  # brand default
    chat_side: ChatSide = "left"
    default_tab: DefaultTab = "srs"


class PreferencesUpdate(BaseModel):
    """Partial update: only the fields sent are changed."""
    theme: Optional[Theme] = None
    accent: Optional[Accent] = None
    chat_side: Optional[ChatSide] = None
    default_tab: Optional[DefaultTab] = None


class ProfileUpdate(BaseModel):
    display_name: str = Field(max_length=50)

    @field_validator("display_name")
    @classmethod
    def clean(cls, v: str) -> str:
        v = " ".join(v.split())  # trim and collapse spaces, drop tabs/newlines
        if any(ord(c) < 32 for c in v):
            raise ValueError("Name contains invalid characters")
        return v  # empty = clear the name


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=72)
    new_password: str = Field(min_length=8, max_length=72)


class AccountOut(BaseModel):
    email: str
    display_name: Optional[str]
    role: str
    email_verified: bool
    created_at: Optional[datetime]
    preferences: Optional[Preferences]  # None until the user saves any

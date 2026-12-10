from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

ChatSide = Literal["left", "right"]
DocNav = Literal["tabs", "side"]  # document list: tabs on top, or a list at the side
DefaultTab = Literal["srs", "architecture", "erd", "class", "sequence", "flowchart", "usecase", "activity", "dfd", "sql"]


class Preferences(BaseModel):
    """Per-user layout preferences. Theme and brand colour are not user
    settings (old saved values for them are ignored)."""
    chat_side: ChatSide = "left"
    default_tab: DefaultTab = "srs"
    doc_nav: DocNav = "tabs"


class PreferencesUpdate(BaseModel):
    """Partial update: only the fields sent are changed."""
    chat_side: Optional[ChatSide] = None
    default_tab: Optional[DefaultTab] = None
    doc_nav: Optional[DocNav] = None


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


class DeleteAccountRequest(BaseModel):
    # The user types their email to confirm (works for password and Google accounts alike)
    confirm_email: str = Field(max_length=254)


class AccountOut(BaseModel):
    email: str
    display_name: Optional[str]
    role: str
    email_verified: bool
    created_at: Optional[datetime]
    preferences: Optional[Preferences]  # None until the user saves any

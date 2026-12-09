from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, EmailStr, Field, model_validator

Kind = Literal["bug", "idea", "question", "praise", "error"]
Status = Literal["new", "in_progress", "fixed", "closed"]


class Breadcrumb(BaseModel):
    t: str = Field(max_length=40)       # time (ISO)
    type: str = Field(max_length=20)    # nav | click | api | error | ...
    msg: str = Field(max_length=300)


class FeedbackContext(BaseModel):
    """Diagnostic context the browser sends with a report."""
    page: Optional[str] = Field(default=None, max_length=300)
    action: Optional[str] = Field(default=None, max_length=300)
    error_message: Optional[str] = Field(default=None, max_length=2000)
    error_details: Optional[str] = Field(default=None, max_length=8000)
    breadcrumbs: List[Breadcrumb] = Field(default=[], max_length=30)
    timezone: Optional[str] = Field(default=None, max_length=64)
    client_time: Optional[str] = Field(default=None, max_length=40)
    screen: Optional[str] = Field(default=None, max_length=40)
    app_version: Optional[str] = Field(default=None, max_length=40)


class FeedbackCreate(BaseModel):
    source: Literal["user", "auto"] = "user"
    kind: Kind = "bug"
    message: str = Field(default="", max_length=5000)
    contact_email: Optional[EmailStr] = None
    context: FeedbackContext = FeedbackContext()
    # Set by the server (never trusted from the client) when a voice note is attached.
    has_voice: bool = Field(default=False, exclude=True)

    @model_validator(mode="after")
    def check(self):
        self.message = self.message.strip()
        if self.source == "user" and len(self.message) < 3 and not self.has_voice:
            raise ValueError("Please describe the problem or idea in a few words")
        if self.source == "auto":
            self.kind = "error"
            if not self.context.error_message:
                raise ValueError("Automatic reports need an error message")
        return self


class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=5000)


class RatingIn(BaseModel):
    rating: Literal["up", "down"]
    comment: str = Field(default="", max_length=2000)


class AdminUpdate(BaseModel):
    status: Optional[Status] = None
    admin_note: Optional[str] = Field(default=None, max_length=5000)


class AdminReply(MessageIn):
    notify: bool = True  # email the user


class MessageOut(BaseModel):
    author: str
    body: str
    created_at: datetime

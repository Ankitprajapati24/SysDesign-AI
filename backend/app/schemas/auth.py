from typing import Optional
from datetime import datetime
from pydantic import BaseModel, EmailStr, ConfigDict, Field, field_validator

class UserBase(BaseModel):
    email: EmailStr

class UserCreate(UserBase):
    # bcrypt only uses the first 72 bytes
    password: str = Field(min_length=8, max_length=72)


class UserLogin(UserBase):
    # no minimum here so accounts created before the policy can still log in
    password: str = Field(max_length=128)

class UserOut(UserBase):
    model_config = ConfigDict(from_attributes=True)
    
    id: int
    role: str
    is_active: bool
    created_at: datetime
    email_verified: bool = False
    display_name: Optional[str] = None

class Token(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"

class GoogleLoginRequest(BaseModel):
    # The ID token (JWT) Google's button gives the browser
    credential: str = Field(min_length=20, max_length=4096)


class GoogleLoginResponse(Token):
    new_account: bool = False


class TokenPayload(BaseModel):
    sub: str | None = None
    type: str | None = None
    exp: int | None = None

class TokenRefreshRequest(BaseModel):
    refresh_token: str | None = None


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class VerifyResetCodeRequest(BaseModel):
    email: EmailStr
    code: str = Field(min_length=6, max_length=12)

    @field_validator("code")
    @classmethod
    def digits_only(cls, v: str) -> str:
        # Accept "482913", "482 913" or "482-913" (pasted from the email).
        digits = "".join(ch for ch in v if ch.isdigit())
        if len(digits) != 6 or len(digits) != len(v.strip().replace(" ", "").replace("-", "")):
            raise ValueError("The code has 6 digits")
        return digits


class ResetPasswordRequest(BaseModel):
    reset_token: str = Field(min_length=20, max_length=1000)
    password: str = Field(min_length=8, max_length=72)


class VerifyEmailRequest(BaseModel):
    code: str = Field(min_length=6, max_length=12)

    @field_validator("code")
    @classmethod
    def digits_only(cls, v: str) -> str:
        digits = "".join(ch for ch in v if ch.isdigit())
        if len(digits) != 6 or len(digits) != len(v.strip().replace(" ", "").replace("-", "")):
            raise ValueError("The code has 6 digits")
        return digits

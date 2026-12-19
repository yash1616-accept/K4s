from datetime import datetime
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

USERNAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$")


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=100)
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    role: Literal["admin", "developer", "viewer"] = "viewer"

    @field_validator("username")
    @classmethod
    def strip_username(cls, v: str) -> str:
        cleaned = v.strip()
        if not USERNAME_RE.match(cleaned):
            raise ValueError(
                "Username must be 3-100 chars (letters, numbers, ., _, -)"
            )
        return cleaned

    @field_validator("password")
    @classmethod
    def validate_password_strength(cls, v: str) -> str:
        if not any(c.isupper() for c in v) or not any(c.islower() for c in v):
            raise ValueError(
                "Password must contain both uppercase and lowercase letters"
            )
        if not any(c.isdigit() for c in v):
            raise ValueError("Password must contain at least one digit")
        return v

    @model_validator(mode="after")
    def password_not_containing_username(self) -> "UserCreate":
        if self.username.lower() in self.password.lower():
            raise ValueError("Password must not contain your username")
        return self


class PublicRegisterRequest(UserCreate):
    admin_code: str | None = Field(default=None, max_length=128)


class UserUpdate(BaseModel):
    role: Literal["admin", "developer", "viewer"] | None = None
    is_active: bool | None = None


class UserResponse(BaseModel):
    id: int
    username: str
    email: EmailStr
    role: str
    is_active: bool
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class UserListResponse(BaseModel):
    total: int
    users: list[UserResponse]


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class SetupStatusResponse(BaseModel):
    has_users: bool
    allow_self_registration: bool
    admin_code_configured: bool


class PublicRegisterResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse

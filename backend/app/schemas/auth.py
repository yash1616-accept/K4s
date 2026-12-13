from datetime import datetime
from typing import Literal

from pydantic import (
    BaseModel,
    EmailStr,
    Field,
    ConfigDict
)


class UserCreate(BaseModel):

    username: str = Field(
        min_length=3,
        max_length=100
    )

    email: EmailStr

    password: str = Field(
        min_length=12,
        max_length=128
    )

    role: Literal[
        "admin",
        "developer",
        "viewer"
    ] = "viewer"


class UserUpdate(BaseModel):

    role: Literal[
        "admin",
        "developer",
        "viewer"
    ] | None = None

    is_active: bool | None = None


class UserResponse(BaseModel):

    id: int
    username: str
    email: EmailStr
    role: str
    is_active: bool
    created_at: datetime | None = None

    model_config = ConfigDict(
        from_attributes=True
    )


class UserListResponse(BaseModel):

    total: int
    users: list[UserResponse]


class TokenResponse(BaseModel):

    access_token: str
    token_type: str = "bearer"
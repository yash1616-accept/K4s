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


class UserResponse(BaseModel):

    id: int
    username: str
    email: EmailStr
    role: str
    is_active: bool

    model_config = ConfigDict(
        from_attributes=True
    )


class TokenResponse(BaseModel):

    access_token: str
    token_type: str = "bearer"
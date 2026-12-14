import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_user, require_roles
from app.core.rate_limit import get_client_ip, rate_limiter
from app.core.security import create_access_token
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import TokenResponse, UserCreate, UserResponse
from app.services.activity_service import log_activity
from app.services.auth_service import authenticate_user, create_user

logger = logging.getLogger(__name__)


router = APIRouter(
    prefix="/auth",
    tags=["Authentication"]
)


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=201
)
def register(
    data: UserCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(
        require_roles("admin")
    )
):

    return create_user(db, data)


@router.post(
    "/login",
    response_model=TokenResponse,
)
def login(
    request: Request,
    form: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    client_ip = get_client_ip(request)
    rate_limiter.check(
        key=f"login:{client_ip}",
        max_attempts=settings.auth_rate_limit_max_attempts,
        window_seconds=settings.auth_rate_limit_window_seconds,
    )

    user = authenticate_user(db, form.username, form.password)
    if not user:
        existing_user = db.scalar(
            select(User).where(User.username == form.username)
        )
        if existing_user:
            try:
                log_activity(
                    db=db,
                    user_id=existing_user.id,
                    action="LOGIN_FAILED",
                    resource="auth",
                    status="DENIED",
                    details=f"Failed login from {client_ip}",
                )
            except Exception:
                logger.exception("Failed login audit logging error")
        else:
            logger.warning("Failed login for unknown username from %s", client_ip)

        raise HTTPException(
            status_code=401,
            detail="Invalid username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return {
        "access_token": create_access_token(user.id),
        "token_type": "bearer",
    }


@router.get(
    "/me",
    response_model=UserResponse
)
def current_user(
    user: User = Depends(get_current_user)
):

    return user
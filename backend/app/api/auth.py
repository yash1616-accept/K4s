import logging
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import (
    SESSION_COOKIE_NAME,
    get_current_user,
    require_roles,
)
from app.core.rate_limit import get_client_ip, rate_limiter
from app.core.security import create_access_token
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import (
    PublicRegisterRequest,
    PublicRegisterResponse,
    SetupStatusResponse,
    TokenResponse,
    UserCreate,
    UserResponse,
)
from app.services.activity_service import log_activity
from app.services.auth_service import authenticate_user, create_user

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _set_session_cookie(request: Request, response: Response, token: str) -> None:
    is_https = (
        request.url.scheme == "https"
        or request.headers.get("x-forwarded-proto", "").lower() == "https"
    )
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=settings.access_token_expire_minutes * 60,
        httponly=True,
        samesite="lax",
        secure=is_https,
        path="/",
    )


@router.get("/setup-status", response_model=SetupStatusResponse)
def get_setup_status(db: Session = Depends(get_db)):
    total = int(db.scalar(select(func.count()).select_from(User)) or 0)
    return {
        "has_users": total > 0,
        "allow_self_registration": settings.allow_self_registration,
        "admin_code_configured": bool(settings.admin_registration_code),
    }


@router.post("/register", response_model=UserResponse, status_code=201)
def register(
    data: UserCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    return create_user(db, data)


@router.post(
    "/register-public",
    response_model=PublicRegisterResponse,
    status_code=201,
)
def register_public(
    request: Request,
    response: Response,
    data: PublicRegisterRequest,
    db: Session = Depends(get_db),
):
    client_ip = get_client_ip(request)
    rate_limiter.check(
        key=f"register:{client_ip}",
        max_attempts=settings.auth_rate_limit_max_attempts,
        window_seconds=settings.auth_rate_limit_window_seconds,
    )

    total = int(db.scalar(select(func.count()).select_from(User)) or 0)
    if total > 0:
        if not settings.allow_self_registration:
            raise HTTPException(
                status_code=403,
                detail="Self-registration is disabled by administrator",
            )
        if data.role == "admin":
            expected = settings.admin_registration_code
            provided = (data.admin_code or "").strip()
            if not expected or not secrets.compare_digest(provided, expected):
                raise HTTPException(
                    status_code=403,
                    detail=(
                        "Admin registration requires a valid Admin Invite Code "
                        "or creation by an existing Admin"
                    ),
                )

    user = create_user(db, data)
    try:
        log_activity(
            db=db,
            user_id=user.id,
            action="USER_SELF_REGISTERED",
            resource=user.username,
            status="SUCCESS",
            details=f"Registered role '{user.role}' from {client_ip}",
        )
    except Exception:
        logger.exception("Registration audit logging failed")

    token = create_access_token(user.id)
    _set_session_cookie(request, response, token)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": user,
    }


@router.post("/login", response_model=TokenResponse)
def login(
    request: Request,
    response: Response,
    form: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    client_ip = get_client_ip(request)
    rate_limiter.check(
        key=f"login:{client_ip}",
        max_attempts=settings.auth_rate_limit_max_attempts,
        window_seconds=settings.auth_rate_limit_window_seconds,
    )

    clean_username = form.username.strip()
    user = authenticate_user(db, clean_username, form.password)
    if not user:
        existing_user = db.scalar(
            select(User).where(User.username == clean_username)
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

    token = create_access_token(user.id)
    _set_session_cookie(request, response, token)
    return {
        "access_token": token,
        "token_type": "bearer",
    }


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return {"message": "Signed out"}


@router.get("/me", response_model=UserResponse)
def current_user(user: User = Depends(get_current_user)):
    return user

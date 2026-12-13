import logging

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import require_roles
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import (
    UserCreate,
    UserListResponse,
    UserResponse,
    UserUpdate
)
from app.services.activity_service import log_activity
from app.services.auth_service import create_user
from app.services.user_service import list_users, update_user

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/users",
    tags=["Users"]
)


@router.get("", response_model=UserListResponse)
def get_users(
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin"))
):
    users = list_users(db)
    return {
        "total": len(users),
        "users": users
    }


@router.post("", response_model=UserResponse, status_code=201)
def create_managed_user(
    data: UserCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin"))
):
    created = create_user(db, data)
    try:
        log_activity(
            db=db,
            user_id=admin.id,
            action="CREATE_USER",
            resource=created.username,
            status="SUCCESS",
            details=f"Created user with role {created.role}"
        )
    except Exception:
        logger.exception("Audit logging failed")
    return created


@router.patch("/{user_id}", response_model=UserResponse)
def update_managed_user(
    user_id: int,
    data: UserUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin"))
):
    updated = update_user(db, user_id, data)
    try:
        log_activity(
            db=db,
            user_id=admin.id,
            action="UPDATE_USER",
            resource=updated.username,
            status="SUCCESS",
            details=f"role={updated.role}, is_active={updated.is_active}"
        )
    except Exception:
        logger.exception("Audit logging failed")
    return updated

from fastapi import HTTPException

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.user import User
from app.schemas.auth import UserUpdate


def list_users(db: Session) -> list[User]:
    """Return all users ordered by ID."""
    return list(
        db.scalars(
            select(User).order_by(User.id.asc())
        ).all()
    )


def count_active_admins(db: Session) -> int:
    """Count users who currently hold an active admin role."""
    count = db.scalar(
        select(func.count())
        .select_from(User)
        .where(
            User.role == "admin",
            User.is_active.is_(True)
        )
    )
    return int(count or 0)


def update_user(
    db: Session,
    user_id: int,
    data: UserUpdate
) -> User:
    """Update a user's role or active status while protecting the last active admin."""
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(
            status_code=404,
            detail="User not found"
        )

    new_role = data.role if data.role is not None else user.role
    new_active = (
        data.is_active if data.is_active is not None else user.is_active
    )

    loses_active_admin = (
        user.role == "admin"
        and user.is_active
        and (new_role != "admin" or not new_active)
    )

    if loses_active_admin and count_active_admins(db) <= 1:
        raise HTTPException(
            status_code=400,
            detail="Cannot demote or deactivate the last active administrator"
        )

    user.role = new_role
    user.is_active = new_active

    db.commit()
    db.refresh(user)
    return user

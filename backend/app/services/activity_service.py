from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.activity import ActivityLog
from app.models.user import User


def log_activity(
    db: Session,
    user_id: int,
    action: str,
    resource: str,
    status: str,
    details: str | None = None
):

    activity = ActivityLog(
        user_id=user_id,
        action=action,
        resource=resource,
        status=status,
        details=details
    )

    db.add(activity)

    try:
        db.commit()

    except Exception:
        db.rollback()
        raise

    return activity


def list_activity(
    db: Session,
    limit: int = 50
):

    query = (
        select(ActivityLog, User.username)
        .join(User, User.id == ActivityLog.user_id)
        .order_by(ActivityLog.id.desc())
        .limit(limit)
    )

    rows = db.execute(query).all()

    return [
        {
            "id": activity.id,
            "username": username,
            "action": activity.action,
            "resource": activity.resource,
            "status": activity.status,
            "details": activity.details,
            "created_at": activity.created_at
        }

        for activity, username in rows
    ]
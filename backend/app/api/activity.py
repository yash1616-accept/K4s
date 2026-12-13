from fastapi import APIRouter, Depends, Query

from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.user import User
from app.core.dependencies import require_roles

from app.services.activity_service import (
    list_activity
)


router = APIRouter(
    prefix="/activity",
    tags=["Activity Logs"]
)


@router.get("")
def get_activity(
    limit: int = Query(
        default=50,
        ge=1,
        le=200
    ),
    db: Session = Depends(get_db),
    admin: User = Depends(
        require_roles("admin")
    )
):

    activities = list_activity(db, limit)

    return {
        "total": len(activities),
        "activities": activities
    }
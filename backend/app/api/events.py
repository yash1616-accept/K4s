from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.services.event_service import list_events
from app.services.provider_service import provide_events


router = APIRouter(
    prefix="/events",
    tags=["Events"]
)


@router.get("")
def get_events(
    cluster_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if cluster_id is not None:
        return provide_events(db, cluster_id, user)
    return list_events()
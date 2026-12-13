from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.services.network_service import list_services
from app.services.provider_service import provide_services


router = APIRouter(
    prefix="/services",
    tags=["Services"]
)


@router.get("")
def get_services(
    cluster_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if cluster_id is not None:
        return provide_services(db, cluster_id, user)
    return list_services()
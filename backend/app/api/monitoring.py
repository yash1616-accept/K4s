from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.services.monitoring_service import get_monitoring_summary

router = APIRouter(
    prefix="/monitoring",
    tags=["Monitoring"],
    dependencies=[Depends(get_current_user)],
)


@router.get("/summary")
def read_monitoring_summary(
    cluster_id: int | None = None,
    record: bool = Query(default=True),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return get_monitoring_summary(
        db=db, cluster_id=cluster_id, user=user, record_sample=record
    )

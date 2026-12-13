from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.cluster import Cluster, OperationJob
from app.models.user import User
from app.schemas.cluster import OperationJobResponse, OperationListResponse
from app.services.agent_service import (
    get_accessible_cluster,
    serialize_operation,
    user_can_access_cluster,
)

router = APIRouter(
    prefix="/operations",
    tags=["Operations"],
)


@router.get("", response_model=OperationListResponse)
def list_operations(
    cluster_id: int | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if cluster_id is not None:
        get_accessible_cluster(db, cluster_id, user)

    query = select(OperationJob, Cluster).join(
        Cluster, Cluster.id == OperationJob.cluster_id
    )
    if cluster_id is not None:
        query = query.where(OperationJob.cluster_id == cluster_id)
    query = query.order_by(OperationJob.created_at.desc()).limit(limit)

    rows = db.execute(query).all()
    operations = [
        serialize_operation(job, cluster.name)
        for job, cluster in rows
        if user_can_access_cluster(user, cluster)
    ]
    return {
        "total": len(operations),
        "operations": operations,
    }


@router.get("/{job_id}", response_model=OperationJobResponse)
def get_operation(
    job_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    job = db.get(OperationJob, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Operation job not found")
    cluster = get_accessible_cluster(db, job.cluster_id, user)
    return serialize_operation(job, cluster.name)

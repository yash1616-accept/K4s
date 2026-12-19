from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_roles
from app.core.workload_policy import validate_k8s_name
from app.db.session import get_db
from app.models.user import User

from app.services.pod_service import (
    list_pods,
    get_pod,
    get_pod_logs
)
from app.services.provider_service import (
    provide_pod,
    provide_pod_logs,
    provide_pods,
)


router = APIRouter(
    prefix="/pods",
    tags=["Pods"]
)


@router.get("")
def get_all_pods(
    label_selector: str | None = None,
    cluster_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if cluster_id is not None:
        return provide_pods(db, label_selector, cluster_id, user)
    return list_pods(label_selector)


@router.get("/{name}")
def get_pod_details(
    name: str,
    cluster_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        name = validate_k8s_name(name, "Pod name")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if cluster_id is not None:
        return provide_pod(db, name, cluster_id, user)
    return get_pod(name)


@router.get(
    "/{name}/logs",
    dependencies=[
        Depends(
            require_roles("admin", "developer")
        )
    ]
)
def read_pod_logs(
    name: str,
    tail_lines: int = Query(
        default=100,
        ge=1,
        le=1000
    ),
    container: str | None = None,
    previous: bool = False,
    cluster_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        name = validate_k8s_name(name, "Pod name")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if cluster_id is not None:
        return provide_pod_logs(
            db=db,
            name=name,
            tail_lines=tail_lines,
            container=container,
            previous=previous,
            cluster_id=cluster_id,
            user=user,
        )
    return get_pod_logs(
        name=name,
        tail_lines=tail_lines,
        container=container,
        previous=previous
    )
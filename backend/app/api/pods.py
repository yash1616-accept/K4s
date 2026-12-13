from fastapi import APIRouter, Query
from fastapi import Depends

from app.core.dependencies import require_roles

from app.services.pod_service import (
    list_pods,
    get_pod,
    get_pod_logs
)


router = APIRouter(
    prefix="/pods",
    tags=["Pods"]
)


@router.get("")
def get_all_pods(
    label_selector: str | None = None
):
    return list_pods(label_selector)


@router.get("/{name}")
def get_pod_details(name: str):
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
    previous: bool = False
):
    return get_pod_logs(
        name=name,
        tail_lines=tail_lines,
        container=container,
        previous=previous
    )
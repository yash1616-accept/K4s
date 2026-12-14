import logging

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_roles
from app.db.session import get_db
from app.models.user import User
from app.services.activity_service import log_activity
from app.services.gitops_service import (
    list_gitops_applications,
    rollback_gitops_application,
    sync_gitops_application,
)

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/gitops",
    tags=["GitOps"],
    dependencies=[Depends(get_current_user)],
)


class GitOpsSyncRequest(BaseModel):
    revision: str | None = Field(default=None, max_length=128)


class GitOpsRollbackRequest(BaseModel):
    revision: str = Field(..., min_length=1, max_length=128)


@router.get("/applications")
def get_gitops_applications(
    cluster_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return list_gitops_applications(db=db, cluster_id=cluster_id, user=user)


@router.post("/applications/{name}/sync", status_code=202)
def trigger_gitops_sync(
    name: str,
    request: GitOpsSyncRequest | None = None,
    cluster_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "developer")),
):
    revision = request.revision if request else None
    result = sync_gitops_application(
        db=db, name=name, cluster_id=cluster_id, user=user, revision=revision
    )
    try:
        log_activity(
            db=db,
            user_id=user.id,
            action="ARGOCD_SYNC",
            resource=name,
            status="ACCEPTED",
            details=f"GitOps sync triggered (revision={revision or 'HEAD'})",
        )
    except Exception:
        logger.exception("Audit logging failed")
    return result


@router.post("/applications/{name}/rollback", status_code=202)
def trigger_gitops_rollback(
    name: str,
    request: GitOpsRollbackRequest,
    cluster_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "developer")),
):
    result = rollback_gitops_application(
        db=db,
        name=name,
        revision=request.revision,
        cluster_id=cluster_id,
        user=user,
    )
    try:
        log_activity(
            db=db,
            user_id=user.id,
            action="ARGOCD_ROLLBACK",
            resource=name,
            status="ACCEPTED",
            details=f"GitOps rollback to revision {request.revision}",
        )
    except Exception:
        logger.exception("Audit logging failed")
    return result

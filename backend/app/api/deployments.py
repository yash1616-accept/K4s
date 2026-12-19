import logging

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_roles
from app.core.workload_policy import validate_k8s_name
from app.db.session import get_db
from app.models.user import User
from app.schemas.deployment import (
    ApplicationCreateRequest,
    ApplicationRollbackRequest,
    ApplicationUpdateRequest,
    ScaleDeploymentRequest,
)
from app.services.activity_service import log_activity
from app.services.deployment_service import (
    get_deployment,
    list_deployments,
    scale_deployment,
)
from app.services.provider_service import (
    provide_create_application,
    provide_delete_application,
    provide_deployment,
    provide_deployment_diagnostics,
    provide_deployment_revisions,
    provide_deployments,
    provide_restart_application,
    provide_rollback_application,
    provide_scale_deployment,
    provide_update_application,
)

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/deployments",
    tags=["Deployments"],
    dependencies=[Depends(get_current_user)],
)


def _valid_name(name: str) -> str:
    try:
        return validate_k8s_name(name, "Deployment name")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


def _record_audit(
    db: Session,
    user: User,
    action: str,
    resource: str,
    status: str,
    details: str,
) -> bool:
    try:
        log_activity(
            db=db,
            user_id=user.id,
            action=action,
            resource=resource,
            status=status,
            details=details,
        )
        return True
    except Exception:
        logger.exception("Audit logging failed")
        return False


@router.get("")
def get_all_deployments(
    cluster_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if cluster_id is not None:
        return provide_deployments(db, cluster_id, user)
    return list_deployments()


@router.post("", status_code=201)
def create_new_application(
    request: ApplicationCreateRequest,
    cluster_id: int | None = None,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "developer")),
):
    try:
        result = provide_create_application(
            db=db,
            data=request,
            cluster_id=cluster_id,
            user=user,
            idempotency_key=idempotency_key,
        )
    except Exception:
        _record_audit(
            db,
            user,
            "CREATE_APPLICATION",
            request.name,
            "FAILED",
            f"Create failed for image {request.image}",
        )
        raise

    result["audit_logged"] = _record_audit(
        db,
        user,
        "CREATE_APPLICATION",
        request.name,
        "ACCEPTED",
        f"Image {request.image}, replicas {request.replicas}",
    )
    return result


@router.get("/{name}")
def get_deployment_details(
    name: str,
    cluster_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    name = _valid_name(name)
    if cluster_id is not None:
        return provide_deployment(db, name, cluster_id, user)
    return get_deployment(name)


@router.get("/{name}/revisions")
def get_deployment_revisions(
    name: str,
    cluster_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    name = _valid_name(name)
    return provide_deployment_revisions(db, name, cluster_id, user)


@router.get("/{name}/diagnostics")
def get_deployment_health_diagnostics(
    name: str,
    cluster_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    name = _valid_name(name)
    return provide_deployment_diagnostics(db, name, cluster_id, user)


@router.patch("/{name}")
def update_existing_application(
    name: str,
    request: ApplicationUpdateRequest,
    cluster_id: int | None = None,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "developer")),
):
    name = _valid_name(name)
    try:
        result = provide_update_application(
            db=db,
            name=name,
            data=request,
            cluster_id=cluster_id,
            user=user,
            idempotency_key=idempotency_key,
        )
    except Exception:
        _record_audit(
            db, user, "UPDATE_APPLICATION", name, "FAILED", "Update request failed"
        )
        raise

    result["audit_logged"] = _record_audit(
        db,
        user,
        "UPDATE_APPLICATION",
        name,
        "ACCEPTED",
        f"Updated deployment specification for {name}",
    )
    return result


@router.post("/{name}/scale", status_code=202)
def scale_application(
    name: str,
    request: ScaleDeploymentRequest,
    cluster_id: int | None = None,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "developer")),
):
    name = _valid_name(name)
    try:
        if cluster_id is not None:
            result = provide_scale_deployment(
                db=db,
                name=name,
                replicas=request.replicas,
                cluster_id=cluster_id,
                user=user,
                idempotency_key=idempotency_key,
            )
        else:
            result = scale_deployment(name=name, replicas=request.replicas)
    except Exception:
        _record_audit(
            db, user, "SCALE_DEPLOYMENT", name, "FAILED", "Scaling request failed"
        )
        raise

    result["audit_logged"] = _record_audit(
        db,
        user,
        "SCALE_DEPLOYMENT",
        name,
        "ACCEPTED",
        f"Requested {request.replicas} replicas",
    )
    return result


@router.post("/{name}/restart", status_code=202)
def restart_existing_application(
    name: str,
    cluster_id: int | None = None,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "developer")),
):
    name = _valid_name(name)
    try:
        result = provide_restart_application(
            db=db,
            name=name,
            cluster_id=cluster_id,
            user=user,
            idempotency_key=idempotency_key,
        )
    except Exception:
        _record_audit(
            db, user, "RESTART_APPLICATION", name, "FAILED", "Restart request failed"
        )
        raise

    result["audit_logged"] = _record_audit(
        db, user, "RESTART_APPLICATION", name, "ACCEPTED", "Rolling restart requested"
    )
    return result


@router.post("/{name}/rollback", status_code=202)
def rollback_existing_application(
    name: str,
    request: ApplicationRollbackRequest | None = None,
    cluster_id: int | None = None,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "developer")),
):
    name = _valid_name(name)
    revision = request.revision if request else None
    try:
        result = provide_rollback_application(
            db=db,
            name=name,
            revision=revision,
            cluster_id=cluster_id,
            user=user,
            idempotency_key=idempotency_key,
        )
    except Exception:
        _record_audit(
            db, user, "ROLLBACK_APPLICATION", name, "FAILED", "Rollback request failed"
        )
        raise

    result["audit_logged"] = _record_audit(
        db,
        user,
        "ROLLBACK_APPLICATION",
        name,
        "ACCEPTED",
        f"Rollback requested (revision={revision or 'previous'})",
    )
    return result


@router.delete("/{name}")
def delete_existing_application(
    name: str,
    confirm: bool = Query(default=False),
    delete_service: bool = Query(default=True),
    cluster_id: int | None = None,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "developer")),
):
    name = _valid_name(name)
    try:
        result = provide_delete_application(
            db=db,
            name=name,
            confirm=confirm,
            delete_service=delete_service,
            cluster_id=cluster_id,
            user=user,
            idempotency_key=idempotency_key,
        )
    except Exception:
        _record_audit(
            db, user, "DELETE_APPLICATION", name, "FAILED", "Delete request failed"
        )
        raise

    result["audit_logged"] = _record_audit(
        db,
        user,
        "DELETE_APPLICATION",
        name,
        "ACCEPTED",
        f"Application deleted (delete_service={delete_service})",
    )
    return result

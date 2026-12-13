import logging

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_roles
from app.db.session import get_db
from app.models.user import User
from app.schemas.cluster import (
    ClusterCreate,
    ClusterCreateResponse,
    ClusterListResponse,
    ClusterResponse,
    CredentialRotateResponse,
    EnrollmentTokenResponse,
)
from app.services.activity_service import log_activity
from app.services.agent_service import (
    create_cluster,
    get_accessible_cluster,
    list_clusters_for_user,
    mint_enrollment_token,
    revoke_cluster_agent,
    rotate_agent_credential,
    serialize_cluster,
)

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/clusters",
    tags=["Clusters"],
)


@router.get("", response_model=ClusterListResponse)
def get_clusters(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    clusters = list_clusters_for_user(db, user)
    return {
        "total": len(clusters),
        "clusters": clusters,
    }


@router.post("", response_model=ClusterCreateResponse, status_code=201)
def register_cluster(
    data: ClusterCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    cluster, raw_token, expires_at = create_cluster(db, data, admin)
    try:
        log_activity(
            db=db,
            user_id=admin.id,
            action="REGISTER_CLUSTER",
            resource=cluster.name,
            status="SUCCESS",
            details=f"mode={cluster.mode}, namespace={cluster.namespace}",
        )
    except Exception:
        logger.exception("Audit logging failed")

    return {
        "cluster": serialize_cluster(cluster),
        "enrollment_token": raw_token,
        "enrollment_expires_at": expires_at,
    }


@router.get("/{cluster_id}", response_model=ClusterResponse)
def get_cluster(
    cluster_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    cluster = get_accessible_cluster(db, cluster_id, user)
    return serialize_cluster(cluster)


@router.post("/{cluster_id}/enrollment-token", response_model=EnrollmentTokenResponse)
def issue_enrollment_token(
    cluster_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    cluster = get_accessible_cluster(db, cluster_id, admin)
    raw_token, expires_at = mint_enrollment_token(db, cluster, admin.id)
    try:
        log_activity(
            db=db,
            user_id=admin.id,
            action="ISSUE_ENROLLMENT_TOKEN",
            resource=cluster.name,
            status="SUCCESS",
            details="Issued short-lived cluster enrollment token",
        )
    except Exception:
        logger.exception("Audit logging failed")

    return {
        "cluster_id": cluster.id,
        "cluster_uid": cluster.uid,
        "enrollment_token": raw_token,
        "expires_at": expires_at,
    }


@router.post("/{cluster_id}/rotate-credential", response_model=CredentialRotateResponse)
def rotate_credential(
    cluster_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    cluster = get_accessible_cluster(db, cluster_id, admin)
    raw_secret, cred = rotate_agent_credential(db, cluster)
    try:
        log_activity(
            db=db,
            user_id=admin.id,
            action="ROTATE_AGENT_CREDENTIAL",
            resource=cluster.name,
            status="SUCCESS",
            details=f"prefix={cred.token_prefix}",
        )
    except Exception:
        logger.exception("Audit logging failed")

    return {
        "cluster_id": cluster.id,
        "token_prefix": cred.token_prefix,
        "agent_token": raw_secret,
        "created_at": cred.created_at,
    }


@router.post("/{cluster_id}/revoke", response_model=ClusterResponse)
def revoke_cluster(
    cluster_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    cluster = get_accessible_cluster(db, cluster_id, admin)
    updated = revoke_cluster_agent(db, cluster)
    try:
        log_activity(
            db=db,
            user_id=admin.id,
            action="REVOKE_CLUSTER_AGENT",
            resource=cluster.name,
            status="SUCCESS",
            details="Revoked all active agent credentials",
        )
    except Exception:
        logger.exception("Audit logging failed")

    return serialize_cluster(updated)

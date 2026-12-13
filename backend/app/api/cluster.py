import logging

from fastapi import APIRouter, Depends, HTTPException
from kubernetes.client.exceptions import ApiException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.services.cluster_service import list_nodes
from app.services.provider_service import provide_nodes

router = APIRouter(
    prefix="/cluster",
    tags=["Cluster"]
)

logger = logging.getLogger(__name__)


@router.get("/info")
def get_cluster_info():
    return {
        "cluster_context": settings.k8s_context,
        "namespace": settings.k8s_namespace,
        "in_cluster": settings.k8s_in_cluster
    }


@router.get("/nodes")
def get_nodes(
    cluster_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if cluster_id is not None:
        return provide_nodes(db, cluster_id, user)

    try:
        return list_nodes()

    except ApiException:
        logger.exception("Kubernetes API request failed")

        raise HTTPException(
            status_code=502,
            detail="Kubernetes API request failed"
        )

    except Exception:
        logger.exception("Cluster connection failed")

        raise HTTPException(
            status_code=503,
            detail="Unable to connect to Kubernetes cluster"
        )
import logging

from fastapi import APIRouter, HTTPException
from kubernetes.client.exceptions import ApiException

from app.services.cluster_service import list_nodes

router = APIRouter(
    prefix="/cluster",
    tags=["Cluster"]
)

logger = logging.getLogger(__name__)


@router.get("/nodes")
def get_nodes():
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
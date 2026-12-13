import logging

from fastapi import APIRouter, Depends

from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.user import User

from app.core.dependencies import (
    get_current_user,
    require_roles
)

from app.schemas.deployment import (
    ScaleDeploymentRequest
)

from app.services.deployment_service import (
    list_deployments,
    get_deployment,
    scale_deployment
)

from app.services.activity_service import (
    log_activity
)


logger = logging.getLogger(__name__)


router = APIRouter(
    prefix="/deployments",
    tags=["Deployments"],
    dependencies=[Depends(get_current_user)]
)


@router.get("")
def get_all_deployments():

    return list_deployments()


@router.get("/{name}")
def get_deployment_details(name: str):

    return get_deployment(name)


@router.post("/{name}/scale", status_code=202)
def scale_application(
    name: str,
    request: ScaleDeploymentRequest,
    db: Session = Depends(get_db),
    user: User = Depends(
        require_roles("admin", "developer")
    )
):

    try:

        result = scale_deployment(
            name=name,
            replicas=request.replicas
        )

    except Exception:

        try:
            log_activity(
                db=db,
                user_id=user.id,
                action="SCALE_DEPLOYMENT",
                resource=name,
                status="FAILED",
                details="Scaling request failed"
            )

        except Exception:
            logger.exception("Audit logging failed")

        raise

    try:

        log_activity(
            db=db,
            user_id=user.id,
            action="SCALE_DEPLOYMENT",
            resource=name,
            status="ACCEPTED",
            details=(
                f"Requested {request.replicas} replicas"
            )
        )

    except Exception:

        logger.exception("Audit logging failed")

        result["audit_logged"] = False

    else:
        result["audit_logged"] = True

    return result
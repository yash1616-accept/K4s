from fastapi import APIRouter

from app.schemas.deployment import ScaleDeploymentRequest

from app.services.deployment_service import (
    list_deployments,
    get_deployment,
    scale_deployment
)


router = APIRouter(
    prefix="/deployments",
    tags=["Deployments"]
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
    request: ScaleDeploymentRequest
):
    return scale_deployment(
        name=name,
        replicas=request.replicas
    )
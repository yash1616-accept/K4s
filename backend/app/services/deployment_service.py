from app.core.config import settings
from app.core.kubernetes import get_apps_api


def serialize_deployment(deployment):

    desired = deployment.spec.replicas or 0
    ready = deployment.status.ready_replicas or 0
    available = deployment.status.available_replicas or 0
    updated = deployment.status.updated_replicas or 0

    observed = (
        deployment.status.observed_generation or 0
    )

    generation = deployment.metadata.generation or 0

    if observed < generation:
        status = "Progressing"

    elif desired == 0:
        status = "Stopped"

    elif (
        ready == desired
        and available == desired
        and updated == desired
    ):
        status = "Healthy"

    else:
        status = "Progressing"

        for condition in deployment.status.conditions or []:
            if (
                condition.type == "Progressing"
                and condition.status == "False"
            ):
                status = "Degraded"

    return {
        "name": deployment.metadata.name,
        "namespace": deployment.metadata.namespace,
        "status": status,
        "replicas": {
            "desired": desired,
            "ready": ready,
            "available": available,
            "updated": updated
        },
        "images": [
            container.image
            for container in
            deployment.spec.template.spec.containers
        ],
        "labels": deployment.metadata.labels or {},
        "created_at": deployment.metadata.creation_timestamp
    }


def list_deployments():

    api = get_apps_api()

    response = api.list_namespaced_deployment(
        namespace=settings.k8s_namespace,
        _request_timeout=10
    )

    deployments = [
        serialize_deployment(deployment)
        for deployment in response.items
    ]

    return {
        "total": len(deployments),
        "deployments": deployments
    }


def get_deployment(name: str):

    api = get_apps_api()

    deployment = api.read_namespaced_deployment(
        name=name,
        namespace=settings.k8s_namespace,
        _request_timeout=10
    )

    return serialize_deployment(deployment)


def scale_deployment(name: str, replicas: int):

    api = get_apps_api()

    response = api.patch_namespaced_deployment_scale(
        name=name,
        namespace=settings.k8s_namespace,
        body={
            "spec": {
                "replicas": replicas
            }
        },
        _request_timeout=10
    )

    return {
        "message": "Scaling request accepted",
        "deployment": name,
        "namespace": settings.k8s_namespace,
        "desired_replicas": response.spec.replicas
    }
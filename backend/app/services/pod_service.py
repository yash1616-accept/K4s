from app.core.config import settings
from app.core.kubernetes import get_core_api


def serialize_pod(pod):

    container_statuses = (
        pod.status.container_statuses or []
    )

    containers = []

    for container in container_statuses:

        state = "Unknown"
        reason = None

        if container.state:

            if container.state.running:
                state = "Running"

            elif container.state.waiting:
                state = "Waiting"
                reason = container.state.waiting.reason

            elif container.state.terminated:
                state = "Terminated"
                reason = container.state.terminated.reason

        containers.append({
            "name": container.name,
            "image": container.image,
            "ready": container.ready,
            "restart_count": container.restart_count,
            "state": state,
            "reason": reason
        })

    ready = any(
        condition.type == "Ready"
        and condition.status == "True"
        for condition in pod.status.conditions or []
    )

    return {
        "name": pod.metadata.name,
        "namespace": pod.metadata.namespace,
        "status": pod.status.phase,
        "ready": ready,
        "node": pod.spec.node_name,
        "pod_ip": pod.status.pod_ip,
        "host_ip": pod.status.host_ip,
        "restart_count": sum(
            container.restart_count
            for container in container_statuses
        ),
        "containers": containers,
        "labels": pod.metadata.labels or {},
        "created_at": pod.metadata.creation_timestamp
    }


def list_pods(label_selector: str | None = None):

    api = get_core_api()

    response = api.list_namespaced_pod(
        namespace=settings.k8s_namespace,
        label_selector=label_selector,
        _request_timeout=10
    )

    pods = [
        serialize_pod(pod)
        for pod in response.items
    ]

    return {
        "total": len(pods),
        "pods": pods
    }


def get_pod(name: str):

    api = get_core_api()

    pod = api.read_namespaced_pod(
        name=name,
        namespace=settings.k8s_namespace,
        _request_timeout=10
    )

    return serialize_pod(pod)


def get_pod_logs(
    name: str,
    tail_lines: int = 100,
    container: str | None = None,
    previous: bool = False
):

    api = get_core_api()

    logs = api.read_namespaced_pod_log(
        name=name,
        namespace=settings.k8s_namespace,
        container=container,
        tail_lines=tail_lines,
        previous=previous,
        timestamps=True,
        limit_bytes=262144,
        _request_timeout=15
    )

    return {
        "pod": name,
        "namespace": settings.k8s_namespace,
        "container": container,
        "previous": previous,
        "logs": logs
    }
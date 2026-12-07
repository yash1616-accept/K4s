from app.core.config import settings
from app.core.kubernetes import get_core_api


def list_services():

    api = get_core_api()

    response = api.list_namespaced_service(
        namespace=settings.k8s_namespace,
        _request_timeout=10
    )

    services = []

    for service in response.items:

        services.append({
            "name": service.metadata.name,
            "namespace": service.metadata.namespace,
            "type": service.spec.type,
            "cluster_ip": service.spec.cluster_ip,
            "selector": service.spec.selector or {},
            "ports": [
                {
                    "name": port.name,
                    "port": port.port,
                    "target_port": port.target_port,
                    "node_port": port.node_port,
                    "protocol": port.protocol
                }
                for port in service.spec.ports or []
            ],
            "created_at": service.metadata.creation_timestamp
        })

    return {
        "total": len(services),
        "services": services
    }
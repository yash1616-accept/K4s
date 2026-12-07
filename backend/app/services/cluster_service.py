from app.core.kubernetes import get_core_api


def list_nodes():
    api = get_core_api()

    response = api.list_node(
        _request_timeout=10
    )

    nodes = []

    for node in response.items:

        conditions = node.status.conditions or []

        ready = any(
            condition.type == "Ready"
            and condition.status == "True"
            for condition in conditions
        )

        labels = node.metadata.labels or {}

        role = (
            "control-plane"
            if "node-role.kubernetes.io/control-plane" in labels
            else "worker"
        )

        nodes.append({
            "name": node.metadata.name,
            "status": "Ready" if ready else "NotReady",
            "role": role,
            "kubernetes_version": (
                node.status.node_info.kubelet_version
            ),
            "os": node.status.node_info.os_image,
            "architecture": (
                node.status.node_info.architecture
            ),
            "cpu": node.status.capacity.get("cpu"),
            "memory": node.status.capacity.get("memory")
        })

    return {
        "total": len(nodes),
        "ready": sum(
            node["status"] == "Ready"
            for node in nodes
        ),
        "nodes": nodes
    }
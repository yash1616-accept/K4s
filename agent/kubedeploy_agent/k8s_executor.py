from typing import Any

from kubernetes import client, config

ALLOWED_OPERATIONS = frozenset({"SCALE_DEPLOYMENT", "GET_POD_LOGS"})


def load_k8s_clients(
    in_cluster: bool = True,
    kubeconfig_path: str | None = None,
    kube_context: str | None = None,
) -> tuple[client.CoreV1Api, client.AppsV1Api]:
    if in_cluster:
        config.load_incluster_config()
    else:
        config.load_kube_config(config_file=kubeconfig_path, context=kube_context)
    api_client = client.ApiClient()
    return client.CoreV1Api(api_client), client.AppsV1Api(api_client)


def collect_snapshot(
    core_api: client.CoreV1Api,
    apps_api: client.AppsV1Api,
    namespace: str,
) -> dict[str, Any]:
    """Collect bounded Kubernetes state snapshot without secret data."""
    node_items = core_api.list_node(_request_timeout=10).items
    nodes = []
    kube_version = None
    for node in node_items[:200]:
        conditions = node.status.conditions or []
        ready = any(c.type == "Ready" and c.status == "True" for c in conditions)
        labels = node.metadata.labels or {}
        role = (
            "control-plane"
            if "node-role.kubernetes.io/control-plane" in labels
            else "worker"
        )
        kube_version = kube_version or node.status.node_info.kubelet_version
        nodes.append(
            {
                "name": node.metadata.name,
                "status": "Ready" if ready else "NotReady",
                "role": role,
                "kubernetes_version": node.status.node_info.kubelet_version,
                "os": node.status.node_info.os_image,
                "architecture": node.status.node_info.architecture,
                "cpu": (node.status.capacity or {}).get("cpu", "0"),
                "memory": (node.status.capacity or {}).get("memory", "0"),
            }
        )

    dep_items = apps_api.list_namespaced_deployment(
        namespace=namespace, _request_timeout=10
    ).items
    deployments = []
    for dep in dep_items[:500]:
        desired = dep.spec.replicas or 0
        ready = dep.status.ready_replicas or 0
        available = dep.status.available_replicas or 0
        updated = dep.status.updated_replicas or 0
        status = "Healthy" if desired > 0 and ready == desired and available == desired else (
            "Stopped" if desired == 0 else "Progressing"
        )
        deployments.append(
            {
                "name": dep.metadata.name,
                "namespace": dep.metadata.namespace,
                "status": status,
                "replicas": {
                    "desired": desired,
                    "ready": ready,
                    "available": available,
                    "updated": updated,
                },
                "images": [
                    c.image for c in dep.spec.template.spec.containers
                ],
                "labels": dep.metadata.labels or {},
                "created_at": dep.metadata.creation_timestamp.isoformat()
                if dep.metadata.creation_timestamp
                else None,
            }
        )

    pod_items = core_api.list_namespaced_pod(
        namespace=namespace, _request_timeout=10
    ).items
    pods = []
    for pod in pod_items[:1000]:
        c_statuses = pod.status.container_statuses or []
        containers = []
        for cs in c_statuses:
            state = "Unknown"
            reason = None
            if cs.state:
                if cs.state.running:
                    state = "Running"
                elif cs.state.waiting:
                    state = "Waiting"
                    reason = cs.state.waiting.reason
                elif cs.state.terminated:
                    state = "Terminated"
                    reason = cs.state.terminated.reason
            containers.append(
                {
                    "name": cs.name,
                    "image": cs.image,
                    "ready": cs.ready,
                    "restart_count": cs.restart_count,
                    "state": state,
                    "reason": reason,
                }
            )
        pod_ready = any(
            c.type == "Ready" and c.status == "True"
            for c in (pod.status.conditions or [])
        )
        pods.append(
            {
                "name": pod.metadata.name,
                "namespace": pod.metadata.namespace,
                "status": pod.status.phase,
                "ready": pod_ready,
                "node": pod.spec.node_name,
                "pod_ip": pod.status.pod_ip,
                "host_ip": pod.status.host_ip,
                "restart_count": sum(c.restart_count for c in c_statuses),
                "containers": containers,
                "labels": pod.metadata.labels or {},
                "created_at": pod.metadata.creation_timestamp.isoformat()
                if pod.metadata.creation_timestamp
                else None,
            }
        )

    svc_items = core_api.list_namespaced_service(
        namespace=namespace, _request_timeout=10
    ).items
    services = [
        {
            "name": svc.metadata.name,
            "namespace": svc.metadata.namespace,
            "type": svc.spec.type,
            "cluster_ip": svc.spec.cluster_ip,
            "selector": svc.spec.selector or {},
            "ports": [
                {
                    "name": p.name,
                    "port": p.port,
                    "target_port": p.target_port,
                    "node_port": p.node_port,
                    "protocol": p.protocol,
                }
                for p in (svc.spec.ports or [])
            ],
            "created_at": svc.metadata.creation_timestamp.isoformat()
            if svc.metadata.creation_timestamp
            else None,
        }
        for svc in svc_items[:500]
    ]

    evt_items = core_api.list_namespaced_event(
        namespace=namespace, _request_timeout=10
    ).items
    events = []
    for evt in evt_items[:500]:
        ts = evt.last_timestamp or evt.event_time or evt.metadata.creation_timestamp
        events.append(
            {
                "type": evt.type,
                "reason": evt.reason,
                "message": evt.message,
                "count": evt.count or 1,
                "resource": {
                    "kind": evt.involved_object.kind,
                    "name": evt.involved_object.name,
                },
                "timestamp": ts.isoformat() if ts else None,
            }
        )

    return {
        "kubernetes_version": kube_version,
        "nodes": nodes,
        "deployments": deployments,
        "pods": pods,
        "services": services,
        "events": events,
        "summary": {
            "nodes_total": len(nodes),
            "nodes_ready": sum(1 for n in nodes if n["status"] == "Ready"),
            "deployments_total": len(deployments),
            "pods_total": len(pods),
        },
    }


def execute_typed_operation(
    operation_type: str,
    payload: dict[str, Any],
    core_api: client.CoreV1Api,
    apps_api: client.AppsV1Api,
    default_namespace: str,
) -> dict[str, Any]:
    """Execute strictly allowlisted Kubernetes operations; never run shell commands."""
    if operation_type not in ALLOWED_OPERATIONS:
        raise ValueError(f"Operation '{operation_type}' is not in the agent allowlist")

    namespace = default_namespace

    if operation_type == "SCALE_DEPLOYMENT":
        name = str(payload["name"])
        replicas = int(payload["replicas"])
        if replicas < 0 or replicas > 10:
            raise ValueError("Replicas must be between 0 and 10")
        resp = apps_api.patch_namespaced_deployment_scale(
            name=name,
            namespace=namespace,
            body={"spec": {"replicas": replicas}},
            _request_timeout=10,
        )
        return {
            "deployment": name,
            "namespace": namespace,
            "desired_replicas": resp.spec.replicas,
        }

    if operation_type == "GET_POD_LOGS":
        name = str(payload["name"])
        tail_lines = max(1, min(1000, int(payload.get("tail_lines", 100))))
        container = payload.get("container")
        previous = bool(payload.get("previous", False))
        logs = core_api.read_namespaced_pod_log(
            name=name,
            namespace=namespace,
            container=container,
            tail_lines=tail_lines,
            previous=previous,
            timestamps=True,
            limit_bytes=262144,
            _request_timeout=15,
        )
        return {
            "pod": name,
            "namespace": namespace,
            "container": container,
            "previous": previous,
            "logs": logs,
        }

    raise ValueError(f"Unhandled operation: {operation_type}")

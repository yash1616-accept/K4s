from datetime import datetime, timezone
import re
from typing import Any

from kubernetes import client, config
from kubernetes.client.exceptions import ApiException

ALLOWED_OPERATIONS = frozenset(
    {
        "SCALE_DEPLOYMENT",
        "GET_POD_LOGS",
        "CREATE_APPLICATION",
        "UPDATE_APPLICATION",
        "RESTART_APPLICATION",
        "ROLLBACK_APPLICATION",
        "DELETE_APPLICATION",
        "ARGOCD_SYNC",
        "ARGOCD_ROLLBACK",
    }
)

MUTATING_OPERATIONS = ALLOWED_OPERATIONS - frozenset({"GET_POD_LOGS"})

DNS_NAME_RE = re.compile(r"^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$")
SENSITIVE_ENV_TOKENS = (
    "SECRET",
    "PASSWORD",
    "PASSWD",
    "TOKEN",
    "API_KEY",
    "PRIVATE_KEY",
    "CREDENTIAL",
    "AUTH_KEY",
)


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


def _parse_cpu_cores(raw: str | None) -> float:
    if not raw:
        return 0.0
    text = str(raw).strip()
    if text.endswith("n"):
        return float(text[:-1]) / 1_000_000_000.0
    if text.endswith("u"):
        return float(text[:-1]) / 1_000_000.0
    if text.endswith("m"):
        return float(text[:-1]) / 1000.0
    match = re.match(r"^([0-9]+(?:\.[0-9]+)?)$", text)
    return float(match.group(1)) if match else 0.0


def _parse_memory_bytes(raw: str | None) -> int:
    if not raw:
        return 0
    text = str(raw).strip()
    for suffix, mult in (
        ("Ki", 1024),
        ("Mi", 1024**2),
        ("Gi", 1024**3),
        ("Ti", 1024**4),
    ):
        if text.endswith(suffix):
            return int(float(text[: -len(suffix)]) * mult)
    return int(text) if text.isdigit() else 0


def _detect_gitops(labels: Any, annotations: Any) -> dict[str, Any]:
    labels = labels if isinstance(labels, dict) else {}
    annotations = annotations if isinstance(annotations, dict) else {}
    tracking_id = str(annotations.get("argocd.argoproj.io/tracking-id") or "")
    app_name = labels.get("argocd.argoproj.io/instance") or (
        tracking_id.split(":", 1)[0] if tracking_id else None
    )
    managed = bool(app_name or labels.get("app.kubernetes.io/managed-by") == "argocd")
    return {
        "managed": managed,
        "provider": "argocd" if managed else None,
        "application": app_name,
    }


def _validate_env(env_items: list[dict[str, Any]]) -> list[dict[str, str]]:
    validated = []
    for item in env_items:
        key = str(item.get("name", "")).strip()
        if not key:
            raise ValueError("Environment variable name cannot be empty")
        if any(tok in key.upper() for tok in SENSITIVE_ENV_TOKENS):
            raise ValueError(
                f"Sensitive env var '{key}' is not allowed in plain Deployment spec"
            )
        validated.append({"name": key, "value": str(item.get("value", ""))})
    return validated


def _collect_optional_hpas(
    autoscaling_api: client.AutoscalingV2Api | None, namespace: str
) -> list[dict[str, Any]]:
    if not autoscaling_api:
        return []
    try:
        items = autoscaling_api.list_namespaced_horizontal_pod_autoscaler(
            namespace=namespace, _request_timeout=4
        ).items
    except Exception:
        return []
    result = []
    for hpa in items or []:
        ref = hpa.spec.scale_target_ref if hpa.spec else None
        result.append(
            {
                "name": hpa.metadata.name,
                "target_kind": ref.kind if ref else "Deployment",
                "target_name": ref.name if ref else "",
                "min_replicas": hpa.spec.min_replicas if hpa.spec else 1,
                "max_replicas": hpa.spec.max_replicas if hpa.spec else 1,
                "current_replicas": hpa.status.current_replicas if hpa.status else 0,
                "desired_replicas": hpa.status.desired_replicas if hpa.status else 0,
            }
        )
    return result


def _collect_optional_metrics_and_argocd(
    custom_api: client.CustomObjectsApi | None,
    namespace: str,
    nodes: list[dict[str, Any]],
    argocd_namespace: str,
) -> dict[str, Any]:
    data: dict[str, Any] = {
        "metrics_server_available": False,
        "node_metrics": [],
        "pod_metrics": [],
        "argocd_installed": False,
        "argocd_applications": [],
    }
    if not custom_api:
        return data

    node_cap = {
        n["name"]: {
            "cpu": _parse_cpu_cores(n.get("cpu")),
            "memory": _parse_memory_bytes(n.get("memory")),
        }
        for n in nodes
    }
    try:
        node_m = custom_api.list_cluster_custom_object(
            "metrics.k8s.io", "v1beta1", "nodes", _request_timeout=4
        )
        pod_m = custom_api.list_namespaced_custom_object(
            "metrics.k8s.io", "v1beta1", namespace, "pods", _request_timeout=4
        )
        data["metrics_server_available"] = True
        for item in node_m.get("items", []):
            name = item.get("metadata", {}).get("name", "")
            usage = item.get("usage", {})
            cpu_used = _parse_cpu_cores(usage.get("cpu"))
            mem_used = _parse_memory_bytes(usage.get("memory"))
            cap = node_cap.get(name, {"cpu": 0.0, "memory": 0})
            data["node_metrics"].append(
                {
                    "name": name,
                    "cpu_millicores": round(cpu_used * 1000.0, 1),
                    "memory_mib": round(mem_used / (1024**2), 1),
                    "cpu_pct": round((cpu_used / cap["cpu"]) * 100.0, 1)
                    if cap["cpu"] > 0
                    else None,
                    "memory_pct": round((mem_used / cap["memory"]) * 100.0, 1)
                    if cap["memory"] > 0
                    else None,
                }
            )
        for item in pod_m.get("items", []):
            name = item.get("metadata", {}).get("name", "")
            containers = item.get("containers", [])
            cpu_used = sum(
                _parse_cpu_cores(c.get("usage", {}).get("cpu")) for c in containers
            )
            mem_used = sum(
                _parse_memory_bytes(c.get("usage", {}).get("memory")) for c in containers
            )
            data["pod_metrics"].append(
                {
                    "name": name,
                    "cpu_millicores": round(cpu_used * 1000.0, 1),
                    "memory_mib": round(mem_used / (1024**2), 1),
                }
            )
    except Exception:
        pass

    try:
        argo_resp = custom_api.list_namespaced_custom_object(
            "argoproj.io", "v1alpha1", argocd_namespace, "applications", _request_timeout=4
        )
        data["argocd_installed"] = True
        apps = []
        for raw in argo_resp.get("items", []):
            meta = raw.get("metadata") or {}
            spec = raw.get("spec") or {}
            status = raw.get("status") or {}
            source = spec.get("source") or {}
            dest = spec.get("destination") or {}
            sync_info = status.get("sync") or {}
            health_info = status.get("health") or {}
            drift = [
                {
                    "kind": r.get("kind"),
                    "name": r.get("name"),
                    "namespace": r.get("namespace"),
                    "status": r.get("status"),
                }
                for r in (status.get("resources") or [])
                if r.get("status") and r.get("status") != "Synced"
            ]
            apps.append(
                {
                    "name": meta.get("name", ""),
                    "namespace": meta.get("namespace", argocd_namespace),
                    "project": spec.get("project", "default"),
                    "repo_url": source.get("repoURL", ""),
                    "target_revision": source.get("targetRevision", "HEAD"),
                    "path": source.get("path", ""),
                    "dest_namespace": dest.get("namespace", ""),
                    "sync_status": sync_info.get("status", "Unknown"),
                    "health_status": health_info.get("status", "Unknown"),
                    "revision": sync_info.get("revision"),
                    "reconciled_at": status.get("reconciledAt"),
                    "drift_count": len(drift),
                    "drift_resources": drift,
                    "history": [
                        {
                            "id": h.get("id"),
                            "revision": h.get("revision"),
                            "deployed_at": h.get("deployedAt"),
                        }
                        for h in reversed(status.get("history") or [])
                    ][:10],
                }
            )
        data["argocd_applications"] = apps
    except Exception:
        pass

    return data


def collect_snapshot(
    core_api: client.CoreV1Api,
    apps_api: client.AppsV1Api,
    namespace: str,
    argocd_namespace: str = "argocd",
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

    api_client = getattr(core_api, "api_client", None)
    autoscaling_api = (
        client.AutoscalingV2Api(api_client)
        if isinstance(api_client, client.ApiClient)
        else None
    )
    custom_api = (
        client.CustomObjectsApi(api_client)
        if isinstance(api_client, client.ApiClient)
        else None
    )

    hpas = _collect_optional_hpas(autoscaling_api, namespace)
    hpa_by_dep = {
        h["target_name"]: h for h in hpas if h.get("target_kind") == "Deployment"
    }

    try:
        rs_items = apps_api.list_namespaced_replica_set(
            namespace=namespace, _request_timeout=10
        ).items
    except Exception:
        rs_items = []

    dep_items = apps_api.list_namespaced_deployment(
        namespace=namespace, _request_timeout=10
    ).items
    deployments = []
    for dep in dep_items[:500]:
        desired = dep.spec.replicas if dep.spec.replicas is not None else 0
        ready = dep.status.ready_replicas or 0
        available = dep.status.available_replicas or 0
        updated = dep.status.updated_replicas or 0
        status = (
            "Healthy"
            if desired > 0 and ready == desired and available == desired
            else ("Stopped" if desired == 0 else "Progressing")
        )
        labels = dep.metadata.labels or {}
        annotations = getattr(dep.metadata, "annotations", None) or {}
        current_rev_str = annotations.get("deployment.kubernetes.io/revision")
        dep_uid = getattr(dep.metadata, "uid", None)
        revisions = []
        if dep_uid and rs_items:
            owned = [
                rs
                for rs in rs_items
                if any(
                    ref.uid == dep_uid
                    for ref in (getattr(rs.metadata, "owner_references", None) or [])
                )
            ]
            owned.sort(
                key=lambda r: int(
                    (getattr(r.metadata, "annotations", None) or {}).get(
                        "deployment.kubernetes.io/revision", "0"
                    )
                ),
                reverse=True,
            )
            for rs in owned[:10]:
                ann = getattr(rs.metadata, "annotations", None) or {}
                rev_str = ann.get("deployment.kubernetes.io/revision", "0")
                rev_num = int(rev_str) if rev_str.isdigit() else 0
                revisions.append(
                    {
                        "revision": rev_num,
                        "replicaset": rs.metadata.name,
                        "images": [c.image for c in rs.spec.template.spec.containers],
                        "replicas": rs.spec.replicas or 0,
                        "ready_replicas": rs.status.ready_replicas or 0
                        if rs.status
                        else 0,
                        "current": str(rev_num) == str(current_rev_str),
                        "created_at": rs.metadata.creation_timestamp.isoformat()
                        if rs.metadata.creation_timestamp
                        else None,
                    }
                )
        containers = dep.spec.template.spec.containers
        primary_c = containers[0] if containers else None
        ports = (
            [p.container_port for p in (primary_c.ports or []) if p.container_port]
            if primary_c
            else []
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
                "images": [c.image for c in containers],
                "labels": labels,
                "revision": int(current_rev_str)
                if current_rev_str and current_rev_str.isdigit()
                else None,
                "ports": ports,
                "gitops": _detect_gitops(labels, annotations),
                "hpa": hpa_by_dep.get(dep.metadata.name),
                "revisions": revisions,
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

    quota_data = None
    try:
        quotas = core_api.list_namespaced_resource_quota(
            namespace=namespace, _request_timeout=4
        ).items
        if quotas:
            q = quotas[0]
            quota_data = {
                "name": q.metadata.name,
                "hard": dict((q.status.hard or {}) if q.status else {}),
                "used": dict((q.status.used or {}) if q.status else {}),
            }
    except Exception:
        pass

    mon_extra = _collect_optional_metrics_and_argocd(
        custom_api, namespace, nodes, argocd_namespace
    )
    mon_extra["hpas"] = hpas
    mon_extra["quota"] = quota_data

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
            "monitoring": mon_extra,
        },
    }


def _assert_not_gitops_managed(
    apps_api: client.AppsV1Api, name: str, namespace: str
) -> Any:
    dep = apps_api.read_namespaced_deployment(
        name=name, namespace=namespace, _request_timeout=10
    )
    labels = dep.metadata.labels or {}
    annotations = getattr(dep.metadata, "annotations", None) or {}
    gitops = _detect_gitops(labels, annotations)
    if gitops["managed"]:
        raise ValueError(
            f"Deployment '{name}' is managed by Argo CD; mutate via GitOps instead"
        )
    return dep


def execute_typed_operation(
    operation_type: str,
    payload: dict[str, Any],
    core_api: client.CoreV1Api,
    apps_api: client.AppsV1Api,
    default_namespace: str,
    custom_api: client.CustomObjectsApi | None = None,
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
        _assert_not_gitops_managed(apps_api, name, namespace)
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

    if operation_type == "CREATE_APPLICATION":
        name = str(payload["name"])
        if not DNS_NAME_RE.match(name):
            raise ValueError("Invalid application name")
        replicas = int(payload.get("replicas", 1))
        if replicas < 0 or replicas > 10:
            raise ValueError("Replicas must be between 0 and 10")
        port = int(payload.get("port", 8080))
        image = str(payload["image"]).strip()
        if not image:
            raise ValueError("Image is required")
        env_list = _validate_env(payload.get("env") or [])
        run_as_non_root = bool(payload.get("run_as_non_root", True))
        resources = {
            "requests": {
                "cpu": str(payload.get("cpu_request", "50m")),
                "memory": str(payload.get("memory_request", "64Mi")),
            },
            "limits": {
                "cpu": str(payload.get("cpu_limit", "250m")),
                "memory": str(payload.get("memory_limit", "256Mi")),
            },
        }
        labels = {
            "app": name,
            "app.kubernetes.io/name": name,
            "app.kubernetes.io/managed-by": "kubedeploy",
        }
        body = {
            "apiVersion": "apps/v1",
            "kind": "Deployment",
            "metadata": {"name": name, "namespace": namespace, "labels": labels},
            "spec": {
                "replicas": replicas,
                "selector": {"matchLabels": {"app": name}},
                "strategy": {"type": "RollingUpdate"},
                "template": {
                    "metadata": {"labels": {"app": name}},
                    "spec": {
                        "securityContext": {"runAsNonRoot": run_as_non_root},
                        "containers": [
                            {
                                "name": name,
                                "image": image,
                                "ports": [{"containerPort": port}],
                                "env": env_list,
                                "resources": resources,
                                "securityContext": {
                                    "allowPrivilegeEscalation": False,
                                    "runAsNonRoot": run_as_non_root,
                                    "capabilities": {"drop": ["ALL"]},
                                },
                            }
                        ],
                    },
                },
            },
        }
        apps_api.create_namespaced_deployment(
            namespace=namespace, body=body, _request_timeout=10
        )
        svc_created = False
        if payload.get("create_service", True):
            svc_port = int(payload.get("service_port") or port)
            svc_body = {
                "apiVersion": "v1",
                "kind": "Service",
                "metadata": {"name": name, "namespace": namespace, "labels": labels},
                "spec": {
                    "type": "ClusterIP",
                    "selector": {"app": name},
                    "ports": [
                        {
                            "name": "http",
                            "port": svc_port,
                            "targetPort": port,
                            "protocol": "TCP",
                        }
                    ],
                },
            }
            try:
                core_api.create_namespaced_service(
                    namespace=namespace, body=svc_body, _request_timeout=10
                )
                svc_created = True
            except ApiException as exc:
                if exc.status != 409:
                    raise
        return {
            "deployment": name,
            "namespace": namespace,
            "service_created": svc_created,
        }

    if operation_type == "UPDATE_APPLICATION":
        name = str(payload["name"])
        existing = _assert_not_gitops_managed(apps_api, name, namespace)
        containers = existing.spec.template.spec.containers
        primary = containers[0]
        c_patch: dict[str, Any] = {"name": primary.name}
        if payload.get("image"):
            c_patch["image"] = str(payload["image"]).strip()
        if payload.get("port"):
            c_patch["ports"] = [{"containerPort": int(payload["port"])}]
        if payload.get("cpu_request") and payload.get("memory_limit"):
            c_patch["resources"] = {
                "requests": {
                    "cpu": str(payload["cpu_request"]),
                    "memory": str(payload["memory_request"]),
                },
                "limits": {
                    "cpu": str(payload["cpu_limit"]),
                    "memory": str(payload["memory_limit"]),
                },
            }
        if "env" in payload and payload["env"] is not None:
            c_patch["env"] = _validate_env(payload["env"])
        spec_patch: dict[str, Any] = {"template": {"spec": {"containers": [c_patch]}}}
        if "replicas" in payload and payload["replicas"] is not None:
            replicas = int(payload["replicas"])
            if replicas < 0 or replicas > 10:
                raise ValueError("Replicas must be between 0 and 10")
            spec_patch["replicas"] = replicas
        apps_api.patch_namespaced_deployment(
            name=name,
            namespace=namespace,
            body={"spec": spec_patch},
            _request_timeout=10,
        )
        return {"deployment": name, "namespace": namespace, "updated": True}

    if operation_type == "RESTART_APPLICATION":
        name = str(payload["name"])
        _assert_not_gitops_managed(apps_api, name, namespace)
        restarted_at = datetime.now(timezone.utc).isoformat()
        apps_api.patch_namespaced_deployment(
            name=name,
            namespace=namespace,
            body={
                "spec": {
                    "template": {
                        "metadata": {
                            "annotations": {
                                "kubectl.kubernetes.io/restartedAt": restarted_at
                            }
                        }
                    }
                }
            },
            _request_timeout=10,
        )
        return {"deployment": name, "namespace": namespace, "restarted_at": restarted_at}

    if operation_type == "ROLLBACK_APPLICATION":
        name = str(payload["name"])
        dep = _assert_not_gitops_managed(apps_api, name, namespace)
        target_rev = payload.get("revision")
        cur_rev_str = (getattr(dep.metadata, "annotations", None) or {}).get(
            "deployment.kubernetes.io/revision", "0"
        )
        cur_rev = int(cur_rev_str) if cur_rev_str.isdigit() else 0
        rs_items = apps_api.list_namespaced_replica_set(
            namespace=namespace, _request_timeout=10
        ).items
        owned = [
            rs
            for rs in rs_items
            if any(
                ref.uid == dep.metadata.uid
                for ref in (getattr(rs.metadata, "owner_references", None) or [])
            )
        ]
        owned.sort(
            key=lambda r: int(
                (getattr(r.metadata, "annotations", None) or {}).get(
                    "deployment.kubernetes.io/revision", "0"
                )
            ),
            reverse=True,
        )
        target_rs = None
        for rs in owned:
            rev_s = (getattr(rs.metadata, "annotations", None) or {}).get(
                "deployment.kubernetes.io/revision", "0"
            )
            rev_i = int(rev_s) if rev_s.isdigit() else 0
            if target_rev is None and rev_i < cur_rev:
                target_rs = rs
                target_rev = rev_i
                break
            if target_rev is not None and rev_i == int(target_rev):
                target_rs = rs
                break
        if not target_rs:
            raise ValueError("No target revision found for rollback")
        template_dict = apps_api.api_client.sanitize_for_serialization(
            target_rs.spec.template
        )
        labels = dict(template_dict.get("metadata", {}).get("labels") or {})
        labels.pop("pod-template-hash", None)
        if "metadata" in template_dict:
            template_dict["metadata"]["labels"] = labels
        apps_api.patch_namespaced_deployment(
            name=name,
            namespace=namespace,
            body={"spec": {"template": template_dict}},
            _request_timeout=10,
        )
        return {
            "deployment": name,
            "namespace": namespace,
            "target_revision": target_rev,
        }

    if operation_type == "DELETE_APPLICATION":
        name = str(payload["name"])
        _assert_not_gitops_managed(apps_api, name, namespace)
        apps_api.delete_namespaced_deployment(
            name=name, namespace=namespace, _request_timeout=10
        )
        if payload.get("delete_service", True):
            try:
                core_api.delete_namespaced_service(
                    name=name, namespace=namespace, _request_timeout=10
                )
            except ApiException as exc:
                if exc.status != 404:
                    raise
        return {"deployment": name, "namespace": namespace, "deleted": True}

    if operation_type in ("ARGOCD_SYNC", "ARGOCD_ROLLBACK"):
        name = str(payload["name"])
        argo_ns = str(payload.get("argocd_namespace", "argocd"))
        revision = payload.get("revision")
        username = str(payload.get("username", "kubedeploy"))
        c_api = custom_api or client.CustomObjectsApi(core_api.api_client)
        sync_spec: dict[str, Any] = {"prune": False}
        if revision:
            sync_spec["revision"] = str(revision)
        c_api.patch_namespaced_custom_object(
            group="argoproj.io",
            version="v1alpha1",
            namespace=argo_ns,
            plural="applications",
            name=name,
            body={
                "operation": {
                    "initiatedBy": {"username": username},
                    "sync": sync_spec,
                }
            },
            _request_timeout=8,
        )
        return {
            "application": name,
            "argocd_namespace": argo_ns,
            "revision": revision,
        }

    raise ValueError(f"Unhandled operation '{operation_type}'")

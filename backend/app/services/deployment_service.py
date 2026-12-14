from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException
from kubernetes.client.exceptions import ApiException

from app.core.config import settings
from app.core.kubernetes import (
    get_apps_api,
    get_autoscaling_api,
    get_core_api,
)
from app.core.workload_policy import (
    assert_deployment_mutable,
    detect_gitops_metadata,
    validate_non_sensitive_env,
    validate_resources,
)


def _extract_hpa_map(namespace: str) -> dict[str, dict[str, Any]]:
    """Return mapping of deployment name -> HPA status, failing open on absent RBAC/API."""
    try:
        autoscaling_api = get_autoscaling_api()
        hpa_list = autoscaling_api.list_namespaced_horizontal_pod_autoscaler(
            namespace=namespace,
            _request_timeout=5,
        )
    except Exception:
        return {}

    hpa_map: dict[str, dict[str, Any]] = {}
    for hpa in hpa_list.items or []:
        ref = hpa.spec.scale_target_ref if hpa.spec else None
        if not ref or ref.kind != "Deployment":
            continue
        hpa_map[ref.name] = {
            "name": hpa.metadata.name,
            "min_replicas": hpa.spec.min_replicas or 1,
            "max_replicas": hpa.spec.max_replicas or 1,
            "current_replicas": hpa.status.current_replicas if hpa.status else 0,
            "desired_replicas": hpa.status.desired_replicas if hpa.status else 0,
        }
    return hpa_map


def _serialize_primary_container(deployment: Any) -> dict[str, Any]:
    containers = (
        deployment.spec.template.spec.containers
        if deployment.spec and deployment.spec.template and deployment.spec.template.spec
        else []
    )
    if not containers:
        return {"ports": [], "resources": {}, "env": [], "run_as_non_root": True}
    c = containers[0]
    ports = [p.container_port for p in (c.ports or []) if p.container_port]
    res = c.resources
    resources = {
        "requests": dict(res.requests or {}) if res and res.requests else {},
        "limits": dict(res.limits or {}) if res and res.limits else {},
    }
    env = [
        {"name": e.name, "value": e.value or ""}
        for e in (c.env or [])
        if e.value is not None
    ]
    sc = c.security_context
    pod_sc = deployment.spec.template.spec.security_context
    run_as_non_root = bool(
        (sc and sc.run_as_non_root) or (pod_sc and pod_sc.run_as_non_root)
    )
    return {
        "ports": ports,
        "resources": resources,
        "env": env,
        "run_as_non_root": run_as_non_root,
    }


def serialize_deployment(
    deployment: Any, hpa_map: dict[str, dict[str, Any]] | None = None
) -> dict[str, Any]:
    desired = deployment.spec.replicas if deployment.spec.replicas is not None else 0
    ready = deployment.status.ready_replicas or 0
    available = deployment.status.available_replicas or 0
    updated = deployment.status.updated_replicas or 0
    observed = deployment.status.observed_generation or 0
    generation = deployment.metadata.generation or 0

    if observed < generation:
        status = "Progressing"
    elif desired == 0:
        status = "Stopped"
    elif ready == desired and available == desired and updated == desired:
        status = "Healthy"
    else:
        status = "Progressing"
        for condition in deployment.status.conditions or []:
            if condition.type == "Progressing" and condition.status == "False":
                status = "Degraded"

    labels = deployment.metadata.labels or {}
    annotations = deployment.metadata.annotations or {}
    name = deployment.metadata.name
    primary = _serialize_primary_container(deployment)
    strategy = (
        deployment.spec.strategy.type
        if deployment.spec and deployment.spec.strategy
        else "RollingUpdate"
    )
    revision = annotations.get("deployment.kubernetes.io/revision")

    return {
        "name": name,
        "namespace": deployment.metadata.namespace,
        "status": status,
        "replicas": {
            "desired": desired,
            "ready": ready,
            "available": available,
            "updated": updated,
        },
        "images": [
            container.image for container in deployment.spec.template.spec.containers
        ],
        "labels": labels,
        "revision": int(revision) if revision and revision.isdigit() else None,
        "strategy": strategy,
        "ports": primary["ports"],
        "resources": primary["resources"],
        "env": primary["env"],
        "run_as_non_root": primary["run_as_non_root"],
        "gitops": detect_gitops_metadata(labels, annotations),
        "hpa": (hpa_map or {}).get(name),
        "created_at": deployment.metadata.creation_timestamp,
    }


def list_deployments() -> dict[str, Any]:
    api = get_apps_api()
    response = api.list_namespaced_deployment(
        namespace=settings.k8s_namespace,
        _request_timeout=10,
    )
    hpa_map = _extract_hpa_map(settings.k8s_namespace)
    deployments = [
        serialize_deployment(deployment, hpa_map=hpa_map)
        for deployment in response.items
    ]
    return {
        "total": len(deployments),
        "deployments": deployments,
    }


def get_deployment(name: str) -> dict[str, Any]:
    api = get_apps_api()
    deployment = api.read_namespaced_deployment(
        name=name,
        namespace=settings.k8s_namespace,
        _request_timeout=10,
    )
    hpa_map = _extract_hpa_map(settings.k8s_namespace)
    return serialize_deployment(deployment, hpa_map=hpa_map)


def _assert_direct_mutation_allowed(
    name: str, changes_replicas: bool = False
) -> dict[str, Any]:
    current = get_deployment(name)
    assert_deployment_mutable(
        name=name,
        gitops=current.get("gitops"),
        hpa=current.get("hpa"),
        changes_replicas=changes_replicas,
    )
    return current


def scale_deployment(name: str, replicas: int) -> dict[str, Any]:
    _assert_direct_mutation_allowed(name, changes_replicas=True)
    api = get_apps_api()
    response = api.patch_namespaced_deployment_scale(
        name=name,
        namespace=settings.k8s_namespace,
        body={"spec": {"replicas": replicas}},
        _request_timeout=10,
    )
    return {
        "message": "Scaling request accepted",
        "deployment": name,
        "namespace": settings.k8s_namespace,
        "desired_replicas": response.spec.replicas,
    }


def _build_container_manifest(
    name: str,
    image: str,
    port: int,
    resources: dict[str, dict[str, str]],
    env_list: list[dict[str, str]],
    run_as_non_root: bool,
) -> dict[str, Any]:
    return {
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


def create_application(data: Any) -> dict[str, Any]:
    namespace = settings.k8s_namespace
    apps_api = get_apps_api()
    core_api = get_core_api()

    resources = validate_resources(
        data.cpu_request,
        data.memory_request,
        data.cpu_limit,
        data.memory_limit,
    )
    env_list = validate_non_sensitive_env([item.model_dump() for item in data.env])
    labels = {
        "app": data.name,
        "app.kubernetes.io/name": data.name,
        "app.kubernetes.io/managed-by": "kubedeploy",
    }

    body = {
        "apiVersion": "apps/v1",
        "kind": "Deployment",
        "metadata": {
            "name": data.name,
            "namespace": namespace,
            "labels": labels,
        },
        "spec": {
            "replicas": data.replicas,
            "selector": {"matchLabels": {"app": data.name}},
            "strategy": {"type": "RollingUpdate"},
            "template": {
                "metadata": {"labels": {"app": data.name}},
                "spec": {
                    "securityContext": {"runAsNonRoot": data.run_as_non_root},
                    "containers": [
                        _build_container_manifest(
                            name=data.name,
                            image=data.image,
                            port=data.port,
                            resources=resources,
                            env_list=env_list,
                            run_as_non_root=data.run_as_non_root,
                        )
                    ],
                },
            },
        },
    }

    created = apps_api.create_namespaced_deployment(
        namespace=namespace, body=body, _request_timeout=10
    )

    service_created = False
    if data.create_service:
        svc_port = data.service_port or data.port
        svc_body = {
            "apiVersion": "v1",
            "kind": "Service",
            "metadata": {
                "name": data.name,
                "namespace": namespace,
                "labels": labels,
            },
            "spec": {
                "type": "ClusterIP",
                "selector": {"app": data.name},
                "ports": [
                    {
                        "name": "http",
                        "port": svc_port,
                        "targetPort": data.port,
                        "protocol": "TCP",
                    }
                ],
            },
        }
        try:
            core_api.create_namespaced_service(
                namespace=namespace, body=svc_body, _request_timeout=10
            )
            service_created = True
        except ApiException as exc:
            if exc.status != 409:
                raise

    return {
        "message": "Application created",
        "deployment": created.metadata.name,
        "namespace": namespace,
        "service_created": service_created,
        "application": serialize_deployment(created),
    }


def update_application(name: str, data: Any) -> dict[str, Any]:
    namespace = settings.k8s_namespace
    current = get_deployment(name)
    changes_replicas = (
        data.replicas is not None
        and data.replicas != current["replicas"]["desired"]
    )
    assert_deployment_mutable(
        name=name,
        gitops=current.get("gitops"),
        hpa=current.get("hpa"),
        changes_replicas=changes_replicas,
    )

    apps_api = get_apps_api()
    existing = apps_api.read_namespaced_deployment(
        name=name, namespace=namespace, _request_timeout=10
    )
    containers = existing.spec.template.spec.containers
    if not containers:
        raise HTTPException(
            status_code=400, detail="Deployment has no containers to update"
        )

    primary = containers[0]
    container_patch: dict[str, Any] = {"name": primary.name}
    if data.image is not None:
        container_patch["image"] = data.image
    if data.port is not None:
        container_patch["ports"] = [{"containerPort": data.port}]
    if data.cpu_request is not None:
        container_patch["resources"] = validate_resources(
            data.cpu_request,
            data.memory_request,
            data.cpu_limit,
            data.memory_limit,
        )
    if data.env is not None:
        container_patch["env"] = validate_non_sensitive_env(
            [item.model_dump() for item in data.env]
        )
    if data.run_as_non_root is not None:
        container_patch["securityContext"] = {
            "allowPrivilegeEscalation": False,
            "runAsNonRoot": data.run_as_non_root,
            "capabilities": {"drop": ["ALL"]},
        }

    spec_patch: dict[str, Any] = {
        "template": {
            "spec": {
                "containers": [container_patch],
            }
        }
    }
    if data.replicas is not None:
        spec_patch["replicas"] = data.replicas
    if data.run_as_non_root is not None:
        spec_patch["template"]["spec"]["securityContext"] = {
            "runAsNonRoot": data.run_as_non_root
        }

    updated = apps_api.patch_namespaced_deployment(
        name=name,
        namespace=namespace,
        body={"spec": spec_patch},
        _request_timeout=10,
    )
    return {
        "message": "Application updated",
        "deployment": name,
        "namespace": namespace,
        "application": serialize_deployment(updated),
    }


def restart_application(name: str) -> dict[str, Any]:
    namespace = settings.k8s_namespace
    _assert_direct_mutation_allowed(name, changes_replicas=False)
    apps_api = get_apps_api()
    restarted_at = datetime.now(timezone.utc).isoformat()
    updated = apps_api.patch_namespaced_deployment(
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
    return {
        "message": "Rolling restart triggered",
        "deployment": name,
        "namespace": namespace,
        "restarted_at": restarted_at,
        "application": serialize_deployment(updated),
    }


def _get_owned_replicasets(
    apps_api: Any, deployment: Any, namespace: str
) -> list[Any]:
    dep_uid = deployment.metadata.uid
    rs_list = apps_api.list_namespaced_replica_set(
        namespace=namespace, _request_timeout=10
    ).items
    owned = []
    for rs in rs_list or []:
        refs = rs.metadata.owner_references or []
        if any(ref.uid == dep_uid for ref in refs):
            owned.append(rs)
    owned.sort(
        key=lambda r: int(
            (r.metadata.annotations or {}).get("deployment.kubernetes.io/revision", "0")
        ),
        reverse=True,
    )
    return owned


def list_deployment_revisions(name: str) -> dict[str, Any]:
    namespace = settings.k8s_namespace
    apps_api = get_apps_api()
    deployment = apps_api.read_namespaced_deployment(
        name=name, namespace=namespace, _request_timeout=10
    )
    current_rev = (deployment.metadata.annotations or {}).get(
        "deployment.kubernetes.io/revision"
    )
    owned = _get_owned_replicasets(apps_api, deployment, namespace)
    revisions = []
    for rs in owned:
        ann = rs.metadata.annotations or {}
        rev_str = ann.get("deployment.kubernetes.io/revision", "0")
        rev_num = int(rev_str) if rev_str.isdigit() else 0
        revisions.append(
            {
                "revision": rev_num,
                "replicaset": rs.metadata.name,
                "images": [c.image for c in rs.spec.template.spec.containers],
                "replicas": rs.spec.replicas or 0,
                "ready_replicas": rs.status.ready_replicas or 0 if rs.status else 0,
                "current": str(rev_num) == str(current_rev),
                "change_cause": ann.get("kubernetes.io/change-cause"),
                "created_at": rs.metadata.creation_timestamp,
            }
        )
    return {
        "deployment": name,
        "namespace": namespace,
        "current_revision": int(current_rev) if current_rev and current_rev.isdigit() else None,
        "revisions": revisions,
    }


def rollback_application(name: str, revision: int | None = None) -> dict[str, Any]:
    namespace = settings.k8s_namespace
    _assert_direct_mutation_allowed(name, changes_replicas=False)
    apps_api = get_apps_api()
    deployment = apps_api.read_namespaced_deployment(
        name=name, namespace=namespace, _request_timeout=10
    )
    current_rev_str = (deployment.metadata.annotations or {}).get(
        "deployment.kubernetes.io/revision", "0"
    )
    current_rev = int(current_rev_str) if current_rev_str.isdigit() else 0
    owned = _get_owned_replicasets(apps_api, deployment, namespace)

    target_rs = None
    target_rev = revision
    if target_rev is None:
        for rs in owned:
            rev_s = (rs.metadata.annotations or {}).get(
                "deployment.kubernetes.io/revision", "0"
            )
            rev_i = int(rev_s) if rev_s.isdigit() else 0
            if rev_i < current_rev:
                target_rs = rs
                target_rev = rev_i
                break
    else:
        for rs in owned:
            rev_s = (rs.metadata.annotations or {}).get(
                "deployment.kubernetes.io/revision", "0"
            )
            if rev_s.isdigit() and int(rev_s) == target_rev:
                target_rs = rs
                break

    if not target_rs:
        raise HTTPException(
            status_code=404,
            detail="No prior deployment revision available to roll back to",
        )

    api_client = apps_api.api_client
    template_dict = api_client.sanitize_for_serialization(target_rs.spec.template)
    labels = dict(template_dict.get("metadata", {}).get("labels") or {})
    labels.pop("pod-template-hash", None)
    if "metadata" in template_dict:
        template_dict["metadata"]["labels"] = labels

    updated = apps_api.patch_namespaced_deployment(
        name=name,
        namespace=namespace,
        body={"spec": {"template": template_dict}},
        _request_timeout=10,
    )
    return {
        "message": f"Rolled back to revision {target_rev}",
        "deployment": name,
        "namespace": namespace,
        "target_revision": target_rev,
        "application": serialize_deployment(updated),
    }


def delete_application(
    name: str, confirm: bool, delete_service: bool = True
) -> dict[str, Any]:
    if not confirm:
        raise HTTPException(
            status_code=400,
            detail="Explicit confirmation (confirm=true) is required to delete an application",
        )
    namespace = settings.k8s_namespace
    _assert_direct_mutation_allowed(name, changes_replicas=False)
    apps_api = get_apps_api()
    core_api = get_core_api()

    apps_api.delete_namespaced_deployment(
        name=name, namespace=namespace, _request_timeout=10
    )
    service_deleted = False
    if delete_service:
        try:
            core_api.delete_namespaced_service(
                name=name, namespace=namespace, _request_timeout=10
            )
            service_deleted = True
        except ApiException as exc:
            if exc.status != 404:
                raise

    return {
        "message": "Application deleted",
        "deployment": name,
        "namespace": namespace,
        "service_deleted": service_deleted,
    }


def build_diagnostics_summary(
    dep: dict[str, Any],
    pods: list[dict[str, Any]],
    events: list[dict[str, Any]],
) -> dict[str, Any]:
    name = dep["name"]
    related_pods = [p for p in pods if p.get("name", "").startswith(f"{name}-")]
    related_events = [
        e
        for e in events
        if (e.get("resource") or {}).get("name") == name
        or (e.get("resource") or {}).get("name", "").startswith(f"{name}-")
    ]
    findings: list[dict[str, str]] = []

    if dep["status"] == "Degraded":
        findings.append(
            {
                "severity": "error",
                "title": "Deployment Degraded",
                "detail": "Deployment progress deadline or readiness condition reported failure.",
            }
        )
    elif dep["status"] == "Progressing":
        findings.append(
            {
                "severity": "warning",
                "title": "Rollout In Progress",
                "detail": (
                    f"{dep['replicas']['ready']}/{dep['replicas']['desired']} replicas ready."
                ),
            }
        )

    for pod in related_pods:
        if pod.get("restart_count", 0) > 2:
            findings.append(
                {
                    "severity": "warning",
                    "title": f"High Pod Restarts ({pod['name']})",
                    "detail": f"Pod restarted {pod['restart_count']} times.",
                }
            )
        for c in pod.get("containers", []):
            if c.get("reason") in {"CrashLoopBackOff", "ImagePullBackOff", "ErrImagePull", "OOMKilled"}:
                findings.append(
                    {
                        "severity": "error",
                        "title": f"Container Issue ({c['name']})",
                        "detail": f"Pod {pod['name']} reported {c['reason']}.",
                    }
                )

    for evt in related_events:
        if evt.get("type") == "Warning":
            findings.append(
                {
                    "severity": "warning",
                    "title": f"K8s Warning: {evt.get('reason')}",
                    "detail": evt.get("message", ""),
                }
            )

    if not findings:
        findings.append(
            {
                "severity": "ok",
                "title": "Healthy Rollout",
                "detail": "All pods and deployment conditions look healthy with zero recent warnings.",
            }
        )

    return {
        "deployment": name,
        "status": dep["status"],
        "pod_count": len(related_pods),
        "ready_pods": sum(1 for p in related_pods if p.get("ready")),
        "warning_events": sum(1 for e in related_events if e.get("type") == "Warning"),
        "gitops": dep.get("gitops"),
        "hpa": dep.get("hpa"),
        "findings": findings[:20],
    }


def get_deployment_diagnostics(name: str) -> dict[str, Any]:
    from app.services.event_service import list_events
    from app.services.pod_service import list_pods

    dep = get_deployment(name)
    pods = list_pods()["pods"]
    events = list_events()["events"]
    return build_diagnostics_summary(dep, pods, events)

from typing import Any

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.cluster import Cluster
from app.models.user import User
from app.services.agent_service import (
    compute_effective_status,
    enqueue_operation_job,
    get_accessible_cluster,
    get_cluster_snapshot_payload,
)
from app.services.cluster_service import list_nodes
from app.services.deployment_service import (
    get_deployment,
    list_deployments,
    scale_deployment,
)
from app.services.event_service import list_events
from app.services.network_service import list_services
from app.services.pod_service import get_pod, get_pod_logs, list_pods


def resolve_cluster_mode(
    db: Session, cluster_id: int | None, user: User
) -> Cluster | None:
    if cluster_id is None:
        return None
    cluster = get_accessible_cluster(db, cluster_id, user)
    if cluster.mode == "direct":
        return None
    return cluster


def provide_nodes(db: Session, cluster_id: int | None, user: User) -> dict[str, Any]:
    cluster = resolve_cluster_mode(db, cluster_id, user)
    if cluster is None:
        return list_nodes()
    snap = get_cluster_snapshot_payload(db, cluster)
    nodes = snap["nodes"]
    return {
        "total": len(nodes),
        "ready": sum(1 for n in nodes if n.get("status") == "Ready"),
        "nodes": nodes,
        "stale": snap["is_stale"],
        "cluster_status": snap["cluster_status"],
        "collected_at": snap["collected_at"],
    }


def provide_deployments(
    db: Session, cluster_id: int | None, user: User
) -> dict[str, Any]:
    cluster = resolve_cluster_mode(db, cluster_id, user)
    if cluster is None:
        return list_deployments()
    snap = get_cluster_snapshot_payload(db, cluster)
    deployments = snap["deployments"]
    return {
        "total": len(deployments),
        "deployments": deployments,
        "stale": snap["is_stale"],
        "cluster_status": snap["cluster_status"],
        "collected_at": snap["collected_at"],
    }


def provide_deployment(
    db: Session, name: str, cluster_id: int | None, user: User
) -> dict[str, Any]:
    cluster = resolve_cluster_mode(db, cluster_id, user)
    if cluster is None:
        return get_deployment(name)
    snap = get_cluster_snapshot_payload(db, cluster)
    for dep in snap["deployments"]:
        if dep.get("name") == name:
            return {
                **dep,
                "stale": snap["is_stale"],
                "cluster_status": snap["cluster_status"],
                "collected_at": snap["collected_at"],
            }
    raise HTTPException(status_code=404, detail="Kubernetes resource not found")


def provide_scale_deployment(
    db: Session,
    name: str,
    replicas: int,
    cluster_id: int | None,
    user: User,
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    cluster = resolve_cluster_mode(db, cluster_id, user)
    if cluster is None:
        return scale_deployment(name=name, replicas=replicas)

    effective_status, _ = compute_effective_status(cluster)
    if effective_status == "revoked":
        raise HTTPException(status_code=400, detail="Cluster agent is revoked")

    job = enqueue_operation_job(
        db=db,
        cluster=cluster,
        created_by_id=user.id,
        operation_type="SCALE_DEPLOYMENT",
        payload={"name": name, "replicas": replicas, "namespace": cluster.namespace},
        idempotency_key=idempotency_key,
    )
    return {
        "message": "Scaling operation queued for cluster agent",
        "deployment": name,
        "namespace": cluster.namespace,
        "desired_replicas": replicas,
        "job_id": job.id,
        "job_status": job.status,
    }


def provide_pods(
    db: Session,
    label_selector: str | None,
    cluster_id: int | None,
    user: User,
) -> dict[str, Any]:
    cluster = resolve_cluster_mode(db, cluster_id, user)
    if cluster is None:
        return list_pods(label_selector)
    snap = get_cluster_snapshot_payload(db, cluster)
    pods = snap["pods"]
    if label_selector and "=" in label_selector:
        key, val = label_selector.split("=", 1)
        pods = [p for p in pods if (p.get("labels") or {}).get(key) == val]
    return {
        "total": len(pods),
        "pods": pods,
        "stale": snap["is_stale"],
        "cluster_status": snap["cluster_status"],
        "collected_at": snap["collected_at"],
    }


def provide_pod(
    db: Session, name: str, cluster_id: int | None, user: User
) -> dict[str, Any]:
    cluster = resolve_cluster_mode(db, cluster_id, user)
    if cluster is None:
        return get_pod(name)
    snap = get_cluster_snapshot_payload(db, cluster)
    for pod in snap["pods"]:
        if pod.get("name") == name:
            return {
                **pod,
                "stale": snap["is_stale"],
                "cluster_status": snap["cluster_status"],
                "collected_at": snap["collected_at"],
            }
    raise HTTPException(status_code=404, detail="Kubernetes resource not found")


def provide_pod_logs(
    db: Session,
    name: str,
    tail_lines: int,
    container: str | None,
    previous: bool,
    cluster_id: int | None,
    user: User,
) -> dict[str, Any]:
    cluster = resolve_cluster_mode(db, cluster_id, user)
    if cluster is None:
        return get_pod_logs(
            name=name,
            tail_lines=tail_lines,
            container=container,
            previous=previous,
        )
    job = enqueue_operation_job(
        db=db,
        cluster=cluster,
        created_by_id=user.id,
        operation_type="GET_POD_LOGS",
        payload={
            "name": name,
            "tail_lines": tail_lines,
            "container": container,
            "previous": previous,
            "namespace": cluster.namespace,
        },
        ttl_seconds=90,
    )
    return {
        "pod": name,
        "namespace": cluster.namespace,
        "container": container,
        "previous": previous,
        "logs": "",
        "job_id": job.id,
        "job_status": job.status,
    }


def provide_events(
    db: Session, cluster_id: int | None, user: User
) -> dict[str, Any]:
    cluster = resolve_cluster_mode(db, cluster_id, user)
    if cluster is None:
        return list_events()
    snap = get_cluster_snapshot_payload(db, cluster)
    events = snap["events"]
    return {
        "total": len(events),
        "events": events,
        "stale": snap["is_stale"],
        "cluster_status": snap["cluster_status"],
        "collected_at": snap["collected_at"],
    }


def provide_services(
    db: Session, cluster_id: int | None, user: User
) -> dict[str, Any]:
    cluster = resolve_cluster_mode(db, cluster_id, user)
    if cluster is None:
        return list_services()
    snap = get_cluster_snapshot_payload(db, cluster)
    services = snap["services"]
    return {
        "total": len(services),
        "services": services,
        "stale": snap["is_stale"],
        "cluster_status": snap["cluster_status"],
        "collected_at": snap["collected_at"],
    }

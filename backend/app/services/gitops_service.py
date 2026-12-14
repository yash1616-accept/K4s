from typing import Any

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.kubernetes import get_custom_objects_api
from app.models.user import User
from app.services.agent_service import (
    compute_effective_status,
    enqueue_operation_job,
    get_cluster_snapshot_payload,
)
from app.services.provider_service import resolve_cluster_mode


def serialize_argocd_application(raw: dict[str, Any]) -> dict[str, Any]:
    meta = raw.get("metadata") or {}
    spec = raw.get("spec") or {}
    status = raw.get("status") or {}
    source = spec.get("source") or {}
    dest = spec.get("destination") or {}
    sync_info = status.get("sync") or {}
    health_info = status.get("health") or {}

    resources = status.get("resources") or []
    drift_resources = [
        {
            "kind": r.get("kind"),
            "name": r.get("name"),
            "namespace": r.get("namespace"),
            "status": r.get("status"),
            "health": (r.get("health") or {}).get("status"),
        }
        for r in resources
        if r.get("status") and r.get("status") != "Synced"
    ]

    history_entries = [
        {
            "id": h.get("id"),
            "revision": h.get("revision"),
            "deployed_at": h.get("deployedAt"),
        }
        for h in reversed(status.get("history") or [])
    ][:10]

    return {
        "name": meta.get("name", ""),
        "namespace": meta.get("namespace", settings.argocd_namespace),
        "project": spec.get("project", "default"),
        "repo_url": source.get("repoURL", ""),
        "target_revision": source.get("targetRevision", "HEAD"),
        "path": source.get("path", ""),
        "dest_namespace": dest.get("namespace", ""),
        "sync_status": sync_info.get("status", "Unknown"),
        "health_status": health_info.get("status", "Unknown"),
        "revision": sync_info.get("revision"),
        "reconciled_at": status.get("reconciledAt"),
        "drift_count": len(drift_resources),
        "drift_resources": drift_resources,
        "history": history_entries,
    }


def _list_direct_argocd_applications() -> tuple[bool, list[dict[str, Any]]]:
    if not settings.argocd_enabled:
        return False, []
    try:
        custom_api = get_custom_objects_api()
        resp = custom_api.list_namespaced_custom_object(
            group="argoproj.io",
            version="v1alpha1",
            namespace=settings.argocd_namespace,
            plural="applications",
            _request_timeout=5,
        )
        apps = [
            serialize_argocd_application(item) for item in resp.get("items", [])
        ]
        return True, apps
    except Exception:
        return False, []


def list_gitops_applications(
    db: Session, cluster_id: int | None, user: User
) -> dict[str, Any]:
    cluster = resolve_cluster_mode(db, cluster_id, user)
    if cluster is None:
        installed, apps = _list_direct_argocd_applications()
        return {
            "enabled": settings.argocd_enabled,
            "installed": installed,
            "namespace": settings.argocd_namespace,
            "total": len(apps),
            "applications": apps,
            "stale": False,
        }

    snap = get_cluster_snapshot_payload(db, cluster)
    mon = (snap.get("summary") or {}).get("monitoring") or {}
    installed = bool(mon.get("argocd_installed", False))
    apps = mon.get("argocd_applications", [])
    return {
        "enabled": True,
        "installed": installed,
        "namespace": settings.argocd_namespace,
        "total": len(apps),
        "applications": apps,
        "stale": snap["is_stale"],
        "cluster_status": snap["cluster_status"],
        "collected_at": snap["collected_at"],
    }


def sync_gitops_application(
    db: Session,
    name: str,
    cluster_id: int | None,
    user: User,
    revision: str | None = None,
) -> dict[str, Any]:
    cluster = resolve_cluster_mode(db, cluster_id, user)
    if cluster is None:
        if not settings.argocd_enabled:
            raise HTTPException(
                status_code=400, detail="Argo CD integration is disabled"
            )
        custom_api = get_custom_objects_api()
        sync_spec: dict[str, Any] = {"prune": False}
        if revision:
            sync_spec["revision"] = revision
        custom_api.patch_namespaced_custom_object(
            group="argoproj.io",
            version="v1alpha1",
            namespace=settings.argocd_namespace,
            plural="applications",
            name=name,
            body={
                "operation": {
                    "initiatedBy": {"username": user.username},
                    "sync": sync_spec,
                }
            },
            _request_timeout=8,
        )
        return {
            "message": "Argo CD synchronization initiated",
            "application": name,
            "revision": revision,
        }

    effective_status, _ = compute_effective_status(cluster)
    if effective_status == "revoked":
        raise HTTPException(status_code=400, detail="Cluster agent is revoked")
    job = enqueue_operation_job(
        db=db,
        cluster=cluster,
        created_by_id=user.id,
        operation_type="ARGOCD_SYNC",
        payload={
            "name": name,
            "argocd_namespace": settings.argocd_namespace,
            "revision": revision,
            "username": user.username,
        },
    )
    return {
        "message": "Argo CD sync queued for cluster agent",
        "application": name,
        "revision": revision,
        "job_id": job.id,
        "job_status": job.status,
    }


def rollback_gitops_application(
    db: Session,
    name: str,
    revision: str,
    cluster_id: int | None,
    user: User,
) -> dict[str, Any]:
    if not revision.strip():
        raise HTTPException(
            status_code=400, detail="A target Git revision is required for rollback"
        )
    cluster = resolve_cluster_mode(db, cluster_id, user)
    if cluster is None:
        if not settings.argocd_enabled:
            raise HTTPException(
                status_code=400, detail="Argo CD integration is disabled"
            )
        custom_api = get_custom_objects_api()
        custom_api.patch_namespaced_custom_object(
            group="argoproj.io",
            version="v1alpha1",
            namespace=settings.argocd_namespace,
            plural="applications",
            name=name,
            body={
                "operation": {
                    "initiatedBy": {"username": user.username},
                    "sync": {"revision": revision.strip(), "prune": False},
                }
            },
            _request_timeout=8,
        )
        return {
            "message": "Argo CD Git rollback initiated",
            "application": name,
            "revision": revision.strip(),
        }

    job = enqueue_operation_job(
        db=db,
        cluster=cluster,
        created_by_id=user.id,
        operation_type="ARGOCD_ROLLBACK",
        payload={
            "name": name,
            "argocd_namespace": settings.argocd_namespace,
            "revision": revision.strip(),
            "username": user.username,
        },
    )
    return {
        "message": "Argo CD Git rollback queued for cluster agent",
        "application": name,
        "revision": revision.strip(),
        "job_id": job.id,
        "job_status": job.status,
    }

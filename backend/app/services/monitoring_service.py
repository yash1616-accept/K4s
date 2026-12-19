from datetime import datetime, timezone
import re
from typing import Any

import httpx
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.agent_auth import ensure_utc
from app.core.config import settings
from app.core.kubernetes import (
    get_autoscaling_api,
    get_core_api,
    get_custom_objects_api,
)
from app.models.cluster import MonitoringSample
from app.models.user import User
from app.services.agent_service import get_cluster_snapshot_payload
from app.services.cluster_service import list_nodes
from app.services.deployment_service import list_deployments
from app.services.metrics_service import metrics_store
from app.services.pod_service import list_pods
from app.services.provider_service import resolve_cluster_mode


def parse_k8s_cpu_cores(raw: str | None) -> float:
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


def parse_k8s_memory_bytes(raw: str | None) -> int:
    if not raw:
        return 0
    text = str(raw).strip()
    units = {
        "Ki": 1024,
        "Mi": 1024**2,
        "Gi": 1024**3,
        "Ti": 1024**4,
        "K": 1000,
        "M": 1000**2,
        "G": 1000**3,
    }
    for suffix, mult in units.items():
        if text.endswith(suffix):
            return int(float(text[: -len(suffix)]) * mult)
    if text.isdigit():
        return int(text)
    return 0


def _collect_direct_metrics_server(
    namespace: str, nodes: list[dict[str, Any]]
) -> tuple[bool, list[dict[str, Any]], list[dict[str, Any]]]:
    node_cap = {
        n["name"]: {
            "cpu": parse_k8s_cpu_cores(n.get("cpu")),
            "memory": parse_k8s_memory_bytes(n.get("memory")),
        }
        for n in nodes
    }
    try:
        custom_api = get_custom_objects_api()
        node_metrics_resp = custom_api.list_cluster_custom_object(
            group="metrics.k8s.io",
            version="v1beta1",
            plural="nodes",
            _request_timeout=4,
        )
        pod_metrics_resp = custom_api.list_namespaced_custom_object(
            group="metrics.k8s.io",
            version="v1beta1",
            namespace=namespace,
            plural="pods",
            _request_timeout=4,
        )
    except Exception:
        return False, [], []

    node_metrics: list[dict[str, Any]] = []
    for item in node_metrics_resp.get("items", []):
        name = item.get("metadata", {}).get("name", "")
        usage = item.get("usage", {})
        cpu_used = parse_k8s_cpu_cores(usage.get("cpu"))
        mem_used = parse_k8s_memory_bytes(usage.get("memory"))
        cap = node_cap.get(name, {"cpu": 0.0, "memory": 0})
        cpu_pct = round((cpu_used / cap["cpu"]) * 100.0, 1) if cap["cpu"] > 0 else None
        mem_pct = (
            round((mem_used / cap["memory"]) * 100.0, 1) if cap["memory"] > 0 else None
        )
        node_metrics.append(
            {
                "name": name,
                "cpu_millicores": round(cpu_used * 1000.0, 1),
                "memory_mib": round(mem_used / (1024**2), 1),
                "cpu_pct": cpu_pct,
                "memory_pct": mem_pct,
            }
        )

    pod_metrics: list[dict[str, Any]] = []
    for item in pod_metrics_resp.get("items", []):
        name = item.get("metadata", {}).get("name", "")
        containers = item.get("containers", [])
        cpu_used = sum(
            parse_k8s_cpu_cores(c.get("usage", {}).get("cpu")) for c in containers
        )
        mem_used = sum(
            parse_k8s_memory_bytes(c.get("usage", {}).get("memory")) for c in containers
        )
        pod_metrics.append(
            {
                "name": name,
                "cpu_millicores": round(cpu_used * 1000.0, 1),
                "memory_mib": round(mem_used / (1024**2), 1),
            }
        )

    return True, node_metrics, pod_metrics


def _collect_direct_hpas(namespace: str) -> list[dict[str, Any]]:
    try:
        api = get_autoscaling_api()
        items = api.list_namespaced_horizontal_pod_autoscaler(
            namespace=namespace, _request_timeout=4
        ).items
    except Exception:
        return []

    hpas: list[dict[str, Any]] = []
    for hpa in items or []:
        target_cpu = None
        for metric in (hpa.spec.metrics or []) if hpa.spec else []:
            if metric.type == "Resource" and metric.resource and metric.resource.name == "cpu":
                target_cpu = (
                    metric.resource.target.average_utilization
                    if metric.resource.target
                    else None
                )
        current_cpu = None
        for metric in (hpa.status.current_metrics or []) if hpa.status else []:
            if metric.type == "Resource" and metric.resource and metric.resource.name == "cpu":
                current_cpu = (
                    metric.resource.current.average_utilization
                    if metric.resource.current
                    else None
                )
        ref = hpa.spec.scale_target_ref if hpa.spec else None
        hpas.append(
            {
                "name": hpa.metadata.name,
                "target_kind": ref.kind if ref else "Deployment",
                "target_name": ref.name if ref else "",
                "min_replicas": hpa.spec.min_replicas if hpa.spec else 1,
                "max_replicas": hpa.spec.max_replicas if hpa.spec else 1,
                "current_replicas": hpa.status.current_replicas if hpa.status else 0,
                "desired_replicas": hpa.status.desired_replicas if hpa.status else 0,
                "target_cpu_pct": target_cpu,
                "current_cpu_pct": current_cpu,
            }
        )
    return hpas


def _collect_direct_quota(namespace: str) -> dict[str, Any] | None:
    try:
        core_api = get_core_api()
        quotas = core_api.list_namespaced_resource_quota(
            namespace=namespace, _request_timeout=4
        ).items
    except Exception:
        return None
    if not quotas:
        return None
    q = quotas[0]
    return {
        "name": q.metadata.name,
        "hard": dict((q.status.hard or {}) if q.status else {}),
        "used": dict((q.status.used or {}) if q.status else {}),
    }


from urllib.parse import urlparse


def _probe_prometheus() -> dict[str, Any]:
    if not settings.prometheus_url:
        return {"configured": False, "reachable": False, "targets_up": None}
    parsed = urlparse(settings.prometheus_url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return {"configured": True, "reachable": False, "targets_up": None}
    try:
        url = f"{settings.prometheus_url.rstrip('/')}/api/v1/query"
        resp = httpx.get(
            url,
            params={"query": "sum(up)"},
            timeout=2.5,
            follow_redirects=False,
        )
        resp.raise_for_status()
        payload = resp.json()
        result = payload.get("data", {}).get("result", [])
        targets_up = int(float(result[0]["value"][1])) if result else 0
        return {"configured": True, "reachable": True, "targets_up": targets_up}
    except Exception:
        return {"configured": True, "reachable": False, "targets_up": None}


def _record_bounded_sample(
    db: Session,
    cluster_id: int | None,
    cpu_pct: float | None,
    memory_pct: float | None,
    health: dict[str, Any],
    api_metrics: dict[str, Any],
) -> None:
    now = datetime.now(timezone.utc)
    latest = db.scalar(
        select(MonitoringSample)
        .where(
            MonitoringSample.cluster_id.is_(None)
            if cluster_id is None
            else MonitoringSample.cluster_id == cluster_id
        )
        .order_by(desc(MonitoringSample.collected_at))
        .limit(1)
    )
    if latest:
        last_ts = ensure_utc(latest.collected_at)
        if last_ts and (now - last_ts).total_seconds() < 15:
            return

    sample = MonitoringSample(
        cluster_id=cluster_id,
        cpu_utilization_pct=cpu_pct,
        memory_utilization_pct=memory_pct,
        nodes_ready=health["nodes_ready"],
        nodes_total=health["nodes_total"],
        pods_running=health["pods_running"],
        pods_total=health["pods_total"],
        restarts_total=health["restarts_total"],
        api_error_rate_pct=api_metrics["error_rate_pct"],
        api_avg_latency_ms=api_metrics["avg_latency_ms"],
        collected_at=now,
    )
    db.add(sample)
    db.commit()

    limit = max(10, settings.monitoring_history_limit)
    rows = list(
        db.scalars(
            select(MonitoringSample)
            .where(
                MonitoringSample.cluster_id.is_(None)
                if cluster_id is None
                else MonitoringSample.cluster_id == cluster_id
            )
            .order_by(desc(MonitoringSample.collected_at))
        ).all()
    )
    if len(rows) > limit:
        for extra in rows[limit:]:
            db.delete(extra)
        db.commit()


def _load_history(db: Session, cluster_id: int | None) -> list[dict[str, Any]]:
    rows = list(
        db.scalars(
            select(MonitoringSample)
            .where(
                MonitoringSample.cluster_id.is_(None)
                if cluster_id is None
                else MonitoringSample.cluster_id == cluster_id
            )
            .order_by(desc(MonitoringSample.collected_at))
            .limit(30)
        ).all()
    )
    rows.reverse()
    return [
        {
            "cpu_utilization_pct": r.cpu_utilization_pct,
            "memory_utilization_pct": r.memory_utilization_pct,
            "nodes_ready": r.nodes_ready,
            "pods_running": r.pods_running,
            "restarts_total": r.restarts_total,
            "api_error_rate_pct": r.api_error_rate_pct,
            "api_avg_latency_ms": r.api_avg_latency_ms,
            "collected_at": r.collected_at,
        }
        for r in rows
    ]


def get_monitoring_summary(
    db: Session, cluster_id: int | None, user: User, record_sample: bool = True
) -> dict[str, Any]:
    cluster = resolve_cluster_mode(db, cluster_id, user)
    api_metrics = metrics_store.summary()

    if cluster is None:
        nodes_data = list_nodes()
        deployments_data = list_deployments()
        pods_data = list_pods()

        nodes = nodes_data["nodes"]
        deployments = deployments_data["deployments"]
        pods = pods_data["pods"]
        ms_ok, node_metrics, pod_metrics = _collect_direct_metrics_server(
            settings.k8s_namespace, nodes
        )
        hpas = _collect_direct_hpas(settings.k8s_namespace)
        quota = _collect_direct_quota(settings.k8s_namespace)
        stale = False
        collected_at = datetime.now(timezone.utc)
        target_cluster_id = None
    else:
        snap = get_cluster_snapshot_payload(db, cluster)
        nodes = snap["nodes"]
        deployments = snap["deployments"]
        pods = snap["pods"]
        mon = (snap.get("summary") or {}).get("monitoring") or {}
        ms_ok = bool(mon.get("metrics_server_available", False))
        node_metrics = mon.get("node_metrics", [])
        pod_metrics = mon.get("pod_metrics", [])
        hpas = mon.get("hpas", [])
        quota = mon.get("quota")
        stale = snap["is_stale"]
        collected_at = snap["collected_at"]
        target_cluster_id = cluster.id

    restarts_total = sum(int(p.get("restart_count", 0)) for p in pods)
    replicas_desired = sum(int((d.get("replicas") or {}).get("desired", 0)) for d in deployments)
    replicas_ready = sum(int((d.get("replicas") or {}).get("ready", 0)) for d in deployments)

    health = {
        "nodes_ready": sum(1 for n in nodes if n.get("status") == "Ready"),
        "nodes_total": len(nodes),
        "pods_running": sum(1 for p in pods if p.get("status") == "Running"),
        "pods_total": len(pods),
        "deployments_healthy": sum(1 for d in deployments if d.get("status") == "Healthy"),
        "deployments_total": len(deployments),
        "replicas_desired": replicas_desired,
        "replicas_ready": replicas_ready,
        "restarts_total": restarts_total,
    }

    cpu_pct_vals = [m["cpu_pct"] for m in node_metrics if m.get("cpu_pct") is not None]
    mem_pct_vals = [m["memory_pct"] for m in node_metrics if m.get("memory_pct") is not None]
    avg_cpu_pct = round(sum(cpu_pct_vals) / len(cpu_pct_vals), 1) if cpu_pct_vals else None
    avg_mem_pct = round(sum(mem_pct_vals) / len(mem_pct_vals), 1) if mem_pct_vals else None

    if record_sample:
        _record_bounded_sample(
            db, target_cluster_id, avg_cpu_pct, avg_mem_pct, health, api_metrics
        )

    return {
        "cluster_id": target_cluster_id,
        "stale": stale,
        "collected_at": collected_at,
        "metrics_server_available": ms_ok,
        "cpu_utilization_pct": avg_cpu_pct,
        "memory_utilization_pct": avg_mem_pct,
        "node_metrics": node_metrics,
        "pod_metrics": pod_metrics,
        "health": health,
        "hpas": hpas,
        "quota": quota,
        "api_metrics": api_metrics,
        "prometheus": _probe_prometheus(),
        "grafana_url": settings.grafana_url,
        "history": _load_history(db, target_cluster_id),
    }

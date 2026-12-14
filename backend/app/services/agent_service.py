from datetime import datetime, timedelta, timezone
import json
import secrets
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.agent_auth import ensure_utc, hash_token
from app.core.config import settings
from app.models.cluster import (
    AgentCredential,
    Cluster,
    ClusterEnrollmentToken,
    ClusterSnapshot,
    OperationJob,
)
from app.models.user import User
from app.schemas.cluster import (
    AgentEnrollRequest,
    AgentHeartbeatRequest,
    AgentJobResultRequest,
    AgentSnapshotRequest,
    ClusterCreate,
)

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
DESTRUCTIVE_OPERATIONS: frozenset[str] = frozenset({"DELETE_APPLICATION"})


def compute_effective_status(cluster: Cluster, now: datetime | None = None) -> tuple[str, bool]:
    """Return (effective_status, is_stale) for direct or agent-backed clusters."""
    if cluster.mode == "direct":
        return "online", False
    if cluster.status in ("pending", "revoked"):
        return cluster.status, cluster.status != "online"

    now = now or datetime.now(timezone.utc)
    heartbeat = ensure_utc(cluster.last_heartbeat_at)
    if heartbeat is None:
        return "offline", True

    age = (now - heartbeat).total_seconds()
    if age > settings.agent_offline_seconds:
        return "offline", True
    return "online", False


def serialize_cluster(cluster: Cluster) -> dict[str, Any]:
    effective_status, is_stale = compute_effective_status(cluster)
    return {
        "id": cluster.id,
        "uid": cluster.uid,
        "name": cluster.name,
        "namespace": cluster.namespace,
        "mode": cluster.mode,
        "status": cluster.status,
        "effective_status": effective_status,
        "is_stale": is_stale,
        "description": cluster.description,
        "agent_version": cluster.agent_version,
        "kubernetes_version": cluster.kubernetes_version,
        "last_heartbeat_at": cluster.last_heartbeat_at,
        "last_snapshot_at": cluster.last_snapshot_at,
        "owner_id": cluster.owner_id,
        "created_at": cluster.created_at,
    }


def user_can_access_cluster(user: User, cluster: Cluster) -> bool:
    if user.role == "admin":
        return True
    return cluster.owner_id is None or cluster.owner_id == user.id


def get_accessible_cluster(db: Session, cluster_id: int, user: User) -> Cluster:
    cluster = db.get(Cluster, cluster_id)
    if not cluster:
        raise HTTPException(status_code=404, detail="Cluster not found")
    if not user_can_access_cluster(user, cluster):
        raise HTTPException(status_code=403, detail="Access denied for this cluster")
    return cluster


def list_clusters_for_user(db: Session, user: User) -> list[dict[str, Any]]:
    clusters = list(db.scalars(select(Cluster).order_by(Cluster.id.asc())).all())
    return [
        serialize_cluster(c)
        for c in clusters
        if user_can_access_cluster(user, c)
    ]


def mint_enrollment_token(
    db: Session, cluster: Cluster, created_by_id: int
) -> tuple[str, datetime]:
    if cluster.status == "revoked":
        raise HTTPException(
            status_code=400,
            detail="Cannot issue enrollment token for a revoked cluster",
        )
    raw_token = f"kde_{secrets.token_urlsafe(32)}"
    expires_at = datetime.now(timezone.utc) + timedelta(
        minutes=settings.enrollment_token_expire_minutes
    )
    record = ClusterEnrollmentToken(
        cluster_id=cluster.id,
        token_hash=hash_token(raw_token),
        expires_at=expires_at,
        created_by_id=created_by_id,
    )
    db.add(record)
    db.commit()
    return raw_token, expires_at


def create_cluster(
    db: Session, data: ClusterCreate, owner: User
) -> tuple[Cluster, str | None, datetime | None]:
    cluster = Cluster(
        name=data.name,
        namespace=data.namespace,
        mode=data.mode,
        status="online" if data.mode == "direct" else "pending",
        description=data.description,
        owner_id=owner.id,
    )
    db.add(cluster)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Cluster with this name already exists",
        )
    db.refresh(cluster)

    if cluster.mode == "agent":
        raw_token, expires_at = mint_enrollment_token(db, cluster, owner.id)
        return cluster, raw_token, expires_at
    return cluster, None, None


def _issue_agent_credential(db: Session, cluster_id: int) -> tuple[str, AgentCredential]:
    now = datetime.now(timezone.utc)
    existing_active = list(
        db.scalars(
            select(AgentCredential).where(
                AgentCredential.cluster_id == cluster_id,
                AgentCredential.is_active.is_(True),
            )
        ).all()
    )
    for old in existing_active:
        old.is_active = False
        old.revoked_at = now

    raw_secret = f"kda_{secrets.token_urlsafe(32)}"
    cred = AgentCredential(
        cluster_id=cluster_id,
        token_prefix=raw_secret[:12],
        token_hash=hash_token(raw_secret),
        is_active=True,
    )
    db.add(cred)
    return raw_secret, cred


def enroll_agent(db: Session, data: AgentEnrollRequest) -> dict[str, Any]:
    token_hash = hash_token(data.enrollment_token)
    token_row = db.scalar(
        select(ClusterEnrollmentToken).where(
            ClusterEnrollmentToken.token_hash == token_hash
        )
    )
    if not token_row:
        raise HTTPException(status_code=401, detail="Invalid enrollment token")

    now = datetime.now(timezone.utc)
    if token_row.used_at is not None:
        raise HTTPException(status_code=401, detail="Enrollment token already used")

    expires_at = ensure_utc(token_row.expires_at)
    if expires_at is not None and expires_at <= now:
        raise HTTPException(status_code=401, detail="Enrollment token has expired")

    cluster = db.get(Cluster, token_row.cluster_id)
    if not cluster or cluster.status == "revoked":
        raise HTTPException(status_code=403, detail="Cluster is revoked or unavailable")

    token_row.used_at = now
    raw_secret, cred = _issue_agent_credential(db, cluster.id)

    cluster.status = "online"
    cluster.agent_version = data.agent_version
    if data.kubernetes_version:
        cluster.kubernetes_version = data.kubernetes_version
    cluster.last_heartbeat_at = now

    db.commit()
    db.refresh(cred)

    return {
        "cluster_id": cluster.id,
        "cluster_uid": cluster.uid,
        "cluster_name": cluster.name,
        "namespace": cluster.namespace,
        "agent_token": raw_secret,
        "token_prefix": cred.token_prefix,
    }


def rotate_agent_credential(db: Session, cluster: Cluster) -> tuple[str, AgentCredential]:
    if cluster.mode != "agent":
        raise HTTPException(
            status_code=400, detail="Only agent-mode clusters use agent credentials"
        )
    if cluster.status == "revoked":
        raise HTTPException(
            status_code=400, detail="Cannot rotate credentials for a revoked cluster"
        )
    raw_secret, cred = _issue_agent_credential(db, cluster.id)
    db.commit()
    db.refresh(cred)
    return raw_secret, cred


def revoke_cluster_agent(db: Session, cluster: Cluster) -> Cluster:
    now = datetime.now(timezone.utc)
    creds = list(
        db.scalars(
            select(AgentCredential).where(
                AgentCredential.cluster_id == cluster.id,
                AgentCredential.is_active.is_(True),
            )
        ).all()
    )
    for cred in creds:
        cred.is_active = False
        cred.revoked_at = now
    cluster.status = "revoked"
    db.commit()
    db.refresh(cluster)
    return cluster


def record_heartbeat(
    db: Session, cluster: Cluster, data: AgentHeartbeatRequest
) -> datetime:
    now = datetime.now(timezone.utc)
    cluster.status = "online"
    cluster.last_heartbeat_at = now
    if data.agent_version:
        cluster.agent_version = data.agent_version
    if data.kubernetes_version:
        cluster.kubernetes_version = data.kubernetes_version
    db.commit()
    return now


def upsert_snapshot(
    db: Session, cluster: Cluster, data: AgentSnapshotRequest
) -> datetime:
    now = datetime.now(timezone.utc)
    snapshot = db.scalar(
        select(ClusterSnapshot).where(ClusterSnapshot.cluster_id == cluster.id)
    )
    if not snapshot:
        snapshot = ClusterSnapshot(cluster_id=cluster.id)
        db.add(snapshot)

    snapshot.nodes_json = json.dumps(data.nodes, default=str)
    snapshot.deployments_json = json.dumps(data.deployments, default=str)
    snapshot.pods_json = json.dumps(data.pods, default=str)
    snapshot.services_json = json.dumps(data.services, default=str)
    snapshot.events_json = json.dumps(data.events, default=str)
    snapshot.summary_json = (
        json.dumps(data.summary, default=str) if data.summary is not None else None
    )
    snapshot.collected_at = now

    cluster.last_snapshot_at = now
    cluster.last_heartbeat_at = now
    cluster.status = "online"
    db.commit()

    # Record a bounded monitoring sample when agent snapshot includes telemetry
    mon = (data.summary or {}).get("monitoring") if data.summary else None
    if isinstance(mon, dict):
        from app.services.metrics_service import metrics_store
        from app.services.monitoring_service import _record_bounded_sample

        node_metrics = mon.get("node_metrics") or []
        cpu_vals = [m["cpu_pct"] for m in node_metrics if m.get("cpu_pct") is not None]
        mem_vals = [
            m["memory_pct"] for m in node_metrics if m.get("memory_pct") is not None
        ]
        avg_cpu = round(sum(cpu_vals) / len(cpu_vals), 1) if cpu_vals else None
        avg_mem = round(sum(mem_vals) / len(mem_vals), 1) if mem_vals else None
        health = {
            "nodes_ready": sum(1 for n in data.nodes if n.get("status") == "Ready"),
            "nodes_total": len(data.nodes),
            "pods_running": sum(1 for p in data.pods if p.get("status") == "Running"),
            "pods_total": len(data.pods),
            "restarts_total": sum(int(p.get("restart_count", 0)) for p in data.pods),
        }
        _record_bounded_sample(
            db, cluster.id, avg_cpu, avg_mem, health, metrics_store.summary()
        )

    return now


def get_cluster_snapshot_payload(db: Session, cluster: Cluster) -> dict[str, Any]:
    snapshot = db.scalar(
        select(ClusterSnapshot).where(ClusterSnapshot.cluster_id == cluster.id)
    )
    effective_status, is_stale = compute_effective_status(cluster)
    if not snapshot:
        return {
            "nodes": [],
            "deployments": [],
            "pods": [],
            "services": [],
            "events": [],
            "summary": None,
            "collected_at": None,
            "is_stale": True,
            "cluster_status": effective_status,
        }
    return {
        "nodes": json.loads(snapshot.nodes_json or "[]"),
        "deployments": json.loads(snapshot.deployments_json or "[]"),
        "pods": json.loads(snapshot.pods_json or "[]"),
        "services": json.loads(snapshot.services_json or "[]"),
        "events": json.loads(snapshot.events_json or "[]"),
        "summary": json.loads(snapshot.summary_json) if snapshot.summary_json else None,
        "collected_at": snapshot.collected_at,
        "is_stale": is_stale,
        "cluster_status": effective_status,
    }


def serialize_operation(
    job: OperationJob, cluster_name: str | None = None
) -> dict[str, Any]:
    return {
        "id": job.id,
        "cluster_id": job.cluster_id,
        "cluster_name": cluster_name,
        "created_by_id": job.created_by_id,
        "operation_type": job.operation_type,
        "payload": json.loads(job.payload_json or "{}"),
        "idempotency_key": job.idempotency_key,
        "status": job.status,
        "attempt_count": job.attempt_count,
        "max_attempts": job.max_attempts,
        "is_destructive": job.is_destructive,
        "lease_owner": job.lease_owner,
        "lease_expires_at": job.lease_expires_at,
        "expires_at": job.expires_at,
        "result": json.loads(job.result_json) if job.result_json else None,
        "error_message": job.error_message,
        "created_at": job.created_at,
        "claimed_at": job.claimed_at,
        "completed_at": job.completed_at,
    }


def enqueue_operation_job(
    db: Session,
    cluster: Cluster,
    created_by_id: int,
    operation_type: str,
    payload: dict[str, Any],
    idempotency_key: str | None = None,
    ttl_seconds: int | None = None,
) -> OperationJob:
    if operation_type not in ALLOWED_OPERATIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported operation '{operation_type}'",
        )
    if cluster.status == "revoked":
        raise HTTPException(status_code=400, detail="Cluster agent is revoked")

    if idempotency_key:
        existing = db.scalar(
            select(OperationJob).where(
                OperationJob.cluster_id == cluster.id,
                OperationJob.idempotency_key == idempotency_key,
            )
        )
        if existing:
            return existing

    ttl = ttl_seconds or settings.operation_default_ttl_seconds
    now = datetime.now(timezone.utc)
    is_destructive = operation_type in DESTRUCTIVE_OPERATIONS
    job = OperationJob(
        cluster_id=cluster.id,
        created_by_id=created_by_id,
        operation_type=operation_type,
        payload_json=json.dumps(payload),
        idempotency_key=idempotency_key,
        status="pending",
        attempt_count=0,
        max_attempts=1 if is_destructive else 2,
        is_destructive=is_destructive,
        expires_at=now + timedelta(seconds=ttl),
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return job


def _reconcile_expired_jobs(db: Session, cluster_id: int, now: datetime) -> None:
    pending_jobs = list(
        db.scalars(
            select(OperationJob).where(
                OperationJob.cluster_id == cluster_id,
                OperationJob.status == "pending",
            )
        ).all()
    )
    for job in pending_jobs:
        expires_at = ensure_utc(job.expires_at)
        if expires_at is not None and expires_at <= now:
            job.status = "expired"
            job.completed_at = now
            job.error_message = "Operation expired before agent execution"

    claimed_jobs = list(
        db.scalars(
            select(OperationJob).where(
                OperationJob.cluster_id == cluster_id,
                OperationJob.status == "claimed",
            )
        ).all()
    )
    for job in claimed_jobs:
        lease_exp = ensure_utc(job.lease_expires_at)
        job_exp = ensure_utc(job.expires_at)
        if job_exp is not None and job_exp <= now:
            job.status = "uncertain" if job.is_destructive else "expired"
            job.completed_at = now
            job.error_message = "Operation lease expired past TTL"
        elif lease_exp is not None and lease_exp <= now:
            if job.is_destructive or job.attempt_count >= job.max_attempts:
                job.status = "uncertain"
                job.completed_at = now
                job.error_message = "Lease expired with uncertain execution outcome"
            else:
                job.status = "pending"
                job.lease_owner = None
                job.lease_expires_at = None


def claim_next_job(
    db: Session, cluster: Cluster, lease_owner: str
) -> OperationJob | None:
    now = datetime.now(timezone.utc)
    _reconcile_expired_jobs(db, cluster.id, now)

    query = (
        select(OperationJob)
        .where(
            OperationJob.cluster_id == cluster.id,
            OperationJob.status == "pending",
            OperationJob.expires_at > now,
        )
        .order_by(OperationJob.created_at.asc())
        .limit(1)
    )
    dialect_name = db.bind.dialect.name if db.bind else ""
    if dialect_name == "postgresql":
        query = query.with_for_update(skip_locked=True)

    job = db.scalar(query)
    if not job:
        db.commit()
        return None

    job.status = "claimed"
    job.attempt_count += 1
    job.lease_owner = lease_owner
    job.claimed_at = now
    job.lease_expires_at = now + timedelta(seconds=settings.operation_lease_seconds)
    db.commit()
    db.refresh(job)
    return job


def complete_operation_job(
    db: Session, cluster: Cluster, job_id: str, data: AgentJobResultRequest
) -> OperationJob:
    job = db.get(OperationJob, job_id)
    if not job or job.cluster_id != cluster.id:
        raise HTTPException(status_code=404, detail="Operation job not found")

    if job.status != "claimed":
        raise HTTPException(
            status_code=409,
            detail=f"Cannot complete job in status '{job.status}'",
        )

    now = datetime.now(timezone.utc)
    expires_at = ensure_utc(job.expires_at)
    if expires_at is not None and expires_at <= now:
        job.status = "expired"
        job.completed_at = now
        job.error_message = "Result arrived after job expiration"
        db.commit()
        raise HTTPException(status_code=409, detail="Operation job has expired")

    job.status = data.status
    job.result_json = (
        json.dumps(data.result, default=str) if data.result is not None else None
    )
    job.error_message = data.error_message
    job.completed_at = now
    db.commit()
    db.refresh(job)
    return job

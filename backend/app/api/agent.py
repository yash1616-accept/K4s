from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.agent_auth import get_current_agent_cluster
from app.core.config import settings
from app.core.rate_limit import get_client_ip, rate_limiter
from app.db.session import get_db
from app.models.cluster import Cluster
from app.schemas.cluster import (
    AgentClaimRequest,
    AgentClaimResponse,
    AgentEnrollRequest,
    AgentEnrollResponse,
    AgentHeartbeatRequest,
    AgentHeartbeatResponse,
    AgentJobResultRequest,
    AgentSnapshotRequest,
    AgentSnapshotResponse,
    OperationJobResponse,
)
from app.services.agent_service import (
    claim_next_job,
    complete_operation_job,
    enroll_agent,
    record_heartbeat,
    serialize_operation,
    upsert_snapshot,
)

router = APIRouter(
    prefix="/agent",
    tags=["Agent Protocol"],
)


@router.post("/enroll", response_model=AgentEnrollResponse)
def agent_enroll(
    request: Request,
    data: AgentEnrollRequest,
    db: Session = Depends(get_db),
):
    client_ip = get_client_ip(request)
    rate_limiter.check(
        key=f"agent-enroll:{client_ip}",
        max_attempts=settings.agent_enroll_rate_limit_max_attempts,
        window_seconds=settings.agent_enroll_rate_limit_window_seconds,
    )
    return enroll_agent(db, data)


@router.post("/heartbeat", response_model=AgentHeartbeatResponse)
def agent_heartbeat(
    data: AgentHeartbeatRequest,
    cluster: Cluster = Depends(get_current_agent_cluster),
    db: Session = Depends(get_db),
):
    server_time = record_heartbeat(db, cluster, data)
    return {"status": "ok", "server_time": server_time}


@router.post("/snapshot", response_model=AgentSnapshotResponse)
def agent_snapshot(
    data: AgentSnapshotRequest,
    cluster: Cluster = Depends(get_current_agent_cluster),
    db: Session = Depends(get_db),
):
    collected_at = upsert_snapshot(db, cluster, data)
    return {"status": "ok", "collected_at": collected_at}


@router.post("/jobs/claim", response_model=AgentClaimResponse)
def agent_claim_job(
    data: AgentClaimRequest,
    cluster: Cluster = Depends(get_current_agent_cluster),
    db: Session = Depends(get_db),
):
    job = claim_next_job(db, cluster, data.lease_owner)
    if not job:
        return {"job": None}
    serialized = serialize_operation(job, cluster.name)
    return {
        "job": {
            "id": serialized["id"],
            "operation_type": serialized["operation_type"],
            "payload": serialized["payload"],
            "lease_expires_at": serialized["lease_expires_at"],
            "expires_at": serialized["expires_at"],
        }
    }


@router.post("/jobs/{job_id}/result", response_model=OperationJobResponse)
def agent_report_result(
    job_id: str,
    data: AgentJobResultRequest,
    cluster: Cluster = Depends(get_current_agent_cluster),
    db: Session = Depends(get_db),
):
    job = complete_operation_job(db, cluster, job_id, data)
    return serialize_operation(job, cluster.name)

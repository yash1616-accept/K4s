from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class ClusterCreate(BaseModel):
    name: str = Field(
        min_length=2,
        max_length=100,
        pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._-]*$",
    )
    mode: Literal["direct", "agent"] = "agent"
    namespace: str = Field(default="workloads", min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=255)


class ClusterResponse(BaseModel):
    id: int
    uid: str
    name: str
    namespace: str
    mode: str
    status: str
    effective_status: str
    is_stale: bool
    description: str | None = None
    agent_version: str | None = None
    kubernetes_version: str | None = None
    last_heartbeat_at: datetime | None = None
    last_snapshot_at: datetime | None = None
    owner_id: int | None = None
    created_at: datetime


class ClusterListResponse(BaseModel):
    total: int
    clusters: list[ClusterResponse]


class EnrollmentTokenResponse(BaseModel):
    cluster_id: int
    cluster_uid: str
    enrollment_token: str
    expires_at: datetime


class ClusterCreateResponse(BaseModel):
    cluster: ClusterResponse
    enrollment_token: str | None = None
    enrollment_expires_at: datetime | None = None


class CredentialRotateResponse(BaseModel):
    cluster_id: int
    token_prefix: str
    agent_token: str
    created_at: datetime


class AgentEnrollRequest(BaseModel):
    enrollment_token: str = Field(min_length=16, max_length=256)
    agent_version: str = Field(default="0.3.0", max_length=50)
    kubernetes_version: str | None = Field(default=None, max_length=50)


class AgentEnrollResponse(BaseModel):
    cluster_id: int
    cluster_uid: str
    cluster_name: str
    namespace: str
    agent_token: str
    token_prefix: str


class AgentHeartbeatRequest(BaseModel):
    agent_version: str | None = Field(default=None, max_length=50)
    kubernetes_version: str | None = Field(default=None, max_length=50)


class AgentHeartbeatResponse(BaseModel):
    status: str
    server_time: datetime


class AgentSnapshotRequest(BaseModel):
    nodes: list[dict[str, Any]] = Field(default_factory=list, max_length=200)
    deployments: list[dict[str, Any]] = Field(default_factory=list, max_length=500)
    pods: list[dict[str, Any]] = Field(default_factory=list, max_length=1000)
    services: list[dict[str, Any]] = Field(default_factory=list, max_length=500)
    events: list[dict[str, Any]] = Field(default_factory=list, max_length=500)
    summary: dict[str, Any] | None = None


class AgentSnapshotResponse(BaseModel):
    status: str
    collected_at: datetime


class AgentClaimRequest(BaseModel):
    lease_owner: str = Field(min_length=1, max_length=64)


class AgentClaimedJob(BaseModel):
    id: str
    operation_type: str
    payload: dict[str, Any]
    lease_expires_at: datetime
    expires_at: datetime


class AgentClaimResponse(BaseModel):
    job: AgentClaimedJob | None = None


class AgentJobResultRequest(BaseModel):
    status: Literal["succeeded", "failed"]
    result: dict[str, Any] | None = None
    error_message: str | None = Field(default=None, max_length=500)


class OperationJobResponse(BaseModel):
    id: str
    cluster_id: int
    cluster_name: str | None = None
    created_by_id: int
    operation_type: str
    payload: dict[str, Any]
    idempotency_key: str | None = None
    status: str
    attempt_count: int
    max_attempts: int
    is_destructive: bool
    lease_owner: str | None = None
    lease_expires_at: datetime | None = None
    expires_at: datetime
    result: dict[str, Any] | None = None
    error_message: str | None = None
    created_at: datetime
    claimed_at: datetime | None = None
    completed_at: datetime | None = None


class OperationListResponse(BaseModel):
    total: int
    operations: list[OperationJobResponse]

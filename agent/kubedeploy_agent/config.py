import os
import socket
from dataclasses import dataclass


@dataclass(frozen=True)
class AgentConfig:
    control_plane_url: str
    enrollment_token: str | None
    agent_token: str | None
    namespace: str
    in_cluster: bool
    kubeconfig_path: str | None
    kube_context: str | None
    heartbeat_interval_seconds: int
    snapshot_interval_seconds: int
    poll_interval_seconds: int
    lease_owner: str
    verify_tls: bool

    @classmethod
    def from_env(cls) -> "AgentConfig":
        url = os.getenv("CONTROL_PLANE_URL", "").strip().rstrip("/")
        if not url:
            raise ValueError("CONTROL_PLANE_URL must be set")

        return cls(
            control_plane_url=url,
            enrollment_token=os.getenv("ENROLLMENT_TOKEN") or None,
            agent_token=os.getenv("AGENT_TOKEN") or None,
            namespace=os.getenv("CLUSTER_NAMESPACE", "workloads"),
            in_cluster=os.getenv("K8S_IN_CLUSTER", "true").lower() == "true",
            kubeconfig_path=os.getenv("KUBECONFIG") or None,
            kube_context=os.getenv("K8S_CONTEXT") or None,
            heartbeat_interval_seconds=int(os.getenv("HEARTBEAT_INTERVAL_SECONDS", "20")),
            snapshot_interval_seconds=int(os.getenv("SNAPSHOT_INTERVAL_SECONDS", "15")),
            poll_interval_seconds=int(os.getenv("POLL_INTERVAL_SECONDS", "3")),
            lease_owner=os.getenv("LEASE_OWNER", socket.gethostname())[:64],
            verify_tls=os.getenv("VERIFY_TLS", "true").lower() == "true",
        )

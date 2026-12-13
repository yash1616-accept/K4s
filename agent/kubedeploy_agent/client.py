from typing import Any

import httpx

from kubedeploy_agent import __version__


class ControlPlaneClient:
    """Outbound HTTPS client connecting a cluster agent to the KubeDeploy control plane."""

    def __init__(
        self,
        base_url: str,
        agent_token: str | None = None,
        verify_tls: bool = True,
        http_client: httpx.Client | None = None,
    ):
        self.base_url = base_url.rstrip("/")
        self.agent_token = agent_token
        self.http = http_client or httpx.Client(timeout=15.0, verify=verify_tls)

    def _headers(self) -> dict[str, str]:
        if not self.agent_token:
            raise RuntimeError("Agent token not initialized; enroll first")
        return {"Authorization": f"Bearer {self.agent_token}"}

    def enroll(
        self, enrollment_token: str, kubernetes_version: str | None = None
    ) -> str:
        resp = self.http.post(
            f"{self.base_url}/api/agent/enroll",
            json={
                "enrollment_token": enrollment_token,
                "agent_version": __version__,
                "kubernetes_version": kubernetes_version,
            },
        )
        resp.raise_for_status()
        data = resp.json()
        self.agent_token = data["agent_token"]
        return self.agent_token

    def send_heartbeat(self, kubernetes_version: str | None = None) -> dict[str, Any]:
        resp = self.http.post(
            f"{self.base_url}/api/agent/heartbeat",
            headers=self._headers(),
            json={
                "agent_version": __version__,
                "kubernetes_version": kubernetes_version,
            },
        )
        resp.raise_for_status()
        return resp.json()

    def push_snapshot(self, snapshot: dict[str, Any]) -> dict[str, Any]:
        payload = {
            "nodes": snapshot.get("nodes", []),
            "deployments": snapshot.get("deployments", []),
            "pods": snapshot.get("pods", []),
            "services": snapshot.get("services", []),
            "events": snapshot.get("events", []),
            "summary": snapshot.get("summary"),
        }
        resp = self.http.post(
            f"{self.base_url}/api/agent/snapshot",
            headers=self._headers(),
            json=payload,
        )
        resp.raise_for_status()
        return resp.json()

    def claim_job(self, lease_owner: str) -> dict[str, Any] | None:
        resp = self.http.post(
            f"{self.base_url}/api/agent/jobs/claim",
            headers=self._headers(),
            json={"lease_owner": lease_owner},
        )
        resp.raise_for_status()
        return resp.json().get("job")

    def report_job_result(
        self,
        job_id: str,
        status: str,
        result: dict[str, Any] | None = None,
        error_message: str | None = None,
    ) -> dict[str, Any]:
        resp = self.http.post(
            f"{self.base_url}/api/agent/jobs/{job_id}/result",
            headers=self._headers(),
            json={
                "status": status,
                "result": result,
                "error_message": error_message[:500] if error_message else None,
            },
        )
        resp.raise_for_status()
        return resp.json()

# KubeDeploy Agent Protocol

The KubeDeploy Agent (`agent/kubedeploy_agent/`) connects private Kubernetes clusters to a central KubeDeploy control plane using outbound HTTPS only.

## 1. Enrollment & Authentication Lifecycle

1. **Cluster Registration:** An authorized user calls `POST /api/clusters` (`mode: "agent"`). The backend returns a one-time, short-lived enrollment token prefixed `kde_` (default TTL: 15 minutes). Only its SHA-256 hash is stored in `cluster_enrollment_tokens`.
2. **Enrollment Exchange:** On first startup, the agent calls `POST /api/agent/enroll` (rate-limited per IP) with `enrollment_token`, `agent_version`, and detected `kubernetes_version`.
   - Backend validates token existence, `used_at IS NULL`, `expires_at > now`, and `cluster.status != 'revoked'`.
   - Backend marks the enrollment token used, issues a scoped agent credential prefixed `kda_` (storing only its SHA-256 hash and `token_prefix` in `agent_credentials`), and returns `agent_token` once.
3. **Credential Rotation & Revocation:**
   - **Rotate (`POST /api/clusters/{id}/rotate-credential`):** Deactivates prior active credentials for the cluster and returns a replacement `kda_` secret.
   - **Revoke (`POST /api/clusters/{id}/revoke`):** Deactivates all active credentials and transitions the cluster to `revoked`. Subsequent agent requests fail with HTTP `401`/`403`.

## 2. Heartbeat & Snapshot Sync

- **Heartbeat (`POST /api/agent/heartbeat`):** Updates `last_heartbeat_at`, `agent_version`, and `kubernetes_version`. If no heartbeat arrives within `AGENT_OFFLINE_SECONDS` (default `90`), the control plane marks the cluster `effective_status: "offline"` and `is_stale: true`.
- **Snapshot (`POST /api/agent/snapshot`):** Sends bounded JSON payloads (`nodes <= 200`, `deployments <= 500`, `pods <= 1000`, `services <= 500`, `events <= 500`) plus optional non-secret monitoring telemetry (`node_metrics`, `pod_metrics`, `hpas`, `quota`, `argocd_applications`) in `summary.monitoring`. Secret values are never collected or transmitted.

## 3. Operation Jobs, Leases & Safety Guarantees

Remote mutations use PostgreSQL-backed `operation_jobs`:

- **Claiming (`POST /api/agent/jobs/claim`):** Backend reconciles expired pending/claimed jobs first, then claims the oldest pending non-expired job (`SELECT ... FOR UPDATE SKIP LOCKED` on PostgreSQL) and issues a lease (`OPERATION_LEASE_SECONDS`, default `60s`).
- **Expiration:** Jobs past `expires_at` (`OPERATION_DEFAULT_TTL_SECONDS`, default `300s`) are marked `expired` and never executed after cluster reconnection.
- **Destructive Action Policy:** `DELETE_APPLICATION` sets `is_destructive=True` and `max_attempts=1`. If its lease expires without confirmation, it transitions to `uncertain` instead of auto-retrying.
- **Allowlisted Operations:** Both backend and agent enforce `ALLOWED_OPERATIONS`:
  - `SCALE_DEPLOYMENT`
  - `GET_POD_LOGS`
  - `CREATE_APPLICATION`
  - `UPDATE_APPLICATION`
  - `RESTART_APPLICATION`
  - `ROLLBACK_APPLICATION`
  - `DELETE_APPLICATION` (destructive)
  - `ARGOCD_SYNC`
  - `ARGOCD_ROLLBACK`
- **Result Reporting (`POST /api/agent/jobs/{job_id}/result`):** Only accepted while the job is `claimed` and before `expires_at`; late results return `409 Conflict`.

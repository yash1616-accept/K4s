# KubeDeploy — User Manual & Agent Guide

---

## Part 1: How to Use the KubeDeploy Application

### 1. Signing In & Roles
- Open the dashboard URL (`http://localhost:5173` in dev mode, or `http://localhost:8080` in Docker/Kubernetes).
- Sign in on `/login`. Your JWT access token is stored strictly in memory—refreshing the browser (`F5`) clears the session and asks you to sign in again.
- **Role permissions:**
  - **Viewer:** Read-only access across Overview, Cluster, Applications, Pods, Services, Events, and Operations.
  - **Developer:** Everything in Viewer + **Scale Deployments** and **View Container Logs**.
  - **Admin:** Everything in Developer + **User Management** (`/users`), **Activity Logs** (`/activity`), and **Cluster Onboarding / Credential Rotation / Revocation** (`/cluster`).

### 2. Switching Between Clusters (Multi-Cluster)
- Use the **Cluster Selector** dropdown in the top bar:
  - `local (direct)` queries the Kubernetes cluster directly from the backend.
  - Any onboarded remote cluster (`<name> (online/offline/pending/revoked)`) reads from the agent's latest snapshot and queues remote operations through the persistent job queue.
- If a remote agent stops sending heartbeats for more than 90 seconds, a yellow **Stale / Offline Cluster** warning banner appears automatically.

### 3. Managing Applications & Scaling Pods
1. Go to **Applications** (`/applications`).
2. Switch between **Card** and **Table** views, or search by application name / image and filter by health (`Healthy`, `Progressing`, `Degraded`, `Stopped`).
3. To scale an application (e.g., `demo-nginx`):
   - Click **Scale** on the card/row (or open **Details** → **Scaling Controls**).
   - Pick desired replicas (`0`–`10`) and click **Confirm Scale**.
   - *Remember:* In Kubernetes you scale a **Deployment** (`demo-nginx`), not an individual **Pod** (`demo-nginx-746ccf9b57-fj86m`). Kubernetes automatically creates or deletes Pods to match.
   - For `local (direct)` clusters, scaling runs immediately (`202 Accepted`); for `agent` clusters, an `OperationJob` is queued and executed by the cluster agent.

### 4. Inspecting Pods & Container Logs
1. Go to **Pods** (`/pods`) and click **Logs & Details** on any Pod.
2. On the Pod detail page, review container states, restart counts, node assignment, and Pod IP.
3. Use the **Container Log Explorer** (`admin`/`developer`):
   - Pick a container, choose tail lines (`50`–`1000`), toggle **Previous container** for crash logs, filter log lines by keyword, toggle **Auto-refresh**, or **Copy** / **Download** `.log`.
   - On remote `agent` clusters, the UI automatically queues a `GET_POD_LOGS` job and polls until the agent delivers the logs.

### 5. Operations, Activity Logs, Users & Settings
- **Operations (`/operations`):** View remote agent job history (`pending`, `claimed`, `succeeded`, `failed`, `expired`, `uncertain`) with attempt counts and results/errors.
- **Activity Logs (`/activity`, Admin only):** Audit trail of scaling operations, user changes, and cluster onboarding/revocation events.
- **Users (`/users`, Admin only):** Create users (minimum 12-character password), update roles, and activate/deactivate accounts. The system blocks demoting or deactivating the last active administrator.
- **Settings (`/settings`):** Switch Dark/Light theme, view your logged-in profile, and check backend version, active Kubernetes context, and managed namespace.

---

## Part 2: What the KubeDeploy Kubernetes Agent Does (`agent/kubedeploy_agent/`)

In multi-cluster setups (Mode C), remote clusters often sit behind corporate firewalls or NAT where the central KubeDeploy server cannot (and should not) reach the cluster's Kubernetes API on port `6443`.

The **KubeDeploy Agent** solves this securely with **outbound-only** connections:

1. **Secure Enrollment (`POST /api/agent/enroll`):**
   - An admin registers a cluster in `/cluster` and receives a **short-lived, single-use enrollment token** (`kde_...`, valid for 15 minutes).
   - When the agent starts inside the remote cluster, it exchanges `ENROLLMENT_TOKEN` once for a scoped **agent credential** (`kda_...`).
   - Only SHA-256 hashes of tokens are stored in PostgreSQL; the enrollment token is marked used immediately and cannot be replayed.

2. **Heartbeats & Liveness (`POST /api/agent/heartbeat`):**
   - Every polling cycle, the agent reports its version and Kubernetes version.
   - If the control plane receives no heartbeat within `AGENT_OFFLINE_SECONDS` (`90s`), the cluster automatically displays as `offline` with stale-data warnings.

3. **Snapshot Synchronization (`POST /api/agent/snapshot`):**
   - `k8s_executor.py` queries the Kubernetes API inside the agent's cluster (using its least-privilege `ServiceAccount`) and collects bounded summaries of:
     - Nodes (`name`, `status`, `role`, `version`, `os`, `arch`, `cpu`, `memory`)
     - Deployments, Pods, Services, and Events in `CLUSTER_NAMESPACE` (default `workloads`).
   - It **never** reads or transmits Kubernetes `Secret` values.

4. **Safe Remote Job Execution (`POST /api/agent/jobs/claim` & `/result`):**
   - When a user scales a deployment or requests logs on a remote cluster, the backend writes an `OperationJob` row in PostgreSQL with an `expires_at` TTL and optional `Idempotency-Key`.
   - The agent polls `/api/agent/jobs/claim` and acquires a short lease (`60s`).
   - **Strict allowlist:** `execute_typed_operation` in `k8s_executor.py` **only** executes `SCALE_DEPLOYMENT` and `GET_POD_LOGS`. Arbitrary shell commands or unapproved API calls are rejected.
   - **Expiration & uncertain outcomes:** Expired jobs are marked `expired` and never run after an offline cluster reconnects. Destructive jobs whose lease expires with uncertain state are marked `uncertain` and never auto-retried.

5. **Credential Rotation & Revocation:**
   - Admins can click **Rotate Key** (immediately deactivates old `kda_*` credentials and issues a new one) or **Revoke** (blocks all agent API calls with `401`) directly from **Cluster Management**.

---

## Part 3: What the AI Agent Files in `agent/` Do

Alongside the Python Kubernetes agent (`agent/kubedeploy_agent/`), the `agent/` folder also stores **AI agent prompt specifications** so you can spin up new specialized coding/operations agents cleanly:

| File | What it does |
| :--- | :--- |
| [agent/README.md](../agent/README.md) | Instructions and naming rules for creating new agent specs |
| [agent/templates/Agent.md](../agent/templates/Agent.md) | Master engineering spec synced with the repository's current progress and rules |
| [agent/templates/new-agent-template.md](../agent/templates/new-agent-template.md) | Copy-and-fill starter template for creating any new role- or task-specific agent |
| [agent/templates/day5-app-lifecycle-agent.md](../agent/templates/day5-app-lifecycle-agent.md) | Pre-written brief for building Day 5 (create/update/restart/rollback/delete deployments + ResourceQuotas) |

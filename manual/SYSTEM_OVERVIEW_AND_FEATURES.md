# KubeDeploy — System Overview & Complete Features

**KubeDeploy** is an open-source, self-hosted, **platform-independent Internal Developer Platform (IDP)** for managing Kubernetes clusters, deployments, pods, container logs, services, events, users, and remote cluster operations on **Windows, macOS, and Linux**.

---

## 1. Single Universal Architecture

Rather than splitting into separate complex setup modes, KubeDeploy runs as **one unified containerized stack** anywhere Docker runs:

```mermaid
flowchart LR
  User["User / Team Browser (Windows / macOS / Linux / LAN)"] -->|HTTP :8080| FE["React + Nginx Gateway"]
  FE -->|/api/* Reverse Proxy| BE["FastAPI Control Plane :8000"]
  BE -->|SQLAlchemy / Alembic| DB[("PostgreSQL 16")]
  BE -->|Mounted kubeconfig or Kind bridge| K8S1["Primary Kubernetes Cluster"]
  AG["Optional KubeDeploy Agent"] -->|Outbound HTTP/HTTPS: Enroll, Heartbeat, Snapshot, Jobs| BE
  AG -->|Typed Allowlist Only| K8S2["Additional Remote Cluster"]
```

- **Frontend Gateway (`frontend`, port `8080`):** Non-root Nginx serving the responsive React TypeScript dashboard and proxying `/api/` same-origin to `backend:8000` (no CORS issues on localhost or organization LAN).
- **Backend Control Plane (`backend`, port `8000`):** Non-root FastAPI service handling JWT authentication, Argon2 hashing, RBAC, PostgreSQL audit/operation state, and Kubernetes API calls.
- **Database & Migrations (`postgres` + `migrate`):** PostgreSQL 16 with persistent volume (`postgres_data`) and automatic `alembic upgrade head` on startup.
- **Optional Remote Agent (`agent`):** Connects additional clusters outbound without exposing Kubernetes API port `6443`.

*(Kubernetes manifests in `infrastructure/kubernetes/platform/` and Helm charts in `infrastructure/helm/` are also included if you choose to deploy KubeDeploy itself inside a Kubernetes cluster.)*

---

## 2. Complete Feature Inventory

### Authentication, Security & RBAC
- **Argon2 password hashing** (`pwdlib`) and **HS256 JWT Bearer authentication** (`PyJWT`).
- **In-memory frontend token handling** with automatic `401` session-expiration redirects.
- **3-Role RBAC:**
  - `admin`: Full access—user management, activity logs, cluster onboarding/key rotation/revocation, scaling, and pod logs.
  - `developer`: View cluster/workloads, scale deployments, and inspect container logs.
  - `viewer`: Read-only access across the platform.
- **Last-active-administrator protection:** Prevents demoting or deactivating the last active `admin`.
- **Least-privilege Kubernetes RBAC:** Scoped permissions in `workloads` + read-only `nodes` access (never `cluster-admin`).

### Kubernetes & Workload Management
- **Overview Dashboard:** Live node readiness, deployment health, running/unready pods, desired/ready replicas, recent Kubernetes events, and recent admin activity.
- **Cluster Management:** Node list, status, roles, kubelet version, OS, architecture, CPU/memory capacity, node details, and multi-cluster onboarding.
- **Application Management:** Card and table views, search and status filtering, replica breakdown, related pods and events, and scaling (`0`–`10` replicas) with confirmation dialogs.
- **Pod Management & Container Log Explorer:** Pod status, container states, restarts, IP/node, and terminal-style log viewer (container selector, `50`–`1000` lines, keyword search, previous logs, auto-refresh, copy, and `.log` download).
- **Services, Events & Activity Logs:** Service ClusterIPs/ports/selectors, `Normal`/`Warning` event filtering, and full admin audit trail.

### Multi-Cluster & Remote Agent System
- **Onboarding & Credentials:** Short-lived single-use SHA-256 enrollment tokens (`kde_*`), scoped agent Bearer tokens (`kda_*`), rotation, revocation, and automatic offline/stale detection (`90s`).
- **PostgreSQL Operation Queue:** Queues remote `SCALE_DEPLOYMENT` and `GET_POD_LOGS` jobs with `Idempotency-Key` deduplication, transactional claiming, lease timeouts, TTL expiration, and `uncertain` status protection.
- **Global Cluster Selector & Operations History:** Switch clusters from the top bar and monitor async jobs on `/operations`.

### Responsive Cross-Platform UX
- Dark and light themes, collapsible sidebar, mobile navigation drawer, mobile card views + desktop tables, and viewport-safe dialogs.
- Single cross-platform CLI ([kubedeploy.py](../kubedeploy.py)) and single [docker-compose.yml](../docker-compose.yml) tested across Docker on Windows, macOS, and Linux.

---

## 3. Repository Map

| Path | Purpose |
| :--- | :--- |
| `kubedeploy.py` | Cross-platform Python CLI (`up`, `down`, `status`, `connect-agent`) |
| `docker-compose.yml` | Unified single-mode stack (`postgres`, `migrate`, `backend`, `frontend`) |
| `backend/` | FastAPI API, SQLAlchemy models, Alembic migrations, services, Pytest suite, Dockerfile |
| `frontend/` | React + TypeScript + Vite dashboard, Vitest suite, Nginx proxy, Dockerfile |
| `agent/` | Lightweight Python Kubernetes agent (`kubedeploy_agent`), Dockerfile, tests, plus AI agent templates |
| `infrastructure/` | Optional Kubernetes manifests (`kubernetes/`) and Helm charts (`helm/`) |
| `manual/` | Quickstart, overview, setup, and user/agent guides |

---

## 4. Complete Backend API Reference (`/api`)

| Method & Path | Access Role | Purpose |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Backend health, app name, version, environment |
| `POST /api/auth/login` | Public | Exchange username/password for JWT access token |
| `POST /api/auth/register` | Admin | Create a new user account |
| `GET /api/auth/me` | Authenticated | Return current logged-in user profile |
| `GET /api/users` | Admin | List all platform users |
| `POST /api/users` | Admin | Create user + write audit log |
| `PATCH /api/users/{user_id}` | Admin | Update role or active status (blocks removing last active admin) |
| `GET /api/cluster/info` | Authenticated | Active backend cluster context & namespace |
| `GET /api/cluster/nodes` | Authenticated | Node list & capacity (supports `?cluster_id=`) |
| `GET /api/deployments` | Authenticated | List deployments & replica health (supports `?cluster_id=`) |
| `GET /api/deployments/{name}` | Authenticated | Single deployment details (supports `?cluster_id=`) |
| `POST /api/deployments/{name}/scale` | Admin / Developer | Scale replicas `0`–`10` (direct or queues remote job via `?cluster_id=`) |
| `GET /api/pods` | Authenticated | List pods, container states, restarts, node/IP (supports `?cluster_id=`) |
| `GET /api/pods/{name}` | Authenticated | Single pod details (supports `?cluster_id=`) |
| `GET /api/pods/{name}/logs` | Admin / Developer | Fetch container logs (direct or queues remote job via `?cluster_id=`) |
| `GET /api/services` | Authenticated | List services, ClusterIP, ports, selectors (supports `?cluster_id=`) |
| `GET /api/events` | Authenticated | List Kubernetes events (supports `?cluster_id=`) |
| `GET /api/activity` | Admin | Audit log history |
| `GET /api/clusters` | Authenticated | List accessible clusters with live/stale status |
| `POST /api/clusters` | Admin | Register cluster & mint one-time enrollment token (`kde_*`) |
| `GET /api/clusters/{cluster_id}` | Owner / Admin | Get single cluster status & metadata |
| `POST /api/clusters/{cluster_id}/enrollment-token` | Admin | Mint a fresh short-lived enrollment token |
| `POST /api/clusters/{cluster_id}/rotate-credential` | Admin | Deactivate old `kda_*` key and issue a new credential |
| `POST /api/clusters/{cluster_id}/revoke` | Admin | Revoke agent credentials and disable cluster agent |
| `GET /api/operations` | Authenticated | List remote `OperationJob` history |
| `GET /api/operations/{job_id}` | Owner / Admin | Inspect status/result of a specific remote job |
| `POST /api/agent/enroll` | Enrollment Token | Exchange single-use `kde_*` token for scoped `kda_*` credential |
| `POST /api/agent/heartbeat` | Agent Bearer (`kda_*`) | Report agent liveness & Kubernetes version |
| `POST /api/agent/snapshot` | Agent Bearer (`kda_*`) | Upload bounded cluster snapshot |
| `POST /api/agent/jobs/claim` | Agent Bearer (`kda_*`) | Claim next non-expired pending job with lease |
| `POST /api/agent/jobs/{job_id}/result` | Agent Bearer (`kda_*`) | Report job `succeeded` / `failed` result |

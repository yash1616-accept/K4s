# KubeDeploy API Reference

Base URL through Nginx gateway: `http://localhost:8080` (or `http://127.0.0.1:8000` direct backend dev).  
Interactive OpenAPI documentation is available at `/docs`.

## Health & Metrics

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Control plane liveness/readiness health JSON |
| `GET` | `/metrics` | Public | Prometheus text exposition (`kubedeploy_http_requests_total`, duration sums/counts, cluster & job gauges) |

## Authentication & Users

| Method | Path | Roles | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Public (rate-limited) | Exchange username/password form for Bearer JWT |
| `POST` | `/api/auth/register` | `admin` | Create user account |
| `GET` | `/api/auth/me` | Authenticated | Return active authenticated user profile |
| `GET` | `/api/users` | `admin` | List platform users |
| `POST` | `/api/users` | `admin` | Create user with role (`admin`/`developer`/`viewer`) |
| `PATCH` | `/api/users/{id}` | `admin` | Update user role or `is_active` |

## Clusters & Operations

| Method | Path | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/clusters` | Authenticated | List clusters accessible to current user |
| `POST` | `/api/clusters` | `admin`, `developer` | Register `direct` or `agent` cluster (returns one-time `kde_...` enrollment token for agent mode) |
| `POST` | `/api/clusters/{id}/enrollment-token` | Owner / `admin` | Mint fresh short-lived enrollment token |
| `POST` | `/api/clusters/{id}/rotate-credential` | Owner / `admin` | Rotate active `kda_...` agent credential and revoke prior tokens |
| `POST` | `/api/clusters/{id}/revoke` | Owner / `admin` | Permanently revoke agent credentials and block jobs |
| `GET` | `/api/operations` | Authenticated | List async operation jobs (filterable by `cluster_id`) |
| `GET` | `/api/operations/{job_id}` | Authenticated | Inspect single operation job state & result |

## Kubernetes Resources & Application Lifecycle

All workload endpoints accept optional `?cluster_id=<id>` to route to a direct or agent-backed cluster. Mutating endpoints accept an optional `Idempotency-Key` header.

| Method | Path | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/cluster/info` | Authenticated | Active cluster context & namespace |
| `GET` | `/api/cluster/nodes` | Authenticated | Cluster nodes (with stale/offline metadata for agent clusters) |
| `GET` | `/api/deployments` | Authenticated | List deployments with replicas, images, GitOps & HPA metadata |
| `POST` | `/api/deployments` | `admin`, `developer` | Deploy new non-privileged application + optional ClusterIP Service |
| `GET` | `/api/deployments/{name}` | Authenticated | Deployment details |
| `PATCH` | `/api/deployments/{name}` | `admin`, `developer` | Rolling update of image, replicas, ports, resources, or non-sensitive env |
| `POST` | `/api/deployments/{name}/scale` | `admin`, `developer` | Scale replicas (`0..10`; returns `409` if HPA or Argo CD managed) |
| `POST` | `/api/deployments/{name}/restart` | `admin`, `developer` | Rolling restart (`restartedAt` template annotation) |
| `POST` | `/api/deployments/{name}/rollback` | `admin`, `developer` | Roll back pod template to specified or prior ReplicaSet revision |
| `DELETE` | `/api/deployments/{name}?confirm=true` | `admin`, `developer` | Delete deployment (and matching Service unless `delete_service=false`) |
| `GET` | `/api/deployments/{name}/revisions` | Authenticated | Deployment ReplicaSet revision history |
| `GET` | `/api/deployments/{name}/diagnostics` | Authenticated | Health findings from conditions, pods, events, GitOps & HPA state |
| `GET` | `/api/pods` | Authenticated | List pods (optional `label_selector`) |
| `GET` | `/api/pods/{name}` | Authenticated | Single pod details & container states |
| `GET` | `/api/pods/{name}/logs` | Authenticated | Container logs (direct stream or async `GET_POD_LOGS` job) |
| `GET` | `/api/services` | Authenticated | List Kubernetes Services |
| `GET` | `/api/events` | Authenticated | List Kubernetes Events |
| `GET` | `/api/activity` | `admin` | Platform audit trail |

## Monitoring & Optional GitOps

| Method | Path | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/monitoring/summary` | Authenticated | Real health KPIs, Metrics Server usage (if installed), HPAs, ResourceQuota, API latency/errors, and bounded sample history |
| `GET` | `/api/gitops/applications` | Authenticated | List Argo CD Applications (`enabled: false` when Argo CD integration is off) |
| `POST` | `/api/gitops/applications/{name}/sync` | `admin`, `developer` | Trigger controlled Argo CD synchronization |
| `POST` | `/api/gitops/applications/{name}/rollback` | `admin`, `developer` | Trigger Git-based Argo CD rollback to target revision |

## Agent Protocol (`POST /api/agent/...`)

- `POST /api/agent/enroll` (rate-limited, uses `enrollment_token` `kde_...`, returns `agent_token` `kda_...`)
- `POST /api/agent/heartbeat` (`Authorization: Bearer kda_...`)
- `POST /api/agent/snapshot` (`Authorization: Bearer kda_...`)
- `POST /api/agent/jobs/claim` (`Authorization: Bearer kda_...`)
- `POST /api/agent/jobs/{job_id}/result` (`Authorization: Bearer kda_...`)

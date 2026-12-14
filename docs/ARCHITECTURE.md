# KubeDeploy Architecture

## System & Multi-Cluster Overview

```mermaid
flowchart TB
    User["User / Platform Operator Browser"] -->|"HTTPS or HTTP :8080"| Nginx["Nginx Gateway + React SPA (frontend :8080)"]

    subgraph ControlPlane["Self-Hosted Control Plane"]
        Nginx -->|"Same-Origin /api Proxy"| Backend["FastAPI Control Plane (backend :8000)"]
        Backend -->|"JWT / Argon2 / RBAC / Rate Limit / Guardrails"| AuthSvc["Auth, Workload Policy & Audit"]
        Backend -->|"SQLAlchemy + Alembic"| PG[("PostgreSQL 16 (postgres :5432)")]
        Backend -->|"/metrics"| Prom["Optional Prometheus (:9090)"]
        Prom --> Grafana["Optional Grafana (:3000)"]
    end

    subgraph DirectCluster["Mode A & B: Direct Local / In-Cluster Kubernetes"]
        Backend -->|"Kubernetes Python Client"| K8sDirect["Kubernetes API Server"]
        K8sDirect --> DirectWorkloads["workloads Namespace (ResourceQuota + LimitRange)"]
        K8sDirect -.->|"Optional Metrics"| DirectMS["metrics.k8s.io + HPA"]
        K8sDirect -.->|"Optional GitOps"| DirectArgo["Argo CD Applications"]
    end

    subgraph RemoteClusters["Mode C: Multi-Cluster Remote Clusters (Private K8s APIs)"]
        Agent["kubedeploy-agent (Outbound HTTPS Only)"] -->|"POST /api/agent/enroll, heartbeat, snapshot, jobs/claim, result"| Nginx
        Agent -->|"In-Cluster Least-Privilege RBAC"| RemoteK8s["Private Kubernetes API Server"]
        RemoteK8s --> RemoteWorkloads["workloads Namespace (ResourceQuota + LimitRange)"]
        RemoteK8s -.->|"Optional Metrics & GitOps"| RemoteOpt["Metrics Server / HPA / Argo CD"]
    end
```

## Agent Enrollment & Operation Job Sequence

```mermaid
sequenceDiagram
    autonumber
    participant Admin as Admin / Developer
    participant UI as Dashboard + Backend
    participant DB as PostgreSQL
    participant Agent as kubedeploy-agent
    participant K8s as Target Cluster K8s API

    Admin->>UI: POST /api/clusters (mode=agent)
    UI->>DB: Store cluster + SHA-256(kde_ token, 15m TTL)
    UI-->>Admin: Return one-time kde_ enrollment token

    Agent->>UI: POST /api/agent/enroll (kde_ token, rate-limited)
    UI->>DB: Validate token + issue SHA-256(kda_ credential)
    UI-->>Agent: Return scoped kda_ agent token

    loop Every 15s / 3s
        Agent->>K8s: Read nodes, deployments, pods, services, events, metrics
        Agent->>UI: POST /api/agent/heartbeat + /snapshot (Bearer kda_)
        UI->>DB: Update cluster heartbeat, snapshot & bounded monitoring_samples
    end

    Admin->>UI: Mutate app (Create / Update / Scale / Restart / Rollback / Delete)
    UI->>DB: Enqueue operation_jobs row (TTL + is_destructive flag)
    Agent->>UI: POST /api/agent/jobs/claim (FOR UPDATE SKIP LOCKED + lease)
    Agent->>K8s: Execute allowlisted typed API call (no shell)
    Agent->>UI: POST /api/agent/jobs/{id}/result
    UI->>DB: Mark job succeeded/failed + store audit trail
```

## Workload Guardrails & Ownership Flow

```mermaid
flowchart LR
    Req["Mutation Request"] --> RBAC{"Role: admin or developer?"}
    RBAC -- "No (viewer)" --> Deny403["403 Forbidden"]
    RBAC -- "Yes" --> Policy["Validate DNS name, image, CPU/Mem limits, non-sensitive env"]
    Policy --> GitOps{"Argo CD labels/annotations present?"}
    GitOps -- "Yes" --> DenyGitOps["409 Conflict (Use GitOps Sync/Rollback)"]
    GitOps -- "No" --> HPA{"Changes replicas & HPA active?"}
    HPA -- "Yes" --> DenyHPA["409 Conflict (Managed by HPA)"]
    HPA -- "No" --> Exec["Execute Directly or Queue Agent Job"]
```

## High-Level Components

1. **Frontend Gateway (`frontend/`)**
   - React + TypeScript SPA built with Vite and served by non-root `nginxinc/nginx-unprivileged` on port `8080`.
   - Acts as a same-origin `/api/` reverse proxy to the backend (`BACKEND_UPSTREAM`), avoiding browser CORS complexity and shielding internal services from direct external exposure.
2. **Control Plane API (`backend/`)**
   - FastAPI application (`app/main.py`) backed by PostgreSQL (`DATABASE_URL`) and Alembic migrations (`backend/alembic/`).
   - Security middleware sets standard response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store` on auth routes) and collects real-time HTTP latency/status Prometheus metrics.
   - Provider routing (`app/services/provider_service.py`) dispatches operations seamlessly to either:
     - **Direct Kubernetes API** (`cluster_id` omitted or `mode == "direct"`), or
     - **PostgreSQL-backed Operation Queue + Snapshot Store** (`mode == "agent"`).
3. **Kubernetes Cluster Agent (`agent/kubedeploy_agent/`)**
   - Stateless lightweight Python worker deployed inside managed clusters.
   - Establishes **outbound-only** HTTPS calls to the control plane—cluster Kubernetes API servers remain private.
   - Executes only typed operations defined in `ALLOWED_OPERATIONS`; zero shell execution.

## Operating Modes

- **Local Development:** Local `uvicorn` backend + Vite dev server + Docker PostgreSQL + local `~/.kube/config` (`kind-kubedeploy`).
- **Self-Hosted Single Cluster:** `python kubedeploy.py up` (`docker-compose.yml`), `infrastructure/kubernetes/platform/`, or `infrastructure/helm/kubedeploy-platform` deploying PostgreSQL, migrations, backend, and frontend together.
- **Self-Hosted Multi-Cluster:** Central KubeDeploy control plane + one `kubedeploy-agent` deployment per managed Kubernetes cluster (`infrastructure/helm/kubedeploy-agent` or `python kubedeploy.py connect-agent`).

## Data & Control Boundaries

- **Namespace Isolation:** Workload mutations (`Deployment` create/update/scale/restart/rollback/delete and `Service` create/delete) are scoped to the configured `workloads` namespace via Role/RoleBinding.
- **Secret Isolation:** Agents do not hold broad cluster-wide `Secret` read RBAC, and plain Deployment env var inputs reject secret/password/token-named keys.
- **GitOps & HPA Ownership:** Deployments carrying Argo CD labels/annotations or targeted by `HorizontalPodAutoscaler` reject conflicting direct mutations (`409 Conflict`).
- **Telemetry Storage:** `cluster_snapshots` stores one current JSON snapshot per agent cluster; `monitoring_samples` enforces a rolling ring buffer (`MONITORING_HISTORY_LIMIT`, default `60` rows per cluster).

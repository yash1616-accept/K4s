# KubeDeploy — Open-Source Self-Hosted Implementation Plan

Aligned with `updatedAgent.md` (Revised Implementation Priority).

## Completed Baseline
- **Priority 1 — Day 1 & Day 2 Verified:** 2-node Kind cluster (`kubedeploy`), namespaces (`kubedeploy`, `workloads`), FastAPI backend, PostgreSQL, SQLAlchemy, Alembic, Argon2 + JWT auth, RBAC (`admin`, `developer`, `viewer`), activity logging, pytest suite (`17 passed`).
- **Priority 2 — React TypeScript Frontend:** Complete responsive dashboard (dark/light themes, in-memory JWT, Overview, Cluster, Applications, Pods + Container Log Explorer, Services, Events, Activity Logs, User Management, Settings), ESLint + Vitest (`6 passed`) + Vite build verified.
- **Priority 3 — Docker & Kubernetes Packaging:** Non-root multi-stage Frontend + Nginx `/api` proxy, non-root Backend Dockerfile, `docker-compose.yml` (`fullstack` profile), `infrastructure/kubernetes/platform/` manifests (PostgreSQL StatefulSet + PVC, Alembic migration Job, Backend/Frontend Deployments & Services, least-privilege RBAC), PowerShell scripts, and `agent/` workspace.

---

## Active & Upcoming Phases

### Priority 4 & 5 — Secure Agent Connectivity & Multi-Cluster Management (v0.3.0 / v0.4.0)
1. **Database & Alembic Migration:**
   - `clusters` (mode `direct` | `agent`, status `pending` | `online` | `offline` | `revoked`, heartbeat/snapshot timestamps, owner).
   - `cluster_enrollment_tokens` (SHA-256 hashed short-lived single-use enrollment tokens).
   - `agent_credentials` (SHA-256 hashed scoped credentials with prefix, expiry, rotation, revocation).
   - `cluster_snapshots` (bounded latest snapshot per cluster for nodes, deployments, pods, services, events, summary).
   - `operation_jobs` (persistent PostgreSQL queue with transactional claiming, lease expiration, idempotency keys, max attempts, uncertain-outcome protection for destructive ops).
2. **Backend APIs & Provider Abstraction:**
   - Preserve all existing Mode A/B direct endpoints when `cluster_id` is omitted or targets a `direct` cluster.
   - Cluster & Operations APIs (`/api/clusters`, `/api/operations`) with ownership/RBAC checks and offline/stale detection.
   - Agent Protocol APIs (`/api/agent/enroll`, `/heartbeat`, `/snapshot`, `/jobs/claim`, `/jobs/{id}/result`) using explicit operation allowlists (`SCALE_DEPLOYMENT`, `GET_POD_LOGS`) — zero arbitrary shell execution.
3. **Lightweight Python Kubernetes Agent (`agent/`):**
   - `kubedeploy_agent` package (`config.py`, `k8s_executor.py`, `client.py`, `runner.py`), non-root `Dockerfile`, `requirements.txt`, and unit tests.
4. **Frontend Multi-Cluster UI:**
   - Global **Cluster Selector** in `AppShell` with live Online/Offline/Stale indicators.
   - **Cluster Onboarding & Management** (register cluster, mint short-lived enrollment token, rotate/revoke credentials).
   - **Operation History** (`/operations`) tracking async remote jobs, plus cluster-scoped queries across Overview, Applications, Pods, Services, and Events.

### Priority 6 — Helm Charts (`v0.5.0`)
- Independent `kubedeploy-platform` and `kubedeploy-agent` Helm charts in `infrastructure/helm/`, validated with `helm lint` and `helm template`.

### Priority 7 & 8 — Versioned Images, Releases & GitHub Actions CI/CD
- CI workflows (backend/agent/frontend tests, typecheck, build, migration check, manifest/Helm validation, Trivy & secret scanning) and CD release workflow to GHCR.

### Priority 9 — Application Lifecycle, GitOps & Monitoring (`v0.6.0`)
- Full application CRUD/rolling updates/rollback + `workloads` ResourceQuota/LimitRange, optional Argo CD integration with GitOps ownership boundary, optional Prometheus/Grafana/Metrics Server + HPA.

### Priority 10 & 11 — Security Hardening, Operational Runbooks & Open-Source Docs (`v1.0.0`)
- Login rate limiting, backup/restore, upgrade & uninstall docs, architecture/API/agent-protocol docs, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, issue/PR templates, and optional simulated demo site.

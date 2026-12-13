# KubeDeploy — Progress Tracker

## Completed Baseline
- [x] **Priority 1 (Days 1–2):** Kind 2-node cluster, FastAPI backend, PostgreSQL, SQLAlchemy + Alembic, Argon2 + JWT auth, RBAC, activity logging, pytest (`17 passed`).
- [x] **Priority 2 (Day 3):** Responsive React TypeScript Dashboard, User Management & Cluster Info APIs, Vitest (`6 passed`), ESLint & Vite build.
- [x] **Priority 3 (Day 4):** Multi-stage Dockerfiles, Nginx `/api` proxy, Compose `fullstack` profile, Kubernetes platform manifests in `kubedeploy` namespace, least-privilege RBAC, Alembic Job, PowerShell scripts, and `agent/` workspace.

---

## Priority 4 & 5 — Secure Agent Connectivity & Multi-Cluster Management
- [x] Update `docs/IMPLEMENTATION_PLAN.md` and `docs/PROGRESS.md` to `updatedAgent.md` roadmap
- [x] Backend: Add `clusters`, `cluster_enrollment_tokens`, `agent_credentials`, `cluster_snapshots`, and `operation_jobs` SQLAlchemy models + Alembic migration (`2a9c4e1b7f02`)
- [x] Backend: Implement cluster onboarding, enrollment, credential rotation/revocation, snapshot sync, and lease-based operation job claiming APIs
- [x] Backend: Add direct vs. agent-backed cluster provider routing (backward-compatible) + comprehensive pytest suite (`22 passed`)
- [x] Agent: Build lightweight Python Kubernetes agent (`agent/kubedeploy_agent/`) with strict allowlist executor, Dockerfile, and pytest suite (`4 passed`)
- [x] Frontend: Add Cluster Selector, Cluster Onboarding/Credential modal, Stale-data banners, and Operation History page + Vitest tests (`7 passed`) & production build

---

## Priority 6 — Helm Chart Distribution & User Manual
- [x] Create `infrastructure/helm/kubedeploy-platform` chart & validate with `helm lint` / `helm template`
- [x] Create `infrastructure/helm/kubedeploy-agent` chart & validate with `helm lint` / `helm template`
- [x] Create root `manual/` documentation (`README.md`, `SYSTEM_OVERVIEW_AND_FEATURES.md`, `SETUP_AND_DEPLOYMENT_GUIDE.md`, `USER_AND_AGENT_GUIDE.md`)

## Priority 7 & 8 — Container Registry & GitHub Actions CI/CD
- [ ] CI workflow (backend, agent, frontend, migrations, manifests, Helm, Trivy, secret scanning)
- [ ] Release CD workflow (multi-arch GHCR images & OCI Helm charts)

## Priority 9 — Application Lifecycle, GitOps & Monitoring
- [ ] Application create/update/restart/rollback/delete + `workloads` ResourceQuota/LimitRange
- [ ] Optional Argo CD GitOps ownership & sync visibility
- [ ] Optional Prometheus, Grafana, Metrics Server, HPA & k6 benchmarks

## Priority 10 & 11 — Security, Operations & Open-Source Documentation
- [ ] Security hardening (rate limiting, security headers, audit review)
- [ ] Backup/restore, upgrade/uninstall runbooks, `README.md`, `docs/*.md`, and community files

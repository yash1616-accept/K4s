# Changelog

All notable changes to KubeDeploy are documented in this file using Semantic Versioning.

## [0.6.0] - 2026-12-14

### Added
- Full application lifecycle (`CREATE_APPLICATION`, `UPDATE_APPLICATION`, `RESTART_APPLICATION`, `ROLLBACK_APPLICATION`, `DELETE_APPLICATION` with typed confirmation), ReplicaSet revision history, and deployment health diagnostics across direct and agent modes.
- Namespace `workloads` `ResourceQuota` & `LimitRange`, sensitive env var rejection, and Argo CD / HPA ownership guards (`409 Conflict`).
- Optional Argo CD GitOps visibility, drift detection, controlled sync, and Git rollback (`/gitops`).
- Prometheus `/metrics` endpoint, HTTP latency & 5xx counters, bounded `monitoring_samples` Alembic migration (`3c7e1f9b2a10`), Metrics Server / HPA / ResourceQuota summary, `/monitoring` dashboard, Grafana JSON, Prometheus config, and `k6` smoke benchmark.
- Sliding-window rate limiting on login & agent enrollment, failed-login audit logs, security response headers, cross-platform `backup`/`restore`/`upgrade`/`uninstall` CLI commands in `kubedeploy.py`, `docs/` reference documentation, and community templates.

## [0.5.0] - 2026-12-13

### Added
- Independent `kubedeploy-platform` and `kubedeploy-agent` Helm charts, root `manual/` documentation, GitHub Actions CI/CD workflows, and `docker-compose.release.yml`.

## [0.3.0 / 0.4.0] - 2026-12-13

### Added
- Outbound Python Kubernetes agent (`agent/kubedeploy_agent/`), multi-cluster onboarding, short-lived enrollment tokens, credential rotation/revocation, snapshot sync, transactional lease-based `operation_jobs`, Cluster Selector UI, and Operation History page.

## [0.1.0 / 0.2.0] - 2026-12-13

### Added
- Initial FastAPI backend, PostgreSQL + Alembic migrations, Argon2 + JWT auth, RBAC, activity logs, React + TypeScript dashboard, Docker Compose packaging, and base Kubernetes manifests.

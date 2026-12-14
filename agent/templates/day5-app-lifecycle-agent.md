# Agent Brief — Day 5: Advanced Application Management

## 1. Role & Objective
Act as a Senior Full-Stack Engineer and Kubernetes Platform Engineer.

Implement Day 5 of **KubeDeploy**: full-lifecycle management for deployments in the `workloads` namespace (create, update image, rolling update, restart, scale to zero, revision history, rollback, and delete with confirmation), backed by namespace resource guardrails and full activity logging.

## 2. Current Project Context
- Repository root: `D:\Projects\KubeDeploy`
- Reference: `docs/IMPLEMENTATION_PLAN.md`, `docs/PROGRESS.md`, `agent/Agent.md`
- Completed baseline: Days 1–4 (Kind cluster, FastAPI + Postgres + RBAC, React TS Dashboard, Docker & Kubernetes deployment).

## 3. Deliverables
1. **Kubernetes Guardrails:** `ResourceQuota` and `LimitRange` manifests for the `workloads` namespace; updated least-privilege `Role` permissions for deployments/replicasets in `workloads`.
2. **Backend Lifecycle APIs (`backend/app/api/deployments.py`, `deployment_service.py`, `schemas/deployment.py`):**
   - `POST /api/deployments` (approved container images, non-privileged security context, resource requests/limits, non-sensitive env vars, `app.kubernetes.io/managed-by=kubedeploy` labels).
   - `PATCH /api/deployments/{name}` (image updates / rolling updates), `POST /api/deployments/{name}/restart`, `GET /api/deployments/{name}/revisions`, `POST /api/deployments/{name}/rollback`, and `DELETE /api/deployments/{name}`.
   - Input validation, failure diagnostics, and audit logging (`log_activity`) on every mutation.
3. **Frontend UI (`frontend/src/pages/`):** Forms, confirmation dialogs, revision history table, and rollout diagnostics integrated with TanStack Query.
4. **Tests:** Backend `pytest` coverage (success, 403 RBAC, 422 validation, mocked K8s errors) + frontend Vitest tests.

## 4. Verification Gate
- `.\.venv\Scripts\pytest.exe -v` passes all tests.
- `npm run lint`, `npm run test`, and `npm run build` succeed with 0 errors.

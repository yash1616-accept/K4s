# KubeDeploy — Master Engineering Specification (Updated Post-Day 3)

Act as a Senior Full-Stack Engineer, DevOps Engineer, Kubernetes Architect, Platform Engineer and Site Reliability Engineer (SRE) to build and operate **KubeDeploy**, a cloud-native Internal Developer Platform (IDP) for Kubernetes deployment, management, CI/CD, GitOps, monitoring, and observability.

## 1. Verified Project Status

- Repository root: `D:\Projects\KubeDeploy`
- Environment: Windows 11, PowerShell, Docker Desktop (WSL2), 16 GB RAM, Kind (`kind-kubedeploy`), Python 3.13, Node.js 26, `kubectl`, Helm.

### Completed Phases
- **Day 1 — Local Kind Cluster:** 2-node Kind cluster (`kubedeploy-control-plane`, `kubedeploy-worker`), namespaces `kubedeploy` and `workloads`, `demo-nginx` deployment and ClusterIP service with readiness/liveness probes.
- **Day 2 — Modular FastAPI Backend & PostgreSQL:** FastAPI + Kubernetes Python client, PostgreSQL via Docker Compose, SQLAlchemy 2.x, Alembic (`users`, `activity_logs`), Argon2 (`pwdlib`), JWT (`PyJWT`), RBAC (`admin`, `developer`, `viewer`), activity logging, centralized K8s exception handlers, Pytest suite.
- **Day 3 — Professional React TypeScript Dashboard + User Management API:**
  - Backend additions: `GET /api/users`, `POST /api/users`, `PATCH /api/users/{user_id}` (with last-active-admin protection), `GET /api/cluster/info`, expanded CORS methods.
  - Frontend (`frontend/`): Vite + React + TypeScript + Tailwind CSS + Radix/shadcn-style UI primitives, TanStack Query, Axios with in-memory JWT & 401 handling, React Hook Form + Zod, dark/light themes, collapsible sidebar, responsive mobile/tablet/desktop layouts, and pages for Overview, Cluster, Applications (+ detail & scale), Pods (+ detail & Container Log Explorer), Services, Events, Activity Logs, Users, and Settings.
  - Verified tests: Backend `pytest` (17 passed), Frontend `vitest` (6 passed), `eslint` (0 errors), `tsc -b && vite build` passed.

### Current API Endpoints
- `GET /api/health`
- `POST /api/auth/login`, `POST /api/auth/register`, `GET /api/auth/me`
- `GET /api/cluster/info`, `GET /api/cluster/nodes`
- `GET /api/deployments`, `GET /api/deployments/{name}`, `POST /api/deployments/{name}/scale`
- `GET /api/pods`, `GET /api/pods/{name}`, `GET /api/pods/{name}/logs`
- `GET /api/events`, `GET /api/services`
- `GET /api/activity`
- `GET /api/users`, `POST /api/users`, `PATCH /api/users/{user_id}`

## 2. Non-Negotiable Requirements
- Use only free/OSS tools; no paid cloud tiers or credit cards.
- Keep `kind-kubedeploy` and fit within 16 GB RAM.
- Never commit secrets, passwords, JWT keys, or kubeconfig files.
- Never expose the Kubernetes API server (`6443`) publicly.
- Use least-privilege Kubernetes RBAC (never `cluster-admin` for app workloads).
- Provide Windows PowerShell-compatible commands/scripts.
- Support organization local-network (LAN) access to the KubeDeploy UI/API via configurable CORS and Nginx same-origin `/api` proxying.
- Only mark tasks complete after actual verification.

## 3. Remaining Roadmap (Days 4–10)
- **Day 4 (In Progress):** Containerization (multi-stage frontend + Nginx reverse proxy, non-root backend Dockerfile, `.dockerignore`, full-stack Docker Compose), Kubernetes manifests in `kubedeploy` (Frontend/Backend Deployments & Services, Postgres StatefulSet + PVC, ConfigMaps, Secret template, ServiceAccount, least-privilege Role/RoleBinding + minimal node-read ClusterRole, Alembic migration Job), Kind image loading, and org LAN setup scripts (`scripts/`).
- **Day 5:** Advanced Application Management (`agent/day5-app-lifecycle-agent.md`).
- **Day 6:** GitHub Actions CI/CD, GHCR immutable SHA images, Trivy/dependency/secret scanning.
- **Day 7:** Reusable Helm charts + lightweight Argo CD GitOps with clear GitOps vs. imperative workload separation.
- **Day 8:** Lightweight Prometheus, Grafana, kube-state-metrics, Metrics Server, backend `/metrics`, Recharts integration.
- **Day 9:** HPA autoscaling, k6 load testing with real measured benchmarks, resilience drills, security hardening (including optional refresh-token flow).
- **Day 10:** Complete `README.md` with Mermaid diagrams, `docs/*.md`, PowerShell ops scripts, 5-min demo script, resume bullets, 30+ interview Q&As.

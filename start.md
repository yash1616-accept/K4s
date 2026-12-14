# KubeDeploy — Complete System Startup & Testing Guide

This guide explains how to start, verify, test, and stop the entire KubeDeploy platform across Windows, macOS, and Linux.

---

## 1. Prerequisites Check

Make sure Docker Engine / Docker Desktop is running and your local Kind Kubernetes cluster is up:

```bash
docker start kubedeploy-control-plane kubedeploy-worker
kubectl config use-context kind-kubedeploy
kubectl get nodes
kubectl get pods -n workloads
```

*(Optional)* Apply namespace `ResourceQuota` and `LimitRange` guardrails to `workloads`:

```bash
kubectl apply -f infrastructure/kubernetes/workloads-guardrails.yaml
```

---

## 2. Recommended Start: Single-Command Platform (`kubedeploy.py`)

Start PostgreSQL, run Alembic database migrations automatically, launch the FastAPI backend + Nginx/React frontend gateway, and connect to Kind:

```bash
python kubedeploy.py up
```

What this brings up:
- **Dashboard UI & Same-Origin Gateway:** `http://localhost:8080`
- **API Swagger / OpenAPI Docs:** `http://127.0.0.1:8000/docs`
- **Prometheus Metrics Endpoint:** `http://127.0.0.1:8000/metrics`
- **PostgreSQL:** `127.0.0.1:5432` (with persistent `postgres_data` volume)
- If the database has no users yet, `kubedeploy.py up` prints your generated initial administrator credentials.

Useful daily commands:

```bash
# Check container health and /api/health output
python kubedeploy.py status

# Stop containers safely (preserves database volume and Kind workloads)
python kubedeploy.py down

# Stop containers AND Kind cluster nodes
python kubedeploy.py down --all
```

---

## 3. Alternative: Local Hot-Reload Development Mode

Use this when modifying Python backend or React frontend code directly:

1. **Start PostgreSQL only:**
   ```bash
   docker compose up -d postgres
   ```
2. **Backend API (`backend/`):**
   - **Windows PowerShell:**
     ```powershell
     cd backend
     .\.venv\Scripts\Activate.ps1
     alembic upgrade head
     uvicorn app.main:app --reload --port 8000
     ```
   - **macOS / Linux:**
     ```bash
     cd backend
     source .venv/bin/activate
     alembic upgrade head
     uvicorn app.main:app --reload --port 8000
     ```
3. **Frontend Dev Server (`frontend/`):**
   ```bash
   cd frontend
   npm run dev
   ```
   Open **http://localhost:5173**.

---

## 4. Connecting a Kubernetes Agent (Multi-Cluster Testing)

1. Log in to the dashboard (`http://localhost:8080`), go to **Cluster** (`/cluster`), and click **Register Cluster** (`mode: agent`).
2. Copy the one-time `kde_...` enrollment token.
3. Run the agent locally against the control plane:
   ```bash
   python kubedeploy.py connect-agent --token kde_YOUR_TOKEN_HERE
   ```
4. Once enrolled, check **Cluster**, **Applications**, **Monitoring**, and **Operations** in the dashboard with your new cluster selected in the top Cluster Selector.

---

## 5. Optional Monitoring, HPA & GitOps Testing

- **Optional Prometheus + Grafana Overlay** (run in `infrastructure/monitoring/`):
  - **Windows PowerShell:**
    ```powershell
    $env:GRAFANA_ADMIN_PASSWORD = "ChangeMeLocalGrafana123!"
    docker compose -f infrastructure/monitoring/docker-compose.monitoring.yml up -d
    ```
  - **macOS / Linux:**
    ```bash
    GRAFANA_ADMIN_PASSWORD="ChangeMeLocalGrafana123!" \
      docker compose -f infrastructure/monitoring/docker-compose.monitoring.yml up -d
    ```
  - Prometheus UI: `http://127.0.0.1:9090` (scrapes `/metrics` on `8000`)
  - Grafana UI: `http://127.0.0.1:3000` (import `infrastructure/monitoring/grafana-dashboard.json`)
- **Optional HPA Guardrail Test:**
  ```bash
  kubectl apply -f infrastructure/kubernetes/optional/demo-hpa.yaml
  ```
  Verify that KubeDeploy detects the HPA and locks conflicting manual replica scaling (`409 Conflict`).
- **Optional Argo CD GitOps:** Enable `ARGOCD_ENABLED=true` (and `ARGOCD_NAMESPACE=argocd`) when Argo CD is installed to view sync status, drift, history, and controlled sync/rollback on `/gitops`.

---

## 6. Running Automated Test Suites

- **Backend unit & security tests (`29 tests`):**
  ```bash
  cd backend
  pytest -q
  ```
- **Agent unit tests (`7 tests`):**
  ```bash
  cd agent
  pytest -q
  ```
- **Frontend lint, typecheck, Vitest & production build (`10 tests`):**
  ```bash
  cd frontend
  npm run lint
  npx tsc -b --noEmit
  npm run test
  npm run build
  ```
- **Optional `k6` API smoke benchmark** (if `k6` is installed):
  ```bash
  k6 run scripts/benchmarks/k6-smoke.js
  ```

---

## 7. Backup, Restore, Upgrade & Safe Uninstall

```bash
# Save SQL dump + local config into ./backups/kubedeploy-<timestamp>/
python kubedeploy.py backup

# Restore database from backup directory
python kubedeploy.py restore --from ./backups/kubedeploy-YYYYMMDD-HHMMSS

# Upgrade platform images + run Alembic migrations safely
python kubedeploy.py upgrade

# Remove KubeDeploy containers while preserving PostgreSQL volume & workloads
python kubedeploy.py uninstall
```

---

## 8. Study the Entire System

Recommended reading order to understand the codebase end-to-end:

1. [README.md](./README.md) — High-level overview & repository map
2. [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Mermaid system, agent sequence & guardrail diagrams
3. [docs/API_REFERENCE.md](./docs/API_REFERENCE.md) — Complete REST & `/metrics` endpoints
4. [docs/AGENT_PROTOCOL.md](./docs/AGENT_PROTOCOL.md) — Enrollment, snapshots, leases & allowlisted execution
5. [docs/CONFIGURATION_REFERENCE.md](./docs/CONFIGURATION_REFERENCE.md) — Backend, Agent & Helm settings
6. [docs/OPERATIONS_RUNBOOK.md](./docs/OPERATIONS_RUNBOOK.md) — Backup, upgrade, troubleshooting & ownership boundaries
7. [manual/README.md](./manual/README.md) — End-user dashboard & operator guides
8. [docs/THIRD_PARTY_LICENSES.md](./docs/THIRD_PARTY_LICENSES.md) & [LICENSE](./LICENSE) — Apache-2.0 license and dependency inventory

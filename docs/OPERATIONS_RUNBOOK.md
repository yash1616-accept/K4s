# KubeDeploy Operations Runbook

## Resource Ownership Boundary

Understanding which resources belong to **KubeDeploy** versus your **Organization** prevents accidental data or workload loss:

| Owner | Resources | Uninstall Impact |
| :--- | :--- | :--- |
| **KubeDeploy Platform** | `kubedeploy` namespace Deployments/Services/ConfigMaps/Jobs, `kubedeploy-backend`, `kubedeploy-frontend`, `kubedeploy-agent`, platform RBAC | Removed during KubeDeploy uninstall |
| **Organization Data** | PostgreSQL PVC / `kubedeploy_postgres_data` volume, `.env` secrets, backup archives (`backups/`) | **Preserved** by default |
| **Organization Workloads** | All workloads inside `workloads` (or custom namespaces), HPAs, Argo CD Applications, external Prometheus/Grafana | **Preserved** by default |

---

## 1. Backup & Restore

### Docker Compose (Cross-Platform via `kubedeploy.py`)

```bash
# Create timestamped SQL dump + config backup in ./backups/kubedeploy-<timestamp>/
python kubedeploy.py backup

# Restore from a backup directory (runs alembic upgrade head afterward)
python kubedeploy.py restore --from ./backups/kubedeploy-20261214-120000
```

> **Security note:** Backups contain `.env` secrets and user records. `backups/` is listed in `.gitignore`—store archives encrypted off-host and never commit them.

### Kubernetes / Helm PostgreSQL Backup

```bash
kubectl -n kubedeploy exec sts/kubedeploy-postgres -- \
  pg_dump -U kubedeploy -d kubedeploy --clean --if-exists > kubedeploy-backup.sql
```

Restore:

```bash
kubectl -n kubedeploy exec -i sts/kubedeploy-postgres -- \
  psql -U kubedeploy -d kubedeploy < kubedeploy-backup.sql
```

---

## 2. Upgrades & Compatibility

- **Database Migration Compatibility:** Always run `alembic upgrade head` (automated by `migrate` service in Compose and `db-migrate` Job in Helm) before or during backend rollout. Migrations are additive and forward-compatible across sequential releases (`187bda005841 -> 2a9c4e1b7f02 -> 3c7e1f9b2a10`).
- **Agent Compatibility:** Control plane supports existing agents cleanly; upgrade agents via `helm upgrade` or container tag update when enabling newly added `ALLOWED_OPERATIONS` (e.g., `CREATE_APPLICATION`, `ROLLBACK_APPLICATION`, `ARGOCD_SYNC`). Existing `kda_...` agent credentials remain valid across upgrades.

### Upgrade Commands

Docker Compose:
```bash
python kubedeploy.py backup
python kubedeploy.py upgrade
```

Helm:
```bash
helm upgrade kubedeploy infrastructure/helm/kubedeploy-platform -n kubedeploy
helm upgrade kubedeploy-agent infrastructure/helm/kubedeploy-agent -n kubedeploy-agent
```

---

## 3. Health Checks & Troubleshooting

| Symptom | Check / Resolution |
| :--- | :--- |
| Login returns `429 Too Many Requests` | Sliding-window login rate limit (`AUTH_RATE_LIMIT_MAX_ATTEMPTS`) triggered; wait `Retry-After` seconds. |
| Agent cluster shows `offline` / `stale` | Check agent pod logs (`kubectl -n kubedeploy-agent logs deploy/...`) and verify `CONTROL_PLANE_URL`, TLS, and that `agent_token` was not revoked. |
| Scaling or edit returns `409 Conflict` | Deployment is managed by **Argo CD** (use GitOps Sync/Rollback) or autoscaled by an **HPA**. |
| CPU/Memory shows `N/A` on `/monitoring` | Kubernetes `metrics-server` is not installed on that cluster; install Metrics Server if pod/node resource percentages are needed. |
| Direct mode returns `503 Unable to connect to Kubernetes` | Verify `kubedeploy` network connection to Kind (`python kubedeploy.py up`) or valid `.kubedeploy/config` / ServiceAccount RBAC. |

---

## 4. Safe Uninstallation (Non-Destructive)

### Docker Compose

```bash
# Removes containers & bridge network while keeping postgres_data volume and cluster workloads
python kubedeploy.py uninstall
```

### Helm / Kubernetes

```bash
# Uninstalls KubeDeploy control plane & agent releases while leaving workloads namespace & PVCs intact
helm uninstall kubedeploy -n kubedeploy
helm uninstall kubedeploy-agent -n kubedeploy-agent
```

Only remove PVCs (`kubectl -n kubedeploy delete pvc ...`) or `docker compose down -v` if you intentionally want to wipe KubeDeploy users, clusters, and operation history permanently.

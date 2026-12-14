# KubeDeploy Configuration Reference

## Control Plane Environment Variables (`backend`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | *(required)* | SQLAlchemy URL, e.g. `postgresql+psycopg://kubedeploy:<pass>@postgres:5432/kubedeploy` |
| `JWT_SECRET_KEY` | *(required)* | HMAC signing secret for user session JWTs |
| `JWT_ALGORITHM` | `HS256` | JWT signing algorithm |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `30` | User access token lifetime in minutes |
| `APP_NAME` | `KubeDeploy` | Application display name |
| `APP_VERSION` | `0.1.0` | Reported API version |
| `APP_ENV` | `development` | Environment label (`development`, `production`, `test`) |
| `K8S_NAMESPACE` | `workloads` | Target Kubernetes namespace for direct-mode workloads |
| `K8S_CONTEXT` | `kind-kubedeploy` | Kubeconfig context when `K8S_IN_CLUSTER=false` |
| `K8S_IN_CLUSTER` | `false` | Set `true` when backend runs inside Kubernetes |
| `K8S_KUBECONFIG_PATH` | `None` | Optional explicit path to kubeconfig file |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080,http://127.0.0.1:8080` | Comma-separated allowed browser origins |
| `AGENT_OFFLINE_SECONDS` | `90` | Heartbeat silence threshold before marking an agent cluster offline/stale |
| `ENROLLMENT_TOKEN_EXPIRE_MINUTES` | `15` | Lifetime of one-time `kde_...` enrollment tokens |
| `OPERATION_LEASE_SECONDS` | `60` | Lease duration for claimed agent jobs |
| `OPERATION_DEFAULT_TTL_SECONDS` | `300` | Default expiration window before queued operations become `expired` |
| `ALLOWED_IMAGE_REGISTRIES` | `""` | Optional comma-separated allowed image prefixes (empty allows any valid image ref) |
| `ARGOCD_ENABLED` | `false` | Enable optional Argo CD `applications` discovery & sync |
| `ARGOCD_NAMESPACE` | `argocd` | Namespace containing Argo CD `Application` CRDs |
| `PROMETHEUS_URL` | `None` | Optional Prometheus base URL for `/api/monitoring/summary` probe |
| `GRAFANA_URL` | `None` | Optional Grafana URL surfaced as a quick link on `/monitoring` |
| `MONITORING_HISTORY_LIMIT` | `60` | Maximum `monitoring_samples` rows retained per cluster |
| `AUTH_RATE_LIMIT_MAX_ATTEMPTS` | `10` | Max `/api/auth/login` calls per IP within window |
| `AUTH_RATE_LIMIT_WINDOW_SECONDS` | `60` | Sliding window for `/api/auth/login` rate limiter |
| `AGENT_ENROLL_RATE_LIMIT_MAX_ATTEMPTS` | `10` | Max `/api/agent/enroll` calls per IP within window |
| `AGENT_ENROLL_RATE_LIMIT_WINDOW_SECONDS` | `60` | Sliding window for `/api/agent/enroll` rate limiter |

## Agent Environment Variables (`agent`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `CONTROL_PLANE_URL` | *(required)* | URL of KubeDeploy gateway reachable from the cluster/container |
| `ENROLLMENT_TOKEN` | `None` | Initial one-time `kde_...` token if `AGENT_TOKEN` is not yet stored |
| `AGENT_TOKEN` | `None` | Long-lived `kda_...` agent credential (replaces `ENROLLMENT_TOKEN` after enrollment) |
| `CLUSTER_NAMESPACE` | `workloads` | Namespace managed by this agent |
| `K8S_IN_CLUSTER` | `true` | Use in-cluster ServiceAccount (`true`) or mounted `KUBECONFIG` (`false`) |
| `KUBECONFIG` | `None` | Kubeconfig path when `K8S_IN_CLUSTER=false` |
| `VERIFY_TLS` | `true` | Verify HTTPS certificates against `CONTROL_PLANE_URL` |
| `HEARTBEAT_INTERVAL_SECONDS` | `20` | Heartbeat sync cadence |
| `SNAPSHOT_INTERVAL_SECONDS` | `15` | Cluster snapshot sync cadence |
| `POLL_INTERVAL_SECONDS` | `3` | Job polling loop interval |

## Frontend Gateway (`frontend`)

- `BACKEND_UPSTREAM` (default `kubedeploy-backend:8000`): Upstream host:port proxied by Nginx at `/api/`.

## Helm Chart Values

- Platform chart defaults: [infrastructure/helm/kubedeploy-platform/values.yaml](../infrastructure/helm/kubedeploy-platform/values.yaml)
- Agent chart defaults: [infrastructure/helm/kubedeploy-agent/values.yaml](../infrastructure/helm/kubedeploy-agent/values.yaml)

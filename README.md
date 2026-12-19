# KubeDeploy

Self-hosted, open-source Kubernetes Internal Developer Platform for individual engineers, startups, and organizations.

Manage single or multiple Kubernetes clusters from your own infrastructure using FastAPI, PostgreSQL, React + TypeScript, Docker Compose, Helm charts, and an outbound-only Kubernetes cluster agent—without relying on external SaaS backends or exposing Kubernetes API servers to the public internet.

## Key Features

- **Unified Self-Hosted Control Plane:** FastAPI backend, PostgreSQL persistence, Alembic schema migrations, Argon2 password hashing, JWT authentication, and RBAC (`admin`, `developer`, `viewer`).
- **Multi-Cluster Outbound Agent (`agent/kubedeploy_agent/`):** Connects remote clusters back to your control plane over outbound HTTPS with short-lived one-time enrollment tokens, SHA-256 credential hashing, rotation, revocation, and lease-based persistent operation jobs.
- **Full Application Lifecycle & Guardrails:** Deploy, update, scale, rolling-restart, roll back (via ReplicaSet history), inspect diagnostics, view container logs, and delete workloads inside scoped `workloads` namespaces—with non-root `securityContext`, resource bounds, `ResourceQuota`/`LimitRange`, and secret-env blocking.
- **GitOps & Autoscaling Ownership Awareness:** Automatically detects Argo CD tracking annotations and `HorizontalPodAutoscaler` targets to prevent conflicting direct Kubernetes mutations.
- **Observability & Metrics:** Built-in Prometheus `/metrics` endpoint, live API latency & 5xx counters, Metrics Server node/pod telemetry (never fabricated when absent), bounded PostgreSQL monitoring history, plus optional Prometheus, Grafana, HPA, and `k6` assets.
- **Cross-Platform Installation:** Works on Windows, macOS, and Linux via `python kubedeploy.py up`, Docker Compose, raw Kubernetes manifests, or independent Helm charts (`kubedeploy-platform` & `kubedeploy-agent`).

## Quick Start (Docker Compose)

Prerequisites: Python 3.10+, Docker / Docker Desktop, and an active Kubernetes context (e.g. Kind or remote cluster).

```bash
python kubedeploy.py up
```

Then open **http://localhost:8080** in your browser and sign in with the administrator credentials printed by the launcher.

Useful CLI commands:

```bash
python kubedeploy.py status
python kubedeploy.py backup
python kubedeploy.py upgrade
python kubedeploy.py down
python kubedeploy.py uninstall
```

See [manual/QUICKSTART.md](./manual/QUICKSTART.md) and [manual/SETUP_AND_DEPLOYMENT_GUIDE.md](./manual/SETUP_AND_DEPLOYMENT_GUIDE.md) for Helm, local development, and multi-cluster agent enrollment instructions.

## Repository Layout

| Path | Description |
| :--- | :--- |
| `backend/` | FastAPI control plane, SQLAlchemy models, Alembic migrations, provider routing, pytest suite |
| `frontend/` | React + TypeScript + Vite dashboard, Vitest suite, Nginx same-origin `/api` gateway |
| `landing/` | Standalone static Monument-themed landing portal (GitHub, maintainers, docs & console links) |
| `agent/` | Lightweight Python Kubernetes agent with strict allowlist executor and pytest suite |
| `infrastructure/helm/` | Independent `kubedeploy-platform` and `kubedeploy-agent` Helm charts |
| `infrastructure/kubernetes/` | Platform manifests, `workloads` quotas, demo workload, and optional HPA/Argo CD examples |
| `infrastructure/monitoring/` | Optional Prometheus config, Grafana dashboard JSON, and monitoring Compose overlay |
| `scripts/` | PowerShell operational scripts and `k6` API smoke benchmark (`scripts/benchmarks/k6-smoke.js`) |
| `docs/` | Architecture, API reference, Agent Protocol, Configuration reference, and Operations runbook |
| `manual/` | End-user & operator guides |

## Documentation

- **Architecture:** [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- **API Reference:** [docs/API_REFERENCE.md](./docs/API_REFERENCE.md)
- **Agent Protocol:** [docs/AGENT_PROTOCOL.md](./docs/AGENT_PROTOCOL.md)
- **Configuration Reference:** [docs/CONFIGURATION_REFERENCE.md](./docs/CONFIGURATION_REFERENCE.md)
- **Operations Runbook (Backup, Restore, Upgrade, Uninstall):** [docs/OPERATIONS_RUNBOOK.md](./docs/OPERATIONS_RUNBOOK.md)
- **User & Operator Manual:** [manual/README.md](./manual/README.md)

## Known Limitations & Current Status

- KubeDeploy targets single-tenant/organization self-hosted deployments with a 16 GB laptop footprint baseline; Redis/Kafka are intentionally omitted.
- Login and agent-enrollment rate limiters run in-memory per backend replica (`auth_rate_limit_*` settings); multi-replica backend HA requires sticky routing or an external rate limiter if strict global counting is needed.
- **Third-Party Dependency Licenses:** Documented in [docs/THIRD_PARTY_LICENSES.md](./docs/THIRD_PARTY_LICENSES.md).
- **Project License:** Licensed under the [Apache License 2.0](./LICENSE) (see [NOTICE](./NOTICE)).

## Contributing & Security

- Read [CONTRIBUTING.md](./CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) before opening a PR.
- Report security issues privately following [SECURITY.md](./SECURITY.md).

/**
 * Central configuration for the KubeDeploy Open-Source Documentation & Portal Site.
 * Completely standalone and not connected to any deployed runtime instance.
 * Edit this file to customize GitHub URLs, repository navigation, docs guides,
 * maintainer links, and release metadata.
 */
window.KUBEDEPLOY_SITE = {
  projectName: "KubeDeploy",
  tagline: "Open-Source Self-Hosted Kubernetes Control Plane",
  version: "v1.0.0",
  license: "Apache-2.0",

  github: {
    owner: "yash1616-accept",
    repo: "K4s",
    branch: "main",
    repoUrl: "https://github.com/yash1616-accept/K4s",
    issuesUrl: "https://github.com/yash1616-accept/K4s/issues",
    pullsUrl: "https://github.com/yash1616-accept/K4s/pulls",
    releasesUrl: "https://github.com/yash1616-accept/K4s/releases",
    discussionsUrl: "https://github.com/yash1616-accept/K4s/discussions",
    contributingUrl: "https://github.com/yash1616-accept/K4s/blob/main/CONTRIBUTING.md",
    securityUrl: "https://github.com/yash1616-accept/K4s/blob/main/SECURITY.md",
    licenseUrl: "https://github.com/yash1616-accept/K4s/blob/main/LICENSE",
    cloneCmd: "git clone https://github.com/yash1616-accept/K4s.git",
  },

  maintainer: {
    name: "KubeDeploy Contributors",
    handle: "@yash1616-accept",
    orgLabel: "Open-Source Self-Hosted Kubernetes Tooling",
    profileUrl: "https://github.com/yash1616-accept",
    contactUrl: "https://github.com/yash1616-accept/K4s/discussions",
  },

  showcaseScreens: [
    {
      id: "deployments",
      tag: "01 // WORKLOAD LIFECYCLE",
      title: "Deploy, Scale & Roll Back Inside Scoped Namespaces",
      description:
        "Self-hosted operators manage container images, replicas, rolling restarts, and ReplicaSet rollbacks in scoped workloads namespaces—with HPA and Argo CD conflict checks.",
      highlights: [
        "One-click rolling restart & ReplicaSet revision rollback",
        "Pre-flight ResourceQuota, LimitRange & non-root securityContext validation",
        "Rejects secret env key leaks and conflicting HPA overrides (HTTP 409)",
      ],
      telemetry: [
        { label: "ROLLOUT STRATEGY", value: "RollingUpdate" },
        { label: "NAMESPACE", value: "workloads" },
        { label: "GUARDRAIL", value: "HPA + ARGO" },
        { label: "VALIDATION", value: "DNS-1123" },
      ],
    },
    {
      id: "agent",
      tag: "02 // MULTI-CLUSTER AGENT",
      title: "Connect Private Clusters Over Outbound HTTPS",
      description:
        "No inbound firewall holes or shared admin kubeconfigs. Operators mint a 15-minute kde_ enrollment token and attach Kind, EKS, GKE, or bare-metal clusters.",
      highlights: [
        "Short-lived kde_ enrollment tokens exchanged for SHA-256 hashed kda_ credentials",
        "Strict typed operation allowlist (ALLOWED_OPERATIONS) with zero shell execution",
        "Lease-based PostgreSQL operation queue with rotation & revocation",
      ],
      telemetry: [
        { label: "ENROLLMENT TTL", value: "15 MIN" },
        { label: "TOKEN DIGEST", value: "SHA-256" },
        { label: "TRANSPORT", value: "OUTBOUND" },
        { label: "SHELL EXEC", value: "NONE" },
      ],
    },
    {
      id: "observability",
      tag: "03 // TELEMETRY & LOGS",
      title: "Honest Metrics, Container Logs & Audit Accountability",
      description:
        "Stream pod logs, inspect failing pod events, query Metrics Server CPU/RAM usage when installed, and record administrative mutations in PostgreSQL.",
      highlights: [
        "Prometheus /metrics endpoint with request latency & cluster/job gauges",
        "Never fabricates synthetic CPU/RAM data when Metrics Server is absent",
        "Full RBAC audit trail across Admin, Developer, and Viewer tiers",
      ],
      telemetry: [
        { label: "METRICS", value: "/metrics" },
        { label: "RBAC ROLES", value: "3 TIERS" },
        { label: "SECURITY", value: "OWASP A01-A10" },
        { label: "HISTORY CAP", value: "60 SAMPLES" },
      ],
    },
    {
      id: "gitops",
      tag: "04 // GITOPS & HELM PACKAGING",
      title: "Argo CD Awareness & Independent Helm Charts",
      description:
        "Detects Argo CD managed deployments to prevent drift and packages both control plane and cluster agent as independent Helm charts.",
      highlights: [
        "Live GitOps application sync & health status inspection",
        "Independent kubedeploy-platform and kubedeploy-agent Helm charts",
        "Works cleanly on Windows, macOS, and Linux via Python CLI + Docker",
      ],
      telemetry: [
        { label: "SYNC ENGINE", value: "ARGO CD" },
        { label: "HELM CHARTS", value: "2 CHARTS" },
        { label: "PLATFORMS", value: "WIN/MAC/LNX" },
        { label: "LICENSE", value: "APACHE-2.0" },
      ],
    },
  ],

  docGuides: [
    {
      id: "quickstart",
      code: "DOC // 01",
      title: "Quickstart & CLI",
      summary:
        "Boot the entire self-hosted stack on your own machine with Python 3.10+, Docker Desktop, and an active Kubernetes context (e.g., Kind).",
      githubLabel: "manual/QUICKSTART.md",
      githubUrl: "https://github.com/yash1616-accept/K4s/blob/main/manual/QUICKSTART.md",
      snippetTitle: "RUN LOCALLY WITH KUBEDEPLOY CLI",
      snippet: [
        "git clone https://github.com/yash1616-accept/K4s.git",
        "cd K4s",
        "python kubedeploy.py up        # Starts Postgres, migrations, API, UI & Kind link",
        "python kubedeploy.py status    # Check container & cluster readiness",
        "python kubedeploy.py down      # Stop containers cleanly",
      ],
      notes: [
        "On first boot, open your local dashboard Register tab to create the initial Admin user.",
        "Backup & upgrade helpers are built directly into kubedeploy.py (backup / upgrade / uninstall).",
      ],
    },
    {
      id: "architecture",
      code: "DOC // 02",
      title: "Architecture & Modes",
      summary:
        "Understand how Nginx (:8080), FastAPI (:8000), PostgreSQL 16 (:5432), direct Kubernetes access, and remote outbound agents fit together.",
      githubLabel: "docs/ARCHITECTURE.md",
      githubUrl: "https://github.com/yash1616-accept/K4s/blob/main/docs/ARCHITECTURE.md",
      snippetTitle: "CONTROL & DATA FLOW",
      snippet: [
        "Browser -> Nginx (:8080, CSP + Same-Origin /api Proxy) -> FastAPI (:8000)",
        "FastAPI -> PostgreSQL 16 (Alembic state, RBAC users, jobs, monitoring_samples)",
        "Mode A/B (Direct): FastAPI -> Kubernetes Python Client -> workloads namespace",
        "Mode C (Multi-Cluster): kubedeploy-agent --(HTTPS out)--> /api/agent/*",
      ],
      notes: [
        "Provider routing dispatches API calls transparently to direct clusters or agent job queues.",
        "Workloads remain isolated inside the workloads namespace with ResourceQuota & LimitRange.",
      ],
    },
    {
      id: "agent",
      code: "DOC // 03",
      title: "Agent Protocol",
      summary:
        "Connect remote private clusters safely using one-time enrollment tokens, SHA-256 credentials, and lease-based allowlisted operations.",
      githubLabel: "docs/AGENT_PROTOCOL.md",
      githubUrl: "https://github.com/yash1616-accept/K4s/blob/main/docs/AGENT_PROTOCOL.md",
      snippetTitle: "AGENT LIFECYCLE ENDPOINTS",
      snippet: [
        "POST /api/agent/enroll          # Exchange 15m kde_ token for rotated kda_ token",
        "POST /api/agent/heartbeat       # Keep cluster online & avoid stale timeout",
        "POST /api/agent/snapshot        # Sync nodes, deployments, pods, services, events",
        "POST /api/agent/jobs/claim      # Claim pending operation job (FOR UPDATE SKIP LOCKED)",
        "POST /api/agent/jobs/{id}/result# Return structured execution result",
      ],
      notes: [
        "Agents hold no cluster-wide Secret read permissions and support zero arbitrary shell commands.",
        "Install on remote clusters via kubedeploy.py connect-agent or infrastructure/helm/kubedeploy-agent.",
      ],
    },
    {
      id: "api",
      code: "DOC // 04",
      title: "API & RBAC Reference",
      summary:
        "Role-based access control across admin, developer, and viewer accounts with HttpOnly cookie + CSRF guards, rate limits, and OpenAPI schema.",
      githubLabel: "docs/API_REFERENCE.md",
      githubUrl: "https://github.com/yash1616-accept/K4s/blob/main/docs/API_REFERENCE.md",
      snippetTitle: "KEY ROUTE GROUPS",
      snippet: [
        "Auth & Users : /api/auth/login, /register-public, /me, /users",
        "Clusters     : /api/clusters, /enrollment-token, /rotate-credential, /revoke",
        "Workloads    : /api/deployments (+ /scale, /restart, /rollback, /revisions, /diagnostics)",
        "Observability: /api/pods/{name}/logs, /api/monitoring/summary, /metrics",
        "GitOps       : /api/gitops/applications (+ /sync, /rollback)",
      ],
      notes: [
        "Viewers receive read-only access; Developers manage workloads; Admins control users, clusters & audit logs.",
        "All mutating routes enforce Origin/Referer CSRF checks when authenticated via cookies.",
      ],
    },
    {
      id: "config",
      code: "DOC // 05",
      title: "Configuration & Env",
      summary:
        "Configure database URLs, JWT keys, body size caps, write rate limits, self-registration controls, and monitoring history retention.",
      githubLabel: "docs/CONFIGURATION_REFERENCE.md",
      githubUrl: "https://github.com/yash1616-accept/K4s/blob/main/docs/CONFIGURATION_REFERENCE.md",
      snippetTitle: "CORE ENVIRONMENT SETTINGS",
      snippet: [
        "DATABASE_URL=postgresql+psycopg://...      # PostgreSQL 16 DSN",
        "JWT_SECRET_KEY=<32+ char secret>           # Replace default before production",
        "ALLOW_SELF_REGISTRATION=true               # Public sign-up toggle",
        "MAX_REQUEST_BODY_BYTES=2097152             # 2 MB API payload cap (5 MB snapshots)",
        "WRITE_RATE_LIMIT_MAX_REQUESTS=120          # Sliding-window mutation guard",
        "MONITORING_HISTORY_LIMIT=60                # Bounded samples per cluster",
      ],
      notes: [
        "Copy .env.example to .env to override secrets, admin invite codes, or Prometheus URLs.",
        "Swagger /docs exposure can be toggled via EXPOSE_API_DOCS.",
      ],
    },
    {
      id: "ops",
      code: "DOC // 06",
      title: "Operations & Security",
      summary:
        "Production Helm installation, PostgreSQL backup/restore runbook, OWASP Top 10 safeguards, and vulnerability disclosure policy.",
      githubLabel: "docs/OPERATIONS_RUNBOOK.md",
      githubUrl: "https://github.com/yash1616-accept/K4s/blob/main/docs/OPERATIONS_RUNBOOK.md",
      snippetTitle: "HELM PRODUCTION INSTALL",
      snippet: [
        "helm install kubedeploy ./infrastructure/helm/kubedeploy-platform \\",
        "  --namespace kubedeploy --create-namespace",
        "",
        "helm install kubedeploy-agent ./infrastructure/helm/kubedeploy-agent \\",
        "  --namespace kubedeploy-agent --create-namespace",
      ],
      notes: [
        "Passwords use Argon2; tokens use SHA-256 digests; Prometheus probes block non-HTTP SSRF redirects.",
        "See SECURITY.md for responsible vulnerability reporting guidelines.",
      ],
    },
  ],

  repoMap: [
    {
      path: "backend/",
      role: "FastAPI Control Plane",
      desc: "REST APIs, RBAC, Alembic migrations, provider router, OWASP middleware, pytest suite.",
      href: "https://github.com/yash1616-accept/K4s/tree/main/backend",
    },
    {
      path: "frontend/",
      role: "React + Nginx UI",
      desc: "React 18 + TypeScript SPA, TanStack Query, Vitest tests, Nginx reverse proxy config.",
      href: "https://github.com/yash1616-accept/K4s/tree/main/frontend",
    },
    {
      path: "agent/",
      role: "Outbound K8s Agent",
      desc: "Stateless Python worker with allowlisted Kubernetes executor & pytest suite.",
      href: "https://github.com/yash1616-accept/K4s/tree/main/agent",
    },
    {
      path: "infrastructure/",
      role: "Helm, K8s & Monitoring",
      desc: "Platform & Agent Helm charts, workloads ResourceQuota manifests, Prometheus/Grafana configs.",
      href: "https://github.com/yash1616-accept/K4s/tree/main/infrastructure",
    },
    {
      path: "docs/",
      role: "Technical Architecture Docs",
      desc: "Architecture diagrams, API reference, Agent protocol, Configuration & Operations runbook.",
      href: "https://github.com/yash1616-accept/K4s/tree/main/docs",
    },
    {
      path: "manual/",
      role: "Operator User Guides",
      desc: "Quickstart, feature overview, setup walkthroughs, and agent usage handbook.",
      href: "https://github.com/yash1616-accept/K4s/tree/main/manual",
    },
    {
      path: "scripts/",
      role: "Automation & Benchmarks",
      desc: "Bootstrap PowerShell scripts, admin helpers, and k6 API smoke benchmarks.",
      href: "https://github.com/yash1616-accept/K4s/tree/main/scripts",
    },
    {
      path: "landing/",
      role: "Open-Source Portal",
      desc: "This standalone static showcase & documentation navigation website.",
      href: "https://github.com/yash1616-accept/K4s/tree/main/landing",
    },
  ],

  techStack: [
    { name: "FastAPI", role: "Async Python API & OpenAPI" },
    { name: "React 18 + TS", role: "Vite UI & TanStack Query" },
    { name: "PostgreSQL 16", role: "Alembic State & Audit Trail" },
    { name: "Kubernetes SDK", role: "Allowlisted Workload Control" },
    { name: "Nginx Gateway", role: "Hardened Same-Origin Proxy" },
    { name: "Helm + Kind", role: "Portable Cluster Packaging" },
  ],
};

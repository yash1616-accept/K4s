# Security Policy

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for suspected security vulnerabilities.

Instead, report vulnerabilities privately to the repository maintainers with:
- A clear description of the affected component (`backend`, `agent`, `frontend`, `helm`, or `kubernetes`)
- Steps to reproduce or proof-of-concept details
- Potential impact and suggested mitigation if known

## Security Baseline in KubeDeploy

- Passwords are hashed with Argon2; agent enrollment tokens (`kde_`) and credentials (`kda_`) are stored strictly as SHA-256 hashes.
- Agents connect via outbound HTTPS only and enforce an explicit allowlist of typed Kubernetes operations (zero arbitrary shell execution).
- Workload mutations are namespace-scoped (`workloads`) and enforce non-root `securityContext`, resource bounds, secret-env blocking, and GitOps/HPA ownership checks.
- Login and agent-enrollment endpoints enforce sliding-window rate limiting and standard security response headers (`nosniff`, `DENY`/`SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`, `no-store` on auth responses).

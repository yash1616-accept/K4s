# KubeDeploy User & Operator Manual

Welcome to the **KubeDeploy** manual. This folder explains the entire system—its features, architecture, setup options, how end users and administrators operate the dashboard, and how both the Kubernetes Cluster Agent and AI agent templates work.

## Manual Contents

0. **[QUICKSTART.md](./QUICKSTART.md)** *(Start Here)*  
   Zero-friction 1-command startup for local dev, Kubernetes/LAN, and agent connection.

1. **[SYSTEM_OVERVIEW_AND_FEATURES.md](./SYSTEM_OVERVIEW_AND_FEATURES.md)**  
   Complete architecture overview, the three supported operating modes, security model, and a full feature inventory across Backend, Frontend, Agent, and Infrastructure.

2. **[SETUP_AND_DEPLOYMENT_GUIDE.md](./SETUP_AND_DEPLOYMENT_GUIDE.md)**  
   Step-by-step instructions to install and run KubeDeploy in:
   - Mode A: Local Development (`uvicorn` + `vite` + Docker Compose Postgres)
   - Mode B: Self-Hosted Single-Cluster (Docker Compose `fullstack`, Kind/Kubernetes manifests, or `kubedeploy-platform` Helm chart)
   - Mode C: Multi-Cluster Organization Setup (LAN access + `kubedeploy-agent` deployment)

3. **[USER_AND_AGENT_GUIDE.md](./USER_AND_AGENT_GUIDE.md)**  
   - **Part 1:** How to use every screen in the dashboard (login, RBAC roles, scaling, container logs, user management, operations history).
   - **Part 2:** What the **KubeDeploy Kubernetes Agent** (`agent/kubedeploy_agent/`) does, how enrollment, heartbeats, snapshots, and allowlisted remote jobs work, and how credentials rotate/revoke.
   - **Part 3:** What the **AI Agent Templates** (`agent/*.md`) do and how to create new agents for future tasks.

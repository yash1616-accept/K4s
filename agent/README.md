# KubeDeploy Agent Workspace

This folder holds reusable AI agent definitions and templates for developing, operating, and extending **KubeDeploy**.

## Contents
- `kubedeploy_agent/` — Runtime Python Kubernetes cluster agent (`client.py`, `config.py`, `k8s_executor.py`, `runner.py`).
- `tests/` — Pytest unit test suite for allowlisted operations, guardrails, and snapshots.
- `templates/Agent.md` — Master platform engineering specification synced with the repository state.
- `templates/new-agent-template.md` — Reusable starter template for creating a new task- or role-specific agent.
- `templates/day5-app-lifecycle-agent.md` — Ready-to-use agent brief for application lifecycle management.

## Creating a New Agent
1. Copy `templates/new-agent-template.md` to `agent/templates/<your-agent-name>.md` (lowercase kebab-case, e.g. `security-audit-agent.md`).
2. Fill in **Role & Objective**, **Scope & Owned Files**, **Constraints**, and **Verification Gate**.
3. Reference `docs/IMPLEMENTATION_PLAN.md` and `docs/PROGRESS.md` so each new agent inherits verified project state without duplicating work.

# KubeDeploy Agent Workspace

This folder holds reusable AI agent definitions and templates for developing, operating, and extending **KubeDeploy**.

## Contents
- `Agent.md` — Master platform engineering specification synced with the current repository state.
- `new-agent-template.md` — Reusable starter template for creating a new task- or role-specific agent.
- `day5-app-lifecycle-agent.md` — Ready-to-use agent brief for Day 5 (Advanced Application Management).

## Creating a New Agent
1. Copy `new-agent-template.md` to `agent/<your-agent-name>.md` (lowercase kebab-case, e.g. `security-audit-agent.md`).
2. Fill in **Role & Objective**, **Scope & Owned Files**, **Constraints**, and **Verification Gate**.
3. Reference `docs/IMPLEMENTATION_PLAN.md` and `docs/PROGRESS.md` so each new agent inherits verified project state without duplicating work.

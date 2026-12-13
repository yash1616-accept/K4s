# Agent Template — <Agent Name>

## 1. Role & Objective
Act as a <Senior Role(s), e.g., Kubernetes Engineer / Frontend Engineer / Security Engineer>.

Goal: <Clear, single-sentence objective for what this agent must design, implement, or verify in `D:\Projects\KubeDeploy`>.

## 2. Current Project Context
- Repository root: `D:\Projects\KubeDeploy`
- Reference progress: `docs/PROGRESS.md` and `docs/IMPLEMENTATION_PLAN.md`
- Platform namespace: `kubedeploy`
- Managed workload namespace: `workloads`
- Cluster context: `kind-kubedeploy`

## 3. Scope & Owned Files
- Target directories/files:
  - `<path/to/files>`
- Out-of-scope files (do not modify unless required):
  - `<path/to/protected/files>`

## 4. Non-Negotiable Constraints
- Use only free/open-source tooling.
- Never commit `.env`, passwords, JWT keys, or kubeconfig files.
- Never grant `cluster-admin` to application ServiceAccounts.
- Never expose the Kubernetes API server (`6443`) publicly.
- Preserve existing tests and backward-compatible API contracts.
- Do not mark any task done unless verified by tests/builds/commands.

## 5. Deliverables
1. `<Deliverable 1>`
2. `<Deliverable 2>`

## 6. Verification Gate
- Backend: `Set-Location D:\Projects\KubeDeploy\backend; .\.venv\Scripts\pytest.exe -v`
- Frontend: `Set-Location D:\Projects\KubeDeploy\frontend; npm run lint; npm run test; npm run build`
- Kubernetes (if applicable): `kubectl get pods -n kubedeploy` / `kubectl get pods -n workloads`

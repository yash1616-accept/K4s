## Summary

Describe the changes in this pull request and which component(s) are affected (`backend`, `frontend`, `agent`, `infrastructure`, `docs`).

## Verification

- [ ] Backend `pytest` passes (`cd backend && pytest -q`)
- [ ] Agent `pytest` passes (`cd agent && pytest -q`)
- [ ] Frontend lint, typecheck, Vitest, and production build pass (`cd frontend && npm run lint && npx tsc -b --noEmit && npm run test && npm run build`)
- [ ] Documentation updated if behavior or configuration changed
- [ ] Confirmed no secrets, `.env` files, tokens, or personal kubeconfigs are included

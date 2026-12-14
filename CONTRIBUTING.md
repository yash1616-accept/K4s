# Contributing to KubeDeploy

Thank you for contributing to KubeDeploy!

## Development Setup

1. Start PostgreSQL:
   ```bash
   docker compose up -d postgres
   ```
2. Run backend tests & migrations:
   ```bash
   cd backend
   python -m venv .venv
   # Activate venv, then:
   pip install -r requirements.txt
   alembic upgrade head
   pytest -q
   ```
3. Run agent tests:
   ```bash
   cd agent
   pytest -q
   ```
4. Run frontend lint, typecheck, tests & build:
   ```bash
   cd frontend
   npm ci
   npm run lint
   npx tsc -b --noEmit
   npm run test
   npm run build
   ```

## Pull Request Guidelines

- Keep changes focused and preserve backward compatibility across direct and agent modes.
- Never commit `.env`, kubeconfigs, tokens, passwords, or private cluster identifiers.
- Add or update automated tests (`pytest` / `vitest`) for any new endpoint, guardrail, or UI workflow.
- Update relevant documentation in `docs/` or `manual/` when changing behavior or configuration.
- Run formatting/lint checks before submitting.

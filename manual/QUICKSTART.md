# KubeDeploy — Quickstart (Windows, macOS & Linux)

KubeDeploy runs in **one universal mode** on any OS using **Docker + Python 3**.

---

## 1. Start KubeDeploy (One Command)
```bash
python kubedeploy.py up
```
*(Or `python3 kubedeploy.py up` on macOS/Linux)*

What this single command does automatically:
1. Creates `.env` with secure random keys (if missing).
2. Configures Kubernetes connectivity (`~/.kube/config` or local Kind cluster).
3. Builds & starts PostgreSQL, runs Alembic migrations, starts the FastAPI backend, and starts the React + Nginx frontend.
4. Creates an initial administrator account if the database is empty.

**Open in your browser:**
- Local: `http://localhost:8080`
- Your team on LAN: `http://<your-host-ip>:8080` (printed in terminal)

---

## 2. Check Status & Stop
```bash
python kubedeploy.py status
python kubedeploy.py down
```
*(Your PostgreSQL data volume is preserved across restarts.)*

---

## 3. Connect an Additional Cluster (Optional)
1. In the Dashboard: **Cluster → Onboard Cluster** → copy the `kde_...` token.
2. Run on any machine with Docker + `kubectl` access to that cluster:
   ```bash
   python kubedeploy.py connect-agent --token "<kde_token>" --url "http://host.docker.internal:8080"
   ```
3. Switch clusters anytime using the **Cluster Selector** in the top bar.

# KubeDeploy — Setup Guide (Any OS)

Everything runs through **Docker** and **`kubedeploy.py`** identically on **Windows, macOS, and Linux**.

---

## Prerequisites
- **Docker** (Docker Desktop on Windows/macOS, or Docker Engine + Compose plugin on Linux)
- **Python 3.10+** (only standard library used by `kubedeploy.py`)
- An existing Kubernetes cluster (`kind`, `minikube`, `k3s`, `EKS`, `GKE`, `AKS`, or `kubeadm`) configured in `~/.kube/config`

---

## Standard Setup (Recommended)

Run from the repository root (`KubeDeploy`):

```bash
python kubedeploy.py up
```

What happens automatically:
1. Creates `.env` from `.env.example` with random `POSTGRES_PASSWORD` and `JWT_SECRET_KEY` (if `.env` doesn't exist yet).
2. Copies your kubeconfig into `./.kubedeploy/config` (and automatically adapts local `kind` loopback URLs to `https://kubedeploy-control-plane:6443` and bridges the `kind` Docker network when Kind is used).
3. Runs `docker compose up -d --build` (`postgres` → `migrate` → `backend` → `frontend`).
4. Creates an initial administrator account if the `users` table is empty (and prints the username + generated password once).
5. Waits for `http://127.0.0.1:8080/api/health` and prints your local and LAN URLs.

Open **`http://localhost:8080`** (or **`http://<host-lan-ip>:8080`** from any machine on your organization's LAN).

### Useful CLI Options
- Skip rebuilding images: `python kubedeploy.py up --no-build`
- Choose your own initial admin credentials:
  ```bash
  python kubedeploy.py up --admin-user admin --admin-email admin@org.local --admin-password "YourStrong12+CharPassword"
  ```
- Check container & API health: `python kubedeploy.py status`
- Stop containers (keeps database data): `python kubedeploy.py down`

---

## Connecting Additional Clusters (Optional Agent)
1. In the Dashboard, open **Cluster → Onboard Cluster** and copy the one-time `kde_...` enrollment token.
2. Run on any machine (Windows, macOS, or Linux) that has Docker and kubeconfig access to that cluster:
   ```bash
   python kubedeploy.py connect-agent --token "<kde_token>" --url "http://host.docker.internal:8080"
   ```
   *(Replace `--url` with your central KubeDeploy URL, e.g. `http://192.168.1.7:8080` or `https://kubedeploy.your-org.internal`.)*

---

## Optional: Deploying KubeDeploy Inside Kubernetes (Helm)
If you want to host KubeDeploy inside a Kubernetes cluster rather than Docker Compose:
```bash
kubectl create namespace kubedeploy
kubectl create secret generic kubedeploy-secrets -n kubedeploy \
  --from-literal=POSTGRES_PASSWORD="<PG_PASSWORD>" \
  --from-literal=DATABASE_URL="postgresql+psycopg://kubedeploy:<PG_PASSWORD>@kubedeploy-kubedeploy-platform-postgres:5432/kubedeploy" \
  --from-literal=JWT_SECRET_KEY="<JWT_HEX_SECRET>"

helm upgrade --install kubedeploy ./infrastructure/helm/kubedeploy-platform -n kubedeploy
```

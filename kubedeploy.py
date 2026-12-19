#!/usr/bin/env python3
"""Cross-platform KubeDeploy launcher for Windows, macOS, and Linux."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request

ROOT_DIR = Path(__file__).resolve().parent
ENV_FILE = ROOT_DIR / ".env"
ENV_EXAMPLE = ROOT_DIR / ".env.example"
KUBE_DIR = ROOT_DIR / ".kubedeploy"
KUBE_MOUNT_CONFIG = KUBE_DIR / "config"


def run(
    cmd: list[str],
    *,
    capture: bool = False,
    check: bool = True,
) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        cmd,
        cwd=str(ROOT_DIR),
        text=True,
        capture_output=capture,
        check=check,
    )


def ensure_docker_ready() -> None:
    try:
        run(["docker", "info"], capture=True, check=True)
    except (FileNotFoundError, subprocess.CalledProcessError) as exc:
        raise SystemExit(
            "Docker is not running or not installed. Start Docker Desktop / Docker Engine and retry."
        ) from exc


def ensure_env_file() -> dict[str, str]:
    if not ENV_FILE.exists():
        print("[1/5] Creating .env from .env.example...")
        text = ENV_EXAMPLE.read_text(encoding="utf-8")
        text = text.replace("change_me_local_dev_password", secrets.token_hex(16))
        text = text.replace("replace_with_a_long_random_hex_secret", secrets.token_hex(32))
        ENV_FILE.write_text(text, encoding="utf-8")

    env_map: dict[str, str] = {}
    for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if stripped and not stripped.startswith("#") and "=" in stripped:
            k, v = stripped.split("=", 1)
            env_map[k.strip()] = v.strip()

    if "KUBE_DIR" not in env_map:
        with ENV_FILE.open("a", encoding="utf-8") as fh:
            fh.write("\nKUBE_DIR=./.kubedeploy\n")
        env_map["KUBE_DIR"] = "./.kubedeploy"

    return env_map


def docker_resource_exists(kind_of: str, name: str) -> bool:
    if kind_of == "container":
        res = run(
            ["docker", "ps", "-a", "--format", "{{.Names}}"],
            capture=True,
            check=False,
        )
        return name in res.stdout.splitlines()
    if kind_of == "network":
        res = run(
            ["docker", "network", "ls", "--format", "{{.Name}}"],
            capture=True,
            check=False,
        )
        return name in res.stdout.splitlines()
    return False


def prepare_kubeconfig() -> bool:
    """Prepare a container-readable kubeconfig in ./.kubedeploy/config.

    Returns True when a local Kind control-plane container is active.
    """
    KUBE_DIR.mkdir(parents=True, exist_ok=True)
    has_kind = docker_resource_exists("container", "kubedeploy-control-plane")

    if has_kind:
        to_start = ["kubedeploy-control-plane"]
        if docker_resource_exists("container", "kubedeploy-worker"):
            to_start.append("kubedeploy-worker")
        run(["docker", "start", *to_start], capture=True, check=False)

    host_kubeconfig = Path(os.environ.get("KUBECONFIG") or (Path.home() / ".kube" / "config"))
    if has_kind and shutil.which("kind"):
        res = run(
            ["kind", "get", "kubeconfig", "--internal", "--name", "kubedeploy"],
            capture=True,
            check=False,
        )
        if res.returncode == 0 and res.stdout.strip():
            KUBE_MOUNT_CONFIG.write_text(res.stdout, encoding="utf-8")
            try:
                os.chmod(KUBE_MOUNT_CONFIG, 0o644)
            except OSError:
                pass
            return True

    if host_kubeconfig.exists():
        content = host_kubeconfig.read_text(encoding="utf-8")
        if has_kind:
            content = re.sub(
                r"https://(127\.0\.0\.1|localhost):\d+",
                "https://kubedeploy-control-plane:6443",
                content,
            )
        KUBE_MOUNT_CONFIG.write_text(content, encoding="utf-8")
        try:
            os.chmod(KUBE_MOUNT_CONFIG, 0o644)
        except OSError:
            pass

    return has_kind


def connect_backend_to_kind() -> None:
    if docker_resource_exists("network", "kind"):
        run(
            ["docker", "network", "connect", "kind", "kubedeploy-backend"],
            capture=True,
            check=False,
        )


def detect_lan_ip() -> str | None:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(("8.8.8.8", 80))
            ip = sock.getsockname()[0]
            if not ip.startswith("127."):
                return ip
    except OSError:
        return None
    return None


def wait_for_health(url: str, timeout_seconds: int = 60) -> bool:
    deadline = time.time() + timeout_seconds
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=3) as resp:
                if resp.status == 200:
                    return True
        except (urllib.error.URLError, TimeoutError):
            time.sleep(1.5)
    return False


def cmd_up(args: argparse.Namespace) -> None:
    ensure_docker_ready()
    ensure_env_file()

    print("[2/5] Preparing Kubernetes connectivity...")
    has_kind = prepare_kubeconfig()

    print("[3/5] Starting KubeDeploy platform (Postgres, Migrations, Backend, Frontend)...")
    compose_cmd = ["docker", "compose", "up", "-d"]
    if not args.no_build:
        compose_cmd.append("--build")
    run(compose_cmd)

    if has_kind:
        connect_backend_to_kind()

    if args.admin_user and args.admin_password:
        print("[4/5] Ensuring administrator account...")
        admin_email = args.admin_email or f"{args.admin_user}@kubedeploy.local"
        res = run(
            [
                "docker",
                "compose",
                "exec",
                "-T",
                "backend",
                "python",
                "-m",
                "app.cli_admin",
                "--if-empty",
                "--username",
                args.admin_user,
                "--email",
                admin_email,
                "--password",
                args.admin_password,
            ],
            capture=True,
            check=True,
        )
        output = res.stdout.strip()
        if output:
            print(f"      {output}")
    else:
        print("[4/5] Skipping default admin creation (use the UI Register tab on first run).")

    print("[5/5] Verifying platform health...")
    healthy = wait_for_health("http://127.0.0.1:8080/api/health", timeout_seconds=60)
    if not healthy:
        print("Warning: /api/health did not return 200 within 60s. Check: docker compose logs")

    lan_ip = detect_lan_ip()
    print("\nKubeDeploy is running:")
    print("  Dashboard: http://localhost:8080")
    if lan_ip:
        print(f"  LAN URL:   http://{lan_ip}:8080")
    print("  API Docs:  http://127.0.0.1:8000/docs")
    print("  Stop:      python kubedeploy.py down")


def cmd_down(args: argparse.Namespace) -> None:
    ensure_docker_ready()
    print("Stopping KubeDeploy containers (preserving database volume)...")
    run(["docker", "compose", "stop"])
    if args.all and docker_resource_exists("container", "kubedeploy-control-plane"):
        to_stop = ["kubedeploy-control-plane"]
        if docker_resource_exists("container", "kubedeploy-worker"):
            to_stop.insert(0, "kubedeploy-worker")
        run(["docker", "stop", *to_stop], check=False)
    print("KubeDeploy stopped.")


def cmd_status(_: argparse.Namespace) -> None:
    ensure_docker_ready()
    run(["docker", "compose", "ps"])
    try:
        with urllib.request.urlopen("http://127.0.0.1:8080/api/health", timeout=3) as resp:
            print(f"\nHealth ({resp.status}): {resp.read().decode('utf-8')}")
    except Exception as exc:
        print(f"\nHealth check unavailable: {exc}")


def cmd_connect_agent(args: argparse.Namespace) -> None:
    ensure_docker_ready()
    prepare_kubeconfig()
    target_url = re.sub(
        r"^(https?://)(localhost|127\.0\.0\.1)(:\d+)?",
        r"\1host.docker.internal\3",
        args.url.strip(),
    )
    if target_url != args.url.strip():
        print(f"Adjusted Docker control-plane URL -> {target_url}")

    print("Building kubedeploy-agent:local...")
    run(["docker", "build", "-t", "kubedeploy-agent:local", "./agent"])

    docker_cmd = [
        "docker",
        "run",
        "--rm",
        "--name",
        "kubedeploy-agent",
        "--add-host",
        "host.docker.internal:host-gateway",
        "-e",
        f"CONTROL_PLANE_URL={target_url}",
        "-e",
        f"ENROLLMENT_TOKEN={args.token}",
        "-e",
        f"CLUSTER_NAMESPACE={args.namespace}",
        "-e",
        "K8S_IN_CLUSTER=false",
        "-e",
        "KUBECONFIG=/tmp/kubeconfig",
        "-e",
        f"VERIFY_TLS={'false' if args.insecure_tls else 'true'}",
        "-v",
        f"{KUBE_MOUNT_CONFIG.resolve()}:/tmp/kubeconfig:ro",
    ]
    if docker_resource_exists("network", "kind"):
        docker_cmd.extend(["--network", "kind"])

    docker_cmd.append("kubedeploy-agent:local")
    print(f"Starting agent -> {target_url} (Ctrl+C to stop)...")
    try:
        run(docker_cmd)
    except KeyboardInterrupt:
        run(["docker", "rm", "-f", "kubedeploy-agent"], capture=True, check=False)
        print("\nAgent stopped cleanly.")


def cmd_backup(args: argparse.Namespace) -> None:
    ensure_docker_ready()
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    target_dir = Path(args.output) if args.output else (ROOT_DIR / "backups" / f"kubedeploy-{stamp}")
    target_dir.mkdir(parents=True, exist_ok=True)

    db_file = target_dir / "database.sql"
    print(f"[1/2] Dumping PostgreSQL database to {db_file}...")
    res = run(
        [
            "docker",
            "compose",
            "exec",
            "-T",
            "postgres",
            "pg_dump",
            "-U",
            "kubedeploy",
            "-d",
            "kubedeploy",
            "--clean",
            "--if-exists",
        ],
        capture=True,
        check=True,
    )
    db_file.write_text(res.stdout, encoding="utf-8")

    print("[2/2] Backing up configuration files...")
    if ENV_FILE.exists():
        shutil.copy2(ENV_FILE, target_dir / ".env")
    if KUBE_MOUNT_CONFIG.exists():
        shutil.copy2(KUBE_MOUNT_CONFIG, target_dir / "kubeconfig")

    print(f"\nBackup saved to: {target_dir}")
    print("Keep this directory secure and never commit it to Git.")


def cmd_restore(args: argparse.Namespace) -> None:
    ensure_docker_ready()
    backup_dir = Path(args.source)
    db_file = backup_dir / "database.sql"
    if not db_file.exists():
        raise SystemExit(f"Backup SQL file not found: {db_file}")

    if not args.yes:
        reply = input(
            f"Restore PostgreSQL database from '{db_file}'? This overwrites current DB tables [y/N]: "
        )
        if reply.strip().lower() not in ("y", "yes"):
            print("Restore cancelled.")
            return

    print(f"[1/2] Restoring PostgreSQL database from {db_file}...")
    sql_data = db_file.read_text(encoding="utf-8")
    proc = subprocess.run(
        [
            "docker",
            "compose",
            "exec",
            "-T",
            "postgres",
            "psql",
            "-U",
            "kubedeploy",
            "-d",
            "kubedeploy",
        ],
        cwd=str(ROOT_DIR),
        input=sql_data,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise SystemExit(f"Database restore failed with exit code {proc.returncode}")

    print("[2/2] Running alembic upgrade head to ensure schema compatibility...")
    run(["docker", "compose", "run", "--rm", "migrate"])
    run(["docker", "compose", "restart", "backend"])
    print("Restore completed cleanly.")


def cmd_upgrade(args: argparse.Namespace) -> None:
    ensure_docker_ready()
    print("[1/3] Updating KubeDeploy services without removing persistent volumes...")
    if args.pull:
        run(["docker", "compose", "pull"])
    else:
        run(["docker", "compose", "build", "backend", "frontend"])
    print("[2/3] Applying database migrations...")
    run(["docker", "compose", "run", "--rm", "migrate"])
    print("[3/3] Restarting platform containers...")
    run(["docker", "compose", "up", "-d", "--no-build"])
    connect_backend_to_kind()
    print("Upgrade complete. Verify with: python kubedeploy.py status")


def cmd_uninstall(args: argparse.Namespace) -> None:
    ensure_docker_ready()
    if not args.yes:
        reply = input(
            "Remove KubeDeploy Compose containers (preserves postgres_data volume and workloads)? [y/N]: "
        )
        if reply.strip().lower() not in ("y", "yes"):
            print("Uninstall cancelled.")
            return
    print("Removing KubeDeploy containers while preserving persistent volumes...")
    run(["docker", "compose", "down"])
    print("Uninstalled containers cleanly. Database volume 'postgres_data' and managed cluster workloads were preserved.")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="KubeDeploy cross-platform management CLI (Windows / macOS / Linux)"
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_up = sub.add_parser("up", help="Start KubeDeploy (DB, migrations, backend, UI)")
    p_up.add_argument("--no-build", action="store_true", help="Skip Docker image rebuild")
    p_up.add_argument("--admin-user", default="", help="Optional initial admin username")
    p_up.add_argument("--admin-email", default="", help="Optional initial admin email")
    p_up.add_argument("--admin-password", default="", help="Optional initial admin password (min 12 chars)")
    p_up.set_defaults(func=cmd_up)

    p_down = sub.add_parser("down", help="Stop KubeDeploy containers safely")
    p_down.add_argument("--all", action="store_true", help="Also stop local Kind nodes")
    p_down.set_defaults(func=cmd_down)

    p_status = sub.add_parser("status", help="Show container and health status")
    p_status.set_defaults(func=cmd_status)

    p_agent = sub.add_parser(
        "connect-agent", help="Connect a Kubernetes cluster using an enrollment token"
    )
    p_agent.add_argument("--token", required=True, help="One-time kde_... enrollment token")
    p_agent.add_argument(
        "--url",
        default="http://host.docker.internal:8080",
        help="Control plane URL reachable from Docker",
    )
    p_agent.add_argument("--namespace", default="workloads")
    p_agent.add_argument("--insecure-tls", action="store_true")
    p_agent.set_defaults(func=cmd_connect_agent)

    p_backup = sub.add_parser("backup", help="Back up PostgreSQL database and local config")
    p_backup.add_argument("--output", default="", help="Destination directory for backup")
    p_backup.set_defaults(func=cmd_backup)

    p_restore = sub.add_parser("restore", help="Restore PostgreSQL database from backup directory")
    p_restore.add_argument("--from", dest="source", required=True, help="Backup directory path")
    p_restore.add_argument("--yes", action="store_true", help="Skip confirmation prompt")
    p_restore.set_defaults(func=cmd_restore)

    p_upgrade = sub.add_parser("upgrade", help="Upgrade KubeDeploy containers and run migrations safely")
    p_upgrade.add_argument("--pull", action="store_true", help="Pull images instead of local build")
    p_upgrade.set_defaults(func=cmd_upgrade)

    p_uninstall = sub.add_parser(
        "uninstall", help="Remove KubeDeploy containers while preserving DB volume and workloads"
    )
    p_uninstall.add_argument("--yes", action="store_true", help="Skip confirmation prompt")
    p_uninstall.set_defaults(func=cmd_uninstall)

    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()

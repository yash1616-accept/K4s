import re
from typing import Any

from fastapi import HTTPException

DNS_NAME_RE = re.compile(r"^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$")
IMAGE_REF_RE = re.compile(
    r"^[a-zA-Z0-9][a-zA-Z0-9._/-]*(?::[a-zA-Z0-9._-]+)?(?:@sha256:[a-fA-F0-9]{64})?$"
)
CPU_RE = re.compile(r"^([0-9]+)(m)?$")
MEM_RE = re.compile(r"^([0-9]+)(Ki|Mi|Gi)$")
ENV_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")

SENSITIVE_ENV_TOKENS = (
    "SECRET",
    "PASSWORD",
    "PASSWD",
    "TOKEN",
    "API_KEY",
    "PRIVATE_KEY",
    "CREDENTIAL",
    "AUTH_KEY",
)


def validate_k8s_name(name: str, label: str = "name") -> str:
    if not DNS_NAME_RE.match(name):
        raise ValueError(
            f"{label} must be lowercase alphanumeric/hyphen (1-63 chars)"
        )
    return name


def validate_container_image(
    image: str, allowed_prefixes: list[str] | None = None
) -> str:
    cleaned = image.strip()
    if not cleaned or len(cleaned) > 255 or not IMAGE_REF_RE.match(cleaned):
        raise ValueError("Invalid container image reference")
    if allowed_prefixes:
        if not any(cleaned.startswith(prefix) for prefix in allowed_prefixes):
            raise ValueError(
                "Container image is not from an allowed registry prefix"
            )
    return cleaned


def validate_non_sensitive_env(env_items: list[dict[str, str]]) -> list[dict[str, str]]:
    validated: list[dict[str, str]] = []
    seen: set[str] = set()
    for item in env_items:
        key = item["name"].strip()
        val = str(item.get("value", ""))
        if not ENV_NAME_RE.match(key):
            raise ValueError(f"Invalid environment variable name '{key}'")
        upper_key = key.upper()
        if any(token in upper_key for token in SENSITIVE_ENV_TOKENS):
            raise ValueError(
                f"Sensitive env var '{key}' cannot be stored in plain Deployment config; use a Kubernetes Secret"
            )
        if key in seen:
            raise ValueError(f"Duplicate environment variable '{key}'")
        seen.add(key)
        validated.append({"name": key, "value": val})
    return validated


def parse_cpu_millicores(val: str) -> int:
    match = CPU_RE.match(val.strip())
    if not match:
        raise ValueError(f"Invalid CPU quantity '{val}' (use e.g. 50m, 250m, 1)")
    num = int(match.group(1))
    millicores = num if match.group(2) == "m" else num * 1000
    if millicores < 10 or millicores > 4000:
        raise ValueError(f"CPU '{val}' out of allowed range (10m to 4000m)")
    return millicores


def parse_memory_mib(val: str) -> int:
    match = MEM_RE.match(val.strip())
    if not match:
        raise ValueError(
            f"Invalid memory quantity '{val}' (use Ki, Mi, or Gi, e.g. 64Mi, 1Gi)"
        )
    num = int(match.group(1))
    unit = match.group(2)
    if unit == "Ki":
        mib = max(1, num // 1024)
    elif unit == "Mi":
        mib = num
    else:
        mib = num * 1024
    if mib < 16 or mib > 4096:
        raise ValueError(f"Memory '{val}' out of allowed range (16Mi to 4Gi)")
    return mib


def validate_resources(
    cpu_request: str,
    memory_request: str,
    cpu_limit: str,
    memory_limit: str,
) -> dict[str, dict[str, str]]:
    req_cpu = parse_cpu_millicores(cpu_request)
    lim_cpu = parse_cpu_millicores(cpu_limit)
    if req_cpu > lim_cpu:
        raise ValueError("cpu_request cannot exceed cpu_limit")

    req_mem = parse_memory_mib(memory_request)
    lim_mem = parse_memory_mib(memory_limit)
    if req_mem > lim_mem:
        raise ValueError("memory_request cannot exceed memory_limit")

    return {
        "requests": {"cpu": cpu_request.strip(), "memory": memory_request.strip()},
        "limits": {"cpu": cpu_limit.strip(), "memory": memory_limit.strip()},
    }


def detect_gitops_metadata(
    labels: dict[str, str] | None,
    annotations: dict[str, str] | None,
) -> dict[str, Any]:
    labels = labels or {}
    annotations = annotations or {}
    tracking_id = annotations.get("argocd.argoproj.io/tracking-id", "")
    instance_label = labels.get("argocd.argoproj.io/instance")
    managed_by = labels.get("app.kubernetes.io/managed-by")

    app_name = instance_label
    if not app_name and tracking_id:
        app_name = tracking_id.split(":", 1)[0]

    managed = bool(app_name or managed_by == "argocd")
    return {
        "managed": managed,
        "provider": "argocd" if managed else None,
        "application": app_name,
    }


def assert_deployment_mutable(
    name: str,
    gitops: dict[str, Any] | None,
    hpa: dict[str, Any] | None = None,
    changes_replicas: bool = False,
) -> None:
    if gitops and gitops.get("managed"):
        app_name = gitops.get("application") or name
        raise HTTPException(
            status_code=409,
            detail=(
                f"Deployment '{name}' is managed by Argo CD ('{app_name}'). "
                "Use GitOps Sync/Rollback so Git remains the source of truth."
            ),
        )
    if changes_replicas and hpa:
        raise HTTPException(
            status_code=409,
            detail=(
                f"Deployment '{name}' is autoscaled by HPA '{hpa.get('name')}' "
                f"({hpa.get('min_replicas')}–{hpa.get('max_replicas')} replicas). "
                "Adjust or remove the HPA before manually changing replicas."
            ),
        )

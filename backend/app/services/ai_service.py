import json
import logging
import re
from typing import Any, TypedDict
from urllib.parse import urlparse

import httpx
from fastapi import HTTPException
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.cluster import MonitoringSample
from app.models.user import User
from app.schemas.ai import (
    AIAnalyzeResponse,
    AIAnomalyReport,
    AIAskResponse,
    AIClusterInsightsResponse,
    AIClusterSummaryStats,
    AIConfigUpdateRequest,
    AIFinding,
    AIGenerateSpecResponse,
    AIStatusResponse,
    AISuggestedAction,
)
from app.schemas.deployment import ApplicationCreateRequest
from app.services.ml_engine import (
    detect_telemetry_anomalies,
    predict_incident_class,
    predict_intent,
    predict_workload_profile,
)
from app.services.provider_service import (
    provide_deployment_diagnostics,
    provide_deployments,
    provide_events,
    provide_nodes,
    provide_pod,
    provide_pod_logs,
    provide_pods,
    resolve_cluster_mode,
)

logger = logging.getLogger(__name__)


class _SpecPreset(TypedDict):
    name: str
    image: str
    port: int
    cpu_request: str
    memory_request: str
    cpu_limit: str
    memory_limit: str
    run_as_non_root: bool


class _SpecFields(_SpecPreset):
    replicas: int
    create_service: bool


_PROFILE_PRESETS: dict[str, _SpecPreset] = {
    "nginx_web": {
        "name": "web-frontend",
        "image": "nginxinc/nginx-unprivileged:alpine",
        "port": 8080,
        "cpu_request": "50m",
        "memory_request": "64Mi",
        "cpu_limit": "250m",
        "memory_limit": "256Mi",
        "run_as_non_root": True,
    },
    "redis_cache": {
        "name": "redis-cache",
        "image": "redis:7-alpine",
        "port": 6379,
        "cpu_request": "100m",
        "memory_request": "128Mi",
        "cpu_limit": "500m",
        "memory_limit": "512Mi",
        "run_as_non_root": False,
    },
    "python_api": {
        "name": "api-service",
        "image": "python:3.13-slim",
        "port": 8000,
        "cpu_request": "100m",
        "memory_request": "128Mi",
        "cpu_limit": "500m",
        "memory_limit": "512Mi",
        "run_as_non_root": True,
    },
    "node_service": {
        "name": "node-service",
        "image": "node:22-alpine",
        "port": 3000,
        "cpu_request": "100m",
        "memory_request": "128Mi",
        "cpu_limit": "500m",
        "memory_limit": "512Mi",
        "run_as_non_root": True,
    },
}

_PROVIDER_DEFAULTS: dict[str, tuple[str, str]] = {
    "gemini": ("https://generativelanguage.googleapis.com/v1beta", "gemini-2.5-flash"),
    "groq": ("https://api.groq.com/openai/v1", "llama-3.3-70b-versatile"),
    "openai": ("https://api.openai.com/v1", "gpt-4o-mini"),
    "ollama": ("http://host.docker.internal:11434/v1", "llama3.2"),
}

_ML_MODEL_LABELS = [
    "sklearn.LogisticRegression(incident-triage)",
    "sklearn.LogisticRegression(copilot-intent)",
    "sklearn.LogisticRegression(workload-profile)",
    "sklearn.IsolationForest(telemetry-anomaly)",
]


def _validate_ai_endpoint(raw_url: str | None) -> str | None:
    if not raw_url:
        return None
    cleaned = raw_url.strip().rstrip("/")
    parsed = urlparse(cleaned)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        logger.warning("Ignoring invalid AI_API_BASE_URL scheme or host")
        return None
    return cleaned


def _resolve_llm_target() -> tuple[str, str | None, str] | None:
    """
    Resolve (provider, base_url, model) when a Generative LLM is configured.
    Returns None when only the in-process scikit-learn ML pipeline is active.
    """
    if not settings.ai_enabled:
        return None

    provider = (settings.ai_provider or "auto").strip().lower()
    api_key = settings.ai_api_key.strip()
    custom_url = _validate_ai_endpoint(settings.ai_api_base_url)

    if provider == "auto":
        if custom_url:
            if "generativelanguage.googleapis.com" in custom_url:
                provider = "gemini"
            elif "groq.com" in custom_url:
                provider = "groq"
            elif "openai.com" in custom_url:
                provider = "openai"
            else:
                provider = "ollama"
        elif api_key.startswith("AIza"):
            provider = "gemini"
        elif api_key.startswith("gsk_"):
            provider = "groq"
        elif api_key.startswith("sk-"):
            provider = "openai"
        else:
            return None

    if provider not in _PROVIDER_DEFAULTS:
        if not custom_url:
            return None
        default_url, default_model = custom_url, "gpt-4o-mini"
    else:
        default_url, default_model = _PROVIDER_DEFAULTS[provider]

    base_url = custom_url or default_url
    model = settings.ai_model.strip() or default_model

    if provider in {"gemini", "groq", "openai"} and not api_key and not custom_url:
        return None

    return provider, base_url, model


def get_ai_status() -> AIStatusResponse:
    if not settings.ai_enabled:
        return AIStatusResponse(
            enabled=False,
            mode="disabled",
            provider="disabled",
            llm_configured=False,
            model=None,
            ml_models=[],
        )

    target = _resolve_llm_target()
    if target:
        provider, _, model = target
        return AIStatusResponse(
            enabled=True,
            mode="sklearn-ml+llm",
            provider=provider,
            llm_configured=True,
            model=model,
            ml_models=_ML_MODEL_LABELS,
        )

    return AIStatusResponse(
        enabled=True,
        mode="sklearn-ml",
        provider="scikit-learn",
        llm_configured=False,
        model="tfidf-logreg + isolation-forest",
        ml_models=_ML_MODEL_LABELS,
    )


def update_ai_runtime_config(cfg: AIConfigUpdateRequest) -> AIStatusResponse:
    if cfg.api_base_url:
        validated = _validate_ai_endpoint(cfg.api_base_url)
        if not validated:
            raise HTTPException(
                status_code=422,
                detail="API base URL must be a valid http:// or https:// endpoint",
            )
        settings.ai_api_base_url = validated
    elif cfg.api_base_url == "":
        settings.ai_api_base_url = None

    settings.ai_provider = cfg.provider
    settings.ai_model = cfg.model.strip()
    if cfg.api_key is not None:
        settings.ai_api_key = cfg.api_key.strip()

    return get_ai_status()


def _call_llm_if_configured(system_prompt: str, user_prompt: str) -> str | None:
    target = _resolve_llm_target()
    if not target:
        return None

    provider, base_url, model = target
    if not base_url:
        return None
    api_key = settings.ai_api_key.strip()

    try:
        with httpx.Client(
            timeout=settings.ai_timeout_seconds,
            follow_redirects=False,
        ) as client:
            if provider == "gemini" and "generativelanguage.googleapis.com" in base_url:
                resp = client.post(
                    f"{base_url}/models/{model}:generateContent",
                    headers={
                        "Content-Type": "application/json",
                        "x-goog-api-key": api_key,
                    },
                    json={
                        "systemInstruction": {"parts": [{"text": system_prompt}]},
                        "contents": [{"parts": [{"text": user_prompt}]}],
                        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 500},
                    },
                )
                if resp.status_code != 200:
                    return None
                data = resp.json()
                candidates = data.get("candidates") or []
                if not candidates:
                    return None
                parts = (candidates[0].get("content") or {}).get("parts") or []
                text = "".join(str(p.get("text", "")) for p in parts).strip()
                return text or None

            headers = {"Content-Type": "application/json"}
            if api_key:
                headers["Authorization"] = f"Bearer {api_key}"

            resp = client.post(
                f"{base_url}/chat/completions",
                headers=headers,
                json={
                    "model": model,
                    "temperature": 0.2,
                    "max_tokens": 500,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                },
            )
            if resp.status_code != 200:
                return None
            data = resp.json()
            choices = data.get("choices") or []
            if not choices:
                return None
            content = (choices[0].get("message") or {}).get("content", "")
            return str(content).strip() or None
    except Exception:
        logger.debug("External LLM call failed; falling back to scikit-learn ML output")
        return None


def _ensure_ai_enabled() -> None:
    if not settings.ai_enabled:
        raise HTTPException(
            status_code=503, detail="AI features are disabled by administrator"
        )


def _fetch_anomaly_report(db: Session, cluster_id: int | None) -> AIAnomalyReport:
    query = select(MonitoringSample)
    if cluster_id is not None:
        query = query.where(MonitoringSample.cluster_id == cluster_id)
    else:
        query = query.where(MonitoringSample.cluster_id.is_(None))

    rows = db.scalars(
        query.order_by(
            desc(MonitoringSample.collected_at), desc(MonitoringSample.id)
        ).limit(30)
    ).all()

    payloads = [
        {
            "cpu_utilization_pct": r.cpu_utilization_pct,
            "memory_utilization_pct": r.memory_utilization_pct,
            "api_error_rate_pct": r.api_error_rate_pct,
            "api_avg_latency_ms": r.api_avg_latency_ms,
            "restarts_total": r.restarts_total,
        }
        for r in rows
    ]
    result = detect_telemetry_anomalies(payloads)
    return AIAnomalyReport(**result)


def _analyze_cluster_state(
    nodes: list[dict[str, Any]],
    deployments: list[dict[str, Any]],
    pods: list[dict[str, Any]],
    events: list[dict[str, Any]],
    anomaly: AIAnomalyReport | None = None,
) -> tuple[int, AIClusterSummaryStats, list[AIFinding]]:
    nodes_total = len(nodes)
    nodes_ready = sum(1 for n in nodes if n.get("status") == "Ready")
    dep_total = len(deployments)
    dep_healthy = sum(1 for d in deployments if d.get("status") == "Healthy")
    pods_total = len(pods)
    pods_running = sum(1 for p in pods if p.get("status") == "Running")
    pods_unhealthy = sum(
        1
        for p in pods
        if p.get("status") == "Failed"
        or (not p.get("ready", False) and p.get("status") != "Succeeded")
    )
    warning_events = sum(1 for e in events if e.get("type") == "Warning")

    score = 100
    findings: list[AIFinding] = []

    if anomaly and anomaly.anomaly_detected:
        score -= 15
        findings.append(
            AIFinding(
                severity="warning",
                category="ML Anomaly Detection",
                title="IsolationForest detected telemetry anomaly",
                evidence=anomaly.summary,
                recommendation="Inspect Monitoring charts for CPU, memory, latency, or failing pod spikes.",
                target_route="/monitoring",
            )
        )

    if nodes_total == 0:
        score -= 30
        findings.append(
            AIFinding(
                severity="critical",
                category="Cluster Capacity",
                title="No Kubernetes nodes detected",
                evidence="0 nodes returned for the active cluster target.",
                recommendation="Verify cluster connectivity or agent heartbeats on the Cluster page.",
                target_route="/cluster",
            )
        )
    elif nodes_ready < nodes_total:
        not_ready = nodes_total - nodes_ready
        score -= min(35, not_ready * 20)
        findings.append(
            AIFinding(
                severity="critical",
                category="Node Health",
                title=f"{not_ready} node(s) not Ready",
                evidence=f"{nodes_ready}/{nodes_total} nodes report Ready condition.",
                recommendation="Inspect kubelet pressure conditions and events on affected nodes.",
                target_route="/cluster",
            )
        )

    if pods_unhealthy > 0:
        score -= min(35, pods_unhealthy * 10)
        bad_names = [
            p.get("name", "unknown")
            for p in pods
            if p.get("status") == "Failed"
            or (not p.get("ready", False) and p.get("status") != "Succeeded")
        ][:3]
        findings.append(
            AIFinding(
                severity="critical" if pods_unhealthy >= 2 else "warning",
                category="Pod Reliability",
                title=f"{pods_unhealthy} pod(s) unready or failing",
                evidence=f"Affected pods: {', '.join(bad_names)}",
                recommendation="Open AI Pod Triage on an affected pod to run ML log & event classification.",
                target_route="/pods",
            )
        )

    degraded_deps = [d for d in deployments if d.get("status") != "Healthy"]
    if degraded_deps:
        score -= min(25, len(degraded_deps) * 8)
        dep_names = ", ".join(d.get("name", "") for d in degraded_deps[:3])
        findings.append(
            AIFinding(
                severity="warning",
                category="Workload Availability",
                title=f"{len(degraded_deps)} deployment(s) degraded or progressing",
                evidence=f"Deployments needing attention: {dep_names}",
                recommendation="Review Revision History & Diagnostics or run a safe Rollback.",
                target_route=f"/applications/{degraded_deps[0].get('name', '')}",
            )
        )

    single_replica_deps = [
        d.get("name", "")
        for d in deployments
        if (d.get("replicas") or {}).get("desired", 0) == 1
        and d.get("status") == "Healthy"
    ]
    if single_replica_deps:
        score -= min(10, len(single_replica_deps) * 2)
        findings.append(
            AIFinding(
                severity="info",
                category="High Availability",
                title=f"{len(single_replica_deps)} deployment(s) running single replica",
                evidence=f"Single-pod deployments: {', '.join(single_replica_deps[:3])}",
                recommendation="Consider scaling critical services to >=2 replicas for zero-downtime restarts.",
                target_route="/applications",
            )
        )

    privileged_deps = [
        d.get("name", "")
        for d in deployments
        if d.get("run_as_non_root") is False
    ]
    if privileged_deps:
        score -= min(12, len(privileged_deps) * 4)
        findings.append(
            AIFinding(
                severity="warning",
                category="Security Posture",
                title=f"{len(privileged_deps)} deployment(s) omit runAsNonRoot enforcement",
                evidence=f"Flagged workloads: {', '.join(privileged_deps[:3])}",
                recommendation="Enable runAsNonRoot in Deployment specs whenever container images permit.",
                target_route="/applications",
            )
        )

    if warning_events > 0:
        score -= min(15, warning_events * 2)
        sample_reasons = ", ".join(
            sorted({e.get("reason", "Warning") for e in events if e.get("type") == "Warning"})[:4]
        )
        findings.append(
            AIFinding(
                severity="warning",
                category="Cluster Events",
                title=f"{warning_events} warning event(s) in namespace",
                evidence=f"Recent reasons: {sample_reasons}",
                recommendation="Inspect the Events feed to confirm warnings are not recurring.",
                target_route="/events",
            )
        )

    if not findings:
        findings.append(
            AIFinding(
                severity="info",
                category="Baseline",
                title="All observed workloads and nodes look nominal",
                evidence=f"{nodes_ready}/{nodes_total} nodes Ready, {dep_healthy}/{dep_total} deployments Healthy.",
                recommendation="Continue monitoring metrics and capacity quotas.",
                target_route="/monitoring",
            )
        )

    stats = AIClusterSummaryStats(
        nodes_total=nodes_total,
        nodes_ready=nodes_ready,
        deployments_total=dep_total,
        deployments_healthy=dep_healthy,
        pods_total=pods_total,
        pods_running=pods_running,
        pods_unhealthy=pods_unhealthy,
        warning_events=warning_events,
    )
    return max(0, min(100, score)), stats, findings


def get_cluster_insights(
    db: Session, cluster_id: int | None, user: User
) -> AIClusterInsightsResponse:
    _ensure_ai_enabled()
    cluster = resolve_cluster_mode(db, cluster_id, user)
    scope = cluster.name if cluster else "local-direct"

    nodes = provide_nodes(db, cluster_id, user).get("nodes", [])
    deployments = provide_deployments(db, cluster_id, user).get("deployments", [])
    pods = provide_pods(db, None, cluster_id, user).get("pods", [])
    events = provide_events(db, cluster_id, user).get("events", [])
    anomaly = _fetch_anomaly_report(db, cluster_id)

    score, stats, findings = _analyze_cluster_state(
        nodes, deployments, pods, events, anomaly=anomaly
    )
    summary = (
        f"Cluster '{scope}' health score is {score}/100: "
        f"{stats.nodes_ready}/{stats.nodes_total} nodes Ready, "
        f"{stats.deployments_healthy}/{stats.deployments_total} deployments Healthy, "
        f"{stats.pods_running}/{stats.pods_total} pods Running."
    )

    llm_summary = _call_llm_if_configured(
        "You are KubeDeploy's SRE Copilot. Summarize this Kubernetes cluster health concisely in 2 sentences using only the provided ML & telemetry metrics.",
        f"{summary}\nAnomaly: {anomaly.model_dump()}\nFindings: {[f.model_dump() for f in findings[:4]]}",
    )

    return AIClusterInsightsResponse(
        cluster_scope=scope,
        health_score=score,
        engine_mode="sklearn-ml+llm" if llm_summary else "sklearn-ml",
        summary=llm_summary or summary,
        stats=stats,
        anomaly=anomaly,
        findings=findings,
    )


def answer_cluster_question(
    db: Session, question: str, cluster_id: int | None, user: User
) -> AIAskResponse:
    _ensure_ai_enabled()
    nodes = provide_nodes(db, cluster_id, user).get("nodes", [])
    deployments = provide_deployments(db, cluster_id, user).get("deployments", [])
    pods = provide_pods(db, None, cluster_id, user).get("pods", [])
    events = provide_events(db, cluster_id, user).get("events", [])
    anomaly = _fetch_anomaly_report(db, cluster_id)

    score, stats, findings = _analyze_cluster_state(
        nodes, deployments, pods, events, anomaly=anomaly
    )
    intent, confidence = predict_intent(question)

    actions: list[AISuggestedAction] = []
    bullets: list[str] = []

    if intent == "troubleshooting":
        bad_pods = [
            p
            for p in pods
            if p.get("status") == "Failed"
            or (not p.get("ready", False) and p.get("status") != "Succeeded")
        ]
        bad_deps = [d for d in deployments if d.get("status") != "Healthy"]
        if bad_pods:
            bullets.append(
                f"Detected {len(bad_pods)} unready/failing pod(s): "
                + ", ".join(p.get("name", "") for p in bad_pods[:5])
                + "."
            )
            actions.append(
                AISuggestedAction(
                    label=f"Diagnose {bad_pods[0].get('name', 'Pod')}",
                    route=f"/pods/{bad_pods[0].get('name', '')}",
                )
            )
        if bad_deps:
            bullets.append(
                f"Degraded deployments: {', '.join(d.get('name', '') for d in bad_deps[:5])}."
            )
            actions.append(
                AISuggestedAction(
                    label=f"Inspect {bad_deps[0].get('name', 'App')}",
                    route=f"/applications/{bad_deps[0].get('name', '')}",
                )
            )
        if not bad_pods and not bad_deps:
            bullets.append("No failing pods or degraded deployments are currently detected.")
    elif intent == "capacity_nodes":
        bullets.append(
            f"Nodes ready: {stats.nodes_ready}/{stats.nodes_total}. "
            + ", ".join(
                f"{n.get('name')} ({n.get('status')}, CPU {n.get('cpu')}, Mem {n.get('memory')})"
                for n in nodes[:4]
            )
            + f" {anomaly.summary}"
        )
        actions.append(AISuggestedAction(label="Open Cluster Nodes", route="/cluster"))
        actions.append(AISuggestedAction(label="Open Monitoring", route="/monitoring"))
    elif intent == "security_audit":
        gitops_deps = [
            d.get("name") for d in deployments if (d.get("gitops") or {}).get("managed")
        ]
        hpa_deps = [d.get("name") for d in deployments if d.get("hpa")]
        non_root_gaps = [d.get("name") for d in deployments if d.get("run_as_non_root") is False]
        bullets.append(
            f"Security & guardrail posture: {len(non_root_gaps)} deployment(s) without runAsNonRoot, "
            f"{len(gitops_deps)} GitOps-managed, {len(hpa_deps)} HPA-autoscaled."
        )
        actions.append(AISuggestedAction(label="Review Settings & Security", route="/settings"))
    else:
        dep_list = ", ".join(
            f"{d.get('name')} ({(d.get('replicas') or {}).get('ready', 0)}/{(d.get('replicas') or {}).get('desired', 0)})"
            for d in deployments[:6]
        )
        bullets.append(
            f"Active summary (Health {score}/100): {stats.deployments_total} deployments ({dep_list or 'none'}), "
            f"{stats.pods_running}/{stats.pods_total} pods Running, {stats.warning_events} warning events."
        )
        actions.append(AISuggestedAction(label="Manage Applications", route="/applications"))

    ml_answer = " ".join(bullets)

    safe_deps = [
        {
            "name": d.get("name"),
            "status": d.get("status"),
            "replicas": d.get("replicas"),
            "images": d.get("images"),
            "gitops": (d.get("gitops") or {}).get("managed"),
            "hpa": bool(d.get("hpa")),
        }
        for d in deployments[:10]
    ]
    llm_answer = _call_llm_if_configured(
        "You are KubeDeploy's Kubernetes SRE Copilot. Answer the operator's question accurately using only the live sanitized cluster telemetry below.",
        f"Question: {question}\nML Intent: {intent} ({confidence})\nHealth Score: {score}/100\nAnomaly: {anomaly.summary}\nStats: {stats.model_dump()}\nDeployments: {safe_deps}\nFindings: {[f.model_dump() for f in findings[:5]]}",
    )

    if not actions:
        actions.append(AISuggestedAction(label="View Monitoring", route="/monitoring"))

    return AIAskResponse(
        question=question,
        engine_mode="sklearn-ml+llm" if llm_answer else "sklearn-ml",
        detected_intent=intent,
        intent_confidence=confidence,
        answer=llm_answer or ml_answer,
        health_score=score,
        related_findings=findings[:4],
        suggested_actions=actions[:3],
    )


_CLASS_GUIDANCE: dict[str, tuple[str, str, str]] = {
    "image_pull_error": (
        "Container image pull failure (ImagePullBackOff / ErrImagePull)",
        "Image pull or registry resolution failure detected in pod state or events.",
        "Verify the image repository and tag spelling or update to a valid non-root image tag.",
    ),
    "oom_killed": (
        "Container terminated due to memory exhaustion (OOMKilled / 137)",
        "Container memory exhaustion or exit code 137 signature detected.",
        "Increase memory_limit / memory_request or investigate application memory leaks.",
    ),
    "crash_loop": (
        "Container repeatedly crashing after startup (CrashLoopBackOff)",
        "Container crash/restart backoff signature detected in events or logs.",
        "Inspect previous container logs, startup command, or roll back to the last healthy revision.",
    ),
    "scheduling_quota": (
        "Scheduler resource or quota shortfall",
        "Node capacity or namespace ResourceQuota constraint detected.",
        "Lower pod resource requests, scale down idle replicas, or inspect cluster node capacity.",
    ),
    "probe_failure": (
        "Health probe failing (Readiness / Liveness)",
        "Probe failure or port refusal signature detected in events/logs.",
        "Verify container port matches the listening port and the health endpoint returns HTTP 200.",
    ),
    "config_error": (
        "Container configuration error (CreateContainerConfigError)",
        "Missing ConfigMap, Secret reference, or entrypoint executable detected.",
        "Check mounted ConfigMaps/Secrets and container command configuration.",
    ),
}


def _triage_signatures(
    events: list[dict[str, Any]],
    containers: list[dict[str, Any]],
    logs_text: str,
) -> tuple[str, float, list[str], list[str], list[str], list[AIFinding]]:
    combined_text = (
        logs_text
        + " "
        + " ".join(f"{e.get('reason', '')} {e.get('message', '')}" for e in events)
        + " "
        + " ".join(
            f"{c.get('reason', '')} {c.get('message', '')} {c.get('state', '')}"
            for c in containers
        )
    )
    ml_class, ml_conf = predict_incident_class(combined_text)

    root_causes: list[str] = []
    evidence: list[str] = []
    recommendations: list[str] = []
    findings: list[AIFinding] = []

    if ml_class in _CLASS_GUIDANCE:
        title, ev, rec = _CLASS_GUIDANCE[ml_class]
        root_causes.append(title)
        evidence.append(f"[ML={ml_class} ({ml_conf:.0%})] {ev}")
        recommendations.append(rec)
        findings.append(
            AIFinding(
                severity="warning" if ml_class == "scheduling_quota" else "critical",
                category="ML Incident Triage",
                title=title,
                evidence=f"Classified by scikit-learn TF-IDF+LogReg ({ml_conf:.0%} confidence).",
                recommendation=rec,
            )
        )

    return ml_class, ml_conf, root_causes, evidence, recommendations, findings


def analyze_deployment(
    db: Session, name: str, cluster_id: int | None, user: User
) -> AIAnalyzeResponse:
    _ensure_ai_enabled()
    diag = provide_deployment_diagnostics(db, name, cluster_id, user)
    events = diag.get("recent_events") or []
    pods = diag.get("pods") or []
    raw_findings = diag.get("findings") or []

    containers = []
    for pod in pods:
        containers.extend(pod.get("containers") or [])

    ml_class, ml_conf, root_causes, evidence, recommendations, findings = _triage_signatures(
        events, containers, ""
    )

    for text in raw_findings:
        if text not in evidence:
            evidence.append(str(text))

    gitops = diag.get("gitops") or {}
    hpa = diag.get("hpa")
    if gitops.get("managed"):
        recommendations.append(
            f"Managed by Argo CD ({gitops.get('application', 'GitOps')}); prefer GitOps Sync/Rollback over manual scaling."
        )
    if hpa:
        recommendations.append(
            f"Autoscaled by HPA '{hpa.get('name')}'; replica count is governed between {hpa.get('min_replicas')} and {hpa.get('max_replicas')}."
        )

    status = str(diag.get("status", "Unknown"))
    if not root_causes:
        if status == "Healthy":
            root_causes.append("Deployment is healthy with all desired replicas ready.")
            recommendations.append("No corrective intervention required.")
        else:
            root_causes.append(f"Deployment status is {status}; inspect pod logs for runtime errors.")
            recommendations.append("Check pod container logs or compare recent ReplicaSet revisions.")

    base_summary = (
        f"Deployment '{name}' is {status}. ML classification: {ml_class} ({ml_conf:.0%}). "
        f"Primary diagnosis: {root_causes[0]}"
    )
    llm_summary = _call_llm_if_configured(
        "You are KubeDeploy's Kubernetes SRE Copilot. Explain the root cause and fix clearly in 2-3 sentences.",
        f"Deployment: {name}\nStatus: {status}\nML Classification: {ml_class} ({ml_conf})\nRoot Causes: {root_causes}\nEvidence: {evidence[:6]}",
    )

    return AIAnalyzeResponse(
        resource_kind="Deployment",
        resource_name=name,
        status=status,
        engine_mode="sklearn-ml+llm" if llm_summary else "sklearn-ml",
        ml_classification=ml_class,
        ml_confidence=ml_conf,
        summary=llm_summary or base_summary,
        root_causes=root_causes,
        evidence=evidence[:8],
        recommendations=recommendations[:6],
        findings=findings,
    )


def analyze_pod(
    db: Session, name: str, cluster_id: int | None, user: User
) -> AIAnalyzeResponse:
    _ensure_ai_enabled()
    pod = provide_pod(db, name, cluster_id, user)
    events_resp = provide_events(db, cluster_id, user).get("events", [])
    pod_events = [
        e for e in events_resp if (e.get("resource") or {}).get("name") == name
    ]
    containers = pod.get("containers") or []

    logs_text = ""
    try:
        logs_resp = provide_pod_logs(
            db=db,
            name=name,
            tail_lines=80,
            container=containers[0].get("name") if containers else None,
            previous=False,
            cluster_id=cluster_id,
            user=user,
        )
        logs_text = str(logs_resp.get("logs") or "")[:3000]
    except Exception:
        logs_text = ""

    ml_class, ml_conf, root_causes, evidence, recommendations, findings = _triage_signatures(
        pod_events, containers, logs_text
    )

    restarts = sum(int(c.get("restart_count") or 0) for c in containers)
    if restarts > 0:
        evidence.append(f"Total container restarts recorded: {restarts}.")
    if pod.get("reason"):
        evidence.append(f"Pod reason: {pod.get('reason')}.")

    status = str(pod.get("status", "Unknown"))
    if not root_causes:
        if status == "Running" and pod.get("ready"):
            root_causes.append("Pod is Running and passes readiness checks.")
            recommendations.append("No remediation needed.")
        else:
            root_causes.append(f"Pod is in state '{status}' (ready={pod.get('ready')}).")
            recommendations.append("Review container logs and Warning events on this pod.")

    base_summary = f"Pod '{name}' is {status} (ML={ml_class}, {ml_conf:.0%}). {root_causes[0]}"
    llm_summary = _call_llm_if_configured(
        "You are KubeDeploy's Kubernetes Pod Triage Copilot. Summarize what is happening and the top fix in 2-3 sentences.",
        f"Pod: {name}\nStatus: {status}\nML Class: {ml_class} ({ml_conf})\nRoot Causes: {root_causes}\nEvidence: {evidence[:6]}",
    )

    return AIAnalyzeResponse(
        resource_kind="Pod",
        resource_name=name,
        status=status,
        engine_mode="sklearn-ml+llm" if llm_summary else "sklearn-ml",
        ml_classification=ml_class,
        ml_confidence=ml_conf,
        summary=llm_summary or base_summary,
        root_causes=root_causes,
        evidence=evidence[:8],
        recommendations=recommendations[:6],
        findings=findings,
    )


def generate_application_spec(prompt: str) -> AIGenerateSpecResponse:
    _ensure_ai_enabled()
    lower = prompt.lower()

    # Optional LLM structured spec generation when an LLM provider is configured
    llm_raw = _call_llm_if_configured(
        (
            "You generate Kubernetes Deployment specs for KubeDeploy as STRICT valid JSON only (no markdown fences). "
            'Return JSON object with keys: name (lowercase DNS-1123), image, replicas (1-10), port (1-65535), '
            'cpu_request, memory_request, cpu_limit, memory_limit, run_as_non_root (bool), create_service (bool), rationale (list of strings).'
        ),
        prompt,
    )
    if llm_raw:
        try:
            cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", llm_raw.strip())
            parsed = json.loads(cleaned)
            rationale_raw = parsed.pop("rationale", None)
            spec = ApplicationCreateRequest(**parsed)
            rationale = (
                [str(r) for r in rationale_raw][:5]
                if isinstance(rationale_raw, list) and rationale_raw
                else ["Generated and guardrail-validated via configured Generative LLM."]
            )
            return AIGenerateSpecResponse(
                engine_mode="sklearn-ml+llm",
                spec=spec,
                rationale=rationale,
            )
        except Exception:
            logger.debug("LLM spec JSON did not validate; falling back to scikit-learn ML generator")

    profile_key, profile_conf = predict_workload_profile(prompt)
    preset = _PROFILE_PRESETS.get(profile_key, _PROFILE_PRESETS["nginx_web"])

    selected: _SpecFields = {
        **preset,
        "replicas": 1,
        "create_service": True,
    }
    rationale: list[str] = [
        f"ML profile classifier matched '{profile_key}' ({profile_conf:.0%} confidence) using image '{preset['image']}'."
    ]

    rep_match = re.search(
        r"\b([1-9]|10)\s*(?:replica|replicas|pod|pods|instance|instances)\b", lower
    )
    if rep_match:
        selected["replicas"] = int(rep_match.group(1))
        rationale.append(f"Set replica count to {selected['replicas']}.")
    elif any(k in lower for k in ("high availability", "ha ", "ha,", "production")):
        selected["replicas"] = 3
        rationale.append("Selected 3 replicas for high availability.")

    port_match = re.search(r"\bport\s+([0-9]{2,5})\b", lower)
    if port_match:
        port_num = int(port_match.group(1))
        if 1 <= port_num <= 65535:
            selected["port"] = port_num
            rationale.append(f"Configured container & service port {port_num}.")

    img_match = re.search(
        r"\b(?:image|using)\s+([a-zA-Z0-9][a-zA-Z0-9._/-]*:[a-zA-Z0-9._-]+)\b",
        prompt,
    )
    if img_match:
        selected["image"] = img_match.group(1)
        rationale.append(f"Applied requested container image '{selected['image']}'.")

    mem_match = re.search(r"\b([1-9][0-9]{1,3})(mi|gi)\b", lower)
    if mem_match:
        unit = "Gi" if mem_match.group(2) == "gi" else "Mi"
        val = int(mem_match.group(1))
        if unit == "Gi" and val <= 4:
            selected["memory_limit"] = f"{val}Gi"
            selected["memory_request"] = f"{max(128, val * 512)}Mi"
            rationale.append(f"Sized memory limit to {selected['memory_limit']}.")
        elif unit == "Mi" and 32 <= val <= 4096:
            selected["memory_limit"] = f"{val}Mi"
            selected["memory_request"] = f"{max(32, val // 2)}Mi"
            rationale.append(f"Sized memory limit to {selected['memory_limit']}.")

    name_match = re.search(
        r"\b(?:named|called|name)\s+([a-z0-9](?:[-a-z0-9]{0,30}[a-z0-9])?)\b", lower
    )
    if name_match:
        selected["name"] = name_match.group(1)
        rationale.append(f"Named application '{selected['name']}'.")

    if "no service" in lower:
        selected["create_service"] = False
        rationale.append("Disabled ClusterIP Service creation as requested.")

    validated_spec = ApplicationCreateRequest(**selected)
    return AIGenerateSpecResponse(
        engine_mode="sklearn-ml",
        spec=validated_spec,
        rationale=rationale,
    )

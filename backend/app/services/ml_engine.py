from functools import lru_cache
from typing import Any

import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

# Labeled training corpus for Kubernetes pod/deployment failure diagnostics
_INCIDENT_SAMPLES: list[tuple[str, str]] = [
    ("ImagePullBackOff Back-off pulling image failed", "image_pull_error"),
    ("ErrImagePull failed to resolve reference manifest unknown", "image_pull_error"),
    ("pull access denied repository does not exist image pull error", "image_pull_error"),
    ("rpc error code Unknown failed to pull image tag not found", "image_pull_error"),
    ("OOMKilled exit code 137 container exceeded memory limit", "oom_killed"),
    ("out of memory killed process memory cgroup limit reached", "oom_killed"),
    ("terminated reason OOMKilled memory exhaustion fatal error", "oom_killed"),
    ("MemoryPressure container killed by kernel oom killer 137", "oom_killed"),
    ("CrashLoopBackOff back-off restarting failed container", "crash_loop"),
    ("container exited with status 1 crash loop error panic traceback", "crash_loop"),
    ("restarted 5 times BackOff failed startup entrypoint crash", "crash_loop"),
    ("unhandled exception exiting code 1 CrashLoopBackOff", "crash_loop"),
    ("FailedScheduling 0/2 nodes available Insufficient cpu", "scheduling_quota"),
    ("Insufficient memory pod pending exceeded quota ResourceQuota", "scheduling_quota"),
    ("nodes had untolerated taint node affinity failed scheduling", "scheduling_quota"),
    ("forbidden exceeded quota pods cpu limits limitrange", "scheduling_quota"),
    ("Readiness probe failed HTTP probe failed statuscode 500", "probe_failure"),
    ("Liveness probe failed connection refused dialing port unhealthy", "probe_failure"),
    ("container failed liveness probe will be restarted timeout", "probe_failure"),
    ("probe errored context deadline exceeded connection refused", "probe_failure"),
    ("CreateContainerConfigError secret configmap key not found", "config_error"),
    ("invalid environment variable missing configmap mount error", "config_error"),
    ("RunContainerError failed to start container executable not found", "config_error"),
    ("container running healthy ready 1/1 started listening port", "healthy"),
    ("Successfully pulled image Created container Started container", "healthy"),
    ("pod running passes readiness checks zero restarts nominal", "healthy"),
]

# Labeled training corpus for operator Copilot question intent classification
_INTENT_SAMPLES: list[tuple[str, str]] = [
    ("why are pods failing right now", "troubleshooting"),
    ("which containers are crashing or in error state", "troubleshooting"),
    ("diagnose degraded deployment issues and errors", "troubleshooting"),
    ("what is broken in the cluster", "troubleshooting"),
    ("check crashloopbackoff or image pull errors", "troubleshooting"),
    ("summarize cluster node capacity cpu and memory", "capacity_nodes"),
    ("how much ram and cpu is available on nodes", "capacity_nodes"),
    ("check resource quota usage and node health", "capacity_nodes"),
    ("show cluster nodes and ready status", "capacity_nodes"),
    ("audit cluster security posture and rbac risks", "security_audit"),
    ("check runAsNonRoot gitops and hpa guardrails", "security_audit"),
    ("are there any security warnings or policy issues", "security_audit"),
    ("review owasp and container privilege status", "security_audit"),
    ("list active deployments and replica counts", "workload_status"),
    ("what applications are currently running", "workload_status"),
    ("give me a summary of workloads and images", "workload_status"),
    ("how healthy are all services and pods", "workload_status"),
]

# Labeled training corpus for natural-language workload profile classification
_WORKLOAD_PROFILE_SAMPLES: list[tuple[str, str]] = [
    ("deploy nginx web server frontend static html website", "nginx_web"),
    ("create unprivileged web proxy frontend serving port 8080", "nginx_web"),
    ("launch react static site or nginx landing container", "nginx_web"),
    ("deploy redis cache in memory key value store", "redis_cache"),
    ("create redis caching database for session storage", "redis_cache"),
    ("fast memory cache service using redis alpine", "redis_cache"),
    ("deploy python fastapi backend microservice api", "python_api"),
    ("create flask or django python web api server", "python_api"),
    ("python rest backend service listening on port 8000", "python_api"),
    ("deploy node express typescript api backend", "node_service"),
    ("create nodejs nextjs microservice listening on port 3000", "node_service"),
    ("javascript backend server running node alpine", "node_service"),
]


class _MLRegistry:
    def __init__(self) -> None:
        self.incident_model = self._train_text_classifier(_INCIDENT_SAMPLES)
        self.intent_model = self._train_text_classifier(_INTENT_SAMPLES)
        self.profile_model = self._train_text_classifier(_WORKLOAD_PROFILE_SAMPLES)

    @staticmethod
    def _train_text_classifier(samples: list[tuple[str, str]]) -> Pipeline:
        texts = [text for text, _ in samples]
        labels = [label for _, label in samples]
        clf = LogisticRegression(max_iter=400)
        if "alpha" in clf.get_params():
            clf.set_params(alpha=1.0 / 3.0)
        else:
            clf.set_params(C=3.0)
        pipeline = Pipeline(
            [
                ("tfidf", TfidfVectorizer(ngram_range=(1, 2), lowercase=True)),
                ("clf", clf),
            ]
        )
        pipeline.fit(texts, labels)
        return pipeline


@lru_cache(maxsize=1)
def get_ml_registry() -> _MLRegistry:
    return _MLRegistry()


def predict_incident_class(text: str) -> tuple[str, float]:
    cleaned = text.strip()
    if not cleaned:
        return "healthy", 0.5
    model = get_ml_registry().incident_model
    probs = model.predict_proba([cleaned])[0]
    classes = model.classes_
    best_idx = int(np.argmax(probs))
    return str(classes[best_idx]), round(float(probs[best_idx]), 3)


def predict_intent(question: str) -> tuple[str, float]:
    model = get_ml_registry().intent_model
    probs = model.predict_proba([question.strip()])[0]
    classes = model.classes_
    best_idx = int(np.argmax(probs))
    return str(classes[best_idx]), round(float(probs[best_idx]), 3)


def predict_workload_profile(prompt: str) -> tuple[str, float]:
    model = get_ml_registry().profile_model
    probs = model.predict_proba([prompt.strip()])[0]
    classes = model.classes_
    best_idx = int(np.argmax(probs))
    return str(classes[best_idx]), round(float(probs[best_idx]), 3)


def detect_telemetry_anomalies(
    samples: list[dict[str, Any]],
) -> dict[str, Any]:
    """
    Runs scikit-learn IsolationForest over recent MonitoringSample rows to detect
    anomalous CPU, memory, API latency, or 5xx error spikes.
    """
    if len(samples) < 5:
        return {
            "model": "IsolationForest(insufficient-history)",
            "sample_count": len(samples),
            "anomaly_detected": False,
            "anomaly_score": 0.0,
            "summary": f"Collecting telemetry baseline ({len(samples)}/5 samples needed for IsolationForest).",
        }

    # Reverse chronological list -> chronological matrix
    ordered = list(reversed(samples))
    matrix = np.array(
        [
            [
                float(s.get("cpu_utilization_pct") or 0.0),
                float(s.get("memory_utilization_pct") or 0.0),
                float(s.get("api_error_rate_pct") or 0.0),
                float(s.get("api_avg_latency_ms") or 0.0),
                float(s.get("restarts_total") or 0.0),
            ]
            for s in ordered
        ],
        dtype=float,
    )

    detector = IsolationForest(
        contamination=0.15,
        random_state=42,
        n_estimators=80,
    )
    preds = detector.fit_predict(matrix)
    scores = detector.decision_function(matrix)

    latest_pred = int(preds[-1])
    latest_score = round(float(scores[-1]), 3)
    is_anomaly = latest_pred == -1

    latest = ordered[-1]
    summary = (
        f"IsolationForest flagged latest telemetry sample as anomalous (score={latest_score}, "
        f"CPU={latest.get('cpu_utilization_pct') or 0}%, Mem={latest.get('memory_utilization_pct') or 0}%, "
        f"Restarts={latest.get('restarts_total') or 0})."
        if is_anomaly
        else f"IsolationForest reports telemetry within nominal baseline across {len(ordered)} samples (score={latest_score})."
    )

    return {
        "model": "sklearn.IsolationForest",
        "sample_count": len(ordered),
        "anomaly_detected": is_anomaly,
        "anomaly_score": latest_score,
        "summary": summary,
    }

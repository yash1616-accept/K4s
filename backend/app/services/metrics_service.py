from collections import defaultdict
import threading
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.cluster import Cluster, OperationJob


class _MetricsStore:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._counts: dict[tuple[str, str, str], int] = defaultdict(int)
        self._duration_sums: dict[tuple[str, str], float] = defaultdict(float)
        self._duration_counts: dict[tuple[str, str], int] = defaultdict(int)
        self._total_requests = 0
        self._error_requests = 0
        self._total_duration_seconds = 0.0

    def observe(
        self, method: str, path: str, status_code: int, duration_seconds: float
    ) -> None:
        status_str = str(status_code)
        with self._lock:
            self._counts[(method, path, status_str)] += 1
            self._duration_sums[(method, path)] += duration_seconds
            self._duration_counts[(method, path)] += 1
            self._total_requests += 1
            self._total_duration_seconds += duration_seconds
            if status_code >= 500:
                self._error_requests += 1

    def summary(self) -> dict[str, Any]:
        with self._lock:
            total = self._total_requests
            errors = self._error_requests
            avg_ms = (
                (self._total_duration_seconds / total) * 1000.0 if total > 0 else 0.0
            )
            err_pct = (errors / total) * 100.0 if total > 0 else 0.0
            return {
                "total_requests": total,
                "error_requests": errors,
                "error_rate_pct": round(err_pct, 2),
                "avg_latency_ms": round(avg_ms, 2),
            }

    def snapshot_counters(
        self,
    ) -> tuple[
        dict[tuple[str, str, str], int],
        dict[tuple[str, str], float],
        dict[tuple[str, str], int],
    ]:
        with self._lock:
            return (
                dict(self._counts),
                dict(self._duration_sums),
                dict(self._duration_counts),
            )


metrics_store = _MetricsStore()


def _escape_label(value: str) -> str:
    return value.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n")


def render_prometheus_metrics(db: Session) -> str:
    counts, duration_sums, duration_counts = metrics_store.snapshot_counters()
    lines: list[str] = [
        "# HELP kubedeploy_http_requests_total Total HTTP requests handled by KubeDeploy API",
        "# TYPE kubedeploy_http_requests_total counter",
    ]
    for (method, path, status_code), val in sorted(counts.items()):
        lines.append(
            f'kubedeploy_http_requests_total{{method="{_escape_label(method)}",'
            f'path="{_escape_label(path)}",status_code="{status_code}"}} {val}'
        )

    lines.extend(
        [
            "# HELP kubedeploy_http_request_duration_seconds_sum Sum of HTTP request durations in seconds",
            "# TYPE kubedeploy_http_request_duration_seconds_sum counter",
        ]
    )
    for (method, path), val in sorted(duration_sums.items()):
        lines.append(
            f'kubedeploy_http_request_duration_seconds_sum{{method="{_escape_label(method)}",'
            f'path="{_escape_label(path)}"}} {val:.6f}'
        )

    lines.extend(
        [
            "# HELP kubedeploy_http_request_duration_seconds_count Count of HTTP request duration observations",
            "# TYPE kubedeploy_http_request_duration_seconds_count counter",
        ]
    )
    for (method, path), val in sorted(duration_counts.items()):
        lines.append(
            f'kubedeploy_http_request_duration_seconds_count{{method="{_escape_label(method)}",'
            f'path="{_escape_label(path)}"}} {val}'
        )

    cluster_rows = db.execute(
        select(Cluster.status, func.count(Cluster.id)).group_by(Cluster.status)
    ).all()
    lines.extend(
        [
            "# HELP kubedeploy_clusters_total Registered clusters by status",
            "# TYPE kubedeploy_clusters_total gauge",
        ]
    )
    for status_name, cnt in cluster_rows:
        lines.append(
            f'kubedeploy_clusters_total{{status="{_escape_label(status_name)}"}} {cnt}'
        )

    job_rows = db.execute(
        select(OperationJob.status, func.count(OperationJob.id)).group_by(
            OperationJob.status
        )
    ).all()
    lines.extend(
        [
            "# HELP kubedeploy_operation_jobs_total Persistent operation jobs by status",
            "# TYPE kubedeploy_operation_jobs_total gauge",
        ]
    )
    for status_name, cnt in job_rows:
        lines.append(
            f'kubedeploy_operation_jobs_total{{status="{_escape_label(status_name)}"}} {cnt}'
        )

    return "\n".join(lines) + "\n"

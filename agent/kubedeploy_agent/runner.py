import logging
import signal
import time

from kubedeploy_agent.client import ControlPlaneClient
from kubedeploy_agent.config import AgentConfig
from kubedeploy_agent.k8s_executor import (
    MUTATING_OPERATIONS,
    collect_snapshot,
    execute_typed_operation,
    load_k8s_clients,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("kubedeploy-agent")


def run_once(
    cfg: AgentConfig,
    cp: ControlPlaneClient,
    core_api,
    apps_api,
) -> None:
    snapshot = collect_snapshot(core_api, apps_api, cfg.namespace)
    cp.send_heartbeat(kubernetes_version=snapshot.get("kubernetes_version"))
    cp.push_snapshot(snapshot)

    job = cp.claim_job(cfg.lease_owner)
    if job:
        job_id = job["id"]
        try:
            result = execute_typed_operation(
                operation_type=job["operation_type"],
                payload=job["payload"],
                core_api=core_api,
                apps_api=apps_api,
                default_namespace=cfg.namespace,
            )
            cp.report_job_result(job_id, "succeeded", result=result)
            # Refresh snapshot immediately after mutation
            if job["operation_type"] in MUTATING_OPERATIONS:
                cp.push_snapshot(collect_snapshot(core_api, apps_api, cfg.namespace))
        except Exception as exc:
            logger.exception("Operation job %s failed", job_id)
            cp.report_job_result(job_id, "failed", error_message=str(exc))


def main() -> None:
    cfg = AgentConfig.from_env()
    core_api, apps_api = load_k8s_clients(
        in_cluster=cfg.in_cluster,
        kubeconfig_path=cfg.kubeconfig_path,
        kube_context=cfg.kube_context,
    )
    cp = ControlPlaneClient(
        base_url=cfg.control_plane_url,
        agent_token=cfg.agent_token,
        verify_tls=cfg.verify_tls,
    )

    if not cp.agent_token:
        if not cfg.enrollment_token:
            raise SystemExit("Either AGENT_TOKEN or ENROLLMENT_TOKEN must be provided")
        while True:
            try:
                snap = collect_snapshot(core_api, apps_api, cfg.namespace)
                cp.enroll(cfg.enrollment_token, snap.get("kubernetes_version"))
                logger.info("Agent enrolled successfully")
                break
            except Exception as exc:
                logger.warning("Enrollment failed (%s); retrying in 5s", exc)
                time.sleep(5)

    backoff = cfg.poll_interval_seconds
    while True:
        try:
            run_once(cfg, cp, core_api, apps_api)
            backoff = cfg.poll_interval_seconds
        except KeyboardInterrupt:
            logger.info("Agent stopped cleanly by user.")
            return
        except Exception as exc:
            logger.warning("Control plane sync error (%s); retrying in %ss", exc, backoff)
            time.sleep(backoff)
            backoff = min(backoff * 2, 30)
            continue
        time.sleep(cfg.poll_interval_seconds)


def _handle_sigterm(_signum, _frame) -> None:
    raise KeyboardInterrupt


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, _handle_sigterm)
    try:
        main()
    except KeyboardInterrupt:
        logger.info("Agent stopped cleanly.")

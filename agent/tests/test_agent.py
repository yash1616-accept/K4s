from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from kubedeploy_agent.k8s_executor import collect_snapshot, execute_typed_operation


def test_rejects_disallowed_operation():
    core_api = MagicMock()
    apps_api = MagicMock()

    with pytest.raises(ValueError, match="not in the agent allowlist"):
        execute_typed_operation(
            operation_type="EXEC_SHELL",
            payload={"cmd": "rm -rf /"},
            core_api=core_api,
            apps_api=apps_api,
            default_namespace="workloads",
        )


def test_scale_deployment_validates_bounds_and_patches():
    core_api = MagicMock()
    apps_api = MagicMock()
    apps_api.patch_namespaced_deployment_scale.return_value = SimpleNamespace(
        spec=SimpleNamespace(replicas=3)
    )

    result = execute_typed_operation(
        operation_type="SCALE_DEPLOYMENT",
        payload={"name": "demo-nginx", "replicas": 3},
        core_api=core_api,
        apps_api=apps_api,
        default_namespace="workloads",
    )
    assert result["desired_replicas"] == 3
    apps_api.patch_namespaced_deployment_scale.assert_called_once()

    with pytest.raises(ValueError, match="between 0 and 10"):
        execute_typed_operation(
            operation_type="SCALE_DEPLOYMENT",
            payload={"name": "demo-nginx", "replicas": 99},
            core_api=core_api,
            apps_api=apps_api,
            default_namespace="workloads",
        )


def test_get_pod_logs_returns_logs():
    core_api = MagicMock()
    apps_api = MagicMock()
    core_api.read_namespaced_pod_log.return_value = "2026-12-13T10:00:00Z nginx ready"

    result = execute_typed_operation(
        operation_type="GET_POD_LOGS",
        payload={"name": "demo-nginx-abc", "tail_lines": 50},
        core_api=core_api,
        apps_api=apps_api,
        default_namespace="workloads",
    )
    assert "nginx ready" in result["logs"]


def test_collect_snapshot_builds_bounded_payload():
    core_api = MagicMock()
    apps_api = MagicMock()
    core_api.list_node.return_value = SimpleNamespace(
        items=[
            SimpleNamespace(
                metadata=SimpleNamespace(name="node-1", labels={}),
                status=SimpleNamespace(
                    conditions=[SimpleNamespace(type="Ready", status="True")],
                    node_info=SimpleNamespace(
                        kubelet_version="v1.37.0",
                        os_image="Debian",
                        architecture="amd64",
                    ),
                    capacity={"cpu": "4", "memory": "8Gi"},
                ),
            )
        ]
    )
    apps_api.list_namespaced_deployment.return_value = SimpleNamespace(items=[])
    core_api.list_namespaced_pod.return_value = SimpleNamespace(items=[])
    core_api.list_namespaced_service.return_value = SimpleNamespace(items=[])
    core_api.list_namespaced_event.return_value = SimpleNamespace(items=[])

    snap = collect_snapshot(core_api, apps_api, "workloads")
    assert snap["kubernetes_version"] == "v1.37.0"
    assert snap["summary"]["nodes_total"] == 1
    assert snap["summary"]["nodes_ready"] == 1


def test_create_application_blocks_sensitive_env_and_creates_safe_workload():
    core_api = MagicMock()
    apps_api = MagicMock()

    with pytest.raises(ValueError, match="Sensitive env var"):
        execute_typed_operation(
            operation_type="CREATE_APPLICATION",
            payload={
                "name": "sample-web",
                "image": "nginxinc/nginx-unprivileged:alpine",
                "env": [{"name": "DB_PASSWORD", "value": "1234"}],
            },
            core_api=core_api,
            apps_api=apps_api,
            default_namespace="workloads",
        )

    res = execute_typed_operation(
        operation_type="CREATE_APPLICATION",
        payload={
            "name": "sample-web",
            "image": "nginxinc/nginx-unprivileged:alpine",
            "replicas": 2,
            "port": 8080,
            "env": [{"name": "APP_ENV", "value": "production"}],
            "create_service": True,
        },
        core_api=core_api,
        apps_api=apps_api,
        default_namespace="workloads",
    )
    assert res["deployment"] == "sample-web"
    assert res["service_created"] is True
    apps_api.create_namespaced_deployment.assert_called_once()
    core_api.create_namespaced_service.assert_called_once()


def test_blocks_direct_mutation_on_argocd_managed_deployment():
    core_api = MagicMock()
    apps_api = MagicMock()
    apps_api.read_namespaced_deployment.return_value = SimpleNamespace(
        metadata=SimpleNamespace(
            labels={"argocd.argoproj.io/instance": "demo-gitops"},
            annotations={},
        )
    )

    with pytest.raises(ValueError, match="managed by Argo CD"):
        execute_typed_operation(
            operation_type="RESTART_APPLICATION",
            payload={"name": "demo-nginx"},
            core_api=core_api,
            apps_api=apps_api,
            default_namespace="workloads",
        )


def test_argocd_sync_patches_application_object():
    core_api = MagicMock()
    apps_api = MagicMock()
    custom_api = MagicMock()

    res = execute_typed_operation(
        operation_type="ARGOCD_SYNC",
        payload={"name": "demo-gitops", "argocd_namespace": "argocd", "username": "admin"},
        core_api=core_api,
        apps_api=apps_api,
        default_namespace="workloads",
        custom_api=custom_api,
    )
    assert res["application"] == "demo-gitops"
    custom_api.patch_namespaced_custom_object.assert_called_once()

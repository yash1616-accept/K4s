from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.dependencies import get_current_user
from app.core.security import hash_password
from app.db.session import Base, get_db
from app.main import app
from app.models.cluster import Cluster, ClusterSnapshot, MonitoringSample
from app.models.user import User

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    expire_on_commit=False,
)

client = TestClient(app)


@pytest.fixture()
def db_session():
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    admin = User(
        username="lifecycle-admin",
        email="lifecycle-admin@example.com",
        hashed_password=hash_password("SuperSecretPass123!"),
        role="admin",
        is_active=True,
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)

    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: admin

    yield db, admin

    app.dependency_overrides.clear()
    db.close()
    Base.metadata.drop_all(bind=engine)


def test_create_application_validates_guardrails(db_session):
    resp_secret = client.post(
        "/api/deployments",
        json={
            "name": "my-app",
            "image": "nginxinc/nginx-unprivileged:alpine",
            "env": [{"name": "API_TOKEN", "value": "plain-secret"}],
        },
    )
    assert resp_secret.status_code == 422

    resp_bad_res = client.post(
        "/api/deployments",
        json={
            "name": "my-app",
            "image": "nginxinc/nginx-unprivileged:alpine",
            "cpu_request": "500m",
            "cpu_limit": "100m",
        },
    )
    assert resp_bad_res.status_code == 422


@patch("app.services.deployment_service.get_core_api")
@patch("app.services.deployment_service.get_apps_api")
def test_create_restart_and_delete_application_direct(
    mock_apps_api, mock_core_api, db_session
):
    apps = MagicMock()
    core = MagicMock()
    mock_apps_api.return_value = apps
    mock_core_api.return_value = core

    fake_dep = SimpleNamespace(
        metadata=SimpleNamespace(
            name="web-app",
            namespace="workloads",
            labels={"app": "web-app"},
            annotations={"deployment.kubernetes.io/revision": "1"},
            generation=1,
            creation_timestamp=None,
            uid="dep-uid-1",
        ),
        spec=SimpleNamespace(
            replicas=2,
            strategy=SimpleNamespace(type="RollingUpdate"),
            template=SimpleNamespace(
                spec=SimpleNamespace(
                    security_context=SimpleNamespace(run_as_non_root=True),
                    containers=[
                        SimpleNamespace(
                            name="web-app",
                            image="nginxinc/nginx-unprivileged:alpine",
                            ports=[SimpleNamespace(container_port=8080)],
                            resources=SimpleNamespace(
                                requests={"cpu": "50m", "memory": "64Mi"},
                                limits={"cpu": "250m", "memory": "256Mi"},
                            ),
                            env=[],
                            security_context=SimpleNamespace(run_as_non_root=True),
                        )
                    ],
                )
            ),
        ),
        status=SimpleNamespace(
            ready_replicas=2,
            available_replicas=2,
            updated_replicas=2,
            observed_generation=1,
            conditions=[],
        ),
    )
    apps.create_namespaced_deployment.return_value = fake_dep
    apps.read_namespaced_deployment.return_value = fake_dep
    apps.patch_namespaced_deployment.return_value = fake_dep

    res_create = client.post(
        "/api/deployments",
        json={
            "name": "web-app",
            "image": "nginxinc/nginx-unprivileged:alpine",
            "replicas": 2,
            "port": 8080,
            "env": [{"name": "APP_MODE", "value": "standard"}],
        },
    )
    assert res_create.status_code == 201
    assert res_create.json()["deployment"] == "web-app"
    assert res_create.json()["service_created"] is True

    res_restart = client.post("/api/deployments/web-app/restart")
    assert res_restart.status_code == 202

    res_del_no_confirm = client.delete("/api/deployments/web-app")
    assert res_del_no_confirm.status_code == 400

    res_del = client.delete("/api/deployments/web-app?confirm=true")
    assert res_del.status_code == 200
    assert res_del.json()["service_deleted"] is True


def test_gitops_and_hpa_ownership_guards_on_agent_cluster(db_session):
    db, admin = db_session
    cluster = Cluster(
        name="prod-eu",
        namespace="workloads",
        mode="agent",
        status="online",
        owner_id=admin.id,
    )
    db.add(cluster)
    db.commit()
    db.refresh(cluster)

    import json

    snap = ClusterSnapshot(
        cluster_id=cluster.id,
        deployments_json=json.dumps(
            [
                {
                    "name": "gitops-app",
                    "namespace": "workloads",
                    "status": "Healthy",
                    "replicas": {"desired": 2, "ready": 2, "available": 2, "updated": 2},
                    "images": ["nginx:1.27-alpine"],
                    "labels": {"argocd.argoproj.io/instance": "gitops-app"},
                    "gitops": {
                        "managed": True,
                        "provider": "argocd",
                        "application": "gitops-app",
                    },
                    "hpa": None,
                },
                {
                    "name": "hpa-app",
                    "namespace": "workloads",
                    "status": "Healthy",
                    "replicas": {"desired": 2, "ready": 2, "available": 2, "updated": 2},
                    "images": ["nginx:1.27-alpine"],
                    "labels": {},
                    "gitops": {"managed": False, "provider": None, "application": None},
                    "hpa": {
                        "name": "hpa-app-hpa",
                        "min_replicas": 2,
                        "max_replicas": 5,
                    },
                },
            ]
        ),
    )
    db.add(snap)
    db.commit()

    # Argo CD-managed app rejects direct restart/delete/scale
    res_gitops = client.post(f"/api/deployments/gitops-app/restart?cluster_id={cluster.id}")
    assert res_gitops.status_code == 409
    assert "Argo CD" in res_gitops.json()["detail"]

    # HPA-managed app rejects manual scale
    res_hpa = client.post(
        f"/api/deployments/hpa-app/scale?cluster_id={cluster.id}",
        json={"replicas": 4},
    )
    assert res_hpa.status_code == 409
    assert "HPA" in res_hpa.json()["detail"]

    # Diagnostics works cleanly from snapshot
    res_diag = client.get(
        f"/api/deployments/gitops-app/diagnostics?cluster_id={cluster.id}"
    )
    assert res_diag.status_code == 200
    assert res_diag.json()["gitops"]["managed"] is True


def test_metrics_and_monitoring_summary_and_gitops(db_session):
    db, admin = db_session
    # Trigger health check so HTTP metrics record an entry
    assert client.get("/api/health").status_code == 200

    metrics_res = client.get("/metrics")
    assert metrics_res.status_code == 200
    assert "kubedeploy_http_requests_total" in metrics_res.text

    with (
        patch("app.services.monitoring_service.list_nodes") as m_nodes,
        patch("app.services.monitoring_service.list_deployments") as m_deps,
        patch("app.services.monitoring_service.list_pods") as m_pods,
        patch(
            "app.services.monitoring_service._collect_direct_metrics_server"
        ) as m_ms,
        patch("app.services.monitoring_service._collect_direct_hpas") as m_hpa,
        patch("app.services.monitoring_service._collect_direct_quota") as m_quota,
    ):
        m_nodes.return_value = {"nodes": [{"name": "n1", "status": "Ready"}]}
        m_deps.return_value = {
            "deployments": [
                {
                    "name": "demo-nginx",
                    "status": "Healthy",
                    "replicas": {"desired": 2, "ready": 2},
                }
            ]
        }
        m_pods.return_value = {
            "pods": [{"name": "demo-nginx-1", "status": "Running", "restart_count": 1}]
        }
        m_ms.return_value = (False, [], [])
        m_hpa.return_value = []
        m_quota.return_value = {"name": "workloads-quota", "hard": {"pods": "20"}, "used": {"pods": "1"}}

        mon_res = client.get("/api/monitoring/summary")
        assert mon_res.status_code == 200
        body = mon_res.json()
        assert body["metrics_server_available"] is False
        assert body["cpu_utilization_pct"] is None
        assert body["health"]["restarts_total"] == 1
        assert body["quota"]["name"] == "workloads-quota"
        assert len(body["history"]) == 1
        assert db.query(MonitoringSample).count() == 1

    # Optional Argo CD returns clean disabled state by default
    gitops_res = client.get("/api/gitops/applications")
    assert gitops_res.status_code == 200
    assert gitops_res.json()["enabled"] is False
    assert gitops_res.json()["applications"] == []

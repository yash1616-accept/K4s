import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.rate_limit import rate_limiter
from app.core.security import create_access_token, hash_password
from app.db.session import Base, get_db
from app.main import app
from app.models.cluster import MonitoringSample
from app.models.user import User
from app.services import ai_service
from app.services.ml_engine import detect_telemetry_anomalies, predict_incident_class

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
def auth_context():
    client.cookies.clear()
    rate_limiter.reset()
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    dev = User(
        username="aioperator",
        email="ai@example.com",
        hashed_password=hash_password("ValidPass123!"),
        role="developer",
        is_active=True,
    )
    admin = User(
        username="aiadmin",
        email="aiadmin@example.com",
        hashed_password=hash_password("ValidPass123!"),
        role="admin",
        is_active=True,
    )
    db.add_all([dev, admin])
    db.commit()
    db.refresh(dev)
    db.refresh(admin)

    app.dependency_overrides[get_db] = lambda: db
    yield (
        db,
        {"Authorization": f"Bearer {create_access_token(dev.id)}"},
        {"Authorization": f"Bearer {create_access_token(admin.id)}"},
    )

    app.dependency_overrides.clear()
    client.cookies.clear()
    rate_limiter.reset()
    db.close()
    Base.metadata.drop_all(bind=engine)


def test_ai_requires_authentication(auth_context):
    res = client.get("/api/ai/status")
    assert res.status_code == 401


def test_ai_status_and_runtime_llm_config(auth_context, monkeypatch):
    _, dev_headers, admin_headers = auth_context
    monkeypatch.setattr(settings, "ai_provider", "auto")
    monkeypatch.setattr(settings, "ai_api_base_url", None)
    monkeypatch.setattr(settings, "ai_api_key", "")
    monkeypatch.setattr(settings, "ai_model", "")

    assert ai_service._validate_ai_endpoint("ftp://unsafe-host/v1") is None

    res = client.get("/api/ai/status", headers=dev_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["enabled"] is True
    assert body["mode"] == "sklearn-ml"
    assert body["provider"] == "scikit-learn"
    assert len(body["ml_models"]) == 4

    forbidden = client.put(
        "/api/ai/config",
        headers=dev_headers,
        json={"provider": "gemini", "model": "gemini-2.5-flash", "api_key": "AIzaTest123"},
    )
    assert forbidden.status_code == 403

    bad_url = client.put(
        "/api/ai/config",
        headers=admin_headers,
        json={"provider": "ollama", "api_base_url": "file:///etc/passwd"},
    )
    assert bad_url.status_code == 422

    ok = client.put(
        "/api/ai/config",
        headers=admin_headers,
        json={
            "provider": "gemini",
            "model": "gemini-2.5-flash",
            "api_key": "AIzaTestKey12345",
        },
    )
    assert ok.status_code == 200
    ok_body = ok.json()
    assert ok_body["mode"] == "sklearn-ml+llm"
    assert ok_body["provider"] == "gemini"
    assert ok_body["model"] == "gemini-2.5-flash"


def test_sklearn_isolation_forest_and_insights(auth_context, monkeypatch):
    db, dev_headers, _ = auth_context

    # Seed normal telemetry baseline + sharp spike
    baseline = [
        MonitoringSample(
            cluster_id=None,
            cpu_utilization_pct=12.0,
            memory_utilization_pct=25.0,
            api_error_rate_pct=0.0,
            api_avg_latency_ms=12.0,
            restarts_total=0,
        )
        for _ in range(7)
    ]
    spike = MonitoringSample(
        cluster_id=None,
        cpu_utilization_pct=96.0,
        memory_utilization_pct=94.0,
        api_error_rate_pct=22.5,
        api_avg_latency_ms=1800.0,
        restarts_total=12,
    )
    db.add_all([*baseline, spike])
    db.commit()

    monkeypatch.setattr(
        ai_service,
        "provide_nodes",
        lambda db, cid, u: {
            "nodes": [{"name": "node-1", "status": "Ready", "cpu": "4", "memory": "8Gi"}]
        },
    )
    monkeypatch.setattr(
        ai_service,
        "provide_deployments",
        lambda db, cid, u: {
            "deployments": [
                {
                    "name": "payments-api",
                    "status": "Degraded",
                    "replicas": {"desired": 2, "ready": 0},
                    "images": ["payments:v1"],
                    "run_as_non_root": False,
                    "gitops": {"managed": False},
                    "hpa": None,
                }
            ]
        },
    )
    monkeypatch.setattr(
        ai_service,
        "provide_pods",
        lambda db, sel, cid, u: {
            "pods": [
                {
                    "name": "payments-api-xyz",
                    "status": "Failed",
                    "ready": False,
                    "containers": [],
                }
            ]
        },
    )
    monkeypatch.setattr(
        ai_service,
        "provide_events",
        lambda db, cid, u: {
            "events": [
                {
                    "type": "Warning",
                    "reason": "BackOff",
                    "message": "Back-off restarting failed container",
                }
            ]
        },
    )

    insights = client.get("/api/ai/cluster-insights", headers=dev_headers)
    assert insights.status_code == 200
    data = insights.json()
    assert data["health_score"] < 100
    assert data["anomaly"]["model"] == "sklearn.IsolationForest"
    assert data["anomaly"]["anomaly_detected"] is True
    assert any("payments-api-xyz" in f["evidence"] for f in data["findings"])

    ask = client.post(
        "/api/ai/ask",
        headers=dev_headers,
        json={"question": "Why are pods failing?"},
    )
    assert ask.status_code == 200
    ask_data = ask.json()
    assert ask_data["detected_intent"] == "troubleshooting"
    assert ask_data["intent_confidence"] > 0.3
    assert "payments-api-xyz" in ask_data["answer"]

    # Unit check on detect_telemetry_anomalies insufficient history
    assert detect_telemetry_anomalies([])["anomaly_detected"] is False


def test_ml_incident_classification_and_deployment_pod_analysis(auth_context, monkeypatch):
    _, dev_headers, _ = auth_context

    cls_name, conf = predict_incident_class("Container terminated OOMKilled exit code 137")
    assert cls_name == "oom_killed"
    assert conf > 0.35

    bad = client.get("/api/ai/deployments/BAD_NAME!/analyze", headers=dev_headers)
    assert bad.status_code == 422

    monkeypatch.setattr(
        ai_service,
        "provide_deployment_diagnostics",
        lambda db, name, cid, u: {
            "status": "Degraded",
            "findings": ["Pod image pull failed"],
            "pods": [
                {
                    "name": "demo-1",
                    "containers": [
                        {
                            "name": "app",
                            "state": "waiting",
                            "reason": "ImagePullBackOff",
                            "message": "Back-off pulling image",
                        }
                    ],
                }
            ],
            "recent_events": [
                {"reason": "Failed", "message": "ErrImagePull: manifest unknown"}
            ],
            "gitops": {"managed": True, "application": "demo-argo"},
            "hpa": None,
        },
    )
    dep_res = client.get("/api/ai/deployments/demo-app/analyze", headers=dev_headers)
    assert dep_res.status_code == 200
    dep_json = dep_res.json()
    assert dep_json["ml_classification"] == "image_pull_error"
    assert dep_json["ml_confidence"] > 0.3
    assert any("Argo CD" in rec for rec in dep_json["recommendations"])

    monkeypatch.setattr(
        ai_service,
        "provide_pod",
        lambda db, name, cid, u: {
            "name": name,
            "status": "Running",
            "ready": False,
            "reason": "OOMKilled",
            "containers": [
                {
                    "name": "worker",
                    "state": "terminated",
                    "reason": "OOMKilled",
                    "message": "Exit code 137",
                    "restart_count": 4,
                }
            ],
        },
    )
    monkeypatch.setattr(ai_service, "provide_events", lambda db, cid, u: {"events": []})
    monkeypatch.setattr(
        ai_service,
        "provide_pod_logs",
        lambda **kwargs: {"logs": "Fatal error: out of memory limit exceeded"},
    )
    pod_res = client.get("/api/ai/pods/worker-pod-1/analyze", headers=dev_headers)
    assert pod_res.status_code == 200
    pod_json = pod_res.json()
    assert pod_json["ml_classification"] == "oom_killed"


def test_ai_generate_app_spec_with_ml_profile_and_llm(auth_context, monkeypatch):
    _, dev_headers, _ = auth_context
    monkeypatch.setattr(settings, "ai_provider", "auto")
    monkeypatch.setattr(settings, "ai_api_key", "")
    monkeypatch.setattr(settings, "ai_api_base_url", None)

    res = client.post(
        "/api/ai/generate-app-spec",
        headers=dev_headers,
        json={
            "prompt": "Deploy a 3 replicas python api named orders-api on port 8000 with 512Mi memory"
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["engine_mode"] == "sklearn-ml"
    spec = body["spec"]
    assert spec["name"] == "orders-api"
    assert spec["image"] == "python:3.13-slim"
    assert spec["replicas"] == 3
    assert spec["port"] == 8000
    assert spec["memory_limit"] == "512Mi"
    assert spec["run_as_non_root"] is True

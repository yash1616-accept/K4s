from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.dependencies import get_current_user
from app.core.security import hash_password
from app.db.session import Base, get_db
from app.main import app
from app.models.cluster import Cluster, OperationJob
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
        username="admin1",
        email="admin1@example.com",
        hashed_password=hash_password("SuperSecretPass123!"),
        role="admin",
        is_active=True,
    )
    dev_other = User(
        username="dev_other",
        email="dev_other@example.com",
        hashed_password=hash_password("SuperSecretPass123!"),
        role="developer",
        is_active=True,
    )
    db.add_all([admin, dev_other])
    db.commit()
    db.refresh(admin)
    db.refresh(dev_other)

    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: admin

    yield db, admin, dev_other

    app.dependency_overrides.clear()
    db.close()
    Base.metadata.drop_all(bind=engine)


def test_cluster_enrollment_heartbeat_snapshot_and_reuse_rejected(db_session):
    reg = client.post(
        "/api/clusters",
        json={"name": "staging-eu", "mode": "agent", "namespace": "workloads"},
    )
    assert reg.status_code == 201
    body = reg.json()
    cluster_id = body["cluster"]["id"]
    enroll_token = body["enrollment_token"]
    assert enroll_token.startswith("kde_")
    assert body["cluster"]["effective_status"] == "pending"

    enroll = client.post(
        "/api/agent/enroll",
        json={
            "enrollment_token": enroll_token,
            "agent_version": "0.3.0",
            "kubernetes_version": "v1.37.0",
        },
    )
    assert enroll.status_code == 200
    agent_token = enroll.json()["agent_token"]
    assert agent_token.startswith("kda_")

    # Single-use enrollment token cannot be reused
    reuse = client.post(
        "/api/agent/enroll",
        json={"enrollment_token": enroll_token, "agent_version": "0.3.0"},
    )
    assert reuse.status_code == 401

    headers = {"Authorization": f"Bearer {agent_token}"}
    snap = client.post(
        "/api/agent/snapshot",
        headers=headers,
        json={
            "nodes": [{"name": "edge-node-1", "status": "Ready", "role": "worker"}],
            "deployments": [
                {
                    "name": "edge-api",
                    "namespace": "workloads",
                    "status": "Healthy",
                    "replicas": {"desired": 2, "ready": 2, "available": 2, "updated": 2},
                    "images": ["nginx:alpine"],
                    "labels": {"app": "edge-api"},
                }
            ],
            "pods": [],
            "services": [],
            "events": [],
        },
    )
    assert snap.status_code == 200

    nodes_resp = client.get(f"/api/cluster/nodes?cluster_id={cluster_id}")
    assert nodes_resp.status_code == 200
    assert nodes_resp.json()["total"] == 1
    assert nodes_resp.json()["stale"] is False

    deps_resp = client.get(f"/api/deployments?cluster_id={cluster_id}")
    assert deps_resp.status_code == 200
    assert deps_resp.json()["deployments"][0]["name"] == "edge-api"


def test_credential_rotation_revocation_and_offline_detection(db_session):
    db, _, _ = db_session
    reg = client.post("/api/clusters", json={"name": "prod-us", "mode": "agent"})
    cluster_id = reg.json()["cluster"]["id"]
    enroll_token = reg.json()["enrollment_token"]

    old_token = client.post(
        "/api/agent/enroll",
        json={"enrollment_token": enroll_token},
    ).json()["agent_token"]

    rot = client.post(f"/api/clusters/{cluster_id}/rotate-credential")
    assert rot.status_code == 200
    new_token = rot.json()["agent_token"]
    assert new_token != old_token

    # Old credential is immediately rejected
    old_hb = client.post(
        "/api/agent/heartbeat",
        headers={"Authorization": f"Bearer {old_token}"},
        json={"agent_version": "0.3.0"},
    )
    assert old_hb.status_code == 401

    # New credential succeeds
    new_hb = client.post(
        "/api/agent/heartbeat",
        headers={"Authorization": f"Bearer {new_token}"},
        json={"agent_version": "0.3.0"},
    )
    assert new_hb.status_code == 200

    # Simulate stale heartbeat -> offline detection
    cluster = db.get(Cluster, cluster_id)
    cluster.last_heartbeat_at = datetime.now(timezone.utc) - timedelta(minutes=10)
    db.commit()

    cluster_info = client.get(f"/api/clusters/{cluster_id}").json()
    assert cluster_info["effective_status"] == "offline"
    assert cluster_info["is_stale"] is True

    # Revoke cluster
    rev = client.post(f"/api/clusters/{cluster_id}/revoke")
    assert rev.status_code == 200
    assert rev.json()["status"] == "revoked"

    revoked_hb = client.post(
        "/api/agent/heartbeat",
        headers={"Authorization": f"Bearer {new_token}"},
        json={"agent_version": "0.3.0"},
    )
    assert revoked_hb.status_code == 401


def test_cluster_isolation_for_non_owner(db_session):
    _, _, dev_other = db_session
    reg = client.post("/api/clusters", json={"name": "admin-only-cluster", "mode": "agent"})
    cluster_id = reg.json()["cluster"]["id"]

    app.dependency_overrides[get_current_user] = lambda: dev_other
    resp = client.get(f"/api/deployments?cluster_id={cluster_id}")
    assert resp.status_code == 403


def test_remote_operation_idempotency_claim_result_and_expiration(db_session):
    db, admin, _ = db_session
    reg = client.post("/api/clusters", json={"name": "edge-ops", "mode": "agent"})
    cluster_id = reg.json()["cluster"]["id"]
    agent_token = client.post(
        "/api/agent/enroll",
        json={"enrollment_token": reg.json()["enrollment_token"]},
    ).json()["agent_token"]
    headers = {"Authorization": f"Bearer {agent_token}"}

    # Scale with idempotency key deduplicates duplicate submissions
    s1 = client.post(
        f"/api/deployments/demo-nginx/scale?cluster_id={cluster_id}",
        headers={"Idempotency-Key": "scale-key-1"},
        json={"replicas": 4},
    )
    s2 = client.post(
        f"/api/deployments/demo-nginx/scale?cluster_id={cluster_id}",
        headers={"Idempotency-Key": "scale-key-1"},
        json={"replicas": 4},
    )
    assert s1.status_code == 202
    assert s2.status_code == 202
    assert s1.json()["job_id"] == s2.json()["job_id"]
    job_id = s1.json()["job_id"]

    # Agent claims and completes the job
    claim = client.post(
        "/api/agent/jobs/claim",
        headers=headers,
        json={"lease_owner": "agent-pod-1"},
    )
    assert claim.status_code == 200
    assert claim.json()["job"]["id"] == job_id
    assert claim.json()["job"]["operation_type"] == "SCALE_DEPLOYMENT"

    done = client.post(
        f"/api/agent/jobs/{job_id}/result",
        headers=headers,
        json={"status": "succeeded", "result": {"desired_replicas": 4}},
    )
    assert done.status_code == 200
    assert done.json()["status"] == "succeeded"

    # Expired job must NOT be claimed after expiration
    expired_job = OperationJob(
        cluster_id=cluster_id,
        created_by_id=admin.id,
        operation_type="SCALE_DEPLOYMENT",
        payload_json='{"name": "demo-nginx", "replicas": 2}',
        status="pending",
        attempt_count=0,
        max_attempts=2,
        is_destructive=False,
        expires_at=datetime.now(timezone.utc) - timedelta(seconds=10),
    )
    db.add(expired_job)
    db.commit()

    claim_empty = client.post(
        "/api/agent/jobs/claim",
        headers=headers,
        json={"lease_owner": "agent-pod-1"},
    )
    assert claim_empty.status_code == 200
    assert claim_empty.json()["job"] is None

    refreshed = db.get(OperationJob, expired_job.id)
    assert refreshed.status == "expired"


def test_uncertain_destructive_operation_not_retried(db_session):
    db, admin, _ = db_session
    reg = client.post("/api/clusters", json={"name": "edge-uncertain", "mode": "agent"})
    cluster_id = reg.json()["cluster"]["id"]
    agent_token = client.post(
        "/api/agent/enroll",
        json={"enrollment_token": reg.json()["enrollment_token"]},
    ).json()["agent_token"]
    headers = {"Authorization": f"Bearer {agent_token}"}

    destructive_job = OperationJob(
        cluster_id=cluster_id,
        created_by_id=admin.id,
        operation_type="SCALE_DEPLOYMENT",
        payload_json='{"name": "demo-nginx", "replicas": 0}',
        status="claimed",
        attempt_count=1,
        max_attempts=1,
        is_destructive=True,
        lease_owner="crashed-agent",
        lease_expires_at=datetime.now(timezone.utc) - timedelta(seconds=5),
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=5),
    )
    db.add(destructive_job)
    db.commit()

    claim_resp = client.post(
        "/api/agent/jobs/claim",
        headers=headers,
        json={"lease_owner": "new-agent"},
    )
    assert claim_resp.status_code == 200
    assert claim_resp.json()["job"] is None

    db.refresh(destructive_job)
    assert destructive_job.status == "uncertain"

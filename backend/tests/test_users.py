from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.dependencies import get_current_user
from app.core.security import hash_password
from app.db.session import Base, get_db
from app.main import app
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
        created_at=datetime.now(timezone.utc),
    )
    viewer = User(
        username="viewer1",
        email="viewer1@example.com",
        hashed_password=hash_password("SuperSecretPass123!"),
        role="viewer",
        is_active=True,
        created_at=datetime.now(timezone.utc),
    )
    db.add_all([admin, viewer])
    db.commit()
    db.refresh(admin)
    db.refresh(viewer)

    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: admin

    yield db, admin, viewer

    app.dependency_overrides.clear()
    db.close()
    Base.metadata.drop_all(bind=engine)


def test_list_users_as_admin(db_session):
    response = client.get("/api/users")
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 2
    assert [u["username"] for u in body["users"]] == ["admin1", "viewer1"]


def test_list_users_forbidden_for_non_admin(db_session):
    _, _, viewer = db_session
    app.dependency_overrides[get_current_user] = lambda: viewer
    response = client.get("/api/users")
    assert response.status_code == 403


def test_create_user_and_update_role(db_session):
    create_resp = client.post(
        "/api/users",
        json={
            "username": "devuser",
            "email": "dev@example.com",
            "password": "StrongPassword123!",
            "role": "developer",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["role"] == "developer"
    assert created["is_active"] is True

    patch_resp = client.patch(
        f"/api/users/{created['id']}",
        json={"role": "viewer", "is_active": False},
    )
    assert patch_resp.status_code == 200
    updated = patch_resp.json()
    assert updated["role"] == "viewer"
    assert updated["is_active"] is False


def test_cannot_deactivate_or_demote_last_active_admin(db_session):
    _, admin, _ = db_session

    deactivate_resp = client.patch(
        f"/api/users/{admin.id}",
        json={"is_active": False},
    )
    assert deactivate_resp.status_code == 400
    assert "last active administrator" in deactivate_resp.json()["detail"]

    demote_resp = client.patch(
        f"/api/users/{admin.id}",
        json={"role": "developer"},
    )
    assert demote_resp.status_code == 400
    assert "last active administrator" in demote_resp.json()["detail"]


def test_can_demote_admin_when_another_active_admin_exists(db_session):
    _, admin, _ = db_session

    second_admin = client.post(
        "/api/users",
        json={
            "username": "admin2",
            "email": "admin2@example.com",
            "password": "StrongPassword123!",
            "role": "admin",
        },
    )
    assert second_admin.status_code == 201

    resp = client.patch(
        f"/api/users/{admin.id}",
        json={"role": "developer"},
    )
    assert resp.status_code == 200
    assert resp.json()["role"] == "developer"

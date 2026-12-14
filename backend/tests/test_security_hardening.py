import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.rate_limit import rate_limiter
from app.core.security import hash_password
from app.db.session import Base, get_db
from app.main import app
from app.models.activity import ActivityLog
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
    rate_limiter.reset()
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    user = User(
        username="secadmin",
        email="secadmin@example.com",
        hashed_password=hash_password("ValidPass123!"),
        role="admin",
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    app.dependency_overrides[get_db] = lambda: db
    yield db, user

    app.dependency_overrides.clear()
    rate_limiter.reset()
    db.close()
    Base.metadata.drop_all(bind=engine)


def test_security_headers_present_on_responses(db_session):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.headers["x-content-type-options"] == "nosniff"
    assert res.headers["x-frame-options"] == "DENY"
    assert res.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert "camera=()" in res.headers["permissions-policy"]


def test_login_rate_limiting_and_failed_audit(db_session, monkeypatch):
    db, _ = db_session
    monkeypatch.setattr(settings, "auth_rate_limit_max_attempts", 2)
    monkeypatch.setattr(settings, "auth_rate_limit_window_seconds", 60)

    r1 = client.post(
        "/api/auth/login",
        data={"username": "secadmin", "password": "wrong"},
    )
    assert r1.status_code == 401
    assert r1.headers.get("cache-control") == "no-store"

    r2 = client.post(
        "/api/auth/login",
        data={"username": "secadmin", "password": "wrong"},
    )
    assert r2.status_code == 401

    r3 = client.post(
        "/api/auth/login",
        data={"username": "secadmin", "password": "wrong"},
    )
    assert r3.status_code == 429
    assert "Retry-After" in r3.headers

    logs = list(
        db.scalars(
            select(ActivityLog).where(ActivityLog.action == "LOGIN_FAILED")
        ).all()
    )
    assert len(logs) == 2


def test_agent_enroll_rate_limiting(db_session, monkeypatch):
    monkeypatch.setattr(settings, "agent_enroll_rate_limit_max_attempts", 2)
    monkeypatch.setattr(settings, "agent_enroll_rate_limit_window_seconds", 60)

    for _ in range(2):
        res = client.post(
            "/api/agent/enroll",
            json={"enrollment_token": "kde_invalid_token_value_123456"},
        )
        assert res.status_code == 401

    blocked = client.post(
        "/api/agent/enroll",
        json={"enrollment_token": "kde_invalid_token_value_123456"},
    )
    assert blocked.status_code == 429

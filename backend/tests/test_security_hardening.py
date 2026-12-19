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
    client.cookies.clear()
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
    client.cookies.clear()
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


def test_login_trims_username_whitespace_and_public_registration(db_session, monkeypatch):
    db, _ = db_session
    # Trimmed login succeeds for secadmin
    ok = client.post(
        "/api/auth/login",
        data={"username": " secadmin ", "password": "ValidPass123!"},
    )
    assert ok.status_code == 200
    assert "access_token" in ok.json()

    status_resp = client.get("/api/auth/setup-status")
    assert status_resp.status_code == 200
    assert status_resp.json()["has_users"] is True

    # Developer self-registration works
    dev_res = client.post(
        "/api/auth/register-public",
        json={
            "username": "newdev1",
            "email": "newdev1@example.com",
            "password": "StrongDevPassword123!",
            "role": "developer",
        },
    )
    assert dev_res.status_code == 201
    assert dev_res.json()["user"]["role"] == "developer"
    assert dev_res.json()["access_token"]

    # Uninvited admin registration rejected when users exist
    no_code = client.post(
        "/api/auth/register-public",
        json={
            "username": "rogueadmin",
            "email": "rogue@example.com",
            "password": "StrongAdminPass123!",
            "role": "admin",
        },
    )
    assert no_code.status_code == 403

    # Admin registration succeeds when ADMIN_REGISTRATION_CODE matches
    monkeypatch.setattr(settings, "admin_registration_code", "ORG-ADMIN-2026")
    with_code = client.post(
        "/api/auth/register-public",
        json={
            "username": "invitedadmin",
            "email": "invited@example.com",
            "password": "StrongAdminPass123!",
            "role": "admin",
            "admin_code": "ORG-ADMIN-2026",
        },
    )
    assert with_code.status_code == 201
    assert with_code.json()["user"]["role"] == "admin"


def test_httponly_cookie_session_persists_and_logout_clears(db_session):
    login_res = client.post(
        "/api/auth/login",
        data={"username": "secadmin", "password": "ValidPass123!"},
    )
    assert login_res.status_code == 200
    assert "kubedeploy_session" in login_res.cookies

    # Simulate browser reload where Authorization header isn't attached, only HttpOnly cookie
    me_res = client.get("/api/auth/me")
    assert me_res.status_code == 200
    assert me_res.json()["username"] == "secadmin"

    logout_res = client.post("/api/auth/logout")
    assert logout_res.status_code == 200

    after_logout = client.get("/api/auth/me")
    assert after_logout.status_code == 401


def test_owasp_password_csrf_payload_and_path_validation(db_session):
    _, admin = db_session

    # 1. COOP & CORP security headers present
    health = client.get("/api/health")
    assert health.headers["cross-origin-opener-policy"] == "same-origin"
    assert health.headers["cross-origin-resource-policy"] == "same-origin"

    # 2. Password strength rejects missing digit or containing username
    weak_digit = client.post(
        "/api/auth/register-public",
        json={
            "username": "weakuser",
            "email": "weak@example.com",
            "password": "OnlyLettersHereNoNum!",
            "role": "viewer",
        },
    )
    assert weak_digit.status_code == 422

    weak_contains_user = client.post(
        "/api/auth/register-public",
        json={
            "username": "alexdev",
            "email": "alex@example.com",
            "password": "MyAlexDevPassword123!",
            "role": "viewer",
        },
    )
    assert weak_contains_user.status_code == 422

    # 3. Cookie-auth mutation from untrusted cross-site Origin blocked with 403 CSRF
    login_res = client.post(
        "/api/auth/login",
        data={"username": "secadmin", "password": "ValidPass123!"},
    )
    assert login_res.status_code == 200
    csrf_res = client.post(
        "/api/clusters",
        json={"name": "evil-cluster", "mode": "agent", "namespace": "workloads"},
        headers={"Origin": "https://evil-attacker.example"},
    )
    assert csrf_res.status_code == 403
    assert "CSRF" in csrf_res.json()["detail"]

    # 4. Oversized Content-Length blocked with 413
    too_big = client.post(
        "/api/auth/logout",
        headers={"Content-Length": str(10_000_000)},
    )
    assert too_big.status_code == 413

    # 5. Invalid Kubernetes resource path parameter blocked with 422
    from app.core.dependencies import get_current_user

    app.dependency_overrides[get_current_user] = lambda: admin
    bad_dep = client.get("/api/deployments/INVALID_NAME!")
    assert bad_dep.status_code == 422
    bad_pod = client.get("/api/pods/INVALID_POD!")
    assert bad_pod.status_code == 422




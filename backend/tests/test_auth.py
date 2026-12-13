from fastapi.testclient import TestClient

from app.main import app

from app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    decode_access_token
)


client = TestClient(app)


def test_password_hashing():

    password = "TestPassword123"

    hashed = hash_password(password)

    assert hashed != password
    assert verify_password(password, hashed)


def test_invalid_password():

    hashed = hash_password("TestPassword123")

    assert not verify_password(
        "WrongPassword",
        hashed
    )


def test_jwt_token():

    token = create_access_token(1)

    payload = decode_access_token(token)

    assert payload["sub"] == "1"


def test_unauthenticated_request():

    response = client.get("/api/deployments")

    assert response.status_code == 401
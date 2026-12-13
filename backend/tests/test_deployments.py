from unittest.mock import patch
import pytest

from types import SimpleNamespace

from unittest.mock import MagicMock

from app.core.dependencies import get_current_user

from app.db.session import get_db
from fastapi.testclient import TestClient
from kubernetes.client.exceptions import ApiException

from app.main import app


client = TestClient(app)


@patch("app.api.deployments.list_deployments")
def test_list_deployments(mock_list):

    mock_list.return_value = {
        "total": 1,
        "deployments": [
            {
                "name": "demo-nginx",
                "status": "Healthy"
            }
        ]
    }

    response = client.get("/api/deployments")

    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert (
        response.json()["deployments"][0]["name"]
        == "demo-nginx"
    )


@patch("app.api.deployments.scale_deployment")
def test_scale_deployment(mock_scale):

    mock_scale.return_value = {
        "deployment": "demo-nginx",
        "desired_replicas": 4
    }

    response = client.post(
        "/api/deployments/demo-nginx/scale",
        json={"replicas": 4}
    )

    assert response.status_code == 202
    assert response.json()["desired_replicas"] == 4

    mock_scale.assert_called_once_with(
        name="demo-nginx",
        replicas=4
    )


def test_invalid_negative_replicas():

    response = client.post(
        "/api/deployments/demo-nginx/scale",
        json={"replicas": -1}
    )

    assert response.status_code == 422


def test_excessive_replicas():

    response = client.post(
        "/api/deployments/demo-nginx/scale",
        json={"replicas": 100}
    )

    assert response.status_code == 422


@patch("app.api.deployments.get_deployment")
def test_deployment_not_found(mock_get):

    mock_get.side_effect = ApiException(
        status=404
    )

    response = client.get(
        "/api/deployments/unknown-app"
    )

    assert response.status_code == 404
@pytest.fixture(autouse=True)
def override_dependencies():

    fake_user = SimpleNamespace(
        id=1,
        username="test-admin",
        role="admin",
        is_active=True
    )

    fake_db = MagicMock()

    app.dependency_overrides[
        get_current_user
    ] = lambda: fake_user

    app.dependency_overrides[
        get_db
    ] = lambda: fake_db

    yield

    app.dependency_overrides.clear()
def test_viewer_cannot_scale():

    app.dependency_overrides[
        get_current_user
    ] = lambda: SimpleNamespace(
        id=2,
        username="viewer",
        role="viewer",
        is_active=True
    )

    response = client.post(
        "/api/deployments/demo-nginx/scale",
        json={"replicas": 4}
    )

    assert response.status_code == 403
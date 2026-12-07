from unittest.mock import patch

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
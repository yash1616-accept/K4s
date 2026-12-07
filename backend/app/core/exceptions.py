import logging

from fastapi import Request
from fastapi.responses import JSONResponse
from kubernetes.client.exceptions import ApiException
from urllib3.exceptions import HTTPError

logger = logging.getLogger(__name__)


async def kubernetes_exception_handler(
    request: Request,
    exc: ApiException
):
    logger.error(
        "Kubernetes API error: %s",
        exc.status
    )

    errors = {
        400: "Invalid Kubernetes request",
        403: "Permission denied",
        404: "Kubernetes resource not found",
        409: "Resource conflict",
        422: "Invalid resource configuration",
        429: "Too many requests"
    }

    status_code = (
        exc.status if exc.status in errors else 502
    )

    return JSONResponse(
        status_code=status_code,
        content={
            "detail": errors.get(
                exc.status,
                "Kubernetes API request failed"
            )
        }
    )


async def kubernetes_connection_handler(
    request: Request,
    exc: HTTPError
):
    logger.error("Kubernetes connection failed")

    return JSONResponse(
        status_code=503,
        content={
            "detail": "Unable to connect to Kubernetes"
        }
    )
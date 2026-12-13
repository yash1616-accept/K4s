from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from kubernetes.client.exceptions import ApiException
from urllib3.exceptions import HTTPError
from fastapi import Depends

from app.api import auth, activity, users, clusters, operations, agent

from app.core.dependencies import get_current_user

from app.core.config import settings

from app.core.exceptions import (
    kubernetes_exception_handler,
    kubernetes_connection_handler
)

from app.api import (
    health,
    cluster,
    deployments,
    pods,
    events,
    services
)


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Cloud-native Kubernetes deployment "
        "and monitoring platform"
    )
)


# CORS configuration

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"]
)


# Global exception handlers

app.add_exception_handler(
    ApiException,
    kubernetes_exception_handler
)

app.add_exception_handler(
    HTTPError,
    kubernetes_connection_handler
)


# Register API routers

app.include_router(
    health.router,
    prefix="/api"
)

app.include_router(
    auth.router,
    prefix="/api"
)

app.include_router(
    activity.router,
    prefix="/api"
)

app.include_router(
    users.router,
    prefix="/api"
)

app.include_router(
    clusters.router,
    prefix="/api"
)

app.include_router(
    operations.router,
    prefix="/api"
)

app.include_router(
    agent.router,
    prefix="/api"
)

app.include_router(
    deployments.router,
    prefix="/api"
)

app.include_router(
    cluster.router,
    prefix="/api",
    dependencies=[Depends(get_current_user)]
)

app.include_router(
    pods.router,
    prefix="/api",
    dependencies=[Depends(get_current_user)]
)

app.include_router(
    events.router,
    prefix="/api",
    dependencies=[Depends(get_current_user)]
)

app.include_router(
    services.router,
    prefix="/api",
    dependencies=[Depends(get_current_user)]
)


@app.get("/")
def root():
    return {
        "message": "Welcome to KubeDeploy API",
        "documentation": "/docs",
        "version": settings.app_version
    }
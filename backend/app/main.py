import time

from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from kubernetes.client.exceptions import ApiException
from sqlalchemy.orm import Session
from urllib3.exceptions import HTTPError

from app.api import (
    activity,
    agent,
    auth,
    cluster,
    clusters,
    deployments,
    events,
    gitops,
    health,
    monitoring,
    operations,
    pods,
    services,
    users,
)
from app.core.config import settings
from app.core.dependencies import get_current_user
from app.core.exceptions import (
    kubernetes_connection_handler,
    kubernetes_exception_handler,
)
from app.db.session import get_db
from app.services.metrics_service import metrics_store, render_prometheus_metrics

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Cloud-native Kubernetes deployment and monitoring platform",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_and_metrics_middleware(request: Request, call_next):
    start = time.perf_counter()
    status_code = 500
    response: Response | None = None
    try:
        response = await call_next(request)
        status_code = response.status_code
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault(
            "Referrer-Policy", "strict-origin-when-cross-origin"
        )
        response.headers.setdefault(
            "Permissions-Policy", "camera=(), microphone=(), geolocation=()"
        )
        if request.url.path.startswith("/api/auth"):
            response.headers.setdefault("Cache-Control", "no-store")
        return response
    finally:
        route = request.scope.get("route")
        path = route.path if route and hasattr(route, "path") else request.url.path
        if path != "/metrics":
            metrics_store.observe(
                method=request.method,
                path=path,
                status_code=status_code,
                duration_seconds=time.perf_counter() - start,
            )


app.add_exception_handler(ApiException, kubernetes_exception_handler)
app.add_exception_handler(HTTPError, kubernetes_connection_handler)

app.include_router(health.router, prefix="/api")
app.include_router(auth.router, prefix="/api")
app.include_router(activity.router, prefix="/api")
app.include_router(users.router, prefix="/api")
app.include_router(clusters.router, prefix="/api")
app.include_router(operations.router, prefix="/api")
app.include_router(agent.router, prefix="/api")
app.include_router(deployments.router, prefix="/api")
app.include_router(monitoring.router, prefix="/api")
app.include_router(gitops.router, prefix="/api")

app.include_router(
    cluster.router,
    prefix="/api",
    dependencies=[Depends(get_current_user)],
)
app.include_router(
    pods.router,
    prefix="/api",
    dependencies=[Depends(get_current_user)],
)
app.include_router(
    events.router,
    prefix="/api",
    dependencies=[Depends(get_current_user)],
)
app.include_router(
    services.router,
    prefix="/api",
    dependencies=[Depends(get_current_user)],
)


@app.get("/metrics", include_in_schema=False)
def prometheus_metrics(db: Session = Depends(get_db)):
    return Response(
        content=render_prometheus_metrics(db),
        media_type="text/plain; version=0.0.4; charset=utf-8",
    )


@app.get("/")
def root():
    return {
        "message": "Welcome to KubeDeploy API",
        "documentation": "/docs",
        "version": settings.app_version,
    }

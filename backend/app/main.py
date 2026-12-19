import logging
import time
from urllib.parse import urlparse

from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from kubernetes.client.exceptions import ApiException
from sqlalchemy.orm import Session
from urllib3.exceptions import HTTPError

from app.api import (
    activity,
    agent,
    ai,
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
from app.core.dependencies import SESSION_COOKIE_NAME, get_current_user
from app.core.exceptions import (
    kubernetes_connection_handler,
    kubernetes_exception_handler,
)
from app.core.rate_limit import get_client_ip, rate_limiter
from app.db.session import get_db
from app.services.metrics_service import metrics_store, render_prometheus_metrics

logger = logging.getLogger(__name__)

if settings.app_env.lower() == "production" and (
    len(settings.jwt_secret_key) < 16
    or "replace_with" in settings.jwt_secret_key.lower()
    or "change_me" in settings.jwt_secret_key.lower()
):
    logger.warning(
        "Weak or placeholder JWT_SECRET_KEY detected; configure a strong random secret in production."
    )

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Cloud-native Kubernetes deployment and monitoring platform",
    docs_url="/docs" if settings.expose_api_docs else None,
    redoc_url="/redoc" if settings.expose_api_docs else None,
    openapi_url="/openapi.json" if settings.expose_api_docs else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

SAFE_HTTP_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


def _is_trusted_csrf_origin(request: Request, origin_header: str) -> bool:
    clean_origin = origin_header.rstrip("/")
    if clean_origin in {o.rstrip("/") for o in settings.cors_origin_list}:
        return True
    host = request.headers.get("host", "")
    if host:
        parsed = urlparse(clean_origin)
        if parsed.netloc == host:
            return True
    return False


def _apply_security_headers(response: Response, path: str) -> None:
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault(
        "Referrer-Policy", "strict-origin-when-cross-origin"
    )
    response.headers.setdefault(
        "Permissions-Policy", "camera=(), microphone=(), geolocation=()"
    )
    response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
    response.headers.setdefault("Cross-Origin-Resource-Policy", "same-origin")
    if path.startswith("/api/auth"):
        response.headers.setdefault("Cache-Control", "no-store")


@app.middleware("http")
async def security_and_metrics_middleware(request: Request, call_next):
    start = time.perf_counter()
    status_code = 500
    req_path = request.url.path
    try:
        # OWASP A05: Reject oversized payloads
        content_len = request.headers.get("content-length")
        if content_len and content_len.isdigit():
            max_bytes = (
                5_242_880
                if req_path == "/api/agent/snapshot"
                else settings.max_request_body_bytes
            )
            if int(content_len) > max_bytes:
                resp = JSONResponse(
                    status_code=413,
                    content={"detail": "Request payload too large"},
                )
                _apply_security_headers(resp, req_path)
                status_code = 413
                return resp

        # OWASP A01: Defense-in-depth CSRF Origin check for cookie-auth mutations
        if request.method not in SAFE_HTTP_METHODS and not req_path.startswith(
            "/api/agent/"
        ):
            has_cookie = SESSION_COOKIE_NAME in request.cookies
            has_bearer = request.headers.get("authorization", "").lower().startswith(
                "bearer "
            )
            if has_cookie and not has_bearer:
                origin_hdr = request.headers.get("origin")
                if not origin_hdr:
                    referer_hdr = request.headers.get("referer")
                    if referer_hdr:
                        rp = urlparse(referer_hdr)
                        if rp.scheme and rp.netloc:
                            origin_hdr = f"{rp.scheme}://{rp.netloc}"
                if origin_hdr and not _is_trusted_csrf_origin(request, origin_hdr):
                    resp = JSONResponse(
                        status_code=403,
                        content={"detail": "CSRF origin validation failed"},
                    )
                    _apply_security_headers(resp, req_path)
                    status_code = 403
                    return resp

            # OWASP A04/A05: General mutation rate limit
            if not req_path.startswith("/api/auth/"):
                client_ip = get_client_ip(request)
                try:
                    rate_limiter.check(
                        key=f"write:{client_ip}",
                        max_attempts=settings.write_rate_limit_max_requests,
                        window_seconds=60,
                    )
                except Exception as exc:
                    from fastapi import HTTPException

                    if isinstance(exc, HTTPException) and exc.status_code == 429:
                        resp = JSONResponse(
                            status_code=429,
                            content={"detail": exc.detail},
                            headers=exc.headers or {},
                        )
                        _apply_security_headers(resp, req_path)
                        status_code = 429
                        return resp
                    raise

        response = await call_next(request)
        status_code = response.status_code
        _apply_security_headers(response, req_path)
        return response
    finally:
        route = request.scope.get("route")
        path = route.path if route and hasattr(route, "path") else req_path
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
app.include_router(ai.router, prefix="/api")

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
        "documentation": "/docs" if settings.expose_api_docs else None,
        "version": settings.app_version,
    }

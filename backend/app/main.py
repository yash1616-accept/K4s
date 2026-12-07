from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.api import health, cluster


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Cloud-native Kubernetes deployment "
        "and monitoring platform"
    )
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["*"]
)


app.include_router(
    health.router,
    prefix="/api"
)

app.include_router(
    cluster.router,
    prefix="/api"
)


@app.get("/")
def root():
    return {
        "message": "Welcome to KubeDeploy API",
        "documentation": "/docs",
        "version": settings.app_version
    }
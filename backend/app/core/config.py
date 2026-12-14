from pathlib import Path

from pydantic_settings import (
    BaseSettings,
    SettingsConfigDict
)

BACKEND_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BACKEND_DIR.parent


class Settings(BaseSettings):

    app_name: str = "KubeDeploy"
    app_version: str = "0.1.0"
    app_env: str = "development"

    k8s_namespace: str = "workloads"
    k8s_context: str = "kind-kubedeploy"
    k8s_in_cluster: bool = False
    k8s_kubeconfig_path: str | None = None

    cors_origins: str = (
        "http://localhost:5173,"
        "http://127.0.0.1:5173,"
        "http://localhost:8080,"
        "http://127.0.0.1:8080"
    )

    database_url: str
    jwt_secret_key: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30

    agent_offline_seconds: int = 90
    enrollment_token_expire_minutes: int = 15
    operation_lease_seconds: int = 60
    operation_default_ttl_seconds: int = 300

    # Priority 9: Application guardrails, GitOps & Monitoring (all optional)
    allowed_image_registries: str = ""
    argocd_enabled: bool = False
    argocd_namespace: str = "argocd"
    prometheus_url: str | None = None
    grafana_url: str | None = None
    monitoring_history_limit: int = 60

    # Priority 10: Security hardening & rate limiting
    auth_rate_limit_max_attempts: int = 10
    auth_rate_limit_window_seconds: int = 60
    agent_enroll_rate_limit_max_attempts: int = 10
    agent_enroll_rate_limit_window_seconds: int = 60

    @property
    def allowed_image_registry_list(self) -> list[str]:
        return [
            item.strip()
            for item in self.allowed_image_registries.split(",")
            if item.strip()
        ]

    @property
    def cors_origin_list(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.cors_origins.split(",")
            if origin.strip()
        ]

    model_config = SettingsConfigDict(
        env_file=(ROOT_DIR / ".env", BACKEND_DIR / ".env"),
        extra="ignore"
    )


settings = Settings()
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
    allow_self_registration: bool = True
    admin_registration_code: str = ""
    expose_api_docs: bool = True
    max_request_body_bytes: int = 2_097_152
    write_rate_limit_max_requests: int = 120

    # Priority 11: Real ML Engine + Multi-Provider Generative LLM Integration
    ai_enabled: bool = True
    ai_provider: str = "auto"
    ai_api_base_url: str | None = None
    ai_api_key: str = ""
    ai_model: str = ""
    ai_timeout_seconds: float = 15.0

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
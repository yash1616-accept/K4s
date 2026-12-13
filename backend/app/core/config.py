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
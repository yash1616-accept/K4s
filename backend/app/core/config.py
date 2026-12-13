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

    database_url: str
    jwt_secret_key: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30

    model_config = SettingsConfigDict(
        env_file=(ROOT_DIR / ".env", BACKEND_DIR / ".env"),
        extra="ignore"
    )


settings = Settings()
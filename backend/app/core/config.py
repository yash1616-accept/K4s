from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "KubeDeploy"
    app_version: str = "0.1.0"
    app_env: str = "development"

    k8s_namespace: str = "workloads"
    k8s_context: str = "kind-kubedeploy"
    k8s_in_cluster: bool = False

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore"
    )


settings = Settings()
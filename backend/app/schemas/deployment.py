from typing import Any

from pydantic import BaseModel, Field, model_validator

from app.core.config import settings
from app.core.workload_policy import (
    validate_container_image,
    validate_k8s_name,
    validate_non_sensitive_env,
    validate_resources,
)


class ScaleDeploymentRequest(BaseModel):
    replicas: int = Field(
        ...,
        ge=0,
        le=10,
        strict=True,
        description="Desired number of replicas",
    )


class EnvVarItem(BaseModel):
    name: str = Field(..., min_length=1, max_length=64)
    value: str = Field(default="", max_length=1024)


class ApplicationCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=63)
    image: str = Field(..., min_length=2, max_length=255)
    replicas: int = Field(default=1, ge=0, le=10)
    port: int = Field(default=8080, ge=1, le=65535)
    cpu_request: str = Field(default="50m", max_length=20)
    memory_request: str = Field(default="64Mi", max_length=20)
    cpu_limit: str = Field(default="250m", max_length=20)
    memory_limit: str = Field(default="256Mi", max_length=20)
    env: list[EnvVarItem] = Field(default_factory=list, max_length=30)
    create_service: bool = True
    service_port: int | None = Field(default=None, ge=1, le=65535)
    run_as_non_root: bool = True

    @model_validator(mode="after")
    def validate_guardrails(self) -> "ApplicationCreateRequest":
        self.name = validate_k8s_name(self.name, "Application name")
        self.image = validate_container_image(
            self.image, settings.allowed_image_registry_list
        )
        validate_resources(
            self.cpu_request,
            self.memory_request,
            self.cpu_limit,
            self.memory_limit,
        )
        validate_non_sensitive_env([item.model_dump() for item in self.env])
        return self


class ApplicationUpdateRequest(BaseModel):
    image: str | None = Field(default=None, min_length=2, max_length=255)
    replicas: int | None = Field(default=None, ge=0, le=10)
    port: int | None = Field(default=None, ge=1, le=65535)
    cpu_request: str | None = Field(default=None, max_length=20)
    memory_request: str | None = Field(default=None, max_length=20)
    cpu_limit: str | None = Field(default=None, max_length=20)
    memory_limit: str | None = Field(default=None, max_length=20)
    env: list[EnvVarItem] | None = Field(default=None, max_length=30)
    run_as_non_root: bool | None = None

    @model_validator(mode="after")
    def validate_guardrails(self) -> "ApplicationUpdateRequest":
        if self.image is not None:
            self.image = validate_container_image(
                self.image, settings.allowed_image_registry_list
            )
        if any(
            v is not None
            for v in (
                self.cpu_request,
                self.memory_request,
                self.cpu_limit,
                self.memory_limit,
            )
        ):
            if not all(
                v is not None
                for v in (
                    self.cpu_request,
                    self.memory_request,
                    self.cpu_limit,
                    self.memory_limit,
                )
            ):
                raise ValueError(
                    "Provide all four resource fields (cpu_request, memory_request, cpu_limit, memory_limit) when updating resources"
                )
            validate_resources(
                self.cpu_request or "50m",
                self.memory_request or "64Mi",
                self.cpu_limit or "250m",
                self.memory_limit or "256Mi",
            )
        if self.env is not None:
            validate_non_sensitive_env([item.model_dump() for item in self.env])
        if (
            self.image is None
            and self.replicas is None
            and self.port is None
            and self.cpu_request is None
            and self.env is None
            and self.run_as_non_root is None
        ):
            raise ValueError("Provide at least one field to update")
        return self


class ApplicationRollbackRequest(BaseModel):
    revision: int | None = Field(default=None, ge=1, le=100000)


def build_application_operation_payload(
    name: str,
    namespace: str,
    data: ApplicationCreateRequest | ApplicationUpdateRequest,
) -> dict[str, Any]:
    payload = data.model_dump(exclude_none=True)
    payload["name"] = name
    payload["namespace"] = namespace
    return payload

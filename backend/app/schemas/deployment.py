from pydantic import BaseModel, Field


class ScaleDeploymentRequest(BaseModel):
    replicas: int = Field(
        ...,
        ge=0,
        le=10,
        strict=True,
        description="Desired number of replicas"
    )
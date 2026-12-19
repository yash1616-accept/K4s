from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.deployment import ApplicationCreateRequest


class AIStatusResponse(BaseModel):
    enabled: bool
    mode: Literal["sklearn-ml", "sklearn-ml+llm", "disabled"]
    provider: str
    llm_configured: bool
    model: str | None = None
    ml_models: list[str]


class AIConfigUpdateRequest(BaseModel):
    provider: Literal["auto", "gemini", "groq", "openai", "ollama"] = "auto"
    model: str = Field(default="", max_length=120)
    api_base_url: str | None = Field(default=None, max_length=300)
    api_key: str | None = Field(default=None, max_length=300)


class AIAnomalyReport(BaseModel):
    model: str
    sample_count: int
    anomaly_detected: bool
    anomaly_score: float
    summary: str


class AIFinding(BaseModel):
    severity: Literal["critical", "warning", "info"]
    category: str
    title: str
    evidence: str
    recommendation: str
    target_route: str | None = None


class AIClusterSummaryStats(BaseModel):
    nodes_total: int
    nodes_ready: int
    deployments_total: int
    deployments_healthy: int
    pods_total: int
    pods_running: int
    pods_unhealthy: int
    warning_events: int


class AIClusterInsightsResponse(BaseModel):
    cluster_scope: str
    health_score: int = Field(..., ge=0, le=100)
    engine_mode: Literal["sklearn-ml", "sklearn-ml+llm"]
    summary: str
    stats: AIClusterSummaryStats
    anomaly: AIAnomalyReport
    findings: list[AIFinding]


class AIAskRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=1000)
    cluster_id: int | None = None


class AISuggestedAction(BaseModel):
    label: str
    route: str


class AIAskResponse(BaseModel):
    question: str
    engine_mode: Literal["sklearn-ml", "sklearn-ml+llm"]
    detected_intent: str
    intent_confidence: float
    answer: str
    health_score: int = Field(..., ge=0, le=100)
    related_findings: list[AIFinding]
    suggested_actions: list[AISuggestedAction]


class AIAnalyzeResponse(BaseModel):
    resource_kind: Literal["Deployment", "Pod"]
    resource_name: str
    status: str
    engine_mode: Literal["sklearn-ml", "sklearn-ml+llm"]
    ml_classification: str
    ml_confidence: float
    summary: str
    root_causes: list[str]
    evidence: list[str]
    recommendations: list[str]
    findings: list[AIFinding]


class AIGenerateSpecRequest(BaseModel):
    prompt: str = Field(..., min_length=4, max_length=800)


class AIGenerateSpecResponse(BaseModel):
    engine_mode: Literal["sklearn-ml", "sklearn-ml+llm"]
    spec: ApplicationCreateRequest
    rationale: list[str]

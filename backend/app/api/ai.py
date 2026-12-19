from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_roles
from app.core.workload_policy import validate_k8s_name
from app.db.session import get_db
from app.models.user import User
from app.schemas.ai import (
    AIAnalyzeResponse,
    AIAskRequest,
    AIAskResponse,
    AIClusterInsightsResponse,
    AIConfigUpdateRequest,
    AIGenerateSpecRequest,
    AIGenerateSpecResponse,
    AIStatusResponse,
)
from app.services.ai_service import (
    analyze_deployment,
    analyze_pod,
    answer_cluster_question,
    generate_application_spec,
    get_ai_status,
    get_cluster_insights,
    update_ai_runtime_config,
)

router = APIRouter(prefix="/ai", tags=["AI Copilot"])


def _valid_name(name: str = Path(...)) -> str:
    try:
        return validate_k8s_name(name, "Resource name")
    except ValueError as exc:
        from fastapi import HTTPException

        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/status", response_model=AIStatusResponse)
def ai_status(
    current_user: User = Depends(get_current_user),
):
    return get_ai_status()


@router.put("/config", response_model=AIStatusResponse)
def ai_configure_provider(
    payload: AIConfigUpdateRequest,
    admin: User = Depends(require_roles("admin")),
):
    return update_ai_runtime_config(payload)


@router.get("/cluster-insights", response_model=AIClusterInsightsResponse)
def ai_cluster_insights(
    cluster_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return get_cluster_insights(db=db, cluster_id=cluster_id, user=current_user)


@router.post("/ask", response_model=AIAskResponse)
def ai_ask_copilot(
    payload: AIAskRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return answer_cluster_question(
        db=db,
        question=payload.question,
        cluster_id=payload.cluster_id,
        user=current_user,
    )


@router.get("/deployments/{name}/analyze", response_model=AIAnalyzeResponse)
def ai_analyze_deployment(
    name: str = Depends(_valid_name),
    cluster_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return analyze_deployment(
        db=db,
        name=name,
        cluster_id=cluster_id,
        user=current_user,
    )


@router.get("/pods/{name}/analyze", response_model=AIAnalyzeResponse)
def ai_analyze_pod(
    name: str = Depends(_valid_name),
    cluster_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return analyze_pod(
        db=db,
        name=name,
        cluster_id=cluster_id,
        user=current_user,
    )


@router.post("/generate-app-spec", response_model=AIGenerateSpecResponse)
def ai_generate_spec(
    payload: AIGenerateSpecRequest,
    current_user: User = Depends(get_current_user),
):
    return generate_application_spec(payload.prompt)

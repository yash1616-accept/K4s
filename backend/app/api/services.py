from fastapi import APIRouter

from app.services.network_service import list_services


router = APIRouter(
    prefix="/services",
    tags=["Services"]
)


@router.get("")
def get_services():
    return list_services()
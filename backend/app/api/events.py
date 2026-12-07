from fastapi import APIRouter

from app.services.event_service import list_events


router = APIRouter(
    prefix="/events",
    tags=["Events"]
)


@router.get("")
def get_events():
    return list_events()
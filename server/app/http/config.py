"""``GET /api/config``: the instance settings the client's pages follow, never hardcoded."""

from fastapi import APIRouter, Request

router = APIRouter(prefix="/api/config")


@router.get("")
def get_config(request: Request) -> dict[str, int | bool]:
    """How long a room stays open, in hours, and whether rooms can be public."""
    settings = request.app.state.settings
    return {
        "room_ttl_hours": settings.room_ttl_days * 24,
        "public_rooms": settings.public_rooms,
    }

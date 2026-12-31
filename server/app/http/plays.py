"""``GET /api/plays``: how much the inn is played, today and in total, for the footer and Home.

``today`` turns at midnight UTC, as ``daily_stats`` does. ``daily`` counts the open daily's
finished attempts, so it turns when the next daily opens.
"""

from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Request

from app import plays
from app.daily import day_of

router = APIRouter(prefix="/api/plays")


@router.get("")
async def get_plays(request: Request) -> dict[str, Any]:
    pool = await request.app.state.database()
    return await plays.totals(pool, day_of(datetime.now(UTC)))

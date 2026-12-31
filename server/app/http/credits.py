"""``GET /api/credits``: the players who wrote pack questions, for the client's ``/credits``.

Counted from the loaded packs rather than kept as a list, so an import that credits someone
new reaches the page with the release that ships it. Only a ``credit_shown`` question counts,
the same opt-in the reveal reads (``rooms/queries.py``): a player who asked not to be named on
screen is not named here either. ``asked`` is how often their questions came up in a game.
"""

from collections import Counter
from collections.abc import Iterable, Mapping
from typing import Any

from fastapi import APIRouter, Request

from app import plays
from app.questions.packs import Pack

router = APIRouter(prefix="/api/credits")


def authors(packs: Iterable[Pack], asked: Mapping[str, int]) -> list[dict[str, Any]]:
    """Each shown credit with its question count, most questions first, then by name."""
    counts = Counter(
        question["credit"]
        for pack in packs
        for question in pack.questions
        if question.get("credit_shown") is True and question.get("credit")
    )
    ranked = sorted(counts.items(), key=lambda entry: (-entry[1], entry[0].casefold()))
    return [
        {"name": name, "questions": count, "asked": asked.get(name, 0)} for name, count in ranked
    ]


@router.get("")
async def get_credits(request: Request) -> dict[str, Any]:
    """The question authors who agreed to be named."""
    asked = await plays.asked(await request.app.state.database())
    return {"authors": authors(request.app.state.packs, asked)}

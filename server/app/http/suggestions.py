"""``/api/suggestions`` for players, and ``/api/admin/suggestions`` for the operator.

A player sends a suggestion with no account: the client shows the form only after a
finished game, which is a courtesy, and the backstop is ``SUGGESTIONS_PER_HOUR`` per
address. ``GET .../allowance`` lets the form say the limit is reached before anything is
typed. As with creating a room, a suggestion is checked before the limiter counts it, so a
typo costs no quota; its picture is decoded after, so a flood of pictures costs the sender's
quota rather than the event loop's time. A request with the operator's bearer skips this limit
and the next two. ``POST .../similar`` names the pack questions one looks like while it is
written, by label alone, under ``SIMILAR_PER_HOUR``. ``POST .../try`` shows one as a room
would, open and revealed, and grades an answer to it, under ``TRIES_PER_HOUR``.

The admin routes are the one place the server hands out whole questions, answers
included: the operator reviews them there. ``main.py`` mounts them only with
``ADMIN_TOKEN``, behind the same bearer as the rest of ``/api/admin``.
"""

from datetime import UTC, datetime
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse, Response
from pydantic import Field

from app import suggestion_pictures, suggestions
from app.body import Body
from app.http.admin import is_operator, require_token
from app.http.ratelimit import client_key
from app.rooms.models import normalize_name

router = APIRouter(prefix="/api/suggestions")
admin_router = APIRouter(prefix="/api/admin/suggestions", dependencies=[Depends(require_token)])


class Suggestion(Body):
    kind: suggestions.Kind
    content: dict[str, Any]
    # ``normalize_name`` holds it to 1-``NAME_MAX``; this only bounds what is read.
    credit: str = Field(max_length=200)
    credit_shown: bool = Field(strict=True)
    # Base64, for the rounds in ``suggestions.PICTURE_MODES`` and only them.
    picture: str | None = Field(default=None, max_length=suggestion_pictures.MAX_ENCODED)
    # The part of a photo players see; without one it is the whole picture.
    crop: suggestion_pictures.Crop | None = None


def _host(request: Request) -> str:
    return request.client.host if request.client else ""


@router.get("/allowance")
async def allowance(request: Request) -> dict[str, Any]:
    """How many more this address may send this hour, and when the next frees up if none."""
    limiter = request.app.state.suggestions
    if is_operator(request):
        return {"left": limiter.limit, "retry_at": None}
    left, retry_at = limiter.left(client_key(_host(request)))
    return {"left": left, "retry_at": retry_at}


@router.post("", status_code=201)
async def suggest(body: Suggestion, request: Request) -> dict[str, Any]:
    credit = normalize_name(body.credit)
    content = suggestions.check(body.kind, body.content, body.credit_shown)
    suggestions.picture_check(body.kind, content, body.picture is not None)
    if not is_operator(request):
        request.app.state.suggestions.check(
            client_key(_host(request)), "too many suggestions from this address, try again later"
        )
    content, picture = await suggestions.with_picture(body.kind, content, body.picture, body.crop)
    content = suggestions.check(body.kind, content, body.credit_shown)
    pool = await request.app.state.database()
    suggestion = await suggestions.add(pool, body.kind, content, credit, body.credit_shown, picture)
    return {"id": suggestion}


class Draft(Body):
    content: dict[str, Any]


@router.post("/similar")
async def similar(body: Draft, request: Request) -> dict[str, Any]:
    """The pack questions a question being written looks like; nothing about suggestions."""
    content = suggestions.check_similar(body.content)
    if not is_operator(request):
        request.app.state.similar.check(
            client_key(_host(request)), "too many checks from this address, try again later"
        )
    state = request.app.state
    return {"matches": suggestions.similar_in_packs(state.packs, content, state.rooms.pictures)}


class Try(Body):
    content: dict[str, Any]
    value: Any = None


@router.post("/try")
async def try_question(body: Try, request: Request) -> dict[str, Any]:
    """A question being written as a room shows it, and what ``value`` would earn on it."""
    content = suggestions.check_similar(body.content)
    if not is_operator(request):
        request.app.state.tries.check(
            client_key(_host(request)), "too many tries from this address, try again later"
        )
    return suggestions.trial(content, body.value)


class Edit(Body):
    content: dict[str, Any]
    credit: str = Field(max_length=200)
    credit_shown: bool = Field(strict=True)
    # Another part of its photo to show; without one the part stays as it is.
    crop: suggestion_pictures.Crop | None = None


class StatusChange(Body):
    status: Literal["pending", "approved", "rejected"]


class ExportRequest(Body):
    status: Literal["approved", "imported"]


@admin_router.get("")
async def queue(request: Request, status: suggestions.Status = "pending") -> dict[str, Any]:
    pool = await request.app.state.database()
    return await suggestions.listing(pool, status, request.app.state.packs)


@admin_router.get("/{suggestion}/picture")
async def picture(suggestion: UUID, request: Request) -> Response:
    """The suggester's picture as players would see it, for the queue to draw under the bearer."""
    return _webp(await suggestion_pictures.data(await request.app.state.database(), suggestion))


@admin_router.get("/{suggestion}/picture/whole")
async def whole_picture(suggestion: UUID, request: Request) -> Response:
    """The screenshot a photo is cut from, for the operator to cut again."""
    return _webp(await suggestion_pictures.whole(await request.app.state.database(), suggestion))


def _webp(data: bytes | None) -> Response:
    if data is None:
        raise suggestions.SuggestionNotFound("no picture for this suggestion")
    return Response(data, media_type="image/webp", headers={"Cache-Control": "no-store"})


@admin_router.put("/{suggestion}")
async def edit(suggestion: UUID, body: Edit, request: Request) -> dict[str, Any]:
    credit = normalize_name(body.credit)
    pool = await request.app.state.database()
    return await suggestions.edit(
        pool, suggestion, body.content, credit, body.credit_shown, body.crop
    )


@admin_router.post("/{suggestion}/status")
async def change_status(suggestion: UUID, body: StatusChange, request: Request) -> dict[str, Any]:
    pool = await request.app.state.database()
    return await suggestions.set_status(pool, suggestion, body.status)


@admin_router.post("/export")
async def export(body: ExportRequest, request: Request) -> JSONResponse:
    """The file for ``make import-suggestions``. Exporting the approved ones marks them exported."""
    pool = await request.app.state.database()
    file = await suggestions.export(pool, body.status)
    name = f"suggestions-{body.status}-{datetime.now(UTC).date().isoformat()}.json"
    return JSONResponse(file, headers={"Content-Disposition": f'attachment; filename="{name}"'})


@admin_router.post("/imported")
async def imported(request: Request) -> dict[str, int]:
    """Move the exported approved suggestions to imported, once the operator has run the import."""
    pool = await request.app.state.database()
    return {"imported": await suggestions.mark_imported(pool)}

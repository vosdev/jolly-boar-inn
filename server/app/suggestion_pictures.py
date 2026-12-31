"""A suggester's own screenshot, kept with their suggestion until the operator imports it.

A ``picture_pin`` suggestion carries its picture in the same ``POST /api/suggestions``, as
base64 inside the JSON, so the route keeps the app's JSON-only rule. Whatever comes in is
decoded and written again as WebP: a re-encode drops EXIF, XMP and colour profiles along with
anything hidden after the image data, and gives the later picture work (grids, recolouring)
one format. A picture larger than ``MAX_SIDE`` on its longer side is shrunk to it.

The stored picture gets a random ``screenshot:<name>``, which the question's payload names
from the start, with the stored ``width`` and ``height``: the payload then passes the schema
while it waits, and the import writes the bytes to ``.pictures/screenshot/<name>.webp``.

A photo of a place is cut from its screenshot, which is stored whole beside the ``Crop`` its
suggester picked: the operator can then widen a poor one. The cut is made when it is read, and
the payload's ``width`` and ``height`` are always the cut's. Only the operator sees the rest.
"""

import asyncio
import base64
import binascii
import io
import secrets
import struct
from typing import Any, NamedTuple, Self
from uuid import UUID

import asyncpg
from PIL import ExifTags, Image, UnidentifiedImageError
from pydantic import Field

from app.body import Body
from app.errors import ApiError
from app.questions.types.map_pin import PHOTO_SHAPE

# What a browser sends from a screenshot tool. Anything else is refused before it is decoded.
FORMATS = frozenset({"PNG", "JPEG", "WEBP"})
MAX_BYTES = 5 * 1024 * 1024
# A 4K screenshot, the largest anyone takes in game, keeps its shape at half its pixels.
MAX_SIDE = 1920
# Smaller than this is not a screenshot a player could pin anything on.
MIN_SIDE = 200
# Checked on the header before any pixel is decoded: a few bytes can claim a huge image. A
# 4K or 5K screenshot fits; decoded as RGBA it is 64 MiB of a container's 512.
MAX_PIXELS = 4096 * 4096
QUALITY = 90
# The base64 of ``MAX_BYTES``; the route's body limit allows it.
MAX_ENCODED = 4 * -(-MAX_BYTES // 3)
PREFIX = "screenshot:"
# Modes Pillow shrinks smoothly as they are. Any other is converted first, at full size: a
# palette shrinks by nearest neighbour, and the rest are rare.
SHRINKS = frozenset({"RGB", "RGBA", "L", "LA"})
# A camera's block fits: a JPEG segment holds no more. A PNG's may be megabytes of one tag,
# and Pillow turns each number in it into a Python object.
MAX_EXIF = 64 * 1024
# What turns a picture upright, by its EXIF orientation. 1, or anything else, is upright.
TURNS = {
    2: Image.Transpose.FLIP_LEFT_RIGHT,
    3: Image.Transpose.ROTATE_180,
    4: Image.Transpose.FLIP_TOP_BOTTOM,
    5: Image.Transpose.TRANSPOSE,
    6: Image.Transpose.ROTATE_270,
    7: Image.Transpose.TRANSVERSE,
    8: Image.Transpose.ROTATE_90,
}
# One decode at a time, so concurrent uploads cannot each hold a full-size picture.
DECODES = asyncio.Semaphore(1)


class BadPicture(ApiError):
    status, code = 422, "bad_picture"


class Crop(Body):
    """The part of a picture to keep, as fractions of it, so it holds however the picture is
    shrunk. It is 16:9, so the height follows from the width."""

    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    width: float = Field(gt=0, le=1)


class Box(NamedTuple):
    """A ``Crop`` in whole pixels of a stored picture, its width whole steps of 16."""

    x: int
    y: int
    width: int

    @property
    def height(self) -> int:
        across, down = PHOTO_SHAPE
        return self.width // across * down

    @classmethod
    def of(cls, crop: Crop, width: int, height: int) -> Self:
        """``crop`` on a ``width`` by ``height`` picture, moved inside it where it sticks out."""
        across, down = PHOTO_SHAPE
        steps = min(round(crop.width * width / across), width // across, height // down)
        if steps * down < MIN_SIDE:
            raise BadPicture(f"the part to keep is at least {MIN_SIDE} pixels tall")
        return cls(
            min(round(crop.x * width), width - steps * across),
            min(round(crop.y * height), height - steps * down),
            steps * across,
        )


def decode(encoded: str) -> bytes:
    """The bytes of a base64 picture, or ``BadPicture``."""
    if len(encoded) > MAX_ENCODED:
        raise BadPicture(f"a picture is at most {MAX_BYTES // (1024 * 1024)} MB")
    try:
        body = base64.b64decode(encoded, validate=True)
    except binascii.Error as exc:
        raise BadPicture("the picture is not base64") from exc
    if not body:
        raise BadPicture("the picture is empty")
    return body


def reencode(body: bytes) -> tuple[bytes, int, int]:
    """``body`` as a WebP with no metadata, at most ``MAX_SIDE`` across; its width and height.

    ``BadPicture`` for anything not a PNG, JPEG or WebP within the limits.
    """
    try:
        with Image.open(io.BytesIO(body)) as opened:
            _check(opened)
            image = _small_upright(opened)
    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        SyntaxError,
        Image.DecompressionBombError,
    ) as exc:
        raise BadPicture("the picture could not be read") from exc
    with image:
        out = io.BytesIO()
        image.save(out, "WEBP", quality=QUALITY, method=4)
        return out.getvalue(), image.width, image.height


def _check(opened: Image.Image) -> None:
    if opened.format not in FORMATS:
        raise BadPicture("a picture is a PNG, JPEG or WebP")
    width, height = opened.size
    if width * height > MAX_PIXELS:
        raise BadPicture("the picture has too many pixels")
    if min(width, height) < MIN_SIDE:
        raise BadPicture(f"a picture is at least {MIN_SIDE} pixels each way")


def _small_upright(opened: Image.Image) -> Image.Image:
    """``opened`` shrunk, turned upright and in the mode the WebP keeps.

    Shrinking comes first, so the copies the turn and the conversion make are small ones; the
    bound is square, so shrinking before the turn gives the same size as after.
    """
    alpha = opened.mode in ("RGBA", "LA") or "transparency" in opened.info
    target = "RGBA" if alpha else "RGB"
    # A JPEG can decode straight to a fraction of its size, so the full one never exists.
    opened.draft(None, (MAX_SIDE, MAX_SIDE))
    if opened.mode in SHRINKS:
        image = opened
    else:
        image = opened.convert(target)
        opened.close()
    image.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
    # A phone photo stores its rotation in EXIF, which the re-encode drops.
    turn = TURNS.get(_orientation(image.info.get("exif")))
    if turn is not None:
        turned = image.transpose(turn)
        image.close()
        image = turned
    if image.mode == target:
        return image.copy() if image is opened else image
    converted = image.convert(target)
    image.close()
    return converted


def _orientation(block: object) -> int:
    """The orientation in an EXIF block, or 1 without one that can be read.

    Not ``ImageOps.exif_transpose``, which also writes the block back without its tag.
    """
    if not isinstance(block, bytes) or len(block) > MAX_EXIF:
        return 1
    exif = Image.Exif()
    try:
        exif.load(block)
        found = exif.get(ExifTags.Base.Orientation, 1)
    except KeyError, OSError, SyntaxError, TypeError, ValueError, struct.error:
        return 1
    return found if isinstance(found, int) else 1


async def prepare(encoded: str) -> tuple[bytes, int, int]:
    """``encoded`` decoded and re-encoded off the event loop, which runs every room."""
    body = decode(encoded)
    async with DECODES:
        return await asyncio.to_thread(reencode, body)


def fresh_name() -> str:
    """A screenshot asset id that says nothing about the suggestion or the picture."""
    return f"{PREFIX}suggested-{secrets.token_hex(8)}"


def placed(payload: dict[str, Any], name: str, width: int, height: int) -> dict[str, Any]:
    """``payload`` naming the stored picture, whatever the client put there."""
    return {**payload, "screenshot": name, "width": width, "height": height}


async def add(
    conn: asyncpg.Connection,
    suggestion: UUID,
    name: str,
    data: bytes,
    width: int,
    height: int,
    box: Box | None = None,
) -> None:
    """Keep the picture of ``suggestion``, inside the transaction that adds it."""
    await conn.execute(
        "insert into suggestion_pictures"
        " (suggestion_id, name, width, height, data, crop_x, crop_y, crop_width)"
        " values ($1, $2, $3, $4, $5, $6, $7, $8)",
        suggestion,
        name,
        width,
        height,
        data,
        *(box or (None, None, None)),
    )


async def recut(conn: asyncpg.Connection, suggestion: UUID, box: Box) -> None:
    """Keep another part of the picture of ``suggestion``."""
    await conn.execute(
        "update suggestion_pictures set crop_x = $2, crop_y = $3, crop_width = $4"
        " where suggestion_id = $1",
        suggestion,
        *box,
    )


def box_of(row: asyncpg.Record) -> Box | None:
    """The part of a stored picture players see, or ``None`` for all of it."""
    if row["crop_width"] is None:
        return None
    return Box(row["crop_x"], row["crop_y"], row["crop_width"])


async def crops(conn: asyncpg.Connection, suggestions: list[UUID]) -> dict[UUID, dict[str, float]]:
    """Each of ``suggestions`` with a cut picture, to its crop as a ``Crop`` is sent."""
    rows = await conn.fetch(
        "select suggestion_id, width, height, crop_x, crop_y, crop_width from suggestion_pictures"
        " where suggestion_id = any($1) and crop_width is not null",
        suggestions,
    )
    return {
        row["suggestion_id"]: {
            "x": row["crop_x"] / row["width"],
            "y": row["crop_y"] / row["height"],
            "width": row["crop_width"] / row["width"],
        }
        for row in rows
    }


async def shape(pool: asyncpg.Pool, suggestion: UUID) -> asyncpg.Record | None:
    """The stored picture's name, size and crop, without its bytes."""
    return await pool.fetchrow(
        "select name, width, height, crop_x, crop_y, crop_width"
        " from suggestion_pictures where suggestion_id = $1",
        suggestion,
    )


async def whole(pool: asyncpg.Pool, suggestion: UUID) -> bytes | None:
    """The stored picture of ``suggestion`` with nothing cut off, or ``None``."""
    return await pool.fetchval(
        "select data from suggestion_pictures where suggestion_id = $1", suggestion
    )


async def data(pool: asyncpg.Pool, suggestion: UUID) -> bytes | None:
    """The picture of ``suggestion`` as players see it, or ``None``."""
    row = await pool.fetchrow(
        "select data, crop_x, crop_y, crop_width from suggestion_pictures where suggestion_id = $1",
        suggestion,
    )
    if row is None:
        return None
    box = box_of(row)
    if box is None:
        return row["data"]
    async with DECODES:
        return await asyncio.to_thread(cut, row["data"], box)


def cut(body: bytes, box: Box) -> bytes:
    """The ``box`` of a stored picture, as a WebP of its own."""
    with Image.open(io.BytesIO(body)) as opened:
        part = opened.crop((box.x, box.y, box.x + box.width, box.y + box.height))
    with part:
        out = io.BytesIO()
        part.save(out, "WEBP", quality=QUALITY, method=4)
        return out.getvalue()

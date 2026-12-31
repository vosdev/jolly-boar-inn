"""How much the inn is played, for everyone to see: games, questions, and each author's own.

The games and questions are read back from ``daily_stats``. A game is solo when one player
started it. Only days from ``COUNTED_FROM`` on count, a fresh start: ``game_players`` is younger
than the rest, so earlier totals would not add up. ``author_plays`` is a counter of its own, since
``question_stats`` leaves out solo rooms and restarts when a question is edited.
"""

from datetime import date
from typing import Any

import asyncpg

from app.daily import SET_SIZE
from app.rooms.models import Room, RoomQuestion
from app.stats import Metric

SOLO = "1"
COUNTED_FROM = date(2027, 1, 1)

_QUESTIONS = (
    Metric.QUESTIONS_ALL_ANSWERED,
    Metric.QUESTIONS_TIMED_OUT,
    Metric.QUESTIONS_SKIPPED,
)

_COUNTED = (
    "day >= $5 and (metric = $1 or metric = any($3::text[]) or (metric = $4 and key = 'finished'))"
)


async def record(conn: asyncpg.Connection, room: Room, question: RoomQuestion) -> None:
    """Count a close for the question's named author; call inside the close's transaction.

    A question that closed on an empty room was seen by nobody, so it counts for nobody.
    """
    if question.suggested_by is None or not room.sockets:
        return
    await conn.execute(
        "insert into author_plays (name, plays) values ($1, 1)"
        " on conflict (name) do update set plays = author_plays.plays + 1",
        question.suggested_by,
    )


async def asked(pool: asyncpg.Pool) -> dict[str, int]:
    """How often each author's questions were asked, by name."""
    return {r["name"]: r["plays"] for r in await pool.fetch("select name, plays from author_plays")}


async def totals(pool: asyncpg.Pool, daily: date) -> dict[str, Any]:
    """Plays today (UTC) and in total, since when, and the finished attempts at ``daily``'s set."""
    rows = await pool.fetch(
        "select day = (now() at time zone 'utc')::date as today, min(day) as since,"
        " sum(count) filter (where metric = $1 and key <> $2) as party,"
        " sum(count) filter (where metric = $1 and key = $2) as solo,"
        " sum(count) filter (where metric = $4) as dailies,"
        " sum(count) filter (where metric = any($3::text[])) as questions"
        f" from daily_stats where {_COUNTED} group by 1",
        Metric.GAME_PLAYERS.value,
        SOLO,
        [metric.value for metric in _QUESTIONS],
        Metric.DAILY.value,
        COUNTED_FROM,
    )

    def summed(only_today: bool) -> dict[str, int]:
        used = [row for row in rows if row["today"] or not only_today]
        out = {
            kind: sum(row[kind] or 0 for row in used)
            for kind in ("party", "solo", "dailies", "questions")
        }
        # A daily room counts in no question metric.
        out["questions"] += out["dailies"] * SET_SIZE
        return out

    return {
        "today": summed(True),
        "total": summed(False),
        "since": min((row["since"] for row in rows), default=None),
        "daily": await pool.fetchval(
            "select count(*) from daily_attempts where day = $1 and finished_at is not null", daily
        ),
    }

"""The public play counts, and how often each named author's questions were asked."""

from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import plays
from app.daily import SET_SIZE, day_of
from tests.conftest import stub_mode
from tests.game_api import Game
from tests.test_daily_play import attempt
from tests.test_game import TANZANITE

NONE = {"party": 0, "solo": 0, "dailies": 0, "questions": 0}


@pytest.fixture(autouse=True)
def counted_from(monkeypatch: pytest.MonkeyPatch) -> None:
    """Count every day, whatever today is."""
    monkeypatch.setattr(plays, "COUNTED_FROM", date(2026, 1, 1))


def count(db, day, metric: str, key: str, n: int) -> None:
    db(
        "insert into daily_stats (day, metric, key, count) values ($1, $2, $3, $4)",
        day,
        metric,
        key,
        n,
    )


def signed(app: FastAPI, name: str, **credit: object) -> Iterator[str]:
    question = {**TANZANITE, "source": "pack", "difficulty": "easy", **credit}
    yield from stub_mode(app, name, "multiple_choice", [question])


@pytest.fixture
def shown_round(app: FastAPI, client: TestClient) -> Iterator[str]:
    yield from signed(app, "shown_round", credit="Tayka", credit_shown=True)


@pytest.fixture
def hidden_round(app: FastAPI, client: TestClient) -> Iterator[str]:
    yield from signed(app, "hidden_round", credit="Hidden", credit_shown=False)


def close_one(table, mode: str, *names: str) -> Game:
    game = table(*names, modes=[mode], questions=1, seconds=30, reveal_seconds=30)
    game.start()
    game.opened(0)
    game.skip()
    game.admin.take("question_closed")
    return game


def asked(db) -> dict[str, int]:
    return {row["name"]: row["plays"] for row in db("select * from author_plays")}


def test_nothing_played_is_all_zeros(client: TestClient) -> None:
    assert client.get("/api/plays").json() == {
        "today": NONE,
        "total": NONE,
        "since": None,
        "daily": 0,
    }


def test_games_split_by_how_many_started_them(client: TestClient, db) -> None:
    today = datetime.now(UTC).date()
    before = today - timedelta(days=3)
    count(db, today, "game_players", "1", 2)
    count(db, today, "game_players", "2-4", 3)
    count(db, before, "game_players", "1", 10)
    count(db, before, "game_players", "20+", 1)
    count(db, today, "daily", "finished", 4)
    count(db, today, "daily", "started", 9)
    count(db, today, "daily", "points", 9000)
    count(db, today, "questions_skipped", "bestiary", 5)
    count(db, before, "questions_timed_out", "bestiary", 6)
    count(db, before, "questions_all_answered", "bestiary", 7)
    # Counted before the player counts were, so of neither kind, and no part of `since`.
    count(db, before - timedelta(days=9), "games_started", "", 50)
    body = client.get("/api/plays").json()
    assert body["today"] == {
        "party": 3,
        "solo": 2,
        "dailies": 4,
        "questions": 5 + 4 * SET_SIZE,
    }
    assert body["total"] == {
        "party": 4,
        "solo": 12,
        "dailies": 4,
        "questions": 18 + 4 * SET_SIZE,
    }
    assert body["since"] == before.isoformat()


def test_days_before_the_fresh_start_are_left_out(client: TestClient, db, monkeypatch) -> None:
    today = datetime.now(UTC).date()
    monkeypatch.setattr(plays, "COUNTED_FROM", today)
    for day in (today, today - timedelta(days=1)):
        count(db, day, "game_players", "1", 2)
        count(db, day, "game_players", "2-4", 3)
        count(db, day, "daily", "finished", 1)
        count(db, day, "questions_skipped", "bestiary", 5)
    body = client.get("/api/plays").json()
    assert body["total"] == {"party": 3, "solo": 2, "dailies": 1, "questions": 5 + SET_SIZE}
    assert body["total"] == body["today"]
    assert body["since"] == today.isoformat()


def test_the_daily_counts_the_open_days_finished_attempts(client: TestClient, db) -> None:
    day = day_of(datetime.now(UTC))
    attempt(db, day, "a", 100)
    attempt(db, day, "b", 0, finished=False)
    attempt(db, day - timedelta(days=1), "c", 100)
    assert client.get("/api/plays").json()["daily"] == 1


def test_a_game_is_solo_when_its_host_starts_it_alone(
    table, shown_round: str, client: TestClient
) -> None:
    close_one(table, shown_round)
    close_one(table, shown_round, "Zezima")
    today = client.get("/api/plays").json()["today"]
    assert today == {"party": 1, "solo": 1, "dailies": 0, "questions": 2}


def test_a_close_counts_for_the_named_author_however_many_play(table, shown_round, db) -> None:
    close_one(table, shown_round)
    close_one(table, shown_round, "Woox", "Lynx")
    assert asked(db) == {"Tayka": 2}


def test_an_author_who_is_not_shown_is_not_counted(table, hidden_round, db) -> None:
    close_one(table, hidden_round, "Zezima")
    assert asked(db) == {}

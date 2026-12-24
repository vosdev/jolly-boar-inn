"""What a slow, failing or absent database, and a build that cannot read a stored question,
may cost a room: never more than the question it hits."""

import asyncio
import time
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app import main
from app.main import DatabaseUnavailable
from app.rooms import loop
from tests.conftest import stub_mode
from tests.game_api import Faults, Game, closed_after, lock_held, reseat
from tests.rooms_api import call


def seconds_until(stamp: str) -> float:
    return (datetime.fromisoformat(stamp) - datetime.now(UTC)).total_seconds()


@pytest.mark.parametrize("stall", [1.5, 4])
def test_a_stall_before_a_question_opens_costs_no_answer_time(
    table, faults: Faults, monkeypatch, stall: float
) -> None:
    """Four seconds is longer than the hold and the answer time together."""
    monkeypatch.setattr(loop, "question_hold", lambda question: 0.5)
    game = table("Zezima", seconds=3, reveal_seconds=1)
    game.start()
    game.opened(0)
    game.admin.take("question_closed")
    faults.stall("update rooms set current_index", stall)
    opened = game.admin.take("question_open")["question"]
    assert seconds_until(opened["ends_at"]) == pytest.approx(3, abs=0.6)


def test_a_slow_close_does_not_come_out_of_the_reveal(table, faults: Faults) -> None:
    game = table("Zezima", seconds=30, reveal_seconds=2)
    game.start()
    game.opened(0)
    faults.stall("update questions set closed_at = $1 where", 1.5)
    game.skip()
    closed = game.admin.take("question_closed")
    assert seconds_until(closed["next_at"]) == pytest.approx(2, abs=0.6)


@pytest.fixture
def choice_round(app: FastAPI, client: TestClient) -> Iterator[str]:
    yield from stub_mode(app, "choice_round", "multiple_choice")


def test_a_payload_this_build_cannot_time_costs_its_question_not_the_room(
    table, choice_round, db, evict
) -> None:
    game = table(
        "Zezima", seconds=30, modes=[{"mode": choice_round, "questions": 3}], reveal_seconds=1
    )
    game.start()
    game.opened(0)
    db("update questions set payload = payload #- '{payload,options}' where position = 1")
    assert evict(game.code)
    assert closed_after(game.admin) == 1012
    with game.client.websocket_connect(f"/ws/{game.code}") as ws:
        assert reseat(game.admin, ws).take("welcome")["room"]["status"] == "playing"


def test_an_end_game_queued_behind_a_restart_ends_the_round_once(app, table, db) -> None:
    """A timer step fails while the host taps End game, so the tap finds a room just loaded."""
    game = table("Zezima", seconds=30, questions=1)
    game.start()
    game.opened(0)
    rooms, room = app.state.rooms, game.room
    host = room.players[UUID(game.admin.id)]

    async def both() -> None:
        async with room.lock:
            restart = asyncio.create_task(rooms._restart(room))
            await asyncio.sleep(0)
            end = asyncio.create_task(rooms.end_game(game.code, host))
            await asyncio.sleep(0)
        await asyncio.gather(restart, end)

    call(game.client, both)
    (question,) = db("select closed_at, voided from questions where position = 0")
    assert (question["closed_at"] is not None, question["voided"]) == (True, True)
    with game.client.websocket_connect(f"/ws/{game.code}") as ws:
        welcome = reseat(game.admin, ws).take("welcome")["room"]
    assert (welcome["status"], welcome["phase"]) == ("finished", "idle")
    counted = db(
        "select metric, sum(count)::int as n from daily_stats"
        " where metric in ('rounds_started', 'rounds_ended_early', 'rounds_finished') group by 1"
    )
    assert {r["metric"]: r["n"] for r in counted} == {"rounds_started": 1, "rounds_ended_early": 1}


def test_a_peak_that_cannot_be_counted_does_not_cost_the_connection(
    app, table, monkeypatch
) -> None:
    game = table("Zezima", seconds=30)
    rooms, zezima = app.state.rooms, game.players[0]
    before = game.room.sockets[UUID(zezima.id)]

    async def down() -> None:
        raise DatabaseUnavailable("database unavailable")

    rooms._peaks.clear()
    monkeypatch.setattr(rooms, "_pool", down)
    with game.client.websocket_connect(f"/ws/{game.code}") as ws:
        assert reseat(zezima, ws).take("welcome")["room"]["status"] == "lobby"
        assert before.closing


def lose_a_commit(rooms: Any) -> None:
    """The next transaction commits, and its reply is lost on the way: Postgres alone knows."""
    real = rooms._pool

    class Conn:
        def __init__(self, conn: Any) -> None:
            self._conn = conn

        def __getattr__(self, name: str) -> Any:
            return getattr(self._conn, name)

        @asynccontextmanager
        async def transaction(self) -> AsyncIterator[None]:
            async with self._conn.transaction():
                yield
            rooms._pool = real
            raise ConnectionResetError("the connection went as the commit was answered")

    class Pool:
        def __init__(self, pool: Any) -> None:
            self._pool = pool

        @asynccontextmanager
        async def acquire(self) -> AsyncIterator[Conn]:
            async with self._pool.acquire() as conn:
                yield Conn(conn)

    async def pool() -> Pool:
        return Pool(await real())

    rooms._pool = pool


def test_a_start_whose_commit_went_unanswered_is_a_started_game(app, table) -> None:
    game = table("Zezima", seconds=30)
    lose_a_commit(app.state.rooms)
    game.admin.send(t="start_game")
    assert closed_after(game.admin) == 1011
    assert closed_after(game.players[0]) == 1012
    with game.client.websocket_connect(f"/ws/{game.code}") as ws:
        assert reseat(game.admin, ws).take("welcome")["room"]["status"] == "playing"


def test_an_answer_while_postgres_restarts_is_told_lost(
    app, client, table, monkeypatch, db
) -> None:
    """The restart takes the instance lock's connection too, so no pool is handed out."""
    game = table("Zezima", seconds=30)
    game.start()
    game.opened(0)

    async def refused(dsn: str) -> None:
        raise ConnectionRefusedError("the database is restarting")

    call(client, app.state.instance_lock.close)
    monkeypatch.setattr(main, "take_instance_lock", refused)
    game.answer(game.players[0], 0, game.right(0))
    with pytest.raises(WebSocketDisconnect) as closed:
        game.players[0].take("error")
    assert closed.value.code == 1011
    assert db("select 1 from answers") == []


def queued(game: Game, users: int) -> None:
    """Wait until ``users`` commands are waiting for the room lock."""
    deadline = time.monotonic() + 5
    while game.app.state.rooms._locks[game.code].users < users:
        assert time.monotonic() < deadline, "nothing queued on the room lock"
        time.sleep(0.005)


def test_an_answer_that_crosses_a_reconnect_is_not_stored_behind_the_new_screens_back(
    client, table, db
) -> None:
    """Both wait for the lock, the new socket first: its ``welcome`` says nothing is answered."""
    game: Game = table("Zezima", seconds=30)
    game.start()
    game.opened(0)
    zezima = game.players[0]
    # Read before the lock is held, since both take it.
    question_id, value = str(game.question(0).id), game.right(0)
    with client.websocket_connect(f"/ws/{game.code}") as ws:
        with lock_held(game):
            back = reseat(zezima, ws)
            queued(game, 1)
            zezima.send(t="answer", question_id=question_id, value=value)
            queued(game, 2)
        assert back.take("welcome")["your_answer"] is None
        assert closed_after(zezima) == 4000
        assert db("select 1 from answers") == []
        game.answer(back, 0, game.right(0))
        assert back.take("answer_ack")

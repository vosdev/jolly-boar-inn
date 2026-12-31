"""Fresh DB gets all tables; second start is a no-op; migrations are applied
against a throwaway database (the ``test_db_dsn`` fixture, driven by ``DATABASE_URL_TEST``).
"""

import asyncio
import hashlib
import json
import re
from pathlib import Path

import asyncpg
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.db import MIGRATIONS_DIR, MigrationError, create_pool, migration_files, run_migrations
from app.main import create_app
from app.rooms.models import hash_token
from tests.packs import PACKS_DIR
from tests.rooms_api import next_of

# These apply the migrations themselves, so each starts from a database with none.
pytestmark = pytest.mark.empty_database

# Section 5 of ideas/architecture.md.
TABLES = {
    "schema_migrations": {"version", "applied_at"},
    "rooms": {
        "id",
        "code",
        "status",
        "settings",
        "current_index",
        "created_at",
        "expires_at",
        "finished_at",
        "invite_key",
        "public",
        "custom_questions",
        "custom_author",
        "daily",
        "played_question_ids",
        "rematches",
    },
    "players": {
        "id",
        "room_id",
        "display_name",
        "avatar",
        "session_token_hash",
        "role",
        "team",
        "joined_at",
        "item",
        "item_round",
        "item_charges",
    },
    "questions": {
        "id",
        "room_id",
        "position",
        "question_id",
        "type",
        "mode",
        "source",
        "payload",
        "host_only",
        "round",
        "random_event",
        "author_player_id",
        "shown_at",
        "closed_at",
        "voided",
    },
    "answers": {
        "id",
        "question_id",
        "player_id",
        "value",
        "received_at",
        "correct",
        "points",
        "item_points",
        "item",
        "by_book",
    },
    "daily_stats": {"day", "metric", "key", "count"},
    "suggestion_pictures": {
        "suggestion_id",
        "name",
        "width",
        "height",
        "data",
        "crop_x",
        "crop_y",
        "crop_width",
    },
    "suggestions": {
        "id",
        "kind",
        "content",
        "credit",
        "credit_shown",
        "status",
        "created_at",
        "exported_at",
    },
    "reports": {"id", "mode", "question_id", "snapshot", "text", "status", "created_at"},
    "question_edits": {
        "question_id",
        "mode",
        "action",
        "question",
        "before",
        "updated_at",
        "exported_at",
    },
    "roster_edits": {"item_id", "action", "name", "before", "updated_at", "exported_at"},
    "question_stats": {
        "question_id",
        "mode",
        "answers",
        "credit_sum",
        "correct",
        "unanswered",
        "games",
    },
    "author_plays": {"name", "plays"},
    "daily_sets": {"day", "questions", "created_at"},
    "daily_attempts": {
        "day",
        "token_hash",
        "room_id",
        "started_at",
        "finished_at",
        "points",
        "results",
    },
    "answer_timings": {
        "type",
        "mode",
        "scoring",
        "pace",
        "items",
        "seconds",
        "elapsed_ms",
        "credit",
        "team",
        "played_on",
    },
}
ALL = list(range(1, 36))
INDEXES = {
    "rooms_code_idx",
    "rooms_expires_at_idx",
    "rooms_finished_at_idx",
    "players_session_idx",
    "players_room_name_idx",
    "answers_player_idx",
    "questions_author_idx",
    "rooms_custom_author_idx",
    "answer_timings_type_mode_idx",
}
# An applied migration never runs again, so an edit to one reaches a fresh database and no
# existing one. These pin what every deployment has already run.
SHA256 = {
    1: "7688e364db78aef458d8e55084b2087d8b8dbc097268863e48e67929b8d79a44",
    2: "ad5c919f962fc09fee3653437444c5ef3977c5602d8e5f190e244e0dc863133a",
    3: "d0733d31a40a29722161eaf6f5366e37528237266b3daaf81faf78c8f7a9e1ba",
    4: "cf97795fdd41e6b828f055f4be180d925e2029b33064c9606e25c837cb0532cb",
    5: "af8dd452c53482eded317da83c0206727393d26f352509ddf4397f0d342b3a9c",
    6: "bbec7d48543d0b1f22a9802f64e741f10b4a11307b8dfeeb549f30971633fd74",
    7: "60f12c5f4c085d303b469ca979dd0943258568dc02ea2f58d3ea0c8c69595c3f",
    8: "a6ec4722f4118bc7181679896f2715abca78b753ce6920e635846e05432c9ec2",
    9: "43d5a0abf02e2771222f4a21b536341e7d8e672475a67e9aad3597809668f0bb",
    10: "5c9e9836ba4f035d12c2fe365e513e67ba1d57f0a227c6ccf3f11884b7a065dd",
    11: "d8241c7d75ef13fd4b43cdf868980ec80dbf2e011d0ec47250bf3d969e60e835",
    12: "638b6d6735b9f54ea81a8bfa3f6e3caed87a67573efee809d9527665b0bfb7eb",
    13: "f6766fba757244517fa333915db96b8289571df7380e13d97ac88311d0d18cda",
    14: "1f61a4ee46712d37ef745d23b6a3e718ad519f66ac8128f271eedccdfafd60b0",
    15: "8ca843d86d7c0880fc7841a230277c546304faac0391c5bf54076cb653ea0135",
    16: "33f875986bb385d5383631d2396bf5ec5e26e6edc880384f5ad35661e80b2d9d",
    17: "ba2f52276eb9eaeeab21d8e212a2ae68f240f302d7692923621034183fd7378e",
    18: "536c677461ce01f7047f0c71336cf23685775bd71086aedd68e2c536e658f919",
    19: "a1691800ce95ff0768268e1e950083e2a4e514558b6a5a18a0f553caea81b98c",
    20: "c23b655cde296a23093d58eed3c89a9f47c4b552142c642dde11dbb0d1f81b12",
    21: "11ff28f70776e603733a8acc0f9933482a42a070f87c69b4f3cca1e29393b831",
    22: "41b450ea222bb9ac81cd7e48b2a7f78261d0ddf896afd15ca3d51d444526d8f1",
    23: "e46eceab84034bd0836d3f5e4b8f9fcd6e405a0144caa469c92041f702bb3e6f",
    24: "1ca102efca5344a02436ad288aea5794aebd4a26fb1d9b5adc342945984fe9d9",
    25: "9c2ba2e21b4ca78121ab23beb25b5e0de3f43562b65cc3246556ce2621c4683c",
    26: "aea6d9c9f34f2293236d56faca48a7e77b67cb43a7301199fc81b52bc22abcc8",
    27: "941c8ca1ed5f99fcfcbdeb2961961235225bcd2fe0d85c92c93fcce31f79247b",
    28: "71acacd97dc59dfc7c9e81322844364d723d4bea742f40c41f0d98b0875cff77",
    29: "5f00aa5733e64a3526a06a137357b85ada7d41eace68cdb2478c46200cced4e2",
    30: "202f41967c6ab1a98229741e2eb8645f21132d2e43599eb9a6116011d04ab3c0",
    31: "3c773323ff64f76fe65b5d4460514cff2963f60d3402aa01e55d6aa02d0da693",
    32: "6b987a19a8e0cc0670102d8011ab4dd4bcde2c405dfb318a05de2f34403ed5d2",
    33: "888248f2ab903406547b6731b6ae2da4f75e224089095120b44161396362b914",
    34: "834cf25507376f3ea89db81e2a36ece0bf0d8b5bc4b2d3587c6fcf964802c0a5",
    35: "6b485d011087b1752b0a72c8ac7342cace6ad590ac22da9968dff67317d71398",
}


async def _columns(pool: asyncpg.Pool) -> dict[str, set[str]]:
    rows = await pool.fetch(
        "select table_name, column_name from information_schema.columns"
        " where table_schema = 'public'"
    )
    out: dict[str, set[str]] = {}
    for row in rows:
        out.setdefault(row["table_name"], set()).add(row["column_name"])
    return out


async def _versions(pool: asyncpg.Pool) -> list[int]:
    rows = await pool.fetch("select version from schema_migrations order by version")
    return [row["version"] for row in rows]


@pytest.fixture
async def pool(test_db_dsn: str):
    pool = await create_pool(test_db_dsn)
    try:
        yield pool
    finally:
        await pool.close()


def test_migration_files_are_numbered_and_ordered() -> None:
    files = migration_files(MIGRATIONS_DIR)
    assert [version for version, _ in files] == ALL
    assert [path.name for _, path in files] == [
        "0001_init.sql",
        "0002_drop_admin_tokens.sql",
        "0003_question_rounds.sql",
        "0004_per_mode_rounds.sql",
        "0005_player_avatar.sql",
        "0006_question_mode.sql",
        "0007_random_events.sql",
        "0008_purge_index_drop_unused.sql",
        "0009_room_finished_at.sql",
        "0010_daily_stats.sql",
        "0011_invite_key.sql",
        "0012_public_rooms.sql",
        "0013_suggestions.sql",
        "0014_avatar_pet.sql",
        "0015_reports.sql",
        "0016_question_edits.sql",
        "0017_roster_edits.sql",
        "0018_examine_suggestions.sql",
        "0019_gauntlet_theme.sql",
        "0020_player_team.sql",
        "0021_question_stats.sql",
        "0022_tv_role.sql",
        "0023_short_names.sql",
        "0024_lobby_setup.sql",
        "0025_daily_sets.sql",
        "0026_daily_attempts.sql",
        "0027_played_questions.sql",
        "0028_rooms_custom_author_index.sql",
        "0029_answer_timings.sql",
        "0030_items.sql",
        "0031_book_answers.sql",
        "0032_suggestion_pictures.sql",
        "0033_prifddinas_theme.sql",
        "0034_photo_crops.sql",
        "0035_author_plays.sql",
    ]


def test_applied_migrations_are_unchanged() -> None:
    """Every shipped migration still has the bytes it shipped with."""
    for version, path in migration_files(MIGRATIONS_DIR):
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        assert version in SHA256, f"pin the new {path.name} in SHA256: {digest}"
        assert digest == SHA256[version], (
            f"{path.name} changed after it shipped, and a database that already ran it will"
            " never see the change. Put it back and add a new migration instead."
        )


async def test_fresh_db_gets_all_tables(pool: asyncpg.Pool) -> None:
    """Fresh DB gets all tables (and indexes) from section 5."""
    assert await run_migrations(pool) == ALL
    assert await _columns(pool) == TABLES
    rows = await pool.fetch("select indexname from pg_indexes where schemaname = 'public'")
    assert INDEXES <= {row["indexname"] for row in rows}
    assert await _versions(pool) == ALL


async def test_section_5_constraints_hold(pool: asyncpg.Pool) -> None:
    """The schema is section 5, not just tables with those names."""
    await run_migrations(pool)
    with pytest.raises(asyncpg.CheckViolationError):
        await pool.execute(
            "insert into rooms (code, status, settings, expires_at)"
            " values ('ABYSSAL', 'bogus', '{}', now())"
        )
    with pytest.raises(asyncpg.CheckViolationError):  # 0002: no unclaimed rooms any more
        await pool.execute(
            "insert into rooms (code, status, settings, expires_at)"
            " values ('ABYSSAL', 'created', '{}', now())"
        )
    # And exactly one check on the table, so 0002 replaced the old constraint rather
    # than adding a second one beside it under a name that did not match.
    checks = await pool.fetchval(
        "select count(*) from pg_constraint where conrelid = 'rooms'::regclass and contype = 'c'"
    )
    assert checks == 1
    await pool.execute(
        "insert into rooms (code, status, settings, expires_at)"
        " values ('ABYSSAL', 'lobby', '{}', now())"
    )
    with pytest.raises(asyncpg.UniqueViolationError):
        await pool.execute(
            "insert into rooms (code, status, settings, expires_at)"
            " values ('ABYSSAL', 'lobby', '{}', now())"
        )
    room_id = await pool.fetchval("select id from rooms")
    await pool.execute(
        "insert into players (room_id, display_name, session_token_hash)"
        " values ($1, 'Zezima', 'h1')",
        room_id,
    )
    with pytest.raises(asyncpg.UniqueViolationError):  # case-insensitive unique name per room
        await pool.execute(
            "insert into players (room_id, display_name, session_token_hash)"
            " values ($1, 'zezima', 'h2')",
            room_id,
        )
    named = (
        "insert into players (room_id, display_name, session_token_hash)"
        " values ($1, repeat('x', $2), $3)"
    )
    await pool.execute(named, room_id, 12, "h3")
    with pytest.raises(asyncpg.CheckViolationError):
        await pool.execute(named, room_id, 13, "h4")
    await pool.execute("delete from rooms")
    assert await pool.fetchval("select count(*) from players") == 0  # cascade


async def test_second_start_is_noop(pool: asyncpg.Pool) -> None:
    """Second start is a no-op."""
    assert await run_migrations(pool) == ALL
    before = await pool.fetch("select version, applied_at from schema_migrations")
    assert await run_migrations(pool) == []
    after = await pool.fetch("select version, applied_at from schema_migrations")
    assert [tuple(r) for r in after] == [tuple(r) for r in before]
    assert await _columns(pool) == TABLES


async def test_recorded_migration_missing_from_disk_refuses(
    pool: asyncpg.Pool, tmp_path: Path
) -> None:
    """db.py contract: refuse to start if a recorded migration file is missing."""
    await run_migrations(pool)
    with pytest.raises(MigrationError, match=re.escape(str(ALL))):
        await run_migrations(pool, tmp_path)


async def test_an_older_build_refuses_a_newer_database(pool: asyncpg.Pool, tmp_path: Path) -> None:
    """A rollback has files of its own, only not the newest: that is what sets it apart."""
    await run_migrations(pool)
    (tmp_path / "0001_a.sql").write_text("select 1")
    with pytest.raises(MigrationError, match="refusing to start"):
        await run_migrations(pool, tmp_path)


@pytest.mark.parametrize(
    ("names", "said"),
    [(["1_a.sql"], "NNNN_name"), (["0001_a.sql", "0001_b.sql"], "duplicate")],
)
def test_misnamed_migrations_are_refused(tmp_path: Path, names: list[str], said: str) -> None:
    for name in names:
        (tmp_path / name).write_text("select 1")
    with pytest.raises(MigrationError, match=said):
        migration_files(tmp_path)


async def test_lexical_order_and_one_transaction_per_file(
    pool: asyncpg.Pool, tmp_path: Path
) -> None:
    """db.py contract: lexical order, each file in one transaction, failures stop the run."""
    (tmp_path / "0002_b.sql").write_text("create table b (a_id int references a (id));")
    (tmp_path / "0001_a.sql").write_text("create table a (id int primary key);")
    (tmp_path / "0003_bad.sql").write_text("create table c (id int); insert into c values ('x');")
    with pytest.raises(MigrationError, match="0003_bad.sql"):
        await run_migrations(pool, tmp_path)
    assert set(await _columns(pool)) == {"schema_migrations", "a", "b"}
    assert await _versions(pool) == [1, 2]


def test_lifespan_runs_migrations(test_db_dsn: str, dist: Path) -> None:
    """Run at startup in lifespan."""
    settings = Settings(_env_file=None, database_url=test_db_dsn)
    with TestClient(create_app(settings, dist)) as client:
        assert client.get("/api/health").json()["db"] is True

    async def columns() -> dict[str, set[str]]:
        pool = await create_pool(test_db_dsn)
        try:
            return await _columns(pool)
        finally:
            await pool.close()

    assert asyncio.run(columns()) == TABLES


def test_0007_a_room_from_before_events_plays_its_custom_round_unchanged(
    test_db_dsn: str, dist: Path, tmp_path: Path, db
) -> None:
    """0007: a room made while the host's questions were still a round of their own.

    Its rows are written on 0001..0006 the way the previous release wrote them: a round of
    pack questions, then a trailing round of the host's own (``order: custom_last``), and
    settings that still say so. An app then starts on the database and applies 0007. The
    settings lose ``order``; the rows are not touched, so the custom round is still a round
    -- its own segment, after the pack one, events nowhere -- and it plays that way, with
    its author answering and scoring on it like anyone.
    """
    host_session, player_session = "host-from-before-events", "player-from-before-events"
    pack = json.loads((PACKS_DIR / "prices.json").read_text())
    questions = [q for q in pack["questions"] if q["mode"] == "more_less"][:4]
    for _, path in migration_files(MIGRATIONS_DIR)[:6]:
        (tmp_path / path.name).write_text(path.read_text())
    old_settings = {
        "modes": [{"mode": "more_less", "questions": 2, "seconds": 10}],
        "mode_order": "listed",
        "order": "custom_last",
        "reveal_seconds": 1,
        "splash_seconds": 0,
        "close_when_all_answered": True,
        "max_players": 50,
    }

    async def previous_release() -> None:
        pool = await create_pool(test_db_dsn)
        try:
            assert await run_migrations(pool, tmp_path) == [1, 2, 3, 4, 5, 6]
            room_id = await pool.fetchval(
                "insert into rooms (code, status, settings, expires_at)"
                " values ('ABYSSAL', 'lobby', $1, now() + interval '1 day') returning id",
                old_settings,
            )
            host = await pool.fetchval(
                "insert into players (room_id, display_name, session_token_hash, role)"
                " values ($1, 'Zezima', $2, 'admin') returning id",
                room_id,
                hash_token(host_session),
            )
            await pool.execute(
                "insert into players (room_id, display_name, session_token_hash)"
                " values ($1, 'Woox', $2)",
                room_id,
                hash_token(player_session),
            )
            await pool.executemany(
                "insert into questions (room_id, position, question_id, type, mode, source,"
                " payload, round, author_player_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
                [
                    (
                        room_id,
                        position,
                        q["id"],
                        q["type"],
                        "more_less" if position < 2 else "custom",
                        "pack" if position < 2 else "room",
                        {"payload": q["payload"], "tags": q["tags"]},
                        0 if position < 2 else 1,
                        None if position < 2 else host,
                    )
                    for position, q in enumerate(questions)
                ],
            )
        finally:
            await pool.close()

    asyncio.run(previous_release())
    settings = Settings(_env_file=None, database_url=test_db_dsn, packs_dir=PACKS_DIR)
    with TestClient(create_app(settings, dist)) as client:
        # The migration is the subject, not the splashes and the reveals.
        client.app.state.rooms.splashes = False
        client.app.state.rooms.reveal_seconds = 0
        assert [row["version"] for row in db("select version from schema_migrations")] == ALL
        (row,) = db("select settings from rooms")
        assert "order" not in row["settings"]
        assert row["settings"]["random_events"] is False
        rows = db("select random_event from questions order by position")
        assert [row["random_event"] for row in rows] == [None] * 4

        with (
            client.websocket_connect("/ws/ABYSSAL") as host,
            client.websocket_connect("/ws/ABYSSAL") as player,
        ):
            host.send_json({"t": "hello", "session": host_session})
            host_id = next_of(host, "welcome", limit=30)["you"]["id"]
            player.send_json({"t": "hello", "session": player_session})
            player_id = next_of(player, "welcome", limit=30)["you"]["id"]
            host.send_json({"t": "start_game"})
            for index, question in enumerate(questions):
                seen = {
                    name: next_of(ws, "question_open", limit=30)["question"]
                    for name, ws in (("host", host), ("player", player))
                }
                opened = seen["player"]
                segment = opened["segment"]
                own = index >= 2
                assert opened["index"] == index
                assert opened["mode"] == ("custom" if own else "more_less")
                assert (segment["mode"], segment["index"], segment["total"]) == (
                    ("custom", 1, 2) if own else ("more_less", 0, 2)
                )
                assert (segment["start"], segment["count"]) == ((2, 2) if own else (0, 2))
                assert seen["host"]["you_can_answer"] is True
                answer = question["payload"]["answer_index"]
                for ws in (host, player):
                    ws.send_json(
                        {"t": "answer", "question_id": opened["question_id"], "value": answer}
                    )
                next_of(host, "answer_ack", limit=30)
                next_of(player, "answer_ack", limit=30)
                results = next_of(host, "question_closed", limit=30)["results"]
                next_of(player, "question_closed", limit=30)
                assert set(results) == {host_id, player_id}
                if index == 1:
                    # Stored before ``standings_seconds`` existed, it reads as the
                    # default, and the first round ends in standings the host can skip.
                    update = next_of(host, "room_updated", limit=30)
                    while update["room"]["phase"] != "standings":
                        update = next_of(host, "room_updated", limit=30)
                    assert update["room"]["settings"]["standings_seconds"] == 10
                    index = update["room"]["current_index"]
                    host.send_json({"t": "skip", "phase": "standings", "index": index})
            finished = next_of(host, "game_finished", limit=30)

    points = {s["display_name"]: s["points"] for s in finished["standings"]}
    assert points["Woox"] > 0 and points["Zezima"] > 0
    rows = db(
        "select q.position, a.player_id from answers a join questions q on q.id = a.question_id"
    )
    assert sorted((row["position"], str(row["player_id"])) for row in rows) == sorted(
        [(position, pid) for position in range(4) for pid in (host_id, player_id)]
    )


async def test_0013_holds_a_suggestion_to_its_kinds_and_statuses(pool: asyncpg.Pool) -> None:
    await run_migrations(pool)
    insert = (
        "insert into suggestions (kind, content, credit, credit_shown, status)"
        " values ($1, '{}'::jsonb, 'Woox', false, $2)"
    )
    await pool.execute(insert, "item", "pending")
    for kind, status in (("riddle", "pending"), ("item", "exported")):
        with pytest.raises(asyncpg.CheckViolationError):
            await pool.execute(insert, kind, status)
    row = await pool.fetchrow("select status, exported_at, created_at from suggestions")
    assert (row["status"], row["exported_at"]) == ("pending", None)
    assert row["created_at"] is not None

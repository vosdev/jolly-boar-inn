"""Uri's Unravelling: clues to solve by hand. ``validate_packs.py`` checks they solve."""

import json
import random
from typing import Any

from app.config import REPO_ROOT
from app.modes import MODES, extra_answer_seconds
from app.questions.packs import load_packs
from app.questions.types import answer_seconds
from app.random_events import RANDOM_EVENTS
from app.rooms.hold import stem_lines
from app.rooms.selection import flatten, select
from app.rooms.settings import ModeSettings, RoomSettings
from app.suggestions import QUESTION_MODES

MODE = "uris_unravelling"
PACKS = REPO_ROOT / "data" / "packs"
FOUR = {"options": ["a", "b", "c", "d"]}


def questions() -> list[dict[str, Any]]:
    return json.loads((PACKS / f"{MODE}.json").read_text(encoding="utf-8"))["questions"]


def test_it_plays_bestiarys_types_with_time_to_work_a_clue_out() -> None:
    assert MODES[MODE].types == MODES["bestiary"].types
    assert MODES[MODE].is_round
    assert answer_seconds("multiple_choice", FOUR, "run", extra_answer_seconds(MODE)) == 23


def test_every_type_it_plays_takes_a_suggestion() -> None:
    assert QUESTION_MODES[MODE] == MODES[MODE].types


def test_the_pool_is_big_enough_to_replay_and_plays_every_type() -> None:
    pack = questions()
    assert 40 <= len(pack) <= 50
    assert {q["type"] for q in pack} == MODES[MODE].types
    assert {q["difficulty"] for q in pack} == {"easy", "medium", "hard"}
    assert all("random_event" not in q for q in pack)


def test_a_clues_text_is_what_the_sheet_types() -> None:
    payload = {"prompt": "Who does this anagram spell?", "quote": "A Zen She"}
    assert stem_lines("multiple_choice", MODE, payload) == [len(payload["quote"])]


def test_uri_is_a_round_host_so_never_a_random_event() -> None:
    assert "uri" not in RANDOM_EVENTS
    packs = load_packs(PACKS)
    settings = RoomSettings(
        modes=[ModeSettings(mode=MODE, questions=8)], random_event_frequency="more"
    )
    played = [q for _, q in flatten(select(packs, (), settings, random.Random(1)))]
    assert sum(q["mode"] == MODE for q in played) == 8

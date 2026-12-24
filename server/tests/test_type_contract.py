"""The rules every question type keeps, checked over ``TYPES``.

Each type's own test file covers what is particular to it. This one holds every type to
the contract the engine relies on without looking: whatever ``parse_value`` lets in grades
to credit in 0..1, nobody answering grades to nothing, a boolean, a null or a megabyte is
refused on arrival, and the open view carries none of what the reveal adds. A new type
adds one entry to ``EXAMPLES`` and gets all of it.
"""

import math
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any
from uuid import uuid4

import pytest

from app.modes import type_questions
from app.questions import schema
from app.questions.packs import load_packs
from app.questions.submission import Submission
from app.questions.types import (
    TYPES,
    answer_seconds,
    grace_of,
    reveal_seconds,
    scoring_of,
)
from app.questions.types.scoring import Scoring
from tests import answers
from tests.packs import PACKS_DIR


@dataclass(frozen=True)
class Example:
    """One question of a type, and answers to it the contract is tried on."""

    payload: dict[str, Any]
    valid: list[Any]
    invalid: list[Any]
    right: Any
    wrong: Any
    # Every key, at any depth, that ``reveal`` has and ``client_view`` does not.
    secret: frozenset[str]
    scoring: Scoring
    # Open and reveal, in seconds, at ``run`` pace.
    seconds: tuple[int, int]
    questions: tuple[int, int, int] = (5, 1, 30)


EXAMPLES: dict[str, Example] = {
    "more_less": Example(
        payload={
            "metric": "ge_price",
            "direction": "more",
            "options": [
                {"subject": {"name": "Abyssal whip", "asset": "item:4151"}, "value": 1650000},
                {"subject": {"name": "Dragon scimitar", "asset": "item:4587"}, "value": 60000},
            ],
            "answer_index": 0,
            "as_of": "2026-09-01",
        },
        valid=[0, 1],
        invalid=[2, -1, "0", 0.0, [0]],
        right=0,
        wrong=1,
        secret=frozenset({"value", "answer_index"}),
        scoring=Scoring.SPEED,
        seconds=(10, 5),
    ),
    "price_is_right": Example(
        payload={
            "subject": {"name": "Abyssal whip", "asset": "item:4151"},
            "value": 1600000,
            "min": 1100000,
            "max": 3000000,
            "as_of": "2026-09-20",
        },
        valid=[1100000, 1650000, 3000000],
        invalid=[1000000, 1655000, "1600000", 1600000.0, True],
        right=1600000,
        wrong=3000000,
        secret=frozenset({"value"}),
        scoring=Scoring.ACCURACY,
        seconds=(15, 6),
    ),
    "pick_from_list": Example(
        payload={
            "prompt": "A weapon from the abyss.",
            "vocab": "items",
            "answer_id": 4151,
            "subject": {"name": "Abyssal whip", "asset": "item:4151"},
            "image": "item:4151",
            "explanation": "Dropped by abyssal demons.",
        },
        valid=[4151, 4587],
        invalid=[999999, -1, "Abyssal whip", "4151", 4151.0],
        right=4151,
        wrong=4587,
        secret=frozenset({"answer_id", "subject", "name", "asset", "explanation"}),
        scoring=Scoring.STEP,
        seconds=(25, 6),
    ),
    "multiple_choice": Example(
        payload={
            "prompt": "Which boss drops the Tanzanite fang?",
            "options": ["Zulrah", "Vorkath", "Jad"],
            "answer_index": 0,
            "image": "item:12922",
            "explanation": "It is one of Zulrah's uniques.",
        },
        valid=[0, 2],
        invalid=[3, -1, "0", 0.0],
        right=0,
        wrong=1,
        secret=frozenset({"answer_index", "explanation"}),
        scoring=Scoring.SPEED,
        seconds=(16, 6),
    ),
    "map_pin": Example(
        payload={
            "intro": "A traveller asks the way.",
            "prompt": "Pin Falador and Varrock.",
            "targets": [
                {"name": "Falador", "min_x": 2940, "max_x": 3060, "min_y": 3310, "max_y": 3400},
                {"name": "Varrock", "min_x": 3170, "max_x": 3270, "min_y": 3380, "max_y": 3500},
            ],
            "bounds": {"min_x": 2800, "max_x": 3400, "min_y": 3200, "max_y": 3600},
            "reach": 80,
            "image": "npc:2042",
            "explanation": "Both are capitals.",
        },
        valid=[
            [{"x": 2965, "y": 3380}, {"x": 3213, "y": 3424}],
            [{"x": 3213, "y": 3424}, {"x": 2965, "y": 3380}],
            [{"x": 2800, "y": 3200}, {"x": 3399, "y": 3599}],
        ],
        invalid=[
            [{"x": 2965, "y": 3380}],
            [{"x": 2799, "y": 3380}, {"x": 3213, "y": 3424}],
            [{"x": 2965, "y": 3380}, {"x": 3400, "y": 3424}],
            {"x": 2965, "y": 3380},
            "2965,3380",
        ],
        right=[{"x": 2965, "y": 3380}, {"x": 3213, "y": 3424}],
        wrong=[{"x": 2800, "y": 3200}, {"x": 2801, "y": 3200}],
        secret=frozenset({"targets", "explanation", "name", "reach"}),
        scoring=Scoring.ACCURACY,
        seconds=(40, 12),
    ),
    "picture_pin": Example(
        payload={
            "intro": "A ranger asks for help.",
            "prompt": "Where is the safespot?",
            "screenshot": "screenshot:ice-demon-safespot",
            "width": 1600,
            "height": 900,
            "target": {"min_x": 0.4, "max_x": 0.5, "min_y": 0.4, "max_y": 0.6},
            "reach": 0.2,
            "explanation": "Behind the rock.",
        },
        valid=[{"x": 0, "y": 0}, {"x": 1, "y": 1}, {"x": 0.6, "y": 0.5}],
        invalid=[
            [{"x": 0.45, "y": 0.5}],
            {"x": 0.45},
            {"x": -0.1, "y": 0.5},
            {"x": 0.45, "y": 1.1},
            {"x": "0.45", "y": 0.5},
            "0.45,0.5",
        ],
        right={"x": 0.45, "y": 0.5},
        wrong={"x": 0.9, "y": 0.1},
        secret=frozenset({"target", "min_x", "max_x", "min_y", "max_y", "reach", "explanation"}),
        scoring=Scoring.ACCURACY,
        seconds=(20, 10),
    ),
    "closest_number": Example(
        payload={
            "prompt": "How many Zulrah kills did it take?",
            "answer": 100,
            "within": 5,
            "unit": "kc",
            "image": "npc:2042",
            "explanation": "Counted from the collection log.",
        },
        valid=[100, 99.5, -3, 0, 10**6],
        invalid=["100", math.inf, -math.inf, math.nan, 10**400],
        right=100,
        wrong=7,
        secret=frozenset({"answer", "explanation"}),
        scoring=Scoring.ACCURACY,
        seconds=(20, 8),
    ),
    "number_slider": Example(
        payload={
            "prompt": "What Mining level do you need to mine runite ore?",
            "answer": 85,
            "min": 1,
            "max": 99,
            "scale": "linear",
            "unit": "level",
            "image": "item:451",
            "explanation": "Runite ore needs 85 Mining.",
        },
        valid=[1, 50, 85, 99],
        invalid=[0, 100, "85", 85.0, True, None],
        right=85,
        wrong=50,
        secret=frozenset({"answer", "explanation"}),
        scoring=Scoring.ACCURACY,
        seconds=(15, 8),
    ),
    "free_text": Example(
        payload={
            "prompt": "Who was the first to 99 in every skill?",
            "accepted": ["Zezima", "Zezzy"],
            "max_distance": 1,
            "image": "npc:3106",
            "subject": {"name": "Zezima"},
            "explanation": "Or so the legend goes.",
        },
        valid=["Zezima", "zezma", "x" * 80],
        invalid=["", "x" * 81, 1, "a\x00b", ["Zezima"]],
        right="zezima",
        wrong="Woox",
        secret=frozenset({"accepted", "subject", "name", "explanation"}),
        scoring=Scoring.SPEED,
        seconds=(20, 7),
    ),
    "pick_all_that_apply": Example(
        payload={
            "prompt": "Which of these are spiders?",
            "options": ["Kalphite Queen", "Sarachnis", "Venenatis", "Scorpia"],
            "answer_indices": [1, 2],
            "picks": 2,
            "image": "npc:8713",
            "explanation": "Scorpia is a scorpion and the Kalphite Queen an insect.",
        },
        valid=[[1, 2], [3, 0], [0, 1]],
        invalid=[[1], [1, 2, 3], [1, 1], [1, 4], [-1, 1], [1, True], 1, "1,2", [1.0, 2.0], []],
        # Shown positions: the shuffle shows Venenatis first and Sarachnis last.
        right=[0, 3],
        wrong=[1, 2],
        secret=frozenset({"answer_indices", "explanation"}),
        scoring=Scoring.SPEED,
        seconds=(22, 8),
    ),
    "ordering": Example(
        payload={
            "prompt": "Put these metals in order.",
            "ends": ["Weakest", "Strongest"],
            "entries": [
                {"text": "Bronze", "rank": 1, "detail": "Level 1"},
                {"text": "Iron", "rank": 2, "detail": "Level 10"},
                {"text": "Steel", "rank": 3, "detail": "Level 20"},
                {"text": "Mithril", "rank": 4, "detail": "Level 30"},
            ],
            "answer": [0, 1, 2, 3],
            "image": "item:2349",
            "explanation": "Each needs ten more Smithing than the last.",
        },
        # Shown as Bronze, Iron, Mithril, Steel.
        valid=[[0, 1, 2, 3], [3, 2, 1, 0], [2, 0, 3, 1]],
        invalid=[
            [0, 1, 2],
            [0, 1, 2, 2],
            [0, 1, 2, 4],
            [-1, 0, 1, 2],
            [0, 1, 2, True],
            [0.0, 1, 2, 3],
            [0, 1, 2, 3, 0],
            [],
            "0132",
            0,
        ],
        right=[0, 1, 3, 2],
        wrong=[1, 0, 3, 2],
        secret=frozenset({"rank", "detail", "answer", "explanation"}),
        scoring=Scoring.SPEED,
        seconds=(30, 12),
    ),
    "matching": Example(
        payload={
            "prompt": "Match each boss to where it is fought.",
            "fields": [
                {"text": "Zulrah"},
                {"text": "Vorkath"},
                {"text": "Kraken"},
                {"text": "Sarachnis"},
            ],
            "options": [
                {"text": "Zul-Andra", "detail": "West of Tirannwn"},
                {"text": "Ungael"},
                {"text": "Kraken Cove"},
                {"text": "Forthos Dungeon"},
                {"text": "Karuulm Slayer Dungeon"},
            ],
            "answer": [0, 1, 2, 3],
            "image": "item:12934",
            "explanation": "Each lives alone in its lair.",
        },
        # Shown as Forthos Dungeon, Zul-Andra, Ungael, Kraken Cove, Karuulm Slayer Dungeon.
        valid=[[1, 2, 3, 0], [4, 3, 2, 1], [0, 1, 2, 3]],
        invalid=[
            [1, 2, 3],
            [1, 2, 3, 3],
            [1, 2, 3, 5],
            [-1, 1, 2, 3],
            [1, 2, 3, True],
            [1.0, 2, 3, 0],
            [1, 2, 3, 0, 4],
            [],
            "1230",
            1,
        ],
        right=[1, 2, 3, 0],
        wrong=[2, 3, 0, 1],
        secret=frozenset({"detail", "answer", "explanation"}),
        scoring=Scoring.SPEED,
        seconds=(30, 12),
    ),
}

# Refused by every type, whatever its shape: ``true`` is ``1`` to Python, ``null`` is
# nothing, and a megabyte is no answer to anything.
REFUSED_BY_ALL: list[Any] = [True, False, None, "x" * 2**20, [0] * 2**17, {"value": 0}]


def example(type_id: str) -> Example:
    """The type's entry in ``EXAMPLES``; a type without one fails every rule by name."""
    if type_id not in EXAMPLES:
        pytest.fail(f"{type_id} is in TYPES but has no entry in test_type_contract.EXAMPLES")
    return EXAMPLES[type_id]


def right_value(type_id: str) -> Any:
    """An answer to the type's example question that grades 1.0."""
    return example(type_id).right


def wrong_value(type_id: str) -> Any:
    """An answer to the type's example question that grades below 1.0."""
    return example(type_id).wrong


def keys_anywhere(node: Any) -> Iterator[str]:
    if isinstance(node, dict):
        for key, value in node.items():
            yield key
            yield from keys_anywhere(value)
    elif isinstance(node, list):
        for value in node:
            yield from keys_anywhere(value)


def grade_alone(type_id: str, value: Any) -> float:
    player = uuid4()
    credit = TYPES[type_id].grade(example(type_id).payload, [Submission(player, value)])
    assert set(credit) == {player}
    return credit[player]


per_type = pytest.mark.parametrize("type_id", list(TYPES))


def test_every_type_has_an_example_and_no_example_is_stale() -> None:
    assert EXAMPLES.keys() == TYPES.keys()


@per_type
def test_the_example_is_a_valid_consistent_question(type_id: str) -> None:
    payload = example(type_id).payload
    envelope = {"type": type_id, "mode": "custom", "source": "room", "tags": [], "payload": payload}
    envelope["id"] = schema.content_id(envelope)
    assert schema.schema_errors(envelope) == []
    assert TYPES[type_id].check(payload) == []


@per_type
def test_every_value_parse_value_accepts_grades_to_credit_in_zero_to_one(type_id: str) -> None:
    ex, module = example(type_id), TYPES[type_id]
    parsed = [module.parse_value(ex.payload, v) for v in [*ex.valid, ex.right, ex.wrong]]
    assert None not in parsed
    # Alone, and all at once: ``closest_number`` grades each answer against the others.
    submissions = [Submission(uuid4(), value) for value in parsed]
    together = module.grade(ex.payload, submissions)
    assert set(together) == {s.player_id for s in submissions}
    for credit in [*together.values(), *(grade_alone(type_id, value) for value in parsed)]:
        assert type(credit) is float
        assert 0.0 <= credit <= 1.0


@per_type
def test_parse_value_is_its_own_canonical_form(type_id: str) -> None:
    """What the room stores parses to itself, so a reloaded answer is the answer."""
    ex, module = example(type_id), TYPES[type_id]
    for value in [*ex.valid, ex.right, ex.wrong]:
        canonical = module.parse_value(ex.payload, value)
        assert module.parse_value(ex.payload, canonical) == canonical


@per_type
def test_the_right_answer_is_full_credit_and_the_wrong_one_is_not(type_id: str) -> None:
    module, payload = TYPES[type_id], example(type_id).payload
    assert grade_alone(type_id, module.parse_value(payload, right_value(type_id))) == 1.0
    assert grade_alone(type_id, module.parse_value(payload, wrong_value(type_id))) < 1.0


@per_type
def test_the_game_tests_answers_are_right_and_wrong_as_they_say(type_id: str) -> None:
    """``tests/answers.py``, which every game test answers through, worked out from the
    payload rather than written down, so it holds for whatever question a room draws."""
    module, payload = TYPES[type_id], example(type_id).payload
    right = module.parse_value(payload, answers.right_value(type_id, payload))
    wrong = module.parse_value(payload, answers.wrong_value(type_id, payload))
    assert right is not None and wrong is not None
    assert grade_alone(type_id, right) == 1.0
    assert grade_alone(type_id, wrong) < 1.0


SHIPPED = [q for pack in load_packs(PACKS_DIR) for q in pack.questions]


def _credits(question: dict[str, Any]) -> tuple[float, float] | None:
    """What the game tests' right and wrong answers earn; ``None`` if either is refused."""
    module, payload = TYPES[question["type"]], question["payload"]
    right = module.parse_value(payload, answers.right_value(question["type"], payload))
    wrong = module.parse_value(payload, answers.wrong_value(question["type"], payload))
    if right is None or wrong is None:
        return None
    one, other = uuid4(), uuid4()
    credit = module.grade(payload, [Submission(one, right), Submission(other, wrong)])
    return credit.get(one, 0.0), credit.get(other, 0.0)


def test_the_game_tests_answers_hold_for_every_shipped_question() -> None:
    """A room may draw any of them, and an answer the server refuses is never acked."""
    assert SHIPPED
    earned = {question["id"]: _credits(question) for question in SHIPPED}
    assert {
        id_: got for id_, got in earned.items() if got is None or not got[0] == 1.0 > got[1]
    } == {}


def _can_earn_nothing(question: dict[str, Any]) -> bool:
    # A pick-all with more picks than wrong options must tick a right one.
    payload = question["payload"]
    if question["type"] != "pick_all_that_apply" or "picks" not in payload:
        return True
    return len(payload["options"]) - len(payload["answer_indices"]) >= payload["picks"]


def _alone(question: dict[str, Any]) -> float:
    """What the game tests' wrong answer earns when nobody else answers."""
    module, payload = TYPES[question["type"]], question["payload"]
    wrong = module.parse_value(payload, answers.wrong_value(question["type"], payload))
    player = uuid4()
    return module.grade(payload, [Submission(player, wrong)]).get(player, 0.0)


def test_the_game_tests_wrong_answer_earns_nothing() -> None:
    """A game test that answers wrong expects no points, whichever question it draws."""
    earned = {
        question["id"]: _alone(question) for question in SHIPPED if _can_earn_nothing(question)
    }
    assert {id_: got for id_, got in earned.items() if got != 0.0} == {}


@per_type
def test_nobody_answering_grades_to_nothing(type_id: str) -> None:
    assert TYPES[type_id].grade(example(type_id).payload, []) == {}


@per_type
def test_parse_value_refuses_a_boolean_a_null_a_megabyte_and_the_malformed(type_id: str) -> None:
    ex, module = example(type_id), TYPES[type_id]
    for value in [*REFUSED_BY_ALL, *ex.invalid]:
        assert module.parse_value(ex.payload, value) is None, repr(value)[:40]


@per_type
def test_the_open_view_has_none_of_what_the_reveal_adds(type_id: str) -> None:
    ex, module = example(type_id), TYPES[type_id]
    view = set(keys_anywhere(module.client_view(ex.payload)))
    revealed = set(keys_anywhere(module.reveal(ex.payload)))
    assert view <= revealed
    assert revealed - view == ex.secret


@per_type
def test_no_frame_names_the_picture_s_asset(type_id: str) -> None:
    """A picture goes on the wire as ``picture``, a random name, and never as ``image``: for
    some modes that asset id is the answer, and beside the name it would say which is which."""
    if "image" not in schema.load_schema()["$defs"][type_id]["properties"]:
        return
    ex, module = example(type_id), TYPES[type_id]
    payload = {**ex.payload, "image": "item:4151"}
    assert "image" not in module.client_view(payload)
    assert "image" not in module.reveal(payload)


@per_type
def test_an_npc_s_intro_is_shown_open_and_in_the_reveal(type_id: str) -> None:
    """Every type whose schema takes an ``intro`` puts it on the wire from the first frame."""
    if "intro" not in schema.load_schema()["$defs"][type_id]["properties"]:
        return
    ex, module = example(type_id), TYPES[type_id]
    payload = {**ex.payload, "intro": "Don't just stand there on my allotment."}
    envelope = {"type": type_id, "mode": "custom", "source": "room", "tags": [], "payload": payload}
    envelope["id"] = schema.content_id(envelope)
    assert schema.schema_errors(envelope) == []
    assert module.client_view(payload)["intro"] == payload["intro"]
    assert module.reveal(payload)["intro"] == payload["intro"]


@per_type
def test_each_type_states_its_timing_and_its_scoring(type_id: str) -> None:
    ex = example(type_id)
    assert scoring_of(type_id) is ex.scoring
    timing = answer_seconds(type_id, ex.payload, "run"), reveal_seconds(type_id, ex.payload, "run")
    assert timing == ex.seconds
    questions = type_questions(type_id)
    assert (questions.default, questions.minimum, questions.maximum) == ex.questions


@per_type
def test_each_type_states_a_grace_from_zero_up_to_one(type_id: str) -> None:
    grace = TYPES[type_id].GRACE
    assert isinstance(grace, float)
    assert 0.0 <= grace < 1.0
    assert grace_of(type_id) == grace

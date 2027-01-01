"""``scripts/crowd.py``: its bots can answer every shipped question, rightly and wrongly."""

import json
import random
import sys
from typing import Any

import pytest

from app.config import REPO_ROOT
from app.questions.types import TYPES
from tests.packs import PACKS_DIR, load_packs_once
from tests.test_picture_pin import FREE, INVENTORY

sys.path.insert(0, str(REPO_ROOT / "server" / "scripts"))

import crowd  # noqa: E402

QUESTIONS = [q for pack in load_packs_once(PACKS_DIR) for q in pack.questions]
# No pack ships a picture to pin: those questions come from players' screenshots.
QUESTIONS += [
    {"type": "picture_pin", "mode": "pin_round", "payload": payload}
    for payload in (FREE, INVENTORY)
]


def _asked(index: int, question: dict[str, Any]) -> crowd.Question:
    return crowd.Question(
        id=str(index),
        type=question["type"],
        mode=question["mode"],
        payload=question["payload"],
        hardness=0.0,
        slow=False,
    )


def test_every_type_has_a_question_to_try() -> None:
    assert {q["type"] for q in QUESTIONS} == TYPES.keys()


@pytest.mark.parametrize("right", [True, False], ids=["right", "wrong"])
@pytest.mark.parametrize("type_", sorted(TYPES))
def test_the_bots_can_answer_every_question(type_: str, right: bool) -> None:
    failed = []
    for index, question in enumerate(QUESTIONS):
        if question["type"] != type_:
            continue
        q = _asked(index, question)
        try:
            # ``value_for`` itself grades what it returns, and raises if nothing fits.
            crowd.value_for(q, right, random.Random(index), set())
        except Exception as exc:
            failed.append(f"{question['mode']}: {question.get('prompt')}: {exc!r}")
    assert failed == []


def test_wrong_answers_are_borrowed_from_the_random_events_too() -> None:
    for path in (REPO_ROOT / "data" / "packs" / "random_events").glob("*.json"):
        for question in json.loads(path.read_text(encoding="utf-8"))["questions"]:
            assert question["payload"] in crowd._pack_questions(question["mode"]), path.name

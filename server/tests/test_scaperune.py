"""ScapeRune: the answer on the stage, four questions on the buttons."""

import pytest

from app.modes import MODES, extra_answer_seconds
from app.questions.schema import mode_errors
from app.questions.types import answer_seconds
from app.rooms.hold import stem_lines

FOUR = {"options": ["a", "b", "c", "d"]}


def test_a_round_is_four_buttons_with_time_to_read_them() -> None:
    assert MODES["scaperune"].types == {"multiple_choice"}
    assert MODES["scaperune"].options == (4, 4)
    extra = extra_answer_seconds("scaperune")
    assert answer_seconds("multiple_choice", FOUR, "run", extra) == 30
    assert answer_seconds("multiple_choice", FOUR, "teleport", extra) == 23


def test_a_mode_this_build_lacks_adds_no_time() -> None:
    assert extra_answer_seconds("gone") == 0


@pytest.mark.parametrize("options", [["a", "b", "c"], ["a", "b", "c", "d", "e"]])
def test_anything_but_four_options_is_refused(options: list[str]) -> None:
    question = {"type": "multiple_choice", "mode": "scaperune", "source": "pack"}
    payload = {"prompt": "Zaff", "options": options, "answer_index": 0}
    assert mode_errors({**question, "payload": payload})


def test_an_ordered_answer_types_one_line_per_entry() -> None:
    view = {"prompt": "Rush\nBurst\nBlitz"}
    assert stem_lines("multiple_choice", "scaperune", view) == [4, 5, 5]
    assert stem_lines("multiple_choice", "who_said_that", view) == [len(view["prompt"])]

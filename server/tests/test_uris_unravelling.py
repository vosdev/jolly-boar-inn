"""Uri's Unravelling: clues to solve by hand. ``validate_packs.py`` checks they solve."""

from app.modes import MODES, extra_answer_seconds
from app.questions.types import answer_seconds
from app.rooms.hold import stem_lines

MODE = "uris_unravelling"
FOUR = {"options": ["a", "b", "c", "d"]}


def test_it_plays_bestiarys_types_with_time_to_work_a_clue_out() -> None:
    assert MODES[MODE].types == MODES["bestiary"].types
    assert MODES[MODE].is_round
    assert answer_seconds("multiple_choice", FOUR, "run", extra_answer_seconds(MODE)) == 23


def test_a_clues_text_is_what_the_sheet_types() -> None:
    payload = {"prompt": "Who does this anagram spell?", "quote": "A Zen She"}
    assert stem_lines("multiple_choice", MODE, payload) == [len(payload["quote"])]

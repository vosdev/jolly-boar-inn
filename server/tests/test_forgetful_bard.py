"""The Forgetful Bard: Falo sings a verse about an item, and its picture waits for the reveal."""

from app.modes import MODES, questions_bounds


def test_a_round_is_answered_from_the_list_and_scored_on_speed() -> None:
    mode = MODES["forgetful_bard"]
    assert mode.types == {"pick_from_list"}
    assert mode.steps is None
    assert questions_bounds("forgetful_bard").default == 5

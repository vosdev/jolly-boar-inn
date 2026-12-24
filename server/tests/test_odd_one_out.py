"""Odd One Out: a hand-written round of four to six names, all alike but one."""

from app.questions import schema


def test_a_three_option_question_is_refused() -> None:
    """ "Which one doesn't belong" needs a crowd for the odd one to stand out from."""
    question = {
        "type": "multiple_choice",
        "mode": "odd_one_out",
        "source": "pack",
        "tags": [],
        "payload": {
            "prompt": "Which one doesn't belong?",
            "options": ["Onion", "Dharok", "Torag"],
            "answer_index": 0,
        },
    }
    question["id"] = schema.content_id(question)
    assert schema.errors(question) == ["$.payload.options: 'odd_one_out' offers 4 to 6 options"]

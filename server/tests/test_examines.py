"""``data/packs/examine.json``: the hand-written examine lines Guess the Examine is played from.

It is the file people contribute to; ``validate_packs.py`` holds it to its rules.
"""

import json
from typing import Any

from app.config import REPO_ROOT

PATH = REPO_ROOT / "data" / "packs" / "examine.json"


def pack() -> dict[str, Any]:
    return json.loads(PATH.read_text(encoding="utf-8"))


def test_the_pack_is_hand_written_and_has_questions() -> None:
    assert set(pack()) == {"pack", "questions"}
    assert pack()["questions"], "no examines"

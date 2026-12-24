"""Who's That NPC?: a shadow named from the curated list, or a render among look-alikes."""

import json
from typing import Any

from app.config import REPO_ROOT
from app.modes import MODES, questions_bounds


def questions() -> list[dict[str, Any]]:
    path = REPO_ROOT / "data" / "packs" / "whos_that_npc.json"
    return json.loads(path.read_text(encoding="utf-8"))["questions"]


def shadows() -> list[dict[str, Any]]:
    return [q for q in questions() if q["type"] == "pick_from_list"]


def renders() -> list[dict[str, Any]]:
    return [q for q in questions() if q["type"] == "multiple_choice"]


def test_whos_that_npc_is_shadows_and_renders() -> None:
    assert MODES["whos_that_npc"].types == {"pick_from_list", "multiple_choice"}
    assert questions_bounds("whos_that_npc").default == 5


def test_every_question_is_a_shadow_or_a_render() -> None:
    assert len(shadows()) + len(renders()) == len(questions())
    assert renders()

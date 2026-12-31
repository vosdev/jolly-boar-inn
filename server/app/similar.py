"""How much a suggested question looks like one the game has, from 0 to 100.

A question is its prompt, with any quote, and its right answer, both in ``free_text``'s
normal form so case, punctuation and spacing never tell two apart. Prompts compare by the
Dice coefficient of their character trigrams, which forgives a reworded clause or a typo
where comparing words would not. Answers count as the same when they are equal in that
form (any accepted spelling of a free-text answer will do) and fall back to the trigrams
otherwise. The prompt weighs more: two questions asking the same thing are a duplicate
whatever their answers, and many different questions share an answer like "Yes" or "3".

Some rounds need their own rule. Odd One Out always asks the same thing, so its options are
the question, compared as a set so a shuffle is no disguise. Who's That NPC? asks the same
too, and its NPC is the whole question: the same NPC is 100, another 0. The Forgetful Bard's
verses differ, but an item with a verse is worth flagging, so the same item is 100 and two
items compare as any question does. The Sphinx always asks the same, so there two items are 0.

A map round goes by the place, not the words. The same name is 100, since a place asked twice
is one question, and otherwise the score is how much of their ground two boxes share: a palace
inside its town is its own question. A photo's name is only read at the reveal, and one town
holds many photos, so two photos go by the tiles between them, from 100 to 0 at the reach a pin
scores within. Two minimaps are 100 when their spots lie within the minimap's radius of each
other, else 0. Two map rounds are 0: a name, a photo, a minimap and a description of one place
are different questions.

A pack question names its answer by ``answer_id``; a suggestion only by name until the import
finds its id.

Questions of different types share nothing but the prompt, so it alone decides.
"""

import math
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

from app.modes import entry
from app.questions import vocab
from app.questions.normalize import normalize
from app.questions.types.map_pin import MINIMAP_RADIUS, WORLD_REACH, shared

PROMPT_WEIGHT = 0.7
# A warning, not a verdict: low enough to catch a reworded duplicate, high enough that a
# shared subject alone ("How much does a … cost?") stays under it.
THRESHOLD = 60
TOP = 3
# How many a player's lookup lists, enough to fill both of `/suggest`'s bands.
LOOKUP_TOP = 20
MAP_TYPE = "map_pin"


@dataclass(frozen=True)
class Features:
    """What the score reads from one question, worked out once."""

    type: str
    mode: str | None
    prompt: frozenset[str]
    answers: frozenset[Any]
    answer: frozenset[str]
    options: frozenset[str]
    subject: Any
    # A minimap's spot, whose picture shows the ground round it.
    spot: tuple[int, int] | None = None


def _trigrams(text: str) -> frozenset[str]:
    padded = f"  {text} "
    return frozenset(padded[i : i + 3] for i in range(len(padded) - 2))


def dice(a: frozenset[str], b: frozenset[str]) -> float:
    """The Dice coefficient of two trigram sets: 1 for the same, 0 for nothing shared."""
    if not a and not b:
        return 1.0
    return 2 * len(a & b) / (len(a) + len(b))


def _answers(type_: str, payload: dict[str, Any]) -> tuple[frozenset[Any], str]:
    # Every form that counts as the same answer, and the text the trigrams fall back to.
    if type_ == "multiple_choice":
        right = normalize(payload["options"][payload["answer_index"]])
        return frozenset({right}), right
    if type_ == "pick_all_that_apply":
        right = frozenset(normalize(payload["options"][i]) for i in payload["answer_indices"])
        return frozenset({right}), " ".join(sorted(right))
    if type_ == "ordering":
        order = tuple(normalize(payload["entries"][i]["text"]) for i in payload["answer"])
        return frozenset({order}), " ".join(order)
    if type_ == "matching":
        options = payload["options"]
        matched = frozenset(
            (normalize(field.get("text", field.get("icon", ""))), normalize(options[i]["text"]))
            for field, i in zip(payload["fields"], payload["answer"], strict=False)
        )
        return frozenset({matched}), " ".join(sorted(f"{a} {b}" for a, b in matched))
    if type_ == "free_text":
        accepted = [normalize(answer) for answer in payload["accepted"]]
        return frozenset(accepted), accepted[0] if accepted else ""
    if type_ in ("closest_number", "number_slider"):
        return frozenset({float(payload["answer"])}), f"{payload['answer']:g}"
    if type_ == "pick_from_list":
        name = vocab.fold(_subject_name(payload))
        return frozenset({name}), name
    if type_ == MAP_TYPE:
        names = [normalize(target["name"]) for target in payload["targets"]]
        return frozenset(names), " ".join(names)
    return frozenset(), ""


def _subject_name(payload: dict[str, Any]) -> str:
    subject = payload.get("subject")
    if subject is not None:
        return subject["name"]
    entries = vocab.get(payload.get("vocab", "npcs"))
    return (entries.name_of(payload["answer_id"]) if entries else None) or ""


def features(question: dict[str, Any]) -> Features:
    """A question, a pack's or a suggestion's content, as the score reads it."""
    type_, payload = question["type"], question["payload"]
    quote = payload.get("quote")
    prompt = payload["prompt"] if quote is None else f"{payload['prompt']} {quote}"
    answers, answer = _answers(type_, payload)
    subject = None
    if type_ == "pick_from_list":
        subject = (payload.get("answer_id"), vocab.fold(_subject_name(payload)))
    elif _compare(question.get("mode")) == "npc" and type_ == "multiple_choice":
        image = payload.get("image")
        right = vocab.fold(payload["options"][payload["answer_index"]])
        subject = (int(image.removeprefix("npc:")) if image else None, right)
    elif type_ == MAP_TYPE:
        subject = tuple(payload["targets"])
    minimap = payload.get("minimap") if type_ == MAP_TYPE else None
    return Features(
        type=type_,
        mode=question.get("mode"),
        prompt=_trigrams(normalize(prompt)),
        answers=answers,
        answer=_trigrams(answer),
        # Matching's options are objects, and only Odd One Out reads these.
        options=frozenset(
            normalize(option) for option in payload.get("options", ()) if isinstance(option, str)
        ),
        subject=subject,
        spot=None if minimap is None else (minimap["x"], minimap["y"]),
    )


def _compare(mode: str | None) -> str:
    return "question" if mode is None else entry(mode).compare


def _same_subject(a: tuple[Any, str], b: tuple[Any, str]) -> bool:
    if a[0] is not None and b[0] is not None:
        return a[0] == b[0]
    return a[1] == b[1]


def _asks_the_same(mode: str | None) -> bool:
    # Every question of the mode has one prompt, so the prompt says nothing about two of them.
    rules = None if mode is None else entry(mode).suggest
    return rules is not None and rules.fixed_prompt is not None


def _middle(box: dict[str, Any]) -> tuple[float, float]:
    return (box["min_x"] + box["max_x"]) / 2, (box["min_y"] + box["max_y"]) / 2


def _place_score(a: Features, b: Features) -> int:
    pairs = [(first, second) for first in a.subject for second in b.subject]
    if _asks_the_same(a.mode):
        apart = min(math.dist(_middle(first), _middle(second)) for first, second in pairs)
        return round(100 * max(0.0, 1 - apart / WORLD_REACH))
    if a.answers & b.answers:
        return 100
    return round(100 * max(shared(first, second) for first, second in pairs))


def score(a: Features, b: Features) -> int:
    """How alike two questions are, from 0 to 100."""
    compare = _compare(a.mode) if a.mode == b.mode else "question"
    if compare == "npc":
        return 100 if _same_subject(a.subject, b.subject) else 0
    if compare == "item" and _same_subject(a.subject, b.subject):
        return 100
    if compare == "item" and _asks_the_same(a.mode):
        return 0
    if a.type == b.type == MAP_TYPE and None not in (a.mode, b.mode) and a.mode != b.mode:
        return 0
    # Every minimap asks the same, and a name says less than the ground the picture shows.
    if a.spot is not None and b.spot is not None:
        return 100 if math.dist(a.spot, b.spot) <= MINIMAP_RADIUS else 0
    if a.mode == b.mode and a.type == b.type == MAP_TYPE:
        return _place_score(a, b)
    if compare == "options":
        union = a.options | b.options
        return round(100 * len(a.options & b.options) / len(union)) if union else 100
    prompt = dice(a.prompt, b.prompt)
    if a.type != b.type:
        return round(100 * prompt)
    answer = 1.0 if a.answers & b.answers else dice(a.answer, b.answer)
    return round(100 * (PROMPT_WEIGHT * prompt + (1 - PROMPT_WEIGHT) * answer))


def best[T](
    question: Features, candidates: Iterable[tuple[T, Features]], top: int = TOP
) -> list[tuple[int, T]]:
    """The ``top`` candidates scoring ``THRESHOLD`` or more, best first."""
    scored = [(score(question, found), key) for key, found in candidates]
    kept = sorted((pair for pair in scored if pair[0] >= THRESHOLD), key=lambda pair: -pair[0])
    return kept[:top]

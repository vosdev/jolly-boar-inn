"""A room's own questions: what a host posts, and the envelope it is stored as.

A host writes a type and a payload and not much else. The rest of the envelope follows
from where the question is going, so it is filled in here rather than asked for: ``mode``
is ``custom``, ``source`` is ``room``, ``tags`` may be empty, and ``id`` is the content id
the server computes for every question it stores (section 2). What a host *did* send is
kept, and has to agree -- an export posted straight back carries all four, and it is
exactly as valid as it was when it came out. Any other ``mode`` or ``source`` is refused:
the schema alone would take a pack's, and the author rule is written against the room's.

A host may also name the NPC who asks it, ``random_event``, or leave it out and let the
room draw one (``rooms/selection.py``). A name the roster does not have is refused here
with the rest, since a face nobody can draw is a question the host would never see asked
the way they meant it.

Then the whole envelope is held to what a pack question is held to: the schema, the content
id, the mode rule and the type's own ``check``. A room is created with its questions or not
at all, so one bad question refuses the room, and the error names the question by its
place in the list and the field by its path.

``RoomManager.create`` runs this once, after the create attempt is counted but before a
room is, for the reason the display name is checked first: fixing a typo in question three
should not cost the host a room from their hourly quota.
"""

from collections.abc import Sequence
from typing import Any

from app.questions import schema, text

MODE = "custom"
SOURCE = "room"


def envelopes(raw: Sequence[Any]) -> list[dict[str, Any]]:
    """Every question as a complete, valid envelope. Raises ``schema.QuestionError``, for the
    first questions with ``schema.MAX_ERRORS`` problems between them if there are more."""
    found: list[str] = []
    done: list[dict[str, Any]] = []
    for index, question in enumerate(raw):
        if len(found) >= schema.MAX_ERRORS:
            break
        if not isinstance(question, dict):
            found.append(f"custom_questions[{index}]: a question is a JSON object")
            continue
        big = text.oversized(question)
        if big is not None:
            found.append(f"custom_questions[{index}] $: {big}")
            continue
        filled = {"mode": MODE, "source": SOURCE, "tags": [], **question}
        hashable = not text.errors(filled)
        if isinstance(filled.get("type"), str) and "payload" in filled and hashable:
            filled.setdefault("id", schema.content_id(filled))
        claimed = [
            f"$.{key}: {filled[key]!r}, but a host's own question is always {wanted!r}"
            for key, wanted in (("mode", MODE), ("source", SOURCE))
            if filled[key] != wanted
        ]
        # The rest is checked as the room's own question it has to be, so the one wrong
        # claim is not echoed back as the mode rule or a type the claimed mode does not play.
        problems = claimed + schema.errors({**filled, "mode": MODE, "source": SOURCE})
        found += [f"custom_questions[{index}] {problem}" for problem in problems]
        done.append(filled)
    if found:
        raise schema.QuestionError(found)
    return done

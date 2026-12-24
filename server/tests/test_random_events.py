"""``app/random_events.py``: the roster of NPCs who may interrupt a round, by id.

Every roster id has a copy entry in ``client/src/lib/randomEvents.ts``; ``validate_packs.py``
holds each to a file of its own questions.
"""

import re

from app.config import REPO_ROOT
from app.random_events import RANDOM_EVENTS

CLIENT_COPY = REPO_ROOT / "client" / "src" / "lib" / "randomEvents.ts"


def test_the_roster_is_plain_unique_ids() -> None:
    """They are stored in ``questions.random_event`` and looked up on the client. The
    roster no longer has to outnumber a room's events: the least used face repeats."""
    assert len(set(RANDOM_EVENTS)) == len(RANDOM_EVENTS)
    assert all(re.fullmatch(r"[a-z][a-z0-9_]{0,31}", npc) for npc in RANDOM_EVENTS)


def test_every_npc_has_copy_on_the_client_and_nobody_else_does() -> None:
    """The ids in ``lib/randomEvents.ts`` are this roster, in this order, and no other."""
    source = CLIENT_COPY.read_text(encoding="utf-8")
    ids = re.findall(r"^\s*id: '([a-z0-9_]+)',$", source, flags=re.MULTILINE)
    assert tuple(ids) == RANDOM_EVENTS

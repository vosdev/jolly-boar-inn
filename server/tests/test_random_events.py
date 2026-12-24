"""``app/random_events.py``: the roster of NPCs who may interrupt a round, by id.

Every roster id has a copy entry in ``client/src/lib/randomEvents.ts``; ``validate_packs.py``
holds each to a file of its own questions.
"""

import random
import re

from app.config import REPO_ROOT
from app.modes import drawable, round_modes
from app.random_events import RANDOM_EVENTS
from app.rooms.selection import flatten, select
from app.rooms.settings import RoomSettings
from tests.test_selection import _event_pack, _pack

CLIENT_LIB = REPO_ROOT / "client" / "src" / "lib"
CLIENT_COPY = CLIENT_LIB / "randomEvents.ts"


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


def test_a_round_host_never_turns_up_as_a_random_event() -> None:
    """A random event's face means an interruption, so no host of a round is on the roster."""
    hosts = {
        path.stem: found[1]
        for path in (CLIENT_LIB / "modes").glob("*.ts")
        if (found := re.search(r"host: \{ id: '([a-z0-9_]+)'", path.read_text(encoding="utf-8")))
    }
    assert {"tales_of_gielinor", "uris_unravelling"} <= hosts.keys()
    assert set(hosts.values()).isdisjoint(RANDOM_EVENTS)
    events = [_event_pack(npc, ("multiple_choice",) * 3) for npc in RANDOM_EVENTS]
    for mode in sorted(hosts.keys() & {mode.id for mode in round_modes()}):
        pack = _pack(mode, mode, 6)
        # A room on an instance with no pictures cannot draw these at all.
        if not drawable(pack.questions[0], ()):
            continue
        settings = RoomSettings(
            modes=[{"mode": mode, "questions": 6}], random_event_frequency="more"
        )
        played = [q for _, q in flatten(select([pack, *events], (), settings, random.Random(1)))]
        faces = {question["random_event"] for question in played if "random_event" in question}
        assert faces and faces.isdisjoint(hosts.values()), mode
        assert sum(question["mode"] == mode for question in played) == 6, mode

"""Pick the questions for a new room, in rounds. Pure and seeded, so it is testable.

Two halves. ``select`` draws the rounds: one per mode picked, each from that mode's own
pool. ``place_random_events`` then interrupts them: an NPC turns up in the middle of a
round, asks one question, and leaves. Some of those questions are the host's own; the rest
are the NPCs', from ``data/packs/random_events/``, where each NPC asks about its own
subject -- the Sandwich Lady about cooking, Dr Jekyll about potions.

The host's questions used to be rounds of their own, placed by ``settings.order``: first
"mixed into the round of their own type", then, once a round was a mode rather than a
type, "wherever the custom round goes". Both were answers to where a host's question
belongs, and the answer turned out to be nowhere in particular, which is the point of an
interruption. So ``order`` and the custom round went, and this is what replaced them.

The first version of it was rare by construction -- one event per round, never the first --
and put a random face on a question borrowed from a mode the host had not picked, which
made for a Sandwich Lady asking a Drop Table question. Now the frequency says how
many events a room gets, and a pack event is an NPC asking its own question.
"""

import random
from collections import Counter
from collections.abc import Collection, Sequence
from dataclasses import dataclass
from typing import Any

from app.modes import MODES, drawable
from app.questions.packs import EVENT_MODE, Pack, live_packs
from app.random_events import BUILT_UP, RANDOM_EVENTS
from app.rooms.settings import EVENT_EVERY, TIERS, RoomSettings, event_windows

# Who may ask a host's question: not an NPC whose questions are a picture building up.
HOST_FACES = tuple(npc for npc in RANDOM_EVENTS if npc not in BUILT_UP)


class TooManyEvents(ValueError):
    """More custom questions than the room has event slots.

    ``NewRoomSettings`` refuses that on the way in, counting the questions the host asked
    for in the order they were listed. This is the rarer case it cannot see: a mode whose
    pool ran short gives fewer round questions than it asked for, and so fewer slots, and
    rounds shuffled into another order can put more one-question rounds in one window.
    """


@dataclass(frozen=True, slots=True)
class Round:
    """One block of questions of one mode, introduced by its own splash.

    A random event inside it is a question of another mode, carrying ``random_event``: the
    id of the NPC asking it. An NPC's own question arrives with that key already, from its
    file; a host's question may name one; everything else gets a face drawn here. It is not
    in the content id, and it becomes the ``questions.random_event`` column rather than
    part of the stored payload. ``mode`` is the round's, never an event's.
    """

    mode: str
    questions: list[dict[str, Any]]


@dataclass(frozen=True, slots=True)
class _Slot:
    """Where one event goes: straight after question ``after`` of round ``round``."""

    round: int
    after: int


def select(
    packs: Sequence[Pack],
    custom: Sequence[dict[str, Any]],
    settings: RoomSettings,
    rng: random.Random,
    pictures: Collection[str] = (),
    played: Collection[str] = (),
) -> list[Round]:
    """The room's rounds: one per mode picked, as long as that mode asked to be.

    A mode is a round. Six modes are six rounds, one mode is one round, and how many
    questions each holds is that mode's own ``questions`` setting -- so the quick modes
    can run long and the slow ones short in the same game.

    ``settings.mode_order`` decides the running order: ``"listed"`` plays the rounds in
    the order the host arranged the modes in, ``"random"`` shuffles them once, here, at
    the start. Either way the order is fixed before the first question is stored, because
    the stored questions *are* the running order.

    Pack questions are drawn without replacement from a pool per mode, so no question
    appears twice in a room, the events included. A mode whose pool runs dry gives a short
    round, or none at all: an empty round is dropped rather than played, because a splash
    for a round with no questions is a screen that introduces nothing.

    A pool is every pack question carrying that ``mode``, never that ``type``. Modes share
    types -- five of them will be ``multiple_choice`` -- and pooling by type would have
    each of those rounds drawing the other four's questions. The NPCs' questions are the
    ``random_event`` pool, which only a mode with that ``pool`` draws a round from.

    ``settings.difficulty`` orders each round pool so the tiers it allows are drawn first
    and the rest only top up a round they cannot fill: a hard room with too few hard
    questions plays easier ones rather than a short round. The NPCs' pool is never ordered.

    A ``pictured`` mode's pool holds only the questions whose picture is in ``pictures``.

    ``played`` holds the content ids the room's earlier games showed. Every pool, the
    NPCs' included, draws them only once it has nothing else left, before any tier.
    """
    pools: dict[str, list[dict[str, Any]]] = {}
    for pack in live_packs(packs):
        for question in pack.questions:
            if drawable(question, pictures):
                pools.setdefault(question["mode"], []).append(question)
    allowed = TIERS[settings.difficulty]
    for mode_id, pool in pools.items():
        rng.shuffle(pool)
        if mode_id != EVENT_MODE:
            # Stable, so each tier stays shuffled; ``pop`` takes the allowed ones, at the end.
            pool.sort(
                key=lambda question: (
                    question["id"] not in played,
                    question.get("difficulty", "medium") in allowed,
                )
            )
    order = list(settings.modes)
    if settings.mode_order == "random":
        rng.shuffle(order)

    rounds: list[Round] = []
    for entry in order:
        mode = MODES.get(entry.mode)
        source = mode.pool if mode and mode.pool else entry.mode
        pool = pools.get(source, [])
        take = min(entry.questions, len(pool))
        if take <= 0:
            continue  # this mode has nothing to play; a round with no questions is not a round
        # Restamped, so the round is named for its mode rather than for the pool it borrowed.
        if source == EVENT_MODE:
            drawn = [_npc_first(pool, rng, played) for _ in range(take)]
        else:
            drawn = [pool.pop() for _ in range(take)]
        rounds.append(Round(mode=entry.mode, questions=[{**q, "mode": entry.mode} for q in drawn]))

    events = pools.get(EVENT_MODE, [])
    return place_random_events(rounds, custom, events, settings, rng, played)


def _unplayed(pool: list[dict[str, Any]], played: Collection[str]) -> list[dict[str, Any]]:
    """The questions of ``pool`` not in ``played``, or all of it once none are left."""
    return [question for question in pool if question["id"] not in played] or pool


def _npc_first(
    pool: list[dict[str, Any]], rng: random.Random, played: Collection[str]
) -> dict[str, Any]:
    """Take one of the NPCs' questions, a random NPC first: one with a file generated from
    the roster would otherwise ask most of a round that borrows their pool."""
    fresh = _unplayed(pool, played)
    npc = rng.choice(sorted({question["random_event"] for question in fresh}))
    question = next(q for q in reversed(fresh) if q["random_event"] == npc)
    pool.remove(question)
    return question


def place_random_events(
    rounds: Sequence[Round],
    custom: Sequence[dict[str, Any]],
    events: Sequence[dict[str, Any]],
    settings: RoomSettings,
    rng: random.Random,
    played: Collection[str] = (),
) -> list[Round]:
    """Interrupt ``rounds`` with the host's questions and the NPCs' own.

    **Where.** The round questions, in play order, are cut into consecutive windows of
    ``EVENT_EVERY[frequency]``, and each whole window is one slot, at a position drawn
    inside it. That spaces the events through the game rather than bunching them, and it
    reaches a one-mode room, which one-per-round-after-the-first never did. A slot goes
    straight after a question that is not its round's last, so an event is always in the
    middle of a round: never the game's first question, never a round's first -- that one
    is the splash's -- and never followed by a round's first question either, so no splash
    ever comes straight after an interruption. A window with no such position (every
    round in it one question long) has no slot.

    **What.** The host's questions take random slots, in the order they were written;
    ``TooManyEvents`` if there are fewer slots than questions, because dropping the rest is
    the one thing a host must never find out about during the game. Every slot left takes
    one of ``events``, the NPCs' own questions, drawn without replacement: preferring a type
    the interrupted round does not play -- another four-button question in the middle of a
    four-button round reads as a long round, not an interruption -- and left empty only
    when no question qualifies.

    **Who.** A host's question that names its NPC gets that NPC, even one another question
    already named. Every other face is drawn from the NPCs the room has not seen yet, then
    from the least seen, and never the face of the event just before or just after it, nor of
    a question beside it: a face the host named, or one asking in a round of the NPCs' own
    questions, counts as seen from the start, so the draw does not spend it early.
    A host's question may be asked by anyone on the roster; an NPC's own question comes
    with its NPC, so for a pack slot the face and the question are drawn together, from the
    NPCs with questions left, among those not in ``played`` while there are any.

    Returns new rounds; ``rounds`` and the questions in it are left as they were.
    """
    slots = _slots(rounds, settings, rng)
    if len(custom) > len(slots):
        raise TooManyEvents(
            f"{len(custom)} custom questions, but this room drew only"
            f" {sum(len(r.questions) for r in rounds)} round questions, which make room for"
            f" {len(slots)} random events"
        )
    asked: dict[_Slot, dict[str, Any] | None] = dict.fromkeys(slots)
    taken = sorted(rng.sample(slots, len(custom)), key=_order)
    for slot, question in zip(taken, custom, strict=True):
        asked[slot] = question
    left = list(events)

    seen = Counter(q["random_event"] for q in custom if q.get("random_event") is not None)
    seen.update(q["random_event"] for r in rounds for q in r.questions if q.get("random_event"))
    placed: dict[_Slot, dict[str, Any]] = {}
    previous: str | None = None
    for index, slot in enumerate(slots):
        following = asked.get(slots[index + 1]) if index + 1 < len(slots) else None
        avoid = {previous, following.get("random_event") if following is not None else None}
        beside = rounds[slot.round].questions[slot.after : slot.after + 2]
        avoid |= {q.get("random_event") for q in beside}
        question = asked[slot]
        if question is not None and question.get("random_event") is not None:
            face = question["random_event"]
        elif question is not None:
            face = _face(HOST_FACES, seen, avoid, rng)
            if face is None:  # only a roster of fewer than three could leave nobody
                raise TooManyEvents("the random-event roster has no face left to draw")
            seen[face] += 1
        else:
            types = MODES[rounds[slot.round].mode].types
            question = _npc_question(left, seen, avoid, types, rng, played)
            if question is None:
                continue
            face = question["random_event"]
            seen[face] += 1
        placed[slot] = {**question, "random_event": face}
        previous = face

    interrupted: list[Round] = []
    for number, round_ in enumerate(rounds):
        questions: list[dict[str, Any]] = []
        for at, question in enumerate(round_.questions):
            questions.append(question)
            event = placed.get(_Slot(number, at))
            if event is not None:
                questions.append(event)
        interrupted.append(Round(mode=round_.mode, questions=questions))
    return interrupted


def _order(slot: _Slot) -> tuple[int, int]:
    return (slot.round, slot.after)


def _slots(rounds: Sequence[Round], settings: RoomSettings, rng: random.Random) -> list[_Slot]:
    """Every event position this room has, in play order. See ``place_random_events``."""
    frequency = settings.random_event_frequency
    # Only a stored room can lack one, and selection only runs when a room is made.
    assert frequency is not None, "a room is created with a frequency"
    lengths = [len(round_.questions) for round_ in rounds]
    return [_Slot(*rng.choice(window)) for window in event_windows(lengths, EVENT_EVERY[frequency])]


def _face(
    candidates: Sequence[str], seen: Counter[str], avoid: set[str | None], rng: random.Random
) -> str | None:
    """The least-seen of ``candidates`` outside ``avoid``, drawn at random among equals."""
    allowed = [npc for npc in candidates if npc not in avoid]
    if not allowed:
        return None
    fewest = min(seen[npc] for npc in allowed)
    return rng.choice([npc for npc in allowed if seen[npc] == fewest])


def _npc_question(
    left: list[dict[str, Any]],
    seen: Counter[str],
    avoid: set[str | None],
    interrupted_types: frozenset[str],
    rng: random.Random,
    played: Collection[str] = (),
) -> dict[str, Any] | None:
    """Draw an NPC's own question for a slot, and take it out of ``left``.

    The face comes first: of the NPCs with questions left, the least seen outside
    ``avoid``. The type preference chooses among that NPC's questions, never the NPC: in a
    round of every trivia type, only one NPC asks another, and would ask in every game. An NPC
    with one type alone, and the round's at that, waits until nobody else is left. ``left``
    is already shuffled, so the first question that fits is a random one.
    """
    fresh = [q for q in left if q["id"] not in played and q["random_event"] not in avoid]
    pool = fresh or left
    npcs = sorted({q["random_event"] for q in pool} - avoid)
    if not npcs:
        return None
    asks: dict[str, set[str]] = {npc: set() for npc in npcs}
    for q in pool:
        if q["random_event"] in asks:
            asks[q["random_event"]].add(q["type"])
    npcs = [n for n in npcs if len(asks[n]) > 1 or not asks[n] <= interrupted_types] or npcs
    fewest = min(seen[npc] for npc in npcs)
    npc = rng.choice([npc for npc in npcs if seen[npc] == fewest])
    theirs = [q for q in pool if q["random_event"] == npc]
    question = next((q for q in theirs if q["type"] not in interrupted_types), theirs[0])
    left.remove(question)
    return question


def flatten(rounds: Sequence[Round]) -> list[tuple[int, dict[str, Any]]]:
    """``(round number, question)`` in play order, which is the order they are stored in.

    An event carries the number of the round it interrupts, which is what lets
    ``segments.py`` group it back into that round instead of splitting it in three.
    """
    return [(number, q) for number, round_ in enumerate(rounds) for q in round_.questions]

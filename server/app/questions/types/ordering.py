"""Ordering: three to six entries, and the player puts them, or the first few, in order.

Payload shape (schema ``$defs/ordering``)::

    {"intro"?: str, "prompt": str, "image"?: asset, "ends": [first, last],
     "entries": [{"text": str, "rank": int, "detail"?: str}, ...], "answer": [int, ...],
     "picks"?: int, "explanation"?: str}

``rank`` is what grading reads: a lower rank comes first, and equal ranks are a tie that
may go either way round, such as two quests released on one day. Ranks run from 1 with no
gap, so a tie at 1 is followed by 2. ``answer`` is the order the reveal shows, entry
indices sorted by ``rank``, which only adds the author's choice among ties. ``ends``
labels the two ends ("Weakest", "Strongest") so the direction is never in doubt, and
``detail`` is the fact the reveal puts beside an entry. With ``picks``, shown open, the
player orders only that many, from the first end: the top three of six, say, with the
other three there to be left out.

The open view shows the entries in a shuffle seeded from the payload's content, so every
socket and every reconnect sees one order, and a value is that shown order's positions,
first end first. The entries themselves carry no key: an author writes them in answer
order, so any index or key from the payload would give the answer away.

Without ``picks``, credit is the better of two counts, each floored at 0. Swaps are the pairs
of entries of different ranks put the wrong way round: ``1 - 2 × swaps / pairs``, over the
pairs of different ranks. Moves are the entries that would have to be taken out and put back
elsewhere: the first costs one share of the entries, the second two more, the third three.
Swaps alone charge one entry put at the wrong end once for every entry it passed, and moves
alone charge three swapped pairs of neighbours as three mistakes. The cost of a move climbs
because half of a random order is in order by chance.

With ``picks`` credit is per place played: 1 for an entry of the rank that belongs there,
and half for one that belongs among the picked but sits in another place, so the right
three in the wrong order is not scored like three wrong ones.
"""

from bisect import bisect_right
from typing import Any
from uuid import UUID

from app.questions.submission import Submission
from app.questions.types import exact
from app.questions.types.scoring import Scoring
from app.questions.types.shuffle import seeded_order
from app.questions.types.timing import Timing

SCORING = Scoring.SPEED
GRACE = 0.0
# Every entry is read and placed one by one, and the reveal sets each in its place with
# its detail beside it: the slowest shape on both counts.
ANSWER = Timing(base=10, per_item=5)
REVEAL = Timing(base=4, per_item=2)


def items(payload: dict[str, Any]) -> int:
    """The entries on screen, picked or not: all of them are read."""
    return len(payload["entries"])


_OPEN_KEYS = ("intro", "prompt", "ends", "picks")


def places(payload: dict[str, Any]) -> int:
    """How many places a value fills: ``picks``, or every entry."""
    return payload.get("picks", len(payload["entries"]))


def shown_order(payload: dict[str, Any]) -> list[int]:
    """The payload index of each entry, in the order the open view shows them."""
    order = seeded_order("ordering", payload, len(payload["entries"]))
    ranks = [payload["entries"][index]["rank"] for index in order]
    played = places(payload)
    # Already in order would hand out full credit for tapping top to bottom. Moving the
    # first to the end leaves the played places in order only if the first ``played + 1``
    # ranks tie, which ``check`` refuses.
    if ranks[:played] == sorted(ranks)[:played]:
        order = order[1:] + order[:1]
    return order


def client_view(payload: dict[str, Any]) -> dict[str, Any]:
    """What everyone sees while it is open: the entries, shuffled, and what either end is."""
    view = {key: payload[key] for key in _OPEN_KEYS if key in payload}
    view["ends"] = list(payload["ends"])
    view["entries"] = [{"text": payload["entries"][i]["text"]} for i in shown_order(payload)]
    return view


def reveal(payload: dict[str, Any]) -> dict[str, Any]:
    """Shown after close: each shown entry's rank and detail, and the order as shown positions."""
    order = shown_order(payload)
    position = {index: shown for shown, index in enumerate(order)}
    entries = []
    for index in order:
        entry = payload["entries"][index]
        entries.append({key: entry[key] for key in ("text", "rank", "detail") if key in entry})
    shown = {**client_view(payload), "entries": entries}
    shown["answer"] = [position[index] for index in payload["answer"]]
    if "explanation" in payload:
        shown["explanation"] = payload["explanation"]
    return shown


def grade(payload: dict[str, Any], submissions: list[Submission]) -> dict[UUID, float]:
    """Without ``picks`` by swaps or moves from the right order, with ``picks`` per place played."""
    ranks = [payload["entries"][index]["rank"] for index in shown_order(payload)]
    if "picks" not in payload:
        return {
            s.player_id: _order_credit([ranks[shown] for shown in s.value]) for s in submissions
        }
    wanted = sorted(ranks)[: places(payload)]
    credit: dict[UUID, float] = {}
    for s in submissions:
        earned = 0.0
        for shown, rank in zip(s.value, wanted, strict=True):
            if ranks[shown] == rank:
                earned += 1.0
            # Ties at the cut count as picked: either of two equal fourths may be the third.
            elif ranks[shown] <= wanted[-1]:
                earned += 0.5
        credit[s.player_id] = earned / len(wanted)
    return credit


def _order_credit(ranks: list[int]) -> float:
    """What a whole order of ``ranks`` earns: the better of its swaps and its moves."""
    pairs, swaps = _swaps(sorted(ranks, reverse=True)), _swaps(ranks)
    if not pairs:
        return 1.0
    # Without this a reversed order would earn moves for a tie, which is in order anywhere.
    if swaps == pairs:
        return 0.0
    by_swaps = 1.0 - 2 * swaps / pairs
    moves = _moves(ranks)
    by_moves = 1.0 - moves * (moves + 1) / 2 / len(ranks)
    return max(0.0, by_swaps, by_moves)


def _moves(ranks: list[int]) -> int:
    """Entries outside the longest run in the right order, equal ranks either way round."""
    # ``ends[n]`` is the lowest rank a run of n + 1 entries can end on.
    ends: list[int] = []
    for rank in ranks:
        at = bisect_right(ends, rank)
        ends[at : at + 1] = [rank]
    return len(ranks) - len(ends)


def _swaps(ranks: list[int]) -> int:
    """Pairs of different ranks where the higher comes first; equal ranks never count."""
    return sum(1 for i, before in enumerate(ranks) for after in ranks[i + 1 :] if before > after)


def parse_value(payload: dict[str, Any], value: Any) -> list[int] | None:
    """``places`` distinct shown positions, first end first; else ``None``."""
    count = len(payload["entries"])
    # Measured before anything is read, so a huge list is refused without walking it.
    if not isinstance(value, list) or len(value) != places(payload):
        return None
    positions: list[int] = []
    for raw in value:
        shown = exact.whole_number(raw)
        if shown is None:
            return None
        positions.append(shown)
    if len(set(positions)) != len(positions) or not all(0 <= p < count for p in positions):
        return None
    return positions


def check(payload: dict[str, Any]) -> list[str]:
    """Consistency: ``answer`` lists every entry once, sorted by rank, the ranks run from 1
    without a gap, and the places played are not all ties."""
    errors: list[str] = []
    entries, answer = payload["entries"], payload["answer"]
    if sorted(answer) != list(range(len(entries))):
        errors.append(f"answer: must list each of the {len(entries)} entries once")
    else:
        for before, after in zip(answer, answer[1:], strict=False):
            if entries[before]["rank"] > entries[after]["rank"]:
                errors.append(
                    f"answer: entries[{after}] (rank {entries[after]['rank']}) comes after "
                    f"entries[{before}] (rank {entries[before]['rank']})"
                )
    ranks = sorted(entry["rank"] for entry in entries)
    # A skipped rank reads as a place nobody fills; ties take one rank and the next follows.
    missing = sorted(set(range(1, ranks[-1] + 1)) - set(ranks))
    if missing:
        errors.append(f"entries: no entry has rank {', '.join(map(str, missing))}")
    picks = payload.get("picks")
    if picks is not None and picks >= len(entries):
        errors.append(
            f"picks: is {picks} but there are {len(entries)} entries; leave it out to order all"
        )
    elif picks is not None and len(set(ranks[: picks + 1])) == 1:
        errors.append(
            f"entries: the first {picks + 1} ranks tie, so any {picks} of them in any order win"
        )
    if len(set(ranks)) == 1:
        errors.append("entries: every rank is the same, so any order is right")
    seen: dict[str, int] = {}
    for index, entry in enumerate(entries):
        key = " ".join(entry["text"].split()).casefold()
        if key in seen:
            errors.append(f"entries[{index}]: {entry['text']!r} repeats entries[{seen[key]}]")
        else:
            seen[key] = index
    return errors

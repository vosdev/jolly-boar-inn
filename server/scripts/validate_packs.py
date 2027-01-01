"""CI check: every shipped pack is valid, the NPCs' own files in ``random_events/`` included.

Fails on schema errors, an ``id`` that does not match the content, an ``answer`` that
contradicts the stored facts, a ``mode`` this build does not play or a ``type`` that
disagrees with its mode's, and duplicate ids within or across packs. For random events it
also fails an NPC's file that is not named after a roster id, a question in one that names
its own NPC, and a question anywhere else that names one (``app/questions/packs.py``). A
question that is an item's picture (Pixel Hunt's, or Certer's) must picture its own roster
item, with a detail picture in ``data/assets.json``.

Then what the app would load but a player or a contributor should not meet: a round's question
without a difficulty or a link to its proof, one in another round's file, art the manifest
lacks, an NPC with nothing to ask or with both a render and a shadow, and each round's own
``Mode.checks``, such as an anagram that does not spell its answer. Every problem names its
question by id.

Usage (from ``server/``)::

    uv run python scripts/validate_packs.py [PACKS_DIR]
"""

import re
import sys
from collections.abc import Callable, Iterable, Iterator
from pathlib import Path
from typing import Any

from add_detail_pictures import has_picture
from build_pictures import used_assets
from fetch_assets import MANIFEST, PICTURE, TARGET, load_manifest

from app.modes import entry, needs_picture
from app.modes.mode import Check
from app.questions import vocab
from app.questions.packs import EVENTS_DIR, STALE_PACKS, Pack, PackError, load_packs
from app.random_events import RANDOM_EVENTS

DEFAULT_DIR = Path(__file__).resolve().parents[2] / "data" / "packs"
WIKI = "https://oldschool.runescape.wiki/w/"

# The clues of Uri's Unravelling that are solved from their text.
CLUES = {"anagram", "cipher", "cryptic"}
# An NPC with one question asks the same thing each time they turn up.
LEAST_ASKED = 2

Question = dict[str, Any]


def _label(pack: Pack) -> str:
    return pack.path.name if pack.random_event is None else f"{EVENTS_DIR}/{pack.path.name}"


def _checks(question: Question) -> frozenset[Check]:
    return entry(question["mode"]).checks


def _is_item_picture(question: Question) -> bool:
    # A mode reported by NPC is its picture too, but of an NPC, which has no detail picture.
    return needs_picture(question) and entry(question["mode"]).report != "npc"


def picture_errors(packs: Iterable[Pack], manifest: dict[str, str]) -> list[str]:
    """Each question that is its picture but does not show its own item's detail picture."""
    errors = []
    for pack in packs:
        for question in pack.questions:
            if not _is_item_picture(question):
                continue
            payload = question["payload"]
            answer = payload.get("answer_id")
            if payload.get("vocab") != "items" or payload.get("image") != f"item:{answer}":
                errors.append(f"{pack.path.name}: {question['id']} must picture its own item")
            elif not has_picture(manifest, answer):
                errors.append(f"{pack.path.name}: {question['id']}: item {answer} has no picture")
    return errors


# --- the art --------------------------------------------------------------------------


def _subject_items(node: Any) -> set[str]:
    """Every item asset a ``subject`` names anywhere under ``node``."""
    if isinstance(node, list):
        return set().union(*(_subject_items(child) for child in node))
    if not isinstance(node, dict):
        return set()
    found = set().union(*(_subject_items(child) for child in node.values()))
    subject = node.get("subject")
    asset = subject.get("asset") if isinstance(subject, dict) else None
    return found | ({asset} if isinstance(asset, str) and asset.startswith("item:") else set())


def asset_errors(packs: Iterable[Pack], manifest: dict[str, str]) -> list[str]:
    """Each picture or icon a question shows that ``manifest`` lacks: a hole on the sheet."""
    pictures = {
        "{}:{}".format(*match["stem"].split("/")) for t in manifest if (match := PICTURE.match(t))
    }
    art = {(match["category"], match["stem"]) for t in manifest if (match := TARGET.match(t))}
    errors = []
    for pack in packs:
        for question in pack.questions:
            where = f"{_label(pack)}: {question['id']}"
            one = Pack(pack.name, None, (question,), pack.path)
            # Detail pictures are ``picture_errors``'s; minimaps are baked and screenshots staged
            # by hand, so neither is ever in the manifest.
            shown = [] if _is_item_picture(question) else used_assets([one])
            errors += [
                f"{where}: {asset} has no picture in data/assets.json"
                for asset in shown
                if not asset.startswith(("minimap:", "screenshot:")) and asset not in pictures
            ]
            # A generated pack names only the roster's items, which are checked below.
            named = _subject_items(question["payload"]) if pack.generated_at is None else set()
            errors += [
                f"{where}: {asset} has no icon in data/assets.json"
                for asset in sorted(named)
                if ("items", asset.removeprefix("item:")) not in art
            ]
    items = vocab.get("items")
    errors += [
        f"popular-items.json: {item.name} ({item.id}) has no icon in data/assets.json"
        for item in (items.entries if items is not None else ())
        if ("items", str(item.id)) not in art
    ]
    errors += [
        f"app/random_events.py: {npc} has no picture in data/assets.json"
        for npc in RANDOM_EVENTS
        if not {("npcs", npc), ("npcs", f"{npc}_chathead")} & art
    ]
    return errors


# --- the rounds and the NPCs ----------------------------------------------------------


def _round_errors(question: Question, file: str) -> Iterator[str]:
    """What every round's question is held to."""
    mode, payload = entry(question["mode"]), question["payload"]
    own = mode.pack or mode.id
    if file != own and file not in STALE_PACKS:
        yield f"is a {mode.id} question, which belongs in {own}.json"
    if "difficulty" not in question:
        yield "has no difficulty"
    if "unlinked" not in mode.checks and not {"wiki", "source_url"} & question.keys():
        yield "has no wiki or source_url"
    if "explained" in mode.checks and not payload.get("explanation", "").strip():
        yield "has no explanation"
    suggest = mode.suggest
    if suggest is None:
        return
    if suggest.fixed_prompt is not None and payload.get("prompt") != suggest.fixed_prompt:
        yield f"must ask {suggest.fixed_prompt!r}"
    if not suggest.explanation and "explanation" in payload:
        yield f"has an explanation, which {mode.id} takes none of"
    if question["type"] == "pick_from_list" and suggest.named not in (None, payload["vocab"]):
        yield f"must be answered from the {suggest.named} list"


def _tier_errors(pack: Pack) -> list[str]:
    """A round whose questions are all of one difficulty plays the same whatever a room picks."""
    tiers = {question.get("difficulty") for question in pack.questions}
    if len(tiers) != 1 or len(pack.questions) < 2 or "one_tier" in _checks(pack.questions[0]):
        return []
    return [f"{_label(pack)}: every question is {tiers.pop()}, so a room's difficulty does nothing"]


def _repeats(packs: Iterable[Pack]) -> list[str]:
    """Lines asked twice in the rounds that ask each once."""
    errors = []
    asked: dict[tuple[str, str], str] = {}
    for pack in packs:
        for question in pack.questions:
            if "asked_once" not in _checks(question):
                continue
            key = (question["mode"], vocab.fold(" ".join(question["payload"]["prompt"].split())))
            if key in asked:
                errors.append(f"{_label(pack)}: {question['id']} asks the same as {asked[key]}")
            asked.setdefault(key, question["id"])
    return errors


def _npc_errors(packs: Iterable[Pack]) -> list[str]:
    """NPCs on the roster with too little to ask, in a directory that has the NPCs' files."""
    asked = {pack.random_event: len(pack.questions) for pack in packs if pack.random_event}
    if not asked:
        return []
    return [
        f"{EVENTS_DIR}/{npc}.json: {npc} needs at least {LEAST_ASKED} questions,"
        f" and has {asked.get(npc, 0)}"
        for npc in RANDOM_EVENTS
        if asked.get(npc, 0) < LEAST_ASKED
    ]


def _silent_npcs(pack: Pack) -> list[str]:
    """An NPC's questions with no intro, which would leave their box empty."""
    return [
        f"{_label(pack)}: {question['id']} $.payload.intro: an NPC always says something"
        for question in pack.questions
        if not question["payload"].get("intro", "").strip()
    ]


# --- each round's own -----------------------------------------------------------------


def _options(question: Question) -> tuple[str, list[str]]:
    """The right option and the decoys."""
    options, right = question["payload"]["options"], question["payload"]["answer_index"]
    return options[right], options[:right] + options[right + 1 :]


def _letters(text: str) -> str:
    return re.sub(r"[^a-z]", "", text.lower())


def _is_anagram(clue: str, answer: str) -> bool:
    return sorted(_letters(clue)) == sorted(_letters(answer))


def _is_shift(clue: str, answer: str) -> bool:
    """Whether some Caesar shift of ``clue`` reads ``answer``, spaces aside."""
    pairs = list(zip(_letters(clue), _letters(answer), strict=False))
    shifts = {(ord(a) - ord(c)) % 26 for c, a in pairs}
    return len(_letters(clue)) == len(_letters(answer)) and len(shifts) == 1 and shifts != {0}


# How each kind of worked clue is solved.
SOLVES: dict[str, Callable[[str, str], bool]] = {"anagram": _is_anagram, "cipher": _is_shift}


def _trimmed(question: Question) -> Iterator[str]:
    payload = question["payload"]
    for text in (payload["prompt"], *payload["options"]):
        if text.strip() != text:
            yield f"has stray spaces around {text!r}"


def _quote(question: Question) -> Iterator[str]:
    if not question["payload"].get("quote", "").strip():
        yield "has no quote"


def _npc_picture(question: Question) -> Iterator[str]:
    payload = question["payload"]
    if question["type"] == "pick_from_list":
        if payload.get("image") != f"npc:{payload['answer_id']}":
            yield "must show the shadow of the NPC it is about"
        return
    if not payload.get("image", "").startswith("npc:"):
        yield "must show an NPC's render"
    right, _ = _options(question)
    if question.get("wiki") != WIKI + right.replace(" ", "_"):
        yield f"must link the wiki page of {right}, its right option"


def _verse(question: Question) -> Iterator[str]:
    payload = question["payload"]
    items = vocab.get("items")
    if payload.get("image") != f"item:{payload['answer_id']}":
        yield "must hold the picture of the item it is about"
        return
    name = items.name_of(payload["answer_id"]) if items is not None else None
    if name is None:
        return
    if "(" in name:
        yield f"is about {name}, one variant of an item"
    if name.lower() in payload["prompt"].lower():
        yield f"names its item, {name}"


def _clue(question: Question) -> Iterator[str]:
    payload, tags = question["payload"], set(question["tags"])
    if {"map", "coordinate"} & tags:
        yield "is a map or coordinate clue, which the sheet cannot show"
    kinds = CLUES & tags
    if not kinds:
        return
    if question["type"] == "matching":
        for kind in sorted(kinds & SOLVES.keys()):
            for field, index in zip(payload["fields"], payload["answer"], strict=True):
                clue, answer = field.get("text", ""), payload["options"][index]["text"]
                if not SOLVES[kind](clue, answer):
                    yield f"has {clue!r}, {_a(kind)} that does not solve to {answer!r}"
        return
    if question["type"] != "multiple_choice" or not payload.get("quote"):
        yield "is a clue, so it must be a quote with options to pick from"
        return
    clue, (answer, decoys) = payload["quote"], _options(question)
    for kind in sorted(kinds & SOLVES.keys()):
        if not SOLVES[kind](clue, answer):
            yield f"has {clue!r}, {_a(kind)} that does not solve to {answer!r}"
        for decoy in decoys:
            if SOLVES[kind](clue, decoy):
                yield f"has {clue!r}, {_a(kind)} that also solves to {decoy!r}"
            if kind == "anagram" and abs(len(_letters(decoy)) - len(_letters(answer))) > 2:
                yield f"has the decoy {decoy!r}, which counting the letters rules out"


def _a(kind: str) -> str:
    return f"{'an' if kind[0] in 'aeiou' else 'a'} {kind}"


def _release(question: Question) -> Iterator[str]:
    payload = question["payload"]
    if "release" not in question["tags"]:
        return
    for dated in payload["entries"]:
        date = dated.get("detail")
        if date is None:
            yield f"is a release order without a date for {dated['text']}"
        elif date not in payload.get("explanation", ""):
            yield f"is a release order whose explanation leaves out {date}"


def _reversal(question: Question) -> Iterator[str]:
    payload = question["payload"]
    for option in payload["options"]:
        if payload["prompt"].lower() in option.lower():
            yield f"gives itself away in the option {option!r}"
    # No wiki page can confirm these, so a player who disputes one is told whose logic it is.
    if "scaperune-logic" in question["tags"] and not payload.get("explanation", "").startswith(
        "ScapeRune logic:"
    ):
        yield "must start its explanation with 'ScapeRune logic:'"


def _place(question: Question) -> Iterator[str]:
    payload = question["payload"]
    for target in payload["targets"]:
        if target["name"].lower() not in payload["prompt"].lower():
            yield f"does not name {target['name']}, the place to pin, in its prompt"


# The checks of one question alone; the others compare questions or lift a rule.
CHECKS: dict[Check, Callable[[Question], Iterator[str]]] = {
    "clue": _clue,
    "dated": _release,
    "names_place": _place,
    "quoted": _quote,
    "reversal": _reversal,
    "shows_npc": _npc_picture,
    "trimmed": _trimmed,
    "verse": _verse,
}


def _unnamed_items(packs: Iterable[Pack], manifest: dict[str, str]) -> list[str]:
    """Questions that picture an item and leave its name to the icon, which not all can read."""
    titles = {t.rpartition(".")[0]: title for t, title in manifest.items()}
    errors = []
    for pack in packs:
        for question in pack.questions:
            image = question["payload"].get("image", "")
            if "names_picture" not in _checks(question) or not image.startswith("item:"):
                continue
            # Not every pictured item is on the roster, so the name is its picture's.
            title = titles.get(f"pictures/{image.replace(':', '/')}")
            if title is None:
                continue
            name = re.sub(r"( \([^)]*\))?( detail)?\.\w+$", "", title)
            if name.lower() not in question["payload"]["prompt"].lower():
                errors.append(
                    f"{_label(pack)}: {question['id']} pictures {name} and does not name it in"
                    " its prompt"
                )
    return errors


def _examine_pages(packs: Iterable[Pack]) -> list[str]:
    """Examines whose answer links another page than the same answer did before."""
    errors = []
    pages: dict[str, tuple[Any, str]] = {}
    for pack in packs:
        for question in pack.questions:
            if "one_page" not in _checks(question):
                continue
            answer, _ = _options(question)
            page, first = pages.setdefault(answer, (question.get("wiki"), question["id"]))
            if question.get("wiki") != page:
                errors.append(
                    f"{_label(pack)}: {question['id']} links another page for {answer} than {first}"
                )
    return errors


def _rendered_shadows(packs: Iterable[Pack]) -> list[str]:
    """Renders of an NPC that has a shadow too: one NPC is asked about one way."""
    asked = [(p, q) for p in packs for q in p.questions if "shows_npc" in _checks(q)]
    shadows: dict[str, str] = {}
    for _, question in asked:
        if question["type"] == "pick_from_list":
            payload = question["payload"]
            # By name too: one NPC can have several ids.
            for key in (payload.get("image", ""), payload["subject"]["name"].lower()):
                shadows[key] = question["id"]
    errors = []
    for pack, question in asked:
        if question["type"] == "pick_from_list":
            continue
        right, _ = _options(question)
        shadow = shadows.get(question["payload"].get("image", "")) or shadows.get(right.lower())
        if shadow is not None:
            errors.append(
                f"{_label(pack)}: {question['id']} renders {right}, whose shadow is {shadow}"
            )
    return errors


def _unasked_npcs(packs: Iterable[Pack]) -> list[str]:
    """Names on Who's That NPC?'s list with no shadow: they could only be a wrong pick."""
    asked = [q for pack in packs for q in pack.questions if "shows_npc" in _checks(q)]
    npcs = vocab.get("npcs")
    if not asked or npcs is None:
        return []
    shadows = {q["payload"].get("answer_id") for q in asked if q["type"] == "pick_from_list"}
    return [
        f"popular-npcs.json: {npc.name} ({npc.id}) has no question with its shadow"
        for npc in npcs.entries
        if npc.id not in shadows
    ]


def content_errors(packs: Iterable[Pack], manifest: dict[str, str]) -> list[str]:
    """Each question that loads but breaks a rule of its round, and each gap in the whole set."""
    packs = list(packs)
    errors = []
    for pack in packs:
        if pack.random_event is not None:
            errors += _silent_npcs(pack)
            continue
        for question in pack.questions:
            found = list(_round_errors(question, pack.path.stem))
            for check in sorted(_checks(question) & CHECKS.keys()):
                found += CHECKS[check](question)
            errors += [f"{_label(pack)}: {question['id']} {problem}" for problem in found]
        errors += _tier_errors(pack)
    errors += _unnamed_items(packs, manifest) + _repeats(packs) + _examine_pages(packs)
    return errors + _npc_errors(packs) + _rendered_shadows(packs) + _unasked_npcs(packs)


def main(argv: list[str]) -> int:
    directory = Path(argv[1]) if len(argv) > 1 else DEFAULT_DIR
    try:
        packs = load_packs(directory)
        manifest = load_manifest(MANIFEST)
        problems = picture_errors(packs, manifest)
        problems += asset_errors(packs, manifest) + content_errors(packs, manifest)
        if problems:
            raise PackError(problems)
    except (FileNotFoundError, PackError) as exc:
        problems = exc.errors if isinstance(exc, PackError) else [str(exc)]
        for line in problems:
            print(line, file=sys.stderr)
        print(f"FAILED: {len(problems)} problem(s) in {directory}", file=sys.stderr)
        return 1
    for pack in packs:
        print(f"{_label(pack)}: {len(pack.questions)} question(s) ok")
    total = sum(len(pack.questions) for pack in packs)
    print(f"OK: {total} question(s) in {len(packs)} pack(s)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))

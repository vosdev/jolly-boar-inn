"""What players suggest for the packs, and the operator's queue of it.

A player who has finished a game may suggest one of two kinds of content:

- ``question``: a question for a mode, in the shape Create's editor writes it, plus the
  mode it is for and where it was checked: the wiki page, an https ``source_url`` for what
  the wiki cannot prove, or both, and its ``difficulty`` unless a random event asks it. A
  Drop Table or Minigame Madness question may name an item to picture, as ``picture_item``;
  the import script turns the name into the payload's ``image``. A Drop Table matching
  question may name one for each field too, as the field's ``icon``. A Who's That NPC? question
  is only its fixed prompt and the NPC's name, an NPC not asked about yet: the import script
  finds the rest. A Forgetful Bard question is a verse and the item's name, an item on the
  list or one for the import script to add, which it may repeat, since an item may have several
  verses. A round not built yet takes them too, so its pack is ready when it opens;
  such a suggestion waits in the queue until it is. A player who cannot place a question may
  send it with no mode: the operator picks its round before approving it. A place for Mark
  the Map is one box and perhaps a ``reach``, on the whole map, with no picture. A picture
  pin is drawn on the suggester's own screenshot, sent with it (``suggestion_pictures``); the
  picture is its proof, so it needs no link.
- ``item``: an item name for the roster (``data/popular-items.json``) that is not on it yet.
  The import script finds its id, so a player needs to know no more than the name.

Every suggestion carries a ``credit``, a name held to a display name's rules, and whether
players may see it. An item's is kept but never shown: the rounds it feeds have no reveal
that names a question's author. Nothing here plays: an approved suggestion reaches a game
only through an export, ``scripts/import_suggestions.py`` and a release, so packs stay in git.

Validation is the packs' own wherever a pack question results: the schema, the type's
``check`` and, for a built mode, the mode and NPC rules. A question with no round yet is
held to its type's alone, and to the rest once the operator gives it one. Content the
server stores goes back out only to the operator, and the client draws it as text.
"""

import asyncio
import base64
import logging
from collections.abc import Callable, Mapping, Sequence
from typing import Any, Literal, NamedTuple
from uuid import UUID

import asyncpg

from app import reports, similar, suggestion_pictures
from app.errors import ApiError
from app.modes import MODES, SUGGESTIBLE, TRIVIA_TYPES, entry, steps_of
from app.modes.mode import Suggest
from app.questions import schema, text, vocab
from app.questions.normalize import normalize
from app.questions.packs import Pack, mode_questions
from app.questions.submission import Submission
from app.questions.types import TYPES, map_pin, scoring_of
from app.questions.types.scoring import Scoring
from app.rooms import scoring

log = logging.getLogger(__name__)

Kind = Literal["question", "item"]
Status = Literal["pending", "approved", "rejected", "imported"]

# The modes a player may write a question for, and the types its editor offers: the
# registry's, built or not. Read through here, so a test can add a round to it.
QUESTION_MODES: dict[str, frozenset[str]] = {
    mode: held.types or frozenset() for mode, held in SUGGESTIBLE.items()
}
# What a question with no round yet is held to: the defaults, since only a round gives more.
_UNLISTED = Suggest()


def rules(mode: str | None) -> Suggest:
    """How a question for ``mode`` is held: its registry entry's, or the defaults."""
    return SUGGESTIBLE.get(mode, _UNLISTED) if mode is not None else _UNLISTED


def _where(held: Callable[[Suggest], bool]) -> frozenset[str]:
    return frozenset(mode for mode, found in SUGGESTIBLE.items() if held(found))


# Each rule's rounds, for the messages that list them and the tests that hold the client's
# copies to them.
QUOTE_MODES = _where(lambda r: r.quote)
INTRO_MODES = _where(lambda r: r.intro)
NO_EXPLANATION_MODES = _where(lambda r: not r.explanation)
NO_DIFFICULTY_MODES = _where(lambda r: not r.difficulty)
PICTURE_ITEM_MODES = _where(lambda r: r.picture_item)
PICTURE_FIELDS_MODES = _where(lambda r: r.picture_fields)
PICTURE_MODES = _where(lambda r: r.picture)
MINIMAP_MODES = _where(lambda r: r.minimap)
FIXED_PROMPTS = {m: r.fixed_prompt for m, r in SUGGESTIBLE.items() if r.fixed_prompt is not None}

NPC_NAME_MAX = 80
# The longest item names on the wiki are about 50 characters.
ITEM_NAME_MAX = 80

# A suggested place is one box on the whole map, and a reach near the default: past these the
# round's points stop meaning much from one question to the next. A round's own photo of it
# and an explanation, where the round takes them, are held to its rules elsewhere.
PLACE_KEYS = frozenset(
    {"prompt", "targets", "reach", "explanation", "screenshot", "width", "height", "minimap"}
)
PLACE_REACH = (50, 200)

# What a question with no round may be: the types most rounds take. No NPC, intro, quote or
# fixed prompt, which only a round gives.
UNPLACED_TYPES = TRIVIA_TYPES

_QUESTION_KEYS = {"type", "payload"}
_QUESTION_OPTIONAL = frozenset(
    {"mode", "random_event", "wiki", "source_url", "picture_item", "difficulty"}
)
DIFFICULTIES = ("easy", "medium", "hard")
_ITEM_KEYS = {"name"}


class BadSuggestion(ApiError):
    status, code = 422, "bad_suggestion"


class NoRound(ApiError):
    status, code = 422, "no_round"


class NoIntro(ApiError):
    status, code = 422, "no_intro"


class BadTryValue(ApiError):
    status, code = 422, "bad_value"


class SuggestionNotFound(ApiError):
    status, code = 404, "not_found"


def playable(kind: str, content: dict[str, Any]) -> bool:
    """Whether the import script can place it now: false with no round, or one not built yet."""
    return kind != "question" or content.get("mode") in MODES


def question_envelope(content: dict[str, Any]) -> dict[str, Any]:
    """A question suggestion as the pack question it would become, NPC stamped as a file would."""
    envelope = {
        "type": content["type"],
        "mode": content["mode"],
        "source": "pack",
        "tags": [tag for type_, tag in rules(content["mode"]).tags if type_ == content["type"]],
        "payload": content["payload"],
    }
    for key in ("wiki", "source_url", "random_event", "difficulty"):
        if key in content:
            envelope[key] = content[key]
    return {"id": schema.content_id(envelope), **envelope}


def _keys(
    content: dict[str, Any], required: set[str], optional: frozenset[str] = frozenset()
) -> list[str]:
    missing = [f"$.{key}: required" for key in sorted(required - content.keys())]
    extra = [
        f"$.{key}: not part of this suggestion"
        for key in sorted(content.keys() - required - optional)
    ]
    return missing + extra


def _question_errors(content: dict[str, Any], sourced: bool) -> list[str]:
    found = _keys(content, _QUESTION_KEYS, _QUESTION_OPTIONAL)
    if found:
        return found
    mode = content.get("mode")
    if "mode" in content and not isinstance(mode, str):
        return ["$.mode: a round's name, or no mode at all for the operator to pick one"]
    held = rules(mode)
    if sourced and not held.picture and not {"wiki", "source_url"} & content.keys():
        return ["$.wiki: a wiki page, or $.source_url: another https link, to check it against"]
    if sourced and held.wiki_only and "wiki" not in content:
        return [f"$.wiki: required, since {mode!r} is checked against the wiki"]
    types = UNPLACED_TYPES if mode is None else QUESTION_MODES.get(mode)
    if types is None:
        return [f"$.mode: {mode!r} takes no suggestions (it takes {', '.join(QUESTION_MODES)})"]
    if content["type"] not in types:
        where = "a question with no round" if mode is None else repr(mode)
        return [f"$.type: {content['type']!r} is not offered for {where}"]
    if (mode == "random_event") != ("random_event" in content):
        return ["$.random_event: an NPC's question names its NPC, and only it does"]
    if "difficulty" in content:
        found = difficulty_errors(mode, content["difficulty"])
        if found:
            return found
    links = [content[key] for key in ("wiki", "source_url") if key in content]
    if not isinstance(content["payload"], dict) or not all(isinstance(url, str) for url in links):
        return ["$.payload: an object, and $.wiki and $.source_url: links"]
    # Named rounds and unplaced questions return before the envelope schema runs, and the
    # operator's queue renders these as links and the item's name.
    found = schema.link_errors(content)
    if not found and "picture_item" in content:
        found = _picture_item_errors(mode, content["picture_item"])
    if found:
        return found
    if held.named is not None and content["type"] == "pick_from_list":
        return _named_errors(mode, held, content["payload"])
    if held.render and "image" in content["payload"]:
        return ["$.payload.image: none; the import script adds the NPC's render"]
    if "quote" in content["payload"] and not held.quote:
        return [f"$.payload.quote: only {', '.join(sorted(QUOTE_MODES))} show a quotation"]
    if "intro" in content["payload"] and not held.intro:
        return [f"$.payload.intro: only {', '.join(sorted(INTRO_MODES))} show an intro"]
    if "explanation" in content["payload"] and not held.explanation:
        return [f"$.payload.explanation: {mode!r} shows no explanation"]
    found = _icon_errors(content["type"], content["payload"], held) + _place_errors(
        content["type"], content["payload"], held
    )
    if found:
        return found
    content = {**content, "payload": _with_icons(content, _stand_ins(content))}
    if mode is None:
        found = schema.payload_errors(content["type"], content["payload"])
        return found or [
            f"$.payload.{message}" for message in TYPES[content["type"]].check(content["payload"])
        ]
    envelope = question_envelope(content)
    found = schema.schema_errors(envelope)
    if found:
        return found
    fixed = held.fixed_prompt
    if fixed is not None and content["payload"]["prompt"] != fixed:
        return [f"$.payload.prompt: {mode!r} always asks {fixed!r}"]
    if mode in MODES:
        return schema.consistency_errors(envelope)
    return [f"$.payload.{message}" for message in TYPES[content["type"]].check(content["payload"])]


def difficulty_errors(mode: str | None, difficulty: Any) -> list[str]:
    """What is wrong with ``difficulty`` on a question of ``mode``; empty when it is good."""
    if not rules(mode).difficulty:
        return [f"$.difficulty: {mode!r} questions ignore the room's difficulty, so take none"]
    if difficulty not in DIFFICULTIES:
        return [f"$.difficulty: one of {', '.join(DIFFICULTIES)}"]
    return []


def _icon_errors(type_: str, payload: dict[str, Any], held: Suggest) -> list[str]:
    # A player knows an item by name, not by asset id; the import script finds the id.
    fields = payload.get("fields")
    if type_ != "matching" or not isinstance(fields, list):
        return []
    named = {i: f["icon"] for i, f in enumerate(fields) if isinstance(f, dict) and "icon" in f}
    if not held.picture_fields:
        only = ", ".join(sorted(PICTURE_FIELDS_MODES))
        return [f"$.payload.fields[{i}].icon: only {only} pictures its fields" for i in named]
    return [
        f"$.payload.fields[{index}].icon: an item name of 1 to {ITEM_NAME_MAX} characters"
        for index, name in named.items()
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= ITEM_NAME_MAX
    ]


def field_icons(content: dict[str, Any]) -> list[str]:
    """The items a matching question's fields picture, by name as typed; empty for any other."""
    if content["type"] != "matching" or not rules(content.get("mode")).picture_fields:
        return []
    fields = content["payload"].get("fields")
    if not isinstance(fields, list):
        return []
    return [field["icon"] for field in fields if isinstance(field, dict) and "icon" in field]


def _with_icons(content: dict[str, Any], assets: Mapping[str, str]) -> dict[str, Any]:
    if not assets:
        return content["payload"]
    fields = [
        {**field, "icon": assets[field["icon"]]}
        if isinstance(field, dict) and "icon" in field
        else field
        for field in content["payload"]["fields"]
    ]
    return {**content["payload"], "fields": fields}


def _stand_ins(content: dict[str, Any]) -> dict[str, str]:
    # The ids are the import's to find, so any will do to hold the fields to the schema, as
    # long as one item named twice has one id.
    names = field_icons(content)
    ids: dict[str, int] = {}
    return {name: f"item:{ids.setdefault(vocab.fold(name.strip()), len(ids))}" for name in names}


def with_pictured_fields(content: dict[str, Any], assets: Mapping[str, str]) -> dict[str, Any]:
    """``content`` with each item its fields name swapped for its asset in ``assets``."""
    return {**content, "payload": _with_icons(content, assets)}


def _read_by_name(content: dict[str, Any]) -> dict[str, Any]:
    # A trial has no picture to show, so a field without a name of its own reads as its item's.
    if not field_icons(content):
        return content["payload"]
    fields = [{"text": f.get("text", f.get("icon"))} for f in content["payload"]["fields"]]
    return {**content["payload"], "fields": fields}


def _place_errors(type_: str, payload: dict[str, Any], held: Suggest) -> list[str]:
    if type_ != "map_pin":
        return []
    extra = sorted(payload.keys() - PLACE_KEYS)
    if extra:
        return [f"$.payload.{key}: a suggested place has none" for key in extra]
    if held.minimap and "minimap" not in payload:
        return ["$.payload.minimap: required, the spot the minimap is round"]
    if not held.minimap and "minimap" in payload:
        return [f"$.payload.minimap: only {', '.join(sorted(MINIMAP_MODES))} show a minimap"]
    # Its target is the spot's own box, so a near miss is scored as every minimap's is.
    if held.minimap and "reach" in payload:
        return ["$.payload.reach: a minimap's spot keeps the round's reach"]
    targets, reach = payload.get("targets"), payload.get("reach", PLACE_REACH[0])
    if not isinstance(targets, list) or len(targets) != 1:
        return ["$.payload.targets: a suggestion is one place"]
    if type(reach) is not int or not PLACE_REACH[0] <= reach <= PLACE_REACH[1]:
        return [f"$.payload.reach: {PLACE_REACH[0]} to {PLACE_REACH[1]} tiles"]
    return []


def _named_errors(mode: str | None, held: Suggest, payload: dict[str, Any]) -> list[str]:
    subject = payload.get("subject")
    keys = {"prompt", "subject", "clues"} if held.clued else {"prompt", "subject"}
    if payload.keys() != keys or not isinstance(subject, dict) or set(subject) != {"name"}:
        wanted = "a prompt, clues" if held.clued else "a prompt"
        return [f"$.payload: only {wanted} and subject.name; the import script adds the rest"]
    name = subject["name"]
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= NPC_NAME_MAX:
        return [f"$.payload.subject.name: a name of 1 to {NPC_NAME_MAX} characters"]
    if held.verse:
        return _verse_errors(held, payload, name)
    if payload["prompt"] != held.fixed_prompt:
        return [f"$.payload.prompt: {mode!r} always asks {held.fixed_prompt!r}"]
    if held.clued:
        return _clue_errors(held, payload)
    return []


def _clue_errors(held: Suggest, payload: dict[str, Any]) -> list[str]:
    # The id is the import's to find, so any will do to hold the clues to the schema.
    return schema.payload_errors("pick_from_list", {**payload, "vocab": held.named, "answer_id": 0})


def _verse_errors(held: Suggest, payload: dict[str, Any], name: str) -> list[str]:
    # The id is the import's to find, so any will do to hold the prompt to the schema.
    found = schema.payload_errors(
        "pick_from_list", {**payload, "vocab": held.named, "answer_id": 0}
    )
    if found:
        return found
    if "(" in name:
        return [f"$.payload.subject.name: {name!r} is a variant; name the plain item"]
    if normalize(name) in normalize(payload["prompt"]):
        return [f"$.payload.prompt: the verse names its answer, {name!r}"]
    return []


def named(content: dict[str, Any]) -> str | None:
    """The answer a named round's question gives by name, or ``None`` for any other question."""
    if rules(content.get("mode")).named is None or content["type"] != "pick_from_list":
        return None
    return content["payload"]["subject"]["name"]


def rendered(content: dict[str, Any]) -> str | None:
    """The NPC a render question pictures, its right option, or ``None`` for any other question."""
    if not rules(content.get("mode")).render or content["type"] != "multiple_choice":
        return None
    payload = content["payload"]
    return payload["options"][payload["answer_index"]]


def _picture_item_errors(mode: str | None, name: Any) -> list[str]:
    if not rules(mode).picture_item:
        return [f"$.picture_item: only {', '.join(sorted(PICTURE_ITEM_MODES))} show an item"]
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= ITEM_NAME_MAX:
        return [f"$.picture_item: an item name of 1 to {ITEM_NAME_MAX} characters"]
    return []


def _item_errors(content: dict[str, Any]) -> list[str]:
    found = _keys(content, _ITEM_KEYS)
    if found:
        return found
    name = content["name"]
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= ITEM_NAME_MAX:
        return [f"$.name: an item name of 1 to {ITEM_NAME_MAX} characters"]
    return []


def errors(kind: str, content: Any, sourced: bool = True) -> list[str]:
    """Every problem with ``content`` as a suggestion of ``kind``; empty when it is good.

    Without ``sourced`` a question needs no link: a similarity check comes before one.
    """
    if not isinstance(content, dict):
        return ["$: a suggestion is a JSON object"]
    big = text.oversized(content)
    if big is not None:
        return [f"$: {big}"]
    found = text.errors(content)
    if found:
        return found
    if kind == "question":
        return _question_errors(content, sourced)
    return _item_errors(content)


def tidy(kind: str, content: dict[str, Any]) -> dict[str, Any]:
    """``content`` as it is stored: strings a player typed, trimmed."""
    if kind == "item":
        return {"name": content["name"].strip()}
    content = with_pictured_fields(content, {n: n.strip() for n in field_icons(content)})
    if "picture_item" in content:
        return {**content, "picture_item": content["picture_item"].strip()}
    name = named(content)
    if name is not None:
        prompt = content["payload"]["prompt"].strip()
        payload = {"prompt": prompt, "subject": {"name": name.strip()}}
        clues = content["payload"].get("clues")
        if isinstance(clues, list):
            payload["clues"] = [c.strip() if isinstance(c, str) else c for c in clues]
        return {**content, "payload": payload}
    if rules(content.get("mode")).lined:
        typed = [line.strip() for line in content["payload"]["prompt"].splitlines()]
        prompt = "\n".join(line for line in typed if line)
        return {**content, "payload": {**content["payload"], "prompt": prompt}}
    return content


def _submission_errors(kind: str, content: dict[str, Any], shown: bool) -> list[str]:
    # Not part of ``errors``: the import script reads an item already on the roster, or an
    # NPC already asked about, as one to skip, not one to refuse.
    name = named(content) if kind == "question" else None
    held = rules(content.get("mode"))
    if name is not None and not (held.verse or held.clued):
        # Every name on a shadow round's list is asked about, so the list is the pack's
        # answers. A verse's list is the roster, a riddle's mostly decoys.
        listed = vocab.get(str(held.named))
        names = {vocab.fold(entry.name) for entry in listed.entries} if listed else set()
        if vocab.fold(name) in names:
            return [f"$.payload.subject.name: {name!r} is already in the game"]
    if kind != "item":
        return []
    found = []
    if shown:
        found.append("$.credit_shown: an item's credit is never shown to players")
    roster = vocab.get("items")
    names = {vocab.fold(entry.name) for entry in roster.entries} if roster else set()
    if vocab.fold(content["name"]) in names:
        found.append(f"$.name: {content['name']!r} is already on the roster")
    return found


def check(kind: str, content: Any, shown: bool) -> dict[str, Any]:
    """``content`` tidied, or ``BadSuggestion`` naming everything wrong with it.

    Checked again once tidied, so a name of only spaces is refused as empty.
    """
    found = errors(kind, content)
    if not found:
        content = tidy(kind, content)
        found = errors(kind, content) or _submission_errors(kind, content, shown)
    if found:
        raise BadSuggestion("; ".join(found))
    return content


# --- trying a question ------------------------------------------------------------------

# Nobody answers it: grading only needs one submission to hand back.
_TRIER = UUID(int=0)


def _listed_verse(content: dict[str, Any]) -> dict[str, Any] | None:
    # A verse's or a riddle's payload as a room plays it, when the list has its answer.
    held = rules(content.get("mode"))
    if not (held.verse or held.clued) or held.named is None:
        return None
    name = vocab.fold(content["payload"]["subject"]["name"])
    items = vocab.get(held.named)
    found = next((e for e in items.entries if vocab.fold(e.name) == name), None) if items else None
    if found is None:
        return None
    listed = {
        "prompt": content["payload"]["prompt"],
        "vocab": held.named,
        "answer_id": found.id,
        "subject": {"name": found.name},
    }
    return listed | ({"clues": content["payload"]["clues"]} if held.clued else {})


def trial(content: dict[str, Any], value: Any) -> dict[str, Any]:
    """A checked question's open view and reveal, and with ``value`` what that answer earns.

    The view is the server's, shuffled as a room shows it, because a value is a position in
    it. Speed never counts, as in a team game, so the points are ``credit`` of 1000. A named
    answer not on its list yet cannot be picked by anybody: its reveal is the name alone. Nor
    does a trial give a picture, whose name in the client would tie it to the item named here.
    """
    type_ = content["type"]
    module = TYPES[type_]
    payload = _listed_verse(content) or _read_by_name(content)
    view = module.client_view(payload)
    name = named(content)
    if name is not None and "answer_id" not in payload:
        if value is not None:
            raise BadTryValue("this answer is not on the list yet, so it cannot be picked")
        return {"view": view, "reveal": {**view, "subject": {"name": name}}, "result": None}
    reveal = module.reveal(payload)
    if value is None:
        return {"view": view, "reveal": reveal, "result": None}
    parsed = module.parse_value(payload, value)
    if parsed is None:
        raise BadTryValue(f"not a valid answer to a {type_} question")
    raw = module.grade(payload, [Submission(_TRIER, parsed)]).get(_TRIER, 0.0)
    credit = scoring.settle_credit(type_, raw)
    steps = steps_of(content.get("mode") or "")
    how = scoring.effective(scoring_of(type_), steps)
    band = 1 if how is Scoring.STEP else None
    points = scoring.points_for(how, credit, band, steps, team=True)
    result = {
        "value": parsed,
        "correct": credit >= 1.0,
        "credit": credit,
        "points": points,
        "item_points": 0,
        "item": None,
        "by_book": False,
    }
    return {"view": view, "reveal": reveal, "result": result}


# --- similar questions ----------------------------------------------------------------

# Content hashes as ids, so a reloaded pack's unchanged questions keep theirs.
_pack_features: dict[str, similar.Features] = {}


def _pack_candidates(packs: list[Pack]) -> list[tuple[dict[str, Any], similar.Features]]:
    # Every mode with a pack of its own, events too: the same question in two rounds is
    # still a duplicate. The price modes' packs are generated per instance from the roster.
    found = []
    for mode in reports.pack_modes():
        if entry(mode).report == "item":
            continue
        for question in mode_questions(packs, mode):
            if question["id"] not in _pack_features:
                _pack_features[question["id"]] = similar.features(question)
            found.append((question, _pack_features[question["id"]]))
    return found


def check_similar(content: Any) -> dict[str, Any]:
    """A question to look for in the packs, tidied, or ``BadSuggestion``; it needs no link."""
    found = errors("question", content, sourced=False)
    if not found:
        content = tidy("question", content)
        found = errors("question", content, sourced=False)
    if found:
        raise BadSuggestion("; ".join(found))
    return content


def similar_in_packs(
    packs: list[Pack], content: dict[str, Any], pictures: Mapping[str, str]
) -> list[dict[str, Any]]:
    """The pack questions a checked question looks like, as ``GET /api/questions`` lists them."""
    matches = similar.best(similar.features(content), _pack_candidates(packs), similar.LOOKUP_TOP)
    return [
        {**reports.choice(question, pictures), "mode": question["mode"], "score": score}
        for score, question in matches
    ]


def _matches(
    row: asyncpg.Record,
    packs: list[tuple[dict[str, Any], similar.Features]],
    queued: list[asyncpg.Record],
    features: dict[UUID, similar.Features],
) -> list[dict[str, Any]]:
    # The operator sees answers anyway, so a match is the whole question.
    candidates: list[tuple[tuple[UUID | None, dict[str, Any]], similar.Features]] = [
        ((None, question), found) for question, found in packs
    ]
    candidates += [
        ((other["id"], other["content"]), features[other["id"]])
        for other in queued
        if other["id"] != row["id"] and other["id"] in features
    ]
    own = features.get(row["id"]) or _readable(row)
    if own is None:
        return []
    return [
        {"score": score, "suggestion": suggestion, "question": question}
        for score, (suggestion, question) in similar.best(own, candidates)
    ]


# --- storage --------------------------------------------------------------------------

_COLUMNS = "id, kind, content, credit, credit_shown, status, created_at, exported_at"


def _placed(kind: str, content: dict[str, Any]) -> bool:
    return kind != "question" or "mode" in content


def _voiced(kind: str, content: dict[str, Any]) -> bool:
    """False for an NPC's question with no intro, which would leave their box empty."""
    if kind != "question" or "random_event" not in content:
        return True
    return bool(content["payload"].get("intro", "").strip())


def view(row: asyncpg.Record) -> dict[str, Any]:
    """One row as the admin page gets it."""
    return {
        "id": row["id"],
        "kind": row["kind"],
        "content": row["content"],
        "credit": row["credit"],
        "credit_shown": row["credit_shown"],
        "status": row["status"],
        "created_at": row["created_at"],
        "exported_at": row["exported_at"],
        "playable": playable(row["kind"], row["content"]),
    }


class Picture(NamedTuple):
    """A suggester's own picture ready to store: re-encoded, whole, under its new name."""

    name: str
    data: bytes
    width: int
    height: int
    box: suggestion_pictures.Box | None


def wants_picture(kind: str, content: dict[str, Any]) -> bool:
    """Whether a checked suggestion is drawn on a picture of the suggester's own."""
    return kind == "question" and rules(content.get("mode")).picture


def picture_check(kind: str, content: dict[str, Any], sent: bool) -> None:
    """``BadSuggestion`` when a picture is ``sent`` with a question that takes none, or not
    with one that needs it."""
    wanted = wants_picture(kind, content)
    if wanted and not sent:
        raise BadSuggestion(f"$.picture: required for a {content['mode']} question")
    if sent and not wanted:
        modes = ", ".join(sorted(PICTURE_MODES))
        raise BadSuggestion(f"$.picture: only a {modes} question takes a picture")


def _crop_check(content: dict[str, Any]) -> None:
    """``BadSuggestion`` for a crop on anything but a photo, which alone is always 16:9."""
    if content["type"] != "map_pin":
        raise BadSuggestion("$.crop: only a photo of a place is cut")


async def with_picture(
    kind: str,
    content: dict[str, Any],
    picture: str | None,
    crop: suggestion_pictures.Crop | None = None,
) -> tuple[dict[str, Any], Picture | None]:
    """``content`` naming its re-encoded picture, and the picture under its new name.

    The payload's size is that of the part ``crop`` keeps. ``BadSuggestion`` as
    ``picture_check`` says; ``suggestion_pictures.BadPicture`` when the picture is not one.
    """
    picture_check(kind, content, picture is not None)
    if picture is None:
        if crop is not None:
            raise BadSuggestion("$.crop: there is no picture to cut")
        return content, None
    if crop is not None:
        _crop_check(content)
    data, width, height = await suggestion_pictures.prepare(picture)
    box = None if crop is None else suggestion_pictures.Box.of(crop, width, height)
    if box is None and content["type"] == "map_pin":
        shape = map_pin.photo_problem(width, height)
        if shape is not None:
            problem = shape.removeprefix("screenshot: ")
            raise suggestion_pictures.BadPicture(f"the picture is {problem}")
    name = suggestion_pictures.fresh_name()
    seen = (width, height) if box is None else (box.width, box.height)
    payload = suggestion_pictures.placed(content["payload"], name, *seen)
    return {**content, "payload": payload}, Picture(name, data, width, height, box)


async def add(
    pool: asyncpg.Pool,
    kind: str,
    content: dict[str, Any],
    credit: str,
    shown: bool,
    picture: Picture | None = None,
) -> UUID:
    """Store a checked suggestion as pending, with its picture if it has one; its id."""
    async with pool.acquire() as conn, conn.transaction():
        suggestion: UUID = await conn.fetchval(
            "insert into suggestions (kind, content, credit, credit_shown)"
            " values ($1, $2, $3, $4) returning id",
            kind,
            content,
            credit,
            shown,
        )
        if picture is not None:
            await suggestion_pictures.add(conn, suggestion, *picture)
    return suggestion


async def listing(pool: asyncpg.Pool, status: Status, packs: list[Pack]) -> dict[str, Any]:
    """The suggestions with ``status``, oldest first, and how many each status holds.

    Each question carries the ``similar.TOP`` pack questions and other pending or approved
    suggestions it looks most like, never itself, and a cut photo its ``crop``.
    """
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            f"select {_COLUMNS} from suggestions where status = $1 order by created_at, id",
            status,
        )
        counts = await conn.fetch(
            "select status, count(*)::int as n from suggestions group by status"
        )
        queued = await conn.fetch(
            "select id, content from suggestions"
            " where kind = 'question' and status in ('pending', 'approved')"
        )
        crops = await suggestion_pictures.crops(conn, [row["id"] for row in rows])
    totals = {"pending": 0, "approved": 0, "rejected": 0, "imported": 0}
    totals.update({row["status"]: row["n"] for row in counts})
    # A thousand queued suggestions are seconds of comparisons, which on the event loop
    # would freeze every room; the rows are plain data by now, so a thread can have them.
    listed = await asyncio.to_thread(_listed, rows, queued, packs)
    for one in listed:
        if one["id"] in crops:
            one["crop"] = crops[one["id"]]
    return {"suggestions": listed, "counts": totals}


def _readable(row: asyncpg.Record) -> similar.Features | None:
    """A stored question's features, or ``None`` for one older rules let in malformed: it is
    listed without matches, so the operator can still reject it."""
    try:
        return similar.features(row["content"])
    except AttributeError, IndexError, KeyError, TypeError, ValueError:
        log.warning("suggestion %s cannot be compared", row["id"], exc_info=True)
        return None


def _listed(
    rows: list[asyncpg.Record], queued: list[asyncpg.Record], packs: list[Pack]
) -> list[dict[str, Any]]:
    """``listing``'s suggestions, each question with its matches."""
    features = {row["id"]: found for row in queued if (found := _readable(row)) is not None}
    candidates = _pack_candidates(packs)
    return [
        view(row)
        | {
            "matches": _matches(row, candidates, queued, features)
            if row["kind"] == "question"
            else []
        }
        for row in rows
    ]


async def edit(
    pool: asyncpg.Pool,
    suggestion: UUID,
    content: dict[str, Any],
    credit: str,
    shown: bool,
    crop: suggestion_pictures.Crop | None = None,
) -> dict[str, Any]:
    """Replace what a suggestion says, and with ``crop`` the part of its photo players see. It
    must be exported again before it counts as imported."""
    current = await pool.fetchrow("select kind, status from suggestions where id = $1", suggestion)
    if current is None:
        raise SuggestionNotFound("no such suggestion")
    kind = current["kind"]
    stored = await suggestion_pictures.shape(pool, suggestion)
    box = None
    if stored is not None and isinstance(content.get("payload"), dict):
        # The operator moves the target and the crop; the picture stays the suggester's.
        size = stored["width"], stored["height"]
        box = suggestion_pictures.box_of(stored)
        if crop is not None:
            box = suggestion_pictures.Box.of(crop, *size)
        seen = size if box is None else (box.width, box.height)
        payload = suggestion_pictures.placed(content["payload"], stored["name"], *seen)
        content = {**content, "payload": payload}
    content = check(kind, content, shown)
    if crop is not None:
        _crop_check(content)
    if wants_picture(kind, content) != (stored is not None):
        raise BadSuggestion("$.mode: a question on a picture keeps it, and only it has one")
    if current["status"] == "approved" and not _placed(kind, content):
        raise NoRound("an approved question keeps a round")
    if current["status"] == "approved" and not _voiced(kind, content):
        raise NoIntro("an approved random event keeps an intro")
    async with pool.acquire() as conn, conn.transaction():
        row = await conn.fetchrow(
            "update suggestions set content = $2, credit = $3, credit_shown = $4,"
            f" exported_at = null where id = $1 returning {_COLUMNS}",
            suggestion,
            content,
            credit,
            shown,
        )
        if crop is not None and box is not None:
            await suggestion_pictures.recut(conn, suggestion, box)
    if row is None:
        raise SuggestionNotFound("no such suggestion")
    return view(row)


async def set_status(
    pool: asyncpg.Pool, suggestion: UUID, status: Literal["pending", "approved", "rejected"]
) -> dict[str, Any]:
    """Approve, reject or reopen one. It must be exported again before it counts as imported.

    A question with no round cannot be approved: no export would ever include it. Nor can
    an NPC's with no intro, or one the game no longer takes, such as an NPC since taken off
    the roster.
    """
    if status == "approved":
        current = await pool.fetchrow(
            "select kind, content, credit_shown from suggestions where id = $1", suggestion
        )
        if current is None:
            raise SuggestionNotFound("no such suggestion")
        if not _placed(current["kind"], current["content"]):
            raise NoRound("pick its round before approving it")
        check(current["kind"], current["content"], current["credit_shown"])
        if not _voiced(current["kind"], current["content"]):
            raise NoIntro("write its intro before approving it")
    row = await pool.fetchrow(
        "update suggestions set status = $2, exported_at = null"
        f" where id = $1 returning {_COLUMNS}",
        suggestion,
        status,
    )
    if row is None:
        raise SuggestionNotFound("no such suggestion")
    return view(row)


def export_entry(
    kind: str, content: dict[str, Any], credit: str, shown: bool, picture: bytes | None = None
) -> dict[str, Any]:
    """One suggestion as the import script reads it. A question is in Create's export shape,
    plus its own picture in base64, for the import to stage."""
    if kind == "question":
        entry = {"type": content["type"], "payload": content["payload"]}
        if "random_event" in content:
            entry["random_event"] = content["random_event"]
        entry["mode"] = content["mode"]
        entry |= {
            key: content[key]
            for key in ("wiki", "source_url", "picture_item", "difficulty")
            if key in content
        }
        if picture is not None:
            entry["picture"] = base64.b64encode(picture).decode("ascii")
    else:
        entry = dict(content)
    return entry | {"credit": credit, "credit_shown": shown}


async def export_file(
    pool: asyncpg.Pool, rows: Sequence[asyncpg.Record]
) -> dict[str, list[dict[str, Any]]]:
    """The file an export downloads: questions and items, oldest first."""
    out: dict[str, list[dict[str, Any]]] = {"questions": [], "items": []}
    for row in rows:
        out[f"{row['kind']}s"].append(
            export_entry(
                row["kind"],
                row["content"],
                row["credit"],
                row["credit_shown"],
                await suggestion_pictures.data(pool, row["id"]),
            )
        )
    return out


async def export(pool: asyncpg.Pool, status: Literal["approved", "imported"]) -> dict[str, Any]:
    """Every playable approved suggestion, marked exported; or every imported one, again.

    A question for a round not built yet stays out, because the import script could place
    it nowhere and one refused entry stops the whole file.
    """
    if status == "imported":
        rows = await pool.fetch(
            f"select {_COLUMNS} from suggestions where status = 'imported' order by created_at, id"
        )
        return await export_file(pool, rows)
    rows = await pool.fetch(
        "update suggestions set exported_at = now()"
        " where status = 'approved' and (kind <> 'question' or content->>'mode' = any($1::text[]))"
        f" returning {_COLUMNS}",
        list(MODES),
    )
    return await export_file(pool, sorted(rows, key=lambda row: (row["created_at"], row["id"])))


async def mark_imported(pool: asyncpg.Pool) -> int:
    """Move the approved suggestions the last export downloaded to imported; how many."""
    done = await pool.fetch(
        "update suggestions set status = 'imported'"
        " where status = 'approved' and exported_at is not null returning id"
    )
    return len(done)

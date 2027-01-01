"""``scripts/validate_packs.py``: what it refuses beyond what the app itself will not load.

Each rule gets a question of its own that keeps it, and the same question breaking it. What
``load_packs`` refuses is tested in ``test_questions.py``, item pictures in ``test_pixel_hunt.py``.
"""

import copy
import json
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from app.config import REPO_ROOT
from app.questions import schema, vocab
from app.random_events import RANDOM_EVENTS

sys.path.insert(0, str(REPO_ROOT / "server" / "scripts"))

import validate_packs  # noqa: E402

from tests.packs import small_packs  # noqa: E402

WIKI = "https://oldschool.runescape.wiki/w/"
ROUND = {"source": "pack", "tags": [], "difficulty": "easy"}


def built(question: dict[str, Any]) -> dict[str, Any]:
    return {**question, "id": schema.content_id(question)}


def changed(question: dict[str, Any], **changes: Any) -> dict[str, Any]:
    """``question`` with ``changes`` to its envelope, or in ``payload`` to that; ``None`` drops."""
    result = copy.deepcopy(question)
    for node, edits in ((result["payload"], changes.pop("payload", {})), (result, changes)):
        for key, value in edits.items():
            if value is None:
                del node[key]
            else:
                node[key] = value
    return built(result)


def choice(mode: str, prompt: str, options: list[str], **rest: Any) -> dict[str, Any]:
    """A ``multiple_choice`` question whose first option is right."""
    payload = {"prompt": prompt, "options": options, "answer_index": 0, **rest.pop("payload", {})}
    question = {"type": "multiple_choice", "mode": mode, **ROUND, "wiki": WIKI + "Zaff", **rest}
    return built({**question, "payload": payload})


def picked(mode: str, prompt: str, vocabulary: str, number: int, name: str, **rest: Any) -> Any:
    payload = {
        "prompt": prompt,
        "vocab": vocabulary,
        "answer_id": number,
        "subject": {"name": name},
    }
    payload["image"] = f"{'npc' if vocabulary == 'npcs' else 'item'}:{number}"
    return built({"type": "pick_from_list", "mode": mode, **ROUND, **rest, "payload": payload})


TRIVIA = choice("bestiary", "Who guards Ungael?", ["Vorkath", "Zulrah", "Kraken"])
EXAMINE = choice("guess_examine", "It smells.", ["Cabbage", "Onion", "Potato", "Garlic"])
QUOTE = choice(
    "who_said_that", "Who said this?", ["Zaff", "Bob", "Ned"], payload={"quote": "I sell staves."}
)
ODD = choice(
    "odd_one_out",
    "Which one doesn't belong?",
    ["Onion", "Dharok", "Torag", "Karil"],
    payload={"explanation": "The rest are Barrows brothers."},
)
MINIGAME = choice(
    "minigame_madness",
    "Which minigame gives the Fighter torso?",
    ["Barbarian Assault", "Pest Control", "Castle Wars", "Soul Wars"],
    payload={"image": "item:10551", "explanation": "It costs Honour points."},
)
SHADOW = picked("whos_that_npc", "Who's that NPC?", "npcs", 8058, "Vorkath", wiki=WIKI + "Vorkath")
RENDER = choice(
    "whos_that_npc",
    "Who's that NPC?",
    ["Hill Giant", "Moss giant", "Ice giant"],
    wiki=WIKI + "Hill_Giant",
    payload={"image": "npc:8058"},
)
VERSE = picked("forgetful_bard", "Seventy to hold, it cracks.", "items", 4151, "Abyssal whip")
RIDDLE = changed(
    picked("riddles_of_the_sphinx", "Who or what am I?", "subjects", 6, "Bob (cat)"),
    payload={
        "image": "npc:2635",
        "clues": ["I roam.", "I was a man.", "I purr.", "Fish!", "Meow."],
    },
)
ANAGRAM = choice(
    "uris_unravelling",
    "Who does this anagram spell?",
    ["Hans", "Zaff", "Bob"],
    tags=["anagram"],
    payload={"quote": "SNAH"},
)
CIPHER = choice(
    "uris_unravelling",
    "Who does this cipher spell?",
    ["Zaff", "Hans", "Bob"],
    tags=["cipher"],
    payload={"quote": "ABGG"},
)
REVERSAL = choice(
    "scaperune",
    "Zaff",
    ["Who sells staves?", "Who sells axes?", "Who sells rope?", "Who sells swords?"],
    tags=["scaperune-logic"],
    payload={"explanation": "ScapeRune logic: it all depends on who you ask."},
)
RELEASE = built(
    {
        "type": "ordering",
        "mode": "sort_it_out",
        **ROUND,
        "tags": ["release"],
        "payload": {
            "prompt": "Put these in the order they came out.",
            "ends": ["First", "Last"],
            "entries": [
                {"text": "Zulrah", "rank": 1, "detail": "8 January 2015"},
                {"text": "Vorkath", "rank": 2, "detail": "4 January 2018"},
                {"text": "Nex", "rank": 3, "detail": "5 January 2022"},
            ],
            "answer": [0, 1, 2],
            "explanation": "8 January 2015, 4 January 2018 and 5 January 2022.",
        },
    }
)
PLACE = built(
    {
        "type": "map_pin",
        "mode": "mark_the_map",
        **ROUND,
        "wiki": WIKI + "Falador",
        "payload": {
            "prompt": "Where is Falador?",
            "targets": [
                {"name": "Falador", "min_x": 2940, "max_x": 3060, "min_y": 3310, "max_y": 3400}
            ],
        },
    }
)


def solved(tag: str, *clues: tuple[str, str]) -> dict[str, Any]:
    """A ``matching`` question of clues, each beside what it should solve to."""
    payload = {
        "prompt": "Match each clue to its answer.",
        "fields": [{"text": clue} for clue, _ in clues],
        "options": [{"text": answer} for _, answer in clues],
        "answer": list(range(len(clues))),
    }
    question = {"type": "matching", "mode": "uris_unravelling", **ROUND, "tags": [tag]}
    return built({**question, "wiki": WIKI + "Treasure_Trails", "payload": payload})


ANAGRAMS = solved("anagram", ("SNAH", "Hans"), ("OBB", "Bob"), ("DEN", "Ned"))
CIPHERS = solved("cipher", ("ABGG", "Zaff"), ("IBOT", "Hans"), ("CPC", "Bob"))

Check = Callable[..., list[str]]


@pytest.fixture
def check(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> Check:
    """``check(bestiary=[...])`` writes those packs and returns the script's complaints."""

    def run(**packs: list[dict[str, Any]]) -> list[str]:
        for name, questions in packs.items():
            (tmp_path / f"{name}.json").write_text(
                json.dumps({"pack": name, "questions": questions})
            )
        code = validate_packs.main(["validate_packs.py", str(tmp_path)])
        lines = capsys.readouterr().err.splitlines()
        assert code == (1 if lines else 0)
        return lines[:-1]

    return run


BROKEN = {
    "no difficulty": ("bestiary", TRIVIA, {"difficulty": None}, "has no difficulty"),
    "no link": ("bestiary", TRIVIA, {"wiki": None}, "has no wiki or source_url"),
    "another round's file": (
        "bestiary",
        TRIVIA,
        {"mode": "slayer_master"},
        "is a slayer_master question, which belongs in slayer_master.json",
    ),
    "a picture nobody fetched": (
        "bestiary",
        TRIVIA,
        {"payload": {"image": "npc:9999999"}},
        "npc:9999999 has no picture in data/assets.json",
    ),
    "an explained examine": (
        "examine",
        EXAMINE,
        {"payload": {"explanation": "It does."}},
        "has an explanation, which guess_examine takes none of",
    ),
    "an examine with stray spaces": (
        "examine",
        EXAMINE,
        {"payload": {"prompt": "It smells. "}},
        "has stray spaces around 'It smells. '",
    ),
    "no quote": ("who_said_that", QUOTE, {"payload": {"quote": None}}, "has no quote"),
    "another prompt": (
        "odd_one_out",
        ODD,
        {"payload": {"prompt": "Which is odd?"}},
        'must ask "Which one doesn\'t belong?"',
    ),
    "an unexplained odd one": (
        "odd_one_out",
        ODD,
        {"payload": {"explanation": None}},
        "has no explanation",
    ),
    "an unexplained minigame": (
        "minigame_madness",
        MINIGAME,
        {"payload": {"explanation": None}},
        "has no explanation",
    ),
    "a pictured item without its name": (
        "minigame_madness",
        MINIGAME,
        {"payload": {"prompt": "Which minigame gives this?"}},
        "pictures Fighter torso and does not name it in its prompt",
    ),
    "another NPC's shadow": (
        "whos_that_npc",
        SHADOW,
        {"payload": {"image": "npc:2042"}},
        "must show the shadow of the NPC it is about",
    ),
    "a render of an item": (
        "whos_that_npc",
        RENDER,
        {"payload": {"image": "item:4151"}},
        "must show an NPC's render",
    ),
    "a render linked to a decoy": (
        "whos_that_npc",
        RENDER,
        {"wiki": WIKI + "Moss_giant"},
        "must link the wiki page of Hill Giant, its right option",
    ),
    "a verse that names its item": (
        "forgetful_bard",
        VERSE,
        {"payload": {"prompt": "The abyssal whip, it cracks."}},
        "names its item, Abyssal whip",
    ),
    "a verse with another picture": (
        "forgetful_bard",
        VERSE,
        {"payload": {"image": "item:4587"}},
        "must hold the picture of the item it is about",
    ),
    "a verse about one variant": (
        "forgetful_bard",
        VERSE,
        {
            "payload": {
                "answer_id": 23997,
                "image": "item:23997",
                "subject": {"name": "Blade of Saeldor (inactive)"},
            }
        },
        "is about Blade of Saeldor (inactive), one variant of an item",
    ),
    "an answer from another list": (
        "riddles_of_the_sphinx",
        RIDDLE,
        {"payload": {"vocab": "items", "answer_id": 4151, "subject": {"name": "Abyssal whip"}}},
        "must be answered from the subjects list",
    ),
    "a map clue": (
        "uris_unravelling",
        ANAGRAM,
        {"tags": ["map"]},
        "is a map or coordinate clue, which the sheet cannot show",
    ),
    "a clue without its text": (
        "uris_unravelling",
        ANAGRAM,
        {"payload": {"quote": None}},
        "is a clue, so it must be a quote with options to pick from",
    ),
    "an anagram of nothing": (
        "uris_unravelling",
        ANAGRAM,
        {"payload": {"quote": "SNAG"}},
        "has 'SNAG', an anagram that does not solve to 'Hans'",
    ),
    "an anagram of a decoy too": (
        "uris_unravelling",
        ANAGRAM,
        {"payload": {"options": ["Hans", "Nash", "Bob"]}},
        "has 'SNAH', an anagram that also solves to 'Nash'",
    ),
    "a decoy of another length": (
        "uris_unravelling",
        ANAGRAM,
        {"payload": {"options": ["Hans", "Sandwich lady", "Bob"]}},
        "has the decoy 'Sandwich lady', which counting the letters rules out",
    ),
    "a cipher of nothing": (
        "uris_unravelling",
        CIPHER,
        {"payload": {"quote": "ABGH"}},
        "has 'ABGH', a cipher that does not solve to 'Zaff'",
    ),
    "a cipher of a decoy too": (
        "uris_unravelling",
        CIPHER,
        {"payload": {"options": ["Zaff", "Yzee", "Bob"]}},
        "has 'ABGG', a cipher that also solves to 'Yzee'",
    ),
    "a matched anagram of another": (
        "uris_unravelling",
        ANAGRAMS,
        {"payload": {"answer": [0, 2, 1]}},
        "has 'OBB', an anagram that does not solve to 'Ned'"
        "|has 'DEN', an anagram that does not solve to 'Bob'",
    ),
    "a matched cipher of another": (
        "uris_unravelling",
        CIPHERS,
        {"payload": {"answer": [1, 0, 2]}},
        "has 'ABGG', a cipher that does not solve to 'Hans'"
        "|has 'IBOT', a cipher that does not solve to 'Zaff'",
    ),
    "a release order that leaves out a date": (
        "sort_it_out",
        RELEASE,
        {"payload": {"explanation": "8 January 2015 and 4 January 2018."}},
        "is a release order whose explanation leaves out 5 January 2022",
    ),
    "an option that holds the answer": (
        "scaperune",
        REVERSAL,
        {"payload": {"options": ["Who is Zaff?", "Who is Bob?", "Who is Ned?", "Who is Hans?"]}},
        "gives itself away in the option 'Who is Zaff?'",
    ),
    "a reversal that does not say so": (
        "scaperune",
        REVERSAL,
        {"payload": {"explanation": "He sells staves."}},
        "must start its explanation with 'ScapeRune logic:'",
    ),
    "a place the prompt leaves out": (
        "mark_the_map",
        PLACE,
        {"payload": {"prompt": "Where is the white city?"}},
        "does not name Falador, the place to pin, in its prompt",
    ),
}


@pytest.mark.parametrize(("pack", "sound", "edit", "problem"), BROKEN.values(), ids=BROKEN)
def test_a_question_that_breaks_a_rule_is_refused_by_its_id(
    check: Check, pack: str, sound: dict[str, Any], edit: dict[str, Any], problem: str
) -> None:
    broken = changed(sound, **edit)
    # One NPC question leaves the rest of the list without a shadow, which is a rule of its own.
    assert [line for line in check(**{pack: [sound]}) if sound["id"] in line] == []
    found = [line for line in check(**{pack: [broken]}) if broken["id"] in line]
    assert [line.split(f"{broken['id']}", 1)[1].lstrip(": ") for line in found] == problem.split(
        "|"
    )


def test_a_release_order_needs_every_date(check: Check) -> None:
    entries = copy.deepcopy(RELEASE["payload"]["entries"])
    del entries[1]["detail"]
    (error,) = check(sort_it_out=[changed(RELEASE, payload={"entries": entries})])
    assert error.endswith("is a release order without a date for Vorkath")


def test_an_item_with_no_icon_is_refused(check: Check, monkeypatch: pytest.MonkeyPatch) -> None:
    """Everything else a question, the roster or an NPC shows is in the manifest."""
    manifest = validate_packs.load_manifest(validate_packs.MANIFEST)
    without = {k: v for k, v in manifest.items() if not k.startswith(("items/4151.", "npcs/bob"))}
    subject = {"name": "Abyssal whip", "asset": "item:4151"}
    question = changed(VERSE, payload={"subject": subject})
    assert check(forgetful_bard=[question]) == []
    monkeypatch.setattr(validate_packs, "load_manifest", lambda path: without)
    assert check(forgetful_bard=[question]) == [
        f"forgetful_bard.json: {question['id']}: item:4151 has no icon in data/assets.json",
        "popular-items.json: Abyssal whip (4151) has no icon in data/assets.json",
        "app/random_events.py: bob has no picture in data/assets.json",
    ]


def test_a_pack_of_one_difficulty_is_refused(check: Check) -> None:
    other = changed(TRIVIA, payload={"prompt": "Who guards Zul-Andra?"})
    assert check(bestiary=[TRIVIA, other]) == [
        "bestiary.json: every question is easy, so a room's difficulty does nothing"
    ]
    assert check(bestiary=[TRIVIA, {**other, "difficulty": "hard"}]) == []


@pytest.mark.parametrize(
    ("pack", "question", "line"),
    [
        ("examine", EXAMINE, "it  SMELLS."),
        ("forgetful_bard", VERSE, "seventy to hold,  it cracks."),
        ("scaperune", REVERSAL, "ZAFF"),
    ],
)
def test_one_line_asked_twice_is_refused(
    check: Check, pack: str, question: dict[str, Any], line: str
) -> None:
    again = {**changed(question, payload={"prompt": line}), "difficulty": "hard"}
    assert check(**{pack: [question, again]}) == [
        f"{pack}.json: {again['id']} asks the same as {question['id']}"
    ]


def test_one_examined_answer_under_two_pages_is_refused(check: Check) -> None:
    other = {**changed(EXAMINE, payload={"prompt": "Yuck."}), "difficulty": "hard"}
    assert check(examine=[EXAMINE, other]) == []
    assert check(examine=[EXAMINE, {**other, "wiki": WIKI + "Cabbage"}]) == [
        f"examine.json: {other['id']} links another page for Cabbage than {EXAMINE['id']}"
    ]


@pytest.mark.parametrize(
    ("options", "wiki", "image"),
    [
        (["Hill Giant", "Moss giant", "Ice giant"], "Hill_Giant", "npc:8058"),
        (["Vorkath", "Galvek", "Elvarg"], "Vorkath", "npc:2042"),
    ],
    ids=["by its id", "by its name"],
)
def test_an_npc_with_both_a_render_and_a_shadow_is_refused(
    check: Check, options: list[str], wiki: str, image: str
) -> None:
    render = changed(RENDER, payload={"options": options, "image": image}, wiki=WIKI + wiki)
    render["difficulty"] = "hard"
    found = [line for line in check(whos_that_npc=[SHADOW, render]) if render["id"] in line]
    assert found == [
        f"whos_that_npc.json: {render['id']} renders {options[0]}, whose shadow is {SHADOW['id']}"
    ]


def test_a_listed_npc_nobody_is_asked_about_is_refused(
    check: Check, monkeypatch: pytest.MonkeyPatch
) -> None:
    listed = {
        "npcs": vocab.build(
            "npcs", [{"id": 8058, "name": "Vorkath"}, {"id": 2042, "name": "Zulrah"}], "npcs"
        )
    }
    monkeypatch.setattr(
        validate_packs.vocab, "get", lambda name, get=vocab.get: listed.get(name) or get(name)
    )
    assert check(whos_that_npc=[SHADOW]) == [
        "popular-npcs.json: Zulrah (2042) has no question with its shadow"
    ]


@pytest.fixture
def shipped(tmp_path: Path) -> Path:
    return small_packs(tmp_path / "packs")


def test_an_npc_with_fewer_than_two_questions_is_refused(
    shipped: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert validate_packs.main(["validate_packs.py", str(shipped)]) == 0
    assert "random_events/bob.json: 4 question(s) ok" in capsys.readouterr().out
    (shipped / "random_events" / "bob.json").unlink()
    ned = shipped / "random_events" / "ned.json"
    pack = json.loads(ned.read_text())
    ned.write_text(json.dumps({**pack, "questions": pack["questions"][:1]}))
    assert validate_packs.main(["validate_packs.py", str(shipped)]) == 1
    assert capsys.readouterr().err.splitlines()[:-1] == [
        f"random_events/{npc}.json: {npc} needs at least 2 questions, and has {count}"
        for npc, count in sorted(
            {"bob": 0, "ned": 1}.items(), key=lambda x: RANDOM_EVENTS.index(x[0])
        )
    ]


def test_an_npcs_question_with_no_intro_is_refused(
    shipped: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    bob = shipped / "random_events" / "bob.json"
    pack = json.loads(bob.read_text())
    silent = changed(pack["questions"][0], payload={"intro": None})
    pack["questions"][0] = silent
    bob.write_text(json.dumps(pack))
    assert validate_packs.main(["validate_packs.py", str(shipped)]) == 1
    assert capsys.readouterr().err.splitlines()[:-1] == [
        f"random_events/bob.json: {silent['id']} $.payload.intro: an NPC always says something"
    ]

"""Fill a room on the dev server with bots that play like people, for screenshots.

The host creates the room, starts the game and sets the pace; the bots pick a team, tap
ready, answer at human speed and wear or use what they find. Leave it running for a rematch::

    cd server && uv run python scripts/crowd.py BurntLobster --bots 24

Each bot aims at its own share of right answers: a quarter of them 80-90%, a third 40-50%
and the rest in between. Right answers come straight from the dev database, so this only
talks to a server on this machine. Ctrl-C stops it; run it again with the same code and the
same players come back.
"""

import argparse
import asyncio
import json
import math
import random
import re
import tempfile
import time
import urllib.error
import urllib.request
from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime
from functools import cache
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import asyncpg
import websockets
from websockets.exceptions import ConnectionClosed, InvalidStatus

from app.config import REPO_ROOT, get_settings
from app.questions import vocab
from app.questions.submission import Submission
from app.questions.types import TYPES, map_pin, slider

SERVER = "127.0.0.1:8000"
KICKED, GONE = 4003, 4004
# Share of the bots, lowest and highest share of right answers.
SKILLS = ((0.25, 0.80, 0.90), (0.42, 0.56, 0.74), (0.33, 0.40, 0.50))
# Where in the answering time a typical answer lands, before a bot's own pace.
MEDIAN = {
    "more_less": 0.30,
    "multiple_choice": 0.28,
    "pick_from_list": 0.36,
    "map_pin": 0.42,
    "matching": 0.52,
    "ordering": 0.52,
}
SHRUGS = ("idk", "no idea", "no clue", "dunno", "forgot", "pass")
# Believable wrong answers to the typed questions, by the first accepted answer.
WRONG_TEXT = {
    "Watson": ("Sherlock", "Uri", "Falo"),
    "Reldo": ("Uri", "Aubury", "Historian"),
    "Sherlock": ("Watson", "Uri", "Hans"),
    "Falo the Bard": ("Olaf", "Olaf the Bard", "Uri"),
    "Blurite sword": ("Rune sword", "Silverlight", "White sword"),
    "Dragon": ("Rune", "Bronze", "Blood"),
    "Mac": ("Hans", "Max", "Wise Old Man"),
    "Soup": ("Heron", "Beaver", "Sailor"),
    "Ring of life": ("Ring of wealth", "Ring of recoil", "Phoenix necklace"),
    "Retribution": ("Redemption", "Smite", "Wrath"),
    "Zamorak": ("Saradomin", "Zaros", "Armadyl"),
    "Infernal axe": ("Dragon axe", "Crystal axe", "Rune axe"),
    "Fossil Island": ("Karamja", "Zeah", "Ape Atoll"),
    "Pestle and mortar": ("Vial", "Knife", "Herb sack"),
    "Bob Barter": ("Zahur", "Brugsen", "Murky Matt"),
    "Larran's key": ("Brimstone key", "Muddy key", "Crystal key"),
    "Ice Barrage": ("Entangle", "Ice Blitz", "Blood Barrage"),
    "Nature rune": ("Law rune", "Cosmic rune", "Chaos rune"),
    "Berty": ("Betty", "Baba", "Chicken"),
    "Chambers of Xeric": ("Theatre of Blood", "ToB", "Tombs of Amascut"),
    "Tumeken's shadow": ("Sanguinesti staff", "Kodai wand", "Trident"),
    "Pollnivneach": ("Polnivneech", "Pollnivich", "Polinveach"),
    "Prifddinas": ("Prifdinnass", "Priffdinas", "Prifidnass"),
    "Burgh de Rott": ("Berg de Rot", "Burg the Rott", "Burgh der Rod"),
    "The stuff": ("Yeast", "Ale yeast", "Rum"),
    "Keldagrim": ("Dorgesh-Kaan", "Dwarven Mine", "Ice Mountain"),
    "Gertrude": ("Unferth", "Bob", "Hilda"),
    "Karambwan": ("Octopus", "Lobster", "Anglerfish"),
    "Leechfin": ("Anglerfish", "Shark", "Infernal eel"),
    "Volcanic ash": ("Ashes", "Volcanic sulphur", "Compost"),
    "Tangleroot": ("Beaver", "Herbi", "Rocky"),
    "Orange": ("Red", "Brown", "Yellow"),
    "Cooking gauntlets": ("Chaos gauntlets", "Goldsmith gauntlets", "Chef's hat"),
    "Stale baguette": ("Baguette", "Bread", "Rolling pin"),
    "Fairy Godfather": ("Fairy Queen", "Fairy Nuff", "Fat Tony"),
    "Diamond": ("Ruby", "Emerald", "Dragonstone"),
}


# --- answers ------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Question:
    """One stored question, answer included, and what the room as a whole makes of it."""

    id: str
    type: str
    mode: str
    payload: dict[str, Any]
    hardness: float
    """Added to every bot's chance, so that some questions fool most of the room."""
    slow: bool
    """Whether somebody may let the clock run out on it."""

    def rng(self, salt: str) -> random.Random:
        """The same draws for every bot, so that they fall for the same wrong answers."""
        return random.Random(f"{self.id}:{salt}")

    def credit(self, value: Any) -> float | None:
        """What ``value`` would earn, or ``None`` if the server would refuse it."""
        module = TYPES[self.type]
        parsed = module.parse_value(self.payload, value)
        if parsed is None:
            return None
        player = uuid4()
        return module.grade(self.payload, [Submission(player, parsed)])[player]


@cache
def _pack_questions(mode: str) -> list[dict[str, Any]]:
    """The payloads of the pack questions of ``mode``, to borrow wrong answers from."""
    found = []
    for path in sorted((REPO_ROOT / "data" / "packs").glob("*.json")):
        for question in json.loads(path.read_text(encoding="utf-8"))["questions"]:
            if question.get("mode") == mode:
                found.append(question["payload"])
    return found


def _favourite(rng: random.Random, choices: list[Any]) -> Any:
    """One of ``choices``, the first ones far more often than the last."""
    return rng.choices(choices, [1 / (rank + 1) for rank in range(len(choices))])[0]


def _swapped(rng: random.Random, order: list[int], swaps: int) -> list[int]:
    order = list(order)
    for _ in range(swaps):
        a, b = rng.sample(range(len(order)), 2)
        order[a], order[b] = order[b], order[a]
    return order


def _option(q: Question, right: bool, rng: random.Random, removed: set[int]) -> int:
    count = len(q.payload["options"])
    good = [index for index in range(count) if q.credit(index) == 1.0]
    if right:
        return good[0]
    wrong = [index for index in range(count) if index not in good and index not in removed]
    return _favourite(rng, sorted(wrong, key=lambda index: q.rng(f"option {index}").random()))


def _entry(q: Question, right: bool, rng: random.Random) -> int:
    """An id of the question's list; a wrong one shares a word with the answer if any does."""
    answer = q.payload["answer_id"]
    if right:
        return answer
    names = vocab.get(q.payload["vocab"])
    assert names is not None
    words = {w for w in vocab.fold(names.name_of(answer) or "").split() if len(w) > 3}
    others = [entry for entry in names.entries if entry.id != answer]
    alike = [e.id for e in others if words & set(vocab.fold(e.name).split())]
    room = q.rng("decoys")
    decoys = room.sample(alike, min(3, len(alike)))
    # Answers to this mode's other questions are things a player of the round has in mind.
    known = {p["answer_id"] for p in _pack_questions(q.mode) if p.get("vocab") == names.name}
    pool = [e.id for e in others if e.id not in decoys and (e.id in known or not known)]
    decoys += room.sample(pool, min(7 - len(decoys), len(pool)))
    return _favourite(rng, decoys)


def _pins(q: Question, right: bool, rng: random.Random) -> list[dict[str, int]]:
    area = q.payload.get("bounds", map_pin.SURFACE)
    reach = map_pin.reveal(q.payload)["reach"]

    def pin(x: float, y: float) -> dict[str, int]:
        return {
            "x": min(max(round(x), area["min_x"]), area["max_x"] - 1),
            "y": min(max(round(y), area["min_y"]), area["max_y"] - 1),
        }

    def around(box: dict[str, Any], spread: float) -> dict[str, int]:
        middle = (box["min_x"] + box["max_x"]) / 2, (box["min_y"] + box["max_y"]) / 2
        size = box["max_x"] - box["min_x"], box["max_y"] - box["min_y"]
        return pin(
            rng.gauss(middle[0], size[0] * spread + 1), rng.gauss(middle[1], size[1] * spread + 1)
        )

    targets = q.payload["targets"]
    if right:
        return [around(target, 0.18) for target in targets]
    elsewhere = [
        target
        for payload in _pack_questions(q.mode)
        for target in payload.get("targets", [])
        if map_pin.pin_credit({"x": target["min_x"], "y": target["min_y"]}, targets[0], reach) == 0
        and area["min_x"] <= target["min_x"] < area["max_x"]
        and area["min_y"] <= target["min_y"] < area["max_y"]
    ]
    places = q.rng("places").sample(elsewhere, min(6, len(elsewhere)))
    pins = []
    for target in targets:
        if places and rng.random() < 0.5:
            pins.append(around(_favourite(rng, places), 0.35))
            continue
        angle, off = rng.uniform(0, math.tau), reach * rng.uniform(0.15, 1.3)
        pins.append(
            pin(
                (target["min_x"] + target["max_x"]) / 2
                + math.cos(angle) * ((target["max_x"] - target["min_x"]) / 2 + off),
                (target["min_y"] + target["max_y"]) / 2
                + math.sin(angle) * ((target["max_y"] - target["min_y"]) / 2 + off),
            )
        )
    return pins


def _point(q: Question, right: bool, rng: random.Random) -> dict[str, float]:
    if not right:
        return {"x": rng.uniform(0.08, 0.92), "y": rng.uniform(0.08, 0.92)}
    grid = q.payload.get("grid")
    if grid is not None:
        cell = rng.choice(q.payload["cells"])
        return {"x": (cell["col"] + 0.5) / grid["cols"], "y": (cell["row"] + 0.5) / grid["rows"]}
    box = q.payload["target"]
    share = rng.uniform(0.25, 0.75), rng.uniform(0.25, 0.75)
    return {
        "x": box["min_x"] + (box["max_x"] - box["min_x"]) * share[0],
        "y": box["min_y"] + (box["max_y"] - box["min_y"]) * share[1],
    }


def _slide(q: Question, right: bool, rng: random.Random) -> int:
    payload = q.payload
    low, high, scale = payload["min"], payload["max"], payload.get("scale", slider.LOG)
    answer = payload["value"] if q.type == "price_is_right" else payload["answer"]
    if right and rng.random() < 0.5:
        return answer
    off = rng.gauss(0, 0.03) if right else rng.choice((-1, 1)) * rng.uniform(0.07, 0.4)
    at = min(max(slider.position(answer, low, high, scale) + off, 0.0), 1.0)
    if scale == slider.LINEAR:
        return round(low + at * (high - low))
    guess = slider.round_sig(round(low * (high / low) ** at), slider.FIGURES)
    return min(max(guess, low), high)


def _number(q: Question, right: bool, rng: random.Random) -> int | float:
    answer, within = q.payload["answer"], q.payload.get("within", 0)
    if right:
        return answer
    if within and rng.random() < 0.5:
        guess = answer + rng.choice((-1, 1)) * within * rng.uniform(0.2, 1.0)
    elif 1990 < answer < 2100:
        guess = answer + rng.choice((-3, -2, -1, 1, 2, 3))
    else:
        guess = answer * rng.choice((0.5, 0.6, 0.75, 0.8, 1.2, 1.25, 1.5, 2))
    if isinstance(answer, float):
        return round(guess, 1)
    # People guess round numbers.
    whole = round(guess)
    step = 10 ** max(0, len(str(abs(whole))) - 2)
    guess = round(whole / step) * step
    return guess if guess != answer else answer + step


def _typed(q: Question, right: bool, rng: random.Random) -> str:
    accepted = q.payload["accepted"]
    if right:
        text = _favourite(rng, accepted)
    elif accepted[0] in WRONG_TEXT and rng.random() < 0.8:
        text = _favourite(rng, list(WRONG_TEXT[accepted[0]]))
    else:
        text = rng.choice(SHRUGS)
    return text.lower() if rng.random() < 0.6 else text


def _ticks(q: Question, right: bool, rng: random.Random) -> list[int]:
    answer = TYPES[q.type].reveal(q.payload)["answer_indices"]
    if right:
        return answer
    others = [index for index in range(len(q.payload["options"])) if index not in answer]
    ticked = set(answer)
    if "picks" in q.payload or rng.random() < 0.4:
        ticked.remove(rng.choice(answer))
        if others:
            ticked.add(rng.choice(others))
    elif others and (len(answer) == 1 or rng.random() < 0.5):
        ticked.add(rng.choice(others))
    else:
        ticked.remove(rng.choice(answer))
    return sorted(ticked)


def _sorted(q: Question, right: bool, rng: random.Random) -> list[int]:
    """An order, or an option per field: the right one with a few things swapped if wrong."""
    answer = TYPES[q.type].reveal(q.payload)["answer"]
    if q.type == "ordering":
        places = TYPES[q.type].places(q.payload)
        return (answer if right else _swapped(rng, answer, rng.randint(1, 3)))[:places]
    if right:
        return answer
    if q.payload.get("bins"):
        placed = list(answer)
        for field_ in rng.sample(range(len(placed)), rng.randint(1, 3)):
            placed[field_] = rng.randrange(len(q.payload["options"]))
        return placed
    return _swapped(rng, answer, rng.randint(1, 2))


def value_for(q: Question, right: bool, rng: random.Random, removed: set[int]) -> Any:
    """A value the server takes: a right one, or a wrong one somebody might really give."""
    for _ in range(40):
        match q.type:
            case "multiple_choice" | "more_less":
                value: Any = _option(q, right, rng, removed)
            case "pick_from_list":
                value = _entry(q, right, rng)
            case "map_pin":
                value = _pins(q, right, rng)
            case "picture_pin":
                value = _point(q, right, rng)
            case "price_is_right" | "number_slider":
                value = _slide(q, right, rng)
            case "closest_number":
                value = _number(q, right, rng)
            case "free_text":
                value = _typed(q, right, rng)
            case "pick_all_that_apply":
                value = _ticks(q, right, rng)
            case "matching" | "ordering":
                value = _sorted(q, right, rng)
            case _:
                raise ValueError(f"no bot knows how to answer {q.type}")
        credit = q.credit(value)
        if credit is None:
            continue
        # Nobody lands on the exact spot of a slider every time, so near counts as right.
        near = 0.75 if q.type in ("price_is_right", "number_slider") else 1.0
        if (credit >= near) is right:
            return value
    raise ValueError(f"no {'right' if right else 'wrong'} answer found")


# --- the room -----------------------------------------------------------------------------


@dataclass
class Crowd:
    """What the bots share: the room, the database and the tally."""

    code: str
    pool: asyncpg.Pool
    emotes: float
    questions: dict[str, Question] = field(default_factory=dict)
    problems: Counter[str] = field(default_factory=Counter)
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    said: str = ""

    async def question(self, question_id: str) -> Question:
        async with self.lock:
            if question_id not in self.questions:
                row = await self.pool.fetchrow(
                    "select type, mode, payload from questions where id = $1", UUID(question_id)
                )
                stored = row["payload"]
                if isinstance(stored, str):
                    stored = json.loads(stored)
                mood = random.Random(f"{question_id}:mood")
                self.questions[question_id] = Question(
                    question_id,
                    row["type"],
                    row["mode"],
                    stored["payload"],
                    hardness=max(-0.3, min(0.2, mood.gauss(0, 0.13))),
                    slow=mood.random() < 0.2,
                )
            return self.questions[question_id]

    def say(self, line: str) -> None:
        """Print ``line`` once, whichever bot hears of it first."""
        if line != self.said:
            self.said = line
            print(line, flush=True)


@dataclass(eq=False)
class Bot:
    """One player: a socket that comes back when it drops, and a reason to tap things."""

    crowd: Crowd
    name: str
    session: str
    address: str
    aim: float
    rng: random.Random = field(default_factory=random.Random)

    id: str = ""
    room: dict[str, Any] = field(default_factory=dict)
    players: list[dict[str, Any]] = field(default_factory=list)
    ws: Any = None
    open: dict[str, Any] | None = None
    seen: set[str] = field(default_factory=set)
    asked: int = 0
    hits: int = 0
    was_right: bool = False
    out: bool = False
    tasks: set[asyncio.Task[None]] = field(default_factory=set)

    def __post_init__(self) -> None:
        # Below 1 is quick. The good players mostly are.
        self.pace = max(0.6, min(1.5, self.rng.gauss(1.25 - 0.4 * self.aim, 0.18)))
        self.chatty = self.rng.choice((0.2, 0.6, 1.0, 2.4))

    @property
    def me(self) -> dict[str, Any]:
        return next((p for p in self.players if p["id"] == self.id), {})

    def spawn(self, coro: Any) -> None:
        task = asyncio.create_task(coro)
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)

    async def send(self, **message: Any) -> None:
        try:
            if self.ws is not None:
                await self.ws.send(json.dumps(message))
        except ConnectionClosed:
            pass  # ``play`` reconnects, and the welcome says where the room is

    # --- the socket -----------------------------------------------------------------------

    async def play(self) -> None:
        self.spawn(self.fidget())
        while not self.out:
            code = None
            try:
                async with websockets.connect(
                    f"ws://{SERVER}/ws/{self.crowd.code}",
                    ping_interval=None,
                    additional_headers={"x-forwarded-for": self.address},
                ) as ws:
                    self.ws = ws
                    await self.send(t="hello", session=self.session)
                    async for raw in ws:
                        self.hear(json.loads(raw))
                    code = ws.close_code
            except (ConnectionClosed, InvalidStatus, OSError, TimeoutError) as exc:
                self.crowd.problems[f"socket: {type(exc).__name__}"] += 1
            finally:
                self.ws = None
            if code in (KICKED, GONE):
                self.out = True
                self.crowd.say(f"{self.name} left: " + ("kicked" if code == KICKED else "no room"))
                break
            await asyncio.sleep(self.rng.uniform(1.5, 4))
        for task in list(self.tasks):
            task.cancel()

    def hear(self, frame: dict[str, Any]) -> None:
        before = self.room.get("status"), self.room.get("phase")
        self.players = frame.get("players", self.players)
        self.room = frame.get("room", self.room)
        match frame["t"]:
            case "welcome":
                self.id = frame["you"]["id"]
                if frame["your_answer"] is not None:
                    self.seen.add(frame["question"]["question_id"])
                if frame["question"] is not None:
                    self.ask(frame["question"])
            case "question_open":
                self.ask(frame["question"])
            case "question_closed":
                self.open = None
                self.room = {**self.room, "phase": "reveal"}
                result = frame["results"].get(self.id)
                self.was_right = bool(result and result["correct"])
                self.react(("cheer", "clap", "laugh") if self.was_right else ("cry", "angry"), 0.06)
            case "game_finished":
                self.room = {**self.room, "status": "finished"}
                self.crowd.say("Game over. Still here for a rematch; Ctrl-C to stop.")
            case "error":
                self.crowd.problems[f"{frame['code']}: {frame['message']}"] += 1
        now = self.room.get("status"), self.room.get("phase")
        if now != before and now[0] == "lobby":
            self.asked = self.hits = 0
            self.spawn(self.settle_in())
        if now != before and now == ("playing", "splash"):
            self.spawn(self.ready_up(self.room["segment"]))

    # --- the lobby, the splash and the reveal ----------------------------------------------

    async def settle_in(self) -> None:
        """Pick a team if the game has them, then tap ready; again whenever either is undone."""
        await asyncio.sleep(self.rng.uniform(2, 9))
        while self.room.get("status") == "lobby":
            teams, me = self.room["settings"].get("teams") or [], self.me
            if teams and me.get("team") not in teams:
                sizes = Counter(p["team"] for p in self.players)
                fewest = min(teams, key=lambda team: (sizes[team], self.rng.random()))
                team = fewest if self.rng.random() < 0.8 else self.rng.choice(teams)
                await self.send(t="set_team", team=team)
            elif me and not me["ready"]:
                await self.send(t="ready", ready=True)
            await asyncio.sleep(self.rng.uniform(2, 7))

    async def ready_up(self, segment: dict[str, Any] | None) -> None:
        await asyncio.sleep(self.rng.uniform(2.5, 14) * self.pace)
        if self.room.get("phase") == "splash" and self.room["segment"] == segment:
            await self.send(t="ready", ready=True)

    async def fidget(self) -> None:
        """Keep the socket alive, and wave at the lobby now and then."""
        while True:
            await asyncio.sleep(self.rng.uniform(20, 30))
            await self.send(t="ping")
            if self.room.get("status") == "lobby":
                self.react(("wave", "cheer", "laugh", "think"), 0.12)

    def react(self, emotes: tuple[str, ...], chance: float) -> None:
        if self.rng.random() < chance * self.chatty * self.crowd.emotes:
            self.spawn(self.emote(self.rng.choice(emotes)))

    async def emote(self, emote: str) -> None:
        phase = self.room.get("phase")
        await asyncio.sleep(self.rng.uniform(0.8, 3.5))
        if self.room.get("phase") == phase:
            await self.send(t="emote", emote=emote)

    # --- a question --------------------------------------------------------------------------

    def ask(self, question: dict[str, Any]) -> None:
        self.open = question
        self.room = {**self.room, "phase": "open"}
        if question["question_id"] in self.seen or not question["you_can_answer"]:
            return
        self.seen.add(question["question_id"])
        self.spawn(self.answer(question))

    async def answer(self, shown: dict[str, Any]) -> None:
        q = await self.crowd.question(shown["question_id"])
        self.crowd.say(f"Question {shown['index'] + 1}/{shown['total']}: {q.mode}, {q.type}")
        # Pulls a bot back towards its aim, so thirty questions are enough to show it.
        behind = self.aim * self.asked - self.hits
        right = self.rng.random() < min(0.97, max(0.04, self.aim + q.hardness + 0.3 * behind))
        self.asked += 1

        opens = datetime.fromisoformat(shown["answerable_at"]).timestamp()
        length = datetime.fromisoformat(shown["ends_at"]).timestamp() - opens
        if q.slow and self.rng.random() < 0.05:
            return
        median = MEDIAN.get(q.type, 0.36)
        if q.payload.get("clues"):
            median = 0.75 - 0.35 * self.aim
        share = median * self.pace * self.rng.lognormvariate(0, 0.35) * (1 if right else 1.15)
        after = min(max(length * share, self.rng.uniform(1.6, 3.2)), length * 0.93)
        await asyncio.sleep(max(0.0, opens + after - time.time()))
        if self.open is None or self.open["question_id"] != q.id:
            return

        if await self.use_item(q, right):
            self.hits += 1
            return
        value = value_for(q, right, self.rng, set(shown.get("removed") or ()))
        self.hits += right
        await self.send(t="answer", question_id=q.id, value=value)
        self.react(("think", "panic", "wave"), 0.02)

    async def use_item(self, q: Question, right: bool) -> bool:
        """Maybe use a found item. True if it was the Book, whose use is the answer."""
        item = (self.me.get("item") or {}).get("id")
        if item == "book_of_knowledge" and not right:
            await self.send(t="use_item", question_id=q.id)
            return True
        doubles = item in ("ring_of_charos", "xp_lamp") and q.type != "more_less" and right
        if (doubles or item == "kebab") and self.rng.random() < 0.5:
            await self.send(t="use_item", question_id=q.id)
            await asyncio.sleep(self.rng.uniform(0.4, 1.0))
        return False


# --- joining ------------------------------------------------------------------------------


def join(code: str, name: str, key: str | None, address: str) -> str | None:
    """The new player's session, or ``None`` if the name is taken."""
    body = {"display_name": name, "returning": False} | ({"key": key} if key else {})
    request = urllib.request.Request(
        f"http://{SERVER}/api/rooms/{code}/join",
        data=json.dumps(body).encode(),
        headers={"content-type": "application/json", "x-forwarded-for": address},
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return json.load(response)["session"]
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode(errors="replace")[:300]
        if "name_taken" in detail:
            return None
        raise SystemExit(f"Could not join {code}: {exc.code} {detail}") from None
    except OSError as exc:
        raise SystemExit(f"No server on {SERVER} ({exc}). Is `make dev` running?") from None


def aims(count: int, rng: random.Random) -> list[float]:
    """Each bot's share of right answers, spread as ``SKILLS`` says."""
    high, low = round(count * SKILLS[0][0]), round(count * SKILLS[2][0])
    counts = (high, count - high - low, low)
    drawn = [
        rng.uniform(least, most)
        for (_, least, most), many in zip(SKILLS, counts, strict=True)
        for _ in range(many)
    ]
    rng.shuffle(drawn)
    return drawn


async def run(args: argparse.Namespace) -> None:
    rng = random.Random()
    code = re.split(r"[/#?]", args.room.split("/r/")[-1])[0].upper()
    saved = Path(tempfile.gettempdir()) / f"jbi-crowd-{code}.json"
    people = json.loads(saved.read_text()) if saved.is_file() else []
    async with asyncpg.create_pool(get_settings().database_url, min_size=1, max_size=2) as pool:
        crowd = Crowd(code, pool, args.emotes)
        playing = [asyncio.create_task(Bot(crowd, **person).play()) for person in people]
        if args.names:
            names = [n.strip() for n in args.names.read_text().splitlines() if n.strip()]
        else:
            names = json.loads((REPO_ROOT / "data" / "player-names.json").read_text())
            rng.shuffle(names)
        spare = iter(names)
        for aim in aims(max(0, args.bots - len(people)), rng):
            session = None
            while session is None:
                name = next(spare, None)
                if name is None:
                    raise SystemExit("Ran out of names.")
                # Each bot its own address, as loadtest.py does, for the per-address limits.
                address = f"198.18.{rng.randrange(256)}.{rng.randrange(1, 255)}"
                session = await asyncio.to_thread(join, code, name, args.key, address)
            person = {"name": name, "session": session, "address": address, "aim": aim}
            people.append(person)
            saved.touch(mode=0o600)
            saved.write_text(json.dumps(people))
            playing.append(asyncio.create_task(Bot(crowd, **person).play()))
            await asyncio.sleep(rng.expovariate(1 / args.join_gap) if args.join_gap else 0)
        print(f"{len(people)} players are in {code}. Start whenever you like.", flush=True)
        try:
            await asyncio.gather(*playing)
        finally:
            for problem, times in crowd.problems.most_common():
                print(f"  {times}x {problem}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("room", help="the room's code or link")
    parser.add_argument("--bots", type=int, default=24)
    parser.add_argument("--key", help="the invite key of an invite-only room")
    parser.add_argument("--names", type=Path, help="a file with a name per line")
    parser.add_argument("--join-gap", type=float, default=1.5, help="mean seconds between joins")
    parser.add_argument("--emotes", type=float, default=1.0, help="0 for none, 2 for twice as many")
    try:
        asyncio.run(run(parser.parse_args()))
    except KeyboardInterrupt:
        print("Stopped.")


if __name__ == "__main__":
    main()

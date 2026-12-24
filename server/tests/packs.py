"""The packs directory the tests play from: the shipped packs, plus a price pack made offline.

Each instance generates its own ``prices.json`` from live prices and git ignores it, so the
tests generate theirs from made-up prices for the real roster: full size, every metric and
direction, and the same on every machine whatever the checkout holds.
"""

import atexit
import json
import pickle
import shutil
import sys
import tempfile
from pathlib import Path
from typing import Any

from app.config import REPO_ROOT
from app.questions.packs import Pack, load_packs

sys.path.insert(0, str(REPO_ROOT / "server" / "scripts"))

import gen_price_questions as gen  # noqa: E402

# 2026-09-18T22:47:24Z, so every pack question is as of one fixed day.
TRADED = 1789771644
# The dearest item costs about 1.6 billion gp however long the roster, so neighbours sit closer
# the more items there are, and each keeps partners in the 1.25x..4x window.
TOP = 1.6e7


def _build() -> Path:
    directory = Path(tempfile.mkdtemp(prefix="jbi-packs-"))
    atexit.register(shutil.rmtree, directory, ignore_errors=True)
    packs = directory / "packs"
    shutil.copytree(
        REPO_ROOT / "data" / "packs", packs, ignore=shutil.ignore_patterns("prices.json")
    )
    roster = gen.load_roster(gen.DEFAULT_ROSTER)
    step = TOP ** (1 / (len(roster) - 1))
    prices = {item["id"]: round(100 * step**k) for k, item in enumerate(roster)}
    mapping = [
        {"id": item["id"], "name": item["name"], "highalch": prices[item["id"]] * 3 // 5}
        for item in roster
    ]
    latest = {
        "data": {
            str(item_id): {"high": price, "highTime": TRADED, "low": price, "lowTime": TRADED}
            for item_id, price in prices.items()
        }
    }
    pack, _ = gen.generate(roster, mapping, latest)
    (packs / "prices.json").write_text(gen.render(pack), encoding="utf-8")
    return packs


PACKS_DIR = _build()
_LOADED = pickle.dumps(load_packs(PACKS_DIR))


def load_packs_once(directory: Path) -> list[Pack]:
    """``load_packs``, with ``PACKS_DIR`` validated once per worker and copied after that.

    Checking every shipped question took most of an app's start, and nearly every test starts
    one. Each caller gets its own copy, so a test can change a question without the next seeing it.
    """
    if Path(directory) == PACKS_DIR:
        return pickle.loads(_LOADED)
    return load_packs(directory)


# Written from the item and NPC lists, one question per entry, so the scripts want them whole.
_FROM_A_LIST = {"pixel_hunt.json", "certer.json", "whos_that_npc.json"}


def _few(questions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Four of ``questions`` in their own order, of each difficulty the pack has."""
    tiers = {q.get("difficulty"): index for index, q in reversed(list(enumerate(questions)))}
    kept = sorted(tiers.values())
    kept += [index for index in range(len(questions)) if index not in kept][: 4 - len(kept)]
    return [questions[index] for index in sorted(kept)]


def small_packs(directory: Path) -> Path:
    """Copy ``PACKS_DIR`` to ``directory`` with four questions a pack, and return it.

    For the scripts that rewrite packs: they check every question of a copy, and four a pack
    show as much as all of them.
    """
    shutil.copytree(PACKS_DIR, directory)
    for path in directory.rglob("*.json"):
        if path.name not in _FROM_A_LIST:
            pack = json.loads(path.read_text(encoding="utf-8"))
            pack["questions"] = _few(pack["questions"])
            path.write_text(json.dumps(pack, ensure_ascii=False, indent=2) + "\n", "utf-8")
    return directory


# The modes the shipped packs hold questions of. A round fed only by player suggestions, such as
# KGP Recon, holds none until the first import, so a test of every round's questions skips it.
SHIPPED_MODES = frozenset(q["mode"] for pack in load_packs_once(PACKS_DIR) for q in pack.questions)

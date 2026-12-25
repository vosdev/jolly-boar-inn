"""What Postgres can store of a string that arrived as JSON.

JSON can spell U+0000 and a lone surrogate such as ``"\\ud800"``, and ``json.loads`` takes
both, but neither ``text`` nor ``jsonb`` will store them. Anything a player or host sends
that lands in a column is held to this before it gets there.
"""

from typing import Any

# The longest list a question may hold is a picture pin's cells (``schema``), and the largest
# question, every field at its longest, is under half this many characters.
MAX_ITEMS = 255
MAX_SIZE = 10_000
# More than anyone fixes in one go, and few enough to send back.
MAX_ERRORS = 20
_KEY_SHOWN = 80

# Where a value sits: its parent's step, and its key or index there.
type _Step = tuple[_Step | None, str | int]


def unstorable(text: str) -> str | None:
    """The first character of ``text`` Postgres refuses, or ``None``."""
    for ch in text:
        if ch == "\x00" or "\ud800" <= ch <= "\udfff":
            return ch
    return None


def oversized(value: Any) -> str | None:
    """Why a JSON value is larger than any question or suggestion, or ``None``.

    Asked before anything else reads content a stranger sent: a schema compares every pair of
    a ``uniqueItems`` list and reports every bad item, however long the list. It stops at the
    first excess, so the answer costs no more than a question of ``MAX_SIZE`` would.
    """
    size = 0
    stack = [value]
    while stack:
        item = stack.pop()
        if isinstance(item, (list, dict)):
            if len(item) > MAX_ITEMS:
                return f"a list or an object of over {MAX_ITEMS} entries"
            size += len(item)
            if isinstance(item, dict):
                size += sum(map(len, item))
                stack.extend(item.values())
            else:
                stack.extend(item)
        elif isinstance(item, str):
            size += len(item)
        if size > MAX_SIZE:
            return f"over {MAX_SIZE} characters"
    return None


def errors(value: Any, path: str = "$") -> list[str]:
    """The strings in a JSON value, keys included, that hold such a character: the first few."""
    found: list[str] = []
    # A stack, not recursion: a value nested deeper than Python's recursion limit is
    # refused here like any other, rather than raising. A step names its parent, and only a
    # string that is refused has its path put together: a path per value would copy a long
    # key for every item under it.
    stack: list[tuple[Any, _Step | None]] = [(value, None)]
    while stack and len(found) < MAX_ERRORS:
        item, step = stack.pop()
        if isinstance(item, str):
            ch = unstorable(item)
            if ch is not None:
                where = path + _path(step)
                found.append(f"{where}: U+{ord(ch):04X} is not a character that can be stored")
        elif isinstance(item, dict):
            for key, child in reversed(item.items()):
                stack.append((child, (step, key)))
                if isinstance(key, str):
                    stack.append((key, step))
        elif isinstance(item, list):
            for index in range(len(item) - 1, -1, -1):
                stack.append((item[index], (step, index)))
    return found


def _path(step: _Step | None) -> str:
    parts: list[str] = []
    while step is not None:
        step, at = step
        parts.append(f"[{at}]" if isinstance(at, int) else f".{at[:_KEY_SHOWN]}")
    return "".join(reversed(parts))

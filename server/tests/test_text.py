"""``questions.text``: which strings Postgres cannot store, found anywhere in a JSON value."""

from typing import Any

from app.questions import schema, text


def test_errors_names_each_unstorable_string_by_its_path_keys_first() -> None:
    value = {"a\x00": ["ok", "bad\ud800"], "b": {"c": "\x00"}}
    assert text.errors(value) == [
        "$: U+0000 is not a character that can be stored",
        "$.a\x00[1]: U+D800 is not a character that can be stored",
        "$.b.c: U+0000 is not a character that can be stored",
    ]


def test_errors_walks_a_value_deeper_than_the_recursion_limit() -> None:
    value: Any = "\x00"
    for _ in range(10_000):
        value = [value]
    assert text.errors(value) == [
        "$" + "[0]" * 10_000 + ": U+0000 is not a character that can be stored"
    ]


def test_errors_stops_at_a_few_and_shortens_a_long_key() -> None:
    """Each path would repeat the key, so a small body could name megabytes of them."""
    found = text.errors({"k" * 10_000: ["\x00"] * 1000})
    assert len(found) == text.MAX_ERRORS
    assert all(len(error) < 300 for error in found)


def test_oversized_names_a_list_an_object_or_a_whole_value_past_what_a_question_holds() -> None:
    assert text.oversized({"a": ["x"] * text.MAX_ITEMS, "b": "y" * 300}) is None
    for value in (
        {"a": {"b": [1] * (text.MAX_ITEMS + 1)}},
        {str(i): 1 for i in range(text.MAX_ITEMS + 1)},
        {"a": "x" * (text.MAX_SIZE + 1)},
        {"x" * (text.MAX_SIZE + 1): 1},
        [["x" * 100] * 100] * 2,
    ):
        assert text.oversized(value) is not None


def test_no_list_the_schema_allows_is_oversized() -> None:
    def longest(node: Any) -> int:
        if isinstance(node, dict):
            own = node.get("maxItems", 0)
            return max([own if isinstance(own, int) else 0, *map(longest, node.values())])
        return max(map(longest, node), default=0) if isinstance(node, list) else 0

    assert longest(schema.load_schema()) <= text.MAX_ITEMS

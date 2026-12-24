"""Know Your Content Creator: a fact about a streamer may link any https page as its proof."""

from app.questions import schema


def test_a_source_url_may_be_any_https_link() -> None:
    question = {
        "type": "multiple_choice",
        "mode": "know_your_content_creator",
        "source": "pack",
        "tags": [],
        "payload": {
            "prompt": "Who reached 99 in every skill first?",
            "options": ["Zezima", "Woox", "Lynx Titan"],
            "answer_index": 0,
        },
    }
    question["id"] = schema.content_id(question)
    clip = question | {"source_url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"}
    assert schema.schema_errors(clip) == []
    plain = question | {"source_url": "http://example.com/clip"}
    assert [e for e in schema.schema_errors(plain) if e.startswith("$.source_url")] != []

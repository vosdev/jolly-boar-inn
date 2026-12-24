"""The stage's source holds no inline style, which the CSP would refuse.

The component tests (``Splash.test.ts``, ``Question.test.ts``, ``Room.test.ts``) cover what
goes on the sheet and what under the line, and the pin.

What a browser confirmed, and a test cannot: each theme's sheet stands off its own floor;
under 448px the screen's edges cut the rolls in half and nothing scrolls sideways, 320px
included; the sheet is at least four prompt lines tall; at 375x812 six gems at 56px and a
two-line prompt fit in 650px.
"""

import re

from tests.client_source import CLIENT_SRC, read

SCROLL = read("components/stage/ClueScroll.svelte")
SHEETS = [read(path) for path in sorted((CLIENT_SRC / "components/stage/sheets").glob("*.svelte"))]
STAGE = read("components/stage/StageView.svelte")


def test_no_style_attribute_or_directive_on_the_stage() -> None:
    """Layer 8 is read from the stylesheet; the CSP forbids inline styles anyway."""
    for source in (SCROLL, STAGE, *SHEETS):
        assert re.search(r"(?<![\w-])style\s*=", source) is None
        assert re.search(r"(?<![\w-])style:", source) is None

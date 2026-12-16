"""``GET /api/config``: the settings the client's pages follow."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def test_gives_the_room_lifetime_in_hours(settings: Settings, dist: Path) -> None:
    app = create_app(settings.model_copy(update={"room_ttl_days": 2}), dist)
    response = TestClient(app).get("/api/config")
    assert response.status_code == 200
    assert response.json() == {"room_ttl_hours": 48, "public_rooms": False}


@pytest.mark.parametrize("enabled", [True, False])
def test_says_whether_rooms_can_be_public(settings: Settings, dist: Path, enabled: bool) -> None:
    app = create_app(settings.model_copy(update={"public_rooms": enabled}), dist)
    assert TestClient(app).get("/api/config").json()["public_rooms"] is enabled

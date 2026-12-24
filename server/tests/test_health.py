import os
import subprocess
import sys
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import APP_VERSION, Settings
from app.main import create_app

# Only an image built by the Makefile knows its commit.
NO_BUILD = {"build_date": None, "build_commit": None}


class FakeLock:
    def is_closed(self) -> bool:
        return False

    async def close(self) -> None:
        pass


class FakePool:
    async def fetchval(self, query: str) -> int:
        assert query == "SELECT 1"
        return 1

    async def close(self) -> None:
        pass


def test_health_reports_db_down(settings: Settings, dist: Path) -> None:
    with TestClient(create_app(settings, dist)) as client:
        response = client.get("/api/health")
    assert response.status_code == 503
    assert response.json() == {"ok": False, "db": False, "version": APP_VERSION, **NO_BUILD}


def test_health_ok_with_db(settings: Settings, dist: Path) -> None:
    app = create_app(settings, dist)
    with TestClient(app) as client:
        app.state.pool = FakePool()
        app.state.instance_lock = FakeLock()
        response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"ok": True, "db": True, "version": APP_VERSION, **NO_BUILD}


def test_the_build_comes_from_the_image() -> None:
    # Read once at import, so it takes a fresh process.
    code = (
        "from app import config, metrics;"
        "print(config.BUILD_DATE, config.BUILD_COMMIT,"
        " metrics.REGISTRY.get_sample_value('jbi_build_timestamp_seconds'))"
    )
    env = {**os.environ, "BUILD_COMMIT": "a1b2c3d", "BUILD_TIMESTAMP": "1798156740"}
    result = subprocess.run(
        [sys.executable, "-c", code], env=env, check=True, capture_output=True, text=True
    )
    assert result.stdout.split() == ["2026-12-24", "a1b2c3d", "1798156740.0"]

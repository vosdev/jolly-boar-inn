"""``make upgrade``: a production checkout moves to the tip of stable, never to main."""

import re
import shutil
import subprocess
from pathlib import Path

import pytest

from app.config import REPO_ROOT


def git(repo: Path, *args: str) -> str:
    """Run git in ``repo`` as a test identity and return its output."""
    identity = ["-c", "user.name=test", "-c", "user.email=test@example.com"]
    unsigned = ["-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false"]
    command = ["git", "-C", str(repo), *identity, *unsigned, *args]
    return subprocess.run(command, check=True, capture_output=True, text=True).stdout.strip()


def upgrade(repo: Path) -> subprocess.CompletedProcess[str]:
    """Run ``make upgrade`` in ``repo``."""
    return subprocess.run(["make", "-C", str(repo), "upgrade"], capture_output=True, text=True)


def commit(repo: Path, content: str) -> None:
    """Commit ``content`` as the repo's VERSION."""
    (repo / "VERSION").write_text(content, encoding="utf-8")
    git(repo, "add", ".")
    git(repo, "commit", "-m", content)


@pytest.fixture
def origin(tmp_path: Path) -> Path:
    repo = tmp_path / "origin"
    repo.mkdir()
    git(repo, "init", "-b", "main")
    shutil.copy(REPO_ROOT / "Makefile", repo)
    commit(repo, "1.9.0")
    git(repo, "tag", "v1.9.0")
    git(repo, "branch", "stable")
    return repo


@pytest.fixture
def checkout(origin: Path, tmp_path: Path) -> Path:
    git(tmp_path, "clone", str(origin), "production")
    return tmp_path / "production"


def release(origin: Path, version: str) -> None:
    """Release ``version`` from main and move stable up to it."""
    commit(origin, version)
    git(origin, "tag", f"v{version}")
    git(origin, "branch", "--force", "stable")


def test_upgrade_takes_stable_when_main_is_ahead(origin: Path, checkout: Path) -> None:
    release(origin, "1.10.0")
    commit(origin, "unreleased")

    result = upgrade(checkout)

    assert result.returncode == 0, result.stderr
    assert re.search(r"1\.9\.0 \(.+\) -> 1\.10\.0 \(\d{4}-\d\d-\d\d, \w{7}\)", result.stdout)
    assert git(checkout, "rev-parse", "HEAD") == git(origin, "rev-parse", "stable")


def test_upgrade_takes_updates_that_keep_the_version(origin: Path, checkout: Path) -> None:
    git(origin, "switch", "stable")
    git(origin, "commit", "--allow-empty", "-m", "Bump a dependency")

    assert upgrade(checkout).returncode == 0
    assert git(checkout, "rev-parse", "HEAD") == git(origin, "rev-parse", "stable")
    assert (checkout / "VERSION").read_text(encoding="utf-8") == "1.9.0"


def test_upgrade_works_in_a_clone_of_one_branch(origin: Path, tmp_path: Path) -> None:
    git(tmp_path, "clone", "--single-branch", str(origin), "single")
    release(origin, "1.10.0")

    result = upgrade(tmp_path / "single")

    assert result.returncode == 0, result.stderr
    assert git(tmp_path / "single", "describe", "--tags") == "v1.10.0"


def test_the_image_is_built_with_the_date_of_the_commit(checkout: Path) -> None:
    built = subprocess.run(
        ["make", "-C", str(checkout), "-n", "build"], check=True, capture_output=True, text=True
    ).stdout
    assert f"BUILD_COMMIT={git(checkout, 'rev-parse', '--short=7', 'HEAD')}" in built
    assert f"BUILD_TIMESTAMP={git(checkout, 'log', '-1', '--format=%ct')}" in built


def test_upgrade_stops_on_changes_to_tracked_files(origin: Path, checkout: Path) -> None:
    release(origin, "1.10.0")
    (checkout / "VERSION").write_text("mine", encoding="utf-8")

    result = upgrade(checkout)

    assert result.returncode != 0
    assert "Commit or undo your changes" in result.stdout
    assert "VERSION" in result.stdout
    assert git(checkout, "describe", "--tags") == "v1.9.0"
    assert (checkout / "VERSION").read_text(encoding="utf-8") == "mine"


def test_upgrade_keeps_untracked_files(checkout: Path) -> None:
    (checkout / ".env").write_text("SECRET=1", encoding="utf-8")

    assert upgrade(checkout).returncode == 0
    assert (checkout / ".env").exists()

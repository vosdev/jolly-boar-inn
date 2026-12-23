"""The ``stable`` branch gets the updates and releases ``main`` gets."""

import subprocess
from pathlib import Path
from typing import Any

import pytest
import yaml

from app.config import REPO_ROOT

GITHUB = REPO_ROOT / ".github"


def _load(path: str) -> Any:
    return yaml.safe_load((GITHUB / path).read_text(encoding="utf-8"))


def test_dependabot_updates_stable_as_it_does_main() -> None:
    config = _load("dependabot.yml")
    # Dependabot rejects the whole file when an entry of a group names the branch itself.
    assert not [e for e in config["updates"] if "target-branch" in e]
    groups = config["multi-ecosystem-groups"]
    assert {name: g.get("target-branch") for name, g in groups.items()} == {
        "twice-weekly": None,
        "stable-weekly": "stable",
    }
    entries: dict[str, list[Any]] = {name: [] for name in groups}
    for entry in config["updates"]:
        entries[entry.pop("multi-ecosystem-group")].append(entry)
    assert entries["stable-weekly"] == entries["twice-weekly"]


def _git(cwd: Path, *args: str) -> None:
    identity = ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"]
    subprocess.run(["git", *identity, *args], cwd=cwd, check=True, capture_output=True)


def _commit(repo: Path, version: str) -> None:
    (repo / "VERSION").write_text(f"{version}\n", encoding="utf-8")
    _git(repo, "add", "VERSION")
    _git(repo, "commit", "--allow-empty", "-m", version)


def _release(tmp_path: Path, branch: str) -> subprocess.CompletedProcess[str]:
    """Run the release job's script in a clone of ``origin``, with a ``gh`` that only echoes."""
    clone = tmp_path / "clone"
    _git(tmp_path, "clone", "--branch", branch, str(tmp_path / "origin"), str(clone))
    gh = tmp_path / "bin" / "gh"
    gh.parent.mkdir()
    gh.write_text('#!/bin/sh\necho "gh $*"\n', encoding="utf-8")
    gh.chmod(0o755)
    env = {
        "PATH": f"{gh.parent}:/usr/local/bin:/usr/bin:/bin",
        "GITHUB_REF": f"refs/heads/{branch}",
        "GITHUB_SHA": "HEAD",
    }
    script = _load("workflows/ci.yml")["jobs"]["release"]["steps"][-1]["run"]
    return subprocess.run(
        ["bash", "-e", "-c", script], cwd=clone, env=env, capture_output=True, text=True
    )


@pytest.fixture
def origin(tmp_path: Path) -> Path:
    """1.1.0 released from main, then 1.1.1 committed on stable."""
    repo = tmp_path / "origin"
    repo.mkdir()
    _git(repo, "init", "-b", "main")
    _commit(repo, "1.1.0")
    _git(repo, "tag", "v1.1.0")
    _git(repo, "switch", "-c", "stable")
    _commit(repo, "1.1.1")
    return repo


def test_a_version_bump_on_stable_is_released(origin: Path, tmp_path: Path) -> None:
    result = _release(tmp_path, "stable")
    assert result.returncode == 0, result.stdout + result.stderr
    assert "gh release create v1.1.1" in result.stdout


def test_main_cannot_release_without_the_commits_of_stable(origin: Path, tmp_path: Path) -> None:
    _git(origin, "tag", "v1.1.1")
    _git(origin, "switch", "main")
    _commit(origin, "1.2.0")
    result = _release(tmp_path, "main")
    assert result.returncode == 1
    assert "merge stable into main" in result.stdout


def test_main_releases_once_stable_is_merged(origin: Path, tmp_path: Path) -> None:
    _git(origin, "tag", "v1.1.1")
    _git(origin, "switch", "main")
    _git(origin, "merge", "--no-ff", "stable", "-m", "merge stable")
    _commit(origin, "1.2.0")
    result = _release(tmp_path, "main")
    assert result.returncode == 0, result.stdout + result.stderr
    assert "gh release create v1.2.0" in result.stdout


def test_ci_runs_and_releases_on_stable() -> None:
    # YAML 1.1 reads the key `on` as true.
    workflow = _load("workflows/ci.yml")
    assert workflow[True]["push"]["branches"] == ["main", "stable"]
    assert "refs/heads/stable" in workflow["jobs"]["release"]["if"]

"""mypy holds ``RoomManager``'s mixins to what ``RoomHost`` declares, in ``make lint`` and CI."""

from pathlib import Path

from mypy import api

from app.config import REPO_ROOT

SERVER = REPO_ROOT / "server"

PROBE = """\
from app.rooms.joins import Joins
from app.rooms.models import Room


class Probe(Joins):
    def known(self, room: Room) -> None:
        self._broadcast(self._room_updated(room))

    def unknown(self, room: Room) -> None:
        self._broadcast_everything(room)
"""


def test_a_mixin_calling_a_helper_room_manager_lacks_fails(tmp_path: Path) -> None:
    probe = tmp_path / "probe.py"
    probe.write_text(PROBE, encoding="utf-8")
    out, _, status = api.run(
        [
            "--config-file",
            str(SERVER / "pyproject.toml"),
            "--cache-dir",
            str(tmp_path / "cache"),
            str(probe),
        ]
    )
    errors = [line for line in out.splitlines() if ": error:" in line]
    assert status == 1
    assert len(errors) == 1
    assert 'probe.py:10: error: "Probe" has no attribute "_broadcast_everything"' in errors[0]

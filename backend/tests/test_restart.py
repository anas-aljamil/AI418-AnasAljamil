"""The restart watcher (app/core/restart.py): a new deploy token stops the API once."""

import threading

from app.core import restart


def test_watch_reports_its_token_and_calls_once_on_change(tmp_path):
    marker = tmp_path / ".deployed"
    marker.write_text("deploy-1", encoding="utf-8")
    changed = threading.Event()

    thread = restart.watch(marker, every=0.02, on_change=changed.set)

    assert (tmp_path / ".deployed-running").read_text(encoding="utf-8") == "deploy-1"
    assert not changed.wait(0.1)  # the same token: nothing happens
    marker.write_text("deploy-2", encoding="utf-8")
    assert changed.wait(2)
    thread.join(2)
    assert not thread.is_alive()  # it stops after one change


def test_watch_without_a_marker_yet(tmp_path):
    marker = tmp_path / ".deployed"
    changed = threading.Event()
    restart.watch(marker, every=0.02, on_change=changed.set)
    assert (tmp_path / ".deployed-running").read_text(encoding="utf-8") == ""
    marker.write_text("deploy-1", encoding="utf-8")
    assert changed.wait(2)

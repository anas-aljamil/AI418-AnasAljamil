"""Restart the API after a deploy on a host where the deploy cannot reach the process.

On alwaysdata the site runs on a web server and SSH logs into another machine, so the deploy
cannot stop the running API (2026-12-09: its `pkill` found nothing, and the site kept the code
it started with). The two machines share the home folder, so the deploy writes a new token into
RESTART_FILE; this watcher sees the change and stops the API cleanly (SIGTERM, as uvicorn
expects), and alwaysdata starts it again with the new code on the next request, as it does
after an idle stop. On start the API copies the token it found into RESTART_FILE + "-running",
which the deploy waits for, so "live" means the new code answers.

Off unless RESTART_FILE is set (only the alwaysdata .env sets it).
"""

import contextlib
import os
import signal
import threading
import time
from collections.abc import Callable
from pathlib import Path


def read(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8").strip()
    except OSError:
        return ""


def stop_this_process() -> None:
    os.kill(os.getpid(), signal.SIGTERM)


def watch(
    path: Path, every: float = 10.0, on_change: Callable[[], None] = stop_this_process
) -> threading.Thread:
    """Report the token this process started with, then call on_change once it changes."""
    started_with = read(path)
    # Only the deploy reads it; the API works without it.
    with contextlib.suppress(OSError):
        path.with_name(path.name + "-running").write_text(started_with, encoding="utf-8")

    def loop() -> None:
        while True:
            time.sleep(every)
            if read(path) != started_with:
                on_change()
                return

    thread = threading.Thread(target=loop, name="restart-file", daemon=True)
    thread.start()
    return thread

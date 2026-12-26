# Copyright (C) 2026 Vladimir Gusev <virvladbox@gmail.com>
# SPDX-License-Identifier: GPL-3.0-or-later

import json
import os
import sys
from pathlib import Path
from tempfile import NamedTemporaryFile


def state_path():
    root = Path(os.environ.get("XDG_STATE_HOME", ""))
    if not root.is_absolute():
        root = Path.home() / ".local" / "state"
    return root / "pigemon" / "state.json"


def load_mode():
    try:
        state = json.loads(state_path().read_text(encoding="utf-8"))
    except FileNotFoundError:
        return "normal"
    except (OSError, ValueError, RecursionError) as error:
        print(f"PigeMon: cannot read window state: {error}", file=sys.stderr)
        return "normal"

    if isinstance(state, dict) and state.get("window_mode") == "compact":
        return "compact"
    return "normal"


def save_mode(mode):
    path = state_path()
    temp = None
    try:
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent,
                                prefix=".state-", delete=False) as stream:
            temp = Path(stream.name)
            json.dump({"window_mode": mode}, stream, indent=4)
            stream.write("\n")
        temp.replace(path)
    except OSError as error:
        print(f"PigeMon: cannot save window state: {error}", file=sys.stderr)
        if temp is not None:
            try:
                temp.unlink()
            except OSError:
                pass

#!/usr/bin/env bash
# Copyright (C) 2026 Vladimir Gusev <virvladbox@gmail.com>
# SPDX-License-Identifier: GPL-3.0-or-later

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/pigemon"
DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}"
APP_DIR="$DATA_DIR/pigemon"
EXTENSION_DIR="$DATA_DIR/gnome-shell/extensions/pigemon@local"
APPLICATIONS_DIR="$DATA_DIR/applications"

install_standalone=false
install_panel=false

usage() {
    echo "Usage: $0 [--standalone|--panel|--all|--help]"
    echo
    echo "  --standalone  Install standalone GTK application"
    echo "  --panel       Install GNOME panel extension"
    echo "  --all         Install both components"
    echo "  --help        Show this help"
    echo
    echo "Run without arguments for interactive selection."
}

if (( $# > 1 )); then
    usage >&2
    exit 1
fi

case "${1:-}" in
    --standalone)
        install_standalone=true
        ;;
    --panel)
        install_panel=true
        ;;
    --all)
        install_standalone=true
        install_panel=true
        ;;
    --help)
        usage
        exit 0
        ;;
    "")
        if [[ ! -t 0 ]]; then
            usage >&2
            exit 1
        fi

        echo "PigeMon Installer"
        echo
        echo "Select components to install:"
        echo
        echo "  1) Standalone GTK application (default)"
        echo "  2) GNOME panel extension (requires Dash to Panel)"
        echo "  3) All components"
        echo
        echo "  0) Cancel"
        echo

        while true; do
            if ! read -r -p "Your choice [1]: " choice; then
                echo
                echo "Installation cancelled."
                exit 0
            fi

            case "${choice:-1}" in
                1)
                    install_standalone=true
                    break
                    ;;
                2)
                    install_panel=true
                    break
                    ;;
                3)
                    install_standalone=true
                    install_panel=true
                    break
                    ;;
                0)
                    echo "Installation cancelled."
                    exit 0
                    ;;
                *)
                    echo "Invalid choice. Please try again."
                    ;;
            esac
        done
        ;;
    *)
        echo "Unknown option: $1" >&2
        usage >&2
        exit 1
        ;;
esac

# Check selected component dependencies
if "$install_standalone"; then
    if ! /usr/bin/python3 -c \
        'import gi; gi.require_version("Gtk", "3.0"); from gi.repository import Gtk' \
        >/dev/null 2>&1; then
        echo "Error: Python 3, PyGObject and GTK 3 are required." >&2
        exit 1
    fi
fi

if "$install_panel"; then
    if ! command -v gnome-shell >/dev/null 2>&1; then
        echo "Warning: GNOME Shell was not detected." >&2
    fi

    if ! command -v gjs >/dev/null 2>&1; then
        echo "Warning: GJS was not detected." >&2
    fi
fi

# Preserve existing user configuration
mkdir -p "$CONFIG_DIR"

if [[ ! -e "$CONFIG_DIR/config.json" &&
      ! -L "$CONFIG_DIR/config.json" ]]; then
    cp "$PROJECT_DIR/defaults.json" "$CONFIG_DIR/config.json"
fi

# Install standalone application
if "$install_standalone"; then
    mkdir -p "$APP_DIR" "$APPLICATIONS_DIR"

    cp "$PROJECT_DIR"/{gui.py,sensors.py,health.py,config.py,window_state.py,defaults.json} "$APP_DIR/"

    # Install application icons
    for size in 16 24 32 48 64 128 256; do
        ICON_DIR="$DATA_DIR/icons/hicolor/${size}x${size}/apps"
        mkdir -p "$ICON_DIR"
        cp "$PROJECT_DIR/assets/icons/${size}x${size}/pigemon.png" \
            "$ICON_DIR/org.pigemon.monitor.png"
    done

    # Install desktop launcher
    /usr/bin/python3 - "$PROJECT_DIR" "$APP_DIR" "$APPLICATIONS_DIR" <<'PY'
import sys
from pathlib import Path

project_dir, app_dir, applications_dir = map(Path, sys.argv[1:])

path = str(app_dir)

# Escape special characters in a quoted Exec argument.
path = path.replace("\\", "\\\\")
for char in ('"', '`', '$'):
    path = path.replace(char, "\\" + char)

# Escape percent signs and desktop-entry string characters.
path = path.replace("%", "%%")
path = path.replace("\\", "\\\\")
path = path.replace("\n", "\\n")
path = path.replace("\r", "\\r")
path = path.replace("\t", "\\t")

template = project_dir / "org.pigemon.monitor.desktop"
destination = applications_dir / template.name

content = template.read_text(encoding="utf-8")
destination.write_text(
    content.replace("@APP_DIR@", path),
    encoding="utf-8",
)
PY

    echo "Standalone application installed: $APP_DIR"
fi

# Install GNOME Shell extension
if "$install_panel"; then
    mkdir -p "$EXTENSION_DIR"

    cp "$PROJECT_DIR"/panel/{metadata.json,extension.js,stylesheet.css,sensors.js,health.js,config.js} "$EXTENSION_DIR/"
    cp "$PROJECT_DIR/defaults.json" "$EXTENSION_DIR/"

    if "$install_standalone"; then
        echo
    fi

    echo "GNOME panel extension installed: $EXTENSION_DIR"
    echo "The panel extension requires GNOME Shell and Dash to Panel"
    echo "Enable it using: gnome-extensions enable pigemon@local"
fi

echo
echo "Configuration: $CONFIG_DIR"

if "$install_panel"; then
    echo
    echo "Log out and log in again to load the updated extension"
fi

echo
echo "PigeMon installed successfully"

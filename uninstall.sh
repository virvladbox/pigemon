#!/usr/bin/env bash
# Copyright (C) 2026 Vladimir Gusev <virvladbox@gmail.com>
# SPDX-License-Identifier: GPL-3.0-or-later

set -euo pipefail

CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/pigemon"
STATE_ROOT="${XDG_STATE_HOME:-}"
[[ "$STATE_ROOT" == /* ]] || STATE_ROOT="$HOME/.local/state"
STATE_DIR="$STATE_ROOT/pigemon"
DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}"
APP_DIR="$DATA_DIR/pigemon"
EXTENSION_DIR="$DATA_DIR/gnome-shell/extensions/pigemon@local"
APPLICATIONS_DIR="$DATA_DIR/applications"

remove_standalone=false
remove_panel=false
remove_config=false
interactive=false

usage() {
    echo "Usage: $0 [--standalone|--panel|--all|--purge|--help]"
    echo
    echo "  --standalone  Uninstall standalone GTK application"
    echo "  --panel       Uninstall GNOME panel extension"
    echo "  --all         Uninstall all components, preserving settings"
    echo "  --purge       Uninstall all components and user settings"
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
        remove_standalone=true
        ;;
    --panel)
        remove_panel=true
        ;;
    --all)
        remove_standalone=true
        remove_panel=true
        ;;
    --purge)
        remove_standalone=true
        remove_panel=true
        remove_config=true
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

        interactive=true

        echo "PigeMon Uninstaller"
        echo
        echo "Select components to uninstall:"
        echo
        echo "  1) Standalone GTK application"
        echo "  2) GNOME panel extension (requires Dash to Panel)"
        echo "  3) All components (default)"
        echo
        echo "  0) Cancel"
        echo

        while true; do
            if ! read -r -p "Your choice [3]: " choice; then
                echo
                echo "Uninstallation cancelled."
                exit 0
            fi

            case "${choice:-3}" in
                1)
                    remove_standalone=true
                    break
                    ;;
                2)
                    remove_panel=true
                    break
                    ;;
                3)
                    remove_standalone=true
                    remove_panel=true
                    break
                    ;;
                0)
                    echo "Uninstallation cancelled."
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

# Offer configuration removal if no component will remain
if "$interactive"; then
    if { "$remove_standalone" || [[ ! -e "$APP_DIR" && ! -L "$APP_DIR" ]]; } &&
       { "$remove_panel" || [[ ! -e "$EXTENSION_DIR" && ! -L "$EXTENSION_DIR" ]]; } &&
       [[ -e "$CONFIG_DIR" || -L "$CONFIG_DIR" || -e "$STATE_DIR/state.json" ]]; then

        echo
        echo "User configuration: $CONFIG_DIR/config.json"
        echo "Window state: $STATE_DIR/state.json"

        while true; do
            if ! read -r -p "Remove user configuration and window state as well? [y/N]: " choice; then
                echo
                echo "Uninstallation cancelled."
                exit 0
            fi

            case "${choice,,}" in
                y|yes)
                    remove_config=true
                    break
                    ;;
                ""|n|no)
                    break
                    ;;
                *)
                    echo "Please answer yes or no."
                    ;;
            esac
        done
    fi
fi

# Disable and remove GNOME Shell extension
if "$remove_panel"; then
    if [[ -d "$EXTENSION_DIR" ]] &&
       command -v gnome-extensions >/dev/null 2>&1; then

        if gnome-extensions list --enabled 2>/dev/null |
           grep -Fxq 'pigemon@local'; then

            gnome-extensions disable pigemon@local
        fi
    fi

    rm -rf -- "$EXTENSION_DIR"

    echo "GNOME panel extension removed"
fi

# Remove standalone application
if "$remove_standalone"; then
    rm -rf -- "$APP_DIR"

    rm -f -- "$APPLICATIONS_DIR/org.pigemon.monitor.desktop"

    for size in 16 24 32 48 64 128 256; do
        rm -f -- "$DATA_DIR/icons/hicolor/${size}x${size}/apps/org.pigemon.monitor.png"
    done

    if "$remove_panel"; then
        echo
    fi

    echo "Standalone application removed"
fi

# Remove or preserve user configuration
if "$remove_config"; then
    for dir in "$CONFIG_DIR" "$STATE_DIR"; do
        if [[ -L "$dir" ]]; then
            echo "Refusing to purge through a symbolic link: $dir" >&2
            exit 1
        fi
    done
    rm -f -- "$CONFIG_DIR/config.json" "$STATE_DIR/state.json"
    rmdir -- "$CONFIG_DIR" "$STATE_DIR" 2>/dev/null || true
    echo
    echo "User configuration and window state removed"
elif [[ -e "$CONFIG_DIR" || -L "$CONFIG_DIR" ]]; then
    echo
    echo "User configuration preserved: $CONFIG_DIR"
fi

if "$remove_standalone"; then
    echo
    echo "Close the standalone application if it is still running"
fi

echo
echo "PigeMon uninstalled successfully"

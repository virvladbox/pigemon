# Copyright (C) 2026 Vladimir Gusev <virvladbox@gmail.com>
# SPDX-License-Identifier: GPL-3.0-or-later

import json
import math
import os
import re
import sys

from pathlib import Path


CONFIG_DIR = Path(
    os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config"
) / "pigemon"

CONFIG_PATH = CONFIG_DIR / "config.json"
DEFAULTS_PATH = Path(__file__).resolve().parent / "defaults.json"

CATEGORIES = ("CPU", "ACPI", "PCH", "NVMe", "WiFi")
STATES = ("normal", "warning", "high", "critical", "unavailable")


APPEARANCE_RULES = {
    "standalone": {
        "sensor_name_font_size": [
            8,
            48,
            1
        ],
        "sensor_name_color": "color",
        "sensor_value_font_size": [
            8,
            48,
            1
        ],
        "sensor_value_font_weight": [
            100,
            900,
            100
        ],
        "title_font_size": [
            8,
            48,
            1
        ],
        "title_font_weight": [
            100,
            900,
            100
        ],
        "title_color": "color",
        "background_color": "color",
        "border_radius": [
            0,
            64,
            1
        ],
        "padding_vertical": [
            0,
            64,
            1
        ],
        "padding_horizontal": [
            0,
            128,
            1
        ],
        "row_spacing": [
            0,
            64,
            1
        ],
        "column_spacing": [
            0,
            64,
            1
        ]
    },
    "panel": {
        "right_column_expansion_percent": [0, 100, 1],
        "sensor_name_font_size": [
            8,
            48,
            1
        ],
        "sensor_name_color": "color",
        "sensor_value_font_size": [
            8,
            48,
            1
        ],
        "sensor_value_font_weight": [
            100,
            900,
            100
        ],
        "padding_vertical": [
            0,
            64,
            1
        ],
        "padding_horizontal": [
            0,
            128,
            1
        ],
        "row_spacing": [
            0,
            64,
            1
        ],
        "column_spacing": [
            0,
            64,
            1
        ]
    }
}


def valid_interval(value):
    return (
        type(value) in (int, float)
        and 1 <= value <= 3600
        and value == int(value)
    )


def valid_number(value):
    if type(value) not in (int, float):
        return False

    try:
        return math.isfinite(value)
    except OverflowError:
        return False


def valid_limits(value):
    return (
        isinstance(value, list)
        and len(value) == 3
        and all(valid_number(item) for item in value)
        and value[0] < value[1] < value[2]
    )


def valid_color(value):
    return (
        isinstance(value, str)
        and re.fullmatch(r"#[0-9a-fA-F]{6}", value) is not None
    )


def valid_appearance_value(value, rule):
    if rule == "color":
        return valid_color(value)

    minimum, maximum, step = rule

    return (
        valid_number(value)
        and minimum <= value <= maximum
        and value == int(value)
        and (value - minimum) % step == 0
    )


def read_json(path):
    def reject_constant(value):
        raise ValueError(f"Invalid JSON constant: {value}")

    with path.open(encoding="utf-8") as file:
        return json.load(file, parse_constant=reject_constant)


def validate_config(source, defaults):
    """Validate settings and restore invalid values from defaults."""

    warnings = []
    result = {}

    def select(mapping, key, fallback, validator, name):
        if key not in mapping:
            return fallback

        value = mapping[key]

        if validator(value):
            return value

        warnings.append(name)
        return fallback

    if not isinstance(source, dict):
        return defaults, ["config.json: expected an object"]

    result["update_interval"] = int(select(
        source,
        "update_interval",
        defaults["update_interval"],
        valid_interval,
        "update_interval",
    ))

    sections = (
        ("temperature_limits", CATEGORIES, valid_limits),
        ("state_colors", STATES, valid_color),
    )

    for section, keys, validator in sections:
        values = source.get(section, {})

        if not isinstance(values, dict):
            warnings.append(section)
            values = {}

        result[section] = {}

        for key in keys:
            result[section][key] = select(
                values,
                key,
                defaults[section][key],
                validator,
                f"{section}.{key}",
            )

    appearance = source.get("appearance", {})

    if not isinstance(appearance, dict):
        warnings.append("appearance")
        appearance = {}

    result["appearance"] = {}

    for mode, rules in APPEARANCE_RULES.items():
        values = appearance.get(mode, {})

        if not isinstance(values, dict):
            warnings.append(f"appearance.{mode}")
            values = {}

        result["appearance"][mode] = {}

        for key, rule in rules.items():
            value = select(
                values,
                key,
                defaults["appearance"][mode][key],
                lambda item: valid_appearance_value(item, rule),
                f"appearance.{mode}.{key}",
            )

            result["appearance"][mode][key] = (
                value if rule == "color" else int(value)
            )

    return result, warnings


def load_defaults():
    """Load and strictly validate the bundled reference configuration."""

    try:
        defaults = read_json(DEFAULTS_PATH)

        if not isinstance(defaults, dict):
            raise ValueError("Expected an object")

        if not valid_interval(defaults["update_interval"]):
            raise ValueError("Invalid update_interval")

        for category in CATEGORIES:
            if not valid_limits(defaults["temperature_limits"][category]):
                raise ValueError(f"Invalid temperature_limits.{category}")

        for state in STATES:
            if not valid_color(defaults["state_colors"][state]):
                raise ValueError(f"Invalid state_colors.{state}")

        for mode, rules in APPEARANCE_RULES.items():
            values = defaults["appearance"][mode]

            if not isinstance(values, dict):
                raise ValueError(f"Invalid appearance.{mode}")

            for key, rule in rules.items():
                if not valid_appearance_value(values[key], rule):
                    raise ValueError(f"Invalid appearance.{mode}.{key}")

                if rule != "color":
                    values[key] = int(values[key])

        return defaults

    except (OSError, ValueError, KeyError, TypeError) as error:
        raise RuntimeError(
            "Invalid PigeMon defaults.json. Please reinstall PigeMon."
        ) from error


def load_config():
    """Load effective configuration and collect warnings."""

    defaults = load_defaults()

    try:
        source = read_json(CONFIG_PATH)
    except FileNotFoundError:
        return defaults, []
    except (OSError, ValueError) as error:
        return defaults, [f"config.json: {error}"]

    return validate_config(source, defaults)


CONFIG, CONFIG_WARNINGS = load_config()

for warning in CONFIG_WARNINGS:
    print(
        f"PigeMon: Invalid configuration: {warning}",
        file=sys.stderr,
    )

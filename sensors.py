# Copyright (C) 2026 Vladimir Gusev <virvladbox@gmail.com>
# SPDX-License-Identifier: GPL-3.0-or-later

import re
import time
from pathlib import Path


HWMON_PATH = Path("/sys/class/hwmon")
REDISCOVERY_INTERVAL = 60
_last_discovery = None

SENSOR_NAMES = ("CPU", "ACPI", "PCH", "NVMe", "WiFi")


def get_category(driver):
    """Map a hardware monitoring driver to a sensor category."""

    if driver in ("coretemp", "k10temp"):
        return "CPU"

    if driver == "acpitz":
        return "ACPI"

    if driver.startswith("pch_"):
        return "PCH"

    if driver == "nvme":
        return "NVMe"

    if driver.startswith("iwlwifi_"):
        return "WiFi"

    return None


def is_primary_sensor(driver, name, channel, available_names):
    """Determine whether a sensor contributes to category aggregation."""

    if driver == "coretemp":
        return bool(re.fullmatch(r"Package id \d+", name))

    if driver == "k10temp":
        if "Tdie" in available_names:
            return name == "Tdie"

        return name == "Tctl"

    if driver == "nvme":
        return name == "Composite"

    return channel == "temp1"


def discover_sensors():
    """Discover temperature sensors and their metadata."""

    global _last_discovery
    _last_discovery = time.monotonic()

    sensors = {category: [] for category in SENSOR_NAMES}

    for hwmon in sorted(HWMON_PATH.glob("hwmon*")):
        try:
            driver = (hwmon / "name").read_text().strip()
        except OSError:
            continue

        category = get_category(driver)

        if category is None:
            continue

        device = str((hwmon / "device").resolve())

        channels = []

        for path in sorted(hwmon.glob("temp*_input")):
            channel = path.stem.removesuffix("_input")
            label_path = hwmon / f"{channel}_label"

            try:
                name = label_path.read_text().strip()
            except OSError:
                name = channel

            channels.append((channel, name, path))

        available_names = {name for _, name, _ in channels}

        for channel, name, path in channels:
            primary = is_primary_sensor(
                driver, name, channel, available_names
            )

            sensors[category].append({
                "category": category,
                "driver": driver,
                "device": device,
                "name": name,
                "path": path,
                "primary": primary,
            })

    return sensors


def read_sensor(sensor):
    """Read an individual temperature sensor."""

    try:
        return int(sensor["path"].read_text()) / 1000
    except (OSError, ValueError):
        return None


def read_temperatures(sensors):
    """Return the maximum primary temperature for each category."""

    if (_last_discovery is not None and
            time.monotonic() - _last_discovery >= REDISCOVERY_INTERVAL):
        refreshed = discover_sensors()
        sensors.clear()
        sensors.update(refreshed)

    temperatures = {}

    for category, entries in sensors.items():
        maximum = None

        for sensor in entries:
            if not sensor["primary"]:
                continue

            temperature = read_sensor(sensor)

            if temperature is not None:
                if maximum is None or temperature > maximum:
                    maximum = temperature

        temperatures[category] = maximum

    return temperatures


if __name__ == "__main__":
    sensors = discover_sensors()
    temperatures = read_temperatures(sensors)

    for category in SENSOR_NAMES:
        temperature = temperatures.get(category)

        if temperature is None:
            print(f"{category}: N/A")
        else:
            print(f"{category}: {temperature:.0f} °C")

        for sensor in sensors[category]:
            role = "primary" if sensor["primary"] else "additional"
            print(
                f"  [{role}] {sensor['driver']} / "
                f"{sensor['name']} / {sensor['path']}"
            )

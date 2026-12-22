# Copyright (C) 2026 Vladimir Gusev <virvladbox@gmail.com>
# SPDX-License-Identifier: GPL-3.0-or-later

from config import CONFIG


TEMPERATURE_LIMITS = CONFIG["temperature_limits"]


def get_state(name, temperature):
    """Determine sensor health state."""

    if temperature is None:
        return "unavailable"

    warning, high, critical = TEMPERATURE_LIMITS[name]

    if temperature >= critical:
        return "critical"
    elif temperature >= high:
        return "high"
    elif temperature >= warning:
        return "warning"
    else:
        return "normal"

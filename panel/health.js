// Copyright (C) 2026 Vladimir Gusev <virvladbox@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

var getState = function (name, temperature, config) {
    if (temperature === null || temperature === undefined)
        return 'unavailable';

    const [warning, high, critical] =
        config.temperature_limits[name];

    if (temperature >= critical)
        return 'critical';

    if (temperature >= high)
        return 'high';

    if (temperature >= warning)
        return 'warning';

    return 'normal';
};

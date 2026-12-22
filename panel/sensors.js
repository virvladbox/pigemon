// Copyright (C) 2026 Vladimir Gusev <virvladbox@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

const { Gio, GLib } = imports.gi;
const ByteArray = imports.byteArray;

const HWMON_PATH = '/sys/class/hwmon';
const REDISCOVERY_INTERVAL = 60 * GLib.USEC_PER_SEC;
let lastDiscovery = null;

var SENSOR_NAMES = {
    'CPU': null,
    'ACPI': null,
    'PCH': null,
    'NVMe': null,
    'WiFi': null
};

var readText = function (path) {
    const file = Gio.File.new_for_path(path);
    const [success, contents] = file.load_contents(null);

    if (!success)
        throw new Error(`Cannot read ${path}`);

    return ByteArray.toString(contents).trim();
};

function listDirectory(path) {
    const names = [];
    const directory = Gio.File.new_for_path(path);

    const enumerator = directory.enumerate_children(
        'standard::name',
        Gio.FileQueryInfoFlags.NONE,
        null
    );

    try {
        let info;

        while ((info = enumerator.next_file(null)) !== null)
            names.push(info.get_name());
    } finally {
        enumerator.close(null);
    }

    return names.sort();
}

function getCategory(driver) {
    if (driver === 'coretemp' || driver === 'k10temp')
        return 'CPU';

    if (driver === 'acpitz')
        return 'ACPI';

    if (driver.startsWith('pch_'))
        return 'PCH';

    if (driver === 'nvme')
        return 'NVMe';

    if (driver.startsWith('iwlwifi_'))
        return 'WiFi';

    return null;
}

function isPrimarySensor(driver, name, channel, availableNames) {
    if (driver === 'coretemp')
        return /^Package id \d+$/.test(name);

    if (driver === 'k10temp') {
        if (availableNames.has('Tdie'))
            return name === 'Tdie';

        return name === 'Tctl';
    }

    if (driver === 'nvme')
        return name === 'Composite';

    return channel === 'temp1';
}

function resolveLink(path) {
    try {
        const target = GLib.file_read_link(path);

        return GLib.canonicalize_filename(
            target,
            GLib.path_get_dirname(path)
        );
    } catch (error) {
        return path;
    }
}

var discoverSensors = function () {
    lastDiscovery = GLib.get_monotonic_time();

    const sensors = {};

    for (const category of Object.keys(SENSOR_NAMES))
        sensors[category] = [];

    let directories;

    try {
        directories = listDirectory(HWMON_PATH);
    } catch (error) {
        return sensors;
    }

    for (const directory of directories) {
        if (!directory.startsWith('hwmon'))
            continue;

        const hwmon = `${HWMON_PATH}/${directory}`;

        try {
            const driver = readText(`${hwmon}/name`);
            const category = getCategory(driver);

            if (category === null)
                continue;

            const device = resolveLink(
                `${resolveLink(hwmon)}/device`
            );

            const channels = [];

            for (const file of listDirectory(hwmon)) {
                const match = /^(temp\d+)_input$/.exec(file);

                if (!match)
                    continue;

                const channel = match[1];
                let name = channel;

                try {
                    name = readText(`${hwmon}/${channel}_label`);
                } catch (error) {
                    // The channel name is used when no label exists.
                }

                channels.push({
                    channel,
                    name,
                    path: `${hwmon}/${file}`
                });
            }

            const availableNames = new Set(
                channels.map(sensor => sensor.name)
            );

            for (const sensor of channels) {
                const primary = isPrimarySensor(
                    driver,
                    sensor.name,
                    sensor.channel,
                    availableNames
                );

                sensors[category].push({
                    category,
                    driver,
                    device,
                    name: sensor.name,
                    path: sensor.path,
                    primary
                });
            }
        } catch (error) {
            continue;
        }
    }

    return sensors;
};

var readSensor = function (sensor) {
    try {
        const raw = readText(sensor.path);

        if (!/^[+-]?\d+$/.test(raw))
            return null;

        const value = Number(raw) / 1000;

        return Number.isFinite(value) ? value : null;
    } catch (error) {
        return null;
    }
};

var readTemperatures = function (sensors) {
    if (lastDiscovery !== null &&
        GLib.get_monotonic_time() - lastDiscovery >= REDISCOVERY_INTERVAL) {
        const refreshed = discoverSensors();

        for (const category of Object.keys(sensors))
            delete sensors[category];

        Object.assign(sensors, refreshed);
    }

    const temperatures = {};

    for (const [category, entries] of Object.entries(sensors)) {
        let maximum = null;

        for (const sensor of entries) {
            if (!sensor.primary)
                continue;

            const temperature = readSensor(sensor);

            if (temperature !== null) {
                if (maximum === null || temperature > maximum)
                    maximum = temperature;
            }
        }

        temperatures[category] = maximum;
    }

    return temperatures;
};

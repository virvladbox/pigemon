// Copyright (C) 2026 Vladimir Gusev <virvladbox@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

const { GLib } = imports.gi;
const ByteArray = imports.byteArray;

const CONFIG_PATH = GLib.build_filenamev([
    GLib.get_user_config_dir(),
    'pigemon',
    'config.json'
]);

const CATEGORIES = ['CPU', 'ACPI', 'PCH', 'NVMe', 'WiFi'];

const STATES = [
    'normal',
    'warning',
    'high',
    'critical',
    'unavailable'
];

const APPEARANCE_RULES = {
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
};

function isObject(value) {
    return value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value);
}

function hasKey(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
}

function validInterval(value) {
    return Number.isInteger(value) &&
        value >= 1 &&
        value <= 3600;
}

function validLimits(value) {
    return Array.isArray(value) &&
        value.length === 3 &&
        value.every(Number.isFinite) &&
        value[0] < value[1] &&
        value[1] < value[2];
}

function validColor(value) {
    return typeof value === 'string' &&
        value.length === 7 &&
        /^#[0-9a-fA-F]{6}$/.test(value);
}

function validAppearanceValue(value, rule) {
    if (rule === 'color')
        return validColor(value);

    const [minimum, maximum, step] = rule;

    return Number.isInteger(value) &&
        value >= minimum &&
        value <= maximum &&
        (value - minimum) % step === 0;
}

function readJson(path) {
    const [success, contents] = GLib.file_get_contents(path);

    if (!success)
        throw new Error(`Cannot read ${path}`);

    return JSON.parse(ByteArray.toString(contents));
}

var validateConfig = function (source, defaults) {
    const warnings = [];
    const result = {};

    function select(mapping, key, fallback, validator, name) {
        if (!hasKey(mapping, key))
            return fallback;

        const value = mapping[key];

        if (validator(value))
            return value;

        warnings.push(name);
        return fallback;
    }

    if (!isObject(source)) {
        return {
            config: defaults,
            warnings: ['config.json: expected an object']
        };
    }

    result.update_interval = select(
        source,
        'update_interval',
        defaults.update_interval,
        validInterval,
        'update_interval'
    );

    const sections = [
        ['temperature_limits', CATEGORIES, validLimits],
        ['state_colors', STATES, validColor]
    ];

    for (const [section, keys, validator] of sections) {
        let values = hasKey(source, section)
            ? source[section]
            : {};

        if (!isObject(values)) {
            warnings.push(section);
            values = {};
        }

        result[section] = {};

        for (const key of keys) {
            result[section][key] = select(
                values,
                key,
                defaults[section][key],
                validator,
                `${section}.${key}`
            );
        }
    }

    let appearance = hasKey(source, 'appearance')
        ? source.appearance
        : {};

    if (!isObject(appearance)) {
        warnings.push('appearance');
        appearance = {};
    }

    result.appearance = {};

    for (const [mode, rules] of Object.entries(APPEARANCE_RULES)) {
        let values = hasKey(appearance, mode)
            ? appearance[mode]
            : {};

        if (!isObject(values)) {
            warnings.push(`appearance.${mode}`);
            values = {};
        }

        result.appearance[mode] = {};

        for (const [key, rule] of Object.entries(rules)) {
            result.appearance[mode][key] = select(
                values,
                key,
                defaults.appearance[mode][key],
                value => validAppearanceValue(value, rule),
                `appearance.${mode}.${key}`
            );
        }
    }

    return {config: result, warnings};
};

function loadDefaults(path) {
    try {
        const defaults = readJson(path);

        if (!isObject(defaults) ||
            !validInterval(defaults.update_interval))
            throw new Error('Invalid update_interval');

        if (!isObject(defaults.temperature_limits) ||
            !isObject(defaults.state_colors))
            throw new Error('Invalid configuration sections');

        for (const category of CATEGORIES) {
            if (!validLimits(defaults.temperature_limits[category]))
                throw new Error(`Invalid temperature_limits.${category}`);
        }

        for (const state of STATES) {
            if (!validColor(defaults.state_colors[state]))
                throw new Error(`Invalid state_colors.${state}`);
        }

        if (!isObject(defaults.appearance))
            throw new Error('Invalid appearance');

        for (const [mode, rules] of Object.entries(APPEARANCE_RULES)) {
            const values = defaults.appearance[mode];

            if (!isObject(values))
                throw new Error(`Invalid appearance.${mode}`);

            for (const [key, rule] of Object.entries(rules)) {
                if (!validAppearanceValue(values[key], rule))
                    throw new Error(`Invalid appearance.${mode}.${key}`);
            }
        }

        return defaults;
    } catch (error) {
        throw new Error(
            `Invalid PigeMon defaults.json. Please reinstall PigeMon. ${error.message}`
        );
    }
}

var loadConfig = function (defaultsPath, configPath = CONFIG_PATH) {
    const defaults = loadDefaults(defaultsPath);

    let source;

    try {
        source = readJson(configPath);
    } catch (error) {
        if (error instanceof GLib.Error &&
            error.matches(GLib.FileError, GLib.FileError.NOENT)) {
            return {config: defaults, warnings: []};
        }

        return {
            config: defaults,
            warnings: [`config.json: ${error.message}`]
        };
    }

    return validateConfig(source, defaults);
};

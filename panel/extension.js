// Copyright (C) 2026 Vladimir Gusev <virvladbox@gmail.com>
// SPDX-License-Identifier: GPL-3.0-or-later

const { St, Clutter, GLib, Shell } = imports.gi;

const Main = imports.ui.main;
const PopupMenu = imports.ui.popupMenu;
const ExtensionUtils = imports.misc.extensionUtils;
const Me = ExtensionUtils.getCurrentExtension();

const Sensors = Me.imports.sensors;
const Health = Me.imports.health;
const Config = Me.imports.config;

const DTP_UUID = 'dash-to-panel@jderose9.github.com';

let widget = null;
let contextMenu = null;
let menuManager = null;
let timerId = 0;
let idleId = 0;

let extensionSignalId = 0;
let panelsSignalId = 0;
let dtp = null;

let config = null;
let lastConfigMessage = null;
let sensors = {};
let valueLabels = {};
let previousValues = {};
let previousColors = {};

function init() {
}

function updateTemperatures() {
    const appearance = config.appearance.panel;
    const temperatures = Sensors.readTemperatures(sensors);

    for (const [name, label] of Object.entries(valueLabels)) {
        const temperature = temperatures[name] ?? null;

        const state = Health.getState(name, temperature, config);
        const color = config.state_colors[state];

        const value = temperature === null
            ? '--'
            : `${temperature.toFixed(0)}°C`;

        if (previousValues[name] !== value) {
            label.set_text(value);
            previousValues[name] = value;
        }

        if (previousColors[name] !== color) {
            label.set_style(
                `color: ${color}; ` +
                `font-size: ${appearance.sensor_value_font_size}px; ` +
                `font-weight: ${appearance.sensor_value_font_weight};`
            );
            previousColors[name] = color;
        }
    }

    return GLib.SOURCE_CONTINUE;
}

function stopMonitoring() {
    if (timerId) {
        GLib.source_remove(timerId);
        timerId = 0;
    }

    valueLabels = {};
    previousValues = {};
    previousColors = {};
    sensors = {};
    config = null;
}

function destroyContextMenu() {
    if (contextMenu) {
        contextMenu.destroy();
        contextMenu = null;
    }

    menuManager = null;
}

function createContextMenu(panel) {
    const side = panel.getPosition() === St.Side.RIGHT
        ? St.Side.RIGHT
        : St.Side.LEFT;

    contextMenu = new PopupMenu.PopupMenu(widget, 0.5, side);

    Main.uiGroup.add_child(contextMenu.actor);
    contextMenu.actor.hide();

    menuManager = new PopupMenu.PopupMenuManager(widget);
    menuManager.addMenu(contextMenu);

    const openItem = contextMenu.addAction(
        'Open PigeMon window',
        () => {
            const app = Shell.AppSystem.get_default().lookup_app(
                'org.pigemon.monitor.desktop'
            );

            if (app)
                app.activate();
        }
    );

    const separator = new PopupMenu.PopupSeparatorMenuItem();
    contextMenu.addMenuItem(separator);

    contextMenu.addAction('Disable PigeMon', () => {
        contextMenu.close();
        Main.extensionManager.disableExtension(Me.uuid);
    });

    widget.connect('button-press-event', (actor, event) => {
        if (event.get_button() !== 3)
            return Clutter.EVENT_PROPAGATE;

        const app = Shell.AppSystem.get_default().lookup_app(
            'org.pigemon.monitor.desktop'
        );

        openItem.actor.visible = app !== null;
        separator.actor.visible = app !== null;

        contextMenu.toggle();

        return Clutter.EVENT_STOP;
    });
}


function detachPanel() {
    destroyContextMenu();
    stopMonitoring();

    if (widget) {
        widget.destroy();
        widget = null;
    }
}

function attachPanel() {
    detachPanel();

    const panel = dtp?.panels?.find(
        p => p.monitor.index === 0 && p.checkIfVertical()
    );

    if (!panel)
        return;

    const defaultsPath = GLib.build_filenamev([
        Me.path,
        'defaults.json'
    ]);

    let loaded;

    try {
        loaded = Config.loadConfig(defaultsPath);
    } catch (error) {
        const message = error.message;

        if (lastConfigMessage !== message) {
            Main.notifyError(
                'PigeMon - Installation error',
                message
            );
            lastConfigMessage = message;
        }

        return;
    }

    config = loaded.config;

    if (loaded.warnings.length > 0) {
        const message =
            'Default values are used for invalid settings.\n\n' +
            loaded.warnings.join('\n') +
            '\n\nYour configuration file has not been modified.';

        if (lastConfigMessage !== message) {
            Main.notifyError(
                'PigeMon - Configuration warning',
                message
            );
            lastConfigMessage = message;
        }
    } else {
        lastConfigMessage = null;
    }
    sensors = Sensors.discoverSensors();

    const appearance = config.appearance.panel;

    const layout = new Clutter.GridLayout({
        column_homogeneous: true,
        column_spacing: appearance.column_spacing,
        row_spacing: appearance.row_spacing
    });

    widget = new St.Widget({
        layout_manager: layout,
        reactive: true,
        x_expand: true,
        x_align: Clutter.ActorAlign.CENTER,
        style_class: 'pigemon'
    });

    widget.set_style(
        `padding: ${appearance.padding_vertical}px ` +
        `${appearance.padding_horizontal}px;`
    );

    widget.connect('destroy', () => {
        destroyContextMenu();
        widget = null;
        stopMonitoring();
    });

    Object.keys(Sensors.SENSOR_NAMES).forEach((name, row) => {
        const nameLabel = new St.Label({
            text: name,
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'pigemon-name'
        });

        nameLabel.set_style(
            `color: ${appearance.sensor_name_color}; ` +
            `font-size: ${appearance.sensor_name_font_size}px;`
        );

        const valueLabel = new St.Label({
            text: '--',
            x_align: Clutter.ActorAlign.END,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'pigemon-value'
        });

        layout.attach(nameLabel, 0, row, 1, 1);
        layout.attach(valueLabel, 1, row, 1, 1);

        valueLabels[name] = valueLabel;
    });

    if (appearance.right_column_expansion_percent > 0) {
        widget.connect('notify::width', actor => {
            const columnWidth = Math.max(
                0,
                ...actor.get_children().map(
                    child => child.get_preferred_width(-1)[1]
                )
            );

            const extra = 2 * Math.round(
                columnWidth *
                appearance.right_column_expansion_percent / 200
            );

            const spacing = appearance.column_spacing + extra;

            if (layout.get_column_spacing() !== spacing)
                layout.set_column_spacing(spacing);

            actor.translation_x = extra / 2;
        });
    }

    panel._centerBox.add_child(widget);
    createContextMenu(panel);

    updateTemperatures();

    timerId = GLib.timeout_add_seconds(
        GLib.PRIORITY_DEFAULT,
        config.update_interval,
        () => {
            try {
                return updateTemperatures();
            } catch (error) {
                timerId = 0;
                detachPanel();
                logError(error, 'PigeMon: temperature update failed');

                return GLib.SOURCE_REMOVE;
            }
        }
    );
}

function scheduleAttach() {
    if (idleId)
        return;

    idleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
        idleId = 0;

        try {
            attachPanel();
        } catch (error) {
            detachPanel();
            logError(error, 'PigeMon: panel attachment failed');
        }

        return GLib.SOURCE_REMOVE;
    });
}

function disconnectDashToPanel() {
    if (idleId) {
        GLib.source_remove(idleId);
        idleId = 0;
    }

    detachPanel();

    if (dtp && panelsSignalId)
        dtp.disconnect(panelsSignalId);

    panelsSignalId = 0;
    dtp = null;
}

function connectDashToPanel() {
    disconnectDashToPanel();

    dtp = global.dashToPanel ?? null;

    if (!dtp)
        return;

    panelsSignalId = dtp.connect(
        'panels-created',
        scheduleAttach
    );

    scheduleAttach();
}

function enable() {
    extensionSignalId = Main.extensionManager.connect(
        'extension-state-changed',
        (manager, extension) => {
            if (extension.uuid !== DTP_UUID)
                return;

            if (extension.state === ExtensionUtils.ExtensionState.ENABLED) {
                connectDashToPanel();
            } else {
                disconnectDashToPanel();
            }
        }
    );

    connectDashToPanel();
}

function disable() {
    if (extensionSignalId) {
        Main.extensionManager.disconnect(extensionSignalId);
        extensionSignalId = 0;
    }

    disconnectDashToPanel();
}

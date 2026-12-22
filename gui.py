# Copyright (C) 2026 Vladimir Gusev <virvladbox@gmail.com>
# SPDX-License-Identifier: GPL-3.0-or-later

from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

import gi

gi.require_version("Gtk", "3.0")

from gi.repository import Gtk, GLib, Gdk

from sensors import SENSOR_NAMES, discover_sensors, read_temperatures
import sys

CONFIG_ERROR = None
CONFIG_WARNINGS = []
CONFIG = {}

try:
    from config import CONFIG, CONFIG_WARNINGS
    from health import get_state
except RuntimeError as error:
    CONFIG_ERROR = str(error)
    print(f"PigeMon: {error}", file=sys.stderr)

APP_ID = "org.pigemon.monitor"

APP_DIR = Path(__file__).resolve().parent
ICONS_DIR = APP_DIR / "assets" / "icons"

UPDATE_INTERVAL = CONFIG.get("update_interval")

STATE_COLORS = CONFIG.get("state_colors")


def create_header_bar():
    """Create the window title bar with application icon."""

    header = Gtk.HeaderBar()
    header.set_show_close_button(True)

    title_box = Gtk.Box(
        orientation=Gtk.Orientation.HORIZONTAL,
        spacing=6,
    )

    if ICONS_DIR.is_dir():
        icon = Gtk.Image.new_from_file(
            str(ICONS_DIR / "32x32" / "pigemon.png")
        )
    else:
        icon = Gtk.Image.new_from_icon_name(
            APP_ID, Gtk.IconSize.DIALOG
        )
        icon.set_pixel_size(32)

    title = Gtk.Label(label="PigeMon")
    title.get_style_context().add_class("title")

    title_box.pack_start(icon, False, False, 0)
    title_box.pack_start(title, False, False, 0)

    header.set_custom_title(title_box)

    return header


def create_window(app):
    """Create the main application window."""

    window = Gtk.ApplicationWindow(
        application=app,
        title="PigeMon",
    )

    if ICONS_DIR.is_dir():
        window.set_icon_from_file(
            str(ICONS_DIR / "256x256" / "pigemon.png")
        )
    else:
        window.set_icon_name(APP_ID)

    window.set_titlebar(create_header_bar())
    window.set_title("PigeMon")

    window.set_default_size(180, -1)
    window.set_resizable(False)

    return window


def apply_style():
    """Apply application styles."""

    appearance = CONFIG["appearance"]["standalone"]

    css = f"""
        window {{
            background-color: transparent;
        }}

        headerbar .title {{
            color: {appearance["title_color"]};
            font-size: {appearance["title_font_size"]}px;
            font-weight: {appearance["title_font_weight"]};
        }}

        .content-box {{
            background-color: {appearance["background_color"]};
            border-radius: 0 0 {appearance["border_radius"]}px {appearance["border_radius"]}px;
            padding: {appearance["padding_vertical"]}px {appearance["padding_horizontal"]}px;
        }}

        .sensor-name {{
            color: {appearance["sensor_name_color"]};
            font-size: {appearance["sensor_name_font_size"]}px;
        }}

        .sensor-value {{
            font-size: {appearance["sensor_value_font_size"]}px;
            font-weight: {appearance["sensor_value_font_weight"]};
        }}
    """.encode("utf-8")

    provider = Gtk.CssProvider()
    provider.load_from_data(css)

    Gtk.StyleContext.add_provider_for_screen(
        Gdk.Screen.get_default(),
        provider,
        Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION,
    )


def create_sensor_grid():
    """Create temperature indicators."""

    appearance = CONFIG["appearance"]["standalone"]

    grid = Gtk.Grid()
    grid.set_row_spacing(appearance["row_spacing"])
    grid.set_column_spacing(appearance["column_spacing"])
    grid.set_halign(Gtk.Align.CENTER)
    grid.set_valign(Gtk.Align.CENTER)

    value_labels = {}

    for row, name in enumerate(SENSOR_NAMES):
        name_label = Gtk.Label(label=name)
        name_label.set_xalign(0)
        name_label.get_style_context().add_class("sensor-name")

        value_label = Gtk.Label(label="--")
        value_label.set_xalign(1)
        value_label.get_style_context().add_class("sensor-value")

        grid.attach(name_label, 0, row, 1, 1)
        grid.attach(value_label, 1, row, 1, 1)

        value_labels[name] = value_label

    return grid, value_labels


def update_temperatures(sensors, value_labels):
    """Update displayed temperatures."""

    temperatures = read_temperatures(sensors)

    for name, label in value_labels.items():
        temperature = temperatures.get(name)

        state = get_state(name, temperature)
        color = STATE_COLORS[state]

        if temperature is None:
            value = "--"
        else:
            rounded = Decimal(str(temperature)).quantize(
                Decimal("1"), rounding=ROUND_HALF_UP
            )
            value = f"{rounded:.0f}°C"

        markup = f'<span foreground="{color}">{value}</span>'

        if label.get_label() != markup:
            label.set_markup(markup)

    return True


def show_config_message(app, window=None, fatal=False):
    """Display configuration diagnostics."""

    if fatal:
        title = "PigeMon - Installation error"
        message = CONFIG_ERROR
        message_type = Gtk.MessageType.ERROR
    else:
        title = "PigeMon - Configuration warning"
        message = (
            "Default values are used for invalid settings.\n\n"
            + "\n".join(CONFIG_WARNINGS)
            + "\n\nYour configuration file has not been modified."
        )
        message_type = Gtk.MessageType.WARNING

    dialog = Gtk.MessageDialog(
        transient_for=window,
        modal=False,
        message_type=message_type,
        buttons=Gtk.ButtonsType.OK,
        text=title,
    )

    dialog.set_application(app)
    dialog.format_secondary_text(message)

    if window is not None:
        dialog.set_destroy_with_parent(True)

    dialog.connect("response", lambda widget, *_: widget.destroy())
    dialog.set_position(Gtk.WindowPosition.CENTER)
    dialog.show_all()


def activate(app):
    """Activate the application."""

    Gtk.Settings.get_default().set_property(
        "gtk-application-prefer-dark-theme", True
    )

    window = app.get_active_window()

    if window is not None:
        window.present()
        return

    if CONFIG_ERROR is not None:
        show_config_message(app, fatal=True)
        return

    sensors = discover_sensors()

    window = create_window(app)
    apply_style()

    grid, value_labels = create_sensor_grid()

    content_box = Gtk.Box()
    content_box.get_style_context().add_class("content-box")
    content_box.pack_start(grid, True, True, 0)

    window.add(content_box)

    update_temperatures(sensors, value_labels)

    timer_id = GLib.timeout_add_seconds(
        UPDATE_INTERVAL,
        update_temperatures,
        sensors,
        value_labels,
    )

    window.connect(
        "destroy",
        lambda *_: GLib.source_remove(timer_id),
    )

    window.show_all()

    if CONFIG_WARNINGS:
        show_config_message(app, window)


def main():
    GLib.set_prgname(APP_ID)

    app = Gtk.Application(application_id=APP_ID)
    app.connect("activate", activate)
    app.run(None)


if __name__ == "__main__":
    main()

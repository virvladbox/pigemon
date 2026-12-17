# PigeMon

<img src="assets/logo.png" alt="PigeMon" width="128">

PigeMon is a lightweight temperature monitor for Linux. Use it as a standalone GTK application, a GNOME Shell extension for Dash to Panel, or both.

**The panel extension is designed for vertical Dash to Panel layouts (left or right).** Horizontal panels are not supported in the current release.

## Screenshots

<table>
  <tr>
    <th colspan="2"><div align="center">Standalone application</div></th>
    <td rowspan="3" width="19"></td>
    <th colspan="2"><div align="center">Dash to Panel integration</div></th>
  </tr>
  <tr>
    <td align="center" valign="top">
      <img src="assets/screenshot-standalone.png" alt="Standalone application with real sensor readings" width="233">
    </td>
    <td align="center" valign="top">
      <img src="assets/screenshot-standalone-states.png" alt="Standalone application with simulated temperature states" width="233">
    </td>
    <td align="center" valign="top">
      <img src="assets/screenshot-panel-context.png" alt="Dash to Panel integration with real sensor readings" width="207">
    </td>
    <td align="center" valign="top">
      <img src="assets/screenshot-panel-context-states.png" alt="Dash to Panel integration with simulated temperature states" width="207">
    </td>
  </tr>
  <tr>
    <td align="center">Normal</td>
    <td align="center">Increased</td>
    <td align="center">Normal</td>
    <td align="center">Increased</td>
  </tr>
</table>

## Features

- Reads temperatures directly from Linux sysfs without external monitoring tools.
- Periodically checks for newly available sensors.
- Supports configurable update intervals, temperature thresholds and indicator colors.
- Lets you adjust fonts and spacing separately for each interface.
- Restores the widget after Dash to Panel restarts.
- Installs without root privileges and preserves your settings during updates.

## Architecture

The standalone application uses Python 3 and GTK 3. The panel extension runs inside GNOME Shell using JavaScript (GJS) and requires no additional background process.

You can install and remove each component independently. Both read sensors directly and share one user configuration file.

## Tested environment

- Ubuntu 22.04.5 LTS
- GNOME Shell 42.9
- Wayland
- Dash to Panel 56
- Intel-based laptop

Functional testing includes sensor discovery, temperature aggregation, configuration validation, installation and uninstallation, panel restarts and panel relocation.

Compatibility with other desktop environments, hardware configurations and GNOME Shell versions has not yet been verified.

## Hardware compatibility

PigeMon currently supports temperature sensors exposed through the following Linux hwmon drivers:

| Hardware | Supported hwmon drivers |
|---|---|
| Intel CPU | `coretemp` |
| AMD CPU | `k10temp` |
| ACPI | `acpitz` |
| PCH | `pch_*` |
| NVMe SSD | `nvme` |
| Intel WiFi | `iwlwifi_*` |

When multiple primary readings are available within a category, the highest temperature is displayed.

Unavailable sensor readings are displayed as `--`.

SATA SSDs, HDDs, GPUs and other hardware monitoring drivers are not currently supported.

AMD CPU support is implemented but has not yet been tested on physical AMD hardware.

## Requirements

### Common

- Linux with hardware temperature sensors exposed through `/sys/class/hwmon`.
- Bash and standard system utilities for installation.

### Standalone mode

- Python 3
- PyGObject
- GTK 3

### Panel mode

- GNOME Shell
- Dash to Panel
- A vertical panel positioned on the left or right side of the screen.

## Installation

Run the installation script from the project directory:

```bash
./install.sh
```

The interactive installer allows you to select:

- Standalone GTK application (default).
- GNOME panel extension.
- All components.

For non-interactive installation, specify the desired component explicitly:

```bash
./install.sh --standalone
```

```bash
./install.sh --panel
```

```bash
./install.sh --all
```

The selected components are installed for the current user. Root privileges are not required.

The installed components operate independently of the source directory.

Default installation paths:

| Component | Location |
|---|---|
| Configuration | `~/.config/pigemon/` |
| Standalone application | `~/.local/share/pigemon/` |
| GNOME Shell extension | `~/.local/share/gnome-shell/extensions/pigemon@local/` |
| Desktop launcher | `~/.local/share/applications/org.pigemon.monitor.desktop` |
| Application icons | `~/.local/share/icons/hicolor/` |

The installation respects `XDG_CONFIG_HOME` and `XDG_DATA_HOME` when defined.

Existing user configuration is preserved during installation and updates.

## Updating

Run the installer again from the updated source directory and select the components you want to update. Restart the GTK application after updating it. After updating the extension code, log out and back in.

## Uninstallation

Run the uninstallation script from the project directory:

```bash
./uninstall.sh
```

The interactive uninstaller allows you to remove either component independently or remove all components.

For non-interactive removal:

```bash
./uninstall.sh --standalone
```

```bash
./uninstall.sh --panel
```

```bash
./uninstall.sh --all
```

User configuration is preserved by default.

When removing the last installed component interactively, the uninstaller offers the option to remove the user configuration as well.

To remove all components and the user configuration:

```bash
./uninstall.sh --purge
```

**Warning:** The purge option permanently removes the PigeMon user configuration directory.

Close the standalone application before uninstallation.

Log out and log in again after removing the GNOME Shell extension to complete its removal from the current session.

## Panel mode

Enable Dash to Panel and its **Center Box** element. After installing PigeMon, log out and back in, then enable the extension.

```bash
gnome-extensions enable pigemon@local
```

Once enabled, the PigeMon panel extension starts automatically with GNOME Shell on subsequent logins, provided that Dash to Panel is enabled. No separate autostart configuration or background service is required. The standalone GTK application does not start automatically.

To move the widget, adjust the position of **Center Box** in Dash to Panel settings.

Right-click the widget to open its context menu:

- **Open PigeMon window** — available when the standalone application is installed.
- **Disable PigeMon** — disables the panel extension.

The widget automatically reattaches to a supported panel after Dash to Panel restarts or panel configuration changes.

## Standalone mode

<img src="assets/icons/64x64/pigemon.png" alt="PigeMon application icon" width="64">

Launch PigeMon from the desktop application menu or run:

```bash
gtk-launch org.pigemon.monitor
```

Alternatively, run the application directly from the source directory:

```bash
python3 gui.py
```

The application uses size-optimized icons to improve visibility and recognition across window title bars, taskbars and application menus.

## Configuration

Both interfaces read `~/.config/pigemon/config.json` by default. If you set `XDG_CONFIG_HOME`, use `$XDG_CONFIG_HOME/pigemon/config.json` instead.

You only need to specify the settings you want to change. See [defaults.json](defaults.json) for all available settings and their default values.

- `update_interval` sets the time between readings in seconds (default 5).
- `temperature_limits` sets the warning, high and critical thresholds for each sensor category.
- `state_colors` sets the colors for normal, warning, high, critical and unavailable readings.
- `appearance.standalone` and `appearance.panel` control fonts, label colors, padding and spacing independently.

For example, this configuration changes only the panel layout and keeps the standalone window at its defaults.

```json
{
    "appearance": {
        "panel": {
            "sensor_value_font_size": 16,
            "column_spacing": 24,
            "right_column_expansion_percent": 0
        }
    }
}
```

The panel setting `right_column_expansion_percent` adds space before the readings based on the column width. It accepts values from 0 to 100 and defaults to 25. Set it to 0 to use only `column_spacing`.

To apply changes, restart the standalone application or disable and re-enable the extension. If you use both, restart both.

### Default temperature thresholds (°C)

| Sensor | Warning | High | Critical |
|---|---:|---:|---:|
| CPU | 65 | 80 | 90 |
| ACPI | 70 | 80 | 90 |
| PCH | 65 | 80 | 95 |
| NVMe | 55 | 70 | 80 |
| WiFi | 55 | 70 | 80 |

### Configuration errors

PigeMon warns about invalid values and uses the corresponding defaults without rewriting your file. If the file cannot be read or parsed, PigeMon uses all default settings.

If the installed `defaults.json` is missing or invalid, reinstall the affected component.

## Resource consumption

Resource consumption was measured using `pidstat` and
`/proc/<pid>/smaps_rollup` in four operating modes.

Each test included a 30-second stabilization period followed
by 120 seconds of measurements at one-second intervals.

The default five-second sensor update interval was used.

### CPU usage

| Operating mode | GNOME Shell | Standalone process | Total |
|---|---:|---:|---:|
| Baseline (both disabled) | 0.72% | — | 0.72% |
| Standalone only | 0.66% | 0.07% | 0.73% |
| Panel only | 0.87% | — | 0.87% |
| Both components | 0.92% | 0.07% | 0.99% |

CPU percentages are relative to one logical CPU.

### Component resource consumption

| Metric | Standalone | Panel integration |
|---|---:|---:|
| Average CPU usage | 0.07% | +0.15 percentage points |
| RSS | 58.4 MiB | +0.62 MiB |
| PSS | 23.8 MiB | +0.26 MiB |
| Additional processes | 1 | 0 |
| Swap usage | None | No observed increase |

Standalone disk I/O was zero during both measurement periods.

Panel figures represent observed differences in GNOME Shell
resource consumption between the baseline and panel-only tests.
They do not isolate the extension's resource consumption from
other GNOME Shell activity.

The standalone application maintained the same average CPU
usage when both components were running simultaneously.

These measurements are environment-specific and represent
short-term idle-desktop operation rather than maximum
resource consumption.

## Project status

PigeMon is in early development.

The primary design goals are simplicity, reliability and minimal resource consumption.

**A system monitor should never become the reason you need a system monitor.**

## License

PigeMon is licensed under the GNU General Public License v3.0
or later (GPL-3.0-or-later).

See [LICENSE](LICENSE) for details.

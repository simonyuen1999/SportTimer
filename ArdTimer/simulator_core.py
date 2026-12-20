"""Behavioral model of the ArdTimer.ino firmware.

The model translates setup() and loop() into Python. It uses virtual time.
It does not run the C++ code on a microcontroller.

The timing constants, preset table, pin numbers, display layout, VERSION,
RELEASE, and simulation switches are read from ArdTimer.ino each time a
SimulatorCore starts.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import re
from typing import NamedTuple


FIRMWARE_FILE = Path(__file__).with_name("ArdTimer.ino")

LOW = 0
HIGH = 1
UINT32_MASK = 0xFFFFFFFF

# The C++ loop() has no delay. The simulator advances virtual time in fixed
# loop steps so that a step is deterministic.
LOOP_STEP_MS = 10

BTN_NONE = 0
BTN_PRESS = 1
BTN_RELEASE = 2

STATE_NAMES = ("BOOT", "IDLE", "RUNNING", "ALARM")
BOOT = STATE_NAMES[0]
IDLE = STATE_NAMES[1]
RUNNING = STATE_NAMES[2]
ALARM = STATE_NAMES[3]
STATE_INDEX = {name: index for index, name in enumerate(STATE_NAMES)}


@dataclass(frozen=True)
class FirmwareConfig:
    """Values that the simulator reads from the Arduino sketch."""

    version: str
    release: str
    button_pin: int
    relay_pin: int
    led_pin: int
    led_active_high: bool
    relay_on_level: int
    relay_off_level: int
    pin_cfg: tuple[int, ...]
    preset_minutes: tuple[int, ...]
    boot_ms: int
    relay_ms: int
    blink_ms: int
    led_blink_ms: int
    long_press_ms: int
    idle_label_ms: int
    idle_hint_ms: int
    debounce_ms: int
    simulation: bool
    sim_preset_minutes: int
    sim_auto_start_ms: int
    screen_w: int
    label_baseline: int
    time_baseline: int
    splash_title_baseline: int
    splash_version_baseline: int
    digit_adv: int
    colon_adv: int
    time_width: int
    time_x: int
    loop_step_ms: int


@dataclass(frozen=True)
class SimEvent:
    """One timestamped entry for the debugger event log."""

    time_ms: int
    kind: str
    message: str


@dataclass(frozen=True)
class DisplayLine:
    """One centered text line for the simulated OLED."""

    text: str
    font: str
    baseline: int


_COMMENT_RE = re.compile(r"/\*.*?\*/|//[^\n]*", re.DOTALL)


def _strip_comments(source: str) -> str:
    """Remove C comments and keep the line count stable."""

    return _COMMENT_RE.sub(
        lambda match: "\n" * match.group(0).count("\n"), source
    )


def _require_number(source: str, pattern: str, label: str) -> int:
    match = re.search(pattern, source, re.MULTILINE)
    if match is None:
        raise ValueError(f"Cannot read {label} from {FIRMWARE_FILE.name}.")
    return int(match.group(1))


def _define_int(source: str, name: str) -> int:
    return _require_number(
        source,
        rf"^[ \t]*#define[ \t]+{re.escape(name)}[ \t]+(\d+)",
        f"#define {name}",
    )


def _const_int(source: str, name: str) -> int:
    return _require_number(
        source,
        rf"\b{re.escape(name)}\s*=\s*(\d+)\s*;",
        name,
    )


def _const_bool(source: str, name: str) -> bool:
    match = re.search(
        rf"\b{re.escape(name)}\s*=\s*(true|false)\s*;",
        source,
        re.MULTILINE,
    )
    if match is None:
        raise ValueError(f"Cannot read {name} from {FIRMWARE_FILE.name}.")
    return match.group(1) == "true"


def _const_identifier(source: str, name: str) -> int:
    match = re.search(
        rf"\b{re.escape(name)}\s*=\s*(HIGH|LOW)\s*;",
        source,
        re.MULTILINE,
    )
    if match is None:
        raise ValueError(f"Cannot read {name} from {FIRMWARE_FILE.name}.")
    return HIGH if match.group(1) == "HIGH" else LOW


def _const_string(source: str, name: str) -> str:
    match = re.search(
        rf'\b{re.escape(name)}\s*\[\s*\]\s*=\s*"([^"]*)"\s*;',
        source,
        re.MULTILINE,
    )
    if match is None:
        raise ValueError(f"Cannot read {name} from {FIRMWARE_FILE.name}.")
    return match.group(1)


def _find_block(source: str, marker: str) -> str:
    """Return a brace-delimited initializer that follows marker."""

    marker_pos = source.find(marker)
    if marker_pos < 0:
        raise ValueError(f"Cannot find {marker} in {FIRMWARE_FILE.name}.")
    opening = source.find("{", marker_pos)
    if opening < 0:
        raise ValueError(f"Cannot find the initializer for {marker}.")

    depth = 0
    for index in range(opening, len(source)):
        character = source[index]
        if character == "{":
            depth += 1
        elif character == "}":
            depth -= 1
            if depth == 0:
                return source[opening : index + 1]
    raise ValueError(f"Cannot find the end of the {marker} initializer.")


def _parse_int_row(row: str, label: str) -> tuple[int, ...]:
    values = tuple(int(token) for token in re.findall(r"-?\d+", row))
    if not values:
        raise ValueError(f"{label} is empty.")
    return values


def load_firmware_config(path: str | Path = FIRMWARE_FILE) -> FirmwareConfig:
    """Read the simulator constants and tables from ArdTimer.ino."""

    source_path = Path(path)
    source = _strip_comments(source_path.read_text(encoding="utf-8"))

    pin_cfg = _parse_int_row(_find_block(source, "PIN_CFG[3]"), "PIN_CFG")
    if len(pin_cfg) != 3:
        raise ValueError("PIN_CFG must have 3 entries.")

    preset_minutes = _parse_int_row(
        _find_block(source, "PRESET_MINUTES[8]"), "PRESET_MINUTES"
    )
    if len(preset_minutes) != 8:
        raise ValueError("PRESET_MINUTES must have 8 entries.")

    screen_w = _const_int(source, "SCREEN_W")
    digit_adv = _const_int(source, "DIGIT_ADV")
    colon_adv = _const_int(source, "COLON_ADV")
    time_width = 4 * digit_adv + colon_adv
    time_x = (screen_w - time_width) // 2

    return FirmwareConfig(
        version=_const_string(source, "VERSION"),
        release=_const_string(source, "RELEASE"),
        button_pin=_const_int(source, "PIN_BUTTON"),
        relay_pin=_const_int(source, "PIN_RELAY"),
        led_pin=_const_int(source, "PIN_LED"),
        led_active_high=_const_bool(source, "LED_ACTIVE_HIGH"),
        relay_on_level=_const_identifier(source, "RELAY_ON"),
        relay_off_level=_const_identifier(source, "RELAY_OFF"),
        pin_cfg=pin_cfg,
        preset_minutes=preset_minutes,
        boot_ms=_const_int(source, "BOOT_MS"),
        relay_ms=_const_int(source, "RELAY_MS"),
        blink_ms=_const_int(source, "BLINK_MS"),
        led_blink_ms=_const_int(source, "LED_BLINK_MS"),
        long_press_ms=_const_int(source, "LONG_PRESS_MS"),
        idle_label_ms=_const_int(source, "IDLE_LABEL_MS"),
        idle_hint_ms=_const_int(source, "IDLE_HINT_MS"),
        debounce_ms=_const_int(source, "DEBOUNCE_MS"),
        simulation=bool(_define_int(source, "SIMULATION")),
        sim_preset_minutes=_define_int(source, "SIM_PRESET_MINUTES"),
        sim_auto_start_ms=_define_int(source, "SIM_AUTO_START_MS"),
        screen_w=screen_w,
        label_baseline=_const_int(source, "LABEL_BASELINE"),
        time_baseline=_const_int(source, "TIME_BASELINE"),
        splash_title_baseline=_const_int(source, "SPLASH_TITLE_BASELINE"),
        splash_version_baseline=_const_int(source, "SPLASH_VERSION_BASELINE"),
        digit_adv=digit_adv,
        colon_adv=colon_adv,
        time_width=time_width,
        time_x=time_x,
        loop_step_ms=LOOP_STEP_MS,
    )


class SimulatorCore:
    """Run ArdTimer.ino with virtual milliseconds."""

    def __init__(
        self,
        firmware_path: str | Path = FIRMWARE_FILE,
        jumper_bits: int = 0,
    ) -> None:
        self.config = load_firmware_config(firmware_path)
        self.jumper_bits = int(jumper_bits) & 0x07
        self.reset()

    # ------------------------------------------------------------------
    # Arduino runtime and input devices
    # ------------------------------------------------------------------

    def millis(self) -> int:
        return self.sim_ms & UINT32_MASK

    @staticmethod
    def _elapsed(now: int, since: int) -> int:
        return (now - since) & UINT32_MASK

    def _button_raw_pressed(self) -> bool:
        if (
            self._button_pulse_end_ms is not None
            and self.sim_ms >= self._button_pulse_end_ms
        ):
            self._button_pulse_end_ms = None
        return self.button_held or self._button_pulse_end_ms is not None

    def set_button_held(self, held: bool) -> None:
        """Set the D2 button input and cancel a timed pulse."""

        self.button_held = bool(held)
        self._button_pulse_end_ms = None

    def pulse_button(self, duration_ms: int) -> None:
        """Hold D2 LOW for duration_ms of virtual time."""

        if duration_ms <= 0:
            raise ValueError("The button pulse duration must be greater than 0 ms.")
        self._button_pulse_end_ms = self.sim_ms + int(duration_ms)

    def set_jumpers(self, bits: int) -> None:
        """Set the D7..D5 jumper inputs. A fitted jumper reads as bit 1."""

        self.jumper_bits = int(bits) & 0x07

    def emit(self, kind: str, message: str) -> None:
        self.events.append(SimEvent(self.sim_ms, kind, message))

    # ------------------------------------------------------------------
    # Firmware helpers
    # ------------------------------------------------------------------

    def read_preset_index(self) -> int:
        return self.jumper_bits & 0x07

    def preset_minutes_for(self, cfg: int) -> int:
        if self.config.simulation:
            return self.config.sim_preset_minutes
        return self.config.preset_minutes[cfg & 0x07]

    def sim_auto_start(self, now: int) -> bool:
        return (
            self.config.simulation
            and self._elapsed(now, self.state_since)
            >= self.config.sim_auto_start_ms
        )

    def remaining_seconds(self, now: int) -> int:
        left = (self.end_at - now) & UINT32_MASK
        if left & 0x80000000:
            left -= 0x100000000
        if left <= 0:
            return 0
        return (left + 999) // 1000

    def idle_label_page(self, now: int) -> int:
        cycle = self._elapsed(now, self.state_since) % (
            self.config.idle_label_ms + self.config.idle_hint_ms
        )
        return 0 if cycle < self.config.idle_label_ms else 1

    def poll_button(self, now: int) -> int:
        raw = self._button_raw_pressed()
        if raw != self.button_last_read:
            previous = self.button_last_read
            self.button_last_read = raw
            self.button_last_read_at = now
            if not raw and previous and not self.button_stable:
                self.emit(
                    "warning",
                    "D2 returned HIGH before press acceptance. "
                    "The pulse is too short for the debounce time.",
                )
        if (
            raw != self.button_stable
            and self._elapsed(now, self.button_last_read_at)
            >= self.config.debounce_ms
        ):
            self.button_stable = raw
            if raw:
                self.emit("button", "D2 pressed.")
                return BTN_PRESS
            self.emit("button", "D2 released.")
            return BTN_RELEASE
        return BTN_NONE

    def enter_state(self, next_state: str, now: int) -> None:
        if next_state != self.state:
            message = f"{self.state} -> {next_state}."
            if next_state == RUNNING:
                message += (
                    f" Preset = {self.preset_minutes} min. "
                    f"End at {self.end_at}."
                )
            self.emit("state", message)

        if next_state == IDLE and self.config.simulation:
            self.emit(
                "simulation",
                f"Auto-start armed: no press for "
                f"{self.config.sim_auto_start_ms} ms while idle.",
            )

        self.state = next_state
        self.state_since = now
        if next_state == RUNNING:
            self.hold_at = now
            self.hold_done = True
        self._last_countdown_shown = 0xFFFF

    def relay_write(self, on: bool) -> None:
        if on == self.relay_on:
            return
        self.relay_on = on
        if on:
            self.emit(
                "relay_on",
                "Relay ON. Buzzer sounds. "
                f"Alarm duration = {self.config.relay_ms} ms.",
            )
        else:
            self.emit("relay_off", "Relay OFF.")

    def add_minute(self, now: int) -> None:
        left = self.remaining_seconds(now)
        wrap = (left + 60) > (self.preset_minutes * 60)
        if wrap:
            self.end_at = (
                now + self.preset_minutes * 60000
            ) & UINT32_MASK
        else:
            self.end_at = (self.end_at + 60000) & UINT32_MASK

        minutes_left = self.remaining_seconds(now) // 60
        if wrap:
            self.emit(
                "button",
                f"Short press. Wrap to preset. {minutes_left} min left.",
            )
        else:
            self.emit(
                "button",
                f"Short press. +1 min. {minutes_left} min left.",
            )

    def status_led(self, state: str, now: int) -> None:
        next_value = (
            1
            if state == RUNNING
            and ((now // self.config.led_blink_ms) & 1) == 0
            else 0
        )
        if next_value != self.led_phase:
            self.led_phase = next_value
            self.led_on = bool(next_value)

    # ------------------------------------------------------------------
    # Display helpers
    # ------------------------------------------------------------------

    @staticmethod
    def _time_text(total_seconds: int) -> str:
        minutes = total_seconds // 60
        seconds = total_seconds % 60
        return f"{minutes:02d}:{seconds:02d}"

    @staticmethod
    def _preset_label(minutes: int) -> str:
        return f"Timer: {minutes} min"

    def display_lines(self) -> tuple[DisplayLine, ...]:
        """Return the centered text lines for the current OLED frame."""

        now = self.millis()
        config = self.config

        if self.state == BOOT:
            return (
                DisplayLine(
                    "ArdTimer",
                    "small",
                    config.splash_title_baseline,
                ),
                DisplayLine(
                    config.version,
                    "big",
                    config.splash_version_baseline,
                ),
                DisplayLine(
                    config.release,
                    "small",
                    config.time_baseline,
                ),
            )

        if self.state == IDLE:
            if self.idle_label_page(now) == 0:
                label = self._preset_label(
                    self.preset_minutes_for(self.read_preset_index())
                )
            else:
                label = "Black button to START"
            return (
                DisplayLine(label, "small", config.label_baseline),
                DisplayLine(
                    self._time_text(0),
                    "big",
                    config.time_baseline,
                ),
            )

        if self.state == RUNNING:
            return (
                DisplayLine(
                    self._preset_label(self.preset_minutes),
                    "small",
                    config.label_baseline,
                ),
                DisplayLine(
                    self._time_text(self.remaining_seconds(now)),
                    "big",
                    config.time_baseline,
                ),
            )

        lines = [DisplayLine("Done", "small", config.label_baseline)]
        if ((now // config.blink_ms) & 1) == 0:
            lines.append(
                DisplayLine(
                    self._time_text(0),
                    "big",
                    config.time_baseline,
                )
            )
        return tuple(lines)

    def timer_text(self) -> str:
        seconds = (
            self.remaining_seconds(self.millis())
            if self.state == RUNNING
            else 0
        )
        return self._time_text(seconds)

    def alarm_remaining_ms(self) -> int:
        if self.state != ALARM:
            return 0
        remaining = self.config.relay_ms - self._elapsed(
            self.millis(), self.state_since
        )
        return max(0, remaining)

    # ------------------------------------------------------------------
    # Reset and main loop
    # ------------------------------------------------------------------

    def reset(self, jumper_bits: int | None = None) -> None:
        """Run setup() again with virtual time set to zero."""

        if jumper_bits is not None:
            self.jumper_bits = int(jumper_bits) & 0x07

        self.sim_ms = 0
        self.loop_count = 0
        self.events: list[SimEvent] = []
        self.button_held = False
        self._button_pulse_end_ms: int | None = None

        self.state = BOOT
        self.state_since = 0
        self.end_at = 0
        self.preset_minutes = 0
        self.last_frame_key = 0xFFFFFFFF
        self.hold_at = 0
        self.hold_done = False
        self.button_last_read = False
        self.button_stable = False
        self.button_last_read_at = 0
        self.relay_on = False
        self.led_phase = -1
        self.led_on = False
        self.cfg = self.read_preset_index()
        self._last_cfg_reported = self.cfg
        self._last_countdown_shown = 0xFFFF

        # setup(): relay off, pin modes, button state, then enterState(BOOT).
        self.button_last_read = self._button_raw_pressed()
        self.button_stable = self.button_last_read
        self.button_last_read_at = 0
        self.enter_state(BOOT, self.millis())

        if self.config.simulation:
            message = (
                f"Setup: ArdTimer {self.config.version}. "
                f"State = BOOT. Simulation mode: preset = "
                f"{self.config.sim_preset_minutes} min, auto-start after "
                f"{self.config.sim_auto_start_ms} ms idle."
            )
        else:
            message = (
                f"Setup: ArdTimer {self.config.version}. "
                f"State = BOOT. Preset = "
                f"{self.preset_minutes_for(self.cfg)} min from "
                f"jumpers D7..D5 = {self.cfg:03b}."
            )
        self.emit("setup", message)

    def step_loop(self) -> None:
        """Run one loop() call and then advance by one virtual loop step."""

        self._loop_once()
        self.loop_count += 1
        self.sim_ms += self.config.loop_step_ms

    def run_loops(self, count: int) -> None:
        for _ in range(count):
            self.step_loop()

    def debug_variables(self) -> tuple[tuple[str, object], ...]:
        """Return firmware variables in a stable order for the debugger."""

        now = self.millis()
        return (
            ("state", self.state),
            ("stateSince", self.state_since),
            ("endAt", self.end_at),
            ("presetMinutes", self.preset_minutes),
            ("lastFrameKey", self.last_frame_key),
            ("holdAt", self.hold_at),
            ("holdDone", self.hold_done),
            ("button.stable", self.button_stable),
            ("button.lastRead", self.button_last_read),
            ("button.lastReadAt", self.button_last_read_at),
            ("cfg", self.cfg),
            ("remaining", self.remaining_seconds(now)),
            ("relayOn", self.relay_on),
            ("ledOn", self.led_on),
            ("idlePage", self.idle_label_page(now)),
        )

    def _loop_once(self) -> None:
        now = self.millis()
        ev = self.poll_button(now)
        cfg = self.read_preset_index()
        self.cfg = cfg

        if cfg != self._last_cfg_reported:
            self._last_cfg_reported = cfg
            if self.config.simulation:
                self.emit(
                    "jumper",
                    f"Jumpers D7..D5 = {cfg:03b}. "
                    "The simulation ignores the jumpers.",
                )
            else:
                self.emit(
                    "jumper",
                    f"Jumpers D7..D5 = {cfg:03b}. "
                    f"Preset = {self.config.preset_minutes[cfg]} min.",
                )

        if self.state == BOOT:
            if self._elapsed(now, self.state_since) >= self.config.boot_ms:
                self.enter_state(IDLE, now)

        elif self.state == IDLE:
            if ev == BTN_PRESS or self.sim_auto_start(now):
                if ev != BTN_PRESS and self.config.simulation:
                    self.emit(
                        "simulation",
                        f"No press for {self.config.sim_auto_start_ms} ms. "
                        "Simulated Start.",
                    )
                self.preset_minutes = self.preset_minutes_for(cfg)
                self.end_at = (
                    now + self.preset_minutes * 60000
                ) & UINT32_MASK
                self.enter_state(RUNNING, now)

        elif self.state == RUNNING:
            if self.remaining_seconds(now) == 0:
                self.enter_state(ALARM, now)
                self.relay_write(True)
            else:
                if ev == BTN_PRESS:
                    self.hold_at = now
                    self.hold_done = False
                if (
                    not self.hold_done
                    and self.button_stable
                    and self._elapsed(now, self.hold_at)
                    >= self.config.long_press_ms
                ):
                    self.hold_done = True
                    self.emit("button", "Long press. Reset to 0:00.")
                    self.enter_state(IDLE, now)
                elif ev == BTN_RELEASE and not self.hold_done:
                    self.hold_done = True
                    self.add_minute(now)

        elif self.state == ALARM:
            if (
                self._elapsed(now, self.state_since)
                >= self.config.relay_ms
                or ev == BTN_PRESS
            ):
                self.relay_write(False)
                self.enter_state(IDLE, now)

        self.status_led(self.state, now)

        phase = (
            ((now // self.config.blink_ms) & 1)
            if self.state == ALARM
            else 0
        )
        page = (
            self.idle_label_page(now)
            if self.state == IDLE
            else 0
        )
        shown = (
            self.remaining_seconds(now)
            if self.state == RUNNING
            else 0
        )
        key = (
            (STATE_INDEX[self.state] << 24)
            | (cfg << 20)
            | (shown << 8)
            | (page << 1)
            | phase
        ) & UINT32_MASK

        if (
            self.state == RUNNING
            and shown != self._last_countdown_shown
        ):
            self._last_countdown_shown = shown
            self.emit(
                "countdown",
                f"Countdown = {self._time_text(shown)}.",
            )

        if key != self.last_frame_key:
            self.last_frame_key = key

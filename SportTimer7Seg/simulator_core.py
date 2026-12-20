"""Behavioral model of the SportTimer7Seg.ino firmware.

The model translates setup() and loop() into Python. It uses virtual time and
does not execute the C++ code. The simulator reads the constants and lookup
tables from SportTimer7Seg.ino and the build value from build_version.h.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import re
from typing import NamedTuple


FIRMWARE_FILE = Path(__file__).with_name("SportTimer7Seg.ino")
BUILD_VERSION_FILE = Path(__file__).with_name("build_version.h")

LOW = 0
HIGH = 1
UINT_MASK = 0xFFFF
MILLIS_MASK = 0xFFFFFFFF


class Color(NamedTuple):
    """One CRGB value in the FastLED working buffer."""

    r: int
    g: int
    b: int


BLACK = Color(0, 0, 0)
BLUE = Color(0, 0, 255)
GREEN = Color(0, 255, 0)
RED = Color(255, 0, 0)
WHITE = Color(255, 255, 255)
YELLOW = Color(255, 255, 0)


@dataclass(frozen=True)
class FirmwareConfig:
    """Values that the simulator reads from the Arduino project."""

    num_leds: int
    seg_leds: int
    digit_leds: int
    led_pin: int
    relay_pin: int
    minus_pin: int
    plus_pin: int
    start_pin: int
    reset_pin: int
    jumper_pins: tuple[int, int, int, int]
    loop_delay_ms: int
    version_step_ms: int
    version_post_delay_ms: int
    debounce_ms: int
    alarm_duration_ms: int
    expired_display_ms: int
    version_min_display_ms: int
    version_color_ms: int
    version_colors: tuple[Color, ...]
    version_color_names: tuple[str, ...]
    idle_brightness: int
    run_brightness: int
    timer_max_minutes: tuple[int, ...]
    segments_for_digit: tuple[int, ...]
    build_version: int
    digit_on_ms: int
    digit_off_ms: int


@dataclass(frozen=True)
class SimEvent:
    """One timestamped entry for the debugger event log."""

    time_ms: int
    kind: str
    message: str


_COMMENT_RE = re.compile(r"/\*.*?\*/|//[^\n]*", re.DOTALL)
_VERSION_COLOR_RE = re.compile(
    r"CRGB\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)\s*,?\s*"
    r"(?://\s*([A-Za-z][A-Za-z0-9 ]*))?"
)


def _strip_comments(source: str) -> str:
    """Remove C comments and keep the line count stable."""

    return _COMMENT_RE.sub(lambda match: "\n" * match.group(0).count("\n"), source)


def _require_int(source: str, pattern: str, label: str) -> int:
    match = re.search(pattern, source, re.MULTILINE)
    if match is None:
        raise ValueError(f"Cannot read {label} from {FIRMWARE_FILE.name}.")
    return int(match.group(1))


def _define_int(source: str, name: str) -> int:
    return _require_int(
        source,
        rf"^[ \t]*#define[ \t]+{re.escape(name)}[ \t]+(\d+)\b",
        f"#define {name}",
    )


def _const_int(source: str, name: str) -> int:
    return _require_int(
        source,
        rf"\b{re.escape(name)}\s*=\s*(\d+)(?:UL|U|L)?\s*;",
        name,
    )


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


def _parse_segment_masks(block: str) -> tuple[int, ...]:
    entries = [entry.strip() for entry in block[1:-1].split(",")]
    entries = [entry for entry in entries if entry]
    if len(entries) != 16:
        raise ValueError("SEGMENTS_FOR_DIGIT must have 16 entries.")
    masks = []
    for entry in entries:
        bits = re.findall(r"1\s*<<\s*(\d+)", entry)
        if not bits:
            raise ValueError(f"Cannot read the segment mask: {entry}.")
        mask = 0
        for bit in bits:
            mask |= 1 << int(bit)
        masks.append(mask)
    return tuple(masks)


def _parse_version_colors(raw_source: str, count: int) -> tuple[tuple[Color, ...], tuple[str, ...]]:
    block = _find_block(raw_source, "VERSION_COLORS[VERSION_COLOR_COUNT]")
    matches = _VERSION_COLOR_RE.findall(block)
    colors = tuple(Color(int(r), int(g), int(b)) for r, g, b, _name in matches)
    names = tuple(
        (name.strip() if name and name.strip() else f"Color {index + 1}")
        for index, (_r, _g, _b, name) in enumerate(matches)
    )
    if len(colors) != count:
        raise ValueError("VERSION_COLORS does not match VERSION_COLOR_COUNT.")
    return colors, names


def _load_build_version(path: Path) -> int:
    try:
        source = path.read_text(encoding="utf-8")
    except OSError:
        return 0
    match = re.search(
        r"^[ \t]*#define[ \t]+BUILD_VERSION[ \t]+(0x[0-9A-Fa-f]+|\d+)\b",
        source,
        re.MULTILINE,
    )
    if match is None:
        return 0
    return int(match.group(1), 0) & UINT_MASK


def load_firmware_config(
    path: str | Path = FIRMWARE_FILE,
    build_version_path: str | Path = BUILD_VERSION_FILE,
) -> FirmwareConfig:
    """Read the model constants and lookup tables from the Arduino project."""

    source_path = Path(path)
    raw_source = source_path.read_text(encoding="utf-8")
    source = _strip_comments(raw_source)

    num_leds = _define_int(source, "NUM_LEDS")
    seg_leds = _const_int(source, "SEG_LEDS")
    digit_leds = seg_leds * 7
    if num_leds != digit_leds * 4 + 2:
        raise ValueError(
            "NUM_LEDS must be 4 digits plus 2 dots. "
            f"The sketch has {num_leds} LEDs."
        )

    def delay_values(text: str) -> list[int]:
        return [
            int(match.group(1))
            for match in re.finditer(r"\bdelay\s*\(\s*(\d+)\s*\)\s*;", text)
        ]

    delays = delay_values(source)
    if not delays:
        raise ValueError("Cannot read the loop delay.")
    loop_delay_ms = delays[-1]

    version_anchor = source.find("minDisplayMs")
    version_delays = (
        delay_values(source[version_anchor:]) if version_anchor >= 0 else []
    )
    if len(version_delays) < 2:
        raise ValueError("Cannot read the version display delays.")
    version_step_ms = version_delays[0]
    version_post_delay_ms = version_delays[1]

    timer_max_minutes = _parse_int_row(
        _find_block(source, "timerMaxMinutes[]"), "timerMaxMinutes"
    )
    if len(timer_max_minutes) != 16:
        raise ValueError("timerMaxMinutes must have 16 entries.")

    segments_for_digit = _parse_segment_masks(
        _find_block(source, "SEGMENTS_FOR_DIGIT[16]")
    )

    version_color_count = _const_int(source, "VERSION_COLOR_COUNT")
    version_colors, version_color_names = _parse_version_colors(
        raw_source, version_color_count
    )

    return FirmwareConfig(
        num_leds=num_leds,
        seg_leds=seg_leds,
        digit_leds=digit_leds,
        led_pin=_define_int(source, "LED_PIN"),
        relay_pin=_define_int(source, "RELAY_PIN"),
        minus_pin=_define_int(source, "BTN_MINUS"),
        plus_pin=_define_int(source, "BTN_PLUS"),
        start_pin=_define_int(source, "BTN_START"),
        reset_pin=_define_int(source, "BTN_RESET"),
        jumper_pins=(
            _define_int(source, "JUMP_D0"),
            _define_int(source, "JUMP_D1"),
            _define_int(source, "JUMP_D2"),
            _define_int(source, "JUMP_D3"),
        ),
        loop_delay_ms=loop_delay_ms,
        version_step_ms=version_step_ms,
        version_post_delay_ms=version_post_delay_ms,
        debounce_ms=_const_int(source, "DEBOUNCE_MS"),
        alarm_duration_ms=_const_int(source, "ALARM_DURATION_MS"),
        expired_display_ms=_const_int(source, "EXPIRED_DISPLAY_MS"),
        version_min_display_ms=_const_int(source, "minDisplayMs"),
        version_color_ms=_const_int(source, "colorMs"),
        version_colors=version_colors,
        version_color_names=version_color_names,
        idle_brightness=_const_int(source, "idleBrightness"),
        run_brightness=_const_int(source, "runBrightness"),
        timer_max_minutes=timer_max_minutes,
        segments_for_digit=segments_for_digit,
        build_version=_load_build_version(Path(build_version_path)),
        digit_on_ms=_const_int(source, "DIGIT_ON_MS"),
        digit_off_ms=_const_int(source, "DIGIT_OFF_MS"),
    )


class SimulatorCore:
    """Run SportTimer7Seg.ino with virtual milliseconds.

    Call reset() to run setup(). Call step_loop() to run one loop() call. The
    version display is a blocking loop in the firmware. The model steps it in
    50 ms slices so that the color and brightness sequence stays visible.
    """

    BUTTON_NAMES = ("minus", "plus", "start", "reset")

    def __init__(
        self,
        firmware_path: str | Path = FIRMWARE_FILE,
        build_version_path: str | Path = BUILD_VERSION_FILE,
        jumper_bits: int = 0,
    ) -> None:
        self.config = load_firmware_config(firmware_path, build_version_path)
        self.jumper_bits = jumper_bits & 0x0F
        self.reset()

    # ------------------------------------------------------------------
    # Arduino runtime and input devices
    # ------------------------------------------------------------------

    def _millis(self) -> int:
        return self.sim_ms & MILLIS_MASK

    @staticmethod
    def _elapsed(now: int, since: int) -> int:
        return (now - since) & MILLIS_MASK

    def _read_jumpers(self) -> int:
        return self.config.timer_max_minutes[self.jumper_bits & 0x0F]

    def set_jumpers(self, bits: int) -> None:
        """Set the physical D3..D6 jumper bits. Setup applies the bits."""

        self.jumper_bits = int(bits) & 0x0F

    def _button_pressed(self, name: str) -> bool:
        pulse_end = self._pulse_end_ms.get(name)
        if pulse_end is not None and self.sim_ms >= pulse_end:
            self._pulse_end_ms[name] = None
        return self.button_holds.get(name, False) or self._pulse_end_ms.get(name) is not None

    def set_button_held(self, name: str, held: bool) -> None:
        """Set one button input. A held button reads LOW."""

        if name not in self.BUTTON_NAMES:
            raise ValueError(f"Unknown button: {name}.")
        self.button_holds[name] = bool(held)
        self._pulse_end_ms[name] = None

    def pulse_button(self, name: str, duration_ms: int) -> None:
        """Hold one button at LOW for duration_ms of virtual time."""

        if name not in self.BUTTON_NAMES:
            raise ValueError(f"Unknown button: {name}.")
        if duration_ms <= 0:
            raise ValueError("The button pulse duration must be greater than 0 ms.")
        self._pulse_end_ms[name] = self.sim_ms + int(duration_ms)

    def clear_buttons(self) -> None:
        self.button_holds = {name: False for name in self.BUTTON_NAMES}
        self._pulse_end_ms = {name: None for name in self.BUTTON_NAMES}

    def _button_label(self, name: str) -> str:
        labels = {
            "minus": f"-1 min (D{self.config.minus_pin})",
            "plus": f"+1 min (D{self.config.plus_pin})",
            "start": f"START (D{self.config.start_pin})",
            "reset": f"RESET (D{self.config.reset_pin})",
        }
        return labels[name]

    def _emit(self, kind: str, message: str) -> None:
        self.events.append(SimEvent(self.sim_ms, kind, message))

    def _read_button_pressed(self, name: str) -> bool:
        """Translate readButtonPressed() for one debounced button."""

        pressed = self._button_pressed(name)
        now = self._millis()
        if pressed != self._raw_button.get(name, False):
            self._raw_button[name] = pressed
            if pressed:
                self._emit("button", f"{self._button_label(name)} pressed (LOW).")
            else:
                self._emit("button", f"{self._button_label(name)} released (HIGH).")

        reported = self._button_reported.get(name, False)
        if pressed:
            if not reported and self._elapsed(now, self._button_time.get(name, 0)) > self.config.debounce_ms:
                self._button_reported[name] = True
                self._button_time[name] = now
                return True
        else:
            if not reported and self._button_was_pressed.get(name, False):
                self._emit(
                    "warning",
                    f"The {self._button_label(name)} press ends before the firmware accepts it. "
                    f"The debounce time is {self.config.debounce_ms} ms.",
                )
            self._button_reported[name] = False
            self._button_time[name] = now
        self._button_was_pressed[name] = pressed
        return False

    # ------------------------------------------------------------------
    # Simulated FastLED and 7-segment display functions
    # ------------------------------------------------------------------

    def _apply_show(self, brightness: int) -> None:
        self.brightness = max(0, min(255, int(brightness)))
        self.shown = tuple(self.leds)

    def _clear_all(self) -> None:
        for index in range(self.config.num_leds):
            self.leds[index] = BLACK

    def _set_segment_leds(self, digit_index: int, segment_index: int, color: Color) -> None:
        start = digit_index * self.config.digit_leds + segment_index * self.config.seg_leds
        for offset in range(self.config.seg_leds):
            index = start + offset
            if index < self.config.num_leds:
                self.leds[index] = color

    def _show_digit(self, digit_index: int, value: int, color: Color) -> None:
        mask = self.config.segments_for_digit[int(value) & 0x0F]
        for segment in range(7):
            self._set_segment_leds(
                digit_index,
                segment,
                color if mask & (1 << segment) else BLACK,
            )

    def _set_dots(self, color: Color, on: bool) -> None:
        self.leds[self.config.num_leds - 2] = color if on else BLACK
        self.leds[self.config.num_leds - 1] = color if on else BLACK

    def _display_time(self, total_seconds: int, digit_color: Color, dots_on: bool) -> None:
        if total_seconds < 0:
            total_seconds = 0
        minutes = total_seconds // 60
        seconds = total_seconds % 60
        d0 = (minutes // 10) % 10
        d1 = minutes % 10
        d2 = (seconds // 10) % 10
        d3 = seconds % 10

        if minutes < 10:
            for segment in range(7):
                self._set_segment_leds(3, segment, BLACK)
        else:
            self._show_digit(3, d0, digit_color)
        self._show_digit(2, d1, digit_color)
        self._show_digit(1, d2, digit_color)
        self._show_digit(0, d3, digit_color)
        self._set_dots(RED, dots_on)

    def _display_seconds_only(self, seconds: int, digit_color: Color) -> None:
        if seconds < 0:
            seconds = 0
        s_tens = (seconds // 10) % 10
        s_units = seconds % 10
        for segment in range(7):
            self._set_segment_leds(3, segment, BLACK)
            self._set_segment_leds(2, segment, BLACK)
        self._show_digit(1, s_tens, digit_color)
        self._show_digit(0, s_units, digit_color)

    def _display_hex_version(self, value: int, color: Color) -> None:
        self._show_digit(3, (value >> 12) & 0xF, color)
        self._show_digit(2, (value >> 8) & 0xF, color)
        self._show_digit(1, (value >> 4) & 0xF, color)
        self._show_digit(0, value & 0xF, color)

    def _display_single_digit(self, seconds: int, digit_color: Color) -> None:
        if seconds < 0:
            seconds = 0
        for segment in range(7):
            self._set_segment_leds(3, segment, BLACK)
            self._set_segment_leds(2, segment, BLACK)
            self._set_segment_leds(1, segment, BLACK)
        self._show_digit(0, seconds % 10, digit_color)

    # ------------------------------------------------------------------
    # Timer and relay functions
    # ------------------------------------------------------------------

    def _active_beep(self, duration_ms: int) -> None:
        self.relay_pin = True
        self.activeBeepEnd = self._millis() + duration_ms
        self._emit(
            "relay_on",
            f"Relay ON (D{self.config.relay_pin}). Alarm duration = {duration_ms} ms.",
        )

    def do_plus(self) -> None:
        if self.running:
            self.currentSeconds += 60
            if self.currentSeconds > 99 * 60 + 59:
                self.currentSeconds = 99 * 60 + 59
            self._emit(
                "button",
                f"+1 min accepted. Countdown = {self.timer_text()}.",
            )
        else:
            if self.maxMinutes < 99:
                self.maxMinutes += 1
            self.displayMinutes = self.maxMinutes
            self._emit(
                "button",
                f"+1 min accepted. maxMinutes = {self.maxMinutes}.",
            )

    def do_minus(self) -> None:
        if self.running:
            self.currentSeconds -= 60
            if self.currentSeconds < 0:
                self.currentSeconds = 0
            self._emit(
                "button",
                f"-1 min accepted. Countdown = {self.timer_text()}.",
            )
        else:
            if self.maxMinutes > 1:
                self.maxMinutes -= 1
            self.displayMinutes = self.maxMinutes
            self._emit(
                "button",
                f"-1 min accepted. maxMinutes = {self.maxMinutes}.",
            )

    def start_timer(self) -> None:
        self.running = True
        self.currentSeconds = self.maxMinutes * 60
        self.lastSecondTick = self._millis()
        self.inExpiredDisplay = False
        self.activeBeepEnd = 0
        self.relay_pin = False
        self._emit(
            "button",
            f"START accepted. Countdown = {self.timer_text()} "
            f"(maxMinutes = {self.maxMinutes}).",
        )

    def reset_timer(self) -> None:
        self.running = False
        self.currentSeconds = 0
        self.maxMinutes = self.jumperDefaultMinutes
        if self.maxMinutes < 1:
            self.maxMinutes = 1
        if self.maxMinutes > 99:
            self.maxMinutes = 99
        self.displayMinutes = self.maxMinutes
        self.inExpiredDisplay = False
        self.activeBeepEnd = 0
        self.relay_pin = False
        self._emit(
            "button",
            f"RESET accepted. Timer stopped. maxMinutes = {self.maxMinutes}.",
        )

    # ------------------------------------------------------------------
    # Version display
    # ------------------------------------------------------------------

    def _version_condition(self, now: int) -> bool:
        return (
            self._button_pressed("start") and self._button_pressed("reset")
        ) or self._elapsed(now, self.version_start_ms) < self.config.version_min_display_ms

    def _start_version_display(self, now: int) -> None:
        self.version_active = True
        self.version_start_ms = now
        self.version_color_index = -1
        self.version_step_count = 0
        self.version_brightness = self.config.run_brightness
        self._emit(
            "version",
            f"Version display starts: 0x{self.config.build_version:04X}. "
            f"Minimum latch = {self.config.version_min_display_ms} ms.",
        )
        self._version_step()

    def _version_step(self) -> None:
        now = self._millis()
        if not self._version_condition(now):
            self.version_active = False
            self._emit(
                "version",
                "Version display ends. The timer display resumes.",
            )
            self.sim_ms += self.config.version_post_delay_ms
            self._finish_loop(self._millis())
            self.sim_ms += self.config.loop_delay_ms
            return

        elapsed = self._elapsed(now, self.version_start_ms)
        color_index = (elapsed // self.config.version_color_ms) % len(
            self.config.version_colors
        )
        color_elapsed = elapsed % self.config.version_color_ms
        position = color_elapsed / self.config.version_color_ms
        envelope = 1.0 - abs(2.0 * position - 1.0)
        base = 1.0 / 3.0
        brightness = int(
            self.config.run_brightness * (base + envelope * (1.0 - base)) + 0.5
        )
        if brightness < 1:
            brightness = 1
        self.version_brightness = brightness

        color = self.config.version_colors[color_index]
        color_name = self.config.version_color_names[color_index]
        if color_index != self.version_color_index:
            self.version_color_index = color_index
            self._emit(
                "version",
                f"Version color {color_index + 1}/{len(self.config.version_colors)}: "
                f"{color_name} (CRGB({color.r}, {color.g}, {color.b})).",
            )

        self._clear_all()
        self._display_hex_version(self.config.build_version, color)
        self._set_dots(BLACK, False)
        self._apply_show(brightness)
        self.version_step_count += 1
        self.sim_ms += self.config.version_step_ms

    # ------------------------------------------------------------------
    # Reset and main loop
    # ------------------------------------------------------------------

    def reset(self, jumper_bits: int | None = None) -> None:
        """Run setup() again with virtual time set to zero."""

        if jumper_bits is not None:
            self.jumper_bits = int(jumper_bits) & 0x0F

        self.sim_ms = 0
        self.loop_count = 0
        self.version_step_count = 0
        self.events: list[SimEvent] = []
        self.clear_buttons()
        self._raw_button = {name: False for name in self.BUTTON_NAMES}
        self._button_reported = {name: False for name in self.BUTTON_NAMES}
        self._button_was_pressed = {name: False for name in self.BUTTON_NAMES}
        self._button_time = {name: 0 for name in self.BUTTON_NAMES}

        # Arduino global initializers.
        self.running = False
        self.lastSecondTick = 0
        self.lastBlink = 0
        self.dotBlinkState = False
        self.lastDigitToggle = 0
        self.digitOn = True
        self.jumperDefaultMinutes = 0
        self.maxMinutes = 1
        self.currentSeconds = 0
        self.displayMinutes = 1
        self.idleBrightness = self.config.idle_brightness
        self.runBrightness = self.config.run_brightness
        self.activeBeepEnd = 0
        self.inExpiredDisplay = False
        self.expiredDisplayEnd = 0
        self.relay_pin = False
        self.version_active = False
        self.version_start_ms = 0
        self.version_color_index = -1
        self.version_step_count = 0
        self.version_brightness = self.config.run_brightness
        self.brightness = 0

        self.leds: list[Color] = [BLACK] * self.config.num_leds
        self.shown: tuple[Color, ...] = tuple(self.leds)

        # setup(): read the jumpers and draw the startup screen.
        self.jumperDefaultMinutes = self._read_jumpers()
        if self.jumperDefaultMinutes < 1:
            self.jumperDefaultMinutes = 1
        if self.jumperDefaultMinutes > 99:
            self.jumperDefaultMinutes = 99
        self.maxMinutes = self.jumperDefaultMinutes
        self.displayMinutes = self.maxMinutes

        self._clear_all()
        self._display_time(0, BLUE, False)
        self._set_dots(YELLOW, True)
        self._apply_show(self.idleBrightness)

        self._emit(
            "setup",
            f"Setup: D3..D6 jumper bits = {self.jumper_bits:04b}. "
            f"maxMinutes = {self.maxMinutes}. "
            f"BUILD_VERSION = 0x{self.config.build_version:04X}.",
        )

    def step_loop(self) -> None:
        """Run one normal loop() call, or one version-display slice."""

        if self.version_active:
            self._version_step()
            return
        self._normal_loop()

    def run_loops(self, count: int) -> None:
        for _ in range(count):
            self.step_loop()

    def run_for_ms(self, duration_ms: int) -> None:
        """Advance virtual time by at least duration_ms."""

        if duration_ms < 0:
            raise ValueError("The virtual time duration must not be negative.")
        start = self.sim_ms
        while self.sim_ms - start < duration_ms:
            self.step_loop()

    @property
    def phase(self) -> str:
        if self.version_active:
            return "VERSION"
        if self.inExpiredDisplay:
            return "EXPIRED"
        if self.running:
            if self.currentSeconds <= 9:
                return "LAST 9 s"
            if self.currentSeconds <= 60:
                return "FINAL MINUTE"
            return "COUNTDOWN"
        return "WAITING"

    def timer_text(self) -> str:
        if self.version_active:
            return f"0x{self.config.build_version:04X}"
        if self.inExpiredDisplay:
            return "0:00"
        if self.running:
            minutes = self.currentSeconds // 60
            seconds = self.currentSeconds % 60
            return f"{minutes}:{seconds:02d}"
        if self.loop_count == 0:
            return "0:00"
        return f"{self.displayMinutes}:00"

    def alarm_remaining_ms(self) -> int:
        if self.activeBeepEnd == 0:
            return 0
        return max(0, self.activeBeepEnd - self._millis())

    def debug_variables(self) -> tuple[tuple[str, object], ...]:
        return (
            ("running", self.running),
            ("inExpiredDisplay", self.inExpiredDisplay),
            ("currentSeconds", self.currentSeconds),
            ("maxMinutes", self.maxMinutes),
            ("displayMinutes", self.displayMinutes),
            ("jumperDefaultMinutes", self.jumperDefaultMinutes),
            ("activeBeepEnd", self.activeBeepEnd),
            ("expiredDisplayEnd", self.expiredDisplayEnd),
            ("dotBlinkState", self.dotBlinkState),
            ("lastBlink", self.lastBlink),
            ("lastSecondTick", self.lastSecondTick),
            ("lastBtnReportedMinus", self._button_reported["minus"]),
            ("lastBtnReportedPlus", self._button_reported["plus"]),
            ("lastBtnReportedStart", self._button_reported["start"]),
            ("lastBtnReportedReset", self._button_reported["reset"]),
            ("brightness", self.brightness),
            ("versionActive", self.version_active),
            ("versionStart", self.version_start_ms),
            ("versionColorIndex", self.version_color_index),
            ("versionStepCount", self.version_step_count),
            ("buildVersion", self.config.build_version),
        )

    # ------------------------------------------------------------------
    # Loop implementation
    # ------------------------------------------------------------------

    def _normal_loop(self) -> None:
        self.loop_count += 1
        now = self._millis()

        if self._read_button_pressed("plus"):
            self.do_plus()
        if self._read_button_pressed("minus"):
            self.do_minus()
        if self._read_button_pressed("start"):
            self.start_timer()
        if self._read_button_pressed("reset"):
            self.reset_timer()

        if self._button_reported["start"] and self._button_reported["reset"]:
            self._start_version_display(now)
            return

        self._finish_loop(now)
        self.sim_ms += self.config.loop_delay_ms

    def _finish_loop(self, now: int) -> None:
        if now < self.lastSecondTick:
            self.lastSecondTick = now

        if self.running:
            elapsed_ms = self._elapsed(now, self.lastSecondTick)
            if elapsed_ms >= 1000:
                elapsed_sec = elapsed_ms // 1000
                self.lastSecondTick += elapsed_sec * 1000
                if elapsed_sec >= self.currentSeconds:
                    self.currentSeconds = 0
                else:
                    self.currentSeconds -= int(elapsed_sec)
                self._emit(
                    "countdown",
                    f"Countdown = {self.timer_text()}.",
                )
                if self.currentSeconds <= 0:
                    self.currentSeconds = 0
                    self.running = False
                    self._active_beep(self.config.alarm_duration_ms)
                    self.inExpiredDisplay = True
                    self.expiredDisplayEnd = now + self.config.expired_display_ms
                    self._emit(
                        "state",
                        f"Timer expired. Expired display = {self.config.expired_display_ms} ms.",
                    )

        if self.activeBeepEnd != 0 and now >= self.activeBeepEnd:
            self.relay_pin = False
            self.activeBeepEnd = 0
            self._emit("relay_off", "Relay OFF. Alarm complete.")

        if self._elapsed(now, self.lastBlink) >= 500:
            self.lastBlink = now
            self.dotBlinkState = not self.dotBlinkState

        if self.inExpiredDisplay:
            self._clear_all()
            self._display_time(0, WHITE, True)
            self._set_dots(WHITE, True)
            self._apply_show(self.runBrightness // 2)
            if now >= self.expiredDisplayEnd:
                self.inExpiredDisplay = False
                self.jumperDefaultMinutes = self._read_jumpers()
                if self.jumperDefaultMinutes < 1:
                    self.jumperDefaultMinutes = 1
                if self.jumperDefaultMinutes > 99:
                    self.jumperDefaultMinutes = 99
                self.maxMinutes = self.jumperDefaultMinutes
                self.displayMinutes = self.maxMinutes
                self._emit(
                    "state",
                    f"Expired display ends. maxMinutes = {self.maxMinutes}.",
                )
        elif not self.running:
            self._clear_all()
            self._display_time(self.displayMinutes * 60, BLUE, False)
            self._set_dots(YELLOW, self.dotBlinkState)
            self._apply_show(self.idleBrightness)
        else:
            last_minute = self.currentSeconds <= 60
            self._clear_all()
            if not last_minute:
                self._display_time(self.currentSeconds, GREEN, self.dotBlinkState)
                self._set_dots(RED, self.dotBlinkState)
                self._apply_show(self.runBrightness)
            else:
                if self.currentSeconds <= 9:
                    self._display_single_digit(self.currentSeconds, RED)
                else:
                    self._display_seconds_only(self.currentSeconds, RED)
                self._set_dots(GREEN, self.dotBlinkState)
                self._apply_show(self.runBrightness)

"""Behavioral model of the digit_ws2812.ino firmware.

The model translates setup() and loop() into Python. It uses virtual time and
does not run the C++ code on a microcontroller.

The timing constants, MIN table, LED count, pin numbers, digit positions, and
dg lookup table are read from digit_ws2812.ino each time a SimulatorCore starts.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import re
from typing import NamedTuple


FIRMWARE_FILE = Path(__file__).with_name("digit_ws2812.ino")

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


@dataclass(frozen=True)
class FirmwareConfig:
    """Values that the simulator reads from the Arduino sketch."""

    num_leds: int
    brightness: int
    button_pin: int
    led_pin: int
    relay_pin: int
    loop_delay_ms: int
    count_per_second: int
    debounce_ms: int
    sec_blink_on_ms: int
    sec_blink_off_ms: int
    zero_popup_ms: int
    idle_blink_on_ms: int
    idle_blink_off_ms: int
    idle_dot_blink_on_ms: int
    idle_dot_blink_off_ms: int
    dig1pos: int
    dig2pos: int
    dig3pos: int
    dig4pos: int
    dot1: int
    dot2: int
    min_table: tuple[int, ...]
    dg: tuple[tuple[int, ...], ...]


@dataclass(frozen=True)
class SimEvent:
    """One timestamped entry for the debugger event log."""

    time_ms: int
    kind: str
    message: str


_COMMENT_RE = re.compile(r"/\*.*?\*/|//[^\n]*", re.DOTALL)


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
        rf"\b{re.escape(name)}\s*=\s*(\d+)\s*;",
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


def load_firmware_config(path: str | Path = FIRMWARE_FILE) -> FirmwareConfig:
    """Read the model constants and lookup tables from the Arduino sketch."""

    source_path = Path(path)
    source = _strip_comments(source_path.read_text(encoding="utf-8"))

    num_leds = _define_int(source, "NUM_LEDS")
    if num_leds != 94:
        raise ValueError(
            f"The simulator supports NUM_LEDS = 94. The sketch has {num_leds}."
        )

    loop_delay_ms = _const_int(source, "LOOP_DELAY_MS")
    count_per_second = 1000 // loop_delay_ms
    if count_per_second == 0:
        raise ValueError("LOOP_DELAY_MS must be 1000 ms or less.")

    idle_blink_on_ms = _const_int(source, "IDLE_BLINK_ON_MS")
    idle_blink_off_ms = _const_int(source, "IDLE_BLINK_OFF_MS")

    min_table = _parse_int_row(
        _find_block(source, "MIN_TABLE[16]"), "MIN_TABLE"
    )
    if len(min_table) != 16:
        raise ValueError("MIN_TABLE must have 16 entries.")

    dg_block = _find_block(source, "dg[11][23]")
    rows = re.findall(r"\{([^{}]*)\}", dg_block)
    if len(rows) != 11:
        raise ValueError("dg must have 11 rows.")
    dg: list[tuple[int, ...]] = []
    for row_index, row in enumerate(rows):
        values = _parse_int_row(row, f"dg[{row_index}]")
        if len(values) != 23 or any(value not in (0, 1) for value in values):
            raise ValueError(f"dg[{row_index}] must have 23 binary values.")
        dg.append(values)

    return FirmwareConfig(
        num_leds=num_leds,
        brightness=_define_int(source, "BRIGHTNESS"),
        button_pin=_define_int(source, "BUTTON_PIN"),
        led_pin=_define_int(source, "LED_PIN"),
        relay_pin=_define_int(source, "RELAY_PIN"),
        loop_delay_ms=loop_delay_ms,
        count_per_second=count_per_second,
        debounce_ms=_const_int(source, "DEBOUNCE_MS"),
        sec_blink_on_ms=_const_int(source, "SEC_BLINK_ON_MS"),
        sec_blink_off_ms=_const_int(source, "SEC_BLINK_OFF_MS"),
        zero_popup_ms=_const_int(source, "ZERO_POPUP_MS"),
        idle_blink_on_ms=idle_blink_on_ms,
        idle_blink_off_ms=idle_blink_off_ms,
        idle_dot_blink_on_ms=max(1, idle_blink_on_ms // 4),
        idle_dot_blink_off_ms=max(1, idle_blink_off_ms // 4),
        dig1pos=_define_int(source, "dig1pos"),
        dig2pos=_define_int(source, "dig2pos"),
        dig3pos=_define_int(source, "dig3pos"),
        dig4pos=_define_int(source, "dig4pos"),
        dot1=_define_int(source, "dot1"),
        dot2=_define_int(source, "dot2"),
        min_table=min_table,
        dg=tuple(dg),
    )


class SimulatorCore:
    """Run digit_ws2812.ino with virtual milliseconds.

    Call reset() to run setup(). Call step_loop() to run one loop() call and
    then advance the virtual clock by LOOP_DELAY_MS.
    """

    def __init__(
        self,
        firmware_path: str | Path = FIRMWARE_FILE,
        jumper_bits: int = 0b0100,
    ) -> None:
        self.config = load_firmware_config(firmware_path)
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
        """Return the MIN value for A4..A7. A closed jumper reads as bit 1."""

        return self.config.min_table[self.jumper_bits & 0x0F]

    def _touch_raw(self) -> bool:
        if self._pulse_end_ms is not None and self.sim_ms >= self._pulse_end_ms:
            self._pulse_end_ms = None
        return self.touch_held or self._pulse_end_ms is not None

    def set_touch_held(self, held: bool) -> None:
        """Set the D4 input level and cancel a timed pulse."""

        self.touch_held = bool(held)
        self._pulse_end_ms = None

    def pulse_touch(self, duration_ms: int) -> None:
        """Hold D4 at HIGH for duration_ms of virtual time."""

        if duration_ms <= 0:
            raise ValueError("The touch pulse duration must be greater than 0 ms.")
        self._pulse_end_ms = self.sim_ms + int(duration_ms)

    def _emit(self, kind: str, message: str) -> None:
        self.events.append(SimEvent(self.sim_ms, kind, message))

    @staticmethod
    def _clock_text(minutes: int, seconds: int) -> str:
        return f"{minutes}:{seconds:02d}"

    # ------------------------------------------------------------------
    # Simulated FastLED and display functions
    # ------------------------------------------------------------------

    def _latched_show(self) -> None:
        self.shown = tuple(self.leds)

    def _reset_dots(self) -> None:
        self.leds[self.config.dot1] = BLACK
        self.leds[self.config.dot2] = BLACK

    def _set_dots(self, color: Color) -> None:
        self.leds[self.config.dot1] = color
        self.leds[self.config.dot2] = color

    def reset_digit(self, offset: int) -> None:
        for x in range(23):
            self.leds[offset + x] = BLACK

    def display_digit(
        self, offset: int, digit: int, red: int, green: int, blue: int
    ) -> None:
        """Translate displayDigit() from the sketch."""

        if offset in (self.config.dig3pos, self.config.dig1pos) and digit == 1:
            digit = 10
        color = Color(red, green, blue)
        pattern = self.config.dg[digit]
        for x in range(23):
            self.leds[offset + x] = color if pattern[x] == 1 else BLACK

    def display_waiting_digits(self, digits_on: bool) -> None:
        """Translate displayWaitingDigits() from the sketch."""

        config = self.config
        if not digits_on:
            self.reset_digit(config.dig1pos)
            self.reset_digit(config.dig2pos)
            self.reset_digit(config.dig3pos)
            self.reset_digit(config.dig4pos)
            return

        minutes_tens = self.MIN // 10
        minutes_ones = self.MIN % 10

        self.display_digit(config.dig1pos, 0, 100, 100, 100)
        self.display_digit(config.dig2pos, 0, 100, 100, 100)
        self.display_digit(config.dig3pos, minutes_ones, 100, 100, 100)
        if minutes_tens:
            self.display_digit(config.dig4pos, minutes_tens, 100, 100, 100)
        else:
            self.reset_digit(config.dig4pos)

    def display_time(
        self,
        minutes: int,
        seconds: int,
        sec_blink_on: bool,
        idle_digits_on: bool = True,
    ) -> None:
        """Translate displayTime() from the sketch."""

        config = self.config
        if minutes == 0 and seconds == 0:
            if idle_digits_on:
                self.display_digit(config.dig1pos, 0, 100, 100, 100)
                self.display_digit(config.dig2pos, 0, 100, 100, 100)
                self.display_digit(config.dig3pos, 0, 100, 100, 100)
            else:
                self.reset_digit(config.dig1pos)
                self.reset_digit(config.dig2pos)
                self.reset_digit(config.dig3pos)
            return

        s10 = seconds // 10
        s00 = seconds % 10
        m10 = minutes // 10
        m00 = minutes % 10

        if minutes == 0:
            if seconds <= 20:
                if sec_blink_on:
                    self.display_digit(config.dig1pos, s00, 85, 0, 0)
                    if s10:
                        self.display_digit(config.dig2pos, s10, 85, 0, 0)
                    else:
                        self.reset_digit(config.dig2pos)
                else:
                    self.display_digit(config.dig1pos, s00, 85, 85, 85)
                    if s10:
                        self.display_digit(config.dig2pos, s10, 85, 85, 85)
                    else:
                        self.reset_digit(config.dig2pos)
            else:
                self.display_digit(config.dig1pos, s00, 255, 0, 0)
                if s10:
                    self.display_digit(config.dig2pos, s10, 255, 0, 0)
                else:
                    self.reset_digit(config.dig2pos)
            self.reset_digit(config.dig3pos)
            self.reset_digit(config.dig4pos)
        else:
            self.display_digit(config.dig1pos, s00, 0, 255, 0)
            self.display_digit(config.dig2pos, s10, 0, 255, 0)
            self.display_digit(config.dig3pos, m00, 0, 255, 0)
            if m10:
                self.display_digit(config.dig4pos, m10, 0, 255, 0)
            else:
                self.reset_digit(config.dig4pos)

    # ------------------------------------------------------------------
    # Relay and beep
    # ------------------------------------------------------------------

    def _start_beep(self, duration_ms: int) -> None:
        if self.beepActive:
            self._emit("warning", "Beep request ignored. The relay is ON.")
            return
        self.relay_pin = True
        self.beepStartMillis = self._millis()
        self.beepDurationMs = duration_ms
        self.beepActive = True
        self._emit("relay_on", f"Relay ON. Beep duration = {duration_ms} ms.")

    def beep_remaining_ms(self) -> int:
        if not self.beepActive:
            return 0
        return max(
            0,
            self.beepDurationMs
            - self._elapsed(self._millis(), self.beepStartMillis),
        )

    # ------------------------------------------------------------------
    # Reset and main loop
    # ------------------------------------------------------------------

    def reset(self, jumper_bits: int | None = None) -> None:
        """Run setup() again with virtual time set to zero."""

        config = self.config
        if jumper_bits is not None:
            self.jumper_bits = int(jumper_bits) & 0x0F

        self.sim_ms = 0
        self.loop_count = 0
        self.events: list[SimEvent] = []
        self.touch_held = False
        self._pulse_end_ms: int | None = None

        # Arduino global initializers.
        self.beepActive = False
        self.beepStartMillis = 0
        self.beepDurationMs = 0
        self.lastShortBeepSec = -1
        self.secBlinkState = True
        self.secBlinkLastToggle = 0
        self.secBlinkCurrentDuration = config.sec_blink_on_ms
        self.wasInLast20 = False
        self.zeroPopupActive = False
        self.zeroPopupStartMillis = 0
        self.idleUseBlueMode = False
        self.dotState = False
        self.dotLastToggle = 0
        self.idleBlinkState = False
        self.idleBlinkLastToggle = 0
        self.idleDotState = False
        self.idleDotLastToggle = 0
        self.relay_pin = False

        # setup(): delay(200)
        self.sim_ms += 200
        self.MIN = self._read_jumpers()
        self.leds: list[Color] = [BLACK] * config.num_leds
        self.shown: tuple[Color, ...] = tuple(self.leds)
        self.iMin = self.MIN
        self.iSec = 0
        self.iCount = 0
        self.waitingForStart = True
        self.zeroPopupActive = False

        now = self._millis()
        self.lastRawTouch = HIGH if self._touch_raw() else LOW
        self.debouncedTouch = self.lastRawTouch
        self.lastTouchChange = now

        self.display_waiting_digits(True)
        self.dotLastToggle = now
        self.dotState = False
        self.idleBlinkLastToggle = now
        self.idleBlinkState = True
        self.idleDotLastToggle = now
        self.idleDotState = False

        self._latched_show()
        self._emit(
            "setup",
            f"Setup: MIN = {self.MIN} min from jumper bits "
            f"{self.jumper_bits:04b}. The timer waits for start.",
        )

    def step_loop(self) -> None:
        """Run one loop() call and then the loop delay()."""

        self._loop_once()
        self.loop_count += 1
        self.sim_ms += self.config.loop_delay_ms

    def run_loops(self, count: int) -> None:
        for _ in range(count):
            self.step_loop()

    @property
    def phase(self) -> str:
        if self.zeroPopupActive:
            return "ZERO POPUP"
        if self.waitingForStart:
            return "WAITING"
        if self.iMin == 0 and self.iSec == 0:
            return "ZERO"
        if self.iMin == 0 and self.iSec <= 20:
            return "LAST 20 s"
        if self.iMin == 0:
            return "FINAL MINUTE"
        return "COUNTDOWN"

    def debug_variables(self) -> tuple[tuple[str, object], ...]:
        """Return firmware variables in a stable order for the debugger."""

        return (
            ("MIN", self.MIN),
            ("iMin", self.iMin),
            ("iSec", self.iSec),
            ("iCount", self.iCount),
            ("waitingForStart", self.waitingForStart),
            ("zeroPopupActive", self.zeroPopupActive),
            ("zeroPopupStartMillis", self.zeroPopupStartMillis),
            ("idleUseBlueMode", self.idleUseBlueMode),
            ("beepActive", self.beepActive),
            ("beepStartMillis", self.beepStartMillis),
            ("beepDurationMs", self.beepDurationMs),
            ("lastShortBeepSec", self.lastShortBeepSec),
            ("dotState", self.dotState),
            ("dotLastToggle", self.dotLastToggle),
            ("idleBlinkState", self.idleBlinkState),
            ("idleBlinkLastToggle", self.idleBlinkLastToggle),
            ("idleDotState", self.idleDotState),
            ("idleDotLastToggle", self.idleDotLastToggle),
            ("secBlinkState", self.secBlinkState),
            ("secBlinkLastToggle", self.secBlinkLastToggle),
            ("secBlinkCurrentDuration", self.secBlinkCurrentDuration),
            ("wasInLast20", self.wasInLast20),
            ("lastRawTouch", self.lastRawTouch),
            ("debouncedTouch", self.debouncedTouch),
            ("lastTouchChange", self.lastTouchChange),
        )

    def _loop_once(self) -> None:
        """Translate one loop() call from the sketch."""

        config = self.config
        display_updated = False
        now = self._millis()

        # Idle blink and colon dots.
        if self.waitingForStart:
            duration = (
                config.idle_blink_on_ms
                if self.idleBlinkState
                else config.idle_blink_off_ms
            )
            if self._elapsed(now, self.idleBlinkLastToggle) >= duration:
                self.idleBlinkState = not self.idleBlinkState
                self.idleBlinkLastToggle = now
                self.display_waiting_digits(self.idleBlinkState)
                display_updated = True

            dot_duration = (
                config.idle_dot_blink_on_ms
                if self.idleDotState
                else config.idle_dot_blink_off_ms
            )
            if self._elapsed(now, self.idleDotLastToggle) >= dot_duration:
                self.idleDotState = not self.idleDotState
                self.idleDotLastToggle = now
                display_updated = True

            if self.idleDotState:
                self._set_dots(Color(100, 0, 0))
            else:
                self._reset_dots()
        else:
            want_color_red = self.iMin != 0
            if self.dotState:
                if self._elapsed(now, self.dotLastToggle) >= 500:
                    self._reset_dots()
                    self.dotState = False
                    self.dotLastToggle = now
                    display_updated = True
            else:
                if self._elapsed(now, self.dotLastToggle) >= 500:
                    if want_color_red:
                        self._set_dots(Color(255, 0, 0))
                    else:
                        self._set_dots(Color(0, 255, 0))
                    self.dotState = True
                    self.dotLastToggle = now
                    display_updated = True

        # Count loop iterations.
        if not self.waitingForStart and (self.iMin or self.iSec):
            self.iCount = (self.iCount + 1) & UINT_MASK

        # Sample, debounce, and act on the touch input.
        raw = HIGH if self._touch_raw() else LOW
        if raw != self.lastRawTouch:
            previous_raw = self.lastRawTouch
            self.lastTouchChange = now
            self.lastRawTouch = raw
            self._emit(
                "touch", f"D4 raw input: {'HIGH' if raw == HIGH else 'LOW'}."
            )
            if raw == LOW and previous_raw == HIGH and self.debouncedTouch == LOW:
                self._emit(
                    "warning",
                    "D4 went LOW before touch acceptance. "
                    "The pulse is too short for the debounce time.",
                )
        if self._elapsed(now, self.lastTouchChange) > config.debounce_ms:
            if self.debouncedTouch != raw:
                self.debouncedTouch = raw
                if self.debouncedTouch == HIGH:
                    self.iMin = self.MIN
                    self.iSec = 0
                    self.iCount = 0
                    self.waitingForStart = False
                    self.zeroPopupActive = False
                    self.wasInLast20 = False
                    self.lastShortBeepSec = -1
                    self.dotState = False
                    self.dotLastToggle = now
                    self._reset_dots()
                    self.display_time(self.iMin, self.iSec, True)
                    display_updated = True
                    self._emit(
                        "touch",
                        f"Touch accepted. Countdown starts at "
                        f"{self._clock_text(self.iMin, self.iSec)}.",
                    )
                else:
                    self._emit("touch", "Touch release accepted.")

        # Countdown tick.
        if self.iCount > 0 and self.iCount % config.count_per_second == 0:
            if self.iSec:
                self.iSec -= 1
            else:
                self.iSec = 59
                self.iMin = (self.iMin - 1) & UINT_MASK

            self.display_time(self.iMin, self.iSec, True)
            display_updated = True
            self._emit(
                "countdown",
                f"Countdown = {self._clock_text(self.iMin, self.iSec)}.",
            )

            if self.iMin == 0 and self.iSec > 0 and self.iSec <= 20:
                if self.lastShortBeepSec != self.iSec:
                    self.lastShortBeepSec = self.iSec
            else:
                self.lastShortBeepSec = -1

            if self.iMin == 0 and self.iSec == 0:
                self._latched_show()
                display_updated = False
                self._start_beep(1500)
                self.zeroPopupActive = True
                self.zeroPopupStartMillis = self._millis()
                self.iCount = 0
                self._emit(
                    "popup",
                    f"Zero popup starts. Duration = {config.zero_popup_ms} ms.",
                )

        # Blink the seconds digits in the last 20 seconds.
        in_last20 = self.iMin == 0 and self.iSec > 0 and self.iSec <= 20
        if in_last20 and not self.wasInLast20:
            self.secBlinkState = False
            self.secBlinkLastToggle = self._millis()
            self.secBlinkCurrentDuration = config.sec_blink_off_ms
            self._emit(
                "window",
                "Last 20 s window starts. The seconds digits blink.",
            )
        if in_last20:
            now = self._millis()
            if (
                self._elapsed(now, self.secBlinkLastToggle)
                >= self.secBlinkCurrentDuration
            ):
                self.secBlinkState = not self.secBlinkState
                self.secBlinkLastToggle = now
                self.secBlinkCurrentDuration = (
                    config.sec_blink_on_ms
                    if self.secBlinkState
                    else config.sec_blink_off_ms
                )
            self.display_time(self.iMin, self.iSec, self.secBlinkState)
            display_updated = True
        self.wasInLast20 = in_last20

        # Zero popup.
        if self.zeroPopupActive:
            now = self._millis()
            if self._elapsed(now, self.zeroPopupStartMillis) < config.zero_popup_ms:
                self.display_digit(config.dig1pos, 0, 85, 85, 85)
                self.display_digit(config.dig2pos, 0, 85, 85, 85)
                self.display_digit(config.dig3pos, 0, 85, 85, 85)
                self._set_dots(Color(85, 85, 85))
                display_updated = True
            else:
                self.zeroPopupActive = False
                self.waitingForStart = True
                self.iMin = self.MIN
                self.iSec = 0
                self.iCount = 0
                self.idleUseBlueMode = True
                self.idleBlinkLastToggle = self._millis()
                self.idleBlinkState = True
                self.idleDotLastToggle = self._millis()
                self.idleDotState = False
                self._reset_dots()
                self.display_waiting_digits(True)
                display_updated = True
                self._emit(
                    "popup",
                    f"Zero popup ends. The timer waits at "
                    f"{self._clock_text(self.MIN, 0)}.",
                )

        # Non-blocking beep.
        if self.beepActive:
            if self._elapsed(self._millis(), self.beepStartMillis) >= self.beepDurationMs:
                self.relay_pin = False
                self.beepActive = False
                self._emit(
                    "relay_off",
                    f"Relay OFF. Beep complete after {self.beepDurationMs} ms.",
                )

        if display_updated:
            self._latched_show()

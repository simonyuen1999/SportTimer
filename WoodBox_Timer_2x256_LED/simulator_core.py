"""Behavioral model of the CircuitPython code.py timer.

The model uses virtual time and does not run CircuitPython or the physical
NeoPixel and SSD1306 drivers. It reads the pins, tables, digit bitmaps, blink
markers, display timing, and output settings from code.py.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import re
from typing import NamedTuple


FIRMWARE_FILE = Path(__file__).with_name("code.py")

UINT_MASK = 0xFFFF
MILLIS_MASK = 0xFFFFFFFF


class Color(NamedTuple):
    """One raw NeoPixel RGB value."""

    r: int
    g: int
    b: int


BLACK = Color(0, 0, 0)
WHITE = Color(255, 255, 255)


@dataclass(frozen=True)
class FirmwareConfig:
    """Values that the simulator reads from code.py."""

    num_pixels: int
    num_led: int
    pixel_pin: str
    led_pin: str
    relay_pin: str
    white_pin: str
    black_pin: str
    yellow_pin: str
    option_pins: tuple[str, str, str, str]
    pixels_brightness: float
    led_brightness: float
    pixel_order: str
    oled_width: int
    oled_height: int
    oled_address: int
    oled_reset_pin: str
    i2c_sda_pin: str
    i2c_scl_pin: str
    default_timer: tuple[int, ...]
    default_value: tuple[int, ...]
    digit_bitmaps: tuple[tuple[int, ...], ...]
    blink_markers: tuple[int, ...]
    loop_sleep_ms: int
    beep_sleep_ms: int
    red_below_seconds: int
    red_color: Color
    green_color: Color
    digit_b: int


@dataclass(frozen=True)
class SimEvent:
    """One timestamped entry for the debugger event log."""

    time_ms: int
    kind: str
    message: str


_COMMENT_RE = re.compile(r"/\*.*?\*/|//[^\n]*", re.DOTALL)


def _strip_comments(source: str) -> str:
    """Remove C-style comments. Python comments remain."""

    return _COMMENT_RE.sub(lambda match: "\n" * match.group(0).count("\n"), source)


def _require_int(source: str, pattern: str, label: str) -> int:
    match = re.search(pattern, source, re.MULTILINE | re.DOTALL)
    if match is None:
        raise ValueError(f"Cannot read {label} from {FIRMWARE_FILE.name}.")
    return int(match.group(1))


def _parse_int_list(text: str) -> tuple[int, ...]:
    return tuple(int(token) for token in re.findall(r"-?\d+", text))


def _parse_pin(source: str, name: str) -> str:
    match = re.search(
        rf"^[ \t]*{re.escape(name)}[ \t]*=[ \t]*.*?board\.(GP\d+)",
        source,
        re.MULTILINE,
    )
    if match is None:
        raise ValueError(f"Cannot read {name} from {FIRMWARE_FILE.name}.")
    return match.group(1)


def _parse_bitmaps(source: str) -> tuple[tuple[int, ...], ...]:
    bitmaps = []
    for digit in range(10):
        match = re.search(
            rf"def\s+draw{digit}\s*\(\s*pos\s*\)\s*:\s*"
            rf"for\s+i\s+in\s+\[([^\]]*)\]",
            source,
            re.DOTALL,
        )
        if match is None:
            raise ValueError(f"Cannot read the digit bitmap draw{digit}.")
        values = _parse_int_list(match.group(1))
        if not values or any(value < 0 or value > 127 for value in values):
            raise ValueError(f"draw{digit} must contain indexes 0 to 127.")
        bitmaps.append(values)
    return tuple(bitmaps)


def _build_logical_to_chain(num_pixels: int) -> tuple[int, ...]:
    """Return the chain index for each 32 x 16 logical position.

    The mapping follows dotOn2Panel() and dot() in code.py. The dot() function
    uses a reversed row and a serpentine column. The left panel call produces
    negative indexes in Python; normalize them with modulo num_pixels.
    """

    mapping = []
    for logical in range(num_pixels):
        row32 = logical // 32
        col32 = logical % 32
        right_offset = row32 * 16
        left_offset = (row32 + 1) * 16
        if col32 < 16:
            panel_index = logical - right_offset
        else:
            panel_index = logical + 256 - left_offset

        row = panel_index // 16
        col = panel_index % 16
        real_row = 15 - row
        base = real_row * 16
        if real_row % 2 == 1:
            real_pos = base + 15 - col
        else:
            real_pos = base + col
        mapping.append(real_pos % num_pixels)
    return tuple(mapping)


LOGICAL_TO_CHAIN = _build_logical_to_chain(512)
CHAIN_TO_LOGICAL = tuple(
    LOGICAL_TO_CHAIN.index(index) for index in range(512)
)


def load_firmware_config(path: str | Path = FIRMWARE_FILE) -> FirmwareConfig:
    """Read the model constants and lookup tables from code.py."""

    source_path = Path(path)
    source = source_path.read_text(encoding="utf-8")

    num_pixels = _require_int(
        source, r"^[ \t]*num_pixels[ \t]*=[ \t]*(\d+)", "num_pixels"
    )
    num_led = _require_int(
        source, r"^[ \t]*num_led[ \t]*=[ \t]*(\d+)", "num_led"
    )
    if num_pixels != 512:
        raise ValueError(f"The simulator supports num_pixels = 512. The code has {num_pixels}.")
    if num_led != 7:
        raise ValueError(f"The simulator supports num_led = 7. The code has {num_led}.")

    default_timer = _parse_int_list(
        re.search(r"defaultTimer\s*=\s*\[([^\]]*)\]", source).group(1)
    )
    default_value = _parse_int_list(
        re.search(r"defaultValue\s*=\s*\[([^\]]*)\]", source).group(1)
    )
    if len(default_timer) != 16 or len(default_value) != 16:
        raise ValueError("defaultTimer and defaultValue must have 16 entries.")

    bitmaps = _parse_bitmaps(source)

    blink_match = re.search(
        r"def\s+blinking\s*\([^)]*\)\s*:(.*?)(?=\ndef\s|\Z)",
        source,
        re.DOTALL,
    )
    if blink_match is None:
        raise ValueError("Cannot read blinking().")
    marker_match = re.search(r"for\s+i\s+in\s+\[([^\]]*)\]", blink_match.group(1))
    if marker_match is None:
        raise ValueError("Cannot read the blink marker indexes.")
    blink_markers = _parse_int_list(marker_match.group(1))

    brightness_values = [
        float(value)
        for value in re.findall(r"brightness\s*=\s*([0-9.]+)", source)
    ]
    if len(brightness_values) < 2:
        raise ValueError("Cannot read the NeoPixel brightness values.")

    sleep_values = [
        float(value)
        for value in re.findall(r"time\.sleep\s*\(\s*([0-9.]+)\s*\)", source)
    ]
    if len(sleep_values) < 2:
        raise ValueError("Cannot read the beep and loop sleep values.")

    color_match = re.search(
        r"if\s+timer\s*<\s*(\d+)\s+and\s+timer\s*>\s*0\s*:\s*\n"
        r"\s*d_r\s*=\s*(\d+)\s*\n\s*d_g\s*=\s*(\d+)\s*\n\s*"
        r"else\s*:\s*\n\s*d_r\s*=\s*(\d+)\s*\n\s*d_g\s*=\s*(\d+)",
        source,
    )
    if color_match is None:
        raise ValueError("Cannot read the digit color threshold and values.")
    red_below_seconds = int(color_match.group(1))
    red_color = Color(int(color_match.group(2)), int(color_match.group(3)), 0)
    green_color = Color(int(color_match.group(4)), int(color_match.group(5)), 0)

    d_b_match = re.search(r"^[ \t]*d_b[ \t]*=[ \t]*(\d+)", source, re.MULTILINE)
    digit_b = int(d_b_match.group(1)) if d_b_match else 0

    oled_match = re.search(
        r"SSD1306_I2C\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*i2c\s*,\s*"
        r"addr\s*=\s*0x([0-9A-Fa-f]+)\s*,\s*reset\s*=\s*reset_pin\s*\)",
        source,
    )
    if oled_match is None:
        raise ValueError("Cannot read the SSD1306 size and address.")
    i2c_match = re.search(
        r"i2c\s*=\s*busio\.I2C\s*\(\s*scl\s*=\s*board\.(GP\d+)\s*,\s*"
        r"sda\s*=\s*board\.(GP\d+)\s*\)",
        source,
    )
    if i2c_match is None:
        raise ValueError("Cannot read the I2C pins.")

    order_match = re.search(r"ORDER\s*=\s*neopixel\.(\w+)", source)
    if order_match is None:
        raise ValueError("Cannot read ORDER.")

    return FirmwareConfig(
        num_pixels=num_pixels,
        num_led=num_led,
        pixel_pin=_parse_pin(source, "pixel_pin"),
        led_pin=_parse_pin(source, "led_pin"),
        relay_pin=_parse_pin(source, "relSound"),
        white_pin=_parse_pin(source, "but7Min"),
        black_pin=_parse_pin(source, "butStop"),
        yellow_pin=_parse_pin(source, "butAdd"),
        option_pins=(
            _parse_pin(source, "opt0"),
            _parse_pin(source, "opt1"),
            _parse_pin(source, "opt2"),
            _parse_pin(source, "opt3"),
        ),
        pixels_brightness=brightness_values[0],
        led_brightness=brightness_values[1],
        pixel_order=order_match.group(1),
        oled_width=int(oled_match.group(1)),
        oled_height=int(oled_match.group(2)),
        oled_address=int(oled_match.group(3), 16),
        oled_reset_pin=_parse_pin(source, "reset_pin"),
        i2c_sda_pin=i2c_match.group(2),
        i2c_scl_pin=i2c_match.group(1),
        default_timer=default_timer,
        default_value=default_value,
        digit_bitmaps=bitmaps,
        blink_markers=blink_markers,
        loop_sleep_ms=int(round(sleep_values[-1] * 1000)),
        beep_sleep_ms=int(round(sleep_values[0] * 1000)),
        red_below_seconds=red_below_seconds,
        red_color=red_color,
        green_color=green_color,
        digit_b=digit_b,
    )


class SimulatorCore:
    """Run code.py with virtual milliseconds.

    A normal loop advances by loop_sleep_ms. The buzzer branch sleeps for
    beep_sleep_ms and then for loop_sleep_ms. The model splits that blocking
    time into one-second slices so the relay state stays visible.
    """

    BUTTON_NAMES = ("white", "black", "yellow")

    def __init__(
        self,
        firmware_path: str | Path = FIRMWARE_FILE,
        option_bits: int = 0,
    ) -> None:
        self.config = load_firmware_config(firmware_path)
        self.option_bits = option_bits & 0x0F
        self.reset()

    # ------------------------------------------------------------------
    # Virtual runtime and inputs
    # ------------------------------------------------------------------

    def _millis(self) -> int:
        return self.sim_ms & MILLIS_MASK

    @staticmethod
    def _elapsed(now: int, since: int) -> int:
        return (now - since) & MILLIS_MASK

    def _option_from_bits(self, bits: int) -> int:
        return bits & 0x0F

    def _opt_values(self) -> tuple[int, int, int, int]:
        return tuple((self.option_bits >> bit) & 1 for bit in range(4))

    def set_option_bits(self, bits: int) -> None:
        """Set the physical option inputs. code.py reads them in startup."""

        self.option_bits = int(bits) & 0x0F

    def _button_pressed(self, name: str) -> bool:
        pulse_end = self._pulse_end_ms.get(name)
        if pulse_end is not None and self.sim_ms >= pulse_end:
            self._pulse_end_ms[name] = None
        return bool(self.button_holds.get(name, False)) or self._pulse_end_ms.get(name) is not None

    def set_button_held(self, name: str, held: bool) -> None:
        if name not in self.BUTTON_NAMES:
            raise ValueError(f"Unknown button: {name}.")
        self.button_holds[name] = bool(held)
        self._pulse_end_ms[name] = None

    def pulse_button(self, name: str, duration_ms: int) -> None:
        if name not in self.BUTTON_NAMES:
            raise ValueError(f"Unknown button: {name}.")
        if duration_ms <= 0:
            raise ValueError("The button pulse duration must be greater than 0 ms.")
        self._pulse_end_ms[name] = self.sim_ms + int(duration_ms)

    def clear_buttons(self) -> None:
        self.button_holds = {name: False for name in self.BUTTON_NAMES}
        self._pulse_end_ms = {name: None for name in self.BUTTON_NAMES}

    def _emit(self, kind: str, message: str) -> None:
        self.events.append(SimEvent(self.sim_ms, kind, message))

    # ------------------------------------------------------------------
    # 512-LED display
    # ------------------------------------------------------------------

    @staticmethod
    def _dot_chain(panel_index: int, num_pixels: int = 512) -> int:
        row = panel_index // 16
        col = panel_index % 16
        real_row = 15 - row
        base = real_row * 16
        if real_row % 2 == 1:
            real_pos = base + 15 - col
        else:
            real_pos = base + col
        return real_pos % num_pixels

    def _dot(self, n: int, color: Color) -> None:
        self.pixels[self._dot_chain(n)] = color

    def _dot_on_2panel(self, n: int, color: Color) -> None:
        row32 = n // 32
        col32 = n % 32
        right_offset = row32 * 16
        left_offset = (row32 + 1) * 16
        if col32 < 16:
            self._dot(n - right_offset, color)
        else:
            self._dot(n + 256 - left_offset, color)

    def _draw_pos(self, n: int, pos: int, color: Color) -> None:
        row = n // 8
        col = n % 8
        pos_offset = 0
        if pos == 1:
            pos_offset = -1
        elif pos == 2:
            pos_offset = 1
        self._dot_on_2panel(row * 32 + col + pos * 8 + pos_offset, color)

    def _draw_digit(self, pos: int, digit: int, color: Color) -> None:
        if 0 <= digit <= 9:
            for index in self.config.digit_bitmaps[digit]:
                self._draw_pos(index, pos, color)

    def _display_clock(self, minutes: int, seconds: int, color: Color) -> None:
        minute_tens = minutes // 10
        if minute_tens > 0:
            self._draw_digit(0, minute_tens, color)
        self._draw_digit(1, minutes % 10, color)
        self._draw_digit(2, seconds // 10, color)
        self._draw_digit(3, seconds % 10, color)

    def _blinking(self, b7led: bool, color: Color, reverse: Color) -> None:
        if self.blink:
            for index in self.config.blink_markers:
                self._dot_on_2panel(index, reverse)
            self.blink = False
        else:
            self.blink = True

        if b7led:
            if self.blink:
                for index in range(6):
                    self.led7[index] = color
            else:
                self.led7[6] = color

    def display_pixels(self) -> tuple[Color, ...]:
        """Return the 32 x 16 display in code.py's logical pixel order."""

        return tuple(self.pixels[LOGICAL_TO_CHAIN[index]] for index in range(512))

    # ------------------------------------------------------------------
    # OLED and serial messages
    # ------------------------------------------------------------------

    def _set_oled(self) -> None:
        if self.timer == 0:
            minutes = self.config.default_timer[self.option]
            lines = (
                ("Time up", 0, 0),
                ("Press button", 0, 15),
                (f"White  = {minutes} min", 0, 25),
                ("Black  = Reset", 0, 35),
                ("Yellow = add 1 min", 0, 45),
            )
        else:
            minutes = self.timer // 60
            seconds = self.timer % 60
            lines = (
                ("Count down timer", 0, 0),
                (f"{minutes} Min {seconds:02d} Sec", 0, 15),
            )
        self.oled_lines = lines

    def _serial_pin_line(self) -> None:
        opt0, opt1, opt2, opt3 = self._opt_values()
        self._emit(
            "serial",
            f"Serial: Pin: {opt3} {opt2} {opt1} {opt0}",
        )

    # ------------------------------------------------------------------
    # Reset and main loop
    # ------------------------------------------------------------------

    def reset(self, option_bits: int | None = None) -> None:
        """Run the startup code again with virtual time set to zero."""

        if option_bits is not None:
            self.option_bits = int(option_bits) & 0x0F

        self.config.num_pixels
        self.sim_ms = 0
        self.loop_count = 0
        self.events: list[SimEvent] = []
        self.clear_buttons()

        self.option = self._option_from_bits(self.option_bits)
        self.timer = 0
        self.bSound = False
        self.blink = True
        self.d_r = 0
        self.d_g = 8
        self.d_b = self.config.digit_b
        self.relay_pin = False
        self.beep_stage = 0
        self.beep_remaining_ms = 0
        self.pixels: list[Color] = [BLACK] * self.config.num_pixels
        self.led7: list[Color] = [BLACK] * self.config.num_led
        self.oled_lines: tuple[tuple[str, int, int], ...] = ()
        self.last_min = 0
        self.last_sec = 0
        self.last_hour = 0

        self._emit(
            "setup",
            f"Startup: option inputs opt3..opt0 = "
            f"{self.option_bits:04b}, option = {self.option}, "
            f"defaultTimer = {self.config.default_timer[self.option]} min, "
            f"defaultValue = {self.config.default_value[self.option]} s. "
            f"OLED = {self.config.oled_width}x{self.config.oled_height}, "
            f"512-LED panels, 7-LED status ring.",
        )

    def step_loop(self) -> None:
        """Run one loop slice.

        A normal loop is one slice. A buzzer loop uses three slices because
        the 2 s relay delay and the 1 s loop delay are split into 1 s parts.
        """

        if self.beep_stage == 1:
            self.sim_ms += self.config.loop_sleep_ms
            self.beep_remaining_ms = max(0, self.beep_remaining_ms - self.config.loop_sleep_ms)
            if self.beep_remaining_ms <= 0:
                self.relay_pin = False
                self.bSound = False
                self.beep_stage = 2
                self._emit("relay_off", "Relay OFF. Buzzer complete.")
            return

        if self.beep_stage == 2:
            self.sim_ms += self.config.loop_sleep_ms
            self._finish_timer_step()
            self.beep_stage = 0
            return

        self._normal_loop()

    def _finish_timer_step(self) -> None:
        self.timer -= 1
        if self.timer == 0:
            self.bSound = True
        elif self.timer < 0:
            self.timer = 0

    def _normal_loop(self) -> None:
        self.loop_count += 1

        white = self._button_pressed("white")
        black = self._button_pressed("black")
        yellow = self._button_pressed("yellow")
        if white:
            self.timer = self.config.default_value[self.option]
            self._emit("button", f"White pressed. timer = {self.timer} s.")
        if black:
            self.timer = 0
            self._emit("button", "Black pressed. timer = 0.")
        if yellow:
            self.timer += 60
            self._emit("button", f"Yellow pressed. timer = {self.timer} s.")

        for index in range(self.config.num_pixels):
            self.pixels[index] = BLACK
        for index in range(self.config.num_led):
            self.led7[index] = BLACK

        if self.config.red_below_seconds > self.timer > 0:
            color = self.config.red_color
            reverse = Color(self.config.red_color.g, self.config.red_color.r, self.d_b)
        else:
            color = self.config.green_color
            reverse = Color(self.config.green_color.g, self.config.green_color.r, self.d_b)
        self.d_r = color.r
        self.d_g = color.g
        self.d_b = color.b if color.b else self.config.digit_b

        minutes = self.timer // 60
        hour = minutes // 60
        seconds = self.timer % 60
        self.last_min = minutes
        self.last_sec = seconds
        self.last_hour = hour

        self._blinking(self.timer > 0, color, reverse)
        self._display_clock(minutes, seconds, color)
        self._set_oled()

        if self.timer == 0:
            self._serial_pin_line()

        if self.timer == 0 and self.bSound:
            self.relay_pin = True
            self.beep_stage = 1
            self.beep_remaining_ms = self.config.beep_sleep_ms - self.config.loop_sleep_ms
            self._emit(
                "relay_on",
                f"Relay ON (GP{self.config.relay_pin}). Buzzer for "
                f"{self.config.beep_sleep_ms} ms. Buttons are ignored during the pulse.",
            )
            self.sim_ms += self.config.loop_sleep_ms
            return

        self.sim_ms += self.config.loop_sleep_ms
        self._finish_timer_step()

    def run_for_ms(self, duration_ms: int) -> None:
        if duration_ms < 0:
            raise ValueError("The virtual time duration must not be negative.")
        start = self.sim_ms
        while self.sim_ms - start < duration_ms:
            self.step_loop()

    @property
    def phase(self) -> str:
        if self.beep_stage:
            return "BEEP"
        if self.timer == 0:
            return "TIME UP"
        return "COUNTDOWN"

    def timer_text(self) -> str:
        if self.timer < 0:
            return "0:00"
        minutes = self.timer // 60
        seconds = self.timer % 60
        return f"{minutes}:{seconds:02d}"

    def oled_text(self) -> str:
        return " | ".join(text for text, _x, _y in self.oled_lines)

    def debug_variables(self) -> tuple[tuple[str, object], ...]:
        opt0, opt1, opt2, opt3 = self._opt_values()
        return (
            ("timer", self.timer),
            ("bSound", self.bSound),
            ("blink", self.blink),
            ("option", self.option),
            ("d_r", self.d_r),
            ("d_g", self.d_g),
            ("d_b", self.d_b),
            ("relSound", self.relay_pin),
            ("min", self.last_min),
            ("sec", self.last_sec),
            ("hour", self.last_hour),
            ("opt0", opt0),
            ("opt1", opt1),
            ("opt2", opt2),
            ("opt3", opt3),
            ("but7Min", self._button_pressed("white")),
            ("butStop", self._button_pressed("black")),
            ("butAdd", self._button_pressed("yellow")),
            ("beepStage", self.beep_stage),
        )

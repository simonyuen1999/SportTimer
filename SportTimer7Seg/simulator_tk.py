"""Tk simulator and debugger for SportTimer7Seg.ino.

Run this file with Python 3:

    python SportTimer7Seg/simulator_tk.py

The window uses SimulatorCore from simulator_core.py. No Arduino board,
FastLED installation, or Arduino CLI is necessary.
"""

from __future__ import annotations

import re
import time
import tkinter as tk
import tkinter.font as tkfont
from pathlib import Path
from tkinter import messagebox, ttk

if __package__:
    from .simulator_core import Color, FIRMWARE_FILE, SimEvent, SimulatorCore
else:
    from simulator_core import Color, FIRMWARE_FILE, SimEvent, SimulatorCore


APP_TITLE = "SportTimer7Seg Simulator / Debugger"

FONT_UI = "Segoe UI"
FONT_MONO = "Consolas"
CODE_FONT_SIZE = 11
MONO_FONT_CANDIDATES = (
    "JetBrains Mono",
    "Cascadia Mono",
    "SF Mono",
    "Menlo",
    "Consolas",
    "DejaVu Sans Mono",
    "Liberation Mono",
    "Courier New",
)
BUTTON_GREEN_ON_LIGHT = "#166534"
BUTTON_GREEN_ON_DARK = "#86efac"

BG = "#edf2f6"
CARD = "#ffffff"
BORDER = "#d2dde7"
TEXT = "#172532"
MUTED = "#607282"
ACCENT = "#0f766e"
ACCENT_DARK = "#0b5c56"
BLUE = "#1d4ed8"
BLUE_DARK = "#1a43b6"

DISPLAY_BG = "#060b10"
PANEL_BG = "#0e1824"
PANEL_OUTLINE = "#1b2d3f"
OFF_FILL = "#1d2c3b"
OFF_OUTLINE = "#2c4357"
DISPLAY_LABEL = "#69849b"

TICK_MS = 20
MAX_FRAME_BUDGET_SECONDS = 0.009
MAX_REAL_GAP_SECONDS = 0.25
SPEED_PRESETS = (
    "0.25",
    "0.5",
    "1",
    "2",
    "5",
    "10",
    "20",
    "50",
    "100",
    "200",
    "500",
    "1000",
    "2000",
    "5000",
    "10000",
)
DEFAULT_SPEED = 10.0
MAX_SPEED = 100000.0

# Geometry of one digit. Each segment has 10 LEDs. Segment A is the
# upper-right vertical, B is the top, C is the upper-left, D is the
# lower-left, E is the bottom, F is the lower-right, and G is the middle.
DIGIT_TOP = 24
DIGIT_WIDTH = 180
DIGIT_HEIGHT = 300
DIGIT_LEFTS = (40, 240, 540, 740)
DIGIT_OFFSETS = (210, 140, 70, 0)
DIGIT_NAMES = ("dig3", "dig2", "dig1", "dig0")
CANVAS_WIDTH = 960
CANVAS_HEIGHT = 380
DOT_X = 480
DOT_Y = (140, 200)
LED_RADIUS = 4
GLOW_RADIUS = 7

STATE_STYLES = {
    "WAITING": ("#e0f2fe", "#075985"),
    "COUNTDOWN": ("#dcfce7", "#166534"),
    "FINAL MINUTE": ("#ffedd5", "#9a3412"),
    "LAST 9 s": ("#fee2e2", "#b91c1c"),
    "EXPIRED": ("#ede9fe", "#5b21b6"),
    "VERSION": ("#f3e8ff", "#6b21a8"),
}

LOG_TAG_COLORS = {
    "timestamp": "#587b96",
    "setup": "#7dd3fc",
    "button": "#fcd34d",
    "countdown": "#d7e3ee",
    "relay_on": "#fb7185",
    "relay_off": "#86efac",
    "version": "#d8b4fe",
    "state": "#7dd3fc",
    "warning": "#fb923c",
}

CODE_BG = "#08111b"
CODE_TEXT = "#d7e3ee"
CODE_COMMENT = "#7f9a72"
CODE_KEYWORD = "#7dd3fc"
CODE_TYPE = "#4ec9b0"
CODE_STRING = "#fdba74"
CODE_NUMBER = "#c4b5fd"
CODE_PREPROCESSOR = "#f0abfc"
CODE_FUNCTION = "#fcd34d"

CPP_KEYWORDS = frozenset({
    "alignas", "alignof", "and", "and_eq", "asm", "auto", "bitand", "bitor",
    "break", "case", "catch", "class", "compl", "const", "constexpr",
    "const_cast", "continue", "decltype", "default", "delete", "do",
    "dynamic_cast", "else", "enum", "explicit", "export", "extern", "false",
    "for", "friend", "goto", "if", "inline", "mutable", "namespace", "new",
    "noexcept", "not", "not_eq", "nullptr", "operator", "or", "or_eq",
    "private", "protected", "public", "register", "reinterpret_cast",
    "return", "static_assert", "static_cast", "struct", "switch", "template",
    "this", "thread_local", "throw", "true", "try", "typedef", "typeid",
    "typename", "union", "using", "virtual", "volatile", "while", "xor",
    "xor_eq",
})

CPP_TYPES = frozenset({
    "bool", "boolean", "byte", "char", "char16_t", "char32_t", "double",
    "float", "int", "int8_t", "int16_t", "int32_t", "int64_t", "long",
    "short", "signed", "size_t", "uint8_t", "uint16_t", "uint32_t",
    "uint64_t", "unsigned", "void", "wchar_t", "word", "CRGB", "String",
    "UINT",
})

_CPP_TOKEN_RE = re.compile(
    r"(?P<comment>/\*.*?\*/|//[^\n]*)|"
    r'(?P<string>"(?:\\.|[^"\\])*")|'
    r"(?P<char>'(?:\\.|[^'\\])*')|"
    r"(?P<preprocessor>^[ \t]*#[^\n]*(?:\\\n[^\n]*)*)|"
    r"(?P<number>\b(?:0[xX][0-9a-fA-F]+|\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)[uUlLfF]*\b)|"
    r"(?P<identifier>[A-Za-z_]\w*)",
    re.MULTILINE | re.DOTALL,
)
_CPP_FUNCTION_RE = re.compile(r"\s*\(")


def _cpp_tokens(source: str) -> list[tuple[int, int, str | None]]:
    """Return source ranges and tag names for C++ syntax highlighting."""

    tokens: list[tuple[int, int, str | None]] = []
    for match in _CPP_TOKEN_RE.finditer(source):
        kind = match.lastgroup
        text = match.group()

        if kind == "comment":
            tag = "comment"
        elif kind in ("string", "char"):
            tag = "string"
        elif kind == "preprocessor":
            tag = "preprocessor"
        elif kind == "number":
            tag = "number"
        elif kind == "identifier":
            if text in CPP_TYPES:
                tag = "type"
            elif text in CPP_KEYWORDS:
                tag = "keyword"
            elif _CPP_FUNCTION_RE.match(source, match.end()):
                tag = "function"
            else:
                tag = None
        else:
            tag = None

        tokens.append((match.start(), match.end(), tag))
    return tokens


def _format_speed(value: float) -> str:
    if float(value).is_integer():
        return str(int(value))
    return f"{value:g}"


def _format_sim_time(milliseconds: int) -> str:
    total_seconds, millis = divmod(max(0, milliseconds), 1000)
    hours, remainder = divmod(total_seconds, 3600)
    minutes, seconds = divmod(remainder, 60)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d}.{millis:03d}"


def _display_value(name: str, value: object) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value)


def _choose_mono_font(root: tk.Misc) -> str:
    available = set(tkfont.families(root))
    for family in MONO_FONT_CANDIDATES:
        if family in available:
            return family
    return "Courier"


def _hex(color: Color) -> str:
    return f"#{int(color.r):02x}{int(color.g):02x}{int(color.b):02x}"


def _glow_hex(color: Color) -> str:
    return (
        f"#{int(color.r * 0.28):02x}"
        f"{int(color.g * 0.28):02x}"
        f"{int(color.b * 0.28):02x}"
    )


def _rounded_rectangle(
    canvas: tk.Canvas,
    x1: float,
    y1: float,
    x2: float,
    y2: float,
    radius: float,
    **options,
) -> int:
    points = [
        x1 + radius,
        y1,
        x2 - radius,
        y1,
        x2,
        y1,
        x2,
        y1 + radius,
        x2,
        y2 - radius,
        x2,
        y2,
        x2 - radius,
        y2,
        x1 + radius,
        y2,
        x1,
        y2,
        x1,
        y2 - radius,
        x1,
        y1 + radius,
        x1,
        y1,
    ]
    return canvas.create_polygon(
        points, smooth=True, splinesteps=24, **options
    )


class SimulatorApp:
    """Tk front end for SimulatorCore."""

    def __init__(self, root: tk.Tk, core: SimulatorCore | None = None) -> None:
        global FONT_MONO
        FONT_MONO = _choose_mono_font(root)
        self._window_system = root.tk.call("tk", "windowingsystem")
        self.root = root
        self.core = core if core is not None else SimulatorCore()
        self.running = True
        self.speed = DEFAULT_SPEED
        self._last_real: float | None = None
        self._last_sim_ms = float(self.core.sim_ms)
        self._limited = False
        self._tick_job: str | None = None
        self._event_index = 0
        self._selection: int | None = None
        self._display_colors: list[Color | None] = [None] * self.core.config.num_leds
        self._variable_cache: dict[str, str] = {}
        self._led_items: dict[int, int] = {}
        self._halo_items: dict[int, int] = {}
        self._item_to_led: dict[int, int] = {}
        self._led_centers: dict[int, tuple[float, float]] = {}
        self._halo_backgrounds: dict[int, str] = {}

        self.speed_var = tk.StringVar(value=_format_speed(self.speed))
        self.press_var = tk.StringVar(value="200")
        self.hold_vars = {
            name: tk.BooleanVar(value=False)
            for name in ("minus", "plus", "start", "reset")
        }
        self.jumper_vars = [tk.BooleanVar(value=False) for _ in range(4)]
        self.jumper_summary = tk.StringVar(value="")

        self._configure_root()
        self._build_style()
        self._build_ui()
        self._build_display()
        self._sync_jumper_vars_from_core()
        self._bind_events()
        self._update_jumper_summary()
        self._refresh()
        self._ensure_tick()

    # ------------------------------------------------------------------
    # Window and style
    # ------------------------------------------------------------------

    def _configure_root(self) -> None:
        root = self.root
        root.title(APP_TITLE)
        root.configure(bg=BG)
        root.resizable(True, True)
        root.minsize(1180, 900)
        width, height = 1600, 1170
        screen_width = root.winfo_screenwidth()
        screen_height = root.winfo_screenheight()
        x = max(0, (screen_width - width) // 2)
        y = max(0, (screen_height - height) // 2 - 20)
        root.geometry(f"{width}x{height}+{x}+{y}")

    def _build_style(self) -> None:
        style = ttk.Style(self.root)
        try:
            style.theme_use("clam")
        except tk.TclError:
            pass
        style.configure(
            "TCombobox",
            fieldbackground=CARD,
            background="#e5edf4",
            foreground=TEXT,
            arrowcolor=TEXT,
            padding=3,
        )
        style.map(
            "TCombobox",
            fieldbackground=[("readonly", CARD)],
            foreground=[("readonly", TEXT)],
            selectbackground=[("readonly", "#d9ebea")],
            selectforeground=[("readonly", TEXT)],
        )
        style.configure(
            "Treeview",
            background=CARD,
            fieldbackground=CARD,
            foreground=TEXT,
            font=(FONT_MONO, 9),
            rowheight=21,
            borderwidth=0,
        )
        style.configure(
            "Treeview.Heading",
            background="#eaf0f5",
            foreground=MUTED,
            font=(FONT_UI, 8, "bold"),
            relief="flat",
            padding=(7, 5),
        )
        style.map("Treeview.Heading", background=[("active", "#dfe8f0")])
        style.map(
            "Treeview",
            background=[("selected", "#d9efed")],
            foreground=[("selected", TEXT)],
        )
        style.configure(
            "Vertical.TScrollbar",
            background="#cbd7e2",
            troughcolor=CARD,
            bordercolor=CARD,
            arrowcolor=MUTED,
            relief="flat",
        )

    def _button(
        self,
        parent: tk.Widget,
        text: str,
        command,
        kind: str = "secondary",
        font_size: int = 10,
    ) -> tk.Button:
        styles = {
            "primary": {
                "bg": ACCENT,
                "fg": BUTTON_GREEN_ON_DARK,
                "activebackground": ACCENT_DARK,
                "activeforeground": BUTTON_GREEN_ON_DARK,
            },
            "blue": {
                "bg": BLUE,
                "fg": BUTTON_GREEN_ON_DARK,
                "activebackground": BLUE_DARK,
                "activeforeground": BUTTON_GREEN_ON_DARK,
            },
            "secondary": {
                "bg": "#e6eef5",
                "fg": TEXT,
                "activebackground": "#d5e1ec",
                "activeforeground": TEXT,
            },
            "danger": {
                "bg": "#fde9e9",
                "fg": "#991b1b",
                "activebackground": "#f9d4d4",
                "activeforeground": "#7f1d1d",
            },
            "small": {
                "bg": "#e8eff5",
                "fg": MUTED,
                "activebackground": "#d5e1ec",
                "activeforeground": TEXT,
            },
        }
        green = (
            BUTTON_GREEN_ON_LIGHT
            if self._window_system == "aqua"
            else BUTTON_GREEN_ON_DARK
        )
        styles["primary"]["fg"] = green
        styles["primary"]["activeforeground"] = green
        styles["blue"]["fg"] = green
        styles["blue"]["activeforeground"] = green
        options = styles[kind]
        return tk.Button(
            parent,
            text=text,
            command=command,
            font=(FONT_UI, font_size, "bold" if kind not in ("small",) else "normal"),
            relief="flat",
            bd=0,
            highlightthickness=0,
            cursor="hand2",
            takefocus=False,
            padx=10 if kind != "small" else 7,
            pady=6 if kind != "small" else 2,
            **options,
        )

    # ------------------------------------------------------------------
    # Main layout
    # ------------------------------------------------------------------

    def _build_ui(self) -> None:
        self.main = tk.Frame(self.root, bg=BG)
        self.main.pack(fill="both", expand=True, padx=18, pady=(11, 13))
        self._build_header()
        self._build_display_card()
        self._build_lower_area()

    def _build_header(self) -> None:
        header = tk.Frame(self.main, bg=BG)
        header.pack(fill="x")
        titles = tk.Frame(header, bg=BG)
        titles.pack(side="left")
        tk.Label(
            titles,
            text=APP_TITLE,
            font=(FONT_UI, 19, "bold"),
            fg=TEXT,
            bg=BG,
        ).pack(anchor="w")
        subtitle = tk.Frame(titles, bg=BG)
        subtitle.pack(anchor="w")
        tk.Label(
            subtitle,
            text="Virtual-time model of ",
            font=(FONT_UI, 9),
            fg=MUTED,
            bg=BG,
        ).pack(side="left")
        self.firmware_link = tk.Label(
            subtitle,
            text=FIRMWARE_FILE.name,
            font=(FONT_UI, 9, "underline"),
            fg=ACCENT_DARK,
            bg=BG,
            cursor="hand2",
        )
        self.firmware_link.pack(side="left")
        self.firmware_link.bind(
            "<Button-1>", lambda _event: self._open_firmware_viewer()
        )
        tk.Label(
            subtitle,
            text="   |   F5: Run or Pause   |   F6: Pulse START   |   F7: Version",
            font=(FONT_UI, 9),
            fg=MUTED,
            bg=BG,
        ).pack(side="left")
        self.header_speed_label = tk.Label(
            header,
            text="",
            font=(FONT_UI, 9, "bold"),
            fg=ACCENT_DARK,
            bg="#e0efec",
            padx=11,
            pady=5,
        )
        self.header_speed_label.pack(side="right", anchor="center")

    def _open_firmware_viewer(self) -> None:
        firmware_path = FIRMWARE_FILE.resolve()
        if not firmware_path.is_file():
            messagebox.showinfo(
                APP_TITLE,
                f"{firmware_path.name} was not found.\n{firmware_path}",
                parent=self.root,
            )
            return
        try:
            source = firmware_path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as error:
            messagebox.showinfo(
                APP_TITLE,
                f"Cannot read {firmware_path.name}.\n{error}",
                parent=self.root,
            )
            return
        FirmwareViewer(self.root, firmware_path, source)

    def _build_display_card(self) -> None:
        card = tk.Frame(
            self.main,
            bg=DISPLAY_BG,
            highlightbackground="#22394d",
            highlightthickness=1,
        )
        card.pack(fill="x", pady=(8, 9))
        self.canvas = tk.Canvas(
            card,
            width=CANVAS_WIDTH,
            height=CANVAS_HEIGHT,
            bg=DISPLAY_BG,
            highlightthickness=0,
            bd=0,
            cursor="hand2",
        )
        self.canvas.pack(pady=(4, 0))
        self.inspector = tk.Label(
            card,
            text="",
            font=(FONT_MONO, 9),
            fg="#9cb2c7",
            bg=DISPLAY_BG,
            anchor="w",
        )
        self.inspector.pack(fill="x", padx=18, pady=(0, 7))

    def _build_lower_area(self) -> None:
        lower = tk.Frame(self.main, bg=BG)
        lower.pack(fill="both", expand=True)
        lower.grid_columnconfigure(0, minsize=314)
        lower.grid_columnconfigure(1, weight=1)
        lower.grid_rowconfigure(0, weight=1)

        controls = self._build_controls(lower)
        controls.grid(row=0, column=0, sticky="nsew", padx=(0, 10))

        right = tk.Frame(lower, bg=BG)
        right.grid(row=0, column=1, sticky="nsew")
        right.grid_rowconfigure(1, weight=1)
        right.grid_columnconfigure(0, weight=1)
        self._build_status(right)
        self._build_debug_panels(right)

    # ------------------------------------------------------------------
    # Controls
    # ------------------------------------------------------------------

    def _caption(self, parent: tk.Widget, text: str) -> tk.Label:
        return tk.Label(
            parent,
            text=text,
            font=(FONT_UI, 8),
            fg=MUTED,
            bg=CARD,
            anchor="w",
            justify="left",
            wraplength=278,
        )

    def _section_title(self, parent: tk.Widget, text: str) -> tk.Label:
        return tk.Label(
            parent,
            text=text,
            font=(FONT_UI, 8, "bold"),
            fg=MUTED,
            bg=CARD,
            anchor="w",
        )

    def _separator(self, parent: tk.Widget) -> None:
        tk.Frame(parent, bg="#e2e9ef", height=1).pack(fill="x", pady=(10, 8))

    def _build_controls(self, parent: tk.Widget) -> tk.Frame:
        cfg = self.core.config
        card = tk.Frame(
            parent,
            bg=CARD,
            highlightbackground=BORDER,
            highlightthickness=1,
        )
        inner = tk.Frame(card, bg=CARD)
        inner.pack(fill="both", expand=True, padx=16, pady=(12, 12))

        self._section_title(inner, "RUN CONTROL").pack(fill="x")
        run_row = tk.Frame(inner, bg=CARD)
        run_row.pack(fill="x", pady=(6, 0))
        self.run_button = self._button(
            run_row, "Pause", self._toggle_run, "primary"
        )
        self.run_button.pack(side="left", fill="x", expand=True, padx=(0, 5))
        reset_button = self._button(
            run_row, "Reset", self._reset_simulator, "danger"
        )
        reset_button.pack(side="left", fill="x", expand=True, padx=(5, 0))

        step_row = tk.Frame(inner, bg=CARD)
        step_row.pack(fill="x", pady=(6, 0))
        step_loop = self._button(
            step_row, "Step loop", self._step_loop, "secondary"
        )
        step_loop.pack(side="left", fill="x", expand=True, padx=(0, 5))
        step_second = self._button(
            step_row, "Step 1 s", self._step_second, "secondary"
        )
        step_second.pack(side="left", fill="x", expand=True, padx=(5, 0))
        self._caption(
            inner,
            f"Step pauses the timer. One loop is {cfg.loop_delay_ms} ms. "
            f"The version display uses {cfg.version_step_ms} ms steps.",
        ).pack(fill="x", pady=(5, 0))

        self._separator(inner)
        self._section_title(inner, "TIME SPEED AND BUTTONS").pack(fill="x")

        speed_row = tk.Frame(inner, bg=CARD)
        speed_row.pack(fill="x", pady=(6, 0))
        tk.Label(
            speed_row,
            text="Time speed",
            font=(FONT_UI, 10),
            fg=TEXT,
            bg=CARD,
        ).pack(side="left")
        tk.Label(
            speed_row,
            text="x",
            font=(FONT_UI, 10, "bold"),
            fg=MUTED,
            bg=CARD,
        ).pack(side="right")
        self.speed_combo = ttk.Combobox(
            speed_row,
            textvariable=self.speed_var,
            values=SPEED_PRESETS,
            width=7,
            state="normal",
            font=(FONT_MONO, 10),
        )
        self.speed_combo.pack(side="right", padx=(0, 5))

        press_row = tk.Frame(inner, bg=CARD)
        press_row.pack(fill="x", pady=(7, 0))
        tk.Label(
            press_row,
            text="Press time",
            font=(FONT_UI, 10),
            fg=TEXT,
            bg=CARD,
        ).pack(side="left")
        tk.Label(
            press_row,
            text="ms",
            font=(FONT_UI, 9),
            fg=MUTED,
            bg=CARD,
        ).pack(side="right")
        self.press_spin = tk.Spinbox(
            press_row,
            from_=1,
            to=60000,
            increment=10,
            textvariable=self.press_var,
            width=6,
            font=(FONT_MONO, 10),
            justify="right",
            relief="solid",
            bd=1,
            highlightthickness=0,
            bg="#ffffff",
            fg=TEXT,
            buttonbackground="#e2e8f0",
        )
        self.press_spin.pack(side="right", padx=(0, 6))

        button_grid = tk.Frame(inner, bg=CARD)
        button_grid.pack(fill="x", pady=(7, 0))
        for column in range(2):
            button_grid.grid_columnconfigure(column, weight=1)
        self.press_buttons: dict[str, tk.Button] = {}
        specs = (
            ("minus", "\u22121 min (D9)"),
            ("plus", "+1 min (D10)"),
            ("start", "START (D11)"),
            ("reset", "RESET (D12)"),
        )
        for index, (name, label) in enumerate(specs):
            button = self._button(
                button_grid,
                label,
                lambda button_name=name: self._press_button(button_name),
                "secondary",
                font_size=9,
            )
            button.grid(
                row=index // 2,
                column=index % 2,
                sticky="ew",
                padx=(0 if index % 2 == 0 else 3, 3 if index % 2 == 0 else 0),
                pady=(0 if index < 2 else 3, 0),
            )
            self.press_buttons[name] = button

        self.version_button = self._button(
            inner,
            "Version (START + RESET)",
            self._press_version,
            "blue",
            font_size=9,
        )
        self.version_button.pack(fill="x", pady=(6, 0))

        self._caption(
            inner,
            f"Each press holds the selected button at LOW for this time. "
            f"The firmware needs more than {cfg.debounce_ms} ms to accept a press.",
        ).pack(fill="x", pady=(5, 0))

        hold_grid = tk.Frame(inner, bg=CARD)
        hold_grid.pack(fill="x", pady=(6, 0))
        for column in range(2):
            hold_grid.grid_columnconfigure(column, weight=1)
        self.hold_checks: dict[str, tk.Checkbutton] = {}
        hold_specs = (
            ("minus", "Hold \u22121 min"),
            ("plus", "Hold +1 min"),
            ("start", "Hold START"),
            ("reset", "Hold RESET"),
        )
        for index, (name, label) in enumerate(hold_specs):
            check = tk.Checkbutton(
                hold_grid,
                text=label,
                variable=self.hold_vars[name],
                command=lambda button_name=name: self._on_hold_changed(button_name),
                bg=CARD,
                activebackground=CARD,
                selectcolor="#ffffff",
                fg=TEXT,
                activeforeground=TEXT,
                font=(FONT_UI, 9),
                highlightthickness=0,
                bd=0,
                padx=0,
                anchor="w",
                cursor="hand2",
                takefocus=False,
            )
            check.grid(
                row=index // 2,
                column=index % 2,
                sticky="w",
                padx=(0 if index % 2 == 0 else 6, 0),
                pady=(2 if index < 2 else 0, 0),
            )
            self.hold_checks[name] = check
        self._caption(
            inner,
            f"Hold START and RESET together to keep the version display on. "
            f"The display stays for at least "
            f"{cfg.version_min_display_ms // 1000} s.",
        ).pack(fill="x", pady=(4, 0))

        self._separator(inner)
        self._section_title(inner, "MAX-MINUTE JUMPERS").pack(fill="x")
        self._caption(
            inner,
            "Inserted jumper = bit 1 (pin LOW). The firmware reads D3 to D6 "
            "in setup() and after the expired display.",
        ).pack(fill="x", pady=(3, 0))

        jumper_row = tk.Frame(inner, bg=CARD)
        jumper_row.pack(fill="x", pady=(4, 0))
        jumper_names = ("D3  MSB", "D4", "D5", "D6  LSB")
        for column, name in enumerate(jumper_names):
            jumper_row.grid_columnconfigure(column, weight=1)
            check = tk.Checkbutton(
                jumper_row,
                text=name,
                variable=self.jumper_vars[column],
                command=self._on_jumper_changed,
                bg=CARD,
                activebackground=CARD,
                selectcolor="#ffffff",
                fg=TEXT,
                activeforeground=TEXT,
                font=(FONT_UI, 9),
                highlightthickness=0,
                bd=0,
                padx=0,
                cursor="hand2",
                takefocus=False,
            )
            check.grid(row=0, column=column, sticky="w")

        tk.Label(
            inner,
            textvariable=self.jumper_summary,
            font=(FONT_MONO, 9, "bold"),
            fg=ACCENT_DARK,
            bg="#e5f2ef",
            anchor="w",
            padx=7,
            pady=4,
        ).pack(fill="x", pady=(6, 0))
        return card

    # ------------------------------------------------------------------
    # Status tiles and debug panels
    # ------------------------------------------------------------------

    def _make_tile(
        self, parent: tk.Widget, column: int, title: str
    ) -> tuple[tk.Label, tk.Label]:
        outer = tk.Frame(
            parent,
            bg=CARD,
            highlightbackground=BORDER,
            highlightthickness=1,
        )
        outer.grid(row=0, column=column, sticky="nsew", padx=(0 if column == 0 else 6, 0))
        parent.grid_columnconfigure(column, weight=1, uniform="status")
        tk.Label(
            outer,
            text=title,
            font=(FONT_UI, 8, "bold"),
            fg=MUTED,
            bg=CARD,
            anchor="w",
        ).pack(fill="x", padx=12, pady=(7, 1))
        value = tk.Label(
            outer,
            text="",
            font=(FONT_UI, 14, "bold"),
            fg=TEXT,
            bg=CARD,
            anchor="w",
        )
        value.pack(fill="x", padx=10, pady=(1, 0))
        sub = tk.Label(
            outer,
            text="",
            font=(FONT_UI, 8),
            fg=MUTED,
            bg=CARD,
            anchor="w",
        )
        sub.pack(fill="x", padx=12, pady=(1, 7))
        return value, sub

    def _build_status(self, parent: tk.Widget) -> None:
        status = tk.Frame(parent, bg=BG)
        status.grid(row=0, column=0, sticky="ew", pady=(0, 9))
        self.state_label, self.state_sub = self._make_tile(
            status, 0, "FIRMWARE STATE"
        )
        self.state_label.configure(font=(FONT_UI, 12, "bold"), padx=8, pady=3)

        self.relay_label, self.relay_sub = self._make_tile(
            status, 1, "RELAY OUTPUT (D8)"
        )
        self.relay_label.configure(font=(FONT_UI, 13, "bold"), padx=8, pady=2)

        self.time_label, self.time_sub = self._make_tile(
            status, 2, "FIRMWARE TIME"
        )
        self.time_label.configure(font=(FONT_MONO, 18, "bold"), padx=11)

        self.version_label, self.version_sub = self._make_tile(
            status, 3, "BUILD VERSION"
        )
        self.version_label.configure(font=(FONT_MONO, 13, "bold"), padx=11)

        self.sim_time_label, self.sim_time_sub = self._make_tile(
            status, 4, "VIRTUAL TIME"
        )
        self.sim_time_label.configure(font=(FONT_MONO, 13, "bold"), padx=11)

    def _build_debug_panels(self, parent: tk.Widget) -> None:
        body = tk.Frame(parent, bg=BG)
        body.grid(row=1, column=0, sticky="nsew")
        body.grid_rowconfigure(0, weight=1)
        body.grid_columnconfigure(0, minsize=386)
        body.grid_columnconfigure(1, weight=1)

        # Firmware variables.
        variable_card = tk.Frame(
            body,
            bg=CARD,
            highlightbackground=BORDER,
            highlightthickness=1,
        )
        variable_card.grid(row=0, column=0, sticky="nsew", padx=(0, 9))
        variable_head = tk.Frame(variable_card, bg=CARD)
        variable_head.pack(fill="x", padx=13, pady=(11, 6))
        tk.Label(
            variable_head,
            text="FIRMWARE VARIABLES",
            font=(FONT_UI, 8, "bold"),
            fg=MUTED,
            bg=CARD,
        ).pack(side="left")
        tk.Label(
            variable_head,
            text="live",
            font=(FONT_UI, 8),
            fg=MUTED,
            bg=CARD,
        ).pack(side="right")

        table_frame = tk.Frame(variable_card, bg=CARD)
        table_frame.pack(fill="both", expand=True, padx=(10, 6), pady=(0, 10))
        table_frame.grid_rowconfigure(0, weight=1)
        table_frame.grid_columnconfigure(0, weight=1)
        self.variables_tree = ttk.Treeview(
            table_frame,
            columns=("name", "value"),
            show="headings",
            selectmode="none",
            height=10,
        )
        self.variables_tree.heading("name", text="Variable", anchor="w")
        self.variables_tree.heading("value", text="Value", anchor="w")
        self.variables_tree.column(
            "name", width=160, minwidth=125, stretch=False, anchor="w"
        )
        self.variables_tree.column(
            "value", width=184, minwidth=110, stretch=True, anchor="w"
        )
        self.variables_tree.tag_configure("odd", background="#f5f9fb")
        self.variables_tree.grid(row=0, column=0, sticky="nsew")
        variable_scroll = ttk.Scrollbar(
            table_frame,
            orient="vertical",
            command=self.variables_tree.yview,
        )
        variable_scroll.grid(row=0, column=1, sticky="ns")
        self.variables_tree.configure(yscrollcommand=variable_scroll.set)
        for row_index, (name, value) in enumerate(self.core.debug_variables()):
            text = _display_value(name, value)
            self.variables_tree.insert(
                "",
                "end",
                iid=name,
                values=(name, text),
                tags=("odd",) if row_index % 2 else (),
            )
            self._variable_cache[name] = text

        # Event log.
        log_card = tk.Frame(
            body,
            bg=CARD,
            highlightbackground=BORDER,
            highlightthickness=1,
        )
        log_card.grid(row=0, column=1, sticky="nsew")
        log_head = tk.Frame(log_card, bg=CARD)
        log_head.pack(fill="x", padx=13, pady=(10, 6))
        tk.Label(
            log_head,
            text="EVENT LOG",
            font=(FONT_UI, 8, "bold"),
            fg=MUTED,
            bg=CARD,
        ).pack(side="left")
        clear_button = self._button(
            log_head, "Clear log", self._clear_log, "small", font_size=8
        )
        clear_button.pack(side="right")

        log_frame = tk.Frame(log_card, bg="#08111b")
        log_frame.pack(fill="both", expand=True, padx=11, pady=(0, 11))
        log_frame.grid_rowconfigure(0, weight=1)
        log_frame.grid_columnconfigure(0, weight=1)
        self.log_text = tk.Text(
            log_frame,
            bg="#08111b",
            fg="#d7e3ee",
            insertbackground="#d7e3ee",
            selectbackground="#1d4057",
            relief="flat",
            bd=0,
            highlightthickness=0,
            padx=10,
            pady=8,
            font=(FONT_MONO, 9),
            wrap="word",
            state="disabled",
            width=32,
            height=10,
        )
        self.log_text.grid(row=0, column=0, sticky="nsew")
        log_scroll = tk.Scrollbar(
            log_frame,
            orient="vertical",
            command=self.log_text.yview,
            bg="#22384c",
            activebackground="#385a76",
            troughcolor="#0a1724",
            highlightthickness=0,
            bd=0,
            relief="flat",
            width=11,
        )
        log_scroll.grid(row=0, column=1, sticky="ns")
        self.log_text.configure(yscrollcommand=log_scroll.set)
        for kind, color in LOG_TAG_COLORS.items():
            options = {"foreground": color}
            if kind in ("relay_on", "relay_off", "warning"):
                options["font"] = (FONT_MONO, 9, "bold")
            self.log_text.tag_configure(kind, **options)

    # ------------------------------------------------------------------
    # LED display
    # ------------------------------------------------------------------

    def _build_display(self) -> None:
        canvas = self.canvas
        cfg = self.core.config
        for left in DIGIT_LEFTS:
            _rounded_rectangle(
                canvas,
                left,
                DIGIT_TOP,
                left + DIGIT_WIDTH,
                DIGIT_TOP + DIGIT_HEIGHT,
                15,
                fill=PANEL_BG,
                outline=PANEL_OUTLINE,
                width=1,
            )

        for left, offset in zip(DIGIT_LEFTS, DIGIT_OFFSETS):
            for segment in range(7):
                for led in range(cfg.seg_leds):
                    step = led * 10
                    if segment == 0:
                        dx, dy = 158, 48 + step
                    elif segment == 1:
                        dx, dy = 45 + step, 28
                    elif segment == 2:
                        dx, dy = 22, 48 + step
                    elif segment == 3:
                        dx, dy = 22, 162 + step
                    elif segment == 4:
                        dx, dy = 45 + step, 272
                    elif segment == 5:
                        dx, dy = 158, 162 + step
                    else:
                        dx, dy = 45 + step, 150
                    index = offset + segment * cfg.seg_leds + led
                    self._led_centers[index] = (
                        left + dx,
                        DIGIT_TOP + dy,
                    )
                    self._halo_backgrounds[index] = PANEL_BG
        dot0 = cfg.num_leds - 2
        dot1 = cfg.num_leds - 1
        self._led_centers[dot0] = (DOT_X, DOT_Y[0])
        self._led_centers[dot1] = (DOT_X, DOT_Y[1])
        self._halo_backgrounds[dot0] = DISPLAY_BG
        self._halo_backgrounds[dot1] = DISPLAY_BG
        if len(self._led_centers) != cfg.num_leds:
            raise ValueError("The display geometry must contain NUM_LEDS LEDs.")

        # Draw all glow circles first. The LED circles go above each glow.
        for index in range(cfg.num_leds):
            x, y = self._led_centers[index]
            halo = canvas.create_oval(
                x - GLOW_RADIUS,
                y - GLOW_RADIUS,
                x + GLOW_RADIUS,
                y + GLOW_RADIUS,
                fill=self._halo_backgrounds[index],
                outline="",
            )
            self._halo_items[index] = halo
            self._item_to_led[halo] = index

        for index in range(cfg.num_leds):
            x, y = self._led_centers[index]
            led = canvas.create_oval(
                x - LED_RADIUS,
                y - LED_RADIUS,
                x + LED_RADIUS,
                y + LED_RADIUS,
                fill=OFF_FILL,
                outline=OFF_OUTLINE,
                width=1,
            )
            self._led_items[index] = led
            self._item_to_led[led] = index

        for left, offset, name in zip(
            DIGIT_LEFTS, DIGIT_OFFSETS, DIGIT_NAMES
        ):
            canvas.create_text(
                left + DIGIT_WIDTH // 2,
                DIGIT_TOP + DIGIT_HEIGHT + 8,
                text=f"{name}  LEDs {offset}-{offset + 69}",
                fill=DISPLAY_LABEL,
                font=(FONT_MONO, 9),
                anchor="n",
            )
        canvas.create_text(
            DOT_X,
            DIGIT_TOP + DIGIT_HEIGHT + 8,
            text=f"dots {cfg.num_leds - 2},{cfg.num_leds - 1}",
            fill=DISPLAY_LABEL,
            font=(FONT_MONO, 9),
            anchor="n",
        )

        self.selection_ring = canvas.create_oval(
            -20, -20, -20, -20, outline="#f8fafc", width=2, state="hidden"
        )
        self._update_inspector()

    def _update_display(self) -> None:
        canvas = self.canvas
        for index, color in enumerate(self.core.shown):
            if self._display_colors[index] == color:
                continue
            self._display_colors[index] = color
            if color == (0, 0, 0):
                canvas.itemconfigure(
                    self._led_items[index], fill=OFF_FILL, outline=OFF_OUTLINE
                )
                canvas.itemconfigure(
                    self._halo_items[index], fill=self._halo_backgrounds[index]
                )
            else:
                fill = _hex(color)
                canvas.itemconfigure(
                    self._led_items[index], fill=fill, outline=fill
                )
                canvas.itemconfigure(
                    self._halo_items[index], fill=_glow_hex(color)
                )

    def _select_led(self, index: int) -> None:
        self._selection = index
        x, y = self._led_centers[index]
        radius = LED_RADIUS + 5
        self.canvas.coords(
            self.selection_ring,
            x - radius,
            y - radius,
            x + radius,
            y + radius,
        )
        self.canvas.itemconfigure(self.selection_ring, state="normal")
        self.canvas.tag_raise(self.selection_ring)
        self._update_inspector()

    def _on_canvas_click(self, event: tk.Event) -> None:
        best_index: int | None = None
        best_distance: float | None = None
        reach = (LED_RADIUS + 3) ** 2
        for item in self.canvas.find_overlapping(
            event.x - LED_RADIUS - 3,
            event.y - LED_RADIUS - 3,
            event.x + LED_RADIUS + 3,
            event.y + LED_RADIUS + 3,
        ):
            index = self._item_to_led.get(item)
            if index is None:
                continue
            x, y = self._led_centers[index]
            distance = (x - event.x) ** 2 + (y - event.y) ** 2
            if distance <= reach and (
                best_distance is None or distance < best_distance
            ):
                best_index = index
                best_distance = distance
        if best_index is not None:
            self._select_led(best_index)

    def _update_inspector(self) -> None:
        raw_note = (
            f"Raw CRGB preview. FastLED master brightness = "
            f"{self.core.brightness}/255."
        )
        if self._selection is None:
            text = (
                f"{raw_note} Click an LED to inspect its chain index and value."
            )
        else:
            index = self._selection
            shown = self.core.shown[index]
            staged = self.core.leds[index]
            text = (
                f"Selected LED {index}: CRGB({shown.r}, {shown.g}, {shown.b}). "
                f"{raw_note}"
            )
            if staged != shown:
                text += (
                    f" Staged value: CRGB({staged.r}, {staged.g}, {staged.b})."
                )
        self.inspector.configure(text=text)

    # ------------------------------------------------------------------
    # Refresh
    # ------------------------------------------------------------------

    def _refresh(self) -> None:
        self._drain_events()
        self._update_display()
        self._update_tiles()
        self._update_variables()
        self._update_inspector()
        self.header_speed_label.configure(
            text=f"Time speed {_format_speed(self.speed)}x"
        )
        self._update_jumper_summary()

    def _update_tiles(self) -> None:
        core = self.core
        cfg = core.config
        phase = core.phase
        state_bg, state_fg = STATE_STYLES.get(phase, STATE_STYLES["WAITING"])
        self.state_label.configure(text=phase, bg=state_bg, fg=state_fg)
        build_text = f"0x{cfg.build_version:04X}"
        if phase == "VERSION":
            state_sub = (
                f"{build_text}  |  color {max(1, core.version_color_index + 1)}"
                f"/{len(cfg.version_colors)}"
            )
        elif phase == "EXPIRED":
            state_sub = f"expired display  |  maxMinutes = {core.maxMinutes}"
        else:
            state_sub = (
                f"running = {'true' if core.running else 'false'}"
                f"  |  maxMinutes = {core.maxMinutes}"
            )
        self.state_sub.configure(text=state_sub)

        if core.relay_pin:
            self.relay_label.configure(
                text="ON", bg="#fee2e2", fg="#b91c1c"
            )
            self.relay_sub.configure(
                text=f"{core.alarm_remaining_ms()} ms remaining",
                fg="#b91c1c",
            )
        else:
            self.relay_label.configure(
                text="OFF", bg="#edf2f6", fg="#64748b"
            )
            self.relay_sub.configure(text="Alarm drive is off", fg=MUTED)

        self.time_label.configure(text=core.timer_text())
        self.time_sub.configure(
            text=f"currentSeconds = {core.currentSeconds}, "
            f"displayMinutes = {core.displayMinutes}"
        )
        self.version_label.configure(text=build_text)
        self.version_sub.configure(text="shown on START + RESET")

        self.sim_time_label.configure(text=_format_sim_time(core.sim_ms))
        speed_sub = (
            f"loop {core.loop_count:,}  |  {_format_speed(self.speed)}x"
        )
        if core.version_active:
            speed_sub += f"  |  version {core.version_step_count:,}"
        if self._limited:
            speed_sub += "  |  CPU limit"
        self.sim_time_sub.configure(text=speed_sub, fg="#b45309" if self._limited else MUTED)

    def _update_variables(self) -> None:
        for name, value in self.core.debug_variables():
            text = _display_value(name, value)
            if self._variable_cache.get(name) != text:
                self._variable_cache[name] = text
                self.variables_tree.item(name, values=(name, text))

    def _update_jumper_summary(self) -> None:
        bits = self._get_jumper_bits()
        minutes = self.core.config.timer_max_minutes[bits]
        text = f"D3..D6 = {bits:04b}   ->   max {minutes} min"
        if minutes != self.core.jumperDefaultMinutes:
            text += "   (Reset to apply)"
        self.jumper_summary.set(text)

    # ------------------------------------------------------------------
    # Event log
    # ------------------------------------------------------------------

    def _drain_events(self) -> None:
        events = self.core.events
        if self._event_index > len(events):
            self._event_index = 0
        if self._event_index == len(events):
            return
        self.log_text.configure(state="normal")
        for event in events[self._event_index :]:
            self._append_event(event)
        self._event_index = len(events)
        self.log_text.configure(state="disabled")
        self.log_text.see("end")

    def _append_event(self, event: SimEvent) -> None:
        self.log_text.insert(
            "end", f"[{_format_sim_time(event.time_ms)}] ", ("timestamp",)
        )
        self.log_text.insert("end", event.message + "\n", (event.kind,))
        line_count = int(self.log_text.index("end-1c").split(".")[0]) - 1
        if line_count > 8000:
            self.log_text.delete("1.0", f"{line_count - 8000}.0")

    def _clear_log(self) -> None:
        self.log_text.configure(state="normal")
        self.log_text.delete("1.0", "end")
        self.log_text.configure(state="disabled")

    # ------------------------------------------------------------------
    # Inputs and actions
    # ------------------------------------------------------------------

    def _bind_events(self) -> None:
        self.canvas.bind("<Button-1>", self._on_canvas_click)
        self.speed_combo.bind("<<ComboboxSelected>>", self._on_speed_changed)
        self.speed_combo.bind("<Return>", self._on_speed_changed)
        self.speed_combo.bind("<FocusOut>", self._on_speed_changed)
        self.press_spin.bind("<Return>", lambda _event: self._press_button("start"))
        self.root.bind("<F5>", lambda _event: self._toggle_run())
        self.root.bind("<F6>", lambda _event: self._press_button("start"))
        self.root.bind("<F7>", lambda _event: self._press_version())
        self.root.protocol("WM_DELETE_WINDOW", self._on_close)

    def _get_jumper_bits(self) -> int:
        bits = 0
        for weight, variable in zip((8, 4, 2, 1), self.jumper_vars):
            if variable.get():
                bits |= weight
        return bits

    def _sync_jumper_vars_from_core(self) -> None:
        for weight, variable in zip((8, 4, 2, 1), self.jumper_vars):
            variable.set(bool(self.core.jumper_bits & weight))

    def _on_jumper_changed(self) -> None:
        self.core.set_jumpers(self._get_jumper_bits())
        self._update_jumper_summary()

    def _on_hold_changed(self, name: str) -> None:
        self.core.set_button_held(name, self.hold_vars[name].get())
        if not self.running:
            self._refresh()

    def _press_duration(self) -> int | None:
        text = self.press_var.get().strip()
        try:
            duration = int(text)
        except ValueError:
            messagebox.showerror(
                APP_TITLE,
                "Enter a button press time in whole milliseconds.",
                parent=self.root,
            )
            self.press_var.set("200")
            return None
        if not 1 <= duration <= 60000:
            messagebox.showerror(
                APP_TITLE,
                "Set the button press time from 1 ms to 60000 ms.",
                parent=self.root,
            )
            return None
        return duration

    def _press_button(self, name: str) -> None:
        duration = self._press_duration()
        if duration is None:
            return
        self.hold_vars[name].set(False)
        self.core.set_button_held(name, False)
        self.core.pulse_button(name, duration)
        if not self.running:
            self._refresh()

    def _press_version(self) -> None:
        duration = self._press_duration()
        if duration is None:
            return
        for name in ("start", "reset"):
            self.hold_vars[name].set(False)
            self.core.set_button_held(name, False)
            self.core.pulse_button(name, duration)
        if not self.running:
            self._refresh()

    def _on_speed_changed(self, _event: tk.Event | None = None) -> None:
        text = self.speed_var.get().strip().lower()
        if text.endswith("x"):
            text = text[:-1].strip()
        try:
            speed = float(text)
            if not (0.01 <= speed <= MAX_SPEED):
                raise ValueError
        except ValueError:
            self.root.bell()
            self.speed_var.set(_format_speed(self.speed))
            return
        self.speed = speed
        self.speed_var.set(_format_speed(speed))
        self._last_real = time.perf_counter()
        self._last_sim_ms = float(self.core.sim_ms)
        self._limited = False
        self.header_speed_label.configure(
            text=f"Time speed {_format_speed(self.speed)}x"
        )
        if not self.running:
            self._refresh()

    def _set_running(self, running: bool) -> None:
        self.running = running
        self.run_button.configure(text="Pause" if running else "Run")
        if running:
            self._last_real = None
            self._last_sim_ms = float(self.core.sim_ms)
            self._limited = False
            self._ensure_tick()

    def _toggle_run(self) -> None:
        self._set_running(not self.running)
        self._refresh()

    def _step_loop(self) -> None:
        if self.running:
            self._set_running(False)
        self.core.step_loop()
        self._refresh()

    def _step_second(self) -> None:
        if self.running:
            self._set_running(False)
        self.core.run_for_ms(1000)
        self._refresh()

    def _reset_simulator(self) -> None:
        bits = self._get_jumper_bits()
        self._set_running(False)
        self.core.reset(bits)
        for variable in self.hold_vars.values():
            variable.set(False)
        self._event_index = 0
        self._clear_log()
        self._last_real = None
        self._last_sim_ms = float(self.core.sim_ms)
        self._limited = False
        self._variable_cache.clear()
        self._refresh()

    # ------------------------------------------------------------------
    # Virtual-time scheduler
    # ------------------------------------------------------------------

    def _ensure_tick(self) -> None:
        if self._tick_job is None:
            self._tick_job = self.root.after(TICK_MS, self._tick)

    def _tick(self) -> None:
        self._tick_job = None
        if not self.running:
            return
        now = time.perf_counter()
        if self._last_real is None:
            self._last_real = now
            self._last_sim_ms = float(self.core.sim_ms)
        else:
            elapsed = min(now - self._last_real, MAX_REAL_GAP_SECONDS)
            self._last_real = now
            self._last_sim_ms += elapsed * 1000.0 * self.speed
            self._advance_to(self._last_sim_ms)
        self._refresh()
        self._ensure_tick()

    def _advance_to(self, target_ms: float) -> None:
        """Run loops to target_ms within one short real-time budget."""

        core = self.core
        deadline = time.perf_counter() + MAX_FRAME_BUDGET_SECONDS
        loops = 0
        while core.sim_ms <= target_ms:
            core.step_loop()
            loops += 1
            if (loops & 31) == 0 and time.perf_counter() >= deadline:
                break
        if core.sim_ms <= target_ms:
            # The CPU budget stopped this frame. Drop the backlog and keep
            # the firmware clock consistent.
            self._last_sim_ms = float(core.sim_ms)
            self._limited = True
        else:
            self._limited = False

    def _on_close(self) -> None:
        if self._tick_job is not None:
            try:
                self.root.after_cancel(self._tick_job)
            except tk.TclError:
                pass
            self._tick_job = None
        self.root.destroy()


class FirmwareViewer(tk.Toplevel):
    """Colorized, read-only view of the C++ firmware source."""

    def __init__(self, parent: tk.Misc, path: Path, source: str) -> None:
        super().__init__(parent)
        self.title(f"{path.name} - Source Viewer")
        self.configure(bg=BG)
        self.minsize(720, 480)
        self.geometry("1060x760")

        container = tk.Frame(self, bg=BG)
        container.pack(fill="both", expand=True, padx=18, pady=(14, 16))

        header = tk.Frame(container, bg=BG)
        header.pack(fill="x")
        tk.Label(
            header,
            text=path.name,
            font=(FONT_UI, 18, "bold"),
            fg=TEXT,
            bg=BG,
            anchor="w",
        ).pack(fill="x")
        tk.Label(
            header,
            text=str(path),
            font=(FONT_MONO, 9),
            fg=MUTED,
            bg=BG,
            anchor="w",
        ).pack(fill="x", pady=(2, 0))

        code_frame = tk.Frame(
            container,
            bg=CODE_BG,
            highlightbackground="#22394d",
            highlightthickness=1,
        )
        code_frame.pack(fill="both", expand=True, pady=(10, 0))
        code_frame.grid_rowconfigure(0, weight=1)
        code_frame.grid_columnconfigure(0, weight=1)

        self.code_text = tk.Text(
            code_frame,
            bg=CODE_BG,
            fg=CODE_TEXT,
            insertbackground=CODE_TEXT,
            selectbackground="#1d4057",
            selectforeground=CODE_TEXT,
            relief="flat",
            bd=0,
            highlightthickness=0,
            padx=14,
            pady=12,
            font=(FONT_MONO, CODE_FONT_SIZE),
            wrap="none",
            state="normal",
        )
        self.code_text.grid(row=0, column=0, sticky="nsew")
        vscroll = tk.Scrollbar(
            code_frame,
            orient="vertical",
            command=self.code_text.yview,
            bg="#22384c",
            activebackground="#385a76",
            troughcolor="#0a1724",
            highlightthickness=0,
            bd=0,
            relief="flat",
            width=11,
        )
        vscroll.grid(row=0, column=1, sticky="ns")
        hscroll = tk.Scrollbar(
            code_frame,
            orient="horizontal",
            command=self.code_text.xview,
            bg="#22384c",
            activebackground="#385a76",
            troughcolor="#0a1724",
            highlightthickness=0,
            bd=0,
            relief="flat",
        )
        hscroll.grid(row=1, column=0, sticky="ew")
        self.code_text.configure(
            yscrollcommand=vscroll.set, xscrollcommand=hscroll.set
        )

        self._configure_tags()
        self._insert_source(source)
        self.code_text.configure(state="disabled")
        self.code_text.yview_moveto(0)
        self.code_text.xview_moveto(0)
        self.lift()

    def _configure_tags(self) -> None:
        self.code_text.tag_configure(
            "comment",
            foreground=CODE_COMMENT,
            font=(FONT_MONO, CODE_FONT_SIZE, "italic"),
        )
        self.code_text.tag_configure(
            "keyword",
            foreground=CODE_KEYWORD,
            font=(FONT_MONO, CODE_FONT_SIZE, "bold"),
        )
        self.code_text.tag_configure("type", foreground=CODE_TYPE)
        self.code_text.tag_configure("string", foreground=CODE_STRING)
        self.code_text.tag_configure("number", foreground=CODE_NUMBER)
        self.code_text.tag_configure(
            "preprocessor", foreground=CODE_PREPROCESSOR
        )
        self.code_text.tag_configure("function", foreground=CODE_FUNCTION)

    def _insert_source(self, source: str) -> None:
        pos = 0
        for start, end, tag in _cpp_tokens(source):
            if start > pos:
                self.code_text.insert("end", source[pos:start])
            if tag is None:
                self.code_text.insert("end", source[start:end])
            else:
                self.code_text.insert("end", source[start:end], tag)
            pos = end
        if pos < len(source):
            self.code_text.insert("end", source[pos:])


def main() -> None:
    root = tk.Tk()
    SimulatorApp(root)
    root.mainloop()


if __name__ == "__main__":
    main()

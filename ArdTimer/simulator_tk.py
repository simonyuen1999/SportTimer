"""Tk simulator and debugger for ArdTimer.ino.

Run this file with Python 3:

    python ArdTimer/simulator_tk.py

The window uses SimulatorCore from simulator_core.py. No Arduino board or
U8g2 installation is necessary.
"""

from __future__ import annotations

import re
import time
import tkinter as tk
import tkinter.font as tkfont
from pathlib import Path
from tkinter import messagebox, ttk

if __package__:
    from .simulator_core import FIRMWARE_FILE, SimEvent, SimulatorCore
else:
    from simulator_core import FIRMWARE_FILE, SimEvent, SimulatorCore


APP_TITLE = "ArdTimer Simulator / Debugger"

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
DISPLAY_FG = "#f1f5f9"
DISPLAY_SCALE = 4
DISPLAY_HEIGHT = 64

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

STATE_STYLES = {
    "BOOT": ("#e0f2fe", "#075985"),
    "IDLE": ("#e2e8f0", "#334155"),
    "RUNNING": ("#dcfce7", "#166534"),
    "ALARM": ("#fee2e2", "#b91c1c"),
}

LOG_TAG_COLORS = {
    "timestamp": "#587b96",
    "setup": "#7dd3fc",
    "state": "#a5b4fc",
    "button": "#fcd34d",
    "countdown": "#d7e3ee",
    "relay_on": "#fb7185",
    "relay_off": "#86efac",
    "jumper": "#fdba74",
    "simulation": "#f0abfc",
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
    "UINT", "U8G2_SSD1306_128X64_NONAME_1_HW_I2C", "ButtonEvent",
    "Button", "State",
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
    if name == "lastFrameKey":
        return f"0x{int(value) & 0xFFFFFFFF:08X}"
    return str(value)


def _choose_mono_font(root: tk.Misc) -> str:
    available = set(tkfont.families(root))
    for family in MONO_FONT_CANDIDATES:
        if family in available:
            return family
    return "Courier"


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
        self._variable_cache: dict[str, str] = {}
        self._display_signature: str | None = None

        self.speed_var = tk.StringVar(value=_format_speed(self.speed))
        self.pulse_var = tk.StringVar(value="400")
        self.hold_var = tk.BooleanVar(value=False)
        self.jumper_vars = [tk.BooleanVar(value=False) for _ in range(3)]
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
        root.minsize(1180, 870)
        width, height = 1240, 880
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
            text="   |   F5: Run or Pause   |   F6: Press button",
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
        cfg = self.core.config
        card = tk.Frame(
            self.main,
            bg=DISPLAY_BG,
            highlightbackground="#22394d",
            highlightthickness=1,
        )
        card.pack(fill="x", pady=(8, 9))
        self.canvas = tk.Canvas(
            card,
            width=cfg.screen_w * DISPLAY_SCALE,
            height=DISPLAY_HEIGHT * DISPLAY_SCALE,
            bg=DISPLAY_BG,
            highlightthickness=0,
            bd=0,
        )
        self.canvas.pack(pady=(4, 0))
        tk.Label(
            card,
            text=(
                f"SSD1306 {cfg.screen_w} × {DISPLAY_HEIGHT} OLED. "
                "The U8g2 bitmap fonts are approximated."
            ),
            font=(FONT_MONO, 9),
            fg="#9cb2c7",
            bg=DISPLAY_BG,
            anchor="w",
        ).pack(fill="x", padx=18, pady=(0, 7))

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
            f"Step pauses the timer. One loop is {cfg.loop_step_ms} ms.",
        ).pack(fill="x", pady=(5, 0))

        self._separator(inner)
        self._section_title(inner, "TIME SPEED AND BUTTON").pack(fill="x")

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
        pulse_button = self._button(
            press_row, "Press button", self._press_button, "blue"
        )
        pulse_button.pack(side="left")
        tk.Label(
            press_row,
            text="ms",
            font=(FONT_UI, 9),
            fg=MUTED,
            bg=CARD,
        ).pack(side="right")
        self.pulse_spin = tk.Spinbox(
            press_row,
            from_=1,
            to=60000,
            increment=50,
            textvariable=self.pulse_var,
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
        self.pulse_spin.pack(side="right", padx=(0, 6))

        self._caption(
            inner,
            f"Press sets D{cfg.button_pin} LOW for this time. The firmware "
            f"debounces for {cfg.debounce_ms} ms. A new press held for "
            f"{cfg.long_press_ms} ms resets a running countdown.",
        ).pack(fill="x", pady=(5, 0))
        hold_check = tk.Checkbutton(
            inner,
            text=f"Hold D{cfg.button_pin} at LOW",
            variable=self.hold_var,
            command=self._on_hold_changed,
            bg=CARD,
            activebackground=CARD,
            selectcolor="#ffffff",
            fg=TEXT,
            activeforeground=TEXT,
            font=(FONT_UI, 10),
            highlightthickness=0,
            bd=0,
            anchor="w",
            cursor="hand2",
            takefocus=False,
        )
        hold_check.pack(anchor="w", pady=(5, 0))

        self._separator(inner)
        self._section_title(inner, "PRESET JUMPERS").pack(fill="x")
        if cfg.simulation:
            jumper_caption = (
                "Simulation mode uses a fixed preset. "
                "The firmware still reads the jumpers."
            )
        else:
            jumper_caption = (
                "Inserted jumper = bit 1 (pin LOW). The firmware reads the "
                "jumpers while idle and latches the preset at start."
            )
        self._caption(inner, jumper_caption).pack(fill="x", pady=(3, 0))

        jumper_row = tk.Frame(inner, bg=CARD)
        jumper_row.pack(fill="x", pady=(4, 0))
        jumper_names = (
            f"D{cfg.pin_cfg[0]}  MSB",
            f"D{cfg.pin_cfg[1]}",
            f"D{cfg.pin_cfg[2]}  LSB",
        )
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
        cfg = self.core.config
        status = tk.Frame(parent, bg=BG)
        status.grid(row=0, column=0, sticky="ew", pady=(0, 9))
        self.state_label, self.state_sub = self._make_tile(
            status, 0, "FIRMWARE STATE"
        )
        self.state_label.configure(font=(FONT_UI, 12, "bold"), padx=8, pady=3)

        self.relay_label, self.relay_sub = self._make_tile(
            status, 1, f"RELAY OUTPUT (D{cfg.relay_pin})"
        )
        self.relay_label.configure(font=(FONT_UI, 13, "bold"), padx=8, pady=2)

        self.led_label, self.led_sub = self._make_tile(
            status, 2, f"STATUS LED (D{cfg.led_pin})"
        )
        self.led_label.configure(font=(FONT_UI, 13, "bold"), padx=8, pady=2)

        self.time_label, self.time_sub = self._make_tile(
            status, 3, "FIRMWARE TIME"
        )
        self.time_label.configure(font=(FONT_MONO, 18, "bold"), padx=11)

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
    # OLED display
    # ------------------------------------------------------------------

    def _build_display(self) -> None:
        self._display_fonts = {
            "small": tkfont.Font(
                root=self.root, family=FONT_MONO, size=-36
            ),
            "big": tkfont.Font(
                root=self.root,
                family=FONT_MONO,
                size=-160,
                weight="bold",
            ),
        }
        self._display_signature = None
        self._update_display()

    def _update_display(self) -> None:
        lines = self.core.display_lines()
        signature = "\n".join(
            f"{line.font}|{line.baseline}|{line.text}"
            for line in lines
        )
        if signature == self._display_signature:
            return
        self._display_signature = signature

        canvas = self.canvas
        canvas.delete("all")
        cfg = self.core.config
        width = cfg.screen_w * DISPLAY_SCALE
        for line in lines:
            font = self._display_fonts.get(
                line.font, self._display_fonts["small"]
            )
            canvas.create_text(
                width / 2,
                line.baseline * DISPLAY_SCALE + font.metrics("descent"),
                text=line.text,
                fill=DISPLAY_FG,
                font=font,
                anchor="s",
            )

    # ------------------------------------------------------------------
    # Refresh
    # ------------------------------------------------------------------

    def _refresh(self) -> None:
        self._drain_events()
        self._update_display()
        self._update_tiles()
        self._update_variables()
        self.header_speed_label.configure(
            text=f"Time speed {_format_speed(self.speed)}x"
        )
        self._update_jumper_summary()

    def _update_tiles(self) -> None:
        core = self.core
        state_bg, state_fg = STATE_STYLES.get(
            core.state, STATE_STYLES["BOOT"]
        )
        self.state_label.configure(text=core.state, bg=state_bg, fg=state_fg)
        self.state_sub.configure(text=f"stateSince = {core.state_since}")

        if core.relay_on:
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
            self.relay_sub.configure(text="Horn drive is off", fg=MUTED)

        if core.led_on:
            self.led_label.configure(
                text="ON", bg="#fef9c3", fg="#854d0e"
            )
            self.led_sub.configure(
                text="1 Hz blink while counting", fg="#854d0e"
            )
        else:
            self.led_label.configure(
                text="OFF", bg="#edf2f6", fg="#64748b"
            )
            led_text = (
                "1 Hz blink while counting"
                if core.state == "RUNNING"
                else "Off outside the countdown"
            )
            self.led_sub.configure(text=led_text, fg=MUTED)

        self.time_label.configure(text=core.timer_text())
        self.time_sub.configure(
            text=f"preset = {core.preset_minutes} min, endAt = {core.end_at}"
        )
        self.sim_time_label.configure(text=_format_sim_time(core.sim_ms))
        speed_sub = (
            f"loop {core.loop_count:,}  |  {_format_speed(self.speed)}x"
        )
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
        cfg = self.core.config
        bits = self._get_jumper_bits()
        pins = cfg.pin_cfg
        text = f"D{pins[0]}..D{pins[2]} = {bits:03b}   ->   "
        if cfg.simulation:
            text += (
                f"Simulation preset = {cfg.sim_preset_minutes} min "
                "(jumpers ignored)"
            )
        else:
            text += f"Preset = {cfg.preset_minutes[bits]} min"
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
        self.speed_combo.bind("<<ComboboxSelected>>", self._on_speed_changed)
        self.speed_combo.bind("<Return>", self._on_speed_changed)
        self.speed_combo.bind("<FocusOut>", self._on_speed_changed)
        self.pulse_spin.bind("<Return>", lambda _event: self._press_button())
        self.root.bind("<F5>", lambda _event: self._toggle_run())
        self.root.bind("<F6>", lambda _event: self._press_button())
        self.root.protocol("WM_DELETE_WINDOW", self._on_close)

    def _get_jumper_bits(self) -> int:
        bits = 0
        for weight, variable in zip((4, 2, 1), self.jumper_vars):
            if variable.get():
                bits |= weight
        return bits

    def _sync_jumper_vars_from_core(self) -> None:
        for weight, variable in zip((4, 2, 1), self.jumper_vars):
            variable.set(bool(self.core.jumper_bits & weight))

    def _on_jumper_changed(self) -> None:
        self.core.set_jumpers(self._get_jumper_bits())
        self._update_jumper_summary()

    def _on_hold_changed(self) -> None:
        self.core.set_button_held(self.hold_var.get())
        if not self.running:
            self._refresh()

    def _press_button(self) -> None:
        text = self.pulse_var.get().strip()
        try:
            duration = int(text)
        except ValueError:
            messagebox.showerror(
                APP_TITLE,
                "Enter a button press time in whole milliseconds.",
                parent=self.root,
            )
            self.pulse_var.set("400")
            return
        if not 1 <= duration <= 60000:
            messagebox.showerror(
                APP_TITLE,
                "Set the button press time from 1 ms to 60000 ms.",
                parent=self.root,
            )
            return
        if self.hold_var.get():
            self.hold_var.set(False)
        self.core.set_button_held(False)
        self.core.pulse_button(duration)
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
        self.core.run_loops(1000 // self.core.config.loop_step_ms)
        self._refresh()

    def _reset_simulator(self) -> None:
        bits = self._get_jumper_bits()
        self._set_running(False)
        self.core.reset(bits)
        self.hold_var.set(False)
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

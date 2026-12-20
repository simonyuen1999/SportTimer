/*
 * Browser front end for the SportTimer7Seg simulator.
 *
 * This file is a JavaScript port of simulator_tk.py. It uses SimulatorCore
 * from simulator_core.js. No Arduino board, FastLED installation, or Arduino
 * CLI is necessary.
 */
(function () {
  "use strict";

  const coreApi = window.SportTimer7Seg;
  if (!coreApi) {
    throw new Error("simulator_core.js did not load.");
  }

  const SimulatorCore = coreApi.SimulatorCore;
  const loadFirmwareConfig = coreApi.loadFirmwareConfig;
  const DEFAULT_FIRMWARE_CONFIG = coreApi.DEFAULT_FIRMWARE_CONFIG;

  const TICK_MS = 20;
  const MAX_FRAME_BUDGET_MS = 9;
  const MAX_REAL_GAP_SECONDS = 0.25;
  const DEFAULT_SPEED = 10;
  const MAX_SPEED = 100000;
  const MAX_LOG_LINES = 8000;

  const DISPLAY_BG = "#060b10";
  const PANEL_BG = "#0e1824";
  const PANEL_OUTLINE = "#1b2d3f";
  const OFF_FILL = "#1d2c3b";
  const OFF_OUTLINE = "#2c4357";
  const DISPLAY_LABEL = "#69849b";

  const STATE_STYLES = {
    "WAITING": { background: "#e0f2fe", color: "#075985" },
    "COUNTDOWN": { background: "#dcfce7", color: "#166534" },
    "FINAL MINUTE": { background: "#ffedd5", color: "#9a3412" },
    "LAST 9 s": { background: "#fee2e2", color: "#b91c1c" },
    "EXPIRED": { background: "#ede9fe", color: "#5b21b6" },
    "VERSION": { background: "#f3e8ff", color: "#6b21a8" },
  };

  /*
   * Geometry of one digit. The firmware has seven segments (A..G), and every
   * segment has ten LEDs. Segment A is the upper-right vertical, B is the top,
   * C is the upper-left, D is the lower-left, E is the bottom, F is the
   * lower-right, and G is the middle. Segments are ordered A..G in the chain.
   */
  const DIGIT_TOP = 24;
  const DIGIT_WIDTH = 180;
  const DIGIT_HEIGHT = 300;
  const DIGIT_LEFTS = [40, 240, 540, 740];
  const DIGIT_OFFSETS = [210, 140, 70, 0];
  const DIGIT_NAMES = ["dig3", "dig2", "dig1", "dig0"];
  const CANVAS_WIDTH = 960;
  const CANVAS_HEIGHT = 380;
  const DOT_X = 480;
  const DOT_Y = [140, 200];
  const LED_RADIUS = 4;
  const GLOW_RADIUS = 7;
  const CANVAS_FONT =
    "11px Consolas, 'SFMono-Regular', Menlo, 'Liberation Mono', monospace";

  const elements = {
    configNote: document.getElementById("config-note"),
    firmwareLink: document.getElementById("firmware-link"),
    infoDialog: document.getElementById("info-dialog"),
    infoTitle: document.getElementById("info-title"),
    infoMessage: document.getElementById("info-message"),
    headerSpeed: document.getElementById("header-speed"),
    canvas: document.getElementById("display"),
    inspector: document.getElementById("inspector"),
    runButton: document.getElementById("run-button"),
    resetButton: document.getElementById("reset-button"),
    stepLoopButton: document.getElementById("step-loop-button"),
    stepSecondButton: document.getElementById("step-second-button"),
    stepCaption: document.getElementById("step-caption"),
    speedSelect: document.getElementById("speed-select"),
    speedInput: document.getElementById("speed-input"),
    speedCustomRow: document.getElementById("speed-custom-row"),
    pressMsInput: document.getElementById("press-ms-input"),
    pressMinus: document.getElementById("press-minus"),
    pressPlus: document.getElementById("press-plus"),
    pressStart: document.getElementById("press-start"),
    pressReset: document.getElementById("press-reset"),
    versionButton: document.getElementById("version-button"),
    pressError: document.getElementById("press-error"),
    pressCaption: document.getElementById("press-caption"),
    holdMinus: document.getElementById("hold-minus"),
    holdPlus: document.getElementById("hold-plus"),
    holdStart: document.getElementById("hold-start"),
    holdReset: document.getElementById("hold-reset"),
    jumperD3: document.getElementById("jumper-d3"),
    jumperD4: document.getElementById("jumper-d4"),
    jumperD5: document.getElementById("jumper-d5"),
    jumperD6: document.getElementById("jumper-d6"),
    jumperSummary: document.getElementById("jumper-summary"),
    stateValue: document.getElementById("state-value"),
    stateSub: document.getElementById("state-sub"),
    relayValue: document.getElementById("relay-value"),
    relaySub: document.getElementById("relay-sub"),
    timeValue: document.getElementById("time-value"),
    timeSub: document.getElementById("time-sub"),
    versionValue: document.getElementById("version-value"),
    versionSub: document.getElementById("version-sub"),
    simTimeValue: document.getElementById("sim-time-value"),
    simTimeSub: document.getElementById("sim-time-sub"),
    variablesBody: document.getElementById("variables-body"),
    logBody: document.getElementById("log-body"),
    clearLogButton: document.getElementById("clear-log-button"),
  };

  const JUMPER_INPUTS = [
    [8, elements.jumperD3],
    [4, elements.jumperD4],
    [2, elements.jumperD5],
    [1, elements.jumperD6],
  ];

  const BUTTON_NAMES = ["minus", "plus", "start", "reset"];
  const PRESS_BUTTONS = {
    minus: elements.pressMinus,
    plus: elements.pressPlus,
    start: elements.pressStart,
    reset: elements.pressReset,
  };
  const HOLD_CHECKBOXES = {
    minus: elements.holdMinus,
    plus: elements.holdPlus,
    start: elements.holdStart,
    reset: elements.holdReset,
  };

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function formatSpeed(value) {
    if (Number.isInteger(value)) {
      return String(value);
    }
    return String(Number(value.toPrecision(6)));
  }

  function formatSimTime(milliseconds) {
    const total = Math.max(0, Math.floor(milliseconds));
    const totalSeconds = Math.floor(total / 1000);
    const millis = total % 1000;
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return (
      pad2(hours) +
      ":" +
      pad2(minutes) +
      ":" +
      pad2(seconds) +
      "." +
      String(millis).padStart(3, "0")
    );
  }

  function displayValue(name, value) {
    if (typeof value === "boolean") {
      return value ? "true" : "false";
    }
    return String(value);
  }

  function isBlack(color) {
    return color.r === 0 && color.g === 0 && color.b === 0;
  }

  function componentHex(value) {
    const clamped = Math.max(0, Math.min(255, Math.trunc(value)));
    return clamped.toString(16).padStart(2, "0");
  }

  function colorHex(color) {
    return (
      "#" +
      componentHex(color.r) +
      componentHex(color.g) +
      componentHex(color.b)
    );
  }

  function glowHex(color) {
    return (
      "#" +
      componentHex(color.r * 0.28) +
      componentHex(color.g * 0.28) +
      componentHex(color.b * 0.28)
    );
  }

  function packColor(color) {
    return (color.r << 16) | (color.g << 8) | color.b;
  }

  function roundedRectPath(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.lineTo(x + width - r, y);
    context.quadraticCurveTo(x + width, y, x + width, y + r);
    context.lineTo(x + width, y + height - r);
    context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    context.lineTo(x + r, y + height);
    context.quadraticCurveTo(x, y + height, x, y + height - r);
    context.lineTo(x, y + r);
    context.quadraticCurveTo(x, y, x + r, y);
    context.closePath();
  }

  function makeLogEntry(event) {
    const line = document.createElement("div");
    line.className = "log-entry log-" + event.kind;

    const time = document.createElement("span");
    time.className = "log-time";
    time.textContent = "[" + formatSimTime(event.timeMs) + "] ";

    const message = document.createElement("span");
    message.className = "log-message";
    message.textContent = event.message;

    line.append(time, message);
    return line;
  }

  class BrowserSimulatorApp {
    constructor(config, configNote) {
      this.core = new SimulatorCore(config);
      this.running = true;
      this.speed = DEFAULT_SPEED;
      this.lastRealMs = null;
      this.lastSimMs = this.core.simMs;
      this.limited = false;
      this.tickTimer = null;
      this.eventIndex = 0;
      this.selectedLed = null;
      this.displayCache = null;
      this.variableRows = new Map();
      this.variableCache = new Map();

      this.stepCaptionText =
        "Step pauses the timer. One loop is " +
        this.core.config.loopDelayMs +
        " ms. The version display uses " +
        this.core.config.versionStepMs +
        " ms steps.";
      this.pressCaptionText =
        "Each press holds the selected button at LOW for this time. " +
        "The firmware needs more than " +
        this.core.config.debounceMs +
        " ms to accept a press.";

      elements.configNote.textContent = configNote;
      elements.stepCaption.textContent = this.stepCaptionText;
      elements.pressCaption.textContent = this.pressCaptionText;
      this.syncSpeedControls();

      this.initializeDisplay();
      this.initializeVariables();
      this.syncJumperCheckboxes();
      this.bindEvents();
      this.refresh();
      this.ensureTick();
    }

    // ------------------------------------------------------------------
    // LED display
    // ------------------------------------------------------------------

    initializeDisplay() {
      const config = this.core.config;
      const canvas = elements.canvas;
      const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));

      this.dpr = dpr;
      canvas.width = CANVAS_WIDTH * dpr;
      canvas.height = CANVAS_HEIGHT * dpr;

      this.context = canvas.getContext("2d");
      this.context.setTransform(dpr, 0, 0, dpr, 0, 0);

      this.ledCenters = new Array(config.numLeds);
      this.haloBackgrounds = new Array(config.numLeds).fill(PANEL_BG);

      for (let digit = 0; digit < DIGIT_LEFTS.length; digit += 1) {
        const left = DIGIT_LEFTS[digit];
        const offset = DIGIT_OFFSETS[digit];
        for (let segment = 0; segment < 7; segment += 1) {
          for (let led = 0; led < config.segLeds; led += 1) {
            const step = led * 10;
            let x;
            let y;
            if (segment === 0) {
              // A: upper-right vertical.
              x = left + 158;
              y = DIGIT_TOP + 48 + step;
            } else if (segment === 1) {
              // B: top horizontal.
              x = left + 45 + step;
              y = DIGIT_TOP + 28;
            } else if (segment === 2) {
              // C: upper-left vertical.
              x = left + 22;
              y = DIGIT_TOP + 48 + step;
            } else if (segment === 3) {
              // D: lower-left vertical.
              x = left + 22;
              y = DIGIT_TOP + 162 + step;
            } else if (segment === 4) {
              // E: bottom horizontal.
              x = left + 45 + step;
              y = DIGIT_TOP + 272;
            } else if (segment === 5) {
              // F: lower-right vertical.
              x = left + 158;
              y = DIGIT_TOP + 162 + step;
            } else {
              // G: middle horizontal.
              x = left + 45 + step;
              y = DIGIT_TOP + 150;
            }
            const index = offset + segment * config.segLeds + led;
            this.ledCenters[index] = [x, y];
          }
        }
      }

      const dot0 = config.numLeds - 2;
      const dot1 = config.numLeds - 1;
      this.ledCenters[dot0] = [DOT_X, DOT_Y[0]];
      this.ledCenters[dot1] = [DOT_X, DOT_Y[1]];
      this.haloBackgrounds[dot0] = DISPLAY_BG;
      this.haloBackgrounds[dot1] = DISPLAY_BG;

      for (let index = 0; index < this.ledCenters.length; index += 1) {
        if (!this.ledCenters[index]) {
          throw new Error("The display geometry must contain NUM_LEDS LEDs.");
        }
      }
      if (this.ledCenters.length !== config.numLeds) {
        throw new Error("The display geometry must contain NUM_LEDS LEDs.");
      }
    }

    drawDisplay() {
      const context = this.context;
      const config = this.core.config;
      const shown = this.core.shown;

      context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      context.fillStyle = DISPLAY_BG;
      context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

      for (const left of DIGIT_LEFTS) {
        roundedRectPath(
          context,
          left,
          DIGIT_TOP,
          DIGIT_WIDTH,
          DIGIT_HEIGHT,
          15
        );
        context.fillStyle = PANEL_BG;
        context.fill();
        context.strokeStyle = PANEL_OUTLINE;
        context.lineWidth = 1;
        context.stroke();
      }

      // Draw all glow circles first. The LED circles go above each glow.
      for (let index = 0; index < shown.length; index += 1) {
        const color = shown[index];
        const [x, y] = this.ledCenters[index];
        context.beginPath();
        context.arc(x, y, GLOW_RADIUS, 0, Math.PI * 2);
        context.fillStyle = isBlack(color)
          ? this.haloBackgrounds[index]
          : glowHex(color);
        context.fill();
      }

      for (let index = 0; index < shown.length; index += 1) {
        const color = shown[index];
        const [x, y] = this.ledCenters[index];
        context.beginPath();
        context.arc(x, y, LED_RADIUS, 0, Math.PI * 2);
        if (isBlack(color)) {
          context.fillStyle = OFF_FILL;
          context.fill();
          context.strokeStyle = OFF_OUTLINE;
          context.lineWidth = 1;
          context.stroke();
        } else {
          const fill = colorHex(color);
          context.fillStyle = fill;
          context.fill();
          context.strokeStyle = fill;
          context.lineWidth = 1;
          context.stroke();
        }
      }

      context.fillStyle = DISPLAY_LABEL;
      context.font = CANVAS_FONT;
      context.textAlign = "center";
      context.textBaseline = "top";

      for (let digit = 0; digit < DIGIT_LEFTS.length; digit += 1) {
        const left = DIGIT_LEFTS[digit];
        const offset = DIGIT_OFFSETS[digit];
        context.fillText(
          DIGIT_NAMES[digit] + "  LEDs " + offset + "-" + (offset + 69),
          left + DIGIT_WIDTH / 2,
          DIGIT_TOP + DIGIT_HEIGHT + 8
        );
      }
      context.fillText(
        "dots " + (config.numLeds - 2) + "," + (config.numLeds - 1),
        DOT_X,
        DIGIT_TOP + DIGIT_HEIGHT + 8
      );

      if (this.selectedLed !== null) {
        const [x, y] = this.ledCenters[this.selectedLed];
        context.beginPath();
        context.arc(x, y, LED_RADIUS + 5, 0, Math.PI * 2);
        context.strokeStyle = "#f8fafc";
        context.lineWidth = 2;
        context.stroke();
      }
    }

    updateDisplay() {
      const shown = this.core.shown;
      let changed =
        this.displayCache === null ||
        this.displayCache.selected !== this.selectedLed ||
        this.displayCache.colors.length !== shown.length;

      if (!changed) {
        for (let index = 0; index < shown.length; index += 1) {
          if (this.displayCache.colors[index] !== packColor(shown[index])) {
            changed = true;
            break;
          }
        }
      }

      if (changed) {
        this.displayCache = {
          selected: this.selectedLed,
          colors: Array.from(shown, function (color) {
            return packColor(color);
          }),
        };
        this.drawDisplay();
      }
    }

    selectLed(index) {
      this.selectedLed = index;
      this.updateInspector();
      this.updateDisplay();
    }

    handleCanvasClick(event) {
      const rect = elements.canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return;
      }

      const x =
        (event.clientX - rect.left) * (CANVAS_WIDTH / rect.width);
      const y =
        (event.clientY - rect.top) * (CANVAS_HEIGHT / rect.height);

      let bestIndex = null;
      let bestDistance = null;
      const reach = Math.pow(LED_RADIUS + 3, 2);

      for (let index = 0; index < this.ledCenters.length; index += 1) {
        const center = this.ledCenters[index];
        const distance =
          Math.pow(center[0] - x, 2) + Math.pow(center[1] - y, 2);
        if (
          distance <= reach &&
          (bestDistance === null || distance < bestDistance)
        ) {
          bestIndex = index;
          bestDistance = distance;
        }
      }

      if (bestIndex !== null) {
        this.selectLed(bestIndex);
      }
    }

    updateInspector() {
      const rawNote =
        "Raw CRGB preview. FastLED master brightness = " +
        this.core.brightness +
        "/255.";
      let text;

      if (this.selectedLed === null) {
        text =
          rawNote + " Click an LED to inspect its chain index and value.";
      } else {
        const index = this.selectedLed;
        const shown = this.core.shown[index];
        const staged = this.core.leds[index];
        text =
          "Selected LED " +
          index +
          ": CRGB(" +
          shown.r +
          ", " +
          shown.g +
          ", " +
          shown.b +
          "). " +
          rawNote;
        if (
          staged.r !== shown.r ||
          staged.g !== shown.g ||
          staged.b !== shown.b
        ) {
          text +=
            " Staged value: CRGB(" +
            staged.r +
            ", " +
            staged.g +
            ", " +
            staged.b +
            ").";
        }
      }

      elements.inspector.textContent = text;
    }

    // ------------------------------------------------------------------
    // Firmware variables and event log
    // ------------------------------------------------------------------

    initializeVariables() {
      const body = elements.variablesBody;
      body.textContent = "";
      this.variableRows.clear();
      this.variableCache.clear();

      this.core.debugVariables().forEach(([name, value], index) => {
        const row = document.createElement("tr");
        if (index % 2 === 1) {
          row.className = "odd";
        }

        const nameCell = document.createElement("td");
        nameCell.textContent = name;

        const valueCell = document.createElement("td");
        valueCell.className = "value";
        const text = displayValue(name, value);
        valueCell.textContent = text;

        row.append(nameCell, valueCell);
        body.append(row);
        this.variableRows.set(name, valueCell);
        this.variableCache.set(name, text);
      });
    }

    updateVariables() {
      for (const [name, value] of this.core.debugVariables()) {
        const text = displayValue(name, value);
        if (this.variableCache.get(name) !== text) {
          this.variableCache.set(name, text);
          const cell = this.variableRows.get(name);
          if (cell) {
            cell.textContent = text;
          }
        }
      }
    }

    drainEvents() {
      const events = this.core.events;
      if (this.eventIndex > events.length) {
        this.eventIndex = 0;
      }
      if (this.eventIndex === events.length) {
        return;
      }

      const list = elements.logBody;
      const firstIndex = Math.max(
        this.eventIndex,
        events.length - MAX_LOG_LINES
      );
      const fragment = document.createDocumentFragment();
      for (let index = firstIndex; index < events.length; index += 1) {
        fragment.appendChild(makeLogEntry(events[index]));
      }
      this.eventIndex = events.length;
      list.appendChild(fragment);

      while (list.childElementCount > MAX_LOG_LINES) {
        list.removeChild(list.firstElementChild);
      }
      list.scrollTop = list.scrollHeight;
    }

    clearLog() {
      elements.logBody.textContent = "";
    }

    // ------------------------------------------------------------------
    // Status tiles and jumper summary
    // ------------------------------------------------------------------

    updateTiles() {
      const core = this.core;
      const config = core.config;
      const phase = core.phase;
      const style = STATE_STYLES[phase] || STATE_STYLES.WAITING;

      const stateValue = elements.stateValue;
      stateValue.textContent = phase;
      stateValue.style.backgroundColor = style.background;
      stateValue.style.color = style.color;
      const buildText =
        "0x" +
        config.buildVersion.toString(16).toUpperCase().padStart(4, "0");
      if (phase === "VERSION") {
        elements.stateSub.textContent =
          buildText +
          "  |  color " +
          Math.max(1, core.versionColorIndex + 1) +
          "/" +
          config.versionColors.length;
      } else if (phase === "EXPIRED") {
        elements.stateSub.textContent =
          "expired display  |  maxMinutes = " + core.maxMinutes;
      } else {
        elements.stateSub.textContent =
          "running = " +
          (core.running ? "true" : "false") +
          "  |  maxMinutes = " +
          core.maxMinutes;
      }

      const relayValue = elements.relayValue;
      const relaySub = elements.relaySub;
      if (core.relayPin) {
        relayValue.textContent = "ON";
        relayValue.style.backgroundColor = "#fee2e2";
        relayValue.style.color = "#b91c1c";
        relaySub.textContent = core.alarmRemainingMs() + " ms remaining";
        relaySub.style.color = "#b91c1c";
      } else {
        relayValue.textContent = "OFF";
        relayValue.style.backgroundColor = "#edf2f6";
        relayValue.style.color = "#64748b";
        relaySub.textContent = "Alarm drive is off";
        relaySub.style.color = "#607282";
      }

      elements.timeValue.textContent = core.timerText();
      elements.timeSub.textContent =
        "currentSeconds = " +
        core.currentSeconds +
        ", displayMinutes = " +
        core.displayMinutes;

      elements.versionValue.textContent = buildText;
      elements.versionSub.textContent = "shown on START + RESET";

      elements.simTimeValue.textContent = formatSimTime(core.simMs);
      let speedSub =
        "loop " +
        core.loopCount.toLocaleString("en-US") +
        "  |  " +
        formatSpeed(this.speed) +
        "x";
      if (core.versionActive) {
        speedSub +=
          "  |  version " + core.versionStepCount.toLocaleString("en-US");
      }
      if (this.limited) {
        speedSub += "  |  CPU limit";
      }
      elements.simTimeSub.textContent = speedSub;
      elements.simTimeSub.style.color = this.limited
        ? "#b45309"
        : "#607282";
    }

    syncJumperCheckboxes() {
      for (const [weight, checkbox] of JUMPER_INPUTS) {
        checkbox.checked = Boolean(this.core.jumperBits & weight);
      }
    }

    getJumperBits() {
      let bits = 0;
      for (const [weight, checkbox] of JUMPER_INPUTS) {
        if (checkbox.checked) {
          bits |= weight;
        }
      }
      return bits;
    }

    onJumperChanged() {
      this.core.setJumpers(this.getJumperBits());
      this.updateJumperSummary();
    }

    updateJumperSummary() {
      const bits = this.getJumperBits();
      const minutes = this.core.config.timerMaxMinutes[bits];
      let text =
        "D3..D6 = " +
        bits.toString(2).padStart(4, "0") +
        "   ->   max " +
        minutes +
        " min";
      if (minutes !== this.core.jumperDefaultMinutes) {
        text += "   (Reset to apply)";
      }
      elements.jumperSummary.textContent = text;
    }

    // ------------------------------------------------------------------
    // Refresh
    // ------------------------------------------------------------------

    refresh() {
      this.drainEvents();
      this.updateDisplay();
      this.updateTiles();
      this.updateVariables();
      this.updateInspector();
      elements.headerSpeed.textContent =
        "Time speed " + formatSpeed(this.speed) + "x";
      this.updateJumperSummary();
    }

    // ------------------------------------------------------------------
    // Inputs and actions
    // ------------------------------------------------------------------

    bindEvents() {
      elements.canvas.addEventListener("click", (event) => {
        this.handleCanvasClick(event);
      });
      elements.firmwareLink.addEventListener("click", (event) => {
        this.openFirmwareViewer(event);
      });

      elements.runButton.addEventListener("click", () => {
        this.toggleRun();
      });
      elements.resetButton.addEventListener("click", () => {
        this.resetSimulator();
      });
      elements.stepLoopButton.addEventListener("click", () => {
        this.stepLoop();
      });
      elements.stepSecondButton.addEventListener("click", () => {
        this.stepSecond();
      });

      for (const name of BUTTON_NAMES) {
        PRESS_BUTTONS[name].addEventListener("click", () => {
          this.pressButton(name);
        });
        HOLD_CHECKBOXES[name].addEventListener("change", () => {
          this.onHoldChanged(name);
        });
      }
      elements.versionButton.addEventListener("click", () => {
        this.pressVersion();
      });
      elements.pressMsInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          this.pressButton("start");
        }
      });
      elements.clearLogButton.addEventListener("click", () => {
        this.clearLog();
      });

      for (const [, checkbox] of JUMPER_INPUTS) {
        checkbox.addEventListener("change", () => {
          this.onJumperChanged();
        });
      }

      elements.speedSelect.addEventListener("change", () => {
        this.onSpeedPresetChanged();
      });
      elements.speedInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          this.onSpeedChanged();
        }
      });
      elements.speedInput.addEventListener("blur", () => {
        if (elements.speedCustomRow.hidden) {
          return;
        }
        this.onSpeedChanged();
      });

      document.addEventListener("keydown", (event) => {
        if (event.key === "F5") {
          event.preventDefault();
          this.toggleRun();
        } else if (event.key === "F6") {
          event.preventDefault();
          this.pressButton("start");
        } else if (event.key === "F7") {
          event.preventDefault();
          this.pressVersion();
        }
      });
    }

    showInfoDialog(title, message) {
      elements.infoTitle.textContent = title;
      elements.infoMessage.textContent = message;
      if (typeof elements.infoDialog.showModal === "function") {
        if (!elements.infoDialog.open) {
          elements.infoDialog.showModal();
        }
      } else {
        window.alert(title + "\n\n" + message);
      }
    }

    async openFirmwareViewer(event) {
      event.preventDefault();

      if (window.location.protocol === "file:") {
        this.showInfoDialog(
          "Cannot open SportTimer7Seg.ino",
          "The browser cannot read local files when the simulator is opened " +
            "directly. Serve this directory over HTTP, then click the link again."
        );
        return;
      }

      const viewer = window.open("about:blank", "_blank");
      if (viewer) {
        try {
          viewer.document.title = "SportTimer7Seg.ino";
          viewer.document.body.textContent = "Loading SportTimer7Seg.ino...";
        } catch (error) {
          // Ignore access errors. The viewer page replaces this document.
        }
      }

      let response;
      try {
        response = await fetch("SportTimer7Seg.ino", { cache: "no-store" });
      } catch (error) {
        response = null;
      }

      if (response === null || !response.ok) {
        if (viewer) {
          viewer.close();
        }
        this.showInfoDialog(
          "Cannot open SportTimer7Seg.ino",
          "The file was not found in this directory, or the web server cannot " +
            "serve it."
        );
        return;
      }

      if (!viewer) {
        this.showInfoDialog(
          "Cannot open a new page",
          "The browser blocked the new page. Allow pop-ups for this site, then " +
            "click the link again."
        );
        return;
      }

      const viewerUrl = new URL(
        "firmware_viewer.html",
        window.location.href
      ).href;
      viewer.location.replace(viewerUrl);
    }

    showPressError(message) {
      elements.pressError.textContent = message;
      elements.pressError.hidden = false;
    }

    hidePressError() {
      elements.pressError.textContent = "";
      elements.pressError.hidden = true;
    }

    pressDuration() {
      const input = elements.pressMsInput;
      const text = input.value.trim();
      const duration = Number(text);

      if (!/^\d+$/.test(text) || !Number.isSafeInteger(duration)) {
        this.showPressError(
          "Enter a button press time in whole milliseconds."
        );
        input.value = "200";
        return null;
      }
      if (duration < 1 || duration > 60000) {
        this.showPressError(
          "Set the button press time from 1 ms to 60000 ms."
        );
        return null;
      }
      this.hidePressError();
      return duration;
    }

    pressButton(name) {
      const duration = this.pressDuration();
      if (duration === null) {
        return;
      }
      const hold = HOLD_CHECKBOXES[name];
      if (hold.checked) {
        hold.checked = false;
      }
      this.core.setButtonHeld(name, false);
      this.core.pulseButton(name, duration);
      if (!this.running) {
        this.refresh();
      }
    }

    pressVersion() {
      const duration = this.pressDuration();
      if (duration === null) {
        return;
      }
      for (const name of ["start", "reset"]) {
        const hold = HOLD_CHECKBOXES[name];
        if (hold.checked) {
          hold.checked = false;
        }
        this.core.setButtonHeld(name, false);
        this.core.pulseButton(name, duration);
      }
      if (!this.running) {
        this.refresh();
      }
    }

    onHoldChanged(name) {
      this.core.setButtonHeld(name, HOLD_CHECKBOXES[name].checked);
      if (!this.running) {
        this.refresh();
      }
    }

    syncSpeedControls() {
      const value = formatSpeed(this.speed);
      const match = Array.from(elements.speedSelect.options).find(
        (option) =>
          option.value !== "custom" && Number(option.value) === this.speed
      );
      elements.speedSelect.value = match ? match.value : "custom";
      elements.speedCustomRow.hidden = Boolean(match);
      if (!match) {
        elements.speedInput.value = value;
      }
    }

    onSpeedPresetChanged() {
      if (elements.speedSelect.value === "custom") {
        elements.speedCustomRow.hidden = false;
        elements.speedInput.value = formatSpeed(this.speed);
        elements.speedInput.focus();
        elements.speedInput.select();
        return;
      }
      this.applySpeed(Number(elements.speedSelect.value));
    }

    applySpeed(speed) {
      this.speed = speed;
      this.syncSpeedControls();
      this.lastRealMs = performance.now();
      this.lastSimMs = this.core.simMs;
      this.limited = false;
      elements.headerSpeed.textContent =
        "Time speed " + formatSpeed(this.speed) + "x";
      if (!this.running) {
        this.refresh();
      }
    }

    onSpeedChanged() {
      const input = elements.speedInput;
      const trimmed = input.value.trim();
      const text = trimmed.toLowerCase().endsWith("x")
        ? trimmed.slice(0, -1).trim()
        : trimmed;
      const speed = Number(text);

      if (
        text === "" ||
        !Number.isFinite(speed) ||
        speed < 0.01 ||
        speed > MAX_SPEED
      ) {
        input.classList.add("invalid");
        input.value = formatSpeed(this.speed);
        window.setTimeout(() => {
          input.classList.remove("invalid");
        }, 600);
        return;
      }

      input.classList.remove("invalid");
      this.applySpeed(speed);
    }

    setRunning(running) {
      this.running = running;
      elements.runButton.textContent = running ? "Pause" : "Run";
      if (running) {
        this.lastRealMs = null;
        this.lastSimMs = this.core.simMs;
        this.limited = false;
        this.ensureTick();
      }
    }

    toggleRun() {
      this.setRunning(!this.running);
      this.refresh();
    }

    stepLoop() {
      if (this.running) {
        this.setRunning(false);
      }
      this.core.stepLoop();
      this.refresh();
    }

    stepSecond() {
      if (this.running) {
        this.setRunning(false);
      }
      this.core.runForMs(1000);
      this.refresh();
    }

    resetSimulator() {
      const bits = this.getJumperBits();
      this.setRunning(false);
      this.core.reset(bits);
      for (const name of BUTTON_NAMES) {
        HOLD_CHECKBOXES[name].checked = false;
      }
      this.eventIndex = 0;
      this.clearLog();
      this.lastRealMs = null;
      this.lastSimMs = this.core.simMs;
      this.limited = false;
      this.variableCache.clear();
      this.hidePressError();
      this.refresh();
    }

    // ------------------------------------------------------------------
    // Virtual-time scheduler
    // ------------------------------------------------------------------

    ensureTick() {
      if (this.tickTimer === null) {
        this.tickTimer = window.setTimeout(() => {
          this.tick();
        }, TICK_MS);
      }
    }

    tick() {
      this.tickTimer = null;
      if (!this.running) {
        return;
      }

      const now = performance.now();
      if (this.lastRealMs === null) {
        this.lastRealMs = now;
        this.lastSimMs = this.core.simMs;
      } else {
        const elapsedSeconds = Math.min(
          (now - this.lastRealMs) / 1000,
          MAX_REAL_GAP_SECONDS
        );
        this.lastRealMs = now;
        this.lastSimMs += elapsedSeconds * 1000 * this.speed;
        this.advanceTo(this.lastSimMs);
      }

      this.refresh();
      this.ensureTick();
    }

    advanceTo(targetMs) {
      const core = this.core;
      const deadline = performance.now() + MAX_FRAME_BUDGET_MS;
      let loops = 0;

      while (core.simMs <= targetMs) {
        core.stepLoop();
        loops += 1;
        if ((loops & 31) === 0 && performance.now() >= deadline) {
          break;
        }
      }

      if (core.simMs <= targetMs) {
        // The CPU budget stopped this frame. Drop the backlog and keep
        // the firmware clock consistent.
        this.lastSimMs = core.simMs;
        this.limited = true;
      } else {
        this.limited = false;
      }
    }
  }

  async function fetchText(file) {
    const response = await fetch(file, { cache: "no-store" });
    if (!response.ok) {
      throw new Error("HTTP " + response.status);
    }
    return response.text();
  }

  async function loadConfig() {
    if (window.location.protocol === "file:") {
      return {
        config: DEFAULT_FIRMWARE_CONFIG,
        note:
          "Firmware constants: built-in snapshot. " +
          "Serve this directory over HTTP to read SportTimer7Seg.ino.",
      };
    }

    try {
      const source = await fetchText("SportTimer7Seg.ino");
      let headerLoaded = false;
      let header = null;
      try {
        header = await fetchText("build_version.h");
        headerLoaded = true;
      } catch (error) {
        console.warn(
          "Cannot read build_version.h. The built-in build version is used.",
          error
        );
      }
      const config = loadFirmwareConfig(source, header);
      if (!headerLoaded) {
        config.buildVersion = DEFAULT_FIRMWARE_CONFIG.buildVersion;
      }
      return {
        config: config,
        note: headerLoaded
          ? "Firmware constants: loaded from SportTimer7Seg.ino and build_version.h"
          : "Firmware constants: loaded from SportTimer7Seg.ino. " +
            "build_version.h is not available; the build version uses the built-in snapshot.",
      };
    } catch (error) {
      console.warn(
        "Cannot read SportTimer7Seg.ino. The simulator uses the built-in constants.",
        error
      );
      return {
        config: DEFAULT_FIRMWARE_CONFIG,
        note:
          "Firmware constants: built-in snapshot. " +
          "Serve this directory over HTTP to read SportTimer7Seg.ino.",
      };
    }
  }

  loadConfig()
    .then(({ config, note }) => {
      const app = new BrowserSimulatorApp(config, note);
      window.sportTimer7SegSimulator = app;
    })
    .catch((error) => {
      console.error(error);
      elements.configNote.textContent =
        "Simulator error: " + error.message;
    });
})();

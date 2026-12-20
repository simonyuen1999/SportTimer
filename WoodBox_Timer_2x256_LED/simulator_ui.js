/*
 * Browser front end for the CircuitPython WoodBox timer simulator.
 *
 * It uses the two 16 x 16 NeoPixel panels, the 7-LED status circle, the
 * SSD1306 OLED message, and the buttons from code.py.
 */
(function () {
  "use strict";

  const coreApi = window.WoodBoxTimer;
  if (!coreApi) {
    throw new Error("simulator_core.js did not load.");
  }

  const SimulatorCore = coreApi.SimulatorCore;
  const loadFirmwareConfig = coreApi.loadFirmwareConfig;
  const DEFAULT_FIRMWARE_CONFIG = coreApi.DEFAULT_FIRMWARE_CONFIG;
  const LOGICAL_TO_CHAIN = coreApi.LOGICAL_TO_CHAIN;

  const TICK_MS = 20;
  const MAX_FRAME_BUDGET_MS = 9;
  const MAX_REAL_GAP_SECONDS = 0.25;
  const DEFAULT_SPEED = 10;
  const MAX_SPEED = 100000;
  const MAX_LOG_LINES = 8000;
  const PREVIEW_GAIN = 80;

  const DISPLAY_BG = "#060b10";
  const PANEL_BG = "#0e1824";
  const PANEL_OUTLINE = "#1b2d3f";
  const OFF_FILL = "#1d2c3b";
  const OFF_OUTLINE = "#2c4357";
  const DISPLAY_LABEL = "#69849b";

  const STATE_STYLES = {
    "TIME UP": { background: "#e0f2fe", color: "#075985" },
    "COUNTDOWN": { background: "#dcfce7", color: "#166534" },
    "BEEP": { background: "#fee2e2", color: "#b91c1c" },
  };

  const PANEL = {
    width: 940,
    height: 520,
    top: 21,
    leftX: 12,
    panelSize: 448,
    gap: 20,
    cell: 28,
    ledRadius: 6,
    glowRadius: 10,
  };
  PANEL.rightX = PANEL.leftX + PANEL.panelSize + PANEL.gap;

  const OLED = {
    width: 384,
    height: 192,
    scale: 3,
    logicalWidth: 128,
    logicalHeight: 64,
  };

  const LED7 = {
    width: 160,
    height: 200,
    centerX: 80,
    centerY: 88,
    ringRadius: 55,
    ledRadius: 10,
    glowRadius: 15,
  };

  const elements = {
    configNote: document.getElementById("config-note"),
    firmwareLink: document.getElementById("firmware-link"),
    infoDialog: document.getElementById("info-dialog"),
    infoTitle: document.getElementById("info-title"),
    infoMessage: document.getElementById("info-message"),
    headerSpeed: document.getElementById("header-speed"),
    panelCanvas: document.getElementById("panel-display"),
    oledCanvas: document.getElementById("oled-display"),
    led7Canvas: document.getElementById("led7-display"),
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
    pressWhite: document.getElementById("press-white"),
    pressBlack: document.getElementById("press-black"),
    pressYellow: document.getElementById("press-yellow"),
    pressError: document.getElementById("press-error"),
    pressCaption: document.getElementById("press-caption"),
    holdWhite: document.getElementById("hold-white"),
    holdBlack: document.getElementById("hold-black"),
    holdYellow: document.getElementById("hold-yellow"),
    option0: document.getElementById("option-0"),
    option1: document.getElementById("option-1"),
    option2: document.getElementById("option-2"),
    option3: document.getElementById("option-3"),
    optionSummary: document.getElementById("option-summary"),
    stateValue: document.getElementById("state-value"),
    stateSub: document.getElementById("state-sub"),
    relayValue: document.getElementById("relay-value"),
    relaySub: document.getElementById("relay-sub"),
    timeValue: document.getElementById("time-value"),
    timeSub: document.getElementById("time-sub"),
    optionValue: document.getElementById("option-value"),
    optionSub: document.getElementById("option-sub"),
    simTimeValue: document.getElementById("sim-time-value"),
    simTimeSub: document.getElementById("sim-time-sub"),
    variablesBody: document.getElementById("variables-body"),
    logBody: document.getElementById("log-body"),
    clearLogButton: document.getElementById("clear-log-button"),
  };

  const BUTTON_NAMES = ["white", "black", "yellow"];
  const PRESS_BUTTONS = {
    white: elements.pressWhite,
    black: elements.pressBlack,
    yellow: elements.pressYellow,
  };
  const HOLD_CHECKBOXES = {
    white: elements.holdWhite,
    black: elements.holdBlack,
    yellow: elements.holdYellow,
  };
  const OPTION_INPUTS = [
    [1, elements.option0],
    [2, elements.option1],
    [4, elements.option2],
    [8, elements.option3],
  ];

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
      pad2(hours) + ":" + pad2(minutes) + ":" + pad2(seconds) + "." +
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
    return "#" + componentHex(color.r) + componentHex(color.g) + componentHex(color.b);
  }

  function glowHex(color) {
    return (
      "rgba(" +
      Math.max(0, Math.min(255, Math.trunc(color.r))) + "," +
      Math.max(0, Math.min(255, Math.trunc(color.g))) + "," +
      Math.max(0, Math.min(255, Math.trunc(color.b))) + ",0.30)"
    );
  }

  function packColor(color) {
    return (color.r << 16) | (color.g << 8) | color.b;
  }

  function visibleColor(color, brightness) {
    return {
      r: Math.max(0, Math.min(255, Math.round(color.r * brightness * PREVIEW_GAIN))),
      g: Math.max(0, Math.min(255, Math.round(color.g * brightness * PREVIEW_GAIN))),
      b: Math.max(0, Math.min(255, Math.round(color.b * brightness * PREVIEW_GAIN))),
    };
  }

  function roundedRectPath(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + width, y, x + width, y + height, r);
    context.arcTo(x + width, y + height, x, y + height, r);
    context.arcTo(x, y + height, x, y, r);
    context.arcTo(x, y, x + width, y, r);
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
      this.selectedPanel = null;
      this.selectedLed7 = null;
      this.panelCenters = [];
      this.led7Centers = [];
      this.displayCache = null;
      this.variableRows = new Map();
      this.variableCache = new Map();

      this.stepCaptionText =
        "Step pauses the timer. One normal loop is " +
        this.core.config.loopSleepMs / 1000 +
        " s. The buzzer pass uses three 1 s steps.";
      this.pressCaptionText =
        "The code reads the buttons once for each loop. It does not debounce. " +
        "Hold a button to keep the action active. Press time = " +
        this.core.config.loopSleepMs +
        " ms for one loop.";

      elements.configNote.textContent = configNote;
      elements.stepCaption.textContent = this.stepCaptionText;
      elements.pressCaption.textContent = this.pressCaptionText;

      this.syncSpeedControls();
      this.initializeDisplays();
      this.initializeVariables();
      this.syncOptionCheckboxes();
      this.bindEvents();
      this.refresh();
      this.ensureTick();
    }

    // ------------------------------------------------------------------
    // Display setup
    // ------------------------------------------------------------------

    initializeDisplays() {
      const config = this.core.config;
      const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
      this.dpr = dpr;

      elements.panelCanvas.width = PANEL.width * dpr;
      elements.panelCanvas.height = PANEL.height * dpr;
      this.panelContext = elements.panelCanvas.getContext("2d");
      this.panelContext.setTransform(dpr, 0, 0, dpr, 0, 0);

      elements.oledCanvas.width = OLED.width * dpr;
      elements.oledCanvas.height = OLED.height * dpr;
      this.oledContext = elements.oledCanvas.getContext("2d");

      elements.led7Canvas.width = LED7.width * dpr;
      elements.led7Canvas.height = LED7.height * dpr;
      this.led7Context = elements.led7Canvas.getContext("2d");
      this.led7Context.setTransform(dpr, 0, 0, dpr, 0, 0);

      for (let logical = 0; logical < config.numPixels; logical += 1) {
        const row = Math.floor(logical / 32);
        const col = logical % 32;
        let x;
        if (col < 16) {
          x = PANEL.leftX + col * PANEL.cell + PANEL.cell / 2;
        } else {
          x = PANEL.rightX + (col - 16) * PANEL.cell + PANEL.cell / 2;
        }
        const y = PANEL.top + row * PANEL.cell + PANEL.cell / 2;
        this.panelCenters.push([x, y]);
      }

      for (let index = 0; index < config.numLed; index += 1) {
        const angle = (-Math.PI / 2) + (index * Math.PI * 2) / config.numLed;
        this.led7Centers.push([
          LED7.centerX + Math.cos(angle) * LED7.ringRadius,
          LED7.centerY + Math.sin(angle) * LED7.ringRadius,
        ]);
      }
    }

    drawPanels() {
      const context = this.panelContext;
      const core = this.core;
      const config = core.config;
      const logicalPixels = core.displayPixels();

      context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      context.clearRect(0, 0, PANEL.width, PANEL.height);
      context.fillStyle = DISPLAY_BG;
      context.fillRect(0, 0, PANEL.width, PANEL.height);

      for (const x of [PANEL.leftX, PANEL.rightX]) {
        roundedRectPath(context, x, PANEL.top, PANEL.panelSize, PANEL.panelSize, 10);
        context.fillStyle = PANEL_BG;
        context.fill();
        context.strokeStyle = PANEL_OUTLINE;
        context.lineWidth = 1;
        context.stroke();
      }

      for (let index = 0; index < logicalPixels.length; index += 1) {
        const color = visibleColor(logicalPixels[index], config.pixelsBrightness);
        const [x, y] = this.panelCenters[index];
        context.beginPath();
        context.arc(x, y, PANEL.glowRadius, 0, Math.PI * 2);
        context.fillStyle = isBlack(color) ? PANEL_BG : glowHex(color);
        context.fill();
      }

      for (let index = 0; index < logicalPixels.length; index += 1) {
        const color = visibleColor(logicalPixels[index], config.pixelsBrightness);
        const [x, y] = this.panelCenters[index];
        context.beginPath();
        context.arc(x, y, PANEL.ledRadius, 0, Math.PI * 2);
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
      context.font = "14px Consolas, 'SFMono-Regular', Menlo, 'Liberation Mono', monospace";
      context.textAlign = "center";
      context.textBaseline = "top";
      context.fillText(
        "LED 0-255",
        PANEL.leftX + PANEL.panelSize / 2,
        PANEL.top + PANEL.panelSize + 11
      );
      context.fillText(
        "LED 256-511",
        PANEL.rightX + PANEL.panelSize / 2,
        PANEL.top + PANEL.panelSize + 11
      );
      context.fillStyle = "#4f6a80";
      context.font = "12px Consolas, 'SFMono-Regular', Menlo, 'Liberation Mono', monospace";
      context.fillText(
        "32 x 16 logical display",
        PANEL.width / 2,
        PANEL.top + PANEL.panelSize + 27
      );

      if (this.selectedPanel !== null) {
        const [x, y] = this.panelCenters[this.selectedPanel];
        context.beginPath();
        context.arc(x, y, PANEL.ledRadius + 5, 0, Math.PI * 2);
        context.strokeStyle = "#f8fafc";
        context.lineWidth = 2;
        context.stroke();
      }
    }

    drawOled() {
      const context = this.oledContext;
      const core = this.core;
      context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      context.clearRect(0, 0, OLED.width, OLED.height);
      context.fillStyle = "#000000";
      context.fillRect(0, 0, OLED.width, OLED.height);

      context.save();
      context.scale(OLED.scale, OLED.scale);
      context.fillStyle = "#ffffff";
      context.font = "8px 'Courier New', Courier, monospace";
      context.textAlign = "left";
      context.textBaseline = "top";
      for (const line of core.oledLines) {
        context.fillText(line.text, line.x, line.y);
      }
      context.restore();
    }

    drawLed7() {
      const context = this.led7Context;
      const core = this.core;
      const config = core.config;

      context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      context.clearRect(0, 0, LED7.width, LED7.height);
      context.fillStyle = DISPLAY_BG;
      context.fillRect(0, 0, LED7.width, LED7.height);

      context.beginPath();
      context.arc(LED7.centerX, LED7.centerY, LED7.ringRadius + 20, 0, Math.PI * 2);
      context.strokeStyle = PANEL_OUTLINE;
      context.lineWidth = 1;
      context.stroke();

      for (let index = 0; index < core.led7.length; index += 1) {
        const color = visibleColor(core.led7[index], config.ledBrightness);
        const [x, y] = this.led7Centers[index];
        context.beginPath();
        context.arc(x, y, LED7.glowRadius, 0, Math.PI * 2);
        context.fillStyle = isBlack(color) ? PANEL_BG : glowHex(color);
        context.fill();
      }

      for (let index = 0; index < core.led7.length; index += 1) {
        const color = visibleColor(core.led7[index], config.ledBrightness);
        const [x, y] = this.led7Centers[index];
        context.beginPath();
        context.arc(x, y, LED7.ledRadius, 0, Math.PI * 2);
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
      context.font = "14px Consolas, 'SFMono-Regular', Menlo, 'Liberation Mono', monospace";
      context.textAlign = "center";
      context.textBaseline = "top";
      for (let index = 0; index < core.led7.length; index += 1) {
        const angle = (-Math.PI / 2) + (index * Math.PI * 2) / config.numLed;
        const lx = LED7.centerX + Math.cos(angle) * (LED7.ringRadius + 30);
        const ly = LED7.centerY + Math.sin(angle) * (LED7.ringRadius + 30);
        context.fillText(String(index), lx, ly - 6);
      }

      if (this.selectedLed7 !== null) {
        const [x, y] = this.led7Centers[this.selectedLed7];
        context.beginPath();
        context.arc(x, y, LED7.ledRadius + 5, 0, Math.PI * 2);
        context.strokeStyle = "#f8fafc";
        context.lineWidth = 2;
        context.stroke();
      }
    }

    updateDisplays() {
      const core = this.core;
      const logicalPixels = core.displayPixels();
      const rawColors = Array.from(logicalPixels, function (color) {
        return packColor(color);
      });
      const cache = this.displayCache;
      let panelChanged =
        cache === null ||
        cache.panelSelected !== this.selectedPanel ||
        cache.panelColors.length !== rawColors.length;
      if (!panelChanged) {
        for (let index = 0; index < rawColors.length; index += 1) {
          if (cache.panelColors[index] !== rawColors[index]) {
            panelChanged = true;
            break;
          }
        }
      }

      const led7Colors = Array.from(core.led7, function (color) {
        return packColor(color);
      });
      let led7Changed =
        cache === null ||
        cache.led7Selected !== this.selectedLed7 ||
        cache.led7Colors.length !== led7Colors.length;
      if (!led7Changed) {
        for (let index = 0; index < led7Colors.length; index += 1) {
          if (cache.led7Colors[index] !== led7Colors[index]) {
            led7Changed = true;
            break;
          }
        }
      }

      const oledKey = core.oledLines
        .map(function (line) { return line.x + "," + line.y + "," + line.text; })
        .join("|");
      const oledChanged = cache === null || cache.oledKey !== oledKey;

      if (panelChanged) {
        this.drawPanels();
      }
      if (led7Changed) {
        this.drawLed7();
      }
      if (oledChanged) {
        this.drawOled();
      }

      if (panelChanged || led7Changed || oledChanged) {
        this.displayCache = {
          panelSelected: this.selectedPanel,
          panelColors: rawColors,
          led7Selected: this.selectedLed7,
          led7Colors: led7Colors,
          oledKey: oledKey,
        };
      }
    }

    // ------------------------------------------------------------------
    // Selection and inspector
    // ------------------------------------------------------------------

    selectPanel(logical) {
      this.selectedPanel = logical;
      this.selectedLed7 = null;
      this.updateInspector();
      this.updateDisplays();
    }

    selectLed7(index) {
      this.selectedLed7 = index;
      this.selectedPanel = null;
      this.updateInspector();
      this.updateDisplays();
    }

    handlePanelClick(event) {
      const rect = elements.panelCanvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return;
      }
      const x = (event.clientX - rect.left) * (PANEL.width / rect.width);
      const y = (event.clientY - rect.top) * (PANEL.height / rect.height);
      const reach = Math.pow(PANEL.ledRadius + 3, 2);
      let best = null;
      let bestDistance = null;
      for (let index = 0; index < this.panelCenters.length; index += 1) {
        const center = this.panelCenters[index];
        const distance = Math.pow(center[0] - x, 2) + Math.pow(center[1] - y, 2);
        if (distance <= reach && (bestDistance === null || distance < bestDistance)) {
          best = index;
          bestDistance = distance;
        }
      }
      if (best !== null) {
        this.selectPanel(best);
      }
    }

    handleLed7Click(event) {
      const rect = elements.led7Canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return;
      }
      const x = (event.clientX - rect.left) * (LED7.width / rect.width);
      const y = (event.clientY - rect.top) * (LED7.height / rect.height);
      const reach = Math.pow(LED7.ledRadius + 3, 2);
      let best = null;
      let bestDistance = null;
      for (let index = 0; index < this.led7Centers.length; index += 1) {
        const center = this.led7Centers[index];
        const distance = Math.pow(center[0] - x, 2) + Math.pow(center[1] - y, 2);
        if (distance <= reach && (bestDistance === null || distance < bestDistance)) {
          best = index;
          bestDistance = distance;
        }
      }
      if (best !== null) {
        this.selectLed7(best);
      }
    }

    updateInspector() {
      const core = this.core;
      const config = core.config;
      const preview =
        "Raw NeoPixel values are shown here. Preview gain = " + PREVIEW_GAIN +
        "x. 512-LED brightness = " + config.pixelsBrightness +
        "; 7-LED brightness = " + config.ledBrightness + ".";
      if (this.selectedPanel !== null) {
        const logical = this.selectedPanel;
        const chain = LOGICAL_TO_CHAIN[logical];
        const color = core.pixels[chain];
        const row = Math.floor(logical / 32);
        const col = logical % 32;
        const panelName = col < 16 ? "LED 0-255 panel" : "LED 256-511 panel";
        elements.inspector.textContent =
          "Selected 512-LED logical (" + row + "," + col + "), " + panelName +
          ", chain index " + chain + ": RGB(" + color.r + ", " + color.g + ", " +
          color.b + "). " + preview;
      } else if (this.selectedLed7 !== null) {
        const index = this.selectedLed7;
        const color = core.led7[index];
        elements.inspector.textContent =
          "Selected 7-LED index " + index + ": RGB(" + color.r + ", " +
          color.g + ", " + color.b + "). " + preview;
      } else {
        elements.inspector.textContent =
          "Click a 512-LED or a 7-LED to inspect its value. " + preview;
      }
    }

    // ------------------------------------------------------------------
    // Variables, events, and status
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
      const firstIndex = Math.max(this.eventIndex, events.length - MAX_LOG_LINES);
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

    updateTiles() {
      const core = this.core;
      const config = core.config;
      const phase = core.phase;
      const style = STATE_STYLES[phase] || STATE_STYLES["TIME UP"];

      const stateValue = elements.stateValue;
      stateValue.textContent = phase;
      stateValue.style.backgroundColor = style.background;
      stateValue.style.color = style.color;
      if (phase === "BEEP") {
        elements.stateSub.textContent =
          "beepStage = " + core.beepStage + "  |  timer = " + core.timer;
      } else if (phase === "COUNTDOWN") {
        elements.stateSub.textContent =
          "timer = " + core.timer + "  |  blink = " +
          (core.blink ? "true" : "false");
      } else {
        elements.stateSub.textContent =
          "timer = " + core.timer + "  |  bSound = " +
          (core.bSound ? "true" : "false");
      }

      const relayValue = elements.relayValue;
      const relaySub = elements.relaySub;
      if (core.relayPin) {
        relayValue.textContent = "ON";
        relayValue.style.backgroundColor = "#fee2e2";
        relayValue.style.color = "#b91c1c";
        relaySub.textContent = "Buzzer relay ON";
        relaySub.style.color = "#b91c1c";
      } else {
        relayValue.textContent = "OFF";
        relayValue.style.backgroundColor = "#edf2f6";
        relayValue.style.color = "#64748b";
        relaySub.textContent = "Relay OFF";
        relaySub.style.color = "#607282";
      }

      elements.timeValue.textContent = core.timerText();
      elements.timeSub.textContent =
        "timer = " + core.timer + " s  |  min = " + core.lastMin +
        ", sec = " + core.lastSec;

      elements.optionValue.textContent = String(core.option);
      elements.optionSub.textContent =
        "default " + config.defaultTimer[core.option] + " min / " +
        config.defaultValue[core.option] + " s";

      elements.simTimeValue.textContent = formatSimTime(core.simMs);
      let speedSub =
        "loop " + core.loopCount.toLocaleString("en-US") + "  |  " +
        formatSpeed(this.speed) + "x";
      if (core.beepStage) {
        speedSub += "  |  beep stage " + core.beepStage;
      }
      if (this.limited) {
        speedSub += "  |  CPU limit";
      }
      elements.simTimeSub.textContent = speedSub;
      elements.simTimeSub.style.color = this.limited ? "#b45309" : "#607282";
    }

    syncOptionCheckboxes() {
      for (const [weight, checkbox] of OPTION_INPUTS) {
        checkbox.checked = Boolean(this.core.optionBits & weight);
      }
    }

    getOptionBits() {
      let bits = 0;
      for (const [weight, checkbox] of OPTION_INPUTS) {
        if (checkbox.checked) {
          bits |= weight;
        }
      }
      return bits;
    }

    updateOptionSummary() {
      const bits = this.getOptionBits();
      const minutes = this.core.config.defaultTimer[bits];
      const seconds = this.core.config.defaultValue[bits];
      let text =
        "opt3..opt0 = " + bits.toString(2).padStart(4, "0") +
        "   ->   option " + bits + ": " + minutes + " min / " + seconds + " s";
      if (bits !== this.core.option) {
        text += "   (Reset to apply)";
      }
      elements.optionSummary.textContent = text;
    }

    refresh() {
      this.drainEvents();
      this.updateDisplays();
      this.updateTiles();
      this.updateVariables();
      this.updateInspector();
      elements.headerSpeed.textContent =
        "Time speed " + formatSpeed(this.speed) + "x";
      this.updateOptionSummary();
    }

    // ------------------------------------------------------------------
    // Inputs and actions
    // ------------------------------------------------------------------

    bindEvents() {
      elements.panelCanvas.addEventListener("click", (event) => {
        this.handlePanelClick(event);
      });
      elements.led7Canvas.addEventListener("click", (event) => {
        this.handleLed7Click(event);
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
      elements.pressMsInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          this.pressButton("white");
        }
      });
      elements.clearLogButton.addEventListener("click", () => {
        this.clearLog();
      });

      for (const [, checkbox] of OPTION_INPUTS) {
        checkbox.addEventListener("change", () => {
          this.onOptionChanged();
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
          this.pressButton("white");
        } else if (event.key === "F7") {
          event.preventDefault();
          this.pressButton("yellow");
        } else if (event.key === "F8") {
          event.preventDefault();
          this.pressButton("black");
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
          "Cannot open code.py",
          "The browser cannot read local files when the simulator is opened " +
            "directly. Serve this directory over HTTP, then click the link again."
        );
        return;
      }
      const viewer = window.open("about:blank", "_blank");
      if (viewer) {
        try {
          viewer.document.title = "code.py";
          viewer.document.body.textContent = "Loading code.py...";
        } catch (error) {
          // The viewer page replaces this document.
        }
      }
      let response;
      try {
        response = await fetch("code.py", { cache: "no-store" });
      } catch (error) {
        response = null;
      }
      if (response === null || !response.ok) {
        if (viewer) {
          viewer.close();
        }
        this.showInfoDialog(
          "Cannot open code.py",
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
      const viewerUrl = new URL("firmware_viewer.html", window.location.href).href;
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
        this.showPressError("Enter a button press time in whole milliseconds.");
        input.value = "1000";
        return null;
      }
      if (duration < 1 || duration > 60000) {
        this.showPressError("Set the button press time from 1 ms to 60000 ms.");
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

    onHoldChanged(name) {
      this.core.setButtonHeld(name, HOLD_CHECKBOXES[name].checked);
      if (!this.running) {
        this.refresh();
      }
    }

    onOptionChanged() {
      this.core.setOptionBits(this.getOptionBits());
      this.updateOptionSummary();
    }

    syncSpeedControls() {
      const value = formatSpeed(this.speed);
      const match = Array.from(elements.speedSelect.options).find(
        (option) => option.value !== "custom" && Number(option.value) === this.speed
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
        text === "" || !Number.isFinite(speed) || speed < 0.01 || speed > MAX_SPEED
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
      const bits = this.getOptionBits();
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
        this.lastSimMs = core.simMs;
        this.limited = true;
      } else {
        this.limited = false;
      }
    }
  }

  async function loadConfig() {
    if (window.location.protocol === "file:") {
      return {
        config: DEFAULT_FIRMWARE_CONFIG,
        note:
          "Firmware constants: built-in snapshot. " +
          "Serve this directory over HTTP to read code.py.",
      };
    }
    try {
      const response = await fetch("code.py", { cache: "no-store" });
      if (!response.ok) {
        throw new Error("HTTP " + response.status);
      }
      const source = await response.text();
      return {
        config: loadFirmwareConfig(source),
        note: "Firmware constants and display tables: loaded from code.py",
      };
    } catch (error) {
      console.warn(
        "Cannot read code.py. The simulator uses the built-in constants.",
        error
      );
      return {
        config: DEFAULT_FIRMWARE_CONFIG,
        note:
          "Firmware constants: built-in snapshot. " +
          "Serve this directory over HTTP to read code.py.",
      };
    }
  }

  loadConfig()
    .then(({ config, note }) => {
      const app = new BrowserSimulatorApp(config, note);
      window.woodBoxTimerSimulator = app;
    })
    .catch((error) => {
      console.error(error);
      elements.configNote.textContent = "Simulator error: " + error.message;
    });
})();

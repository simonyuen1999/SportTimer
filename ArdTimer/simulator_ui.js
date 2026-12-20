/*
 * Browser front end for the ArdTimer simulator.
 *
 * This file is a JavaScript port of simulator_tk.py. It uses SimulatorCore
 * from simulator_core.js. No Arduino board or U8g2 installation is necessary.
 */
(function () {
  "use strict";

  const coreApi = window.ArdTimer;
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

  const OLED_BG = "#060b10";
  const OLED_FG = "#f1f5f9";
  const OLED_FONT_FAMILY =
    "Consolas, 'SFMono-Regular', Menlo, 'Liberation Mono', monospace";
  const OLED_SMALL_FONT = "10px " + OLED_FONT_FAMILY;
  const OLED_BIG_FONT = "bold 42px " + OLED_FONT_FAMILY;

  const STATE_STYLES = {
    "BOOT": { background: "#e0f2fe", color: "#075985" },
    "IDLE": { background: "#e2e8f0", color: "#334155" },
    "RUNNING": { background: "#dcfce7", color: "#166534" },
    "ALARM": { background: "#fee2e2", color: "#b91c1c" },
  };

  const elements = {
    configNote: document.getElementById("config-note"),
    firmwareLink: document.getElementById("firmware-link"),
    infoDialog: document.getElementById("info-dialog"),
    infoTitle: document.getElementById("info-title"),
    infoMessage: document.getElementById("info-message"),
    headerSpeed: document.getElementById("header-speed"),
    canvas: document.getElementById("display"),
    displayNote: document.getElementById("display-note"),
    runButton: document.getElementById("run-button"),
    resetButton: document.getElementById("reset-button"),
    stepLoopButton: document.getElementById("step-loop-button"),
    stepSecondButton: document.getElementById("step-second-button"),
    stepCaption: document.getElementById("step-caption"),
    speedSelect: document.getElementById("speed-select"),
    speedInput: document.getElementById("speed-input"),
    speedCustomRow: document.getElementById("speed-custom-row"),
    pressButton: document.getElementById("press-button"),
    pressMsInput: document.getElementById("press-ms-input"),
    pressError: document.getElementById("press-error"),
    buttonCaption: document.getElementById("button-caption"),
    holdCheckbox: document.getElementById("hold-checkbox"),
    holdLabel: document.getElementById("hold-label"),
    jumper0: document.getElementById("jumper-0"),
    jumper1: document.getElementById("jumper-1"),
    jumper2: document.getElementById("jumper-2"),
    jumperLabel0: document.getElementById("jumper-label-0"),
    jumperLabel1: document.getElementById("jumper-label-1"),
    jumperLabel2: document.getElementById("jumper-label-2"),
    jumperCaption: document.getElementById("jumper-caption"),
    jumperSummary: document.getElementById("jumper-summary"),
    relayTitle: document.getElementById("relay-title"),
    ledTitle: document.getElementById("led-title"),
    stateValue: document.getElementById("state-value"),
    stateSub: document.getElementById("state-sub"),
    relayValue: document.getElementById("relay-value"),
    relaySub: document.getElementById("relay-sub"),
    ledValue: document.getElementById("led-value"),
    ledSub: document.getElementById("led-sub"),
    timeValue: document.getElementById("time-value"),
    timeSub: document.getElementById("time-sub"),
    simTimeValue: document.getElementById("sim-time-value"),
    simTimeSub: document.getElementById("sim-time-sub"),
    variablesBody: document.getElementById("variables-body"),
    logBody: document.getElementById("log-body"),
    clearLogButton: document.getElementById("clear-log-button"),
  };

  const JUMPER_INPUTS = [
    [4, elements.jumper0],
    [2, elements.jumper1],
    [1, elements.jumper2],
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
    if (name === "lastFrameKey") {
      return (
        "0x" +
        (Number(value) >>> 0).toString(16).toUpperCase().padStart(8, "0")
      );
    }
    return String(value);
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
      this.displayCache = null;
      this.variableRows = new Map();
      this.variableCache = new Map();

      elements.configNote.textContent = configNote;

      this.configureInterface();
      this.initializeDisplay();
      this.initializeVariables();
      this.syncJumperCheckboxes();
      this.bindEvents();
      this.refresh();
      this.ensureTick();
    }

    // ------------------------------------------------------------------
    // Interface labels
    // ------------------------------------------------------------------

    configureInterface() {
      const config = this.core.config;
      const pins = config.pinCfg;

      elements.stepCaption.textContent =
        "Step pauses the timer. One loop is " +
        config.loopStepMs +
        " ms.";
      elements.buttonCaption.textContent =
        "Press sets D" +
        config.buttonPin +
        " LOW for this time. The firmware debounces for " +
        config.debounceMs +
        " ms. A new press held for " +
        config.longPressMs +
        " ms resets a running countdown.";
      elements.holdLabel.textContent =
        "Hold D" + config.buttonPin + " at LOW";
      elements.relayTitle.textContent =
        "Relay output (D" + config.relayPin + ")";
      elements.ledTitle.textContent =
        "Status LED (D" + config.ledPin + ")";

      if (config.simulation) {
        elements.jumperCaption.textContent =
          "Simulation mode uses a fixed preset. " +
          "The firmware still reads the jumpers.";
      } else {
        elements.jumperCaption.textContent =
          "Inserted jumper = bit 1 (pin LOW). " +
          "The firmware reads the jumpers while idle and latches the " +
          "preset at start.";
      }

      elements.jumperLabel0.textContent = "D" + pins[0] + " MSB";
      elements.jumperLabel1.textContent = "D" + pins[1];
      elements.jumperLabel2.textContent = "D" + pins[2] + " LSB";

      elements.displayNote.textContent =
        "SSD1306 " +
        config.screenW +
        " × 64 OLED. The U8g2 bitmap fonts are approximated.";
    }

    // ------------------------------------------------------------------
    // OLED display
    // ------------------------------------------------------------------

    initializeDisplay() {
      const config = this.core.config;
      const canvas = elements.canvas;
      const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));

      this.dpr = dpr;
      this.displayScale = 4;
      const scale = this.displayScale * dpr;

      canvas.width = config.screenW * scale;
      canvas.height = 64 * scale;
      canvas.style.maxWidth = config.screenW * this.displayScale + "px";

      this.context = canvas.getContext("2d");
      this.context.setTransform(scale, 0, 0, scale, 0, 0);
    }

    drawDisplay(lines) {
      const context = this.context;
      const config = this.core.config;
      const scale = this.displayScale * this.dpr;

      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.clearRect(0, 0, config.screenW, 64);
      context.fillStyle = OLED_BG;
      context.fillRect(0, 0, config.screenW, 64);

      context.fillStyle = OLED_FG;
      context.textAlign = "center";
      context.textBaseline = "alphabetic";
      for (const line of lines) {
        if (line.font === "big") {
          context.font = OLED_BIG_FONT;
        } else {
          context.font = OLED_SMALL_FONT;
        }
        context.fillText(
          line.text,
          config.screenW / 2,
          line.baseline
        );
      }
    }

    updateDisplay() {
      const lines = this.core.displayLines();
      const signature = lines
        .map(function (line) {
          return line.text + "|" + line.font + "|" + line.baseline;
        })
        .join("\n");

      if (signature !== this.displayCache) {
        this.displayCache = signature;
        this.drawDisplay(lines);
      }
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
      const style = STATE_STYLES[core.state] || STATE_STYLES.BOOT;

      const stateValue = elements.stateValue;
      stateValue.textContent = core.state;
      stateValue.style.backgroundColor = style.background;
      stateValue.style.color = style.color;
      elements.stateSub.textContent = "stateSince = " + core.stateSince;

      const relayValue = elements.relayValue;
      const relaySub = elements.relaySub;
      if (core.relayOn) {
        relayValue.textContent = "ON";
        relayValue.style.backgroundColor = "#fee2e2";
        relayValue.style.color = "#b91c1c";
        relaySub.textContent = core.alarmRemainingMs() + " ms remaining";
        relaySub.style.color = "#b91c1c";
      } else {
        relayValue.textContent = "OFF";
        relayValue.style.backgroundColor = "#edf2f6";
        relayValue.style.color = "#64748b";
        relaySub.textContent = "Horn drive is off";
        relaySub.style.color = "#607282";
      }

      const ledValue = elements.ledValue;
      const ledSub = elements.ledSub;
      if (core.ledOn) {
        ledValue.textContent = "ON";
        ledValue.style.backgroundColor = "#fef9c3";
        ledValue.style.color = "#854d0e";
        ledSub.textContent = "1 Hz blink while counting";
        ledSub.style.color = "#854d0e";
      } else {
        ledValue.textContent = "OFF";
        ledValue.style.backgroundColor = "#edf2f6";
        ledValue.style.color = "#64748b";
        ledSub.textContent =
          core.state === "RUNNING"
            ? "1 Hz blink while counting"
            : "Off outside the countdown";
        ledSub.style.color = "#607282";
      }

      elements.timeValue.textContent = core.timerText();
      elements.timeSub.textContent =
        "preset = " +
        core.presetMinutes +
        " min, endAt = " +
        core.endAt;

      elements.simTimeValue.textContent = formatSimTime(core.simMs);
      let speedSub =
        "loop " +
        core.loopCount.toLocaleString("en-US") +
        "  |  " +
        formatSpeed(this.speed) +
        "x";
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
      const config = this.core.config;
      const bits = this.getJumperBits();
      const pins = config.pinCfg;
      let text =
        "D" +
        pins[0] +
        "..D" +
        pins[2] +
        " = " +
        bits.toString(2).padStart(3, "0") +
        "   ->   ";
      if (config.simulation) {
        text +=
          "Simulation preset = " +
          config.simPresetMinutes +
          " min (jumpers ignored)";
      } else {
        text += "Preset = " + config.presetMinutes[bits] + " min";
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
      elements.headerSpeed.textContent =
        "Time speed " + formatSpeed(this.speed) + "x";
      this.updateJumperSummary();
    }

    // ------------------------------------------------------------------
    // Inputs and actions
    // ------------------------------------------------------------------

    bindEvents() {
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
      elements.pressButton.addEventListener("click", () => {
        this.pressButton();
      });
      elements.pressMsInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          this.pressButton();
        }
      });
      elements.holdCheckbox.addEventListener("change", () => {
        this.onHoldChanged();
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
          this.pressButton();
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
          "Cannot open ArdTimer.ino",
          "The browser cannot read local files when the simulator is opened " +
            "directly. Serve this directory over HTTP, then click the link again."
        );
        return;
      }

      const viewer = window.open("about:blank", "_blank");
      if (viewer) {
        try {
          viewer.document.title = "ArdTimer.ino";
          viewer.document.body.textContent = "Loading ArdTimer.ino...";
        } catch (error) {
          // Ignore access errors. The viewer page replaces this document.
        }
      }

      let response;
      try {
        response = await fetch("ArdTimer.ino", { cache: "no-store" });
      } catch (error) {
        response = null;
      }

      if (response === null || !response.ok) {
        if (viewer) {
          viewer.close();
        }
        this.showInfoDialog(
          "Cannot open ArdTimer.ino",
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

    onHoldChanged() {
      this.core.setButtonHeld(elements.holdCheckbox.checked);
      if (!this.running) {
        this.refresh();
      }
    }

    pressButton() {
      const input = elements.pressMsInput;
      const text = input.value.trim();
      const duration = Number(text);

      if (!/^\d+$/.test(text) || !Number.isSafeInteger(duration)) {
        this.showPressError(
          "Enter a button press time in whole milliseconds."
        );
        input.value = "400";
        return;
      }
      if (duration < 1 || duration > 60000) {
        this.showPressError(
          "Set the button press time from 1 ms to 60000 ms."
        );
        return;
      }

      this.hidePressError();
      if (elements.holdCheckbox.checked) {
        elements.holdCheckbox.checked = false;
      }
      this.core.setButtonHeld(false);
      this.core.pulseButton(duration);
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
      this.core.runLoops(
        Math.floor(1000 / this.core.config.loopStepMs)
      );
      this.refresh();
    }

    resetSimulator() {
      const bits = this.getJumperBits();
      this.setRunning(false);
      this.core.reset(bits);
      elements.holdCheckbox.checked = false;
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

  async function loadConfig() {
    if (window.location.protocol === "file:") {
      return {
        config: DEFAULT_FIRMWARE_CONFIG,
        note:
          "Firmware constants: built-in snapshot. " +
          "Serve this directory over HTTP to read ArdTimer.ino.",
      };
    }

    try {
      const response = await fetch("ArdTimer.ino", {
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error("HTTP " + response.status);
      }
      const source = await response.text();
      return {
        config: loadFirmwareConfig(source),
        note: "Firmware constants: loaded from ArdTimer.ino",
      };
    } catch (error) {
      console.warn(
        "Cannot read ArdTimer.ino. The simulator uses the built-in constants.",
        error
      );
      return {
        config: DEFAULT_FIRMWARE_CONFIG,
        note:
          "Firmware constants: built-in snapshot. " +
          "Serve this directory over HTTP to read ArdTimer.ino.",
      };
    }
  }

  loadConfig()
    .then(({ config, note }) => {
      const app = new BrowserSimulatorApp(config, note);
      window.ardTimerSimulator = app;
    })
    .catch((error) => {
      console.error(error);
      elements.configNote.textContent =
        "Simulator error: " + error.message;
    });
})();

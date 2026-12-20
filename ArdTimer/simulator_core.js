/*
 * Behavioral model of ArdTimer.ino for the browser.
 *
 * This file is a JavaScript port of simulator_core.py. It uses virtual
 * milliseconds and does not run the C++ code on a microcontroller.
 *
 * The timing constants, preset table, pin numbers, display layout, VERSION,
 * RELEASE, and simulation switches are read from ArdTimer.ino with
 * loadFirmwareConfig(). DEFAULT_FIRMWARE_CONFIG is the built-in snapshot for
 * pages that cannot read the firmware file.
 */
(function (globalScope, factory) {
  "use strict";

  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    globalScope.ArdTimer = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const FIRMWARE_FILE = "ArdTimer.ino";
  const LOW = 0;
  const HIGH = 1;
  const UINT32_MASK = 0xffffffff;
  const LOOP_STEP_MS = 10;

  const BTN_NONE = 0;
  const BTN_PRESS = 1;
  const BTN_RELEASE = 2;

  const STATE_NAMES = ["BOOT", "IDLE", "RUNNING", "ALARM"];
  const BOOT = STATE_NAMES[0];
  const IDLE = STATE_NAMES[1];
  const RUNNING = STATE_NAMES[2];
  const ALARM = STATE_NAMES[3];
  const STATE_INDEX = {
    BOOT: 0,
    IDLE: 1,
    RUNNING: 2,
    ALARM: 3,
  };

  const DEFAULT_FIRMWARE_CONFIG = Object.freeze({
    version: "1.0",
    release: "Rel: 2026-Nov-30",
    buttonPin: 2,
    relayPin: 4,
    ledPin: 13,
    ledActiveHigh: true,
    relayOnLevel: 1,
    relayOffLevel: 0,
    pinCfg: Object.freeze([7, 6, 5]),
    presetMinutes: Object.freeze([3, 5, 7, 10, 15, 20, 25, 30]),
    bootMs: 2000,
    relayMs: 3000,
    blinkMs: 500,
    ledBlinkMs: 500,
    longPressMs: 700,
    idleLabelMs: 7000,
    idleHintMs: 3000,
    debounceMs: 25,
    simulation: false,
    simPresetMinutes: 5,
    simAutoStartMs: 60000,
    screenW: 128,
    labelBaseline: 10,
    timeBaseline: 62,
    splashTitleBaseline: 9,
    splashVersionBaseline: 52,
    digitAdv: 27,
    colonAdv: 15,
    timeWidth: 123,
    timeX: 2,
    loopStepMs: LOOP_STEP_MS,
  });

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function stripComments(source) {
    return source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, function (match) {
      let newlines = "";
      for (let index = 0; index < match.length; index += 1) {
        if (match[index] === "\n") {
          newlines += "\n";
        }
      }
      return newlines;
    });
  }

  function requireNumber(source, pattern, label) {
    const match = new RegExp(pattern, "m").exec(source);
    if (match === null) {
      throw new Error("Cannot read " + label + " from " + FIRMWARE_FILE + ".");
    }
    return Number.parseInt(match[1], 10);
  }

  function defineInt(source, name) {
    return requireNumber(
      source,
      "^[ \\t]*#define[ \\t]+" + escapeRegExp(name) + "[ \\t]+(\\d+)",
      "#define " + name
    );
  }

  function constInt(source, name) {
    return requireNumber(
      source,
      "\\b" + escapeRegExp(name) + "\\s*=\\s*(\\d+)\\s*;",
      name
    );
  }

  function constBool(source, name) {
    const pattern =
      "\\b" + escapeRegExp(name) + "\\s*=\\s*(true|false)\\s*;";
    const match = new RegExp(pattern, "m").exec(source);
    if (match === null) {
      throw new Error("Cannot read " + name + " from " + FIRMWARE_FILE + ".");
    }
    return match[1] === "true";
  }

  function constIdentifier(source, name) {
    const pattern =
      "\\b" + escapeRegExp(name) + "\\s*=\\s*(HIGH|LOW)\\s*;";
    const match = new RegExp(pattern, "m").exec(source);
    if (match === null) {
      throw new Error("Cannot read " + name + " from " + FIRMWARE_FILE + ".");
    }
    return match[1] === "HIGH" ? HIGH : LOW;
  }

  function constString(source, name) {
    const pattern =
      "\\b" +
      escapeRegExp(name) +
      '\\s*\\[\\s*\\]\\s*=\\s*"([^"]*)"\\s*;';
    const match = new RegExp(pattern, "m").exec(source);
    if (match === null) {
      throw new Error("Cannot read " + name + " from " + FIRMWARE_FILE + ".");
    }
    return match[1];
  }

  function findBlock(source, marker) {
    const markerPos = source.indexOf(marker);
    if (markerPos < 0) {
      throw new Error("Cannot find " + marker + " in " + FIRMWARE_FILE + ".");
    }
    const opening = source.indexOf("{", markerPos);
    if (opening < 0) {
      throw new Error("Cannot find the initializer for " + marker + ".");
    }

    let depth = 0;
    for (let index = opening; index < source.length; index += 1) {
      const character = source[index];
      if (character === "{") {
        depth += 1;
      } else if (character === "}") {
        depth -= 1;
        if (depth === 0) {
          return source.slice(opening, index + 1);
        }
      }
    }
    throw new Error("Cannot find the end of the " + marker + " initializer.");
  }

  function parseIntRow(row, label) {
    const tokens = row.match(/-?\d+/g);
    const values = tokens === null ? [] : tokens.map(function (token) {
      return Number.parseInt(token, 10);
    });
    if (values.length === 0) {
      throw new Error(label + " is empty.");
    }
    return values;
  }

  function loadFirmwareConfig(sourceText) {
    const source = stripComments(sourceText);

    const pinCfg = parseIntRow(
      findBlock(source, "PIN_CFG[3]"),
      "PIN_CFG"
    );
    if (pinCfg.length !== 3) {
      throw new Error("PIN_CFG must have 3 entries.");
    }

    const presetMinutes = parseIntRow(
      findBlock(source, "PRESET_MINUTES[8]"),
      "PRESET_MINUTES"
    );
    if (presetMinutes.length !== 8) {
      throw new Error("PRESET_MINUTES must have 8 entries.");
    }

    const screenW = constInt(source, "SCREEN_W");
    const digitAdv = constInt(source, "DIGIT_ADV");
    const colonAdv = constInt(source, "COLON_ADV");
    const timeWidth = 4 * digitAdv + colonAdv;
    const timeX = Math.floor((screenW - timeWidth) / 2);

    return {
      version: constString(source, "VERSION"),
      release: constString(source, "RELEASE"),
      buttonPin: constInt(source, "PIN_BUTTON"),
      relayPin: constInt(source, "PIN_RELAY"),
      ledPin: constInt(source, "PIN_LED"),
      ledActiveHigh: constBool(source, "LED_ACTIVE_HIGH"),
      relayOnLevel: constIdentifier(source, "RELAY_ON"),
      relayOffLevel: constIdentifier(source, "RELAY_OFF"),
      pinCfg: pinCfg,
      presetMinutes: presetMinutes,
      bootMs: constInt(source, "BOOT_MS"),
      relayMs: constInt(source, "RELAY_MS"),
      blinkMs: constInt(source, "BLINK_MS"),
      ledBlinkMs: constInt(source, "LED_BLINK_MS"),
      longPressMs: constInt(source, "LONG_PRESS_MS"),
      idleLabelMs: constInt(source, "IDLE_LABEL_MS"),
      idleHintMs: constInt(source, "IDLE_HINT_MS"),
      debounceMs: constInt(source, "DEBOUNCE_MS"),
      simulation: Boolean(defineInt(source, "SIMULATION")),
      simPresetMinutes: defineInt(source, "SIM_PRESET_MINUTES"),
      simAutoStartMs: defineInt(source, "SIM_AUTO_START_MS"),
      screenW: screenW,
      labelBaseline: constInt(source, "LABEL_BASELINE"),
      timeBaseline: constInt(source, "TIME_BASELINE"),
      splashTitleBaseline: constInt(source, "SPLASH_TITLE_BASELINE"),
      splashVersionBaseline: constInt(source, "SPLASH_VERSION_BASELINE"),
      digitAdv: digitAdv,
      colonAdv: colonAdv,
      timeWidth: timeWidth,
      timeX: timeX,
      loopStepMs: LOOP_STEP_MS,
    };
  }

  class SimulatorCore {
    constructor(config, jumperBits) {
      this.config = config;
      this.jumperBits = (jumperBits === undefined ? 0 : jumperBits) & 0x07;
      this.reset();
    }

    // ------------------------------------------------------------------
    // Arduino runtime and input devices
    // ------------------------------------------------------------------

    millis() {
      return this.simMs >>> 0;
    }

    elapsed(now, since) {
      return (now - since) >>> 0;
    }

    buttonRawPressed() {
      if (
        this._buttonPulseEndMs !== null &&
        this.simMs >= this._buttonPulseEndMs
      ) {
        this._buttonPulseEndMs = null;
      }
      return this.buttonHeld || this._buttonPulseEndMs !== null;
    }

    setButtonHeld(held) {
      this.buttonHeld = Boolean(held);
      this._buttonPulseEndMs = null;
    }

    pulseButton(durationMs) {
      if (durationMs <= 0) {
        throw new Error("The button pulse duration must be greater than 0 ms.");
      }
      this._buttonPulseEndMs = this.simMs + Math.trunc(durationMs);
    }

    setJumpers(bits) {
      this.jumperBits = bits & 0x07;
    }

    emit(kind, message) {
      this.events.push({ timeMs: this.simMs, kind: kind, message: message });
    }

    // ------------------------------------------------------------------
    // Firmware helpers
    // ------------------------------------------------------------------

    readPresetIndex() {
      return this.jumperBits & 0x07;
    }

    presetMinutesFor(cfg) {
      if (this.config.simulation) {
        return this.config.simPresetMinutes;
      }
      return this.config.presetMinutes[cfg & 0x07];
    }

    simAutoStart(now) {
      return (
        this.config.simulation &&
        this.elapsed(now, this.stateSince) >= this.config.simAutoStartMs
      );
    }

    remainingSeconds(now) {
      let left = (this.endAt - now) & UINT32_MASK;
      if (left & 0x80000000) {
        left -= 0x100000000;
      }
      if (left <= 0) {
        return 0;
      }
      return Math.floor((left + 999) / 1000);
    }

    idleLabelPage(now) {
      const cycle =
        this.elapsed(now, this.stateSince) %
        (this.config.idleLabelMs + this.config.idleHintMs);
      return cycle < this.config.idleLabelMs ? 0 : 1;
    }

    pollButton(now) {
      const raw = this.buttonRawPressed();
      if (raw !== this.buttonLastRead) {
        const previous = this.buttonLastRead;
        this.buttonLastRead = raw;
        this.buttonLastReadAt = now;
        if (!raw && previous && !this.buttonStable) {
          this.emit(
            "warning",
            "D2 returned HIGH before press acceptance. " +
              "The pulse is too short for the debounce time."
          );
        }
      }
      if (
        raw !== this.buttonStable &&
        this.elapsed(now, this.buttonLastReadAt) >= this.config.debounceMs
      ) {
        this.buttonStable = raw;
        if (raw) {
          this.emit("button", "D2 pressed.");
          return BTN_PRESS;
        }
        this.emit("button", "D2 released.");
        return BTN_RELEASE;
      }
      return BTN_NONE;
    }

    enterState(nextState, now) {
      if (nextState !== this.state) {
        let message = this.state + " -> " + nextState + ".";
        if (nextState === RUNNING) {
          message +=
            " Preset = " +
            this.presetMinutes +
            " min. End at " +
            this.endAt +
            ".";
        }
        this.emit("state", message);
      }

      if (nextState === IDLE && this.config.simulation) {
        this.emit(
          "simulation",
          "Auto-start armed: no press for " +
            this.config.simAutoStartMs +
            " ms while idle."
        );
      }

      this.state = nextState;
      this.stateSince = now;
      if (nextState === RUNNING) {
        this.holdAt = now;
        this.holdDone = true;
      }
      this._lastCountdownShown = 0xffff;
    }

    relayWrite(on) {
      if (on === this.relayOn) {
        return;
      }
      this.relayOn = on;
      if (on) {
        this.emit(
          "relay_on",
          "Relay ON. Buzzer sounds. Alarm duration = " +
            this.config.relayMs +
            " ms."
        );
      } else {
        this.emit("relay_off", "Relay OFF.");
      }
    }

    addMinute(now) {
      const left = this.remainingSeconds(now);
      const wrap = left + 60 > this.presetMinutes * 60;
      if (wrap) {
        this.endAt = (now + this.presetMinutes * 60000) >>> 0;
      } else {
        this.endAt = (this.endAt + 60000) >>> 0;
      }

      const minutesLeft = Math.floor(this.remainingSeconds(now) / 60);
      if (wrap) {
        this.emit(
          "button",
          "Short press. Wrap to preset. " + minutesLeft + " min left."
        );
      } else {
        this.emit(
          "button",
          "Short press. +1 min. " + minutesLeft + " min left."
        );
      }
    }

    statusLed(state, now) {
      const nextValue =
        state === RUNNING &&
        ((Math.floor(now / this.config.ledBlinkMs) & 1) === 0)
          ? 1
          : 0;
      if (nextValue !== this.ledPhase) {
        this.ledPhase = nextValue;
        this.ledOn = Boolean(nextValue);
      }
    }

    // ------------------------------------------------------------------
    // Display helpers
    // ------------------------------------------------------------------

    timeText(totalSeconds) {
      const minutes = Math.floor(totalSeconds / 60);
      const seconds = totalSeconds % 60;
      return (
        String(minutes).padStart(2, "0") +
        ":" +
        String(seconds).padStart(2, "0")
      );
    }

    presetLabel(minutes) {
      return "Timer: " + minutes + " min";
    }

    displayLines() {
      const now = this.millis();
      const config = this.config;

      if (this.state === BOOT) {
        return [
          {
            text: "ArdTimer",
            font: "small",
            baseline: config.splashTitleBaseline,
          },
          {
            text: config.version,
            font: "big",
            baseline: config.splashVersionBaseline,
          },
          {
            text: config.release,
            font: "small",
            baseline: config.timeBaseline,
          },
        ];
      }

      if (this.state === IDLE) {
        const label =
          this.idleLabelPage(now) === 0
            ? this.presetLabel(
                this.presetMinutesFor(this.readPresetIndex())
              )
            : "Black button to START";
        return [
          { text: label, font: "small", baseline: config.labelBaseline },
          {
            text: this.timeText(0),
            font: "big",
            baseline: config.timeBaseline,
          },
        ];
      }

      if (this.state === RUNNING) {
        return [
          {
            text: this.presetLabel(this.presetMinutes),
            font: "small",
            baseline: config.labelBaseline,
          },
          {
            text: this.timeText(this.remainingSeconds(now)),
            font: "big",
            baseline: config.timeBaseline,
          },
        ];
      }

      const lines = [
        { text: "Done", font: "small", baseline: config.labelBaseline },
      ];
      if ((Math.floor(now / config.blinkMs) & 1) === 0) {
        lines.push({
          text: this.timeText(0),
          font: "big",
          baseline: config.timeBaseline,
        });
      }
      return lines;
    }

    timerText() {
      const seconds =
        this.state === RUNNING
          ? this.remainingSeconds(this.millis())
          : 0;
      return this.timeText(seconds);
    }

    alarmRemainingMs() {
      if (this.state !== ALARM) {
        return 0;
      }
      const remaining =
        this.config.relayMs -
        this.elapsed(this.millis(), this.stateSince);
      return Math.max(0, remaining);
    }

    // ------------------------------------------------------------------
    // Reset and main loop
    // ------------------------------------------------------------------

    reset(jumperBits) {
      if (jumperBits !== undefined && jumperBits !== null) {
        this.jumperBits = jumperBits & 0x07;
      }

      this.simMs = 0;
      this.loopCount = 0;
      this.events = [];
      this.buttonHeld = false;
      this._buttonPulseEndMs = null;

      this.state = BOOT;
      this.stateSince = 0;
      this.endAt = 0;
      this.presetMinutes = 0;
      this.lastFrameKey = 0xffffffff;
      this.holdAt = 0;
      this.holdDone = false;
      this.buttonLastRead = false;
      this.buttonStable = false;
      this.buttonLastReadAt = 0;
      this.relayOn = false;
      this.ledPhase = -1;
      this.ledOn = false;
      this.cfg = this.readPresetIndex();
      this._lastCfgReported = this.cfg;
      this._lastCountdownShown = 0xffff;

      this.buttonLastRead = this.buttonRawPressed();
      this.buttonStable = this.buttonLastRead;
      this.buttonLastReadAt = 0;
      this.enterState(BOOT, this.millis());

      let message;
      if (this.config.simulation) {
        message =
          "Setup: ArdTimer " +
          this.config.version +
          ". State = BOOT. Simulation mode: preset = " +
          this.config.simPresetMinutes +
          " min, auto-start after " +
          this.config.simAutoStartMs +
          " ms idle.";
      } else {
        message =
          "Setup: ArdTimer " +
          this.config.version +
          ". State = BOOT. Preset = " +
          this.presetMinutesFor(this.cfg) +
          " min from jumpers D7..D5 = " +
          this.cfg.toString(2).padStart(3, "0") +
          ".";
      }
      this.emit("setup", message);
    }

    stepLoop() {
      this.loopOnce();
      this.loopCount += 1;
      this.simMs += this.config.loopStepMs;
    }

    runLoops(count) {
      for (let index = 0; index < count; index += 1) {
        this.stepLoop();
      }
    }

    debugVariables() {
      const now = this.millis();
      return [
        ["state", this.state],
        ["stateSince", this.stateSince],
        ["endAt", this.endAt],
        ["presetMinutes", this.presetMinutes],
        ["lastFrameKey", this.lastFrameKey],
        ["holdAt", this.holdAt],
        ["holdDone", this.holdDone],
        ["button.stable", this.buttonStable],
        ["button.lastRead", this.buttonLastRead],
        ["button.lastReadAt", this.buttonLastReadAt],
        ["cfg", this.cfg],
        ["remaining", this.remainingSeconds(now)],
        ["relayOn", this.relayOn],
        ["ledOn", this.ledOn],
        ["idlePage", this.idleLabelPage(now)],
      ];
    }

    loopOnce() {
      const now = this.millis();
      const ev = this.pollButton(now);
      const cfg = this.readPresetIndex();
      this.cfg = cfg;

      if (cfg !== this._lastCfgReported) {
        this._lastCfgReported = cfg;
        const bits = cfg.toString(2).padStart(3, "0");
        if (this.config.simulation) {
          this.emit(
            "jumper",
            "Jumpers D7..D5 = " +
              bits +
              ". The simulation ignores the jumpers."
          );
        } else {
          this.emit(
            "jumper",
            "Jumpers D7..D5 = " +
              bits +
              ". Preset = " +
              this.config.presetMinutes[cfg] +
              " min."
          );
        }
      }

      if (this.state === BOOT) {
        if (this.elapsed(now, this.stateSince) >= this.config.bootMs) {
          this.enterState(IDLE, now);
        }
      } else if (this.state === IDLE) {
        if (ev === BTN_PRESS || this.simAutoStart(now)) {
          if (ev !== BTN_PRESS && this.config.simulation) {
            this.emit(
              "simulation",
              "No press for " +
                this.config.simAutoStartMs +
                " ms. Simulated Start."
            );
          }
          this.presetMinutes = this.presetMinutesFor(cfg);
          this.endAt = (now + this.presetMinutes * 60000) >>> 0;
          this.enterState(RUNNING, now);
        }
      } else if (this.state === RUNNING) {
        if (this.remainingSeconds(now) === 0) {
          this.enterState(ALARM, now);
          this.relayWrite(true);
        } else {
          if (ev === BTN_PRESS) {
            this.holdAt = now;
            this.holdDone = false;
          }
          if (
            !this.holdDone &&
            this.buttonStable &&
            this.elapsed(now, this.holdAt) >= this.config.longPressMs
          ) {
            this.holdDone = true;
            this.emit("button", "Long press. Reset to 0:00.");
            this.enterState(IDLE, now);
          } else if (ev === BTN_RELEASE && !this.holdDone) {
            this.holdDone = true;
            this.addMinute(now);
          }
        }
      } else if (this.state === ALARM) {
        if (
          this.elapsed(now, this.stateSince) >= this.config.relayMs ||
          ev === BTN_PRESS
        ) {
          this.relayWrite(false);
          this.enterState(IDLE, now);
        }
      }

      this.statusLed(this.state, now);

      const phase =
        this.state === ALARM
          ? Math.floor(now / this.config.blinkMs) & 1
          : 0;
      const page =
        this.state === IDLE ? this.idleLabelPage(now) : 0;
      const shown =
        this.state === RUNNING ? this.remainingSeconds(now) : 0;
      const key =
        ((STATE_INDEX[this.state] << 24) |
          (cfg << 20) |
          (shown << 8) |
          (page << 1) |
          phase) >>>
        0;

      if (
        this.state === RUNNING &&
        shown !== this._lastCountdownShown
      ) {
        this._lastCountdownShown = shown;
        this.emit(
          "countdown",
          "Countdown = " + this.timeText(shown) + "."
        );
      }

      if (key !== this.lastFrameKey) {
        this.lastFrameKey = key;
      }
    }
  }

  return {
    ALARM: ALARM,
    BOOT: BOOT,
    BTN_NONE: BTN_NONE,
    BTN_PRESS: BTN_PRESS,
    BTN_RELEASE: BTN_RELEASE,
    DEFAULT_FIRMWARE_CONFIG: DEFAULT_FIRMWARE_CONFIG,
    IDLE: IDLE,
    LOOP_STEP_MS: LOOP_STEP_MS,
    RUNNING: RUNNING,
    SimulatorCore: SimulatorCore,
    loadFirmwareConfig: loadFirmwareConfig,
  };
});

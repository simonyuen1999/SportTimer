/*
 * Behavioral model of digit_ws2812.ino for the browser.
 *
 * This file is a JavaScript port of simulator_core.py. It uses virtual
 * milliseconds and does not run the C++ code on a microcontroller.
 *
 * The timing constants, MIN table, LED count, pin numbers, digit positions,
 * and dg lookup table are read from digit_ws2812.ino with
 * loadFirmwareConfig(). DEFAULT_FIRMWARE_CONFIG is the built-in snapshot for
 * pages that cannot read the firmware file (for example file:// pages).
 */
(function (globalScope, factory) {
  "use strict";

  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    globalScope.DigitWs2812 = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const FIRMWARE_FILE = "digit_ws2812.ino";
  const LOW = 0;
  const HIGH = 1;
  const UINT_MASK = 0xffff;

  const BLACK = Object.freeze({ r: 0, g: 0, b: 0 });

  const DEFAULT_FIRMWARE_CONFIG = Object.freeze({
    numLeds: 94,
    brightness: 25,
    buttonPin: 4,
    ledPin: 7,
    relayPin: 9,
    loopDelayMs: 100,
    countPerSecond: 10,
    debounceMs: 200,
    secBlinkOnMs: 1000,
    secBlinkOffMs: 1000,
    zeroPopupMs: 5000,
    idleBlinkOnMs: 1000,
    idleBlinkOffMs: 500,
    idleDotBlinkOnMs: 250,
    idleDotBlinkOffMs: 125,
    dig1pos: 0,
    dig2pos: 23,
    dig3pos: 48,
    dig4pos: 71,
    dot1: 46,
    dot2: 47,
    minTable: Object.freeze([
      1, 2, 4, 5, 7, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60,
    ]),
    dg: Object.freeze([
      [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0],
      [0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1],
      [1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1],
      [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      [1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0],
      [1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1],
      [1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0],
    ].map(function (row) {
      return Object.freeze(row);
    })),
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

  function requireInt(source, pattern, label) {
    const match = new RegExp(pattern, "m").exec(source);
    if (match === null) {
      throw new Error("Cannot read " + label + " from " + FIRMWARE_FILE + ".");
    }
    return Number.parseInt(match[1], 10);
  }

  function defineInt(source, name) {
    return requireInt(
      source,
      "^[ \\t]*#define[ \\t]+" + escapeRegExp(name) + "[ \\t]+(\\d+)\\b",
      "#define " + name
    );
  }

  function constInt(source, name) {
    return requireInt(
      source,
      "\\b" + escapeRegExp(name) + "\\s*=\\s*(\\d+)\\s*;",
      name
    );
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

    const numLeds = defineInt(source, "NUM_LEDS");
    if (numLeds !== 94) {
      throw new Error(
        "The simulator supports NUM_LEDS = 94. The firmware has " + numLeds + "."
      );
    }

    const loopDelayMs = constInt(source, "LOOP_DELAY_MS");
    const countPerSecond = Math.floor(1000 / loopDelayMs);
    if (countPerSecond === 0) {
      throw new Error("LOOP_DELAY_MS must be 1000 ms or less.");
    }

    const idleBlinkOnMs = constInt(source, "IDLE_BLINK_ON_MS");
    const idleBlinkOffMs = constInt(source, "IDLE_BLINK_OFF_MS");

    const minTable = parseIntRow(
      findBlock(source, "MIN_TABLE[16]"),
      "MIN_TABLE"
    );
    if (minTable.length !== 16) {
      throw new Error("MIN_TABLE must have 16 entries.");
    }

    const dgBlock = findBlock(source, "dg[11][23]");
    const rowMatches = [];
    const rowPattern = /\{([^{}]*)\}/g;
    let rowMatch = rowPattern.exec(dgBlock);
    while (rowMatch !== null) {
      rowMatches.push(rowMatch[1]);
      rowMatch = rowPattern.exec(dgBlock);
    }
    if (rowMatches.length !== 11) {
      throw new Error("dg must have 11 rows.");
    }

    const dg = rowMatches.map(function (row, rowIndex) {
      const values = parseIntRow(row, "dg[" + rowIndex + "]");
      if (
        values.length !== 23 ||
        values.some(function (value) {
          return value !== 0 && value !== 1;
        })
      ) {
        throw new Error(
          "dg[" + rowIndex + "] must have 23 binary values."
        );
      }
      return values;
    });

    return {
      numLeds: numLeds,
      brightness: defineInt(source, "BRIGHTNESS"),
      buttonPin: defineInt(source, "BUTTON_PIN"),
      ledPin: defineInt(source, "LED_PIN"),
      relayPin: defineInt(source, "RELAY_PIN"),
      loopDelayMs: loopDelayMs,
      countPerSecond: countPerSecond,
      debounceMs: constInt(source, "DEBOUNCE_MS"),
      secBlinkOnMs: constInt(source, "SEC_BLINK_ON_MS"),
      secBlinkOffMs: constInt(source, "SEC_BLINK_OFF_MS"),
      zeroPopupMs: constInt(source, "ZERO_POPUP_MS"),
      idleBlinkOnMs: idleBlinkOnMs,
      idleBlinkOffMs: idleBlinkOffMs,
      idleDotBlinkOnMs: Math.max(1, Math.floor(idleBlinkOnMs / 4)),
      idleDotBlinkOffMs: Math.max(1, Math.floor(idleBlinkOffMs / 4)),
      dig1pos: defineInt(source, "dig1pos"),
      dig2pos: defineInt(source, "dig2pos"),
      dig3pos: defineInt(source, "dig3pos"),
      dig4pos: defineInt(source, "dig4pos"),
      dot1: defineInt(source, "dot1"),
      dot2: defineInt(source, "dot2"),
      minTable: minTable,
      dg: dg,
    };
  }

  class SimulatorCore {
    /*
     * Run digit_ws2812.ino with virtual milliseconds.
     *
     * Call reset() to run setup(). Call stepLoop() to run one loop() call and
     * then advance the virtual clock by LOOP_DELAY_MS.
     */
    constructor(config, jumperBits) {
      this.config = config;
      this.jumperBits = (jumperBits === undefined ? 0b0100 : jumperBits) & 0x0f;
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

    readJumpers() {
      return this.config.minTable[this.jumperBits & 0x0f];
    }

    touchRaw() {
      if (this._pulseEndMs !== null && this.simMs >= this._pulseEndMs) {
        this._pulseEndMs = null;
      }
      return this.touchHeld || this._pulseEndMs !== null;
    }

    setTouchHeld(held) {
      this.touchHeld = Boolean(held);
      this._pulseEndMs = null;
    }

    pulseTouch(durationMs) {
      if (durationMs <= 0) {
        throw new Error("The touch pulse duration must be greater than 0 ms.");
      }
      this._pulseEndMs = this.simMs + Math.trunc(durationMs);
    }

    emit(kind, message) {
      this.events.push({ timeMs: this.simMs, kind: kind, message: message });
    }

    clockText(minutes, seconds) {
      return minutes + ":" + String(seconds).padStart(2, "0");
    }

    // ------------------------------------------------------------------
    // Simulated FastLED and display functions
    // ------------------------------------------------------------------

    latchedShow() {
      this.shown = this.leds.slice();
    }

    resetDots() {
      this.leds[this.config.dot1] = BLACK;
      this.leds[this.config.dot2] = BLACK;
    }

    setDots(color) {
      this.leds[this.config.dot1] = color;
      this.leds[this.config.dot2] = color;
    }

    resetDigit(offset) {
      for (let x = 0; x < 23; x += 1) {
        this.leds[offset + x] = BLACK;
      }
    }

    displayDigit(offset, digit, red, green, blue) {
      const config = this.config;
      if (
        (offset === config.dig3pos || offset === config.dig1pos) &&
        digit === 1
      ) {
        digit = 10;
      }
      const color = { r: red, g: green, b: blue };
      const pattern = config.dg[digit];
      for (let x = 0; x < 23; x += 1) {
        this.leds[offset + x] = pattern[x] === 1 ? color : BLACK;
      }
    }

    displayWaitingDigits(digitsOn) {
      const config = this.config;
      if (!digitsOn) {
        this.resetDigit(config.dig1pos);
        this.resetDigit(config.dig2pos);
        this.resetDigit(config.dig3pos);
        this.resetDigit(config.dig4pos);
        return;
      }

      const minutesTens = Math.floor(this.MIN / 10);
      const minutesOnes = this.MIN % 10;

      this.displayDigit(config.dig1pos, 0, 100, 100, 100);
      this.displayDigit(config.dig2pos, 0, 100, 100, 100);
      this.displayDigit(config.dig3pos, minutesOnes, 100, 100, 100);
      if (minutesTens) {
        this.displayDigit(config.dig4pos, minutesTens, 100, 100, 100);
      } else {
        this.resetDigit(config.dig4pos);
      }
    }

    displayTime(minutes, seconds, secBlinkOn, idleDigitsOn) {
      const config = this.config;
      const digitsOn = idleDigitsOn === undefined ? true : idleDigitsOn;

      if (minutes === 0 && seconds === 0) {
        if (digitsOn) {
          this.displayDigit(config.dig1pos, 0, 100, 100, 100);
          this.displayDigit(config.dig2pos, 0, 100, 100, 100);
          this.displayDigit(config.dig3pos, 0, 100, 100, 100);
        } else {
          this.resetDigit(config.dig1pos);
          this.resetDigit(config.dig2pos);
          this.resetDigit(config.dig3pos);
        }
        return;
      }

      const s10 = Math.floor(seconds / 10);
      const s00 = seconds % 10;
      const m10 = Math.floor(minutes / 10);
      const m00 = minutes % 10;

      if (minutes === 0) {
        if (seconds <= 20) {
          if (secBlinkOn) {
            this.displayDigit(config.dig1pos, s00, 85, 0, 0);
            if (s10) {
              this.displayDigit(config.dig2pos, s10, 85, 0, 0);
            } else {
              this.resetDigit(config.dig2pos);
            }
          } else {
            this.displayDigit(config.dig1pos, s00, 85, 85, 85);
            if (s10) {
              this.displayDigit(config.dig2pos, s10, 85, 85, 85);
            } else {
              this.resetDigit(config.dig2pos);
            }
          }
        } else {
          this.displayDigit(config.dig1pos, s00, 255, 0, 0);
          if (s10) {
            this.displayDigit(config.dig2pos, s10, 255, 0, 0);
          } else {
            this.resetDigit(config.dig2pos);
          }
        }
        this.resetDigit(config.dig3pos);
        this.resetDigit(config.dig4pos);
      } else {
        this.displayDigit(config.dig1pos, s00, 0, 255, 0);
        this.displayDigit(config.dig2pos, s10, 0, 255, 0);
        this.displayDigit(config.dig3pos, m00, 0, 255, 0);
        if (m10) {
          this.displayDigit(config.dig4pos, m10, 0, 255, 0);
        } else {
          this.resetDigit(config.dig4pos);
        }
      }
    }

    // ------------------------------------------------------------------
    // Relay and beep
    // ------------------------------------------------------------------

    startBeep(durationMs) {
      if (this.beepActive) {
        this.emit("warning", "Beep request ignored. The relay is ON.");
        return;
      }
      this.relayPin = true;
      this.beepStartMillis = this.millis();
      this.beepDurationMs = durationMs;
      this.beepActive = true;
      this.emit(
        "relay_on",
        "Relay ON. Beep duration = " + durationMs + " ms."
      );
    }

    beepRemainingMs() {
      if (!this.beepActive) {
        return 0;
      }
      return Math.max(
        0,
        this.beepDurationMs -
          this.elapsed(this.millis(), this.beepStartMillis)
      );
    }

    // ------------------------------------------------------------------
    // Reset and main loop
    // ------------------------------------------------------------------

    reset(jumperBits) {
      const config = this.config;
      if (jumperBits !== undefined && jumperBits !== null) {
        this.jumperBits = jumperBits & 0x0f;
      }

      this.simMs = 0;
      this.loopCount = 0;
      this.events = [];
      this.touchHeld = false;
      this._pulseEndMs = null;

      // Arduino global initializers.
      this.beepActive = false;
      this.beepStartMillis = 0;
      this.beepDurationMs = 0;
      this.lastShortBeepSec = -1;
      this.secBlinkState = true;
      this.secBlinkLastToggle = 0;
      this.secBlinkCurrentDuration = config.secBlinkOnMs;
      this.wasInLast20 = false;
      this.zeroPopupActive = false;
      this.zeroPopupStartMillis = 0;
      this.idleUseBlueMode = false;
      this.dotState = false;
      this.dotLastToggle = 0;
      this.idleBlinkState = false;
      this.idleBlinkLastToggle = 0;
      this.idleDotState = false;
      this.idleDotLastToggle = 0;
      this.relayPin = false;

      // setup(): delay(200)
      this.simMs += 200;
      this.MIN = this.readJumpers();
      this.leds = new Array(config.numLeds).fill(BLACK);
      this.shown = this.leds.slice();
      this.iMin = this.MIN;
      this.iSec = 0;
      this.iCount = 0;
      this.waitingForStart = true;
      this.zeroPopupActive = false;

      const now = this.millis();
      this.lastRawTouch = this.touchRaw() ? HIGH : LOW;
      this.debouncedTouch = this.lastRawTouch;
      this.lastTouchChange = now;

      this.displayWaitingDigits(true);
      this.dotLastToggle = now;
      this.dotState = false;
      this.idleBlinkLastToggle = now;
      this.idleBlinkState = true;
      this.idleDotLastToggle = now;
      this.idleDotState = false;

      this.latchedShow();
      this.emit(
        "setup",
        "Setup: MIN = " +
          this.MIN +
          " min from jumper bits " +
          this.jumperBits.toString(2).padStart(4, "0") +
          ". The timer waits for start."
      );
    }

    stepLoop() {
      this.loopOnce();
      this.loopCount += 1;
      this.simMs += this.config.loopDelayMs;
    }

    runLoops(count) {
      for (let index = 0; index < count; index += 1) {
        this.stepLoop();
      }
    }

    get phase() {
      if (this.zeroPopupActive) {
        return "ZERO POPUP";
      }
      if (this.waitingForStart) {
        return "WAITING";
      }
      if (this.iMin === 0 && this.iSec === 0) {
        return "ZERO";
      }
      if (this.iMin === 0 && this.iSec <= 20) {
        return "LAST 20 s";
      }
      if (this.iMin === 0) {
        return "FINAL MINUTE";
      }
      return "COUNTDOWN";
    }

    debugVariables() {
      return [
        ["MIN", this.MIN],
        ["iMin", this.iMin],
        ["iSec", this.iSec],
        ["iCount", this.iCount],
        ["waitingForStart", this.waitingForStart],
        ["zeroPopupActive", this.zeroPopupActive],
        ["zeroPopupStartMillis", this.zeroPopupStartMillis],
        ["idleUseBlueMode", this.idleUseBlueMode],
        ["beepActive", this.beepActive],
        ["beepStartMillis", this.beepStartMillis],
        ["beepDurationMs", this.beepDurationMs],
        ["lastShortBeepSec", this.lastShortBeepSec],
        ["dotState", this.dotState],
        ["dotLastToggle", this.dotLastToggle],
        ["idleBlinkState", this.idleBlinkState],
        ["idleBlinkLastToggle", this.idleBlinkLastToggle],
        ["idleDotState", this.idleDotState],
        ["idleDotLastToggle", this.idleDotLastToggle],
        ["secBlinkState", this.secBlinkState],
        ["secBlinkLastToggle", this.secBlinkLastToggle],
        ["secBlinkCurrentDuration", this.secBlinkCurrentDuration],
        ["wasInLast20", this.wasInLast20],
        ["lastRawTouch", this.lastRawTouch],
        ["debouncedTouch", this.debouncedTouch],
        ["lastTouchChange", this.lastTouchChange],
      ];
    }

    loopOnce() {
      const config = this.config;
      let displayUpdated = false;
      let now = this.millis();

      // Idle blink and colon dots.
      if (this.waitingForStart) {
        const duration = this.idleBlinkState
          ? config.idleBlinkOnMs
          : config.idleBlinkOffMs;
        if (this.elapsed(now, this.idleBlinkLastToggle) >= duration) {
          this.idleBlinkState = !this.idleBlinkState;
          this.idleBlinkLastToggle = now;
          this.displayWaitingDigits(this.idleBlinkState);
          displayUpdated = true;
        }

        const dotDuration = this.idleDotState
          ? config.idleDotBlinkOnMs
          : config.idleDotBlinkOffMs;
        if (this.elapsed(now, this.idleDotLastToggle) >= dotDuration) {
          this.idleDotState = !this.idleDotState;
          this.idleDotLastToggle = now;
          displayUpdated = true;
        }

        if (this.idleDotState) {
          this.setDots({ r: 100, g: 0, b: 0 });
        } else {
          this.resetDots();
        }
      } else {
        const wantColorRed = this.iMin !== 0;
        if (this.dotState) {
          if (this.elapsed(now, this.dotLastToggle) >= 500) {
            this.resetDots();
            this.dotState = false;
            this.dotLastToggle = now;
            displayUpdated = true;
          }
        } else {
          if (this.elapsed(now, this.dotLastToggle) >= 500) {
            if (wantColorRed) {
              this.setDots({ r: 255, g: 0, b: 0 });
            } else {
              this.setDots({ r: 0, g: 255, b: 0 });
            }
            this.dotState = true;
            this.dotLastToggle = now;
            displayUpdated = true;
          }
        }
      }

      // Count loop iterations.
      if (!this.waitingForStart && (this.iMin || this.iSec)) {
        this.iCount = (this.iCount + 1) & UINT_MASK;
      }

      // Sample, debounce, and act on the touch input.
      const raw = this.touchRaw() ? HIGH : LOW;
      if (raw !== this.lastRawTouch) {
        const previousRaw = this.lastRawTouch;
        this.lastTouchChange = now;
        this.lastRawTouch = raw;
        this.emit(
          "touch",
          "D4 raw input: " + (raw === HIGH ? "HIGH" : "LOW") + "."
        );
        if (
          raw === LOW &&
          previousRaw === HIGH &&
          this.debouncedTouch === LOW
        ) {
          this.emit(
            "warning",
            "D4 went LOW before touch acceptance. " +
              "The pulse is too short for the debounce time."
          );
        }
      }
      if (this.elapsed(now, this.lastTouchChange) > config.debounceMs) {
        if (this.debouncedTouch !== raw) {
          this.debouncedTouch = raw;
          if (this.debouncedTouch === HIGH) {
            this.iMin = this.MIN;
            this.iSec = 0;
            this.iCount = 0;
            this.waitingForStart = false;
            this.zeroPopupActive = false;
            this.wasInLast20 = false;
            this.lastShortBeepSec = -1;
            this.dotState = false;
            this.dotLastToggle = now;
            this.resetDots();
            this.displayTime(this.iMin, this.iSec, true);
            displayUpdated = true;
            this.emit(
              "touch",
              "Touch accepted. Countdown starts at " +
                this.clockText(this.iMin, this.iSec) +
                "."
            );
          } else {
            this.emit("touch", "Touch release accepted.");
          }
        }
      }

      // Countdown tick.
      if (this.iCount > 0 && this.iCount % config.countPerSecond === 0) {
        if (this.iSec) {
          this.iSec -= 1;
        } else {
          this.iSec = 59;
          this.iMin = (this.iMin - 1) & UINT_MASK;
        }

        this.displayTime(this.iMin, this.iSec, true);
        displayUpdated = true;
        this.emit(
          "countdown",
          "Countdown = " + this.clockText(this.iMin, this.iSec) + "."
        );

        if (this.iMin === 0 && this.iSec > 0 && this.iSec <= 20) {
          if (this.lastShortBeepSec !== this.iSec) {
            this.lastShortBeepSec = this.iSec;
          }
        } else {
          this.lastShortBeepSec = -1;
        }

        if (this.iMin === 0 && this.iSec === 0) {
          this.latchedShow();
          displayUpdated = false;
          this.startBeep(1500);
          this.zeroPopupActive = true;
          this.zeroPopupStartMillis = this.millis();
          this.iCount = 0;
          this.emit(
            "popup",
            "Zero popup starts. Duration = " + config.zeroPopupMs + " ms."
          );
        }
      }

      // Blink the seconds digits in the last 20 seconds.
      const inLast20 = this.iMin === 0 && this.iSec > 0 && this.iSec <= 20;
      if (inLast20 && !this.wasInLast20) {
        this.secBlinkState = false;
        this.secBlinkLastToggle = this.millis();
        this.secBlinkCurrentDuration = config.secBlinkOffMs;
        this.emit(
          "window",
          "Last 20 s window starts. The seconds digits blink."
        );
      }
      if (inLast20) {
        now = this.millis();
        if (
          this.elapsed(now, this.secBlinkLastToggle) >=
          this.secBlinkCurrentDuration
        ) {
          this.secBlinkState = !this.secBlinkState;
          this.secBlinkLastToggle = now;
          this.secBlinkCurrentDuration = this.secBlinkState
            ? config.secBlinkOnMs
            : config.secBlinkOffMs;
        }
        this.displayTime(this.iMin, this.iSec, this.secBlinkState);
        displayUpdated = true;
      }
      this.wasInLast20 = inLast20;

      // Zero popup.
      if (this.zeroPopupActive) {
        now = this.millis();
        if (this.elapsed(now, this.zeroPopupStartMillis) < config.zeroPopupMs) {
          this.displayDigit(config.dig1pos, 0, 85, 85, 85);
          this.displayDigit(config.dig2pos, 0, 85, 85, 85);
          this.displayDigit(config.dig3pos, 0, 85, 85, 85);
          this.setDots({ r: 85, g: 85, b: 85 });
          displayUpdated = true;
        } else {
          this.zeroPopupActive = false;
          this.waitingForStart = true;
          this.iMin = this.MIN;
          this.iSec = 0;
          this.iCount = 0;
          this.idleUseBlueMode = true;
          this.idleBlinkLastToggle = this.millis();
          this.idleBlinkState = true;
          this.idleDotLastToggle = this.millis();
          this.idleDotState = false;
          this.resetDots();
          this.displayWaitingDigits(true);
          displayUpdated = true;
          this.emit(
            "popup",
            "Zero popup ends. The timer waits at " +
              this.clockText(this.MIN, 0) +
              "."
          );
        }
      }

      // Non-blocking beep.
      if (this.beepActive) {
        if (
          this.elapsed(this.millis(), this.beepStartMillis) >=
          this.beepDurationMs
        ) {
          this.relayPin = false;
          this.beepActive = false;
          this.emit(
            "relay_off",
            "Relay OFF. Beep complete after " + this.beepDurationMs + " ms."
          );
        }
      }

      if (displayUpdated) {
        this.latchedShow();
      }
    }
  }

  return {
    BLACK: BLACK,
    HIGH: HIGH,
    LOW: LOW,
    DEFAULT_FIRMWARE_CONFIG: DEFAULT_FIRMWARE_CONFIG,
    SimulatorCore: SimulatorCore,
    loadFirmwareConfig: loadFirmwareConfig,
  };
});

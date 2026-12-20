/*
 * Behavioral model of SportTimer7Seg.ino for the browser.
 *
 * This file is a JavaScript port of simulator_core.py. It uses virtual
 * milliseconds and does not run the C++ code on a microcontroller. The
 * constants and tables come from SportTimer7Seg.ino. BUILD_VERSION comes from
 * build_version.h. DEFAULT_FIRMWARE_CONFIG is the built-in snapshot for pages
 * that cannot read the project files.
 */
(function (globalScope, factory) {
  "use strict";

  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    globalScope.SportTimer7Seg = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const FIRMWARE_FILE = "SportTimer7Seg.ino";
  const LOW = 0;
  const HIGH = 1;
  const UINT_MASK = 0xffff;

  const BLACK = Object.freeze({ r: 0, g: 0, b: 0 });
  const BLUE = Object.freeze({ r: 0, g: 0, b: 255 });
  const GREEN = Object.freeze({ r: 0, g: 255, b: 0 });
  const RED = Object.freeze({ r: 255, g: 0, b: 0 });
  const WHITE = Object.freeze({ r: 255, g: 255, b: 255 });
  const YELLOW = Object.freeze({ r: 255, g: 255, b: 0 });

  const DEFAULT_FIRMWARE_CONFIG = Object.freeze({
    numLeds: 282,
    segLeds: 10,
    digitLeds: 70,
    ledPin: 7,
    relayPin: 8,
    minusPin: 9,
    plusPin: 10,
    startPin: 11,
    resetPin: 12,
    jumperPins: Object.freeze([3, 4, 5, 6]),
    loopDelayMs: 10,
    versionStepMs: 50,
    versionPostDelayMs: 50,
    debounceMs: 80,
    alarmDurationMs: 2000,
    expiredDisplayMs: 5000,
    versionMinDisplayMs: 10000,
    versionColorMs: 1000,
    versionColors: Object.freeze([
      Object.freeze({ r: 165, g: 42, b: 42 }),
      Object.freeze({ r: 0, g: 255, b: 255 }),
      Object.freeze({ r: 255, g: 215, b: 0 }),
      Object.freeze({ r: 255, g: 0, b: 0 }),
      Object.freeze({ r: 0, g: 255, b: 0 }),
      Object.freeze({ r: 0, g: 0, b: 255 }),
    ]),
    versionColorNames: Object.freeze([
      "Brown",
      "Cyan",
      "Gold",
      "Red",
      "Green",
      "Blue",
    ]),
    idleBrightness: 20,
    runBrightness: 25,
    timerMaxMinutes: Object.freeze([
      1, 2, 4, 5, 7, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60,
    ]),
    segmentsForDigit: Object.freeze([
      63, 33, 91, 115, 101, 118, 126, 35,
      127, 119, 119, 124, 57, 94, 121, 113,
    ]),
    buildVersion: 2,
    digitOnMs: 1000,
    digitOffMs: 250,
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
      "\\b" + escapeRegExp(name) + "\\s*=\\s*(\\d+)(?:UL|U|L)?\\s*;",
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

  function parseSegmentMasks(block) {
    const entries = block.slice(1, -1).split(",").map(function (entry) {
      return entry.trim();
    }).filter(function (entry) {
      return entry.length > 0;
    });
    if (entries.length !== 16) {
      throw new Error("SEGMENTS_FOR_DIGIT must have 16 entries.");
    }
    return entries.map(function (entry) {
      const pattern = /1\s*<<\s*(\d+)/g;
      let match = pattern.exec(entry);
      const bits = [];
      while (match !== null) {
        bits.push(Number.parseInt(match[1], 10));
        match = pattern.exec(entry);
      }
      if (bits.length === 0) {
        throw new Error("Cannot read the segment mask: " + entry + ".");
      }
      let mask = 0;
      for (const bit of bits) {
        mask |= 1 << bit;
      }
      return mask;
    });
  }

  function parseVersionColors(rawSource, count) {
    const block = findBlock(rawSource, "VERSION_COLORS[VERSION_COLOR_COUNT]");
    const pattern = /CRGB\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)\s*,?\s*(?:\/\/\s*([A-Za-z][A-Za-z0-9 ]*))?/g;
    const colors = [];
    const names = [];
    let match = pattern.exec(block);
    while (match !== null) {
      colors.push({
        r: Number.parseInt(match[1], 10),
        g: Number.parseInt(match[2], 10),
        b: Number.parseInt(match[3], 10),
      });
      names.push(
        match[4] === undefined || match[4].trim().length === 0
          ? "Color " + (colors.length)
          : match[4].trim()
      );
      match = pattern.exec(block);
    }
    if (colors.length !== count) {
      throw new Error("VERSION_COLORS does not match VERSION_COLOR_COUNT.");
    }
    return { colors: colors, names: names };
  }

  function parseBuildVersion(source) {
    if (typeof source !== "string" || source.length === 0) {
      return 0;
    }
    const match = /^[ \t]*#define[ \t]+BUILD_VERSION[ \t]+(0x[0-9A-Fa-f]+|\d+)\b/m.exec(source);
    if (match === null) {
      return 0;
    }
    return Number.parseInt(match[1], 0) & UINT_MASK;
  }

  function loadFirmwareConfig(sourceText, buildVersionText) {
    const rawSource = sourceText;
    const source = stripComments(sourceText);

    const numLeds = defineInt(source, "NUM_LEDS");
    const segLeds = constInt(source, "SEG_LEDS");
    const digitLeds = segLeds * 7;
    if (numLeds !== digitLeds * 4 + 2) {
      throw new Error(
        "NUM_LEDS must be 4 digits plus 2 dots. The firmware has " +
          numLeds + " LEDs."
      );
    }

    const delayMatches = [];
    const delayPattern = /\bdelay\s*\(\s*(\d+)\s*\)\s*;/g;
    let delayMatch = delayPattern.exec(source);
    while (delayMatch !== null) {
      delayMatches.push(Number.parseInt(delayMatch[1], 10));
      delayMatch = delayPattern.exec(source);
    }
    if (delayMatches.length === 0) {
      throw new Error("Cannot read the loop delay.");
    }
    const loopDelayMs = delayMatches[delayMatches.length - 1];

    const versionAnchor = source.indexOf("minDisplayMs");
    const versionDelays = [];
    if (versionAnchor >= 0) {
      const versionSource = source.slice(versionAnchor);
      const versionPattern = /\bdelay\s*\(\s*(\d+)\s*\)\s*;/g;
      let versionMatch = versionPattern.exec(versionSource);
      while (versionMatch !== null) {
        versionDelays.push(Number.parseInt(versionMatch[1], 10));
        versionMatch = versionPattern.exec(versionSource);
      }
    }
    if (versionDelays.length < 2) {
      throw new Error("Cannot read the version display delays.");
    }

    const timerMaxMinutes = parseIntRow(
      findBlock(source, "timerMaxMinutes[]"),
      "timerMaxMinutes"
    );
    if (timerMaxMinutes.length !== 16) {
      throw new Error("timerMaxMinutes must have 16 entries.");
    }

    const segmentsForDigit = parseSegmentMasks(
      findBlock(source, "SEGMENTS_FOR_DIGIT[16]")
    );

    const versionColorCount = constInt(source, "VERSION_COLOR_COUNT");
    const colorValues = parseVersionColors(rawSource, versionColorCount);

    return {
      numLeds: numLeds,
      segLeds: segLeds,
      digitLeds: digitLeds,
      ledPin: defineInt(source, "LED_PIN"),
      relayPin: defineInt(source, "RELAY_PIN"),
      minusPin: defineInt(source, "BTN_MINUS"),
      plusPin: defineInt(source, "BTN_PLUS"),
      startPin: defineInt(source, "BTN_START"),
      resetPin: defineInt(source, "BTN_RESET"),
      jumperPins: [
        defineInt(source, "JUMP_D0"),
        defineInt(source, "JUMP_D1"),
        defineInt(source, "JUMP_D2"),
        defineInt(source, "JUMP_D3"),
      ],
      loopDelayMs: loopDelayMs,
      versionStepMs: versionDelays[0],
      versionPostDelayMs: versionDelays[1],
      debounceMs: constInt(source, "DEBOUNCE_MS"),
      alarmDurationMs: constInt(source, "ALARM_DURATION_MS"),
      expiredDisplayMs: constInt(source, "EXPIRED_DISPLAY_MS"),
      versionMinDisplayMs: constInt(source, "minDisplayMs"),
      versionColorMs: constInt(source, "colorMs"),
      versionColors: colorValues.colors,
      versionColorNames: colorValues.names,
      idleBrightness: constInt(source, "idleBrightness"),
      runBrightness: constInt(source, "runBrightness"),
      timerMaxMinutes: timerMaxMinutes,
      segmentsForDigit: segmentsForDigit,
      buildVersion: parseBuildVersion(buildVersionText),
      digitOnMs: constInt(source, "DIGIT_ON_MS"),
      digitOffMs: constInt(source, "DIGIT_OFF_MS"),
    };
  }

  class SimulatorCore {
    /*
     * Run SportTimer7Seg.ino with virtual milliseconds.
     *
     * Call reset() to run setup(). Call stepLoop() to run one normal loop().
     * The version display is a blocking loop in the firmware. The model steps
     * it in versionStepMs slices so the color and brightness sequence stays
     * visible.
     */
    constructor(config, jumperBits) {
      this.config = config;
      this.jumperBits = (jumperBits === undefined ? 0 : jumperBits) & 0x0f;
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
      return this.config.timerMaxMinutes[this.jumperBits & 0x0f];
    }

    setJumpers(bits) {
      this.jumperBits = bits & 0x0f;
    }

    buttonPressed(name) {
      const pulseEnd = this._pulseEndMs[name];
      if (pulseEnd !== null && pulseEnd !== undefined && this.simMs >= pulseEnd) {
        this._pulseEndMs[name] = null;
      }
      return Boolean(this.buttonHolds[name]) ||
        (this._pulseEndMs[name] !== null && this._pulseEndMs[name] !== undefined);
    }

    setButtonHeld(name, held) {
      if (!Object.prototype.hasOwnProperty.call(this.buttonHolds, name)) {
        throw new Error("Unknown button: " + name + ".");
      }
      this.buttonHolds[name] = Boolean(held);
      this._pulseEndMs[name] = null;
    }

    pulseButton(name, durationMs) {
      if (!Object.prototype.hasOwnProperty.call(this.buttonHolds, name)) {
        throw new Error("Unknown button: " + name + ".");
      }
      if (durationMs <= 0) {
        throw new Error("The button pulse duration must be greater than 0 ms.");
      }
      this._pulseEndMs[name] = this.simMs + Math.trunc(durationMs);
    }

    clearButtons() {
      this.buttonHolds = {};
      this._pulseEndMs = {};
      for (const name of ["minus", "plus", "start", "reset"]) {
        this.buttonHolds[name] = false;
        this._pulseEndMs[name] = null;
      }
    }

    buttonLabel(name) {
      if (name === "minus") {
        return "-1 min (D" + this.config.minusPin + ")";
      }
      if (name === "plus") {
        return "+1 min (D" + this.config.plusPin + ")";
      }
      if (name === "start") {
        return "START (D" + this.config.startPin + ")";
      }
      return "RESET (D" + this.config.resetPin + ")";
    }

    emit(kind, message) {
      this.events.push({ timeMs: this.simMs, kind: kind, message: message });
    }

    readButtonPressed(name) {
      const pressed = this.buttonPressed(name);
      const now = this.millis();
      if (pressed !== Boolean(this._rawButton[name])) {
        this._rawButton[name] = pressed;
        if (pressed) {
          this.emit("button", this.buttonLabel(name) + " pressed (LOW).");
        } else {
          this.emit("button", this.buttonLabel(name) + " released (HIGH).");
        }
      }

      const reported = Boolean(this._buttonReported[name]);
      if (pressed) {
        if (
          !reported &&
          this.elapsed(now, this._buttonTime[name]) > this.config.debounceMs
        ) {
          this._buttonReported[name] = true;
          this._buttonTime[name] = now;
          return true;
        }
      } else {
        if (!reported && Boolean(this._buttonWasPressed[name])) {
          this.emit(
            "warning",
            "The " + this.buttonLabel(name) +
              " press ends before the firmware accepts it. The debounce time is " +
              this.config.debounceMs + " ms."
          );
        }
        this._buttonReported[name] = false;
        this._buttonTime[name] = now;
      }
      this._buttonWasPressed[name] = pressed;
      return false;
    }

    // ------------------------------------------------------------------
    // Simulated FastLED and 7-segment display functions
    // ------------------------------------------------------------------

    applyShow(brightness) {
      this.brightness = Math.max(0, Math.min(255, Math.trunc(brightness)));
      this.shown = this.leds.slice();
    }

    clearAll() {
      for (let index = 0; index < this.config.numLeds; index += 1) {
        this.leds[index] = BLACK;
      }
    }

    setSegmentLeds(digitIndex, segmentIndex, color) {
      const start =
        digitIndex * this.config.digitLeds + segmentIndex * this.config.segLeds;
      for (let offset = 0; offset < this.config.segLeds; offset += 1) {
        const index = start + offset;
        if (index < this.config.numLeds) {
          this.leds[index] = color;
        }
      }
    }

    showDigit(digitIndex, value, color) {
      const mask = this.config.segmentsForDigit[value & 0x0f];
      for (let segment = 0; segment < 7; segment += 1) {
        this.setSegmentLeds(
          digitIndex,
          segment,
          mask & (1 << segment) ? color : BLACK
        );
      }
    }

    setDots(color, on) {
      this.leds[this.config.numLeds - 2] = on ? color : BLACK;
      this.leds[this.config.numLeds - 1] = on ? color : BLACK;
    }

    displayTime(totalSeconds, digitColor, dotsOn) {
      let total = totalSeconds;
      if (total < 0) {
        total = 0;
      }
      const minutes = Math.floor(total / 60);
      const seconds = total % 60;
      const d0 = Math.floor(minutes / 10) % 10;
      const d1 = minutes % 10;
      const d2 = Math.floor(seconds / 10) % 10;
      const d3 = seconds % 10;

      if (minutes < 10) {
        for (let segment = 0; segment < 7; segment += 1) {
          this.setSegmentLeds(3, segment, BLACK);
        }
      } else {
        this.showDigit(3, d0, digitColor);
      }
      this.showDigit(2, d1, digitColor);
      this.showDigit(1, d2, digitColor);
      this.showDigit(0, d3, digitColor);
      this.setDots(RED, dotsOn);
    }

    displaySecondsOnly(seconds, digitColor) {
      let value = seconds;
      if (value < 0) {
        value = 0;
      }
      const secondsTens = Math.floor(value / 10) % 10;
      const secondsUnits = value % 10;
      for (let segment = 0; segment < 7; segment += 1) {
        this.setSegmentLeds(3, segment, BLACK);
        this.setSegmentLeds(2, segment, BLACK);
      }
      this.showDigit(1, secondsTens, digitColor);
      this.showDigit(0, secondsUnits, digitColor);
    }

    displayHexVersion(value, color) {
      this.showDigit(3, (value >> 12) & 0x0f, color);
      this.showDigit(2, (value >> 8) & 0x0f, color);
      this.showDigit(1, (value >> 4) & 0x0f, color);
      this.showDigit(0, value & 0x0f, color);
    }

    displaySingleDigit(seconds, digitColor) {
      let value = seconds;
      if (value < 0) {
        value = 0;
      }
      for (let segment = 0; segment < 7; segment += 1) {
        this.setSegmentLeds(3, segment, BLACK);
        this.setSegmentLeds(2, segment, BLACK);
        this.setSegmentLeds(1, segment, BLACK);
      }
      this.showDigit(0, value % 10, digitColor);
    }

    // ------------------------------------------------------------------
    // Timer and relay functions
    // ------------------------------------------------------------------

    activeBeep(durationMs) {
      this.relayPin = true;
      this.activeBeepEnd = this.millis() + durationMs;
      this.emit(
        "relay_on",
        "Relay ON (D" + this.config.relayPin + "). Alarm duration = " +
          durationMs + " ms."
      );
    }

    doPlus() {
      if (this.running) {
        this.currentSeconds += 60;
        if (this.currentSeconds > 99 * 60 + 59) {
          this.currentSeconds = 99 * 60 + 59;
        }
        this.emit(
          "button",
          "+1 min accepted. Countdown = " + this.timerText() + "."
        );
      } else {
        if (this.maxMinutes < 99) {
          this.maxMinutes += 1;
        }
        this.displayMinutes = this.maxMinutes;
        this.emit(
          "button",
          "+1 min accepted. maxMinutes = " + this.maxMinutes + "."
        );
      }
    }

    doMinus() {
      if (this.running) {
        this.currentSeconds -= 60;
        if (this.currentSeconds < 0) {
          this.currentSeconds = 0;
        }
        this.emit(
          "button",
          "-1 min accepted. Countdown = " + this.timerText() + "."
        );
      } else {
        if (this.maxMinutes > 1) {
          this.maxMinutes -= 1;
        }
        this.displayMinutes = this.maxMinutes;
        this.emit(
          "button",
          "-1 min accepted. maxMinutes = " + this.maxMinutes + "."
        );
      }
    }

    startTimer() {
      this.running = true;
      this.currentSeconds = this.maxMinutes * 60;
      this.lastSecondTick = this.millis();
      this.inExpiredDisplay = false;
      this.activeBeepEnd = 0;
      this.relayPin = false;
      this.emit(
        "button",
        "START accepted. Countdown = " + this.timerText() +
          " (maxMinutes = " + this.maxMinutes + ")."
      );
    }

    resetTimer() {
      this.running = false;
      this.currentSeconds = 0;
      this.maxMinutes = this.jumperDefaultMinutes;
      if (this.maxMinutes < 1) {
        this.maxMinutes = 1;
      }
      if (this.maxMinutes > 99) {
        this.maxMinutes = 99;
      }
      this.displayMinutes = this.maxMinutes;
      this.inExpiredDisplay = false;
      this.activeBeepEnd = 0;
      this.relayPin = false;
      this.emit(
        "button",
        "RESET accepted. Timer stopped. maxMinutes = " + this.maxMinutes + "."
      );
    }

    // ------------------------------------------------------------------
    // Version display
    // ------------------------------------------------------------------

    versionCondition(now) {
      return (
        this.buttonPressed("start") && this.buttonPressed("reset")
      ) || this.elapsed(now, this.versionStartMs) < this.config.versionMinDisplayMs;
    }

    startVersionDisplay(now) {
      this.versionActive = true;
      this.versionStartMs = now;
      this.versionColorIndex = -1;
      this.versionStepCount = 0;
      this.versionBrightness = this.config.runBrightness;
      this.emit(
        "version",
        "Version display starts: 0x" +
          this.config.buildVersion.toString(16).toUpperCase().padStart(4, "0") +
          ". Minimum latch = " + this.config.versionMinDisplayMs + " ms."
      );
      this.versionStep();
    }

    versionStep() {
      const now = this.millis();
      if (!this.versionCondition(now)) {
        this.versionActive = false;
        this.emit("version", "Version display ends. The timer display resumes.");
        this.simMs += this.config.versionPostDelayMs;
        this._finishLoop(this.millis());
        this.simMs += this.config.loopDelayMs;
        return;
      }

      const elapsed = this.elapsed(now, this.versionStartMs);
      const colorIndex = Math.floor(elapsed / this.config.versionColorMs) %
        this.config.versionColors.length;
      const colorElapsed = elapsed % this.config.versionColorMs;
      const position = colorElapsed / this.config.versionColorMs;
      const envelope = 1.0 - Math.abs(2.0 * position - 1.0);
      const base = 1.0 / 3.0;
      let brightness = Math.trunc(
        this.config.runBrightness * (base + envelope * (1.0 - base)) + 0.5
      );
      if (brightness < 1) {
        brightness = 1;
      }
      this.versionBrightness = brightness;

      const color = this.config.versionColors[colorIndex];
      const colorName = this.config.versionColorNames[colorIndex];
      if (colorIndex !== this.versionColorIndex) {
        this.versionColorIndex = colorIndex;
        this.emit(
          "version",
          "Version color " + (colorIndex + 1) + "/" +
            this.config.versionColors.length + ": " + colorName +
            " (CRGB(" + color.r + ", " + color.g + ", " + color.b + "))."
        );
      }

      this.clearAll();
      this.displayHexVersion(this.config.buildVersion, color);
      this.setDots(BLACK, false);
      this.applyShow(brightness);
      this.versionStepCount += 1;
      this.simMs += this.config.versionStepMs;
    }

    // ------------------------------------------------------------------
    // Reset and main loop
    // ------------------------------------------------------------------

    reset(jumperBits) {
      if (jumperBits !== undefined && jumperBits !== null) {
        this.jumperBits = jumperBits & 0x0f;
      }

      this.simMs = 0;
      this.loopCount = 0;
      this.versionStepCount = 0;
      this.events = [];
      this.clearButtons();
      this._rawButton = {};
      this._buttonReported = {};
      this._buttonWasPressed = {};
      this._buttonTime = {};
      for (const name of ["minus", "plus", "start", "reset"]) {
        this._rawButton[name] = false;
        this._buttonReported[name] = false;
        this._buttonWasPressed[name] = false;
        this._buttonTime[name] = 0;
      }

      // Arduino global initializers.
      this.running = false;
      this.lastSecondTick = 0;
      this.lastBlink = 0;
      this.dotBlinkState = false;
      this.lastDigitToggle = 0;
      this.digitOn = true;
      this.jumperDefaultMinutes = 0;
      this.maxMinutes = 1;
      this.currentSeconds = 0;
      this.displayMinutes = 1;
      this.idleBrightness = this.config.idleBrightness;
      this.runBrightness = this.config.runBrightness;
      this.activeBeepEnd = 0;
      this.inExpiredDisplay = false;
      this.expiredDisplayEnd = 0;
      this.relayPin = false;
      this.versionActive = false;
      this.versionStartMs = 0;
      this.versionColorIndex = -1;
      this.versionStepCount = 0;
      this.versionBrightness = this.config.runBrightness;
      this.brightness = 0;

      this.leds = new Array(this.config.numLeds).fill(BLACK);
      this.shown = this.leds.slice();

      // setup(): read the jumpers and draw the startup screen.
      this.jumperDefaultMinutes = this.readJumpers();
      if (this.jumperDefaultMinutes < 1) {
        this.jumperDefaultMinutes = 1;
      }
      if (this.jumperDefaultMinutes > 99) {
        this.jumperDefaultMinutes = 99;
      }
      this.maxMinutes = this.jumperDefaultMinutes;
      this.displayMinutes = this.maxMinutes;

      this.clearAll();
      this.displayTime(0, BLUE, false);
      this.setDots(YELLOW, true);
      this.applyShow(this.idleBrightness);

      this.emit(
        "setup",
        "Setup: D3..D6 jumper bits = " +
          this.jumperBits.toString(2).padStart(4, "0") +
          ". maxMinutes = " + this.maxMinutes +
          ". BUILD_VERSION = 0x" +
          this.config.buildVersion.toString(16).toUpperCase().padStart(4, "0") + "."
      );
    }

    stepLoop() {
      if (this.versionActive) {
        this.versionStep();
        return;
      }
      this._normalLoop();
    }

    runLoops(count) {
      for (let index = 0; index < count; index += 1) {
        this.stepLoop();
      }
    }

    runForMs(durationMs) {
      if (durationMs < 0) {
        throw new Error("The virtual time duration must not be negative.");
      }
      const start = this.simMs;
      while (this.simMs - start < durationMs) {
        this.stepLoop();
      }
    }

    get phase() {
      if (this.versionActive) {
        return "VERSION";
      }
      if (this.inExpiredDisplay) {
        return "EXPIRED";
      }
      if (this.running) {
        if (this.currentSeconds <= 9) {
          return "LAST 9 s";
        }
        if (this.currentSeconds <= 60) {
          return "FINAL MINUTE";
        }
        return "COUNTDOWN";
      }
      return "WAITING";
    }

    timerText() {
      if (this.versionActive) {
        return "0x" +
          this.config.buildVersion.toString(16).toUpperCase().padStart(4, "0");
      }
      if (this.inExpiredDisplay) {
        return "0:00";
      }
      if (this.running) {
        const minutes = Math.floor(this.currentSeconds / 60);
        const seconds = this.currentSeconds % 60;
        return minutes + ":" + String(seconds).padStart(2, "0");
      }
      if (this.loopCount === 0) {
        return "0:00";
      }
      return this.displayMinutes + ":00";
    }

    alarmRemainingMs() {
      if (this.activeBeepEnd === 0) {
        return 0;
      }
      return Math.max(0, this.activeBeepEnd - this.millis());
    }

    debugVariables() {
      return [
        ["running", this.running],
        ["inExpiredDisplay", this.inExpiredDisplay],
        ["currentSeconds", this.currentSeconds],
        ["maxMinutes", this.maxMinutes],
        ["displayMinutes", this.displayMinutes],
        ["jumperDefaultMinutes", this.jumperDefaultMinutes],
        ["activeBeepEnd", this.activeBeepEnd],
        ["expiredDisplayEnd", this.expiredDisplayEnd],
        ["dotBlinkState", this.dotBlinkState],
        ["lastBlink", this.lastBlink],
        ["lastSecondTick", this.lastSecondTick],
        ["lastBtnReportedMinus", this._buttonReported.minus],
        ["lastBtnReportedPlus", this._buttonReported.plus],
        ["lastBtnReportedStart", this._buttonReported.start],
        ["lastBtnReportedReset", this._buttonReported.reset],
        ["brightness", this.brightness],
        ["versionActive", this.versionActive],
        ["versionStart", this.versionStartMs],
        ["versionColorIndex", this.versionColorIndex],
        ["versionStepCount", this.versionStepCount],
        ["buildVersion", this.config.buildVersion],
      ];
    }

    // ------------------------------------------------------------------
    // Loop implementation
    // ------------------------------------------------------------------

    _normalLoop() {
      this.loopCount += 1;
      const now = this.millis();

      if (this.readButtonPressed("plus")) {
        this.doPlus();
      }
      if (this.readButtonPressed("minus")) {
        this.doMinus();
      }
      if (this.readButtonPressed("start")) {
        this.startTimer();
      }
      if (this.readButtonPressed("reset")) {
        this.resetTimer();
      }

      if (this._buttonReported.start && this._buttonReported.reset) {
        this.startVersionDisplay(now);
        return;
      }

      this._finishLoop(now);
      this.simMs += this.config.loopDelayMs;
    }

    _finishLoop(now) {
      if (now < this.lastSecondTick) {
        this.lastSecondTick = now;
      }

      if (this.running) {
        const elapsedMs = this.elapsed(now, this.lastSecondTick);
        if (elapsedMs >= 1000) {
          const elapsedSec = Math.floor(elapsedMs / 1000);
          this.lastSecondTick += elapsedSec * 1000;
          if (elapsedSec >= this.currentSeconds) {
            this.currentSeconds = 0;
          } else {
            this.currentSeconds -= elapsedSec;
          }
          this.emit("countdown", "Countdown = " + this.timerText() + ".");
          if (this.currentSeconds <= 0) {
            this.currentSeconds = 0;
            this.running = false;
            this.activeBeep(this.config.alarmDurationMs);
            this.inExpiredDisplay = true;
            this.expiredDisplayEnd = now + this.config.expiredDisplayMs;
            this.emit(
              "state",
              "Timer expired. Expired display = " +
                this.config.expiredDisplayMs + " ms."
            );
          }
        }
      }

      if (this.activeBeepEnd !== 0 && now >= this.activeBeepEnd) {
        this.relayPin = false;
        this.activeBeepEnd = 0;
        this.emit("relay_off", "Relay OFF. Alarm complete.");
      }

      if (this.elapsed(now, this.lastBlink) >= 500) {
        this.lastBlink = now;
        this.dotBlinkState = !this.dotBlinkState;
      }

      if (this.inExpiredDisplay) {
        this.clearAll();
        this.displayTime(0, WHITE, true);
        this.setDots(WHITE, true);
        this.applyShow(Math.floor(this.runBrightness / 2));
        if (now >= this.expiredDisplayEnd) {
          this.inExpiredDisplay = false;
          this.jumperDefaultMinutes = this.readJumpers();
          if (this.jumperDefaultMinutes < 1) {
            this.jumperDefaultMinutes = 1;
          }
          if (this.jumperDefaultMinutes > 99) {
            this.jumperDefaultMinutes = 99;
          }
          this.maxMinutes = this.jumperDefaultMinutes;
          this.displayMinutes = this.maxMinutes;
          this.emit(
            "state",
            "Expired display ends. maxMinutes = " + this.maxMinutes + "."
          );
        }
      } else if (!this.running) {
        this.clearAll();
        this.displayTime(this.displayMinutes * 60, BLUE, false);
        this.setDots(YELLOW, this.dotBlinkState);
        this.applyShow(this.idleBrightness);
      } else {
        const lastMinute = this.currentSeconds <= 60;
        this.clearAll();
        if (!lastMinute) {
          this.displayTime(this.currentSeconds, GREEN, this.dotBlinkState);
          this.setDots(RED, this.dotBlinkState);
          this.applyShow(this.runBrightness);
        } else {
          if (this.currentSeconds <= 9) {
            this.displaySingleDigit(this.currentSeconds, RED);
          } else {
            this.displaySecondsOnly(this.currentSeconds, RED);
          }
          this.setDots(GREEN, this.dotBlinkState);
          this.applyShow(this.runBrightness);
        }
      }
    }
  }

  return {
    BLACK: BLACK,
    BLUE: BLUE,
    GREEN: GREEN,
    RED: RED,
    WHITE: WHITE,
    YELLOW: YELLOW,
    LOW: LOW,
    HIGH: HIGH,
    DEFAULT_FIRMWARE_CONFIG: DEFAULT_FIRMWARE_CONFIG,
    SimulatorCore: SimulatorCore,
    loadFirmwareConfig: loadFirmwareConfig,
  };
});

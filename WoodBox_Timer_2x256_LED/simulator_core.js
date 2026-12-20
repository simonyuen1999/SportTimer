/*
 * Behavioral model of the CircuitPython WoodBox timer code.py.
 *
 * This file is a JavaScript port of simulator_core.py. It uses virtual
 * milliseconds and does not run CircuitPython or the physical NeoPixel and
 * SSD1306 drivers. The pins, tables, digit bitmaps, blink markers, sleep times,
 * and output settings come from code.py.
 */
(function (globalScope, factory) {
  "use strict";

  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    globalScope.WoodBoxTimer = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const FIRMWARE_FILE = "code.py";
  const UINT_MASK = 0xffff;

  const BLACK = Object.freeze({ r: 0, g: 0, b: 0 });

  const DEFAULT_FIRMWARE_CONFIG = Object.freeze({
    numPixels: 512,
    numLed: 7,
    pixelPin: "GP0",
    ledPin: "GP2",
    relayPin: "GP16",
    whitePin: "GP13",
    blackPin: "GP14",
    yellowPin: "GP15",
    optionPins: Object.freeze(["GP22", "GP21", "GP19", "GP18"]),
    pixelsBrightness: 0.2,
    ledBrightness: 0.5,
    pixelOrder: "GRB",
    oledWidth: 128,
    oledHeight: 64,
    oledAddress: 60,
    oledResetPin: "GP1",
    i2cSdaPin: "GP4",
    i2cSclPin: "GP5",
    defaultTimer: Object.freeze([
      1, 2, 4, 5, 7, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60,
    ]),
    defaultValue: Object.freeze([
      60, 120, 240, 300, 420, 600, 900, 1200, 1500, 1800, 2100, 2400, 2700,
      3000, 3300, 3600,
    ]),
    digitBitmaps: Object.freeze([
      Object.freeze([11,12,18,19,20,21,25,26,29,30,33,34,37,38,41,42,45,46,49,50,53,54,57,58,61,62,65,66,69,70,73,74,77,78,81,82,85,86,89,90,93,94,98,99,100,101,107,108]),
      Object.freeze([12,13,19,20,21,27,28,29,34,35,36,37,42,43,44,45,52,53,60,61,68,69,76,77,84,85,92,93,100,101,108,109]),
      Object.freeze([11,12,18,19,20,21,26,27,28,29,30,33,34,37,38,41,42,45,46,53,54,60,61,68,69,75,76,82,83,89,90,97,98,99,100,101,102,105,106,107,108,109,110]),
      Object.freeze([11,12,18,19,20,21,25,26,29,30,33,34,37,38,45,46,52,53,54,59,60,61,68,69,70,77,78,81,82,85,86,89,90,93,94,98,99,100,101,107,108]),
      Object.freeze([12,13,19,20,21,27,28,29,35,36,37,42,43,44,45,50,52,53,57,58,60,61,65,66,68,69,73,74,75,76,77,78,81,82,83,84,85,86,92,93,100,101,108,109]),
      Object.freeze([9,10,11,12,13,14,17,18,19,20,21,22,25,26,33,34,41,42,49,50,51,52,57,58,59,60,61,68,69,70,77,78,85,86,92,93,94,97,98,99,100,101,105,106,107,108]),
      Object.freeze([11,12,18,19,20,21,25,26,29,30,33,34,37,38,41,42,49,50,57,58,59,60,61,65,66,67,68,69,70,73,74,77,78,81,82,85,86,89,90,93,94,98,99,100,101,107,108]),
      Object.freeze([9,10,11,12,13,14,17,18,19,20,21,22,29,30,37,38,45,46,52,53,60,61,68,69,76,77,83,84,91,92,99,100,107,108]),
      Object.freeze([11,12,18,19,20,21,25,26,29,30,33,34,37,38,41,42,45,46,50,51,52,53,58,59,60,61,66,67,68,69,70,73,74,77,78,81,82,85,86,89,90,93,94,98,99,100,101,107,108]),
      Object.freeze([11,12,18,19,20,21,25,26,29,30,33,34,37,38,41,42,45,46,49,50,51,52,53,54,62,58,59,60,61,69,70,77,78,85,86,93,94,98,99,100,101,107,108]),
    ]),
    blinkMarkers: Object.freeze([207, 208, 239, 240, 303, 304, 335, 336]),
    loopSleepMs: 1000,
    beepSleepMs: 2000,
    redBelowSeconds: 60,
    redColor: Object.freeze({ r: 8, g: 0, b: 0 }),
    greenColor: Object.freeze({ r: 0, g: 8, b: 0 }),
    digitB: 0,
  });

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function requireInt(source, pattern, label) {
    const match = new RegExp(pattern, "m").exec(source);
    if (match === null) {
      throw new Error("Cannot read " + label + " from " + FIRMWARE_FILE + ".");
    }
    return Number.parseInt(match[1], 10);
  }

  function parseIntList(text) {
    const tokens = text.match(/-?\d+/g);
    return tokens === null ? [] : tokens.map(function (token) {
      return Number.parseInt(token, 10);
    });
  }

  function parsePin(source, name) {
    const match = new RegExp(
      "^[ \\t]*" + escapeRegExp(name) +
        "[ \\t]*=[ \\t]*.*?board\\.(GP\\d+)",
      "m"
    ).exec(source);
    if (match === null) {
      throw new Error("Cannot read " + name + " from " + FIRMWARE_FILE + ".");
    }
    return match[1];
  }

  function parseBitmaps(source) {
    const bitmaps = [];
    for (let digit = 0; digit < 10; digit += 1) {
      const pattern = new RegExp(
        "def\\s+draw" + digit + "\\s*\\(\\s*pos\\s*\\)\\s*:\\s*" +
          "for\\s+i\\s+in\\s+\\[([^\\]]*)\\]",
        "s"
      );
      const match = pattern.exec(source);
      if (match === null) {
        throw new Error("Cannot read the digit bitmap draw" + digit + ".");
      }
      const values = parseIntList(match[1]);
      if (
        values.length === 0 ||
        values.some(function (value) { return value < 0 || value > 127; })
      ) {
        throw new Error("draw" + digit + " must contain indexes 0 to 127.");
      }
      bitmaps.push(values);
    }
    return bitmaps;
  }

  function buildLogicalToChain(numPixels) {
    const mapping = [];
    for (let logical = 0; logical < numPixels; logical += 1) {
      const row32 = Math.floor(logical / 32);
      const col32 = logical % 32;
      const rightOffset = row32 * 16;
      const leftOffset = (row32 + 1) * 16;
      let panelIndex;
      if (col32 < 16) {
        panelIndex = logical - rightOffset;
      } else {
        panelIndex = logical + 256 - leftOffset;
      }
      const row = Math.floor(panelIndex / 16);
      const col = panelIndex % 16;
      const realRow = 15 - row;
      const base = realRow * 16;
      let realPos;
      if (realRow % 2 !== 0) {
        realPos = base + 15 - col;
      } else {
        realPos = base + col;
      }
      mapping.push(((realPos % numPixels) + numPixels) % numPixels);
    }
    return mapping;
  }

  const LOGICAL_TO_CHAIN = Object.freeze(buildLogicalToChain(512));

  function loadFirmwareConfig(source) {
    const numPixels = requireInt(
      source,
      "^[ \\t]*num_pixels[ \\t]*=[ \\t]*(\\d+)",
      "num_pixels"
    );
    const numLed = requireInt(
      source,
      "^[ \\t]*num_led[ \\t]*=[ \\t]*(\\d+)",
      "num_led"
    );
    if (numPixels !== 512 || numLed !== 7) {
      throw new Error(
        "The simulator supports num_pixels = 512 and num_led = 7. " +
          "The code has " + numPixels + " and " + numLed + "."
      );
    }

    const timerMatch = /defaultTimer\s*=\s*\[([^\]]*)\]/.exec(source);
    const valueMatch = /defaultValue\s*=\s*\[([^\]]*)\]/.exec(source);
    if (timerMatch === null || valueMatch === null) {
      throw new Error("Cannot read defaultTimer and defaultValue.");
    }
    const defaultTimer = parseIntList(timerMatch[1]);
    const defaultValue = parseIntList(valueMatch[1]);
    if (defaultTimer.length !== 16 || defaultValue.length !== 16) {
      throw new Error("defaultTimer and defaultValue must have 16 entries.");
    }

    const digitBitmaps = parseBitmaps(source);

    const blinkMatch = /def\s+blinking\s*\([^)]*\)\s*:([\s\S]*?)(?=\ndef\s|$)/.exec(source);
    if (blinkMatch === null) {
      throw new Error("Cannot read blinking().");
    }
    const markerMatch = /for\s+i\s+in\s+\[([^\]]*)\]/.exec(blinkMatch[1]);
    if (markerMatch === null) {
      throw new Error("Cannot read the blink marker indexes.");
    }
    const blinkMarkers = parseIntList(markerMatch[1]);

    const brightnessMatches = Array.from(
      source.matchAll(/brightness\s*=\s*([0-9.]+)/g),
      function (match) { return Number.parseFloat(match[1]); }
    );
    if (brightnessMatches.length < 2) {
      throw new Error("Cannot read the NeoPixel brightness values.");
    }

    const sleepMatches = Array.from(
      source.matchAll(/time\.sleep\s*\(\s*([0-9.]+)\s*\)/g),
      function (match) { return Number.parseFloat(match[1]); }
    );
    if (sleepMatches.length < 2) {
      throw new Error("Cannot read the beep and loop sleep values.");
    }

    const colorMatch = /if\s+timer\s*<\s*(\d+)\s+and\s+timer\s*>\s*0\s*:\s*\n\s*d_r\s*=\s*(\d+)\s*\n\s*d_g\s*=\s*(\d+)\s*\n\s*else\s*:\s*\n\s*d_r\s*=\s*(\d+)\s*\n\s*d_g\s*=\s*(\d+)/.exec(source);
    if (colorMatch === null) {
      throw new Error("Cannot read the digit color threshold and values.");
    }
    const redBelowSeconds = Number.parseInt(colorMatch[1], 10);
    const redColor = {
      r: Number.parseInt(colorMatch[2], 10),
      g: Number.parseInt(colorMatch[3], 10),
      b: 0,
    };
    const greenColor = {
      r: Number.parseInt(colorMatch[4], 10),
      g: Number.parseInt(colorMatch[5], 10),
      b: 0,
    };

    const dbMatch = /^[ \t]*d_b[ \t]*=[ \t]*(\d+)/m.exec(source);
    const digitB = dbMatch === null ? 0 : Number.parseInt(dbMatch[1], 10);

    const oledMatch = /SSD1306_I2C\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*i2c\s*,\s*addr\s*=\s*0x([0-9A-Fa-f]+)\s*,\s*reset\s*=\s*reset_pin\s*\)/.exec(source);
    if (oledMatch === null) {
      throw new Error("Cannot read the SSD1306 size and address.");
    }
    const i2cMatch = /i2c\s*=\s*busio\.I2C\s*\(\s*scl\s*=\s*board\.(GP\d+)\s*,\s*sda\s*=\s*board\.(GP\d+)\s*\)/.exec(source);
    if (i2cMatch === null) {
      throw new Error("Cannot read the I2C pins.");
    }
    const orderMatch = /ORDER\s*=\s*neopixel\.(\w+)/.exec(source);
    if (orderMatch === null) {
      throw new Error("Cannot read ORDER.");
    }

    return {
      numPixels: numPixels,
      numLed: numLed,
      pixelPin: parsePin(source, "pixel_pin"),
      ledPin: parsePin(source, "led_pin"),
      relayPin: parsePin(source, "relSound"),
      whitePin: parsePin(source, "but7Min"),
      blackPin: parsePin(source, "butStop"),
      yellowPin: parsePin(source, "butAdd"),
      optionPins: [
        parsePin(source, "opt0"),
        parsePin(source, "opt1"),
        parsePin(source, "opt2"),
        parsePin(source, "opt3"),
      ],
      pixelsBrightness: brightnessMatches[0],
      ledBrightness: brightnessMatches[1],
      pixelOrder: orderMatch[1],
      oledWidth: Number.parseInt(oledMatch[1], 10),
      oledHeight: Number.parseInt(oledMatch[2], 10),
      oledAddress: Number.parseInt(oledMatch[3], 16),
      oledResetPin: parsePin(source, "reset_pin"),
      i2cSdaPin: i2cMatch[2],
      i2cSclPin: i2cMatch[1],
      defaultTimer: defaultTimer,
      defaultValue: defaultValue,
      digitBitmaps: digitBitmaps,
      blinkMarkers: blinkMarkers,
      loopSleepMs: Math.round(sleepMatches[sleepMatches.length - 1] * 1000),
      beepSleepMs: Math.round(sleepMatches[0] * 1000),
      redBelowSeconds: redBelowSeconds,
      redColor: redColor,
      greenColor: greenColor,
      digitB: digitB,
    };
  }

  class SimulatorCore {
    constructor(config, optionBits) {
      this.config = config;
      this.optionBits = (optionBits === undefined ? 0 : optionBits) & 0x0f;
      this.reset();
    }

    millis() {
      return this.simMs >>> 0;
    }

    elapsed(now, since) {
      return (now - since) >>> 0;
    }

    optValues() {
      const values = [];
      for (let bit = 0; bit < 4; bit += 1) {
        values.push((this.optionBits >> bit) & 1);
      }
      return values;
    }

    setOptionBits(bits) {
      this.optionBits = bits & 0x0f;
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
      for (const name of ["white", "black", "yellow"]) {
        this.buttonHolds[name] = false;
        this._pulseEndMs[name] = null;
      }
    }

    emit(kind, message) {
      this.events.push({ timeMs: this.simMs, kind: kind, message: message });
    }

    dotChain(panelIndex) {
      const numPixels = this.config.numPixels;
      const row = Math.floor(panelIndex / 16);
      const col = panelIndex % 16;
      const realRow = 15 - row;
      const base = realRow * 16;
      let realPos;
      if (realRow % 2 !== 0) {
        realPos = base + 15 - col;
      } else {
        realPos = base + col;
      }
      return ((realPos % numPixels) + numPixels) % numPixels;
    }

    dot(n, color) {
      this.pixels[this.dotChain(n)] = color;
    }

    dotOn2Panel(n, color) {
      const row32 = Math.floor(n / 32);
      const col32 = n % 32;
      const rightOffset = row32 * 16;
      const leftOffset = (row32 + 1) * 16;
      if (col32 < 16) {
        this.dot(n - rightOffset, color);
      } else {
        this.dot(n + 256 - leftOffset, color);
      }
    }

    drawPos(n, pos, color) {
      const row = Math.floor(n / 8);
      const col = n % 8;
      let posOffset = 0;
      if (pos === 1) {
        posOffset = -1;
      } else if (pos === 2) {
        posOffset = 1;
      }
      this.dotOn2Panel(row * 32 + col + pos * 8 + posOffset, color);
    }

    drawDigit(pos, digit, color) {
      if (digit >= 0 && digit <= 9) {
        for (const index of this.config.digitBitmaps[digit]) {
          this.drawPos(index, pos, color);
        }
      }
    }

    displayClock(minutes, seconds, color) {
      const minuteTens = Math.floor(minutes / 10);
      if (minuteTens > 0) {
        this.drawDigit(0, minuteTens, color);
      }
      this.drawDigit(1, minutes % 10, color);
      this.drawDigit(2, Math.floor(seconds / 10), color);
      this.drawDigit(3, seconds % 10, color);
    }

    blinking(b7led, color, reverse) {
      if (this.blink) {
        for (const index of this.config.blinkMarkers) {
          this.dotOn2Panel(index, reverse);
        }
        this.blink = false;
      } else {
        this.blink = true;
      }

      if (b7led) {
        if (this.blink) {
          for (let index = 0; index < 6; index += 1) {
            this.led7[index] = color;
          }
        } else {
          this.led7[6] = color;
        }
      }
    }

    displayPixels() {
      const out = new Array(this.config.numPixels);
      for (let logical = 0; logical < this.config.numPixels; logical += 1) {
        out[logical] = this.pixels[LOGICAL_TO_CHAIN[logical]];
      }
      return out;
    }

    setOled() {
      if (this.timer === 0) {
        const minutes = this.config.defaultTimer[this.option];
        this.oledLines = [
          { text: "Time up", x: 0, y: 0 },
          { text: "Press button", x: 0, y: 15 },
          { text: "White  = " + minutes + " min", x: 0, y: 25 },
          { text: "Black  = Reset", x: 0, y: 35 },
          { text: "Yellow = add 1 min", x: 0, y: 45 },
        ];
      } else {
        const minutes = Math.floor(this.timer / 60);
        const seconds = this.timer % 60;
        this.oledLines = [
          { text: "Count down timer", x: 0, y: 0 },
          {
            text: minutes + " Min " + String(seconds).padStart(2, "0") + " Sec",
            x: 0,
            y: 15,
          },
        ];
      }
    }

    serialPinLine() {
      const [opt0, opt1, opt2, opt3] = this.optValues();
      this.emit(
        "serial",
        "Serial: Pin: " + opt3 + " " + opt2 + " " + opt1 + " " + opt0
      );
    }

    reset(optionBits) {
      if (optionBits !== undefined && optionBits !== null) {
        this.optionBits = optionBits & 0x0f;
      }

      this.simMs = 0;
      this.loopCount = 0;
      this.events = [];
      this.clearButtons();

      this.option = this.optionBits & 0x0f;
      this.timer = 0;
      this.bSound = false;
      this.blink = true;
      this.dR = 0;
      this.dG = 8;
      this.dB = this.config.digitB;
      this.relayPin = false;
      this.beepStage = 0;
      this.beepRemainingMs = 0;
      this.pixels = new Array(this.config.numPixels).fill(BLACK);
      this.led7 = new Array(this.config.numLed).fill(BLACK);
      this.oledLines = [];
      this.lastMin = 0;
      this.lastSec = 0;
      this.lastHour = 0;

      this.emit(
        "setup",
        "Startup: option inputs opt3..opt0 = " +
          this.optionBits.toString(2).padStart(4, "0") +
          ", option = " + this.option +
          ", defaultTimer = " + this.config.defaultTimer[this.option] + " min" +
          ", defaultValue = " + this.config.defaultValue[this.option] + " s. " +
          "OLED = " + this.config.oledWidth + "x" + this.config.oledHeight +
          ", 512-LED panels, 7-LED status ring."
      );
    }

    stepLoop() {
      if (this.beepStage === 1) {
        this.simMs += this.config.loopSleepMs;
        this.beepRemainingMs = Math.max(
          0,
          this.beepRemainingMs - this.config.loopSleepMs
        );
        if (this.beepRemainingMs <= 0) {
          this.relayPin = false;
          this.bSound = false;
          this.beepStage = 2;
          this.emit("relay_off", "Relay OFF. Buzzer complete.");
        }
        return;
      }

      if (this.beepStage === 2) {
        this.simMs += this.config.loopSleepMs;
        this.finishTimerStep();
        this.beepStage = 0;
        return;
      }

      this.normalLoop();
    }

    finishTimerStep() {
      this.timer -= 1;
      if (this.timer === 0) {
        this.bSound = true;
      } else if (this.timer < 0) {
        this.timer = 0;
      }
    }

    normalLoop() {
      this.loopCount += 1;

      const white = this.buttonPressed("white");
      const black = this.buttonPressed("black");
      const yellow = this.buttonPressed("yellow");
      if (white) {
        this.timer = this.config.defaultValue[this.option];
        this.emit("button", "White pressed. timer = " + this.timer + " s.");
      }
      if (black) {
        this.timer = 0;
        this.emit("button", "Black pressed. timer = 0.");
      }
      if (yellow) {
        this.timer += 60;
        this.emit("button", "Yellow pressed. timer = " + this.timer + " s.");
      }

      for (let index = 0; index < this.config.numPixels; index += 1) {
        this.pixels[index] = BLACK;
      }
      for (let index = 0; index < this.config.numLed; index += 1) {
        this.led7[index] = BLACK;
      }

      let color;
      let reverse;
      if (this.config.redBelowSeconds > this.timer && this.timer > 0) {
        color = this.config.redColor;
        reverse = {
          r: this.config.redColor.g,
          g: this.config.redColor.r,
          b: this.dB,
        };
      } else {
        color = this.config.greenColor;
        reverse = {
          r: this.config.greenColor.g,
          g: this.config.greenColor.r,
          b: this.dB,
        };
      }
      this.dR = color.r;
      this.dG = color.g;
      this.dB = color.b ? color.b : this.config.digitB;

      const minutes = Math.floor(this.timer / 60);
      const hour = Math.floor(minutes / 60);
      const seconds = this.timer % 60;
      this.lastMin = minutes;
      this.lastSec = seconds;
      this.lastHour = hour;

      this.blinking(this.timer > 0, color, reverse);
      this.displayClock(minutes, seconds, color);
      this.setOled();

      if (this.timer === 0) {
        this.serialPinLine();
      }

      if (this.timer === 0 && this.bSound) {
        this.relayPin = true;
        this.beepStage = 1;
        this.beepRemainingMs = this.config.beepSleepMs - this.config.loopSleepMs;
        this.emit(
          "relay_on",
          "Relay ON (GP" + this.config.relayPin + "). Buzzer for " +
            this.config.beepSleepMs +
            " ms. Buttons are ignored during the pulse."
        );
        this.simMs += this.config.loopSleepMs;
        return;
      }

      this.simMs += this.config.loopSleepMs;
      this.finishTimerStep();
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
      if (this.beepStage) {
        return "BEEP";
      }
      if (this.timer === 0) {
        return "TIME UP";
      }
      return "COUNTDOWN";
    }

    timerText() {
      if (this.timer < 0) {
        return "0:00";
      }
      const minutes = Math.floor(this.timer / 60);
      const seconds = this.timer % 60;
      return minutes + ":" + String(seconds).padStart(2, "0");
    }

    oledText() {
      return this.oledLines.map(function (line) { return line.text; }).join(" | ");
    }

    debugVariables() {
      const [opt0, opt1, opt2, opt3] = this.optValues();
      return [
        ["timer", this.timer],
        ["bSound", this.bSound],
        ["blink", this.blink],
        ["option", this.option],
        ["dR", this.dR],
        ["dG", this.dG],
        ["dB", this.dB],
        ["relSound", this.relayPin],
        ["min", this.lastMin],
        ["sec", this.lastSec],
        ["hour", this.lastHour],
        ["opt0", opt0],
        ["opt1", opt1],
        ["opt2", opt2],
        ["opt3", opt3],
        ["but7Min", this.buttonPressed("white")],
        ["butStop", this.buttonPressed("black")],
        ["butAdd", this.buttonPressed("yellow")],
        ["beepStage", this.beepStage],
      ];
    }
  }

  return {
    BLACK: BLACK,
    DEFAULT_FIRMWARE_CONFIG: DEFAULT_FIRMWARE_CONFIG,
    LOGICAL_TO_CHAIN: LOGICAL_TO_CHAIN,
    SimulatorCore: SimulatorCore,
    loadFirmwareConfig: loadFirmwareConfig,
  };
});

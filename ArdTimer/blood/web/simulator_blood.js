(function () {
  "use strict";

  const config = window.BLOOD_SIM_CONFIG;
  if (!config) {
    console.error("BLOOD_SIM_CONFIG is missing.");
    return;
  }

  if (new URLSearchParams(window.location.search).has("embed")) {
    document.body.classList.add("embed");
  }

  const byId = (id) => document.getElementById(id);

  const elements = {
    title: byId("project-title"),
    description: byId("project-description"),
    subtitle: byId("project-subtitle"),
    originalLink: byId("original-link"),
    displayCaption: byId("display-caption"),
    buttons: byId("buttons"),
    buttonNote: byId("button-note"),
    bitsLabel: byId("bits-label"),
    bitItems: byId("bit-items"),
    bitSummary: byId("bit-summary"),
    bitNote: byId("bit-note"),
    speed: byId("speed-select"),
    pause: byId("pause-button"),
    stepSecond: byId("step-second"),
    stepMinute: byId("step-minute"),
    reset: byId("reset-button"),
    error: byId("error"),
    canvas: byId("display"),
    mode: byId("mode-value"),
    remaining: byId("remaining-value"),
    relay: byId("relay-value"),
    preset: byId("preset-value"),
    clock: byId("clock-value"),
    engine: byId("engine-value"),
    badge: byId("engine-badge"),
    extraNote: byId("extra-note"),
  };

  document.title = config.name + " Blood simulator";
  elements.title.textContent = config.title;
  elements.description.textContent = config.description;
  elements.subtitle.textContent = config.subtitle;
  elements.originalLink.href = config.originalPath;
  elements.originalLink.textContent = "JavaScript simulator";
  elements.displayCaption.textContent = config.displayCaption;
  elements.buttonNote.textContent = config.buttonNote;
  elements.bitsLabel.textContent = config.bits.label;
  elements.bitNote.textContent = config.bits.note;
  if (config.extraNote) {
    elements.extraNote.hidden = false;
    elements.extraNote.textContent = config.extraNote;
  }

  let sim = null;
  let handle = 0n;
  let paused = false;
  let speed = Number(elements.speed.value) || 1;
  let selectedBits = config.bits.default | 0;
  let bitInputs = [];
  let lastFrame = 0;
  let canvasContext = null;

  const COLORS = {
    1: "#f2f6ff",
    2: "#3ddc84",
    3: "#ff5d5d",
    4: "#5b9dff",
    5: "#ffd24d",
    6: "#9aa7b4",
  };

  const UNLIT = "#182a35";

  function setText(element, text) {
    if (element.textContent !== text) {
      element.textContent = text;
    }
  }

  function setControlsDisabled(disabled) {
    const controls = document.querySelectorAll("button, input, select");
    for (const control of controls) {
      control.disabled = disabled;
    }
  }

  function setPaused(next) {
    paused = next;
    elements.pause.textContent = paused ? "Resume" : "Pause";
    elements.pause.setAttribute("aria-pressed", paused ? "true" : "false");
  }

  function formatSeconds(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(total / 60);
    const rest = total % 60;
    return String(minutes).padStart(2, "0") + ":" + String(rest).padStart(2, "0");
  }

  function formatMilliseconds(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    return formatSeconds(total);
  }

  function formatElapsed(ms) {
    const total = Math.max(0, ms) / 1000;
    const minutes = Math.floor(total / 60);
    const seconds = total - minutes * 60;
    return minutes + ":" + seconds.toFixed(1).padStart(4, "0");
  }

  function readBits() {
    let bits = 0;
    for (const entry of bitInputs) {
      if (entry.input.checked) {
        bits |= entry.weight;
      }
    }
    return bits;
  }

  function updateBitSummary() {
    let text = "Selected bits = " + selectedBits + ".";
    if (sim) {
      const preset = Number(sim.exports.sim_preset_seconds(handle));
      text += " Engine preset = " + formatSeconds(preset) + ".";
    }
    setText(elements.bitSummary, text);
  }

  function buildButtons() {
    for (const spec of config.buttons) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button" + (spec.primary ? " primary" : "") + (spec.danger ? " danger" : "");
      button.textContent = spec.label;
      if (spec.title) {
        button.title = spec.title;
      }

      let held = false;
      let lastInteraction = 0;

      const press = () => {
        if (!sim || held) {
          return;
        }
        held = true;
        button.classList.add("is-held");
        sim.exports.sim_button(handle, spec.id, 1);
        lastInteraction = performance.now();
      };

      const release = () => {
        if (!sim || !held) {
          return;
        }
        held = false;
        button.classList.remove("is-held");
        sim.exports.sim_button(handle, spec.id, 0);
        lastInteraction = performance.now();
      };

      button.addEventListener("pointerdown", (event) => {
        if (event.pointerType === "mouse" && event.button !== 0) {
          return;
        }
        event.preventDefault();
        if (button.setPointerCapture) {
          button.setPointerCapture(event.pointerId);
        }
        press();
      });

      button.addEventListener("pointerup", (event) => {
        if (button.hasPointerCapture && button.hasPointerCapture(event.pointerId)) {
          button.releasePointerCapture(event.pointerId);
        }
        release();
      });

      button.addEventListener("pointercancel", release);
      button.addEventListener("lostpointercapture", () => {
        if (held) {
          release();
        }
      });
      button.addEventListener("keydown", (event) => {
        if (event.key !== " " && event.key !== "Enter") {
          return;
        }
        event.preventDefault();
        if (event.repeat) {
          return;
        }
        press();
      });
      button.addEventListener("keyup", (event) => {
        if (event.key !== " " && event.key !== "Enter") {
          return;
        }
        event.preventDefault();
        release();
      });
      button.addEventListener("blur", release);
      button.addEventListener("click", (event) => {
        if (event.detail === 0 && !held && performance.now() - lastInteraction > 500) {
          press();
          window.setTimeout(release, 120);
        }
      });

      elements.buttons.appendChild(button);
    }
  }

  function buildBits() {
    for (const item of config.bits.items) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = (selectedBits & item.weight) !== 0;
      input.addEventListener("change", () => {
        selectedBits = readBits();
        if (sim) {
          sim.exports.sim_set_bits(handle, selectedBits);
        }
        updateBitSummary();
      });
      const text = document.createElement("span");
      text.textContent = item.label;
      label.appendChild(input);
      label.appendChild(text);
      elements.bitItems.appendChild(label);
      bitInputs.push({ weight: item.weight, input: input });
    }
  }

  function segmentGeometry(x, y, w, h, lineWidth) {
    const inset = lineWidth * 0.62;
    const midY = y + h / 2;
    const x1 = x + inset;
    const x2 = x + w - inset;
    const y1 = y + inset;
    const y2 = y + h - inset;
    const gap = lineWidth * 0.28;

    return [
      [x1, y1, x2, y1],
      [x2, y1, x2, midY - gap],
      [x2, midY + gap, x2, y2],
      [x1, y2, x2, y2],
      [x1, midY + gap, x1, y2],
      [x1, y1, x1, midY - gap],
      [x1, midY, x2, midY],
    ];
  }

  function strokeSegments(context, segments, mask, color, lineWidth) {
    context.lineWidth = lineWidth;
    context.lineCap = "round";
    context.lineJoin = "round";

    context.shadowBlur = 0;
    context.strokeStyle = UNLIT;
    for (const segment of segments) {
      context.beginPath();
      context.moveTo(segment[0], segment[1]);
      context.lineTo(segment[2], segment[3]);
      context.stroke();
    }

    if (!color) {
      return;
    }

    context.strokeStyle = color;
    context.shadowColor = color;
    context.shadowBlur = lineWidth * 1.35;
    for (let index = 0; index < 7; index += 1) {
      if ((mask & (1 << index)) === 0) {
        continue;
      }
      const segment = segments[index];
      context.beginPath();
      context.moveTo(segment[0], segment[1]);
      context.lineTo(segment[2], segment[3]);
      context.stroke();
    }
    context.shadowBlur = 0;
  }

  function drawColon(context, x, y, digitHeight, on, color) {
    const radius = Math.max(2, digitHeight * 0.045);
    const points = [y + digitHeight * 0.34, y + digitHeight * 0.66];

    context.shadowBlur = 0;
    context.fillStyle = UNLIT;
    for (const point of points) {
      context.beginPath();
      context.arc(x, point, radius, 0, Math.PI * 2);
      context.fill();
    }

    if (!on || !color) {
      return;
    }

    context.fillStyle = color;
    context.shadowColor = color;
    context.shadowBlur = radius * 3;
    for (const point of points) {
      context.beginPath();
      context.arc(x, point, radius, 0, Math.PI * 2);
      context.fill();
    }
    context.shadowBlur = 0;
  }

  function drawDisplay(render, dots) {
    const canvas = elements.canvas;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    const pixelWidth = Math.max(1, Math.round(width * ratio));
    const pixelHeight = Math.max(1, Math.round(height * ratio));

    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      canvasContext = null;
    }

    if (!canvasContext) {
      canvasContext = canvas.getContext("2d");
    }
    const context = canvasContext;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.fillStyle = "#060b10";
    context.fillRect(0, 0, width, height);

    const margin = height * 0.10;
    const digitHeight = height - margin * 2;
    const digitWidth = digitHeight * 0.58;
    const gap = digitHeight * 0.14;
    const colonGap = config.hasColon === false ? gap : digitHeight * 0.22;
    const totalWidth = digitWidth * 4 + gap * 3 + colonGap;
    const startX = (width - totalWidth) / 2;
    const y = margin;
    const lineWidth = Math.max(3, digitWidth * 0.16);

    const positions = [
      startX,
      startX + digitWidth + gap,
      startX + digitWidth * 2 + gap * 2 + colonGap,
      startX + digitWidth * 3 + gap * 3 + colonGap,
    ];

    for (let index = 0; index < 4; index += 1) {
      const shift = BigInt(index * 16);
      const slot = Number((render >> shift) & 0xFFFFn);
      const mask = slot & 0x7F;
      const colorCode = (slot >> 8) & 0xF;
      const color = COLORS[colorCode] || null;
      const segments = segmentGeometry(positions[index], y, digitWidth, digitHeight, lineWidth);
      strokeSegments(context, segments, mask, color, lineWidth);
    }

    if (config.hasColon !== false) {
      const colonX = startX + digitWidth * 2 + gap * 1.5 + colonGap / 2;
      const on = (dots & 1) !== 0;
      const colorCode = (dots >> 8) & 0xF;
      drawColon(context, colonX, y, digitHeight, on, COLORS[colorCode] || null);
    }
  }

  function refresh() {
    if (!sim) {
      return;
    }

    const exports = sim.exports;
    const render = exports.sim_render(handle);
    const mode = Number(exports.sim_mode(handle));
    const relayOn = Number(exports.sim_relay(handle)) !== 0;
    const dots = Number(exports.sim_dots(handle));
    const preset = Number(exports.sim_preset_seconds(handle));
    const remaining = Number(exports.sim_remaining_ms(handle));
    const clock = Number(exports.sim_clock_ms(handle));

    drawDisplay(render, dots);

    const modeLabel = config.modeLabels[String(mode)] || "MODE " + mode;
    setText(elements.mode, modeLabel);
    setText(elements.remaining, formatMilliseconds(remaining));
    setText(elements.relay, relayOn ? "ON" : "OFF");
    elements.relay.classList.toggle("is-on", relayOn);
    setText(elements.preset, formatSeconds(preset));
    setText(elements.clock, formatElapsed(clock));
    setText(elements.engine, "Blood Wasm");
    updateBitSummary();
  }

  function frame(now) {
    if (!sim) {
      return;
    }

    let delta = now - lastFrame;
    lastFrame = now;
    if (delta < 0) {
      delta = 0;
    }
    if (delta > 250) {
      delta = 250;
    }

    if (!paused) {
      const elapsed = Math.round(delta * speed);
      if (elapsed > 0) {
        sim.exports.sim_tick(handle, BigInt(elapsed));
      }
    }

    refresh();
    window.requestAnimationFrame(frame);
  }

  function resetSimulator() {
    if (!sim) {
      return;
    }
    selectedBits = readBits();
    sim.exports.sim_set_bits(handle, selectedBits);
    sim.exports.sim_reset(handle);
    setPaused(false);
    refresh();
  }

  function step(milliseconds) {
    if (!sim) {
      return;
    }
    setPaused(true);
    sim.exports.sim_tick(handle, BigInt(milliseconds));
    refresh();
  }

  function showError(message) {
    elements.error.hidden = false;
    elements.error.textContent = message;
    elements.badge.textContent = "Wasm error";
    setText(elements.engine, "Not loaded");
  }

  async function boot() {
    try {
      if (typeof WebAssembly === "undefined") {
        throw new Error("This browser does not support WebAssembly.");
      }

      const response = await fetch(config.wasmFile, { cache: "no-store" });
      if (!response.ok) {
        throw new Error("Cannot load " + config.wasmFile + ": HTTP " + response.status + ".");
      }

      const bytes = await response.arrayBuffer();
      const result = await WebAssembly.instantiate(bytes, {});
      const exports = result.instance.exports;

      if (typeof exports.__wasm_call_ctors === "function") {
        exports.__wasm_call_ctors();
      }

      const required = [
        "sim_new",
        "sim_free",
        "sim_reset",
        "sim_tick",
        "sim_button",
        "sim_set_bits",
        "sim_render",
        "sim_mode",
        "sim_relay",
        "sim_dots",
        "sim_preset_seconds",
        "sim_remaining_ms",
        "sim_clock_ms",
      ];
      for (const name of required) {
        if (typeof exports[name] !== "function") {
          throw new Error("Missing WebAssembly export: " + name + ".");
        }
      }

      handle = exports.sim_new();
      if (handle === 0n) {
        throw new Error("sim_new returned an empty handle.");
      }
      exports.sim_set_bits(handle, selectedBits);
      exports.sim_reset(handle);

      sim = { exports: exports };
      elements.badge.textContent = "Blood Wasm";
      setControlsDisabled(false);
      updateBitSummary();
      refresh();

      lastFrame = performance.now();
      window.requestAnimationFrame(frame);
    } catch (error) {
      showError(error instanceof Error ? error.message : String(error));
    }
  }

  buildButtons();
  buildBits();
  setPaused(false);
  selectedBits = readBits();
  updateBitSummary();
  setControlsDisabled(true);

  elements.speed.addEventListener("change", () => {
    speed = Number(elements.speed.value) || 1;
  });
  elements.pause.addEventListener("click", () => {
    setPaused(!paused);
  });
  elements.stepSecond.addEventListener("click", () => {
    step(1000);
  });
  elements.stepMinute.addEventListener("click", () => {
    step(60000);
  });
  elements.reset.addEventListener("click", () => {
    resetSimulator();
  });

  boot();
})();

# Blood WebAssembly and Native UI Simulator Architecture

This document explains the architecture of the four Blood simulators in this
repository. Each simulator has a WebAssembly (Wasm) browser page and a native
Blood UI executable. The document also explains how Blood browser applications
use a JavaScript host to draw on a web page.

The document describes Blood 0.0.25. Blood is pre-alpha, so the user interface
(UI) package can change in later releases.

## Terms

- API: application programming interface.
- CLI: command-line interface.
- CSS: Cascading Style Sheets.
- DOM: Document Object Model.
- FFI: foreign function interface.
- GPU: graphics processing unit.
- HTML: HyperText Markup Language.
- UI: user interface.
- Wasm: WebAssembly.
- WebGL2: Web Graphics Library version 2.

## Contents

1. Overview
2. Our WebAssembly simulator architecture
3. Display data
4. WebAssembly call flow
5. Responsibilities of the Blood module and the JavaScript host
6. Why the WebAssembly version is graphical
7. The general Blood browser UI
8. Native Blood UI and command-line mode
9. Four-corner pages
10. Related documents
Appendix A: Blood web UI and website demos
References

## 1. Overview

The four WebAssembly simulator pages use the same design:

- The Blood Wasm module contains the timer model.
- The Blood Wasm module contains the display decisions.
- A JavaScript host loads the module.
- The JavaScript host sends user input to the module.
- The JavaScript host reads display data from the module.
- The JavaScript host draws the display on an HTML canvas.

The WebAssembly module does not draw. The module does not access the page. It
exports functions, and the JavaScript host calls them.

The module has no imports. It does not call JavaScript. It does not read the
page, the network, or the file system. The host pulls the data from the module.

The displayed shape, color, glow, and position are decided by the JavaScript
host. The Blood module decides which segments are on and which color code is
active. This is the "display data" of our simulators.

The same package also builds a native Blood UI executable. The native UI uses
the same `State` and display data as the WebAssembly page. It draws the display
in Blood with `pkg/ui` and `ui.canvas`. It does not use JavaScript. Section 8
explains the native UI.

The WebAssembly interface is custom for this project. It is not a standard
Blood API. The native Blood UI uses the `pkg/ui` packages. Blood has a larger
browser UI package called `pkg/ui/web`. Appendix A explains that package and
the web demos on the Blood website.

## 2. Our WebAssembly simulator architecture

The same WebAssembly design applies to:

- `digit_ws2812`
- `ArdTimer`
- `SportTimer7Seg`
- `WoodBox_Timer_2x256_LED`

### 2.1 Block diagram

```text
+--------------------------------------+
| User                                 |
| mouse, touch, keyboard               |
+------------------+-------------------+
                   |
                   | input events
                   v
+--------------------------------------+
| HTML page (index.html)               |
|  DOM controls                        |
|  status tiles                        |
+------------------+-------------------+
                   |
                   | DOM events
                   v
+--------------------------------------+      sim_* calls      +--------------------------------------+
| JavaScript host                      | ---------------------> | Blood WebAssembly module             |
| simulator_blood.js                   |                        | simulator_blood.wasm                 |
|  event handlers                      | <--------------------- |  COMPUTATIONAL LOGIC                 |
|  requestAnimationFrame loop          |      return values     |  timer state, presets, relay         |
|  Render logic                        |                        |  segment masks and color codes       |
|   decode masks and colors            |                        +--------------------------------------+
|   draw Canvas 2D                     |
+------------------+-------------------+
                   |
                   | Canvas 2D calls
                   v
+--------------------------------------+
| HTML canvas                          |
| 7-segment pixels, glow, colon        |
+--------------------------------------+
```

The native Blood UI uses the same `State` and display data. It replaces the
JavaScript host with the Blood UI host. Section 8 shows the native path.

### 2.2 Blocks

| Block | Runs in | Responsibility |
| --- | --- | --- |
| User | Browser | Starts the timer, changes bits, changes the speed, pauses, and resets. |
| HTML page | Browser | Defines the controls, status tiles, and canvas element. |
| JavaScript host | Browser | Handles DOM events, schedules frames, calls Blood exports, updates status tiles, and draws the canvas. |
| Render logic | Browser, in the JavaScript host | Decodes display data, chooses segment geometry, and draws segments and the colon. |
| Blood Wasm module | WebAssembly | Runs the timer state machine, reads inputs, keeps presets and relay state, and produces display data. |
| HTML canvas | Browser | Stores and shows the seven-segment pixels. |

The JavaScript host and the render logic are the same file. The render logic is
the part of the host that decodes the display data and draws the segments.

The JavaScript host also updates the status tiles. It reads `sim_mode`,
`sim_relay`, `sim_preset_seconds`, `sim_remaining_ms`, and `sim_clock_ms` for
those tiles.

### 2.3 Written language and data flow

The states and the rules are in the Blood source. The browser code is in
JavaScript. The two parts exchange numbers through exported Wasm functions.

The JavaScript host does not contain the timer rules. It does not contain the
preset table. It does not contain the relay state machine. It does contain the
page-level simulation controls: time speed, pause, step, and reset.

The Blood module does not contain the page layout. It does not contain the
segment shape. It does not contain the glow. It does not contain the color
palette. It returns a segment mask and a color code. The JavaScript render
logic selects the palette and draws the shape.

## 3. Display data

The Blood module sends display data through direct return values. It does not
call a JavaScript callback. It does not use `postMessage`. The host calls the
export and reads the return value.

### 3.1 `sim_render`

The WebAssembly page and the native Blood UI use the same display data. The
WebAssembly host receives `sim_render` and `sim_dots`. The native Blood UI calls
`State.render` and `State.dots`.

`sim_render(handle) -> u64` returns four 16-bit digit slots. Slot 0 is the
leftmost digit. Slot 3 is the rightmost digit. Each slot has this layout:

| Bits | Content |
| --- | --- |
| 0 to 6 | Segment mask for segments A to G |
| 7 | Zero |
| 8 to 11 | Color code |
| 12 to 15 | Zero |

The segment mask uses one bit for each of the seven segments. A value of 1
means that the segment is on. A value of 0 means that the segment is off.

The color codes are:

| Code | Color |
| --- | --- |
| 0 | Off |
| 1 | White |
| 2 | Green |
| 3 | Red |
| 4 | Blue |
| 5 | Yellow |
| 6 | Grey |

The JavaScript host maps these codes to exact RGB colors. The native Blood UI
maps the same codes to `ui.Color` values. The Blood timer module does not
contain the RGB values.

For example, a slot with segment mask `0x5B` and color code `2` means "digit 2
in green." The slot value is `0x025B`. The host decodes the slot and draws the
segments of digit 2 with the green color.

JavaScript receives the `u64` return value as a `BigInt`. The host shifts and
masks the value with `BigInt` operations. It converts the small time values to
`Number` for the status tiles. The display interface does not copy a pixel
buffer from Wasm memory. It calls an export and reads the return value.

### 3.2 `sim_dots`

`sim_dots(handle) -> u32` returns the colon state and color. Bit 0 is 1 when
the colon is on. Bits 8 to 11 hold the color code.

### 3.3 This is not a raw pixel buffer

The display data is a compact draw description. It is not an RGBA framebuffer.
It is not a list of pixel positions. It is not HTML, CSS, or DOM data.

The JavaScript render logic converts the small segment description into
graphics. It uses the Canvas 2D API for this. It draws each digit as seven
rounded strokes. It draws the colon as two circles. It draws the unlit segments
in a dark color and the lit segments with a glow. It scales the drawing for the
device pixel ratio.

The native Blood UI uses the same data. It uses a `ui.canvas` painter to draw
the segments as strokes. The painter is in Blood. The native host draws the
strokes on the GPU.

A different design could let Blood write an RGBA framebuffer into Wasm linear
memory. The host could copy the pixels to a canvas. This would be a different
interface. The current design gives the host full control of the visual style.
The WebAssembly page uses JavaScript. The native Blood UI uses Blood and the
`pkg/ui` host.

### 3.4 Export summary

The native Blood UI does not use these exports. It calls `State.render` and
`State.dots` directly.

Except for `sim_new`, the functions use a `u64` state handle.

| Export | Use |
| --- | --- |
| `sim_new` | Create a state handle. |
| `sim_free` | Release a state handle. |
| `sim_reset` | Reset the timer model. |
| `sim_tick` | Advance the virtual clock by a number of milliseconds. |
| `sim_button` | Set a timer button input. |
| `sim_set_bits` | Set the jumper or option bits. |
| `sim_render` | Return the four 16-bit digit slots. |
| `sim_dots` | Return the colon state and color. |
| `sim_mode` | Return the mode code. |
| `sim_relay` | Return 1 when the relay is on. |
| `sim_preset_seconds` | Return the current preset in seconds. |
| `sim_remaining_ms` | Return the remaining countdown in milliseconds. |
| `sim_clock_ms` | Return the virtual clock in milliseconds. |

## 4. WebAssembly call flow

1. The browser sends a DOM event to the JavaScript host.
2. The host sends a button input with `sim_button`.
3. The host sends bit changes with `sim_set_bits`.
4. The host updates the virtual time with `sim_tick`.
5. The host updates the state with `sim_reset` when the user selects the reset control.
6. The JavaScript render logic calls `sim_render` and `sim_dots`.
7. The Blood module returns the display data.
8. The render logic decodes the masks and colors.
9. The render logic draws the segments and the colon.
10. The host updates the status tiles.
11. The host repeats the loop with `requestAnimationFrame`.

The JavaScript host controls the real-time speed. The Blood module uses virtual
milliseconds. The host multiplies the real elapsed time by the selected speed
and sends the result to `sim_tick`. The host limits a large time gap to prevent
a large jump after a hidden tab.

Pause, step, and speed are host controls. They do not change the Blood timer
rules. Pause stops the `sim_tick` calls. Step calls `sim_tick` with a fixed
number of milliseconds. Reset calls `sim_reset`.

The host creates one handle at page load. The current host keeps the handle for
the life of the page. `sim_free` is available for hosts that release the handle
before page teardown.

The native Blood UI does not use this call flow. It calls the `State` methods
from the UI `on` function and the `draw` function. The timer and display rules
are the same.

## 5. Responsibilities of the Blood module and the JavaScript host

| Task | Blood Wasm module | JavaScript host |
| --- | --- | --- |
| Timer state | Yes | No |
| Preset tables | Yes | No |
| Relay timing | Yes | No |
| Mode code | Yes | No |
| Segment masks | Yes | No |
| Logical color codes | Yes | No |
| DOM control events | No | Yes |
| Time speed | No | Yes |
| Pause and step | No | Yes |
| Segment shape | No | Yes |
| Glow and opacity | No | Yes |
| RGB palette | No | Yes |
| Canvas drawing | No | Yes |
| Status tile text | No | Yes |

The Blood module is the source of truth for the timer. If the host draws a
wrong shape, the timer still runs correctly. If the host stops calling
`sim_tick`, the virtual timer stops.

The table describes the WebAssembly page. The native Blood UI uses the same
Blood timer state. Its controls and canvas drawing are in Blood. The native
host supplies the window, input, and GPU surface. Section 8 explains this
path.

## 6. Why the WebAssembly version is graphical

The Wasm module does not have a graphical mode. The page around the module
provides the graphical mode.

WebAssembly cannot access the browser DOM or the canvas directly. A host must
make those calls. The WebAssembly host is JavaScript. The native Blood UI uses
a native host.

The Blood Wasm module is the computation part. The HTML page, CSS, JavaScript
host, and HTML canvas are the graphical package.

The same Blood state model runs in the native Blood UI executable. Section 8
explains the native host. The display host changes. The computation stays in
Blood.

## 7. The general Blood browser UI

Blood also has an official browser UI package. It uses the same split:

- Blood computes the UI and the application logic.
- The JavaScript host reads a UI description.
- The JavaScript host draws the UI and sends input back to Blood.

The official package is larger because Blood owns the full UI layout. Blood
emits a UI frame that contains shapes, text, images, controls, and accessibility
data. The JavaScript host draws that frame.

The official packages are:

- `pkg/ui` for desktop, iOS, and Wasm UI programs.
- `pkg/ui/web` for the browser host adapter and the frame protocol.

The official browser architecture is different from the small segment
WebAssembly interface in this repository. The native Blood UI in this
repository uses `pkg/ui`. The following comparison is for the WebAssembly pages.

### 7.1 Comparison with our WebAssembly interface

| Item | Our WebAssembly pages | Blood `pkg/ui/web` |
| --- | --- | --- |
| Draw data | Four 16-bit segment slots and one colon value | A UI frame with a header and 12 data planes |
| UI layout | HTML and CSS in the page | Blood `ui.View` builders |
| Control widgets | HTML controls | Blood UI scene and controls |
| Accessibility data | HTML labels and inputs | Accessibility nodes and names in the frame |
| Browser drawing | Custom JavaScript Canvas 2D code | Supplied `pkg/ui/web/js` host |
| Input path | Custom `sim_button` and `sim_set_bits` exports | `step_surface` and `edit_surface` exports |
| Best use | A small simulation with a fixed display | A full Blood UI that also runs on the desktop |

The WebAssembly interface is smaller. It keeps the Blood Wasm module focused on
the timer. The WebAssembly page does not use the UI scene. The native Blood UI
and the official design use `pkg/ui` and let Blood own the layout, focus, and
accessibility behavior.

## 8. Native Blood UI and command-line mode

Each native executable has two modes. The default mode opens a Blood native UI
window. The `--cli` mode runs the command-line simulator.

The native executable uses the same `State` type as the WebAssembly module. It
uses the same `render` and `dots` display data. It does not use JavaScript.

### 8.1 Native UI architecture

The native UI uses `pkg/ui` and `pkg/ui/app`. The UI code is in
`blood/ui_blood.blood` in each project. The native build includes these files:

| File | Use |
| --- | --- |
| `blood/simulator_blood.blood` | Timer model, WebAssembly exports, CLI mode, entry dispatch, and tests. |
| `blood/ui_blood.blood` | Native UI state, messages, drawing, and tests. |
| `blood/package.blood` | Package manifest. It lists the `ui` and `ui.app` dependencies. |
| `blood/package.lock` | Locked UI package versions. |

The native UI has these parts:

- `App` holds the timer `State`, the speed index, and the pause flag.
- `Msg` holds the hardware actions, the bit changes, the simulator controls, and the 50 ms tick.
- `shell` opens the window and registers the 50 ms timer.
- `draw` builds the `ui.View` and the 7-segment `ui.canvas` painter.
- `on` updates the timer state and the UI state.
- `run_gui` opens `ui.app.Runner` and runs `Runner.next`.

The timer state and the draw code are in Blood. The 7-segment painter emits
segment strokes. The `pkg/ui` native host draws those strokes on the GPU.

The native UI uses the `pkg/ui` native host. It does not use the `ui.web` browser
frame. The 12-plane frame in Appendix A is for browser applications.

```text
+--------------------------------------+
| Native Blood UI app                  |
|  App state, timer State, messages    |
|  draw, 7-segment ui.canvas           |
+------------------+-------------------+
                   |
                   | ui.View scene and strokes
                   v
+--------------------------------------+
| pkg/ui native host                   |
|  window, GPU, input, accessibility   |
+------------------+-------------------+
                   |
                   | GPU output
                   v
+--------------------------------------+
| Native window and GPU surface        |
+------------------+-------------------+
                   ^
                   | pointer, key, and window events
+------------------+-------------------+
| User                                 |
+--------------------------------------+
```

The native window sends pointer, key, and window events to the host. The host
converts those events into UI messages. The `on` function receives the
messages. The host also receives the `ui.View` scene and draws it.

The native UI does not use the export handles or the JavaScript host. It calls
the `State` methods directly.

The UI uses a 50 ms tick. It advances the virtual time by 50 ms for each tick
message, multiplied by the selected speed. The speed is 1x, 10x, or 60x. This
gives an approximate real-time rate. The Pause control stops the tick advance.
The Step controls pause the UI and advance by one step. The Reset control sets
the bit switches and resets the model.

### 8.2 Native UI entry point

The package entry is `<package>.main`. The entry function selects the mode:

```text
main:
    if args[0] == "--cli":
        cli_main()
    else:
        provide { ui.WindowHost } { run_gui() }
```

The `run_gui` function opens the native window. The `cli_main` function runs the
command-line simulator.

### 8.3 Command-line mode

The command-line mode uses the same `State` and the same timer rules. It does
not use a real-time clock. It reads one command per line. The `--cli` option is
the only startup option.

The build script runs `blood check`, `blood test`, the native UI build, and the
WebAssembly build. The native build links the `pkg/ui` platform libraries.

On macOS, `pkg/ui` needs Xcode Command Line Tools 16.3 or newer. On Linux, it
needs Clang 19 or newer, a Vulkan driver, `wgpu-native` v29, and the Wayland,
XCB, xkbcommon, FreeType, HarfBuzz, and Fontconfig development packages. The
Windows path is experimental.

The `--cli` mode does not create a window. The executable still links the UI
libraries. Use the command-line mode for scripted tests and for the existing
CLI behavior.

## 9. Four-corner pages

The wiki host also has two four-corner pages:

- `/simulators.html` loads the four JavaScript simulator pages in iframes.
- `/simulators_blood.html` loads the four Blood Wasm simulator pages in iframes.

These pages do not merge the simulator modules. Each iframe has its own page,
JavaScript host, Blood Wasm instance, canvas, and state. The four-corner page
only manages the iframe layout and the row split.

The four-corner pages load the WebAssembly pages. They do not load the native
Blood UI executables.

```text
simulators_blood.html
    |
    +-- iframe --> /sim/digit_ws2812_blood/index.html?embed=1
    |
    +-- iframe --> /sim/ArdTimer_blood/index.html?embed=1
    |
    +-- iframe --> /sim/SportTimer7Seg_blood/index.html?embed=1
    |
    +-- iframe --> /sim/WoodBox_Timer_2x256_LED_blood/index.html?embed=1
```

The `embed=1` option hides the large page header, the notes, and the footer.
It shows a compact project title, the 7-segment display, and the controls.

## 10. Related documents

- [README.md](README.md)
- [digit_ws2812/README_blood.md](digit_ws2812/README_blood.md)
- [ArdTimer/README_blood.md](ArdTimer/README_blood.md)
- [SportTimer7Seg/README_blood.md](SportTimer7Seg/README_blood.md)
- [WoodBox_Timer_2x256_LED/README_blood.md](WoodBox_Timer_2x256_LED/README_blood.md)

The per-project documents cover the build steps, the deployment steps, the
controls, the mode codes, and the model limits.

---

## Appendix A: Blood web UI and website demos

This appendix is informational. Our four WebAssembly simulators do not use the
Blood UI frame. They use the small segment interface that is described above.
The native Blood UI executables use the `pkg/ui` native host.

The Blood website has different browser demos. They show two host styles:

- The Beat demo uses the Blood UI package and the `ui.web` frame.
- The Airlock demo uses a custom Blood Wasm interface and a WebGL2 renderer.

Both demos use the same basic rule: Blood computes, and JavaScript draws.

### A.1 The Blood UI frame

A Blood UI program uses `pkg/ui`. The app has a state, messages, a `draw`
function, and an `on` function. The `draw` function builds the UI. The `on`
function changes the state when the user acts.

The native Blood UI in this repository is a `pkg/ui` app. It uses the native
host. The browser path in this appendix uses `ui.web.Surface`. The surface
steps the UI scene. It produces a frame. The frame has a header and 12 data
planes.

The header holds these items:

- Counts for each plane.
- Focus state.
- Selection state.
- Wakeup and scheduling state.
- Quit state.
- Other host flags.

A plane is one array of draw records. The 12 planes are:

| Plane | Content |
| --- | --- |
| Quads | Filled rectangles. |
| Triangles | Filled triangles. |
| Icons | Icon runs. |
| Text runs | Styled text runs. |
| Glyphs | Positioned glyphs. |
| Strokes | Line strokes. |
| Images | Image instances. |
| Clips | Clipping rectangles. |
| Text | UTF-8 text bytes. |
| Controls | Accessibility node records. |
| Names | Accessible names. |
| Surfaces | Nested surface placement records. |

The frame is a UI description. It is not a pixel buffer. The JavaScript host
still performs the canvas drawing.

The JavaScript host is in `pkg/ui/web/js`. It contains these parts:

- `window.js` loads the Wasm module and exposes the window API.
- `host.js` connects DOM events, focus, text input, and accessibility.
- `render.js` draws quads, glyphs, text, icons, images, and strokes.
- `abi.js` defines the wire layout.
- `editor.js` bridges DOM text input and editing.
- `trap.js` decodes Wasm traps.

The Blood module has no browser imports. The host calls the exported functions
and reads the frame from Wasm memory. The host does not contain the game rules
or the app state. Those items are in Blood.

### A.2 Block diagram of the Blood UI frame

```text
Blood WebAssembly module:
+----------------------------+   UI scene   +----------------------------+
| Blood app (pkg/ui)         | -----------> | ui.web.Surface             |
|  state, messages, draw, on |              |  frame header + 12 planes  |
|  game or application logic |              +--------------+-------------+
+-------------^--------------+                             |
              |                                            | read_surface_* (host pulls)
              |                                            v
              |                             +----------------------------+   Canvas 2D / DOM   +----------------------------+
              |                             | JavaScript host            | ------------------> | HTML canvas + browser DOM  |
              |                             | pkg/ui/web/js              | <------------------ | pointer, key, text, resize |
              |                             |  window.js, host.js,       |   browser events    +----------------------------+
              |                             |  render.js                 |
              |                             +--------------+-------------+
              |                                            |
              +----------- step_surface / edit_surface -----+
```

The arrows show the main flow:

- Blood builds the UI scene.
- `ui.web.Surface` turns the scene into the frame.
- The JavaScript host reads the frame with the exported read functions.
- The host draws the frame into the canvas and the DOM.
- The host receives browser events.
- The host sends events to Blood with `step_surface` and `edit_surface`.
- Blood updates the app state and builds the next frame.

The UI frame is not raw pixels. The host still does the final font rendering,
clipping, and canvas raster work.

The Blood code owns the app state and the UI structure. The JavaScript host owns
the browser API, the canvas renderer, the DOM accessibility controls, text input
bridging, and the animation schedule.

### A.3 Application logic and draw logic

A Blood UI app has two main Blood functions:

- `draw(state, view)` builds the UI for the current state.
- `on(state, message, commands)` changes the state for a user action.

The app can use `v.text`, `v.button`, `v.toggle`, `v.field`, `v.image`,
`v.canvas`, and `v.canvas_static`. The app can define multiple windows with
`ui.app.Runner`.

The JavaScript host does not know the app state machine. It calls the exported
`step_surface` function. Blood runs the app step. The host then reads the new
frame.

The host also forwards pointer, key, text, and resize events. For text edits, it
uses `edit_surface`. Blood applies the edit and returns the new focus and text
state.

### A.4 The Beat demo

The Blood website describes the Beat demo as a real `pkg/ui` app compiled to
WebAssembly. The demo draws three windows: browser, macOS, and Linux. It also
draws drums with `v.canvas_static`.

The site uses the `ui.web` host. Its page code reads the frame and draws quads,
labels, and strokes. It uses `requestAnimationFrame` for frame timing. It also
reads audio samples from the same Wasm instance. The Blood app synthesizes those
samples with `pkg/audio`.

This demo shows the standard Blood browser UI design:

- Blood holds the app logic.
- Blood holds the UI layout.
- Blood produces draw data.
- The JavaScript host renders the draw data.
- The JavaScript host returns input to Blood.

### A.5 The Airlock interactive demo

The Blood website also has the Airlock demo. It is a game-like interactive
machine with two doors and a fluid finale. It uses a custom Blood Wasm
interface, not the `pkg/ui/web` frame.

The Blood module exports functions such as:

- `airlock_check` for the interlock verifier.
- `airlock_particle_size` and `airlock_pour` for the fluid particles.
- `airlock_flow` and `airlock_splash` for particle motion.
- `airlock_seed`, `airlock_grains`, and `airlock_surface` for grain and surface
  data.

The JavaScript host allocates buffers in Wasm memory. It sends pointer and hold
data to the Blood simulation. It reads the particle and grain buffers. It uses
WebGL2 to draw each particle square. The Blood module does not contain WebGL
code. The JavaScript host does not contain the particle physics or the
interlock rules.

```text
+--------------------------------------+
| Blood WebAssembly module             |
|  interlock verifier                  |
|  particle and grain simulation       |
+------------------+-------------------+
                   |
                   | exported functions and simulation buffers
                   v
+--------------------------------------+
| JavaScript host and WebGL2 renderer  |
|  React page                          |
|  reads buffers and draws particles   |
+------------------+-------------------+
                   |
                   | WebGL2 calls
                   v
+--------------------------------------+
| HTML canvas + browser DOM            |
+------------------+-------------------+
                   |
                   | pointer, hold, release
                   +----> back to the JavaScript host and Blood
```

This demo follows the same split as our simulators. Blood computes the state and
the simulation values. JavaScript makes the browser calls and draws the result.
The difference is the interface. The Airlock demo uses a custom particle
interface. Our simulators use a custom segment interface.

### A.6 How to identify the host style

Read the browser page and its JavaScript imports.

- If the page imports files from `pkg/ui/web/js` or calls `step_surface`,
  `read_surface_*`, or `edit_surface`, it uses the Blood UI frame.
- If the page calls custom exports such as `airlock_*`, it uses a custom Blood
  Wasm interface.
- In both cases, the browser JavaScript performs the canvas or WebGL calls.
- The native Blood UI in this repository uses `pkg/ui` directly. It does not use
  a browser page or the `ui.web` frame.

A game can use the Blood UI frame when its interface is made from Blood UI
widgets and scene primitives. A game can use a custom interface when it needs a
custom renderer or simulation buffers.

### A.7 Summary

| Question | Answer |
| --- | --- |
| Does the WebAssembly module draw the canvas? | No. The JavaScript host does the browser drawing. |
| Does the native Blood UI draw its display? | Yes. Its `ui.canvas` painter in Blood draws the strokes. The native host draws them on the GPU. |
| Does our timer module produce pixels? | No. It produces segment masks and color codes. |
| Does our timer module send messages to JavaScript? | No. JavaScript calls the exports and reads the return values. |
| Is our WebAssembly interface the standard Blood UI? | No. It is a custom interface for these pages. |
| Does the native Blood UI use the standard `pkg/ui` app model? | Yes. |
| Can Blood own the full browser UI? | Yes. Use `pkg/ui` and `pkg/ui/web`. |
| Can Blood own the full native UI? | Yes. The native Blood UI executables do. |
| Does the website demo game use Blood computation? | Yes. Blood computes; JavaScript renders and sends input. |

## References

- [Blood website](https://blood-lang.org)
- [Blood UI package](https://github.com/anomalyco/blood/tree/v0.0.25/pkg/ui)
- [Blood web UI package](https://github.com/anomalyco/blood/tree/v0.0.25/pkg/ui/web)
- [Blood web UI README](https://github.com/anomalyco/blood/blob/v0.0.25/pkg/ui/web/README.md)
- [Blood website source README](https://github.com/anomalyco/blood/blob/v0.0.25/site/README.md)
- [Airlock demo source](https://github.com/anomalyco/blood/tree/v0.0.25/site/airlock)
- [Airlock page source](https://github.com/anomalyco/blood/blob/v0.0.25/site/Airlock.tsx)

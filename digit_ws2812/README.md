# digit_ws2812

WS2812B 7-segment countdown timer built around a single daisy-chained LED strip, with a touch sensor to start the timer and a relay output to sound a horn. This is the compact single-digit-chain variant of the SportTimer 7-segment display.

Latest hardware, with the four 10K pull-up resistors and jumper headers added on A4–A7 for the Timer MIN selection:

![digit_ws2812 hardware with A4-A7 jumper block](digit_ws2812.JPEG)

Original prototype before the MIN-selection jumpers were added:

![digit_ws2812 original prototype](digit-ws2812_org.JPEG)

## Hardware

The prototype shown above contains:

- ATmega328 (Arduino Nano) controller board
- WS2812B LED chain driving the 7-segment digits (data pin D7)
- LED touch module for starting the timer (signal pin D4)
- 5 V relay module (TONGILING JQC-3FF-S-Z) driving the horn speaker (control pin D9, active HIGH)
- Four 10K pull-up resistors to +5V and a 4-way jumper header block on A4–A7 for selecting the Timer MIN value
- 18650 battery pack with a battery level indicator module
- Enclosed in a clear plastic case mounted on a stand with the horn

### Pin map

| Arduino pin | Function |
| --- | --- |
| D4 | Touch sensor input (`BUTTON_PIN`) - starts the timer from `MIN:00` |
| D7 | WS2812B data (`LED_PIN`) |
| D9 | Relay output (`RELAY_PIN`) - drives the horn, active HIGH |
| A4 | Jumper input `JUMPER_A4`, MIN selector bit 3 (MSB), `INPUT_PULLUP`, external 10K pull-up to +5V |
| A5 | Jumper input `JUMPER_A5`, MIN selector bit 2, `INPUT_PULLUP`, external 10K pull-up to +5V |
| A6 | Jumper input `JUMPER_A6`, MIN selector bit 1, analog input only, external 10K pull-up to +5V |
| A7 | Jumper input `JUMPER_A7`, MIN selector bit 0 (LSB), analog input only, external 10K pull-up to +5V |

### MIN selection jumpers

The initial Timer MIN value is read once in `setup()` from four jumper inputs on A4–A7. Each pin has an external 10K pull-up resistor to +5V and a jumper header; inserting a jumper grounds the pin. Because a grounded pin reads LOW, **1 = jumper inserted** and **0 = jumper open**:

| A4 | A5 | A6 | A7 | Timer MIN value |
| --- | --- | --- | --- | --- |
| 0 | 0 | 0 | 0 | 1 |
| 0 | 0 | 0 | 1 | 2 |
| 0 | 0 | 1 | 0 | 4 |
| 0 | 0 | 1 | 1 | 5 |
| 0 | 1 | 0 | 0 | 7 |
| 0 | 1 | 0 | 1 | 10 |
| 0 | 1 | 1 | 0 | 15 |
| 0 | 1 | 1 | 1 | 20 |
| 1 | 0 | 0 | 0 | 25 |
| 1 | 0 | 0 | 1 | 30 |
| 1 | 0 | 1 | 0 | 35 |
| 1 | 0 | 1 | 1 | 40 |
| 1 | 1 | 0 | 0 | 45 |
| 1 | 1 | 0 | 1 | 50 |
| 1 | 1 | 1 | 0 | 55 |
| 1 | 1 | 1 | 1 | 60 |

A4/A5 are configured in `setup()` with `pinMode(..., INPUT_PULLUP)` and read with `digitalRead()`. On the ATmega328P, A6/A7 are analog-only inputs with no digital I/O or internal pull-up, so they rely on the external 10K pull-up and are read with `analogRead()` (open ≈ 1023, grounded ≈ 0; threshold 512).

### LED layout

The display uses **94 LEDs** (`NUM_LEDS`): four digits of 23 LEDs each, plus two LEDs for the colon dots between the second and third digit.

```
Digit 1: LED   0 .. 22
Digit 2: LED  23 .. 45
Dots:    LED  46, 47  (dot1, dot2)
Digit 3: LED  48 .. 70
Digit 4: LED  71 .. 93
```

The positions of the four digits within the chain are defined by `dig1pos` .. `dig4pos`.

Each digit is wired in a special 23-LED serpentine pattern, numbered inside the digit as:

```
          A
      10 11 12
   9            13
F  8            14  B
   7      G     15
   6  22 21 20  16
   5            17
E  4            18  C
   3            19
       2  1  0
          D
```

The `dg[11][23]` lookup table in `digit_ws2812.ino` maps digit values `0`..`9` to the LEDs that must be lit. Entry `dg[10]` is a special narrow `1` pattern (the right-hand vertical segments only, LED 13..19). `displayDigit()` uses entry `dg[10]` when the seconds ones digit (digit 1) or the minutes ones digit (digit 3) shows `1`, so that `1` is rendered as a slim bar.

## Behaviour

| State | Digits | Colon dots |
| --- | --- | --- |
| Waiting for start (`MIN:00`, e.g. `7:00` by default) | White, blinking (1 s ON / 0.5 s OFF) | Red, blinking at a 4x faster rate (250 ms ON / 125 ms OFF) |
| Counting down, minutes remaining | Green | Red, blinking (500 ms ON / 500 ms OFF) |
| Last minute (0:xx) | Red | Green, blinking (500 ms ON / 500 ms OFF) |
| Last 20 seconds | Seconds digits blink between red and white at reduced (~1/3) brightness, 1 s per phase | Green, blinking (500 ms ON / 500 ms OFF) |
| Timer reaches 0:00 | White `0:00` popup at reduced brightness for 5 seconds, then back to the waiting `MIN:00` display | White during popup, then waiting blink |

### Timer operation

- In `setup()`, `readJumpers()` reads A4–A7 and sets the timer MIN value (`MIN`) from the lookup table above.
- After power-up, and again after the end-of-timer popup expires, the timer waits for the user with **MIN:00** shown in white blinking (`waitingForStart`). The countdown does not run while waiting.
- The touch sensor starts (or restarts) the countdown from **MIN minutes**. Input is debounced with a 200 ms settling window and triggers on the rising edge. Pressing touch during the zero popup cancels the popup and starts a new countdown.
- One second elapses every `COUNT_PER_SECOND` (10) iterations of the main loop; the loop runs at 100 ms intervals (`LOOP_DELAY_MS`).
- When the timer reaches `0:00`, the relay is switched on for 1.5 s (`startBeep(1500)`). The relay drive is non-blocking: the relay is turned off from the main loop once the beep duration has elapsed, and repeated beep requests while a beep is active are ignored.
- All blinking (idle, dots, last-20-seconds) is `millis()`-based, so display animations stay smooth without blocking the loop.

## Configuration

Key constants at the top of `digit_ws2812.ino`:

| Constant | Default | Meaning |
| --- | --- | --- |
| `NUM_LEDS` | `94` | Total LEDs in the chain |
| `BRIGHTNESS` | `25` | FastLED master brightness |
| `LED_PIN` | `7` | WS2812B data pin |
| `BUTTON_PIN` | `4` | Touch sensor input pin |
| `RELAY_PIN` | `9` | Relay output pin |
| `JUMPER_A4` .. `JUMPER_A7` | `A4` .. `A7` | MIN selector jumper inputs, MSB (A4) to LSB (A7) |
| `MIN` | `7` (variable) | Timer MIN value; loaded from the A4–A7 jumpers in `setup()` (default 7 if unchanged) and shown in the waiting state as `MIN:00` |
| `LOOP_DELAY_MS` | `100` | Main loop period in ms |
| `DEBOUNCE_MS` | `200` | Touch debounce window in ms |
| `SEC_BLINK_ON_MS` / `SEC_BLINK_OFF_MS` | `1000` / `1000` | Last-20-seconds blink phase durations |
| `ZERO_POPUP_MS` | `5000` | Duration of the white `0:00` end-of-timer popup |
| `IDLE_BLINK_ON_MS` / `IDLE_BLINK_OFF_MS` | `1000` / `500` | Idle digit blink timing; idle dot blink is 1/4 of these |

## Building

1. Install the [FastLED](https://github.com/FastLED/FastLED) library in the Arduino IDE.
2. Open `digit_ws2812.ino`.
3. Select the Arduino Nano board and the matching processor/port, then compile and upload.

Define `DBG` before compiling to enable serial debug output at 115200 baud.

## Simulator and debugger

Two simulators are available:

- `simulator_tk.py` is a desktop simulator and debugger. It uses Python 3 and Tkinter.
- `simulator.html` is a browser simulator and debugger. It uses `simulator.css`, `simulator_core.js`, `simulator_ui.js`, and `firmware_viewer.html`.

Both simulators have a clickable `digit_ws2812.ino` link in the header. The link opens a colorized source view.

You do not need an Arduino board, the Arduino IDE, or the FastLED library.

![digit_ws2812 simulator at the zero popup with the relay on](simulator_preview.png)

The desktop simulator uses the behavioral model in `simulator_core.py`. At startup, the model reads the timing constants, pin numbers, digit positions, `MIN_TABLE`, and `dg` from `digit_ws2812.ino`. The browser simulator uses `simulator_core.js`. It reads the same values when the page is served over HTTP and the file is in the same directory. The browser reads the file when the page loads. A page reload reads the current file. If you open `simulator.html` directly, the simulator uses a built-in snapshot of the firmware constants.

The models do not execute the C++ code. If the firmware control flow changes, update `simulator_core.py` and `simulator_core.js` to match.

The models use virtual time. The time speed changes the rate of virtual time only. The countdown, touch debounce, blink timers, zero popup, and relay pulse use the same virtual clock. The models keep the 100 ms loop period. They do not model CPU execution time, FastLED output time, or electrical noise.

The LED display shows the raw CRGB values from the last `FastLED.show()` call. It does not apply the FastLED master brightness or the color correction. Always do the final check on the hardware with the Arduino IDE.

### Run the desktop simulator

Prerequisites: Python 3 with Tkinter.

1. Open a terminal in the repository root.
2. Run this command:
   ```powershell
   python digit_ws2812\simulator_tk.py
   ```
   The simulator window opens. The time speed is 10x. The timer waits for start and shows `MIN:00`.

Click `digit_ws2812.ino` in the subtitle to open the colorized source in a new window. If the file is not available, an Info window appears.

### Run the browser simulator

Prerequisites: a web browser.

1. Open `digit_ws2812/simulator.html` in the web browser.
   The simulator opens. The time speed is 10x. The timer waits for start and shows `MIN:00`.

The source link needs HTTP. If you open `simulator.html` directly, the link shows an Info window.

![Browser simulator at the zero popup with the relay on](simulator_browser_preview.png)

To read the firmware constants from `digit_ws2812.ino`, serve the directory over HTTP:

1. Open a terminal in the `digit_ws2812` directory.
2. Run this command:
   ```powershell
   python -m http.server 8000
   ```
3. Open `http://localhost:8000/simulator.html` in the web browser.
   The page shows `Firmware constants: loaded from digit_ws2812.ino`.
4. Click `digit_ws2812.ino` in the subtitle to open the colorized source in a new page.
   If the file is not available, the simulator shows an Info window.

### Deploy the browser simulator

Copy these files to one directory on the web server:

- `simulator.html`
- `simulator.css`
- `simulator_core.js`
- `simulator_ui.js`
- `firmware_viewer.html`

To let the page read the firmware constants, copy `digit_ws2812.ino` to the same directory. If the file is not available or cannot be read, the page uses the built-in snapshot.

The page does not execute the C++ control flow. If the firmware control flow changes, update `simulator_core.js` and `simulator_core.py`. The desktop simulator reads `digit_ws2812.ino` at startup.

If you do not deploy `digit_ws2812.ino`, update `DEFAULT_FIRMWARE_CONFIG` in `simulator_core.js` when the firmware constants change.

The web server serves `digit_ws2812.ino` as a static file. Do not deploy the file if the firmware source must not be public. The page still operates with the built-in snapshot.

### Simulator controls

| Control | Action |
| --- | --- |
| Time speed | Set the virtual time rate. The presets go from 0.25x to 10000x and include 50x. The desktop simulator accepts a typed rate. In the browser simulator, select `Custom…` to type another rate. The CPU limits the actual rate at high settings. The `CPU limit` text shows when this limit is active. |
| Pause / Run | Stop or continue virtual time. Press F5 for the same action. |
| Step loop | Pause and run one `loop()` call. One call advances virtual time by 100 ms. |
| Step 1 s | Pause and run ten `loop()` calls. |
| Pulse touch | Hold D4 at HIGH for the selected virtual time. The default pulse is 400 ms. Press F6 for the same action. |
| Hold D4 at HIGH | Keep D4 at HIGH. Clear the box to set D4 to LOW. |
| MIN jumpers A4 to A7 | Set the jumper bits. A checked box is an inserted jumper and a bit value of 1. The selected MIN value shows below the checkboxes. |
| Reset | Run `setup()` again. The simulator applies the selected jumper bits and pauses. |
| Clear log | Remove the current text from the event log. New events continue to appear. |
| digit_ws2812.ino link | Open a colorized view of the firmware source. The desktop simulator opens a new window. The browser simulator opens a new page when the directory is served over HTTP. If the file is not available, the simulator shows an Info window. |

The debounce time is 200 ms. A D4 pulse shorter than the debounce window does not start the timer. The event log shows a warning for this condition.

Click an LED in the display to show its chain index and raw CRGB value. The label below each digit shows its LED range. The **FIRMWARE VARIABLES** table shows the live model variables. The **EVENT LOG** shows state changes, accepted touch actions, countdown ticks, relay changes, and the zero popup.

### Run the model tests

Run this command from the repository root:

```powershell
python -m unittest discover -s digit_ws2812 -p "test_simulator*.py" -v
```

The expected result is `OK`.

## Change history

- **2025-Feb-01**: Initial soccer 7-minute countdown timer using WS2812B LEDs, touch reset and a relay-triggered horn.
- **2026-Oct-10**: Loop period reduced from 250 ms to 100 ms; last-second display and alarm behaviour fixed; non-blocking beep; seconds blink during the last 20 seconds.
- **2026-Dec-17**: Waiting-for-start display changed from `0:00` to `MIN:00` white blinking; touch starts the countdown and cancels the zero popup; the popup returns to the waiting `MIN:00` state; `MIN` changed from a compile-time constant to a variable loaded from A4–A7 jumpers at startup.
- **2026-Dec-17 (hardware)**: Added four 10K pull-up resistors to +5V and jumper headers on A4–A7 for MIN selection; tested and confirmed working, including the initial MIN value read at startup.
- **2026-Dec-19**: Fixed the first digit (10's MIN) display. When the remaining minutes are below 10, the first digit is now cleared and shows no digit. Previously, the old first digit stayed lit.
- **2026-Dec-19 (simulator)**: Added the Tk simulator, the behavioral model, the model tests, and the simulator preview.
- **2026-Dec-19 (minutes digit 1)**: Changed the minutes ones digit to show `1` with the narrow pattern (LED 13..19). Previously, only the seconds ones digit used the narrow pattern.
- **2026-Dec-20 (browser simulator)**: Added the browser simulator, the JavaScript model, and the browser user interface.
- **2026-Dec-20 (browser speed control)**: Changed the browser speed control to a visible preset selector. The presets include 50x. Added a custom speed field.
- **2026-Dec-20 (source viewer)**: Added a clickable `digit_ws2812.ino` link to the header. The browser simulator opens a colorized source page. The desktop simulator opens a colorized source window. Both show an Info window if the file is not available.

## Appendix: Implementation Note

This program is developed on Windows 10. Code modifications are made in VS Code with GitHub Copilot connected to DeepSeek V4.1 Flash, and the sketch is compiled and uploaded with Arduino IDE 2.

Why use Arduino IDE 2 for compiling and uploading? VS Code can invoke external tools to compile and upload, but it is easier with Arduino IDE 2. Besides, the serial debug mode is much easier with Arduino IDE 2.

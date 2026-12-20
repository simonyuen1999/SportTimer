# WoodBox_Timer_2x256_LED

CircuitPython countdown timer for a wooden box. The project uses a Raspberry Pi Pico board with CircuitPython 8.2.x. It controls two 256-LED panels, a 7-LED group, an SSD1306 organic light-emitting diode (OLED) display, three buttons, four option inputs, and a buzzer relay.

* Simulators: [simulator_tk.py](simulator_tk.py) and [simulator.html](simulator.html)

## Circuit implementation

![WoodBox timer circuit implementation in the wooden box](WoodBox_Timer.jpg)

The circuit implementation is shown in [WoodBox_Timer.jpg](./WoodBox_Timer.jpg).

## Hardware

The code uses these parts:

- Raspberry Pi Pico board
- Two 16x16 NeoPixel LED panels on one data line. The panels form one display with 512 LEDs.
- One NeoPixel group with 7 LEDs
- SSD1306 OLED display with 128 x 64 pixels. The Inter-Integrated Circuit (I2C) address is `0x3C`.
- Three buttons: White, Black, and Yellow. The time-up text on the OLED display uses these names.
- Four option inputs for countdown time selection
- Relay module for the buzzer
- 12 kΩ pull-down resistors on the four option inputs. Refer to the hardware notes.

### Pin map

| Pico pin | Physical pin | Function | Code name | Mode |
| --- | --- | --- | --- | --- |
| GP0 | 1 | Data line for the 512-LED display | `pixel_pin` | NeoPixel output |
| GP1 | 2 | SSD1306 reset | `reset_pin` | Digital input/output |
| GP2 | 4 | Data line for the 7-LED group | `led_pin` | NeoPixel output |
| GP4 | 6 | I2C0 serial data (SDA) for the SSD1306 | `sda` | I2C |
| GP5 | 7 | I2C0 serial clock (SCL) for the SSD1306 | `scl` | I2C |
| GP13 | 17 | White button. Load the selected countdown time. | `but7Min` | Input with pull-down |
| GP14 | 19 | Black button. Set the timer to zero. | `butStop` | Input with pull-down |
| GP15 | 20 | Yellow button. Add 1 minute to the timer. | `butAdd` | Input with pull-down |
| GP16 | 21 | Buzzer relay control | `relSound` | Output. Initial level is low. |
| GP18 | 24 | Option bit 3, value 8 | `opt3` | Input with pull-down |
| GP19 | 25 | Option bit 2, value 4 | `opt2` | Input with pull-down |
| GP21 | 27 | Option bit 1, value 2 | `opt1` | Input with pull-down |
| GP22 | 29 | Option bit 0, value 1 | `opt0` | Input with pull-down |

The code does not use GP20.

### Hardware notes

The source code records these hardware conditions:

- The source code comment records that when GP20 or GP21 is connected, both pins turn on. The code uses GP22 for option bit 0 and GP21 for option bit 1. The code does not use GP20.
- The source code comment records cross-talk on the four option inputs. Add one 12 kΩ pull-down resistor from each option input to ground (GND). The source code records that this change corrects the condition. This change is in hardware only. The code does not change.

All buttons and option inputs use an internal pull-down in the code. An input reads `True` when an external circuit holds the pin high.

## Option selection

The code reads the four option inputs one time at startup. Set the option inputs before you supply power to the Pico board. A change on an option input after startup does not take effect until the next startup.

The code calculates the option value as `opt0 + 2 * opt1 + 4 * opt2 + 8 * opt3`. A high input reads `True` and adds its value to `option`.

| `opt3` | `opt2` | `opt1` | `opt0` | `option` | `defaultTimer` value (min) | `defaultValue` value (s) |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 0 | 0 | 0 | 0 | 1 | 60 |
| 0 | 0 | 0 | 1 | 1 | 2 | 120 |
| 0 | 0 | 1 | 0 | 2 | 4 | 240 |
| 0 | 0 | 1 | 1 | 3 | 5 | 300 |
| 0 | 1 | 0 | 0 | 4 | 7 | 420 |
| 0 | 1 | 0 | 1 | 5 | 10 | 600 |
| 0 | 1 | 1 | 0 | 6 | 15 | 900 |
| 0 | 1 | 1 | 1 | 7 | 20 | 1200 |
| 1 | 0 | 0 | 0 | 8 | 25 | 1500 |
| 1 | 0 | 0 | 1 | 9 | 30 | 1800 |
| 1 | 0 | 1 | 0 | 10 | 35 | 2100 |
| 1 | 0 | 1 | 1 | 11 | 40 | 2400 |
| 1 | 1 | 0 | 0 | 12 | 45 | 2700 |
| 1 | 1 | 0 | 1 | 13 | 50 | 3000 |
| 1 | 1 | 1 | 0 | 14 | 55 | 3300 |
| 1 | 1 | 1 | 1 | 15 | 60 | 3600 |

`defaultTimer[option]` supplies the minute value for the time-up message. `defaultValue[option]` supplies the countdown time in seconds when the White button sets the timer.

## Program operation

The main loop runs continuously. The code reads the buttons, updates the LED display and the OLED display, then waits for 1 second. The code decreases `timer` by 1 at the end of each pass.

### Buttons and countdown

| Button | Code name | Pin | Action |
| --- | --- | --- | --- |
| White | `but7Min` | GP13 | Set `timer` to `defaultValue[option]` |
| Black | `butStop` | GP14 | Set `timer` to 0 |
| Yellow | `butAdd` | GP15 | Add 60 seconds to `timer` |

- `timer` starts at 0 after power-up.
- The code reads the buttons one time for each pass of the main loop.
- If more than one button is active in the same pass, the code applies the actions in this order: White, Black, Yellow.
- The Yellow button adds 60 seconds each time the code reads it as active.
- The Black button sets `timer` to 0. The Black button does not operate the buzzer.

### Buzzer relay

- The code sets `bSound` to `True` when the countdown decreases from 1 second to 0 seconds.
- On the next pass, the code sets `relSound` to `True` for 2 seconds. The relay operates the buzzer during this period.
- The code then sets `relSound` to `False` and `bSound` to `False`.
- The buzzer delay is a blocking delay. The code does not read the buttons during the 2-second relay pulse.
- The code does not operate the relay after power-up while `timer` is 0.

### 512-LED display

The code uses two 16x16 panels for the 512-LED display:

| Panel | LED index range | Code mapping |
| --- | --- | --- |
| Right panel | 0 to 255 | `dot()` |
| Left panel | 256 to 511 | `dotOn2Panel()` |

- `dot()` maps one 16x16 position to a panel. The function uses reverse row order from the input and a serpentine path for each row.
- `dotOn2Panel()` maps a 32x16 position to the right panel or the left panel. It calls `dot()` for the panel selection.
- `drawPos()` maps one 8x16 digit bitmap position to the 512-LED display. It adds the digit position offset.
- `draw0()` to `draw9()` contain the bitmap indexes for each digit.
- `drawDigit()` selects the bitmap function for a digit value.
- `displayClock()` draws these positions from left to right: minute tens, minute ones, second tens, and second ones. It skips the minute tens position when the value is 0.
- The code calculates `hour`, but the LED display does not show hours.
- `drawDigit()` accepts one digit from 0 to 9 for each position. If the Yellow button increases `timer` to 100 minutes or more, the minute tens position is blank.

The code clears both NeoPixel objects at the start of each pass. It then sets the digit color from the remaining time.

| Condition | Digit color | Blinking markers | 7-LED group |
| --- | --- | --- | --- |
| `timer` is 1 to 59 | Red, `(8, 0, 0)` | Green, `(8, 0, 0)` reversed | On |
| `timer` is 60 or more | Green, `(0, 8, 0)` | Red, `(0, 8, 0)` reversed | On |
| `timer` is 0 | Green, `(0, 8, 0)` | Red, `(0, 8, 0)` reversed | Off |

- `blinking()` toggles the blink state one time in each pass.
- The blinking markers are LED indexes 207, 208, 239, 240, 303, 304, 335, and 336. The code writes them with the red and green values exchanged.
- When `timer` is more than 0, the 7-LED group shows LEDs 0 to 5 in one blink state. It shows LED 6 in the other blink state.
- The code writes the 512-LED display with brightness 0.2 and the 7-LED group with brightness 0.5.
- At `timer` equal to 0, the LED display shows three zeros: `000`. The leading digit position is empty.
- The display shows minutes and seconds without a separator. The blinking markers supply the separator.
- `min` is `timer / 60` and `sec` is `timer % 60`. The seconds positions use two digits.
- `pixels.show()` and `LED7.show()` write the new pixel data to the LEDs. The code disables automatic writes on both NeoPixel objects.

### OLED display

The OLED display has two states:

| State | OLED text |
| --- | --- |
| `timer` is more than 0 | `Count down timer` and `<min> Min <sec> Sec` |
| `timer` is 0 | `Time up`, `Press button`, `White  = <N> min`, `Black  = Reset`, and `Yellow = add 1 min` |

- `<min>` is `int(timer / 60)`. `<sec>` is `timer % 60` with two digits.
- `<N>` is `defaultTimer[option]`. It shows the selected countdown time in minutes.
- While `timer` is 0, the code writes `Pin: <opt3> <opt2> <opt1> <opt0>` to the serial console one time for each pass. This line shows the option input values at startup.

## Configuration

These code values control the outputs:

| Item | Value | Code location |
| --- | --- | --- |
| 512-LED display data pin | GP0 | `pixel_pin` |
| 512-LED display length | 512 | `num_pixels` |
| 512-LED display brightness | 0.2 | `neopixel.NeoPixel` call for `pixels` |
| 7-LED group data pin | GP2 | `led_pin` |
| 7-LED group length | 7 | `num_led` |
| 7-LED group brightness | 0.5 | `neopixel.NeoPixel` call for `LED7` |
| NeoPixel color order | GRB | `ORDER` |
| OLED width and height | 128 x 64 | `SSD1306_I2C` call |
| OLED I2C address | `0x3C` | `addr` |
| OLED reset pin | GP1 | `reset_pin` |
| Digit red value | `(8, 0, 0)` | Main loop |
| Digit green value | `(0, 8, 0)` | Main loop |
| Relay on time | 2 s | `time.sleep(2)` in the time-up branch |
| Main loop period | 1 s | `time.sleep(1)` at the end of the main loop |

## Installation

Prerequisites:

- Raspberry Pi Pico board with CircuitPython 8.2.x installed
- Adafruit CircuitPython Library Bundle files for `neopixel` and `adafruit_ssd1306`, including the dependency files
- USB data cable

Procedure:

1. Connect the Pico board to the computer with the USB cable. The computer shows the `CIRCUITPY` drive.
2. Copy the CircuitPython library files for `neopixel` and `adafruit_ssd1306` and their dependency files to the `CIRCUITPY/lib` directory.
3. Copy `code.py` from this directory to the root of the `CIRCUITPY` drive. Replace the existing `code.py` file if it is present. The code starts when the copy completes.
4. Set the option inputs for the necessary countdown time. Supply power to the Pico board again. The option inputs are read one time at startup.

Expected result:

- The OLED display shows `Time up` and the button instructions.
- The LED display shows `000` in green.
- The blinking markers flash red.
- The 7-LED group is off.
- The buzzer relay is off.

## Simulator and debugger

Two simulators are available:

- `simulator_tk.py` is a desktop simulator and debugger. It uses Python 3 and Tkinter.
- `simulator.html` is a browser simulator and debugger. It uses `simulator.css`, `simulator_core.js`, `simulator_ui.js`, and `firmware_viewer.html`.

Both simulators read `code.py`. The desktop simulator reads the file at startup. The browser simulator reads the file when the page loads. A page reload reads the current file. The models do not execute the CircuitPython code. If the control flow changes, update `simulator_core.py` and `simulator_core.js` to match.

The models use virtual time. A normal loop is 1 s. The buzzer branch in `code.py` sleeps for 2 s and then for 1 s. The models split that blocking pass into three 1 s steps so the relay state stays visible. The time speed changes the rate of virtual time only. The models do not model CPU time, NeoPixel data time, OLED I2C time, relay mechanics, or electrical noise.

The 512-LED display has two 16 x 16 panels. The display card puts the two panels in the top row and the OLED and 7-LED circle in the row below. The 32 x 16 logical display uses the `dot()` and `dotOn2Panel()` mapping in `code.py`. The simulator shows LED 0-255 on the left half and LED 256-511 on the right half. The code comments call LED 0-255 the right panel and LED 256-511 the left panel. The digits use the `draw0()` to `draw9()` bitmaps. The blinking markers use the eight indexes in `blinking()`. The 7-LED group is a separate circle. The OLED is an SSD1306 128 x 64 display.

The raw NeoPixel digit color is `(8, 0, 0)` or `(0, 8, 0)`. The 512-LED display brightness is 0.2. The 7-LED brightness is 0.5. The simulators apply a preview gain of 80 to make the LEDs visible. The inspector shows the raw RGB value for the selected 512-LED or 7-LED. The OLED message uses a monospace approximation of the built-in SSD1306 font.

The models simulate the three buttons on GP13 to GP15, the four option inputs on GP18 to GP19 and GP21 to GP22, the 7-LED blink, the blinking markers, the digit color change at 60 s, the OLED message, the time-up message, the 2 s relay pulse, and the buzzer flag. The buttons have no debounce and are read one time for each loop. The option inputs are read one time at startup.

![WoodBox timer browser simulator during a countdown](simulator_browser_preview.png)

### Run the desktop simulator

Prerequisites: Python 3 with Tkinter.

1. Open a terminal in the repository root.
2. Run this command:
   ```powershell
   python WoodBox_Timer_2x256_LED\simulator_tk.py
   ```
   The simulator window opens. The time speed is 10x. The 512-LED display shows `000`, the OLED shows `Time up`, and the 7-LED circle is off.

Click `code.py` in the subtitle to open the colorized source in a new window. If the file is not available, an Info window appears.

### Run the browser simulator

Prerequisites: a web browser.

1. Open `WoodBox_Timer_2x256_LED/simulator.html` in the web browser.
   The simulator page opens. The time speed is 10x. The 512-LED display shows `000`, the OLED shows `Time up`, and the 7-LED circle is off.

The source link needs HTTP. If you open `simulator.html` directly, the link shows an Info window.

To read the constants, digit bitmaps, and blink markers from `code.py`, serve the directory over HTTP:

1. Open a terminal in the `WoodBox_Timer_2x256_LED` directory.
2. Run this command:
   ```powershell
   python -m http.server 8000
   ```
3. Open `http://localhost:8000/simulator.html` in the web browser.
   The page shows `Firmware constants and display tables: loaded from code.py`.
4. Click `code.py` in the subtitle to open the colorized source in a new page.
   If the file is not available, the simulator shows an Info window.

### Deploy the browser simulator

Copy these files to one directory on the web server:

- `simulator.html`
- `simulator.css`
- `simulator_core.js`
- `simulator_ui.js`
- `firmware_viewer.html`

To let the page read the firmware constants, copy `code.py` to the same directory. If the file is not available or cannot be read, the page uses the built-in snapshot.

The page does not execute the CircuitPython control flow. If the firmware control flow changes, update `simulator_core.js` and `simulator_core.py`. The desktop simulator reads `code.py` at startup.

If you do not deploy `code.py`, update `DEFAULT_FIRMWARE_CONFIG` in `simulator_core.js` when the code constants change.

The web server serves `code.py` as a static file. Do not deploy the file if the firmware source must not be public. The page still operates with the built-in snapshot.

### Simulator controls

| Control | Action |
| --- | --- |
| Time speed | Set the virtual time rate. The presets go from 0.25x to 10000x and include 50x. The desktop simulator accepts a typed rate. In the browser simulator, select `Custom…` to type another rate. The CPU limits the actual rate at high settings. The `CPU limit` text shows when this limit is active. |
| Pause / Run | Stop or continue virtual time. Press F5 for the same action. |
| Step loop | Pause and run one 1 s loop slice. A normal loop is one slice. The buzzer pass uses three slices. |
| Step 1 s | Pause and advance virtual time by 1 s. |
| Press time | Set the button press time. The default is 1000 ms, which is one loop. |
| White (Start) / Black (Reset) / Yellow (+1 min) | Hold the selected button at HIGH for the press time. White loads `defaultValue[option]`. Black sets the timer to zero. Yellow adds 60 s. Press F6 for White, F7 for Yellow, and F8 for Black. |
| Hold White / Black / Yellow | Keep the selected button at HIGH. Clear the box to release the button. |
| Option inputs | Set the option bit values. The code reads opt0 to opt3 at startup. A change needs Reset. The selected option shows below the boxes. |
| Reset | Run the startup code again. The simulator applies the selected option inputs and pauses. |
| Clear log | Remove the current text from the event log. New events continue to appear. |
| code.py link | Open a colorized view of the source. The desktop simulator opens a new window. The browser simulator opens a new page when the directory is served over HTTP. If the file is not available, the simulator shows an Info window. |

The event log shows startup, button actions, serial `Pin:` messages, and relay changes. The **FIRMWARE VARIABLES** table shows the live model variables. Click a 512-LED or a 7-LED to inspect its raw value. The inspector also shows the 512-LED chain index and the logical position.

The 512-LED display uses the code.py 32 x 16 logical order. The 7-LED circle uses the code.py LED7 array. The OLED shows the same two messages as the firmware. The 7-LED circle and the blinking markers alternate on consecutive loops. The 7-LED group is off when the timer is zero.

## Change history

- **2023-Oct-14**: Initial `code.py` program. Tested with CircuitPython 8.2.x.
- **2026-Sep-30**: Source code records the cross-talk condition on the four option inputs and the added 12 kΩ pull-down resistors to GND.

# WoodBox_Timer_2x256_LED

CircuitPython countdown timer for a wooden box. The project uses a Raspberry Pi Pico board with CircuitPython 8.2.x. It controls two 256-LED panels, a 7-LED group, an SSD1306 organic light-emitting diode (OLED) display, three buttons, four option inputs, and a buzzer relay.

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

## Change history

- **2023-Oct-14**: Initial `code.py` program. Tested with CircuitPython 8.2.x.
- **2026-Sep-30**: Source code records the cross-talk condition on the four option inputs and the added 12 kΩ pull-down resistors to GND.

# SportTimer7Seg

Arduino Pro Mini six-inch sport timer with a 282-LED WS2812B 7-segment display controlled with FastLED.

![SportTimer7Seg hardware](SportTimer7Seg.JPEG)

* Simulators: [simulator_tk.py](simulator_tk.py) and [simulator.html](simulator.html)

## 7-Segment Design

The following is the contents of `7Segment_Design.txt`.

```text
7 Segement digit layout:

Each segment has 10 LED.   Segment A is the first, and G is the last segment.

    B    
C       A
    G
D       F
    E


4 Digits layout:

Left                                  Right
10x Min   1 Min    2 dots    10x Sec  1 Sec

Total is 280 + 2 = 282 LED

In term of contiguous LED line up (index), these 2 dots are the last two LED.

---------------------------------------------

Timer max (maxMinutes) selection pins: MSB = D3, LSB = D6

D3 D4 D5 D6    Timer Max Minute
 0  0  0  0     1
 0  0  0  1     2
 0  0  1  0     4
 0  0  1  1     5
 0  1  0  0     7
 0  1  0  1     10
 0  1  1  0     15
 0  1  1  1     20
 1  0  0  0     25
 1  0  0  1     30
 1  0  1  0     35
 1  0  1  1     40
 1  1  0  0     45
 1  1  0  1     50
 1  1  1  0     55
 1  1  1  1     60

For each of D3..D6 are INPUT_PULLUP (added a 10k resistor to Vcc to ensure INPUT_PULLUP)
1. One side of a 2-pin header to the Arduino pin.
2. The other side to GND.
3. When the jumper is present (connecting pin -> GND),
   code reads LOW → interpreted as "1" after modifying readJumpers to invert logic.

Practical checklist to implement

1. For each input (D3,D4,D5,D6,D9,D10,D11,D12) place a 10 kΩ from pin to +5V on your PCB or breadboard.
    --> 10K from pin to +5V

2. Insert a 470 Ω series resistor between the MCU pin and the header/button (close to the MCU).  ** Non implement
3. Optionally add 10 nF from pin to GND at the MCU.  ** Non implement
4. Keep button wires short and use twisted pairs (signal + ground) if lengths are longer than ~10–20 cm.  ** Yes
5. Test with DEBUG serial logging on (you already added it) and exercise all buttons/jumpers while moving wires to verify stability.
6. If you still see noise, increase series resistor up to 1 kΩ or increase cap (0.01→0.1 µF) and retest.

Best Practice: ASCII schematic (single input)
+5V
|
10k
|
+---- MCU_PIN --- 470Ω --- HEADER ---+--- (jumper closed or push switch) --- GND
|
(open = no connection)
Optional cap from MCU_PIN to GND: MCU_PIN ---||--- GND (10 nF)

---------------------------
Color scheme:

1. Blue color digit when waiting for user to start
2. Green color digit during Timer count down
3. Red color digit (seconds) in the last minutes
4. When Timer expired, display 0:00 in white color for 3 seconds then back to waiting state.

Power consumsion since it has 282 LED:

1. In the waiting state, brightness = 5 which is good enough for user to see it in blue.
2. During count down, brightness = 15.  So far it is good for users to see the digits.

Sound (Horn):

Since it is bicycle beep (horn), it only horn once even the relay turn on for longer time.
So, as long as the relay turn on / off for more than half second, the horn will sound once.

---------------------------

The circuit:

1. Arduino Pro Mini
  1.1 Use two 18650 battery (3.7V) = 7.4 volt
  1.2 Use Step down the voltage to 5.0 volt
  1.3 The 5 volt is connected to Arduino Vin and ws2812b Vcc
  1.4 A 200 uF and 0.01 uf Caps are added to the 5 volt power line. 
2. Use (Lirary: FastLED) WS2812B control (282 LED)

Pin mapping:

3. D3..D6 : jumper binary input (MSB = D3, LSB = D6)
  3.1 Jumper insert means HIGH

4. D7     : WS2812B data (to 282 LED)
5. D8     : Relay output (active HIGH for horn 1.5 - 2s)

6. D9     : Button -1 min
7. D10    : Button +1 min
8. D11    : Button Start  (added in parallel: a bigger button for easy to start)
9. D12    : Button Reset

All D3 .. D6 and D9 .. D12 have a 10k resistor to PULL_UP to Vcc (+5v).

----------------------
```

## Fix: START button jump-to-end / immediate alarm

### Symptom

After pressing the START button (single or parallel button), the timer would sometimes jump to the end, display `0:00`, and trigger the relay alarm immediately.

### Root cause

In `loop()`, `now = millis()` was captured at the top of the loop. The START button handler then called `startTimer()`, which set `lastSecondTick = millis()` at a later point. The countdown then computed:

```cpp
unsigned long elapsedMs = now - lastSecondTick;
```

When `startTimer()` executed in a later millisecond than the top-of-loop `now`, `now - lastSecondTick` underflowed as an unsigned value to approximately 4.3 billion ms. The timer treated the entire countdown as elapsed, set `currentSeconds = 0`, stopped, and called `activeBeep()` to trigger the relay. It was intermittent because when both `millis()` calls occurred in the same millisecond the subtraction was `0` and the timer behaved normally.

### Fix

`loop()` now refreshes `now` after button handling and the blocking version display, and guards against a backward timestamp before computing elapsed time:

```cpp
now = millis();
if (now < lastSecondTick) lastSecondTick = now;

// Update countdown based on elapsed full seconds
if (running) {
  unsigned long elapsedMs = now - lastSecondTick;
  ...
}
```

This ensures a START press in the same loop iteration cannot make `now < lastSecondTick` and prevents the unsigned underflow that caused the immediate expiry and relay alarm.

## Simulator and debugger

Two simulators are available:

- `simulator_tk.py` is a desktop simulator and debugger. It uses Python 3 and Tkinter.
- `simulator.html` is a browser simulator and debugger. It uses `simulator.css`, `simulator_core.js`, `simulator_ui.js`, and `firmware_viewer.html`.

Both simulators read `SportTimer7Seg.ino` and `build_version.h`. The desktop simulator reads the files at startup. The browser simulator reads the files when the page loads. A page reload reads the current files. The models do not execute the C++ code. If the control flow changes, update `simulator_core.py` and `simulator_core.js` to match.

The models use virtual time. A normal loop is 10 ms. The version display is a blocking loop in the firmware. The models step the version display in 50 ms slices. The time speed changes the rate of virtual time only. The models do not model CPU time, FastLED output time, relay mechanics, or electrical noise.

The 7-segment display has 282 LEDs. Four digits use 70 LEDs each, and the two middle dots use the last two LEDs. Each digit has seven segments. Each segment has 10 LEDs. The display uses the firmware LED indexes. It shows the raw CRGB values from the last `FastLED.show()` call. It does not apply the FastLED master brightness. The inspector shows the current brightness. The current firmware values are idle brightness 20, run brightness 25, alarm duration 2000 ms, and expired display 5000 ms.

The models simulate the four buttons on D9 to D12, the four max-minute jumpers on D3 to D6, the 80 ms button debounce, the one-minute adjustments, START, RESET, the countdown, the last-minute display, the last 9 seconds, the relay alarm, the expired display, the jumper reload after the expired display, and the build-version display. A button press must stay at LOW for more than 80 ms to be accepted. The jumpers are read in `setup()` and after the expired display. The max-minute values follow the firmware table.

The build-version display starts when the firmware reports START and RESET together. The current loop code uses six version colors and changes the color every 1000 ms. The display stays for at least 10 s. It continues while START and RESET are held. The brightness ramps from one third of the run brightness to the run brightness. The middle dots are off. The build value comes from `build_version.h`. The display shows four hexadecimal digits, for example `0002`.

![SportTimer7Seg browser simulator during a countdown](simulator_browser_preview.png)

### Run the desktop simulator

Prerequisites: Python 3 with Tkinter.

1. Open a terminal in the repository root.
2. Run this command:
   ```powershell
   python SportTimer7Seg\simulator_tk.py
   ```
   The simulator window opens. The time speed is 10x. The timer waits at `MAX:00`. Each segment shows 10 LEDs.

Click `SportTimer7Seg.ino` in the subtitle to open the colorized source in a new window. If the file is not available, an Info window appears.

### Run the browser simulator

Prerequisites: a web browser.

1. Open `SportTimer7Seg/simulator.html` in the web browser.
   The simulator page opens. The time speed is 10x. The timer waits at `MAX:00`. Each segment shows 10 LEDs.

The source link needs HTTP. If you open `simulator.html` directly, the link shows an Info window.

To read the constants from `SportTimer7Seg.ino` and the build value from `build_version.h`, serve the directory over HTTP:

1. Open a terminal in the `SportTimer7Seg` directory.
2. Run this command:
   ```powershell
   python -m http.server 8000
   ```
3. Open `http://localhost:8000/simulator.html` in the web browser.
   The page shows `Firmware constants: loaded from SportTimer7Seg.ino and build_version.h`.
4. Click `SportTimer7Seg.ino` in the subtitle to open the colorized source in a new page.
   If the file is not available, the simulator shows an Info window.

### Deploy the browser simulator

Copy these files to one directory on the web server:

- `simulator.html`
- `simulator.css`
- `simulator_core.js`
- `simulator_ui.js`
- `firmware_viewer.html`

To let the page read the firmware constants, copy `SportTimer7Seg.ino` to the same directory. To let the page read the build value, copy `build_version.h` to the same directory. If a file is not available or cannot be read, the page uses the built-in snapshot.

The page does not execute the C++ control flow. If the firmware control flow changes, update `simulator_core.js` and `simulator_core.py`. The desktop simulator reads the files at startup.

If you do not deploy `SportTimer7Seg.ino`, update `DEFAULT_FIRMWARE_CONFIG` in `simulator_core.js` when the firmware constants change. If you do not deploy `build_version.h`, update the build value in `DEFAULT_FIRMWARE_CONFIG`.

The web server serves the source files as static files. Do not deploy the files if the firmware source must not be public. The page still operates with the built-in snapshot.

### Simulator controls

| Control | Action |
| --- | --- |
| Time speed | Set the virtual time rate. The presets go from 0.25x to 10000x and include 50x. The desktop simulator accepts a typed rate. In the browser simulator, select `Custom…` to type another rate. The CPU limits the actual rate at high settings. The `CPU limit` text shows when this limit is active. |
| Pause / Run | Stop or continue virtual time. Press F5 for the same action. |
| Step loop | Pause and run one loop. A normal loop advances virtual time by 10 ms. During the version display, one step advances 50 ms. |
| Step 1 s | Pause and advance virtual time by 1 s. |
| Press time | Set the button press time. The default is 200 ms. |
| &minus;1 min / +1 min | Hold the selected button at LOW for the press time. A press shorter than the 80 ms debounce is ignored. The event log shows a warning. |
| START / RESET | Hold the selected button at LOW for the press time. START restarts the countdown from maxMinutes. RESET stops the countdown and reloads the jumper default. |
| Version (START + RESET) | Hold START and RESET at LOW for the press time. The version display starts after both presses are accepted. Press F7 for the same action. |
| Hold &minus;1 min / +1 min / START / RESET | Keep the selected button at LOW. Clear the box to release the button. |
| Max-minute jumpers | Set the jumper bits. A checked box is an inserted jumper and a bit value of 1. The firmware reads the jumpers in `setup()` and after the expired display. The selected max shows below the boxes. |
| Reset | Run `setup()` again. The simulator applies the selected jumper bits and pauses. The first loop shows `MAX:00`. |
| Clear log | Remove the current text from the event log. New events continue to appear. |
| SportTimer7Seg.ino link | Open a colorized view of the firmware source. The desktop simulator opens a new window. The browser simulator opens a new page when the directory is served over HTTP. If the file is not available, the simulator shows an Info window. |

The event log shows state changes, button presses, countdown changes, relay changes, version colors, and simulation warnings. The **FIRMWARE VARIABLES** table shows the live model variables. Click an LED in the display to inspect its chain index, raw value, and staged value. The display uses the 282-LED layout: digit 3, digit 2, two dots, digit 1, and digit 0, from left to right.

The version display uses the current loop code. The current firmware has six version colors and a 1000 ms color period. `Build_README.md` has additional notes about the version display.

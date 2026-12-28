# SportTimer7Seg Blood simulator

This directory contains a Blood model of the `SportTimer7Seg` Arduino Pro Mini timer. The model uses a four-jumper maximum time and four buttons. It shows the expired display and pulses the relay for 2 s at zero.

The Blood package builds a native Blood UI executable and a WebAssembly browser simulator. The native executable also has a command-line mode.

## Files

| Path | Use |
| --- | --- |
| `blood/package.blood` | Blood package manifest with the UI and WebAssembly dependencies. |
| `blood/package.lock` | Locked Blood package versions. |
| `blood/simulator_blood.blood` | Blood timer model, shared entry point, WebAssembly exports, and tests. |
| `blood/ui_blood.blood` | Native Blood UI app, messages, drawing, and tests. |
| `blood/web/index.html` | Browser page. |
| `blood/web/simulator_blood.css` | Browser styles. |
| `blood/web/simulator_blood.js` | Browser host and 7-segment canvas renderer. |
| `build_blood.sh` | Build command for the native Blood UI executable and the WebAssembly module. |
| `deploy_blood.sh` | Deployment command for the WebAssembly simulator. |
| `README_blood.md` | This document. |

The build command writes these files:

- `blood/build/native/SportTimer7Seg_blood`
- `blood/build/web/simulator_blood.wasm`
- `blood/build/web/index.html`
- `blood/build/web/simulator_blood.css`
- `blood/build/web/simulator_blood.js`

## Requirements

- Blood 0.0.25 or a later release.
- The native UI packages `ui` and `ui.app`. The first build fetches them if the Blood store does not contain them.
- The native Blood UI platform libraries. On macOS, use Xcode Command Line Tools 16.3 or later. [BLOOD_WEBASM.md](../BLOOD_WEBASM.md) lists the Linux packages.
- A C compiler supported by Blood. This host uses Apple Clang.
- `wasm-ld`. The build command checks `BLOOD_WASM_LD`, `wasm-ld` in PATH, common LLVM paths, and the Rust sysroot.
- `ssh` and `rsync` for deployment.
- SSH access to the wiki host. The local SSH configuration uses the `wiki` alias.

## Build

1. Open a terminal in this directory.
2. Run this command:
   ```bash
   ./build_blood.sh
   ```
3. The command runs `blood check`, `blood test`, the native UI build, and the WebAssembly build.
4. If all checks pass, the command prints the output paths.

The command uses these environment variables when they are set:

- `BLOOD`: path to the Blood compiler.
- `BLOOD_WASM_LD`: path to the WebAssembly linker.

The build command runs these Blood commands in the `blood` directory:

```bash
mkdir -p build/native build/web
blood check
blood test
blood build --release -o build/native/SportTimer7Seg_blood
BLOOD_WASM_LD="<path-to-wasm-ld>" blood build --release --emit cdylib --target wasm32-unknown-unknown -o build/web/simulator_blood.wasm
```

The build command finds `wasm-ld` automatically. Set `BLOOD_WASM_LD` when the linker is in a different location.

To run the Blood tests directly:
```bash
cd blood
blood test
```

## Native Blood UI

Run the executable:
```bash
./blood/build/native/SportTimer7Seg_blood
```

The command opens a native Blood UI window. The window uses `pkg/ui`. It does not use a browser or JavaScript. The window shows the 7-segment display, the mode, the preset, the remaining time, and the relay state.

The UI uses a 50 ms real-time tick. The Time speed control selects 1x, 10x, or 60x. The Pause control stops the virtual time. The Step 1 s and Step 1 min controls pause the virtual time and advance it by one step.

The window has these controls:

| Control | Action |
| --- | --- |
| -1 min | Subtract one minute. |
| +1 min | Add one minute. |
| START | Start the countdown from the maximum minutes. |
| RESET | Stop the countdown and reload the jumper value. |
| D3 MSB, D4, D5, D6 LSB | Set the four jumper bits. Press Reset simulator to apply. |
| Time speed | Set the real-time speed of the 50 ms tick to 1x, 10x, or 60x. |
| Pause or Resume | Stop or continue the virtual time. |
| Step 1 s | Pause and advance by 1 s. |
| Step 1 min | Pause and advance by 1 min. |
| Reset simulator | Set the bit switches and reset the model. |

The default jumper value is 0. It selects 1 minute. The firmware reads the jumpers in setup() and after the expired display. Press Reset simulator to apply the jumper value.

START restarts the countdown from the maximum minutes. RESET stops the countdown and reloads the jumper value. Plus and minus change the timer while it runs.

The native UI uses the same `State` as the WebAssembly module. The Blood UI draw code uses `ui.canvas` to paint the 7-segment display. The WebAssembly page uses JavaScript to paint the same display data.

The window title is `SportTimer7Seg Blood native simulator`. Close the window to exit the UI.

### Command-line mode

Run:
```bash
./blood/build/native/SportTimer7Seg_blood --cli
```

The command-line mode reads one command per line. It does not use a real-time clock. The `tick` command advances the virtual clock. When the input is a terminal, the program shows a prompt.

| Command | Action |
| --- | --- |
| `minus` | Subtract one minute. |
| `plus` | Add one minute. |
| `start` | Start the countdown from the maximum minutes. |
| `stop` | Press the physical RESET button. The timer stops and reloads the jumper value. |
| `reset` | Reset the simulator and its virtual clock. |
| `tick <ms>` | Advance the virtual clock by the number of milliseconds. |
| `jumpers <bits>` | Set the four jumper bits. The reset command applies the value. |
| `status` | Show the current mode, time, relay, preset, and virtual clock. |
| `help` | List the commands. |
| `quit` or `exit` | Exit the simulator. |

Example:
```bash
printf 'plus\nstart\ntick 1000\nquit\n' | ./blood/build/native/SportTimer7Seg_blood --cli
```

The `status` output shows the mode, the displayed time, the relay state, the preset, the remaining time, and the virtual clock. The `help` command lists the commands. The `quit` command exits the simulator.

## WebAssembly simulator

The shared Blood simulator architecture is in [BLOOD_WEBASM.md](../BLOOD_WEBASM.md).

The WebAssembly module has no imports. It exports memory, the standard Blood helpers, and these application functions:

| Export | Use |
| --- | --- |
| `sim_new` | Create a state handle. |
| `sim_free` | Release a state handle. |
| `sim_reset` | Reset the timer model. |
| `sim_tick` | Advance the virtual clock by a number of milliseconds. |
| `sim_button` | Set a timer button input. The input IDs are listed below. |
| `sim_set_bits` | Set the jumper or option bits. |
| `sim_render` | Return four 16-bit digit slots. |
| `sim_mode` | Return the mode code. |
| `sim_relay` | Return 1 when the relay is on. |
| `sim_dots` | Return the colon state and color. |
| `sim_preset_seconds` | Return the current preset in seconds. |
| `sim_remaining_ms` | Return the remaining countdown in milliseconds. |
| `sim_clock_ms` | Return the virtual clock in milliseconds. |

Each 16-bit digit slot uses bits 0 to 6 for the A to G segments. Bits 8 to 11 hold the color code. The four digits are in slots 0 to 3. The page uses the color codes 1 white, 2 green, 3 red, 4 blue, 5 yellow, and 6 grey. The `sim_dots` value uses bit 0 for the on state and bits 8 to 11 for the color code.

The browser page in `blood/web` loads `simulator_blood.wasm` and uses these functions. The page draws a 7-segment display. It uses the segment masks and color codes from `sim_render`.

The page accepts `?embed=1`. This option hides the top hero, the notes, and the footer. The Blood 4-corner page at `/simulators_blood.html` uses this option.

### Browser controls

The web page shows four controls: `-1 min`, `+1 min`, `START`, and `RESET`. The button IDs are `0` for minus, `1` for plus, `2` for START, and `3` for RESET.

The web page shows four jumpers. The bit labels are D3 MSB, D4, D5, and D6 LSB. The default jumper value is 0. It selects 1 minute. The firmware reads the jumpers in setup() and after the expired display.

The page also has these simulator controls:

- `Time speed`: 1x, 2x, 5x, 10x, 60x, 600x, or 3600x.
- `Pause` and `Resume`: stop or continue the virtual time.
- `Step 1 s` and `Step 1 min`: pause the simulator and advance the virtual time by one step.
- `Reset simulator`: set the jumper or option bits and reset the model.

The mode codes for this simulator are:

| Code | Mode |
| --- | --- |
| 0 | WAITING |
| 1 | COUNTDOWN |
| 4 | EXPIRED |

## Deploy the WebAssembly simulator

1. Build the simulator:
   ```bash
   ./build_blood.sh
   ```
2. Run the deployment command:
   ```bash
   ./deploy_blood.sh
   ```
3. The command copies these files to `wiki:/var/www/html/sim/SportTimer7Seg_blood/`:
   - `index.html`
   - `simulator_blood.css`
   - `simulator_blood.js`
   - `simulator_blood.wasm`
4. Open this URL:
   <https://www.cmee4k.com/sim/SportTimer7Seg_blood/index.html>

The deployment command does not copy the native executable. Set `WIKI_HOST` or pass an SSH host as the first argument. Set `REMOTE_SIM_ROOT` to use a different remote simulator root.

## Model limits

- The Blood model uses one 7-segment canvas. It does not draw the 282 individual LEDs.
- The START + RESET version display is not included.
- The brightness envelope, the version colors, and the debug panels are not present.
- The model shows only the seconds while the countdown is in the final minute. It uses one digit for the final nine seconds, as the firmware does.
- The Blood simulator is a behavioral timer model. It does not run the firmware instruction by instruction.
- The JavaScript simulator is still available at `/sim/SportTimer7Seg/simulator.html`.

## Blood package check

Run these commands in the `blood` directory before a release:

```bash
blood check
blood test
blood lint
```

# Make7Segment

Generate an SVG preview and simple CNC G-code for a single 7-segment digit.

This repository contains two generator scripts:

- `Make7Segment.py` — canonical generator. Produces an SVG preview and a simple per-segment CNC G-code outline. Defaults are tuned to the user's preferred geometry.
- `Make7SegmentShapely.py` — same generator but performs a deterministic polygon union using Shapely (GEOS) to remove seams between chamfered segments. Note: Shapely is optional but recommended for seam-free results.

Quick example:

```bash
python3 Make7Segment.py --height 200 --width 120 --stroke 20 --radius 10
```

This creates `Make7Segment_H200_W120.svg` and `Make7Segment_H200_W120.gcode` in the current folder.

Common CLI options
- `--height` (H): overall digit height in mm (default: 200)
- `--width` (W): overall digit width in mm (default: 120)
- `--stroke` (t): segment stroke thickness in mm (default: 20)
- `--radius` (r): chamfer radius (bevel amount) in mm (default: 10)
- `--gap`: inter-segment gap (default: 0)
- `--overlap` (ov): horizontal overlap used historically to empirically close chamfer gaps (default: 4). Note: `Make7SegmentShapely.py` makes this unnecessary.
- `--hgap`: vertical gap measured from the middle of `G` controlling how top/bottom verticals terminate (default: 5)

Using Shapely (recommended for seam removal)
1. Install Shapely in your Python environment:

```bash
pip install shapely
```

2. Run the shapely variant:

```bash
python3 Make7SegmentShapely.py --height 200 --width 120 --stroke 20 --radius 10
```

The script attempts a geometry union (`unary_union`) of the segment polygons and then clips the unioned result to the original board bounding box to avoid tiny outward expansions. If you see a small change in overall width after union, try one of these approaches (the shapely script now applies clipping by default):

- Quick workaround: use `--width` to respecify the exact desired width (this rescales the whole digit and is a hack).
- Recommended: let `Make7SegmentShapely.py` run (with Shapely installed). If a very small expansion remains, the script can be patched to either snap coordinates within a small tolerance to the original bounds or automatically translate/scale the merged geometry back to exact W×H — contact me and I will add an automatic post-process.

Notes and tips
- The original `Make7Segment.py` uses chamfered (beveled) rectangular segments. Small visible seams where bevels meet are best resolved by boolean union rather than guessing numeric overlaps.
- `--overlap` was added historically to close visible diagonal gaps; when using the Shapely union script you can set `--overlap 0` (or omit it) because the union removes seams deterministically.
- Always inspect the generated SVG before running G-code on a machine.

Troubleshooting
- If `Make7SegmentShapely.py` prints "Shapely not available", install Shapely with `pip install shapely` and re-run the script.
- If unioned output is slightly wider: run the shapely script (it clips to board extents). If you still want an automated fix, open an issue or ask me to add an option that snaps/auto-fits merged geometry back to W×H when the deviation is below a small tolerance.

License & safety
- Generated G-code is simple perimeter outlines for visualization and basic CAM. Inspect and validate toolpaths, feeds, plunges, and safe heights before running on hardware.

If you'd like, I can add an automatic post-process to `Make7SegmentShapely.py` that snaps merged coordinates to the original extents when deviations are tiny — shall I implement that change?

## Timer simulator website

The repository contains four browser simulators:

| Project | Simulator | GitHub README |
| --- | --- | --- |
| `digit_ws2812` | [simulator.html](digit_ws2812/simulator.html) | [README.md](https://github.com/simonyuen1999/SportTimer/blob/main/digit_ws2812/README.md) |
| `ArdTimer` | [simulator.html](ArdTimer/simulator.html) | [README.md](https://github.com/simonyuen1999/SportTimer/blob/main/ArdTimer/README.md) |
| `SportTimer7Seg` | [simulator.html](SportTimer7Seg/simulator.html) | [README.md](https://github.com/simonyuen1999/SportTimer/blob/main/SportTimer7Seg/README.md) |
| `WoodBox_Timer_2x256_LED` | [simulator.html](WoodBox_Timer_2x256_LED/simulator.html) | [README.md](https://github.com/simonyuen1999/SportTimer/blob/main/WoodBox_Timer_2x256_LED/README.md) |

The wiki host publishes the simulators at:

- <https://www.cmee4k.com/simulator.html>

The landing page at `/var/www/html/simulator.html` links to each simulator page and each GitHub README.

The wiki host also publishes a 4-corner page at <https://www.cmee4k.com/simulators.html>:

- The page contains four iframes in a 2 by 2 grid.
- Each iframe loads one simulator page.
- The simulator files do not change.
- Each iframe has its own JavaScript state and timer loop.
- The four simulators run at the same time and do not control each other.
- The top pair of simulators starts at 40 percent of the available height.
- The page has a splitter bar between the top and bottom rows.
- Drag the splitter bar to change the row heights.
- The browser saves the row split.
- The Reset split button sets the default row split.
- The splitter bar also responds to the arrow keys, Home, and End.
- A window 720 pixels wide or narrower stacks the four simulators in one column.

### Deploy the simulators

Prerequisites:

- SSH access to the wiki host. The local SSH configuration uses the `wiki` alias.
- `rsync` on the local computer and on the wiki host.

Procedure:

1. Open a terminal in the repository root.
2. Run this command:
   ```bash
   ./deploy_simulators.sh
   ```
3. Open <https://www.cmee4k.com/simulator.html> in the web browser.
   The landing page shows the four simulators.
4. Open <https://www.cmee4k.com/simulators.html> in the web browser.
   The page shows the four simulators in a 2 by 2 grid.
5. Open <https://www.cmee4k.com/simulators_blood.html> in the web browser.
   The page shows the four Blood WebAssembly simulators in a 2 by 2 grid.

The script deploys these files:

- `/var/www/html/sim/<project>/simulator.html`
- `/var/www/html/sim/<project>/simulator.css`
- `/var/www/html/sim/<project>/simulator_core.js`
- `/var/www/html/sim/<project>/simulator_ui.js`
- `/var/www/html/sim/<project>/firmware_viewer.html`
- The firmware source files for the project
- `/var/www/html/simulator.html`
- `/var/www/html/simulators.html`
- `/var/www/html/simulators_blood.html`

The script does not deploy the Tk simulator files, README files, or preview images. Set `WIKI_HOST`, `REMOTE_SIM_ROOT`, `REMOTE_LANDING`, `REMOTE_QUAD_VIEW`, or `REMOTE_BLOOD_QUAD_VIEW` to use different paths. Example:

```bash
WIKI_HOST=wiki ./deploy_simulators.sh
```

## Blood simulators

Each simulator project contains a Blood-language timer model. Each model builds a native Blood UI executable and a WebAssembly browser simulator. The native executable also has a command-line mode.

| Project | Blood simulator | Blood documentation |
| --- | --- | --- |
| `digit_ws2812` | <https://www.cmee4k.com/sim/digit_ws2812_blood/index.html> | [README_blood.md](digit_ws2812/README_blood.md) |
| `ArdTimer` | <https://www.cmee4k.com/sim/ArdTimer_blood/index.html> | [README_blood.md](ArdTimer/README_blood.md) |
| `SportTimer7Seg` | <https://www.cmee4k.com/sim/SportTimer7Seg_blood/index.html> | [README_blood.md](SportTimer7Seg/README_blood.md) |
| `WoodBox_Timer_2x256_LED` | <https://www.cmee4k.com/sim/WoodBox_Timer_2x256_LED_blood/index.html> | [README_blood.md](WoodBox_Timer_2x256_LED/README_blood.md) |

The build and deployment commands are in each project directory. They are not global files.

- `build_blood.sh` builds the native Blood UI executable and the WebAssembly page.
- `deploy_blood.sh` copies the WebAssembly page to `/var/www/html/sim/<project>_blood/`.
- `README_blood.md` describes the controls, the build steps, the deployment steps, and the model limits.

Run the native executable without arguments to open the Blood UI window. Add `--cli` to run the command-line mode.

The shared simulator architecture is in [BLOOD_WEBASM.md](BLOOD_WEBASM.md).

The Blood simulators use one 7-segment display. The native Blood UI draws this display with `pkg/ui` and `ui.canvas`. The WebAssembly page draws it with JavaScript. The simulators do not reproduce the full LED pixel geometry or the debug panels of the JavaScript simulators.

The wiki host also publishes a Blood 4-corner page at <https://www.cmee4k.com/simulators_blood.html>. The page uses four iframes and the same resizable row splitter as `/var/www/html/simulators.html`.

The landing page at `/var/www/html/simulator.html` links to each Blood WebAssembly simulator. The deployment command does not copy the native Blood UI executable.

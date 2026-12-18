# AGENTS.md

## Purpose

This repository contains:

- Python tools that generate 7-segment SVG, WebP, and CNC G-code outputs.
- Arduino firmware for sport timers and WS2812B 7-segment displays.
- CircuitPython examples and hardware documentation.
- PCB, enclosure, and fabrication assets.

Use these instructions for all code, documentation, comments, prompts, commits, and generated text.

## ASD-STE100 Standard

Use Approved Simplified Technical English (ASD-STE100) in all project documentation and in text that you generate for users.

For this repository, apply the following rules:

1. Use short, simple sentences.
2. Use one action per sentence.
3. Use the approved action when one is available.
4. Use the same term for the same object, condition, or action.
5. Do not use idioms, slang, or unnecessary abbreviations.
6. Use the present tense where possible.
7. Use the imperative mood for procedures.
8. Use a noun for an object. Do not use an unclear pronoun.
9. Give a condition before the action.
10. Use bullets or numbered steps for procedures.
11. Use complete file names and command names.
12. Do not copy proprietary text from the ASD-STE100 specification.
13. If an authoritative ASD-STE100 term or rule is necessary, refer to the approved standard or to the applicable controlled dictionary.

### Writing rules

- Write `Use 5 V supply` instead of `Hook up to 5 volts`.
- Write `Press the START button` instead of `Hit start`.
- Write `The timer starts the countdown` instead of `The countdown commences`.
- Use `enable`, `disable`, `set`, `read`, `write`, `connect`, or `disconnect` only for their exact meanings.
- Use `may` for permission. Use `must` for a requirement.
- Use `shall` only when the applicable specification requires it.
- Define each abbreviation on first use.
- Use metric units and the SI abbreviations specified in project material.
- Use `G-code` for G-code content and `firmware` for Arduino or CircuitPython software.

### Terms

Use these terms consistently:

| Term | Use |
|---|---|
| 7-segment display | The complete display |
| digit | A character that is shown by a 7-segment display |
| segment | A controllable A-to-G section of a digit |
| LED | A single light-emitting diode |
| timer | The countdown controller |
| countdown | The period after the START action |
| G-code | The generated CNC toolpath |
| SVG | The generated vector preview |
| WebP | The optional generated raster preview |
| profile | An INI file that supplies generator defaults |

Do not use `fixture`, `component`, `module`, or `board` as interchangeable terms.

## Repository map

- `Make7Segment.py`: canonical 7-segment geometry and CNC output generator.
- `Make7Alter.py`: photo-matched 7-segment variant.
- `Make7Segment_README.MD`: complete generator documentation.
- `README.md`: repository-level overview.
- `*.cfg`: generator profiles.
- `SportTimer7Seg/`: Arduino Pro Mini sport timer firmware.
- `digit_ws2812/`: Arduino Nano or Arduino-compatible single-chain timer.
- `WoodBox_Timer_2x256_LED/`: Raspberry Pi Pico or CircuitPython 2-panel timer.
- `jclpcb/`: PCB generation and verification tools.

Keep root-level and subproject documentation synchronized.

## Change rules

- Make a surgical change. Do not change unrelated behavior.
- Preserve existing public CLI names, profile keys, firmware pin numbers, LED indexes, and output names.
- Read the relevant source and README before you edit a generator or a firmware subsystem.
- Add or update a test when behavior changes.
- Keep comments short and necessary.
- Do not remove safety checks or warnings.
- Do not silently change default geometry, feeds, depths, spindle values, or pin assignments.
- Ask for confirmation before a change that can make the equipment unsafe.

## Python tools

### Environment

- Use Python 3.
- Install dependencies with `pip install -r requirements.txt`.
- Use a virtual environment for local development.
- Pillow and Shapely are optional dependencies of the generator.

### Run examples

```powershell
python Make7Segment.py --profile thick_PVC.cfg --pocket-middle --rough-bit 3.175
python Make7Segment.py --height 120 --width 80 --outprefix N --show-board-dim
python Make7Alter.py --profile Alter_PVC.cfg
```

### Generator changes

- Preserve the output names: `<prefix>.svg`, `<prefix>.gcode`, optional `_rough.gcode`, `_finish.gcode`, `_points.svg`, and `<prefix>.webp`.
- Normalize profile keys that contain `-` or `_` to argparse destination names.
- Keep boolean profile values compatible with `configparser.getboolean()`.
- Preserve deterministic geometry and G-code order.
- Use Shapely when it is available.
- Preserve the non-Shapely fallback.
- Keep G-code comments limited unless `--debug-gcode` is active.
- Do not use an output filename as a source of machine coordinates.

### Validation

Before a final result:

1. Run the smallest command that exercises the change.
2. Check the generated SVG, WebP, and G-code files.
3. Check dimensions and output units.
4. Run the relevant profile with and without optional dependencies.
5. Check for new warnings or exceptions.

Do not use a broad test-suite requirement if one small command is sufficient.

## CNC safety

- Always inspect generated G-code before use on a machine.
- Validate the board dimensions, tool diameter, depth, pass depth, feed, and plunge.
- Verify the workholding and safe Z height.
- Do not assume that a simulation or preview validates the physical process.
- Do not increase cutting depth or feed values without approval.
- Do not make a code change that removes an operator pause.
- Keep the operator responsible for machine setup and final verification.

## Arduino and CircuitPython changes

- Use the existing pin definitions and LED index constants.
- Use `millis()` for non-blocking timing.
- Do not use blocking delays in timer loops unless the existing design requires it.
- Protect unsigned time differences from backward timestamp values.
- Preserve button debounce and relay cooldown behavior.
- Verify power, ground, pull-up, and pull-down assignments.
- Check the data direction and LED order before a color or index change.
- Use `DEBUG` gates for serial output in firmware.

## PCB and fabrication changes

- Treat board dimensions and units as physical constraints.
- Keep copper, solder mask, silkscreen, drill, and connector coordinates consistent.
- Update BOM and placement data when a part changes.
- Update the README and preview output when the board layout changes.
- Verify output files with the existing scripts in `jclpcb/`.
- Do not describe a generated board as manufactured or tested unless the evidence proves it.

## Documentation

Apply ASD-STE100 to README files and inline documentation.

- Start a procedure with a verb.
- Give the expected result after the step.
- List prerequisites before the procedure.
- Separate warning text from normal instructions.
- Use tables for stable mappings.
- Use code blocks for commands and source examples.
- Do not mix metric and imperial units in the same dimension.
- Use the current project state. Do not use future behavior as a completed result.
- Update directly related documentation with each behavior change.

## Verification

Use the existing tools and the smallest relevant command.

Examples:

```powershell
git --no-pager diff --check
git --no-pager diff --stat
python Make7Segment.py --profile thick_PVC.cfg --pocket-middle
python Make7Segment.py --profile thin_board.cfg --pocket-middle
```

For Arduino changes, use the build and upload process already used for the target board.
For PCB changes, run the relevant generator and verifier under `jclpcb/`.
Report the exact command and the result.

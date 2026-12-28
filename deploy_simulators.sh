#!/usr/bin/env bash
# Deploy the four browser simulators, their firmware source files, the
# simulator landing page, and the two 4-corner pages to the wiki host.
#
# Usage:
#   ./deploy_simulators.sh [ssh-host]
#
# Environment variables:
#   WIKI_HOST          SSH host alias. The default is "wiki".
#   REMOTE_SIM_ROOT    Remote simulator root. The default is /var/www/html/sim.
#   REMOTE_LANDING     Remote landing page. The default is
#                      /var/www/html/simulator.html.
#   REMOTE_QUAD_VIEW         Remote 4-corner page. The default is
#                            /var/www/html/simulators.html.
#   REMOTE_BLOOD_QUAD_VIEW   Remote Blood 4-corner page. The default is
#                            /var/www/html/simulators_blood.html.
#
# The script deploys the browser simulator files and the firmware files that
# the browser loads. It does not deploy the Tk simulator files, README files,
# or preview images.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOST="${1:-${WIKI_HOST:-wiki}}"
REMOTE_SIM_ROOT="${REMOTE_SIM_ROOT:-/var/www/html/sim}"
REMOTE_LANDING="${REMOTE_LANDING:-/var/www/html/simulator.html}"
REMOTE_QUAD_VIEW="${REMOTE_QUAD_VIEW:-/var/www/html/simulators.html}"
REMOTE_BLOOD_QUAD_VIEW="${REMOTE_BLOOD_QUAD_VIEW:-/var/www/html/simulators_blood.html}"

COMMON_FILES=(
  simulator.html
  simulator.css
  simulator_core.js
  simulator_ui.js
  firmware_viewer.html
)

PROJECTS=(
  digit_ws2812
  ArdTimer
  SportTimer7Seg
  WoodBox_Timer_2x256_LED
)

firmware_files_for() {
  case "$1" in
    digit_ws2812)
      printf '%s\n' digit_ws2812.ino
      ;;
    ArdTimer)
      printf '%s\n' ArdTimer.ino
      ;;
    SportTimer7Seg)
      printf '%s\n' SportTimer7Seg.ino build_version.h
      ;;
    WoodBox_Timer_2x256_LED)
      printf '%s\n' code.py
      ;;
    *)
      printf 'Unknown project: %s\n' "$1" >&2
      return 1
      ;;
  esac
}

if ! command -v ssh >/dev/null 2>&1; then
  printf 'Error: ssh is not available.\n' >&2
  exit 1
fi

if ! command -v rsync >/dev/null 2>&1; then
  printf 'Error: rsync is not available.\n' >&2
  exit 1
fi

if [[ ! -f "$SCRIPT_DIR/simulator.html" ]]; then
  printf 'Error: %s/simulator.html is not available.\n' "$SCRIPT_DIR" >&2
  exit 1
fi

if [[ ! -f "$SCRIPT_DIR/simulators.html" ]]; then
  printf 'Error: %s/simulators.html is not available.\n' "$SCRIPT_DIR" >&2
  exit 1
fi

if [[ ! -f "$SCRIPT_DIR/simulators_blood.html" ]]; then
  printf 'Error: %s/simulators_blood.html is not available.\n' "$SCRIPT_DIR" >&2
  exit 1
fi

printf 'Deploying to %s:%s\n' "$HOST" "$REMOTE_SIM_ROOT"

for project in "${PROJECTS[@]}"; do
  files=("${COMMON_FILES[@]}")
  while IFS= read -r firmware; do
    if [[ -n "$firmware" ]]; then
      files+=("$firmware")
    fi
  done < <(firmware_files_for "$project")

  local_paths=()
  for file in "${files[@]}"; do
    source_path="$SCRIPT_DIR/$project/$file"
    if [[ ! -f "$source_path" ]]; then
      printf 'Error: %s is not available.\n' "$source_path" >&2
      exit 1
    fi
    local_paths+=("$source_path")
  done

  printf '  %s (%s files)\n' "$project" "${#files[@]}"
  ssh "$HOST" "mkdir -p -- '$REMOTE_SIM_ROOT/$project'"
  rsync -az --no-owner --no-group \
    --chmod=Du=rwx,Dg=rx,Do=rx,Fu=rw,Fg=r,Fo=r \
    -- "${local_paths[@]}" "$HOST:$REMOTE_SIM_ROOT/$project/"
done

printf '  simulator.html (landing page)\n'
rsync -az --no-owner --no-group \
  --chmod=Du=rwx,Dg=rx,Do=rx,Fu=rw,Fg=r,Fo=r \
  -- "$SCRIPT_DIR/simulator.html" "$HOST:$REMOTE_LANDING"
ssh "$HOST" "chmod 644 -- '$REMOTE_LANDING'"

printf '  simulators.html (4-corner page)\n'
rsync -az --no-owner --no-group \
  --chmod=Du=rwx,Dg=rx,Do=rx,Fu=rw,Fg=r,Fo=r \
  -- "$SCRIPT_DIR/simulators.html" "$HOST:$REMOTE_QUAD_VIEW"
ssh "$HOST" "chmod 644 -- '$REMOTE_QUAD_VIEW'"

printf '  simulators_blood.html (Blood 4-corner page)\n'
rsync -az --no-owner --no-group \
  --chmod=Du=rwx,Dg=rx,Do=rx,Fu=rw,Fg=r,Fo=r \
  -- "$SCRIPT_DIR/simulators_blood.html" "$HOST:$REMOTE_BLOOD_QUAD_VIEW"
ssh "$HOST" "chmod 644 -- '$REMOTE_BLOOD_QUAD_VIEW'"

printf 'Deployment complete.\n'
printf 'Landing page: %s\n' "$REMOTE_LANDING"
printf '4-corner page: %s\n' "$REMOTE_QUAD_VIEW"
printf 'Blood 4-corner page: %s\n' "$REMOTE_BLOOD_QUAD_VIEW"

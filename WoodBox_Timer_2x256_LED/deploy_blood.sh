#!/usr/bin/env bash
# Deploy the Blood WebAssembly simulator for this project to the wiki host.
#
# Usage:
#   ./deploy_blood.sh [ssh-host]
#
# Environment variables:
#   WIKI_HOST        SSH host alias. The default is "wiki".
#   REMOTE_SIM_ROOT  Remote simulator root. The default is /var/www/html/sim.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_NAME="$(basename "$SCRIPT_DIR")"
SOURCE_DIR="$SCRIPT_DIR/blood/build/web"
HOST="${1:-${WIKI_HOST:-wiki}}"
REMOTE_SIM_ROOT="${REMOTE_SIM_ROOT:-/var/www/html/sim}"
REMOTE_DIR="$REMOTE_SIM_ROOT/${PROJECT_NAME}_blood"

if [[ ! -f "$SOURCE_DIR/simulator_blood.wasm" ]]; then
  printf 'Error: %s is not available.\n' "$SOURCE_DIR/simulator_blood.wasm" >&2
  printf 'Run ./build_blood.sh before the deployment.\n' >&2
  exit 1
fi

for file in index.html simulator_blood.css simulator_blood.js; do
  if [[ ! -f "$SOURCE_DIR/$file" ]]; then
    printf 'Error: %s is not available.\n' "$SOURCE_DIR/$file" >&2
    printf 'Run ./build_blood.sh before the deployment.\n' >&2
    exit 1
  fi
done

if ! command -v ssh >/dev/null 2>&1; then
  printf 'Error: ssh is not available.\n' >&2
  exit 1
fi

if ! command -v rsync >/dev/null 2>&1; then
  printf 'Error: rsync is not available.\n' >&2
  exit 1
fi

printf 'Deploying %s to %s:%s\n' "$PROJECT_NAME" "$HOST" "$REMOTE_DIR"

ssh "$HOST" "mkdir -p -- '$REMOTE_DIR'"
rsync -az --no-owner --no-group \
  --chmod=Du=rwx,Dg=rx,Do=rx,Fu=rw,Fg=r,Fo=r \
  -- "$SOURCE_DIR/" "$HOST:$REMOTE_DIR/"
ssh "$HOST" "chmod 755 -- '$REMOTE_DIR'
  chmod 644 -- '$REMOTE_DIR/index.html' '$REMOTE_DIR/simulator_blood.css' '$REMOTE_DIR/simulator_blood.js' '$REMOTE_DIR/simulator_blood.wasm'"

printf 'Deployment complete.\n'
printf 'URL: https://www.cmee4k.com/sim/%s_blood/index.html\n' "$PROJECT_NAME"

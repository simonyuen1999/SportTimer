#!/usr/bin/env bash
# Build the Blood native simulator and its WebAssembly module for this project.
#
# The native executable opens the Blood native UI. Use --cli for the
# command-line interface.
#
# Usage:
#   ./build_blood.sh
#
# Environment variables:
#   BLOOD          Path to the Blood compiler. The default is the blood
#                  command in PATH, then $HOME/.blood/bin/blood.
#   BLOOD_WASM_LD  Path to wasm-ld. The default is wasm-ld in PATH, then
#                  common LLVM paths, then the linker in the Rust sysroot.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_NAME="$(basename "$SCRIPT_DIR")"
PACKAGE_DIR="$SCRIPT_DIR/blood"
BUILD_DIR="$PACKAGE_DIR/build"

if [[ -n "${BLOOD:-}" ]]; then
  BLOOD_BIN="$BLOOD"
elif command -v blood >/dev/null 2>&1; then
  BLOOD_BIN="$(command -v blood)"
elif [[ -x "$HOME/.blood/bin/blood" ]]; then
  BLOOD_BIN="$HOME/.blood/bin/blood"
else
  printf 'Error: the blood compiler is not available.\n' >&2
  printf 'Install Blood, or set BLOOD to the compiler path.\n' >&2
  exit 1
fi

if [[ ! -x "$BLOOD_BIN" ]]; then
  printf 'Error: %s is not executable.\n' "$BLOOD_BIN" >&2
  exit 1
fi

if [[ ! -d "$PACKAGE_DIR" ]]; then
  printf 'Error: %s is not available.\n' "$PACKAGE_DIR" >&2
  exit 1
fi

WASM_LD="${BLOOD_WASM_LD:-}"
if [[ -z "$WASM_LD" ]]; then
  if command -v wasm-ld >/dev/null 2>&1; then
    WASM_LD="$(command -v wasm-ld)"
  fi
fi
if [[ -z "$WASM_LD" ]]; then
  for candidate in /opt/homebrew/opt/llvm/bin/wasm-ld /usr/local/opt/llvm/bin/wasm-ld; do
    if [[ -x "$candidate" ]]; then
      WASM_LD="$candidate"
      break
    fi
  done
fi
if [[ -z "$WASM_LD" ]] && command -v rustc >/dev/null 2>&1; then
  host="$(rustc -vV | awk '/^host:/ {print $2}')"
  sysroot="$(rustc --print sysroot)"
  candidate="$sysroot/lib/rustlib/$host/bin/gcc-ld/wasm-ld"
  if [[ -x "$candidate" ]]; then
    WASM_LD="$candidate"
  fi
fi

if [[ -z "$WASM_LD" || ! -x "$WASM_LD" ]]; then
  printf 'Error: wasm-ld is not available.\n' >&2
  printf 'Install LLVM lld, or set BLOOD_WASM_LD to the wasm-ld path.\n' >&2
  exit 1
fi

export BLOOD_WASM_LD="$WASM_LD"

printf 'Project: %s\n' "$PROJECT_NAME"
printf 'Blood:   %s\n' "$BLOOD_BIN"
printf 'wasm-ld: %s\n' "$BLOOD_WASM_LD"

mkdir -p "$BUILD_DIR/native" "$BUILD_DIR/web"

(
  cd "$PACKAGE_DIR"
  "$BLOOD_BIN" check
  "$BLOOD_BIN" test
  "$BLOOD_BIN" build --release -o "$BUILD_DIR/native/${PROJECT_NAME}_blood"
  "$BLOOD_BIN" build --release --emit cdylib --target wasm32-unknown-unknown \
    -o "$BUILD_DIR/web/simulator_blood.wasm"
)

cp "$PACKAGE_DIR/web/index.html" "$BUILD_DIR/web/index.html"
cp "$PACKAGE_DIR/web/simulator_blood.css" "$BUILD_DIR/web/simulator_blood.css"
cp "$PACKAGE_DIR/web/simulator_blood.js" "$BUILD_DIR/web/simulator_blood.js"
chmod 644 "$BUILD_DIR/web/index.html" \
  "$BUILD_DIR/web/simulator_blood.css" \
  "$BUILD_DIR/web/simulator_blood.js" \
  "$BUILD_DIR/web/simulator_blood.wasm"

printf 'Native: %s (Blood UI; use --cli for the terminal)\n' "$BUILD_DIR/native/${PROJECT_NAME}_blood"
printf 'Web:    %s\n' "$BUILD_DIR/web"
printf 'Wasm:   %s\n' "$BUILD_DIR/web/simulator_blood.wasm"

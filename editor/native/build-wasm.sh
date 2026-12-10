#!/usr/bin/env sh
set -eu
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
OUT="$ROOT/native/plume_material_core.wasm"
clang++ --target=wasm32-unknown-unknown -std=c++17 -O2 -fno-exceptions -fno-rtti -nostdlib \
  "$ROOT/native/material_core.cpp" -Wl,--no-entry -Wl,--export=pc_material_buffer \
  -Wl,--export=pc_material_normalize -Wl,--export=pc_material_version \
  -Wl,--export=pc_material_fresnel -Wl,--export=pc_material_glow_radius \
  -Wl,--export=pc_material_refraction_offset \
  -Wl,--export-memory -Wl,--initial-memory=131072 -Wl,--max-memory=131072 \
  -o "$OUT"
printf 'Built %s (%s bytes)\n' "$OUT" "$(wc -c < "$OUT")"

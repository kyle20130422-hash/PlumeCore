$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$output = Join-Path $root 'native/plume_material_core.wasm'
$clang = Get-Command 'clang++.exe' -ErrorAction SilentlyContinue
if (-not $clang) { $clang = Get-Command 'clang++' -ErrorAction SilentlyContinue }
if (-not $clang) { throw '找不到 clang++。請安裝支援 wasm32-unknown-unknown target 的 LLVM/Clang。' }

$clangArgs = @(
  '--target=wasm32-unknown-unknown', '-std=c++17', '-O2', '-fno-exceptions', '-fno-rtti', '-nostdlib',
  (Join-Path $root 'native/material_core.cpp'),
  '-Wl,--no-entry', '-Wl,--export=pc_material_buffer', '-Wl,--export=pc_material_normalize',
  '-Wl,--export=pc_material_version', '-Wl,--export=pc_material_fresnel',
  '-Wl,--export=pc_material_glow_radius', '-Wl,--export=pc_material_refraction_offset',
  '-Wl,--export-memory', '-Wl,--initial-memory=131072', '-Wl,--max-memory=131072',
  '-o', $output
)
& $clang.Source @clangArgs
if ($LASTEXITCODE -ne 0) { throw "WASM 編譯失敗，clang++ exit code：$LASTEXITCODE" }
Write-Host "Built $output ($((Get-Item $output).Length) bytes)"

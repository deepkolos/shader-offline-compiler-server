# Vendor tools

Vendor binaries are **not committed to this repository**. Install them into the user cache directory,
or point the service at an existing installation with the environment variables below.

| Tool | Official source | Default path | Override |
| ---- | --------------- | ------------ | -------- |
| Arm Mali Offline Compiler | Arm Performance Studio Artifactory (downloaded by `scripts/install-vendor-tools.py`) | `$VENDOR_TOOLS_DIR/mali/mali_offline_compiler/malioc` | `MALIOC_PATH` |
| Qualcomm Adreno Offline Compiler | [Qualcomm Software Center item](https://softwarecenter.qualcomm.com/catalog/item/Adreno_GPU_Offline_Compiler) (manual download) | `$VENDOR_TOOLS_DIR/adreno/aoc.exe` | `AOC_PATH` |
| AMD Radeon GPU Analyzer | GPUOpen GitHub release 2.15 (downloaded by `scripts/install-vendor-tools.py`) | `$VENDOR_TOOLS_DIR/rga-2.15.0.30/rga` or `rga-windows/rga.exe` | `RGA_PATH` |

The default `VENDOR_TOOLS_DIR` is `~/Library/Caches/shader-offline-compiler-server/vendor-tools` on
macOS and `~/.cache/shader-offline-compiler-server/vendor-tools` on Linux.

## Install

```sh
# Arm Performance Studio: downloads the official archive and verifies SHA-256.
# Add --accept-license for non-interactive use.
python3 scripts/install-vendor-tools.py --vendor mali

# AMD RGA 2.15: downloads the official GPUOpen release and verifies SHA-256.
python3 scripts/install-vendor-tools.py --vendor amd
```

Mali extraction keeps Arm's `license_terms` directory next to `mali_offline_compiler`. The installer
supports Linux x86-64 (2026.7) and macOS arm64 (2026.7) / macOS x86-64 (2025.2).

Qualcomm AOC is not downloaded automatically because Qualcomm distributes it through the Qualcomm
Software Center behind a Qualcomm ID and license acceptance. Sign in at
<https://softwarecenter.qualcomm.com/>, open the
[Adreno GPU Offline Compiler item](https://softwarecenter.qualcomm.com/catalog/item/Adreno_GPU_Offline_Compiler),
accept the Qualcomm license, then place `aoc.exe` (and any sibling runtime DLLs) at the default path or
set `AOC_PATH` to the executable. Install Wine first on macOS/Linux. Each vendor tool remains subject to
its own license.

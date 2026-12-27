<p align="center">
  <img src="docs/assets/hero-banner.png" alt="Shader Offline Compiler Server — Mobile-first GLSL offline shader analysis for Arm Mali, Qualcomm Adreno, and AMD Radeon" width="100%">
</p>

<h1 align="center">Shader Offline Compiler Server</h1>

<p align="center">
  <strong>Deno 2 mobile-first GLSL offline shader analysis server</strong><br>
  Zero-CDN Web Workbench · Versioned REST API · OpenAPI 3.0 · Strict Security Boundaries
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <a href="#quick-start-macos">Quick Start</a> ·
  <a href="#video-walkthrough">Video Walkthrough</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#vendor-tool-installation">Vendor Tools</a> ·
  <a href="#x86_64-linux-docker">Docker</a> ·
  <a href="#api-reference">API Reference</a>
</p>

---

**Shader Offline Compiler Server** compiles paired Vertex + Fragment GLSL shaders offline across
**Arm Mali**, **Qualcomm Adreno**, and **AMD Radeon** GPU toolchains and returns structured
performance metrics (cycles, instructions, registers, occupancy, ISA, and CFG).

The repository **never bundles vendor binaries or manuals**. All vendor compilers are installed by
the user from official channels outside the repository and remain subject to their respective
licenses.

## Supported Backends

| Backend     | Input / Output                                                                 | Supported Environments                                                        |
| ----------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| **Mali**    | OpenGL ES / Vulkan GLSL; official Mali Offline Compiler performance JSON       | macOS arm64 (`2026.7`), macOS Intel (`2025.2`), Linux x86_64 (`2026.7`)       |
| **Adreno**  | OpenGL ES GLSL; VS, FS & Binning VS instruction, register, and occupancy stats | macOS / Wine, x86_64 Linux / Wine; manual AOC download from Qualcomm required |
| **AMD RGA** | Vulkan GLSL; ISA disassembly, VGPR/SGPR/LDS usage, live registers & CFG        | macOS / Wine, Ubuntu 24.04 x86_64 Linux (native)                              |

## Video Walkthrough

<p align="center">
  <a href="docs/assets/intro-demo.mp4">
    <img src="docs/assets/intro-demo.gif" alt="Shader Offline Compiler Server 23-second walkthrough preview" width="90%">
  </a>
</p>

<p align="center">
  <em>23-second overview: architecture, zero-CDN web workbench, Mali / Adreno / AMD reports, and local / Docker setup.</em><br>
  <a href="docs/assets/intro-demo.mp4"><strong>Watch full 1280×720 HD video (MP4)</strong></a>
</p>

## Web Workbench & Multi-Vendor Reports

Start the server and open `http://localhost:8080` for the built-in, zero-build, zero-CDN web
workbench (with live `/api/v1/capabilities` discovery, GLSL editors, file import, DOM-safe metric
tables, and one-click JSON export):

<p align="center">
  <img src="docs/assets/web-ui-workbench.png" alt="Built-in Web Workbench showing Arm Mali compiler selection, GLSL editors, and cycle breakdown" width="92%">
</p>

Compare native vendor statistics across Qualcomm Adreno AOC (VS / FS / Binning VS instruction &
register counts) and AMD Radeon GPU Analyzer (VGPR/SGPR/LDS usage & ISA disassembly):

<p align="center">
  <img src="docs/assets/multi-vendor-reports.png" alt="Side-by-side reports from Qualcomm Adreno AOC and AMD Radeon RGA 2.15" width="92%">
</p>

## Architecture

<p align="center">
  <img src="docs/assets/architecture.png" alt="System architecture of Shader Offline Compiler Server" width="100%">
</p>

- **Zero third-party JS runtime dependencies**: The Deno 2 server and test suite rely exclusively on
  Deno built-ins (`node:assert/strict`, `node:path`, `node:url`).
- **Hardened request & process boundaries**: Streaming JSON body caps, strict schema validation
  (unknown fields and arbitrary CLI arg passthrough are rejected), bounded concurrency, per-request
  isolated temp directories cleaned up after VS + FS finish, 4 MiB per-stream process output cap,
  and subprocess timeout termination.
- **Official vendor tools outside Git**: Installed into the user cache directory or mounted
  read-only into Docker containers.

## Project Structure

```text
.
├── src/                  # Deno 2 server source
│   ├── compilers/        # Mali / Adreno / AMD compiler adapters
│   └── vendors/          # Vendor tool probing & Wine/process runtime
├── static/               # Zero-build Web UI & human-readable API docs
├── scripts/              # Official vendor installer & Linux validator
├── tests/                # Deno & Python unit/integration tests
├── vendor/               # Vendor tool setup notes (no binaries committed)
├── docs/assets/          # README diagrams, screenshots & walkthrough video
├── Dockerfile            # Multi-stage targets: runtime, adreno, vendors
├── compose*.yaml         # Docker Compose stacks for Mali, Adreno & multi-vendor
├── deno.json / deno.lock
└── .env.example
```

## Dependency Sources & Cache Layout

- **JavaScript / TypeScript**: Zero third-party runtime packages. If npm packages are ever added in
  the future, `.npmrc` pins the public registry `https://registry.npmjs.org/`.
- **Installer script**: Uses only the Python standard library (requires **Python 3.12+**; installs
  no third-party Python packages).
- **Arm Mali**: `scripts/install-vendor-tools.py --vendor mali` downloads Arm Performance Studio
  from Arm's official Artifactory, verifies the pinned SHA-256 checksum, and extracts only
  `mali_offline_compiler` and `license_terms`. Accepting the Arm EULA is required.
- **AMD RGA**: Downloads pinned GPUOpen GitHub release `2.15` and verifies SHA-256.
- **Qualcomm Adreno AOC**: Manually downloaded by the user via Qualcomm Software Center; this
  repository neither downloads nor redistributes `aoc.exe`.

Default vendor cache directory (overridable via `VENDOR_TOOLS_DIR` or `--directory`):

- **macOS**: `~/Library/Caches/shader-offline-compiler-server/vendor-tools`
- **Linux**: `~/.cache/shader-offline-compiler-server/vendor-tools`

## Vendor Tool Installation

### 1. Arm Mali Offline Compiler (`malioc`)

Arm Performance Studio provides official downloads, EULA, and direct SHA-256 pinned archives via
Artifactory:

- [Arm Performance Studio Downloads](https://developer.arm.com/Tools%20and%20Software/Arm%20Performance%20Studio#Downloads)
- [Arm Tools Artifactory](https://artifacts.tools.arm.com/arm-performance-studio/)
- [Arm Performance Studio EULA](https://developer.arm.com/documentation/109779/latest/)

```sh
# Current host (Apple Silicon -> 2026.7 arm64; Intel Mac -> 2025.2 x86-64)
python3 scripts/install-vendor-tools.py --vendor mali

# Non-interactive environments (explicitly accept Arm EULA)
python3 scripts/install-vendor-tools.py --vendor mali --accept-license

# Prepare Linux x86-64 package on macOS (for Docker deployment)
python3 scripts/install-vendor-tools.py --vendor mali --platform linux --directory /absolute/path/vendor-tools

# Use a manually downloaded official archive
python3 scripts/install-vendor-tools.py --vendor mali --archive /absolute/path/to/Arm_Performance_Studio_2026.7_linux_x86-64.tgz --accept-license
```

Archives are roughly 0.6–1 GB. The installer verifies SHA-256, extracts only
`mali_offline_compiler`, and preserves `license_terms`. Default binary path:

```text
$VENDOR_TOOLS_DIR/mali/mali_offline_compiler/malioc
```

You can also point `MALIOC_PATH` to an existing `malioc` binary. Arm's `2026.7` macOS release is
arm64-native; `2025.2` targets Intel x86-64 (requires Rosetta 2 on Apple Silicon).

### 2. Qualcomm Adreno AOC (Manual)

Qualcomm distributes AOC through Qualcomm Software Center behind a Qualcomm ID and license
acceptance. This project does not auto-download or redistribute `aoc.exe`.

1. Sign in to [Qualcomm Software Center](https://softwarecenter.qualcomm.com/), open the
   [Adreno GPU Offline Compiler item](https://softwarecenter.qualcomm.com/catalog/item/Adreno_GPU_Offline_Compiler)
   (or search `Adreno GPU Offline Compiler` in the catalog), accept Qualcomm's license, and download
   the Windows AOC package.
2. Extract the archive and locate `aoc.exe`; keep any sibling runtime DLLs in the same directory.
3. Install Wine on macOS/Linux:

   ```sh
   # macOS (the upstream Homebrew Wine cask is deprecated; use the macOS maintainer tap)
   brew install --cask gcenx/wine/wine-stable
   ```

4. Place `aoc.exe` in the default cache path or point `AOC_PATH` directly to it:

   ```sh
   # Default path (macOS)
   ~/Library/Caches/shader-offline-compiler-server/vendor-tools/adreno/aoc.exe

   # Default path (Linux)
   ~/.cache/shader-offline-compiler-server/vendor-tools/adreno/aoc.exe

   # Or custom path
   export AOC_PATH=/absolute/path/to/aoc.exe
   ```

If your package includes sibling runtime DLLs, keep them alongside `aoc.exe` and mount the entire
directory in Docker while pointing `AOC_PATH` at `aoc.exe`.

### 3. AMD Radeon GPU Analyzer (RGA 2.15)

```sh
python3 scripts/install-vendor-tools.py --vendor amd
```

Passing `--vendor all` installs both Mali and AMD RGA (Adreno AOC still requires the manual steps
above).

- Uses [RGA 2.15](https://github.com/GPUOpen-Tools/radeon_gpu_analyzer/releases/tag/2.15) in Vulkan
  Offline mode; supported `gfx` targets are probed directly from the tool.
- macOS runs Windows RGA via Wine; Linux uses the native Linux package.
- RGA's `amdllpc` backend requires `glibc >= 2.38` and GCC 13's `libstdc++`, so the Linux
  multi-vendor Docker image uses **Ubuntu 24.04**. (Passing `--version` alone does not guarantee
  compilation libraries are satisfied.)

All vendor tools remain subject to their respective license agreements.

## Quick Start (macOS)

```sh
brew install --cask gcenx/wine/wine-stable
python3 scripts/install-vendor-tools.py --vendor mali
python3 scripts/install-vendor-tools.py --vendor amd
# Optional Adreno: place manually downloaded aoc.exe at
# ~/Library/Caches/shader-offline-compiler-server/vendor-tools/adreno/aoc.exe
# or export AOC_PATH=/absolute/path/to/aoc.exe
deno task start
```

Open `http://localhost:8080` in your browser.

- Paths resolve relative to the project files regardless of the current working directory.
- Wine uses a dedicated prefix at
  `~/Library/Application Support/shader-offline-compiler-server/wine` initialized once before
  concurrent backend invocations.
- Restart the server after installing new tools or changing configuration.

## x86_64 Linux Docker

### Multi-Vendor Stack (Mali + Adreno + AMD RGA)

Prepare Linux x86_64 vendor binaries first (explicitly pass `--platform linux` even when preparing
on macOS):

```sh
python3 scripts/install-vendor-tools.py --vendor mali --platform linux --directory /absolute/path/vendor-tools
python3 scripts/install-vendor-tools.py --vendor amd --platform linux --directory /absolute/path/vendor-tools

# Copy manually downloaded Qualcomm aoc.exe (and any sibling DLLs)
mkdir -p /absolute/path/vendor-tools/adreno
cp /absolute/path/to/aoc.exe /absolute/path/vendor-tools/adreno/aoc.exe

VENDOR_TOOLS_DIR=/absolute/path/vendor-tools docker compose -f compose.vendors.yaml up --build -d
curl -f http://localhost:8080/readyz
```

The `vendors` target is built on Ubuntu 24.04 with Wine and zero bundled vendor binaries. The vendor
directory is bind-mounted read-only at `/opt/vendor-tools`. Containers run pinned to `linux/amd64`
as a non-root user with `init: true` for child-process reaping. Binding defaults to `127.0.0.1`; set
`BIND_ADDRESS=0.0.0.0` for remote access.

### Mali Only (`compose.yaml`)

```sh
cp .env.example .env
# Set MALI_LINUX_DIR=/absolute/path/vendor-tools/mali/mali_offline_compiler
scripts/check-linux-compiler.sh /absolute/path/vendor-tools/mali/mali_offline_compiler
docker compose up --build -d
```

### Mali + Adreno Overlay (`compose.yaml` + `compose.adreno.yaml`)

```sh
MALI_LINUX_DIR=/absolute/path/vendor-tools/mali/mali_offline_compiler \
AOC_DIR=/absolute/path/to/aoc \
docker compose -f compose.yaml -f compose.adreno.yaml up --build -d
```

### Adreno Only

```sh
docker build --platform linux/amd64 --target adreno -t shader-offline-compiler-server:adreno .
docker run --rm --init --platform linux/amd64 \
  -p 127.0.0.1:8080:8080 \
  -v /absolute/path/to/aoc:/opt/aoc:ro \
  -e AOC_PATH=/opt/aoc/aoc.exe \
  shader-offline-compiler-server:adreno
```

`DENO_IMAGE` and `VENDOR_BASE_IMAGE` accept compatible registry mirrors (defaults:
`denoland/deno:debian-2.9.6` and `ubuntu:24.04`).

## API Reference

All compile endpoints expect a JSON object with non-empty `vertexCode` and `fragmentCode` GLSL
strings.

| Endpoint                      | Named Options                                                      |
| ----------------------------- | ------------------------------------------------------------------ |
| `POST /api/v1/compile/mali`   | `api`: `OpenGL ES` / `Vulkan`; `core`: valid Mali core             |
| `POST /api/v1/compile/adreno` | `api`: `OpenGLES`; `arch`: valid Adreno arch; `entryPoint`: `main` |
| `POST /api/v1/compile/amd`    | `api`: `Vulkan`; `target`: valid AMD `gfx` target                  |

Service metadata & health endpoints:

- `GET /api/v1/capabilities` — Host OS/arch, compiler versions & status, supported GPUs/APIs, and
  active limits.
- `GET /healthz` — Liveness probe (independent of compiler availability).
- `GET /readyz` — Readiness probe (`200` when at least one backend is ready, `503` otherwise).
- `GET /api.html` & `GET /api/v1/openapi.json` — Human-readable docs and OpenAPI 3.0.3 schema.

Legacy aliases `POST /compile-mali` and `POST /compile` remain supported for backward compatibility.

### Response Envelope & Status Codes

- **Success**: `{ "success": true, "message": "...", "result": { ... }, "requestId": "<uuid>" }`
- **Error**:
  `{ "success": false, "message": "...", "error": "...", "errorCode": "...", "requestId": "<uuid>" }`
- **AMD report shape**: `{ compiler, api, target, language, analysisKind, notes, VS, FS }` where
  each stage includes parsed `metrics` and raw `outputs`.
- **HTTP status codes**: `400` unknown fields / wrong types / invalid target, `413` payload too
  large, `415` unsupported Content-Type, `422` GLSL compilation error, `429` concurrency limit
  reached, `503` backend unavailable, `504` compilation timeout. Arbitrary CLI argument passthrough
  is disabled (Adreno accepts only an empty `args: []` for compatibility).

### Example Request

```sh
curl http://localhost:8080/api/v1/compile/amd \
  -H 'Content-Type: application/json' \
  -d '{
    "vertexCode": "#version 450\nlayout(location=0) in vec3 p;\nvoid main(){gl_Position=vec4(p,1.0);}",
    "fragmentCode": "#version 450\nlayout(location=0) out vec4 c;\nvoid main(){c=vec4(1.0);}",
    "api": "Vulkan"
  }'
```

## Configuration & Scope Boundaries

| Environment Variable                     | Default / Purpose                                                                    |
| ---------------------------------------- | ------------------------------------------------------------------------------------ |
| `HOST` / `PORT`                          | `0.0.0.0` / `8080`                                                                   |
| `COMPILE_TIMEOUT_MS`                     | `30000` — Per-subprocess compilation timeout (ms)                                    |
| `MAX_BODY_BYTES`                         | `1048576` — Maximum JSON request size (1 MiB)                                        |
| `MAX_CONCURRENT_COMPILES`                | `2` — Maximum concurrent compile requests                                            |
| `VENDOR_TOOLS_DIR`                       | Vendor cache directory (see [Dependency Sources](#dependency-sources--cache-layout)) |
| `MALIOC_PATH` / `AOC_PATH` / `WINE_PATH` | Resolved from `VENDOR_TOOLS_DIR` by default; Wine defaults to `wine`                 |
| `WINEPREFIX`                             | Dedicated per-platform service Wine prefix                                           |
| `RGA_PATH`                               | Path to AMD RGA executable                                                           |
| `CORS_ORIGINS`                           | Comma-separated allowed browser origins; empty means same-origin UI only             |

### Scope & Design Notes

- **GLSL only**: Disabled backends, other shading languages, and device capture routes return `404`.
- **Why NVIDIA V100 is excluded**: NVIDIA V100 uses the Volta architecture. Modern
  [Nsight Graphics GPU Trace](https://docs.nvidia.com/nsight-graphics/UserGuide/gpu-trace-overview.html)
  requires Turing or newer, and
  [Shader Profiler](https://docs.nvidia.com/nsight-graphics/UserGuide/shader-profiler.html) depends
  on GPU Trace / Real-Time Shader Profiling. Therefore this server intentionally omits an NVIDIA
  V100 GLSL profiling backend (CUDA/compute tooling on Linux does not equate to GLSL shader
  profiling here, and this does not claim V100 cannot execute GLSL).
- **Interpreting metrics**: Each backend preserves its native vendor reporting methodology. Use
  reports primarily for before/after comparisons on the same GPU target and compiler version.
- **Safety**: Compilation runs inside isolated temporary directories cleaned up after both stages
  complete, subprocess output is capped at 4 MiB per stream, and the web UI renders reports via DOM
  text nodes.

## Verification & Testing

```sh
deno task check
deno task test
deno task test:installer
```

- When vendor compilers are installed and runnable, real Mali / Adreno integration tests execute
  automatically; `ignored` indicates that compiler was not present on the test machine.
- `deno task test:installer` verifies selective Arm archive extraction, `license_terms` retention,
  SHA-256 verification, path traversal checks, platform selection, permissions, and symlink
  handling. Linux Mali execution still requires Arm's official Linux package.

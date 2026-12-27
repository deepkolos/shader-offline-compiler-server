<p align="center">
  <img src="docs/assets/hero-banner.png" alt="Shader Offline Compiler Server — 移动端优先的 GLSL 离线着色器分析服务（Arm Mali、Qualcomm Adreno、AMD Radeon）" width="100%">
</p>

<h1 align="center">Shader Offline Compiler Server</h1>

<p align="center">
  <strong>Deno 2 GLSL 离线着色器分析服务（优先移动端 GPU）</strong><br>
  无 CDN 依赖 Web 工作台 · 版本化 REST API · OpenAPI 3.0 · 严格安全边界
</p>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  <a href="#macos-快速启动">快速启动</a> ·
  <a href="#视频介绍">视频介绍</a> ·
  <a href="#系统架构">系统架构</a> ·
  <a href="#厂商工具安装">厂商工具安装</a> ·
  <a href="#x86_64-linux-docker-部署">Docker 部署</a> ·
  <a href="#api-参考">API 参考</a>
</p>

---

**Shader Offline Compiler Server** 面向移动端与桌面端 GPU，提供成对的顶点 / 片段 GLSL
着色器离线编译与性能分析服务，目前支持 **Arm Mali**、**Qualcomm Adreno** 与 **AMD Radeon**
三个后端，输出周期数、指令分布、寄存器占用、线程活跃度、ISA 反汇编与 CFG 等结构化指标。

本仓库**不包含任何厂商工具二进制或官方手册**；所有厂商编译器均由用户从官方渠道安装到仓库之外，并遵循各自许可协议。

## 支持的后端

| 后端        | 输入 / 输出                                         | 当前支持                                                                   |
| ----------- | --------------------------------------------------- | -------------------------------------------------------------------------- |
| **Mali**    | OpenGL ES / Vulkan GLSL；官方 Mali performance JSON | macOS arm64（`2026.7`）、macOS Intel（`2025.2`）、Linux x86_64（`2026.7`） |
| **Adreno**  | OpenGL ES GLSL；VS、FS、Binning VS 指令与寄存器统计 | macOS / Wine、x86_64 Linux / Wine；AOC 需手动从 Qualcomm 下载              |
| **AMD RGA** | Vulkan GLSL；ISA、VGPR/SGPR/LDS、活跃寄存器与 CFG   | macOS / Wine、Ubuntu 24.04 x86_64 Linux（原生）                            |

## 视频介绍

<p align="center">
  <a href="docs/assets/intro-demo.mp4">
    <img src="docs/assets/intro-demo.gif" alt="Shader Offline Compiler Server 23 秒快速导览预览" width="90%">
  </a>
</p>

<p align="center">
  <em>23 秒功能导览：系统架构、无 CDN Web 分析工作台、Mali / Adreno / AMD 多厂商报告与本地 / Docker 部署流程。</em><br>
  <a href="docs/assets/intro-demo.mp4"><strong>观看 1280×720 高清完整视频（MP4）</strong></a>
</p>

## Web 工作台与多厂商分析报告

启动服务后访问 `http://localhost:8080`，即可使用内置的无构建步骤、无外部 CDN 依赖的 Web
工作台（自动读取 `/api/v1/capabilities`，提供 GLSL 编辑与文件导入、DOM
文本安全渲染的指标表格以及一键导出 JSON）：

<p align="center">
  <img src="docs/assets/web-ui-workbench.png" alt="内置 Web 工作台界面：Arm Mali 编译器选择、GLSL 源码编辑器与周期分解报告" width="92%">
</p>

直观查看 Qualcomm Adreno AOC（VS / FS / Binning VS 指令与寄存器统计）与 AMD Radeon GPU
Analyzer（VGPR / SGPR / LDS 与 ISA 反汇编）原生报告：

<p align="center">
  <img src="docs/assets/multi-vendor-reports.png" alt="Qualcomm Adreno AOC 与 AMD Radeon RGA 2.15 报告对比展示" width="92%">
</p>

## 系统架构

<p align="center">
  <img src="docs/assets/architecture.png" alt="Shader Offline Compiler Server 系统架构图" width="100%">
</p>

- **零第三方 JS 运行时依赖**：Deno 2 服务与测试套件仅使用内置模块（如 `node:assert/strict`）。
- **严格的请求与进程隔离边界**：流式限制 JSON 请求体大小、拒绝未知字段与任意 CLI
  参数透传、并发槽位限流、每次编译使用独立临时目录并在 VS/FS
  两阶段结束后自动清理、每路子进程输出上限 4 MiB 并支持超时强杀。
- **官方厂商工具与代码仓库隔离**：默认安装至用户缓存目录，Docker 中以只读方式挂载。

## 项目结构

```text
.
├── src/                  # Deno 2 服务源码
│   ├── compilers/        # Mali / Adreno / AMD 编译适配
│   └── vendors/          # 厂商工具探测与 Wine / 进程运行环境
├── static/               # 无构建步骤的 Web UI 与 API 文档
├── scripts/              # 官方厂商工具安装脚本与 Linux 校验脚本
├── tests/                # Deno 与 Python 单元 / 集成测试
├── vendor/               # 厂商工具安装说明（不含二进制）
├── docs/assets/          # README 架构图、界面截图与介绍视频
├── Dockerfile            # 多阶段镜像目标：runtime / adreno / vendors
├── compose*.yaml         # Mali、Adreno 与多厂商 Docker Compose 编排
├── deno.json / deno.lock
└── .env.example
```

## 依赖来源与默认缓存目录

- **JavaScript / TypeScript**：运行时与测试零第三方包；如后续引入 npm 依赖，项目级 `.npmrc`
  固定使用公开源 `https://registry.npmjs.org/`。
- **安装脚本**：仅使用 Python 标准库，需要 **Python 3.12+**，不安装任何第三方 Python 包。
- **Arm Mali**：`scripts/install-vendor-tools.py --vendor mali` 从 Arm 官方 Artifactory 下载 Arm
  Performance Studio，校验固定 SHA-256 后仅提取 `mali_offline_compiler` 与 `license_terms`（需接受
  Arm EULA）。
- **AMD RGA**：安装脚本从公开 GPUOpen GitHub Release 下载固定版本 `2.15`，并校验 SHA-256。
- **Qualcomm Adreno AOC**：由用户通过 Qualcomm Software Center 手动下载；仓库不下载、不再分发。

厂商工具默认安装到用户缓存目录（可用 `VENDOR_TOOLS_DIR` 或 `--directory` 覆盖）：

- **macOS**：`~/Library/Caches/shader-offline-compiler-server/vendor-tools`
- **Linux**：`~/.cache/shader-offline-compiler-server/vendor-tools`

## 厂商工具安装

### 1. Arm Mali Offline Compiler（`malioc`）

Arm Performance Studio 官方下载页提供 EULA 与三平台安装包，其 Artifactory
也提供可直接获取的固定版本与 SHA-256：

- [Arm Performance Studio 下载页](https://developer.arm.com/Tools%20and%20Software/Arm%20Performance%20Studio#Downloads)
- [Arm Tools Artifactory](https://artifacts.tools.arm.com/arm-performance-studio/)
- [Arm Performance Studio EULA](https://developer.arm.com/documentation/109779/latest/)

```sh
# 当前主机（Apple Silicon 使用 2026.7 arm64；Intel Mac 使用 2025.2 x86-64）
python3 scripts/install-vendor-tools.py --vendor mali

# 非交互环境显式确认 Arm EULA
python3 scripts/install-vendor-tools.py --vendor mali --accept-license

# 在 Mac 上准备 Linux x86-64 包（用于 Docker 部署）
python3 scripts/install-vendor-tools.py --vendor mali --platform linux --directory /absolute/path/vendor-tools

# 使用已经手动下载的官方包
python3 scripts/install-vendor-tools.py --vendor mali --archive /absolute/path/to/Arm_Performance_Studio_2026.7_linux_x86-64.tgz --accept-license
```

安装包约 0.6–1 GB，脚本会校验 SHA-256 并仅复制运行所需的 `mali_offline_compiler` 目录，同时保留 Arm
的 `license_terms` 目录。默认编译器路径为：

```text
$VENDOR_TOOLS_DIR/mali/mali_offline_compiler/malioc
```

也可通过 `MALIOC_PATH` 指向已有安装目录中的 `malioc`。当前官方 `2026.7` macOS 包为 arm64 原生，
`2025.2` 为 Intel x86-64 包；在 Apple Silicon 上运行 `2025.2` 需要 Rosetta 2。

### 2. Qualcomm Adreno AOC（手动下载）

Qualcomm AOC 通过 Qualcomm Software Center 分发，需要 Qualcomm ID
登录并接受许可协议，因此本项目不提供自动下载脚本，也不再分发 `aoc.exe`。

1. 登录或注册 [Qualcomm Software Center](https://softwarecenter.qualcomm.com/)，打开
   [Adreno GPU Offline Compiler 条目](https://softwarecenter.qualcomm.com/catalog/item/Adreno_GPU_Offline_Compiler)
   （或在 Catalog 中搜索 `Adreno GPU Offline Compiler`），接受 Qualcomm 许可后下载 Windows 版 AOC
   包。
2. 解压下载包，找到其中的 `aoc.exe`；如果同目录还有运行依赖 DLL，请一起保留。
3. macOS / Linux 运行 AOC 需要 Wine：

   ```sh
   # macOS（Homebrew 主仓库的 Wine cask 已停用，使用维护者安装源）
   brew install --cask gcenx/wine/wine-stable
   ```

4. 将 `aoc.exe` 放到默认缓存位置，或通过环境变量指定：

   ```sh
   # 默认位置（macOS）
   ~/Library/Caches/shader-offline-compiler-server/vendor-tools/adreno/aoc.exe

   # 默认位置（Linux）
   ~/.cache/shader-offline-compiler-server/vendor-tools/adreno/aoc.exe

   # 或任意位置
   export AOC_PATH=/absolute/path/to/aoc.exe
   ```

如果下载包还包含 AOC 运行时需要的其他 DLL，请保留在同一目录并在 Docker 中挂载整个目录；`AOC_PATH`
始终指向 `aoc.exe` 本身。

### 3. AMD Radeon GPU Analyzer（RGA 2.15）

```sh
python3 scripts/install-vendor-tools.py --vendor amd
```

`--vendor all` 会安装脚本支持的 Mali 与 AMD RGA；Adreno AOC 仍需按上面的步骤手动获取。

- 使用 [RGA 2.15](https://github.com/GPUOpen-Tools/radeon_gpu_analyzer/releases/tag/2.15) 的 Vulkan
  Offline 模式，支持的 `gfx` 目标由工具动态读取。
- macOS 使用 Windows 版 RGA 通过 Wine 运行；Linux 使用原生 Linux 包。
- 实际编译后端 `amdllpc` 需要 `glibc >= 2.38` 和 GCC 13 的 `libstdc++`，因此 Linux 多厂商镜像采用
  **Ubuntu 24.04**。（仅能运行版本查询不代表编译依赖满足。）

厂商工具许可均遵循各自官方条款。

## macOS 快速启动

```sh
brew install --cask gcenx/wine/wine-stable
python3 scripts/install-vendor-tools.py --vendor mali
python3 scripts/install-vendor-tools.py --vendor amd
# Adreno（可选）：从 Qualcomm Software Center 手动下载 aoc.exe，放入
# ~/Library/Caches/shader-offline-compiler-server/vendor-tools/adreno/aoc.exe
# 或 export AOC_PATH=/absolute/path/to/aoc.exe
deno task start
```

在浏览器中访问 `http://localhost:8080`。

- 路径基于项目文件解析，不依赖启动时的工作目录。
- Wine 使用独立的 `~/Library/Application Support/shader-offline-compiler-server/wine`
  前缀，首次使用会统一初始化，避免多个后端并发初始化冲突。
- 更换工具或修改配置后请重启服务。

## x86_64 Linux Docker 部署

### 多厂商组合镜像（Mali + Adreno + AMD RGA）

先准备 Linux x86_64 版工具（在 Mac 上准备时也必须显式指定 `--platform linux`）：

```sh
python3 scripts/install-vendor-tools.py --vendor mali --platform linux --directory /absolute/path/vendor-tools
python3 scripts/install-vendor-tools.py --vendor amd --platform linux --directory /absolute/path/vendor-tools

# 手动把 Qualcomm 下载的 aoc.exe（及同目录 DLL）放入缓存目录
mkdir -p /absolute/path/vendor-tools/adreno
cp /absolute/path/to/aoc.exe /absolute/path/vendor-tools/adreno/aoc.exe

VENDOR_TOOLS_DIR=/absolute/path/vendor-tools docker compose -f compose.vendors.yaml up --build -d
curl -f http://localhost:8080/readyz
```

`vendors` 镜像基于 Ubuntu 24.04 并包含 Wine，不内置任何厂商二进制；完整的 Mali、Adreno/AOC 和 RGA
目录以只读方式挂载到 `/opt/vendor-tools`。固定 `linux/amd64`，容器以非 root 用户运行并开启 `init`
回收子进程。默认仅绑定 `127.0.0.1`，需要远程访问可设置 `BIND_ADDRESS=0.0.0.0`。

### 仅部署 Mali（`compose.yaml`）

```sh
cp .env.example .env
# 设置 MALI_LINUX_DIR=/absolute/path/vendor-tools/mali/mali_offline_compiler
scripts/check-linux-compiler.sh /absolute/path/vendor-tools/mali/mali_offline_compiler
docker compose up --build -d
```

### Mali + Adreno 组合（`compose.yaml` + `compose.adreno.yaml`）

```sh
MALI_LINUX_DIR=/absolute/path/vendor-tools/mali/mali_offline_compiler \
AOC_DIR=/absolute/path/to/aoc \
docker compose -f compose.yaml -f compose.adreno.yaml up --build -d
```

### 仅部署 Adreno

```sh
docker build --platform linux/amd64 --target adreno -t shader-offline-compiler-server:adreno .
docker run --rm --init --platform linux/amd64 \
  -p 127.0.0.1:8080:8080 \
  -v /absolute/path/to/aoc:/opt/aoc:ro \
  -e AOC_PATH=/opt/aoc/aoc.exe \
  shader-offline-compiler-server:adreno
```

`DENO_IMAGE`、`VENDOR_BASE_IMAGE` 可配置兼容镜像源；默认分别为 `denoland/deno:debian-2.9.6` 与
`ubuntu:24.04`。

## API 参考

所有编译接口均要求 JSON 对象以及非空的 `vertexCode`、`fragmentCode` GLSL 源码字符串。

| 路径                          | 命名选项                                                       |
| ----------------------------- | -------------------------------------------------------------- |
| `POST /api/v1/compile/mali`   | `api`=`OpenGL ES` / `Vulkan`，`core`=实际 Mali 核心            |
| `POST /api/v1/compile/adreno` | `api`=`OpenGLES`，`arch`=实际 Adreno 架构，`entryPoint`=`main` |
| `POST /api/v1/compile/amd`    | `api`=`Vulkan`，`target`=实际 `gfx` 目标                       |

运行探测与契约端点：

- `GET /api/v1/capabilities`：平台信息、工具版本/状态、可用 GPU、API 组合及运行限制。
- `GET /healthz`：服务存活探针（不依赖编译器可用性）。
- `GET /readyz`：就绪探针（至少一个后端可用时返回 `200`，否则 `503`）。
- `GET /api.html`、`GET /api/v1/openapi.json`：人工阅读文档与 OpenAPI 3.0.3 契约。

旧路径 `POST /compile-mali`、`POST /compile` 保留为兼容别名。

### 响应格式与状态码

- **成功**：`{ "success": true, "message": "...", "result": { ... }, "requestId": "<uuid>" }`
- **失败**：
  `{ "success": false, "message": "...", "error": "...", "errorCode": "...", "requestId": "<uuid>" }`
- **AMD 报告结构**：`{ compiler, api, target, language, analysisKind, notes, VS, FS }`，每个阶段包含
  `metrics` 和原始 `outputs`。
- **HTTP 状态码**：未知字段 / 错误类型 / 无效选项返回 `400`；请求体过大 `413`；Content-Type 错误
  `415`；GLSL 编译失败 `422`；并发已满 `429`；工具或依赖不可用 `503`；编译超时 `504`。任意 CLI
  参数透传已关闭（Adreno 仅兼容空数组 `args: []`）。

### 调用示例

```sh
curl http://localhost:8080/api/v1/compile/amd \
  -H 'Content-Type: application/json' \
  -d '{
    "vertexCode": "#version 450\nlayout(location=0) in vec3 p;\nvoid main(){gl_Position=vec4(p,1.0);}",
    "fragmentCode": "#version 450\nlayout(location=0) out vec4 c;\nvoid main(){c=vec4(1.0);}",
    "api": "Vulkan"
  }'
```

## 配置与边界

| 环境变量                                 | 默认值 / 用途                                                 |
| ---------------------------------------- | ------------------------------------------------------------- |
| `HOST` / `PORT`                          | `0.0.0.0` / `8080`                                            |
| `COMPILE_TIMEOUT_MS`                     | `30000`，每个编译子进程超时（毫秒）                           |
| `MAX_BODY_BYTES`                         | `1048576`，JSON 请求体字节上限（1 MiB）                       |
| `MAX_CONCURRENT_COMPILES`                | `2`，同时执行的编译请求数上限                                 |
| `VENDOR_TOOLS_DIR`                       | 厂商工具缓存目录（默认见[依赖来源](#依赖来源与默认缓存目录)） |
| `MALIOC_PATH` / `AOC_PATH` / `WINE_PATH` | 默认从 `VENDOR_TOOLS_DIR` 解析对应工具；Wine 默认为 `wine`    |
| `WINEPREFIX`                             | 平台对应的服务专用 Wine 前缀                                  |
| `RGA_PATH`                               | AMD RGA 可执行文件路径                                        |
| `CORS_ORIGINS`                           | 允许的浏览器来源，逗号分隔；空值为同源                        |

### 设计说明与适用边界

- **仅接收 GLSL**：未启用的后端、其他着色器语言与设备捕获接口均返回 `404`。
- **为何不包含 NVIDIA V100**：NVIDIA V100 基于 Volta 架构。现代
  [Nsight Graphics GPU Trace](https://docs.nvidia.com/nsight-graphics/UserGuide/gpu-trace-overview.html)
  支持 Turing 及以上架构，而
  [Shader Profiler](https://docs.nvidia.com/nsight-graphics/UserGuide/shader-profiler.html) 依赖 GPU
  Trace / Real-Time Shader Profiling。因此本服务不保留 V100 的 NVIDIA GLSL 分析入口（V100 在 Linux
  上的 CUDA / 计算工具支持不能等同于此处的 GLSL 分析支持，亦不表示 V100 无法运行 GLSL）。
- **指标解读**：报告保留各厂商原生统计口径，性能比较应以相同
  GPU、相同编译器版本下的修改前后对比为主。
- **运行安全**：编译文件使用隔离临时目录，等待两阶段结束后清理；每路子进程输出上限 4 MiB；Web UI 以
  DOM 文本节点渲染报告。

## 验证与测试

```sh
deno task check
deno task test
deno task test:installer
```

- 厂商工具可运行时会自动执行真实 Mali / Adreno 集成测试，`ignored` 表示当前环境未安装该编译器。
- `deno task test:installer` 覆盖 Arm 压缩包选择性解压、`license_terms` 保留、SHA-256
  校验、路径边界、平台选型、权限与符号链接处理。Linux Mali 仍需官方 Linux 工具包。

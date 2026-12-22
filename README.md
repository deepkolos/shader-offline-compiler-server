# Shader Offline Compiler Server

Deno 2 GLSL 离线着色器分析服务，优先移动端 GPU。包含无 CDN 依赖的 UI、版本化 API 与 OpenAPI 3.0
文档。

当前支持 Mali、Adreno 与 AMD Radeon 三个离线分析后端。仓库不包含厂商工具二进制或手册；所有厂商
工具均由用户从官方渠道安装，并遵循各自许可。

| 后端    | 输入 / 输出                                        | 当前支持                                                             |
| ------- | -------------------------------------------------- | -------------------------------------------------------------------- |
| Mali    | OpenGL ES / Vulkan GLSL；厂商 performance JSON     | macOS arm64（2026.7）、macOS Intel（2025.2）、Linux x86_64（2026.7） |
| Adreno  | OpenGLES GLSL；VS、FS、Binning VS 指令与寄存器统计 | Mac/Wine、x86 Linux/Wine；AOC 需手动从 Qualcomm 下载                 |
| AMD RGA | Vulkan GLSL；ISA、寄存器/LDS、活跃寄存器与 CFG     | Mac/Wine、Ubuntu 24.04 x86 Linux                                     |

## 项目结构

```text
.
├── src/                  # Deno 服务源码
│   ├── compilers/        # Mali / Adreno / AMD 编译适配
│   └── vendors/          # 厂商工具探测与运行环境
├── static/               # 无构建步骤的 UI 与 API 文档
├── scripts/              # 第三方工具安装与 Linux 校验脚本
├── tests/                # Deno 与 Python 测试
├── vendor/               # 厂商工具安装说明（不含二进制）
├── Dockerfile
├── compose*.yaml
├── deno.json / deno.lock
└── .env.example
```

## 依赖来源

- 服务运行时与测试不依赖第三方 JavaScript 包；测试仅使用 Deno 内置的 `node:assert/strict`。
- 如后续引入 npm 依赖，项目级 `.npmrc` 固定使用公开源 `https://registry.npmjs.org/`。
- 安装脚本仅使用 Python 标准库，需要 Python 3.12+，不安装第三方包。
- Mali：`scripts/install-vendor-tools.py --vendor mali` 从 Arm 官方 Artifactory 下载 Arm Performance
  Studio，校验固定 SHA-256 后只提取 `mali_offline_compiler` 与 `license_terms`。需要接受 Arm EULA。
- AMD RGA：安装脚本从公开 GPUOpen GitHub Release 下载固定版本 2.15，并校验 SHA-256。
- Adreno AOC：由用户通过 Qualcomm Software Center 手动下载；仓库不下载、不再分发。

厂商工具默认安装到用户缓存目录：macOS 为
`~/Library/Caches/shader-offline-compiler-server/vendor-tools`，Linux 为
`~/.cache/shader-offline-compiler-server/vendor-tools`，可用 `VENDOR_TOOLS_DIR` 或 `--directory`
覆盖。

## Mali 安装

Arm Performance Studio 的官方下载页提供 EULA 和三平台安装包。其 Artifactory 也提供可直接用
`curl`/`wget` 获取的固定版本和 SHA-256：

- [Arm Performance Studio 下载页](https://developer.arm.com/Tools%20and%20Software/Arm%20Performance%20Studio#Downloads)
- [Arm Tools Artifactory](https://artifacts.tools.arm.com/arm-performance-studio/)
- [Arm Performance Studio EULA](https://developer.arm.com/documentation/109779/latest/)

```sh
# 当前主机（Apple Silicon 使用 2026.7 arm64；Intel Mac 使用 2025.2 x86-64）
python3 scripts/install-vendor-tools.py --vendor mali

# 非交互环境显式确认 Arm EULA
python3 scripts/install-vendor-tools.py --vendor mali --accept-license

# 在 Mac 上准备 Linux x86-64 包（例如用于 Docker）
python3 scripts/install-vendor-tools.py --vendor mali --platform linux --directory /absolute/path/vendor-tools

# 使用已经手动下载的官方包
python3 scripts/install-vendor-tools.py --vendor mali --archive /absolute/path/to/Arm_Performance_Studio_2026.7_linux_x86-64.tgz --accept-license
```

安装包约 0.6–1 GB，脚本会校验 SHA-256 并只复制运行所需的 `mali_offline_compiler` 目录；同时保留 Arm
的 `license_terms` 目录。默认编译器路径为：

```text
$VENDOR_TOOLS_DIR/mali/mali_offline_compiler/malioc
```

也可通过 `MALIOC_PATH` 指向已有安装目录中的 `malioc`。当前官方 2026.7 macOS 包为 arm64 原生， 2025.2
为 Intel x86-64 包；在 Apple Silicon 上运行 2025.2 需要 Rosetta 2。

## Adreno AOC 安装（手动）

Qualcomm AOC 通过 Qualcomm Software Center 分发，需要 Qualcomm ID 登录并接受许可协议，因此本项目
不提供自动下载脚本，也不在仓库中再分发 `aoc.exe`。

1. 登录或注册 [Qualcomm Software Center](https://softwarecenter.qualcomm.com/)，打开
   [Adreno GPU Offline Compiler 条目](https://softwarecenter.qualcomm.com/catalog/item/Adreno_GPU_Offline_Compiler)
   （或在 Catalog 中搜索 `Adreno GPU Offline Compiler`），接受 Qualcomm 许可后下载 Windows 版 AOC
   包。
2. 解压下载包，找到其中的 `aoc.exe`；如果同目录还有运行依赖 DLL，请一起保留。
3. macOS/Linux 运行 AOC 需要 Wine：

   ```sh
   # macOS
   brew install --cask gcenx/wine/wine-stable
   ```

4. 将 `aoc.exe` 放到默认位置，或通过环境变量指定：

   ```sh
   # 默认位置（macOS）
   ~/Library/Caches/shader-offline-compiler-server/vendor-tools/adreno/aoc.exe

   # 默认位置（Linux）
   ~/.cache/shader-offline-compiler-server/vendor-tools/adreno/aoc.exe

   # 或任意位置
   export AOC_PATH=/absolute/path/to/aoc.exe
   ```

如果下载包还包含 AOC 运行时需要的其他 DLL，请保留同一目录并在 Docker 中挂载整个目录；`AOC_PATH`
始终指向 `aoc.exe` 本身。

## AMD RGA 安装

AMD RGA 通过安装脚本获取。脚本需要 Python 3.12+，从公开 GitHub Release 下载固定版本并验证
SHA-256，二进制放在用户缓存目录，不加入 Git。

```sh
python3 scripts/install-vendor-tools.py --vendor amd
```

`--vendor all` 会安装脚本支持的 Mali 与 AMD RGA；Adreno AOC 仍需按上面的步骤手动获取。

macOS 使用 Windows 版 RGA 通过 Wine 运行；Linux 使用原生 Linux 包。默认目录为 macOS 的
`~/Library/Caches/shader-offline-compiler-server/vendor-tools` 或 Linux 的
`~/.cache/shader-offline-compiler-server/vendor-tools`，可用 `VENDOR_TOOLS_DIR` / `--directory`
覆盖。

- AMD 使用 [RGA 2.15](https://github.com/GPUOpen-Tools/radeon_gpu_analyzer/releases/tag/2.15) 的
  Vulkan Offline 模式，GPU 列表由工具读取。实际编译后端 `amdllpc` 需要 glibc >= 2.38 和 GCC 13 的
  libstdc++，Linux 镜像采用 Ubuntu 24.04。仅能运行版本查询不代表编译依赖满足。

厂商工具许可遵循各自条款。

## macOS 启动

```sh
brew install --cask gcenx/wine/wine-stable
python3 scripts/install-vendor-tools.py --vendor mali
python3 scripts/install-vendor-tools.py --vendor amd
# Adreno：从 Qualcomm Software Center 手动下载 aoc.exe，放入
# ~/Library/Caches/shader-offline-compiler-server/vendor-tools/adreno/aoc.exe
# 或 export AOC_PATH=/absolute/path/to/aoc.exe
deno task start
```

访问 http://localhost:8080 。Homebrew 主仓库的 Wine cask 已停用，上述命令使用 Wine macOS
打包维护者的安装源。

路径基于项目文件解析，不依赖启动时的工作目录。Wine 使用独立的
`~/Library/Application Support/shader-offline-compiler-server/wine`
前缀，首次使用会统一初始化，避免多个后端同时创建 Windows 环境。更换工具或配置后重启服务。

## x86 Linux Docker

准备 Linux 版工具后运行多厂商镜像：

```sh
# 在 Mac 上为 Docker 准备时也必须显式选择 linux
python3 scripts/install-vendor-tools.py --vendor mali --platform linux --directory /absolute/path/vendor-tools
python3 scripts/install-vendor-tools.py --vendor amd --platform linux --directory /absolute/path/vendor-tools

# 手动把 Qualcomm 下载的 aoc.exe 放入缓存目录
mkdir -p /absolute/path/vendor-tools/adreno
cp /absolute/path/to/aoc.exe /absolute/path/vendor-tools/adreno/aoc.exe

VENDOR_TOOLS_DIR=/absolute/path/vendor-tools docker compose -f compose.vendors.yaml up --build -d
curl -f http://localhost:8080/readyz
```

`vendors` 镜像基于 Ubuntu 24.04，包含 Wine，不内置任何厂商二进制；完整的 Mali、Adreno/AOC 和 RGA
工具目录以只读方式挂载到 `/opt/vendor-tools`。固定 `linux/amd64`，容器以非 root 用户运行并使用 init
回收子进程。默认仅绑定 127.0.0.1，远程访问可配置 `BIND_ADDRESS=0.0.0.0`。

Mali 单独部署时，`compose.yaml` 需要完整的 Linux `mali_offline_compiler` 目录，可通过
`scripts/install-vendor-tools.py --vendor mali --platform linux` 准备，然后设置 `MALI_LINUX_DIR`：

```sh
cp .env.example .env
# 设置 MALI_LINUX_DIR=/absolute/path/vendor-tools/mali/mali_offline_compiler
scripts/check-linux-compiler.sh /absolute/path/vendor-tools/mali/mali_offline_compiler
docker compose up --build -d
```

同时启用 Mali 与 Adreno 时，在 `compose.yaml` 基础上叠加 `compose.adreno.yaml`，并额外提供
`AOC_DIR`：

```sh
MALI_LINUX_DIR=/absolute/path/vendor-tools/mali/mali_offline_compiler \
AOC_DIR=/absolute/path/to/aoc \
docker compose -f compose.yaml -f compose.adreno.yaml up --build -d
```

仅部署 Adreno 时，将手动下载的 AOC 目录挂载到 `/opt/aoc`：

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

## API

所有编译接口要求 JSON 对象以及非空的 `vertexCode`、`fragmentCode` GLSL 源码。

| 路径                        | 命名选项                                             |
| --------------------------- | ---------------------------------------------------- |
| POST /api/v1/compile/mali   | api=OpenGL ES/Vulkan，core=实际 Mali 核心            |
| POST /api/v1/compile/adreno | api=OpenGLES，arch=实际 Adreno 架构，entryPoint=main |
| POST /api/v1/compile/amd    | api=Vulkan，target=实际 gfx 目标                     |

- `GET /api/v1/capabilities`：平台、工具版本/状态、GPU、API 组合及运行限制。
- `GET /healthz`：服务存活；`GET /readyz`：至少一个后端可用。
- `GET /api.html`、`GET /api/v1/openapi.json`：人工阅读文档与 OpenAPI 契约。

`POST /compile-mali`、`POST /compile` 保留为兼容别名。成功为
`{success,message,result,requestId}`，失败为
`{success:false,message,error,errorCode,requestId}`。AMD 报告为
`{compiler,api,target,language,analysisKind,notes,VS,FS}`；阶段包含 `metrics` 和原始 `outputs`。

未知字段、错误类型或无效选项返回 400；请求体过大为 413，格式错误为 415，GLSL 编译失败为
422，并发已满为 429，工具/依赖不可用为 503，超时为 504。任意 CLI args 透传已关闭，Adreno
仅兼容空数组。

```sh
curl http://localhost:8080/api/v1/compile/amd \
  -H 'Content-Type: application/json' \
  -d '{"vertexCode":"#version 450\nlayout(location=0) in vec3 p;\nvoid main(){gl_Position=vec4(p,1.0);}","fragmentCode":"#version 450\nlayout(location=0) out vec4 c;\nvoid main(){c=vec4(1.0);}","api":"Vulkan"}'
```

## 配置与边界

| 变量                               | 默认值 / 用途                                              |
| ---------------------------------- | ---------------------------------------------------------- |
| HOST / PORT                        | 0.0.0.0 / 8080                                             |
| COMPILE_TIMEOUT_MS                 | 30000，每个编译子进程超时                                  |
| MAX_BODY_BYTES                     | 1048576，JSON 请求字节上限                                 |
| MAX_CONCURRENT_COMPILES            | 2，同时编译请求数                                          |
| VENDOR_TOOLS_DIR                   | 厂商工具缓存目录（默认见“依赖来源”）                       |
| MALIOC_PATH / AOC_PATH / WINE_PATH | 默认从 `VENDOR_TOOLS_DIR` 解析对应工具；Wine 默认为 `wine` |
| WINEPREFIX                         | 平台对应的服务专用 Windows 前缀                            |
| RGA_PATH                           | AMD RGA 可执行文件路径                                     |
| CORS_ORIGINS                       | 允许的浏览器来源，逗号分隔；空值为同源                     |

服务只接收 GLSL。未启用的后端、其他语言与设备捕获接口返回 404。

NVIDIA V100 是 Volta。现代
[Nsight Graphics GPU Trace](https://docs.nvidia.com/nsight-graphics/UserGuide/gpu-trace-overview.html)
支持 Turing 及以上，而
[Shader Profiler](https://docs.nvidia.com/nsight-graphics/UserGuide/shader-profiler.html) 依赖 GPU
Trace/Real-Time Shader Profiling。因此本服务不保留 V100 的 NVIDIA GLSL 分析入口。V100 在 Linux 上的
CUDA/计算工具支持不能等同于此处的 GLSL 分析支持；未声称 V100 无法运行 GLSL。

报告保留各厂商统计口径，性能比较以相同
GPU、编译器版本的修改前后为主。编译文件使用隔离目录，等待两阶段结束后清理；每路进程输出限制 4
MiB。UI 以 DOM 文本显示报告。

## 验证

```sh
deno task check
deno task test
deno task test:installer
```

工具可运行时执行真实 Mali/Adreno 测试，ignored 表示未验证该编译器。安装脚本测试覆盖 Arm 压缩包
选择性解压、`license_terms` 保留、SHA-256 校验、路径边界、平台选型、权限与符号链接处理。Linux Mali
仍需厂商 Linux 工具包。

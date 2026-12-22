import { config } from './config.ts';
import { runCommand } from './process.ts';
import { ServiceError } from './errors.ts';
import { compilerCatalog, type CompilerId } from './compiler-catalog.ts';
import { probeRga } from './vendors/probes.ts';
import { executableCommand, prepareExecutable } from './vendors/runtime.ts';

export const adrenoArchitectures = [
  'a608',
  'a640',
  'a650',
  'a660',
  'a690',
  'a730',
  'a740',
  'a741',
  'a750',
  'c510',
  'c511',
  'c512',
  'c520',
] as const;
export interface CoreInfo {
  core: string;
  apis: string[];
}
export interface CompilerCapability {
  available: boolean;
  reason?: string;
  version?: string;
  apis: string[];
  cores?: CoreInfo[];
  architectures?: readonly string[];
  id?: CompilerId;
  label?: string;
  vendor?: string;
  segment?: string;
  workflow?: string;
  analysisKind?: string;
  language?: string;
  docs?: string;
  status?: string;
  defaultTarget?: string;
  note?: string;
}
export interface Capabilities {
  platform: { os: string; arch: string };
  compilers: Record<string, CompilerCapability>;
  limits: { maxBodyBytes: number; timeoutMs: number; maxConcurrent: number };
}

export function adrenoCommand(args: string[]) {
  return executableCommand(config.adrenoPath, args);
}

async function probeMali(): Promise<CompilerCapability> {
  const apis = ['OpenGL ES', 'Vulkan'];
  try {
    const report = await runCommand(config.maliPath, ['--list', '--format', 'json']);
    if (report.code !== 0) throw new Error('Mali 编译器启动失败，请检查平台和动态库');
    const data = JSON.parse(report.stdout);
    if (
      !Array.isArray(data.cores) || !data.cores.length ||
      !data.cores.every((c: CoreInfo) => typeof c.core === 'string' && Array.isArray(c.apis))
    ) {
      throw new Error('Mali 核心列表格式无效');
    }
    return {
      available: true,
      version: data.producer?.version?.join('.'),
      apis,
      cores: data.cores.map((c: CoreInfo) => ({
        core: c.core,
        apis: c.apis.filter((a) => apis.includes(a)),
      })),
    };
  } catch (error) {
    return {
      available: false,
      reason: error instanceof Error ? error.message : String(error),
      apis,
      cores: [],
    };
  }
}

async function probeAdreno(): Promise<CompilerCapability> {
  const base = { apis: ['OpenGLES'], architectures: adrenoArchitectures };
  try {
    await Deno.stat(config.adrenoPath);
    await prepareExecutable(config.adrenoPath);
    const cmd = adrenoCommand(['-h']);
    const result = await runCommand(cmd.command, cmd.args, { env: cmd.env });
    const output = result.stdout + result.stderr;
    if (!/Adreno Offline Compiler|AOC Version/.test(output)) {
      throw new Error('Adreno 编译器启动失败，请检查 Wine 和 AOC 运行依赖');
    }
    return { ...base, available: true, version: output.match(/AOC Version\s*:\s*(\S+)/)?.[1] };
  } catch {
    return {
      ...base,
      available: false,
      reason:
        'Adreno 需要可运行的 aoc.exe；请从 Qualcomm Software Center 下载并设置 AOC_PATH；macOS/Linux 还需要 Wine 和 WINE_PATH',
    };
  }
}

let cached: Promise<Capabilities> | undefined;
export function getCapabilities(): Promise<Capabilities> {
  return cached ??= Promise.all([
    probeMali(),
    probeAdreno(),
    probeRga(),
  ]).then(([mali, adreno, amd]) => ({
    platform: { os: Deno.build.os, arch: Deno.build.arch },
    compilers: Object.fromEntries(compilerCatalog.map((definition) => {
      const probes: Record<string, CompilerCapability> = {
        mali,
        adreno,
        amd,
      };
      const capability = probes[definition.id];
      return [definition.id, {
        ...definition,
        ...capability,
        status: capability.status ?? (capability.available ? 'ready' : 'not_installed'),
      }];
    })),
    limits: {
      maxBodyBytes: config.maxBodyBytes,
      timeoutMs: config.timeoutMs,
      maxConcurrent: config.maxConcurrent,
    },
  }));
}

export async function requireCompiler(name: CompilerId) {
  const capability = (await getCapabilities()).compilers[name];
  if (!capability?.available) {
    throw new ServiceError('COMPILER_UNAVAILABLE', capability?.reason ?? '编译器不可用', 503);
  }
  return capability;
}

// Mali GPU Shader Compiler Interface
import { join } from 'node:path';
import { config } from '../config.ts';
import { requireCompiler } from '../capabilities.ts';
import { ServiceError, validateShaders } from '../errors.ts';
import { runCommand } from '../process.ts';

// 支持的 Mali 核心以 capabilities 返回的实际工具列表为准。
export type MaliCore = string;

// 支持的API类型
export type MaliApiType = 'OpenGL ES' | 'Vulkan';

// 编译器配置选项
export interface MaliCompilerOptions {
  core?: MaliCore;
  api?: MaliApiType;
}

// Performance Report Schema Types
interface Producer {
  name: string;
  version: [number, number, number];
  build: string;
  documentation: string;
}

interface Pipeline {
  name: string;
  display_name: string;
  description: string;
}

interface Hardware {
  architecture: string;
  core: string;
  revision: string;
  pipelines?: Pipeline[];
}

interface Shader {
  api: string;
  type: string;
}

interface ShaderProperty {
  name: string;
  display_name: string;
  description: string;
  value: unknown;
}

interface ShaderCost {
  cycle_count: (number | null)[];
  bound_pipelines: (string | null)[];
}

interface ShaderPerformance {
  total_cycles: ShaderCost;
  shortest_path_cycles: ShaderCost;
  longest_path_cycles: ShaderCost;
  pipelines?: string[];
}

interface ShaderVariant {
  name: string;
  performance: ShaderPerformance;
  properties: ShaderProperty[];
}

interface VertexAttribute {
  location: number | null;
  symbol: string;
}

interface ShaderInfo {
  filename: string;
  hardware: Hardware;
  driver: string;
  shader: Shader;
  notes: string[];
  warnings: string[];
  properties: ShaderProperty[];
  variants: ShaderVariant[];
  attribute_streams?: {
    position?: VertexAttribute[];
    nonposition?: VertexAttribute[];
  };
}

interface PerformanceReport {
  schema: {
    name: string;
    version: number;
  };
  producer: Producer;
  shaders: ShaderInfo[];
}

interface CompilationResult {
  VS: PerformanceReport;
  FS: PerformanceReport;
}

/**
 * 编译单个着色器文件
 * @param shaderPath 着色器文件路径
 * @param options 编译选项
 * @returns 性能报告
 */
async function compileShader(
  shaderPath: string,
  options: MaliCompilerOptions,
): Promise<PerformanceReport> {
  const args = [
    '--format',
    'json',
    '-c',
    options.core!,
    options.api === 'Vulkan' ? '--vulkan' : '--opengles',
    shaderPath,
  ];
  const { code, stdout, stderr } = await runCommand(config.maliPath, args, {
    cwd: join(shaderPath, '..'),
  });
  let result;
  try {
    result = JSON.parse(stdout);
  } catch {
    throw new ServiceError('COMPILER_ERROR', stderr.trim() || 'Mali 编译器返回了无效的 JSON', 502);
  }
  if (result.schema?.name === 'error') {
    const messages = result.shaders?.flatMap((s: { errors?: string[] }) => s.errors ?? []) ?? [];
    throw new ServiceError(
      'COMPILE_FAILED',
      `Mali Offline Compiler Error: ${messages.join('\n') || '着色器编译失败'}`,
      422,
    );
  }
  if (code !== 0 || result.schema?.name !== 'performance' || !result.shaders?.length) {
    throw new ServiceError('COMPILER_ERROR', stderr.trim() || 'Mali 编译器未返回性能报告', 502);
  }
  // Successful reports may also carry compiler warnings on stderr.
  return result as PerformanceReport;
}

/**
 * Compiles OpenGL ES shaders using Mali Offline Compiler
 * @param vertexShader Path to vertex shader file
 * @param fragmentShader Path to fragment shader file
 * @returns Performance report for both vertex and fragment shaders
 */
export async function compileMali(
  vertexShader: string,
  fragmentShader: string,
  options: MaliCompilerOptions = { api: 'OpenGL ES', core: 'Immortalis-G925' },
): Promise<CompilationResult> {
  validateShaders(vertexShader, fragmentShader);
  const effective = { api: options.api ?? 'OpenGL ES', core: options.core ?? 'Immortalis-G925' };
  if (!['OpenGL ES', 'Vulkan'].includes(effective.api)) {
    throw new ServiceError('INVALID_REQUEST', '顶点/片段接口仅支持 OpenGL ES 和 Vulkan', 400);
  }
  const capability = await requireCompiler('mali');
  const coreInfo = capability.cores?.find((c) => c.core === effective.core);
  if (!coreInfo) {
    throw new ServiceError('INVALID_REQUEST', `不支持的Mali GPU核心类型: ${effective.core}`, 400);
  }
  if (!coreInfo.apis.includes(effective.api)) {
    throw new ServiceError('INVALID_REQUEST', `${effective.core}不支持${effective.api} API`, 400);
  }

  const tempDir = await Deno.makeTempDir({ prefix: 'offline-mali-' });
  try {
    const vertexPath = join(tempDir, 'shader.vert');
    const fragmentPath = join(tempDir, 'shader.frag');
    await Deno.writeTextFile(vertexPath, vertexShader);
    await Deno.writeTextFile(fragmentPath, fragmentShader);
    // Wait for both children before removing the files, including failure paths.
    const reports = await Promise.allSettled([
      compileShader(vertexPath, effective),
      compileShader(fragmentPath, effective),
    ]);
    const [vs, fs] = reports;
    if (vs.status === 'rejected') throw vs.reason;
    if (fs.status === 'rejected') throw fs.reason;
    return { VS: vs.value, FS: fs.value };
  } finally {
    await Deno.remove(tempDir, { recursive: true });
  }
}

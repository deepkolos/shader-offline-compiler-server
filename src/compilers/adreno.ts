import { join } from 'node:path';
import { adrenoArchitectures, adrenoCommand, requireCompiler } from '../capabilities.ts';
import { ServiceError, validateShaders } from '../errors.ts';
import { runCommand } from '../process.ts';
import type { ShaderStatistics } from '../types.ts';
// 支持的GPU架构类型
export type AdrenoArch =
  | 'a608'
  | 'a640'
  | 'a650'
  | 'a660'
  | 'a690'
  | 'a730'
  | 'a740' // 也称为 c510 或 c511
  | 'a741' // 也称为 c512
  | 'a750' // 也称为 c520
  | 'c510'
  | 'c511'
  | 'c512'
  | 'c520';

// 支持的API类型
export type ApiType = 'OpenGLES';

// 编译器配置接口
export interface CompilerOptions {
  arch?: AdrenoArch;
  api?: ApiType;
  entryPoint?: string;
  args?: string[];
}

// 编译结果接口
interface CompileResult {
  success: boolean;
  message: string;
  output?: string;
  error?: string;
  statistics?: ShaderStages;
  errorCode?: string;
  status?: number;
}

/**
 * 解析Adreno离线编译器输出的着色器统计信息
 * @param output - 编译器输出文本
 * @returns 解析后的着色器统计信息
 */
interface ShaderStages {
  VS?: ShaderStatistics;
  FS?: ShaderStatistics;
  BindingVS?: ShaderStatistics;
}

export function parseAdrenoOutput(output: string): ShaderStages {
  const result: ShaderStages = {};
  let currentStage: keyof ShaderStages | null = null;
  let currentStats: ShaderStatistics | null = null;

  // 创建新的统计信息对象
  const createNewStats = (): ShaderStatistics => ({
    totalInstructionCount: 0,
    aluInstruction32BitCount: 0,
    aluInstruction16BitCount: 0,
    complexInstruction32BitCount: 0,
    complexInstruction16BitCount: 0,
    flowControlInstructionCount: 0,
    barrierAndFenceInstructionCount: 0,
    shortLatencySyncInstructionCount: 0,
    longLatencySyncInstructionCount: 0,
    textureReadInstructionCount: 0,
    memoryReadInstructionCount: 0,
    memoryWriteInstructionCount: 0,
    miscellaneousInstructionCount: 0,
    fullPrecisionRegisterFootprintPerShaderInstance: 0,
    halfPrecisionRegisterFootprintPerShaderInstance: 0,
    overallRegisterFootprintPerShaderInstance: 0,
    scratchMemoryUsagePerShaderInstance: 0,
    loopCount: 0,
    outputComponentCount: 0,
    inputComponentCount: 0,
    aluFiberOccupancyPercentage: 0,
  });

  // 按行分割输出文本
  const lines = output.split('\n');

  // 定义一个辅助函数来从行中提取数值
  const extractNumber = (line: string): number => {
    const match = line.match(/:\s*(\d+)/);
    return match ? parseInt(match[1], 10) : 0;
  };

  // 遍历每一行并提取相关信息
  for (const line of lines) {
    const trimmedLine = line.trim();

    // 检查着色器阶段标记
    if (trimmedLine.startsWith('============ Shader Stats')) {
      // 保存当前阶段的统计信息
      if (currentStage && currentStats) {
        result[currentStage] = currentStats;
      }

      // 确定新的着色器阶段
      if (/Shader Stats VS =/.test(trimmedLine)) {
        currentStage = 'VS';
        currentStats = createNewStats();
      } else if (trimmedLine.includes('FS ============')) {
        currentStage = 'FS';
        currentStats = createNewStats();
      } else if (trimmedLine.includes('BINNING VS ============')) {
        currentStage = 'BindingVS';
        currentStats = createNewStats();
      }
      continue;
    }

    // 如果没有当前统计对象，跳过该行
    if (!currentStats) continue;

    // 提取各类统计信息
    if (trimmedLine.startsWith('Total instruction count')) {
      currentStats.totalInstructionCount += extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('ALU instruction count - 32 bit')) {
      currentStats.aluInstruction32BitCount += extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('ALU instruction count - 16 bit')) {
      currentStats.aluInstruction16BitCount += extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Complex instruction count - 32 bit')) {
      currentStats.complexInstruction32BitCount += extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Complex instruction count - 16 bit')) {
      currentStats.complexInstruction16BitCount += extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Flow control instruction count')) {
      currentStats.flowControlInstructionCount += extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Barrier and fence Instruction count')) {
      currentStats.barrierAndFenceInstructionCount += extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Short latency sync instruction count')) {
      currentStats.shortLatencySyncInstructionCount += extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Long latency sync instruction count')) {
      currentStats.longLatencySyncInstructionCount += extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Texture read instruction count')) {
      currentStats.textureReadInstructionCount += extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Memory read instruction count')) {
      currentStats.memoryReadInstructionCount += extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Memory write instruction count')) {
      currentStats.memoryWriteInstructionCount += extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Miscellaneous instruction count')) {
      currentStats.miscellaneousInstructionCount += extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Full precision register footprint per shader instance')) {
      currentStats.fullPrecisionRegisterFootprintPerShaderInstance = extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Half precision register footprint per shader instance')) {
      currentStats.halfPrecisionRegisterFootprintPerShaderInstance = extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Overall register footprint per shader instance')) {
      currentStats.overallRegisterFootprintPerShaderInstance = extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Scratch memory usage per shader instance')) {
      currentStats.scratchMemoryUsagePerShaderInstance = extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Loop count')) {
      currentStats.loopCount = extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Output component count')) {
      currentStats.outputComponentCount = extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('Input component count')) {
      currentStats.inputComponentCount = extractNumber(trimmedLine);
    } else if (trimmedLine.startsWith('ALU fiber occupancy percentage')) {
      currentStats.aluFiberOccupancyPercentage = extractNumber(trimmedLine);
    }
  }

  // 保存最后一个阶段的统计信息
  if (currentStage && currentStats) {
    result[currentStage] = currentStats;
  }

  return result;
}

/**
 * Adreno GPU shader编译函数
 * @param vertexCode - 顶点着色器代码
 * @param fragmentCode - 片段着色器代码
 * @param options - 编译器配置选项
 * @returns 编译结果
 */
export async function compileAdreno(
  vertexCode: string,
  fragmentCode: string,
  options: CompilerOptions = {},
): Promise<CompileResult> {
  let tempDir: string | undefined;
  try {
    validateShaders(vertexCode, fragmentCode);
    const arch = options.arch ?? 'a730';
    if (!adrenoArchitectures.includes(arch)) {
      throw new ServiceError('INVALID_REQUEST', '不支持的 Adreno GPU 架构', 400);
    }
    const api = options.api ?? 'OpenGLES';
    if (api !== 'OpenGLES') {
      throw new ServiceError('INVALID_REQUEST', 'Adreno 顶点/片段 GLSL 接口仅支持 OpenGLES', 400);
    }
    const entryPoint = options.entryPoint ?? 'main';
    if (entryPoint !== 'main') {
      throw new ServiceError('INVALID_REQUEST', 'OpenGLES 入口点必须是 main', 400);
    }
    if (options.args !== undefined && (!Array.isArray(options.args) || options.args.length)) {
      throw new ServiceError('INVALID_REQUEST', '不支持透传 args，请使用命名编译选项', 400);
    }
    await requireCompiler('adreno');
    tempDir = await Deno.makeTempDir({ prefix: 'offline-adreno-' });
    const vertexPath = join(tempDir, 'shader.vert');
    const fragmentPath = join(tempDir, 'shader.frag');
    await Deno.writeTextFile(vertexPath, vertexCode);
    await Deno.writeTextFile(fragmentPath, fragmentCode);
    // Relative paths resolve inside the isolated cwd on both Windows and Wine.
    // Passing POSIX absolute paths to Windows AOC would require winepath conversion.
    const cmd = adrenoCommand([`-arch=${arch}`, `-api=${api}`, 'shader.vert', 'shader.frag']);
    const { code, stdout, stderr } = await runCommand(cmd.command, cmd.args, {
      cwd: tempDir,
      env: cmd.env,
    });
    if (code !== 0 || !stdout.includes('Compilation succeeded.')) {
      throw new ServiceError(
        'COMPILE_FAILED',
        (stderr + '\n' + stdout).trim() || `AOC 退出码 ${code}`,
        422,
      );
    }
    return {
      success: true,
      message: '编译成功',
      output: stdout,
      statistics: parseAdrenoOutput(stdout),
    };
  } catch (error) {
    const failure = error instanceof ServiceError
      ? error
      : new ServiceError('INTERNAL_ERROR', '编译过程出错');
    return {
      success: false,
      message: '编译失败',
      error: failure.message,
      errorCode: failure.code,
      status: failure.status,
    };
  } finally {
    if (tempDir) await Deno.remove(tempDir, { recursive: true });
  }
}

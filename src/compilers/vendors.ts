import { join } from 'node:path';
import { config } from '../config.ts';
import { requireCompiler } from '../capabilities.ts';
import { compilerDefinition, type VendorCompilerId } from '../compiler-catalog.ts';
import { ServiceError, validateShaders } from '../errors.ts';
import { runCommand } from '../process.ts';
import {
  compilePair,
  csvMetrics,
  executableCommand,
  generatedOutputs,
  type StageReport,
  type VendorReport,
} from '../vendors/runtime.ts';

export interface VendorOptions {
  api?: string;
  target?: string;
}

async function execute(path: string, args: string[], cwd: string) {
  const cmd = executableCommand(path, args);
  return await runCommand(cmd.command, cmd.args, { env: cmd.env, cwd });
}

function compileError(stdout: string, stderr: string): never {
  throw new ServiceError(
    'COMPILE_FAILED',
    (stderr + '\n' + stdout).trim() || '厂商编译器未生成有效报告',
    422,
  );
}

function withLog(
  stage: 'vertex' | 'fragment',
  metrics: StageReport['metrics'],
  outputs: StageReport['outputs'],
  log: string,
): StageReport {
  return {
    stage,
    metrics,
    outputs: [
      ...outputs,
      ...(log.trim() ? [{ name: '编译器输出', kind: 'log', text: log.trim() }] : []),
    ],
  };
}

async function compileAmd(vertex: string, fragment: string, target: string) {
  return await compilePair(async (directory, stage) => {
    const name = stage === 'vertex' ? 'shader.vert' : 'shader.frag';
    await Deno.writeTextFile(join(directory, name), stage === 'vertex' ? vertex : fragment);
    const output = await execute(config.rgaPath, [
      '-s',
      'vk-offline',
      '--asic',
      target,
      stage === 'vertex' ? '--vert' : '--frag',
      name,
      '--analysis',
      'statistics.csv',
      '--isa',
      'shader.isa',
      '--livereg',
      'registers.txt',
      '--cfg',
      'control-flow.dot',
    ], directory);
    if (
      /GLIBC(?:XX)?_[\d.]+.*not found|error while loading shared libraries/i.test(output.stderr)
    ) {
      throw new ServiceError(
        'COMPILER_UNAVAILABLE',
        'RGA 编译器系统库不兼容；请使用 Ubuntu 24.04 的 vendors 镜像。' + output.stderr.trim(),
        503,
      );
    }
    const reports = await generatedOutputs(directory, ['.csv', '.isa', '.txt', '.dot']);
    if (
      output.code !== 0 || !reports.some((report) =>
        report.name.endsWith('.isa') && report.text?.trim()
      ) || !reports.some((report) => report.name.endsWith('.csv') && report.text?.trim())
    ) compileError(output.stdout, output.stderr);
    const metrics = Object.assign(
      {},
      ...reports.filter((report) => report.name.endsWith('.csv') && /statistics/.test(report.name))
        .map((report) => csvMetrics(report.text ?? '')),
    );
    return withLog(stage, metrics, reports, output.stdout + '\n' + output.stderr);
  });
}

export async function compileVendor(
  compiler: VendorCompilerId,
  vertex: string,
  fragment: string,
  options: VendorOptions = {},
): Promise<VendorReport> {
  const definition = compilerDefinition(compiler);
  if (!definition) throw new ServiceError('NOT_FOUND', '编译器不存在', 404);
  validateShaders(vertex, fragment);
  const capability = await requireCompiler(compiler);
  const api = options.api ?? capability.apis[0];
  if (!capability.apis.includes(api)) {
    throw new ServiceError('INVALID_REQUEST', `${definition.label} 当前后端不支持 ${api}`, 400);
  }
  const target = options.target ?? capability.defaultTarget ?? 'default';
  if (!capability.architectures?.includes(target)) {
    throw new ServiceError(
      'INVALID_REQUEST',
      `不支持的 ${definition.label} GPU 目标: ${target}`,
      400,
    );
  }
  const result = await compileAmd(vertex, fragment, target);
  return {
    compiler,
    api,
    target,
    analysisKind: definition.analysisKind,
    language: definition.language,
    notes: capability.note ? [capability.note] : [],
    ...result,
  };
}

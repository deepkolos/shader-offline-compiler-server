import { join } from 'node:path';
import { config } from '../config.ts';
import { ServiceError } from '../errors.ts';
import { runCommand } from '../process.ts';

export interface StageReport {
  stage: 'vertex' | 'fragment';
  metrics: Record<string, number | string | boolean | null>;
  outputs: { name: string; kind: string; text?: string; data?: unknown }[];
}
export interface VendorReport {
  compiler: string;
  api: string;
  target: string;
  analysisKind: string;
  language: string;
  notes: string[];
  VS: StageReport;
  FS: StageReport;
}

export function wineEnvironment(): Record<string, string> {
  return {
    WINEPREFIX: config.winePrefix,
    WINEARCH: 'win64',
    WINEDEBUG: Deno.env.get('WINEDEBUG') ?? '-all',
    MVK_CONFIG_LOG_LEVEL: Deno.env.get('MVK_CONFIG_LOG_LEVEL') ?? '0',
    WINEDLLOVERRIDES: Deno.env.get('WINEDLLOVERRIDES') ?? 'winemenubuilder.exe=d',
  };
}

export function executableCommand(path: string, args: string[]) {
  const wine = Deno.build.os !== 'windows' && /\.exe$/i.test(path);
  return {
    command: wine ? config.winePath : path,
    args: wine ? [path, ...args] : args,
    env: wine ? wineEnvironment() : undefined,
  };
}

let wineInitialization: Promise<void> | undefined;
async function initializeWine() {
  await Deno.mkdir(config.winePrefix, { recursive: true });
  try {
    await Deno.stat(join(config.winePrefix, 'system.reg'));
    await Deno.stat(join(config.winePrefix, 'drive_c', 'windows', 'system32', 'kernel32.dll'));
    return;
  } catch (error) {
    if (!(error instanceof Deno.errors.NotFound)) throw error;
  }
  const result = await runCommand(config.winePath, ['wineboot', '-u'], {
    env: wineEnvironment(),
    timeoutMs: Math.max(60000, config.timeoutMs),
  });
  if (result.code !== 0) {
    throw new ServiceError('COMPILER_UNAVAILABLE', 'Wine Windows 环境初始化失败', 503);
  }
}
export async function prepareExecutable(path: string) {
  if (Deno.build.os !== 'windows' && /\.exe$/i.test(path)) {
    await (wineInitialization ??= initializeWine());
  }
}

export async function readTextBounded(path: string): Promise<string> {
  const stat = await Deno.lstat(path);
  if (!stat.isFile || stat.size > config.maxOutputBytes) {
    throw new ServiceError('OUTPUT_TOO_LARGE', '编译报告超过大小限制或不是普通文件', 502);
  }
  return await Deno.readTextFile(path);
}

export async function generatedOutputs(directory: string, extensions: string[]) {
  const outputs: StageReport['outputs'] = [];
  let bytes = 0;
  for await (const entry of Deno.readDir(directory)) {
    if (!entry.isFile || !extensions.some((extension) => entry.name.endsWith(extension))) continue;
    const text = await readTextBounded(join(directory, entry.name));
    bytes += new TextEncoder().encode(text).length;
    if (bytes > config.maxOutputBytes) {
      throw new ServiceError('OUTPUT_TOO_LARGE', '编译报告总大小超过限制', 502);
    }
    const kind = /\.(isa|disasm|asm)$/.test(entry.name)
      ? 'isa'
      : /\.(prof|csv|json)$/.test(entry.name)
      ? 'statistics'
      : /\.ll$/.test(entry.name)
      ? 'ir'
      : 'report';
    let data: unknown;
    if (entry.name.endsWith('.json')) {
      try {
        data = JSON.parse(text);
      } catch {
        throw new ServiceError('COMPILER_ERROR', '编译器返回了无效的 JSON 报告', 502);
      }
    }
    outputs.push({ name: entry.name, kind, text, ...(data === undefined ? {} : { data }) });
  }
  return outputs.sort((a, b) => a.name.localeCompare(b.name));
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (char === ',' && !quoted) {
      row.push(field);
      field = '';
    } else if (char === '\n' && !quoted) {
      row.push(field.replace(/\r$/, ''));
      if (row.some(Boolean)) rows.push(row);
      row = [];
      field = '';
    } else field += char;
  }
  if (field || row.length) {
    row.push(field.replace(/\r$/, ''));
    rows.push(row);
  }
  return rows;
}

export function csvMetrics(text: string): StageReport['metrics'] {
  const [head = [], row = []] = parseCsv(text);
  return Object.fromEntries(
    head.map((key, i) => {
      const value = row[i] ?? '';
      return [key.trim(), /^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : value];
    }).filter(([key]) => key),
  );
}

export async function compilePair<T>(
  callback: (directory: string, stage: 'vertex' | 'fragment') => Promise<T>,
) {
  const directory = await Deno.makeTempDir({ prefix: 'offline-vendor-' });
  try {
    const vsDir = join(directory, 'vertex'), fsDir = join(directory, 'fragment');
    await Deno.mkdir(vsDir);
    await Deno.mkdir(fsDir);
    const [vs, fs] = await Promise.allSettled([
      callback(vsDir, 'vertex'),
      callback(fsDir, 'fragment'),
    ]);
    if (vs.status === 'rejected') throw vs.reason;
    if (fs.status === 'rejected') throw fs.reason;
    return { VS: vs.value, FS: fs.value };
  } finally {
    await Deno.remove(directory, { recursive: true });
  }
}

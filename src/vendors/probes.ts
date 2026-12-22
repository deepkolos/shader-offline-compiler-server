import { config } from '../config.ts';
import type { CompilerCapability } from '../capabilities.ts';
import { runCommand } from '../process.ts';
import { executableCommand, prepareExecutable } from './runtime.ts';

async function execute(path: string, args: string[]) {
  await prepareExecutable(path);
  const cmd = executableCommand(path, args);
  return await runCommand(cmd.command, cmd.args, { env: cmd.env });
}
const unavailable = (
  apis: string[],
  reason: string,
  status = 'not_installed',
): CompilerCapability => ({ available: false, apis, reason, status });

export async function probeRga(): Promise<CompilerCapability> {
  try {
    const version = await execute(config.rgaPath, ['--version']);
    let list = await execute(config.rgaPath, ['-s', 'vk-offline', '--list-asics']);
    // A cold RGA launch may not return its target list yet. Retry metadata once.
    if (list.code !== 0 || !/^gfx[\da-z]+\s*\(/m.test(list.stdout)) {
      list = await execute(config.rgaPath, ['-s', 'vk-offline', '--list-asics']);
    }
    if (Deno.build.os === 'linux') {
      const helper = config.rgaPath.replace(/[/\\][^/\\]+$/, '') + '/utils/amdllpc';
      try {
        await Deno.stat(helper);
        const linked = await runCommand(helper, ['--help']);
        if (
          /GLIBC(?:XX)?_[\d.]+.*not found|error while loading shared libraries/.test(linked.stderr)
        ) throw new Error('RGA amdllpc 系统库不兼容，需要 Ubuntu 24.04');
      } catch (error) {
        if (!(error instanceof Deno.errors.NotFound)) throw error;
      }
    }
    const text = list.stdout + list.stderr;
    const architectures = [
      ...new Set([...text.matchAll(/^(gfx[\da-z]+)\s*\(/gm)].map((match) => match[1])),
    ];
    if (!architectures.length || list.code !== 0) {
      throw new Error('RGA 未返回 Vulkan Offline GPU 列表');
    }
    return {
      available: true,
      apis: ['Vulkan'],
      architectures,
      defaultTarget: architectures.includes('gfx1100') ? 'gfx1100' : architectures[0],
      version: (version.stdout + version.stderr).match(/Version:\s*([\d.]+)/i)?.[1],
      note: '使用 Vulkan Offline 静态编译器；结果用于估算，GPU 型号来自当前 RGA。',
    };
  } catch (error) {
    return unavailable(
      ['Vulkan'],
      `AMD RGA 不可用：${
        error instanceof Error ? error.message : String(error)
      }。设置 RGA_PATH；Linux 新版建议 Ubuntu 24.04。`,
    );
  }
}

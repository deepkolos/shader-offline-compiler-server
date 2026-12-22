import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const userHome = Deno.env.get('HOME') ?? Deno.env.get('USERPROFILE') ?? projectRoot;
const vendorTools = Deno.env.get('VENDOR_TOOLS_DIR') ??
  resolve(
    userHome,
    ...(Deno.build.os === 'darwin' ? ['Library', 'Caches'] : ['.cache']),
    'shader-offline-compiler-server',
    'vendor-tools',
  );

function integer(name: string, fallback: number, max = 2 ** 31 - 1): number {
  const raw = Deno.env.get(name);
  const value = raw === undefined ? fallback : Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new Error(`${name} must be an integer between 1 and ${max}`);
  }
  return value;
}

export const config = {
  host: Deno.env.get('HOST') ?? '0.0.0.0',
  port: integer('PORT', 8080, 65535),
  timeoutMs: integer('COMPILE_TIMEOUT_MS', 30000),
  maxBodyBytes: integer('MAX_BODY_BYTES', 1024 * 1024),
  maxConcurrent: integer('MAX_CONCURRENT_COMPILES', 2),
  maxOutputBytes: 4 * 1024 * 1024,
  maliPath: resolve(
    projectRoot,
    Deno.env.get('MALIOC_PATH') ?? resolve(vendorTools, 'mali', 'mali_offline_compiler', 'malioc'),
  ),
  adrenoPath: resolve(
    projectRoot,
    Deno.env.get('AOC_PATH') ?? resolve(vendorTools, 'adreno', 'aoc.exe'),
  ),
  winePath: Deno.env.get('WINE_PATH') ?? 'wine',
  vendorTools,
  rgaPath: Deno.env.get('RGA_PATH') ??
    (Deno.build.os === 'linux'
      ? resolve(vendorTools, 'rga-2.15.0.30', 'rga')
      : resolve(vendorTools, 'rga-windows', 'rga.exe')),
  winePrefix: resolve(
    projectRoot,
    Deno.env.get('WINEPREFIX') ||
      (Deno.build.os === 'darwin'
        ? resolve(
          userHome,
          'Library',
          'Application Support',
          'shader-offline-compiler-server',
          'wine',
        )
        : resolve(userHome, '.cache', 'shader-offline-compiler-server', 'wine')),
  ),
  corsOrigins: (Deno.env.get('CORS_ORIGINS') ?? '').split(',').map((x) => x.trim()).filter(Boolean),
};

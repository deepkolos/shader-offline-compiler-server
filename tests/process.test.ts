import { assertEquals, assertRejects } from './assert.ts';
import { runCommand } from '../src/process.ts';
import { ServiceError } from '../src/errors.ts';
import { config } from '../src/config.ts';

Deno.test('process keeps successful stderr diagnostics and nonzero exit codes', async () => {
  const ok = await runCommand(Deno.execPath(), [
    'eval',
    "console.log('report'); console.error('warning')",
  ]);
  assertEquals(ok.code, 0);
  assertEquals(ok.stdout.trim(), 'report');
  assertEquals(ok.stderr.trim(), 'warning');
  const failed = await runCommand(Deno.execPath(), ['eval', 'Deno.exit(7)']);
  assertEquals(failed.code, 7);
});
Deno.test('process kills timed out children and drains streams', async () => {
  await assertRejects(
    () =>
      runCommand(Deno.execPath(), [
        'eval',
        'setInterval(() => {}, 1000); await new Promise(() => {})',
      ], { timeoutMs: 100 }),
    ServiceError,
    '超时',
  );
});
Deno.test('process rejects oversized output', async () => {
  await assertRejects(
    () =>
      runCommand(Deno.execPath(), [
        'eval',
        `console.log('x'.repeat(${config.maxOutputBytes + 1}))`,
      ]),
    ServiceError,
    '超过限制',
  );
});
Deno.test('process reports unavailable executable as service error', async () => {
  await assertRejects(
    () => runCommand('/nonexistent/offline-compiler', []),
    ServiceError,
    '无法启动',
  );
});

Deno.test('process forwards environment overrides to the child', async () => {
  const result = await runCommand(Deno.execPath(), [
    'eval',
    "console.log(Deno.env.get('OFFLINE_COMPILER_TEST_ENV'))",
  ], { env: { OFFLINE_COMPILER_TEST_ENV: 'isolated-child' } });
  assertEquals(result.stdout.trim(), 'isolated-child');
});

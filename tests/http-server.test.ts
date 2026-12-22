import { assertEquals, assertMatch } from './assert.ts';
import { createHandler } from '../src/http-server.ts';
import { config } from '../src/config.ts';
import { type Capabilities } from '../src/capabilities.ts';
import { ServiceError } from '../src/errors.ts';

const capabilities: Capabilities = {
  platform: { os: 'linux', arch: 'x86_64' },
  compilers: {
    mali: { available: true, apis: ['OpenGL ES'] },
    adreno: { available: false, apis: ['OpenGLES'] },
  },
  limits: {
    maxBodyBytes: config.maxBodyBytes,
    timeoutMs: config.timeoutMs,
    maxConcurrent: config.maxConcurrent,
  },
};
const body = { vertexCode: 'void main() {}', fragmentCode: 'void main() {}' };
const dependencies = {
  compileMali: () => Promise.resolve({ VS: {}, FS: {} } as any),
  compileAdreno: () =>
    Promise.resolve({
      success: false,
      message: '编译失败',
      error: 'Wine unavailable',
      errorCode: 'COMPILER_UNAVAILABLE',
      status: 503,
    }),
  getCapabilities: () => Promise.resolve(capabilities),
};
const request = (path: string, input: unknown = body) =>
  new Request(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });

Deno.test('HTTP canonical and legacy Mali endpoints preserve result and request ID', async () => {
  const handler = createHandler(dependencies);
  for (const path of ['/api/v1/compile/mali', '/compile-mali']) {
    const response = await handler(request(path));
    const data = await response.json();
    assertEquals(response.status, 200);
    assertEquals(data.success, true);
    assertEquals(data.result, { VS: {}, FS: {} });
    assertMatch(data.requestId, /^[0-9a-f-]{36}$/);
    assertEquals(response.headers.get('X-Request-Id'), data.requestId);
  }
});
Deno.test('HTTP never wraps failed Adreno compilation as success', async () => {
  const handler = createHandler(dependencies);
  for (const path of ['/api/v1/compile/adreno', '/compile']) {
    const response = await handler(request(path));
    const data = await response.json();
    assertEquals(response.status, 503);
    assertEquals(data.success, false);
    assertEquals(data.errorCode, 'COMPILER_UNAVAILABLE');
    assertEquals(data.result, undefined);
  }
});
Deno.test('HTTP rejects malformed shapes and option types before compilation', async () => {
  const handler = createHandler(dependencies);
  for (
    const input of [null, [], {}, { ...body, vertexCode: 12 }, { ...body, fragmentCode: '  ' }, {
      ...body,
      core: 4,
    }, { ...body, unexpected: true }]
  ) {
    assertEquals((await handler(request('/compile-mali', input))).status, 400);
  }
  const invalid = await handler(
    new Request('http://localhost/compile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    }),
  );
  assertEquals(invalid.status, 400);
  assertEquals((await invalid.json()).errorCode, 'INVALID_JSON');
  assertEquals(
    (await handler(new Request('http://localhost/compile', { method: 'POST', body: '{}' }))).status,
    415,
  );
});
Deno.test('HTTP bounds actual streamed body size without Content-Length', async () => {
  const handler = createHandler(dependencies);
  const oversized = await handler(
    new Request('http://localhost/compile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(config.maxBodyBytes + 1));
          controller.close();
        },
      }),
    }),
  );
  assertEquals(oversized.status, 413);
});
Deno.test('HTTP method, preflight, missing route and static asset handling', async () => {
  const handler = createHandler(dependencies);
  const wrong = await handler(new Request('http://localhost/compile'));
  assertEquals(wrong.status, 405);
  assertEquals(wrong.headers.get('Allow'), 'POST, OPTIONS');
  const options = await handler(new Request('http://localhost/compile', { method: 'OPTIONS' }));
  assertEquals(options.status, 204);
  assertEquals(options.headers.get('Access-Control-Allow-Methods'), 'POST, OPTIONS');
  assertEquals((await handler(request('/'))).status, 405);
  assertEquals((await handler(new Request('http://localhost/aoc.exe'))).status, 404);
  const html = await handler(new Request('http://localhost/'));
  assertEquals(html.status, 200);
  assertEquals(html.headers.get('Content-Type'), 'text/html; charset=utf-8');
  assertEquals((await handler(new Request('http://localhost/', { method: 'HEAD' }))).body, null);
  const spec = await (await handler(new Request('http://localhost/api/v1/openapi.json'))).json();
  assertEquals(spec.openapi, '3.0.3');
});
Deno.test('HTTP liveness and readiness differ when compilers are unavailable', async () => {
  const handler = createHandler({
    ...dependencies,
    getCapabilities: () =>
      Promise.resolve({
        ...capabilities,
        compilers: { mali: { available: false, apis: [] }, adreno: { available: false, apis: [] } },
      }),
  });
  assertEquals((await handler(new Request('http://localhost/healthz'))).status, 200);
  const ready = await handler(new Request('http://localhost/readyz'));
  assertEquals(ready.status, 503);
  assertEquals((await ready.json()).errorCode, 'COMPILER_UNAVAILABLE');
  assertEquals((await handler(new Request('http://localhost/api/v1/capabilities'))).status, 200);
});
Deno.test('HTTP propagates shader diagnostics and timeouts with correct statuses', async () => {
  for (const [code, status] of [['COMPILE_FAILED', 422], ['COMPILE_TIMEOUT', 504]] as const) {
    const handler = createHandler({
      ...dependencies,
      compileMali: () => Promise.reject(new ServiceError(code, 'diagnostic', status)),
    });
    const response = await handler(request('/compile-mali'));
    assertEquals(response.status, status);
    assertEquals((await response.json()).error, 'diagnostic');
  }
});
Deno.test('HTTP rejects excess concurrency and releases capacity on failure', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => release = resolve);
  const handler = createHandler({
    ...dependencies,
    compileMali: async () => {
      await gate;
      throw new ServiceError('COMPILE_FAILED', 'invalid shader', 422);
    },
  });
  const running = Array.from(
    { length: config.maxConcurrent },
    () => handler(request('/compile-mali')),
  );
  // Each handler consumes its body before acquiring a compile slot.
  await new Promise((resolve) => setTimeout(resolve, 10));
  const busy = await handler(request('/compile-mali'));
  assertEquals(busy.status, 429);
  assertEquals(busy.headers.get('Retry-After'), '1');
  release();
  await Promise.all(running);
  assertEquals((await handler(request('/compile-mali'))).status, 422);
});

Deno.test('HTTP AMD endpoint returns the shared envelope', async () => {
  const result = {
    compiler: 'amd',
    api: 'Vulkan',
    target: 'gfx1100',
    language: 'GLSL',
    analysisKind: 'performance',
    notes: [],
    VS: { stage: 'vertex', metrics: { Instructions: 0 }, outputs: [] },
    FS: { stage: 'fragment', metrics: {}, outputs: [] },
  };
  const handler = createHandler({
    ...dependencies,
    compileVendor: () => Promise.resolve(result as any),
  });
  const response = await handler(
    request('/api/v1/compile/amd', { ...body, target: 'gfx1100' }),
  );
  assertEquals(response.status, 200);
  assertEquals((await response.json()).result, result);
});
Deno.test('HTTP removed vendor and profile routes return 404', async () => {
  const handler = createHandler(dependencies);
  for (const id of ['powervr', 'apple', 'samsung', 'intel', 'nvidia', 'vivante']) {
    assertEquals((await handler(request(`/api/v1/compile/${id}`))).status, 404);
  }
  assertEquals(
    (await handler(new Request('http://localhost/api/v1/profiles/samsung'))).status,
    404,
  );
  assertEquals((await handler(request('/api/v1/profiles/samsung/query'))).status, 404);
});
Deno.test('HTTP vendor request types and CLI passthrough are rejected', async () => {
  const handler = createHandler(dependencies);
  for (
    const input of [{ ...body, target: 12 }, { ...body, args: ['-p', '/etc'] }, {
      ...body,
      metalVersion: false,
    }]
  ) {
    assertEquals((await handler(request('/api/v1/compile/amd', input))).status, 400);
  }
});
Deno.test('OpenAPI describes only GLSL compiler endpoints', async () => {
  const handler = createHandler(dependencies);
  const spec = await (await handler(new Request('http://localhost/api/v1/openapi.json'))).json();
  for (const id of ['mali', 'adreno', 'amd']) {
    assertEquals(spec.paths[`/api/v1/compile/${id}`].post.description.includes('GLSL'), true);
  }
  for (const id of ['powervr', 'apple', 'samsung', 'intel', 'nvidia', 'vivante']) {
    assertEquals(spec.paths[`/api/v1/compile/${id}`], undefined);
  }
  assertEquals(spec.paths['/api/v1/profiles/samsung'], undefined);
});

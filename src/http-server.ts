import { join } from 'node:path';
import { compileAdreno } from './compilers/adreno.ts';
import { compileMali, type MaliApiType, type MaliCore } from './compilers/mali.ts';
import { config, projectRoot } from './config.ts';
import { getCapabilities } from './capabilities.ts';
import { ServiceError, validateShaders } from './errors.ts';
import { openApi } from './openapi.ts';
import { compileVendor } from './compilers/vendors.ts';
import { compilerCatalog, type CompilerId, type VendorCompilerId } from './compiler-catalog.ts';

const compileRoutes = new Map<string, CompilerId>([
  ...compilerCatalog.map((compiler) =>
    [`/api/v1/compile/${compiler.id}`, compiler.id] as [string, CompilerId]
  ),
  ['/compile-mali', 'mali'],
  ['/compile', 'adreno'],
]);
const staticRoutes = new Map([
  ['/', ['index.html', 'text/html']],
  ['/api.html', ['api.html', 'text/html']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/styles.css', ['styles.css', 'text/css']],
]);

async function readBody(request: Request): Promise<Record<string, unknown>> {
  if (
    request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
  ) {
    throw new ServiceError('UNSUPPORTED_MEDIA_TYPE', 'Content-Type 必须为 application/json', 415);
  }
  const declared = Number(request.headers.get('content-length'));
  if (declared > config.maxBodyBytes) {
    throw new ServiceError('PAYLOAD_TOO_LARGE', '请求体超过大小限制', 413);
  }
  if (!request.body) throw new ServiceError('INVALID_JSON', '请求体必须是 JSON 对象', 400);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > config.maxBodyBytes) {
        await reader.cancel();
        throw new ServiceError('PAYLOAD_TOO_LARGE', '请求体超过大小限制', 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ServiceError('INVALID_JSON', '请求体不是有效的 JSON', 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ServiceError('INVALID_REQUEST', '请求体必须是 JSON 对象', 400);
  }
  return body;
}

function validateBody(body: Record<string, unknown>, compiler: string) {
  validateShaders(body.vertexCode, body.fragmentCode);
  const allowed = compiler === 'mali'
    ? ['vertexCode', 'fragmentCode', 'core', 'api']
    : compiler === 'adreno'
    ? ['vertexCode', 'fragmentCode', 'arch', 'api', 'entryPoint', 'args']
    : ['vertexCode', 'fragmentCode', 'target', 'api'];
  for (const key of Object.keys(body)) {
    if (!allowed.includes(key)) throw new ServiceError('INVALID_REQUEST', `未知参数: ${key}`, 400);
    if (!['vertexCode', 'fragmentCode', 'args'].includes(key) && typeof body[key] !== 'string') {
      throw new ServiceError('INVALID_REQUEST', `${key} 必须是字符串`, 400);
    }
  }
}

const defaultDependencies = {
  compileMali,
  compileAdreno,
  getCapabilities,
  compileVendor,
};
export function createHandler(overrides: Partial<typeof defaultDependencies> = {}) {
  const deps = { ...defaultDependencies, ...overrides };
  let active = 0;
  return async function handleRequest(request: Request): Promise<Response> {
    const requestId = crypto.randomUUID();
    const headers = new Headers({
      'X-Request-Id': requestId,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
    });
    const origin = request.headers.get('origin');
    if (origin && (config.corsOrigins.includes('*') || config.corsOrigins.includes(origin))) {
      headers.set('Access-Control-Allow-Origin', config.corsOrigins.includes('*') ? '*' : origin);
      headers.set('Access-Control-Expose-Headers', 'X-Request-Id');
    }
    const json = (body: unknown, status = 200) => {
      headers.set('Content-Type', 'application/json; charset=utf-8');
      return new Response(JSON.stringify(body), { status, headers });
    };
    const success = (result: unknown, message = '请求成功') =>
      json({ success: true, message, result, requestId });
    try {
      const pathname = new URL(request.url).pathname;
      const compiler = compileRoutes.get(pathname);
      const staticFile = staticRoutes.get(pathname);
      const known = compiler || staticFile ||
        ['/healthz', '/readyz', '/api/v1/capabilities', '/api/v1/openapi.json'].includes(pathname);
      if (!known) throw new ServiceError('NOT_FOUND', '接口不存在', 404);
      const post = compiler;
      const methods = post ? 'POST, OPTIONS' : 'GET, HEAD, OPTIONS';
      if (request.method === 'OPTIONS') {
        headers.set('Allow', methods);
        headers.set('Access-Control-Allow-Methods', methods);
        headers.set('Access-Control-Allow-Headers', 'Content-Type');
        return new Response(null, { status: 204, headers });
      }
      if (!(post ? request.method === 'POST' : ['GET', 'HEAD'].includes(request.method))) {
        headers.set('Allow', methods);
        throw new ServiceError('METHOD_NOT_ALLOWED', '请求方法不支持', 405);
      }
      let response: Response;
      if (staticFile) {
        headers.set('Content-Type', `${staticFile[1]}; charset=utf-8`);
        headers.set(
          'Content-Security-Policy',
          "default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        );
        response = new Response(await Deno.readFile(join(projectRoot, 'static', staticFile[0])), {
          headers,
        });
      } else if (pathname === '/healthz') {
        response = success({ status: 'ok' });
      } else if (pathname === '/readyz') {
        const caps = await deps.getCapabilities();
        const ready = Object.values(caps.compilers).some((c) => c.available);
        response = json({
          success: ready,
          message: ready ? '至少一个分析工具可用' : '没有可用的分析工具',
          result: caps,
          requestId,
          ...(!ready ? { error: '没有可用的编译器', errorCode: 'COMPILER_UNAVAILABLE' } : {}),
        }, ready ? 200 : 503);
      } else if (pathname === '/api/v1/capabilities') {
        response = success(await deps.getCapabilities());
      } else if (pathname === '/api/v1/openapi.json') {
        response = json(openApi);
      } else {
        const body = await readBody(request);
        validateBody(body, compiler!);
        if (active >= config.maxConcurrent) {
          headers.set('Retry-After', '1');
          throw new ServiceError('SERVER_BUSY', '编译任务已满，请稍后重试', 429);
        }
        active++;
        try {
          if (compiler === 'mali') {
            response = success(
              await deps.compileMali(body.vertexCode as string, body.fragmentCode as string, {
                core: body.core as MaliCore | undefined,
                api: body.api as MaliApiType | undefined,
              }),
              '编译成功',
            );
          } else if (compiler === 'adreno') {
            const result = await deps.compileAdreno(
              body.vertexCode as string,
              body.fragmentCode as string,
              body,
            );
            if (!result.success) {
              throw new ServiceError(
                result.errorCode ?? 'COMPILE_FAILED',
                result.error ?? '编译失败',
                result.status ?? 422,
              );
            }
            response = success(result, '编译成功');
          } else {
            response = success(
              await deps.compileVendor(
                compiler as VendorCompilerId,
                body.vertexCode as string,
                body.fragmentCode as string,
                body,
              ),
              '编译成功',
            );
          }
        } finally {
          active--;
        }
      }
      return request.method === 'HEAD'
        ? new Response(null, { status: response.status, headers: response.headers })
        : response;
    } catch (error) {
      const failure = error instanceof ServiceError
        ? error
        : new ServiceError('INTERNAL_ERROR', '服务内部错误');
      if (!(error instanceof ServiceError)) console.error(`[${requestId}]`, error);
      const response = json({
        success: false,
        message: failure.message,
        error: failure.message,
        errorCode: failure.code,
        requestId,
      }, failure.status);
      return request.method === 'HEAD'
        ? new Response(null, { status: response.status, headers: response.headers })
        : response;
    }
  };
}

if (import.meta.main) {
  await getCapabilities();
  Deno.serve({ hostname: config.host, port: config.port }, createHandler());
}

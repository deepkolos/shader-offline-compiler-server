import { adrenoArchitectures } from './capabilities.ts';
import { config } from './config.ts';
import { compilerCatalog } from './compiler-catalog.ts';

const string = { type: 'string', minLength: 1 };
const responseRef = { $ref: '#/components/schemas/Envelope' };
const responses = Object.fromEntries([
  [200, '编译成功'],
  [400, 'JSON 或参数无效'],
  [413, '请求体过大'],
  [415, 'Content-Type 错误'],
  [422, '着色器编译失败'],
  [429, '并发已满'],
  [500, '内部错误'],
  [502, '编译器报告异常'],
  [503, '编译器不可用'],
  [504, '编译超时'],
].map((
  [code, description],
) => [code, { description, content: { 'application/json': { schema: responseRef } } }]));
const compile = (compiler: string, properties: Record<string, unknown>, language = 'GLSL') => ({
  post: {
    operationId: `compile${compiler}`,
    summary: `${compiler} 顶点/片段着色器编译`,
    description: `仅接收 UTF-8 ${language} 源代码，最大 JSON 请求体 ${config.maxBodyBytes} 字节。`,
    requestBody: {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            additionalProperties: false,
            required: ['vertexCode', 'fragmentCode'],
            properties: { vertexCode: string, fragmentCode: string, ...properties },
          },
        },
      },
    },
    responses,
  },
});
const get = (operationId: string, summary: string, ready = false) => ({
  get: {
    operationId,
    summary,
    responses: {
      200: { description: '成功', content: { 'application/json': { schema: responseRef } } },
      ...(ready
        ? {
          503: {
            description: '没有可用编译器',
            content: { 'application/json': { schema: responseRef } },
          },
        }
        : {}),
    },
  },
});
export const openApi = {
  openapi: '3.0.3',
  info: {
    title: 'Shader Offline Compiler API',
    version: '1.0.0',
    description:
      'GLSL 离线着色器服务，优先移动端 GPU。支持 Mali/Adreno/AMD 静态分析。运行能力以 capabilities 为准。',
  },
  servers: [{ url: '/' }],
  paths: {
    '/api/v1/compile/mali': compile('Mali', {
      core: {
        type: 'string',
        default: 'Immortalis-G925',
        description: '从 capabilities 中获取当前编译器支持的核心和 API 组合',
      },
      api: { type: 'string', enum: ['OpenGL ES', 'Vulkan'], default: 'OpenGL ES' },
    }),
    '/api/v1/compile/adreno': compile('Adreno', {
      arch: { type: 'string', enum: adrenoArchitectures, default: 'a730' },
      api: { type: 'string', enum: ['OpenGLES'], default: 'OpenGLES' },
      entryPoint: { type: 'string', enum: ['main'], default: 'main' },
      args: {
        type: 'array',
        maxItems: 0,
        items: { type: 'string' },
        deprecated: true,
        description: '兼容空数组；不支持任意 CLI 参数透传',
      },
    }),
    ...Object.fromEntries(
      compilerCatalog.filter((compiler) => !['mali', 'adreno'].includes(compiler.id)).map((
        compiler,
      ) => [
        `/api/v1/compile/${compiler.id}`,
        compile(compiler.label.replaceAll(' ', ''), {
          target: {
            type: 'string',
            description: '从 capabilities 获取实际支持的目标',
          },
          api: {
            type: 'string',
            enum: ['Vulkan'],
          },
        }),
      ]),
    ),
    '/api/v1/capabilities': get(
      'capabilities',
      '编译器状态、版本、GPU 列表和限制（启动时检测，配置更改后重启）',
    ),
    '/healthz': get('health', '服务存活，不依赖编译器'),
    '/readyz': get('ready', '至少一个编译器可运行', true),
    '/api/v1/openapi.json': {
      get: {
        operationId: 'openapi',
        summary: 'OpenAPI 3.0 文档',
        responses: { 200: { description: 'OpenAPI 文档' } },
      },
    },
  },
  components: {
    schemas: {
      Envelope: {
        type: 'object',
        required: ['success', 'message', 'requestId'],
        properties: {
          success: { type: 'boolean' },
          message: { type: 'string' },
          requestId: { type: 'string', format: 'uuid' },
          result: {
            type: 'object',
            additionalProperties: true,
            description:
              '成功时返回。Mali: {VS, FS} 原始 performance 报告；Adreno: {success, message, output, statistics}，statistics 按 VS/FS/BindingVS 分组。AMD: {compiler, api, target, analysisKind, language, notes, VS, FS}，阶段含 metrics 与 outputs。capabilities: {platform, compilers, limits}，含 workflow/status/language/docs。',
          },
          error: { type: 'string', description: '失败详情；兼容原接口字符串形式' },
          errorCode: { type: 'string' },
        },
      },
    },
  },
};

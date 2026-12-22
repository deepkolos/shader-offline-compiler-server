import { assertEquals, assertRejects } from './assert.ts';
import { compileMali } from '../src/compilers/mali.ts';
import { getCapabilities } from '../src/capabilities.ts';

const capabilities = (await getCapabilities()).compilers.mali;
const available = capabilities.available;
const openGlOnlyCore = capabilities.cores?.find(
  (core) => core.apis.includes('OpenGL ES') && !core.apis.includes('Vulkan'),
)?.core;
const vertexFile = new URL('./testdata/basic.vert', import.meta.url);
const fragmentFile = new URL('./testdata/basic.frag', import.meta.url);

Deno.test({
  name: 'compileMali - 正常编译场景',
  ignore: !available,
  fn: async () => {
    const vertexShader = await Deno.readTextFile(vertexFile);
    const fragmentShader = await Deno.readTextFile(fragmentFile);

    console.log('\n=== 编译配置信息 ===');
    console.log('使用默认配置：');
    console.log('- GPU核心类型：Immortalis-G925');
    console.log('- API类型：OpenGL ES');

    const result = await compileMali(vertexShader, fragmentShader);

    console.log('\n=== 编译结果信息 ===');
    console.log('顶点着色器编译结果：');
    console.log(`- 编译器版本：${result.VS.producer.version.join('.')}`);
    console.log(`- 编译器名称：${result.VS.producer.name}`);
    console.log(`- 硬件核心：${result.VS.shaders[0].hardware.core}`);
    console.log(`- 使用的API：${result.VS.shaders[0].shader.api}`);
    console.log(`- 变体数量：${result.VS.shaders[0].variants.length}`);

    console.log('\n片段着色器编译结果：');
    console.log(`- 编译器版本：${result.FS.producer.version.join('.')}`);
    console.log(`- 编译器名称：${result.FS.producer.name}`);
    console.log(`- 硬件核心：${result.FS.shaders[0].hardware.core}`);
    console.log(`- 使用的API：${result.FS.shaders[0].shader.api}`);
    console.log(`- 变体数量：${result.FS.shaders[0].variants.length}`);

    console.log('\n=== 性能统计信息 ===');
    const vsVariant = result.VS.shaders[0].variants[0];
    const fsVariant = result.FS.shaders[0].variants[0];

    console.log('顶点着色器性能：');
    console.log(`- 总周期数：${vsVariant.performance.total_cycles.cycle_count[0] || 'N/A'}`);
    console.log(
      `- 最短路径周期：${vsVariant.performance.shortest_path_cycles.cycle_count[0] || 'N/A'}`,
    );
    console.log(
      `- 最长路径周期：${vsVariant.performance.longest_path_cycles.cycle_count[0] || 'N/A'}`,
    );

    console.log('\n片段着色器性能：');
    console.log(`- 总周期数：${fsVariant.performance.total_cycles.cycle_count[0] || 'N/A'}`);
    console.log(
      `- 最短路径周期：${fsVariant.performance.shortest_path_cycles.cycle_count[0] || 'N/A'}`,
    );
    console.log(
      `- 最长路径周期：${fsVariant.performance.longest_path_cycles.cycle_count[0] || 'N/A'}`,
    );

    assertEquals(typeof result.VS.schema.version, 'number');
    assertEquals(result.VS.producer.name, 'Mali Offline Compiler');
    assertEquals(Array.isArray(result.VS.shaders), true);
    assertEquals(result.VS.shaders.length > 0, true);

    assertEquals(typeof result.FS.schema.version, 'number');
    assertEquals(result.FS.producer.name, 'Mali Offline Compiler');
    assertEquals(Array.isArray(result.FS.shaders), true);
    assertEquals(result.FS.shaders.length > 0, true);

    const vsShader = result.VS.shaders[0];
    const fsShader = result.FS.shaders[0];

    assertEquals(typeof vsShader.filename, 'string');
    assertEquals(typeof vsShader.hardware.core, 'string');
    assertEquals(Array.isArray(vsShader.variants), true);

    assertEquals(typeof fsShader.filename, 'string');
    assertEquals(typeof fsShader.hardware.core, 'string');
    assertEquals(Array.isArray(fsShader.variants), true);
  },
});

Deno.test({
  name: 'compileMali - 使用特定GPU核心和API',
  ignore: !available,
  fn: async () => {
    const vertexShader = await Deno.readTextFile(vertexFile);
    const fragmentShader = await Deno.readTextFile(fragmentFile);

    const result = await compileMali(vertexShader, fragmentShader, {
      core: 'Mali-G72',
      api: 'OpenGL ES',
    });

    assertEquals(result.VS.shaders[0].hardware.core, 'Mali-G72');
    assertEquals(result.VS.shaders[0].shader.api, 'OpenGL ES');
    assertEquals(result.FS.shaders[0].hardware.core, 'Mali-G72');
    assertEquals(result.FS.shaders[0].shader.api, 'OpenGL ES');
  },
});

Deno.test({
  name: 'compileMali - 不支持的GPU核心类型',
  ignore: !available,
  fn: async () => {
    const vertexShader = await Deno.readTextFile(vertexFile);
    const fragmentShader = await Deno.readTextFile(fragmentFile);

    await assertRejects(
      async () => {
        await compileMali(vertexShader, fragmentShader, {
          core: 'Mali-Unknown' as any,
          api: 'OpenGL ES',
        });
      },
      Error,
      '不支持的Mali GPU核心类型',
    );
  },
});

Deno.test({
  name: 'compileMali - API与GPU核心不匹配',
  ignore: !available || !openGlOnlyCore,
  fn: async () => {
    const vertexShader = await Deno.readTextFile(vertexFile);
    const fragmentShader = await Deno.readTextFile(fragmentFile);

    await assertRejects(
      async () => {
        await compileMali(vertexShader, fragmentShader, {
          core: openGlOnlyCore,
          api: 'Vulkan',
        });
      },
      Error,
      '不支持Vulkan API',
    );
  },
});

Deno.test({
  name: 'compileMali - 默认选项测试',
  ignore: !available,
  fn: async () => {
    const vertexShader = await Deno.readTextFile(vertexFile);
    const fragmentShader = await Deno.readTextFile(fragmentFile);

    const result = await compileMali(vertexShader, fragmentShader);

    assertEquals(result.VS.shaders[0].hardware.core, 'Immortalis-G925');
    assertEquals(result.VS.shaders[0].shader.api, 'OpenGL ES');
    assertEquals(result.FS.shaders[0].hardware.core, 'Immortalis-G925');
    assertEquals(result.FS.shaders[0].shader.api, 'OpenGL ES');
  },
});

Deno.test({
  name: 'compileMali - 无效的着色器代码',
  ignore: !available,
  fn: async () => {
    const invalidShader = 'invalid shader code';

    await assertRejects(
      async () => {
        await compileMali(invalidShader, invalidShader);
      },
      Error,
      'Mali Offline Compiler Error',
    );
  },
});

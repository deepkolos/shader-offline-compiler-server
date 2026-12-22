import { assertEquals } from './assert.ts';
import { compileAdreno } from '../src/compilers/adreno.ts';
import type { AdrenoArch, ApiType, CompilerOptions } from '../src/compilers/adreno.ts';
import { getCapabilities } from '../src/capabilities.ts';

const vertexCode = await Deno.readTextFile(new URL('./testdata/basic.vert', import.meta.url));
const fragmentCode = await Deno.readTextFile(new URL('./testdata/basic.frag', import.meta.url));
const available = (await getCapabilities()).compilers.adreno.available;

Deno.test({
  name: 'compileAdreno should successfully compile shaders',
  ignore: !available,
  fn: async () => {
    const options = {
      arch: 'a730',
      api: 'OpenGLES',
    } satisfies CompilerOptions;

    const result = await compileAdreno(vertexCode, fragmentCode, options);

    assertEquals(result.success, true);
    assertEquals(result.message, '编译成功');
    assertEquals(result.error, undefined);
    assertEquals(result.output?.includes('Compilation succeeded.'), true);

    // 验证着色器统计信息
    assertEquals(typeof result.statistics, 'object');
    if (result.statistics) {
      // 检查是否包含VS和FS阶段
      assertEquals(typeof result.statistics.VS, 'object');
      assertEquals(typeof result.statistics.FS, 'object');

      // 验证VS阶段的统计信息
      if (result.statistics.VS) {
        assertEquals(result.statistics.VS.totalInstructionCount > 0, true);
        assertEquals(typeof result.statistics.VS.aluInstruction32BitCount, 'number');
      }

      // 验证FS阶段的统计信息
      if (result.statistics.FS) {
        assertEquals(result.statistics.FS.totalInstructionCount > 0, true);
        assertEquals(typeof result.statistics.FS.aluInstruction32BitCount, 'number');
      }
    }
  },
});

Deno.test({
  name: 'compileAdreno should handle invalid shader code',
  ignore: !available,
  fn: async () => {
    const options: { arch: AdrenoArch; api: ApiType } = {
      arch: 'a730',
      api: 'OpenGLES',
    };

    const invalidVertexCode = 'void main() { invalid code }';
    const invalidFragmentCode = 'void main() { more invalid code }';

    const result = await compileAdreno(invalidVertexCode, invalidFragmentCode, options);

    assertEquals(result.success, false);
    assertEquals(result.message, '编译失败');
    assertEquals(typeof result.error, 'string');
    assertEquals(result.statistics, undefined);
  },
});

Deno.test('compileAdreno should handle invalid architecture', async () => {
  const result = await compileAdreno(vertexCode, fragmentCode, {
    arch: 'invalid' as any,
    api: 'OpenGLES',
  });

  assertEquals(result.success, false);
  assertEquals(result.message, '编译失败');
  assertEquals(typeof result.error, 'string');
  assertEquals(result.statistics, undefined);
});

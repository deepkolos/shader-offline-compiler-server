import { assertEquals } from './assert.ts';
import { parseAdrenoOutput } from '../src/compilers/adreno.ts';

const testOutput = `
    Adreno Offline Compiler (AOC)
    -----------------------------
    AOC Version     : 6.1
    Compiler Version: E031.49.06.00


============ Shader Stats FS ============

         Shader Preamble Stats
Total instruction count                                     :   107
ALU instruction count - 32 bit                              :   52
ALU instruction count - 16 bit                              :   0
Complex instruction count - 32 bit                          :   12
Complex instruction count - 16 bit                          :   0
Flow control instruction count                              :   1
Barrier and fence Instruction count                         :   0
Short latency sync instruction count                        :   25
Long latency sync instruction count                         :   0
Texture read instruction count                              :   0
Memory read instruction count                               :   0
Memory write instruction count                              :   5
Miscellaneous instruction count                             :   12

         Main Shader Stats
Total instruction count                                     :   291
ALU instruction count - 32 bit                              :   210
ALU instruction count - 16 bit                              :   0
Complex instruction count - 32 bit                          :   3
Complex instruction count - 16 bit                          :   0
Flow control instruction count                              :   3
Barrier and fence Instruction count                         :   0
Short latency sync instruction count                        :   6
Long latency sync instruction count                         :   2
Texture read instruction count                              :   3
Memory read instruction count                               :   0
Memory write instruction count                              :   0
Miscellaneous instruction count                             :   64
Full precision register footprint per shader instance       :   5
Half precision register footprint per shader instance       :   0
Overall register footprint per shader instance              :   5
Scratch memory usage per shader instance                    :   0
Loop count                                                  :   0
Output component count                                      :   4
Input component count                                       :   2
ALU fiber occupancy percentage                              :   75
`;

Deno.test('parseAdrenoOutput should correctly parse shader statistics', () => {
  const result = parseAdrenoOutput(testOutput);

  // 验证FS阶段的统计信息
  assertEquals(typeof result.FS, 'object');
  if (result.FS) {
    assertEquals(result.FS.totalInstructionCount, 398); // 107 + 291
    assertEquals(result.FS.aluInstruction32BitCount, 262); // 52 + 210
    assertEquals(result.FS.aluInstruction16BitCount, 0);
    assertEquals(result.FS.complexInstruction32BitCount, 15); // 12 + 3
    assertEquals(result.FS.complexInstruction16BitCount, 0);
    assertEquals(result.FS.flowControlInstructionCount, 4); // 1 + 3
    assertEquals(result.FS.barrierAndFenceInstructionCount, 0);
    assertEquals(result.FS.shortLatencySyncInstructionCount, 31); // 25 + 6
    assertEquals(result.FS.longLatencySyncInstructionCount, 2);
    assertEquals(result.FS.textureReadInstructionCount, 3);
    assertEquals(result.FS.memoryReadInstructionCount, 0);
    assertEquals(result.FS.memoryWriteInstructionCount, 5);
    assertEquals(result.FS.miscellaneousInstructionCount, 76); // 12 + 64
    assertEquals(result.FS.fullPrecisionRegisterFootprintPerShaderInstance, 5);
    assertEquals(result.FS.halfPrecisionRegisterFootprintPerShaderInstance, 0);
    assertEquals(result.FS.overallRegisterFootprintPerShaderInstance, 5);
    assertEquals(result.FS.scratchMemoryUsagePerShaderInstance, 0);
    assertEquals(result.FS.loopCount, 0);
    assertEquals(result.FS.outputComponentCount, 4);
    assertEquals(result.FS.inputComponentCount, 2);
    assertEquals(result.FS.aluFiberOccupancyPercentage, 75);
  }
});

Deno.test('parseAdrenoOutput should handle empty input', () => {
  const result = parseAdrenoOutput('');

  // 验证空输入的处理
  assertEquals(typeof result, 'object');
  assertEquals(Object.keys(result).length, 0);
});
Deno.test('parseAdrenoOutput separates BINNING VS from VS', () => {
  const result = parseAdrenoOutput(
    `============ Shader Stats VS ============\nTotal instruction count : 5\n============ Shader Stats BINNING VS ============\nTotal instruction count : 2`,
  );
  assertEquals(result.VS?.totalInstructionCount, 5);
  assertEquals(result.BindingVS?.totalInstructionCount, 2);
});

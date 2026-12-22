import { assertEquals } from './assert.ts';
import { csvMetrics, parseCsv } from '../src/vendors/runtime.ts';

Deno.test('AMD CSV retains quoted fields and zero-valued resource counts', () => {
  const csv = 'DEVICE,"USED_VGPRs","SCRATCH_MEM",LABEL\r\ngfx1100,9,0,"Radeon, test"\r\n';
  assertEquals(parseCsv(csv)[1], ['gfx1100', '9', '0', 'Radeon, test']);
  assertEquals(csvMetrics(csv), {
    DEVICE: 'gfx1100',
    USED_VGPRs: 9,
    SCRATCH_MEM: 0,
    LABEL: 'Radeon, test',
  });
});

export const compilerCatalog = [
  {
    id: 'mali',
    label: 'Mali',
    vendor: 'Arm',
    segment: 'mobile',
    workflow: 'offline',
    analysisKind: 'performance',
    language: 'GLSL',
    docs: 'https://developer.arm.com/documentation/101863/latest/',
  },
  {
    id: 'adreno',
    label: 'Adreno',
    vendor: 'Qualcomm',
    segment: 'mobile',
    workflow: 'offline',
    analysisKind: 'performance',
    language: 'GLSL',
    docs: 'https://softwarecenter.qualcomm.com/catalog/item/Adreno_GPU_Offline_Compiler',
  },
  {
    id: 'amd',
    label: 'Radeon',
    vendor: 'AMD',
    segment: 'desktop',
    workflow: 'offline',
    analysisKind: 'performance',
    language: 'GLSL',
    docs: 'https://gpuopen.com/rga/',
  },
] as const;

export type CompilerId = typeof compilerCatalog[number]['id'];
export type VendorCompilerId = Exclude<CompilerId, 'mali' | 'adreno'>;
export function compilerDefinition(id: string) {
  return compilerCatalog.find((compiler) => compiler.id === id);
}

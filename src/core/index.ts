// Z80 Lens core の公開 API。
//
// src/core/ は純粋な TypeScript で、React・DOM・ブラウザ API・Node.js API・npm パッケージに
// 依存しない（tsconfig.json と tests/core/purity.test.ts が検査する）。
//
// CPU は Phase 1 のステップ 2 以降で、ここから再公開する。

export { IO_PORT_COUNT, MEMORY_SIZE, UNMAPPED_READ_VALUE } from './bus/types';
export type { IOBus, MemoryBus, MemoryWriteStatus } from './bus/types';
export { MappedMemory } from './bus/mapped-memory';
export type { MemoryRegion, MemoryRegionKind } from './bus/mapped-memory';
export { PortIOBus } from './bus/port-io-bus';
export type { IODevice } from './bus/port-io-bus';

// Z80 Lens core の公開 API。
//
// src/core/ は純粋な TypeScript で、React・DOM・ブラウザ API・Node.js API・npm パッケージに
// 依存しない（tsconfig.json と tests/core/purity.test.ts が検査する）。

export { IO_PORT_COUNT, MEMORY_SIZE, UNMAPPED_READ_VALUE } from './bus/types';
export type { IOBus, MemoryBus, MemoryWriteStatus } from './bus/types';
export { MappedMemory } from './bus/mapped-memory';
export type { MemoryRegion, MemoryRegionKind } from './bus/mapped-memory';
export { PortIOBus } from './bus/port-io-bus';
export type { IODevice } from './bus/port-io-bus';

export { Z80Cpu } from './cpu/z80';
export type {
  IOEvent,
  MemoryRead,
  MemoryWrite,
  StateChange,
  StepResult,
  StepStatus,
} from './cpu/step-result';
export {
  CPU_STATE_FIELD_TYPES,
  CPU_STATE_KEYS,
  REGISTER_LABELS,
  createResetState,
  getAF,
  getBC,
  getDE,
  getHL,
} from './cpu/state';
export type { CpuState, CpuStateFieldType, CpuStateKey } from './cpu/state';
export {
  CONDITIONS,
  FLAG_3,
  FLAG_5,
  FLAG_C,
  FLAG_H,
  FLAG_N,
  FLAG_PV,
  FLAG_S,
  FLAG_Z,
  testCondition,
} from './cpu/flags';
export type { Condition } from './cpu/flags';

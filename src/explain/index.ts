// explain 層の公開 API（docs/architecture.md S2b-3 (a)）。
//
// src/explain/ は純粋な TypeScript で、core と assembler の公開の入口（各 index.ts）だけを import する。
// UI（と将来の src/mcp/）は、ここからだけ import する。

export { explainStep } from './explain';
export type {
  AddressSource,
  BranchOutcome,
  ByteWrite,
  CpuFlagName,
  DataFlow,
  FlagExplanation,
  FlagName,
  FlagReason,
  FlowNode,
  FlowRole,
  InstructionExplanation,
  InstructionGroup,
  InterruptExplanation,
  MemoryArea,
  Operation,
  Place,
  PortDevice,
  RegisterName,
  StepExplanation,
  ValueRead,
  ValueWrite,
} from './types';

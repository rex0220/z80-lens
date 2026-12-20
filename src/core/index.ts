// Z80 Lens core の公開 API。
//
// src/core/ は純粋な TypeScript で、React・DOM・ブラウザ API・Node.js API・npm パッケージに
// 依存しない（tsconfig.json と tests/core/purity.test.ts が検査する）。

export { IO_PORT_COUNT, MEMORY_SIZE, UNMAPPED_READ_VALUE } from './bus/types';
export type { InterruptSource, IOBus, MemoryBus, MemoryWriteStatus } from './bus/types';
export { PastPositionError, ResetRequiredError } from './gate';
export type { GateState } from './gate';
export { MappedMemory } from './bus/mapped-memory';
export type { MemoryRegion, MemoryRegionKind } from './bus/mapped-memory';
export { PortIOBus } from './bus/port-io-bus';
export type { IODevice } from './bus/port-io-bus';

export { Z80Cpu } from './cpu/z80';
export type { Z80CpuOptions } from './cpu/z80';
export type {
  InterruptKind,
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
export { decodeInstruction, getInstructionInfo } from './cpu/decode';
export type { DecodedInstruction, PeekFunction } from './cpu/decode';
export type { InstructionInfo, InstructionOperand, OperandSymbol } from './cpu/instruction-info';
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

export type { Device, DeviceChange, DeviceChangeListener } from './devices/device';
export {
  PORT_DIP_SWITCH,
  PORT_DISK_BASE,
  PORT_DISK_COMMAND,
  PORT_DISK_DATA,
  PORT_DISK_DRIVE,
  PORT_DISK_SECTOR,
  PORT_DISK_TRACK,
  PORT_HOST_FS_ARGUMENT,
  PORT_HOST_FS_BASE,
  PORT_HOST_FS_COMMAND,
  PORT_HOST_FS_DATA,
  PORT_HOST_FS_ERROR,
  PORT_HOST_FS_HANDLE,
  PORT_HOST_FS_LENGTH,
  PORT_KEY_INPUT,
  PORT_LED,
  PORT_SEVEN_SEGMENT_BASE,
  PORT_UART_DATA,
  PORT_UART_STATUS,
  SEVEN_SEGMENT_DIGIT_COUNT,
} from './devices/ports';
export {
  UART_BREAK_CHARACTER,
  UART_CONTROL_CLEAR_BREAK,
  UART_CONTROL_CLEAR_RX,
  UART_CONTROL_RX_INTERRUPT_ENABLE,
  UART_DEFAULT_RX_CAPACITY,
  UART_DEFAULT_TX_CAPACITY,
  UART_STATUS_BREAK,
  UART_STATUS_RX_READY,
  UART_STATUS_TX_READY,
  Uart,
} from './devices/uart';
export type { UartOptions, UartState } from './devices/uart';
export { LedArray } from './devices/led-array';
export type { LedArrayOptions, LedArrayState } from './devices/led-array';
export { DipSwitch } from './devices/dip-switch';
export type { DipSwitchOptions, DipSwitchState } from './devices/dip-switch';
export {
  KEY_A,
  KEY_B,
  KEY_C,
  KEY_COUNT,
  KEY_D,
  KEY_DOWN,
  KEY_LEFT,
  KEY_RIGHT,
  KEY_UP,
  KeyInput,
} from './devices/key-input';
export type { KeyInputOptions, KeyInputState } from './devices/key-input';
export {
  SEGMENT_A,
  SEGMENT_B,
  SEGMENT_C,
  SEGMENT_D,
  SEGMENT_DP,
  SEGMENT_E,
  SEGMENT_F,
  SEGMENT_G,
  SevenSegmentDisplay,
} from './devices/seven-segment-display';
export type {
  SevenSegmentDisplayOptions,
  SevenSegmentDisplayState,
} from './devices/seven-segment-display';

export {
  HOST_FS_COMMAND,
  HOST_FS_PORT_COUNT,
  HOST_FS_PROTOCOL_VERSION,
  HOST_FS_STATUS,
  HostFsDevice,
} from './devices/host-fs-device';
export type {
  HostFsDeviceCounters,
  HostFsDeviceOptions,
  HostFsDeviceState,
} from './devices/host-fs-device';
export {
  HOST_FS_ERROR,
  HOST_FS_NODE_KIND,
  HOST_FS_OPEN_MODE,
  HOST_FS_PROTOCOL_LIMITS,
} from './devices/host-fs-service';
export type {
  HostFsBoardLink,
  HostFsDirectoryEntry,
  HostFsErrorTable,
  HostFsHandleState,
  HostFsHostChangeKind,
  HostFsNodeInfo,
  HostFsNodeKind,
  HostFsNodeKindTable,
  HostFsOpenModeTable,
  HostFsOpened,
  HostFsProtocolLimitTable,
  HostFsProvider,
  HostFsResult,
  HostFsService,
  HostFsServiceError,
} from './devices/host-fs-service';

export { DEFAULT_HISTORY_CAPACITY, History } from './history/history';
export type { HistoryBranchPolicy, HistoryOptions } from './history/history';
export type { HistoryQuery, RegisterTarget } from './history/search';

export {
  Board,
  CPM_MEMORY_MAP,
  HostFsChangeError,
  INTERRUPT_BUS_VALUE,
  LREXOS_MEMORY_MAP,
  STANDARD_MEMORY_MAP,
  branchPolicyOf,
  memoryMapOf,
} from './board/board';
export type {
  BoardMode,
  BoardOptions,
  HostFsChangeErrorReason,
  HostFsChangeRefusal,
  ProgramImage,
  ProgramSegment,
} from './board/board';
export {
  DISK_BLANK_BYTE,
  DISK_COMMAND_ACKNOWLEDGE_CHANGE,
  DISK_COMMAND_READ,
  DISK_COMMAND_REWIND,
  DISK_COMMAND_WRITE,
  DISK_DRIVE_COUNT,
  DISK_MEDIUM_SIZE,
  DISK_PORT_COUNT,
  DISK_SECTORS_PER_TRACK,
  DISK_SECTOR_SIZE,
  DISK_STATUS_CHANGED,
  DISK_STATUS_ERROR,
  DISK_TRACK_COUNT,
  DiskController,
} from './devices/disk-controller';
export type { DiskControllerOptions, DiskControllerState } from './devices/disk-controller';
export {
  SCREEN_BYTES_PER_ROW,
  SCREEN_HEIGHT,
  SCREEN_SIZE,
  SCREEN_START,
  SCREEN_WIDTH,
  screenAddressOf,
  screenMaskOf,
} from './board/screen';
export { runBatch } from './board/run';
export type { RunLimits, RunSummary, StopReason } from './board/run';
export { WatchSet } from './board/watch';
export type { StepAccesses, WatchHit, WatchTarget } from './board/watch';

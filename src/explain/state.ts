// レジスタの値の読み方、実行前の状態の組み立て、番地の領域とポートの機器
// （docs/architecture.md S2b-2・S2b-3 (b)）。

import {
  HOST_FS_PORT_COUNT,
  PORT_DIP_SWITCH,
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
  memoryMapOf,
} from '../core';
import type { BoardMode, CpuState, CpuStateKey, StepResult } from '../core';
import type { CpuFlagName, LrexosRegion, MemoryArea, PortDevice, RegionRange, RegisterName } from './types';

/**
 * 実行前の状態。実行後の状態の各フィールドを、`step.stateChanges` の旧値に戻したもの。
 * `stateChanges` は値の変わったフィールドをすべて持つので、ちょうど実行前の状態になる（S2b-2）。
 *
 * @param after `step` の直後の状態。
 */
export function stateBefore(step: StepResult, after: Readonly<CpuState>): CpuState {
  const before: CpuState = { ...after };
  for (const change of step.stateChanges) {
    assignField(before, change.key, change.oldValue);
  }
  return before;
}

/** 状態のフィールドに、`StateChange` の数（真偽値は 0 / 1）を入れる。 */
function assignField(state: CpuState, key: CpuStateKey, value: number): void {
  switch (key) {
    case 'IFF1':
    case 'IFF2':
    case 'halted':
    case 'eiDelay':
    case 'nmiPending':
      state[key] = value !== 0;
      return;
    case 'IM':
      state.IM = value === 1 ? 1 : value === 2 ? 2 : 0;
      return;
    default:
      state[key] = value;
  }
}

/** レジスタの値（8bit か 16bit）。 */
export function registerValue(state: Readonly<CpuState>, name: RegisterName): number {
  switch (name) {
    case 'A':
    case 'F':
    case 'B':
    case 'C':
    case 'D':
    case 'E':
    case 'H':
    case 'L':
    case 'I':
    case 'R':
      return state[name];
    case 'IXH':
      return (state.IX >> 8) & 0xFF;
    case 'IXL':
      return state.IX & 0xFF;
    case 'IYH':
      return (state.IY >> 8) & 0xFF;
    case 'IYL':
      return state.IY & 0xFF;
    case 'AF':
      return pair(state.A, state.F);
    case 'BC':
      return pair(state.B, state.C);
    case 'DE':
      return pair(state.D, state.E);
    case 'HL':
      return pair(state.H, state.L);
    case 'IX':
    case 'IY':
    case 'SP':
    case 'PC':
      return state[name];
    case "AF'":
      return pair(state.A_, state.F_);
    case "BC'":
      return pair(state.B_, state.C_);
    case "DE'":
      return pair(state.D_, state.E_);
    case "HL'":
      return pair(state.H_, state.L_);
  }
}

/** レジスタの幅。 */
export function registerWidth(name: RegisterName): 8 | 16 {
  switch (name) {
    case 'AF':
    case 'BC':
    case 'DE':
    case 'HL':
    case 'IX':
    case 'IY':
    case 'SP':
    case 'PC':
    case "AF'":
    case "BC'":
    case "DE'":
    case "HL'":
      return 16;
    default:
      return 8;
  }
}

/** CPU の状態（割り込みまわりと停止）の値。真偽値は 0 / 1。 */
export function cpuFlagValue(state: Readonly<CpuState>, name: CpuFlagName): number {
  switch (name) {
    case 'IFF1':
      return state.IFF1 ? 1 : 0;
    case 'IFF2':
      return state.IFF2 ? 1 : 0;
    case 'IM':
      return state.IM;
    case 'halted':
      return state.halted ? 1 : 0;
  }
}

function pair(high: number, low: number): number {
  return ((high & 0xFF) << 8) | (low & 0xFF);
}

/**
 * 番地の領域（ボードのメモリの割り当て）。
 *
 * @param mode ボードのモード。既定は標準モード（ROM 0x0000–0x3FFF / RAM 0x4000–0xFFFF）。CP/M モードは全部 RAM。
 */
export function memoryArea(address: number, mode: BoardMode = 'standard'): MemoryArea {
  const at = address & 0xFFFF;
  for (const region of memoryMapOf(mode)) {
    if (at >= region.start && at < region.start + region.size) {
      return region.kind;
    }
  }
  return 'unmapped';
}

/**
 * ポートにつながっている機器（ボードのポートの割り当て）。ポート 0x01 は、読むと UART のステータス、
 * 書くと UART の制御レジスタ（要件のポートの表）。
 *
 * @param mode ボードのモード。既定は標準モード。CP/M モードでは、キー入力（0x20）が無く、
 *             仮想ディスク（0x30〜0x34）がある（ポート 0x33 は、読むとステータス、書くとコマンド）。
 *             lrexos モードでは、キー入力も仮想ディスクも無く、HostFS（0x40〜0x4F）がある（ポート 0x40 は、
 *             読むと状態、書くとコマンド。S4b-7）。
 */
export function portDevice(port: number, direction: 'in' | 'out', mode: BoardMode = 'standard'): PortDevice {
  const at = port & 0xFF;
  if (at === PORT_UART_DATA) {
    return 'uart-data';
  }
  if (at === PORT_UART_STATUS) {
    return direction === 'in' ? 'uart-status' : 'uart-control';
  }
  if (at === PORT_LED) {
    return 'led';
  }
  if (at === PORT_DIP_SWITCH) {
    return 'dip-switch';
  }
  if (at >= PORT_SEVEN_SEGMENT_BASE && at < PORT_SEVEN_SEGMENT_BASE + SEVEN_SEGMENT_DIGIT_COUNT) {
    return 'seven-segment';
  }
  if (mode === 'lrexos') {
    return hostFsPortDevice(at, direction);
  }
  if (mode === 'cpm') {
    switch (at) {
      case PORT_DISK_DRIVE:
        return 'disk-drive';
      case PORT_DISK_TRACK:
        return 'disk-track';
      case PORT_DISK_SECTOR:
        return 'disk-sector';
      case PORT_DISK_COMMAND:
        return direction === 'in' ? 'disk-status' : 'disk-command';
      case PORT_DISK_DATA:
        return 'disk-data';
      default:
        return 'none';
    }
  }
  if (at === PORT_KEY_INPUT) {
    return 'key-input';
  }
  return 'none';
}

/** HostFS の長さのポートの数（下位・上位）。 */
const HOST_FS_LENGTH_PORT_COUNT = 2;

/** HostFS の引数のポートの数（ビット 0〜7 から 24〜31 まで）。 */
const HOST_FS_ARGUMENT_PORT_COUNT = 4;

/** lrexos モードの、UART・LED・DIP スイッチ・7 セグのほかのポート。HostFS の 16 個のほかは、つながっていない。 */
function hostFsPortDevice(port: number, direction: 'in' | 'out'): PortDevice {
  if (port < PORT_HOST_FS_BASE || port >= PORT_HOST_FS_BASE + HOST_FS_PORT_COUNT) {
    return 'none';
  }
  switch (port) {
    case PORT_HOST_FS_COMMAND:
      return direction === 'in' ? 'hostfs-status' : 'hostfs-command';
    case PORT_HOST_FS_ERROR:
      return 'hostfs-error';
    case PORT_HOST_FS_DATA:
      return 'hostfs-data';
    case PORT_HOST_FS_HANDLE:
      return 'hostfs-handle';
  }
  if (port >= PORT_HOST_FS_LENGTH && port < PORT_HOST_FS_LENGTH + HOST_FS_LENGTH_PORT_COUNT) {
    return 'hostfs-length';
  }
  if (port >= PORT_HOST_FS_ARGUMENT && port < PORT_HOST_FS_ARGUMENT + HOST_FS_ARGUMENT_PORT_COUNT) {
    return 'hostfs-argument';
  }
  return 'hostfs-reserved';
}

/**
 * lrexos モードの番地の領域の表（LrexOS の設計書 2.1 の表のまま。番地の順。すき間も重なりも無い。
 * docs/architecture.md S4b-7）。画面に出す名前だけで、ボードのメモリの割り当て（全部 RAM）は変えない。
 */
export const LREXOS_REGIONS: readonly RegionRange<LrexosRegion>[] = Object.freeze([
  Object.freeze({ name: 'zero-page', start: 0x0000, end: 0x00FF }),
  Object.freeze({ name: 'application', start: 0x0100, end: 0x9FFF }),
  Object.freeze({ name: 'os-code', start: 0xA000, end: 0xEFFF }),
  Object.freeze({ name: 'os-data', start: 0xF000, end: 0xFBFF }),
  Object.freeze({ name: 'os-stack', start: 0xFC00, end: 0xFFFF }),
] as const);

/**
 * 番地の、名前の付いた領域（S4b-7）。名前の表があるのは、lrexos モードだけ。
 *
 * @param mode ボードのモード。既定は標準モード。
 * @returns lrexos モードでは、番地（下位 16 ビット）を含む領域の名前。ほかのモードでは undefined。
 */
export function memoryRegion(address: number, mode: BoardMode = 'standard'): LrexosRegion | undefined {
  if (mode !== 'lrexos') {
    return undefined;
  }
  const at = address & 0xFFFF;
  return LREXOS_REGIONS.find((region) => at >= region.start && at <= region.end)?.name;
}

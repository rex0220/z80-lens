// レジスタの値の読み方、実行前の状態の組み立て、番地の領域とポートの機器
// （docs/architecture.md S2b-2・S2b-3 (b)）。

import {
  PORT_DIP_SWITCH,
  PORT_DISK_COMMAND,
  PORT_DISK_DATA,
  PORT_DISK_DRIVE,
  PORT_DISK_SECTOR,
  PORT_DISK_TRACK,
  PORT_KEY_INPUT,
  PORT_LED,
  PORT_SEVEN_SEGMENT_BASE,
  PORT_UART_DATA,
  PORT_UART_STATUS,
  SEVEN_SEGMENT_DIGIT_COUNT,
  memoryMapOf,
} from '../core';
import type { BoardMode, CpuState, CpuStateKey, StepResult } from '../core';
import type { CpuFlagName, MemoryArea, PortDevice, RegisterName } from './types';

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

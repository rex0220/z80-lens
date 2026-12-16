// レジスタの値の読み方、実行前の状態の組み立て、番地の領域とポートの機器
// （docs/architecture.md S2b-2・S2b-3 (b)）。

import {
  PORT_DIP_SWITCH,
  PORT_LED,
  PORT_RESERVED_KEYPAD,
  PORT_SEVEN_SEGMENT_BASE,
  PORT_UART_DATA,
  PORT_UART_STATUS,
  SEVEN_SEGMENT_DIGIT_COUNT,
  STANDARD_MEMORY_MAP,
} from '../core';
import type { CpuState, CpuStateKey, StepResult } from '../core';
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

/** 番地の領域（ボードのメモリの割り当て `STANDARD_MEMORY_MAP`）。 */
export function memoryArea(address: number): MemoryArea {
  const at = address & 0xFFFF;
  for (const region of STANDARD_MEMORY_MAP) {
    if (at >= region.start && at < region.start + region.size) {
      return region.kind;
    }
  }
  return 'unmapped';
}

/**
 * ポートにつながっている機器（ボードのポートの割り当て）。ポート 0x01 は、読むと UART のステータス、
 * 書くと UART の制御レジスタ（要件のポートの表）。
 */
export function portDevice(port: number, direction: 'in' | 'out'): PortDevice {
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
  if (at === PORT_RESERVED_KEYPAD) {
    return 'reserved';
  }
  return 'none';
}

import { describe, expect, it } from 'vitest';
import { createResetState } from '../../src/core';
import type { StepResult } from '../../src/core';
import { memoryArea, portDevice, registerValue, registerWidth, stateBefore } from '../../src/explain/state';
import { createTestMachine } from '../helpers/machine';

describe('stateBefore', () => {
  it('実行後の状態と stateChanges から、実行前の状態に戻す（真偽値と IM を含む）', () => {
    const machine = createTestMachine({
      // EI / IM 2 / IM 1 / LD HL,0x1234 / HALT
      program: [0xFB, 0xED, 0x5E, 0xED, 0x56, 0x21, 0x34, 0x12, 0x76],
      state: { IFF1: false, IFF2: false, IM: 0 },
    });
    const steps: StepResult[] = [];
    const states = [machine.state()];
    for (let count = 0; count < 5; count++) {
      steps.push(machine.step());
      states.push(machine.state());
    }
    steps.forEach((step, index) => {
      expect(stateBefore(step, states[index + 1]!)).toEqual(states[index]);
    });
  });

  it('渡した状態を書き換えない', () => {
    const machine = createTestMachine({ program: [0x3C] });
    const step = machine.step();
    const after = machine.state();
    const copy = { ...after };
    stateBefore(step, after);
    expect(after).toEqual(copy);
  });
});

describe('registerValue / registerWidth', () => {
  const state = {
    ...createResetState(),
    A: 0x12, F: 0x34, B: 0x56, C: 0x78, D: 0x9A, E: 0xBC, H: 0xDE, L: 0xF0,
    A_: 0x01, F_: 0x23, B_: 0x45, C_: 0x67, D_: 0x89, E_: 0xAB, H_: 0xCD, L_: 0xEF,
    IX: 0x1357, IY: 0x2468, SP: 0xFFF0, PC: 0x4000, I: 0x3F, R: 0x81,
  };

  it.each([
    ['A', 0x12, 8], ['F', 0x34, 8], ['L', 0xF0, 8], ['I', 0x3F, 8], ['R', 0x81, 8],
    ['IXH', 0x13, 8], ['IXL', 0x57, 8], ['IYH', 0x24, 8], ['IYL', 0x68, 8],
    ['AF', 0x1234, 16], ['BC', 0x5678, 16], ['DE', 0x9ABC, 16], ['HL', 0xDEF0, 16],
    ['IX', 0x1357, 16], ['IY', 0x2468, 16], ['SP', 0xFFF0, 16], ['PC', 0x4000, 16],
    ["AF'", 0x0123, 16], ["BC'", 0x4567, 16], ["DE'", 0x89AB, 16], ["HL'", 0xCDEF, 16],
  ] as const)('%s', (name, value, width) => {
    expect(registerValue(state, name)).toBe(value);
    expect(registerWidth(name)).toBe(width);
  });
});

describe('memoryArea（ボードのメモリの割り当て）', () => {
  it.each([
    [0x0000, 'rom'],
    [0x3FFF, 'rom'],
    [0x4000, 'ram'],
    [0xFFFF, 'ram'],
    [0x10000, 'rom'],
  ] as const)('番地 %i（10 進）', (address, area) => {
    expect(memoryArea(address)).toBe(area);
  });
});

describe('portDevice（ボードのポートの割り当て）', () => {
  it.each([
    [0x00, 'uart-data'],
    [0x02, 'none'],
    [0x10, 'led'],
    [0x11, 'dip-switch'],
    [0x12, 'seven-segment'],
    [0x15, 'seven-segment'],
    [0x16, 'none'],
    [0x20, 'key-input'],
    [0x21, 'none'],
    [0x112, 'seven-segment'],
    [0xFF, 'none'],
  ] as const)('ポート %i（10 進）: 読み書きで同じ', (port, device) => {
    expect(portDevice(port, 'in')).toBe(device);
    expect(portDevice(port, 'out')).toBe(device);
  });

  it('ポート 0x01 は、読むと UART のステータス、書くと UART の制御（要件のポートの表）', () => {
    expect(portDevice(0x01, 'in')).toBe('uart-status');
    expect(portDevice(0x01, 'out')).toBe('uart-control');
    expect(portDevice(0x101, 'out')).toBe('uart-control');
  });
});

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

describe('memoryArea（CP/M モード: 全部 RAM。Stage 3b）', () => {
  it.each([0x0000, 0x0100, 0x3FFF, 0x4000, 0xD000, 0xFFFF, 0x10000])('番地 %i（10 進）は RAM', (address) => {
    expect(memoryArea(address, 'cpm')).toBe('ram');
  });

  it('モードを渡さなければ、標準モード', () => {
    expect(memoryArea(0x0000)).toBe(memoryArea(0x0000, 'standard'));
    expect(memoryArea(0x0000, 'standard')).toBe('rom');
  });
});

describe('portDevice（CP/M モード: キー入力が無く、ディスクがある。Stage 3b）', () => {
  it.each([
    [0x00, 'uart-data'],
    [0x10, 'led'],
    [0x11, 'dip-switch'],
    [0x12, 'seven-segment'],
    [0x15, 'seven-segment'],
    [0x20, 'none'],
    [0x2F, 'none'],
    [0x30, 'disk-drive'],
    [0x31, 'disk-track'],
    [0x32, 'disk-sector'],
    [0x34, 'disk-data'],
    [0x35, 'none'],
    [0x3F, 'none'],
    [0x130, 'disk-drive'],
  ] as const)('ポート %i（10 進）: 読み書きで同じ', (port, device) => {
    expect(portDevice(port, 'in', 'cpm')).toBe(device);
    expect(portDevice(port, 'out', 'cpm')).toBe(device);
  });

  it('ポート 0x33 は、読むとステータス、書くとコマンド。ポート 0x01 は標準モードと同じ', () => {
    expect(portDevice(0x33, 'in', 'cpm')).toBe('disk-status');
    expect(portDevice(0x33, 'out', 'cpm')).toBe('disk-command');
    expect(portDevice(0x01, 'in', 'cpm')).toBe('uart-status');
    expect(portDevice(0x01, 'out', 'cpm')).toBe('uart-control');
  });

  it('標準モードでは、ポート 0x30〜0x34 に何も無い（モードを渡さないときも）', () => {
    for (let port = 0x30; port <= 0x34; port++) {
      for (const direction of ['in', 'out'] as const) {
        expect(portDevice(port, direction)).toBe('none');
        expect(portDevice(port, direction, 'standard')).toBe('none');
      }
    }
    expect(portDevice(0x20, 'in', 'standard')).toBe('key-input');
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

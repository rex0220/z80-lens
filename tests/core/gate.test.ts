// ボードの門（docs/architecture.md S4a-3 (b)）。要件: Stage 4a「履歴の分岐の禁止」。
import { describe, expect, it } from 'vitest';
import { PastPositionError, ResetRequiredError } from '../../src/core';
import type { GateState } from '../../src/core';
import { BoardGate, GATE_OPEN, OPEN_GATE } from '../../src/core/gate';

describe('BoardGate', () => {
  it('作った直後は、開いている', () => {
    const { gate } = BoardGate.create();
    expect(gate.state).toBe('open');
    expect(gate.isOpen).toBe(true);
    expect(() => gate.assertOpen('X.y')).not.toThrow();
    expect(() => gate.assertNotPast('X.y')).not.toThrow();
  });

  it('過去位置: 普通の変更も、立て直しの始めも、PastPositionError で拒否する', () => {
    const { gate, control } = BoardGate.create();
    control.set('past');
    expect(gate.state).toBe('past');
    expect(gate.isOpen).toBe(false);
    expect(() => gate.assertOpen('Uart.receive')).toThrow(PastPositionError);
    expect(() => gate.assertOpen('Uart.receive')).toThrow(
      'Uart.receive is not allowed at a past history position',
    );
    expect(() => gate.assertNotPast('Board.reset')).toThrow(PastPositionError);
  });

  it('Reset が要る: 普通の変更は ResetRequiredError で拒否し、立て直しの始めは通す', () => {
    const { gate, control } = BoardGate.create();
    control.set('reset-required');
    expect(gate.state).toBe('reset-required');
    expect(gate.isOpen).toBe(false);
    expect(() => gate.assertOpen('Uart.receive')).toThrow(ResetRequiredError);
    expect(() => gate.assertOpen('Uart.receive')).toThrow(
      'Uart.receive is not allowed until the board is reset',
    );
    expect(() => gate.assertNotPast('Board.reset')).not.toThrow();
  });

  it('開に戻せる', () => {
    const { gate, control } = BoardGate.create();
    for (const state of ['past', 'reset-required'] as const) {
      control.set(state);
      control.set('open');
      expect(gate.state).toBe('open');
      expect(() => gate.assertOpen('X.y')).not.toThrow();
    }
  });

  it('知らない状態は、何も変えずに断る', () => {
    const { gate, control } = BoardGate.create();
    control.set('past');
    expect(() => control.set('closed' as GateState)).toThrow(RangeError);
    expect(gate.state).toBe('past');
  });

  it('門そのものには、状態を変える入口が無い', () => {
    const { gate } = BoardGate.create();
    const names = Object.getOwnPropertyNames(Object.getPrototypeOf(gate)).sort();
    expect(names).toEqual(['assertNotPast', 'assertOpen', 'constructor', 'isOpen', 'refuse', 'state']);
    // 状態と `isOpen` は、読むだけ（代入できない）。
    expect(() => {
      (gate as unknown as { state: GateState }).state = 'past';
    }).toThrow(TypeError);
    expect(() => {
      (gate as unknown as { isOpen: boolean }).isOpen = false;
    }).toThrow(TypeError);
    expect(gate.state).toBe('open');
  });

  it('状態の番号（code）は、状態と対応する（1 命令ごとに見る入口が、これを直接比べる）', () => {
    const { gate, control } = BoardGate.create();
    // CPU とメモリは、この値の写し（0）と比べる（src/core/cpu/z80.ts・src/core/bus/mapped-memory.ts）。
    expect(GATE_OPEN).toBe(0);
    expect(gate.code).toBe(GATE_OPEN);
    control.set('past');
    expect(gate.code).not.toBe(GATE_OPEN);
    control.set('reset-required');
    expect(gate.code).not.toBe(GATE_OPEN);
    control.set('open');
    expect(gate.code).toBe(GATE_OPEN);
    expect(OPEN_GATE.code).toBe(GATE_OPEN);
  });

  it('門ごとに、状態は別', () => {
    const first = BoardGate.create();
    const second = BoardGate.create();
    first.control.set('past');
    expect(first.gate.state).toBe('past');
    expect(second.gate.state).toBe('open');
  });

  it('いつも開いている門（部品を単体で作ったときの既定）は、ほかの門を閉じても開いたまま', () => {
    const { control } = BoardGate.create();
    control.set('reset-required');
    expect(OPEN_GATE.state).toBe('open');
    expect(() => OPEN_GATE.assertOpen('X.y')).not.toThrow();
  });

  it('例外の名前', () => {
    expect(new PastPositionError('A.b').name).toBe('PastPositionError');
    expect(new ResetRequiredError('A.b').name).toBe('ResetRequiredError');
    expect(new PastPositionError('A.b')).toBeInstanceOf(Error);
    expect(new ResetRequiredError('A.b')).toBeInstanceOf(Error);
  });
});

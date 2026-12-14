import { describe, expect, it } from 'vitest';
import { createResetState } from '../../src/core';
import { RecordingIODevice, UNIMPLEMENTED_BYTES, createTestMachine } from './machine';

const NOP = 0x00;
const HALT = 0x76;
const UNIMPLEMENTED = UNIMPLEMENTED_BYTES; // ED 00

describe('createTestMachine', () => {
  it('既定では全域 RAM で、PC は 0x0000、それ以外はリセット直後の状態', () => {
    const machine = createTestMachine();
    expect(machine.memory.regions()).toEqual([{ start: 0x0000, size: 0x10000, kind: 'ram' }]);
    expect(machine.state()).toEqual(createResetState());
  });

  it('program を origin から配置し、PC を origin にする', () => {
    const machine = createTestMachine({ program: [0x01, 0x02, 0x03], origin: 0x8000 });
    expect(machine.memory.peek(0x8000)).toBe(0x01);
    expect(machine.memory.peek(0x8002)).toBe(0x03);
    expect(machine.memory.peek(0x0000)).toBe(0x00);
    expect(machine.state().PC).toBe(0x8000);
  });

  it('state で初期状態を上書きでき、state.PC は origin より優先する', () => {
    const machine = createTestMachine({
      program: [NOP],
      origin: 0x8000,
      state: { A: 0x12, SP: 0x9000, PC: 0x8001 },
    });
    expect(machine.state()).toEqual({ ...createResetState(), A: 0x12, SP: 0x9000, PC: 0x8001 });
  });

  it('regions でメモリマップを指定でき、program は ROM にも配置される', () => {
    const machine = createTestMachine({
      program: [NOP, HALT],
      regions: [
        { start: 0x0000, size: 0x4000, kind: 'rom' },
        { start: 0x4000, size: 0xC000, kind: 'ram' },
      ],
    });
    expect(machine.memory.peek(0x0001)).toBe(HALT);
    expect(machine.memory.write(0x0000, 0xFF)).toBe('rom-protected');
  });

  it('Uint8Array の program を受け取れる', () => {
    const machine = createTestMachine({ program: new Uint8Array([NOP, HALT]) });
    expect(machine.memory.peek(0x0001)).toBe(HALT);
  });

  it('記録用の I/O デバイスが全ポートに割り当てられている', () => {
    const machine = createTestMachine();
    machine.ioDevice.setInput(0x11, 0x5A);

    expect(machine.io.read(0x11)).toBe(0x5A);
    expect(machine.io.read(0x00)).toBe(0xFF);
    expect(machine.io.read(0xFF)).toBe(0xFF);
    machine.io.write(0x10, 0xA5);

    expect(machine.ioDevice.reads).toEqual([0x11, 0x00, 0xFF]);
    expect(machine.ioDevice.writes).toEqual([{ port: 0x10, value: 0xA5 }]);
  });
});

describe('RecordingIODevice', () => {
  it('setInput した値を返し、未設定のポートは 0xFF を返す', () => {
    const device = new RecordingIODevice();
    device.setInput(0x01, 0x00);
    expect(device.read(0x01)).toBe(0x00);
    expect(device.read(0x02)).toBe(0xFF);
    expect(device.reads).toEqual([0x01, 0x02]);
  });
});

describe('stepN', () => {
  it('ちょうど指定した回数だけ実行し、結果を順に返す', () => {
    const machine = createTestMachine({ program: [NOP, NOP, NOP, NOP] });
    const results = machine.stepN(3);
    expect(results.map((result) => result.pc)).toEqual([0x0000, 0x0001, 0x0002]);
    expect(machine.state().PC).toBe(0x0003);
  });

  it('0 回なら何も実行しない', () => {
    const machine = createTestMachine({ program: [NOP] });
    expect(machine.stepN(0)).toEqual([]);
    expect(machine.state().PC).toBe(0x0000);
  });

  it('停止中の step も回数に数える', () => {
    const machine = createTestMachine({ program: [HALT] });
    const results = machine.stepN(3);
    expect(results.map((result) => result.status)).toEqual(['executed', 'halted', 'halted']);
  });

  it('未実装のオペコードに出会うと、アドレスとオペコードを示して例外になる', () => {
    const machine = createTestMachine({ program: [NOP, ...UNIMPLEMENTED] });
    expect(() => machine.stepN(5)).toThrow(/0xED 0x00.*0x0001/);
  });
});

describe('runUntilHalt', () => {
  it('HALT 命令を実行したところで止まり、回数と T ステートの合計を返す', () => {
    const machine = createTestMachine({ program: [NOP, NOP, HALT, NOP] });

    const summary = machine.runUntilHalt();

    expect(summary.steps).toBe(3);
    expect(summary.tStates).toBe(12);
    expect(summary.last.status).toBe('executed');
    expect(summary.last.bytes).toEqual([HALT]);
    expect(summary.last.halted).toBe(true);
    expect(machine.state().PC).toBe(0x0003);
  });

  it('上限ちょうどの回数で止まるプログラムは通る', () => {
    const machine = createTestMachine({ program: [NOP, NOP, HALT] });
    expect(machine.runUntilHalt(3).steps).toBe(3);
  });

  it('上限まで実行しても止まらなければ例外になる', () => {
    // メモリは全域 0x00（NOP）なので、いつまでも止まらない。
    const machine = createTestMachine();
    expect(() => machine.runUntilHalt(100)).toThrow(/did not halt within 100 steps/);
    expect(machine.state().PC).toBe(100);
  });

  it('上限より 1 つ先に HALT があっても例外になる', () => {
    const machine = createTestMachine({ program: [NOP, NOP, HALT] });
    expect(() => machine.runUntilHalt(2)).toThrow(/did not halt/);
  });

  it('未実装のオペコードに出会うと例外になる', () => {
    const machine = createTestMachine({ program: [NOP, ...UNIMPLEMENTED, HALT] });
    expect(() => machine.runUntilHalt()).toThrow(/0xED 0x00.*0x0001/);
  });
});

import { describe, expect, it } from 'vitest';
import { MappedMemory, PortIOBus, Z80Cpu, createResetState } from '../../../src/core';
import type { IOBus, MemoryBus, StepResult } from '../../../src/core';
import { createTestMachine } from '../../helpers/machine';

const NOP = 0x00;
const HALT = 0x76;
/** Phase 1 では実装しないオペコード（DI）。 */
const UNIMPLEMENTED = 0xF3;

/** バスの呼び出しを種類ごとに数える MemoryBus。 */
function createCountingMemory(program: number[]) {
  const inner = new MappedMemory([{ start: 0x0000, size: 0x10000, kind: 'ram' }]);
  inner.load(0x0000, program);
  const counts = { read: 0, peek: 0, write: 0 };
  const bus: MemoryBus = {
    read: (address) => (counts.read++, inner.read(address)),
    peek: (address) => (counts.peek++, inner.peek(address)),
    write: (address, value) => (counts.write++, inner.write(address, value)),
  };
  return { bus, counts };
}

describe('Z80Cpu: 構築とリセット', () => {
  it('構築直後はリセット直後の状態', () => {
    const cpu = new Z80Cpu(new MappedMemory([]), new PortIOBus());
    expect(cpu.getState()).toEqual(createResetState());
  });

  it('reset は実行で変わった状態を、リセット直後の値に戻す', () => {
    const machine = createTestMachine({
      program: [NOP, NOP, HALT],
      state: { A: 0x12, B: 0x34, IX: 0x5678, SP: 0x8000, IFF1: true, IM: 2 },
    });
    machine.runUntilHalt();
    expect(machine.state()).not.toEqual(createResetState());

    machine.cpu.reset();

    expect(machine.state()).toEqual(createResetState());
  });

  it('reset はメモリに触れない', () => {
    const machine = createTestMachine({ program: [NOP, HALT] });
    machine.memory.write(0x8000, 0xAB);

    machine.cpu.reset();

    expect(machine.memory.peek(0x0000)).toBe(NOP);
    expect(machine.memory.peek(0x0001)).toBe(HALT);
    expect(machine.memory.peek(0x8000)).toBe(0xAB);
  });

  it('MemoryBus / IOBus を満たす任意のオブジェクトで動く（具体的な実装に依存しない）', () => {
    const memory: MemoryBus = {
      read: () => NOP,
      peek: () => NOP,
      write: () => 'unmapped',
    };
    const io: IOBus = { read: () => 0xFF, write: () => {} };
    const cpu = new Z80Cpu(memory, io);

    expect(cpu.step().status).toBe('executed');
    expect(cpu.getState().PC).toBe(0x0001);
  });
});

describe('Z80Cpu: getState / setState', () => {
  it('getState はコピーを返す（書き換えても CPU に影響しない）', () => {
    const cpu = new Z80Cpu(new MappedMemory([]), new PortIOBus());
    const state = cpu.getState();
    state.A = 0x12;
    state.PC = 0x1234;
    expect(cpu.getState()).toEqual(createResetState());
  });

  it('setState は指定したフィールドだけを書き換える', () => {
    const cpu = new Z80Cpu(new MappedMemory([]), new PortIOBus());
    cpu.setState({ A: 0x12, H_: 0x34, PC: 0x8000, IFF1: true, IM: 1, halted: true });
    expect(cpu.getState()).toEqual({
      ...createResetState(),
      A: 0x12,
      H_: 0x34,
      PC: 0x8000,
      IFF1: true,
      IM: 1,
      halted: true,
    });
  });

  it('setState は undefined の指定を無視する', () => {
    const cpu = new Z80Cpu(new MappedMemory([]), new PortIOBus());
    cpu.setState({ A: undefined, B: 0x01 });
    expect(cpu.getState()).toEqual({ ...createResetState(), B: 0x01 });
  });

  it('setState は範囲外の値を例外にし、その呼び出しでは何も書き換えない', () => {
    const cpu = new Z80Cpu(new MappedMemory([]), new PortIOBus());
    expect(() => cpu.setState({ B: 0x01, A: 0x100 })).toThrow(RangeError);
    expect(() => cpu.setState({ B: 0x01, PC: 0x10000 })).toThrow(RangeError);
    expect(() => cpu.setState({ B: 0x01, SP: -1 })).toThrow(RangeError);
    expect(() => cpu.setState({ B: 0x01, IM: 3 as never })).toThrow(RangeError);
    expect(() => cpu.setState({ B: 0x01, halted: 1 as never })).toThrow(TypeError);
    expect(() => cpu.setState({ B: 0x01, BC: 0x1234 } as never)).toThrow(TypeError);
    expect(cpu.getState()).toEqual(createResetState());
  });
});

describe('Z80Cpu: NOP', () => {
  it('PC と R が 1 進み、4 T ステートを消費する（StepResult の全体）', () => {
    const machine = createTestMachine({ program: [NOP] });

    const result = machine.step();

    expect(result).toEqual({
      status: 'executed',
      pc: 0x0000,
      bytes: [NOP],
      tStates: 4,
      halted: false,
      stateChanges: [
        { key: 'PC', oldValue: 0x0000, newValue: 0x0001 },
        { key: 'R', oldValue: 0x00, newValue: 0x01 },
      ],
      changedFlags: 0x00,
      memoryReads: [{ address: 0x0000, value: NOP, kind: 'fetch' }],
      memoryWrites: [],
      ioEvents: [],
    } satisfies StepResult);
    expect(machine.state()).toEqual({ ...createResetState(), PC: 0x0001, R: 0x01 });
  });

  it('PC と R 以外の状態を変えない', () => {
    const initial = {
      ...{ A: 0x01, F: 0x02, B: 0x03, C: 0x04, D: 0x05, E: 0x06, H: 0x07, L: 0x08 },
      ...{ A_: 0x11, F_: 0x12, B_: 0x13, C_: 0x14, D_: 0x15, E_: 0x16, H_: 0x17, L_: 0x18 },
      ...{ IX: 0x1111, IY: 0x2222, SP: 0x3333, I: 0x21 },
      ...{ IFF1: true, IFF2: true, IM: 2 as const },
    };
    const machine = createTestMachine({ program: [NOP], state: initial });

    machine.step();

    expect(machine.state()).toEqual({ ...createResetState(), ...initial, PC: 0x0001, R: 0x01 });
  });

  it('origin から配置したプログラムを、その位置から実行する', () => {
    const machine = createTestMachine({ program: [NOP, NOP], origin: 0x8000 });
    const [first, second] = machine.stepN(2);
    expect(first?.pc).toBe(0x8000);
    expect(second?.pc).toBe(0x8001);
    expect(machine.state().PC).toBe(0x8002);
  });

  it('0xFFFF の命令を実行すると PC は 0x0000 に戻る', () => {
    const machine = createTestMachine({ state: { PC: 0xFFFF } });
    const result = machine.step();
    expect(result.pc).toBe(0xFFFF);
    expect(machine.state().PC).toBe(0x0000);
  });

  it('オペコードはバスの read で 1 回だけ読む', () => {
    const { bus, counts } = createCountingMemory([NOP]);
    const cpu = new Z80Cpu(bus, new PortIOBus());

    cpu.step();

    expect(counts.read).toBe(1);
    expect(counts.write).toBe(0);
  });
});

describe('Z80Cpu: R レジスタ', () => {
  it('命令を 1 つ実行するたびに 1 進む', () => {
    const machine = createTestMachine({ program: [NOP, NOP, NOP] });
    machine.stepN(3);
    expect(machine.state().R).toBe(0x03);
  });

  it('下位 7bit だけが進み、0x7F の次は 0x00', () => {
    const machine = createTestMachine({ program: [NOP, NOP], state: { R: 0x7E } });
    machine.step();
    expect(machine.state().R).toBe(0x7F);
    machine.step();
    expect(machine.state().R).toBe(0x00);
  });

  it('bit7 は保持する（0xFF の次は 0x80）', () => {
    const machine = createTestMachine({ program: [NOP, NOP], state: { R: 0xFE } });
    machine.step();
    expect(machine.state().R).toBe(0xFF);
    machine.step();
    expect(machine.state().R).toBe(0x80);
  });
});

describe('Z80Cpu: HALT', () => {
  it('HALT 命令の実行: PC は HALT の次へ進み、halted が真になる（StepResult の全体）', () => {
    const machine = createTestMachine({ program: [HALT] });

    const result = machine.step();

    expect(result).toEqual({
      status: 'executed',
      pc: 0x0000,
      bytes: [HALT],
      tStates: 4,
      halted: true,
      stateChanges: [
        { key: 'PC', oldValue: 0x0000, newValue: 0x0001 },
        { key: 'R', oldValue: 0x00, newValue: 0x01 },
        { key: 'halted', oldValue: 0, newValue: 1 },
      ],
      changedFlags: 0x00,
      memoryReads: [{ address: 0x0000, value: HALT, kind: 'fetch' }],
      memoryWrites: [],
      ioEvents: [],
    } satisfies StepResult);
    expect(machine.state()).toEqual({
      ...createResetState(),
      PC: 0x0001,
      R: 0x01,
      halted: true,
    });
  });

  it('停止中の step: 命令を取り出さず、R と T ステートだけが進む（StepResult の全体）', () => {
    const machine = createTestMachine({ program: [HALT, NOP] });
    machine.step();

    const result = machine.step();

    expect(result).toEqual({
      status: 'halted',
      pc: 0x0001,
      bytes: [],
      tStates: 4,
      halted: true,
      stateChanges: [{ key: 'R', oldValue: 0x01, newValue: 0x02 }],
      changedFlags: 0x00,
      memoryReads: [],
      memoryWrites: [],
      ioEvents: [],
    } satisfies StepResult);
  });

  it('停止状態は何度 step を呼んでも続き、PC は HALT の次のまま', () => {
    const machine = createTestMachine({ program: [NOP, HALT, NOP, NOP] });
    machine.stepN(2);

    const results = machine.stepN(5);

    expect(results.map((result) => result.status)).toEqual(Array(5).fill('halted'));
    expect(results.every((result) => result.halted)).toBe(true);
    expect(machine.state().PC).toBe(0x0002);
    expect(machine.state().halted).toBe(true);
    expect(machine.state().R).toBe(0x07);
  });

  it('停止中の step はバスを一切呼ばない', () => {
    const { bus, counts } = createCountingMemory([HALT]);
    const cpu = new Z80Cpu(bus, new PortIOBus());
    cpu.step();
    const afterHalt = { ...counts };

    cpu.step();
    cpu.step();

    expect(counts).toEqual(afterHalt);
  });

  it('停止中でも R の bit7 は保持する', () => {
    const machine = createTestMachine({ program: [HALT], state: { R: 0xFE } });
    machine.stepN(3);
    expect(machine.state().R).toBe(0x81);
  });

  it('reset で停止状態が解け、0x0000 から再び実行する', () => {
    const machine = createTestMachine({ program: [NOP, HALT] });
    machine.runUntilHalt();
    expect(machine.state().halted).toBe(true);

    machine.cpu.reset();

    expect(machine.state().halted).toBe(false);
    const result = machine.step();
    expect(result.status).toBe('executed');
    expect(result.pc).toBe(0x0000);
    expect(result.halted).toBe(false);
  });

  it('setState で halted を真にすると、次の step から停止中として扱う', () => {
    const machine = createTestMachine({ program: [NOP], state: { halted: true } });
    const result = machine.step();
    expect(result.status).toBe('halted');
    expect(machine.state().PC).toBe(0x0000);
  });
});

describe('Z80Cpu: 未実装オペコード', () => {
  it('状態を一切変えず、unimplemented を返す（StepResult の全体）', () => {
    const machine = createTestMachine({
      program: [UNIMPLEMENTED],
      origin: 0x0100,
      state: { A: 0x12, F: 0x34, SP: 0x8000, R: 0x05 },
    });
    const before = machine.state();

    const result = machine.cpu.step();

    expect(result).toEqual({
      status: 'unimplemented',
      pc: 0x0100,
      bytes: [UNIMPLEMENTED],
      tStates: 0,
      halted: false,
      stateChanges: [],
      changedFlags: 0x00,
      memoryReads: [],
      memoryWrites: [],
      ioEvents: [],
    } satisfies StepResult);
    // PC はフェッチ前の値のまま、R も進まない
    expect(machine.state()).toEqual(before);
    expect(machine.state().PC).toBe(0x0100);
    expect(machine.state().R).toBe(0x05);
  });

  it('同じ場所で step を呼び直しても、同じ結果になる', () => {
    const machine = createTestMachine({ program: [NOP, UNIMPLEMENTED] });
    machine.step();
    const before = machine.state();

    const first = machine.cpu.step();
    const second = machine.cpu.step();
    const third = machine.cpu.step();

    expect(first.status).toBe('unimplemented');
    expect(second).toEqual(first);
    expect(third).toEqual(first);
    expect(machine.state()).toEqual(before);
  });

  it('バスの read / write を呼ばない（peek だけで判定する）', () => {
    const { bus, counts } = createCountingMemory([UNIMPLEMENTED]);
    const cpu = new Z80Cpu(bus, new PortIOBus());

    cpu.step();

    expect(counts.read).toBe(0);
    expect(counts.write).toBe(0);
    expect(counts.peek).toBe(1);
  });

  it('プレフィックス（CB・DD・ED・FD）も未実装として扱う', () => {
    for (const prefix of [0xCB, 0xDD, 0xED, 0xFD]) {
      const machine = createTestMachine({ program: [prefix, 0x00] });
      const result = machine.cpu.step();
      expect(result.status).toBe('unimplemented');
      expect(result.bytes).toEqual([prefix]);
      expect(machine.state().PC).toBe(0x0000);
    }
  });

  it('例外を投げない', () => {
    const machine = createTestMachine({ program: [UNIMPLEMENTED] });
    expect(() => machine.cpu.step()).not.toThrow();
  });
});

describe('Z80Cpu: StepResult の独立性', () => {
  it('以前の step の結果は、後の step で書き換わらない', () => {
    const machine = createTestMachine({ program: [NOP, HALT] });

    const first = machine.step();
    const snapshot = structuredClone(first);
    machine.step();
    machine.step();

    expect(first).toEqual(snapshot);
  });

  it('step ごとに別の配列を返す', () => {
    const machine = createTestMachine({ program: [NOP, NOP] });
    const first = machine.step();
    const second = machine.step();
    expect(second.bytes).not.toBe(first.bytes);
    expect(second.memoryReads).not.toBe(first.memoryReads);
    expect(second.stateChanges).not.toBe(first.stateChanges);
  });

  it('T ステートを合計すると、実行した命令の分だけ進む', () => {
    const machine = createTestMachine({ program: [NOP, NOP, NOP, HALT] });
    const summary = machine.runUntilHalt();
    expect(summary.steps).toBe(4);
    expect(summary.tStates).toBe(16);
  });
});

describe('Z80Cpu: pc と halted（状態を複製しない読み出し）', () => {
  it('pc は getState().PC と同じ値で、step のたびに進む', () => {
    const machine = createTestMachine({ program: [NOP, NOP, HALT], origin: 0x1234 });
    expect(machine.cpu.pc).toBe(0x1234);
    machine.step();
    expect(machine.cpu.pc).toBe(0x1235);
    expect(machine.cpu.pc).toBe(machine.state().PC);
  });

  it('setState と reset の結果が反映される', () => {
    const machine = createTestMachine({ program: [NOP] });
    machine.cpu.setState({ PC: 0xFFFF, halted: true });
    expect(machine.cpu.pc).toBe(0xFFFF);
    expect(machine.cpu.halted).toBe(true);
    machine.cpu.reset();
    expect(machine.cpu.pc).toBe(0x0000);
    expect(machine.cpu.halted).toBe(false);
  });

  it('halted は HALT 命令の実行で真になる', () => {
    const machine = createTestMachine({ program: [NOP, HALT] });
    expect(machine.cpu.halted).toBe(false);
    machine.step();
    expect(machine.cpu.halted).toBe(false);
    machine.step();
    expect(machine.cpu.halted).toBe(true);
    expect(machine.cpu.pc).toBe(0x0002);
  });

  it('未実装のオペコードでは pc は動かない', () => {
    const machine = createTestMachine({ program: [UNIMPLEMENTED] });
    machine.cpu.step();
    expect(machine.cpu.pc).toBe(0x0000);
  });
});

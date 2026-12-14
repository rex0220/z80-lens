import { describe, expect, it } from 'vitest';
import { MappedMemory, PortIOBus, Z80Cpu, createResetState } from '../../../src/core';
import type { IOBus, MemoryBus, StepResult } from '../../../src/core';
import { CPU_STATE_KEYS, PACKED_STATE_LENGTH } from '../../../src/core/cpu/state';
import { ACCESS_FETCH, ACCESS_WRITE } from '../../../src/core/cpu/step-trace';
import { UNIMPLEMENTED_BYTES, createTestMachine } from '../../helpers/machine';

const NOP = 0x00;
const HALT = 0x76;
/** 未実装で止まるバイト列（ED 00）。 */
const UNIMPLEMENTED = UNIMPLEMENTED_BYTES;

/** バスの呼び出しを種類ごとに数える MemoryBus。 */
function createCountingMemory(program: readonly number[]) {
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
      interrupt: undefined,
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
      interrupt: undefined,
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
      interrupt: undefined,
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
      program: UNIMPLEMENTED,
      origin: 0x0100,
      state: { A: 0x12, F: 0x34, SP: 0x8000, R: 0x05 },
    });
    const before = machine.state();

    const result = machine.cpu.step();

    expect(result).toEqual({
      status: 'unimplemented',
      interrupt: undefined,
      pc: 0x0100,
      bytes: UNIMPLEMENTED,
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
    const machine = createTestMachine({ program: [NOP, ...UNIMPLEMENTED] });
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
    const { bus, counts } = createCountingMemory(UNIMPLEMENTED);
    const cpu = new Z80Cpu(bus, new PortIOBus());

    cpu.step();

    expect(counts.read).toBe(0);
    expect(counts.write).toBe(0);
    expect(counts.peek).toBeGreaterThan(0);
  });

  it('プレフィックスの先を調べるときも、バスの read / write を呼ばない', () => {
    for (const program of [
      [0xED, 0x00],
      [0xDD, 0x00],
      [0xFD, 0x00],
      [0xDD, 0xCB, 0x05, 0x00],
      [0xFD, 0xCB, 0x05, 0x00],
    ]) {
      const { bus, counts } = createCountingMemory(program);
      const cpu = new Z80Cpu(bus, new PortIOBus());

      expect(cpu.step().status, `${program}`).toBe('unimplemented');

      expect(counts.read, `${program}`).toBe(0);
      expect(counts.write, `${program}`).toBe(0);
      expect(counts.peek, `${program}`).toBeGreaterThan(0);
    }
  });

  it('プレフィックス（DD・ED・FD）の先が未実装なら、プレフィックスと次のバイトを返す', () => {
    // CB の先は 256 個すべて実装済みなので、止まる並びが無い
    for (const prefix of [0xDD, 0xED, 0xFD]) {
      const machine = createTestMachine({ program: [prefix, 0x00, 0x11, 0x22] });
      const result = machine.cpu.step();
      expect(result.status).toBe('unimplemented');
      expect(result.bytes).toEqual([prefix, 0x00]);
      expect(machine.state().PC).toBe(0x0000);
    }
  });

  it('DD CB d xx / FD CB d xx の先が未実装なら、4 バイトを返す', () => {
    // 最後のバイトが 00: 結果をレジスタにも入れる形（RLC (IX+d),B）。マニュアルに無く、実装しない
    for (const prefix of [0xDD, 0xFD]) {
      const machine = createTestMachine({ program: [prefix, 0xCB, 0x05, 0x00, 0x33] });
      const result = machine.cpu.step();
      expect(result.status).toBe('unimplemented');
      expect(result.bytes).toEqual([prefix, 0xCB, 0x05, 0x00]);
      expect(machine.state().PC).toBe(0x0000);
    }
  });

  it('例外を投げない', () => {
    const machine = createTestMachine({ program: UNIMPLEMENTED });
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
    const machine = createTestMachine({ program: UNIMPLEMENTED });
    machine.cpu.step();
    expect(machine.cpu.pc).toBe(0x0000);
  });
});

describe('Z80Cpu: advance（結果のオブジェクトを作らない実行）', () => {
  /** LD A,0x12 / LD (0x8000),A / PUSH AF / OUT (0x10),A / IN A,(0x11) / JR +0 / HALT */
  const PROGRAM = [
    ...[0x3E, 0x12],
    ...[0x32, 0x00, 0x80],
    0xF5,
    ...[0xD3, 0x10],
    ...[0xDB, 0x11],
    ...[0x18, 0x00],
    HALT,
  ];

  it('消費した T ステート数を返す', () => {
    const machine = createTestMachine({ program: PROGRAM, state: { SP: 0x9000 } });
    const tStates = Array.from({ length: 7 }, () => machine.cpu.advance());
    expect(tStates).toEqual([7, 13, 11, 11, 11, 12, 4]);
  });

  it('step と同じだけ状態・メモリ・I/O を進める', () => {
    const stepped = createTestMachine({ program: PROGRAM, state: { SP: 0x9000 } });
    const advanced = createTestMachine({ program: PROGRAM, state: { SP: 0x9000 } });
    stepped.ioDevice.setInput(0x11, 0x5A);
    advanced.ioDevice.setInput(0x11, 0x5A);

    for (let index = 0; index < 9; index++) {
      const result = stepped.cpu.step();
      expect(advanced.cpu.advance(), `step ${index}`).toBe(result.tStates);
      expect(advanced.state(), `step ${index}`).toEqual(stepped.state());
    }
    expect(advanced.memory.peek(0x8000)).toBe(0x12);
    expect(advanced.memory.peek(0x8FFF)).toBe(stepped.memory.peek(0x8FFF));
    expect(advanced.memory.peek(0x8FFE)).toBe(stepped.memory.peek(0x8FFE));
    expect(advanced.ioDevice.writes).toEqual(stepped.ioDevice.writes);
    expect(advanced.state().A).toBe(0x5A);
    expect(advanced.cpu.halted).toBe(true);
  });

  it('停止中は 4 を返し、R だけが進む', () => {
    const machine = createTestMachine({ program: [HALT] });
    machine.cpu.advance();
    const before = machine.state();
    expect(machine.cpu.advance()).toBe(4);
    expect(machine.state()).toEqual({ ...before, R: before.R + 1 });
  });

  it('未実装のオペコードでは 0 を返し、状態を一切変えない', () => {
    const machine = createTestMachine({ program: UNIMPLEMENTED });
    const before = machine.state();
    expect(machine.cpu.advance()).toBe(0);
    expect(machine.cpu.advance()).toBe(0);
    expect(machine.state()).toEqual(before);
  });

  it('未実装のオペコードでは、バスの read / write を呼ばない', () => {
    const { bus, counts } = createCountingMemory(UNIMPLEMENTED);
    const cpu = new Z80Cpu(bus, new PortIOBus());
    cpu.advance();
    expect(counts.read).toBe(0);
    expect(counts.write).toBe(0);
  });
});

describe('Z80Cpu: lastResult', () => {
  const PROGRAM = [...[0x3E, 0x12], ...[0x32, 0x00, 0x80], 0xF5, ...[0xD3, 0x10], HALT];

  it('まだ実行していなければ undefined', () => {
    const machine = createTestMachine({ program: [NOP] });
    expect(machine.cpu.lastResult()).toBeUndefined();
  });

  it('advance の後は、同じ命令を step で実行したときと同じ結果を返す', () => {
    const stepped = createTestMachine({ program: PROGRAM, state: { SP: 0x9000 } });
    const advanced = createTestMachine({ program: PROGRAM, state: { SP: 0x9000 } });

    for (let index = 0; index < 7; index++) {
      const expected = stepped.cpu.step();
      advanced.cpu.advance();
      expect(advanced.cpu.lastResult(), `step ${index}`).toEqual(expected);
    }
  });

  it('step の後は、step が返した結果と同じ中身の、別のオブジェクトを返す', () => {
    const machine = createTestMachine({ program: PROGRAM, state: { SP: 0x9000 } });
    machine.cpu.step();
    const result = machine.cpu.step();
    const again = machine.cpu.lastResult();
    expect(again).toEqual(result);
    expect(again).not.toBe(result);
    expect(again?.memoryWrites).not.toBe(result.memoryWrites);
  });

  it('何命令か advance した後は、最後の 1 命令だけを返す', () => {
    const machine = createTestMachine({ program: PROGRAM, state: { SP: 0x9000 } });
    machine.cpu.advance();
    machine.cpu.advance();
    machine.cpu.advance();
    expect(machine.cpu.lastResult()).toMatchObject({
      status: 'executed',
      interrupt: undefined,
      pc: 0x0005,
      bytes: [0xF5],
      tStates: 11,
      memoryWrites: [
        { address: 0x8FFF, oldValue: 0x00, newValue: 0x12, status: 'written' },
        { address: 0x8FFE, oldValue: 0x00, newValue: 0xFF, status: 'written' },
      ],
      ioEvents: [],
    });
  });

  it('停止中の 1 サイクルの結果を返す', () => {
    const machine = createTestMachine({ program: [HALT] });
    machine.cpu.advance();
    machine.cpu.advance();
    expect(machine.cpu.lastResult()).toEqual({
      status: 'halted',
      interrupt: undefined,
      pc: 0x0001,
      bytes: [],
      tStates: 4,
      halted: true,
      stateChanges: [{ key: 'R', oldValue: 1, newValue: 2 }],
      changedFlags: 0,
      memoryReads: [],
      memoryWrites: [],
      ioEvents: [],
    });
  });

  it('未実装のオペコードの結果を返す（前の命令の記録が混ざらない）', () => {
    const machine = createTestMachine({ program: [...[0x32, 0x00, 0x80], ...UNIMPLEMENTED] });
    machine.cpu.advance();
    machine.cpu.advance();
    expect(machine.cpu.lastResult()).toEqual({
      status: 'unimplemented',
      interrupt: undefined,
      pc: 0x0003,
      bytes: UNIMPLEMENTED,
      tStates: 0,
      halted: false,
      stateChanges: [],
      changedFlags: 0,
      memoryReads: [],
      memoryWrites: [],
      ioEvents: [],
    });
  });

  it('停止中の 1 サイクルの後に Reset して実行した命令は、executed になる', () => {
    const machine = createTestMachine({ program: [HALT] });
    machine.cpu.step();
    expect(machine.cpu.step().status).toBe('halted');
    machine.cpu.reset();
    const result = machine.cpu.step();
    expect(result.status).toBe('executed');
    expect(result.bytes).toEqual([HALT]);
    expect(machine.cpu.lastResult()?.status).toBe('executed');
  });

  it('未実装で止まった後に、別の場所から実行した命令は executed になる', () => {
    const machine = createTestMachine({ program: [...UNIMPLEMENTED, NOP] });
    expect(machine.cpu.step().status).toBe('unimplemented');
    machine.cpu.setState({ PC: 0x0001 });
    expect(machine.cpu.step()).toMatchObject({ status: 'executed', pc: 0x0001, bytes: [NOP] });
  });

  it('reset の後は undefined', () => {
    const machine = createTestMachine({ program: [NOP, NOP] });
    machine.cpu.step();
    machine.cpu.reset();
    expect(machine.cpu.lastResult()).toBeUndefined();
  });

  it('setState の後は undefined（何も変えない呼び出しを含む）', () => {
    const machine = createTestMachine({ program: [NOP, NOP, NOP] });
    machine.cpu.step();
    machine.cpu.setState({ A: 0x00 });
    expect(machine.cpu.lastResult()).toBeUndefined();

    machine.cpu.step();
    expect(machine.cpu.lastResult()).toBeDefined();
    machine.cpu.setState({});
    expect(machine.cpu.lastResult()).toBeUndefined();
  });

  it('setState が例外を投げたときは、状態が変わっていないので結果も残る', () => {
    const machine = createTestMachine({ program: [NOP] });
    const result = machine.cpu.step();
    expect(() => machine.cpu.setState({ A: 0x100 })).toThrow(RangeError);
    expect(machine.cpu.lastResult()).toEqual(result);
  });

  it('undefined になった後も、次の実行でまた返るようになる', () => {
    const machine = createTestMachine({ program: [NOP, NOP] });
    machine.cpu.step();
    machine.cpu.reset();
    const result = machine.cpu.step();
    expect(machine.cpu.lastResult()).toEqual(result);
  });

  it('命令の途中で例外が出たら undefined（中途半端な記録を返さない）', () => {
    const inner = new MappedMemory([{ start: 0x0000, size: 0x10000, kind: 'ram' }]);
    inner.load(0x0000, [NOP, ...[0x32, 0x00, 0x80]]);
    const bus: MemoryBus = {
      read: (address) => inner.read(address),
      peek: (address) => inner.peek(address),
      write: () => {
        throw new Error('bus failure');
      },
    };
    const cpu = new Z80Cpu(bus, new PortIOBus());
    cpu.step();
    expect(cpu.lastResult()).toBeDefined();
    expect(() => cpu.advance()).toThrow('bus failure');
    expect(cpu.lastResult()).toBeUndefined();
  });

  it('以前に返した結果は、後の実行で書き換わらない', () => {
    const machine = createTestMachine({ program: PROGRAM, state: { SP: 0x9000 } });
    machine.cpu.advance();
    machine.cpu.advance();
    const result = machine.cpu.lastResult();
    const snapshot = structuredClone(result);
    machine.cpu.advance();
    machine.cpu.advance();
    expect(result).toEqual(snapshot);
  });
});

describe('Z80Cpu: lastTrace（履歴が写すための記録）', () => {
  it('まだ実行していなければ undefined', () => {
    const machine = createTestMachine({ program: [NOP] });
    expect(machine.cpu.lastTrace).toBeUndefined();
  });

  it('直前の命令の、実行前の状態・アクセス・種類・T ステート数が入っている', () => {
    // LD (0x8000),A
    const machine = createTestMachine({ program: [NOP, ...[0x32, 0x00, 0x80]], state: { A: 0x5A } });
    machine.cpu.advance();
    const before = machine.state();
    machine.cpu.advance();

    const trace = machine.cpu.lastTrace;
    expect(trace).toBeDefined();
    expect(Array.from(trace?.before ?? [])).toEqual(CPU_STATE_KEYS.map((key) => Number(before[key])));
    expect(trace?.status).toBe('executed');
    expect(trace?.tStates).toBe(13);
    expect(trace?.accessCount).toBe(4);
    expect(Array.from(trace?.accessKind.subarray(0, 4) ?? [])).toEqual([
      ACCESS_FETCH,
      ACCESS_FETCH,
      ACCESS_FETCH,
      ACCESS_WRITE,
    ]);
    expect(trace?.accessAddress[3]).toBe(0x8000);
    expect(trace?.accessValue[3]).toBe(0x00);
    expect(trace?.accessNewValue[3]).toBe(0x5A);
  });

  it('停止中の 1 サイクルは halted、未実装は unimplemented', () => {
    const machine = createTestMachine({ program: [HALT] });
    machine.cpu.advance();
    machine.cpu.advance();
    expect(machine.cpu.lastTrace?.status).toBe('halted');
    expect(machine.cpu.lastTrace?.tStates).toBe(4);
    expect(machine.cpu.lastTrace?.accessCount).toBe(0);

    const other = createTestMachine({ program: UNIMPLEMENTED });
    other.cpu.advance();
    expect(other.cpu.lastTrace?.status).toBe('unimplemented');
    expect(other.cpu.lastTrace?.tStates).toBe(0);
    expect(other.cpu.lastTrace?.accessCount).toBe(0);
  });

  it('reset・setState・loadPackedState の後は undefined', () => {
    const machine = createTestMachine({ program: [NOP, NOP, NOP, NOP] });
    machine.cpu.step();
    expect(machine.cpu.lastTrace).toBeDefined();
    machine.cpu.reset();
    expect(machine.cpu.lastTrace).toBeUndefined();

    machine.cpu.step();
    machine.cpu.setState({ A: 0x00 });
    expect(machine.cpu.lastTrace).toBeUndefined();

    machine.cpu.step();
    const packed = new Uint16Array(PACKED_STATE_LENGTH);
    machine.cpu.savePackedState(packed, 0);
    expect(machine.cpu.lastTrace).toBeDefined();
    machine.cpu.loadPackedState(packed, 0);
    expect(machine.cpu.lastTrace).toBeUndefined();
    expect(machine.cpu.lastResult()).toBeUndefined();
  });
});

describe('Z80Cpu: savePackedState / loadPackedState', () => {
  it('控えた状態へ、後から戻せる', () => {
    const machine = createTestMachine({
      program: [...[0x3E, 0x12], ...[0x06, 0x34], 0x80, 0x08, 0xD9, HALT],
      state: { SP: 0x9000, IX: 0x1111, IY: 0x2222 },
    });
    machine.cpu.step();
    const saved = machine.state();
    const packed = new Uint16Array(PACKED_STATE_LENGTH * 2).fill(0xAAAA);
    machine.cpu.savePackedState(packed, PACKED_STATE_LENGTH);
    expect(Array.from(packed.subarray(0, PACKED_STATE_LENGTH))).toEqual(
      new Array<number>(PACKED_STATE_LENGTH).fill(0xAAAA),
    );

    machine.runUntilHalt();
    expect(machine.state()).not.toEqual(saved);
    expect(machine.cpu.halted).toBe(true);

    machine.cpu.loadPackedState(packed, PACKED_STATE_LENGTH);
    expect(machine.state()).toEqual(saved);
    expect(machine.cpu.halted).toBe(false);
    expect(machine.cpu.pc).toBe(0x0002);
  });

  it('戻した状態から、同じ実行をやり直せる', () => {
    const machine = createTestMachine({ program: [...[0x3E, 0x12], 0x3C, 0x3C, HALT] });
    const packed = new Uint16Array(PACKED_STATE_LENGTH);
    machine.cpu.savePackedState(packed, 0);
    const first = [machine.step(), machine.step(), machine.step()];

    machine.cpu.loadPackedState(packed, 0);
    const second = [machine.step(), machine.step(), machine.step()];
    expect(second).toEqual(first);
  });

  it('savePackedState は状態を変えず、記録も残す', () => {
    const machine = createTestMachine({ program: [NOP, NOP] });
    const result = machine.step();
    const before = machine.state();
    machine.cpu.savePackedState(new Uint16Array(PACKED_STATE_LENGTH), 0);
    expect(machine.state()).toEqual(before);
    expect(machine.cpu.lastResult()).toEqual(result);
  });

  // Codex レビュー（Phase 3）ユニット 1 の m-3: 収まらない場所を渡されたら、黙って 0 を読み込まない。
  describe('収まらない場所', () => {
    const OUT_OF_RANGE: readonly (readonly [string, number, number])[] = [
      ['1 つ足りない配列', PACKED_STATE_LENGTH - 1, 0],
      ['空の配列', 0, 0],
      ['最後の 1 つがはみ出す位置', PACKED_STATE_LENGTH * 2, PACKED_STATE_LENGTH + 1],
      ['配列の終わり', PACKED_STATE_LENGTH, PACKED_STATE_LENGTH],
      ['負の位置', PACKED_STATE_LENGTH * 2, -1],
      ['整数でない位置', PACKED_STATE_LENGTH * 2, 0.5],
      ['NaN', PACKED_STATE_LENGTH * 2, Number.NaN],
    ];

    it.each(OUT_OF_RANGE)('loadPackedState は %s を断り、状態も記録も変えない', (_name, length, offset) => {
      const machine = createTestMachine({ program: [...[0x3E, 0x12], NOP], state: { SP: 0x9000 } });
      const result = machine.step();
      const before = machine.state();

      expect(() => machine.cpu.loadPackedState(new Uint16Array(length), offset)).toThrow(RangeError);
      expect(machine.state()).toEqual(before);
      expect(machine.cpu.lastResult()).toEqual(result);
    });

    it.each(OUT_OF_RANGE)('savePackedState は %s を断り、何も書かない', (_name, length, offset) => {
      const machine = createTestMachine({ program: [NOP] });
      const target = new Uint16Array(length).fill(0xAAAA);

      expect(() => machine.cpu.savePackedState(target, offset)).toThrow(RangeError);
      expect(Array.from(target)).toEqual(new Array<number>(length).fill(0xAAAA));
    });

    it('ちょうど収まる最後の位置は使える', () => {
      const machine = createTestMachine({ program: [...[0x3E, 0x12], NOP], state: { SP: 0x9000 } });
      machine.step();
      const saved = machine.state();
      const packed = new Uint16Array(PACKED_STATE_LENGTH + 1);

      machine.cpu.savePackedState(packed, 1);
      machine.step();
      machine.cpu.loadPackedState(packed, 1);
      expect(machine.state()).toEqual(saved);
    });

    it('例外は、位置・配列の長さ・要る長さを伝える', () => {
      const machine = createTestMachine({ program: [NOP] });
      expect(() => machine.cpu.loadPackedState(new Uint16Array(3), 2)).toThrow(
        `Packed state does not fit: offset 2, length 3 (needs ${PACKED_STATE_LENGTH})`,
      );
    });
  });
});

import { describe, expect, it } from 'vitest';
import { PortIOBus, Z80Cpu } from '../../../src/core';
import type { MemoryBus } from '../../../src/core';
import {
  INSTRUCTION_SET,
  assertValidInstructionSet,
  createInstructionSet,
  createMainOpcodeTable,
} from '../../../src/core/cpu/instructions/index';
import type { InstructionSet } from '../../../src/core/cpu/instructions/index';
import { OpcodeTable } from '../../../src/core/cpu/opcode-table';
import type { IndexedBitHandler } from '../../../src/core/cpu/opcode-table';
import { FAKE_T_STATES, createFakeInstructionSet } from '../../helpers/fake-instruction-set';
import { DISTINCT_STATE } from '../../helpers/instruction';
import { createTestMachine } from '../../helpers/machine';

/** 仮の命令の表で、`program` を 0x0100 に置いたマシン。 */
function fakeMachine(program: readonly number[], state: Record<string, number> = {}) {
  const fake = createFakeInstructionSet();
  const machine = createTestMachine({
    origin: 0x0100,
    program,
    state: { ...DISTINCT_STATE, ...state },
    instructionSet: fake.set,
  });
  return { ...fake, machine };
}

function fetches(count: number, values: readonly number[], origin = 0x0100) {
  return Array.from({ length: count }, (_, index) => ({
    address: origin + index,
    value: values[index],
    kind: 'fetch',
  }));
}

describe('プレフィックスつきの命令: 取り出しの流れ', () => {
  it.each([
    ['CB xx', [0xCB, 0x10, 0x99], 'cb', 0x10, 2],
    ['ED xx（即値なし）', [0xED, 0x42, 0x99], 'ed', 0x42, 2],
    ['ED xx nn', [0xED, 0x43, 0x34, 0x12, 0x99], 'ed', 0x43, 4],
    ['DD xx d', [0xDD, 0x7E, 0x05, 0x99], 'dd', 0x7E, 3],
    ['FD xx d n', [0xFD, 0x46, 0x05, 0x77, 0x99], 'fd', 0x46, 4],
  ] as const)('%s: 表の命令を呼び、命令全体のバイトを取り出す', (_name, program, table, opcode, length) => {
    const { machine, calls } = fakeMachine(program);

    const result = machine.step();

    expect(calls).toEqual([{ table, opcode }]);
    expect(result.status).toBe('executed');
    expect(result.pc).toBe(0x0100);
    expect(result.bytes).toEqual(program.slice(0, length));
    expect(result.tStates).toBe(FAKE_T_STATES[table]);
    expect(result.memoryReads).toEqual(fetches(length, program));
    expect(result.memoryWrites).toEqual([]);
    expect(machine.state().PC).toBe(0x0100 + length);
  });

  it.each([
    ['DD CB d xx', [0xDD, 0xCB, 0x05, 0x07, 0x99], 'ddcb', 0x07, 0x1234 + 5],
    ['FD CB d xx', [0xFD, 0xCB, 0x05, 0x08, 0x99], 'fdcb', 0x08, 0x5678 + 5],
  ] as const)('%s: 4 バイトを取り出し、番地を作って渡す', (_name, program, table, opcode, address) => {
    const { machine, calls } = fakeMachine(program);

    const result = machine.step();

    // DISTINCT_STATE の IX = 0x1234、IY = 0x5678
    expect(calls).toEqual([{ table, opcode, address }]);
    expect(result.status).toBe('executed');
    expect(result.bytes).toEqual(program.slice(0, 4));
    expect(result.tStates).toBe(FAKE_T_STATES[table]);
    expect(result.memoryReads).toEqual(fetches(4, program));
    expect(machine.state().PC).toBe(0x0104);
  });

  it.each([
    [0x00, 0x1234, 0x1234],
    [0x01, 0x1234, 0x1235],
    [0x7F, 0x1234, 0x12B3], // +127
    [0x80, 0x1234, 0x11B4], // -128
    [0xFF, 0x1234, 0x1233], // -1
    [0x01, 0xFFFF, 0x0000], // 16bit で一周する
    [0x7F, 0xFFFF, 0x007E],
    [0xFF, 0x0000, 0xFFFF],
    [0x80, 0x0000, 0xFF80],
  ])('DD CB d xx: 変位 0x%s は符号付き 8bit（IX = 0x%s → 0x%s）', (displacement, index, expected) => {
    const ix = fakeMachine([0xDD, 0xCB, displacement, 0x01], { IX: index, IY: 0x4444 });
    ix.machine.step();
    expect(ix.calls[0]?.address).toBe(expected);

    // FD CB は IY を使う（IX ではない）
    const iy = fakeMachine([0xFD, 0xCB, displacement, 0x00], { IX: 0x4444, IY: index });
    iy.machine.step();
    expect(iy.calls[0]?.address).toBe(expected);
  });

  it('命令の前後で、プレフィックスの命令が変えるのは PC と R だけ（仮の命令は何もしない）', () => {
    for (const program of [
      [0xCB, 0x10],
      [0xED, 0x42],
      [0xDD, 0x7E, 0x05],
      [0xFD, 0x46, 0x05, 0x77],
      [0xDD, 0xCB, 0x05, 0x07],
      [0xFD, 0xCB, 0x05, 0x08],
    ]) {
      const { machine } = fakeMachine(program);
      const result = machine.step();
      expect(result.stateChanges.map(({ key }) => key), `${program}`).toEqual(['PC', 'R']);
    }
  });
});

describe('プレフィックスつきの命令: R レジスタ', () => {
  it.each([
    ['CB xx', [0xCB, 0x10]],
    ['ED xx', [0xED, 0x42]],
    ['ED xx nn', [0xED, 0x43, 0x34, 0x12]],
    ['DD xx d', [0xDD, 0x7E, 0x05]],
    ['FD xx d n', [0xFD, 0x46, 0x05, 0x77]],
    ['DD CB d xx', [0xDD, 0xCB, 0x05, 0x07]],
    ['FD CB d xx', [0xFD, 0xCB, 0x05, 0x08]],
  ])('%s: R は 2 進む（M1 サイクルは、プレフィックスとオペコードの 2 回）', (_name, program) => {
    const { machine } = fakeMachine(program, { R: 0x10 });
    machine.step();
    expect(machine.state().R).toBe(0x12);
  });

  it('R の bit7 は保持し、下位 7bit だけが一周する', () => {
    for (const [before, after] of [
      [0x7E, 0x00],
      [0x7F, 0x01],
      [0xFE, 0x80],
      [0xFF, 0x81],
      [0x80, 0x82],
    ] as const) {
      const { machine } = fakeMachine([0xDD, 0xCB, 0x05, 0x07], { R: before });
      machine.step();
      expect(machine.state().R, `R = ${before}`).toBe(after);
    }
  });

  it('プレフィックスなしの命令は、今までどおり 1 進む', () => {
    const { machine } = fakeMachine([0x00], { R: 0x10 });
    machine.step();
    expect(machine.state().R).toBe(0x11);
  });
});

describe('プレフィックスつきの命令: 未実装の並び', () => {
  it.each([
    ['CB xx', [0xCB, 0x11, 0x22, 0x33], 2],
    ['ED xx', [0xED, 0x44, 0x22, 0x33], 2],
    ['DD xx', [0xDD, 0x7F, 0x22, 0x33], 2],
    ['FD xx', [0xFD, 0x47, 0x22, 0x33], 2],
    ['DD CB d xx', [0xDD, 0xCB, 0x05, 0x06, 0x33], 4],
    ['FD CB d xx', [0xFD, 0xCB, 0x05, 0x07, 0x33], 4],
    ['DD DD（プレフィックスの連続）', [0xDD, 0xDD, 0x21, 0x33], 2],
    ['DD FD', [0xDD, 0xFD, 0x21, 0x33], 2],
    ['FD ED', [0xFD, 0xED, 0x21, 0x33], 2],
    ['ED CB', [0xED, 0xCB, 0x21, 0x33], 2],
  ] as const)('%s: 何も変えず、見たバイト列を返す', (_name, program, length) => {
    const { machine, calls } = fakeMachine(program);
    const before = machine.state();

    const result = machine.cpu.step();

    expect(calls).toEqual([]);
    expect(result).toEqual({
      status: 'unimplemented',
      pc: 0x0100,
      bytes: program.slice(0, length),
      tStates: 0,
      halted: false,
      stateChanges: [],
      changedFlags: 0,
      memoryReads: [],
      memoryWrites: [],
      ioEvents: [],
    });
    expect(machine.state()).toEqual(before);
    expect(machine.cpu.advance()).toBe(0);
    expect(machine.cpu.lastTrace?.status).toBe('unimplemented');
  });

  it('DD CB d xx は、最後のバイト（xx）で決まる。変位（d）の値は関係しない', () => {
    for (let displacement = 0; displacement <= 0xFF; displacement++) {
      const defined = fakeMachine([0xDD, 0xCB, displacement, 0x01]);
      expect(defined.machine.cpu.step().status, `d = ${displacement}`).toBe('executed');
      const missing = fakeMachine([0xDD, 0xCB, displacement, 0x02]);
      expect(missing.machine.cpu.step().status, `d = ${displacement}`).toBe('unimplemented');
    }
  });

  it('返したバイト列は、後の実行で書き換わらない', () => {
    const { machine } = fakeMachine([0xDD, 0xCB, 0x05, 0x06]);
    const first = machine.cpu.step();
    const bytes = first.bytes;
    machine.cpu.setState({ PC: 0x0200 });
    machine.memory.load(0x0200, [0xCB, 0x01]);
    machine.cpu.step();
    expect(bytes).toEqual([0xDD, 0xCB, 0x05, 0x06]);
    expect(first.bytes).toBe(bytes);
  });

  it('返したバイト列を書き換えても、CPU の持つ記録は変わらない', () => {
    const { machine } = fakeMachine([0xDD, 0xCB, 0x05, 0x06]);
    const first = machine.cpu.step();
    (first.bytes as number[])[0] = 0x00;
    expect(machine.cpu.lastResult()?.bytes).toEqual([0xDD, 0xCB, 0x05, 0x06]);
  });
});

describe('プレフィックスつきの命令: アドレス空間の端', () => {
  it('0xFFFF をまたぐ命令は、続きを 0x0000 から取り出す', () => {
    const fake = createFakeInstructionSet();
    const machine = createTestMachine({ instructionSet: fake.set, state: { PC: 0xFFFE, IX: 0x2000 } });
    machine.memory.load(0xFFFE, [0xDD, 0xCB]);
    machine.memory.load(0x0000, [0x05, 0x07]);

    const result = machine.step();

    expect(fake.calls).toEqual([{ table: 'ddcb', opcode: 0x07, address: 0x2005 }]);
    expect(result.bytes).toEqual([0xDD, 0xCB, 0x05, 0x07]);
    expect(result.memoryReads.map(({ address }) => address)).toEqual([0xFFFE, 0xFFFF, 0x0000, 0x0001]);
    expect(machine.state().PC).toBe(0x0002);
  });

  it.each([
    ['CB xx', [0xCB, 0x10], 'cb', 0x10],
    ['ED xx', [0xED, 0x42], 'ed', 0x42],
    ['DD xx d', [0xDD, 0x7E, 0x05], 'dd', 0x7E],
    ['FD xx d n', [0xFD, 0x46, 0x05, 0x77], 'fd', 0x46],
    ['DD CB d xx', [0xDD, 0xCB, 0x05, 0x07], 'ddcb', 0x07],
    ['FD CB d xx', [0xFD, 0xCB, 0x05, 0x08], 'fdcb', 0x08],
  ] as const)('%s: プレフィックスが 0xFFFF にあっても、次のバイトを 0x0000 から見る', (_name, program, table, opcode) => {
    const fake = createFakeInstructionSet();
    const machine = createTestMachine({ instructionSet: fake.set, state: { PC: 0xFFFF } });
    machine.memory.load(0xFFFF, [program[0]]);
    machine.memory.load(0x0000, program.slice(1));

    const result = machine.step();

    expect(result.status).toBe('executed');
    expect(result.bytes).toEqual(program);
    expect(fake.calls[0]).toMatchObject({ table, opcode });
    expect(machine.state().PC).toBe(program.length - 1);
  });

  it('未実装の並びも、0xFFFF をまたいで見る', () => {
    const fake = createFakeInstructionSet();
    const machine = createTestMachine({ instructionSet: fake.set, state: { PC: 0xFFFF } });
    machine.memory.load(0xFFFF, [0xCB]);
    machine.memory.load(0x0000, [0x11]);

    const result = machine.cpu.step();

    expect(result.status).toBe('unimplemented');
    expect(result.bytes).toEqual([0xCB, 0x11]);
    expect(machine.state().PC).toBe(0xFFFF);
  });
});

describe('プレフィックスつきの命令: バスの使い方', () => {
  function countingMemory(program: readonly number[]) {
    const bytes = new Uint8Array(0x10000);
    bytes.set(program, 0);
    const reads: number[] = [];
    const peeks: number[] = [];
    const bus: MemoryBus = {
      read(address) {
        reads.push(address);
        return bytes[address]!;
      },
      write() {
        throw new Error('write must not be called');
      },
      peek(address) {
        peeks.push(address);
        return bytes[address]!;
      },
    };
    return { bus, reads, peeks };
  }

  it('実行するときは、命令のバイトを先頭から 1 回ずつ read する', () => {
    for (const program of [
      [0xCB, 0x10],
      [0xED, 0x43, 0x34, 0x12],
      [0xDD, 0x7E, 0x05],
      [0xFD, 0x46, 0x05, 0x77],
      [0xDD, 0xCB, 0x05, 0x07],
    ]) {
      const { bus, reads } = countingMemory(program);
      const cpu = new Z80Cpu(bus, new PortIOBus(), { instructionSet: createFakeInstructionSet().set });
      cpu.step();
      expect(reads, `${program}`).toEqual(program.map((_, index) => index));
    }
  });

  it('バスに渡すアドレスは、0xFFFF をまたぐときも 16bit に収める', () => {
    // 範囲の外のアドレスを受け取ったら例外にするバス（MappedMemory は自分で下位 16bit を取るので、気づけない）
    function strictMemory(chunks: Record<number, readonly number[]>): MemoryBus {
      const bytes = new Uint8Array(0x10000);
      for (const [address, values] of Object.entries(chunks)) {
        bytes.set(values, Number(address));
      }
      const at = (address: number): number => {
        if (!Number.isInteger(address) || address < 0 || address > 0xFFFF) {
          throw new RangeError(`Address out of range: ${address}`);
        }
        return bytes[address]!;
      };
      return { read: at, peek: at, write: () => 'written' };
    }

    for (const [first, rest, status, bytes] of [
      // 実行できる並び
      [0xCB, [0x10], 'executed', [0xCB, 0x10]],
      [0xED, [0x42], 'executed', [0xED, 0x42]],
      [0xDD, [0x7E, 0x05], 'executed', [0xDD, 0x7E, 0x05]],
      [0xFD, [0xCB, 0x05, 0x08], 'executed', [0xFD, 0xCB, 0x05, 0x08]],
      // 未実装の並び
      [0xCB, [0x11], 'unimplemented', [0xCB, 0x11]],
      [0xED, [0x44], 'unimplemented', [0xED, 0x44]],
      [0xDD, [0x7F], 'unimplemented', [0xDD, 0x7F]],
      [0xFD, [0xCB, 0x05, 0x07], 'unimplemented', [0xFD, 0xCB, 0x05, 0x07]],
    ] as const) {
      const cpu = new Z80Cpu(strictMemory({ 0xFFFF: [first], 0x0000: rest }), new PortIOBus(), {
        instructionSet: createFakeInstructionSet().set,
      });
      cpu.setState({ PC: 0xFFFF });

      const result = cpu.step();

      expect(result.status, `${bytes}`).toBe(status);
      expect(result.bytes, `${bytes}`).toEqual(bytes);
    }
  });

  it('未実装の並びでは read しない。DD CB d xx の判定で、変位（d）の先まで peek する', () => {
    const { bus, reads, peeks } = countingMemory([0xDD, 0xCB, 0x05, 0x06]);
    const cpu = new Z80Cpu(bus, new PortIOBus(), { instructionSet: createFakeInstructionSet().set });
    cpu.step();
    expect(reads).toEqual([]);
    expect(new Set(peeks)).toEqual(new Set([0, 1, 2, 3]));
  });
});

describe('命令の表の組: 前提の検査', () => {
  const noop = (): number => 4;

  function emptySet(): {
    main: OpcodeTable;
    cb: OpcodeTable;
    ed: OpcodeTable;
    dd: OpcodeTable;
    fd: OpcodeTable;
    ddcb: OpcodeTable<IndexedBitHandler>;
    fdcb: OpcodeTable<IndexedBitHandler>;
  } {
    return {
      main: new OpcodeTable(),
      cb: new OpcodeTable(),
      ed: new OpcodeTable(),
      dd: new OpcodeTable(),
      fd: new OpcodeTable(),
      ddcb: new OpcodeTable<IndexedBitHandler>(),
      fdcb: new OpcodeTable<IndexedBitHandler>(),
    };
  }

  it.each([0xCB, 0xDD, 0xED, 0xFD])(
    'プレフィックスなしの表に 0x%s が登録されていたら、例外にする',
    (prefix) => {
      const set = emptySet();
      set.main.define(prefix, 'BAD', noop);
      expect(() => assertValidInstructionSet(set)).toThrow(/must not be defined in the main table/);
      expect(() => new Z80Cpu(createTestMachine().memory, new PortIOBus(), { instructionSet: set })).toThrow(
        /must not be defined in the main table/,
      );
    },
  );

  it.each(['dd', 'fd'] as const)('%s の表に 0xCB が登録されていたら、例外にする', (name) => {
    const set = emptySet();
    set[name].define(0xCB, 'BAD', noop);
    expect(() => assertValidInstructionSet(set)).toThrow(
      new RegExp(`must not be defined in the ${name.toUpperCase()} table`),
    );
  });

  it('cb / ed / ddcb / fdcb の表は、どのオペコードを登録してもよい', () => {
    const set = emptySet();
    for (const prefix of [0xCB, 0xDD, 0xED, 0xFD]) {
      set.cb.define(prefix, 'RLC B', noop);
      set.ed.define(prefix, 'NEG', noop);
      set.ddcb.define(prefix, 'RLC (IX+d)', noop);
      set.fdcb.define(prefix, 'RLC (IY+d)', noop);
    }
    expect(() => assertValidInstructionSet(set)).not.toThrow();
  });

  it('既定の組は前提を満たし、作り直しても同じ内容になる', () => {
    expect(() => assertValidInstructionSet(INSTRUCTION_SET)).not.toThrow();
    expect(Object.isFrozen(INSTRUCTION_SET)).toBe(true);

    const again: InstructionSet = createInstructionSet();
    for (const name of ['main', 'cb', 'ed', 'dd', 'fd', 'ddcb', 'fdcb'] as const) {
      expect(
        again[name].defined().map(({ opcode, mnemonic }) => [opcode, mnemonic]),
        name,
      ).toEqual(INSTRUCTION_SET[name].defined().map(({ opcode, mnemonic }) => [opcode, mnemonic]));
    }
    expect(INSTRUCTION_SET.main.defined()).toHaveLength(createMainOpcodeTable().defined().length);
  });

  it('表の組を渡さない CPU は、既定の組で動く', () => {
    const machine = createTestMachine({ program: [0x00] });
    expect(machine.step().status).toBe('executed');
  });
});

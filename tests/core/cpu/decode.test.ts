import { describe, expect, it } from 'vitest';
import { decodeInstruction, getInstructionInfo } from '../../../src/core';
import { createInstructionDecoder } from '../../../src/core/cpu/decode';
import { INSTRUCTION_SET, createMainOpcodeTable } from '../../../src/core/cpu/instructions/index';
import type { InstructionSet } from '../../../src/core/cpu/instructions/index';
import { OpcodeTable } from '../../../src/core/cpu/opcode-table';
import { FAKE_DEFINED, createFakeInstructionSet } from '../../helpers/fake-instruction-set';
import { createTestMachine } from '../../helpers/machine';

/** 64KB のメモリに `bytes` を置き、読んだアドレスを記録する peek。 */
function memoryWith(address: number, bytes: readonly number[]) {
  const memory = new Uint8Array(0x10000);
  bytes.forEach((byte, index) => {
    memory[(address + index) & 0xFFFF] = byte;
  });
  const peeked: number[] = [];
  const peek = (at: number): number => {
    peeked.push(at);
    return memory[at]!;
  };
  return { peek, peeked };
}

const fakeDecode = createInstructionDecoder(createFakeInstructionSet().set);

function decodeFake(bytes: readonly number[], address = 0x0100) {
  return fakeDecode(memoryWith(address, bytes).peek, address);
}

describe('createInstructionDecoder: バイト列の形ごとに、表をたどる', () => {
  it.each([
    ['xx', [0x00], [], 0x00, 'NOP', 1],
    ['xx n', [0x3E, 0x12], [], 0x3E, 'LD A,n', 2],
    ['xx nn', [0xC3, 0x34, 0x12], [], 0xC3, 'JP nn', 3],
    ['CB xx', [0xCB, 0x10], [0xCB], 0x10, 'RLC B', 2],
    ['ED xx', [0xED, 0x42], [0xED], 0x42, 'NEG', 2],
    ['ED xx nn', [0xED, 0x43, 0x34, 0x12], [0xED], 0x43, 'LD (nn),BC', 4],
    ['DD xx d', [0xDD, 0x7E, 0x05], [0xDD], 0x7E, 'LD A,(IX+d)', 3],
    ['FD xx d n', [0xFD, 0x46, 0x05, 0x77], [0xFD], 0x46, 'LD (IY+d),n', 4],
    ['DD CB d xx', [0xDD, 0xCB, 0x05, 0x07], [0xDD, 0xCB], 0x07, 'RLC (IX+d)', 4],
    ['FD CB d xx', [0xFD, 0xCB, 0x05, 0x08], [0xFD, 0xCB], 0x08, 'BIT 0,(IY+d)', 4],
  ] as const)('%s', (_name, bytes, prefix, opcode, mnemonic, length) => {
    const decoded = decodeFake(bytes);
    expect(decoded.length).toBe(length);
    expect(decoded.info).toMatchObject({ prefix, opcode, mnemonic, length });
  });

  it('即値と変位の位置', () => {
    expect(decodeFake([0x3E, 0x12]).info?.operands).toEqual([{ symbol: 'n', offset: 1 }]);
    expect(decodeFake([0xED, 0x43, 0x34, 0x12]).info?.operands).toEqual([{ symbol: 'nn', offset: 2 }]);
    expect(decodeFake([0xDD, 0x7E, 0x05]).info?.operands).toEqual([{ symbol: 'd', offset: 2 }]);
    expect(decodeFake([0xFD, 0x46, 0x05, 0x77]).info?.operands).toEqual([
      { symbol: 'd', offset: 2 },
      { symbol: 'n', offset: 3 },
    ]);
    // DD CB d xx の変位は、最後のオペコードの前
    expect(decodeFake([0xDD, 0xCB, 0x05, 0x07]).info?.operands).toEqual([{ symbol: 'd', offset: 2 }]);
  });

  it.each([
    ['プレフィックスなしの未実装', [0xF3, 0x00], 1],
    ['CB xx', [0xCB, 0x11], 2],
    ['ED xx', [0xED, 0x44], 2],
    ['DD xx', [0xDD, 0x7F], 2],
    ['FD xx', [0xFD, 0x47], 2],
    ['DD CB d xx', [0xDD, 0xCB, 0x05, 0x06], 4],
    ['FD CB d xx', [0xFD, 0xCB, 0x05, 0x07], 4],
    ['DD DD', [0xDD, 0xDD, 0x21], 2],
    ['FD ED', [0xFD, 0xED, 0x42], 2],
    ['ED CB', [0xED, 0xCB, 0x10], 2],
  ] as const)('未実装（%s）: 情報は無く、長さは CPU が見たバイト数', (_name, bytes, length) => {
    expect(decodeFake(bytes)).toEqual({ info: undefined, length });
  });

  it('DD xx と FD xx、DD CB と FD CB は、別の表を引く', () => {
    // 仮の表: dd は偶数、fd は 5 の倍数、ddcb は奇数、fdcb は 4 の倍数
    expect(decodeFake([0xDD, 0x02, 0x00]).info?.mnemonic).toBe('LD A,(IX+d)');
    expect(decodeFake([0xFD, 0x02, 0x00]).info).toBeUndefined();
    expect(decodeFake([0xFD, 0x05, 0x00, 0x00]).info?.mnemonic).toBe('LD (IY+d),n');
    expect(decodeFake([0xDD, 0x05, 0x00, 0x00]).info).toBeUndefined();
    expect(decodeFake([0xDD, 0xCB, 0x00, 0x01]).info?.mnemonic).toBe('RLC (IX+d)');
    expect(decodeFake([0xFD, 0xCB, 0x00, 0x01]).info).toBeUndefined();
    expect(decodeFake([0xFD, 0xCB, 0x00, 0x04]).info?.mnemonic).toBe('BIT 0,(IY+d)');
    expect(decodeFake([0xDD, 0xCB, 0x00, 0x04]).info).toBeUndefined();
  });

  it('DD CB d xx は最後のバイトで決まり、変位の値は関係しない', () => {
    for (let displacement = 0; displacement <= 0xFF; displacement++) {
      expect(decodeFake([0xDD, 0xCB, displacement, 0x01]).info?.opcode).toBe(0x01);
      expect(decodeFake([0xDD, 0xCB, displacement, 0x02]).info).toBeUndefined();
    }
  });
});

describe('createInstructionDecoder: メモリの読み方', () => {
  it('命令を決めるのに要るバイトだけを読む', () => {
    for (const [bytes, expected] of [
      [[0x00], [0x0100]],
      [[0xC3, 0x34, 0x12], [0x0100]],
      [[0xF3], [0x0100]],
      [[0xCB, 0x10], [0x0100, 0x0101]],
      [[0xED, 0x43, 0x34, 0x12], [0x0100, 0x0101]],
      [[0xDD, 0x7E, 0x05], [0x0100, 0x0101]],
      [[0xDD, 0xCB, 0x05, 0x07], [0x0100, 0x0101, 0x0103]],
    ] as const) {
      const memory = memoryWith(0x0100, bytes);
      fakeDecode(memory.peek, 0x0100);
      expect(memory.peeked, `${bytes}`).toEqual(expected);
    }
  });

  it('0xFFFF をまたぐ並びは、続きを 0x0000 から読む（peek に渡すアドレスは 16bit）', () => {
    const memory = memoryWith(0xFFFE, [0xDD, 0xCB, 0x05, 0x07]);
    expect(fakeDecode(memory.peek, 0xFFFE).info?.mnemonic).toBe('RLC (IX+d)');
    expect(memory.peeked).toEqual([0xFFFE, 0xFFFF, 0x0001]);

    const short = memoryWith(0xFFFF, [0xCB, 0x10]);
    expect(fakeDecode(short.peek, 0xFFFF).info?.mnemonic).toBe('RLC B');
    expect(short.peeked).toEqual([0xFFFF, 0x0000]);
  });

  it('peek が返す値は、下位 8bit だけを使う', () => {
    const peek = (address: number): number => (address === 0 ? 0x1CB : 0x310);
    expect(fakeDecode(peek, 0).info).toMatchObject({ prefix: [0xCB], opcode: 0x10 });
  });

  it('同じ命令には同じオブジェクトを返し、それは変更できない', () => {
    const first = decodeFake([0xDD, 0xCB, 0x05, 0x07]);
    const second = decodeFake([0xDD, 0xCB, 0x7F, 0x07], 0x4000);
    expect(second).toBe(first);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.info)).toBe(true);
    expect(Object.isFrozen(decodeFake([0xCB, 0x11]))).toBe(true);
  });
});

describe('createInstructionDecoder: 表の誤りを、作るときに見つける', () => {
  function setWith(change: (set: ReturnType<typeof createFakeInstructionSet>['set']) => void): InstructionSet {
    const { set } = createFakeInstructionSet();
    change(set);
    return set;
  }

  it('プレフィックスなしの表にプレフィックスが登録されていたら、例外にする', () => {
    const main = new OpcodeTable();
    main.define(0xCB, 'BAD', () => 4);
    expect(() => createInstructionDecoder({ ...createFakeInstructionSet().set, main })).toThrow(
      /must not be defined in the main table/,
    );
  });

  it('ニーモニックの記号の並びが誤っていたら、例外にする', () => {
    expect(() =>
      createInstructionDecoder(setWith((set) => set.cb.define(0x01, 'LD n,n', () => 8))),
    ).toThrow(/invalid operand sequence/);
  });

  it('DD CB の表に、変位を持たない命令があれば、例外にする', () => {
    expect(() =>
      createInstructionDecoder(setWith((set) => set.ddcb.define(0x02, 'RLC B', () => 8))),
    ).toThrow(/exactly one "d"/);
  });
});

describe('CPU と decodeInstruction の突き合わせ', () => {
  /**
   * `sequences` のバイト列を 1 つずつ CPU に実行させ、decoder の答えと比べる。
   * 食い違ったものを文字列で返す。
   */
  function compare(
    instructionSet: InstructionSet,
    sequences: Iterable<readonly number[]>,
  ): string[] {
    const decode = createInstructionDecoder(instructionSet);
    const machine = createTestMachine({ instructionSet });
    const peek = (address: number): number => machine.memory.peek(address);
    const problems: string[] = [];

    for (const sequence of sequences) {
      // 前の命令が書き換えたかもしれないので、毎回置き直す。
      // SP と HL などは、プログラムから離れた RAM を指すようにする。
      machine.memory.load(0x0100, [...sequence, 0x00, 0x00, 0x00, 0x00].slice(0, 4));
      machine.cpu.reset();
      machine.cpu.setState({ PC: 0x0100, SP: 0x8000, H: 0x90, D: 0x91, B: 0x92, IX: 0xA000, IY: 0xB000 });

      const decoded = decode(peek, 0x0100);
      const result = machine.cpu.step();

      const name = sequence.map((byte) => byte.toString(16).padStart(2, '0')).join(' ');
      if (decoded.info === undefined) {
        if (result.status !== 'unimplemented' || result.bytes.length !== decoded.length) {
          problems.push(`${name}: decoder says unimplemented(${decoded.length}), CPU ${result.status}(${result.bytes.length})`);
        }
      } else if (result.status !== 'executed' || result.bytes.length !== decoded.info.length) {
        problems.push(`${name}: decoder says ${decoded.info.mnemonic}(${decoded.info.length}), CPU ${result.status}(${result.bytes.length})`);
      }
    }
    return problems;
  }

  /** 1 バイト目 × 2 バイト目のすべてと、DD CB / FD CB の 4 バイト目のすべて。 */
  function* allSequences(): Generator<number[]> {
    for (let first = 0; first <= 0xFF; first++) {
      for (let second = 0; second <= 0xFF; second++) {
        yield [first, second, 0x05, 0x10];
      }
    }
    for (const prefix of [0xDD, 0xFD]) {
      for (let last = 0; last <= 0xFF; last++) {
        yield [prefix, 0xCB, 0x05, last];
        yield [prefix, 0xCB, 0xFB, last];
      }
    }
  }

  it('仮の表: 実行できるか・長さが、すべての並びで一致する', () => {
    const { set } = createFakeInstructionSet();
    expect(compare(set, allSequences())).toEqual([]);
  });

  it('既定の表: 実行できるか・長さが、すべての並びで一致する', () => {
    expect(compare(INSTRUCTION_SET, allSequences())).toEqual([]);
  });

  it('仮の表の登録の規則どおりに、実行できる並びが決まっている（突き合わせが空振りでないこと）', () => {
    const { set, calls } = createFakeInstructionSet();
    const machine = createTestMachine({ instructionSet: set });
    const run = (bytes: readonly number[]): string => {
      machine.memory.load(0x0100, bytes);
      machine.cpu.setState({ PC: 0x0100 });
      return machine.cpu.step().status;
    };
    const executed = { cb: 0, ed: 0, dd: 0, fd: 0, ddcb: 0, fdcb: 0 };
    for (let opcode = 0; opcode <= 0xFF; opcode++) {
      for (const [table, bytes] of [
        ['cb', [0xCB, opcode, 0, 0]],
        ['ed', [0xED, opcode, 0, 0]],
        ['dd', [0xDD, opcode, 0, 0]],
        ['fd', [0xFD, opcode, 0, 0]],
        ['ddcb', [0xDD, 0xCB, 0, opcode]],
        ['fdcb', [0xFD, 0xCB, 0, opcode]],
      ] as const) {
        // DD CB / FD CB は、dd / fd の表ではなく ddcb / fdcb へ進む
        if ((table === 'dd' || table === 'fd') && opcode === 0xCB) {
          continue;
        }
        const status = run(bytes);
        expect(status, `${table} ${opcode}`).toBe(FAKE_DEFINED[table](opcode) ? 'executed' : 'unimplemented');
        if (status === 'executed') {
          executed[table]++;
        }
      }
    }
    expect(executed).toEqual({ cb: 128, ed: 171, dd: 128, fd: 52, ddcb: 128, fdcb: 64 });
    expect(calls).toHaveLength(128 + 171 + 128 + 52 + 128 + 64);
  });
});

describe('decodeInstruction / getInstructionInfo: 既定の表', () => {
  it('プレフィックスなしの命令は、CPU が実行に使う表と一致する', () => {
    const table = createMainOpcodeTable();
    for (let opcode = 0; opcode <= 0xFF; opcode++) {
      const { info, length } = decodeInstruction(() => opcode, 0);
      const definition = table.lookup(opcode);
      if ([0xCB, 0xDD, 0xED, 0xFD].includes(opcode)) {
        // プレフィックスは表に無く、その先の表へ進む（info があれば、プレフィックスつきの命令）
        expect(definition, `opcode ${opcode}`).toBeUndefined();
        expect(info?.prefix[0] ?? opcode, `opcode ${opcode}`).toBe(opcode);
        continue;
      }
      expect(info?.mnemonic, `opcode ${opcode}`).toBe(definition?.mnemonic);
      if (definition !== undefined) {
        expect(info?.prefix, `opcode ${opcode}`).toEqual([]);
        expect(length, `opcode ${opcode}`).toBe(info?.length);
        expect(getInstructionInfo(opcode)).toBe(info);
      }
    }
  });

  it('getInstructionInfo は、プレフィックスなしの命令だけを返す', () => {
    expect(getInstructionInfo(0x3E)?.mnemonic).toBe('LD A,n');
    for (const prefix of [0xCB, 0xDD, 0xED, 0xFD]) {
      expect(getInstructionInfo(prefix)).toBeUndefined();
    }
  });

  it('decodeInstruction の結果のうち、プレフィックスなしの命令は、長さ 1〜3 で変位を持たない', () => {
    for (let opcode = 0; opcode <= 0xFF; opcode++) {
      const info = getInstructionInfo(opcode);
      if (info !== undefined) {
        expect(info.length, info.mnemonic).toBeLessThanOrEqual(3);
        expect(info.operands.some(({ symbol }) => symbol === 'd'), info.mnemonic).toBe(false);
      }
    }
  });
});

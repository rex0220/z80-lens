// 取り出しの流れ（プレフィックス → 表 → 命令）を確かめるための、仮の命令の表。
//
// プレフィックスなしの表は、本物から `DI` / `EI` の 2 つを抜いたもの（本物の表は、プレフィックスの
// 4 つ以外がすべて埋まっているので、「表に無い 1 バイト」を確かめるための穴を空ける）。
// プレフィックスの 6 つの表には、形の違う仮の命令を、規則的に（とびとびに）登録する。命令の中身は、取り出すバイト数と、呼ばれたことが
// 分かる印だけを持つ。

import type { InstructionSet } from '../../src/core/cpu/instructions/index';
import { createMainOpcodeTable } from '../../src/core/cpu/instructions/index';
import { OpcodeTable } from '../../src/core/cpu/opcode-table';
import type { IndexedBitHandler } from '../../src/core/cpu/opcode-table';

/** 仮の命令が呼ばれた記録。 */
export interface FakeCall {
  /** どの表の命令か。 */
  table: 'cb' | 'ed' | 'dd' | 'fd' | 'ddcb' | 'fdcb';
  opcode: number;
  /** `ddcb` / `fdcb` の命令に渡された番地。それ以外では undefined。 */
  address?: number;
}

export interface FakeInstructionSet {
  readonly set: InstructionSet;
  /** 仮の命令が呼ばれた順の記録。 */
  readonly calls: FakeCall[];
}

/** 仮の命令が返す T ステート数（表ごとに違う値にして、取り違えが分かるようにする）。 */
export const FAKE_T_STATES = Object.freeze({ cb: 8, ed: 9, dd: 19, fd: 21, ddcb: 23, fdcb: 25 });

/** それぞれの表で、仮の命令を登録するオペコードの条件。 */
export const FAKE_DEFINED = Object.freeze({
  /** `CB xx`: 即値なし（2 バイト）。 */
  cb: (opcode: number) => opcode % 2 === 0,
  /** `ED xx`: 3 で割って 0 なら即値なし（2 バイト）、1 なら `nn` つき（4 バイト）。 */
  ed: (opcode: number) => opcode % 3 !== 2,
  /** `DD xx`: 変位つき（3 バイト）。`0xCB` は `DD CB` の入り口なので、登録しない。 */
  dd: (opcode: number) => opcode % 2 === 0,
  /** `FD xx`: 変位と即値つき（4 バイト）。 */
  fd: (opcode: number) => opcode % 5 === 0,
  /** `DD CB d xx`（4 バイト）。 */
  ddcb: (opcode: number) => opcode % 2 === 1,
  /** `FD CB d xx`（4 バイト）。 */
  fdcb: (opcode: number) => opcode % 4 === 0,
});

const ALL_OPCODES = Array.from({ length: 0x100 }, (_, opcode) => opcode);

/** 仮の表の組で、プレフィックスなしの表から抜いてあるオペコード（本物では `DI` と `EI`）。 */
export const FAKE_MAIN_HOLES: readonly number[] = Object.freeze([0xF3, 0xFB]);

/** 本物のプレフィックスなしの表から、`FAKE_MAIN_HOLES` を抜いた表を作る。 */
function createMainTableWithHoles(): OpcodeTable {
  const table = new OpcodeTable();
  for (const { opcode, mnemonic, execute } of createMainOpcodeTable().defined()) {
    if (!FAKE_MAIN_HOLES.includes(opcode)) {
      table.define(opcode, mnemonic, execute);
    }
  }
  return table;
}

export function createFakeInstructionSet(): FakeInstructionSet {
  const calls: FakeCall[] = [];

  const cb = new OpcodeTable();
  const ed = new OpcodeTable();
  const dd = new OpcodeTable();
  const fd = new OpcodeTable();
  const ddcb = new OpcodeTable<IndexedBitHandler>();
  const fdcb = new OpcodeTable<IndexedBitHandler>();

  for (const opcode of ALL_OPCODES) {
    if (FAKE_DEFINED.cb(opcode)) {
      cb.define(opcode, 'RLC B', () => {
        calls.push({ table: 'cb', opcode });
        return FAKE_T_STATES.cb;
      });
    }
    if (FAKE_DEFINED.ed(opcode)) {
      const withImmediate = opcode % 3 === 1;
      ed.define(opcode, withImmediate ? 'LD (nn),BC' : 'NEG', (cpu) => {
        if (withImmediate) {
          cpu.fetch16();
        }
        calls.push({ table: 'ed', opcode });
        return FAKE_T_STATES.ed;
      });
    }
    if (FAKE_DEFINED.dd(opcode)) {
      dd.define(opcode, 'LD A,(IX+d)', (cpu) => {
        cpu.fetch8();
        calls.push({ table: 'dd', opcode });
        return FAKE_T_STATES.dd;
      });
    }
    if (FAKE_DEFINED.fd(opcode)) {
      fd.define(opcode, 'LD (IY+d),n', (cpu) => {
        cpu.fetch8();
        cpu.fetch8();
        calls.push({ table: 'fd', opcode });
        return FAKE_T_STATES.fd;
      });
    }
    if (FAKE_DEFINED.ddcb(opcode)) {
      ddcb.define(opcode, 'RLC (IX+d)', (_cpu, address) => {
        calls.push({ table: 'ddcb', opcode, address });
        return FAKE_T_STATES.ddcb;
      });
    }
    if (FAKE_DEFINED.fdcb(opcode)) {
      fdcb.define(opcode, 'BIT 0,(IY+d)', (_cpu, address) => {
        calls.push({ table: 'fdcb', opcode, address });
        return FAKE_T_STATES.fdcb;
      });
    }
  }

  const set: InstructionSet = { main: createMainTableWithHoles(), cb, ed, dd, fd, ddcb, fdcb };
  return { set, calls };
}

import { describe, expect, it } from 'vitest';
import { createMainOpcodeTable } from '../../../src/core/cpu/instructions/index';
import { OpcodeTable } from '../../../src/core/cpu/opcode-table';

describe('OpcodeTable', () => {
  it('登録した命令を lookup で取り出せる', () => {
    const table = new OpcodeTable();
    const execute = (): number => 4;
    table.define(0x00, 'NOP', execute);

    const definition = table.lookup(0x00);
    expect(definition).toEqual({ opcode: 0x00, mnemonic: 'NOP', execute });
    expect(definition?.execute).toBe(execute);
  });

  it('未登録のオペコードは undefined', () => {
    const table = new OpcodeTable();
    table.define(0x00, 'NOP', () => 4);
    expect(table.lookup(0x01)).toBeUndefined();
    expect(table.lookup(0xFF)).toBeUndefined();
  });

  it('両端のオペコード（0x00 と 0xFF）を登録できる', () => {
    const table = new OpcodeTable();
    table.define(0x00, 'FIRST', () => 4);
    table.define(0xFF, 'LAST', () => 11);
    expect(table.lookup(0x00)?.mnemonic).toBe('FIRST');
    expect(table.lookup(0xFF)?.mnemonic).toBe('LAST');
  });

  it('同じオペコードの二重登録は、両方のニーモニックを示して例外になる', () => {
    const table = new OpcodeTable();
    table.define(0x76, 'HALT', () => 4);
    expect(() => table.define(0x76, 'LD (HL),(HL)', () => 7)).toThrow(
      /0x76.*HALT.*LD \(HL\),\(HL\)/,
    );
    // 先に登録したほうが残る
    expect(table.lookup(0x76)?.mnemonic).toBe('HALT');
  });

  it('0x00–0xFF の整数でないオペコードは例外になる', () => {
    const table = new OpcodeTable();
    expect(() => table.define(-1, 'X', () => 4)).toThrow(RangeError);
    expect(() => table.define(0x100, 'X', () => 4)).toThrow(RangeError);
    expect(() => table.define(1.5, 'X', () => 4)).toThrow(RangeError);
    expect(() => table.define(Number.NaN, 'X', () => 4)).toThrow(RangeError);
    expect(table.defined()).toEqual([]);
  });

  it('lookup はオペコードの下位 8bit だけを使う', () => {
    const table = new OpcodeTable();
    table.define(0x76, 'HALT', () => 4);
    expect(table.lookup(0x176)?.mnemonic).toBe('HALT');
  });

  it('defined は登録済みの命令をオペコードの昇順で返す', () => {
    const table = new OpcodeTable();
    table.define(0x76, 'HALT', () => 4);
    table.define(0xC9, 'RET', () => 10);
    table.define(0x00, 'NOP', () => 4);
    expect(table.defined().map((definition) => definition.opcode)).toEqual([0x00, 0x76, 0xC9]);
    expect(table.defined().map((definition) => definition.mnemonic)).toEqual([
      'NOP',
      'HALT',
      'RET',
    ]);
  });

  it('登録した定義は変更できない', () => {
    const table = new OpcodeTable();
    table.define(0x00, 'NOP', () => 4);
    expect(Object.isFrozen(table.lookup(0x00))).toBe(true);
  });
});

describe('createMainOpcodeTable', () => {
  it('例外なく組み立てられる（命令グループの担当が重なっていない）', () => {
    expect(() => createMainOpcodeTable()).not.toThrow();
  });

  it('呼ぶたびに独立した表を返す', () => {
    const first = createMainOpcodeTable();
    const second = createMainOpcodeTable();
    expect(first).not.toBe(second);
    // 命令の処理は表ごとに別の関数になるので、オペコードとニーモニックで比べる。
    const summarize = (table: OpcodeTable): string[] =>
      table.defined().map((definition) => `${definition.opcode}:${definition.mnemonic}`);
    expect(summarize(first)).toEqual(summarize(second));

    // 一方に登録を足しても、もう一方には影響しない。
    first.define(0xCB, 'EXTRA', () => 4);
    expect(first.lookup(0xCB)?.mnemonic).toBe('EXTRA');
    expect(second.lookup(0xCB)).toBeUndefined();
  });

  it('制御命令: 0x00 は NOP、0x76 は HALT', () => {
    const table = createMainOpcodeTable();
    expect(table.lookup(0x00)?.mnemonic).toBe('NOP');
    expect(table.lookup(0x76)?.mnemonic).toBe('HALT');
  });

  it('プレフィックスの 4 つだけが未登録（ほかの 252 個は、すべて命令）', () => {
    const table = createMainOpcodeTable();
    const missing = Array.from({ length: 0x100 }, (_, opcode) => opcode).filter(
      (opcode) => table.lookup(opcode) === undefined,
    );
    expect(missing).toEqual([0xCB, 0xDD, 0xED, 0xFD]);
  });
});

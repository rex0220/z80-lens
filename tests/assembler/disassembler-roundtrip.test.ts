import { describe, expect, it } from 'vitest';
import { createAsm80Adapter, disassemble, disassembleRange } from '../../src/assembler';
import type { AssembledProgram, DisassembledLine } from '../../src/assembler';
import { Board, decodeInstruction, getInstructionInfo, runBatch } from '../../src/core';
import type { InstructionInfo } from '../../src/core';

// 往復の検査: 機械語 → 逆アセンブル → アセンブル（@asm80/core）→ 同じ機械語。
//
// 逆アセンブラの書式がアセンブラで読めることと、CPU のオペコード表のニーモニックが
// 第三者のアセンブラの解釈と一致することを、実装済みの全オペコードで確かめる。

const assembler = createAsm80Adapter();

const DEFINED: InstructionInfo[] = Array.from({ length: 0x100 }, (_, opcode) =>
  getInstructionInfo(opcode),
).filter((info) => info !== undefined);

const UNIMPLEMENTED = Array.from({ length: 0x100 }, (_, opcode) => opcode).filter(
  (opcode) => getInstructionInfo(opcode) === undefined,
);

/** 即値の種類ごとの、試す値（境界と、上位・下位バイトが違う値）。 */
const OPERAND_SAMPLES = {
  none: [[]],
  n: [[0x00], [0x01], [0x0A], [0x7F], [0x80], [0xFF]],
  nn: [
    [0x00, 0x00],
    [0x01, 0x00],
    [0xFF, 0x00],
    [0x00, 0x01],
    [0x34, 0x12],
    [0xFF, 0x7F],
    [0x00, 0x80],
    [0xCD, 0xAB],
    [0xFF, 0xFF],
  ],
  e: [[0x00], [0x01], [0x7F], [0x80], [0xFE], [0xFF]],
} as const;

async function assemble(source: string): Promise<AssembledProgram> {
  const result = await assembler.assemble(source);
  if (!result.ok) {
    throw new Error(`assemble failed: ${JSON.stringify(result.errors)}\n${source}`);
  }
  return result.program;
}

/** `base` から機械語を並べ、1 命令ずつ逆アセンブルした結果と合わせて返す。 */
function layout(base: number, instructions: readonly (readonly number[])[]) {
  const memory = new Uint8Array(0x10000);
  let cursor = base;
  const starts: number[] = [];
  for (const bytes of instructions) {
    starts.push(cursor);
    memory.set(bytes, cursor);
    cursor += bytes.length;
  }
  const peek = (address: number): number => memory[address]!;
  const lines = starts.map((address) => disassemble(peek, address));
  return { memory, peek, lines, end: cursor };
}

function sourceOf(base: number, lines: readonly DisassembledLine[]): string {
  return [` ORG 0x${base.toString(16)}`, ...lines.map(({ text }) => ` ${text}`)].join('\n');
}

describe('往復: 実装済みの全オペコード', () => {
  const instructions = DEFINED.flatMap((info) => {
    // プレフィックスなしの命令は、即値を 0 個か 1 個だけ持ち、変位 d は持たない
    const symbol = info.operands[0]?.symbol ?? 'none';
    if (info.operands.length > 1 || symbol === 'd') {
      throw new Error(`Unexpected operands in an unprefixed instruction: ${info.mnemonic}`);
    }
    return OPERAND_SAMPLES[symbol].map((operand) => [info.opcode, ...operand]);
  });

  it('検査の対象は 252 オペコード、即値の値を変えて 580 命令', () => {
    expect(DEFINED).toHaveLength(252);
    // 即値なし 202 + n 18×6 + nn 26×9 + e 6×6
    expect(instructions).toHaveLength(202 + 18 * 6 + 26 * 9 + 6 * 6);
  });

  // 相対ジャンプの飛び先が 16bit で回り込まない場所に置く
  it.each([0x0100, 0x4000, 0x8000, 0xF000])(
    '0x%s に並べた全命令が、逆アセンブル → アセンブルで元のバイト列に戻る',
    async (base) => {
      const { memory, lines, end } = layout(base, instructions);

      // 逆アセンブルした各行が、元の 1 命令ぶんのバイト列を持っている
      expect(lines.map(({ bytes }) => bytes)).toEqual(instructions);
      expect(lines.every(({ kind }) => kind === 'instruction')).toBe(true);

      const program = await assemble(sourceOf(base, lines));

      // 行ごとに比べて、違いがあれば命令の名前で報告する
      const mismatches: string[] = [];
      for (const [index, line] of lines.entries()) {
        const entry = program.sourceMap.entries.find(({ line: number }) => number === index + 2);
        const assembled =
          entry === undefined
            ? undefined
            : [...program.segments[0]!.bytes.subarray(entry.address - base, entry.address - base + entry.length)];
        if (entry?.address !== line.address || JSON.stringify(assembled) !== JSON.stringify(line.bytes)) {
          mismatches.push(`${line.text}: ${JSON.stringify(line.bytes)} -> ${JSON.stringify(assembled)}`);
        }
      }
      expect(mismatches).toEqual([]);

      expect(program.segments).toHaveLength(1);
      expect(program.segments[0]!.address).toBe(base);
      expect([...program.segments[0]!.bytes]).toEqual([...memory.subarray(base, end)]);
      // アセンブラも、すべての行を「命令」とみなしている
      expect(program.sourceMap.entries.every(({ kind }) => kind === 'code')).toBe(true);
    },
  );

  it('範囲をまとめて逆アセンブルしても、1 命令ずつと同じ結果になる', () => {
    const { peek, lines, end } = layout(0x0100, instructions);
    expect(disassembleRange(peek, 0x0100, end)).toEqual(lines);
  });

  it('アセンブルした結果の対応表を使って逆アセンブルしても、同じ結果になる', async () => {
    const { peek, lines, end } = layout(0x0100, instructions);
    const program = await assemble(sourceOf(0x0100, lines));
    expect(disassembleRange(peek, 0x0100, end, { sourceMap: program.sourceMap })).toEqual(lines);
  });

  it('逆アセンブルの結果は、どれも違う文字列（別の命令が同じ表記にならない）', () => {
    const { lines } = layout(0x0100, DEFINED.map((info) => [info.opcode, 0x12, 0x34].slice(0, info.length)));
    expect(new Set(lines.map(({ text }) => text)).size).toBe(252);
  });
});

describe('往復: CB の全命令（CB xx）', () => {
  const instructions = Array.from({ length: 0x100 }, (_, opcode) => [0xCB, opcode]);

  it('256 個すべてが命令として読め、即値も変位も持たない', () => {
    for (const bytes of instructions) {
      const { info, length } = decodeInstruction((address) => bytes[address] ?? 0, 0);
      expect(info?.prefix, `${bytes}`).toEqual([0xCB]);
      expect(info?.operands, `${bytes}`).toEqual([]);
      expect(length, `${bytes}`).toBe(2);
    }
  });

  it('逆アセンブル → アセンブルで元のバイト列に戻る（非公開の SLL を含む）', async () => {
    const base = 0x4000;
    const { memory, lines, end } = layout(base, instructions);

    expect(lines.map(({ bytes }) => bytes)).toEqual(instructions);
    expect(lines.every(({ kind }) => kind === 'instruction')).toBe(true);

    const program = await assemble(sourceOf(base, lines));

    // 行ごとに比べて、違いがあれば命令の名前で報告する
    const mismatches: string[] = [];
    for (const [index, line] of lines.entries()) {
      const entry = program.sourceMap.entries.find(({ line: number }) => number === index + 2);
      const assembled =
        entry === undefined
          ? undefined
          : [...program.segments[0]!.bytes.subarray(entry.address - base, entry.address - base + entry.length)];
      if (entry?.address !== line.address || JSON.stringify(assembled) !== JSON.stringify(line.bytes)) {
        mismatches.push(`${line.text}: ${JSON.stringify(line.bytes)} -> ${JSON.stringify(assembled)}`);
      }
    }
    expect(mismatches).toEqual([]);

    expect([...program.segments[0]!.bytes]).toEqual([...memory.subarray(base, end)]);
    expect(program.sourceMap.entries.every(({ kind }) => kind === 'code')).toBe(true);
  });

  it('範囲をまとめて逆アセンブルしても、1 命令ずつと同じ結果になる', () => {
    const { peek, lines, end } = layout(0x0100, instructions);
    expect(disassembleRange(peek, 0x0100, end)).toEqual(lines);
  });

  it('逆アセンブルの結果は、どれも違う文字列で、プレフィックスなしの命令とも重ならない', () => {
    const { lines } = layout(0x0100, instructions);
    const texts = new Set(lines.map(({ text }) => text));
    expect(texts.size).toBe(256);
    for (const info of DEFINED) {
      expect(texts.has(info.mnemonic), info.mnemonic).toBe(false);
    }
  });
});

describe('往復: ED の全命令（ED xx）', () => {
  /** `ED` の表に入っている命令のオペコード（2 バイト目）。 */
  const OPCODES = Array.from({ length: 0x100 }, (_, opcode) => opcode).filter(
    (opcode) => decodeInstruction((address) => [0xED, opcode][address] ?? 0, 0).info !== undefined,
  );

  /**
   * HL の長い形。表記が短い形（`22` / `2A`）と同じなので、アセンブラは短い形を出す
   * （バイト列は戻らない。動きは同じ）。
   */
  const HL_LONG_FORMS = [0x63, 0x6B];

  function instructionsOf(opcodes: readonly number[]): number[][] {
    return opcodes.flatMap((opcode) => {
      const { info } = decodeInstruction((address) => [0xED, opcode][address] ?? 0, 0);
      const symbol = info?.operands[0]?.symbol ?? 'none';
      if (symbol === 'd') {
        throw new Error(`Unexpected displacement in an ED instruction: ${info?.mnemonic}`);
      }
      return OPERAND_SAMPLES[symbol].map((operand) => [0xED, opcode, ...operand]);
    });
  }

  it('検査の対象は 49 オペコード。即値を持つのは、nn の 8 個だけ', () => {
    expect(OPCODES).toHaveLength(49);
    const withOperand = OPCODES.filter((opcode) => {
      const { info, length } = decodeInstruction((address) => [0xED, opcode][address] ?? 0, 0);
      expect(info?.prefix, `${opcode}`).toEqual([0xED]);
      expect(length, `${opcode}`).toBe(info?.operands.length === 0 ? 2 : 4);
      return info?.operands.length !== 0;
    });
    expect(withOperand).toEqual([0x43, 0x4B, 0x53, 0x5B, 0x63, 0x6B, 0x73, 0x7B]);
    for (const opcode of withOperand) {
      const { info } = decodeInstruction((address) => [0xED, opcode][address] ?? 0, 0);
      // nn は、ED とオペコードの後ろ（3 バイト目から）
      expect(info?.operands, `${opcode}`).toEqual([{ symbol: 'nn', offset: 2 }]);
    }
  });

  it('逆アセンブル → アセンブルで元のバイト列に戻る（HL の長い形の 2 つを除く 47 オペコード、95 命令）', async () => {
    const instructions = instructionsOf(OPCODES.filter((opcode) => !HL_LONG_FORMS.includes(opcode)));
    expect(instructions).toHaveLength(41 + 6 * 9);

    const base = 0x4000;
    const { memory, lines, end } = layout(base, instructions);

    expect(lines.map(({ bytes }) => bytes)).toEqual(instructions);
    expect(lines.every(({ kind }) => kind === 'instruction')).toBe(true);

    const program = await assemble(sourceOf(base, lines));

    const mismatches: string[] = [];
    for (const [index, line] of lines.entries()) {
      const entry = program.sourceMap.entries.find(({ line: number }) => number === index + 2);
      const assembled =
        entry === undefined
          ? undefined
          : [...program.segments[0]!.bytes.subarray(entry.address - base, entry.address - base + entry.length)];
      if (entry?.address !== line.address || JSON.stringify(assembled) !== JSON.stringify(line.bytes)) {
        mismatches.push(`${line.text}: ${JSON.stringify(line.bytes)} -> ${JSON.stringify(assembled)}`);
      }
    }
    expect(mismatches).toEqual([]);

    expect([...program.segments[0]!.bytes]).toEqual([...memory.subarray(base, end)]);
    expect(program.sourceMap.entries.every(({ kind }) => kind === 'code')).toBe(true);
  });

  it('HL の長い形（ED 63 / ED 6B）は、アセンブルし直すと短い形（22 / 2A）になる', async () => {
    const instructions = instructionsOf(HL_LONG_FORMS);
    expect(instructions).toHaveLength(2 * 9);
    const { lines } = layout(0x4000, instructions);
    expect(lines.every(({ kind }) => kind === 'instruction')).toBe(true);

    const program = await assemble(sourceOf(0x4000, lines));

    const expected = instructions.flatMap(([, opcode, low, high]) => [opcode === 0x63 ? 0x22 : 0x2A, low, high]);
    expect([...program.segments[0]!.bytes]).toEqual(expected);
  });

  it('範囲をまとめて逆アセンブルしても、1 命令ずつと同じ結果になる', () => {
    const { peek, lines, end } = layout(0x0100, instructionsOf(OPCODES));
    expect(disassembleRange(peek, 0x0100, end)).toEqual(lines);
  });

  it('逆アセンブルの結果が、プレフィックスなしの命令や CB の命令と重なるのは、HL の長い形だけ', () => {
    const others = new Set([
      ...layout(0x0100, Array.from({ length: 0x100 }, (_, opcode) => [0xCB, opcode])).lines.map(({ text }) => text),
      ...layout(
        0x0100,
        DEFINED.map((info) => [info.opcode, ...(info.operands[0]?.symbol === 'nn' ? [0x34, 0x12] : [0x34])]),
      ).lines.map(({ text }) => text),
    ]);
    const { lines } = layout(
      0x0100,
      OPCODES.map((opcode) => [0xED, opcode, 0x34, 0x12]),
    );
    const texts = lines.map(({ text }) => text);
    expect(new Set(texts).size).toBe(49);
    expect(lines.filter(({ text }) => others.has(text)).map(({ bytes }) => bytes[1])).toEqual(HL_LONG_FORMS);
  });
});

describe('往復: 未実装のオペコード', () => {
  it('DB の表記も、アセンブルすると元のバイトに戻る', async () => {
    // プレフィックスなしの 1 バイトで命令でないのは、プレフィックスの 4 つだけ。
    // プレフィックスは、次のバイトまでが 1 行になる（DD CB / FD CB は 4 バイト）。
    // CB の先は 256 個すべて実装済みなので、未実装の並びが無い
    const sequences = [
      ...UNIMPLEMENTED.filter((opcode) => opcode !== 0xCB).map((opcode) => [opcode, 0x00]),
      [0xDD, 0xCB, 0x05, 0x06],
      [0xFD, 0xCB, 0xFB, 0xFE],
    ];
    const { memory, lines, end } = layout(0x0100, sequences);
    expect(UNIMPLEMENTED).toEqual([0xCB, 0xDD, 0xED, 0xFD]);
    expect(lines.map(({ bytes }) => bytes)).toEqual(sequences);
    expect(lines.every(({ kind }) => kind === 'unimplemented')).toBe(true);

    const program = await assemble(sourceOf(0x0100, lines));

    expect([...program.segments[0]!.bytes]).toEqual([...memory.subarray(0x0100, end)]);
    expect(program.sourceMap.entries.every(({ kind }) => kind === 'data')).toBe(true);
  });

  it('複数バイトの DB（データの行）も、元のバイト列に戻る', async () => {
    const values = Array.from({ length: 256 }, (_, index) => index);
    const memory = new Uint8Array(0x10000);
    memory.set(values, 0x2000);
    const first = await assemble(' ORG 0x2000\n DS 256,0\n');
    const lines = disassembleRange((address) => memory[address]!, 0x2000, 0x2100, {
      sourceMap: first.sourceMap,
    });
    expect(lines).toHaveLength(32);

    const program = await assemble(sourceOf(0x2000, lines));

    expect([...program.segments[0]!.bytes]).toEqual(values);
  });
});

describe('往復: プログラム全体', () => {
  const source = [
    '        ORG  0x0000',
    'START:  LD   SP,0x0000',
    '        LD   HL,TABLE',
    '        LD   B,4',
    'NEXT:   LD   A,(HL)',
    '        CALL PUT',
    '        INC  HL',
    '        DJNZ NEXT',
    '        HALT',
    'PUT:    OUT  (0x00),A',
    '        CP   0x33',
    '        RET  NZ',
    '        SCF',
    '        RET',
    'TABLE:  DB   "Z80",0x33',
    'WORDS:  DW   START,PUT,0xBEEF',
  ].join('\n');

  it('逆アセンブルした結果をアセンブルし直すと、同じプログラムになる', async () => {
    const original = await assemble(source);
    const board = new Board();
    board.loadProgram(original);
    const end = original.segments[0]!.address + original.segments[0]!.bytes.length;

    const lines = disassembleRange((address) => board.memory.peek(address), 0x0000, end, {
      sourceMap: original.sourceMap,
    });
    const rebuilt = await assemble(sourceOf(0x0000, lines));

    expect(rebuilt.segments.map(({ address, bytes }) => [address, [...bytes]])).toEqual(
      original.segments.map(({ address, bytes }) => [address, [...bytes]]),
    );
    expect(rebuilt.entry).toBe(original.entry);
  });

  it('アセンブルし直したプログラムも、同じ動きをする', async () => {
    const original = await assemble(source);
    const first = new Board();
    first.loadProgram(original);
    const end = original.segments[0]!.address + original.segments[0]!.bytes.length;
    const lines = disassembleRange((address) => first.memory.peek(address), 0x0000, end, {
      sourceMap: original.sourceMap,
    });
    const second = new Board();
    second.loadProgram(await assemble(sourceOf(0x0000, lines)));

    const firstRun = runBatch(first, { maxSteps: 1000 });
    const secondRun = runBatch(second, { maxSteps: 1000 });

    expect(firstRun.stopReason).toBe('halted');
    expect(secondRun).toEqual(firstRun);
    expect(second.cpu.getState()).toEqual(first.cpu.getState());
    expect(second.uart.takeOutput()).toEqual(Array.from('Z803', (c) => c.charCodeAt(0)));
  });
});

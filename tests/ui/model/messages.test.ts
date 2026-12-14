import { describe, expect, it } from 'vitest';
import {
  describeMeasuredSpeed,
  describeNextInstruction,
  describeRunState,
  describeTotals,
} from '../../../src/ui/model/messages';

describe('describeRunState', () => {
  it('実行中', () => {
    expect(describeRunState(true, undefined)).toBe('実行中');
  });

  it('実行中は、前に止まった理由が残っていても「実行中」', () => {
    expect(describeRunState(true, { cause: 'paused', address: 0x1234, opcode: undefined })).toBe(
      '実行中',
    );
  });

  it('知らせる理由の無い停止', () => {
    expect(describeRunState(false, undefined)).toBe('停止中');
  });

  it('Pause', () => {
    expect(describeRunState(false, { cause: 'paused', address: 0x000E, opcode: undefined })).toBe(
      'Pause で停止（PC = 0x000E）',
    );
  });

  it('ブレークポイント', () => {
    expect(
      describeRunState(false, { cause: 'breakpoint', address: 0xABCD, opcode: undefined }),
    ).toBe('ブレークポイントで停止（0xABCD）');
  });

  it('HALT は、次にできることを添える', () => {
    const text = describeRunState(false, { cause: 'halted', address: 0x0005, opcode: undefined });
    expect(text).toContain('HALT');
    expect(text).toContain('Reset');
  });

  it('未実装の命令は、オペコードとアドレスを出す', () => {
    expect(describeRunState(false, { cause: 'unimplemented', address: 0x0001, opcode: 0xED })).toBe(
      '未実装の命令 0xED で停止（0x0001）',
    );
    expect(describeRunState(false, { cause: 'unimplemented', address: 0x0010, opcode: 0x07 })).toBe(
      '未実装の命令 0x07 で停止（0x0010）',
    );
  });

  it('未実装の命令のオペコードが分からなくても、文になる', () => {
    expect(
      describeRunState(false, { cause: 'unimplemented', address: 0x0001, opcode: undefined }),
    ).toBe('未実装の命令で停止（0x0001）');
  });

  it('4 つの理由で、文がすべて違う', () => {
    const causes = ['paused', 'breakpoint', 'halted', 'unimplemented'] as const;
    const texts = causes.map((cause) =>
      describeRunState(false, { cause, address: 0x0000, opcode: 0x00 }),
    );
    expect(new Set(texts).size).toBe(4);
  });
});

describe('describeMeasuredSpeed', () => {
  it('測れていなければ -', () => {
    expect(describeMeasuredSpeed(undefined)).toBe('-');
  });

  it('命令数と T ステート数の両方を、単位つきで出す', () => {
    expect(describeMeasuredSpeed({ instructionsPerSecond: 99.6, tStatesPerSecond: 1204 })).toBe(
      '100 inst/s・1.20 k T-states/s',
    );
    expect(
      describeMeasuredSpeed({ instructionsPerSecond: 329_000, tStatesPerSecond: 4_000_000 }),
    ).toBe('329 k inst/s・4.00 M T-states/s');
  });

  it('0 でも出す', () => {
    expect(describeMeasuredSpeed({ instructionsPerSecond: 0, tStatesPerSecond: 0 })).toBe(
      '0 inst/s・0 T-states/s',
    );
  });
});

describe('describeTotals', () => {
  it('3 桁ごとに区切る', () => {
    expect(describeTotals(0, 0)).toBe('0 命令・0 T ステート');
    expect(describeTotals(357, 4330)).toBe('357 命令・4,330 T ステート');
    expect(describeTotals(1_234_567, 12_345_678)).toBe('1,234,567 命令・12,345,678 T ステート');
  });
});

describe('describeNextInstruction', () => {
  const memory = new Uint8Array(0x10000);
  memory.set([0x31, 0x00, 0x00, 0xAF, 0xD3, 0x10, 0x18, 0xFB, 0xED, 0xB0], 0x0000);
  const peek = (address: number): number => memory[address] ?? 0;

  it.each([
    [0x0000, '0000  31 00 00  LD SP,0x0000'],
    [0x0003, '0003  AF        XOR A'],
    [0x0004, '0004  D3 10     OUT (0x10),A'],
    [0x0006, '0006  18 FB     JR 0x0003'],
  ])('アドレス・バイト列・命令を、桁をそろえて出す（0x%s）', (pc, expected) => {
    expect(describeNextInstruction(peek, pc)).toBe(expected);
  });

  it('未実装のオペコードは DB で出す', () => {
    expect(describeNextInstruction(peek, 0x0008)).toBe('0008  ED        DB 0xED');
  });

  it('メモリの終わりをまたぐ命令も出せる', () => {
    const wrapped = new Uint8Array(0x10000);
    wrapped[0xFFFF] = 0x3E;
    wrapped[0x0000] = 0x42;
    expect(describeNextInstruction((address) => wrapped[address] ?? 0, 0xFFFF)).toBe(
      'FFFF  3E 42     LD A,0x42',
    );
  });
});

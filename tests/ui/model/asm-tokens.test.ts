import { describe, expect, it } from 'vitest';
import { SAMPLE_PROGRAMS } from '../../../src/roms/samples';
import { tokenizeLine } from '../../../src/ui/model/asm-tokens';

/** 字句を「種類: 文字列」の形にして並べる。 */
function tokens(text: string): string[] {
  return tokenizeLine(text).map(({ from, to, kind }) => `${kind}:${text.slice(from, to)}`);
}

describe('tokenizeLine', () => {
  it('空の行と空白だけの行は、字句が無い', () => {
    expect(tokens('')).toEqual([]);
    expect(tokens('        ')).toEqual([]);
  });

  it('ラベル・命令・数値・コメントの入った行', () => {
    expect(tokens('LOOP:   LD   A,0x12       ; 値を入れる')).toEqual([
      'label:LOOP:',
      'mnemonic:LD',
      'number:0x12',
      'comment:; 値を入れる',
    ]);
  });

  it('コメントは ; から行末まで。中の命令や数値や引用符は分けない', () => {
    expect(tokens('; LD A,0x12 "text" \'x\'')).toEqual(['comment:; LD A,0x12 "text" \'x\'']);
    expect(tokens('        NOP ;')).toEqual(['mnemonic:NOP', 'comment:;']);
  });

  it('文字列の中の ; や数値は、文字列の一部', () => {
    expect(tokens('        DB   "a;b 12",13,10,0')).toEqual([
      'directive:DB',
      'string:"a;b 12"',
      'number:13',
      'number:10',
      'number:0',
    ]);
  });

  it('閉じていない文字列は、行末までを文字列にする', () => {
    expect(tokens('        DB "abc')).toEqual(['directive:DB', 'string:"abc']);
  });

  it("1 文字の文字定数は文字列。EX AF,AF' の ' は文字列の始まりにしない", () => {
    expect(tokens("        CP   'A'")).toEqual(['mnemonic:CP', "string:'A'"]);
    expect(tokens("        EX   AF,AF'          ; 入れ替える")).toEqual([
      'mnemonic:EX',
      'comment:; 入れ替える',
    ]);
    expect(tokens("        EX   AF,AF'")).toEqual(['mnemonic:EX']);
  });

  it.each([
    ['0x1F', 'number:0x1F'],
    ['0XFF', 'number:0XFF'],
    ['$1F', 'number:$1F'],
    ['1Fh', 'number:1Fh'],
    ['0FFH', 'number:0FFH'],
    ['%1010', 'number:%1010'],
    ['1010b', 'number:1010b'],
    ['0b', 'number:0b'],
    ['17q', 'number:17q'],
    ['17O', 'number:17O'],
    ['255', 'number:255'],
    ['0', 'number:0'],
  ])('数値 %s', (literal, expected) => {
    expect(tokens(`        LD   A,${literal}`)).toEqual(['mnemonic:LD', expected]);
  });

  it.each(['0x', '12G', '1F', '$', '$G1', '%', '%12', '2b', '1_000', '0b1010', '0B1010', '0b12', '0o17', '0q17', '12B', '78Q', '%1012', '1.5', '12abc'])(
    '数値の形をしていない %s は、数値にしない',
    (text) => {
      expect(tokens(`        LD   A,${text}`)).toEqual(['mnemonic:LD']);
    },
  );

  it('単独の $（現在のアドレス）は字句にしない', () => {
    expect(tokens('        JR   $')).toEqual(['mnemonic:JR']);
    expect(tokens('        JP   $+3')).toEqual(['mnemonic:JP', 'number:3']);
  });

  it('レジスタや名前は字句にしない（数字を含む名前の中の数字も）', () => {
    expect(tokens('        LD   HL,MESSAGE1')).toEqual(['mnemonic:LD']);
    expect(tokens('        ADD  HL,DE')).toEqual(['mnemonic:ADD']);
    expect(tokens('        JP   LOOP_2')).toEqual(['mnemonic:JP']);
  });

  it('命令は大文字・小文字を問わない', () => {
    expect(tokens('        ld   a,1')).toEqual(['mnemonic:ld', 'number:1']);
    expect(tokens('        Djnz LOOP')).toEqual(['mnemonic:Djnz']);
  });

  it('括弧の中の数値と名前', () => {
    expect(tokens('        OUT  (0x10),A')).toEqual(['mnemonic:OUT', 'number:0x10']);
    expect(tokens('        LD   (RESULT),A')).toEqual(['mnemonic:LD']);
  });

  it.each([
    ['        ORG  0x4000', ['directive:ORG', 'number:0x4000']],
    ['LED:    EQU  0x10', ['label:LED:', 'directive:EQU', 'number:0x10']],
    ['        DW   0x1234', ['directive:DW', 'number:0x1234']],
    ['RESULT: DS   1', ['label:RESULT:', 'directive:DS', 'number:1']],
    ['        .ENT START', ['directive:.ENT']],
    ['        .org 0', ['directive:.org', 'number:0']],
    ['        DEFB 1', ['directive:DEFB', 'number:1']],
  ])('アセンブラへの指示: %s', (text, expected) => {
    expect(tokens(text)).toEqual(expected);
  });

  it('先頭に . を付けた命令の名前は、命令にしない', () => {
    expect(tokens('        .LD  A,1')).toEqual(['number:1']);
  });

  it('ラベルだけの行', () => {
    expect(tokens('START:')).toEqual(['label:START:']);
    expect(tokens('  START:  ; 開始')).toEqual(['label:START:', 'comment:; 開始']);
  });

  it('行頭の語でなければ、: が続いてもラベルにしない', () => {
    expect(tokens('        LD   A,B:')).toEqual(['mnemonic:LD']);
    expect(tokens('\tLOOP: JP LOOP:')).toEqual(['label:LOOP:', 'mnemonic:JP']);
    expect(tokens('"x" LOOP:')).toEqual(['string:"x"']);
    expect(tokens('+LOOP:')).toEqual([]);
  });

  it('上限（256 KiB）の長さの 1 行でも、行の終わりまで字句を分ける（時間は見ない）', () => {
    const tail = 'L: LD A,0x12 ; end';
    const line = `${' '.repeat(262144 - tail.length)}${tail}`;
    expect(line.length).toBe(262144);
    expect(tokens(line)).toEqual(['label:L:', 'mnemonic:LD', 'number:0x12', 'comment:; end']);
  });

  it('長い 1 行でも、行の長さに比例する手間で終わる（URL のソースは 256 KiB まで）', () => {
    // 手間が長さの 2 乗になっていないかを、時間で見る。長い空白の後に語が並ぶ行は、語ごとに行頭から読み直すと
    // 2 乗の手間になる。差がはっきり出るよう、上限の 2 倍の長さ（512 KiB）で試す（2 乗なら数秒、比例する手間なら
    // 数ミリ秒なので、余裕をもって 1 秒で区切る。手間の大きさを保証するものではない）。
    const line = `${' '.repeat(262144)}L: ${'a '.repeat(131072)}`;
    const start = performance.now();
    const result = tokenizeLine(line);
    expect(performance.now() - start).toBeLessThan(1000);
    expect(result).toEqual([{ from: 262144, to: 262146, kind: 'label' }]);
  });

  it('命令と同じ名前のラベルは、ラベルとして扱う', () => {
    expect(tokens('HALT:   HALT')).toEqual(['label:HALT:', 'mnemonic:HALT']);
  });

  it('字句は位置の昇順で、重ならず、行の中に収まる（全サンプルの全行）', () => {
    for (const sample of SAMPLE_PROGRAMS) {
      for (const line of sample.source.split('\n')) {
        let previousEnd = 0;
        for (const { from, to } of tokenizeLine(line)) {
          expect(from).toBeGreaterThanOrEqual(previousEnd);
          expect(to).toBeGreaterThan(from);
          expect(to).toBeLessThanOrEqual(line.length);
          previousEnd = to;
        }
      }
    }
  });

  it('全サンプルで、コメントの行はコメントだけ、命令の行は命令で始まる', () => {
    for (const sample of SAMPLE_PROGRAMS) {
      for (const line of sample.source.split('\n')) {
        const kinds = tokenizeLine(line).map(({ kind }) => kind);
        if (line.startsWith(';')) {
          expect(kinds).toEqual(['comment']);
        }
        if (/^ {8}[A-Z]/.test(line)) {
          expect(['mnemonic', 'directive']).toContain(kinds[0]);
        }
        if (/^[A-Z0-9]+:/.test(line)) {
          expect(kinds[0]).toBe('label');
        }
      }
    }
  });

  it('記号や全角文字だけの行でも止まらない', () => {
    expect(tokens('+-*/(),\'"')).toEqual(['string:"']);
    expect(tokens('こんにちは')).toEqual([]);
    expect(tokens("'")).toEqual([]);
    expect(tokens("''")).toEqual([]);
    expect(tokens("'ab'")).toEqual([]);
  });
});

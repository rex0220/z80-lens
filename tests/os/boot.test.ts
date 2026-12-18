// Z80 Lens DOS（os/cpm/）: 起動、プロンプト、行の入力、コンソールの BDOS（docs/architecture.md S3b-6・S3b-10）。
// ビルド済みのイメージ（os/cpm/build/zlos.ihx）を、CP/M モードのボードで走らせる。

import { describe, expect, it } from 'vitest';
import { parseIntelHex } from '../../src/loader';
import { Machine, OS_BASE, OS_DATA, OS_ENTRY, assembleCom, loadOsImage, readBuilt, readSymbols, symbol } from './machine';

const BANNER = '\r\nZ80 Lens DOS (CP/M 2.2 compatible subset)  51K TPA\r\nType HELP for a list of commands.\r\n';

/** 起動して、最初のプロンプトまで進めたもの。 */
function booted(fill = 0x00): Machine {
  const machine = new Machine(fill);
  machine.run();
  return machine;
}

describe('OS のイメージ', () => {
  const symbols = readSymbols();

  it('コードと定数は、0xD000 から、変数の番地（0xF800）の前まで', () => {
    const result = parseIntelHex(readBuilt('zlos.ihx'));
    if (!result.ok) {
      throw new Error(result.error.kind);
    }
    const { segments } = result.program;
    expect(segments).toHaveLength(1);
    expect(segments[0]?.address).toBe(OS_BASE);
    const end = OS_BASE + (segments[0]?.bytes.length ?? 0);
    expect(end).toBeLessThanOrEqual(OS_DATA);
    expect(symbol(symbols, 's__CODE')).toBe(OS_BASE);
    expect(symbol(symbols, 's__CODE') + symbol(symbols, 'l__CODE')).toBe(end);
  });

  it('変数は 0xF800 から。スタック（0xFFFF から下へ）に 512 バイト以上を残す', () => {
    expect(symbol(symbols, 's__DATA')).toBe(OS_DATA);
    const end = OS_DATA + symbol(symbols, 'l__DATA');
    expect(end).toBeLessThanOrEqual(0x10000 - 512);
  });

  it('初めの値を持つ書き換える変数と、起動のときの写しのコードは無い', () => {
    for (const name of ['l__INITIALIZED', 'l__INITIALIZER', 'l__GSINIT', 'l__GSFINAL', 'l__HOME', 'l__BSS', 'l__HEAP']) {
      expect(symbol(symbols, name)).toBe(0);
    }
  });

  it('先頭は、BDOS への JP と、BIOS の入口の 17 個の JP', () => {
    const image = loadOsImage();
    const bytes = image.segments[0]?.bytes ?? [];
    expect(image.entry).toBe(OS_ENTRY);
    expect(symbol(symbols, '_os_base')).toBe(0xD000);
    expect(symbol(symbols, '_bios_table')).toBe(0xD003);
    for (let index = 0; index < 18; index++) {
      expect(bytes[index * 3]).toBe(0xC3);
      const target = (bytes[index * 3 + 1] ?? 0) | ((bytes[index * 3 + 2] ?? 0) << 8);
      expect(target).toBeGreaterThanOrEqual(0xD036);
      expect(target).toBeLessThan(OS_DATA);
    }
  });

  it('入力を待つ輪（テストが、入力待ちを見分けるのに使う）の番地が、記号の一覧にある', () => {
    expect(symbol(symbols, '_con_in_end') - symbol(symbols, '_con_in')).toBe(6);
  });
});

describe('起動', () => {
  it('挨拶と、プロンプト A> を出して、入力を待つ', () => {
    const machine = new Machine();
    expect(machine.run()).toBe(`${BANNER}\r\nA>`);
    expect(machine.waiting).toBe(true);
  });

  it('ページ 0 に、ウォームブートと BDOS への JP を作る', () => {
    const machine = booted(0xAA);
    expect(machine.peek(0x0000, 3)).toEqual([0xC3, 0x06, 0xD0]);
    expect(machine.peek(0x0005, 3)).toEqual([0xC3, 0x00, 0xD0]);
    expect(machine.peek(0x0003, 2)).toEqual([0x00, 0x00]); // IOBYTE と、今のドライブ
    // TPA の上の端（0x0006 の値）は、OS の先頭。TPA は 0x0100 から 51.75 KB。
    expect(machine.word(0x0006)).toBe(OS_BASE);
    expect(machine.word(0x0006) - 0x0100).toBe(52_992);
  });

  it.each([0x00, 0xAA, 0xFF, 0xE5])('RAM が 0x%s で埋まっていても、同じに起動する', (fill) => {
    const machine = new Machine(fill);
    expect(machine.run()).toBe(`${BANNER}\r\nA>`);
    expect(machine.line('b:')).toBe('b:\r\r\nB>');
  });

  it.each([0xAA, 0xFF])('起動のときに、変数の領域を 0 にする（RAM が 0x%s で埋まっていても、その値が残らない）', (fill) => {
    const machine = booted(fill);
    const length = symbol(readSymbols(), 'l__DATA');
    expect(machine.peek(OS_DATA, length).filter((byte) => byte === fill)).toEqual([]);
    // 変数の領域の外（スタックの下の、使っていない所）は、そのまま。
    expect(machine.peek(OS_DATA + length, 1)).toEqual([fill]);
  });

  it('TPA（0x0100〜0xCFFF）には手を付けない', () => {
    const machine = booted(0x5A);
    machine.line('hello');
    machine.line('b:');
    expect(machine.peek(0x0100, 0xCF00).every((byte) => byte === 0x5A)).toBe(true);
  });

  it('起動は、4 MHz で 0.1 秒（400,000 T ステート）もかからない', () => {
    const machine = booted();
    expect(machine.board.totalTStates).toBeLessThan(400_000);
  });

  it('OS を置き直す（コールドブート）と、もう一度、挨拶から始まる', () => {
    const machine = booted();
    machine.line('b:');
    machine.board.loadProgram(loadOsImage());
    expect(machine.run()).toBe(`${BANNER}\r\nA>`);
  });
});

describe('プロンプトと行の入力', () => {
  it('打った文字を、そのまま出す（エコー）。Enter（CR）で、行の頭へ戻る', () => {
    const machine = booted();
    expect(machine.type('he')).toBe('he');
    expect(machine.type('llo')).toBe('llo');
    expect(machine.type('\r')).toBe('\r\r\nHELLO?\r\nA>');
  });

  it('分からないコマンドは、大文字にした名前に ? を付けて答える（引数は出さない）', () => {
    const machine = booted();
    expect(machine.line('frobnicate now')).toBe('frobnicate now\r\r\nFROBNICATE?\r\nA>');
    expect(machine.line('  lead')).toBe('  lead\r\r\nLEAD?\r\nA>');
  });

  it('空の行と、空白だけの行は、何もせずに次のプロンプト', () => {
    const machine = booted();
    expect(machine.line('')).toBe('\r\r\nA>');
    expect(machine.line('   ')).toBe('   \r\r\nA>');
  });

  it('LF でも行が終わる', () => {
    const machine = booted();
    expect(machine.type('x\n')).toBe('x\r\r\nX?\r\nA>');
  });

  it('BS と DEL は、1 文字を消す（BS・空白・BS を出す）。行の頭では何もしない', () => {
    const machine = booted();
    expect(machine.type('\b\x7F')).toBe('');
    expect(machine.type('abc\b')).toBe('abc\b \b');
    expect(machine.type('\x7F')).toBe('\b \b');
    expect(machine.type('\b\b')).toBe('\b \b');
    expect(machine.type('zq\r')).toBe('zq\r\r\nZQ?\r\nA>');
  });

  it('TAB は空白として入る。ほかの制御文字は捨てる', () => {
    const machine = booted();
    expect(machine.type('a\tb')).toBe('a b');
    expect(machine.type('\x01\x07\x1B\x1A')).toBe('');
    expect(machine.type('\r')).toBe('\r\r\nA?\r\nA>');
  });

  it('1 行は 127 文字まで（越えた文字は捨てる）', () => {
    const machine = booted();
    expect(machine.type('x'.repeat(127))).toBe('x'.repeat(127));
    expect(machine.type('yyy')).toBe('');
    expect(machine.type('\b')).toBe('\b \b');
    expect(machine.type('z')).toBe('z');
    expect(machine.type('\r')).toBe(`\r\r\n${'X'.repeat(126)}Z?\r\nA>`);
  });

  it('行の頭の Ctrl+C は、ウォームブート（挨拶は出ず、プロンプトに戻る）', () => {
    const machine = booted();
    expect(machine.type('\x03')).toBe('\r\nA>');
    expect(machine.peek(0x0000, 3)).toEqual([0xC3, 0x06, 0xD0]);
  });

  it('行の途中の Ctrl+C は捨てる', () => {
    const machine = booted();
    expect(machine.type('ab\x03c\r')).toBe('abc\r\r\nABC?\r\nA>');
  });

  it('ウォームブートは、壊されたページ 0 の入口を作り直す', () => {
    const machine = booted();
    machine.board.memory.load(0x0000, [0x00, 0x00, 0x00]);
    machine.board.memory.load(0x0005, [0x76, 0x76, 0x76]);
    machine.type('\x03');
    expect(machine.peek(0x0000, 3)).toEqual([0xC3, 0x06, 0xD0]);
    expect(machine.peek(0x0005, 3)).toEqual([0xC3, 0x00, 0xD0]);
  });
});

describe('ドライブの切り替え', () => {
  it('B: で B> に、A: で A> に替わる（小文字でも）。今のドライブは 0x0004 にも入る', () => {
    const machine = booted();
    expect(machine.line('B:')).toBe('B:\r\r\nB>');
    expect(machine.peek(0x0004, 1)).toEqual([0x01]);
    expect(machine.line('a:')).toBe('a:\r\r\nA>');
    expect(machine.peek(0x0004, 1)).toEqual([0x00]);
    expect(machine.line(' b: ')).toBe(' b: \r\r\nB>');
  });

  it('無いドライブ（C: から）は、? を付けて答え、替わらない', () => {
    const machine = booted();
    expect(machine.line('c:')).toBe('c:\r\r\nC:?\r\nA>');
    expect(machine.line('P:')).toBe('P:\r\r\nP:?\r\nA>');
    expect(machine.peek(0x0004, 1)).toEqual([0x00]);
  });

  it('ウォームブートをしても、今のドライブは替わらない', () => {
    const machine = booted();
    machine.line('b:');
    expect(machine.type('\x03')).toBe('\r\nB>');
    expect(machine.peek(0x0004, 1)).toEqual([0x01]);
  });

  it.each([0x02, 0x07, 0x0F])('0x0004 が無いドライブ（0x%s）を指していたら、ウォームブートは A: にする', (value) => {
    const machine = booted();
    machine.board.memory.load(0x0004, [value]);
    expect(machine.type('\x03')).toBe('\r\nA>');
    // 0x0004 も、A: に直す（今のドライブと合う）。
    expect(machine.peek(0x0004, 1)).toEqual([0x00]);
  });

  it('0x0004 の上の 4 ビット（CP/M のユーザー番号。この OS は使わない）は、見ない', () => {
    const machine = booted();
    machine.board.memory.load(0x0004, [0x31]);
    expect(machine.type('\x03')).toBe('\r\nB>');
    expect(machine.peek(0x0004, 1)).toEqual([0x01]);
  });

  it('ドライブの後ろに名前や引数が続くときは、切り替えではない（コマンドとして扱い、ドライブは替わらない）', () => {
    const machine = booted();
    expect(machine.line('B:FOO')).toBe('B:FOO\r\r\nB:FOO?\r\nA>');
    expect(machine.line('B:.X')).toBe('B:.X\r\r\nB:.X?\r\nA>');
    expect(machine.line('B: X')).toBe('B: X\r\r\nB:?\r\nA>');
    expect(machine.peek(0x0004, 1)).toEqual([0x00]);
  });

  it('1 文字の名前（: が無い）は、ドライブの切り替えではない', () => {
    const machine = booted();
    expect(machine.line('B')).toBe('B\r\r\nB?\r\nA>');
    expect(machine.line('BX')).toBe('BX\r\r\nBX?\r\nA>');
    expect(machine.peek(0x0004, 1)).toEqual([0x00]);
  });
});

describe('コンソールの BDOS（CALL 0x0005）', () => {
  it('機能 2（1 文字を出す）と 9（$ までの文字列を出す）。RET で CCP に戻る', async () => {
    const program = await assembleCom(`
        LD   E,'*'
        LD   C,2
        CALL BDOS
        LD   DE,TEXT
        LD   C,9
        CALL BDOS
        RET
TEXT:   DB   "Hello, BDOS",13,10,"second line$","not shown"
`);
    const machine = booted();
    expect(machine.exec(program)).toBe('*Hello, BDOS\r\nsecond line\r\nA>');
  });

  it('JP 0 と、機能 0 でも、CCP に戻る', async () => {
    const machine = booted();
    expect(machine.exec(await assembleCom(`
        LD   E,'j'
        LD   C,2
        CALL BDOS
        JP   0
`))).toBe('j\r\nA>');
    expect(machine.exec(await assembleCom(`
        LD   E,'z'
        LD   C,2
        CALL BDOS
        LD   C,0
        CALL BDOS
        HALT
`))).toBe('z\r\nA>');
  });

  it('機能 12 は、版の番号 0x0022 を返す（HL。A = L、B = H）', async () => {
    const program = await assembleCom(`
        LD   C,12
        CALL BDOS
        LD   (0x0200),HL
        LD   (0x0202),A
        LD   A,B
        LD   (0x0203),A
        RET
`);
    const machine = booted();
    machine.exec(program);
    expect(machine.peek(0x0200, 4)).toEqual([0x22, 0x00, 0x22, 0x00]);
  });

  it('機能 1 は、1 文字を待って読み、そのまま出す', async () => {
    const program = await assembleCom(`
        LD   C,1
        CALL BDOS
        LD   (0x0200),A
        RET
`);
    const machine = booted();
    expect(machine.exec(program)).toBe('');
    expect(machine.waiting).toBe(true);
    expect(machine.type('Q')).toBe('Q\r\nA>');
    expect(machine.peek(0x0200, 1)).toEqual([0x51]);
  });

  it('機能 11 は、入力があれば 0xFF、無ければ 0x00。機能 6（E = 0xFF）は、あれば読み、無ければ 0', async () => {
    const program = await assembleCom(`
        LD   C,11
        CALL BDOS
        LD   (0x0200),A
        LD   E,0xFF
        LD   C,6
        CALL BDOS
        LD   (0x0201),A
        LD   C,1            ; ここで 1 文字を待つ（テストが 2 文字を入れる）
        CALL BDOS
        LD   C,11
        CALL BDOS
        LD   (0x0202),A
        LD   E,0xFF
        LD   C,6
        CALL BDOS
        LD   (0x0203),A
        LD   C,11
        CALL BDOS
        LD   (0x0204),A
        LD   E,'!'          ; 機能 6 で出す
        LD   C,6
        CALL BDOS
        RET
`);
    const machine = booted();
    machine.exec(program);
    expect(machine.type('xy')).toBe('x!\r\nA>');
    expect(machine.peek(0x0200, 5)).toEqual([0x00, 0x00, 0xFF, 0x79, 0x00]);
  });

  it('機能 10 は、1 行を読む（入る数を越えた文字は捨て、数を buffer[1] に入れる）', async () => {
    const program = await assembleCom(`
        LD   DE,BUFFER
        LD   C,10
        CALL BDOS
        LD   HL,BUFFER
        LD   DE,0x0200
        LD   BC,8
        LDIR
        RET
BUFFER: DB   4,0xEE,0xEE,0xEE,0xEE,0xEE,0xEE,0xEE
`);
    const machine = booted();
    machine.exec(program);
    expect(machine.type('abcdef\bX\r')).toBe('abcd\b \bX\r\r\nA>');
    expect(machine.peek(0x0200, 8)).toEqual([4, 4, 0x61, 0x62, 0x63, 0x58, 0xEE, 0xEE]);
  });

  it('機能 10 の行の頭の Ctrl+C は、プログラムを止めて CCP に戻る', async () => {
    const program = await assembleCom(`
LOOP:   LD   DE,BUFFER
        LD   C,10
        CALL BDOS
        JR   LOOP
BUFFER: DB   10,0
        DS   10
`);
    const machine = booted();
    machine.exec(program);
    expect(machine.type('hi\r')).toBe('hi\r');
    expect(machine.type('\x03')).toBe('\r\nA>');
    expect(machine.line('b:')).toBe('b:\r\r\nB>');
  });

  it('機能 25 は今のドライブ、14 はドライブを選ぶ、13 は A: に戻す', async () => {
    const program = await assembleCom(`
        LD   C,25
        CALL BDOS
        LD   (0x0200),A
        LD   E,1
        LD   C,14
        CALL BDOS
        LD   C,25
        CALL BDOS
        LD   (0x0201),A
        LD   A,(0x0004)
        LD   (0x0202),A
        LD   C,13
        CALL BDOS
        LD   C,25
        CALL BDOS
        LD   (0x0203),A
        LD   E,1
        LD   C,14
        CALL BDOS
        RET
`);
    const machine = booted();
    expect(machine.exec(program)).toBe('\r\nB>');
    expect(machine.peek(0x0200, 4)).toEqual([0x00, 0x01, 0x01, 0x00]);
  });

  it('B: にいるときに、プログラムが機能 13 を呼んで終わると、A: に戻る（今のドライブと 0x0004 が合う）', async () => {
    const program = await assembleCom(`
        LD   C,13
        CALL BDOS
        LD   C,25
        CALL BDOS
        LD   (0x0200),A
        LD   A,(0x0004)
        LD   (0x0201),A
        RET
`);
    const machine = booted();
    machine.line('b:');
    expect(machine.peek(0x0004, 1)).toEqual([0x01]);
    expect(machine.exec(program)).toBe('\r\nA>');
    expect(machine.peek(0x0200, 2)).toEqual([0x00, 0x00]);
    expect(machine.peek(0x0004, 1)).toEqual([0x00]);
  });

  it('機能 14 で無いドライブを選ぶと、文を出してウォームブート', async () => {
    const program = await assembleCom(`
        LD   E,2
        LD   C,14
        CALL BDOS
        LD   E,'x'
        LD   C,2
        CALL BDOS
        RET
`);
    const machine = booted();
    expect(machine.exec(program)).toBe('\r\nBdos Err: Select\r\n\r\nA>');
  });

  it.each([3, 4, 5, 7, 8, 24, 27, 31, 32, 33, 36, 40, 41, 100, 255])(
    '一覧に無い番号 %i は、何もせずに 0xFFFF を返す（A = 0xFF、B = 0xFF）',
    async (number) => {
      const program = await assembleCom(`
        LD   DE,0x1234
        LD   C,${number}
        CALL BDOS
        LD   (0x0200),HL
        LD   (0x0202),A
        LD   A,B
        LD   (0x0203),A
        RET
`);
      const machine = booted();
      expect(machine.exec(program)).toBe('\r\nA>');
      expect(machine.peek(0x0200, 4)).toEqual([0xFF, 0xFF, 0xFF, 0xFF]);
    },
  );

  it('BDOS は、呼んだ側のスタックと、IX・IY を変えない', async () => {
    const program = await assembleCom(`
        LD   IX,0x1357
        LD   IY,0x2468
        LD   HL,0
        ADD  HL,SP
        LD   (0x0200),HL
        LD   DE,TEXT
        LD   C,9
        CALL BDOS
        LD   HL,0
        ADD  HL,SP
        LD   (0x0202),HL
        LD   (0x0204),IX
        LD   (0x0206),IY
        RET
TEXT:   DB   "ok$"
`);
    const machine = booted();
    expect(machine.exec(program)).toBe('ok\r\nA>');
    expect(machine.word(0x0200)).toBe(machine.word(0x0202));
    expect(machine.word(0x0204)).toBe(0x1357);
    expect(machine.word(0x0206)).toBe(0x2468);
  });

  it('プログラムが小さなスタック（数段）で呼んでも、BDOS は OS のスタックで動く', async () => {
    // スタックを、プログラムのすぐ後ろの 8 バイトにする（BDOS が呼んだ側のスタックを使うと、プログラムを壊す）。
    const program = await assembleCom(`
        LD   SP,STACK
        LD   DE,TEXT
        LD   C,9
        CALL BDOS
        LD   DE,TEXT
        LD   C,9
        CALL BDOS
        JP   0
TEXT:   DB   "tiny $"
        DS   8
STACK:
`);
    const machine = booted();
    expect(machine.exec(program)).toBe('tiny tiny \r\nA>');
  });
});

describe('BIOS の入口（0x0001 の値から、じかに呼ぶ）', () => {
  it('コンソールの状態・入力・出力', async () => {
    // HL = ウォームブートの入口（BIOS の並びの 2 番目）。+3 が状態、+6 が入力、+9 が出力。
    const program = await assembleCom(`
        LD   HL,(0x0001)
        LD   DE,3
        ADD  HL,DE
        LD   (CONST+1),HL
        ADD  HL,DE
        LD   (CONIN+1),HL
        ADD  HL,DE
        LD   (CONOUT+1),HL
        CALL CONST
        LD   (0x0200),A
        CALL CONIN
        LD   (0x0201),A
        LD   C,A
        CALL CONOUT
        LD   C,'#'
        CALL CONOUT
        RET
CONST:  JP   0
CONIN:  JP   0
CONOUT: JP   0
`);
    const machine = booted();
    machine.exec(program);
    expect(machine.type('k')).toBe('k#\r\nA>');
    expect(machine.peek(0x0200, 2)).toEqual([0x00, 0x6B]);
  });
});

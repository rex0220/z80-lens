import { describe, expect, it } from 'vitest';
import {
  BREAK_ECHO,
  DEFAULT_TERMINAL_SETTINGS,
  ENTER_KEY_MODES,
  NEWLINE_MODES,
  TERMINAL_COLUMNS,
  TERMINAL_DEFAULT_VISIBLE_LINES,
  TERMINAL_LINE_HEIGHT,
  TERMINAL_MAX_LINES,
  TERMINAL_OVERSCAN_LINES,
  TERMINAL_PLACEHOLDER,
  TERMINAL_TAB_STOP,
  TerminalBuffer,
  echoOfAccepted,
  encodeInput,
  visibleLineWindow,
} from '../../../src/ui/model/terminal';
import type { NewlineMode } from '../../../src/ui/model/terminal';

/** 文字列を ASCII のバイト列にする。 */
function bytesOf(text: string): number[] {
  return Array.from(text, (character) => character.charCodeAt(0));
}

/** 文字列を書いた後の画面（既定の「LF で次の行、CR で行頭」）。 */
function screenAfter(text: string, newline: NewlineMode = 'lf', buffer = new TerminalBuffer()) {
  buffer.write(bytesOf(text), newline);
  return buffer.screen;
}

describe('定数と既定の設定', () => {
  it('80 桁、1000 行、TAB は 8 桁ごと', () => {
    expect(TERMINAL_COLUMNS).toBe(80);
    expect(TERMINAL_MAX_LINES).toBe(1000);
    expect(TERMINAL_TAB_STOP).toBe(8);
    expect(TERMINAL_PLACEHOLDER).toBe('·');
  });

  it('既定: Enter は CR、受信は「LF で次の行、CR で行頭」、ローカルエコーは OFF', () => {
    expect(DEFAULT_TERMINAL_SETTINGS).toEqual({ enterKey: 'cr', newline: 'lf', localEcho: false });
    expect(Object.isFrozen(DEFAULT_TERMINAL_SETTINGS)).toBe(true);
  });

  it('選べる設定', () => {
    expect(ENTER_KEY_MODES).toEqual(['cr', 'lf', 'crlf']);
    expect(NEWLINE_MODES).toEqual(['lf', 'cr']);
  });

  it('Break のエコーは ^C', () => {
    expect(String.fromCharCode(...BREAK_ECHO)).toBe('^C');
    expect(Object.isFrozen(BREAK_ECHO)).toBe(true);
  });
});

describe('TerminalBuffer', () => {
  it('最初は、空の 1 行と、行頭のカーソル', () => {
    expect(new TerminalBuffer().screen).toEqual({ lines: [''], firstLineNumber: 0, cursorColumn: 0 });
  });

  it('文字を書くと、カーソルが進む', () => {
    expect(screenAfter('Hi')).toEqual({ lines: ['Hi'], firstLineNumber: 0, cursorColumn: 2 });
  });

  it('表示できる文字は 0x20〜0x7E。ほかの制御文字と 0x80 以上は · にする', () => {
    const buffer = new TerminalBuffer();
    buffer.write([0x20, 0x41, 0x7E, 0x00, 0x1F, 0x7F, 0x80, 0xFF, 0x1B, 0x07], 'lf');
    expect(buffer.screen.lines).toEqual([' A~·······']);
    expect(buffer.screen.cursorColumn).toBe(10);
  });

  it('バイトは 8bit に丸める', () => {
    const buffer = new TerminalBuffer();
    buffer.write([0x141, 0x10A], 'lf');
    expect(buffer.screen.lines).toEqual(['A', '']);
  });

  it('空のバイト列では何も変わらない', () => {
    const buffer = new TerminalBuffer();
    const before = buffer.screen;
    buffer.write([], 'lf');
    expect(buffer.screen).toBe(before);
  });

  describe('受信の改行: LF で次の行、CR で行頭（lf）', () => {
    it('CR + LF で、次の行の先頭へ', () => {
      expect(screenAfter('ab\r\ncd')).toEqual({ lines: ['ab', 'cd'], firstLineNumber: 0, cursorColumn: 2 });
    });

    it('LF だけなら、桁はそのままで次の行へ（階段のようになる）', () => {
      expect(screenAfter('ab\ncd')).toEqual({ lines: ['ab', '  cd'], firstLineNumber: 0, cursorColumn: 4 });
    });

    it('CR だけなら、同じ行の先頭へ戻り、続きは上書きになる', () => {
      expect(screenAfter('abcdef\rXY')).toEqual({ lines: ['XYcdef'], firstLineNumber: 0, cursorColumn: 2 });
    });

    it('LF + CR の順でも、次の行の先頭へ', () => {
      expect(screenAfter('ab\n\rcd').lines).toEqual(['ab', 'cd']);
    });

    it('空行', () => {
      expect(screenAfter('a\r\n\r\nb').lines).toEqual(['a', '', 'b']);
    });
  });

  describe('受信の改行: CR で改行（cr）', () => {
    it('CR だけで、次の行の先頭へ', () => {
      expect(screenAfter('ab\rcd', 'cr')).toEqual({ lines: ['ab', 'cd'], firstLineNumber: 0, cursorColumn: 2 });
    });

    it('LF は無視するので、CR + LF でも改行は 1 回', () => {
      expect(screenAfter('ab\r\ncd', 'cr').lines).toEqual(['ab', 'cd']);
      expect(screenAfter('ab\ncd', 'cr')).toEqual({ lines: ['abcd'], firstLineNumber: 0, cursorColumn: 4 });
    });

    it('LF だけが来ても、画面を作り直さない', () => {
      const buffer = new TerminalBuffer();
      const before = buffer.screen;
      buffer.write([0x0A], 'cr');
      expect(buffer.screen).toBe(before);
    });
  });

  describe('BS', () => {
    it('1 桁戻る（文字は消さない）。続けて書くと上書きになる', () => {
      expect(screenAfter('abc\b')).toEqual({ lines: ['abc'], firstLineNumber: 0, cursorColumn: 2 });
      expect(screenAfter('abc\bX').lines).toEqual(['abX']);
      expect(screenAfter('abc\b \b')).toEqual({ lines: ['ab '], firstLineNumber: 0, cursorColumn: 2 });
    });

    it('行頭より前へは戻らない（前の行へも戻らない）', () => {
      expect(screenAfter('\b\bA')).toEqual({ lines: ['A'], firstLineNumber: 0, cursorColumn: 1 });
      expect(screenAfter('ab\r\n\bX').lines).toEqual(['ab', 'X']);
    });
  });

  describe('TAB', () => {
    it.each([
      ['', 8],
      ['a', 8],
      ['1234567', 8],
      ['12345678', 16],
      ['123456789', 16],
    ])('%j の後の TAB で、次の 8 の倍数の桁へ', (text, column) => {
      expect(screenAfter(`${text}\t`).cursorColumn).toBe(column);
    });

    it('飛ばした桁は空白になる', () => {
      expect(screenAfter('a\tb').lines).toEqual(['a       b']);
    });

    it('右端の桁より先へは進まない', () => {
      const text = 'x'.repeat(73);
      expect(screenAfter(`${text}\t`).cursorColumn).toBe(79);
      expect(screenAfter(`${text}\t\t`).cursorColumn).toBe(79);
      expect(screenAfter(`${text}\t\tZ`).lines).toEqual([`${text}      Z`]);
    });
  });

  describe('右端での折り返し', () => {
    it('80 文字目までは同じ行。81 文字目で次の行の先頭へ', () => {
      const full = 'x'.repeat(80);
      expect(screenAfter(full)).toEqual({ lines: [full], firstLineNumber: 0, cursorColumn: 80 });
      expect(screenAfter(`${full}Y`)).toEqual({ lines: [full, 'Y'], firstLineNumber: 0, cursorColumn: 1 });
    });

    it('右端まで書いた直後の CR + LF では、空行を挟まない', () => {
      const full = 'x'.repeat(80);
      expect(screenAfter(`${full}\r\nY`).lines).toEqual([full, 'Y']);
    });

    it('右端まで書いた直後の LF では、次の行の右端の桁に書く', () => {
      const full = 'x'.repeat(80);
      const screen = screenAfter(`${full}\nY`);
      expect(screen.lines).toEqual([full, `${' '.repeat(79)}Y`]);
      expect(screen.cursorColumn).toBe(80);
    });

    it('右端まで書いた直後の BS で、最後の文字の上へ戻る', () => {
      const full = 'x'.repeat(80);
      expect(screenAfter(`${full}\bY`)).toEqual({
        lines: [`${'x'.repeat(79)}Y`],
        firstLineNumber: 0,
        cursorColumn: 80,
      });
    });

    it('桁数は構築時に変えられる', () => {
      const buffer = new TerminalBuffer(10, 4);
      buffer.write(bytesOf('abcdefghi'), 'lf');
      expect(buffer.screen.lines).toEqual(['abcd', 'efgh', 'i']);
    });
  });

  describe('行数の上限', () => {
    it('上限を越えたら古い行から捨て、通し番号を進める', () => {
      const buffer = new TerminalBuffer(3);
      buffer.write(bytesOf('1\r\n2\r\n3'), 'lf');
      expect(buffer.screen).toEqual({ lines: ['1', '2', '3'], firstLineNumber: 0, cursorColumn: 1 });
      buffer.write(bytesOf('\r\n4'), 'lf');
      expect(buffer.screen).toEqual({ lines: ['2', '3', '4'], firstLineNumber: 1, cursorColumn: 1 });
      buffer.write(bytesOf('\r\n5\r\n6'), 'lf');
      expect(buffer.screen).toEqual({ lines: ['4', '5', '6'], firstLineNumber: 3, cursorColumn: 1 });
    });

    it('既定では 1000 行まで', () => {
      const buffer = new TerminalBuffer();
      buffer.write(bytesOf('x\r\n'.repeat(999)), 'lf');
      expect(buffer.screen.lines).toHaveLength(1000);
      expect(buffer.screen.firstLineNumber).toBe(0);
      buffer.write(bytesOf('y\r\n'), 'lf');
      expect(buffer.screen.lines).toHaveLength(1000);
      expect(buffer.screen.firstLineNumber).toBe(1);
      expect(buffer.screen.lines.at(-2)).toBe('y');
    });

    it('1 行だけの画面でも動く', () => {
      const buffer = new TerminalBuffer(1);
      buffer.write(bytesOf('ab\r\ncd'), 'lf');
      expect(buffer.screen).toEqual({ lines: ['cd'], firstLineNumber: 1, cursorColumn: 2 });
    });

    it.each([0, -1, 1.5, Number.NaN])('行数 %d は受け付けない', (maxLines) => {
      expect(() => new TerminalBuffer(maxLines)).toThrow(RangeError);
      expect(() => new TerminalBuffer(maxLines)).toThrow(`Terminal line count must be a positive integer: ${maxLines}`);
    });

    it.each([0, -1, 1.5, Number.NaN])('桁数 %d は受け付けない', (columns) => {
      expect(() => new TerminalBuffer(10, columns)).toThrow(RangeError);
      expect(() => new TerminalBuffer(10, columns)).toThrow(
        `Terminal column count must be a positive integer: ${columns}`,
      );
    });
  });

  describe('clear', () => {
    it('空の 1 行に戻る。通し番号は続きから数える', () => {
      const buffer = new TerminalBuffer();
      buffer.write(bytesOf('a\r\nb\r\nc'), 'lf');
      buffer.clear();
      expect(buffer.screen).toEqual({ lines: [''], firstLineNumber: 3, cursorColumn: 0 });
      buffer.write(bytesOf('d'), 'lf');
      expect(buffer.screen).toEqual({ lines: ['d'], firstLineNumber: 3, cursorColumn: 1 });
    });

    it('捨てた行があっても、通し番号は重ならない', () => {
      const buffer = new TerminalBuffer(2);
      buffer.write(bytesOf('1\r\n2\r\n3'), 'lf');
      expect(buffer.screen.firstLineNumber).toBe(1);
      buffer.clear();
      expect(buffer.screen.firstLineNumber).toBe(3);
    });
  });

  describe('screen', () => {
    it('内容が変わるまでは、同じオブジェクトを返す', () => {
      const buffer = new TerminalBuffer();
      buffer.write(bytesOf('a'), 'lf');
      const first = buffer.screen;
      expect(buffer.screen).toBe(first);
      buffer.write(bytesOf('b'), 'lf');
      expect(buffer.screen).not.toBe(first);
    });

    it('カーソルが動いただけでも、新しいオブジェクトになる', () => {
      const buffer = new TerminalBuffer();
      buffer.write(bytesOf('ab'), 'lf');
      const first = buffer.screen;
      buffer.write([0x08], 'lf');
      expect(buffer.screen).not.toBe(first);
      expect(buffer.screen.cursorColumn).toBe(1);
    });

    it('clear の後は、新しいオブジェクトになる', () => {
      const buffer = new TerminalBuffer();
      buffer.write(bytesOf('a'), 'lf');
      const first = buffer.screen;
      buffer.clear();
      expect(buffer.screen).not.toBe(first);
    });

    it('すでに空なら、clear しても同じオブジェクトのまま（通し番号も進まない）', () => {
      const buffer = new TerminalBuffer();
      const first = buffer.screen;
      buffer.clear();
      expect(buffer.screen).toBe(first);
      expect(buffer.screen.firstLineNumber).toBe(0);
    });

    it('空に見えても、行が 2 つあるか、カーソルが動いていれば clear で消える', () => {
      const lines = new TerminalBuffer();
      lines.write(bytesOf('\r\n'), 'lf');
      lines.clear();
      expect(lines.screen).toEqual({ lines: [''], firstLineNumber: 2, cursorColumn: 0 });

      const moved = new TerminalBuffer();
      moved.write(bytesOf('\t'), 'lf');
      moved.clear();
      expect(moved.screen).toEqual({ lines: [''], firstLineNumber: 1, cursorColumn: 0 });

      const blank = new TerminalBuffer();
      blank.write(bytesOf(' \r'), 'lf');
      blank.clear();
      expect(blank.screen).toEqual({ lines: [''], firstLineNumber: 1, cursorColumn: 0 });
    });

    it('取り出した画面は、後から書いても変わらない', () => {
      const buffer = new TerminalBuffer();
      buffer.write(bytesOf('a\r\nb'), 'lf');
      const first = buffer.screen;
      buffer.write(bytesOf('c\r\nd'), 'lf');
      expect(first).toEqual({ lines: ['a', 'b'], firstLineNumber: 0, cursorColumn: 1 });
      expect(Object.isFrozen(first)).toBe(true);
      expect(Object.isFrozen(first.lines)).toBe(true);
    });
  });
});

describe('visibleLineWindow', () => {
  const H = TERMINAL_LINE_HEIGHT;
  /** 枠の高さ: ちょうど 14 行ぶん。 */
  const FOURTEEN = 14 * H;

  it('定数', () => {
    expect(TERMINAL_LINE_HEIGHT).toBe(20);
    expect(TERMINAL_DEFAULT_VISIBLE_LINES).toBe(16);
    expect(TERMINAL_OVERSCAN_LINES).toBe(8);
  });

  it('行が無い（行数が 0 以下の）ときは、何も描かない', () => {
    for (const stick of [true, false]) {
      expect(visibleLineWindow(0, 0, FOURTEEN, stick)).toEqual({ first: 0, count: 0 });
      expect(visibleLineWindow(-5, 0, FOURTEEN, stick)).toEqual({ first: 0, count: 0 });
      expect(visibleLineWindow(-5, 100 * H, FOURTEEN, stick)).toEqual({ first: 0, count: 0 });
    }
  });

  it('行が少なければ、全部を描く', () => {
    expect(visibleLineWindow(1, 0, FOURTEEN, true)).toEqual({ first: 0, count: 1 });
    expect(visibleLineWindow(5, 0, FOURTEEN, true)).toEqual({ first: 0, count: 5 });
    expect(visibleLineWindow(5, 0, FOURTEEN, false)).toEqual({ first: 0, count: 5 });
  });

  describe('いちばん下を追いかけているとき', () => {
    it('スクロール位置によらず、最後の行までを描く（見えている 15 行と、前の余分 8 行）', () => {
      expect(visibleLineWindow(1000, 0, FOURTEEN, true)).toEqual({ first: 977, count: 23 });
      expect(visibleLineWindow(1000, 5000, FOURTEEN, true)).toEqual({ first: 977, count: 23 });
    });

    it('行数がちょうど見えている数のとき', () => {
      expect(visibleLineWindow(15, 0, FOURTEEN, true)).toEqual({ first: 0, count: 15 });
      expect(visibleLineWindow(16, 0, FOURTEEN, true)).toEqual({ first: 0, count: 16 });
      expect(visibleLineWindow(24, 0, FOURTEEN, true)).toEqual({ first: 1, count: 23 });
    });
  });

  describe('途中を見ているとき', () => {
    it('スクロール位置の行から、前後に余分を付ける', () => {
      expect(visibleLineWindow(1000, 100 * H, FOURTEEN, false)).toEqual({ first: 92, count: 31 });
    });

    it('行の途中までスクロールしていても、その行から始める', () => {
      expect(visibleLineWindow(1000, 100 * H - 1, FOURTEEN, false).first).toBe(91);
      expect(visibleLineWindow(1000, 100 * H + 19, FOURTEEN, false).first).toBe(92);
      expect(visibleLineWindow(1000, 101 * H, FOURTEEN, false).first).toBe(93);
    });

    it('先頭と末尾では、範囲の中に収める', () => {
      expect(visibleLineWindow(1000, 0, FOURTEEN, false)).toEqual({ first: 0, count: 23 });
      expect(visibleLineWindow(1000, 8 * H, FOURTEEN, false)).toEqual({ first: 0, count: 31 });
      expect(visibleLineWindow(1000, 9 * H, FOURTEEN, false)).toEqual({ first: 1, count: 31 });
      expect(visibleLineWindow(1000, 990 * H, FOURTEEN, false)).toEqual({ first: 982, count: 18 });
      expect(visibleLineWindow(1000, 10_000_000, FOURTEEN, false)).toEqual({ first: 991, count: 9 });
    });

    it('範囲の外のスクロール位置は、先頭として扱う', () => {
      expect(visibleLineWindow(1000, -500, FOURTEEN, false)).toEqual({ first: 0, count: 23 });
      expect(visibleLineWindow(1000, Number.NaN, FOURTEEN, false)).toEqual({ first: 0, count: 23 });
      expect(visibleLineWindow(1000, Number.POSITIVE_INFINITY, FOURTEEN, false)).toEqual({ first: 0, count: 23 });
    });
  });

  it('高さから見えている行数を決める（端数の行と、スクロール途中の 1 行を足す）', () => {
    expect(visibleLineWindow(1000, 0, FOURTEEN + 1, false)).toEqual({ first: 0, count: 24 });
    expect(visibleLineWindow(1000, 0, 1, false)).toEqual({ first: 0, count: 10 });
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    '高さが測れない（%d）ときは、16 行が見えているとみなす',
    (height) => {
      expect(visibleLineWindow(1000, 0, height, false)).toEqual({ first: 0, count: 24 });
      expect(visibleLineWindow(1000, 0, height, true)).toEqual({ first: 976, count: 24 });
    },
  );

  it('行が無くても壊れない', () => {
    expect(visibleLineWindow(0, 0, FOURTEEN, true)).toEqual({ first: 0, count: 0 });
    expect(visibleLineWindow(0, 100, FOURTEEN, false)).toEqual({ first: 0, count: 0 });
  });
});

/** 1 バイトを送り、1 バイトをエコーする文字。 */
const ONE = { byteCount: 1, echoCount: 1 };

describe('encodeInput', () => {
  it('ASCII の文字を、そのままバイトにする', () => {
    expect(encodeInput('Az 09~', 'cr')).toEqual({
      bytes: bytesOf('Az 09~'),
      echo: bytesOf('Az 09~'),
      characters: Array.from({ length: 6 }, () => ONE),
      skipped: 0,
    });
  });

  it('空の文字列', () => {
    expect(encodeInput('', 'cr')).toEqual({ bytes: [], echo: [], characters: [], skipped: 0 });
  });

  it.each([
    ['cr', [0x0D]],
    ['lf', [0x0A]],
    ['crlf', [0x0D, 0x0A]],
  ] as const)('Enter の設定 %s: 改行を %j として送る', (enterKey, expected) => {
    expect(encodeInput('\n', enterKey).bytes).toEqual(expected);
    expect(encodeInput('a\nb', enterKey).bytes).toEqual([0x61, ...expected, 0x62]);
  });

  it.each(['\n', '\r', '\r\n'])('貼り付けた改行 %j は、どの書き方でも 1 回の Enter', (lineBreak) => {
    expect(encodeInput(`10 PRINT${lineBreak}20 END${lineBreak}`, 'cr').bytes).toEqual(
      bytesOf('10 PRINT\r20 END\r'),
    );
    expect(encodeInput(`a${lineBreak}b`, 'crlf').bytes).toEqual(bytesOf('a\r\nb'));
  });

  it('続いた改行は、その数だけ Enter', () => {
    expect(encodeInput('\n\n', 'cr').bytes).toEqual([0x0D, 0x0D]);
    expect(encodeInput('\r\r', 'cr').bytes).toEqual([0x0D, 0x0D]);
    expect(encodeInput('\r\n\r\n', 'cr').bytes).toEqual([0x0D, 0x0D]);
    expect(encodeInput('\n\r', 'cr').bytes).toEqual([0x0D, 0x0D]);
    expect(encodeInput('\r\n\n', 'cr').bytes).toEqual([0x0D, 0x0D]);
  });

  it('エコーは、Enter の設定によらず CR + LF', () => {
    for (const enterKey of ENTER_KEY_MODES) {
      expect(encodeInput('a\nb', enterKey).echo).toEqual([0x61, 0x0D, 0x0A, 0x62]);
      expect(encodeInput('a\r\nb', enterKey).echo).toEqual([0x61, 0x0D, 0x0A, 0x62]);
    }
  });

  it('制御文字（BS、TAB、ESC、0x7F）は、そのまま送る', () => {
    expect(encodeInput('\b\t\u001B\u007F\u0000', 'cr')).toEqual({
      bytes: [0x08, 0x09, 0x1B, 0x7F, 0x00],
      echo: [0x08, 0x09, 0x1B, 0x7F, 0x00],
      characters: [ONE, ONE, ONE, ONE, ONE],
      skipped: 0,
    });
  });

  it('ASCII でない文字は送らず、数を数える', () => {
    expect(encodeInput('aあbい', 'cr')).toEqual({
      bytes: [0x61, 0x62],
      echo: [0x61, 0x62],
      characters: [ONE, ONE],
      skipped: 2,
    });
    expect(encodeInput('\u0080', 'cr')).toEqual({ bytes: [], echo: [], characters: [], skipped: 1 });
    expect(encodeInput('é', 'cr').skipped).toBe(1);
  });

  it('絵文字（サロゲートペア）は 1 文字として数える', () => {
    expect(encodeInput('a😀b', 'cr')).toEqual({
      bytes: [0x61, 0x62],
      echo: [0x61, 0x62],
      characters: [ONE, ONE],
      skipped: 1,
    });
  });

  it('ASCII でない文字を挟んだ CR と LF は、別々の改行', () => {
    expect(encodeInput('\rあ\n', 'cr')).toEqual({
      bytes: [0x0D, 0x0D],
      echo: [0x0D, 0x0A, 0x0D, 0x0A],
      characters: [
        { byteCount: 1, echoCount: 2 },
        { byteCount: 1, echoCount: 2 },
      ],
      skipped: 1,
    });
  });

  it.each([
    ['cr', 1],
    ['lf', 1],
    ['crlf', 2],
  ] as const)('文字ごとの区切り: Enter の設定 %s では、改行は %i バイトを送り、2 バイトをエコーする', (enterKey, byteCount) => {
    const enter = { byteCount, echoCount: 2 };
    expect(encodeInput('a\r\nb\n', enterKey).characters).toEqual([ONE, enter, ONE, enter]);
  });

  it('文字ごとの区切りを足すと、送るバイト数とエコーのバイト数になる', () => {
    for (const enterKey of ENTER_KEY_MODES) {
      const { bytes, echo, characters } = encodeInput('10 PRINT\r\nあ20 END\n\n', enterKey);
      expect(characters.reduce((sum, { byteCount }) => sum + byteCount, 0)).toBe(bytes.length);
      expect(characters.reduce((sum, { echoCount }) => sum + echoCount, 0)).toBe(echo.length);
    }
  });

  it('エコーを画面に書くと、どちらの受信の設定でも、打ったとおりの行になる', () => {
    for (const newline of NEWLINE_MODES) {
      const buffer = new TerminalBuffer();
      buffer.write(encodeInput('ab\ncd', 'lf').echo, newline);
      expect(buffer.screen.lines, newline).toEqual(['ab', 'cd']);
    }
  });
});

describe('echoOfAccepted', () => {
  it('すべて受け取られたら、エコーの全体', () => {
    const input = encodeInput('ab\ncd', 'cr');
    expect(echoOfAccepted(input, input.bytes.length)).toEqual(input.echo);
  });

  it('1 バイトも受け取られなければ、何も書かない', () => {
    expect(echoOfAccepted(encodeInput('ab\n', 'cr'), 0)).toEqual([]);
    expect(echoOfAccepted(encodeInput('\n', 'crlf'), 0)).toEqual([]);
    expect(echoOfAccepted(encodeInput('', 'cr'), 0)).toEqual([]);
  });

  it('受け取られた文字までを書く', () => {
    const input = encodeInput('abc', 'cr');
    expect(echoOfAccepted(input, 1)).toEqual(bytesOf('a'));
    expect(echoOfAccepted(input, 2)).toEqual(bytesOf('ab'));
    expect(echoOfAccepted(input, 3)).toEqual(bytesOf('abc'));
  });

  it('改行は、送るのが 1 バイトでも、エコーは CR + LF の 2 バイト', () => {
    const input = encodeInput('a\nb', 'cr'); // 送るのは a CR b
    expect(echoOfAccepted(input, 1)).toEqual([0x61]);
    expect(echoOfAccepted(input, 2)).toEqual([0x61, 0x0D, 0x0A]);
    expect(echoOfAccepted(input, 3)).toEqual([0x61, 0x0D, 0x0A, 0x62]);
  });

  it('CR+LF を送る設定で CR だけが受け取られたら、改行として書く（次の文字は書かない）', () => {
    const input = encodeInput('a\nb', 'crlf'); // 送るのは a CR LF b
    expect(echoOfAccepted(input, 1)).toEqual([0x61]);
    expect(echoOfAccepted(input, 2)).toEqual([0x61, 0x0D, 0x0A]);
    expect(echoOfAccepted(input, 3)).toEqual([0x61, 0x0D, 0x0A]);
    expect(echoOfAccepted(input, 4)).toEqual([0x61, 0x0D, 0x0A, 0x62]);
  });

  it('送らなかった文字（ASCII でない文字）は、数に入れない', () => {
    const input = encodeInput('aあbいc', 'cr'); // 送るのは a b c
    expect(echoOfAccepted(input, 2)).toEqual(bytesOf('ab'));
  });

  it('受け取られた数が送った数より多くても、エコーの全体まで', () => {
    const input = encodeInput('ab', 'cr');
    expect(echoOfAccepted(input, 99)).toEqual(bytesOf('ab'));
  });

  it('元のエコーは変えない', () => {
    const input = encodeInput('abc', 'cr');
    echoOfAccepted(input, 1);
    expect(input.echo).toEqual(bytesOf('abc'));
  });
});

// UART につなぐターミナル: 画面バッファ、受信した制御文字の解釈、キー入力のバイト列への変換。
//
// UART（core）は 8bit の値をそのまま運ぶだけなので、改行の扱いとローカルエコーはここで受け持つ。
// React にも DOM にも依存しない。

/** 1 行の桁数。ここまで書いたら、次の文字は次の行の先頭に書く。 */
export const TERMINAL_COLUMNS = 80;

/** 保持する行数。越えたら古い行から捨てる。 */
export const TERMINAL_MAX_LINES = 1000;

/** TAB で進む先の間隔（8 桁ごと）。 */
export const TERMINAL_TAB_STOP = 8;

/** 表示できないバイト（制御文字と 0x80 以上）のかわりに出す文字。 */
export const TERMINAL_PLACEHOLDER = '·';

/**
 * Enter キーが送るもの。
 *
 * - `'cr'`: CR（0x0D）
 * - `'lf'`: LF（0x0A）
 * - `'crlf'`: CR と LF
 */
export type EnterKeyMode = 'cr' | 'lf' | 'crlf';

/**
 * 受信した CR と LF の扱い。
 *
 * - `'lf'`: LF で次の行へ進み（桁はそのまま）、CR で行頭へ戻る（ふつうの端末の動き）
 * - `'cr'`: CR だけで改行する（次の行の先頭へ）。LF は無視する
 */
export type NewlineMode = 'lf' | 'cr';

export interface TerminalSettings {
  readonly enterKey: EnterKeyMode;
  readonly newline: NewlineMode;
  /** 打った文字を、送ると同時に自分の画面にも出す。 */
  readonly localEcho: boolean;
}

export const DEFAULT_TERMINAL_SETTINGS: TerminalSettings = Object.freeze({
  enterKey: 'cr',
  newline: 'lf',
  localEcho: false,
});

export const ENTER_KEY_MODES: readonly EnterKeyMode[] = ['cr', 'lf', 'crlf'];
export const NEWLINE_MODES: readonly NewlineMode[] = ['lf', 'cr'];

const BS = 0x08;
const TAB = 0x09;
const LF = 0x0A;
const CR = 0x0D;

const ENTER_BYTES: Readonly<Record<EnterKeyMode, readonly number[]>> = {
  cr: [CR],
  lf: [LF],
  crlf: [CR, LF],
};

/** ある時点の画面。作った後は変わらない。 */
export interface TerminalScreen {
  /** 上から順の行。最後の行にカーソルがある。行末の空白は入っていないことがある。 */
  readonly lines: readonly string[];
  /** `lines[0]` の通し番号（0 始まり）。古い行を捨てるたびに増える。 */
  readonly firstLineNumber: number;
  /** カーソルの桁（0 始まり）。右端まで書いた直後は `TERMINAL_COLUMNS` になる。 */
  readonly cursorColumn: number;
}

/**
 * ターミナルの画面バッファ。
 *
 * カーソルはいつも最後の行にある（上へ戻る操作は無い）。解釈する制御文字は CR・LF・BS・TAB で、
 * ほかの制御文字と 0x80 以上のバイトは `·` として表示する。
 */
export class TerminalBuffer {
  private lines: string[] = [''];
  private firstLineNumber = 0;
  private column = 0;
  private cached: TerminalScreen | undefined;

  private readonly maxLines: number;
  private readonly columns: number;

  /**
   * @throws `maxLines` か `columns` が 1 以上の整数でない場合。
   */
  constructor(maxLines: number = TERMINAL_MAX_LINES, columns: number = TERMINAL_COLUMNS) {
    if (!Number.isInteger(maxLines) || maxLines < 1) {
      throw new RangeError(`Terminal line count must be a positive integer: ${maxLines}`);
    }
    if (!Number.isInteger(columns) || columns < 1) {
      throw new RangeError(`Terminal column count must be a positive integer: ${columns}`);
    }
    this.maxLines = maxLines;
    this.columns = columns;
  }

  /** 今の画面。内容が変わるまでは、何度呼んでも同じオブジェクトを返す。 */
  get screen(): TerminalScreen {
    this.cached ??= Object.freeze({
      lines: Object.freeze(this.lines.slice()),
      firstLineNumber: this.firstLineNumber,
      cursorColumn: this.column,
    });
    return this.cached;
  }

  /**
   * 受信したバイト列を画面に書く。
   *
   * @param newline CR と LF の扱い。
   */
  write(bytes: ArrayLike<number>, newline: NewlineMode): void {
    for (let index = 0; index < bytes.length; index++) {
      this.writeByte((bytes[index] ?? 0) & 0xFF, newline);
    }
  }

  /**
   * 画面を空にする。行の通し番号は続きから数える（消す前の行と区別できるように）。
   * すでに空なら、何もしない。
   */
  clear(): void {
    if (this.lines.length === 1 && this.lines[0] === '' && this.column === 0) {
      return;
    }
    this.firstLineNumber += this.lines.length;
    this.lines = [''];
    this.column = 0;
    this.cached = undefined;
  }

  private writeByte(byte: number, newline: NewlineMode): void {
    switch (byte) {
      case CR:
        if (newline === 'cr') {
          this.addLine();
        }
        this.column = 0;
        break;
      case LF:
        if (newline === 'cr') {
          return;
        }
        this.addLine();
        // 右端まで書いた直後（次の文字で折り返す状態）なら、右端の桁にとどめる。
        this.column = Math.min(this.column, this.columns - 1);
        break;
      case BS:
        this.column = Math.max(this.column - 1, 0);
        break;
      case TAB:
        this.column = Math.min(
          (Math.floor(this.column / TERMINAL_TAB_STOP) + 1) * TERMINAL_TAB_STOP,
          this.columns - 1,
        );
        break;
      default:
        this.put(byte >= 0x20 && byte <= 0x7E ? String.fromCharCode(byte) : TERMINAL_PLACEHOLDER);
    }
    this.cached = undefined;
  }

  /** カーソルの位置に 1 文字を書いて、カーソルを 1 桁進める。 */
  private put(character: string): void {
    if (this.column >= this.columns) {
      this.addLine();
      this.column = 0;
    }
    const row = this.lines.length - 1;
    const line = (this.lines[row] ?? '').padEnd(this.column, ' ');
    this.lines[row] = line.slice(0, this.column) + character + line.slice(this.column + 1);
    this.column += 1;
  }

  /** 最後に空の行を足す。行数が上限を越えたら、いちばん古い行を捨てる。 */
  private addLine(): void {
    this.lines.push('');
    if (this.lines.length > this.maxLines) {
      this.lines.shift();
      this.firstLineNumber += 1;
    }
  }
}

/** 画面の 1 行の高さ（ピクセル）。スクロール位置と行の対応に使うので、画面の行の高さと一致させる。 */
export const TERMINAL_LINE_HEIGHT = 20;

/** 枠の高さが測れないとき（表示前、テスト環境）に、見えているとみなす行数。 */
export const TERMINAL_DEFAULT_VISIBLE_LINES = 16;

/** 見えている範囲の前後に、余分に描いておく行数。 */
export const TERMINAL_OVERSCAN_LINES = 8;

/** 描く行の範囲。 */
export interface TerminalLineWindow {
  /** 最初の行（`lines` の添字）。 */
  readonly first: number;
  /** 行数。 */
  readonly count: number;
}

/**
 * 画面の行のうち、描く範囲を決める（見えている行と、その前後の余分）。
 * 出力が速いと 1 フレームで全部の行が入れ替わるので、見えていない行は描かない。
 *
 * @param lineCount 行の総数。
 * @param scrollTop 枠のスクロール位置（ピクセル）。
 * @param viewportHeight 枠の高さ（ピクセル）。測れなければ 0。
 * @param stickToBottom いちばん下を追いかけているか。真なら、スクロール位置によらず最後の行までを描く
 *   （行が増えた直後は、枠のスクロール位置がまだ追いついていないため）。
 */
export function visibleLineWindow(
  lineCount: number,
  scrollTop: number,
  viewportHeight: number,
  stickToBottom: boolean,
): TerminalLineWindow {
  const visible =
    Number.isFinite(viewportHeight) && viewportHeight > 0
      ? Math.ceil(viewportHeight / TERMINAL_LINE_HEIGHT) + 1
      : TERMINAL_DEFAULT_VISIBLE_LINES;
  const top = Number.isFinite(scrollTop) ? Math.max(scrollTop, 0) : 0;
  const firstVisible = stickToBottom
    ? Math.max(lineCount - visible, 0)
    : Math.min(Math.floor(top / TERMINAL_LINE_HEIGHT), Math.max(lineCount - 1, 0));
  const first = Math.max(firstVisible - TERMINAL_OVERSCAN_LINES, 0);
  const end = Math.min(firstVisible + visible + TERMINAL_OVERSCAN_LINES, lineCount);
  return { first, count: Math.max(end - first, 0) };
}

/** 入力の 1 文字ぶんの、送るバイト数とエコーのバイト数。 */
export interface EncodedCharacter {
  /** `bytes` のうち、この文字のバイト数（改行で `CR+LF` を送る設定なら 2、それ以外は 1）。 */
  readonly byteCount: number;
  /** `echo` のうち、この文字のバイト数（改行は 2、それ以外は 1）。 */
  readonly echoCount: number;
}

/** キー入力・貼り付けを、送るバイト列にしたもの。 */
export interface EncodedInput {
  /** UART へ送るバイト列。 */
  readonly bytes: readonly number[];
  /** ローカルエコーで画面に書くバイト列（改行は、設定によらず CR + LF にしてある）。 */
  readonly echo: readonly number[];
  /** 送る文字ごとの、`bytes` と `echo` の区切り（送らなかった文字は含まない）。 */
  readonly characters: readonly EncodedCharacter[];
  /** ASCII（0x00〜0x7F）でないので送らなかった文字の数。 */
  readonly skipped: number;
}

/**
 * 入力された文字列（キー入力、貼り付け）を、UART へ送るバイト列にする。
 *
 * 改行（CR + LF、LF、CR のどれでも 1 つの改行として扱う）は、`enterKey` の設定に従って送る。
 * ASCII でない文字は送らず、数だけを返す。
 */
export function encodeInput(text: string, enterKey: EnterKeyMode): EncodedInput {
  const bytes: number[] = [];
  const echo: number[] = [];
  const characters: EncodedCharacter[] = [];
  let skipped = 0;
  // for...of は文字（コードポイント）単位で進むので、絵文字なども 1 文字として数える。
  let previous = '';
  for (const character of text) {
    const wasCr = previous === '\r';
    previous = character;
    if (character === '\n' && wasCr) {
      // CR + LF の LF: 直前の CR で改行として送ってある。
      continue;
    }
    if (character === '\r' || character === '\n') {
      const enterBytes = ENTER_BYTES[enterKey];
      bytes.push(...enterBytes);
      echo.push(CR, LF);
      characters.push({ byteCount: enterBytes.length, echoCount: 2 });
      continue;
    }
    const code = character.codePointAt(0) ?? 0;
    if (code > 0x7F) {
      skipped += 1;
      continue;
    }
    bytes.push(code);
    echo.push(code);
    characters.push({ byteCount: 1, echoCount: 1 });
  }
  return { bytes, echo, characters, skipped };
}

/**
 * `input.bytes` の先頭 `accepted` バイトだけが受け取られたときに、画面に書くエコー。
 *
 * 受け取られなかった文字（受信バッファがいっぱいで捨てられた分）は、画面にも書かない。
 * 改行で `CR+LF` を送る設定で `CR` だけが受け取られた場合は、改行として書く（CPU には `CR` が届く）。
 */
export function echoOfAccepted(input: EncodedInput, accepted: number): readonly number[] {
  let byteCount = 0;
  let echoCount = 0;
  for (const character of input.characters) {
    // この文字の最初のバイトが、受け取られた範囲に入っていない。
    if (byteCount >= accepted) {
      break;
    }
    byteCount += character.byteCount;
    echoCount += character.echoCount;
  }
  return input.echo.slice(0, echoCount);
}

/** ローカルエコーで、Ctrl+C（Break）を押したことを示す文字列（`^C`）のバイト列。 */
export const BREAK_ECHO: readonly number[] = Object.freeze([0x5E, 0x43]);

/** Ctrl+D（入力の終わり。lrexos モードだけ。docs/architecture.md S4b-4 (h)）で UART へ送るバイト（EOT）。 */
export const END_OF_FILE = 0x04;

/** ローカルエコーで、Ctrl+D を押したことを示す文字列（`^D`）のバイト列。 */
export const END_OF_FILE_ECHO: readonly number[] = Object.freeze([0x5E, 0x44]);

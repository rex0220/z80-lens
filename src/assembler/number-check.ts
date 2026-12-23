// 式の中の数が、正しい書き方かを確かめる。
//
// アセンブラのライブラリは、数を読めない文字の手前で読むのをやめ、誤りにせずに別の値にする
// （`0b1010` → 0、`12B` → 1、`%1012` → 5、`1.5` → 1）。ここは式を計算せず、値も直さない。
// 式を字句に分けて、数の書き方だけを見る。
//
// 受け取るのは、ライブラリが分けた後の被演算子 1 つ（コメントは除いてある）で、ライブラリが誤りに
// しなかったもの。字句の切れ目はライブラリに合わせてあるが、ライブラリが誤りにする並びの
// 切れ目までは、そろえていない（docs/architecture.md の AN-3）。

/**
 * 数字だけで書いた数（`0x38`・`$38`・`38H`・`%111000`・`111000B`・`70Q`・`70O`・`56`）の値。
 * 式や名前なら undefined。ライブラリが別の値に読む書き方（`0b111000` → 0、`12B` → 1、`78Q` → 7）も
 * undefined にする。
 */
export function parseNumber(text: string): number | undefined {
  const upper = text.toUpperCase();
  let match: RegExpExecArray | null;
  if ((match = /^0X([0-9A-F]+)$/.exec(upper)) !== null || (match = /^\$([0-9A-F]+)$/.exec(upper)) !== null) {
    return parseInt(match[1]!, 16);
  }
  if ((match = /^([0-9][0-9A-F]*)H$/.exec(upper)) !== null) {
    return parseInt(match[1]!, 16);
  }
  if ((match = /^%([01]+)$/.exec(upper)) !== null || (match = /^([01]+)B$/.exec(upper)) !== null) {
    return parseInt(match[1]!, 2);
  }
  if ((match = /^([0-7]+)[OQ]$/.exec(upper)) !== null) {
    return parseInt(match[1]!, 8);
  }
  return /^[0-9]+$/.test(upper) ? parseInt(upper, 10) : undefined;
}

/** 印を前と後ろの両方に付けた数（`0x1FH`・`$1FH`・`%101B`）。ライブラリは正しい値に読むので、受け付ける。 */
const DOUBLY_MARKED = /^(?:(?:0X|\$)[0-9A-F]+H|%[01]+B)$/i;

/** 小数（`1.5`・`1.`・`.5`）。ライブラリが小数のまま扱うところでだけ受け付ける。 */
const FRACTION = /^(?:[0-9]+\.[0-9]*|\.[0-9]+)$/;

/** 数の字句。ライブラリが数の続きとして読む文字を、読めるだけ読む。`$` と `%` は、それだけなら数ではない。 */
const NUMBER = /(?:0x|[0-9.$%])[0-9A-FHOQ.]*/iy;

/**
 * `?` で始まる演算子（比較の `?<`・`?>`・`?<=`・`?>=`）。`<` と `>` は、これ以外では名前の一部（`<LABEL`）。
 * ライブラリは `<` の後に `>` も見るので、`?<>` は 1 つの演算子になる（`>` は、次の名前の始まりではない）。
 */
const COMPARISON = /\?(?:<=?)?(?:>=?)?/y;

function matchAt(pattern: RegExp, text: string, position: number): string {
  pattern.lastIndex = position;
  return pattern.exec(text)?.[0] ?? '';
}

/** 名前の始まりの文字か（大文字と小文字のある文字・`_`・`<`・`>`。ライブラリの決まり）。 */
function isNameStart(character: string): boolean {
  return character.toUpperCase() !== character.toLowerCase() || character === '_' || character === '<' || character === '>';
}

function isDigit(character: string): boolean {
  return character >= '0' && character <= '9';
}

/** 文字列の終わりの次の位置。`\` の次の引用符では終わらない。閉じていなければ、式の終わり。 */
function endOfString(expression: string, start: number): number {
  const quote = expression[start]!;
  let position = start + 1;
  while (position < expression.length && (expression[position] !== quote || expression[position - 1] === '\\')) {
    position++;
  }
  return position + 1;
}

/** 式の中の数・名前・文字列。 */
interface Term {
  readonly kind: 'number' | 'name' | 'string';
  /** 書いたとおりの文字。 */
  readonly text: string;
}

/**
 * 式の中の数・名前・文字列を、書いてある順に返す。
 *
 * コメント（`/*` から）、演算子（剰余の `%` も）、単独の `$` と `*`（現在の番地）は返さない。
 */
function* termsOf(expression: string): Generator<Term> {
  let position = 0;
  // 直前が値（数・名前・文字列・閉じ括弧）か。値の後ろの `%` は剰余で、2 進数の始まりではない。
  let afterValue = false;
  while (position < expression.length) {
    const start = position;
    const character = expression[position]!;
    if (/\s/.test(character)) {
      position++;
    } else if (character === '"' || character === "'") {
      position = endOfString(expression, position);
      yield { kind: 'string', text: expression.slice(start, position) };
      afterValue = true;
    } else if (expression.startsWith('/*', position)) {
      const end = expression.indexOf('*/', position);
      position = end === -1 ? expression.length : end + 2;
    } else if (character === '?') {
      position += matchAt(COMPARISON, expression, position).length;
      afterValue = false;
    } else if (isNameStart(character)) {
      do {
        position++;
      } while (position < expression.length && (isNameStart(expression[position]!) || isDigit(expression[position]!)));
      afterValue = true;
      yield { kind: 'name', text: expression.slice(start, position) };
    } else {
      const text = character === '%' && afterValue ? '' : matchAt(NUMBER, expression, position);
      if (text === '' || text === '%') {
        // 演算子と括弧。値を書くところの `*` は、現在の番地（`$` と同じ）。
        afterValue = character === ')' || (character === '*' && !afterValue);
        position++;
        continue;
      }
      position += text.length;
      afterValue = true;
      if (text !== '$') {
        yield { kind: 'number', text };
      }
    }
  }
}

const MACRO_NUMBER = /M_\d+(?:_\d+)*S\d+/;

/** 引数を通して別のマクロに渡した %%M も、展開後の文字列で見る。 */
export function macroStrings(expression: string): string[] {
  if (!MACRO_NUMBER.test(expression)) {
    return [];
  }
  return [...termsOf(expression)].filter(({ kind, text }) => kind === 'string' && MACRO_NUMBER.test(text)).map(({ text }) => text);
}

/** 同じ式にあるラベルの番号が変わっても、文字列が同じなら通す。 */
export function changesMacroString(operand: string, other: string): boolean {
  const strings = macroStrings(other);
  return macroStrings(operand).some((text, index) => text !== strings[index]);
}

/** 値が正しく読める書き方の数か。 */
function isSupportedNumber(text: string): boolean {
  return parseNumber(text) !== undefined || DOUBLY_MARKED.test(text);
}

/**
 * 式の中の、受け付けない書き方の数のうち、最初のもの（書いたとおりの文字）。無ければ undefined。
 *
 * 名前（`L0b1`・`A12B`・`_12B`）の中の数字は、数ではない。
 * 桁が 0 だけの `0b`・`0o`・`0q` は、2 進・8 進の 0（`1B` と同じ書き方）として受け付ける。
 *
 * @param allowFraction 小数を受け付けるか（ライブラリが小数のまま扱うところ）。
 */
export function findUnsupportedNumber(expression: string, allowFraction = false): string | undefined {
  for (const { kind, text } of termsOf(expression)) {
    if (kind === 'number' && !isSupportedNumber(text) && !(allowFraction && FRACTION.test(text))) {
      return text;
    }
  }
  return undefined;
}

/**
 * 式の中の、`<`・`>` で始まる名前（`<LABEL` は下位のバイト、`>LABEL` は上位のバイト）。書いたとおりの文字。
 * ライブラリは、後ろの名前が定義されていなくても、誤りにしない。数（`<0x1234`）も、名前として読む。
 */
export function findByteNames(expression: string): string[] {
  return /[<>]/.test(expression)
    ? [...termsOf(expression)].filter(({ kind, text }) => kind === 'name' && /^[<>]/.test(text)).map(({ text }) => text)
    : [];
}

/** 式の中の名前（大文字。先頭の `<`・`>` は除く）。 */
export function findNames(expression: string): string[] {
  return [...termsOf(expression)].filter(({ kind }) => kind === 'name').map(({ text }) => text.replace(/^[<>]+/, '').toUpperCase());
}

/** 直し方。どう書きたかったのかが決まらないものには、桁の決まりか、書き方の例だけを書く。 */
function adviceFor(text: string): string {
  let match: RegExpExecArray | null;
  if ((match = /^0b([01]+)$/i.exec(text)) !== null) {
    return `Write ${match[1]}B or %${match[1]} for binary.`;
  }
  if ((match = /^0[oq]([0-7]+)$/i.exec(text)) !== null) {
    return `Write ${match[1]}O or ${match[1]}Q for octal.`;
  }
  if (FRACTION.test(text)) {
    return 'Numbers must be integers.';
  }
  if (/^(?:0x|\$)/i.test(text)) {
    return 'Hexadecimal digits are 0-9 and A-F.';
  }
  if (/^(?:0b[0-9]+$|%)/i.test(text)) {
    return 'Binary digits are 0 and 1.';
  }
  if (/^[0-9]+b$/i.test(text)) {
    return `Binary digits are 0 and 1. For hexadecimal, write ${text}H or 0x${text}.`;
  }
  if (/^(?:0[oq][0-9]+|[0-9]+[oq])$/i.test(text)) {
    return 'Octal digits are 0-7.';
  }
  if (/^[0-9][0-9A-F]*$/i.test(text)) {
    return `For hexadecimal, write ${text}H or 0x${text}.`;
  }
  return 'Numbers are written like 26, 0x1A, $1A, 1AH, 11010B, %11010, 32O or 32Q.';
}

/**
 * 受け付けない書き方の数の、エラーの文。
 *
 * @param text `findUnsupportedNumber` が返した文字。
 * @param isLabel 同じ名前のラベルがあるか（`12B: NOP` の後の `JP 12B`。ライブラリは、数として読む）。
 */
export function describeUnsupportedNumber(text: string, isLabel: boolean): string {
  const advice = isLabel ? 'A label used in an expression cannot start with a digit.' : adviceFor(text);
  return `Unsupported number "${text}". ${advice}`;
}

/** `<`・`>` の後ろの名前が定義されていないときの、エラーの文。`text` は `findByteNames` が返した文字。 */
export function describeUndefinedByteName(text: string): string {
  const name = text.slice(1);
  if (!/^[0-9]/.test(name)) {
    // `LD A,X` のときの、ライブラリの文と同じ。
    return `undefined variable: ${(name || text).toUpperCase()}`;
  }
  return isSupportedNumber(name)
    ? `Unsupported number "${text}". Write ${text.startsWith('<') ? 'LOW' : 'HIGH'}(${name}).`
    : describeUnsupportedNumber(name, false);
}

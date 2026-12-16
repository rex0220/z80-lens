// アセンブラが出力した命令のバイト列を、CPU の命令の表で読み直し、ソースに書いた命令と見比べる。
//
// アセンブラのライブラリは、被演算子の誤りの一部を誤りにせずに、違う命令（`BIT 0,(BC)` →
// `SRL A`、`LD (HL),(HL)` → `HALT`）や、1 つの命令にならないバイト列（`LD A,(IX+)` → `DD 7E`）
// にする。ここはバイト列を作らず、CPU が実行に使う表（core の decodeInstruction。逆アセンブラと
// 同じ情報源）で読んだ命令の形が、ソースの形と合うかだけを確かめる。
//
// 特定のライブラリを知らない。被演算子は、ライブラリが分けた後のもの（コメントを除き、
// 文字・文字列の定数を `"…"` で書いたもの。定数の中に `"` は無い）を受け取る。
//
// CPU が実装していない並びは、表で読めないので、受け付ける書き方を下に挙げたものだけに限る。

import { decodeInstruction } from '../core';
import { formatInstruction } from './disassembler';

/** 命令の表の `(IX+d)` / `(IY+d)`。 */
const INDEX_TEMPLATE = /^\((IX|IY)\+d\)$/;

/** 命令の表で、値（即値・番地・ポート・変位・相対ジャンプの飛び先）を書く被演算子。 */
const VALUE_TEMPLATES: ReadonlySet<string> = new Set(['n', 'nn', 'e', '(n)', '(nn)', '(IX+d)', '(IY+d)']);

/** 命令の表のインデックスの被演算子。`(IX)`・`(IX+式)`・`(IX-式)` は、この形として読む。 */
const INDEX_TEMPLATES: readonly string[] = ['(IX+d)', '(IY+d)'];

/**
 * CPU が実装していない並びのうち、アセンブルを受け付けるもの（P4 で「実装しない」と決めた
 * `ED 70`・`ED 71`。書き方はライブラリのもの）。CPU は、実行するとそこで止まる。
 * 名前・被演算子（1 つずつ）・バイト列を別々に比べる（つないだ文字列で比べると、`['F,(C)']` も合う）。
 */
const UNIMPLEMENTED_FORMS: readonly {
  readonly name: string;
  readonly operands: readonly string[];
  readonly bytes: readonly number[];
}[] = [
  { name: 'IN', operands: ['F', '(C)'], bytes: [0xED, 0x70] },
  { name: 'OUT', operands: ['(C)', 'F'], bytes: [0xED, 0x71] },
];

/** 1 つの命令のバイト列の並びの形（プレフィックス。最後に命令の 1 バイトを足す）。 */
const OPCODE_PREFIXES: readonly (readonly number[])[] = [[], [0xCB], [0xED], [0xDD], [0xFD], [0xDD, 0xCB, 0x00], [0xFD, 0xCB, 0x00]];

let cpuForms: ReadonlySet<string> | undefined;

/** CPU の命令の表にある命令の形（`'LD A,(HL)'`、`'LD A,(nn)'` など）。初めて使うときに 1 度だけ作る。 */
function cpuInstructionForms(): ReadonlySet<string> {
  if (cpuForms === undefined) {
    const forms = new Set<string>();
    for (const prefix of OPCODE_PREFIXES) {
      for (let opcode = 0x00; opcode <= 0xFF; opcode++) {
        const bytes = [...prefix, opcode];
        const { info } = decodeInstruction((at) => bytes[at] ?? 0, 0);
        if (info !== undefined) {
          forms.add(info.mnemonic);
        }
      }
    }
    cpuForms = forms;
  }
  return cpuForms;
}

function formOf(name: string, operands: readonly string[]): string {
  return operands.length === 0 ? name : `${name} ${operands.join(',')}`;
}

function hexBytes(bytes: readonly number[]): string {
  return bytes.map((byte) => `0x${byte.toString(16).toUpperCase().padStart(2, '0')}`).join(' ');
}

/**
 * 空白を除き、大文字にする（`( hl )` → `(HL)`）。定数の中も変わるが、見比べるのは定数の外の
 * 名前と括弧だけなので、結果は変わらない。
 */
function normalizeOperand(operand: string): string {
  return operand.replace(/\s+/g, '').toUpperCase();
}

/**
 * 定数の外の括弧を調べる。
 *
 * @returns 釣り合っているか、空の括弧 `()` があるか、全体が 1 組の括弧で囲まれているか
 *   （`(1+2)` は囲まれている。`(1)+(2)` は囲まれていない）。
 */
function scanParentheses(operand: string): { balanced: boolean; empty: boolean; wrapped: boolean } {
  let depth = 0;
  let inLiteral = false;
  let empty = false;
  let closedEarly = false;
  let previous = '';
  for (let index = 0; index < operand.length; index++) {
    const char = operand[index]!;
    if (char === '"') {
      inLiteral = !inLiteral;
    } else if (!inLiteral && char === '(') {
      depth++;
    } else if (!inLiteral && char === ')') {
      depth--;
      if (depth < 0) {
        return { balanced: false, empty, wrapped: false };
      }
      empty ||= previous === '(';
      closedEarly ||= depth === 0 && index !== operand.length - 1;
    }
    previous = inLiteral ? '' : char;
  }
  return {
    balanced: depth === 0,
    empty,
    wrapped: operand.startsWith('(') && operand.endsWith(')') && !closedEarly,
  };
}

/**
 * 即値・番地・変位として書ける式か（空でなく、括弧が釣り合って、空の括弧が無い）。
 *
 * レジスタや条件と同じ名前（`M`、`HL` など）も、ラベルとして定義してあれば式になる
 * （アセンブラが値にできたなら、定義してある）ので、名前では除かない。
 */
function isExpression(operand: string): boolean {
  if (operand === '') {
    return false;
  }
  const { balanced, empty } = scanParentheses(operand);
  return balanced && !empty;
}

/**
 * 数字だけで書いた数（`0x38`・`$38`・`38H`・`%111000`・`111000B`・`70Q`・`70O`・`56`）の値。
 * 式や名前なら undefined。ライブラリが別の値に読む書き方（`0b111000` → 0、`12B` → 1、`78Q` → 7）も
 * undefined にして、合わないことにする。
 */
function parseNumber(text: string): number | undefined {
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

/**
 * 命令の表の被演算子 1 つ（`'A'`、`'(IX+d)'`、`'nn'`、`'0x38'` など）と、ソースの被演算子
 * （`normalizeOperand` を通したもの）が合うか。
 */
function matchesOperand(template: string, source: string): boolean {
  if (template === source) {
    return true;
  }
  // ビット番号・割り込みモード・RST の番地は、表では数。ソースも数で、値が同じなら合う。
  const value = parseNumber(template);
  if (value !== undefined) {
    return parseNumber(source) === value;
  }
  const index = INDEX_TEMPLATE.exec(template);
  if (index !== null) {
    const register = index[1]!;
    if (source === `(${register})`) {
      return true;
    }
    // `(IX+式)`。外の括弧が途中で閉じていれば（`(IX+1)+(2)`）、中の式の括弧が釣り合わない。
    const prefix = `(${register}`;
    const sign = source[prefix.length];
    return (
      source.startsWith(prefix) &&
      (sign === '+' || sign === '-') &&
      source.endsWith(')') &&
      isExpression(source.slice(prefix.length + 1, -1))
    );
  }
  if (template === '(nn)' || template === '(n)') {
    // 括弧で始まり括弧で終わる被演算子は、番地の指定になる（`(1)+(2)` も。アセンブラの決まり）。
    return source.startsWith('(') && source.endsWith(')') && isExpression(source);
  }
  if (template === 'n' || template === 'nn' || template === 'e') {
    // 全体を括弧で囲んだもの（`JP (0x1234)`）は、番地の指定に見えるので合わない。
    return isExpression(source) && !scanParentheses(source).wrapped;
  }
  return false;
}

/**
 * 値を書く被演算子（`(nn)` など）に、同じ命令の別の形の被演算子そのもの（`(HL)`・`(C)`・`B` など）を
 * 書いていないか。書いていれば、アセンブラはそれをレジスタではなく、同じ名前のラベルとして読んだ
 * （`HL EQU 42` の `LD A,( HL )` → `LD A,(0x002A)`）ので、ソースの読み方が 2 通りある。
 * 表に無い形（`LD A,(R)`、`JP M`）なら、ラベルとして読むほかないので、そのまま受け付ける。
 * `(IX)`・`(IX+式)` は、表の `(IX+d)` の形として探す（`LD A,(IX+5)` は `LD A,(IX+d)` があるので、
 * `LD A,(nn)` とは合わない）。`(IX*2)` や `(IXA)` は `(IX+d)` の形ではないので、値として通す。
 */
function namesAnotherForm(name: string, templates: readonly string[], sources: readonly string[]): boolean {
  const forms = cpuInstructionForms();
  const hasForm = (position: number, operand: string): boolean =>
    forms.has(formOf(name, templates.map((other, at) => (at === position ? operand : other))));
  return templates.some((template, position) => {
    if (!VALUE_TEMPLATES.has(template)) {
      return false;
    }
    const source = sources[position]!;
    if (hasForm(position, source)) {
      return true;
    }
    // `(IX+d)` の位置そのものは、ソースの `(IX+5)` と合うのが正しいので除く。
    return (
      !INDEX_TEMPLATES.includes(template) &&
      INDEX_TEMPLATES.some((index) => matchesOperand(index, source) && hasForm(position, index))
    );
  });
}

/**
 * アセンブラが命令の行に出力したバイト列が、ソースに書いた命令と合っているか。
 *
 * - CPU の命令の表で読んだ長さが、バイト列の長さと違えば合わない（`LD A,(IX+)` → `DD 7E`）。
 * - 名前・被演算子の数・それぞれの形が違えば合わない（`BIT 0,(BC)` → `SRL A`、`JP (IX+1)` → `JP (IX)`）。
 *   即値・番地・変位の値は比べない（式の値はアセンブラを信じる）。表で数の被演算子（ビット番号・
 *   `IM` のモード・`RST` の番地）は、数として値を比べる。
 * - 値を書く被演算子に、同じ命令の別の形のレジスタやインデックス（`(IX+5)`）を書いていれば合わない
 *   （`namesAnotherForm`）。
 * - CPU が実装していない並びは、決めた書き方（`IN F,(C)` → `ED 70`、`OUT (C),F` → `ED 71`）だけを
 *   受け付ける。実行するとそこで止まる。ほかは合わない（`LD (HL),(IX+)` → `DD 76`）。
 *
 * @param mnemonic 命令の名前（大文字・小文字を問わない）。
 * @param operands アセンブラが分けた被演算子（文字・文字列の定数は `"…"`）。
 * @param bytes 出力したバイト列（1 個以上。値は下位 8bit を見る）。
 * @param address 先頭アドレス（エラーの文で、相対ジャンプの飛び先を書くのに使う。飛び先は 16bit で回り込む）。
 * @returns 合っていれば undefined。合わなければエラーの文。
 */
export function checkInstruction(
  mnemonic: string,
  operands: readonly string[],
  bytes: readonly number[],
  address: number,
): string | undefined {
  const values = bytes.map((value) => value & 0xFF);
  const { info, length } = decodeInstruction((at) => values[at] ?? 0, 0);
  if (length !== values.length) {
    return `Operands not understood (the assembler produced ${hexBytes(values)}, which is not exactly one instruction)`;
  }
  const sources = operands.map(normalizeOperand);
  if (info === undefined) {
    const name = mnemonic.toUpperCase();
    const allowed = UNIMPLEMENTED_FORMS.some(
      (entry) =>
        entry.name === name &&
        entry.operands.length === sources.length &&
        entry.operands.every((operand, at) => operand === sources[at]) &&
        entry.bytes.length === values.length &&
        entry.bytes.every((byte, at) => byte === values[at]),
    );
    return allowed
      ? undefined
      : `Operands not understood (the assembler produced ${hexBytes(values)}, which the CPU does not implement)`;
  }

  const [name = '', rest = ''] = info.mnemonic.split(/ (.*)/s);
  const templates = rest === '' ? [] : rest.split(',');
  const matches =
    name === mnemonic.toUpperCase() &&
    templates.length === sources.length &&
    templates.every((template, position) => matchesOperand(template, sources[position]!)) &&
    !namesAnotherForm(name, templates, sources);
  return matches
    ? undefined
    : `Operands not understood (the assembler produced ${formatInstruction(info, values, address)})`;
}

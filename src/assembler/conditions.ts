// 条件付きアセンブル（`.IF`・`.IFN`・`.IFDEF`・`.IFNDEF`・`.ELSE`・`.ENDIF`）を、ライブラリに正しく組み立てさせる。
//
// ライブラリは、条件の入れ子を正しく数えず、条件の名前が後ろで定義されていると、組み立てるはずの行を飛ばしたままにする。
// どちらも、誤りにせずに行を落とす（docs/architecture.md の AN-8）。ライブラリは変えられないので、条件の行だけを、
// 目印の行に書き換えて渡す。
//
// - `条件`: 名前が目印の命令の行。ライブラリは、知らない命令として CPU の `parseOpcode` に渡すので、そこで条件の値を
//   計算し（式を計算するのは、ライブラリの評価器）、入れ子を数えて、次の行から組み立てるかを決める。
// - `閉じる`・`開く`: 条件の行の前後に置く。ライブラリには、入れ子の無い `ENDIF` と、`IF 1` か `IF 0`（次の行から
//   組み立てるか）に見える。条件の行はいつも `閉じる` と `開く` の間にあるので、飛ばされることが無い。
//
// このファイルは、ライブラリを知らない（import しない）。使うのは asm80-adapter.ts。

import type { Evaluate, NameJournal, Variables } from './name-journal';
import { isZ80Mnemonic } from './z80-mnemonics';

type ConditionKind = 'IF' | 'IFN' | 'IFDEF' | 'IFNDEF' | 'ELSE' | 'ENDIF';

const CONDITION_KINDS: ReadonlySet<string> = new Set<ConditionKind>(['IF', 'IFN', 'IFDEF', 'IFNDEF', 'ELSE', 'ENDIF']);

type MarkKind = ConditionKind | 'start' | 'close' | 'open';

/**
 * 目印の名前の終わり。ライブラリが命令の名前として読める文字のうち、`-` と `.` だけを使う: ライブラリは、名前つきの
 * マクロの引数を、本体の同じ文字なら命令の名前の中でも置き換える（引数が `N` なら、`.ENDIF` も）。
 */
const MARK_ENDINGS: Readonly<Record<MarkKind, string>> = {
  start: '....', close: '...-', open: '..-.',
  IF: '..--', IFN: '.-..', IFDEF: '.-.-', IFNDEF: '.--.', ELSE: '.---', ENDIF: '-...',
};

/**
 * 目印がほかの名前と重なりにくいように、ソースから 32 文字を作る。重なることはあるので、行番号も確かめる。
 */
function fingerprint(source: string): string {
  let hash = 0x811C9DC5;
  for (let at = 0; at < source.length; at++) {
    hash = Math.imul(hash ^ source.charCodeAt(at), 0x01000193);
  }
  return (hash >>> 0).toString(2).padStart(32, '0').replaceAll('0', '-').replaceAll('1', '.');
}

/** 1 つのソースで使う、目印の名前。 */
export class Marks {
  readonly #prefix: string;
  readonly #kinds: ReadonlyMap<unknown, MarkKind>;
  readonly #lines = new Map<number, Set<MarkKind>>();

  constructor(source: string) {
    let prefix = `-${fingerprint(source)}`;
    while (source.includes(prefix)) {
      prefix += fingerprint(prefix);
    }
    this.#prefix = prefix;
    this.#kinds = new Map((Object.keys(MARK_ENDINGS) as MarkKind[]).map((kind) => [this.nameOf(kind), kind]));
  }

  /** この行に置いた目印の種類を覚える。 */
  allow(line: number, kind: MarkKind): void {
    const kinds = this.#lines.get(line) ?? new Set<MarkKind>();
    kinds.add(kind);
    this.#lines.set(line, kinds);
  }

  /** 空行の分を戻し、名前と行が両方合う目印だけを返す。 */
  at(statement: ConditionStatement, offset: number): MarkKind | undefined {
    const kind = this.kindOf(statement.opcode);
    return kind !== undefined && this.#lines.get(Number(statement.numline) - offset)?.has(kind) ? kind : undefined;
  }

  nameOf(kind: MarkKind): string {
    return this.#prefix + MARK_ENDINGS[kind];
  }

  /** 行番号を見ずに、目印の名前から種類を引く。 */
  kindOf(opcode: unknown): MarkKind | undefined {
    return this.#kinds.get(opcode);
  }
}

/** 条件の行。ラベル（`L:`・`:`）が前にあってもよい。見分け方は、ライブラリの `parseLine.js` と同じ。 */
const CONDITION_LINE = /^\s*(?::\s*)?(?:@?[\w-]+:\s*)?(?::\s*)?(\.?(?:IFNDEF|IFDEF|IFN|IF|ELSE|ENDIF))(?![\w.:-])\s*(.*)/i;

/** コロンの無いラベルの後ろの条件。ライブラリは、1 つ目の語が命令でも疑似命令でもないときに、ラベルとして読む。 */
const LABELED_CONDITION_LINE = /^\s*([\w-]+)\s+(\.?(?:IFNDEF|IFDEF|IFN|IF|ELSE|ENDIF))(?![\w.:-])\s*(.*)/i;

/** 点の無い疑似命令（後ろに `IF` という名前があっても、条件ではない）。 */
const PLAIN_DIRECTIVES: ReadonlySet<string> = new Set([
  'DB', 'DW', 'DD', 'DF', 'DFF', 'DFZXS', 'DS', 'DEFB', 'DEFW', 'DEFS', 'DEFM', 'ORG', 'EQU', 'ALIGN',
  'FCB', 'FCC', 'FDB', 'RMB', 'FILL', 'BSZ', 'ZMB', 'SETDP', 'END',
]);

/** 書き換えたソース。 */
export interface RewrittenSource {
  readonly text: string;
  readonly marks: Marks;
  /** 書き換えたソースの行番号（1 始まり）から、元のソースの行番号へ。 */
  readonly sourceLines: readonly number[];
  /** マクロの引数で条件の名前が変わる行（元の行番号）。 */
  readonly ambiguous: ReadonlyMap<number, Candidate>;
  /** 試しの展開で未知の命令と区別するマクロ名。 */
  readonly macroNames: ReadonlySet<string>;
  /** 目印を置き換えてしまう、マクロの引数の名前と、その定義の行。 */
  readonly conflict: { readonly line: number; readonly parameter: string } | undefined;
}

/** 試しに展開する条件の行と、それを含むマクロの定義の行番号。 */
interface Candidate {
  readonly word: string;
  readonly line: string;
  readonly macro: number;
}

/** マクロの定義の行（`W: .MACRO N`・`W .MACRO N`・`.MACRO W,N`）。 */
interface MacroLine {
  readonly name: string;
  readonly parameters: readonly string[];
}

/**
 * プリプロセッサへの指令（行の最初の、`.` で始まる語）と、その後ろ。見分け方は、ライブラリの `preprocessor.js` と同じで、
 * 行の途中の `;` は見ない。
 */
function readDirective(line: string): { readonly name: string; readonly rest: string } | undefined {
  const match = /^\s*;/.test(line) ? null : /(\.\S+)(.*)/.exec(line);
  return match === null ? undefined : { name: match[1]!.toUpperCase(), rest: match[2]! };
}

function readMacro(line: string, rest: string): MacroLine {
  const parameters = rest.split(';', 1)[0]!.split(',').map((text) => text.trim());
  const name = /^(\S+)\s+\.MACRO/i.exec(line)?.[1] ?? parameters.shift() ?? '';
  return { name: name.replace(/:$/, '').toUpperCase(), parameters: parameters.filter((text) => text !== '') };
}

/**
 * 条件の行なら、その種類と後ろの文。`parameters` は、この行を本体に持つマクロの引数の名前: 1 つ目の語が引数で変わる行
 * （`OP IF+1` の `OP` に `DB` を渡す）は、展開するまで条件か分からないので、条件としない。展開したら条件だったときは、
 * `isUnreadCondition` で誤りになる。
 */
function readCondition(
  line: string,
  macros: ReadonlySet<string>,
  parameters: readonly string[],
): { word: string; rest: string; line: string } | undefined {
  const match = CONDITION_LINE.exec(line);
  if (match !== null) {
    return { word: match[1]!, rest: match[2]!, line };
  }
  const labeled = LABELED_CONDITION_LINE.exec(line);
  const word = labeled?.[1]?.toUpperCase() ?? '';
  if (labeled === null || isZ80Mnemonic(word) || PLAIN_DIRECTIVES.has(word) || macros.has(word)) {
    return undefined;
  }
  // ライブラリは、引数の名前を、語の途中でも置き換える（大文字と小文字は区別する）。
  if (parameters.some((name) => labeled[1]!.includes(name))) {
    return undefined;
  }
  // 試しに展開するときに、ラベルを未知の命令と取り違えないようにする。
  return { word: labeled[2]!, rest: labeled[3]!, line: line.replace(labeled[1]!, `${labeled[1]}:`) };
}

/** 条件の行を目印の行に書き換える。条件の行が無ければ undefined（ソースは、そのまま渡せばよい）。 */
export function rewriteConditions(source: string, leave?: ReadonlySet<number>): RewrittenSource | undefined {
  const marks = new Marks(source);
  const lines: string[] = [` ${marks.nameOf('start')}`, ` ${marks.nameOf('open')}`];
  const sourceLines = [0, 1, 1]; // 行番号は 1 から
  const written = source.split('\n');
  const directives = written.map(readDirective);
  const macros = written.map((line, index) => (directives[index]?.name === '.MACRO' ? readMacro(line, directives[index].rest) : undefined));
  const macroNames = new Set(macros.map((macro) => macro?.name ?? ''));
  const ambiguous = new Map<number, Candidate>();
  marks.allow(1, 'start');
  marks.allow(2, 'open');
  let repeated: Set<MarkKind> | undefined;
  let found = false;
  /** 本体を読んでいるマクロの、引数の名前と、定義の行。 */
  let body: { readonly line: number; readonly parameters: readonly string[] } | undefined;
  let conflict: RewrittenSource['conflict'];
  for (const [index, line] of written.entries()) {
    const macro = macros[index];
    if (macro !== undefined) {
      body = { line: index + 1, parameters: macro.parameters };
    } else if (directives[index]?.name === '.REPT') {
      repeated = new Set();
    } else if (directives[index]?.name === '.ENDM') {
      // .REPT の本体の行番号は、どれも .ENDM の行になる。
      repeated?.forEach((kind) => marks.allow(lines.length + 1, kind));
      repeated = undefined;
      body = undefined;
    }
    const condition = readCondition(line, macroNames, body?.parameters ?? []);
    const keyword = condition?.word.replace(/^\./, '') ?? '';
    if (condition === undefined || leave?.has(index + 1) || body?.parameters.includes(condition.word) || body?.parameters.includes(keyword)) {
      lines.push(line);
      sourceLines.push(index + 1);
      continue;
    }
    found = true;
    const kind = keyword.toUpperCase() as ConditionKind;
    if (body?.parameters.some((name) => condition.word.includes(name))) {
      ambiguous.set(index + 1, { ...condition, macro: body.line });
    }
    for (const [at, mark] of (['close', kind, 'open'] as const).entries()) {
      if (repeated === undefined) {
        marks.allow(lines.length + at + 1, mark);
      } else {
        repeated.add(mark);
      }
    }
    const parameter = body?.parameters.find((name) => /^[-.]+$/.test(name));
    conflict ??= body === undefined || parameter === undefined ? undefined : { line: body.line, parameter };
    // .REPT の本体では元の行番号が失われるので、匿名ラベルは条件の目印に残す。
    const label = /^\s*:/.test(line) ? ':' : '';
    lines.push(` ${marks.nameOf('close')}`, `${label} ${marks.nameOf(kind)} ${condition.rest}`, ` ${marks.nameOf('open')}`);
    sourceLines.push(index + 1, index + 1, index + 1);
  }
  if (!found) {
    return undefined;
  }
  return { text: lines.join('\n'), marks, sourceLines, conflict, ambiguous, macroNames };
}

/** ライブラリが渡す行のうち、使う部分。 */
export interface ConditionStatement {
  anonymousLabel?: unknown;
  opcode?: unknown;
  params?: unknown;
  numline?: unknown;
}

/** 1 つの `IF`・`IFN` の、条件の値。 */
interface Decision {
  readonly line: unknown;
  /** 組み立てる側にあって、値を使ったか（最後に見たとき）。 */
  used: boolean;
  /** 組み立てに使った値（最後に見たとき）。 */
  value: boolean;
  /** 1 回目に使った値から変わったか。 */
  changed: boolean;
  /** 最後の番地と名前で計算した値。 */
  final: boolean | undefined;
}

/** 条件の値の案（`IF`・`IFN` の現れる順）。undefined は、まだ決まっていない。 */
export type ConditionPlan = readonly (boolean | undefined)[];

/**
 * 1 回のアセンブルの、条件の状態。
 *
 * ライブラリは、行を 1 度読んでから（`read`）、番地を決めるために全部の行を何度か見て（`visit`）、最後にバイト列を
 * 作る（`replay`）。どれも、行の順に呼ばれる。
 */
export class ConditionTracker {
  readonly #marks: Marks;
  readonly #offset: number;
  #unmatched: { readonly line: unknown; readonly message: string } | undefined;
  readonly #journal: NameJournal;
  readonly #plan: ConditionPlan;
  readonly #decisions: Decision[] = [];
  /** `IFDEF`・`IFNDEF` の値。1 回目に見たときの「ここまでに定義してあるか」で決め、後で変えない。 */
  readonly #defined: boolean[] = [];
  /** 条件の行ごとの、次の行から組み立てるか（最後に見たとき）。 */
  readonly #active: boolean[] = [];
  /** 開いている条件。`parent` は外側を組み立てるか、`taken` はこの側を組み立てるか。 */
  #open: { readonly parent: boolean; taken: boolean }[] = [];
  /** 次の行から組み立てるか（`開く` の行の条件）。 */
  #assembling = true;
  #pass = 0;
  #decision = 0;
  #definition = 0;
  #position = 0;
  #replayed = 0;
  #replayedDecision = 0;

  constructor(marks: Marks, journal: NameJournal, plan: ConditionPlan = [], offset = 0) {
    this.#offset = offset;
    this.#marks = marks;
    this.#journal = journal;
    this.#plan = plan;
  }

  /** 対の無い最初の ELSE か ENDIF。 */
  get unmatched() {
    return this.#unmatched;
  }

  /**
   * ライブラリが行を読んだとき。目印の行なら、ライブラリの行にして返す。ほかの行なら undefined。
   * 条件の行が出力する 1 つの値（`lens`）は、その行に着いたときに組み立てる側だったか（1 か 0）で、バイト列ではない。
   */
  read(statement: ConditionStatement, evaluate: Evaluate): object | undefined {
    const mark = this.#marks.at(statement, this.#offset);
    if (mark === undefined) {
      return undefined;
    }
    if (mark === 'close') {
      return Object.assign(statement, { opcode: 'ENDIF', mark });
    }
    if (mark === 'open') {
      // ライブラリは、行を見るたびに `params[0]` を式として計算する。
      const params = Object.defineProperty([], 0, { enumerable: true, get: () => (this.#assembling ? '1' : '0') });
      return Object.assign(statement, { opcode: 'IF', params, mark });
    }
    const operand = firstOperand(statement);
    const replay = (variables: Variables): number => (mark === 'start' ? this.#restart() : this.#replay(mark, operand, variables, evaluate));
    // 目印は飛ばす側でも処理される。ライブラリが無条件に ANON_PREV_1 を書き換えないようにする。
    const conditionLabel = statement.anonymousLabel !== undefined;
    delete statement.anonymousLabel;
    return Object.assign(statement, { mark, conditionLabel, bytes: 0, lens: [replay] });
  }

  /** ライブラリが番地を決めるために行を見たとき。目印の行なら、次の行から組み立てるかを決めて true を返す。 */
  visit(statement: ConditionStatement, variables: Variables, evaluate: Evaluate): boolean {
    const mark = this.#marks.at(statement, this.#offset);
    if (mark === 'start') {
      this.#pass++;
      this.#open = [];
      this.#decision = this.#definition = this.#position = 0;
      this.#restart();
      return true;
    }
    if (mark === undefined || mark === 'close' || mark === 'open') {
      return false;
    }
    if (mark === 'ELSE' || mark === 'ENDIF') {
      const open = this.#open.at(-1);
      if (open === undefined) {
        // 展開して初めて分かった条件があれば、そちらを先に知らせる。出力の行がそろうまで待つ。
        this.#unmatched ??= { line: statement.numline, message: `${mark} without IF` };
        return true;
      }
      if (mark === 'ELSE') {
        open.taken = !open.taken;
      } else {
        this.#open.pop();
      }
    } else {
      const parent = this.#isActive();
      const taken =
        mark === 'IF' || mark === 'IFN'
          ? this.#decide(mark, statement, parent, variables, evaluate)
          : this.#isDefined(mark, statement);
      this.#open.push({ parent, taken });
    }
    this.#assembling = this.#isActive();
    this.#active[this.#position++] = this.#assembling;
    return true;
  }

  /**
   * 使った値が決まらなかった、最初の `IF`・`IFN`。無ければ undefined（この結果を使える）。
   *
   * 決まったのは、使った値が初めから終わりまで変わらず、最後の番地と名前で計算した値とも同じとき。違うのは、条件の
   * 名前が後ろで定義されているときなど。最後の値を計算していない条件（組み立てない側の条件、アセンブルが途中で
   * 止まったとき）は見ない。
   */
  unsettled(): { readonly line: unknown } | undefined {
    return this.#decisions.find(({ value, changed, final }) => final !== undefined && (changed || final !== value));
  }

  /** 次のアセンブルで使う条件の値（最後の番地と名前で計算した値）。 */
  nextPlan(): ConditionPlan {
    return this.#decisions.map(({ final }) => final);
  }

  #isActive(): boolean {
    const open = this.#open.at(-1);
    return open === undefined || (open.parent && open.taken);
  }

  #decide(kind: 'IF' | 'IFN', { params, numline }: ConditionStatement, used: boolean, variables: Variables, evaluate: Evaluate): boolean {
    const index = this.#decision++;
    const value = this.#plan[index] ?? isTaken(kind, () => evaluate(firstOperand({ params }), variables));
    const before = this.#decisions[index];
    if (before === undefined) {
      this.#decisions[index] = { line: numline, used, value, changed: false, final: undefined };
    } else {
      before.changed ||= before.used !== used || before.value !== value;
      before.used = used;
      before.value = value;
    }
    return value;
  }

  #isDefined(kind: 'IFDEF' | 'IFNDEF', statement: ConditionStatement): boolean {
    const name = firstOperand(statement);
    if (typeof name !== 'string' || name === '') {
      throw { msg: `${kind} needs a symbol name`, s: statement };
    }
    const index = this.#definition++;
    if (this.#pass === 1) {
      this.#defined[index] = this.#journal.isDefined(name.toUpperCase());
    }
    return this.#defined[index] === (kind === 'IFDEF');
  }

  #restart(): number {
    this.#assembling = true;
    return 0;
  }

  #replay(kind: ConditionKind, operand: unknown, variables: Variables, evaluate: Evaluate): number {
    const active = this.#assembling;
    this.#assembling = this.#active[this.#replayed++] === true;
    if (kind !== 'IF' && kind !== 'IFN') {
      return active ? 1 : 0;
    }
    const decision = this.#decisions[this.#replayedDecision++];
    if (decision === undefined || !decision.used) {
      return 0;
    }
    const value = evaluate(operand, variables); // 計算できなければ、ライブラリがこの行の誤りにする
    decision.final = isTaken(kind, () => value);
    return 1;
  }
}

function firstOperand(statement: ConditionStatement): unknown {
  return Array.isArray(statement.params) ? (statement.params as unknown[])[0] : undefined;
}

/** `IF`・`IFN` の、すぐ後ろの行を組み立てるか。まだ計算できない式（後ろで定義する名前）は、0 とみなす。 */
function isTaken(kind: 'IF' | 'IFN', evaluate: () => unknown): boolean {
  let value: unknown;
  try {
    value = evaluate();
  } catch {
    value = 0;
  }
  return Boolean(value) === (kind === 'IF');
}

/** 出力の行の、条件に使う部分。`mark` は、目印の行に付けた種類。 */
export interface ConditionRow {
  readonly opcode?: unknown;
  readonly mark?: unknown;
  readonly lens?: unknown;
}

/** 条件を切り替える前に、組み立てる側にあった行か。 */
export function isActiveCondition({ mark, lens }: ConditionRow): boolean {
  return mark !== undefined && Array.isArray(lens) && lens[0] === 1;
}

/** 出力の行が、計算した条件（組み立てる側にある `IF`・`IFN`）か。被演算子を確かめるのに使う。 */
export function isEvaluatedCondition(row: ConditionRow): boolean {
  return (row.mark === 'IF' || row.mark === 'IFN') && isActiveCondition(row);
}

/** 出力の行が、条件の行か（目印の行も。どれもバイト列を出力しない）。 */
export function isConditionRow({ opcode, mark }: ConditionRow): boolean {
  return mark !== undefined || CONDITION_KINDS.has(String(opcode));
}

/** 出力の行が、書き換えていない条件か（マクロの引数に `.IF` と書いたものなど、ソースの行からは見分けられない）。 */
export function isUnreadCondition({ opcode, mark }: ConditionRow): boolean {
  return mark === undefined && CONDITION_KINDS.has(String(opcode));
}

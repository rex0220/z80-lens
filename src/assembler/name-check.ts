// 名前（ラベル・`EQU`・`=`・`:=`）を使う行で、ライブラリが正しい値を使ったかを確かめる。
//
// ライブラリは、次のようなとき、誤りにせずに別の値を使う（docs/architecture.md の AN-8）。
//
// - `.BLOCK` の中の名前を、定義より前で使う。同じ名前が、内側と外側の `.BLOCK` にある。
// - `=` やラベルの値が、後ろの `:=` で変わる。
// - 後ろで定義した名前を何段もたどる。自分に戻る。
// - `N := N+1` を、`DS`・`ORG` など、番地を決める行で使う。
//
// どう間違えるかは、ここでは追わない。使った値は、ライブラリの表への書き込みの記録（`name-journal.ts`）から分かる。
// 正しい値は、名前の見える範囲をここで決め、同じ式をライブラリの評価器で計算し直して求める。2 つが違えば、その行の
// 誤りにする。値を直したり、バイト列を作ったりはしない。
//
// このファイルは、ライブラリを知らない（import しない）。

import { countBelow } from './name-journal';
import type { NameJournal, ReaderCall, Variables } from './name-journal';

type DefinitionKind = 'label' | 'EQU' | '=' | ':=';

/** 名前の見える範囲（全体か、1 つの `.BLOCK`）。 */
interface Scope {
  readonly parent: Scope | undefined;
  readonly definitions: Map<string, Definitions>;
}

/** 1 つの範囲の中の、同じ名前の定義（行の順）。 */
interface Definitions {
  readonly rows: number[];
  readonly items: Definition[];
}

/** 名前の定義の行。 */
interface Definition {
  readonly name: string;
  readonly kind: DefinitionKind;
  /** 出力の行の並びでの位置。 */
  readonly index: number;
  /** `.BLOCK` の中の名前か。 */
  readonly local: boolean;
  /** `.BLOCK` の中で、`@` を付けて全体から見えるようにした定義の、外から見たものか。 */
  readonly exported: boolean;
  /** 値の式（ラベルでは使わない）。 */
  readonly text: unknown;
  /** 正しい値を計算した結果。まだ決まっていなければ undefined。 */
  result: { readonly value: unknown } | Unresolved | undefined;
  /** 値が、`N := N+1` のように自分の名前を使う `:=` から決まるか（番地を決めている間は、別の値になる）。 */
  reuses: boolean;
}

/** 名前の誤り。`index` は、直す行（出力の行の並びでの位置）。 */
export interface NameProblem {
  readonly message: string;
  readonly index: number;
}

/** 正しい値が決まらないときに投げるもの。`problem` が無いのは、頼っている名前の値が、まだ決まっていないとき。 */
class Unresolved {
  readonly problem: NameProblem | undefined;

  constructor(problem?: NameProblem) {
    this.problem = problem;
  }
}

/** 1 つの行から見た、名前の定義。 */
interface Reference {
  /** 同じ範囲にある定義（1 つ以上）。 */
  readonly items: readonly Definition[];
  /** この行より前の、最後の定義。この行のラベルも含む（`LOOP: DJNZ LOOP`）。 */
  readonly before: Definition | undefined;
  /** この行で使う定義。`before` が無ければ、後ろの最後の定義。 */
  readonly target: Definition;
}

type UnknownRecord = Record<string, unknown>;

/** 番地を決める疑似命令と `=`。被演算子は 1 パス目の値を使い、後で計算し直さない。 */
const EARLY: ReadonlySet<string> = new Set(['.ORG', '.PHASE', 'ALIGN', 'DS', 'RMB', 'FILL', 'BSZ', 'ZMB', '=']);

/** 2 パス目に、番地を `_PC` に入れない行（ほかに、飛ばす行）。 */
const UNSEEN: ReadonlySet<string> = new Set(['IF', 'IFN', 'ELSE', 'ENDIF']);

/** ライブラリが、名前の表を自分のために使う名前。 */
const RESERVED: ReadonlySet<string> = new Set(['_PC', '__PRAGMAS']);

/** 名前の無いラベル（`:`）の行の命令で、ライブラリが書き換える名前。`:` を使わなければ、ふつうの名前。 */
const ANONYMOUS = /^ANON_PREV_[12]$/;

/**
 * 正しい値を計算するために、全部の定義を行の順に見る回数の上限。前の行の名前を使う定義は、いくつ続いても 1 回で決まる。
 * 後ろの行の名前は、1 回に 1 段ずつ決まる（ライブラリは、これより少ない段数しかたどれない）。
 */
const MAX_SWEEPS = 8;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null;
}

function kindOf(opcode: unknown): DefinitionKind {
  return opcode === 'EQU' || opcode === '=' ? opcode : opcode === '.SET' ? ':=' : 'label';
}

/** `index` の行の式を計算できなかった理由。`thrown` は、名前の表か、ライブラリの評価器が投げたもの。 */
function unresolvedBy(thrown: unknown, index: number): Unresolved {
  if (thrown instanceof Unresolved) {
    return thrown;
  }
  const message = isRecord(thrown) && typeof thrown['msg'] === 'string' ? thrown['msg'] : String(thrown);
  return new Unresolved({ message, index });
}

/** 評価器に渡す、名前の表。`read` は、名前の値を返す（undefined なら、表に無い）。 */
function tableOf(read: (name: string) => unknown): Variables {
  return new Proxy({}, {
    get: (_, name) => read(String(name)),
    getOwnPropertyDescriptor: (_, name) => {
      const value = read(String(name));
      return value === undefined ? undefined : { configurable: true, enumerable: true, writable: true, value };
    },
  });
}

function describeReserved(name: string): string {
  return `The name ${name} is reserved by the assembler: rename it`;
}

function describeUnresolved(name: string): string {
  return `${name} cannot be resolved here: its value depends on itself, or on too many names that are defined later`;
}

/** ライブラリの出力の行と、名前の表への書き込みの記録から作る、名前の定義の表。 */
export class NameTable {
  readonly #journal: NameJournal;
  readonly #global: Scope = { parent: undefined, definitions: new Map() };
  /** 行ごとの、名前を探し始める範囲。 */
  readonly #scopes: Scope[] = [];
  /** 名前ごとの、定義のある範囲の数。 */
  readonly #scopeCounts = new Map<string, number>();
  /** `.EXTERN` の名前。 */
  readonly #externals = new Set<string>();
  /** 行ごとの、そのラベル（同じ行の式から、番地として見える）。 */
  readonly #labels: (string | undefined)[] = [];
  /** 行ごとの、2 パス目の通し番号。 */
  readonly #positions: number[] = [];
  readonly #definitions: Definition[] = [];
  /** その行までの最後の匿名ラベルの番地。マクロの呼び出しの : は、展開の印にだけ残る。 */
  readonly #anonymous: unknown[] = [];
  #reserved: NameProblem | undefined;

  constructor(rows: readonly unknown[], journal: NameJournal, lostLabel: (row: UnknownRecord) => boolean) {
    this.#journal = journal;
    let scope = this.#global;
    let position = journal.secondPass;
    let anonymous: unknown;
    for (const [index, row] of rows.entries()) {
      this.#scopes.push(scope);
      this.#positions.push(position);
      if (!isRecord(row) || row['ifskip'] === true) {
        continue;
      }
      if (row['anonymousLabel'] !== undefined || lostLabel(row) || (row['numline'] === undefined && /^\*Macro unroll: \s*:/.test(String(row['remark'])))) {
        // ORG やセグメントの切り替えでは、移った先がラベルの番地。
        anonymous = row['addr'];
      }
      this.#anonymous[index] = anonymous;
      position += UNSEEN.has(String(row['opcode'])) ? 0 : 1;
      // `.BLOCK`・`.ENDBLOCK` の行のラベルは、ライブラリが定義しない。
      if (row['opcode'] === '.BLOCK') {
        scope = { parent: scope, definitions: new Map() };
      } else if (row['opcode'] === '.ENDBLOCK') {
        scope = scope.parent ?? scope;
      } else {
        this.#define(row, index, scope);
      }
    }
    // 最後の行の後ろ。閉じていない `.BLOCK` があれば、その中。
    this.#scopes.push(scope);
    this.#positions.push(position);
    if (journal.isWatching) {
      this.#settle();
    }
  }

  /** 名前の定義があるか。 */
  get hasDefinitions(): boolean {
    return this.#scopeCounts.size > 0;
  }

  /** ライブラリが自分のために使う名前の定義。 */
  get reserved(): NameProblem | undefined {
    return this.#reserved;
  }

  /** 書き込みの記録が、出力の行と合っているか。合わなければ、ライブラリの動きが前提と違う。 */
  isConsistent(rows: readonly unknown[]): boolean {
    const { lastFirstPass, secondPass, length } = this.#journal;
    return (
      secondPass - lastFirstPass === rows.length &&
      this.#positions.at(-1) === length &&
      rows.every((row, index) => {
        const position = this.#positions[index]!;
        return this.#positions[index + 1] === position || (isRecord(row) && Object.is(row['addr'], this.#journal.addressAt(position)));
      })
    );
  }

  /** その行から見える名前か。`name` は大文字。 */
  isDefined(name: string, index: number): boolean {
    return this.#find(name, index) !== undefined || this.#isForeign(name, this.#valueBefore(name, index));
  }

  /** 2 パス目に、その行を見始めたときの値。 */
  #valueBefore(name: string, index: number): unknown {
    return this.#journal.valueAt(name, this.#journal.startOf(this.#positions[index]!));
  }

  /**
   * 最後の表（`symbols`）から見えない名前を除く。値が、`.BLOCK` の外から見える名前の正しい値と違えば、その理由。
   * 表に無い名前（ライブラリが値を失ったもの）は見ない。使う行があれば、その行の誤りになる。
   */
  findSymbolProblem(symbols: Map<string, number>): NameProblem | undefined {
    const end = this.#scopes.length - 1;
    for (const [name, value] of symbols) {
      if (!this.#scopeCounts.has(name)) {
        continue; // ライブラリが作った名前
      }
      const reference = this.#find(name, end);
      if (reference === undefined) {
        symbols.delete(name); // 同じ .BLOCK を繰り返すと、前の展開のローカル名が残ることがある
        continue;
      }
      const problem = this.#compare(name, end, value, false);
      if (problem !== undefined) {
        return { message: problem.message, index: reference.target.index };
      }
    }
    return undefined;
  }

  /**
   * 行の被演算子に、ライブラリが正しい値を使わなかった名前があれば、その理由。`operands` は、式として読む被演算子。
   * 命令の行では undefined（ライブラリが返した関数で、式として読むものだけを見る）。
   */
  findProblem(index: number, opcode: string, operands: readonly unknown[] | undefined): NameProblem | undefined {
    const early = EARLY.has(opcode);
    const start = this.#journal.lastFirstPass + index;
    const position = early ? start : this.#positions[index]!;
    let problem: NameProblem | undefined;
    const tableAt = (moment: number): Variables => tableOf((name) => {
      if (name === '_PC') {
        return this.#journal.addressAt(position);
      }
      // 1 パス目では、行のラベルは、その行の式を計算する前に、その行の番地になる。
      const used = early && name === this.#labels[index] ? this.#journal.addressAt(start) : this.#journal.valueAt(name, moment);
      if (!RESERVED.has(name)) {
        problem ??= this.#compare(name, index, used, early);
      }
      return used;
    });
    const calls: readonly ReaderCall[] =
      operands?.map((operand) => ({ read: (table) => this.#journal.evaluate(operand, table), moment: this.#journal.startOf(position) })) ??
      this.#journal.callsAt(position);
    for (const { read, moment } of calls) {
      try {
        read(tableAt(moment));
      } catch {
        // 計算できない式は、ライブラリが誤りにしている。ここでは、読んだ名前だけを見る。
      }
      if (problem !== undefined) {
        return problem;
      }
    }
    return undefined;
  }

  #define(row: UnknownRecord, index: number, scope: Scope): void {
    if (row['opcode'] === '.EXTERN' && Array.isArray(row['params'])) {
      this.#externals.add(String(row['params'][0]).toUpperCase());
    }
    const name = row['label'];
    if (typeof name !== 'string' || name === '') {
      return;
    }
    this.#labels[index] = name;
    if (RESERVED.has(name)) {
      this.#reserved ??= { message: describeReserved(name), index };
    }
    const kind = kindOf(row['opcode']);
    const text: unknown = Array.isArray(row['params']) ? row['params'][0] : undefined;
    // `@X` は、`.BLOCK` の中でも、全体から見える。
    for (const target of row['beGlobal'] === true && scope !== this.#global ? [scope, this.#global] : [scope]) {
      let definitions = target.definitions.get(name);
      if (definitions === undefined) {
        definitions = { rows: [], items: [] };
        target.definitions.set(name, definitions);
        this.#scopeCounts.set(name, (this.#scopeCounts.get(name) ?? 0) + 1);
      }
      const definition: Definition = { name, kind, index, text, local: target !== this.#global, exported: target !== scope, result: undefined, reuses: false };
      definitions.rows.push(index);
      definitions.items.push(definition);
      this.#definitions.push(definition);
    }
  }

  #find(name: string, index: number): Reference | undefined {
    for (let scope = this.#scopes[index]; scope !== undefined; scope = scope.parent) {
      const definitions = scope.definitions.get(name);
      if (definitions !== undefined) {
        const { rows, items } = definitions;
        const count = countBelow(rows, index);
        const own = items[count];
        const before = own?.index === index && own.kind === 'label' ? own : items[count - 1];
        return { items, before, target: before ?? items.at(-1)! };
      }
    }
    return undefined;
  }

  /** ソースに定義の無い、ライブラリが値を入れた名前か（`.EXTERN` など）。 */
  #isForeign(name: string, value: unknown): boolean {
    return this.#externals.has(name) || (!this.#scopeCounts.has(name) && value !== undefined && !Array.isArray(value));
  }

  /** 全部の定義の、正しい値を決める。自分に戻る定義は、いつまでも決まらない。 */
  #settle(): void {
    let rest = this.#definitions.filter(({ kind }) => kind !== 'label');
    for (let sweep = 0; sweep < MAX_SWEEPS && rest.length > 0; sweep++) {
      rest = rest.filter((definition) => {
        definition.result = this.#calculate(definition);
        return definition.result === undefined;
      });
    }
  }

  #calculate(definition: Definition): Definition['result'] {
    const { text, index } = definition;
    const table = tableOf((name) => {
      definition.reuses ||= name === definition.name || this.#find(name, index)?.target.reuses === true;
      return this.#valueOf(name, index);
    });
    try {
      return { value: this.#journal.evaluate(text, table) };
    } catch (thrown) {
      const unresolved = unresolvedBy(thrown, index);
      return unresolved.problem === undefined ? undefined : unresolved;
    }
  }

  /** `index` の行での、名前の正しい値。決まらなければ、`Unresolved` を投げる。 */
  #valueOf(name: string, index: number): unknown {
    if (name === '_PC') {
      return this.#journal.addressAt(this.#journal.lastFirstPass + index);
    }
    const reference = RESERVED.has(name) ? undefined : this.#find(name, index);
    if (reference === undefined) {
      const value = this.#valueBefore(name, index);
      return RESERVED.has(name) || this.#isForeign(name, value) ? value : undefined;
    }
    const { items, before, target } = reference;
    if (before === undefined && items[0]!.index === index) {
      throw new Unresolved({ message: `${name} is used in its own definition`, index });
    }
    if (target.kind === 'label') {
      return this.#journal.addressAt(this.#journal.lastFirstPass + target.index);
    }
    const { result } = target;
    if (result === undefined || result instanceof Unresolved) {
      throw result ?? new Unresolved();
    }
    return result.value;
  }

  /** `index` の行で使った名前の値 `used` が、正しい値と違えば、その理由。 */
  #compare(name: string, index: number, used: unknown, early: boolean): NameProblem | undefined {
    const reference = this.#find(name, index);
    if (reference === undefined) {
      if (name === 'ANON_PREV_1') {
        const latest = this.#anonymous[index];
        if (latest !== undefined && used !== latest) {
          return { message: 'ANON_PREV_1 does not point to the latest anonymous label: use a named label', index };
        }
      }
      return this.#isForeign(name, used) ? undefined : { message: `undefined variable: ${name}`, index };
    }
    let value: unknown;
    try {
      value = this.#valueOf(name, index);
    } catch (thrown) {
      return unresolvedBy(thrown, index).problem ?? { message: describeUnresolved(name), index };
    }
    if (Number.isNaN(value)) {
      return { message: describeUnresolved(name), index }; // 番地そのものが決まっていない
    }
    return used === value ? undefined : { message: this.#describe(name, reference, used, early), index };
  }

  /** 正しい値を使わなかった理由と、直し方。 */
  #describe(name: string, { items, before, target }: Reference, used: unknown, early: boolean): string {
    if (this.#journal.anonymousWritten && ANONYMOUS.test(name)) {
      return describeReserved(name);
    }
    const last = items.at(-1)!;
    if (last.exported) {
      return `${name} does not keep its value outside its .BLOCK: define it outside`; // 定義した行の番地になる
    }
    if (before === undefined && last.local) {
      return `${name} is used before its definition in this .BLOCK: move the definition up`;
    }
    if (!early && before !== undefined && before !== last && (before.kind === 'label' || before.kind === '=')) {
      return `${name} changes later, so its value cannot be used here: write every definition of it with :=`;
    }
    if (this.#externals.has(name)) {
      return `${name} is also declared with .EXTERN: rename one of them`;
    }
    if ((used === undefined || used === null) && this.#scopeCounts.get(name)! > 1) {
      return `${name} loses its value because a .BLOCK has a local name ${name}: rename one of them`;
    }
    if (!early && last.local && last.kind === '=') {
      return `${name} is defined with = in a .BLOCK: use EQU or := instead`;
    }
    if (target.reuses) {
      return `${name} depends on a := that uses its own name, which has another value while addresses are assigned: use a new name for the new value`;
    }
    return describeUnresolved(name);
  }
}

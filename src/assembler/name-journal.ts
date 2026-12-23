// ライブラリの名前の表への書き込みを記録する。
//
// ライブラリは、全部の行を何度か見て番地と名前の値を決め（1 パス目）、最後にもう 1 回見てバイト列を作る（2 パス目）。
// その間、名前の値を 1 つの表（オブジェクト）に入れ、書き換え続ける。どの行で、どの値が使われたかは、結果には残らない。
// ここでは、表への書き込みを順に覚え、「その行を見たときの値」を後から引けるようにする（docs/architecture.md の AN-10）。
//
// 表の書き換え方のうち、使うのは次の 4 つだけ（tests/assembler/asm80-library.test.ts で確かめる）。
//
// - 行を見るたびに、その行の番地を `_PC` に入れる（1 パス目は全部の行。2 パス目は、飛ばす行と条件の行を除く）。
// - それぞれのパスの初めに、`__PRAGMAS` に入れ直す。
// - `.BLOCK` に入ると `__10` や `__10/20`（ブロックの行番号）に空の配列を入れ、中で定義した名前を足していく。抜けると、
//   開いているブロックの行番号を `__blocks` に入れる。
// - 名前を定義する行では、`.BLOCK` の外なら `名前$` にも書く。中で `@` を付けて外から見えるようにした名前は、`名前` の後に
//   `10/名前` にも書く。`.EXTERN` は、`名前` に null を書く。定数の定義なら、その後で相互参照の表も更新する。
//
// このファイルは、ライブラリを知らない（import しない）。使うのは asm80-adapter.ts と name-check.ts。

export type Variables = Record<string, unknown>;

/** ライブラリの式の評価器。読めない式・定義の無い名前では投げる。 */
export type Evaluate = (expression: unknown, variables: Variables) => unknown;

/** 命令の被演算子の値を計算する、ライブラリの関数（出力の `lens` の中）。 */
export type OperandReader = (variables: Variables) => unknown;

/** 1 つの名前に書き込まれた値。`moments` は、書き込んだ時（それまでの書き込みの数。小さい順）。 */
interface History {
  readonly moments: number[];
  readonly values: unknown[];
}

/** 命令の行で、ライブラリが呼んだ関数と、呼んだ時。 */
export interface ReaderCall {
  readonly read: OperandReader;
  readonly moment: number;
}

/** `sorted` の中で、`limit` より小さいものの数。 */
export function countBelow(sorted: readonly number[], limit: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]! < limit) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}

export class NameJournal {
  #variables: Variables | undefined;
  #evaluate: Evaluate | undefined;
  /** 見た行ごとの番地。添字が、行の通し番号になる。 */
  readonly #addresses: unknown[] = [];
  /** 見た行ごとの、見始めた時。 */
  readonly #starts: number[] = [];
  /** パスごとの、最初の行の通し番号。 */
  readonly #passes: number[] = [];
  readonly #histories = new Map<string, History>();
  /** これまでの書き込みの数。 */
  #moment = 0;
  /** 行の通し番号ごとの、ライブラリが呼んだ関数。 */
  readonly #calls = new Map<number, ReaderCall[]>();
  /** どこからでも見える名前で、定義したもの。値が無くなっても（ライブラリの不具合）、定義した事実は変わらない。 */
  readonly #globals = new Set<string>();
  /** ブロックの配列を入れた名前。 */
  readonly #blockNames = new Set<string>();
  /** 開いているブロックの行番号を `/` でつないだもの。 */
  #blocks = '';
  /** ライブラリの相互参照の表と、ラベルに null を書いたときの項目。 */
  #xref: Variables | undefined;
  #pending: { name: string; entry: unknown } | undefined;
  #anonymousWritten = false;
  #collision: string | undefined;

  /** 表を見張り始める。見張っている間は、何もしない。`evaluate` は、ライブラリの式の評価器。 */
  watch(variables: Variables, evaluate: Evaluate, xref?: Variables): void {
    if (this.#variables !== undefined) {
      return;
    }
    this.#variables = variables;
    this.#evaluate = evaluate;
    this.#xref = xref;
    for (const [name, value] of Object.entries(variables)) {
      this.#add(name, value);
    }
    // 表に無い名前への書き込みは、プロトタイプの `set` に来る。そこで、書き込みの分かるプロパティにする。
    Object.setPrototypeOf(variables, new Proxy({}, {
      set: (_, name, value) => {
        this.#add(String(name), value);
        return true;
      },
    }));
  }

  /**
   * 命令の `lens` の中の関数を、呼ばれたことの分かる関数に替える。
   *
   * ライブラリは、命令を行を読むときと 1 パス目の毎回に読み直すが、2 パス目に使うのがどのときの関数かは、命令による
   * （`LD A,(X)` では、行を読んだとき）。呼ばれたときに、その行のものとして覚えれば、間違えない。
   */
  watchReaders(lens: unknown): void {
    if (!Array.isArray(lens)) {
      return;
    }
    for (const [at, item] of (lens as unknown[]).entries()) {
      if (typeof item === 'function') {
        const reader = item as OperandReader;
        lens[at] = (variables: Variables): unknown => {
          const position = this.#addresses.length - 1;
          const calls = this.#calls.get(position) ?? [];
          this.#calls.set(position, calls);
          calls.push({ read: reader, moment: this.#moment });
          return reader(variables);
        };
      }
    }
  }

  /** 見張り始めたか。 */
  get isWatching(): boolean {
    return this.#variables !== undefined;
  }

  get evaluate(): Evaluate {
    return this.#evaluate!;
  }

  /** 1 パス目の最後の回の、最初の行の通し番号。 */
  get lastFirstPass(): number {
    return this.#passes.at(-2) ?? 0;
  }

  /** 2 パス目の、最初の行の通し番号。 */
  get secondPass(): number {
    return this.#passes.at(-1) ?? 0;
  }

  /** ソースの名前とブロックの配列の、両方に使われた名前（`__5`）。あれば、値もブロックも壊れている。 */
  get collision(): string | undefined {
    return this.#collision;
  }

  /** ライブラリが匿名ラベルの名前を書き換えたか。 */
  get anonymousWritten(): boolean {
    return this.#anonymousWritten;
  }

  /** ブロックの配列に使った名前か。 */
  usesBlockName(name: string): boolean {
    return this.#blockNames.has(name);
  }

  /** 見た行の数。 */
  get length(): number {
    return this.#addresses.length;
  }

  addressAt(position: number): unknown {
    return this.#addresses[position];
  }

  /** その行を見始めた時。最後の行より後ろなら、今。 */
  startOf(position: number): number {
    return this.#starts[position] ?? this.#moment;
  }

  /** その時の、名前の値。表に無ければ undefined。 */
  valueAt(name: string, moment: number): unknown {
    const history = this.#histories.get(name);
    return history?.values[countBelow(history.moments, moment) - 1];
  }

  /**
   * その行で、ライブラリが呼んだ関数。呼んだ時の値は、行を見始めたときと違うことがある（名前の無いラベル `:` の行では、
   * 呼ぶ直前に `ANON_PREV_1` を書き換える）。
   */
  callsAt(position: number): readonly ReaderCall[] {
    return this.#calls.get(position) ?? [];
  }

  /** 今の行までに定義してあって、今の行から見える名前か（1 回目のパスで使う）。 */
  isDefined(name: string): boolean {
    if (this.#globals.has(name)) {
      return true;
    }
    const variables = this.#variables ?? {};
    for (let blocks = this.#blocks; blocks !== ''; blocks = blocks.slice(0, Math.max(0, blocks.lastIndexOf('/')))) {
      const names = variables[`__${blocks}`];
      if (Array.isArray(names) && names.includes(name)) {
        return true;
      }
    }
    return false;
  }

  /** 名前を表に入れる。`名前$`・`10/名前` は、ライブラリが内部で使うものなので、値は記録しない。 */
  #add(name: string, value: unknown): void {
    const common = { configurable: true, enumerable: true };
    const write = (next: unknown): void => {
      // 外部名には $ や / も使える。内部の名前と見分ける前に、宣言した名前全体を覚える。
      if (next === null) {
        if (!this.#isWrittenInRow(name)) {
          this.#globals.add(name);
        } else if (this.#xref !== undefined) {
          this.#pending = { name, entry: this.#xref[name] };
        }
      }
      if (name.endsWith('$$seg')) {
        return;
      } else if (name.endsWith('$')) {
        if (next !== null && !name.includes('/')) {
          this.#globals.add(name.slice(0, -1));
        }
      } else if (name.includes('/') && !name.startsWith('__')) {
        if (next !== null) {
          this.#export(name.slice(name.lastIndexOf('/') + 1));
        }
      } else {
        this.#write(name, next);
      }
    };
    let current = value;
    Object.defineProperty(this.#variables, name, {
      ...common,
      get: () => current,
      set: (next: unknown) => {
        current = next;
        write(next);
      },
    });
    write(value);
  }

  /** `10/名前` への書き込み。同じ行で、先に `名前` へ書いていれば、`@` を付けた定義。 */
  #export(name: string): void {
    if (this.#isWrittenInRow(name)) {
      this.#globals.add(name);
    }
  }

  /** 今の行で、もう書き込んだ名前か。 */
  #isWrittenInRow(name: string): boolean {
    const last = this.#histories.get(name)?.moments.at(-1);
    return last !== undefined && last >= (this.#starts.at(-1) ?? 0);
  }

  #write(name: string, value: unknown): void {
    if (name === '_PC') {
      // ラベルの番地を null で上書きした後、EQU・=・:=・.SET は xref の項目を入れ替える。.EXTERN はそのまま。
      if (this.#pending !== undefined) {
        const { name, entry } = this.#pending;
        if (this.#xref?.[name] === entry) {
          this.#globals.add(name);
        }
        this.#pending = undefined;
      }
      this.#addresses.push(value);
      this.#starts.push(this.#moment);
      return;
    }
    if (name === '__blocks') {
      this.#blocks = (JSON.parse(String(value)) as unknown[]).join('/');
      return;
    }
    if (name === 'ANON_PREV_2' && Array.isArray(value)) {
      this.#anonymousWritten = true;
    }
    if (name === '__PRAGMAS') {
      this.#passes.push(this.#addresses.length);
    } else if (Array.isArray(value) && /^__\d/.test(name)) {
      this.#blocks = name.slice(2);
      this.#blockNames.add(name);
      if (this.#histories.has(name)) {
        this.#collision ??= name;
      }
      return;
    } else if (this.#blockNames.has(name)) {
      this.#collision ??= name;
    }
    let history = this.#histories.get(name);
    if (history === undefined) {
      history = { moments: [], values: [] };
      this.#histories.set(name, history);
    }
    history.moments.push(this.#moment++);
    history.values.push(value);
  }
}

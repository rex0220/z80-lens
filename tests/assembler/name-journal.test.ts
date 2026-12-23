import { describe, expect, it } from 'vitest';
import { countBelow, NameJournal } from '../../src/assembler/name-journal';
import type { Variables } from '../../src/assembler/name-journal';

// 名前の表への書き込みの記録（docs/architecture.md AN-10）。ライブラリの書き込み方は asm80-library.test.ts。

const evaluate = (): unknown => undefined;

/** ライブラリと同じ順に書き込む表。 */
function start(): { journal: NameJournal; variables: Variables } {
  const variables: Variables = { __PRAGMAS: [], _PC: 0, X: 1 };
  const journal = new NameJournal();
  journal.watch(variables, evaluate);
  return { journal, variables };
}

describe('countBelow', () => {
  it('limit より小さいものの数', () => {
    expect([0, 1, 2, 3, 4, 9].map((limit) => countBelow([1, 3, 3, 5], limit))).toEqual([0, 0, 1, 1, 3, 4]);
    expect(countBelow([], 1)).toBe(0);
  });
});

describe('NameJournal', () => {
  it('その時の値を返す。行を見始めたときは、前の行まで', () => {
    const { journal, variables } = start();
    variables['_PC'] = 5; // 行 1
    variables['X'] = 2;
    variables['NEW'] = 'a';
    variables['X'] = 3;
    variables['_PC'] = 6; // 行 2
    delete variables['NEW'];
    variables['NEW'] = 'b';
    variables['_PC'] = 7; // 行 3
    const before = (name: string): unknown[] => [0, 1, 2, 3, 4].map((position) => journal.valueAt(name, journal.startOf(position)));
    expect(before('X')).toEqual([undefined, 1, 3, 3, 3]);
    expect(before('NEW')).toEqual([undefined, undefined, 'a', 'b', 'b']);
    expect([1, 2, 3].map((later) => journal.valueAt('X', journal.startOf(1) + later))).toEqual([2, 2, 3]);
    expect([0, 1, 2, 3, 4].map((position) => journal.addressAt(position))).toEqual([0, 5, 6, 7, undefined]);
    expect(journal.length).toBe(4);
    expect(journal.valueAt('OTHER', journal.startOf(3))).toBeUndefined();
  });

  it('表は、見張っていないときと同じに読み書きできる', () => {
    const { variables } = start();
    variables['L$'] = 4;
    variables['10/L'] = 5;
    variables['10/L'] = 6;
    variables['L'] = 7;
    expect(Object.entries(variables)).toEqual([['__PRAGMAS', []], ['_PC', 0], ['X', 1], ['L$', 4], ['10/L', 6], ['L', 7]]);
    expect(delete variables['10/L'] && Object.hasOwn(variables, '10/L')).toBe(false);
    expect([variables['NONE'], 'NONE' in variables, String(variables)]).toEqual([undefined, false, '[object Object]']);
  });

  it('パスの初めの位置を覚える。2 度目からの watch は、何もしない', () => {
    const { journal, variables } = start();
    for (let pass = 0; pass < 3; pass++) {
      variables['__PRAGMAS'] = [];
      variables['_PC'] = 0;
      journal.watch(variables, evaluate);
      variables['_PC'] = 1;
    }
    expect([journal.lastFirstPass, journal.secondPass, journal.length]).toEqual([3, 5, 7]);
    const idle = new NameJournal();
    expect([idle.isWatching, idle.lastFirstPass, idle.secondPass, idle.length, journal.isWatching]).toEqual([false, 0, 0, 0, true]);
  });

  it('命令の関数は、呼ばれた行のものとして、呼ばれた時も覚える', () => {
    const { journal, variables } = start();
    const reader = (table: Variables): unknown => table['X'];
    const lens: unknown[] = [0x3A, reader, null];
    journal.watchReaders(lens);
    journal.watchReaders(undefined);
    variables['_PC'] = 1;
    const wrapped = lens[1] as typeof reader;
    const first = wrapped(variables);
    variables['X'] = 2;
    expect([first, wrapped(variables), lens[0], lens[2]]).toEqual([1, 2, 0x3A, null]);
    expect([0, 1].map((position) => journal.callsAt(position).map(({ read, moment }) => [read, journal.valueAt('X', moment)]))).toEqual([[], [[reader, 1], [reader, 2]]]);
  });

  it('今の行から見える名前は、外の名前と、開いているブロックの名前', () => {
    const { journal, variables } = start();
    const names = (): string[] => ['X', 'G', 'A', 'B', 'E', 'Q', 'P', '__10', '__G'].filter((name) => journal.isDefined(name));
    expect(names()).toEqual([]);
    variables['X$'] = 0; // 外の名前
    variables['G$'] = 0;
    variables['__G$'] = 0;
    variables['G'] = undefined; // 値が無くなっても
    variables['E'] = null; // .EXTERN
    variables['__10'] = [];
    (variables['__10'] as string[]).push('A');
    variables['_PC'] = 1;
    variables['10/A'] = 7; // 外の値をしまう
    variables['10/A$'] = 1;
    variables['A'] = 1;
    variables['A'] = null; // 値の決まらない EQU
    expect(names()).toEqual(['X', 'G', 'A', 'E', '__G']);
    variables['__10/20'] = [];
    (variables['__10/20'] as string[]).push('B');
    expect(names()).toEqual(['X', 'G', 'A', 'B', 'E', '__G']);
    variables['_PC'] = 2;
    variables['10/20/P'] = 2; // `@` を付けた名前。後ろでもう 1 度書く
    variables['10/20/P$'] = 2;
    variables['P'] = 2;
    expect(names()).toEqual(['X', 'G', 'A', 'B', 'E', '__G']);
    variables['10/20/P'] = 2;
    expect(names()).toEqual(['X', 'G', 'A', 'B', 'E', 'P', '__G']);
    variables['__blocks'] = '["10"]';
    expect(names()).toEqual(['X', 'G', 'A', 'E', 'P', '__G']);
    variables['__blocks'] = '[]';
    expect(names()).toEqual(['X', 'G', 'E', 'P', '__G']);
    variables['__10'] = []; // 同じ行のブロックに、もう 1 度入る（`.REPT`）
    expect(names()).toEqual(['X', 'G', 'E', 'P', '__G']);
    expect(new NameJournal().isDefined('X')).toBe(false);
  });

  it('ソースの名前とブロックの配列が、同じ名前に入れば分かる', () => {
    const { journal, variables } = start();
    variables['__5'] = 42;
    variables['__5'] = 43;
    variables['__6'] = [];
    variables['__6'] = [];
    variables['__X'] = 1;
    variables['__X'] = [];
    expect(journal.collision).toBeUndefined();
    variables['__6'] = 1;
    variables['__5'] = [];
    expect(journal.collision).toBe('__6');
  });
});

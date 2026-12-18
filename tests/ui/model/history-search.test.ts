import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { SourceMap } from '../../../src/assembler';
import type { RegisterTarget } from '../../../src/core';
import { en } from '../../../src/ui/i18n/en';
import { ja } from '../../../src/ui/i18n/ja';
import {
  SEARCH_FLAGS,
  SEARCH_KINDS,
  SEARCH_REGISTERS,
  buildSearchControls,
  describeSearchDraftError,
  parseSearchDraft,
  registerTargetLabel,
  searchKindBlocked,
} from '../../../src/ui/model/history-search';
import type { SearchDraft, SearchDraftError, SearchSource } from '../../../src/ui/model/history-search';
import type { HistorySnapshot } from '../../../src/ui/model/history-view';

// 履歴の検索の欄の部品（docs/architecture.md S2a-5 (d)）。

const SOURCE = [
  '        ORG  0x0000', // 1
  '        LD   A,1', // 2 → 0x0000
  '; コメント', // 3
  '        LD   B,2', // 4 → 0x0002
  'VALUE   EQU  5', // 5
  '        DB   1,2', // 6 → 0x0004（データ）
  '        HALT', // 7 → 0x0006
].join('\n');

async function sourceMapOf(source: string): Promise<SourceMap> {
  const result = await createAsm80Adapter().assemble(source);
  if (!result.ok) {
    throw new Error('assemble failed');
  }
  return result.program.sourceMap;
}

const DRAFT: SearchDraft = {
  kind: 'pc',
  address: '',
  line: '',
  access: 'write',
  start: '',
  end: '',
  direction: 'out',
  port: '',
  interrupt: 'INT',
  register: 'A',
};

const NO_SOURCE: SearchSource = { sourceMap: undefined, dirty: false, hex: false };

function draft(patch: Partial<SearchDraft>): SearchDraft {
  return { ...DRAFT, ...patch };
}

describe('parseSearchDraft: PC（番地）', () => {
  it('メモリのダンプと同じ書き方の番地', () => {
    for (const text of ['0100', '0x0100', '$0100', '0100h', ' 100 ']) {
      expect(parseSearchDraft(draft({ kind: 'pc', address: text }), NO_SOURCE)).toEqual({
        ok: true,
        query: { kind: 'pc', address: 0x0100 },
      });
    }
    expect(parseSearchDraft(draft({ kind: 'pc', address: 'FFFF' }), NO_SOURCE)).toEqual({
      ok: true,
      query: { kind: 'pc', address: 0xFFFF },
    });
  });

  it('読めない番地', () => {
    for (const text of ['', 'xyz', '10000', '-1']) {
      expect(parseSearchDraft(draft({ kind: 'pc', address: text }), NO_SOURCE)).toEqual({
        ok: false,
        error: 'address',
      });
    }
  });
});

describe('parseSearchDraft: PC（ソースの行）', () => {
  it('その行の命令の番地（ブレークポイントと同じ決まり）', async () => {
    const source: SearchSource = { sourceMap: await sourceMapOf(SOURCE), dirty: false, hex: false };
    const expected: readonly (readonly [string, number])[] = [
      ['2', 0x0000],
      [' 4 ', 0x0002],
      ['7', 0x0006],
      ['007', 0x0006],
    ];
    for (const [line, address] of expected) {
      expect(parseSearchDraft(draft({ kind: 'line', line }), source)).toEqual({
        ok: true,
        query: { kind: 'pc', address },
      });
    }
  });

  it('命令の無い行（ORG・コメント・EQU・DB・ソースの外）', async () => {
    const source: SearchSource = { sourceMap: await sourceMapOf(SOURCE), dirty: false, hex: false };
    for (const line of ['1', '3', '5', '6', '8', '9999999']) {
      expect(parseSearchDraft(draft({ kind: 'line', line }), source)).toEqual({ ok: false, error: 'lineNoCode' });
    }
  });

  it('1 以上の整数（7 桁まで）でなければ読めない', async () => {
    const source: SearchSource = { sourceMap: await sourceMapOf(SOURCE), dirty: false, hex: false };
    for (const line of ['', '0', '-1', '1.5', 'abc', '2a', '0x2', '12345678']) {
      expect(parseSearchDraft(draft({ kind: 'line', line }), source)).toEqual({ ok: false, error: 'line' });
    }
  });

  it('書き換えてアセンブルしていない・何も載っていないなら、行では探せない（番号の誤りを先に出す）', async () => {
    const sourceMap = await sourceMapOf(SOURCE);
    expect(parseSearchDraft(draft({ kind: 'line', line: '2' }), { sourceMap, dirty: true, hex: false })).toEqual({
      ok: false,
      error: 'lineDirty',
    });
    expect(parseSearchDraft(draft({ kind: 'line', line: '2' }), NO_SOURCE)).toEqual({
      ok: false,
      error: 'lineDirty',
    });
    expect(parseSearchDraft(draft({ kind: 'line', line: 'x' }), { sourceMap, dirty: true, hex: false })).toEqual({
      ok: false,
      error: 'line',
    });
  });

  it('ほかの種類は、行も dirty も見ない', () => {
    expect(
      parseSearchDraft(draft({ kind: 'pc', address: '0002', line: 'x' }), { sourceMap: undefined, dirty: true, hex: false }),
    ).toEqual({ ok: true, query: { kind: 'pc', address: 0x0002 } });
  });

  it('Intel HEX が載っていれば、行では探せない（番号の誤りを先に、dirty より先に出す）', async () => {
    const sourceMap = await sourceMapOf(SOURCE);
    const hexSources: readonly SearchSource[] = [
      { sourceMap: undefined, dirty: false, hex: true },
      { sourceMap: undefined, dirty: true, hex: true },
      // 型の上では起きないが、対応があっても HEX を先に見る。
      { sourceMap, dirty: false, hex: true },
    ];
    for (const source of hexSources) {
      expect(parseSearchDraft(draft({ kind: 'line', line: '2' }), source)).toEqual({ ok: false, error: 'lineHex' });
      expect(parseSearchDraft(draft({ kind: 'line', line: '0' }), source)).toEqual({ ok: false, error: 'line' });
    }
    expect(parseSearchDraft(draft({ kind: 'pc', address: '0100' }), hexSources[0] ?? NO_SOURCE)).toEqual({
      ok: true,
      query: { kind: 'pc', address: 0x0100 },
    });
  });

  it('ソースの無いモード（CP/M モード）では、行では探せない（番号の誤りを先に。HEX・dirty より先に出す）', async () => {
    const sourceMap = await sourceMapOf(SOURCE);
    const sources: readonly SearchSource[] = [
      { sourceMap: undefined, dirty: false, hex: false, noSource: true },
      { sourceMap: undefined, dirty: true, hex: false, noSource: true },
      // 型の上では起きないが、HEX や対応があっても、ソースの無いモードを先に見る。
      { sourceMap: undefined, dirty: false, hex: true, noSource: true },
      { sourceMap, dirty: false, hex: false, noSource: true },
    ];
    for (const source of sources) {
      expect(parseSearchDraft(draft({ kind: 'line', line: '2' }), source)).toEqual({ ok: false, error: 'lineNoSource' });
      expect(parseSearchDraft(draft({ kind: 'line', line: '0' }), source)).toEqual({ ok: false, error: 'line' });
    }
    expect(parseSearchDraft(draft({ kind: 'pc', address: 'D003' }), sources[0] ?? NO_SOURCE)).toEqual({
      ok: true,
      query: { kind: 'pc', address: 0xD003 },
    });
    // ソースのあるモード（false・省いたとき）は、今までどおり。
    for (const noSource of [false, undefined]) {
      expect(parseSearchDraft(draft({ kind: 'line', line: '2' }), { sourceMap, dirty: false, hex: false, noSource })).toEqual({
        ok: true,
        query: { kind: 'pc', address: 0x0000 },
      });
      expect(parseSearchDraft(draft({ kind: 'line', line: '2' }), { sourceMap: undefined, dirty: false, hex: true, noSource })).toEqual({
        ok: false,
        error: 'lineHex',
      });
    }
  });
});

describe('searchKindBlocked', () => {
  it('HEX が載っているときの、ソースの行だけを止める', () => {
    for (const kind of SEARCH_KINDS) {
      expect(searchKindBlocked(kind, true)).toBe(kind === 'line' ? 'lineHex' : undefined);
      expect(searchKindBlocked(kind, false)).toBeUndefined();
      expect(searchKindBlocked(kind, true, false)).toBe(kind === 'line' ? 'lineHex' : undefined);
      expect(searchKindBlocked(kind, false, false)).toBeUndefined();
    }
  });

  it('ソースの無いモード（CP/M モード）でも、ソースの行だけを止める。理由は、HEX より先', () => {
    for (const kind of SEARCH_KINDS) {
      expect(searchKindBlocked(kind, false, true)).toBe(kind === 'line' ? 'lineNoSource' : undefined);
      expect(searchKindBlocked(kind, true, true)).toBe(kind === 'line' ? 'lineNoSource' : undefined);
    }
  });
});

describe('parseSearchDraft: メモリ・I/O・割り込み・レジスタ', () => {
  it('メモリ: 読み出しか書き込み、範囲（終わりが空なら 1 番地）', () => {
    expect(parseSearchDraft(draft({ kind: 'memory', access: 'write', start: '8000', end: '' }), NO_SOURCE)).toEqual({
      ok: true,
      query: { kind: 'memory', access: 'write', start: 0x8000, end: 0x8000 },
    });
    expect(
      parseSearchDraft(draft({ kind: 'memory', access: 'read', start: '$4000', end: '0x40FF' }), NO_SOURCE),
    ).toEqual({ ok: true, query: { kind: 'memory', access: 'read', start: 0x4000, end: 0x40FF } });
  });

  it('メモリ: 読めない範囲は Watchpoint と同じ理由', () => {
    const cases: readonly (readonly [string, string, SearchDraftError])[] = [
      ['', '', 'start'],
      ['zz', '8000', 'start'],
      ['8000', 'zz', 'end'],
      ['8001', '8000', 'order'],
    ];
    for (const [start, end, error] of cases) {
      expect(parseSearchDraft(draft({ kind: 'memory', start, end }), NO_SOURCE)).toEqual({ ok: false, error });
    }
  });

  it('I/O: 入力か出力、ポートは 2 桁までの 16 進', () => {
    expect(parseSearchDraft(draft({ kind: 'io', direction: 'in', port: '11' }), NO_SOURCE)).toEqual({
      ok: true,
      query: { kind: 'io', direction: 'in', port: 0x11 },
    });
    expect(parseSearchDraft(draft({ kind: 'io', direction: 'out', port: '0x10' }), NO_SOURCE)).toEqual({
      ok: true,
      query: { kind: 'io', direction: 'out', port: 0x10 },
    });
    for (const port of ['', '100', 'g']) {
      expect(parseSearchDraft(draft({ kind: 'io', port }), NO_SOURCE)).toEqual({ ok: false, error: 'port' });
    }
  });

  it('割り込み: INT・NMI・両方', () => {
    for (const interrupt of ['INT', 'NMI', 'both'] as const) {
      expect(parseSearchDraft(draft({ kind: 'interrupt', interrupt }), NO_SOURCE)).toEqual({
        ok: true,
        query: { kind: 'interrupt', interrupt },
      });
    }
  });

  it('レジスタ・フラグ: 選んだもの', () => {
    for (const target of [...SEARCH_REGISTERS, ...SEARCH_FLAGS]) {
      expect(parseSearchDraft(draft({ kind: 'register', register: target }), NO_SOURCE)).toEqual({
        ok: true,
        query: { kind: 'register', target },
      });
    }
  });
});

describe('選択肢', () => {
  it('条件の種類の並び', () => {
    expect(SEARCH_KINDS).toEqual(['pc', 'line', 'memory', 'io', 'interrupt', 'register']);
  });

  it('レジスタとフラグは、探せるもの 19 種をすべて並べる', () => {
    const all: readonly RegisterTarget[] = [
      'A', 'B', 'C', 'D', 'E', 'H', 'L', 'BC', 'DE', 'HL', 'IX', 'IY', 'SP',
      'flag-S', 'flag-Z', 'flag-H', 'flag-PV', 'flag-N', 'flag-C',
    ];
    expect([...SEARCH_REGISTERS, ...SEARCH_FLAGS]).toEqual(all);
  });

  it('選択肢の名前は Z80 の表記', () => {
    expect([...SEARCH_REGISTERS, ...SEARCH_FLAGS].map(registerTargetLabel)).toEqual([
      'A', 'B', 'C', 'D', 'E', 'H', 'L', 'BC', 'DE', 'HL', 'IX', 'IY', 'SP',
      'S', 'Z', 'H', 'P/V', 'N', 'C',
    ]);
  });
});

describe('describeSearchDraftError', () => {
  it('番地と行は検索の文、範囲とポートは Watchpoint と同じ文（日英）', () => {
    for (const messages of [ja, en]) {
      for (const error of ['address', 'line', 'lineHex', 'lineDirty', 'lineNoSource', 'lineNoCode'] as const) {
        expect(describeSearchDraftError(error, messages)).toBe(messages.historySearch.draftErrors[error]);
      }
      for (const error of ['start', 'end', 'order', 'port'] as const) {
        expect(describeSearchDraftError(error, messages)).toBe(messages.watchpoints.draftErrors[error]);
      }
    }
    expect(describeSearchDraftError('lineDirty', ja)).toBe(
      'ソースを書き換えた後は、行では探せません。Assemble してから探してください。',
    );
    expect(describeSearchDraftError('address', en)).toBe('Enter the address in hexadecimal (0000–FFFF).');
    expect(describeSearchDraftError('lineHex', ja)).toBe(
      'Intel HEX を載せているので、ソースの行では探せません（PC の番地で探せます）。',
    );
    expect(describeSearchDraftError('lineHex', en)).toBe(
      'Intel HEX is loaded, so you cannot search by source line (search by PC address instead).',
    );
    // CP/M モードには、エディタも Assemble も Intel HEX の読み込みも無い。その言葉を出さない。
    expect(describeSearchDraftError('lineNoSource', ja)).toBe(
      'CP/M モードにはソースが無いので、ソースの行では探せません（PC の番地で探せます）。',
    );
    expect(describeSearchDraftError('lineNoSource', en)).toBe(
      'CP/M mode has no source, so you cannot search by source line (search by PC address instead).',
    );
  });
});

describe('buildSearchControls', () => {
  const t = ja.historySearch.unavailable;

  function history(position: number, length: number, recording = true): HistorySnapshot {
    return { recording, capacity: 10_000, length, position };
  }

  it('実行中・記録を切っている・空なら、どちらも押せない（その順に理由を選ぶ）', () => {
    expect(buildSearchControls(history(3, 5), true, t)).toEqual({ backward: t.running, forward: t.running });
    expect(buildSearchControls(history(0, 0, false), true, t)).toEqual({ backward: t.running, forward: t.running });
    expect(buildSearchControls(history(0, 0, false), false, t)).toEqual({
      backward: t.notRecording,
      forward: t.notRecording,
    });
    expect(buildSearchControls(history(0, 0), false, t)).toEqual({ backward: t.empty, forward: t.empty });
  });

  it('前は位置 2 から（位置 1 の前の位置 0 にはステップが無い）、次は最新でないとき', () => {
    expect(buildSearchControls(history(0, 5), false, t)).toEqual({ backward: t.noEarlier, forward: undefined });
    expect(buildSearchControls(history(1, 5), false, t)).toEqual({ backward: t.noEarlier, forward: undefined });
    expect(buildSearchControls(history(2, 5), false, t)).toEqual({ backward: undefined, forward: undefined });
    expect(buildSearchControls(history(4, 5), false, t)).toEqual({ backward: undefined, forward: undefined });
    expect(buildSearchControls(history(5, 5), false, t)).toEqual({ backward: undefined, forward: t.noLater });
  });

  it('記録が 1 件で最新にいると、どちらも押せず、理由はそれぞれ', () => {
    expect(buildSearchControls(history(1, 1), false, t)).toEqual({ backward: t.noEarlier, forward: t.noLater });
  });

  it('種類そのもので探せないなら、その理由をどちらにも出す（実行中・空・位置より先）', () => {
    const reason = describeSearchDraftError('lineHex', ja);
    for (const [snapshot, running] of [
      [history(3, 5), false],
      [history(3, 5), true],
      [history(0, 0, false), false],
      [history(0, 0), false],
      [history(1, 1), false],
    ] as const) {
      expect(buildSearchControls(snapshot, running, t, reason)).toEqual({ backward: reason, forward: reason });
    }
    expect(buildSearchControls(history(3, 5), false, t, undefined)).toEqual({ backward: undefined, forward: undefined });
  });

  it('英語の理由', () => {
    expect(buildSearchControls(history(0, 0), false, en.historySearch.unavailable)).toEqual({
      backward: 'Nothing recorded yet.',
      forward: 'Nothing recorded yet.',
    });
  });
});

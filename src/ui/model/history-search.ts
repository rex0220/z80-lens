// 履歴の検索の欄: 入力から探す条件を作る、押せるかどうかと理由（docs/architecture.md S2a-5 (d)）。
//
// 探すのは Workbench（`searchHistory`）。ここは、その部品（React にも DOM にも依存しない）。

import type { SourceMap } from '../../assembler';
import type { HistoryQuery, RegisterTarget } from '../../core';
import type { Messages } from '../i18n';
import { breakpointAddressOfLine } from './code-view';
import type { HistorySnapshot } from './history-view';
import { parseAddressInput } from './memory-view';
import { parseAddressRange, parsePortInput } from './watchpoints';

/** 探す向き。`'backward'` は「前を探す」（過去へ）、`'forward'` は「次を探す」（最新へ）。 */
export type SearchDirection = 'backward' | 'forward';

/**
 * `Workbench.searchHistory` の結果。
 *
 * - `'moved'`: 当たった位置へ移った
 * - `'notFound'`: 当たらなかった（位置は動かしていない）
 * - `'unavailable'`: 探せない（実行中・記録を切っている・履歴が空）
 */
export type HistorySearchResult = 'moved' | 'notFound' | 'unavailable';

/**
 * 欄で選ぶ条件の種類。`HistoryQuery` の種類に加えて、PC をソースの行で指定する `'line'`
 * （探すときは、その行の命令の番地の `'pc'` になる）。
 */
export type SearchKind = 'pc' | 'line' | 'memory' | 'io' | 'interrupt' | 'register';

/** 欄の選択肢の並び。 */
export const SEARCH_KINDS: readonly SearchKind[] = ['pc', 'line', 'memory', 'io', 'interrupt', 'register'];

/** 変化を探せるレジスタ（選択肢の並び）。 */
export const SEARCH_REGISTERS: readonly RegisterTarget[] = [
  'A', 'B', 'C', 'D', 'E', 'H', 'L', 'BC', 'DE', 'HL', 'IX', 'IY', 'SP',
];

/** 変化を探せるフラグ（選択肢の並び）。 */
export const SEARCH_FLAGS: readonly RegisterTarget[] = [
  'flag-S', 'flag-Z', 'flag-H', 'flag-PV', 'flag-N', 'flag-C',
];

/** 選択肢に出す名前（Z80 の表記。日英で同じ）。フラグは `S`・`P/V` など。 */
export function registerTargetLabel(target: RegisterTarget): string {
  if (target === 'flag-PV') {
    return 'P/V';
  }
  return target.startsWith('flag-') ? target.slice('flag-'.length) : target;
}

/** 欄の入力（そのままの文字列と選択）。 */
export interface SearchDraft {
  readonly kind: SearchKind;
  /** PC: 番地（`0100`・`0x0100`・`$0100`・`0100h`）。 */
  readonly address: string;
  /** ソースの行（1 始まりの 10 進）。 */
  readonly line: string;
  /** メモリ: 読み出しか書き込み（検索は 2 択。S2a-10 の「設計の中で決めたこと」）。 */
  readonly access: 'read' | 'write';
  /** メモリ: 始めの番地。 */
  readonly start: string;
  /** メモリ: 終わりの番地。空なら 1 番地（始めと同じ）。 */
  readonly end: string;
  /** I/O: 入力か出力。 */
  readonly direction: 'in' | 'out';
  /** I/O: ポート（2 桁までの 16 進）。 */
  readonly port: string;
  readonly interrupt: 'INT' | 'NMI' | 'both';
  readonly register: RegisterTarget;
}

/**
 * 入力を読めなかった理由。
 *
 * - `'address'`: PC の番地が読めない
 * - `'line'`: 行の番号が読めない（1 以上の整数でない）
 * - `'lineDirty'`: ソースを書き換えてアセンブルしていない（何も載っていない）ので、行と番地が対応しない
 * - `'lineHex'`: Intel HEX が載っているので、行と番地の対応が無い（docs/architecture.md S2c1-4 (d)）
 * - `'lineNoSource'`: ソースの無いモード（CP/M モード）なので、行と番地の対応が無い
 * - `'lineNoCode'`: その行に命令が無い（コメント・`EQU`・`DB`・ソースの外など）
 * - `'start'` / `'end'` / `'order'` / `'port'`: Watchpoint の欄と同じ
 */
export type SearchDraftError =
  | 'address'
  | 'line'
  | 'lineDirty'
  | 'lineHex'
  | 'lineNoSource'
  | 'lineNoCode'
  | 'start'
  | 'end'
  | 'order'
  | 'port';

export type SearchDraftResult =
  | { readonly ok: true; readonly query: HistoryQuery }
  | { readonly ok: false; readonly error: SearchDraftError };

/** 読めなかった理由の文（範囲とポートは、Watchpoint の欄と同じ文）。 */
export function describeSearchDraftError(
  error: SearchDraftError,
  t: Pick<Messages, 'historySearch' | 'watchpoints'>,
): string {
  switch (error) {
    case 'address':
    case 'line':
    case 'lineDirty':
    case 'lineHex':
    case 'lineNoSource':
    case 'lineNoCode':
      return t.historySearch.draftErrors[error];
    case 'start':
    case 'end':
    case 'order':
    case 'port':
      return t.watchpoints.draftErrors[error];
  }
}

/** 行で指定するときに使う、載っているプログラムのこと。 */
export interface SearchSource {
  /** 載っているプログラムの、行と番地の対応（何も載っていなければ undefined）。 */
  readonly sourceMap: SourceMap | undefined;
  /** エディタのソースが、載っているプログラムのソースと違う（スナップショットの `dirty`）。 */
  readonly dirty: boolean;
  /** Intel HEX が載っている（行と番地の対応が無い）。 */
  readonly hex: boolean;
  /** ソースの無いモード（CP/M モード。エディタも Assemble も無い）。省けば、ソースのあるモード。 */
  readonly noSource?: boolean | undefined;
}

/**
 * 条件の種類そのもので探せない理由（探せるなら undefined）。ソースの無いモード（CP/M モード）と、
 * Intel HEX が載っているあいだ（docs/architecture.md S2c1-4 (d)）は、「ソースの行」で探せない。
 *
 * @param noSource ソースの無いモード（CP/M モード）か。こちらの理由を先に出す（Assemble も Intel HEX も無い）。
 */
export function searchKindBlocked(kind: SearchKind, hex: boolean, noSource = false): SearchDraftError | undefined {
  if (kind !== 'line') {
    return undefined;
  }
  return noSource ? 'lineNoSource' : hex ? 'lineHex' : undefined;
}

/** 行の番号の書き方（10 進。7 桁まで）。 */
const LINE_PATTERN = /^[0-9]{1,7}$/;

/** 入力から探す条件を作る。読めなければ、理由を返す。 */
export function parseSearchDraft(draft: SearchDraft, source: SearchSource): SearchDraftResult {
  switch (draft.kind) {
    case 'pc': {
      const address = parseAddressInput(draft.address);
      return address === undefined
        ? { ok: false, error: 'address' }
        : { ok: true, query: { kind: 'pc', address } };
    }
    case 'line': {
      const text = draft.line.trim();
      const line = LINE_PATTERN.test(text) ? Number(text) : 0;
      if (line < 1) {
        return { ok: false, error: 'line' };
      }
      // ソースの無いモードでは、「Assemble してから」と案内しない（エディタも Assemble も無い）。
      if (source.noSource === true) {
        return { ok: false, error: 'lineNoSource' };
      }
      // Intel HEX には、行と番地の対応が無い（エディタを出していても、こちらの理由を先に出す）。
      if (source.hex) {
        return { ok: false, error: 'lineHex' };
      }
      // ブレークポイントと同じく、書き換えてアセンブルしていないあいだは、行と番地が対応しない。
      if (source.dirty || source.sourceMap === undefined) {
        return { ok: false, error: 'lineDirty' };
      }
      const address = breakpointAddressOfLine(source.sourceMap, line);
      return address === undefined
        ? { ok: false, error: 'lineNoCode' }
        : { ok: true, query: { kind: 'pc', address } };
    }
    case 'memory': {
      const range = parseAddressRange(draft.start, draft.end);
      return range.ok
        ? { ok: true, query: { kind: 'memory', access: draft.access, start: range.start, end: range.end } }
        : range;
    }
    case 'io': {
      const port = parsePortInput(draft.port);
      return port === undefined
        ? { ok: false, error: 'port' }
        : { ok: true, query: { kind: 'io', direction: draft.direction, port } };
    }
    case 'interrupt':
      return { ok: true, query: { kind: 'interrupt', interrupt: draft.interrupt } };
    case 'register':
      return { ok: true, query: { kind: 'register', target: draft.register } };
  }
}

/** 検索のボタンを押せない理由（押せるなら undefined）。 */
export interface HistorySearchControls {
  /** 「前を探す」を押せない理由。 */
  readonly backward: string | undefined;
  /** 「次を探す」を押せない理由。 */
  readonly forward: string | undefined;
}

/**
 * 検索のボタンを押せるかと、押せない理由を決める。
 *
 * 探せるのは、止まっていて、記録していて、履歴が空でないとき。そのうえで、前へは位置 2 以上
 * （位置 1 の前は位置 0 で、ステップが無い）、次へは最新でないときだけ（今の位置そのものは見ない）。
 * 条件の種類そのもので探せないとき（`blocked`。`searchKindBlocked` の文）は、その理由を先に出す。
 */
export function buildSearchControls(
  history: HistorySnapshot,
  running: boolean,
  t: Messages['historySearch']['unavailable'],
  blocked?: string | undefined,
): HistorySearchControls {
  if (blocked !== undefined) {
    return { backward: blocked, forward: blocked };
  }
  const common = running
    ? t.running
    : !history.recording
      ? t.notRecording
      : history.length === 0
        ? t.empty
        : undefined;
  if (common !== undefined) {
    return { backward: common, forward: common };
  }
  return {
    backward: history.position > 1 ? undefined : t.noEarlier,
    forward: history.position < history.length ? undefined : t.noLater,
  };
}

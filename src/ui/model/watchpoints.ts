// Watchpoint の一覧: 入力の読み取り、同じ条件の判定、照合に渡す形、条件の文
// （docs/architecture.md S2a-5 (a)）。
//
// 一覧そのものは Workbench が持つ。ここは、その部品（React にも DOM にも依存しない）。

import { WatchSet } from '../../core';
import type { WatchTarget } from '../../core';
import type { Messages } from '../i18n';
import { hex16, hex8 } from './format';
import { parseAddressInput } from './memory-view';

/** 置ける Watchpoint の数（有効と無効の合計。要件）。 */
export const MAX_WATCHPOINTS = 16;

export interface Watchpoint {
  /** 一覧の中で変わらない番号（足すたびに増える。消しても使い直さない）。 */
  readonly id: number;
  readonly target: WatchTarget;
  readonly enabled: boolean;
}

/** `Workbench.addWatchpoint` の結果。 */
export type AddWatchpointResult = 'added' | 'full' | 'duplicate';

/** 足すための入力（画面の欄の、そのままの文字列と選択）。 */
export interface WatchDraft {
  readonly kind: WatchTarget['kind'];
  /** メモリ: 読み書きの種類。 */
  readonly access: 'read' | 'write' | 'readwrite';
  /** メモリ: 始めの番地（`4000`・`0x4000`・`$4000`・`4000h`）。 */
  readonly start: string;
  /** メモリ: 終わりの番地。空なら 1 番地（始めと同じ）。 */
  readonly end: string;
  /** I/O: 向き。 */
  readonly direction: 'in' | 'out' | 'both';
  /** I/O: ポート（2 桁までの 16 進。`10`・`0x10`・`$10`・`10h`）。 */
  readonly port: string;
  /** 割り込み: 種類。 */
  readonly interrupt: 'INT' | 'NMI' | 'both';
}

/** 入力を読めなかった理由。 */
export type WatchDraftError = 'start' | 'end' | 'order' | 'port';

export type WatchDraftResult =
  | { readonly ok: true; readonly target: WatchTarget }
  | { readonly ok: false; readonly error: WatchDraftError };

/** ポートの書き方（2 桁までの 16 進。番地と同じ前置き・後置きを使える）。 */
export function parsePortInput(text: string): number | undefined {
  const body = /^(?:0x|\$)?([0-9a-f]{1,2})h?$/i.exec(text.trim())?.[1];
  return body === undefined ? undefined : Number.parseInt(body, 16);
}

export type AddressRangeResult =
  | { readonly ok: true; readonly start: number; readonly end: number }
  | { readonly ok: false; readonly error: 'start' | 'end' | 'order' };

/**
 * 番地の範囲の入力（「始め」と「終わり」の欄）を読む。終わりが空なら 1 番地（始めと同じ）。
 * 履歴の検索の欄（`history-search.ts`）でも使う。
 */
export function parseAddressRange(startText: string, endText: string): AddressRangeResult {
  const start = parseAddressInput(startText);
  if (start === undefined) {
    return { ok: false, error: 'start' };
  }
  const end = endText.trim() === '' ? start : parseAddressInput(endText);
  if (end === undefined) {
    return { ok: false, error: 'end' };
  }
  if (start > end) {
    return { ok: false, error: 'order' };
  }
  return { ok: true, start, end };
}

/** 入力から条件を作る。読めなければ、理由を返す。 */
export function parseWatchDraft(draft: WatchDraft): WatchDraftResult {
  switch (draft.kind) {
    case 'memory': {
      const range = parseAddressRange(draft.start, draft.end);
      if (!range.ok) {
        return range;
      }
      return { ok: true, target: { kind: 'memory', access: draft.access, start: range.start, end: range.end } };
    }
    case 'io': {
      const port = parsePortInput(draft.port);
      if (port === undefined) {
        return { ok: false, error: 'port' };
      }
      return { ok: true, target: { kind: 'io', direction: draft.direction, port } };
    }
    case 'interrupt':
      return { ok: true, target: { kind: 'interrupt', interrupt: draft.interrupt } };
  }
}

/** 2 つの条件が同じか（一覧に同じものを 2 度置かない）。 */
export function sameWatchTarget(a: WatchTarget, b: WatchTarget): boolean {
  switch (a.kind) {
    case 'memory':
      return b.kind === 'memory' && a.access === b.access && a.start === b.start && a.end === b.end;
    case 'io':
      return b.kind === 'io' && a.direction === b.direction && a.port === b.port;
    case 'interrupt':
      return b.kind === 'interrupt' && a.interrupt === b.interrupt;
  }
}

/** 照合に渡す形: 有効なものだけを並べた `WatchSet` と、その並びの `id` と条件。 */
export interface CompiledWatchpoints {
  readonly set: WatchSet;
  /** `set` の並びの場所（`WatchHit.index`）から、Watchpoint の `id` を引く表。 */
  readonly ids: readonly number[];
  /** `set` の並びの場所から、条件を引く表。 */
  readonly targets: readonly WatchTarget[];
}

/** 有効なものが無ければ undefined（連続実行に Watchpoint を渡さない）。 */
export function compileWatchpoints(list: readonly Watchpoint[]): CompiledWatchpoints | undefined {
  const enabled = list.filter((watchpoint) => watchpoint.enabled);
  if (enabled.length === 0) {
    return undefined;
  }
  const targets = Object.freeze(enabled.map((watchpoint) => watchpoint.target));
  return Object.freeze({
    set: new WatchSet(targets),
    ids: Object.freeze(enabled.map((watchpoint) => watchpoint.id)),
    targets,
  });
}

/** 条件の文（一覧の 1 行）。 */
export function describeWatchTarget(target: WatchTarget, t: Messages['watchpoints']): string {
  switch (target.kind) {
    case 'memory': {
      const range =
        target.start === target.end
          ? `0x${hex16(target.start)}`
          : `0x${hex16(target.start)}–0x${hex16(target.end)}`;
      return t.memoryTarget(t.access[target.access], range);
    }
    case 'io':
      return t.ioTarget(t.direction[target.direction], `0x${hex8(target.port)}`);
    case 'interrupt':
      return t.interruptTarget(target.interrupt === 'both' ? t.interruptBoth : target.interrupt);
  }
}

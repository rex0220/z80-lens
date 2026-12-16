import { describe, expect, it } from 'vitest';
import type { WatchTarget } from '../../../src/core';
import { en } from '../../../src/ui/i18n/en';
import { ja } from '../../../src/ui/i18n/ja';
import {
  MAX_WATCHPOINTS,
  compileWatchpoints,
  describeWatchTarget,
  parsePortInput,
  parseWatchDraft,
  sameWatchTarget,
} from '../../../src/ui/model/watchpoints';
import type { WatchDraft, Watchpoint } from '../../../src/ui/model/watchpoints';

// Watchpoint の一覧の部品（docs/architecture.md S2a-5 (a)）。

const DRAFT: WatchDraft = {
  kind: 'memory',
  access: 'write',
  start: '',
  end: '',
  direction: 'out',
  port: '',
  interrupt: 'INT',
};

function memory(access: 'read' | 'write' | 'readwrite', start: number, end = start): WatchTarget {
  return { kind: 'memory', access, start, end };
}

describe('MAX_WATCHPOINTS', () => {
  it('要件のとおり 16 件', () => {
    expect(MAX_WATCHPOINTS).toBe(16);
  });
});

describe('parsePortInput', () => {
  it.each([
    ['10', 0x10],
    ['0x10', 0x10],
    ['$10', 0x10],
    ['10h', 0x10],
    [' 1f ', 0x1F],
    ['FF', 0xFF],
    ['0', 0x00],
  ])('%j は %i', (text, port) => {
    expect(parsePortInput(text)).toBe(port);
  });

  it.each(['', ' ', '100', '0x100', 'g', '0x', '-1', '1 0', '1.5'])('%j は読めない', (text) => {
    expect(parsePortInput(text)).toBeUndefined();
  });
});

describe('parseWatchDraft', () => {
  it('メモリ: 終わりが空なら 1 番地', () => {
    expect(parseWatchDraft({ ...DRAFT, start: '8000' })).toEqual({
      ok: true,
      target: memory('write', 0x8000),
    });
  });

  it('メモリ: 範囲。番地はメモリのダンプと同じ書き方', () => {
    expect(parseWatchDraft({ ...DRAFT, access: 'readwrite', start: '0x8000', end: '$80FF' })).toEqual({
      ok: true,
      target: memory('readwrite', 0x8000, 0x80FF),
    });
    expect(parseWatchDraft({ ...DRAFT, access: 'read', start: '4000h', end: '4000' })).toEqual({
      ok: true,
      target: memory('read', 0x4000),
    });
  });

  it.each<{ name: string; start: string; end: string; error: string }>([
    { name: '始めが空', start: '', end: '', error: 'start' },
    { name: '始めが読めない', start: 'xyz', end: '', error: 'start' },
    { name: '始めが 0xFFFF を越える', start: '10000', end: '', error: 'start' },
    { name: '終わりが読めない', start: '8000', end: 'zz', error: 'end' },
    { name: '始めが終わりより後', start: '8001', end: '8000', error: 'order' },
  ])('メモリ: $name なら $error', ({ start, end, error }) => {
    expect(parseWatchDraft({ ...DRAFT, start, end })).toEqual({ ok: false, error });
  });

  it('I/O: ポート', () => {
    expect(parseWatchDraft({ ...DRAFT, kind: 'io', direction: 'both', port: '0x11' })).toEqual({
      ok: true,
      target: { kind: 'io', direction: 'both', port: 0x11 },
    });
    expect(parseWatchDraft({ ...DRAFT, kind: 'io', port: '100' })).toEqual({ ok: false, error: 'port' });
    expect(parseWatchDraft({ ...DRAFT, kind: 'io', port: '' })).toEqual({ ok: false, error: 'port' });
  });

  it('割り込み: 入力の欄は使わない', () => {
    expect(parseWatchDraft({ ...DRAFT, kind: 'interrupt', interrupt: 'both', start: 'xyz' })).toEqual({
      ok: true,
      target: { kind: 'interrupt', interrupt: 'both' },
    });
  });

  it('種類に関係の無い欄は見ない', () => {
    expect(parseWatchDraft({ ...DRAFT, start: '8000', port: 'xyz' }).ok).toBe(true);
    expect(parseWatchDraft({ ...DRAFT, kind: 'io', port: '10', start: 'xyz' }).ok).toBe(true);
  });
});

describe('sameWatchTarget', () => {
  it('種類・読み書き・範囲・向き・ポート・割り込みの種類がすべて同じなら同じ', () => {
    expect(sameWatchTarget(memory('write', 0x8000), memory('write', 0x8000, 0x8000))).toBe(true);
    expect(sameWatchTarget(memory('write', 0x8000), memory('read', 0x8000))).toBe(false);
    expect(sameWatchTarget(memory('write', 0x8000), memory('write', 0x8000, 0x8001))).toBe(false);
    expect(sameWatchTarget(memory('write', 0x8000), memory('write', 0x8001))).toBe(false);
    expect(
      sameWatchTarget({ kind: 'io', direction: 'in', port: 0x10 }, { kind: 'io', direction: 'in', port: 0x10 }),
    ).toBe(true);
    expect(
      sameWatchTarget({ kind: 'io', direction: 'in', port: 0x10 }, { kind: 'io', direction: 'both', port: 0x10 }),
    ).toBe(false);
    expect(
      sameWatchTarget({ kind: 'io', direction: 'in', port: 0x10 }, { kind: 'io', direction: 'in', port: 0x11 }),
    ).toBe(false);
    expect(
      sameWatchTarget({ kind: 'interrupt', interrupt: 'NMI' }, { kind: 'interrupt', interrupt: 'NMI' }),
    ).toBe(true);
    expect(
      sameWatchTarget({ kind: 'interrupt', interrupt: 'NMI' }, { kind: 'interrupt', interrupt: 'both' }),
    ).toBe(false);
  });

  it('種類が違えば違う（番号が同じでも）', () => {
    expect(sameWatchTarget(memory('read', 0x0010), { kind: 'io', direction: 'in', port: 0x10 })).toBe(false);
    expect(sameWatchTarget({ kind: 'io', direction: 'in', port: 0x10 }, memory('read', 0x0010))).toBe(false);
    expect(sameWatchTarget({ kind: 'interrupt', interrupt: 'INT' }, memory('read', 0))).toBe(false);
  });
});

describe('compileWatchpoints', () => {
  const list: Watchpoint[] = [
    { id: 3, target: memory('write', 0x8000), enabled: true },
    { id: 5, target: memory('read', 0x9000), enabled: false },
    { id: 8, target: { kind: 'io', direction: 'out', port: 0x10 }, enabled: true },
  ];

  it('有効なものだけを、並びの順に、id と条件の表といっしょに', () => {
    const compiled = compileWatchpoints(list);
    expect(compiled?.set.size).toBe(2);
    expect(compiled?.ids).toEqual([3, 8]);
    expect(compiled?.targets).toEqual([memory('write', 0x8000), { kind: 'io', direction: 'out', port: 0x10 }]);
    expect(Object.isFrozen(compiled?.ids)).toBe(true);
    expect(Object.isFrozen(compiled?.targets)).toBe(true);
  });

  it('有効なものが無ければ undefined', () => {
    expect(compileWatchpoints([])).toBeUndefined();
    expect(compileWatchpoints(list.map((watchpoint) => ({ ...watchpoint, enabled: false })))).toBeUndefined();
  });
});

describe('describeWatchTarget', () => {
  it.each<{ target: WatchTarget; english: string; japanese: string }>([
    { target: memory('write', 0x8000), english: 'Write 0x8000', japanese: '書き込み 0x8000' },
    { target: memory('read', 0x0100, 0x01FF), english: 'Read 0x0100–0x01FF', japanese: '読み出し 0x0100–0x01FF' },
    { target: memory('readwrite', 0xFFFF), english: 'Read/write 0xFFFF', japanese: '読み書き 0xFFFF' },
    { target: { kind: 'io', direction: 'in', port: 0x01 }, english: 'In port 0x01', japanese: '入力 ポート 0x01' },
    { target: { kind: 'io', direction: 'out', port: 0x10 }, english: 'Out port 0x10', japanese: '出力 ポート 0x10' },
    { target: { kind: 'io', direction: 'both', port: 0xFF }, english: 'In/out port 0xFF', japanese: '入出力 ポート 0xFF' },
    { target: { kind: 'interrupt', interrupt: 'INT' }, english: 'Interrupt INT', japanese: '割り込み INT' },
    { target: { kind: 'interrupt', interrupt: 'NMI' }, english: 'Interrupt NMI', japanese: '割り込み NMI' },
    { target: { kind: 'interrupt', interrupt: 'both' }, english: 'Interrupt INT/NMI', japanese: '割り込み INT・NMI' },
  ])('$english / $japanese', ({ target, english, japanese }) => {
    expect(describeWatchTarget(target, en.watchpoints)).toBe(english);
    expect(describeWatchTarget(target, ja.watchpoints)).toBe(japanese);
  });
});

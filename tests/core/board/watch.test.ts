import { describe, expect, it } from 'vitest';
import { WatchSet } from '../../../src/core';
import type { InterruptKind, StepAccesses, StepStatus, WatchTarget } from '../../../src/core';
import {
  ACCESS_FETCH,
  ACCESS_IO_IN,
  ACCESS_IO_OUT,
  ACCESS_READ,
  ACCESS_WRITE,
  ACCESS_WRITE_ROM_PROTECTED,
  ACCESS_WRITE_UNMAPPED,
} from '../../../src/core/cpu/step-trace';

// Watchpoint の照合（docs/architecture.md S2a-3 (b)）。ここでは、作った記録で照合だけを確かめる。
// 連続実行との組み合わせは run-watch.test.ts。

/** アクセス 1 つ: [種類, 番地かポート, 値, 書こうとした値]。 */
type Access = readonly [kind: number, address: number, value: number, newValue?: number];

function step(
  accesses: readonly Access[],
  status: StepStatus = 'executed',
  interrupt: InterruptKind = 'INT',
): StepAccesses {
  return {
    accessKind: accesses.map(([kind]) => kind),
    accessAddress: accesses.map(([, address]) => address),
    accessValue: accesses.map(([, , value]) => value),
    accessNewValue: accesses.map(([, , , newValue]) => newValue ?? 0),
    accessCount: accesses.length,
    status,
    interrupt,
  };
}

function memory(access: 'read' | 'write' | 'readwrite', start: number, end = start): WatchTarget {
  return { kind: 'memory', access, start, end };
}

function io(direction: 'in' | 'out' | 'both', port: number): WatchTarget {
  return { kind: 'io', direction, port };
}

function interrupt(kind: 'INT' | 'NMI' | 'both'): WatchTarget {
  return { kind: 'interrupt', interrupt: kind };
}

const read = (address: number, value = 0x11): Access => [ACCESS_READ, address, value];
const write = (address: number, newValue = 0x2A, oldValue = 0x00): Access => [
  ACCESS_WRITE,
  address,
  oldValue,
  newValue,
];
const fetch = (address: number, value = 0x00): Access => [ACCESS_FETCH, address, value];

describe('WatchSet: 作る', () => {
  it('size は条件の数', () => {
    expect(new WatchSet([]).size).toBe(0);
    expect(new WatchSet([memory('read', 0x8000), io('out', 0x10), interrupt('INT')]).size).toBe(3);
  });

  it('空なら、何にも当たらない', () => {
    const set = new WatchSet([]);
    expect(set.match(step([read(0x0000), write(0xFFFF), [ACCESS_IO_IN, 0x00, 0x00]]))).toBeUndefined();
    expect(set.match(step([], 'interrupt', 'INT'))).toBeUndefined();
    expect(set.match(step([], 'interrupt', 'NMI'))).toBeUndefined();
  });

  it.each<{ name: string; target: unknown }>([
    { name: '始めが終わりより後', target: memory('read', 0x8001, 0x8000) },
    { name: '始めが負', target: memory('read', -1, 0x0000) },
    { name: '終わりが 0xFFFF を越える', target: memory('read', 0xFFFF, 0x10000) },
    { name: '番地が整数でない', target: memory('write', 1.5, 2) },
    { name: '番地が NaN', target: memory('write', Number.NaN, 0) },
    { name: '番地が数でない', target: { kind: 'memory', access: 'read', start: '0', end: 0 } },
    { name: 'メモリのアクセスが不正', target: { kind: 'memory', access: 'fetch', start: 0, end: 0 } },
    { name: 'ポートが 0xFF を越える', target: io('in', 0x100) },
    { name: 'ポートが負', target: io('out', -1) },
    { name: 'ポートが整数でない', target: io('both', 0.5) },
    { name: 'I/O の向きが不正', target: { kind: 'io', direction: 'inout', port: 0 } },
    { name: '割り込みの種類が不正', target: { kind: 'interrupt', interrupt: 'RST' } },
    { name: '条件の種類が不正', target: { kind: 'pc', address: 0 } },
    { name: '条件がオブジェクトでない', target: undefined },
  ])('$name なら RangeError', ({ target }) => {
    expect(() => new WatchSet([memory('read', 0x0000), target as WatchTarget])).toThrow(RangeError);
  });

  it('条件は 255 件まで（表の値が 1 バイト）。256 件は RangeError', () => {
    const targets = Array.from({ length: 256 }, (_, index) => memory('write', 0x4000 + index));
    expect(new WatchSet(targets.slice(0, 255)).size).toBe(255);
    expect(() => new WatchSet(targets)).toThrow(RangeError);
  });

  it('255 件目の条件にも当たる（並びの場所を表に正しく入れる）', () => {
    const targets = Array.from({ length: 255 }, (_, index) => memory('write', 0x4000 + index));
    expect(new WatchSet(targets).match(step([write(0x4000 + 254)]))?.index).toBe(254);
  });

  it('作った後で、渡した並びや条件を書き換えても、照合は変わらない', () => {
    const target = { kind: 'memory', access: 'write', start: 0x8000, end: 0x8000 };
    const targets: WatchTarget[] = [target as WatchTarget];
    const set = new WatchSet(targets);
    target.start = 0x9000;
    target.end = 0x9000;
    targets.length = 0;
    expect(set.size).toBe(1);
    expect(set.match(step([write(0x8000)]))?.address).toBe(0x8000);
    expect(set.match(step([write(0x9000)]))).toBeUndefined();
  });
});

describe('WatchSet: メモリ', () => {
  it('読み出し: 範囲の始めと終わりで当たり、外では当たらない', () => {
    const set = new WatchSet([memory('read', 0x8000, 0x80FF)]);
    expect(set.match(step([read(0x7FFF)]))).toBeUndefined();
    expect(set.match(step([read(0x8000, 0x5A)]))).toEqual({
      index: 0,
      access: 'read',
      address: 0x8000,
      value: 0x5A,
      writeStatus: undefined,
    });
    expect(set.match(step([read(0x80FF)]))?.address).toBe(0x80FF);
    expect(set.match(step([read(0x8100)]))).toBeUndefined();
  });

  it('読み出しの条件は、書き込みに当たらない', () => {
    const set = new WatchSet([memory('read', 0x8000)]);
    expect(set.match(step([write(0x8000)]))).toBeUndefined();
  });

  it('書き込み: 書こうとした値と、書けたことを返す', () => {
    const set = new WatchSet([memory('write', 0x8000)]);
    expect(set.match(step([write(0x8000, 0x2A, 0x99)]))).toEqual({
      index: 0,
      access: 'write',
      address: 0x8000,
      value: 0x2A,
      writeStatus: 'written',
    });
    expect(set.match(step([read(0x8000)]))).toBeUndefined();
  });

  it('書けなかった書き込み（ROM・割り当ての無い番地）も当たり、そのことを返す', () => {
    const set = new WatchSet([memory('write', 0x0100)]);
    expect(set.match(step([[ACCESS_WRITE_ROM_PROTECTED, 0x0100, 0xC3, 0x2A]]))).toEqual({
      index: 0,
      access: 'write',
      address: 0x0100,
      value: 0x2A,
      writeStatus: 'rom-protected',
    });
    expect(set.match(step([[ACCESS_WRITE_UNMAPPED, 0x0100, 0xFF, 0x2A]]))?.writeStatus).toBe(
      'unmapped',
    );
  });

  it('読み書き: どちらにも当たる', () => {
    const set = new WatchSet([memory('readwrite', 0x8000)]);
    expect(set.match(step([read(0x8000)]))?.access).toBe('read');
    expect(set.match(step([write(0x8000)]))?.access).toBe('write');
  });

  it('取り出し（オペコード・即値）は、読み出しにも読み書きにも当たらない', () => {
    const set = new WatchSet([memory('read', 0x0000, 0x0002), memory('readwrite', 0x0000, 0x0002)]);
    // LD HL,0x8000（21 00 80）の取り出し 3 回。
    expect(set.match(step([fetch(0x0000, 0x21), fetch(0x0001, 0x00), fetch(0x0002, 0x80)]))).toBeUndefined();
  });

  it('64KB すべての範囲は、0x0000 と 0xFFFF にも当たる', () => {
    const set = new WatchSet([memory('write', 0x0000, 0xFFFF)]);
    expect(set.match(step([write(0x0000)]))?.address).toBe(0x0000);
    expect(set.match(step([write(0xFFFF)]))?.address).toBe(0xFFFF);
  });

  it('記録の数（accessCount）より後ろは見ない', () => {
    const set = new WatchSet([memory('write', 0x8000)]);
    const accesses = step([fetch(0x0000, 0x77), write(0x8000)]);
    expect(set.match({ ...accesses, accessCount: 1 })).toBeUndefined();
  });
});

describe('WatchSet: I/O', () => {
  it('入力・出力・両方', () => {
    const inSet = new WatchSet([io('in', 0x10)]);
    const outSet = new WatchSet([io('out', 0x10)]);
    const both = new WatchSet([io('both', 0x10)]);
    const input = step([[ACCESS_IO_IN, 0x10, 0x41]]);
    const output = step([[ACCESS_IO_OUT, 0x10, 0x5A]]);

    expect(inSet.match(input)).toEqual({
      index: 0,
      access: 'in',
      address: 0x10,
      value: 0x41,
      writeStatus: undefined,
    });
    expect(inSet.match(output)).toBeUndefined();
    expect(outSet.match(output)).toEqual({
      index: 0,
      access: 'out',
      address: 0x10,
      value: 0x5A,
      writeStatus: undefined,
    });
    expect(outSet.match(input)).toBeUndefined();
    expect(both.match(input)?.access).toBe('in');
    expect(both.match(output)?.access).toBe('out');
  });

  it('ほかのポートには当たらない。ポート 0x00 と 0xFF にも置ける', () => {
    const set = new WatchSet([io('both', 0x00), io('both', 0xFF)]);
    expect(set.match(step([[ACCESS_IO_OUT, 0x01, 0x00]]))).toBeUndefined();
    expect(set.match(step([[ACCESS_IO_OUT, 0x00, 0x00]]))?.index).toBe(0);
    expect(set.match(step([[ACCESS_IO_IN, 0xFF, 0x00]]))?.index).toBe(1);
  });

  it('メモリの条件は I/O に、I/O の条件はメモリに当たらない（同じ番号でも）', () => {
    const set = new WatchSet([memory('readwrite', 0x0010), io('both', 0x80)]);
    expect(set.match(step([[ACCESS_IO_IN, 0x10, 0x00], [ACCESS_IO_OUT, 0x10, 0x00]]))).toBeUndefined();
    expect(set.match(step([read(0x0080), write(0x0080)]))).toBeUndefined();
  });
});

describe('WatchSet: 割り込み', () => {
  it.each<{ target: 'INT' | 'NMI' | 'both'; hits: readonly InterruptKind[] }>([
    { target: 'INT', hits: ['INT'] },
    { target: 'NMI', hits: ['NMI'] },
    { target: 'both', hits: ['INT', 'NMI'] },
  ])('$target の条件は、$hits の受け付けに当たる', ({ target, hits }) => {
    const set = new WatchSet([interrupt(target)]);
    for (const kind of ['INT', 'NMI'] as const) {
      const hit = set.match(step([], 'interrupt', kind));
      expect(hit).toEqual(
        hits.includes(kind)
          ? { index: 0, access: kind, address: undefined, value: undefined, writeStatus: undefined }
          : undefined,
      );
    }
  });

  it('受け付けでないステップには当たらない（記録の割り込みの種類が残っていても）', () => {
    const set = new WatchSet([interrupt('both')]);
    for (const status of ['executed', 'halted'] as const) {
      expect(set.match(step([], status, 'INT'))).toBeUndefined();
      expect(set.match(step([], status, 'NMI'))).toBeUndefined();
    }
  });

  it('受け付けで戻り先を積む書き込みにも、書き込みの条件が当たる', () => {
    const set = new WatchSet([memory('write', 0xEFFE, 0xEFFF)]);
    const accepted = step([write(0xEFFF, 0x00), write(0xEFFE, 0x0B)], 'interrupt', 'INT');
    expect(set.match(accepted)).toEqual({
      index: 0,
      access: 'write',
      address: 0xEFFF,
      value: 0x00,
      writeStatus: 'written',
    });
  });
});

describe('WatchSet: いくつも当たるとき', () => {
  it('割り込みの条件を、アクセスより先に見る（並びの順によらない）', () => {
    const set = new WatchSet([memory('write', 0xEFFE, 0xEFFF), interrupt('INT')]);
    const accepted = step([write(0xEFFF), write(0xEFFE)], 'interrupt', 'INT');
    expect(set.match(accepted)).toEqual({
      index: 1,
      access: 'INT',
      address: undefined,
      value: undefined,
      writeStatus: undefined,
    });
  });

  it('割り込みの条件が当たらなければ、アクセスを見る', () => {
    const set = new WatchSet([interrupt('NMI'), memory('write', 0xEFFF)]);
    expect(set.match(step([write(0xEFFF)], 'interrupt', 'INT'))?.index).toBe(1);
  });

  it('1 つの命令の中では、先に起きたアクセスで当たる（並びの順によらない）', () => {
    const set = new WatchSet([memory('write', 0x9000), memory('read', 0x8000)]);
    expect(set.match(step([fetch(0x0000), read(0x8000), write(0x9000)]))).toMatchObject({
      index: 1,
      access: 'read',
      address: 0x8000,
    });
  });

  it('同じ番地を読んでから書く命令（INC (HL) など）は、読み書きの条件に、読み出しで当たる', () => {
    const set = new WatchSet([memory('readwrite', 0x8000)]);
    const increment = step([fetch(0x0000, 0x34), read(0x8000, 0x41), write(0x8000, 0x42, 0x41)]);
    expect(set.match(increment)).toEqual({
      index: 0,
      access: 'read',
      address: 0x8000,
      value: 0x41,
      writeStatus: undefined,
    });
  });

  it('重なる条件では、並びの早いものを返す', () => {
    const rangeFirst = new WatchSet([memory('write', 0x8000, 0x80FF), memory('write', 0x8010)]);
    expect(rangeFirst.match(step([write(0x8010)]))?.index).toBe(0);
    const singleFirst = new WatchSet([memory('write', 0x8010), memory('write', 0x8000, 0x80FF)]);
    expect(singleFirst.match(step([write(0x8010)]))?.index).toBe(0);
    expect(singleFirst.match(step([write(0x8011)]))?.index).toBe(1);

    const ports = new WatchSet([io('in', 0x10), io('both', 0x10)]);
    expect(ports.match(step([[ACCESS_IO_IN, 0x10, 0x00]]))?.index).toBe(0);
    expect(ports.match(step([[ACCESS_IO_OUT, 0x10, 0x00]]))?.index).toBe(1);

    const interrupts = new WatchSet([interrupt('NMI'), interrupt('both')]);
    expect(interrupts.match(step([], 'interrupt', 'NMI'))?.index).toBe(0);
    expect(interrupts.match(step([], 'interrupt', 'INT'))?.index).toBe(1);
  });

  it('読み出しと書き込みの表は別: 読み出しの条件の後ろの書き込みの条件にも当たる', () => {
    const set = new WatchSet([memory('read', 0x8000), memory('write', 0x8000)]);
    expect(set.match(step([read(0x8000)]))?.index).toBe(0);
    expect(set.match(step([write(0x8000)]))?.index).toBe(1);
  });
});

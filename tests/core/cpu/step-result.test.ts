import { describe, expect, it } from 'vitest';
import { createResetState } from '../../../src/core/cpu/state';
import { StepRecorder, diffState } from '../../../src/core/cpu/step-result';

describe('diffState', () => {
  it('同じ状態なら空', () => {
    expect(diffState(createResetState(), createResetState())).toEqual([]);
  });

  it('変わったフィールドだけを、旧値と新値つきで返す', () => {
    const before = createResetState();
    const after = { ...before, A: 0x12, PC: 0x0003 };
    expect(diffState(before, after)).toEqual([
      { key: 'A', oldValue: 0xFF, newValue: 0x12 },
      { key: 'PC', oldValue: 0x0000, newValue: 0x0003 },
    ]);
  });

  it('CPU_STATE_KEYS の順に並べる', () => {
    const before = createResetState();
    const after = { ...before, R: 0x01, L_: 0x02, SP: 0x1234, B: 0x03, halted: true };
    expect(diffState(before, after).map((change) => change.key)).toEqual([
      'B',
      'L_',
      'SP',
      'R',
      'halted',
    ]);
  });

  it('真偽値のフィールドは 0 / 1 で表す', () => {
    const before = createResetState();
    const after = { ...before, IFF1: true, halted: true };
    expect(diffState(before, after)).toEqual([
      { key: 'IFF1', oldValue: 0, newValue: 1 },
      { key: 'halted', oldValue: 0, newValue: 1 },
    ]);
    expect(diffState(after, before)).toEqual([
      { key: 'IFF1', oldValue: 1, newValue: 0 },
      { key: 'halted', oldValue: 1, newValue: 0 },
    ]);
  });

  it('IM の変化を返す', () => {
    const before = createResetState();
    const after = { ...before, IM: 2 as const };
    expect(diffState(before, after)).toEqual([{ key: 'IM', oldValue: 0, newValue: 2 }]);
  });

  it('全フィールドが変わっていれば全フィールドを返す', () => {
    const before = createResetState();
    const after = {
      ...before,
      ...{ A: 0x01, F: 0x02, B: 0x03, C: 0x04, D: 0x05, E: 0x06, H: 0x07, L: 0x08 },
      ...{ A_: 0x11, F_: 0x12, B_: 0x13, C_: 0x14, D_: 0x15, E_: 0x16, H_: 0x17, L_: 0x18 },
      ...{ IX: 0x1111, IY: 0x2222, SP: 0x3333, PC: 0x4444, I: 0x21, R: 0x22 },
      ...{ IFF1: true, IFF2: true, IM: 1 as const, halted: true },
    };
    expect(diffState(before, after)).toHaveLength(Object.keys(before).length);
  });
});

describe('StepRecorder', () => {
  it('何も記録していなければ、すべて空', () => {
    const recorder = new StepRecorder();
    expect(recorder.bytes).toEqual([]);
    expect(recorder.memoryReads).toEqual([]);
    expect(recorder.memoryWrites).toEqual([]);
    expect(recorder.ioEvents).toEqual([]);
  });

  it('recordFetch は命令のバイト列と、fetch 種別の読み出しの両方に残る', () => {
    const recorder = new StepRecorder();
    recorder.recordFetch(0x0100, 0x3E);
    recorder.recordFetch(0x0101, 0x42);
    expect(recorder.bytes).toEqual([0x3E, 0x42]);
    expect(recorder.memoryReads).toEqual([
      { address: 0x0100, value: 0x3E, kind: 'fetch' },
      { address: 0x0101, value: 0x42, kind: 'fetch' },
    ]);
  });

  it('recordRead は data 種別の読み出しとして残り、命令のバイト列には入らない', () => {
    const recorder = new StepRecorder();
    recorder.recordFetch(0x0000, 0x7E);
    recorder.recordRead(0x8000, 0x55);
    expect(recorder.bytes).toEqual([0x7E]);
    expect(recorder.memoryReads).toEqual([
      { address: 0x0000, value: 0x7E, kind: 'fetch' },
      { address: 0x8000, value: 0x55, kind: 'data' },
    ]);
  });

  it('recordWrite は旧値・新値・結果を残す', () => {
    const recorder = new StepRecorder();
    recorder.recordWrite(0x8000, 0x00, 0x12, 'written');
    recorder.recordWrite(0x0000, 0xC3, 0x34, 'rom-protected');
    recorder.recordWrite(0x5000, 0xFF, 0x56, 'unmapped');
    expect(recorder.memoryWrites).toEqual([
      { address: 0x8000, oldValue: 0x00, newValue: 0x12, status: 'written' },
      { address: 0x0000, oldValue: 0xC3, newValue: 0x34, status: 'rom-protected' },
      { address: 0x5000, oldValue: 0xFF, newValue: 0x56, status: 'unmapped' },
    ]);
  });

  it('recordIO は方向・ポート・値を残す', () => {
    const recorder = new StepRecorder();
    recorder.recordIO('in', 0x11, 0x0F);
    recorder.recordIO('out', 0x10, 0xAA);
    expect(recorder.ioEvents).toEqual([
      { direction: 'in', port: 0x11, value: 0x0F },
      { direction: 'out', port: 0x10, value: 0xAA },
    ]);
  });

  it('begin で記録が空になり、それまでに取り出した配列は変わらない', () => {
    const recorder = new StepRecorder();
    recorder.recordFetch(0x0000, 0x00);
    recorder.recordRead(0x8000, 0x01);
    recorder.recordWrite(0x8000, 0x01, 0x02, 'written');
    recorder.recordIO('out', 0x10, 0x03);

    const previous = {
      bytes: recorder.bytes,
      memoryReads: recorder.memoryReads,
      memoryWrites: recorder.memoryWrites,
      ioEvents: recorder.ioEvents,
    };

    recorder.begin();
    recorder.recordFetch(0x0001, 0x76);

    expect(recorder.bytes).toEqual([0x76]);
    expect(recorder.memoryReads).toEqual([{ address: 0x0001, value: 0x76, kind: 'fetch' }]);
    expect(recorder.memoryWrites).toEqual([]);
    expect(recorder.ioEvents).toEqual([]);

    expect(previous.bytes).toEqual([0x00]);
    expect(previous.memoryReads).toHaveLength(2);
    expect(previous.memoryWrites).toHaveLength(1);
    expect(previous.ioEvents).toHaveLength(1);
  });
});

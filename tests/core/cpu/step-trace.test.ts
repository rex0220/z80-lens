import { describe, expect, it } from 'vitest';
import { CPU_STATE_KEYS, createResetState } from '../../../src/core/cpu/state';
import {
  ACCESS_FETCH,
  ACCESS_IO_IN,
  ACCESS_IO_OUT,
  ACCESS_READ,
  ACCESS_WRITE,
  ACCESS_WRITE_ROM_PROTECTED,
  ACCESS_WRITE_UNMAPPED,
  MAX_STEP_ACCESSES,
  StepTrace,
} from '../../../src/core/cpu/step-trace';

describe('StepTrace: 記録と取り出し', () => {
  it('何も記録していなければ、すべて空', () => {
    const trace = new StepTrace();
    expect(trace.accessCount).toBe(0);
    expect(trace.bytes).toEqual([]);
    expect(trace.memoryReads).toEqual([]);
    expect(trace.memoryWrites).toEqual([]);
    expect(trace.ioEvents).toEqual([]);
  });

  it('recordFetch は命令のバイト列と、fetch 種別の読み出しの両方に残る', () => {
    const trace = new StepTrace();
    trace.recordFetch(0x0100, 0x3E);
    trace.recordFetch(0x0101, 0x42);
    expect(trace.bytes).toEqual([0x3E, 0x42]);
    expect(trace.memoryReads).toEqual([
      { address: 0x0100, value: 0x3E, kind: 'fetch' },
      { address: 0x0101, value: 0x42, kind: 'fetch' },
    ]);
    expect(trace.memoryWrites).toEqual([]);
    expect(trace.ioEvents).toEqual([]);
  });

  it('recordRead は data 種別の読み出しとして残り、命令のバイト列には入らない', () => {
    const trace = new StepTrace();
    trace.recordFetch(0x0000, 0x7E);
    trace.recordRead(0x8000, 0x55);
    expect(trace.bytes).toEqual([0x7E]);
    expect(trace.memoryReads).toEqual([
      { address: 0x0000, value: 0x7E, kind: 'fetch' },
      { address: 0x8000, value: 0x55, kind: 'data' },
    ]);
  });

  it('recordWrite は旧値・新値・結果を残す', () => {
    const trace = new StepTrace();
    trace.recordWrite(0x8000, 0x00, 0x12, 'written');
    trace.recordWrite(0x0000, 0xC3, 0x34, 'rom-protected');
    trace.recordWrite(0x5000, 0xFF, 0x56, 'unmapped');
    expect(trace.memoryWrites).toEqual([
      { address: 0x8000, oldValue: 0x00, newValue: 0x12, status: 'written' },
      { address: 0x0000, oldValue: 0xC3, newValue: 0x34, status: 'rom-protected' },
      { address: 0x5000, oldValue: 0xFF, newValue: 0x56, status: 'unmapped' },
    ]);
    expect(trace.bytes).toEqual([]);
    expect(trace.memoryReads).toEqual([]);
    expect(trace.ioEvents).toEqual([]);
  });

  it('recordIO は方向・ポート・値を残す', () => {
    const trace = new StepTrace();
    trace.recordIO('in', 0x11, 0x0F);
    trace.recordIO('out', 0x10, 0xAA);
    expect(trace.ioEvents).toEqual([
      { direction: 'in', port: 0x11, value: 0x0F },
      { direction: 'out', port: 0x10, value: 0xAA },
    ]);
    expect(trace.memoryReads).toEqual([]);
    expect(trace.memoryWrites).toEqual([]);
  });

  it('種類の違うアクセスが混ざっても、種類ごとに発生した順で取り出せる', () => {
    const trace = new StepTrace();
    trace.recordFetch(0x0000, 0xE3);
    trace.recordRead(0x9000, 0x11);
    trace.recordWrite(0x9000, 0x11, 0x22, 'written');
    trace.recordIO('out', 0x10, 0x33);
    trace.recordRead(0x9001, 0x44);
    trace.recordWrite(0x9001, 0x44, 0x55, 'written');
    trace.recordIO('in', 0x11, 0x66);

    expect(trace.bytes).toEqual([0xE3]);
    expect(trace.memoryReads).toEqual([
      { address: 0x0000, value: 0xE3, kind: 'fetch' },
      { address: 0x9000, value: 0x11, kind: 'data' },
      { address: 0x9001, value: 0x44, kind: 'data' },
    ]);
    expect(trace.memoryWrites).toEqual([
      { address: 0x9000, oldValue: 0x11, newValue: 0x22, status: 'written' },
      { address: 0x9001, oldValue: 0x44, newValue: 0x55, status: 'written' },
    ]);
    expect(trace.ioEvents).toEqual([
      { direction: 'out', port: 0x10, value: 0x33 },
      { direction: 'in', port: 0x11, value: 0x66 },
    ]);
  });

  it('取り出すたびに新しい配列を作る', () => {
    const trace = new StepTrace();
    trace.recordFetch(0x0000, 0x00);
    expect(trace.bytes).not.toBe(trace.bytes);
    expect(trace.memoryReads).not.toBe(trace.memoryReads);
    expect(trace.memoryWrites).not.toBe(trace.memoryWrites);
    expect(trace.ioEvents).not.toBe(trace.ioEvents);
  });
});

describe('StepTrace: 型付き配列の中身（履歴が写す形）', () => {
  it('発生した順に、種類・番地・値・新値が入る', () => {
    const trace = new StepTrace();
    trace.recordFetch(0x0100, 0xD3);
    trace.recordRead(0xFFFF, 0x7F);
    trace.recordWrite(0x8000, 0x01, 0x02, 'written');
    trace.recordWrite(0x0000, 0x03, 0x04, 'rom-protected');
    trace.recordWrite(0x5000, 0x05, 0x06, 'unmapped');
    trace.recordIO('in', 0x11, 0x07);
    trace.recordIO('out', 0xFF, 0x08);

    expect(trace.accessCount).toBe(7);
    expect(Array.from(trace.accessKind.subarray(0, 7))).toEqual([
      ACCESS_FETCH,
      ACCESS_READ,
      ACCESS_WRITE,
      ACCESS_WRITE_ROM_PROTECTED,
      ACCESS_WRITE_UNMAPPED,
      ACCESS_IO_IN,
      ACCESS_IO_OUT,
    ]);
    expect(Array.from(trace.accessAddress.subarray(0, 7))).toEqual([
      0x0100, 0xFFFF, 0x8000, 0x0000, 0x5000, 0x0011, 0x00FF,
    ]);
    expect(Array.from(trace.accessValue.subarray(0, 7))).toEqual([
      0xD3, 0x7F, 0x01, 0x03, 0x05, 0x07, 0x08,
    ]);
    expect(Array.from(trace.accessNewValue.subarray(2, 5))).toEqual([0x02, 0x04, 0x06]);
  });

  it('アクセスの種類は 7 つとも違う値', () => {
    const kinds = [
      ACCESS_FETCH,
      ACCESS_READ,
      ACCESS_WRITE,
      ACCESS_WRITE_ROM_PROTECTED,
      ACCESS_WRITE_UNMAPPED,
      ACCESS_IO_IN,
      ACCESS_IO_OUT,
    ];
    expect(new Set(kinds).size).toBe(7);
  });
});

describe('StepTrace: begin', () => {
  it('実行前の状態を CPU_STATE_KEYS の順に控える', () => {
    const trace = new StepTrace();
    const state = { ...createResetState(), A: 0x12, SP: 0x8000, PC: 0x0100, halted: true };
    trace.begin(state);
    expect(Array.from(trace.before)).toEqual(CPU_STATE_KEYS.map((key) => Number(state[key])));
  });

  it('控えた後に状態が変わっても、控えは変わらない', () => {
    const trace = new StepTrace();
    const state = createResetState();
    trace.begin(state);
    state.A = 0x00;
    state.PC = 0x1234;
    expect(trace.before[CPU_STATE_KEYS.indexOf('A')]).toBe(0xFF);
    expect(trace.before[CPU_STATE_KEYS.indexOf('PC')]).toBe(0x0000);
  });

  it('記録が空になり、それまでに取り出した配列は変わらない', () => {
    const trace = new StepTrace();
    trace.recordFetch(0x0000, 0x00);
    trace.recordRead(0x8000, 0x01);
    trace.recordWrite(0x8000, 0x01, 0x02, 'written');
    trace.recordIO('out', 0x10, 0x03);

    const previous = {
      bytes: trace.bytes,
      memoryReads: trace.memoryReads,
      memoryWrites: trace.memoryWrites,
      ioEvents: trace.ioEvents,
    };

    trace.begin(createResetState());
    expect(trace.accessCount).toBe(0);
    trace.recordFetch(0x0001, 0x76);

    expect(trace.bytes).toEqual([0x76]);
    expect(trace.memoryReads).toEqual([{ address: 0x0001, value: 0x76, kind: 'fetch' }]);
    expect(trace.memoryWrites).toEqual([]);
    expect(trace.ioEvents).toEqual([]);

    expect(previous.bytes).toEqual([0x00]);
    expect(previous.memoryReads).toEqual([
      { address: 0x0000, value: 0x00, kind: 'fetch' },
      { address: 0x8000, value: 0x01, kind: 'data' },
    ]);
    expect(previous.memoryWrites).toHaveLength(1);
    expect(previous.ioEvents).toHaveLength(1);
  });

  it('前の命令の書き込みや I/O が、次の命令の記録に残らない', () => {
    const trace = new StepTrace();
    trace.recordWrite(0x8000, 0x01, 0x02, 'written');
    trace.recordIO('out', 0x10, 0x03);
    trace.begin(createResetState());
    trace.recordRead(0x9000, 0x04);
    expect(trace.memoryWrites).toEqual([]);
    expect(trace.ioEvents).toEqual([]);
    expect(trace.memoryReads).toEqual([{ address: 0x9000, value: 0x04, kind: 'data' }]);
  });
});

describe('StepTrace: アクセスの上限', () => {
  it('上限は 8 回', () => {
    expect(MAX_STEP_ACCESSES).toBe(8);
  });

  it('ちょうど上限までは記録できる', () => {
    const trace = new StepTrace();
    for (let index = 0; index < MAX_STEP_ACCESSES; index++) {
      trace.recordRead(0x8000 + index, index);
    }
    expect(trace.accessCount).toBe(MAX_STEP_ACCESSES);
    expect(trace.memoryReads).toHaveLength(MAX_STEP_ACCESSES);
    expect(trace.memoryReads.at(-1)).toEqual({ address: 0x8007, value: 7, kind: 'data' });
  });

  it.each([
    ['recordFetch', (trace: StepTrace) => trace.recordFetch(0x0000, 0x00)],
    ['recordRead', (trace: StepTrace) => trace.recordRead(0x8000, 0x00)],
    ['recordWrite', (trace: StepTrace) => trace.recordWrite(0x8000, 0x00, 0x01, 'written')],
    ['recordIO', (trace: StepTrace) => trace.recordIO('out', 0x10, 0x00)],
  ])('上限を越える %s は例外になり、それまでの記録は変わらない', (_name, record) => {
    const trace = new StepTrace();
    for (let index = 0; index < MAX_STEP_ACCESSES; index++) {
      trace.recordRead(0x8000 + index, index);
    }
    expect(() => record(trace)).toThrow('more than 8 bus accesses');
    expect(trace.accessCount).toBe(MAX_STEP_ACCESSES);
    expect(trace.memoryReads).toHaveLength(MAX_STEP_ACCESSES);
    expect(trace.memoryWrites).toEqual([]);
    expect(trace.ioEvents).toEqual([]);
  });

  it('begin の後は、また上限まで記録できる', () => {
    const trace = new StepTrace();
    for (let index = 0; index < MAX_STEP_ACCESSES; index++) {
      trace.recordRead(0x8000, 0x00);
    }
    trace.begin(createResetState());
    expect(() => trace.recordRead(0x8000, 0x00)).not.toThrow();
    expect(trace.accessCount).toBe(1);
  });
});

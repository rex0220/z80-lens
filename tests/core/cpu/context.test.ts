import { describe, expect, it } from 'vitest';
import { MappedMemory, PortIOBus } from '../../../src/core';
import type { MemoryBus } from '../../../src/core';
import { ExecutionContext } from '../../../src/core/cpu/context';
import { createResetState } from '../../../src/core/cpu/state';
import { StepRecorder } from '../../../src/core/cpu/step-result';
import { RecordingIODevice } from '../../helpers/machine';

/** ROM 0x0000–0x0FFF、未割り当て 0x1000–0x3FFF、RAM 0x4000–0xFFFF の構成で組み立てる。 */
function setup() {
  const memory = new MappedMemory([
    { start: 0x0000, size: 0x1000, kind: 'rom' },
    { start: 0x4000, size: 0xC000, kind: 'ram' },
  ]);
  const io = new PortIOBus();
  const ioDevice = new RecordingIODevice();
  io.attach(
    Array.from({ length: 0x100 }, (_, port) => port),
    ioDevice,
  );
  const state = createResetState();
  const recorder = new StepRecorder();
  const context = new ExecutionContext(state, memory, io, recorder);
  return { memory, io, ioDevice, state, recorder, context };
}

describe('ExecutionContext: fetch', () => {
  it('fetch8 は PC の位置を読み、PC を 1 進め、fetch として記録する', () => {
    const { memory, state, recorder, context } = setup();
    memory.load(0x0100, [0xAB]);
    state.PC = 0x0100;

    expect(context.fetch8()).toBe(0xAB);

    expect(state.PC).toBe(0x0101);
    expect(recorder.bytes).toEqual([0xAB]);
    expect(recorder.memoryReads).toEqual([{ address: 0x0100, value: 0xAB, kind: 'fetch' }]);
  });

  it('fetch16 は下位バイトを先に読む（リトルエンディアン）', () => {
    const { memory, state, recorder, context } = setup();
    memory.load(0x0100, [0x34, 0x12]);
    state.PC = 0x0100;

    expect(context.fetch16()).toBe(0x1234);

    expect(state.PC).toBe(0x0102);
    expect(recorder.bytes).toEqual([0x34, 0x12]);
    expect(recorder.memoryReads).toEqual([
      { address: 0x0100, value: 0x34, kind: 'fetch' },
      { address: 0x0101, value: 0x12, kind: 'fetch' },
    ]);
  });

  it('fetch8 は 0xFFFF の次で PC が 0x0000 に戻る', () => {
    const { memory, state, context } = setup();
    memory.load(0xFFFF, [0x99]);
    state.PC = 0xFFFF;

    expect(context.fetch8()).toBe(0x99);
    expect(state.PC).toBe(0x0000);
  });

  it('fetch16 は 0xFFFF をまたいで読める', () => {
    const { memory, state, recorder, context } = setup();
    memory.load(0xFFFF, [0xCD]);
    memory.load(0x0000, [0xAB]);
    state.PC = 0xFFFF;

    expect(context.fetch16()).toBe(0xABCD);
    expect(state.PC).toBe(0x0001);
    expect(recorder.memoryReads.map((read) => read.address)).toEqual([0xFFFF, 0x0000]);
  });
});

describe('ExecutionContext: メモリの読み書き', () => {
  it('read8 は data として記録し、PC を変えない', () => {
    const { memory, state, recorder, context } = setup();
    memory.load(0x8000, [0x5A]);

    expect(context.read8(0x8000)).toBe(0x5A);

    expect(state.PC).toBe(0x0000);
    expect(recorder.bytes).toEqual([]);
    expect(recorder.memoryReads).toEqual([{ address: 0x8000, value: 0x5A, kind: 'data' }]);
  });

  it('read8 と write8 はアドレスの下位 16bit だけを使い、マスク後のアドレスを記録する', () => {
    const { memory, recorder, context } = setup();
    context.write8(0x1_8000, 0x77);
    expect(memory.peek(0x8000)).toBe(0x77);
    expect(context.read8(0x2_8000)).toBe(0x77);
    expect(context.read8(-1)).toBe(memory.peek(0xFFFF));

    expect(recorder.memoryWrites.map((write) => write.address)).toEqual([0x8000]);
    expect(recorder.memoryReads.map((read) => read.address)).toEqual([0x8000, 0xFFFF]);
  });

  it('write8 は RAM に書き、旧値・新値・written を記録する', () => {
    const { memory, recorder, context } = setup();
    memory.load(0x8000, [0x11]);

    context.write8(0x8000, 0x22);

    expect(memory.peek(0x8000)).toBe(0x22);
    expect(recorder.memoryWrites).toEqual([
      { address: 0x8000, oldValue: 0x11, newValue: 0x22, status: 'written' },
    ]);
  });

  it('write8 は値の下位 8bit だけを書き、記録する新値もマスク後の値', () => {
    const { memory, recorder, context } = setup();
    context.write8(0x8000, 0x1AB);
    context.write8(0x8001, -1);
    expect(memory.peek(0x8000)).toBe(0xAB);
    expect(memory.peek(0x8001)).toBe(0xFF);
    expect(recorder.memoryWrites.map((write) => write.newValue)).toEqual([0xAB, 0xFF]);
  });

  it('ROM への write8 は内容を変えず、rom-protected として記録する', () => {
    const { memory, recorder, context } = setup();
    memory.load(0x0010, [0xC3]);

    context.write8(0x0010, 0x00);

    expect(memory.peek(0x0010)).toBe(0xC3);
    expect(recorder.memoryWrites).toEqual([
      { address: 0x0010, oldValue: 0xC3, newValue: 0x00, status: 'rom-protected' },
    ]);
  });

  it('未割り当て領域への write8 は unmapped として記録する', () => {
    const { memory, recorder, context } = setup();

    context.write8(0x2000, 0x12);

    expect(memory.peek(0x2000)).toBe(0xFF);
    expect(recorder.memoryWrites).toEqual([
      { address: 0x2000, oldValue: 0xFF, newValue: 0x12, status: 'unmapped' },
    ]);
  });

  it('write8 は旧値を peek で取り、read を呼ばない', () => {
    const calls: string[] = [];
    const inner = new MappedMemory([{ start: 0x0000, size: 0x10000, kind: 'ram' }]);
    const spy: MemoryBus = {
      read: (address) => (calls.push('read'), inner.read(address)),
      peek: (address) => (calls.push('peek'), inner.peek(address)),
      write: (address, value) => (calls.push('write'), inner.write(address, value)),
    };
    const context = new ExecutionContext(
      createResetState(),
      spy,
      new PortIOBus(),
      new StepRecorder(),
    );

    context.write8(0x8000, 0x12);

    expect(calls).toEqual(['peek', 'write']);
  });

  it('read16 は下位バイトを低位アドレスから読む', () => {
    const { memory, recorder, context } = setup();
    memory.load(0x8000, [0x34, 0x12]);

    expect(context.read16(0x8000)).toBe(0x1234);
    expect(recorder.memoryReads).toEqual([
      { address: 0x8000, value: 0x34, kind: 'data' },
      { address: 0x8001, value: 0x12, kind: 'data' },
    ]);
  });

  it('write16 は下位バイトを低位アドレスに、下位 → 上位の順で書く', () => {
    const { memory, recorder, context } = setup();

    context.write16(0x8000, 0x1234);

    expect(memory.peek(0x8000)).toBe(0x34);
    expect(memory.peek(0x8001)).toBe(0x12);
    expect(recorder.memoryWrites).toEqual([
      { address: 0x8000, oldValue: 0x00, newValue: 0x34, status: 'written' },
      { address: 0x8001, oldValue: 0x00, newValue: 0x12, status: 'written' },
    ]);
  });

  it('read16 と write16 は 0xFFFF をまたぐと 0x0000 に続く', () => {
    // 0x0000 にも書けるよう、全域 RAM で確かめる。
    const memory = new MappedMemory([{ start: 0x0000, size: 0x10000, kind: 'ram' }]);
    const recorder = new StepRecorder();
    const context = new ExecutionContext(createResetState(), memory, new PortIOBus(), recorder);

    context.write16(0xFFFF, 0xBEEF);

    expect(memory.peek(0xFFFF)).toBe(0xEF);
    expect(memory.peek(0x0000)).toBe(0xBE);
    expect(context.read16(0xFFFF)).toBe(0xBEEF);
    expect(recorder.memoryWrites.map((write) => write.address)).toEqual([0xFFFF, 0x0000]);
    expect(recorder.memoryReads.map((read) => read.address)).toEqual([0xFFFF, 0x0000]);
  });

  it('write16 は値の下位 16bit だけを書く', () => {
    const { memory, context } = setup();
    context.write16(0x8000, 0x1_2345);
    expect(memory.peek(0x8000)).toBe(0x45);
    expect(memory.peek(0x8001)).toBe(0x23);
  });
});

describe('ExecutionContext: スタック', () => {
  it('push16 は SP-1 に上位、SP-2 に下位を書き、SP を 2 減らす', () => {
    const { memory, state, recorder, context } = setup();
    state.SP = 0x8000;

    context.push16(0x1234);

    expect(state.SP).toBe(0x7FFE);
    expect(memory.peek(0x7FFF)).toBe(0x12);
    expect(memory.peek(0x7FFE)).toBe(0x34);
    // 上位バイト → 下位バイトの順に書く
    expect(recorder.memoryWrites).toEqual([
      { address: 0x7FFF, oldValue: 0x00, newValue: 0x12, status: 'written' },
      { address: 0x7FFE, oldValue: 0x00, newValue: 0x34, status: 'written' },
    ]);
  });

  it('pop16 は SP から下位、SP+1 から上位を読み、SP を 2 増やす', () => {
    const { memory, state, recorder, context } = setup();
    memory.load(0x7FFE, [0x34, 0x12]);
    state.SP = 0x7FFE;

    expect(context.pop16()).toBe(0x1234);

    expect(state.SP).toBe(0x8000);
    expect(recorder.memoryReads).toEqual([
      { address: 0x7FFE, value: 0x34, kind: 'data' },
      { address: 0x7FFF, value: 0x12, kind: 'data' },
    ]);
  });

  it('push16 した値を pop16 で取り出せ、SP が元に戻る', () => {
    const { state, context } = setup();
    state.SP = 0x9000;
    context.push16(0xABCD);
    context.push16(0x0102);
    expect(context.pop16()).toBe(0x0102);
    expect(context.pop16()).toBe(0xABCD);
    expect(state.SP).toBe(0x9000);
  });

  it('リセット直後（SP = 0xFFFF）の push16 は 0xFFFE と 0xFFFD に書く', () => {
    const { memory, state, context } = setup();
    expect(state.SP).toBe(0xFFFF);

    context.push16(0x1234);

    expect(state.SP).toBe(0xFFFD);
    expect(memory.peek(0xFFFE)).toBe(0x12);
    expect(memory.peek(0xFFFD)).toBe(0x34);
  });

  it('push16 は SP が 0x0000 をまたいで一周する', () => {
    const memory = new MappedMemory([{ start: 0x0000, size: 0x10000, kind: 'ram' }]);
    const state = createResetState();
    const context = new ExecutionContext(state, memory, new PortIOBus(), new StepRecorder());

    state.SP = 0x0001;
    context.push16(0x1234);
    expect(state.SP).toBe(0xFFFF);
    expect(memory.peek(0x0000)).toBe(0x12);
    expect(memory.peek(0xFFFF)).toBe(0x34);

    state.SP = 0x0000;
    context.push16(0x5678);
    expect(state.SP).toBe(0xFFFE);
    expect(memory.peek(0xFFFF)).toBe(0x56);
    expect(memory.peek(0xFFFE)).toBe(0x78);
  });

  it('pop16 は SP が 0xFFFF をまたいで一周する', () => {
    const memory = new MappedMemory([{ start: 0x0000, size: 0x10000, kind: 'ram' }]);
    const state = createResetState();
    const context = new ExecutionContext(state, memory, new PortIOBus(), new StepRecorder());
    memory.load(0xFFFF, [0x34]);
    memory.load(0x0000, [0x12]);

    state.SP = 0xFFFF;
    expect(context.pop16()).toBe(0x1234);
    expect(state.SP).toBe(0x0001);
  });

  it('pop16 は SP = 0xFFFE から読むと、SP がちょうど 0x0000 に戻る', () => {
    const { memory, state, context } = setup();
    memory.load(0xFFFE, [0x78, 0x56]);

    state.SP = 0xFFFE;
    expect(context.pop16()).toBe(0x5678);
    expect(state.SP).toBe(0x0000);
  });

  it('push16 は SP = 0x0002 から積むと、SP がちょうど 0x0000 になる', () => {
    const memory = new MappedMemory([{ start: 0x0000, size: 0x10000, kind: 'ram' }]);
    const state = createResetState();
    const context = new ExecutionContext(state, memory, new PortIOBus(), new StepRecorder());

    state.SP = 0x0002;
    context.push16(0x1234);
    expect(state.SP).toBe(0x0000);
    expect(memory.peek(0x0001)).toBe(0x12);
    expect(memory.peek(0x0000)).toBe(0x34);
  });

  it('push16 は値の下位 16bit だけを書く', () => {
    const { memory, state, context } = setup();
    state.SP = 0x8000;
    context.push16(0x1_2345);
    expect(memory.peek(0x7FFF)).toBe(0x23);
    expect(memory.peek(0x7FFE)).toBe(0x45);
  });

  it('ROM へ向けた push16 は SP だけが進み、書き込みは rom-protected として記録される', () => {
    const { memory, state, recorder, context } = setup();
    state.SP = 0x0100;

    context.push16(0x1234);

    expect(state.SP).toBe(0x00FE);
    expect(memory.peek(0x00FF)).toBe(0x00);
    expect(memory.peek(0x00FE)).toBe(0x00);
    expect(recorder.memoryWrites.map((write) => write.status)).toEqual([
      'rom-protected',
      'rom-protected',
    ]);
  });
});

describe('ExecutionContext: I/O', () => {
  it('ioRead はデバイスの値を返し、in として記録する', () => {
    const { ioDevice, recorder, context } = setup();
    ioDevice.setInput(0x11, 0x5A);

    expect(context.ioRead(0x11)).toBe(0x5A);

    expect(ioDevice.reads).toEqual([0x11]);
    expect(recorder.ioEvents).toEqual([{ direction: 'in', port: 0x11, value: 0x5A }]);
  });

  it('ioWrite はデバイスへ書き、out として記録する', () => {
    const { ioDevice, recorder, context } = setup();

    context.ioWrite(0x10, 0xA5);

    expect(ioDevice.writes).toEqual([{ port: 0x10, value: 0xA5 }]);
    expect(recorder.ioEvents).toEqual([{ direction: 'out', port: 0x10, value: 0xA5 }]);
  });

  it('ポートは下位 8bit、値も下位 8bit だけを使い、マスク後の値を記録する', () => {
    const { ioDevice, recorder, context } = setup();
    ioDevice.setInput(0x11, 0x0F);

    expect(context.ioRead(0xAB11)).toBe(0x0F);
    context.ioWrite(0x1210, 0x1FF);

    expect(ioDevice.reads).toEqual([0x11]);
    expect(ioDevice.writes).toEqual([{ port: 0x10, value: 0xFF }]);
    expect(recorder.ioEvents).toEqual([
      { direction: 'in', port: 0x11, value: 0x0F },
      { direction: 'out', port: 0x10, value: 0xFF },
    ]);
  });

  it('デバイスの無いポートの ioRead は 0xFF を返し、それも記録する', () => {
    const recorder = new StepRecorder();
    const context = new ExecutionContext(
      createResetState(),
      new MappedMemory([]),
      new PortIOBus(),
      recorder,
    );
    expect(context.ioRead(0x20)).toBe(0xFF);
    expect(recorder.ioEvents).toEqual([{ direction: 'in', port: 0x20, value: 0xFF }]);
  });
});

describe('ExecutionContext: 記録の順序', () => {
  it('取り出しとデータの読み出しは、発生した順に 1 本の並びに残る', () => {
    const { memory, state, recorder, context } = setup();
    memory.load(0x4000, [0x3A, 0x00, 0x80]);
    memory.load(0x8000, [0x99]);
    state.PC = 0x4000;

    context.fetch8();
    const address = context.fetch16();
    context.read8(address);

    expect(recorder.memoryReads).toEqual([
      { address: 0x4000, value: 0x3A, kind: 'fetch' },
      { address: 0x4001, value: 0x00, kind: 'fetch' },
      { address: 0x4002, value: 0x80, kind: 'fetch' },
      { address: 0x8000, value: 0x99, kind: 'data' },
    ]);
    expect(recorder.bytes).toEqual([0x3A, 0x00, 0x80]);
  });
});

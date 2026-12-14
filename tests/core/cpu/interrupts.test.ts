import { describe, expect, it } from 'vitest';
import type { CpuState, InterruptSource, StepResult } from '../../../src/core';
import { createTestMachine } from '../../helpers/machine';
import type { TestMachine, TestMachineOptions } from '../../helpers/machine';

// 割り込みの受け付け（INT と NMI）。
//
// 受け付けは、それだけで 1 つのステップになる: 命令は実行せず、戻り先を積んで、割り込み処理の
// 先頭へ PC を移す。次のステップが、割り込み処理の最初の命令になる。

/** テストから上げ下げできる INT の線。読まれた回数も数える。 */
class TestLine implements InterruptSource {
  requested = false;
  value = 0xFF;
  reads = 0;

  get intRequested(): boolean {
    this.reads++;
    return this.requested;
  }

  get busValue(): number {
    return this.value;
  }
}

const NOP = 0x00;
const HALT = 0x76;
const DI = 0xF3;
const EI = 0xFB;
const ED = 0xED;
const RETI = [ED, 0x4D] as const;
const RETN = [ED, 0x45] as const;

/** 割り込みを受け付けられる状態（IFF1 = IFF2 = 1）。プログラムは 0x0100 から。 */
const ENABLED: Partial<CpuState> = { IFF1: true, IFF2: true, IM: 1, SP: 0xF000, R: 0x10 };

function machineWithLine(options: TestMachineOptions = {}): { machine: TestMachine; line: TestLine } {
  const line = new TestLine();
  const machine = createTestMachine({
    origin: 0x0100,
    program: [NOP, NOP, NOP, HALT],
    ...options,
    interrupts: line,
    state: { ...ENABLED, ...options.state },
  });
  return { machine, line };
}

function keysOf(result: StepResult): string[] {
  return result.stateChanges.map(({ key }) => key);
}

describe('INT の受け付け: IM 1', () => {
  it('命令を実行せず、IFF1 / IFF2 を下ろし、PC を積んで 0x0038 へ。13 T ステート、R +1', () => {
    const { machine, line } = machineWithLine({ state: { PC: 0x0102 } });
    line.requested = true;
    const before = machine.state();

    const result = machine.step();

    expect(machine.state()).toEqual({
      ...before,
      PC: 0x0038,
      SP: 0xEFFE,
      R: 0x11,
      IFF1: false,
      IFF2: false,
    });
    expect(result).toEqual({
      status: 'interrupt',
      interrupt: 'INT',
      pc: 0x0102,
      bytes: [],
      tStates: 13,
      halted: false,
      stateChanges: [
        { key: 'SP', oldValue: 0xF000, newValue: 0xEFFE },
        { key: 'PC', oldValue: 0x0102, newValue: 0x0038 },
        { key: 'R', oldValue: 0x10, newValue: 0x11 },
        { key: 'IFF1', oldValue: 1, newValue: 0 },
        { key: 'IFF2', oldValue: 1, newValue: 0 },
      ],
      changedFlags: 0,
      memoryReads: [],
      // 戻り先の上位バイトが先（SP - 1）、下位バイトが後（SP - 2）
      memoryWrites: [
        { address: 0xEFFF, oldValue: 0x00, newValue: 0x01, status: 'written' },
        { address: 0xEFFE, oldValue: 0x00, newValue: 0x02, status: 'written' },
      ],
      ioEvents: [],
    });
    expect([machine.memory.peek(0xEFFE), machine.memory.peek(0xEFFF)]).toEqual([0x02, 0x01]);
    // 命令は取り出していない（PC の位置の NOP は、まだ実行していない）
    expect(machine.ioDevice.reads).toEqual([]);
  });

  it('advance() は、受け付けの T ステートを返す。lastResult() は、その受け付けの結果', () => {
    const { machine, line } = machineWithLine();
    line.requested = true;
    expect(machine.cpu.advance()).toBe(13);
    expect(machine.cpu.lastResult()).toMatchObject({ status: 'interrupt', interrupt: 'INT', pc: 0x0100 });
    expect(machine.cpu.lastTrace?.status).toBe('interrupt');
    expect(machine.cpu.lastTrace?.interrupt).toBe('INT');
  });

  it('データバスの値は使わない（IM 0 なら RST 00H になる値でも、0x0038）', () => {
    const { machine, line } = machineWithLine();
    line.requested = true;
    line.value = 0xC7;
    machine.step();
    expect(machine.state().PC).toBe(0x0038);
  });

  it('次のステップは、割り込み処理の最初の命令。処理の終わりの EI / RETI で、割り込まれた場所へ戻る', () => {
    const { machine, line } = machineWithLine({ state: { A: 0x00 } });
    //            INC A / EI / RETI
    machine.memory.load(0x0038, [0x3C, EI, ...RETI]);
    line.requested = true;

    expect(machine.step().status).toBe('interrupt');
    line.requested = false; // 処理の中で、デバイスが要求を下ろした
    const results = machine.stepN(3);

    expect(results.map(({ status, pc }) => [status, pc])).toEqual([
      ['executed', 0x0038],
      ['executed', 0x0039],
      ['executed', 0x003A],
    ]);
    const state = machine.state();
    expect([state.PC, state.SP, state.A, state.IFF1, state.IFF2]).toEqual([0x0100, 0xF000, 0x01, true, true]);
    // 戻った先の命令（NOP）は、ここから実行される
    expect(machine.step()).toMatchObject({ status: 'executed', pc: 0x0100, bytes: [NOP] });
  });

  it('命令と命令のあいだで受け付ける（線が上がった時点で実行中の命令は、最後まで実行する）', () => {
    const { machine, line } = machineWithLine();
    expect(machine.step()).toMatchObject({ status: 'executed', pc: 0x0100 });
    line.requested = true;
    expect(machine.step()).toMatchObject({ status: 'interrupt', pc: 0x0101 });
    expect(machine.memory.peek(0xEFFE)).toBe(0x01);
  });
});

describe('INT の受け付け: IM 0', () => {
  it.each([0, 1, 2, 3, 4, 5, 6, 7])(
    'データバスの命令が RST p（11 ppp 111、ppp = %i）なら、その番地へ飛ぶ。13 T ステート',
    (p) => {
      const { machine, line } = machineWithLine({ state: { IM: 0 } });
      line.requested = true;
      line.value = 0xC7 | (p << 3);

      const result = machine.step();

      expect(result).toMatchObject({ status: 'interrupt', interrupt: 'INT', tStates: 13, bytes: [] });
      expect(machine.state().PC).toBe(p * 8);
      expect(machine.state().SP).toBe(0xEFFE);
      expect(result.memoryReads).toEqual([]);
      expect(result.memoryWrites).toHaveLength(2);
    },
  );

  it('何もつながっていないバスの値（0xFF）は RST 38H（IM 1 と同じ場所）', () => {
    const { machine, line } = machineWithLine({ state: { IM: 0 } });
    line.requested = true;
    machine.step();
    expect(machine.state().PC).toBe(0x0038);
  });

  it('RST 以外の値（NOP、LD A,n、JP、CALL、HALT、RST に 1 ビット足りない値）は、RST 38H として扱う', () => {
    for (const value of [0x00, 0x3E, 0xC3, 0xCD, 0x76, 0xC6, 0xD5, 0x47, 0x87, 0xFE, 0xBF, 0x7F]) {
      const { machine, line } = machineWithLine({ state: { IM: 0 } });
      line.requested = true;
      line.value = value;
      const result = machine.step();
      expect(machine.state().PC, `0x${value.toString(16)}`).toBe(0x0038);
      expect(result.tStates).toBe(13);
    }
  });

  it('データバスの値は、下位 8bit だけを使う', () => {
    const { machine, line } = machineWithLine({ state: { IM: 0 } });
    line.requested = true;
    line.value = 0x1D7; // 下位 8bit は 0xD7 = RST 10H
    machine.step();
    expect(machine.state().PC).toBe(0x0010);
  });
});

describe('INT の受け付け: IM 2', () => {
  it('PC を積み、I × 256 + データバスの値、の番地から飛び先を読む（下位バイトが先）。19 T ステート', () => {
    const { machine, line } = machineWithLine({ state: { IM: 2, I: 0x40, PC: 0x0102 } });
    machine.memory.load(0x4010, [0x34, 0x12]);
    line.requested = true;
    line.value = 0x10;
    const before = machine.state();

    const result = machine.step();

    expect(machine.state()).toEqual({
      ...before,
      PC: 0x1234,
      SP: 0xEFFE,
      R: 0x11,
      IFF1: false,
      IFF2: false,
    });
    expect(result).toMatchObject({ status: 'interrupt', interrupt: 'INT', pc: 0x0102, bytes: [], tStates: 19 });
    expect(result.memoryWrites).toEqual([
      { address: 0xEFFF, oldValue: 0x00, newValue: 0x01, status: 'written' },
      { address: 0xEFFE, oldValue: 0x00, newValue: 0x02, status: 'written' },
    ]);
    // 表の読み出しは、命令の取り出しではなく、データの読み出し
    expect(result.memoryReads).toEqual([
      { address: 0x4010, value: 0x34, kind: 'data' },
      { address: 0x4011, value: 0x12, kind: 'data' },
    ]);
  });

  it('データバスが 0xFF なら、I × 256 + 0xFF と、その次の番地（I + 1 の 00）から読む', () => {
    const { machine, line } = machineWithLine({ state: { IM: 2, I: 0x40 } });
    machine.memory.load(0x40FF, [0x78, 0x56]);
    line.requested = true;
    const result = machine.step();
    expect(machine.state().PC).toBe(0x5678);
    expect(result.memoryReads.map(({ address }) => address)).toEqual([0x40FF, 0x4100]);
  });

  it('表が 0xFFFF をまたぐなら、上位バイトは 0x0000 から読む', () => {
    const { machine, line } = machineWithLine({ state: { IM: 2, I: 0xFF } });
    machine.memory.load(0xFFFF, [0xCD]);
    machine.memory.load(0x0000, [0xAB]);
    line.requested = true;
    const result = machine.step();
    expect(machine.state().PC).toBe(0xABCD);
    expect(result.memoryReads.map(({ address }) => address)).toEqual([0xFFFF, 0x0000]);
  });

  it('データバスの値は、偶数に丸めない。I と組み合わせる（I = 0x12、バス = 0x35 → 0x1235）', () => {
    const { machine, line } = machineWithLine({ state: { IM: 2, I: 0x12 } });
    machine.memory.load(0x1235, [0x00, 0x90]);
    line.requested = true;
    line.value = 0x35;
    machine.step();
    expect(machine.state().PC).toBe(0x9000);
  });

  it('データバスの値は、下位 8bit だけを使う（表の番地の上位バイトは、I だけで決まる）', () => {
    const { machine, line } = machineWithLine({ state: { IM: 2, I: 0x40 } });
    machine.memory.load(0x40F0, [0x00, 0x90]);
    machine.memory.load(0x41F0, [0x00, 0xA0]);
    line.requested = true;
    line.value = 0x1F0;
    const result = machine.step();
    expect(machine.state().PC).toBe(0x9000);
    expect(result.memoryReads.map(({ address }) => address)).toEqual([0x40F0, 0x40F1]);
  });

  it('戻り先を積んだ場所が、表と重なっていれば、積んだ後の値を読む（積むのが先）', () => {
    // SP = 0x4012 → 0x4011 に上位（0x01）、0x4010 に下位（0x00）を積む。表も 0x4010
    const { machine, line } = machineWithLine({ state: { IM: 2, I: 0x40, SP: 0x4012 } });
    line.requested = true;
    line.value = 0x10;
    machine.step();
    expect(machine.state().PC).toBe(0x0100);
  });
});

describe('INT を受け付けない場合', () => {
  it('IFF1 が 0 なら、線が有効でも受け付けない。線も読まない', () => {
    const { machine, line } = machineWithLine({ state: { IFF1: false, IFF2: true } });
    line.requested = true;
    const results = machine.stepN(3);
    expect(results.map(({ status }) => status)).toEqual(['executed', 'executed', 'executed']);
    expect(line.reads).toBe(0);
    expect(machine.cpu.interruptPending).toBe(false);
    expect(line.reads).toBe(0);
  });

  it('線が有効でなければ、受け付けない', () => {
    const { machine, line } = machineWithLine();
    const results = machine.stepN(3);
    expect(results.map(({ status }) => status)).toEqual(['executed', 'executed', 'executed']);
    // IFF1 が立っているあいだは、命令ごとに 1 回ずつ読む
    expect(line.reads).toBe(3);
  });

  it('線がつながっていない CPU は、IFF1 が 1 でも受け付けない', () => {
    const machine = createTestMachine({ origin: 0x0100, program: [NOP, NOP, HALT], state: ENABLED });
    expect(machine.cpu.interruptPending).toBe(false);
    expect(machine.stepN(2).map(({ status }) => status)).toEqual(['executed', 'executed']);
  });

  it('受け付ける前に線が下がれば、受け付けない（レベルで見る。覚えておかない）', () => {
    const { machine, line } = machineWithLine({ program: [DI, NOP, EI, NOP, NOP, HALT] });
    machine.step(); // DI
    line.requested = true;
    machine.step(); // NOP（割り込み禁止中）
    line.requested = false;
    const results = machine.stepN(3); // EI / NOP / NOP
    expect(results.map(({ status }) => status)).toEqual(['executed', 'executed', 'executed']);
  });

  it('受け付けた後は IFF1 が 0 なので、線が有効なままでも、もう一度は受け付けない', () => {
    const { machine, line } = machineWithLine();
    machine.memory.load(0x0038, [NOP, NOP, NOP]);
    line.requested = true;
    expect(machine.step().status).toBe('interrupt');
    expect(machine.stepN(3).map(({ status }) => status)).toEqual(['executed', 'executed', 'executed']);
    expect(machine.state().SP).toBe(0xEFFE);
  });
});

describe('EI の直後の 1 命令', () => {
  it('EI の次の 1 命令が終わるまでは、受け付けない。そのあいだ、線も読まない', () => {
    const { machine, line } = machineWithLine({
      program: [EI, NOP, NOP, HALT],
      state: { IFF1: false, IFF2: false },
    });
    line.requested = true;

    const results = machine.stepN(3);

    expect(results.map(({ status, pc }) => [status, pc])).toEqual([
      ['executed', 0x0100], // EI
      ['executed', 0x0101], // NOP（EI の直後の 1 命令）
      ['interrupt', 0x0102],
    ]);
    // 線を読んだのは、受け付けたステップの 1 回だけ
    expect(line.reads).toBe(1);
    expect(keysOf(results[0]!)).toEqual(['PC', 'R', 'IFF1', 'IFF2', 'eiDelay']);
    expect(keysOf(results[1]!)).toEqual(['PC', 'R', 'eiDelay']);
    expect(keysOf(results[2]!)).toEqual(['SP', 'PC', 'R', 'IFF1', 'IFF2']);
  });

  it('interruptPending は、EI の直後は偽で、次の 1 命令の後に真になる', () => {
    const { machine, line } = machineWithLine({
      program: [EI, NOP, NOP, HALT],
      state: { IFF1: false, IFF2: false },
    });
    line.requested = true;
    const pending = [machine.cpu.interruptPending];
    for (let i = 0; i < 3; i++) {
      machine.step();
      pending.push(machine.cpu.interruptPending);
    }
    //                  はじめ  EI    NOP   受け付け
    expect(pending).toEqual([false, false, true, false]);
  });

  it('EI / RETI: 戻る命令は必ず実行される。線が有効なままなら、戻った先でもう一度受け付ける（スタックは深くならない）', () => {
    const { machine, line } = machineWithLine();
    machine.memory.load(0x0038, [EI, ...RETI]);
    line.requested = true;

    const results = machine.stepN(6);

    expect(results.map(({ status, pc }) => [status, pc])).toEqual([
      ['interrupt', 0x0100],
      ['executed', 0x0038], // EI
      ['executed', 0x0039], // RETI
      ['interrupt', 0x0100],
      ['executed', 0x0038],
      ['executed', 0x0039],
    ]);
    expect(machine.state().SP).toBe(0xF000);
  });

  it('EI が続くあいだは、受け付けない（最後の EI の次の 1 命令の後で受け付ける）', () => {
    const { machine, line } = machineWithLine({
      program: [EI, EI, EI, NOP, NOP, HALT],
      state: { IFF1: false, IFF2: false },
    });
    line.requested = true;
    expect(machine.stepN(5).map(({ status, pc }) => [status, pc])).toEqual([
      ['executed', 0x0100],
      ['executed', 0x0101],
      ['executed', 0x0102],
      ['executed', 0x0103],
      ['interrupt', 0x0104],
    ]);
  });

  it('EI / DI: 1 度も受け付けない', () => {
    const { machine, line } = machineWithLine({
      program: [EI, DI, NOP, NOP, HALT],
      state: { IFF1: false, IFF2: false },
    });
    line.requested = true;
    expect(machine.runUntilHalt().steps).toBe(5);
    expect(machine.state().SP).toBe(0xF000);
  });

  it('EI / HALT: HALT は実行され、その後で受け付ける。積む戻り先は、HALT の次の命令', () => {
    const { machine, line } = machineWithLine({
      program: [EI, HALT, NOP, HALT],
      state: { IFF1: false, IFF2: false },
    });
    line.requested = true;

    const results = machine.stepN(3);

    expect(results.map(({ status, pc, halted }) => [status, pc, halted])).toEqual([
      ['executed', 0x0100, false],
      ['executed', 0x0101, true],
      ['interrupt', 0x0102, false],
    ]);
    expect([machine.memory.peek(0xEFFE), machine.memory.peek(0xEFFF)]).toEqual([0x02, 0x01]);
    expect(machine.state().halted).toBe(false);
  });

  it('EI の次が未実装の並びなら、何も変えずに止まる（eiDelay も立ったまま）', () => {
    const { machine, line } = machineWithLine({
      program: [EI, ED, 0x00, NOP],
      state: { IFF1: false, IFF2: false },
    });
    line.requested = true;
    machine.step();
    const before = machine.state();
    expect(before.eiDelay).toBe(true);

    for (let i = 0; i < 3; i++) {
      const result = machine.step();
      expect(result).toMatchObject({ status: 'unimplemented', bytes: [ED, 0x00], tStates: 0, stateChanges: [] });
      expect(machine.state()).toEqual(before);
    }
    expect(machine.cpu.interruptPending).toBe(false);

    // 4 バイトの未実装の並び（DD CB d 00）でも同じ
    const other = machineWithLine({ program: [EI, 0xDD, 0xCB, 0x05, 0x00], state: { IFF1: false } });
    other.machine.step();
    expect(other.machine.step().status).toBe('unimplemented');
    expect(other.machine.state().eiDelay).toBe(true);
    // プレフィックスなしの表に無い 1 バイト（プレフィックスが続く並びの 2 バイト目など）でも同じ
    const third = machineWithLine({ program: [EI, 0xDD, 0xDD], state: { IFF1: false } });
    third.machine.step();
    expect(third.machine.step().status).toBe('unimplemented');
    expect(third.machine.state().eiDelay).toBe(true);
  });

  it('eiDelay は、プレフィックスつきの命令を実行しても消える', () => {
    for (const program of [
      [EI, 0xCB, 0x00, NOP], // RLC B
      [EI, ED, 0x44, NOP], // NEG
      [EI, 0xDD, 0x23, NOP], // INC IX
      [EI, 0xDD, 0xCB, 0x00, 0x06, NOP], // RLC (IX+0)
    ]) {
      const { machine, line } = machineWithLine({ program, state: { IFF1: false, IX: 0x9000 } });
      line.requested = true;
      const results = machine.stepN(3);
      expect(results.map(({ status }) => status)).toEqual(['executed', 'executed', 'interrupt']);
      expect(keysOf(results[1]!)).toContain('eiDelay');
    }
  });
});

describe('HALT と割り込み', () => {
  it('停止中に INT が来れば、停止を解除して受け付ける。積む戻り先は、HALT の次の命令', () => {
    const { machine, line } = machineWithLine({ program: [HALT, NOP, HALT] });
    expect(machine.step()).toMatchObject({ status: 'executed', halted: true });
    // 来るまでは、停止中の 1 サイクルを進めるだけ（4 T、R +1）
    expect(machine.step()).toMatchObject({ status: 'halted', tStates: 4, halted: true });
    expect(machine.step()).toMatchObject({ status: 'halted', tStates: 4, halted: true });
    expect(machine.state().R).toBe(0x13);

    line.requested = true;
    const result = machine.step();

    expect(result).toMatchObject({ status: 'interrupt', interrupt: 'INT', pc: 0x0101, tStates: 13, halted: false });
    expect(keysOf(result)).toEqual(['SP', 'PC', 'R', 'IFF1', 'IFF2', 'halted']);
    expect(machine.state()).toMatchObject({ halted: false, PC: 0x0038, SP: 0xEFFE, R: 0x14 });
    expect([machine.memory.peek(0xEFFE), machine.memory.peek(0xEFFF)]).toEqual([0x01, 0x01]);
  });

  it('処理から戻ると、HALT の次の命令から続く', () => {
    const { machine, line } = machineWithLine({ program: [HALT, 0x3E, 0x77, HALT] });
    machine.memory.load(0x0038, [...RETI]);
    machine.step();
    line.requested = true;
    machine.step();
    line.requested = false;
    machine.step(); // RETI
    expect(machine.step()).toMatchObject({ status: 'executed', pc: 0x0101, bytes: [0x3E, 0x77] });
    expect(machine.state().A).toBe(0x77);
  });

  it('IFF1 が 0 なら、停止中に INT が来ても起きない', () => {
    const { machine, line } = machineWithLine({ program: [HALT], state: { IFF1: false, IFF2: false } });
    machine.step();
    line.requested = true;
    for (let i = 0; i < 5; i++) {
      expect(machine.step()).toMatchObject({ status: 'halted', tStates: 4, halted: true });
    }
    expect(machine.cpu.interruptPending).toBe(false);
    expect(line.reads).toBe(0);
  });

  it('停止中の 1 サイクルでも、eiDelay は消える（実行では作れない組み合わせ。状態を直接入れた場合）', () => {
    const { machine, line } = machineWithLine({ state: { halted: true, eiDelay: true } });
    line.requested = true;
    expect(machine.cpu.interruptPending).toBe(false);
    const cycle = machine.step();
    expect(cycle.status).toBe('halted');
    expect(keysOf(cycle)).toEqual(['R', 'eiDelay']);
    expect(machine.cpu.interruptPending).toBe(true);
    expect(machine.step().status).toBe('interrupt');
  });
});

describe('NMI', () => {
  it('requestNmi() は控えるだけ。次のステップで受け付ける: IFF1 を下ろし（IFF2 はそのまま）、PC を積んで 0x0066 へ。11 T ステート、R +1', () => {
    const { machine } = machineWithLine({ state: { PC: 0x0102 } });
    machine.step(); // 0x0102 の NOP
    const untouched = machine.state();

    machine.cpu.requestNmi();

    expect(machine.state()).toEqual({ ...untouched, nmiPending: true });
    expect(machine.cpu.interruptPending).toBe(true);
    // 命令の実行の外で状態を変えたので、直前の命令の記録は無効になる
    expect(machine.cpu.lastResult()).toBeUndefined();
    expect(machine.cpu.lastTrace).toBeUndefined();

    const before = machine.state();
    const result = machine.step();

    expect(machine.state()).toEqual({
      ...before,
      PC: 0x0066,
      SP: 0xEFFE,
      R: 0x12,
      IFF1: false,
      IFF2: true,
      nmiPending: false,
    });
    expect(result).toEqual({
      status: 'interrupt',
      interrupt: 'NMI',
      pc: 0x0103,
      bytes: [],
      tStates: 11,
      halted: false,
      stateChanges: [
        { key: 'SP', oldValue: 0xF000, newValue: 0xEFFE },
        { key: 'PC', oldValue: 0x0103, newValue: 0x0066 },
        { key: 'R', oldValue: 0x11, newValue: 0x12 },
        { key: 'IFF1', oldValue: 1, newValue: 0 },
        { key: 'nmiPending', oldValue: 1, newValue: 0 },
      ],
      changedFlags: 0,
      memoryReads: [],
      memoryWrites: [
        { address: 0xEFFF, oldValue: 0x00, newValue: 0x01, status: 'written' },
        { address: 0xEFFE, oldValue: 0x00, newValue: 0x03, status: 'written' },
      ],
      ioEvents: [],
    });
    expect(machine.cpu.lastTrace?.interrupt).toBe('NMI');
    expect(machine.cpu.interruptPending).toBe(false);
  });

  it('IFF1 が 0 でも受け付ける（マスクできない）。IFF2 は変えない', () => {
    for (const [iff1, iff2] of [
      [false, false],
      [false, true],
      [true, false],
      [true, true],
    ] as const) {
      const { machine } = machineWithLine({ state: { IFF1: iff1, IFF2: iff2 } });
      machine.cpu.requestNmi();
      expect(machine.step()).toMatchObject({ status: 'interrupt', interrupt: 'NMI', tStates: 11 });
      const state = machine.state();
      expect([state.IFF1, state.IFF2, state.PC], `${iff1},${iff2}`).toEqual([false, iff2, 0x0066]);
    }
  });

  it('割り込みモードに関係なく 0x0066 へ飛ぶ。IM 2 でも表は読まず、データバスの値も使わない', () => {
    for (const mode of [0, 1, 2] as const) {
      const { machine, line } = machineWithLine({ state: { IM: mode, I: 0x40 } });
      machine.memory.load(0x40FF, [0x34, 0x12]);
      line.value = 0xC7;
      machine.cpu.requestNmi();
      const result = machine.step();
      expect(machine.state().PC).toBe(0x0066);
      expect(result.tStates).toBe(11);
      expect(result.memoryReads).toEqual([]);
    }
  });

  it('受け付ける前に何度呼んでも、受け付けは 1 回', () => {
    const { machine } = machineWithLine({ state: { IFF1: false, IFF2: false } });
    machine.memory.load(0x0066, [NOP, NOP]);
    machine.cpu.requestNmi();
    machine.cpu.requestNmi();
    machine.cpu.requestNmi();
    expect(machine.stepN(3).map(({ status }) => status)).toEqual(['interrupt', 'executed', 'executed']);
  });

  it('EI の直後でも、すぐに受け付ける（eiDelay も消える）', () => {
    const { machine } = machineWithLine({ program: [EI, NOP, HALT], state: { IFF1: false, IFF2: false } });
    machine.step();
    machine.cpu.requestNmi();
    const result = machine.step();
    expect(result).toMatchObject({ status: 'interrupt', interrupt: 'NMI', pc: 0x0101 });
    expect(keysOf(result)).toEqual(['SP', 'PC', 'R', 'IFF1', 'eiDelay', 'nmiPending']);
    expect(machine.state()).toMatchObject({ IFF1: false, IFF2: true, eiDelay: false, nmiPending: false });
  });

  it('停止中でも受け付けて、停止を解除する（IFF1 が 0 でも）', () => {
    const { machine } = machineWithLine({ program: [HALT, NOP], state: { IFF1: false, IFF2: false } });
    machine.step();
    machine.cpu.requestNmi();
    const result = machine.step();
    expect(result).toMatchObject({ status: 'interrupt', interrupt: 'NMI', pc: 0x0101, halted: false });
    expect(machine.state().halted).toBe(false);
  });

  it('INT と同時なら、NMI が先。INT は、RETN で IFF1 が戻った後に受け付ける', () => {
    const { machine, line } = machineWithLine();
    machine.memory.load(0x0066, [...RETN]);
    machine.memory.load(0x0038, [NOP]);
    line.requested = true;
    machine.cpu.requestNmi();

    const results = machine.stepN(4);

    expect(results.map(({ status, interrupt, pc }) => [status, interrupt, pc])).toEqual([
      ['interrupt', 'NMI', 0x0100],
      ['executed', undefined, 0x0066], // RETN: IFF1 ← IFF2（= 1）
      ['interrupt', 'INT', 0x0100],
      ['executed', undefined, 0x0038],
    ]);
  });

  it('NMI の処理のあいだは、INT を受け付けない（IFF1 が 0）。RETN で、NMI の前の許可・禁止に戻る', () => {
    for (const enabled of [true, false]) {
      const { machine, line } = machineWithLine({ state: { IFF1: enabled, IFF2: enabled } });
      machine.memory.load(0x0066, [NOP, NOP, ...RETN]);
      machine.cpu.requestNmi();
      machine.step();
      line.requested = true;
      expect(machine.stepN(3).map(({ status }) => status)).toEqual(['executed', 'executed', 'executed']);
      expect(machine.state()).toMatchObject({ PC: 0x0100, IFF1: enabled, IFF2: enabled, SP: 0xF000 });
      expect(machine.step().status).toBe(enabled ? 'interrupt' : 'executed');
    }
  });

  it('reset() で、NMI の控えと eiDelay は消える', () => {
    const { machine } = machineWithLine({ state: { eiDelay: true } });
    machine.cpu.requestNmi();
    machine.cpu.reset();
    expect(machine.state()).toMatchObject({ nmiPending: false, eiDelay: false });
    expect(machine.cpu.interruptPending).toBe(false);
  });
});

describe('割り込みの受け付け: 境界', () => {
  it('R は下位 7 ビットだけが進み、bit7 は変わらない', () => {
    for (const [before, after] of [
      [0x00, 0x01],
      [0x7F, 0x00],
      [0x80, 0x81],
      [0xFF, 0x80],
    ] as const) {
      const int = machineWithLine({ state: { R: before } });
      int.line.requested = true;
      int.machine.step();
      expect(int.machine.state().R, `INT ${before}`).toBe(after);

      const nmi = machineWithLine({ state: { R: before } });
      nmi.machine.cpu.requestNmi();
      nmi.machine.step();
      expect(nmi.machine.state().R, `NMI ${before}`).toBe(after);
    }
  });

  it('戻り先の上位・下位を取り違えない（PC = 0xABCD）', () => {
    const { machine, line } = machineWithLine({ state: { PC: 0xABCD } });
    line.requested = true;
    machine.step();
    expect([machine.memory.peek(0xEFFF), machine.memory.peek(0xEFFE)]).toEqual([0xAB, 0xCD]);
  });

  it('スタックが 0x0000 をまたいでも、番地は 16bit で一周する', () => {
    const { machine, line } = machineWithLine({ state: { SP: 0x0001, PC: 0x1234 } });
    line.requested = true;
    const result = machine.step();
    expect(result.memoryWrites.map(({ address, newValue }) => [address, newValue])).toEqual([
      [0x0000, 0x12],
      [0xFFFF, 0x34],
    ]);
    expect(machine.state().SP).toBe(0xFFFF);
  });

  it('スタックが ROM なら、戻り先は書けないが、受け付けはする（書き込みの結果は記録に残る）', () => {
    const { machine, line } = machineWithLine({
      origin: 0x8000,
      regions: [
        { start: 0x0000, size: 0x4000, kind: 'rom' },
        { start: 0x4000, size: 0xC000, kind: 'ram' },
      ],
      state: { SP: 0x2000 },
    });
    line.requested = true;
    const result = machine.step();
    expect(machine.state()).toMatchObject({ PC: 0x0038, SP: 0x1FFE });
    expect(result.memoryWrites.map(({ status }) => status)).toEqual(['rom-protected', 'rom-protected']);
    expect([machine.memory.peek(0x1FFE), machine.memory.peek(0x1FFF)]).toEqual([0x00, 0x00]);
  });

  it('フラグと、ほかのレジスタは変えない', () => {
    for (const flags of [0x00, 0xFF]) {
      const { machine, line } = machineWithLine({ state: { F: flags, A: 0x5A, B: 0x12, IX: 0x3456 } });
      line.requested = true;
      const result = machine.step();
      expect(result.changedFlags).toBe(0);
      expect(machine.state()).toMatchObject({ F: flags, A: 0x5A, B: 0x12, IX: 0x3456 });
    }
  });
});

describe('interruptPending', () => {
  it('「次のステップが割り込みの受け付けになる」ことと、すべての組み合わせで一致する。読んでも何も変わらない', () => {
    const flags = [false, true];
    let checked = 0;
    for (const iff1 of flags) {
      for (const eiDelay of flags) {
        for (const nmiPending of flags) {
          for (const halted of flags) {
            for (const requested of flags) {
              for (const connected of flags) {
                const line = new TestLine();
                line.requested = requested;
                const machine = createTestMachine({
                  origin: 0x0100,
                  program: [NOP, NOP],
                  interrupts: connected ? line : undefined,
                  state: { ...ENABLED, IFF1: iff1, eiDelay, nmiPending, halted },
                });
                const before = machine.state();

                const pending = machine.cpu.interruptPending;
                expect(machine.cpu.interruptPending).toBe(pending);
                expect(machine.state()).toEqual(before);

                const expected = nmiPending || (iff1 && !eiDelay && connected && requested);
                const label = JSON.stringify({ iff1, eiDelay, nmiPending, halted, requested, connected });
                expect(pending, label).toBe(expected);
                const result = machine.step();
                expect(result.status === 'interrupt', label).toBe(expected);
                if (expected) {
                  expect(result.interrupt, label).toBe(nmiPending ? 'NMI' : 'INT');
                } else {
                  expect(result.status, label).toBe(halted ? 'halted' : 'executed');
                }
                checked++;
              }
            }
          }
        }
      }
    }
    expect(checked).toBe(64);
  });
});

describe('iff1', () => {
  it('IFF1 の値を返す（IFF2 ではない）。読んでも何も変わらない', () => {
    for (const [iff1, iff2] of [
      [false, false],
      [false, true],
      [true, false],
      [true, true],
    ] as const) {
      const machine = createTestMachine({ state: { IFF1: iff1, IFF2: iff2 } });
      const before = machine.state();
      expect(machine.cpu.iff1, `${iff1},${iff2}`).toBe(iff1);
      expect(machine.state()).toEqual(before);
    }
  });

  it('EI / DI / 割り込みの受け付けに追従する', () => {
    const { machine, line } = machineWithLine({
      program: [EI, NOP, DI, HALT],
      state: { IFF1: false, IFF2: false },
    });
    machine.memory.load(0x0038, [...RETI]);
    const seen = [machine.cpu.iff1];
    machine.step(); // EI
    seen.push(machine.cpu.iff1);
    machine.step(); // NOP
    line.requested = true;
    machine.step(); // 受け付け
    seen.push(machine.cpu.iff1);
    expect(seen).toEqual([false, true, false]);
  });
});

describe('状態のフィールド eiDelay / nmiPending', () => {
  it('setState で入れられる。真偽値でなければ例外で、状態は変わらない', () => {
    const machine = createTestMachine();
    machine.cpu.setState({ eiDelay: true, nmiPending: true });
    expect(machine.state()).toMatchObject({ eiDelay: true, nmiPending: true });

    const before = machine.state();
    expect(() => machine.cpu.setState({ eiDelay: 1 as unknown as boolean })).toThrow(TypeError);
    expect(() => machine.cpu.setState({ A: 0x12, nmiPending: 0 as unknown as boolean })).toThrow(TypeError);
    expect(machine.state()).toEqual(before);
  });

  it('詰めた状態（savePackedState / loadPackedState）でも往復する', () => {
    const machine = createTestMachine({ state: { eiDelay: true, nmiPending: true, IFF1: true } });
    const packed = new Uint16Array(64);
    machine.cpu.savePackedState(packed, 3);
    const saved = machine.state();
    machine.cpu.reset();
    expect(machine.state()).toMatchObject({ eiDelay: false, nmiPending: false });
    machine.cpu.loadPackedState(packed, 3);
    expect(machine.state()).toEqual(saved);
  });
});

describe('割り込みで動くプログラム', () => {
  it('主ループがカウンタを進め、割り込みのたびに別のカウンタを進める（IM 1）', () => {
    const line = new TestLine();
    const machine = createTestMachine({
      interrupts: line,
      program: [
        0x31, 0x00, 0xF0, // 0000: LD SP,0xF000
        ED, 0x56, //         0003: IM 1
        EI, //               0005: EI
        0x04, //             0006: LOOP: INC B
        0x18, 0xFD, //       0007: JR LOOP
      ],
      state: { B: 0x00, C: 0x00 },
    });
    //                           PUSH AF / INC C / POP AF / EI / RETI
    machine.memory.load(0x0038, [0xF5, 0x0C, 0xF1, EI, ...RETI]);

    let accepted = 0;
    for (let step = 0; step < 400; step++) {
      // 50 ステップごとに、割り込みを 1 回要求する。受け付けられたら、要求を下ろす
      if (step % 50 === 25) {
        line.requested = true;
      }
      const result = machine.step();
      if (result.status === 'interrupt') {
        accepted++;
        line.requested = false;
        // 主ループの中（INC B か JR）で割り込まれている
        expect([0x0006, 0x0007]).toContain(result.pc);
      }
    }

    expect(accepted).toBe(8);
    const state = machine.state();
    expect(state.C).toBe(8);
    // 400 ステップ = 準備 3 + 受け付け 8 + 処理 8 × 5 + 主ループ 349（INC B と JR が交互）
    expect(state.B).toBe(175);
    expect(state.SP).toBe(0xF000);
    expect([state.IFF1, state.IFF2]).toEqual([true, true]);
  });

  it('IM 2: 表から引いた番地の処理が動く', () => {
    const line = new TestLine();
    line.value = 0x02;
    const machine = createTestMachine({
      interrupts: line,
      program: [
        0x31, 0x00, 0xF0, // 0000: LD SP,0xF000
        0x3E, 0x80, //       0003: LD A,0x80
        ED, 0x47, //         0005: LD I,A
        ED, 0x5E, //         0007: IM 2
        EI, //               0009: EI
        HALT, //             000A: HALT（割り込みを待つ）
        HALT, //             000B: HALT
      ],
    });
    machine.memory.load(0x8002, [0x00, 0x90]); // 表: 0x9000
    //                           LD D,0x5A / DI / RETI（戻った後は、割り込み禁止）
    machine.memory.load(0x9000, [0x16, 0x5A, DI, ...RETI]);

    machine.stepN(6); // HALT まで
    expect(machine.state()).toMatchObject({ halted: true, I: 0x80, IM: 2 });
    line.requested = true;
    const acceptance = machine.step();
    expect(acceptance).toMatchObject({ status: 'interrupt', tStates: 19, pc: 0x000B });
    line.requested = false;
    const summary = machine.runUntilHalt();

    expect(summary.steps).toBe(4); // LD D / DI / RETI / HALT
    expect(machine.state()).toMatchObject({ D: 0x5A, PC: 0x000C, halted: true, IFF1: false });
  });
});

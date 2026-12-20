// `History.forBoard` の、履歴を動かす操作を止めておく 2 つの印（Stage 4a ステップ 4。docs/architecture.md S4a-8 (g)）。
//
// 内部の道の `setRebuilding`（ボードの立て直しの間）と `beginOutsideCall`・`endOutsideCall`（ボードのデバイスが、
// core の外のコードを呼んでいる間）は、1 つの値のビットとして持つ（1 命令ごとの読み出しを増やさないため）。
// ここでは、2 つが互いを消さないことと、確かめる順（立て直し → 命令の実行中 → 外のコード）を、履歴だけで確かめる。

import { describe, expect, it } from 'vitest';
import { History, LedArray, MappedMemory, PortIOBus, STANDARD_MEMORY_MAP, Z80Cpu } from '../../../src/core';
import type { HistoryBranchPolicy, IODevice } from '../../../src/core';
import { BoardGate } from '../../../src/core/gate';

const PORT_PROBE = 0x30;

const REBUILT = 'while the board is being rebuilt';
const STEP = 'while a step is in progress';
const HOST_FS = 'while a HostFS command is in progress';

function machine(policy: HistoryBranchPolicy = 'forbid') {
  const { gate, control } = BoardGate.create();
  const memory = MappedMemory.gated(STANDARD_MEMORY_MAP, gate);
  const io = PortIOBus.gated(gate);
  const leds = LedArray.gated({}, gate);
  io.part.attach(leds.part.ports, leds.part);
  let onRead: () => void = () => {};
  const probe: IODevice = {
    read: () => {
      onRead();
      return 0x77;
    },
  };
  io.part.attach(PORT_PROBE, probe);
  const cpu = Z80Cpu.gated(memory.part, io.part, {}, gate);
  // NOP ×4、IN A,(0x30)、NOP ×3、HALT。
  memory.part.load(0x4000, [0x00, 0x00, 0x00, 0x00, 0xDB, PORT_PROBE, 0x00, 0x00, 0x00, 0x76]);
  cpu.part.setState({ PC: 0x4000, SP: 0xFFF0 });
  const history = History.forBoard({
    cpu: cpu.part,
    cpuInternal: cpu.internal,
    memory: memory.part,
    memoryInternal: memory.internal,
    deviceInternals: [leds.internal],
    gate,
    gateControl: control,
    branchPolicy: policy,
  });
  return {
    gate,
    history: history.part,
    internal: history.internal,
    setOnRead: (next: () => void) => {
      onRead = next;
    },
    snapshot: () => ({
      pc: cpu.part.getState().PC,
      length: history.part.length,
      position: history.part.position,
      steps: history.part.totalSteps,
      recording: history.part.recording,
      gate: gate.state,
    }),
  };
}

type Machine = ReturnType<typeof machine>;

/** 履歴を動かす公開の入口（S4a-8 (g) が挙げる 7 つ）。 */
const ENTRIES: readonly [string, (m: Machine) => void][] = [
  ['advance', (m) => m.history.advance()],
  ['seek', (m) => m.history.seek(0)],
  ['stepBack', (m) => m.history.stepBack()],
  ['stepForward', (m) => m.history.stepForward()],
  ['clear', (m) => m.history.clear()],
  ['reset', (m) => m.history.reset()],
  ['setRecording', (m) => m.history.setRecording(false)],
];

function ran(policy: HistoryBranchPolicy = 'forbid'): Machine {
  const m = machine(policy);
  m.history.advance();
  m.history.advance();
  return m;
}

describe("History.forBoard（'forbid'）: 外のコードを呼んでいる間の印", () => {
  it.each(ENTRIES)('立っている間、%s は、何も変えずに断る。下ろせば、通る', (name, run) => {
    const m = ran();
    const before = m.snapshot();
    m.internal.beginOutsideCall();
    expect(() => run(m)).toThrow(`History.${name} is not allowed ${HOST_FS}`);
    expect(m.snapshot()).toEqual(before);
    expect(m.internal.isRebuilding()).toBe(false);
    expect(m.internal.isBusy()).toBe(false);
    m.internal.endOutsideCall();
    expect(() => run(m)).not.toThrow();
  });

  it('立てていなければ、断らない。2 度立てても、1 度下ろせば、下りる（数えない）', () => {
    const m = ran();
    m.internal.endOutsideCall();
    expect(() => m.history.advance()).not.toThrow();
    m.internal.beginOutsideCall();
    m.internal.beginOutsideCall();
    expect(() => m.history.advance()).toThrow(HOST_FS);
    m.internal.endOutsideCall();
    expect(() => m.history.advance()).not.toThrow();
  });

  it('読み出し（length・position・recording・isAtLatest・totalSteps）は、立っている間も通る', () => {
    const m = ran();
    m.internal.beginOutsideCall();
    expect(m.history.length).toBe(2);
    expect(m.history.position).toBe(2);
    expect(m.history.recording).toBe(true);
    expect(m.history.isAtLatest).toBe(true);
    expect(m.history.totalSteps).toBe(2);
  });

  it("'truncate' の履歴（forBoard）は、印を見ない", () => {
    const m = ran('truncate');
    m.internal.beginOutsideCall();
    m.internal.setRebuilding(true);
    expect(() => m.history.advance()).not.toThrow();
    expect(() => m.history.seek(0)).not.toThrow();
  });
});

describe("History.forBoard（'forbid'）: 立て直しの印と、外のコードの印は、互いを消さない", () => {
  it('両方が立っていれば、立て直しの文。外のコードの印を下ろしても、立て直しの間のまま', () => {
    const m = ran();
    m.internal.setRebuilding(true);
    m.internal.beginOutsideCall();
    expect(m.internal.isRebuilding()).toBe(true);
    expect(() => m.history.seek(0)).toThrow(`History.seek is not allowed ${REBUILT}`);
    m.internal.endOutsideCall();
    expect(m.internal.isRebuilding()).toBe(true);
    expect(() => m.history.seek(0)).toThrow(`History.seek is not allowed ${REBUILT}`);
    m.internal.setRebuilding(false);
    expect(m.internal.isRebuilding()).toBe(false);
    expect(() => m.history.seek(0)).not.toThrow();
  });

  it('立て直しの印を下ろしても、外のコードの印は、立ったまま', () => {
    const m = ran();
    m.internal.beginOutsideCall();
    m.internal.setRebuilding(true);
    m.internal.setRebuilding(false);
    expect(m.internal.isRebuilding()).toBe(false);
    expect(() => m.history.seek(0)).toThrow(`History.seek is not allowed ${HOST_FS}`);
    m.internal.endOutsideCall();
    expect(() => m.history.seek(0)).not.toThrow();
  });

  it('立て直しの印を立て直しても（真 → 真、偽 → 偽）、外のコードの印は、変わらない', () => {
    const m = ran();
    m.internal.setRebuilding(false);
    expect(() => m.history.advance()).not.toThrow();
    m.internal.beginOutsideCall();
    m.internal.setRebuilding(false);
    expect(() => m.history.advance()).toThrow(HOST_FS);
    m.internal.setRebuilding(true);
    m.internal.setRebuilding(true);
    expect(() => m.history.advance()).toThrow(REBUILT);
    m.internal.endOutsideCall();
    m.internal.endOutsideCall();
    expect(m.internal.isRebuilding()).toBe(true);
    expect(() => m.history.advance()).toThrow(REBUILT);
  });
});

describe("History.forBoard（'forbid'）: 確かめる順（立て直し → 命令の実行中 → 外のコード）", () => {
  /** 5 つめの命令（IN）の中から `inside` を呼び、投げられたものを返す。 */
  function duringStep(m: Machine, inside: () => void): unknown {
    let thrown: unknown;
    m.setOnRead(() => {
      try {
        inside();
      } catch (error) {
        thrown = error;
      } finally {
        m.internal.endOutsideCall();
        m.internal.setRebuilding(false);
      }
    });
    for (let step = 0; step < 5; step++) {
      m.history.advance();
    }
    m.setOnRead(() => {});
    return thrown;
  }

  it.each([true, false])('命令の実行中（記録 %s）に、外のコードの印が立っていても、命令の実行中の文', (recording) => {
    const m = machine();
    m.history.setRecording(recording);
    const thrown = duringStep(m, () => {
      expect(m.internal.isBusy()).toBe(true);
      m.internal.beginOutsideCall();
      m.history.seek(0);
    });
    expect((thrown as Error).message).toBe(`History.seek is not allowed ${STEP}`);
    expect(m.history.totalSteps).toBe(5);
  });

  it('命令の実行中に、立て直しの印が立っていれば、立て直しの文', () => {
    const m = machine();
    const thrown = duringStep(m, () => {
      m.internal.beginOutsideCall();
      m.internal.setRebuilding(true);
      m.history.seek(0);
    });
    expect((thrown as Error).message).toBe(`History.seek is not allowed ${REBUILT}`);
  });

  it('命令の実行中で、印が無ければ、命令の実行中の文（今までどおり）', () => {
    const m = machine();
    const thrown = duringStep(m, () => {
      m.history.seek(0);
    });
    expect((thrown as Error).message).toBe(`History.seek is not allowed ${STEP}`);
  });
});

// 履歴の分岐の禁止（`'forbid'`）: 門の切り替え、再生の失敗、実行の途中の例外、再入の拒否、最後の守り
// （docs/architecture.md S4a-3 (d)）。要件: Stage 4a「履歴の分岐の禁止」。
//
// 門に従う部品と `History.forBoard` を、ボードを通さずに組む。ボードには付けられない試験用の機器
// （例外を投げる機器、門を確かめ忘れた機器、記録の途中で門の状態を見る変化）を使うため。
import { describe, expect, it, vi } from 'vitest';
import {
  History,
  LedArray,
  MappedMemory,
  PORT_LED,
  PastPositionError,
  PortIOBus,
  ResetRequiredError,
  STANDARD_MEMORY_MAP,
  Z80Cpu,
} from '../../../src/core';
import type { DeviceChange, DeviceChangeListener, HistoryBranchPolicy, IODevice } from '../../../src/core';
import type { DeviceInternal } from '../../../src/core/devices/device';
import { BoardGate } from '../../../src/core/gate';

/** 試験用の機器のポート。 */
const PORT_PROBE = 0x50;

/**
 * 門に従う部品と、`'forbid'` の履歴。
 *
 * プログラム（0x4000）: `LD A,0x5A` / `LD (0x8000),A` / `OUT (0x10),A` / `IN A,(0x50)` / `LD (0x8001),A` / `HALT`。
 * `probe` は、ポート 0x50 の機器（読むと、`onRead` を呼ぶ）。
 */
function machine(options: { policy?: HistoryBranchPolicy; onRead?: () => number } = {}) {
  const { gate, control } = BoardGate.create();
  const memory = MappedMemory.gated(STANDARD_MEMORY_MAP, gate);
  const io = PortIOBus.gated(gate);
  const leds = LedArray.gated({}, gate);
  io.part.attach(leds.part.ports, leds.part);
  let onRead = options.onRead ?? (() => 0x77);
  const probe: IODevice = { read: () => onRead() };
  io.part.attach(PORT_PROBE, probe);
  const cpu = Z80Cpu.gated(memory.part, io.part, {}, gate);
  memory.part.load(
    0x4000,
    [0x3E, 0x5A, 0x32, 0x00, 0x80, 0xD3, PORT_LED, 0xDB, PORT_PROBE, 0x32, 0x01, 0x80, 0x76],
  );
  cpu.part.setState({ PC: 0x4000, SP: 0xFFF0 });

  // 届け先を受け取るだけの、試験用の「デバイスの内部の道」。ここから、好きな変化を履歴へ届けられる。
  let listener: DeviceChangeListener | undefined;
  let locked = false;
  const fake: DeviceInternal = {
    reset: () => {},
    setChangeListener: (given) => {
      listener = given;
    },
    lockChangeListener: () => {
      locked = true;
    },
  };
  const history = History.forBoard({
    cpu: cpu.part,
    cpuInternal: cpu.internal,
    memory: memory.part,
    memoryInternal: memory.internal,
    deviceInternals: [leds.internal, fake],
    gate,
    gateControl: control,
    branchPolicy: options.policy ?? 'forbid',
  });
  const snapshot = () => ({
    cpu: cpu.part.getState(),
    memory: [memory.part.peek(0x8000), memory.part.peek(0x8001)],
    leds: leds.part.value,
    length: history.part.length,
    position: history.part.position,
    steps: history.part.totalSteps,
    tStates: history.part.totalTStates,
  });
  return {
    gate,
    control,
    memory,
    io,
    leds,
    cpu,
    history: history.part,
    historyInternal: history.internal,
    snapshot,
    /** 試験用の変化を、履歴へ届ける（デバイスが届けるのと同じ道）。 */
    deliver: (change: DeviceChange) => listener?.(change),
    isLocked: () => locked,
    hasListener: () => listener !== undefined,
    setOnRead: (next: () => number) => {
      onRead = next;
    },
  };
}

const NOTHING: DeviceChange = { undo: () => {}, redo: () => {} };

describe("History.forBoard（'forbid'）: 方針と届け先", () => {
  it("branchPolicy は 'forbid'。公開のコンストラクターで作った履歴は 'truncate'", () => {
    const { history, cpu, memory } = machine();
    expect(history.branchPolicy).toBe('forbid');
    expect(machine({ policy: 'truncate' }).history.branchPolicy).toBe('truncate');
    const plain = new History(
      new Z80Cpu(new MappedMemory(STANDARD_MEMORY_MAP), new PortIOBus()),
      new MappedMemory(STANDARD_MEMORY_MAP),
      [],
    );
    expect(plain.branchPolicy).toBe('truncate');
    void cpu;
    void memory;
  });

  it("'forbid' は、デバイスの届け先を固定する。'truncate' は固定しない", () => {
    expect(machine().isLocked()).toBe(true);
    expect(machine({ policy: 'truncate' }).isLocked()).toBe(false);
    const { leds } = machine();
    expect(leds.part.changeListener).toBeUndefined();
    expect(() => {
      leds.part.changeListener = undefined;
    }).toThrow('The change listener of this device is fixed by its board');
  });

  it('知らない方針は、断る', () => {
    expect(() => machine({ policy: 'branch' as HistoryBranchPolicy })).toThrow(RangeError);
  });
});

describe("History.forBoard（'forbid'）: 門の切り替え", () => {
  it('最新の位置を離れると「過去位置」、最新の位置に着くと「開」', () => {
    const { history, gate } = machine();
    history.advance();
    history.advance();
    history.advance();
    expect(gate.state).toBe('open');

    history.seek(1);
    expect(gate.state).toBe('past');
    history.seek(0);
    expect(gate.state).toBe('past');
    history.seek(2);
    expect(gate.state).toBe('past');
    history.seek(3);
    expect(gate.state).toBe('open');

    expect(history.stepBack()).toBe(true);
    expect(gate.state).toBe('past');
    expect(history.stepForward()).toBe(true);
    expect(gate.state).toBe('open');

    history.seek(0);
    history.advance();
    history.advance();
    expect(gate.state).toBe('past');
    history.advance(); // 最後の記録を当てて、最新の位置に着く
    expect(gate.state).toBe('open');
    expect(history.isAtLatest).toBe(true);
  });

  it('動かない移動（同じ位置・範囲の外）は、門を変えない', () => {
    const { history, gate } = machine();
    history.advance();
    history.seek(1);
    expect(gate.state).toBe('open');
    expect(() => history.seek(2)).toThrow(RangeError);
    expect(gate.state).toBe('open');
    expect(history.stepForward()).toBe(false);
    expect(gate.state).toBe('open');
    history.seek(0);
    expect(history.stepBack()).toBe(false);
    expect(gate.state).toBe('past');
  });

  it('最新の位置を離れるとき、最初の記録を戻す前に、門が閉じている', () => {
    const { history, gate, deliver } = machine();
    history.advance();
    const seen: string[] = [];
    deliver({
      undo: () => {
        seen.push(`undo:${gate.state}`);
      },
      redo: () => {
        seen.push(`redo:${gate.state}`);
      },
    });
    history.seek(0);
    expect(seen).toEqual(['undo:past']);
  });

  it('最新の位置に着く途中（最後の記録を当てている間）は、門が開かない。着いた後で開く', () => {
    for (const move of ['seek', 'advance', 'stepForward'] as const) {
      const { history, gate, deliver } = machine();
      history.advance();
      const seen: string[] = [];
      deliver({
        undo: () => {},
        redo: () => {
          // 位置は、まだ進んでいない（記録を当てている途中）。
          seen.push(`redo:${gate.state}:${history.position}`);
        },
      });
      history.seek(0);
      if (move === 'seek') {
        history.seek(1);
      } else if (move === 'advance') {
        history.advance();
      } else {
        history.stepForward();
      }
      expect(seen, move).toEqual(['redo:past:0']);
      expect(gate.state, move).toBe('open');
    }
  });

  it("'truncate' の履歴は、門を切り替えない", () => {
    const { history, gate } = machine({ policy: 'truncate' });
    history.advance();
    history.advance();
    history.seek(0);
    expect(gate.state).toBe('open');
  });

  it('過去の位置からの advance は、記録を当てるだけ（機器の read・write を呼ばない）', () => {
    let reads = 0;
    const { history, snapshot, gate } = machine({
      onRead: () => {
        reads++;
        return 0x77;
      },
    });
    for (let step = 0; step < 5; step++) {
      history.advance();
    }
    expect(reads).toBe(1);
    const latest = snapshot();
    history.seek(0);
    for (let step = 0; step < 5; step++) {
      history.advance();
    }
    expect(reads).toBe(1);
    expect(snapshot()).toEqual(latest);
    expect(gate.state).toBe('open');
    // 最新の位置に着いた後の advance は、新しい実行（HALT の 1 サイクル）。
    history.advance();
    expect(history.length).toBe(6);
  });
});

describe("History.forBoard（'forbid'）: 「Reset が要る」は、位置の移動では開かない（Codex P2-M01）", () => {
  it('記録が残ったまま「Reset が要る」になっても、seek・stepBack・stepForward・advance は、門を変えない', () => {
    const m = machine();
    m.history.advance();
    m.history.advance();
    m.history.advance();
    // ボードの立て直しが途中で失敗した、という状態を作る（ボードは、このとき履歴も捨てる。
    // ここでは、捨て忘れても、門が開かないことを確かめる）。
    m.control.set('reset-required');
    m.history.seek(1);
    expect(m.gate.state).toBe('reset-required');
    expect(m.history.stepBack()).toBe(true);
    expect(m.gate.state).toBe('reset-required');
    expect(m.history.stepForward()).toBe(true);
    m.history.advance(); // 記録を当てる
    expect(m.history.position).toBe(2);
    m.history.seek(3);
    expect(m.history.isAtLatest).toBe(true);
    expect(m.gate.state).toBe('reset-required');
    expect(() => m.history.advance()).toThrow(ResetRequiredError);
  });
});

describe("History.forBoard（'forbid'）: 実行の入口の固定（Codex P2-M02）", () => {
  it("'forbid' は、CPU の公開の step・advance を固定する。'truncate' は固定しない", () => {
    const forbid = machine();
    expect(() => forbid.cpu.part.advance()).toThrow(
      'Z80Cpu.advance is not allowed: this CPU is driven by its board (use Board.step or Board.advance)',
    );
    expect(() => forbid.cpu.part.step()).toThrow('Z80Cpu.advance is not allowed');
    expect(forbid.history.totalSteps).toBe(0);
    expect(forbid.cpu.part.pc).toBe(0x4000);
    forbid.history.advance();
    expect(forbid.cpu.part.pc).toBe(0x4002);

    const truncate = machine({ policy: 'truncate' });
    expect(truncate.cpu.part.advance()).toBeGreaterThan(0);
    expect(truncate.cpu.part.pc).toBe(0x4002);
  });

  it('命令の実行中（機器の read の中）から、CPU を直接進めることも、できない', () => {
    const m = machine();
    let inner: unknown;
    m.setOnRead(() => {
      try {
        m.cpu.part.advance();
      } catch (error) {
        inner = error;
      }
      return 0x77;
    });
    for (let step = 0; step < 5; step++) {
      m.history.advance();
    }
    expect(inner).toBeInstanceOf(Error);
    expect((inner as Error).message).toContain('this CPU is driven by its board');
    expect(m.history.length).toBe(5);
    expect(m.snapshot().memory).toEqual([0x5A, 0x77]);
  });
});

describe("History.forBoard（'forbid'）: 再生の失敗", () => {
  const failingRedo: DeviceChange = {
    undo: () => {},
    redo: () => {
      throw new Error('redo failed');
    },
  };
  const failingUndo: DeviceChange = {
    undo: () => {
      throw new Error('undo failed');
    },
    redo: () => {},
  };

  for (const move of ['advance', 'seek', 'stepForward'] as const) {
    it(`${move} で記録を当てるのに失敗したら、履歴を捨て、門を「Reset が要る」にする`, () => {
      const { history, historyInternal, gate, deliver } = machine();
      history.advance();
      history.advance();
      history.seek(1);
      // 2 つめの記録に、やり直しで失敗する変化を付ける（最新の位置で届けたことにする）。
      history.seek(2);
      deliver(failingRedo);
      history.seek(1);

      const call =
        move === 'advance'
          ? () => history.advance()
          : move === 'seek'
            ? () => history.seek(2)
            : () => history.stepForward();
      expect(call).toThrow('redo failed');
      expect(gate.state).toBe('reset-required');
      expect(history.length).toBe(0);
      expect(history.position).toBe(0);
      // 再生中の印が、残っていない。
      expect(historyInternal.isBusy()).toBe(false);
    });
  }

  for (const move of ['seek', 'stepBack'] as const) {
    it(`${move} で記録を戻すのに失敗したら、履歴を捨て、門を「Reset が要る」にする`, () => {
      const { history, historyInternal, gate, deliver } = machine();
      history.advance();
      deliver(failingUndo);
      const call = move === 'seek' ? () => history.seek(0) : () => history.stepBack();
      expect(call).toThrow('undo failed');
      expect(gate.state).toBe('reset-required');
      expect(history.length).toBe(0);
      expect(historyInternal.isBusy()).toBe(false);
    });
  }

  it('Reset が要る間: 新しい実行・履歴の消去・記録の切り替えを、何も変えずに拒否する', () => {
    const { history, gate, deliver, snapshot, cpu } = machine();
    history.advance();
    deliver(failingUndo);
    expect(() => history.seek(0)).toThrow('undo failed');
    expect(gate.state).toBe('reset-required');

    const before = snapshot();
    expect(() => history.advance()).toThrow(ResetRequiredError);
    expect(() => history.clear()).toThrow(ResetRequiredError);
    expect(() => history.reset()).toThrow(ResetRequiredError);
    expect(() => history.setRecording(false)).toThrow(ResetRequiredError);
    expect(() => cpu.part.advance()).toThrow(ResetRequiredError);
    expect(snapshot()).toEqual(before);
    // 位置の移動は、動くものが無い（履歴は空）。
    expect(history.stepBack()).toBe(false);
    expect(history.stepForward()).toBe(false);
    expect(() => history.seek(0)).not.toThrow();
    expect(gate.state).toBe('reset-required');
  });

  it("'truncate' の履歴は、今までどおり（履歴を捨てるだけで、続けて実行できる）", () => {
    const { history, gate, deliver } = machine({ policy: 'truncate' });
    history.advance();
    deliver(failingUndo);
    expect(() => history.seek(0)).toThrow('undo failed');
    expect(gate.state).toBe('open');
    expect(history.length).toBe(0);
    expect(() => history.advance()).not.toThrow();
  });
});

describe("History.forBoard（'forbid'）: 実行の途中の例外", () => {
  for (const recording of [true, false]) {
    it(`記録${recording ? 'あり' : 'なし'}: 機器が例外を投げたら、門を「Reset が要る」にする`, () => {
      const m = machine();
      m.history.setRecording(recording);
      m.history.advance();
      m.history.advance();
      m.history.advance();
      m.setOnRead(() => {
        throw new Error('device failed');
      });
      expect(() => m.history.advance()).toThrow('device failed');
      expect(m.gate.state).toBe('reset-required');
      expect(m.history.length).toBe(0);
      expect(() => m.history.advance()).toThrow(ResetRequiredError);
      // 立て直し（内部の道の Reset の後、門を開く）の後は、また実行できる。
      m.setOnRead(() => 0x77);
      m.cpu.internal.reset();
      m.cpu.internal.setState({ PC: 0x4000 });
      m.historyInternal.reset();
      m.control.set('open');
      expect(() => m.history.advance()).not.toThrow();
      expect(m.history.totalSteps).toBe(1);
    });
  }

  it("'truncate' の履歴は、今までどおり（履歴を捨てて投げ直し、門は開いたまま）", () => {
    const m = machine({ policy: 'truncate' });
    m.history.advance();
    m.history.advance();
    m.history.advance();
    m.setOnRead(() => {
      throw new Error('device failed');
    });
    expect(() => m.history.advance()).toThrow('device failed');
    expect(m.gate.state).toBe('open');
    expect(m.history.length).toBe(0);
  });
});

describe("History.forBoard（'forbid'）: 再入の拒否", () => {
  const entries: readonly { name: string; call: (history: History) => unknown }[] = [
    { name: 'advance', call: (history) => history.advance() },
    { name: 'seek', call: (history) => history.seek(0) },
    { name: 'seek（同じ位置）', call: (history) => history.seek(history.position) },
    { name: 'stepBack', call: (history) => history.stepBack() },
    { name: 'stepForward（最新の位置）', call: (history) => history.stepForward() },
    { name: 'clear', call: (history) => history.clear() },
    { name: 'reset', call: (history) => history.reset() },
    { name: 'setRecording', call: (history) => history.setRecording(false) },
  ];

  for (const { name, call } of entries) {
    it(`命令の実行中（機器の read の中）からの ${name} は、拒否する`, () => {
      const m = machine();
      m.history.advance();
      m.history.advance();
      m.history.advance();
      let inner: unknown;
      m.setOnRead(() => {
        try {
          call(m.history);
        } catch (error) {
          inner = error;
        }
        return 0x77;
      });
      m.history.advance();
      expect(inner).toBeInstanceOf(Error);
      expect((inner as Error).message).toMatch(/is not allowed while a step is in progress$/);
      // 中の呼び出しは、何も変えていない（命令は、ふつうに終わった）。
      expect(m.history.length).toBe(4);
      expect(m.history.position).toBe(4);
      expect(m.history.recording).toBe(true);
      expect(m.gate.state).toBe('open');
      expect(m.historyInternal.isBusy()).toBe(false);
    });
  }

  for (const move of ['seek', 'advance', 'stepForward'] as const) {
    it(`記録を当てている途中（${move} の、変化の redo の中）からの seek は、拒否する`, () => {
      const m = machine();
      m.history.advance();
      let inner: unknown;
      m.deliver({
        undo: () => {},
        redo: () => {
          expect(m.historyInternal.isBusy()).toBe(true);
          try {
            m.history.seek(0);
          } catch (error) {
            inner = error;
          }
        },
      });
      m.history.seek(0);
      if (move === 'seek') {
        m.history.seek(1);
      } else if (move === 'advance') {
        m.history.advance();
      } else {
        m.history.stepForward();
      }
      expect(inner).toBeInstanceOf(Error);
      expect((inner as Error).message).toBe('History.seek is not allowed while a step is in progress');
      expect(m.history.position).toBe(1);
      expect(m.gate.state).toBe('open');
      expect(m.historyInternal.isBusy()).toBe(false);
    });
  }

  it('記録を切っているときも、命令の実行中の操作を拒否する（履歴が空で、動かない移動でも）', () => {
    const m = machine();
    m.history.setRecording(false);
    m.history.advance();
    m.history.advance();
    m.history.advance();
    const errors: string[] = [];
    const attempt = (call: () => unknown): void => {
      try {
        call();
        errors.push('(no error)');
      } catch (error) {
        errors.push((error as Error).message);
      }
    };
    m.setOnRead(() => {
      expect(m.historyInternal.isBusy()).toBe(true);
      attempt(() => m.history.stepBack());
      attempt(() => m.history.stepForward());
      attempt(() => m.history.seek(0));
      attempt(() => m.history.advance());
      attempt(() => m.history.setRecording(true));
      attempt(() => m.history.clear());
      attempt(() => m.history.reset());
      return 0x77;
    });
    m.history.advance();
    expect(errors).toEqual(
      ['stepBack', 'stepForward', 'seek', 'advance', 'setRecording', 'clear', 'reset'].map(
        (name) => `History.${name} is not allowed while a step is in progress`,
      ),
    );
    expect(m.history.recording).toBe(false);
    expect(m.history.totalSteps).toBe(4);
    expect(m.historyInternal.isBusy()).toBe(false);
    expect(m.gate.state).toBe('open');
  });

  it("'truncate' の履歴は、再入を断らない（今までどおり）", () => {
    const m = machine({ policy: 'truncate' });
    m.history.advance();
    m.history.advance();
    m.history.advance();
    let thrown = false;
    m.setOnRead(() => {
      try {
        m.history.setRecording(true); // 今と同じ設定: 何もしない
        m.history.seek(m.history.position);
        void m.history.find({ kind: 'pc', address: 0x4000 }, 'backward');
      } catch {
        thrown = true;
      }
      return 0x77;
    });
    m.history.advance();
    expect(thrown).toBe(false);
    expect(m.historyInternal.isBusy()).toBe(false);
  });
});

describe("History.forBoard（'forbid'）: 最後の守り", () => {
  it('門が閉じている間に、変化が届いたら、変化を戻して、内部の誤りとして投げる', () => {
    for (const state of ['past', 'reset-required'] as const) {
      const m = machine();
      m.history.advance();
      m.history.advance();
      if (state === 'past') {
        m.history.seek(1);
      } else {
        m.control.set('reset-required');
      }
      const before = m.snapshot();
      let undone = 0;
      expect(() =>
        m.deliver({
          undo: () => {
            undone++;
          },
          redo: () => {},
        }),
      ).toThrow('History: a device changed its state while the board gate was closed');
      expect(undone).toBe(1);
      // 先の記録は、捨てていない。
      expect(m.snapshot()).toEqual(before);
    }
  });

  it('変化を戻せなかったら、履歴を捨て、門を「Reset が要る」にする（Codex P1-M01）', () => {
    for (const state of ['past', 'reset-required'] as const) {
      const m = machine();
      m.history.advance();
      m.history.advance();
      if (state === 'past') {
        m.history.seek(1);
      } else {
        m.control.set('reset-required');
      }
      const failure = new Error('undo failed');
      let thrown: unknown;
      try {
        m.deliver({
          undo: () => {
            throw failure;
          },
          redo: () => {},
        });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(Error);
      expect((thrown as Error).message).toBe('History: a device changed its state while the board gate was closed');
      expect((thrown as Error).cause).toBe(failure);
      expect(m.gate.state).toBe('reset-required');
      expect(m.history.length).toBe(0);
      expect(m.history.position).toBe(0);
      expect(() => m.history.advance()).toThrow(ResetRequiredError);
    }
  });

  it('門を確かめ忘れた機器（別の門を持つ LED）への書き込みは、過去の位置では、元に戻る', () => {
    const { gate, control } = BoardGate.create();
    const memory = MappedMemory.gated(STANDARD_MEMORY_MAP, gate);
    const io = PortIOBus.gated(gate);
    // この LED は、ボードの門ではなく、いつも開いている別の門を持つ（門を確かめ忘れたのと同じ）。
    const leds = LedArray.gated({}, BoardGate.create().gate);
    io.part.attach(leds.part.ports, leds.part);
    const cpu = Z80Cpu.gated(memory.part, io.part, {}, gate);
    memory.part.load(0x4000, [0x3E, 0x5A, 0xD3, PORT_LED, 0x76]);
    cpu.part.setState({ PC: 0x4000 });
    const history = History.forBoard({
      cpu: cpu.part,
      cpuInternal: cpu.internal,
      memory: memory.part,
      memoryInternal: memory.internal,
      deviceInternals: [leds.internal],
      gate,
      gateControl: control,
      branchPolicy: 'forbid',
    }).part;
    history.advance();
    history.advance();
    expect(leds.part.value).toBe(0x5A);
    history.seek(1);
    expect(leds.part.value).toBe(0x00);

    expect(() => leds.part.write(PORT_LED, 0xFF)).toThrow(
      'History: a device changed its state while the board gate was closed',
    );
    expect(leds.part.value).toBe(0x00);
    expect(history.length).toBe(2);
    expect(history.position).toBe(1);
    history.seek(2);
    expect(leds.part.value).toBe(0x5A);
  });

  it('最新の位置で届いた変化は、今までどおり、いちばん新しい記録に付く', () => {
    const m = machine();
    m.history.advance();
    let state = 'after';
    m.deliver({
      undo: () => {
        state = 'before';
      },
      redo: () => {
        state = 'after';
      },
    });
    m.history.seek(0);
    expect(state).toBe('before');
    m.history.seek(1);
    expect(state).toBe('after');
    m.deliver(NOTHING);
    expect(m.history.length).toBe(1);
  });

  it('過去の位置では、門に従う部品の入口が、先に拒否する（履歴の守りまで届かない）', () => {
    const m = machine();
    m.history.advance();
    m.history.advance();
    m.history.seek(0);
    expect(() => m.leds.part.write(PORT_LED, 0x01)).toThrow(PastPositionError);
    expect(() => m.memory.part.write(0x8000, 0x01)).toThrow(PastPositionError);
    expect(() => m.cpu.part.advance()).toThrow(PastPositionError);
    expect(m.history.length).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Codex の再レビュー（R1-M02・R1-C02）
// ---------------------------------------------------------------------------

describe("History.forBoard（'forbid'）: 記録を当てている途中の、最後の守り（Codex R1-M02）", () => {
  const MOVES = ['advance', 'seek（先へ）', 'seek（前へ）'] as const;

  for (const undoFails of [true, false]) {
    for (const move of MOVES) {
      it(`当てている変化が例外を握りつぶしても、再生の失敗にする（${move}。${undoFails ? '戻せない' : '戻せた'}）`, () => {
        const m = machine();
        m.history.advance();
        const failure = new Error('undo failed');
        const inner: DeviceChange = {
          undo: () => {
            if (undoFails) {
              throw failure;
            }
          },
          redo: () => {},
        };
        // 当てている途中に、別の変化を届け、最後の守りの例外を握りつぶす変化。
        let swallowed: unknown;
        const nested = (): void => {
          try {
            m.deliver(inner);
          } catch (error) {
            swallowed = error;
          }
        };
        // 最新の位置で届けるので、いちばん新しい記録に付く。
        m.deliver(move === 'seek（前へ）' ? { undo: nested, redo: () => {} } : { undo: () => {}, redo: nested });
        if (move !== 'seek（前へ）') {
          m.history.seek(0);
          expect(swallowed).toBeUndefined();
        }
        const steps = m.history.totalSteps;
        const tStates = m.history.totalTStates;

        let thrown: unknown;
        try {
          if (move === 'advance') {
            m.history.advance();
          } else {
            m.history.seek(move === 'seek（先へ）' ? 1 : 0);
          }
        } catch (error) {
          thrown = error;
        }
        // 握りつぶされた例外と、同じものが、当てる側から出る。
        expect(swallowed).toBeInstanceOf(Error);
        expect(thrown).toBe(swallowed);
        expect((thrown as Error).message).toBe('History: a device changed its state while the board gate was closed');
        expect((thrown as Error).cause).toBe(undoFails ? failure : undefined);
        // 位置が、記録の数を越えない。履歴は捨てられ、累計は、移る前の値。Reset まで、実行できない。
        expect(m.history.length).toBe(0);
        expect(m.history.position).toBe(0);
        expect(m.history.totalSteps).toBe(steps);
        expect(m.history.totalTStates).toBe(tStates);
        expect(m.gate.state).toBe('reset-required');
        expect(() => m.history.advance()).toThrow(ResetRequiredError);

        // 立て直した後は、前の失敗を引きずらない（次の再生で、古い例外を投げない）。
        m.historyInternal.reset();
        m.control.set('open');
        // LED への出力（デバイスの変化を持つ記録）を含むところまで進めてから、戻して、当て直す。
        const ledBefore = m.leds.part.value;
        for (let step = 0; step < 3; step++) {
          m.history.advance();
        }
        expect(m.leds.part.value).not.toBe(ledBefore);
        m.history.seek(0);
        expect(m.leds.part.value).toBe(ledBefore);
        expect(m.history.advance()).toBeGreaterThan(0);
        m.history.seek(3);
        expect(m.leds.part.value).not.toBe(ledBefore);
        expect(m.gate.state).toBe('open');
      });
    }
  }
});

describe("History.forBoard（'forbid'）: 受け手を Proxy で包む（Codex R1-C02）", () => {
  const CALLS: readonly (readonly [string, (history: History) => unknown])[] = [
    ['advance', (history) => history.advance()],
    ['seek(0)', (history) => history.seek(0)],
    ['seek(2)', (history) => history.seek(2)],
    ['seek(3)', (history) => history.seek(3)],
    ['stepBack', (history) => history.stepBack()],
    ['stepForward', (history) => history.stepForward()],
    ['clear', (history) => history.clear()],
    ['reset', (history) => history.reset()],
    ['setRecording(false)', (history) => history.setRecording(false)],
    ['setRecording(true)', (history) => history.setRecording(true)],
    // 読み出し。最後の記録の結果は、最新の位置の CPU の状態から作る（Codex S1-C01）。
    ['resultAt(3)', (history) => history.resultAt(3)],
    ['resultAt(1)', (history) => history.resultAt(1)],
    ['resultAt(length)', (history) => history.resultAt(history.length)],
    ['traceAt(3)', (history) => copyOfTrace(history.traceAt(3))],
    ['traceAt(1)', (history) => copyOfTrace(history.traceAt(1))],
  ];

  /**
   * `traceAt` が返す使い回しの領域の、その時点の写し。型つきの並びは、ふつうの並びにする。アクセスの
   * 記録は、数（`accessCount`）の分だけを取る（その先は、前の読み出しの残りで、中身に意味が無い）。
   * 割り込みの種類は、割り込みの受け付けのときだけ、意味がある。
   */
  function copyOfTrace(trace: object | undefined): unknown {
    if (trace === undefined) {
      return undefined;
    }
    const given = trace as { accessCount: number; status: string };
    return Object.fromEntries(
      Object.entries(trace)
        .filter(([key]) => key !== 'interrupt' || given.status === 'interrupt')
        .map(([key, value]: [string, unknown]) => {
          if (!ArrayBuffer.isView(value)) {
            return [key, value];
          }
          const numbers = Array.from(value as unknown as ArrayLike<number>);
          return [key, key.startsWith('access') ? numbers.slice(0, given.accessCount) : numbers];
        }),
    );
  }

  /** 3 命令を実行して、最新の位置にいる。 */
  function prepared(): ReturnType<typeof machine> {
    const m = machine();
    m.history.advance();
    m.history.advance();
    m.history.advance();
    return m;
  }

  function outcome(m: ReturnType<typeof machine>, call: () => unknown): unknown {
    let error: unknown;
    let result: unknown;
    try {
      result = call();
    } catch (caught) {
      error = caught instanceof Error ? `${caught.constructor.name}: ${caught.message}` : caught;
    }
    const state = m.snapshot();
    const gate = m.gate.state;
    const recording = m.history.recording;
    // 最新の位置まで再生した後の状態も比べる（最新の位置へ戻るための控えが壊れていれば、ここで違いが出る）。
    let latest: unknown;
    try {
      m.history.seek(m.history.length);
      latest = { state: m.snapshot(), gate: m.gate.state };
    } catch (caught) {
      latest = caught instanceof Error ? `${caught.constructor.name}: ${caught.message}` : caught;
    }
    return { result, error, state, gate, recording, latest };
  }

  /** 読んだ値（オブジェクトと関数）も、同じ `Proxy` で包んで返すか。 */
  const KINDS = [
    { label: 'そのまま渡す', deep: false },
    { label: '読んだ値も包む', deep: true },
  ] as const;

  function wrapped<T extends object>(target: T, trip: () => void, deep: boolean, cache = new WeakMap<object, object>()): T {
    const known = cache.get(target);
    if (known !== undefined) {
      return known as T;
    }
    const wrapValue = (value: unknown): unknown => {
      if (!deep || (typeof value !== 'object' && typeof value !== 'function') || value === null) {
        return value;
      }
      if (Array.isArray(value) || ArrayBuffer.isView(value) || Object.isFrozen(value)) {
        return value;
      }
      return wrapped(value, trip, deep, cache);
    };
    const proxy = new Proxy(target, {
      get(inner, key, receiver): unknown {
        trip();
        return wrapValue(Reflect.get(inner, key, receiver));
      },
      set(inner, key, value, receiver): boolean {
        trip();
        return Reflect.set(inner, key, value, receiver);
      },
      apply(inner, thisArg, args): unknown {
        trip();
        return wrapValue(Reflect.apply(inner as (...given: unknown[]) => unknown, thisArg, args));
      },
    });
    cache.set(target, proxy);
    return proxy;
  }

  for (const [name, call] of CALLS) {
    it.each(KINDS)(`${name}: 履歴のメンバーの読み書きの途中で位置が動いても、動いた後に呼んだのと同じになる（$label）`, ({ deep }) => {
      // 比べる相手: 先に位置 1 へ移ってから、ふつうに呼ぶ。
      const reference = prepared();
      reference.history.seek(1);
      const expected = outcome(reference, () => call(reference.history));

      let tried = 0;
      for (let at = 1; at <= 500; at++) {
        const m = prepared();
        let count = 0;
        let attempted = false;
        let moved = false;
        const trip = (): void => {
          count++;
          if (count === at) {
            attempted = true;
            m.history.seek(1);
            moved = true;
          }
        };
        const proxy = wrapped(m.history, trip, deep);
        const actual = outcome(m, () => call(proxy));
        if (!attempted) {
          break;
        }
        // 呼び出し元のコードが動くのは、操作が始まる前だけ。操作の途中なら、ここの seek が断られる。
        expect(moved, `${at} 番目の読み書きは、操作の途中だった`).toBe(true);
        tried++;
        expect(actual, `${at} 番目の読み書きで動いた`).toEqual(expected);
      }
      expect(tried).toBeGreaterThan(0);
    });
  }

  it('Codex の再現（S1-C01）: resultAt の途中で位置を戻しても、最新の位置へ戻るための控えは壊れない', () => {
    for (let at = 1; at <= 80; at++) {
      const m = prepared();
      const latest = m.snapshot();
      let reads = 0;
      const proxy = new Proxy(m.history, {
        get(target, key, receiver): unknown {
          if (++reads === at) {
            m.history.stepBack();
          }
          return Reflect.get(target, key, receiver);
        },
      });
      proxy.resultAt(3);
      // 位置が動いていても、いなくても、最新の位置へ戻せば、もとの状態になる。
      m.history.seek(3);
      expect(m.snapshot(), `${at}`).toEqual(latest);
      expect(m.gate.state, `${at}`).toBe('open');
    }
  });

  it('最後の記録の結果は、最新の位置から見ても、過去の位置から見ても、同じ', () => {
    const m = prepared();
    const expected = m.history.resultAt(3);
    m.history.seek(1);
    expect(m.history.resultAt(3)).toEqual(expected);
    m.history.seek(3);
    expect(m.history.resultAt(3)).toEqual(expected);
  });

  it('resultAt は、最新の位置で呼んでも、最新の位置へ戻るための控えに書かない（Codex T1-m01）', () => {
    const m = prepared();
    // CPU の状態を写す先（並び）を、順に集める。
    const targets: Uint16Array[] = [];
    const original = m.cpu.part.savePackedState.bind(m.cpu.part);
    const spy = vi.spyOn(m.cpu.part, 'savePackedState').mockImplementation((target, offset) => {
      targets.push(target);
      original(target, offset);
    });
    try {
      m.history.resultAt(3);
      expect(targets).toHaveLength(1);
      // 最新の位置を離れるときに、控えを書く。
      m.history.seek(1);
      expect(targets).toHaveLength(2);
      // 読み出しが書いた先と、控えは、別の並び。
      expect(targets[0]).not.toBe(targets[1]);
      // 過去の位置からの読み出しは、CPU の状態を写さない（控えを読むだけ）。
      m.history.resultAt(3);
      expect(targets).toHaveLength(2);
    } finally {
      spy.mockRestore();
    }
  });

  it('Codex の再現（T1-M01）: traceAt の途中で、別の読み出しが割り込んでも、2 つの記録が混ざらない', () => {
    const reference = prepared();
    const expected = copyOfTrace(reference.history.traceAt(1));
    for (let at = 1; at <= 120; at++) {
      const m = prepared();
      let reads = 0;
      const proxy = new Proxy(m.history, {
        get(target, key, receiver): unknown {
          if (++reads === at) {
            // 別の位置へ移り、別の記録を読む（同じ使い回しの領域を、埋め直す）。
            m.history.seek(1);
            m.history.resultAt(2);
          }
          return Reflect.get(target, key, receiver);
        },
      });
      expect(copyOfTrace(proxy.traceAt(1)), `${at}`).toEqual(expected);
    }
  });

  it('Codex の再現: advance の途中で過去の位置へ移っても、新しい命令を実行しない', () => {
    for (let at = 1; at <= 40; at++) {
      const m = prepared();
      let reads = 0;
      const proxy = new Proxy(m.history, {
        get(target, key, receiver): unknown {
          if (++reads === at) {
            m.history.seek(0);
          }
          return Reflect.get(target, key, receiver);
        },
      });
      try {
        proxy.advance();
      } catch {
        // 位置を動かす前に終わった・動かせなかった場合を含めて、下の決まりだけを見る。
      }
      // 記録は 3 件のまま（過去の位置から、新しい記録を足していない）。門は、位置と合っている。
      if (m.history.length === 3) {
        expect(m.gate.state, `${at}`).toBe(m.history.position === 3 ? 'open' : 'past');
      } else {
        // 位置を動かす前に、最新の位置で実行し終えた（4 件）。その後で動いた。
        expect(m.history.length, `${at}`).toBe(4);
        expect(m.gate.state, `${at}`).toBe(m.history.position === 4 ? 'open' : 'past');
      }
    }
  });
});

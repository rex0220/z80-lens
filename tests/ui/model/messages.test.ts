import { describe, expect, it } from 'vitest';
import { en } from '../../../src/ui/i18n/en';
import { ja } from '../../../src/ui/i18n/ja';
import {
  describeLastStep,
  describeMeasuredSpeed,
  describeRunState,
  describeTotals,
} from '../../../src/ui/model/messages';
import type { RunStateSource } from '../../../src/ui/model/messages';
import type { StopNotice } from '../../../src/ui/model/workbench';

/** 実行の状態の文の入力。CPU は停止しておらず、直前のステップは命令（または無し）。 */
function source(
  running: boolean,
  stop: StopNotice | undefined,
  rest: Partial<Omit<RunStateSource, 'running' | 'stop'>> = {},
): RunStateSource {
  return { running, stop, cpu: { halted: false, IM: 1 }, lastStep: undefined, ...rest };
}

describe('describeRunState', () => {
  it('実行中', () => {
    expect(describeRunState(source(true, undefined), ja.runState)).toBe('実行中');
  });

  it('実行中は、前に止まった理由が残っていても「実行中」', () => {
    expect(describeRunState(source(true, { cause: 'paused', address: 0x1234, bytes: undefined }), ja.runState)).toBe(
      '実行中',
    );
  });

  it('知らせる理由の無い停止', () => {
    expect(describeRunState(source(false, undefined), ja.runState)).toBe('停止中');
  });

  it('Pause', () => {
    expect(describeRunState(source(false, { cause: 'paused', address: 0x000E, bytes: undefined }), ja.runState)).toBe(
      'Pause で停止（PC = 0x000E）',
    );
  });

  it('ブレークポイント', () => {
    expect(
      describeRunState(source(false, { cause: 'breakpoint', address: 0xABCD, bytes: undefined }), ja.runState),
    ).toBe('ブレークポイントで停止（0xABCD）');
  });

  it('HALT は、次にできることを添える', () => {
    const text = describeRunState(source(false, { cause: 'halted', address: 0x0005, bytes: undefined }), ja.runState);
    expect(text).toContain('HALT');
    expect(text).toContain('Reset');
  });

  it('未実装の命令は、オペコードとアドレスを出す', () => {
    expect(describeRunState(source(false, { cause: 'unimplemented', address: 0x0010, bytes: [0x07] }), ja.runState)).toBe(
      '未実装の命令 0x07 で停止（0x0010）',
    );
  });

  it('プレフィックスつきの未実装の並びは、CPU が見たバイトをすべて出す', () => {
    expect(
      describeRunState(source(false, { cause: 'unimplemented', address: 0x0001, bytes: [0xED, 0x0A] }), ja.runState),
    ).toBe('未実装の命令 0xED 0x0A で停止（0x0001）');
    expect(
      describeRunState(source(false, {
        cause: 'unimplemented',
        address: 0x4000,
        bytes: [0xDD, 0xCB, 0x05, 0x00],
      }), ja.runState),
    ).toBe('未実装の命令 0xDD 0xCB 0x05 0x00 で停止（0x4000）');
  });

  it('未実装の命令のオペコードが分からなくても、文になる', () => {
    expect(
      describeRunState(source(false, { cause: 'unimplemented', address: 0x0001, bytes: undefined }), ja.runState),
    ).toBe('未実装の命令で停止（0x0001）');
    expect(describeRunState(source(false, { cause: 'unimplemented', address: 0x0001, bytes: [] }), ja.runState)).toBe(
      '未実装の命令で停止（0x0001）',
    );
  });

  it('ウォッチポイント（止まった後の PC を出す）', () => {
    const stop = { cause: 'watchpoint', address: 0x0124, bytes: undefined } as const;
    expect(describeRunState(source(false, stop), ja.runState)).toBe('ウォッチポイントで停止（PC = 0x0124）');
    expect(describeRunState(source(false, stop), en.runState)).toBe('Stopped at a watchpoint (PC = 0x0124)');
  });

  it('5 つの理由で、文がすべて違う', () => {
    const causes = ['paused', 'breakpoint', 'watchpoint', 'halted', 'unimplemented'] as const;
    const texts = causes.map((cause) =>
      describeRunState(source(false, { cause, address: 0x0000, bytes: [0x00] }), ja.runState),
    );
    expect(new Set(texts).size).toBe(5);
  });
});

describe('describeRunState: 割り込みと、HALT での待ち', () => {
  it('連続実行中に HALT で止まっていれば、割り込みを待っている', () => {
    expect(describeRunState(source(true, undefined, { cpu: { halted: true, IM: 1 } }), ja.runState)).toBe(
      '実行中・割り込み待ち（HALT）',
    );
  });

  it('止まった理由が無いのに HALT で止まっているのは、割り込みを待っているとき（Run で待ち続けられる）', () => {
    const text = describeRunState(source(false, undefined, { cpu: { halted: true, IM: 1 } }), ja.runState);
    expect(text).toContain('割り込み待ち');
    expect(text).toContain('Run');
  });

  it('割り込みを受け付けたステップに着いていれば、種類とモードを出す', () => {
    const interrupt = (kind: 'INT' | 'NMI', mode: 0 | 1 | 2) =>
      describeRunState(
        source(false, undefined, {
          cpu: { halted: false, IM: mode },
          lastStep: { status: 'interrupt', interrupt: kind },
        }),
        ja.runState,
      );
    expect(interrupt('INT', 1)).toBe('割り込みを受け付けた（INT、IM 1）');
    expect(interrupt('INT', 2)).toBe('割り込みを受け付けた（INT、IM 2）');
    expect(interrupt('INT', 0)).toBe('割り込みを受け付けた（INT、IM 0）');
    expect(interrupt('NMI', 1)).toBe('割り込みを受け付けた（NMI）');
  });

  it('止まった理由があれば、そちらが先（受け付けの直後にブレークポイントで止まった場合など）', () => {
    expect(
      describeRunState(
        source(false, { cause: 'breakpoint', address: 0x0038, bytes: undefined }, {
          lastStep: { status: 'interrupt', interrupt: 'INT' },
        }),
        ja.runState,
      ),
    ).toBe('ブレークポイントで停止（0x0038）');
  });

  it('Pause したときに HALT で待っていたら、それを添える', () => {
    expect(
      describeRunState(
        source(false, { cause: 'paused', address: 0x000B, bytes: undefined }, { cpu: { halted: true, IM: 1 } }),
        ja.runState,
      ),
    ).toBe('Pause で停止（PC = 0x000B。HALT で割り込み待ち）');
  });

  it('連続実行中は、直前のステップが受け付けでも「実行中」', () => {
    expect(
      describeRunState(source(true, undefined, { lastStep: { status: 'interrupt', interrupt: 'INT' } }), ja.runState),
    ).toBe('実行中');
  });
});

describe('describeLastStep', () => {
  it('割り込みの受け付けだけ呼び分ける', () => {
    expect(describeLastStep({ status: 'interrupt' }, ja.lastStep)).toBe('直前の割り込みの受け付け');
    expect(describeLastStep({ status: 'executed' }, ja.lastStep)).toBe('直前の命令');
    expect(describeLastStep({ status: 'halted' }, ja.lastStep)).toBe('直前の命令');
    expect(describeLastStep({ status: 'unimplemented' }, ja.lastStep)).toBe('直前の命令');
    expect(describeLastStep(undefined, ja.lastStep)).toBe('直前の命令');
  });
});

describe('describeMeasuredSpeed', () => {
  it('測れていなければ -', () => {
    expect(describeMeasuredSpeed(undefined, ja.runInfo)).toBe('-');
  });

  it('命令数と T ステート数の両方を、単位つきで出す', () => {
    expect(describeMeasuredSpeed({ instructionsPerSecond: 99.6, tStatesPerSecond: 1204 }, ja.runInfo)).toBe(
      '100 inst/s・1.20 k T-states/s',
    );
    expect(
      describeMeasuredSpeed({ instructionsPerSecond: 329_000, tStatesPerSecond: 4_000_000 }, ja.runInfo),
    ).toBe('329 k inst/s・4.00 M T-states/s');
  });

  it('0 でも出す', () => {
    expect(describeMeasuredSpeed({ instructionsPerSecond: 0, tStatesPerSecond: 0 }, ja.runInfo)).toBe(
      '0 inst/s・0 T-states/s',
    );
  });
});

describe('describeTotals', () => {
  it('3 桁ごとに区切る', () => {
    expect(describeTotals(0, 0, ja.runInfo)).toBe('0 命令・0 T ステート');
    expect(describeTotals(357, 4330, ja.runInfo)).toBe('357 命令・4,330 T ステート');
    expect(describeTotals(1_234_567, 12_345_678, ja.runInfo)).toBe('1,234,567 命令・12,345,678 T ステート');
  });
});

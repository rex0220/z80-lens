import { describe, expect, it } from 'vitest';
import { FLAG_C, FLAG_PV, createResetState } from '../../../src/core';
import type { MemoryWrite, StepResult, UartState } from '../../../src/core';
import { en } from '../../../src/ui/i18n/en';
import { ja } from '../../../src/ui/i18n/ja';
import { describeSegments, describeUartDrops, describeUartQueue } from '../../../src/ui/model/device-view';
import { buildHistoryControls, describeHistoryPosition } from '../../../src/ui/model/history-view';
import type { HistorySnapshot } from '../../../src/ui/model/history-view';
import { buildWriteDetails } from '../../../src/ui/model/memory-access';
import {
  describeLastStep,
  describeMeasuredSpeed,
  describeRunState,
  describeTotals,
} from '../../../src/ui/model/messages';
import type { RunStateSource } from '../../../src/ui/model/messages';
import { buildFlagBadges, buildRegisterGroups, buildStatusItems } from '../../../src/ui/model/register-view';
import { SPEED_OPTIONS, findSpeedOption, speedLabel } from '../../../src/ui/model/run-scheduler';
import { formatStackMark, formatStackMotion } from '../../../src/ui/model/stack-view';
import type { StackMotion } from '../../../src/ui/model/stack-view';
import type { StopNotice } from '../../../src/ui/model/workbench';

// src/ui/model/ の、文を返す関数を英語の辞書で呼ぶ（docs/architecture.md S1-3 (b)）。
// 日本語の文は、それぞれの関数のテスト（messages.test.ts など）が確かめる。
// ここでは、英語の文と、英語だけにある単数・複数の選び分けを確かめる。

function source(
  running: boolean,
  stop: StopNotice | undefined,
  rest: Partial<Omit<RunStateSource, 'running' | 'stop'>> = {},
): RunStateSource {
  return { running, stop, cpu: { halted: false, IM: 1 }, lastStep: undefined, ...rest };
}

const IDLE_UART: UartState = {
  rxCount: 0,
  rxCapacity: 4096,
  rxDroppedCount: 0,
  breakDetected: false,
  rxInterruptEnabled: false,
  txCount: 0,
  txDroppedCount: 0,
};

function history(position: number, length: number, recording = true): HistorySnapshot {
  return { recording, capacity: 10_000, length, position };
}

function stepOf(memoryWrites: MemoryWrite[] = [], status: StepResult['status'] = 'executed'): StepResult {
  return {
    status,
    interrupt: undefined,
    pc: 0,
    bytes: [0x00],
    tStates: 4,
    halted: false,
    stateChanges: [],
    changedFlags: 0,
    memoryReads: [],
    memoryWrites,
    ioEvents: [],
  };
}

function motion(kind: StackMotion['kind'], bytes: number, blocked: readonly number[] = []): StackMotion {
  return { kind, from: 0x8000, to: 0x7FFE, bytes, addresses: new Set(), blocked };
}

describe('実行の状態（英語）', () => {
  it.each([
    ['running', source(true, undefined), 'Running'],
    ['running in HALT', source(true, undefined, { cpu: { halted: true, IM: 1 } }), 'Running · waiting for an interrupt (HALT)'],
    ['stopped', source(false, undefined), 'Stopped'],
    [
      'waiting in HALT',
      source(false, undefined, { cpu: { halted: true, IM: 1 } }),
      'Waiting for an interrupt (HALT; Run keeps waiting and handles it when it arrives)',
    ],
    [
      'accepted INT',
      source(false, undefined, { cpu: { halted: false, IM: 2 }, lastStep: { status: 'interrupt', interrupt: 'INT' } }),
      'Accepted an interrupt (INT, IM 2)',
    ],
    [
      'accepted NMI',
      source(false, undefined, { lastStep: { status: 'interrupt', interrupt: 'NMI' } }),
      'Accepted an interrupt (NMI)',
    ],
    ['paused', source(false, { cause: 'paused', address: 0x000E, bytes: undefined }), 'Paused (PC = 0x000E)'],
    [
      'paused in HALT',
      source(false, { cause: 'paused', address: 0x000B, bytes: undefined }, { cpu: { halted: true, IM: 1 } }),
      'Paused (PC = 0x000B; waiting for an interrupt in HALT)',
    ],
    ['breakpoint', source(false, { cause: 'breakpoint', address: 0xABCD, bytes: undefined }), 'Stopped at a breakpoint (0xABCD)'],
    ['HALT', source(false, { cause: 'halted', address: 0x0005, bytes: undefined }), 'Stopped by HALT (press Reset to run from the start)'],
    [
      'unimplemented without bytes',
      source(false, { cause: 'unimplemented', address: 0x0010, bytes: [] }),
      'Stopped at an unimplemented instruction (0x0010)',
    ],
    [
      'unimplemented with bytes',
      source(false, { cause: 'unimplemented', address: 0x0010, bytes: [0xED, 0x00] }),
      'Stopped at an unimplemented instruction 0xED 0x00 (0x0010)',
    ],
  ])('%s', (_name, input, expected) => {
    expect(describeRunState(input, en.runState)).toBe(expected);
  });

  it('日本語の未実装の命令: バイトの有無で、間の空白も変わる', () => {
    expect(describeRunState(source(false, { cause: 'unimplemented', address: 0x0010, bytes: [] }), ja.runState)).toBe(
      '未実装の命令で停止（0x0010）',
    );
    expect(
      describeRunState(source(false, { cause: 'unimplemented', address: 0x0010, bytes: [0xED, 0x00] }), ja.runState),
    ).toBe('未実装の命令 0xED 0x00 で停止（0x0010）');
  });
});

describe('累計・実測の速度・直前のステップ（英語）', () => {
  it('累計は、1 のときだけ単数', () => {
    expect(describeTotals(0, 0, en.runInfo)).toBe('0 instructions · 0 T-states');
    expect(describeTotals(1, 1, en.runInfo)).toBe('1 instruction · 1 T-state');
    expect(describeTotals(1234, 5678, en.runInfo)).toBe('1,234 instructions · 5,678 T-states');
  });

  it('実測の速度', () => {
    expect(describeMeasuredSpeed({ instructionsPerSecond: 1_000_000, tStatesPerSecond: 4_000_000 }, en.runInfo)).toBe(
      '1.00 M inst/s · 4.00 M T-states/s',
    );
    expect(describeMeasuredSpeed(undefined, en.runInfo)).toBe('-');
  });

  it('直前のステップの見出し（メモリとレジスタ）', () => {
    expect(describeLastStep(stepOf(), en.lastStep)).toBe('Last instruction');
    expect(describeLastStep(stepOf([], 'interrupt'), en.lastStep)).toBe('Last interrupt acceptance');
    expect(describeLastStep(undefined, en.registerChanges)).toBe('Changes by the last instruction');
    expect(describeLastStep(stepOf([], 'interrupt'), en.registerChanges)).toBe(
      'Changes by the last interrupt acceptance',
    );
    expect(describeLastStep(stepOf([], 'interrupt'), ja.registerChanges)).toBe('直前の割り込みの受け付けでの変化');
  });
});

describe('履歴（英語）', () => {
  it('位置の文。何ステップ前かは、1 のときだけ単数', () => {
    expect(describeHistoryPosition(history(3, 3), en.history)).toBe('History 3 / 3 (latest)');
    expect(describeHistoryPosition(history(2, 3), en.history)).toBe('History 2 / 3 (1 step back)');
    expect(describeHistoryPosition(history(0, 10_000), en.history)).toBe('History 0 / 10,000 (10,000 steps back)');
    expect(describeHistoryPosition(history(0, 0), en.history)).toBe('History 0 / 0 (nothing recorded yet)');
    expect(describeHistoryPosition(history(0, 0, false), en.history)).toBe('Not recording (cannot step back)');
  });

  it('位置の文は、どちらの言語でも、いちばん長いときに幅を決めた枠（等幅で約 43 文字）に収まる', () => {
    // ControlPanel の min-w-[min(23rem,100%)]（広い画面で 368px）。等幅の text-sm は 1 文字 約 8.4px。
    // 日本語の文字は、多めに見て 2 文字ぶんと数える。
    const cells = (text: string): number =>
      Array.from(text).reduce((sum, char) => sum + (/[\u3000-\u30ff\u4e00-\u9fff\uff00-\uffef]/u.test(char) ? 2 : 1), 0);
    const cases = [history(1_000, 10_000), history(0, 10_000), history(9_999, 10_000), history(10_000, 10_000), history(0, 0), history(0, 0, false)];
    for (const messages of [en, ja]) {
      const widths = cases.map((state) => cells(describeHistoryPosition(state, messages.history)));
      expect(Math.max(...widths)).toBeLessThanOrEqual(43);
    }
    // 数え方の確かめ（いちばん長い場合の文）。
    expect(describeHistoryPosition(history(1_000, 10_000), en.history)).toBe('History 1,000 / 10,000 (9,000 steps back)');
    expect(cells(describeHistoryPosition(history(1_000, 10_000), ja.history))).toBe(42);
  });

  it('過去の印', () => {
    expect(buildHistoryControls(history(4, 7), false, en.history).pastLabel).toBe('Viewing the past');
    expect(buildHistoryControls(history(4, 7), true, en.history).pastLabel).toBe('Replaying the history');
    expect(buildHistoryControls(history(7, 7), false, en.history).pastLabel).toBeUndefined();
  });
});

describe('デバイス（英語）', () => {
  it('7 セグ: 消灯、文字、セグメントの名前', () => {
    expect(describeSegments(0x00, en.devices)).toBe('off');
    expect(describeSegments(0x3F, en.devices)).toBe('0');
    expect(describeSegments(0x80 | 0x06, en.devices)).toBe('1.');
    expect(describeSegments(0x41, en.devices)).toBe('segments a g');
  });

  it('UART の受信待ち', () => {
    expect(describeUartQueue({ ...IDLE_UART, rxCount: 12 }, en.devices)).toBe('12 / 4,096 bytes');
  });

  it('UART で捨てたデータ: 1 バイトは単数、2 つの文は空白でつなぐ', () => {
    expect(describeUartDrops(IDLE_UART, en.devices)).toBeUndefined();
    expect(describeUartDrops({ ...IDLE_UART, rxDroppedCount: 1 }, en.devices)).toBe(
      'The receive buffer was full, so 1 input byte was dropped (wait for the program to read the input before typing more).',
    );
    expect(describeUartDrops({ ...IDLE_UART, txDroppedCount: 1 }, en.devices)).toBe(
      'Too much output: 1 byte could not be shown.',
    );
    expect(describeUartDrops({ ...IDLE_UART, rxDroppedCount: 3, txDroppedCount: 2500 }, en.devices)).toBe(
      'The receive buffer was full, so 3 input bytes were dropped (wait for the program to read the input before typing more). ' +
        'Too much output: 2,500 bytes could not be shown.',
    );
  });
});

describe('メモリの書き込み（英語）', () => {
  it('書けなかった書き込み', () => {
    const details = buildWriteDetails(
      stepOf([
        { address: 0x0000, oldValue: 0x31, newValue: 0x48, status: 'rom-protected' },
        { address: 0xFFFE, oldValue: 0x00, newValue: 0x0A, status: 'written' },
      ]),
      en.writeDetail,
    );
    expect(details.map(({ text }) => text)).toEqual(['0000: stays 31 (48 was not written)', 'FFFE: 00 → 0A']);
  });
});

describe('レジスタとフラグ（英語）', () => {
  it('表の組の見出し', () => {
    const groups = buildRegisterGroups(createResetState(), undefined, en.registerGroups);
    expect(groups.map(({ id, title }) => [id, title])).toEqual([
      ['main', 'Main registers'],
      ['shadow', 'Shadow registers'],
      ['wide', '16-bit'],
      ['special', 'Interrupt & refresh'],
    ]);
  });

  it('割り込みと停止の状態の説明は、項目ごとに辞書のその文', () => {
    const items = buildStatusItems(createResetState(), undefined, false, en.statusItems);
    expect(items.map(({ label, description }) => [label, description])).toEqual([
      ['IFF1', en.statusItems.IFF1],
      ['IFF2', en.statusItems.IFF2],
      ['IM', en.statusItems.IM],
      ['HALT', en.statusItems.halted],
      ['INT', en.statusItems.intLine],
      ['EI delay', en.statusItems.eiDelay],
      ['NMI pending', en.statusItems.nmiPending],
    ]);
  });

  it.each([
    ['en', en],
    ['ja', ja],
  ] as const)('フラグの説明は、フラグごとに辞書のその文（P/V は PV のキー）: %s', (_name, messages) => {
    const badges = buildFlagBadges({ ...createResetState(), F: FLAG_PV | FLAG_C }, undefined, messages.flags);
    expect(badges.map(({ name, description }) => [name, description])).toEqual([
      ['S', messages.flags.S],
      ['Z', messages.flags.Z],
      ['H', messages.flags.H],
      ['P/V', messages.flags.PV],
      ['N', messages.flags.N],
      ['C', messages.flags.C],
    ]);
  });
});

describe('スタック（英語）', () => {
  it('行の印', () => {
    expect(formatStackMark({ mark: 'pushed', partial: false }, en.stack)).toBe('pushed');
    expect(formatStackMark({ mark: 'popped', partial: false }, en.stack)).toBe('popped');
    expect(formatStackMark({ mark: 'pushed', partial: true }, en.stack)).toBe('pushed (partly not written)');
    expect(formatStackMark({ mark: undefined, partial: false }, en.stack)).toBe('');
  });

  it('動き: 書けなかったアドレスは、1 つなら was、2 つ以上なら were', () => {
    expect(formatStackMotion(motion('push', 2), en.stack)).toBe('SP −2 (pushed)');
    expect(formatStackMotion(motion('pop', 2), en.stack)).toBe('SP +2 (popped)');
    expect(formatStackMotion(motion('push', 2, [0x3FFF]), en.stack)).toBe('SP −2 (pushed; 3FFF was not written)');
    expect(formatStackMotion(motion('push', 2, [0x3FFE, 0x3FFF]), en.stack)).toBe(
      'SP −2 (pushed; 3FFE, 3FFF were not written)',
    );
    expect(formatStackMotion(motion('push', 2, [0x3FFE, 0x3FFF]), ja.stack)).toBe(
      'SP −2（積んだ。3FFE・3FFF は書けなかった）',
    );
    expect(formatStackMotion(motion('move', 0), en.stack)).toBe('SP 8000 → 7FFE');
  });
});

describe('速度の名前', () => {
  it('最高速だけが辞書から名前を引き、ほかは単位つきの名前のまま', () => {
    const max = findSpeedOption('max');
    const mhz = findSpeedOption('4mhz');
    expect(max?.label).toBeUndefined();
    expect(max === undefined ? undefined : speedLabel(max, en.speed)).toBe('Max');
    expect(max === undefined ? undefined : speedLabel(max, ja.speed)).toBe('最高速');
    expect(mhz === undefined ? undefined : speedLabel(mhz, en.speed)).toBe('4 MHz (T-states/s)');
    expect(mhz === undefined ? undefined : speedLabel(mhz, ja.speed)).toBe('4 MHz (T-states/s)');
  });

  it.each([
    ['en', en],
    ['ja', ja],
  ] as const)('どの言語でも、名前に重複が無く、空でない: %s', (_name, messages) => {
    const labels = SPEED_OPTIONS.map((option) => speedLabel(option, messages.speed));
    expect(new Set(labels).size).toBe(SPEED_OPTIONS.length);
    expect(labels.every((label) => label !== '')).toBe(true);
  });
});

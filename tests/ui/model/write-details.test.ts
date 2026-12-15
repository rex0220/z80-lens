import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { MemoryWrite, StepResult } from '../../../src/core';
import { ja } from '../../../src/ui/i18n/ja';
import { buildWriteDetails } from '../../../src/ui/model/memory-access';
import { isDataAccess } from '../../../src/ui/model/memory-view';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// 書き込みの前後の値と、短く光らせるバイトの判定（docs/architecture.md P3-8 (c)）。

function stepOf(memoryWrites: MemoryWrite[]): StepResult {
  return {
    status: 'executed',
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

/**
 * 0x0000: LD SP,0x8000 / 0x0003: LD BC,0x1234 / 0x0006: PUSH BC / 0x0007: LD HL,0x4005
 * 0x000A: INC (HL) / 0x000B: INC (HL) / 0x000C: LD (0x0020),A / 0x000F: HALT
 */
const PROGRAM = `
        ORG  0x0000
        LD   SP,0x8000
        LD   BC,0x1234
        PUSH BC
        LD   HL,0x4005
        INC  (HL)
        INC  (HL)
        LD   (0x0020),A
        HALT
`;

async function lastStepAfter(count: number): Promise<StepResult | undefined> {
  const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(PROGRAM)).status).toBe('loaded');
  for (let step = 0; step < count; step++) {
    workbench.step();
  }
  return workbench.getSnapshot().lastStep;
}

describe('buildWriteDetails', () => {
  it('直前の命令が無い、書き込みが無い場合は空', async () => {
    expect(buildWriteDetails(undefined, ja.writeDetail)).toEqual([]);
    expect(buildWriteDetails(stepOf([]), ja.writeDetail)).toEqual([]);
    expect(buildWriteDetails(await lastStepAfter(0), ja.writeDetail)).toEqual([]);
    expect(buildWriteDetails(await lastStepAfter(2), ja.writeDetail)).toEqual([]); // LD BC,0x1234
  });

  it('書けた書き込みは、前の値と書いた値を出す', async () => {
    expect(buildWriteDetails(await lastStepAfter(5), ja.writeDetail)).toEqual([
      { address: 0x4005, oldValue: 0x00, newValue: 0x01, written: true, text: '4005: 00 → 01' },
    ]);
    expect(buildWriteDetails(await lastStepAfter(6), ja.writeDetail)).toEqual([
      { address: 0x4005, oldValue: 0x01, newValue: 0x02, written: true, text: '4005: 01 → 02' },
    ]);
  });

  it('2 バイトを書く命令は、書いた順に並べる（PUSH は上位バイトが先）', async () => {
    expect(buildWriteDetails(await lastStepAfter(3), ja.writeDetail)).toEqual([
      { address: 0x7FFF, oldValue: 0x00, newValue: 0x12, written: true, text: '7FFF: 00 → 12' },
      { address: 0x7FFE, oldValue: 0x00, newValue: 0x34, written: true, text: '7FFE: 00 → 34' },
    ]);
  });

  it('ROM への書き込みは、書けなかったことを出す', async () => {
    // 0x0020 は ROM（プログラムの外なので 0x00）。A はリセット直後の 0xFF。
    expect(buildWriteDetails(await lastStepAfter(7), ja.writeDetail)).toEqual([
      {
        address: 0x0020,
        oldValue: 0x00,
        newValue: 0xFF,
        written: false,
        text: '0020: 00 のまま（FF は書けなかった）',
      },
    ]);
  });

  it('未割り当ての領域への書き込みも、書けなかったことを出す', () => {
    const details = buildWriteDetails(
      stepOf([
        { address: 0x0000, oldValue: 0x31, newValue: 0x48, status: 'rom-protected' },
        { address: 0xC000, oldValue: 0xFF, newValue: 0x0A, status: 'unmapped' },
        { address: 0xFFFE, oldValue: 0x00, newValue: 0x0A, status: 'written' },
      ]),
      ja.writeDetail,
    );
    expect(details.map(({ text }) => text)).toEqual([
      '0000: 31 のまま（48 は書けなかった）',
      'C000: FF のまま（0A は書けなかった）',
      'FFFE: 00 → 0A',
    ]);
    expect(details.map(({ written }) => written)).toEqual([false, false, true]);
  });

  it('同じ値を書いた場合も、書き込みとして出す', () => {
    expect(
      buildWriteDetails(stepOf([{ address: 0x4000, oldValue: 0x7F, newValue: 0x7F, status: 'written' }]), ja.writeDetail),
    ).toEqual([{ address: 0x4000, oldValue: 0x7F, newValue: 0x7F, written: true, text: '4000: 7F → 7F' }]);
  });
});

describe('isDataAccess', () => {
  it('データの読み出し・書き込み・書けなかった書き込みが対象。命令の取り出しは対象外', () => {
    expect(isDataAccess('read')).toBe(true);
    expect(isDataAccess('write')).toBe(true);
    expect(isDataAccess('blocked')).toBe(true);
    expect(isDataAccess('fetch')).toBe(false);
    expect(isDataAccess(undefined)).toBe(false);
  });
});

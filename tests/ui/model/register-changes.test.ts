import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { createResetState } from '../../../src/core';
import type { CpuState, StateChange, StepResult, StepStatus } from '../../../src/core';
import { ja } from '../../../src/ui/i18n/ja';
import {
  buildRegisterChanges,
  buildRegisterGroups,
  swapKindOf,
} from '../../../src/ui/model/register-view';
import type { RegisterRow } from '../../../src/ui/model/register-view';
import { Workbench } from '../../../src/ui/model/workbench';
import type { WorkbenchSnapshot } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// レジスタの「前の値」と、表と裏の入れ替えの判定（docs/architecture.md P3-8 (c)）。

/**
 * 0x0000: LD A,0x12 / 0x0002: LD BC,0x3456 / 0x0005: EX AF,AF' / 0x0006: EXX
 * 0x0007: INC C / 0x0008: EX DE,HL / 0x0009: HALT
 */
const SWAPS = `
        ORG  0x0000
        LD   A,0x12
        LD   BC,0x3456
        EX   AF,AF'
        EXX
        INC  C
        EX   DE,HL
        HALT
`;

/** `count` 命令を 1 つずつ進めた後のスナップショット。 */
async function after(count: number): Promise<WorkbenchSnapshot> {
  const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(SWAPS)).status).toBe('loaded');
  for (let step = 0; step < count; step++) {
    workbench.step();
  }
  return workbench.getSnapshot();
}

function rowsOf(snapshot: WorkbenchSnapshot): Map<string, RegisterRow> {
  const groups = buildRegisterGroups(snapshot.cpu, snapshot.lastStep, ja.registerGroups);
  return new Map(groups.flatMap((group) => group.rows.map((row) => [row.label, row])));
}

function stepOf(
  stateChanges: readonly StateChange[],
  bytes: readonly number[] = [0x00],
  status: StepStatus = 'executed',
): StepResult {
  return {
    status,
    interrupt: undefined,
    pc: 0x0000,
    bytes,
    tStates: 4,
    halted: false,
    stateChanges,
    changedFlags: 0,
    memoryReads: [],
    memoryWrites: [],
    ioEvents: [],
  };
}

function stateWith(values: Partial<CpuState>): CpuState {
  return { ...createResetState(), ...values };
}

function pairRow(cpu: CpuState, lastStep: StepResult, label: string): RegisterRow | undefined {
  return buildRegisterGroups(cpu, lastStep, ja.registerGroups)
    .flatMap((group) => group.rows)
    .find((row) => row.label === label);
}

describe('前の値', () => {
  it('直前の命令が無ければ、どの行にも前の値が無く、入れ替えの印も無い', async () => {
    const rows = rowsOf(await after(0));
    expect(rows.size).toBe(25);
    for (const row of rows.values()) {
      expect(row.previous).toBeUndefined();
      expect(row.swapped).toBe(false);
      expect(row.changed).toBe(false);
    }
  });

  it('変わったレジスタには前の値が付き、変わっていないレジスタには付かない', async () => {
    const rows = rowsOf(await after(1)); // LD A,0x12（リセット直後の A は 0xFF）
    expect(rows.get('A')).toEqual({
      label: 'A',
      bits: 8,
      value: 0x12,
      changed: true,
      previous: 0xFF,
      swapped: false,
    });
    expect(rows.get('PC')).toEqual({
      label: 'PC',
      bits: 16,
      value: 0x0002,
      changed: true,
      previous: 0x0000,
      swapped: false,
    });
    expect(rows.get('R')).toMatchObject({ value: 0x01, changed: true, previous: 0x00 });
    expect(rows.get('F')).toMatchObject({ value: 0xFF, changed: false, previous: undefined });
    expect(rows.get('B')).toMatchObject({ changed: false, previous: undefined });
    expect(rows.get('SP')).toMatchObject({ changed: false, previous: undefined });
    expect(rows.get("A'")).toMatchObject({ changed: false, previous: undefined });
  });

  it('前の値が 0 でも、前の値として持つ（変わっていない、とは区別する）', async () => {
    const rows = rowsOf(await after(2)); // LD BC,0x3456（前は 0x0000）
    expect(rows.get('B')).toMatchObject({ value: 0x34, changed: true, previous: 0x00 });
    expect(rows.get('C')).toMatchObject({ value: 0x56, changed: true, previous: 0x00 });
    expect(rows.get('BC')).toMatchObject({ value: 0x3456, changed: true, previous: 0x0000 });
    expect(rows.get('DE')).toMatchObject({ changed: false, previous: undefined });
  });

  describe('BC・DE・HL の行（2 つのレジスタの組）', () => {
    it('下位だけが変わった場合、上位は今の値を使って前の値を作る', async () => {
      const rows = rowsOf(await after(5)); // INC C（EXX の後なので、表の BC は 0x0000）
      expect(rows.get('C')).toMatchObject({ value: 0x01, previous: 0x00 });
      expect(rows.get('BC')).toMatchObject({ value: 0x0001, changed: true, previous: 0x0000 });

      const cpu = stateWith({ B: 0x34, C: 0x57 });
      const step = stepOf([{ key: 'C', oldValue: 0x56, newValue: 0x57 }]);
      expect(pairRow(cpu, step, 'BC')).toMatchObject({ value: 0x3457, changed: true, previous: 0x3456 });
    });

    it('上位だけが変わった場合、下位は今の値を使う', () => {
      const cpu = stateWith({ D: 0x34, E: 0x56 });
      const step = stepOf([{ key: 'D', oldValue: 0x33, newValue: 0x34 }]);
      expect(pairRow(cpu, step, 'DE')).toMatchObject({ value: 0x3456, changed: true, previous: 0x3356 });
    });

    it('両方が変わった場合、両方の前の値を使う', () => {
      const cpu = stateWith({ H: 0x34, L: 0x56 });
      const step = stepOf([
        { key: 'H', oldValue: 0x11, newValue: 0x34 },
        { key: 'L', oldValue: 0x22, newValue: 0x56 },
      ]);
      expect(pairRow(cpu, step, 'HL')).toMatchObject({ value: 0x3456, changed: true, previous: 0x1122 });
    });

    it('ほかの組のレジスタの変化は、関係しない', () => {
      const cpu = stateWith({ B: 0x34, C: 0x56, D: 0x01, E: 0x02 });
      const step = stepOf([{ key: 'B', oldValue: 0x00, newValue: 0x34 }]);
      expect(pairRow(cpu, step, 'DE')).toMatchObject({ value: 0x0102, changed: false, previous: undefined });
      expect(pairRow(cpu, step, 'HL')).toMatchObject({ changed: false, previous: undefined });
    });
  });
});

describe('表と裏の入れ替え', () => {
  it("EX AF,AF' は、A・F と A'・F' に入れ替えの印を付ける", async () => {
    const rows = rowsOf(await after(3));
    expect(rows.get('A')).toMatchObject({ value: 0x00, changed: true, previous: 0x12, swapped: true });
    expect(rows.get('F')).toMatchObject({ value: 0x00, changed: true, previous: 0xFF, swapped: true });
    expect(rows.get("A'")).toMatchObject({ value: 0x12, changed: true, previous: 0x00, swapped: true });
    expect(rows.get("F'")).toMatchObject({ value: 0xFF, changed: true, previous: 0x00, swapped: true });
    const swapped = Array.from(rows.values())
      .filter((row) => row.swapped)
      .map((row) => row.label);
    expect(swapped).toEqual(['A', 'F', "A'", "F'"]);
  });

  it('EXX は、B〜L と裏、BC・DE・HL の行に入れ替えの印を付ける', async () => {
    const rows = rowsOf(await after(4));
    expect(rows.get('B')).toMatchObject({ value: 0x00, changed: true, previous: 0x34, swapped: true });
    expect(rows.get('C')).toMatchObject({ value: 0x00, changed: true, previous: 0x56, swapped: true });
    expect(rows.get("B'")).toMatchObject({ value: 0x34, changed: true, previous: 0x00, swapped: true });
    expect(rows.get("C'")).toMatchObject({ value: 0x56, changed: true, previous: 0x00, swapped: true });
    expect(rows.get('BC')).toMatchObject({ value: 0x0000, changed: true, previous: 0x3456, swapped: true });
    const swapped = Array.from(rows.values())
      .filter((row) => row.swapped)
      .map((row) => row.label);
    expect(swapped).toEqual([
      'B', 'C', 'D', 'E', 'H', 'L',
      "B'", "C'", "D'", "E'", "H'", "L'",
      'BC', 'DE', 'HL',
    ]);
  });

  it('入れ替えた 2 つの値が同じなら、変化は無いが、入れ替えの印は付く', async () => {
    const rows = rowsOf(await after(4)); // D・E・H・L は表も裏も 0
    for (const label of ['D', 'E', 'H', 'L', "D'", "E'", "H'", "L'", 'DE', 'HL']) {
      expect(rows.get(label)).toMatchObject({ changed: false, previous: undefined, swapped: true });
    }
  });

  it('次の命令では、入れ替えの印が消える', async () => {
    const rows = rowsOf(await after(5));
    expect(Array.from(rows.values()).some((row) => row.swapped)).toBe(false);
  });

  it('EX DE,HL は、表と裏の入れ替えではない', async () => {
    const snapshot = await after(6);
    expect(snapshot.lastStep?.bytes).toEqual([0xEB]);
    expect(swapKindOf(snapshot.lastStep)).toBeUndefined();
    expect(Array.from(rowsOf(snapshot).values()).some((row) => row.swapped)).toBe(false);
  });

  describe('swapKindOf', () => {
    it('core のオペコード情報のニーモニックで決める', async () => {
      expect(swapKindOf((await after(3)).lastStep)).toBe('af');
      expect(swapKindOf((await after(4)).lastStep)).toBe('main');
      expect(swapKindOf(stepOf([], [0x08]))).toBe('af');
      expect(swapKindOf(stepOf([], [0xD9]))).toBe('main');
    });

    it('ほかの命令は undefined', () => {
      expect(swapKindOf(stepOf([], [0x00]))).toBeUndefined(); // NOP
      expect(swapKindOf(stepOf([], [0xE3]))).toBeUndefined(); // EX (SP),HL
      expect(swapKindOf(stepOf([], [0xEB]))).toBeUndefined(); // EX DE,HL
      expect(swapKindOf(stepOf([], [0x3E, 0x08]))).toBeUndefined(); // LD A,0x08（2 バイト目は見ない）
      expect(swapKindOf(stepOf([], [0xED, 0xB0]))).toBeUndefined(); // LDIR
      expect(swapKindOf(stepOf([], [0xED, 0x00]))).toBeUndefined(); // 表に無いオペコード
    });

    it('直前の命令が無い、バイトが無い場合は undefined', () => {
      expect(swapKindOf(undefined)).toBeUndefined();
      expect(swapKindOf(stepOf([], []))).toBeUndefined();
    });

    it('実行できなかった命令と、停止中の 1 サイクルは、入れ替えではない', () => {
      expect(swapKindOf(stepOf([], [0x08], 'unimplemented'))).toBeUndefined();
      expect(swapKindOf(stepOf([], [0xD9], 'unimplemented'))).toBeUndefined();
      expect(swapKindOf(stepOf([], [0x08], 'halted'))).toBeUndefined();
      expect(swapKindOf(stepOf([], [0xD9], 'halted'))).toBeUndefined();
    });
  });
});

describe('buildRegisterChanges', () => {
  it('直前の命令が無ければ空', async () => {
    expect(buildRegisterChanges(undefined)).toEqual([]);
    expect(buildRegisterChanges((await after(0)).lastStep)).toEqual([]);
  });

  it('変わったレジスタを、core の決まった順で、前の値と今の値つきで返す', async () => {
    expect(buildRegisterChanges((await after(1)).lastStep)).toEqual([
      { label: 'A', before: 'FF', after: '12' },
      { label: 'PC', before: '0000', after: '0002' },
      { label: 'R', before: '00', after: '01' },
    ]);
    expect(buildRegisterChanges((await after(2)).lastStep)).toEqual([
      { label: 'B', before: '00', after: '34' },
      { label: 'C', before: '00', after: '56' },
      { label: 'PC', before: '0002', after: '0005' },
      { label: 'R', before: '01', after: '02' },
    ]);
  });

  it("裏レジスタは A' のように書く", async () => {
    expect(buildRegisterChanges((await after(3)).lastStep)).toEqual([
      { label: 'A', before: '12', after: '00' },
      { label: 'F', before: 'FF', after: '00' },
      { label: "A'", before: '00', after: '12' },
      { label: "F'", before: '00', after: 'FF' },
      { label: 'PC', before: '0005', after: '0006' },
      { label: 'R', before: '02', after: '03' },
    ]);
  });

  it('停止すると、HALT の変化が出る', async () => {
    expect(buildRegisterChanges((await after(7)).lastStep)).toEqual([
      { label: 'PC', before: '0009', after: '000A' },
      { label: 'R', before: '06', after: '07' },
      { label: 'HALT', before: '0', after: '1' },
    ]);
  });

  it('8bit は 16 進 2 桁、16bit は 4 桁、真偽値と割り込みモードは 10 進で書く', () => {
    const step = stepOf([
      { key: 'L_', oldValue: 0x0A, newValue: 0xB0 },
      { key: 'IX', oldValue: 0x000A, newValue: 0xABCD },
      { key: 'SP', oldValue: 0xFFFF, newValue: 0x0000 },
      { key: 'I', oldValue: 0x00, newValue: 0x0F },
      { key: 'IFF1', oldValue: 0, newValue: 1 },
      { key: 'IFF2', oldValue: 1, newValue: 0 },
      { key: 'IM', oldValue: 0, newValue: 2 },
    ]);
    expect(buildRegisterChanges(step)).toEqual([
      { label: "L'", before: '0A', after: 'B0' },
      { label: 'IX', before: '000A', after: 'ABCD' },
      { label: 'SP', before: 'FFFF', after: '0000' },
      { label: 'I', before: '00', after: '0F' },
      { label: 'IFF1', before: '0', after: '1' },
      { label: 'IFF2', before: '1', after: '0' },
      { label: 'IM', before: '0', after: '2' },
    ]);
  });
});

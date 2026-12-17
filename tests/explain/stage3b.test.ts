// Stage 3b: 解説は、ボードのモードの割り当て（番地の領域・ポートの機器）で答える（docs/architecture.md S3b-9）。

import { describe, expect, it } from 'vitest';
import { Board } from '../../src/core';
import type { BoardMode, ProgramImage } from '../../src/core';
import { explainStep } from '../../src/explain';
import type { StepExplanation } from '../../src/explain';

function image(bytes: readonly number[]): ProgramImage {
  return { entry: 0x0000, segments: [{ address: 0x0000, bytes }] };
}

/** プログラムを置いて `steps` 命令を進め、最後の命令を、ボードのモードで解説する。 */
function explainLast(mode: BoardMode, bytes: readonly number[], steps: number, explainAs = mode): StepExplanation {
  const board = new Board({ mode });
  board.loadProgram(image(bytes));
  let result = board.step();
  for (let count = 1; count < steps; count++) {
    result = board.step();
  }
  return explainStep(result, board.cpu.getState(), explainAs);
}

/** 解説の中の、I/O の場所の機器（重複は除く）。 */
function ioDevices(explanation: StepExplanation): string[] {
  const found = new Set<string>();
  JSON.stringify(explanation, (_key, value: unknown) => {
    if (typeof value === 'object' && value !== null && 'kind' in value && value.kind === 'io' && 'device' in value) {
      found.add(String(value.device));
    }
    return value;
  });
  return [...found];
}

/**
 * 解説の中の、メモリの場所の領域（番地ごと）。同じ番地が何か所にも出る（読んだ値・書いた値・矢印の端）ので、
 * 出てきた領域をすべて集める（どこか 1 か所だけが違う領域を答えても、分かるように）。
 */
function memoryAreas(explanation: StepExplanation): Record<string, string> {
  const found = new Map<string, Set<string>>();
  JSON.stringify(explanation, (_key, value: unknown) => {
    if (typeof value === 'object' && value !== null && 'area' in value && 'address' in value) {
      const key = `0x${Number(value.address).toString(16).toUpperCase().padStart(4, '0')}`;
      const areas = found.get(key) ?? new Set<string>();
      areas.add(String(value.area));
      found.set(key, areas);
    }
    return value;
  });
  return Object.fromEntries([...found].map(([key, areas]) => [key, [...areas].sort().join('+')]));
}

describe('explainStep: ボードのモード', () => {
  it.each([
    ['IN A,(0x33)', [0xDB, 0x33], 'disk-status'],
    ['OUT (0x33),A', [0xD3, 0x33], 'disk-command'],
    ['IN A,(0x34)', [0xDB, 0x34], 'disk-data'],
    ['OUT (0x30),A', [0xD3, 0x30], 'disk-drive'],
    ['OUT (0x31),A', [0xD3, 0x31], 'disk-track'],
    ['OUT (0x32),A', [0xD3, 0x32], 'disk-sector'],
    ['IN A,(0x20)', [0xDB, 0x20], 'none'],
    ['OUT (0x10),A', [0xD3, 0x10], 'led'],
  ] as const)('CP/M モードの %s の機器', (_name, bytes, device) => {
    expect(ioDevices(explainLast('cpm', bytes, 1))).toEqual([device]);
  });

  it('レジスタ C で指すポート（IN A,(C)・INI）も、モードの機器', () => {
    // LD BC,0x0134 / IN A,(C)
    expect(ioDevices(explainLast('cpm', [0x01, 0x34, 0x01, 0xED, 0x78], 2))).toEqual(['disk-data']);
    // LD HL,0x4000 / LD BC,0x0134 / INI
    expect(ioDevices(explainLast('cpm', [0x21, 0x00, 0x40, 0x01, 0x34, 0x01, 0xED, 0xA2], 3))).toEqual(['disk-data']);
  });

  it('標準モード（モードを渡さないときも）では、0x30〜0x34 は何も無く、0x20 はキー入力', () => {
    expect(ioDevices(explainLast('standard', [0xDB, 0x33], 1))).toEqual(['none']);
    expect(ioDevices(explainLast('standard', [0xDB, 0x20], 1))).toEqual(['key-input']);
    const board = new Board();
    board.loadProgram(image([0xDB, 0x34]));
    const result = board.step();
    expect(ioDevices(explainStep(result, board.cpu.getState()))).toEqual(['none']);
  });

  it('CP/M モードでは、命令を読む番地も、0x0000 からの書き先も RAM', () => {
    // LD A,0x12 / LD (0x0100),A
    const explanation = explainLast('cpm', [0x3E, 0x12, 0x32, 0x00, 0x01], 2);
    expect(memoryAreas(explanation)).toEqual({ '0x0002': 'ram', '0x0003': 'ram', '0x0004': 'ram', '0x0100': 'ram' });
    const standard = explainLast('standard', [0x3E, 0x12, 0x32, 0x00, 0x01], 2);
    expect(memoryAreas(standard)).toEqual({ '0x0002': 'rom', '0x0003': 'rom', '0x0004': 'rom', '0x0100': 'rom' });
  });

  it('0x3FFF と 0x4000 にまたがる 16 ビットの書き込みは、CP/M モードでは 1 本の矢印（標準モードでは 2 本）', () => {
    // LD HL,0x1234 / LD (0x3FFF),HL
    const program = [0x21, 0x34, 0x12, 0x22, 0xFF, 0x3F];
    const writes = (explanation: StepExplanation): unknown[] =>
      explanation.flows.filter((flow) => flow.to.kind === 'memory').map((flow) => [flow.width, flow.value]);
    expect(writes(explainLast('cpm', program, 2))).toEqual([[16, 0x1234]]);
    expect(writes(explainLast('standard', program, 2))).toEqual([
      [8, 0x34],
      [8, 0x12],
    ]);
  });
});

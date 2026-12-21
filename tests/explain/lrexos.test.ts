// Stage 4b: lrexos モードの解説の層（docs/architecture.md S4b-7。要件 Z-07）。
// 番地の領域の表（画面に出す名前だけ。ボードのメモリの割り当ては全部 RAM のまま）と、HostFS のポートの機器。

import { describe, expect, it } from 'vitest';
import { Board } from '../../src/core';
import type { BoardMode, ProgramImage } from '../../src/core';
import { LREXOS_REGIONS, explainStep, memoryRegion } from '../../src/explain';
import type { LrexosRegion, PortDevice, StepExplanation } from '../../src/explain';
import { memoryArea, portDevice } from '../../src/explain/state';

/** 領域の境界の両側（S4b-9 (a) の解説の層の行）と、表の両端。 */
const BOUNDARIES: readonly (readonly [number, LrexosRegion])[] = [
  [0x0000, 'zero-page'],
  [0x00FF, 'zero-page'],
  [0x0100, 'application'],
  [0x9FFF, 'application'],
  [0xA000, 'os-code'],
  [0xEFFF, 'os-code'],
  [0xF000, 'os-data'],
  [0xFBFF, 'os-data'],
  [0xFC00, 'os-stack'],
  [0xFFFF, 'os-stack'],
];

describe('LREXOS_REGIONS（LrexOS の設計書 2.1 の表）', () => {
  it('5 つの領域が、番地の順に、すき間も重なりも無く 0x0000〜0xFFFF を覆う', () => {
    expect(LREXOS_REGIONS.map((region) => region.name)).toEqual([
      'zero-page',
      'application',
      'os-code',
      'os-data',
      'os-stack',
    ]);
    expect(LREXOS_REGIONS[0]?.start).toBe(0x0000);
    expect(LREXOS_REGIONS[LREXOS_REGIONS.length - 1]?.end).toBe(0xFFFF);
    LREXOS_REGIONS.forEach((region, index) => {
      expect(region.start).toBeLessThanOrEqual(region.end);
      const next = LREXOS_REGIONS[index + 1];
      if (next !== undefined) {
        expect(next.start).toBe(region.end + 1);
      }
    });
  });

  it('表も各行も凍っている（画面から書き換えられない）', () => {
    expect(Object.isFrozen(LREXOS_REGIONS)).toBe(true);
    for (const region of LREXOS_REGIONS) {
      expect(Object.isFrozen(region)).toBe(true);
    }
  });
});

describe('memoryRegion（lrexos モード）', () => {
  it.each(BOUNDARIES)('番地 %i（10 進）', (address, region) => {
    expect(memoryRegion(address, 'lrexos')).toBe(region);
  });

  it('番地は下位 16 ビットで見る（0x10000 は 0x0000、0x1F000 は 0xF000、-1 は 0xFFFF）', () => {
    expect(memoryRegion(0x10000, 'lrexos')).toBe('zero-page');
    expect(memoryRegion(0x100FF, 'lrexos')).toBe('zero-page');
    expect(memoryRegion(0x10100, 'lrexos')).toBe('application');
    expect(memoryRegion(0x1F000, 'lrexos')).toBe('os-data');
    expect(memoryRegion(-1, 'lrexos')).toBe('os-stack');
  });

  it('64 KB のどの番地も、表のちょうど 1 つの領域に入る', () => {
    const counts = new Map<LrexosRegion, number>();
    for (let address = 0; address <= 0xFFFF; address++) {
      const region = memoryRegion(address, 'lrexos');
      expect(region).toBeDefined();
      counts.set(region!, (counts.get(region!) ?? 0) + 1);
    }
    expect(Object.fromEntries(counts)).toEqual({
      'zero-page': 0x100,
      application: 0x9F00,
      'os-code': 0x5000,
      'os-data': 0xC00,
      'os-stack': 0x400,
    });
  });

  it('標準・CP/M モード（とモードを渡さないとき）は、名前の付いた領域が無い（undefined）', () => {
    for (const [address] of BOUNDARIES) {
      expect(memoryRegion(address)).toBeUndefined();
      expect(memoryRegion(address, 'standard')).toBeUndefined();
      expect(memoryRegion(address, 'cpm')).toBeUndefined();
    }
  });

  it('ボードのメモリの割り当ては変えない（lrexos モードは、どの境界も RAM）', () => {
    for (const [address] of BOUNDARIES) {
      expect(memoryArea(address, 'lrexos')).toBe('ram');
    }
  });
});

/** HostFS の 16 個のポートの、読むとき・書くときの機器（S4b-7）。 */
const HOST_FS_PORTS: readonly (readonly [number, PortDevice, PortDevice])[] = [
  [0x40, 'hostfs-status', 'hostfs-command'],
  [0x41, 'hostfs-error', 'hostfs-error'],
  [0x42, 'hostfs-data', 'hostfs-data'],
  [0x43, 'hostfs-handle', 'hostfs-handle'],
  [0x44, 'hostfs-length', 'hostfs-length'],
  [0x45, 'hostfs-length', 'hostfs-length'],
  [0x46, 'hostfs-argument', 'hostfs-argument'],
  [0x47, 'hostfs-argument', 'hostfs-argument'],
  [0x48, 'hostfs-argument', 'hostfs-argument'],
  [0x49, 'hostfs-argument', 'hostfs-argument'],
  [0x4A, 'hostfs-reserved', 'hostfs-reserved'],
  [0x4B, 'hostfs-reserved', 'hostfs-reserved'],
  [0x4C, 'hostfs-reserved', 'hostfs-reserved'],
  [0x4D, 'hostfs-reserved', 'hostfs-reserved'],
  [0x4E, 'hostfs-reserved', 'hostfs-reserved'],
  [0x4F, 'hostfs-reserved', 'hostfs-reserved'],
];

describe('portDevice（lrexos モード: HostFS がある。キー入力もディスクも無い）', () => {
  it.each(HOST_FS_PORTS)('ポート %i（10 進）: 読むと %s、書くと %s', (port, input, output) => {
    expect(portDevice(port, 'in', 'lrexos')).toBe(input);
    expect(portDevice(port, 'out', 'lrexos')).toBe(output);
  });

  it('16 個の表は、0x40〜0x4F をちょうど覆い、8 種類の機器を使う', () => {
    expect(HOST_FS_PORTS.map(([port]) => port)).toEqual(Array.from({ length: 16 }, (_, offset) => 0x40 + offset));
    expect(new Set(HOST_FS_PORTS.flatMap(([, input, output]) => [input, output])).size).toBe(8);
  });

  it.each([
    [0x00, 'uart-data'],
    [0x10, 'led'],
    [0x11, 'dip-switch'],
    [0x12, 'seven-segment'],
    [0x15, 'seven-segment'],
    [0x16, 'none'],
    [0x20, 'none'],
    [0x2F, 'none'],
    [0x30, 'none'],
    [0x33, 'none'],
    [0x34, 'none'],
    [0x3F, 'none'],
    [0x50, 'none'],
    [0xFF, 'none'],
  ] as const)('ポート %i（10 進）: 読み書きで同じ', (port, device) => {
    expect(portDevice(port, 'in', 'lrexos')).toBe(device);
    expect(portDevice(port, 'out', 'lrexos')).toBe(device);
  });

  it('ポート 0x01 は、ほかのモードと同じ（読むと UART のステータス、書くと UART の制御）', () => {
    expect(portDevice(0x01, 'in', 'lrexos')).toBe('uart-status');
    expect(portDevice(0x01, 'out', 'lrexos')).toBe('uart-control');
  });

  it('ポートは下位 8 ビットで見る（0x140 は 0x40、0x14F は 0x4F）', () => {
    expect(portDevice(0x140, 'in', 'lrexos')).toBe('hostfs-status');
    expect(portDevice(0x140, 'out', 'lrexos')).toBe('hostfs-command');
    expect(portDevice(0x14F, 'out', 'lrexos')).toBe('hostfs-reserved');
    expect(portDevice(0x120, 'in', 'lrexos')).toBe('none');
  });

  it('標準・CP/M モード（とモードを渡さないとき）では、0x40〜0x4F に何も無い', () => {
    for (let port = 0x40; port <= 0x4F; port++) {
      for (const direction of ['in', 'out'] as const) {
        expect(portDevice(port, direction)).toBe('none');
        expect(portDevice(port, direction, 'standard')).toBe('none');
        expect(portDevice(port, direction, 'cpm')).toBe('none');
      }
    }
  });
});

function image(bytes: readonly number[]): ProgramImage {
  return { entry: 0x0000, segments: [{ address: 0x0000, bytes }] };
}

/** プログラムを置いて 1 命令進め、ボードのモードで解説する。 */
function explainFirst(mode: BoardMode, bytes: readonly number[], explainAs = mode): StepExplanation {
  const board = new Board({ mode });
  board.loadProgram(image(bytes));
  const result = board.step();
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

describe('explainStep: lrexos モードのボード', () => {
  it.each([
    ['IN A,(0x40)', [0xDB, 0x40], 'hostfs-status'],
    ['OUT (0x40),A', [0xD3, 0x40], 'hostfs-command'],
    ['IN A,(0x41)', [0xDB, 0x41], 'hostfs-error'],
    ['OUT (0x42),A', [0xD3, 0x42], 'hostfs-data'],
    ['OUT (0x45),A', [0xD3, 0x45], 'hostfs-length'],
    ['OUT (0x49),A', [0xD3, 0x49], 'hostfs-argument'],
    ['IN A,(0x4F)', [0xDB, 0x4F], 'hostfs-reserved'],
    ['IN A,(0x20)', [0xDB, 0x20], 'none'],
  ] as const)('%s は %s', (_text, bytes, device) => {
    expect(ioDevices(explainFirst('lrexos', bytes))).toEqual([device]);
  });

  it('同じステップを、ほかのモードとして解説すると、HostFS のポートに何も無い（モードで答える）', () => {
    expect(ioDevices(explainFirst('lrexos', [0xD3, 0x40], 'standard'))).toEqual(['none']);
    expect(ioDevices(explainFirst('lrexos', [0xDB, 0x20], 'standard'))).toEqual(['key-input']);
  });

  it('メモリの場所の領域は RAM（core の割り当てのまま。名前は解説の文が添える）', () => {
    // LD (0xF000),A
    const explanation = explainFirst('lrexos', [0x32, 0x00, 0xF0]);
    const write = explanation.outputs.find((output) => output.place.kind === 'memory');
    expect(write?.place).toMatchObject({ kind: 'memory', address: 0xF000, area: 'ram' });
  });
});

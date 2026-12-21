// Stage 4b: lrexos モードの解説の文（docs/architecture.md S4b-7。要件 Z-07）。
// メモリの場所に番地の領域の名前を添え、HostFS のポートに機器の名前を出す。ほかのモードの文は変えない。

import { describe, expect, it } from 'vitest';
import { Board } from '../../../src/core';
import type { BoardMode, CpuState } from '../../../src/core';
import { LREXOS_REGIONS, explainStep } from '../../../src/explain';
import type { StepExplanation } from '../../../src/explain';
import { en } from '../../../src/ui/i18n/en';
import { ja } from '../../../src/ui/i18n/ja';
import type { Messages } from '../../../src/ui/i18n';
import { buildExplainBand, describeExplanation } from '../../../src/ui/model/explain-text';

interface Executed {
  readonly explanation: StepExplanation;
  readonly step: ReturnType<Board['step']>;
  readonly cpu: CpuState;
}

/** プログラムを 0x0000 に置き、`steps` 命令を進める（最後の命令を解説する）。 */
function execute(mode: BoardMode, bytes: readonly number[], steps = 1): Executed {
  const board = new Board({ mode });
  board.loadProgram({ entry: 0x0000, segments: [{ address: 0x0000, bytes }] });
  let step = board.step();
  for (let count = 1; count < steps; count++) {
    step = board.step();
  }
  const cpu = board.cpu.getState();
  return { explanation: explainStep(step, cpu, mode), step, cpu };
}

function values(
  mode: BoardMode,
  bytes: readonly number[],
  steps = 1,
  messages: Messages = ja,
  boardMode: BoardMode | undefined = mode,
): readonly string[] {
  return describeExplanation(execute(mode, bytes, steps).explanation, messages.explain, boardMode).values;
}

/** `LD A,(nn)`。 */
function loadA(address: number): number[] {
  return [0x3A, address & 0xFF, address >> 8];
}

/** `LD SP,nn` の後に `bytes`。 */
function withSp(sp: number, bytes: readonly number[]): number[] {
  return [0x31, sp & 0xFF, sp >> 8, ...bytes];
}

describe('メモリの場所に、番地の領域の名前を添える（lrexos モード）', () => {
  it.each([
    [0x0000, '0 ページ', 'zero page'],
    [0x00FF, '0 ページ', 'zero page'],
    [0x0100, 'アプリの領域', 'application area'],
    [0x9FFF, 'アプリの領域', 'application area'],
    [0xA000, 'OS のコードと定数', 'OS code and constants'],
    [0xEFFF, 'OS のコードと定数', 'OS code and constants'],
    [0xF000, 'OS の変数とバッファ', 'OS variables and buffers'],
    [0xFBFF, 'OS の変数とバッファ', 'OS variables and buffers'],
    [0xFC00, 'OS のスタック', 'OS stack'],
    [0xFFFF, 'OS のスタック', 'OS stack'],
  ] as const)('LD A,(%i)（10 進）', (address, jaName, enName) => {
    const hex = `0x${address.toString(16).toUpperCase().padStart(4, '0')}`;
    const value = address === 0x0000 ? '0x3A' : '0x00';
    expect(values('lrexos', loadA(address))).toEqual([`A = ${value} ← (${hex})（${jaName}）`]);
    expect(values('lrexos', loadA(address), 1, en)).toEqual([`A = ${value} ← (${hex}) (${enName})`]);
  });

  it('書き先（転送の結果）にも添える', () => {
    // LD A,0x2A / LD (0xF000),A
    expect(values('lrexos', [0x3E, 0x2A, 0x32, 0x00, 0xF0], 2)).toEqual(['(0xF000)（OS の変数とバッファ） = 0x2A ← A']);
  });

  it('16bit の値が 2 つの領域にまたがるときは、両方の名前を、下位バイトの方から並べる', () => {
    // LD HL,0x1234 / LD (0xEFFF),HL
    expect(values('lrexos', [0x21, 0x34, 0x12, 0x22, 0xFF, 0xEF], 2)).toEqual([
      '(0xEFFF)（OS のコードと定数／OS の変数とバッファ） = 0x1234 ← HL',
    ]);
    expect(values('lrexos', [0x21, 0x34, 0x12, 0x22, 0xFF, 0xEF], 2, en)).toEqual([
      '(0xEFFF) (OS code and constants / OS variables and buffers) = 0x1234 ← HL',
    ]);
    // LD HL,(0x00FF): 0 ページとアプリの領域。
    expect(values('lrexos', [0x2A, 0xFF, 0x00])).toEqual(['HL = 0x0000 ← (0x00FF)（0 ページ／アプリの領域）']);
    // LD HL,(0x9FFF): アプリの領域と OS のコード。
    expect(values('lrexos', [0x2A, 0xFF, 0x9F])).toEqual(['HL = 0x0000 ← (0x9FFF)（アプリの領域／OS のコードと定数）']);
    // LD HL,(0xFFFF): 上位バイトは 0x0000（番地の折り返し）。
    expect(values('lrexos', [0x2A, 0xFF, 0xFF])).toEqual(['HL = 0x2A00 ← (0xFFFF)（OS のスタック／0 ページ）']);
  });

  it('PUSH で、スタックが OS のスタックから変数の領域へはみ出すと、両方の名前を出す', () => {
    // LD SP,0xFC01 / PUSH BC: 0xFBFF と 0xFC00 に書く。
    expect(values('lrexos', withSp(0xFC01, [0xC5]), 2)).toEqual([
      '(0xFBFF)（OS の変数とバッファ／OS のスタック） = 0x0000 ← BC',
      'SP: 0xFC01 → 0xFBFF',
    ]);
    // LD SP,0xFC02 / PUSH BC: 0xFC00 と 0xFC01（どちらもスタック）。
    expect(values('lrexos', withSp(0xFC02, [0xC5]), 2)).toEqual([
      '(0xFC00)（OS のスタック） = 0x0000 ← BC',
      'SP: 0xFC02 → 0xFC00',
    ]);
  });

  it('8bit の値は、次の番地の領域を見ない', () => {
    // LD A,(0xEFFF) は、次の番地 0xF000 が別の領域でも、名前は 1 つ。
    expect(values('lrexos', loadA(0xEFFF))).toEqual(['A = 0x00 ← (0xEFFF)（OS のコードと定数）']);
  });

  it('入れ替え・式の中の値・積んだ戻り先にも添える', () => {
    // LD SP,0xFC00 / EX (SP),HL
    expect(values('lrexos', withSp(0xFC00, [0xE3]), 2)).toEqual([
      'HL ⇄ (0xFC00)（OS のスタック）: HL = 0x0000, (0xFC00)（OS のスタック） = 0x0000',
    ]);
    // LD HL,0xF000 / ADD A,(HL)
    expect(values('lrexos', [0x21, 0x00, 0xF0, 0x86], 2)).toEqual([
      'A(0xFF) + (0xF000)（OS の変数とバッファ）(0x00) → A = 0xFF',
    ]);
    // LD SP,0x0000 / CALL 0x0100: 戻り先を 0xFFFE に積む。
    expect(values('lrexos', withSp(0x0000, [0xCD, 0x00, 0x01]), 2)).toEqual([
      '(0xFFFE)（OS のスタック） = 0x0006 ← PC',
      'SP: 0x0000 → 0xFFFE',
      'PC: 0x0003 → 0x0100',
    ]);
  });

  it('同じステップでも、ほかのモード（とモードを渡さないとき）の文は、今のまま', () => {
    const { explanation } = execute('lrexos', [0x3E, 0x2A, 0x32, 0x00, 0xF0], 2);
    const plain = ['(0xF000) = 0x2A ← A'];
    expect(describeExplanation(explanation, ja.explain).values).toEqual(plain);
    expect(describeExplanation(explanation, ja.explain, 'standard').values).toEqual(plain);
    expect(describeExplanation(explanation, ja.explain, 'cpm').values).toEqual(plain);
    expect(describeExplanation(explanation, en.explain, 'cpm').values).toEqual(plain);
    // CP/M モードのボードの 16bit の書き込みも、名前を添えない。
    expect(values('cpm', [0x21, 0x34, 0x12, 0x22, 0xFF, 0xEF], 2)).toEqual(['(0xEFFF) = 0x1234 ← HL']);
  });
});

describe('HostFS のポートの名前（lrexos モード）', () => {
  it.each([
    [0x40, 'HostFS のコマンド', 'HostFS command'],
    [0x41, 'HostFS の誤りの番号', 'HostFS error number'],
    [0x42, 'HostFS のデータ', 'HostFS data'],
    [0x43, 'HostFS のハンドル', 'HostFS handle'],
    [0x44, 'HostFS の長さ', 'HostFS length'],
    [0x45, 'HostFS の長さ', 'HostFS length'],
    [0x46, 'HostFS の引数', 'HostFS argument'],
    [0x49, 'HostFS の引数', 'HostFS argument'],
    [0x4A, 'HostFS の予約', 'HostFS reserved'],
    [0x4F, 'HostFS の予約', 'HostFS reserved'],
    [0x20, 'つながっていない', 'nothing connected'],
  ] as const)('OUT (%i),A（10 進）', (port, jaName, enName) => {
    const hex = `0x${port.toString(16).toUpperCase()}`;
    expect(values('lrexos', [0xD3, port])).toEqual([`ポート ${hex}（${jaName}） = 0xFF ← A`]);
    expect(values('lrexos', [0xD3, port], 1, en)).toEqual([`port ${hex} (${enName}) = 0xFF ← A`]);
  });

  it('ポート 0x40 から読むと、状態', () => {
    // HostFS の無いボードなので、読んだ値は 0xFF。
    expect(values('lrexos', [0xDB, 0x40])).toEqual(['A = 0xFF ← ポート 0x40（HostFS の状態）']);
    expect(values('lrexos', [0xDB, 0x40], 1, en)).toEqual(['A = 0xFF ← port 0x40 (HostFS status)']);
  });
});

describe('帯に出すもの（buildExplainBand）は、写しのモードで文を作る', () => {
  const { step, cpu } = execute('lrexos', [0x3E, 0x2A, 0x32, 0x00, 0xF0], 2);

  function bandValues(mode: BoardMode | undefined): readonly string[] {
    const band = buildExplainBand({ running: false, speedId: '100', lastStep: step, cpu, mode }, ja.explain);
    expect(band.kind).toBe('explained');
    return band.kind === 'explained' ? band.lines.values : [];
  }

  it('lrexos モードでは名前を添え、ほかのモード・モードが無いときは添えない', () => {
    expect(bandValues('lrexos')).toEqual(['(0xF000)（OS の変数とバッファ） = 0x2A ← A']);
    expect(bandValues('standard')).toEqual(['(0xF000) = 0x2A ← A']);
    expect(bandValues(undefined)).toEqual(['(0xF000) = 0x2A ← A']);
  });
});

describe('辞書', () => {
  it.each([
    ['ja', ja],
    ['en', en],
  ] as const)('%s: 領域の名前は表の 5 つ（抜けも余りも無い）で、どれも違う', (_lang, messages) => {
    expect(Object.keys(messages.explain.regions).sort()).toEqual(LREXOS_REGIONS.map((region) => region.name).sort());
    const names = Object.values(messages.explain.regions);
    expect(new Set(names).size).toBe(names.length);
    expect(names.every((name) => name.length > 0)).toBe(true);
  });

  it.each([
    ['ja', ja],
    ['en', en],
  ] as const)('%s: HostFS の 8 つの機器の名前は、どれも違い、ほかの機器とも重ならない', (_lang, messages) => {
    const names = Object.values(messages.explain.devices);
    expect(new Set(names).size).toBe(names.length);
    const hostFs = Object.keys(messages.explain.devices).filter((key) => key.startsWith('hostfs-'));
    expect(hostFs).toHaveLength(8);
  });

  it('1 つの名前だけのときと、2 つの名前のときの形', () => {
    expect(ja.explain.memoryIn('(0x0100)', ['アプリの領域'])).toBe('(0x0100)（アプリの領域）');
    expect(ja.explain.memoryIn('(0x00FF)', ['0 ページ', 'アプリの領域'])).toBe('(0x00FF)（0 ページ／アプリの領域）');
    expect(en.explain.memoryIn('(0x0100)', ['application area'])).toBe('(0x0100) (application area)');
    expect(en.explain.memoryIn('(0x00FF)', ['zero page', 'application area'])).toBe(
      '(0x00FF) (zero page / application area)',
    );
  });
});

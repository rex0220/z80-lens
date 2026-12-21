// 命令の解説の帯の文（docs/architecture.md S2b-5 (a)、S2b-8 の model）。
//
// 代表の命令を決めた値で実行し、日英の行を丸ごと確かめる。加えて、表のすべての並び（850）を、でたらめな状態で
// 実行して、例外が出ない・英語に日本語が残らない・数の書き方・書き先が文に出ることを確かめ、辞書の解説の文が
// すべて使われる（抜けも使い残しも無い）ことを確かめる。

import { describe, expect, it } from 'vitest';
import { Board, STANDARD_MEMORY_MAP, runBatch } from '../../../src/core';
import type { BoardMode, CpuState, InterruptSource, MemoryRegion, StepResult } from '../../../src/core';
import { BDOS_FUNCTIONS, explainStep } from '../../../src/explain';
import type { FlagReason, Operation, StepExplanation } from '../../../src/explain';
import type { Messages } from '../../../src/ui/i18n';
import { en } from '../../../src/ui/i18n/en';
import { ja } from '../../../src/ui/i18n/ja';
import {
  EXPLAIN_WHILE_RUNNING_MAX_RATE,
  buildExplainBand,
  describeExplanation,
  explainsWhileRunning,
} from '../../../src/ui/model/explain-text';
import type { ExplainBand, ExplainLines } from '../../../src/ui/model/explain-text';
import { SPEED_OPTIONS } from '../../../src/ui/model/run-scheduler';
import { boundarySteps } from '../../helpers/explain-boundaries';
import { sweepTable } from '../../helpers/explain-sweep';
import { createTestMachine } from '../../helpers/machine';

/** 日本語の文字（ひらがな・カタカナ・漢字・全角の記号）。 */
const JAPANESE = /[぀-ヿ㐀-鿿＀-￯]/u;

interface Setup {
  program: number[];
  origin?: number;
  state?: Partial<CpuState>;
  memory?: [number, number[]][];
  inputs?: [number, number][];
  interrupts?: InterruptSource;
  regions?: readonly MemoryRegion[];
  /** ボードのモード（解説に渡す。既定は標準）。 */
  mode?: BoardMode;
}

function explain(setup: Setup): StepExplanation {
  const origin = setup.origin ?? 0x8000;
  const machine = createTestMachine({
    regions: setup.regions ?? STANDARD_MEMORY_MAP,
    program: setup.program,
    origin,
    state: setup.state,
    interrupts: setup.interrupts,
  });
  for (const [address, bytes] of setup.memory ?? []) {
    machine.memory.load(address, bytes);
  }
  for (const [port, value] of setup.inputs ?? []) {
    machine.ioDevice.setInput(port, value);
  }
  const step = machine.step();
  return explainStep(step, machine.state(), setup.mode);
}

function lines(setup: Setup, messages: Messages = ja): ExplainLines {
  return describeExplanation(explain(setup), messages.explain);
}

/** フラグの行の文だけ。 */
function flagTexts(result: ExplainLines): string[] {
  return result.flags.map((flag) => flag.text);
}

/** 行のすべての文。 */
function allTexts(result: ExplainLines): string[] {
  return [
    result.title,
    result.meaning,
    ...result.values,
    ...flagTexts(result),
    ...(result.tStates === undefined ? [] : [result.tStates]),
  ];
}

describe('算術（日本語）', () => {
  it('ADD A,B: 意味・式・フラグ（変わったものを先に）・T ステート', () => {
    const result = lines({ program: [0x80], state: { A: 0xFF, B: 0x01, F: 0x00 } });
    expect(result).toEqual({
      title: '0x8000  ADD A,B',
      meaning: 'A に B を足し、結果を A に入れる',
      values: ['A(0xFF) + B(0x01) → A = 0x00'],
      flags: [
        { text: 'ゼロ Z = 1: 結果が 0', changed: true },
        { text: 'ハーフキャリー H = 1: 下の 4 ビットから桁上がりした', changed: true },
        { text: 'キャリー C = 1: bit 7 から桁上がりした', changed: true },
        { text: 'サイン S = 0: 結果の bit 7 が 0', changed: false },
        { text: 'オーバーフロー P/V = 0: 符号つきの数で、-128〜127 の範囲に収まる', changed: false },
        { text: '減算 N = 0: この命令は必ず 0 にする', changed: false },
      ],
      tStates: '4 T',
    });
  });

  it('ADC A,B: 演算に使った C を式の中に書く', () => {
    const result = lines({ program: [0x88], state: { A: 0x10, B: 0x01, F: 0x01 } });
    expect(result.meaning).toBe('A に B とキャリー C を足し、結果を A に入れる');
    expect(result.values).toEqual(['A(0x10) + B(0x01) + C(1) → A = 0x12']);
  });

  it('CP (HL): 比べるだけ（A は変えない）。メモリの値は番地と値で書く', () => {
    const result = lines({ program: [0xBE], state: { A: 0x41, H: 0x90, L: 0x00 }, memory: [[0x9000, [0x42]]] });
    expect(result.meaning).toBe('A と (HL) を比べる（引き算をしてフラグだけを決め、A は変えない）');
    expect(result.values).toEqual(['A(0x41) − (0x9000)(0x42) → 0xFF（比べるだけで、A は変えない）']);
    expect(flagTexts(result)).toContain('キャリー C = 1: 最上位の桁で桁借りした');
    expect(flagTexts(result)).toContain('ハーフキャリー H = 1: 下の 4 ビットで桁借りした');
  });

  it('SUB n: A を書かない形でも、意味は A から引く', () => {
    const result = lines({ program: [0xD6, 0x01], state: { A: 0x80, F: 0x00 } });
    expect(result.meaning).toBe('A から 0x01 を引き、結果を A に入れる');
    expect(result.values).toEqual(['A(0x80) − 0x01 → A = 0x7F']);
    expect(flagTexts(result)).toContain('オーバーフロー P/V = 1: 符号つきの数で、-128〜127 の範囲を越えた');
  });

  it('ADD HL,DE: 16bit のハーフキャリーは下の 12 ビット、キャリーは bit 15', () => {
    const result = lines({ program: [0x19], state: { H: 0x0F, L: 0xFF, D: 0x00, E: 0x01, F: 0x00 } });
    expect(result.values).toEqual(['HL(0x0FFF) + DE(0x0001) → HL = 0x1000']);
    expect(result.flags).toEqual([
      { text: 'ハーフキャリー H = 1: 下の 12 ビットから桁上がりした', changed: true },
      { text: '減算 N = 0: この命令は必ず 0 にする', changed: false },
      { text: 'キャリー C = 0: bit 15 から桁上がりしない', changed: false },
    ]);
    expect(result.tStates).toBe('11 T');
  });

  it('SBC HL,DE: 16bit のオーバーフローの範囲と、サインの bit 15', () => {
    const result = lines({ program: [0xED, 0x52], state: { H: 0x80, L: 0x00, D: 0x00, E: 0x01, F: 0x00 } });
    expect(result.meaning).toBe('HL から DE とキャリー C を引き、結果を HL に入れる');
    expect(result.values).toEqual(['HL(0x8000) − DE(0x0001) − C(0) → HL = 0x7FFF']);
    expect(flagTexts(result)).toEqual([
      'ハーフキャリー H = 1: 下の 12 ビットで桁借りした',
      'オーバーフロー P/V = 1: 符号つきの数で、-32768〜32767 の範囲を越えた',
      '減算 N = 1: この命令は必ず 1 にする',
      'サイン S = 0: 結果の bit 15 が 0',
      'ゼロ Z = 0: 結果が 0 でない',
      'キャリー C = 0: 最上位の桁で桁借りしない',
    ]);
  });

  it('DEC B・DEC HL: 1 を引く式', () => {
    expect(lines({ program: [0x05], state: { B: 0x80 } }).values).toEqual(['B(0x80) − 1 → B = 0x7F']);
    expect(lines({ program: [0x2B], state: { H: 0x00, L: 0x00 } }).values).toEqual(['HL(0x0000) − 1 → HL = 0xFFFF']);
    expect(lines({ program: [0x23], state: { H: 0xFF, L: 0xFF } }).values).toEqual(['HL(0xFFFF) + 1 → HL = 0x0000']);
  });

  it('INC (HL): 番地へ書いた結果。ROM へは書けなかったことを添える', () => {
    const ram = lines({ program: [0x34], state: { H: 0x90, L: 0x00 }, memory: [[0x9000, [0x0F]]] });
    expect(ram.values).toEqual(['(0x9000)(0x0F) + 1 → (0x9000) = 0x10']);
    const rom = lines({ program: [0x34], state: { H: 0x10, L: 0x00 }, memory: [[0x1000, [0x0F]]] });
    expect(rom.values).toEqual(['(0x1000)(0x0F) + 1 → (0x1000) = 0x10（書けなかった: ROM は書き換えられない）']);
  });

  it('DAA: 使ったフラグと補正の値、補正した式', () => {
    const result = lines({ program: [0x27], state: { A: 0x9A, F: 0x00 } });
    expect(result.values).toEqual(['N = 0, H = 0, C = 0 と A から、補正は 0x66', 'A(0x9A) + 0x66 → A = 0x00']);
    expect(flagTexts(result)).toContain('キャリー C = 1: 上の桁も補正した（10 進の桁上がり・桁借り）');
    expect(flagTexts(result)).toContain('ハーフキャリー H = 1: 下の桁の補正で、上の桁へ桁上がり（引き算では桁借り）した');
    const subtract = lines({ program: [0x27], state: { A: 0x0F, F: 0x02 } });
    expect(subtract.values).toEqual(['N = 1, H = 0, C = 0 と A から、補正は 0x06', 'A(0x0F) − 0x06 → A = 0x09']);
  });

  it('CPL・NEG・SCF・CCF', () => {
    expect(lines({ program: [0x2F], state: { A: 0x0F } }).values).toEqual(['NOT A(0x0F) → A = 0xF0']);
    expect(lines({ program: [0xED, 0x44], state: { A: 0x01 } }).values).toEqual(['0 − A(0x01) → A = 0xFF']);
    const scf = lines({ program: [0x37], state: { F: 0x00 } });
    expect(scf.values).toEqual([]);
    expect(flagTexts(scf)[0]).toBe('キャリー C = 1: この命令は必ず 1 にする');
    const ccf = lines({ program: [0x3F], state: { F: 0x01 } });
    expect(flagTexts(ccf)).toEqual([
      'ハーフキャリー H = 1: 反転する前の C を写した',
      'キャリー C = 0: 前の値を反転した',
      '減算 N = 0: この命令は必ず 0 にする',
    ]);
  });
});

describe('ローテート・シフトとビット（日本語）', () => {
  it('RL B: C も回す値に入れ、2 進でも書く。押し出された bit 7 が C', () => {
    const result = lines({ program: [0xCB, 0x10], state: { B: 0x81, F: 0x00 } });
    expect(result.meaning).toBe('B を、キャリー C も含めて左へ 1 ビット回す（C は bit 0 へ、bit 7 は C へ）');
    expect(result.values).toEqual(['B(0x81), C(0) → B = 0x02', '1000 0001 → 0000 0010']);
    expect(flagTexts(result)[0]).toBe('キャリー C = 1: 押し出された bit 7');
  });

  it('SRL B・RRCA: 右へは bit 0 が押し出される', () => {
    expect(flagTexts(lines({ program: [0xCB, 0x38], state: { B: 0x01, F: 0x00 } }))).toContain(
      'キャリー C = 1: 押し出された bit 0',
    );
    const rrca = lines({ program: [0x0F], state: { A: 0x01, F: 0x00 } });
    expect(rrca.meaning).toBe('A を右へ 1 ビット回す（bit 0 は bit 7 とキャリー C へ）');
    expect(rrca.values).toEqual(['A(0x01) → A = 0x80', '0000 0001 → 1000 0000']);
  });

  it('RLD: A と (HL) の 2 つの書き先', () => {
    const result = lines({ program: [0xED, 0x6F], state: { A: 0x12, H: 0x90, L: 0x00 }, memory: [[0x9000, [0x34]]] });
    expect(result.values).toEqual(['A(0x12), (0x9000)(0x34) → A = 0x13, (0x9000) = 0x42']);
  });

  it('BIT 7,(IX+d): 調べたビットの値。マニュアルで不定の S・P/V は、そのことを添える', () => {
    const result = lines({
      program: [0xDD, 0xCB, 0x05, 0x7E],
      state: { IX: 0x9000, F: 0x00 },
      memory: [[0x9005, [0x80]]],
    });
    expect(result.meaning).toBe('(IX+0x05) の bit 7 が 0 か調べる（フラグだけを決める）');
    expect(result.values).toEqual(['(0x9005)(0x80) の bit 7 は 1']);
    expect(result.flags).toEqual([
      { text: 'サイン S = 1: マニュアルでは不定。この CPU は、bit 7 を調べて 1 のとき 1 にする', changed: true },
      { text: 'ハーフキャリー H = 1: この命令は必ず 1 にする', changed: true },
      { text: 'ゼロ Z = 0: 調べた bit 7 が 1', changed: false },
      { text: 'パリティ/オーバーフロー P/V = 0: マニュアルでは不定。この CPU は Z と同じ値にする', changed: false },
      { text: '減算 N = 0: この命令は必ず 0 にする', changed: false },
    ]);
    expect(result.tStates).toBe('20 T');
  });

  it('SET 0,B: フラグは変えない', () => {
    const result = lines({ program: [0xCB, 0xC0], state: { B: 0x00 } });
    expect(result.meaning).toBe('B の bit 0 を 1 にする');
    expect(result.values).toEqual(['B(0x00) → B = 0x01', '0000 0000 → 0000 0001']);
    expect(result.flags).toEqual([]);
  });
});

describe('転送・交換・入出力・制御（日本語）', () => {
  it('LD (nn),A・LD A,n: 転送は「書き先 = 値 ← 元」、即値の転送は元を書かない', () => {
    const store = lines({ program: [0x32, 0x00, 0x90], state: { A: 0x2A } });
    expect(store).toEqual({
      title: '0x8000  LD (0x9000),A',
      meaning: '(0x9000) に A を入れる',
      values: ['(0x9000) = 0x2A ← A'],
      flags: [],
      tStates: '13 T',
    });
    expect(lines({ program: [0x3E, 0x0A] }).values).toEqual(['A = 0x0A']);
    expect(lines({ program: [0x21, 0xCD, 0xAB] }).values).toEqual(['HL = 0xABCD']);
  });

  it('LD (nn),A: ROM の番地へは書けなかったことを添える', () => {
    expect(lines({ program: [0x32, 0x00, 0x10], state: { A: 0x55 } }).values).toEqual([
      '(0x1000) = 0x55 ← A（書けなかった: ROM は書き換えられない）',
    ]);
  });

  it('ROM と RAM の境目をまたぐ 16bit の書き込み: 書けたバイトと、書けなかったバイトを添える（S2b-12）', () => {
    const state = { H: 0x12, L: 0x34 };
    expect(lines({ program: [0x22, 0xFF, 0x3F], state }).values).toEqual([
      '(0x3FFF) = 0x1234 ← HL（一部だけ書けた: (0x4000) = 0x12。(0x3FFF) は書けなかった: ROM は書き換えられない）',
    ]);
    expect(lines({ program: [0x22, 0xFF, 0xFF], state }).values).toEqual([
      '(0xFFFF) = 0x1234 ← HL（一部だけ書けた: (0xFFFF) = 0x34。(0x0000) は書けなかった: ROM は書き換えられない）',
    ]);
    expect(lines({ program: [0x22, 0xFF, 0x3F], state }, en).values).toEqual([
      '(0x3FFF) = 0x1234 ← HL (partly written: (0x4000) = 0x12; (0x3FFF) not written: ROM cannot be changed)',
    ]);
    // PUSH（SP = 0x0001: 0x0000 と 0xFFFF へ積む。上位バイトの 0x0000 は ROM）。
    expect(lines({ program: [0xC5], state: { SP: 0x0001, B: 0x12, C: 0x34 } }).values).toEqual([
      '(0xFFFF) = 0x1234 ← BC（一部だけ書けた: (0xFFFF) = 0x34。(0x0000) は書けなかった: ROM は書き換えられない）',
      'SP: 0x0001 → 0xFFFF',
    ]);
    // 2 バイトとも ROM なら、今までどおり。
    expect(lines({ program: [0x22, 0x00, 0x10], state }).values).toEqual([
      '(0x1000) = 0x1234 ← HL（書けなかった: ROM は書き換えられない）',
    ]);
  });

  it('LD A,I: P/V は IFF2 の写し（呼び名はパリティ/オーバーフロー）', () => {
    const result = lines({ program: [0xED, 0x57], state: { I: 0x80, IFF2: true, F: 0x00 } });
    expect(result.values).toEqual(['A = 0x80 ← I']);
    expect(flagTexts(result)).toContain('パリティ/オーバーフロー P/V = 1: IFF2（割り込みの許可）を写した');
  });

  it('PUSH BC・POP AF: スタックの番地と SP の変化。POP AF のフラグは読み込んだ値', () => {
    const push = lines({ program: [0xC5], state: { B: 0x12, C: 0x34, SP: 0xA000 } });
    expect(push.meaning).toBe('BC をスタックに積む');
    expect(push.values).toEqual(['(0x9FFE) = 0x1234 ← BC', 'SP: 0xA000 → 0x9FFE']);
    const pop = lines({ program: [0xF1], state: { SP: 0x9FFE, F: 0x00 }, memory: [[0x9FFE, [0x01, 0x12]]] });
    expect(pop.values).toEqual(['AF = 0x1201 ← (0x9FFE)', 'SP: 0x9FFE → 0xA000']);
    expect(flagTexts(pop)[0]).toBe('キャリー C = 1: スタックから F に読み込んだ値');
  });

  it('EX DE,HL・EX AF,AF\'・EX (SP),HL: 入れ替えた後の値', () => {
    expect(lines({ program: [0xEB], state: { D: 0x11, E: 0x11, H: 0x22, L: 0x22 } }).values).toEqual([
      'DE ⇄ HL: DE = 0x2222, HL = 0x1111',
    ]);
    const af = lines({ program: [0x08], state: { A: 0x01, F: 0x00, A_: 0x02, F_: 0x40 } });
    expect(af.values).toEqual(["AF ⇄ AF': AF = 0x0240, AF' = 0x0100"]);
    expect(flagTexts(af)[0]).toBe("ゼロ Z = 1: 裏の F' にあった値");
    const stack = lines({ program: [0xE3], state: { H: 0x12, L: 0x34, SP: 0x9000 }, memory: [[0x9000, [0x78, 0x56]]] });
    expect(stack.meaning).toBe('(SP) と HL の値を入れ替える');
    expect(stack.values).toEqual(['HL ⇄ (0x9000): HL = 0x5678, (0x9000) = 0x1234']);
  });

  it('EXX: 3 組の入れ替え', () => {
    const result = lines({ program: [0xD9] });
    expect(result.meaning).toBe("BC・DE・HL を、裏レジスタの BC'・DE'・HL' と入れ替える");
    expect(result.values.map((line) => line.split(':')[0])).toEqual(["BC ⇄ BC'", "DE ⇄ DE'", "HL ⇄ HL'"]);
  });

  it('OUT (n),A・IN r,(C): ポートの番号と、つながっている機器', () => {
    const out = lines({ program: [0xD3, 0x10], state: { A: 0x05 } });
    expect(out.meaning).toBe('A をポート 0x10 へ出力する');
    expect(out.values).toEqual(['ポート 0x10（LED） = 0x05 ← A']);
    const input = lines({ program: [0xED, 0x40], state: { C: 0x00 }, inputs: [[0x00, 0x41]] });
    expect(input.meaning).toBe('C が示すポートから読んだ値を B に入れる');
    expect(input.values).toEqual(['B = 0x41 ← ポート 0x00（UART のデータ）']);
    expect(flagTexts(input)).toContain('パリティ P/V = 1: 結果の 1 のビットが偶数個');
    const outC = lines({ program: [0xED, 0x79], state: { A: 0x07, C: 0x12 } });
    expect(outC.meaning).toBe('A を、C が示すポートへ出力する');
    expect(outC.values).toEqual(['ポート 0x12（7 セグ） = 0x07 ← A']);
    expect(lines({ program: [0xDB, 0x11] }).meaning).toBe('ポート 0x11 から読んだ値を A に入れる');
  });

  it('ポート 0x01: 読むと UART の状態、書くと UART の制御（要件のポートの表。S2b-12）', () => {
    expect(lines({ program: [0xDB, 0x01], inputs: [[0x01, 0x02]] }).values).toEqual(['A = 0x02 ← ポート 0x01（UART の状態）']);
    expect(lines({ program: [0xD3, 0x01], state: { A: 0x04 } }).values).toEqual(['ポート 0x01（UART の制御） = 0x04 ← A']);
    expect(lines({ program: [0xED, 0x79], state: { A: 0x02, C: 0x01 } }, en).values).toEqual([
      'port 0x01 (UART control) = 0x02 ← A',
    ]);
    expect(lines({ program: [0xED, 0x78], state: { C: 0x01 }, inputs: [[0x01, 0x03]] }, en).values).toEqual([
      'A = 0x03 ← port 0x01 (UART status)',
    ]);
  });

  it('EI・IM 2・HALT・NOP: CPU の状態の変化を「名前: 前 → 後」で書く（値は 10 進）', () => {
    expect(lines({ program: [0xFB], state: { IFF1: false, IFF2: false } }).values).toEqual([
      'IFF1: 0 → 1',
      'IFF2: 0 → 1',
    ]);
    const im = lines({ program: [0xED, 0x5E], state: { IM: 1 } });
    expect(im.meaning).toBe('割り込みのモードを IM 2 にする');
    expect(im.values).toEqual(['IM: 1 → 2']);
    expect(lines({ program: [0x76] }).values).toEqual(['HALT: 0 → 1']);
    const nop = lines({ program: [0x00] });
    expect(nop).toEqual({ title: '0x8000  NOP', meaning: '何もしない', values: [], flags: [], tStates: '4 T' });
  });
});

describe('分岐（日本語）', () => {
  it('JP Z,nn（成立）: 判定に使ったフラグと飛び先。T ステートに成立を添える', () => {
    const result = lines({ program: [0xCA, 0x23, 0x01], state: { F: 0x40 } });
    expect(result).toEqual({
      title: '0x8000  JP Z,0x0123',
      meaning: 'Z（Z = 1）なら 0x0123 へ飛ぶ',
      values: ['Z = 1 なので Z が成立 → 0x0123 へ'],
      flags: [],
      tStates: '10 T（成立）',
    });
  });

  it('JR NZ,e（不成立）: 次の命令へ', () => {
    const result = lines({ program: [0x20, 0x10], state: { F: 0x40 } });
    expect(result.meaning).toBe('NZ（Z = 0）なら 0x8012 へ飛ぶ');
    expect(result.values).toEqual(['Z = 1 なので NZ は不成立 → 次の 0x8002 へ']);
    expect(result.tStates).toBe('7 T（不成立）');
  });

  it('JP nn・JR e・JP (HL): 条件なしは PC の変化。JP (HL) はレジスタの値', () => {
    expect(lines({ program: [0xC3, 0x00, 0x90] }).values).toEqual(['PC: 0x8000 → 0x9000']);
    expect(lines({ program: [0x18, 0xFE] }).values).toEqual(['PC: 0x8000 → 0x8000']);
    const register = lines({ program: [0xE9], state: { H: 0x12, L: 0x34 } });
    expect(register.meaning).toBe('HL の値の番地へ飛ぶ');
    expect(register.values).toEqual(['PC = 0x1234 ← HL']);
    expect(register.tStates).toBe('4 T');
  });

  it('DJNZ: B を減らした値と、続けるか終わるか', () => {
    const done = lines({ program: [0x10, 0xFE], state: { B: 0x01 } });
    expect(done.meaning).toBe('B を 1 減らし、0 でなければ 0x8000 へ飛ぶ');
    expect(done.values).toEqual(['B(0x01) − 1 → B = 0x00', 'B = 0x00 になったので終わり → 次の 0x8002 へ']);
    expect(done.tStates).toBe('8 T（不成立）');
    const taken = lines({ program: [0x10, 0xFE], state: { B: 0x02 } });
    expect(taken.values).toEqual(['B(0x02) − 1 → B = 0x01', 'B = 0x01 で 0 でない → 0x8000 へ']);
    expect(taken.tStates).toBe('13 T（成立）');
  });

  it('CALL nn・RET・RET NZ（不成立）・RST・RETN', () => {
    const call = lines({ program: [0xCD, 0x34, 0x12], state: { SP: 0xA000 } });
    expect(call.meaning).toBe('0x1234 のサブルーチンを呼ぶ（戻り先を積んで飛ぶ）');
    expect(call.values).toEqual(['(0x9FFE) = 0x8003 ← PC', 'SP: 0xA000 → 0x9FFE', 'PC: 0x8000 → 0x1234']);
    expect(call.tStates).toBe('17 T');
    const ret = lines({ program: [0xC9], state: { SP: 0x9FFE }, memory: [[0x9FFE, [0x03, 0x80]]] });
    expect(ret.values).toEqual(['PC = 0x8003 ← (0x9FFE)', 'SP: 0x9FFE → 0xA000']);
    const notTaken = lines({ program: [0xC0], state: { F: 0x40 } });
    expect(notTaken.meaning).toBe('NZ（Z = 0）ならサブルーチンから戻る（積んだ戻り先を PC に取り出す）');
    expect(notTaken.values).toEqual(['Z = 1 なので NZ は不成立 → 次の 0x8001 へ']);
    expect(notTaken.tStates).toBe('5 T（不成立）');
    const callIf = lines({ program: [0xDC, 0x34, 0x12], state: { F: 0x01, SP: 0xA000 } });
    expect(callIf.meaning).toBe('C（C = 1）なら 0x1234 のサブルーチンを呼ぶ（戻り先を積んで飛ぶ）');
    expect(callIf.values).toEqual(['C = 1 なので C が成立 → 0x1234 へ', '(0x9FFE) = 0x8003 ← PC', 'SP: 0xA000 → 0x9FFE']);
    expect(callIf.tStates).toBe('17 T（成立）');
    const rst = lines({ program: [0xFF], state: { SP: 0xA000 } });
    expect(rst.meaning).toBe('決まった番地 0x38 を呼ぶ（戻り先を積んで飛ぶ）');
    const retn = lines({
      program: [0xED, 0x45],
      state: { SP: 0x9FFE, IFF1: false, IFF2: true },
      memory: [[0x9FFE, [0x03, 0x80]]],
    });
    expect(retn.values).toEqual(['PC = 0x8003 ← (0x9FFE)', 'IFF1 = 1 ← IFF2', 'SP: 0x9FFE → 0xA000']);
  });
});

describe('ブロック（日本語）', () => {
  it('LDIR（続ける）: 写した 1 バイト、HL・DE・BC の変化、PC を戻す', () => {
    const result = lines({
      program: [0xED, 0xB0],
      state: { H: 0x90, L: 0x00, D: 0xA0, E: 0x00, B: 0x00, C: 0x02, F: 0x00 },
      memory: [[0x9000, [0x11]]],
    });
    expect(result).toEqual({
      title: '0x8000  LDIR',
      meaning: '(HL) を (DE) へ写し、HL と DE を 1 増やし、BC を 1 減らす。BC が 0 になるまでくり返す',
      values: [
        '(0xA000) = 0x11 ← (0x9000)',
        'HL: 0x9000 → 0x9001',
        'DE: 0xA000 → 0xA001',
        'BC: 0x0002 → 0x0001',
        'BC = 0x0001 で 0 でないので、くり返す（PC を 0x8000 に戻す）',
      ],
      flags: [
        { text: 'パリティ/オーバーフロー P/V = 1: BC がまだ 0 でない', changed: true },
        { text: 'ハーフキャリー H = 0: この命令は必ず 0 にする', changed: false },
        { text: '減算 N = 0: この命令は必ず 0 にする', changed: false },
      ],
      tStates: '21 T（くり返す）',
    });
  });

  it('LDIR（終わり）・LDI（くり返さない形は、続けるかを書かない）', () => {
    const done = lines({ program: [0xED, 0xB0], state: { H: 0x90, L: 0x00, D: 0xA0, E: 0x00, B: 0x00, C: 0x01 } });
    expect(done.values.at(-1)).toBe('BC = 0x0000 になったので終わり');
    expect(done.tStates).toBe('16 T（終わり）');
    const single = lines({ program: [0xED, 0xA0], state: { H: 0x90, L: 0x00, D: 0xA0, E: 0x00, B: 0x00, C: 0x01 } });
    expect(single.values.at(-1)).toBe('BC: 0x0001 → 0x0000');
    expect(single.tStates).toBe('16 T');
    expect(flagTexts(single)).toContain('パリティ/オーバーフロー P/V = 0: BC が 0 になった');
  });

  it('CPIR（見つかった）: 比べた式と、一致したので終わり', () => {
    const result = lines({
      program: [0xED, 0xB1],
      state: { A: 0x41, H: 0x90, L: 0x00, B: 0x00, C: 0x05 },
      memory: [[0x9000, [0x41]]],
    });
    expect(result.values).toEqual([
      'A(0x41) − (0x9000)(0x41) → 0x00（比べるだけで、A は変えない）',
      'HL: 0x9000 → 0x9001',
      'BC: 0x0005 → 0x0004',
      'A と (HL) が一致したので終わり（BC = 0x0004）',
    ]);
    expect(result.tStates).toBe('16 T（終わり）');
  });

  it('OTIR: (HL) をポートへ。B が 0 になったら終わり（Z の理由）', () => {
    const result = lines({
      program: [0xED, 0xB3],
      state: { H: 0x90, L: 0x00, B: 0x01, C: 0x10 },
      memory: [[0x9000, [0x0F]]],
    });
    expect(result.values).toEqual([
      'ポート 0x10（LED） = 0x0F ← (0x9000)',
      'HL: 0x9000 → 0x9001',
      'B: 0x01 → 0x00',
      'B = 0x00 になったので終わり',
    ]);
    expect(flagTexts(result)).toContain('ゼロ Z = 1: B が 0 になった');
  });
});

describe('命令以外のステップ（日本語）', () => {
  it('IM 2 の割り込み: 表の番地・I・データバスの値と、読んだ飛び先', () => {
    const result = lines({
      program: [0x00],
      state: { IFF1: true, IFF2: true, IM: 2, I: 0x90, SP: 0xA000 },
      memory: [[0x9010, [0x34, 0x12]]],
      interrupts: { intRequested: true, busValue: 0x10 },
    });
    expect(result).toEqual({
      title: '割り込みの受け付け（INT、IM 2）',
      meaning: 'INT を受け付ける（IM 2）: 戻り先 0x8000 を積み、表の番地 0x9010（I = 0x90、データバス 0x10）から読んだ 0x1234 へ飛ぶ',
      values: ['(0x9FFE) = 0x8000 ← PC', 'PC = 0x1234 ← (0x9010)', 'SP: 0xA000 → 0x9FFE', 'IFF1: 1 → 0', 'IFF2: 1 → 0'],
      flags: [],
      tStates: '19 T',
    });
  });

  it('IM 2 で、戻り先の積み込みと表が ROM と RAM の境目をまたぐ: 書けた RAM のバイトと、書けなかった ROM のバイト（S2b-12）', () => {
    const result = lines({
      program: [0x00],
      state: { IFF1: true, IFF2: true, IM: 2, I: 0x3F, SP: 0x4001 },
      memory: [[0x3FFF, [0x78]]],
      interrupts: { intRequested: true, busValue: 0xFF },
    });
    expect(result.meaning).toBe(
      'INT を受け付ける（IM 2）: 戻り先 0x8000 を積み、表の番地 0x3FFF（I = 0x3F、データバス 0xFF）から読んだ 0x8078 へ飛ぶ',
    );
    expect(result.values).toEqual([
      '(0x3FFF) = 0x8000 ← PC（一部だけ書けた: (0x4000) = 0x80。(0x3FFF) は書けなかった: ROM は書き換えられない）',
      'PC = 0x8078 ← (0x3FFF)',
      'SP: 0x4001 → 0x3FFF',
      'IFF1: 1 → 0',
      'IFF2: 1 → 0',
    ]);
    // SP = 0x0001・I = 0xFF: 上位が ROM の 0x0000。表の上位は、書けなかった 0x0000 の元の値。
    const high = lines(
      {
        program: [0x00],
        state: { IFF1: true, IFF2: true, IM: 2, I: 0xFF, SP: 0x0001 },
        memory: [[0x0000, [0x56]]],
        interrupts: { intRequested: true, busValue: 0xFF },
      },
      en,
    );
    expect(high.values.slice(0, 2)).toEqual([
      '(0xFFFF) = 0x8000 ← PC (partly written: (0xFFFF) = 0x00; (0x0000) not written: ROM cannot be changed)',
      'PC = 0x5600 ← (0xFFFF)',
    ]);
  });

  it('IM 1・IM 0・NMI: 飛び先。HALT で止まっていたら、止まりを解いたことも書く', () => {
    const im1 = lines({
      program: [0x00],
      state: { IFF1: true, IFF2: true, IM: 1, SP: 0xA000, halted: true },
      interrupts: { intRequested: true, busValue: 0xFF },
    });
    expect(im1.meaning).toBe('INT を受け付ける（IM 1）: 戻り先 0x8000 をスタックに積み、0x0038 へ飛ぶ');
    expect(im1.values).toEqual([
      '(0x9FFE) = 0x8000 ← PC',
      'SP: 0xA000 → 0x9FFE',
      'PC: 0x8000 → 0x0038',
      'IFF1: 1 → 0',
      'IFF2: 1 → 0',
      'HALT: 1 → 0',
    ]);
    const im0 = lines({
      program: [0x00],
      state: { IFF1: true, IFF2: true, IM: 0, SP: 0xA000 },
      interrupts: { intRequested: true, busValue: 0xD7 },
    });
    expect(im0.title).toBe('割り込みの受け付け（INT、IM 0）');
    expect(im0.meaning).toBe(
      'INT を受け付ける（IM 0）: データバスの値 0xD7 を RST の命令として実行し、戻り先 0x8000 を積んで 0x0010 へ飛ぶ',
    );
    const nmi = lines({ program: [0x00], state: { IFF1: true, IFF2: true, SP: 0xA000, nmiPending: true } });
    expect(nmi.title).toBe('割り込みの受け付け（NMI）');
    expect(nmi.meaning).toBe(
      'NMI を受け付ける: 戻り先 0x8000 をスタックに積み、0x0066 へ飛ぶ（IFF1 を 0 にする。IFF2 はそのまま残し、RETN で IFF1 に戻す）',
    );
    expect(nmi.values).toEqual(['(0x9FFE) = 0x8000 ← PC', 'SP: 0xA000 → 0x9FFE', 'PC: 0x8000 → 0x0066', 'IFF1: 1 → 0']);
    expect(nmi.tStates).toBe('11 T');
    // NMI の処理中の NMI（IFF1 = 0、IFF2 = 1）: IFF2 は前の IFF1（0）にならず、1 のまま（S2b-12）。
    const nested = explain({ program: [0x00], state: { IFF1: false, IFF2: true, SP: 0xA000, nmiPending: true } });
    expect(nested.outputs.some((output) => output.place.kind === 'cpu-state' && output.place.name === 'IFF2')).toBe(false);
    expect(describeExplanation(nested, ja.explain).values).toContain('IFF1: 0 → 0');
    expect(describeExplanation(nested, en.explain).meaning).toBe(
      'Accept the NMI: push the return address 0x8000 and jump to 0x0066 (IFF1 to 0; IFF2 stays as it was, so RETN can restore IFF1)',
    );
  });

  it('HALT で止まっている 1 サイクル: R だけが進む', () => {
    const result = lines({ program: [0x00], state: { halted: true, R: 0x05 } });
    expect(result).toEqual({
      title: '0x8000  HALT で割り込み待ち',
      meaning: 'HALT で止まっている。割り込みか Reset を待つあいだ、R だけが進む',
      values: ['R: 0x05 → 0x06'],
      flags: [],
      tStates: '4 T',
    });
  });

  it('未実装の並び: CPU が見たバイトと、何も変えずに止まったこと（T ステートは書かない）', () => {
    const result = lines({ program: [0xED, 0x00] });
    expect(result).toEqual({
      title: '0x8000  未実装の命令 0xED 0x00',
      meaning: 'この CPU が実行できない並びなので、何も変えずに止まった',
      values: [],
      flags: [],
      tStates: undefined,
    });
  });

  it('割り当ての無い番地への書き込み', () => {
    const regions: MemoryRegion[] = [{ start: 0x8000, size: 0x8000, kind: 'ram' }];
    expect(lines({ program: [0x32, 0x00, 0x40], state: { A: 0x01 }, regions }).values).toEqual([
      '(0x4000) = 0x01 ← A（書けなかった: 割り当ての無い番地）',
    ]);
  });
});

describe('命令の名前ごとの意味（日本語）', () => {
  /** 68 の命令の名前から、代表の形を 1 つずつ。 */
  const forms: [number[], string][] = [
    [[0x41], 'B に C を入れる'],
    [[0xC5], 'BC をスタックに積む'],
    [[0xD1], 'スタックの一番上の値を DE に取り出す'],
    [[0xEB], 'DE と HL の値を入れ替える'],
    [[0xD9], "BC・DE・HL を、裏レジスタの BC'・DE'・HL' と入れ替える"],
    [[0x80], 'A に B を足し、結果を A に入れる'],
    [[0xED, 0x4A], 'HL に BC とキャリー C を足し、結果を HL に入れる'],
    [[0x91], 'A から C を引き、結果を A に入れる'],
    [[0xDE, 0x05], 'A から 0x05 とキャリー C を引き、結果を A に入れる'],
    [[0xE6, 0x0F], 'A と 0x0F のビットごとの AND をとり、結果を A に入れる'],
    [[0xAF], 'A と A のビットごとの XOR をとり、結果を A に入れる'],
    [[0xB6], 'A と (HL) のビットごとの OR をとり、結果を A に入れる'],
    [[0xFE, 0x41], 'A と 0x41 を比べる（引き算をしてフラグだけを決め、A は変えない）'],
    [[0xDD, 0x23], 'IX を 1 増やす'],
    [[0xFD, 0x35, 0x01], '(IY+0x01) を 1 減らす'],
    [[0x27], '足し算・引き算の後の A を、BCD（10 進の 2 桁）に直す'],
    [[0x2F], 'A のすべてのビットを反転する'],
    [[0xED, 0x44], 'A の符号を反転する（0 − A）'],
    [[0x37], 'キャリー C を 1 にする'],
    [[0x3F], 'キャリー C を反転する'],
    [[0x07], 'A を左へ 1 ビット回す（bit 7 は bit 0 とキャリー C へ）'],
    [[0x0F], 'A を右へ 1 ビット回す（bit 0 は bit 7 とキャリー C へ）'],
    [[0x17], 'A を、キャリー C も含めて左へ 1 ビット回す（C は bit 0 へ、bit 7 は C へ）'],
    [[0x1F], 'A を、キャリー C も含めて右へ 1 ビット回す（C は bit 7 へ、bit 0 は C へ）'],
    [[0xCB, 0x06], '(HL) を左へ 1 ビット回す（bit 7 は bit 0 とキャリー C へ）'],
    [[0xCB, 0x08], 'B を右へ 1 ビット回す（bit 0 は bit 7 とキャリー C へ）'],
    [[0xCB, 0x12], 'D を、キャリー C も含めて左へ 1 ビット回す（C は bit 0 へ、bit 7 は C へ）'],
    [[0xCB, 0x1B], 'E を、キャリー C も含めて右へ 1 ビット回す（C は bit 7 へ、bit 0 は C へ）'],
    [[0xCB, 0x24], 'H を左へ 1 ビットずらす（bit 0 は 0、bit 7 はキャリー C へ）'],
    [[0xCB, 0x2D], 'L を右へ 1 ビットずらす（符号の bit 7 はそのまま、bit 0 はキャリー C へ）'],
    [[0xCB, 0x37], 'A を左へ 1 ビットずらす（bit 0 は 1、bit 7 はキャリー C へ。非公開の命令）'],
    [[0xCB, 0x38], 'B を右へ 1 ビットずらす（bit 7 は 0、bit 0 はキャリー C へ）'],
    [[0xED, 0x6F], 'A の下の桁と (HL) の 2 桁を、左へ 1 桁（4 ビット）回す（A の上の桁はそのまま）'],
    [[0xED, 0x67], 'A の下の桁と (HL) の 2 桁を、右へ 1 桁（4 ビット）回す（A の上の桁はそのまま）'],
    [[0xCB, 0x5F], 'A の bit 3 が 0 か調べる（フラグだけを決める）'],
    [[0xCB, 0xFE], '(HL) の bit 7 を 1 にする'],
    [[0xCB, 0x80], 'B の bit 0 を 0 にする'],
    [[0xDD, 0xE9], 'IX の値の番地へ飛ぶ'],
    [[0x18, 0x0E], '0x8010 へ飛ぶ'],
    [[0x10, 0x00], 'B を 1 減らし、0 でなければ 0x8002 へ飛ぶ'],
    [[0xE4, 0x34, 0x12], 'PO（P/V = 0）なら 0x1234 のサブルーチンを呼ぶ（戻り先を積んで飛ぶ）'],
    [[0xF8], 'M（S = 1）ならサブルーチンから戻る（積んだ戻り先を PC に取り出す）'],
    [[0xED, 0x4D], '割り込みの処理から戻る（積んだ戻り先を PC に取り出す）'],
    [[0xED, 0x45], 'NMI の処理から戻る（積んだ戻り先を PC に取り出し、IFF2 を IFF1 に写す）'],
    [[0xCF], '決まった番地 0x08 を呼ぶ（戻り先を積んで飛ぶ）'],
    [[0xDB, 0x01], 'ポート 0x01 から読んだ値を A に入れる'],
    [[0xED, 0x41], 'B を、C が示すポートへ出力する'],
    [[0xED, 0xA0], '(HL) を (DE) へ写し、HL と DE を 1 増やし、BC を 1 減らす'],
    [[0xED, 0xA8], '(HL) を (DE) へ写し、HL と DE を 1 減らし、BC を 1 減らす'],
    [[0xED, 0xB0], '(HL) を (DE) へ写し、HL と DE を 1 増やし、BC を 1 減らす。BC が 0 になるまでくり返す'],
    [[0xED, 0xB8], '(HL) を (DE) へ写し、HL と DE を 1 減らし、BC を 1 減らす。BC が 0 になるまでくり返す'],
    [[0xED, 0xA1], 'A と (HL) を比べ、HL を 1 増やし、BC を 1 減らす'],
    [[0xED, 0xA9], 'A と (HL) を比べ、HL を 1 減らし、BC を 1 減らす'],
    [[0xED, 0xB1], 'A と (HL) を比べ、HL を 1 増やし、BC を 1 減らす。一致するか BC が 0 になるまでくり返す'],
    [[0xED, 0xB9], 'A と (HL) を比べ、HL を 1 減らし、BC を 1 減らす。一致するか BC が 0 になるまでくり返す'],
    [[0xED, 0xA2], 'C が示すポートから読んだ値を (HL) に入れ、HL を 1 増やし、B を 1 減らす'],
    [[0xED, 0xAA], 'C が示すポートから読んだ値を (HL) に入れ、HL を 1 減らし、B を 1 減らす'],
    [[0xED, 0xB2], 'C が示すポートから読んだ値を (HL) に入れ、HL を 1 増やし、B を 1 減らす。B が 0 になるまでくり返す'],
    [[0xED, 0xBA], 'C が示すポートから読んだ値を (HL) に入れ、HL を 1 減らし、B を 1 減らす。B が 0 になるまでくり返す'],
    [[0xED, 0xA3], '(HL) を、C が示すポートへ出力し、HL を 1 増やし、B を 1 減らす'],
    [[0xED, 0xAB], '(HL) を、C が示すポートへ出力し、HL を 1 減らし、B を 1 減らす'],
    [[0xED, 0xB3], '(HL) を、C が示すポートへ出力し、HL を 1 増やし、B を 1 減らす。B が 0 になるまでくり返す'],
    [[0xED, 0xBB], '(HL) を、C が示すポートへ出力し、HL を 1 減らし、B を 1 減らす。B が 0 になるまでくり返す'],
    [[0x00], '何もしない'],
    [[0x76], '止まって、割り込みか Reset を待つ'],
    [[0xF3], '割り込みを禁止する（IFF1・IFF2 を 0 に）'],
    [[0xFB], '割り込みを許可する（IFF1・IFF2 を 1 に。INT を受け付けるのは、次の命令の後から）'],
    [[0xED, 0x46], '割り込みのモードを IM 0 にする'],
  ];

  it.each(forms)('%j: %s', (program, meaning) => {
    expect(lines({ program, state: { SP: 0xA000 } }).meaning).toBe(meaning);
  });

  it('表は 68 の命令の名前をすべて含む', () => {
    const operations = new Set(forms.map(([program]) => explain({ program }).instruction?.operation));
    expect(operations.size).toBe(68);
  });
});

describe('英語', () => {
  it('ADD A,B・JP Z,nn・LDIR・IM 2 の割り込み', () => {
    const add = lines({ program: [0x80], state: { A: 0xFF, B: 0x01, F: 0x00 } }, en);
    expect(add.title).toBe('0x8000  ADD A,B');
    expect(add.meaning).toBe('Add B to A and put the result in A');
    expect(add.values).toEqual(['A(0xFF) + B(0x01) → A = 0x00']);
    expect(flagTexts(add)).toEqual([
      'Z (zero) = 1: the result is 0',
      'H (half carry) = 1: carry out of the low 4 bits',
      'C (carry) = 1: carry out of bit 7',
      'S (sign) = 0: bit 7 of the result is 0',
      'P/V (overflow) = 0: as a signed number, the result stays within -128 to 127',
      'N (subtract) = 0: this instruction always resets it to 0',
    ]);
    expect(add.tStates).toBe('4 T-states');

    const jump = lines({ program: [0xCA, 0x23, 0x01], state: { F: 0x40 } }, en);
    expect(jump.meaning).toBe('Jump to 0x0123 if Z (Z = 1)');
    expect(jump.values).toEqual(['Z = 1, so Z holds → to 0x0123']);
    expect(jump.tStates).toBe('10 T-states (taken)');

    const ldir = lines(
      { program: [0xED, 0xB0], state: { H: 0x90, L: 0x00, D: 0xA0, E: 0x00, B: 0x00, C: 0x02 } },
      en,
    );
    expect(ldir.values.at(-1)).toBe('BC = 0x0001, not 0, so it repeats (PC goes back to 0x8000)');
    expect(ldir.tStates).toBe('21 T-states (repeating)');

    const out = lines({ program: [0xD3, 0x10], state: { A: 0x05 } }, en);
    expect(out.meaning).toBe('Write A to port 0x10');
    expect(out.values).toEqual(['port 0x10 (LEDs) = 0x05 ← A']);

    const rom = lines({ program: [0x32, 0x00, 0x10], state: { A: 0x55 } }, en);
    expect(rom.values).toEqual(['(0x1000) = 0x55 ← A (not written: ROM cannot be changed)']);

    const interrupt = lines(
      {
        program: [0x00],
        state: { IFF1: true, IFF2: true, IM: 2, I: 0x90, SP: 0xA000 },
        memory: [[0x9010, [0x34, 0x12]]],
        interrupts: { intRequested: true, busValue: 0x10 },
      },
      en,
    );
    expect(interrupt.title).toBe('Interrupt accepted (INT, IM 2)');
    expect(interrupt.meaning).toBe(
      'Accept the INT in IM 2: push the return address 0x8000, then jump to 0x1234, read from the table at 0x9010 (I = 0x90, data bus 0x10)',
    );
  });

  it('T ステートは、1 のときだけ単数', () => {
    expect(en.explain.tStates('1')).toBe('1 T-state');
    expect(en.explain.tStates('4')).toBe('4 T-states');
    expect(en.explain.tStatesTaken('1')).toBe('1 T-state (taken)');
  });
});

describe('案内の文と用語', () => {
  it('案内の文（対象が無いとき・連続実行中）', () => {
    expect(ja.explain.guide).toBe('Step を押すと、実行した命令をここで説明します');
    expect(ja.explain.running).toBe('連続実行中。止めると、最後に実行した命令を説明します');
    expect(en.explain.guide).not.toMatch(JAPANESE);
    expect(en.explain.running).not.toMatch(JAPANESE);
  });

  it('日本語のフラグの用語はカタカナ（N は減算）。フラグのパネルのツールチップもサイン', () => {
    expect(ja.explain.flagTerms).toEqual({
      sign: 'サイン',
      zero: 'ゼロ',
      halfCarry: 'ハーフキャリー',
      parity: 'パリティ',
      overflow: 'オーバーフロー',
      parityOverflow: 'パリティ/オーバーフロー',
      subtract: '減算',
      carry: 'キャリー',
    });
    expect(ja.flags.S).toBe('サイン（Sign）: 結果の最上位ビットが 1');
    expect(ja.flags.N).toMatch(/^減算/);
  });
});

// ---- 表のすべての並び ----

const TRIALS = 16;

/** 2 桁か 4 桁の、大文字の 16 進でない `0x…`。 */
function badHex(text: string): string[] {
  return [...text.matchAll(/0x[0-9A-Za-z]*/g)]
    .map((match) => match[0])
    .filter((token) => !/^0x([0-9A-F]{2}|[0-9A-F]{4})$/.test(token));
}

/** 書き先の名前が、値の行に「名前 =」「名前:」「名前 ⇄」の形で出るか。 */
function mentionsOutput(values: string, name: string): boolean {
  const escaped = name.replace(/[()]/g, (bracket) => `\\${bracket}`);
  return new RegExp(`(^|[\\s,⇄])${escaped}( =|:| ⇄)`, 'm').test(values);
}

describe('表のすべての並び', () => {
  // でたらめな状態の全並びに、番地の境目と割り込みの決めた入力を足す（S2b-12）。
  const boundaries = boundarySteps();
  const explanations = [...sweepTable(TRIALS), ...boundaries].map((swept) => swept.explanation);

  it('日英とも、例外を出さずに行を作る。英語に日本語は残らず、数は 2 桁か 4 桁の大文字の 16 進', () => {
    const problems: string[] = [];
    for (const explanation of explanations) {
      const name = explanation.instruction?.text ?? explanation.kind;
      for (const messages of [en, ja]) {
        const result = describeExplanation(explanation, messages.explain);
        for (const text of allTexts(result)) {
          if (text === '' || text !== text.trim() || /undefined|NaN|\[object/.test(text)) {
            problems.push(`${name}: "${text}"`);
          }
          if (messages === en && JAPANESE.test(text)) {
            problems.push(`${name}: Japanese in "${text}"`);
          }
          for (const token of badHex(text)) {
            problems.push(`${name}: ${token} in "${text}"`);
          }
        }
        if (messages === ja && !JAPANESE.test(result.meaning)) {
          problems.push(`${name}: no Japanese in "${result.meaning}"`);
        }
      }
    }
    expect(problems.slice(0, 20)).toEqual([]);
    expect(explanations.length).toBe(850 * TRIALS + boundaries.length);
  });

  it('書き先は、どれも値の行に出る（分岐の文が示す PC を除く）。フラグの行は、命令が決めたフラグの数だけ', () => {
    const problems: string[] = [];
    for (const explanation of explanations) {
      const instruction = explanation.instruction;
      const branch = instruction?.branch;
      const branchLine =
        (branch?.kind === 'jump' && branch.condition !== undefined) ||
        branch?.kind === 'djnz' ||
        (branch?.kind === 'repeat' && branch.repeats);
      const result = describeExplanation(explanation, en.explain);
      const values = result.values.join('\n');
      for (const output of explanation.outputs) {
        const place = output.place;
        let name: string;
        switch (place.kind) {
          case 'register':
            if (place.name === 'PC' && branchLine) {
              continue;
            }
            name = place.name;
            break;
          case 'cpu-state':
            name = place.name === 'halted' ? 'HALT' : place.name;
            break;
          case 'memory':
            name = `(0x${place.address.toString(16).toUpperCase().padStart(4, '0')})`;
            break;
          case 'io':
            name = `port 0x${place.port.toString(16).toUpperCase().padStart(2, '0')}`;
            break;
          case 'immediate':
            problems.push(`${instruction?.text ?? ''}: immediate output`);
            continue;
        }
        if (!mentionsOutput(values, name) && !values.includes(`${name} (`)) {
          problems.push(`${instruction?.text ?? explanation.kind}: ${name} not in ${JSON.stringify(result.values)}`);
        }
      }
      const setFlags = explanation.flags.filter((flag) => flag.role === 'set');
      if (result.flags.length !== setFlags.length) {
        problems.push(`${instruction?.text ?? ''}: ${result.flags.length} flag lines for ${setFlags.length} flags`);
      }
      const changed = result.flags.map((flag) => flag.changed);
      if (changed.join() !== [...changed].sort((a, b) => Number(b) - Number(a)).join()) {
        problems.push(`${instruction?.text ?? ''}: changed flags are not first`);
      }
    }
    expect(problems.slice(0, 20)).toEqual([]);
  });

  it('条件の文（成り立つときのフラグ）と、判定の文（実行前のフラグ）・成立したかが食い違わない', () => {
    const problems: string[] = [];
    let checked = 0;
    for (const explanation of explanations) {
      const branch = explanation.instruction?.branch;
      if (branch?.kind !== 'jump' || branch.condition === undefined) {
        continue;
      }
      const result = describeExplanation(explanation, en.explain);
      const required = /\((S|Z|P\/V|C) = ([01])\)/.exec(result.meaning);
      const actual = /^(S|Z|P\/V|C) = ([01]), so /.exec(result.values[0] ?? '');
      if (required === null || actual === null || required[1] !== actual[1] || (required[2] === actual[2]) !== branch.taken) {
        problems.push(`${explanation.instruction?.text ?? ''}: ${result.meaning} / ${result.values[0] ?? ''}`);
      }
      checked++;
    }
    expect(problems.slice(0, 20)).toEqual([]);
    expect(checked).toBeGreaterThan(0);
  });

  it('ローテート・シフトの「押し出された bit n」は、元の値の bit n が C になったもの', () => {
    const problems: string[] = [];
    let checked = 0;
    for (const explanation of explanations) {
      const group = explanation.instruction?.group;
      if (group !== 'rotate-a' && group !== 'rotate-shift') {
        continue;
      }
      const carry = explanation.flags.find((flag) => flag.role === 'set' && flag.flag === 'C');
      const line = describeExplanation(explanation, en.explain).flags.find((flag) => flag.text.startsWith('C '));
      const bit = /bit ([07]) was shifted out/.exec(line?.text ?? '')?.[1];
      const input = explanation.inputs[0]?.value ?? 0;
      if (carry === undefined || bit === undefined || ((input >> Number(bit)) & 1) !== carry.value) {
        problems.push(`${explanation.instruction?.text ?? ''}: ${line?.text ?? ''} (input ${input})`);
      }
      checked++;
    }
    expect(problems.slice(0, 20)).toEqual([]);
    expect(checked).toBe(84 * TRIALS);
  });

  it('68 の命令の名前と、命令が決めるフラグの理由を、すべて文にした', () => {
    const operations = new Set<Operation>();
    const reasons = new Set<string>();
    for (const explanation of explanations) {
      if (explanation.instruction !== undefined) {
        operations.add(explanation.instruction.operation);
      }
      for (const flag of explanation.flags) {
        if (flag.role === 'set') {
          reasons.add(`${flag.reason}`);
        }
      }
    }
    expect(operations.size).toBe(68);
    const expected: FlagReason[] = [
      'sign', 'zero', 'half-carry', 'half-borrow', 'overflow', 'parity', 'carry', 'borrow', 'shifted-out',
      'fixed-set', 'fixed-reset', 'complemented', 'copied-carry', 'copied-iff2', 'counter-not-zero', 'counter-zero',
      'bit-zero', 'daa-adjust', 'unspecified', 'loaded', 'exchanged',
    ];
    expect([...reasons].sort()).toEqual([...expected].sort());
  });

  it('辞書の解説の文は、すべて使われる（抜けも使い残しも無い）', () => {
    const used = new Set<string>();
    const t = recording(en.explain, used);
    for (const explanation of explanations) {
      describeExplanation(explanation, t);
    }
    // 全並びでは通らない場合: 割り込み・停止中・未実装、割り当ての無い番地、ROM と RAM の境目をまたぐ書き込み、ポートの機器。
    const extra: Setup[] = [
      { program: [0x00], state: { IFF1: true, IM: 0, SP: 0xA000 }, interrupts: { intRequested: true, busValue: 0xFF } },
      { program: [0x00], state: { IFF1: true, IM: 1, SP: 0xA000 }, interrupts: { intRequested: true, busValue: 0xFF } },
      {
        program: [0x00],
        state: { IFF1: true, IM: 2, I: 0x90, SP: 0xA000 },
        interrupts: { intRequested: true, busValue: 0x10 },
      },
      { program: [0x00], state: { SP: 0xA000, nmiPending: true } },
      { program: [0x00], state: { halted: true } },
      { program: [0xED, 0x00] },
      { program: [0x32, 0x00, 0x40], regions: [{ start: 0x8000, size: 0x8000, kind: 'ram' }] },
      { program: [0x22, 0xFF, 0x3F] },
      ...[0x00, 0x01, 0x10, 0x11, 0x12, 0x20, 0x30].map((port) => ({ program: [0xD3, port] })),
      // CP/M モードの仮想ディスク（Stage 3b）: ドライブ・トラック・セクタ・コマンド・データへ書く、ステータスを読む。
      ...[0x30, 0x31, 0x32, 0x33, 0x34].map((port): Setup => ({ program: [0xD3, port], mode: 'cpm' })),
      { program: [0xDB, 0x33], mode: 'cpm' },
      // CP/M モードの BDOS の呼び出し（Stage 3c）: 21 個の機能と、無い番号。
      ...[...BDOS_FUNCTIONS.keys(), 40].map(
        (number): Setup => ({ program: [0xCD, 0x05, 0x00], state: { C: number, SP: 0xA000 }, mode: 'cpm' }),
      ),
      // lrexos モードの HostFS（Stage 4b）: 16 個のポートへ書く、状態を読む。番地の領域の 5 つへ書く。
      ...Array.from({ length: 16 }, (_, offset): Setup => ({ program: [0xD3, 0x40 + offset], mode: 'lrexos' })),
      { program: [0xDB, 0x40], mode: 'lrexos' },
      ...[0x0005, 0x0100, 0xA000, 0xF000, 0xFC00].map(
        (address): Setup => ({
          program: [0x32, address & 0xFF, address >> 8],
          regions: [{ start: 0x0000, size: 0x10000, kind: 'ram' }],
          mode: 'lrexos',
        }),
      ),
    ];
    for (const setup of extra) {
      describeExplanation(explain(setup), t, setup.mode);
    }
    // 帯の案内（対象が無い・連続実行中・説明を作れなかった）。
    const { step, cpu } = executed([0x00]);
    const kinds = [
      buildExplainBand({ running: false, speedId: '100', lastStep: undefined, cpu }, t),
      buildExplainBand({ running: true, speedId: '100', lastStep: step, cpu }, t),
      buildExplainBand({ running: false, speedId: '100', lastStep: { ...step, bytes: [0xED] }, cpu }, t),
    ].map((band) => band.kind);
    expect(kinds).toEqual(['guide', 'running', 'failed']);
    const unused = leafPaths(en.explain).filter((path) => !used.has(path));
    expect(unused).toEqual([]);
  });
});

describe('帯に出すもの（buildExplainBand）', () => {
  const { step, cpu } = executed([0x80], { A: 0x01, B: 0x02 });

  it('対象のステップが無ければ案内、あれば説明（`explanation` と行）', () => {
    expect(buildExplainBand({ running: false, speedId: '100', lastStep: undefined, cpu }, ja.explain)).toEqual({
      kind: 'guide',
      text: 'Step を押すと、実行した命令をここで説明します',
    });
    const band = buildExplainBand({ running: false, speedId: '100', lastStep: step, cpu }, ja.explain);
    expect(band.kind).toBe('explained');
    if (band.kind === 'explained') {
      expect(band.explanation.instruction?.text).toBe('ADD A,B');
      expect(band.lines.values).toEqual(['A(0x01) + B(0x02) → A = 0x03']);
    }
  });

  it('連続実行中は解説を作らない。ただし毎秒 10 命令以下の速度では作る（最初のステップの前は案内）', () => {
    const kind = (running: boolean, speedId: string): string =>
      buildExplainBand({ running, speedId, lastStep: step, cpu }, ja.explain).kind;
    expect(SPEED_OPTIONS.map((option) => [option.id, kind(true, option.id)])).toEqual([
      ['1', 'explained'],
      ['10', 'explained'],
      ['100', 'running'],
      ['1k', 'running'],
      ['10k', 'running'],
      ['4mhz', 'running'],
      ['max', 'running'],
    ]);
    expect(buildExplainBand({ running: true, speedId: '1', lastStep: undefined, cpu }, ja.explain).kind).toBe('running');
    expect(buildExplainBand({ running: true, speedId: 'max', lastStep: step, cpu }, ja.explain)).toEqual({
      kind: 'running',
      text: '連続実行中。止めると、最後に実行した命令を説明します',
    });
    // 止まっていれば、どの速度でも説明する。
    expect(SPEED_OPTIONS.map((option) => kind(false, option.id))).toEqual(SPEED_OPTIONS.map(() => 'explained'));
    expect(EXPLAIN_WHILE_RUNNING_MAX_RATE).toBe(10);
    expect(explainsWhileRunning('unknown')).toBe(false);
  });

  it('低速の Run の始め: 履歴の最新の位置の HALT では進まず、止まった位置の説明のまま。過去の位置では、止まっていても記録を再生して進み、そのステップの説明（S2b-12）', () => {
    const board = new Board();
    board.memory.load(0x0000, [0xFB, 0x76]); // EI・HALT（割り込みは来ない）
    board.cpu.setState({ PC: 0x0000 });
    board.history.clear();
    board.step();
    board.step();
    board.step(); // 停止中の 1 サイクル
    const band = (): ExplainBand =>
      buildExplainBand({ running: true, speedId: '1', lastStep: board.lastStep, cpu: board.cpu.getState() }, ja.explain);
    const kindOf = (): string | undefined => {
      const shown = band();
      return shown.kind === 'explained' ? (shown.explanation.instruction?.operation ?? shown.explanation.kind) : shown.kind;
    };
    expect(kindOf()).toBe('halted');
    expect(runBatch(board, { maxSteps: 1 }).steps).toBe(0);
    expect(kindOf()).toBe('halted');

    // HALT を実行した直後（過去の位置）へ戻る。割り込みは来ていないが、停止中の 1 サイクルの記録を再生する。
    expect(board.history.stepBack()).toBe(true);
    expect(board.history.isAtLatest).toBe(false);
    expect(kindOf()).toBe('halt');
    expect(runBatch(board, { maxSteps: 1 }).steps).toBe(1);
    expect(kindOf()).toBe('halted');
  });

  it('ステップと状態が組でなければ、例外を出さずに「説明できない」', () => {
    // 記録のバイトが 1 命令でない。
    expect(
      buildExplainBand({ running: false, speedId: '100', lastStep: { ...step, bytes: [0xDD] }, cpu }, ja.explain),
    ).toEqual({ kind: 'failed', text: 'このステップは説明できませんでした' });
    // 記録に無い書き込みを、意味の表が求める（LD (HL),A なのに書き込みの記録が無い）。
    const store = executed([0x77], { H: 0x90, L: 0x00, A: 0x01 });
    expect(
      buildExplainBand(
        { running: false, speedId: '100', lastStep: { ...store.step, memoryWrites: [] }, cpu: store.cpu },
        en.explain,
      ),
    ).toEqual({ kind: 'failed', text: 'This step could not be explained' });
  });
});

describe('BDOS の呼び出し（CP/M モードの CALL 0x0005。S3c-4）', () => {
  /** `C` に番号を入れて、0x0100 の `CALL 0x0005` を実行する。 */
  const bdos = (number: number, mode: BoardMode = 'cpm'): Setup => ({
    program: [0xCD, 0x05, 0x00],
    origin: 0x0100,
    state: { C: number, SP: 0xD000 },
    mode,
  });

  it('機能の名前と短い説明を、「実際の値」の初めの行に出す（日英）', () => {
    expect(lines(bdos(9)).values).toEqual([
      'BDOS 9: Print String（DE からの文字を、$ の前まで出す）',
      '(0xCFFE) = 0x0103 ← PC',
      'SP: 0xD000 → 0xCFFE',
      'PC: 0x0100 → 0x0005',
    ]);
    expect(lines(bdos(9), en).values[0]).toBe('BDOS 9: Print String (writes the characters from DE up to the $)');
    expect(lines(bdos(26)).values[0]).toBe('BDOS 26: Set DMA Address（DMA（ファイルの中身を読み書きする番地）を DE にする）');
    expect(lines(bdos(0), en).values[0]).toBe('BDOS 0: System Reset (ends the program and goes back to the prompt)');
  });

  it('見出し・意味・T ステートは、ふつうの CALL と同じ', () => {
    const result = lines(bdos(9));
    expect(result.title).toBe('0x0100  CALL 0x0005');
    expect(result.meaning).toBe('0x0005 のサブルーチンを呼ぶ（戻り先を積んで飛ぶ）');
    expect(result.tStates).toBe('17 T');
    expect(result.flags).toEqual([]);
  });

  it.each([3, 24, 40, 255])('Z80 Lens DOS に無い番号（%i）は、無いと書く（日英）', (number) => {
    expect(lines(bdos(number)).values[0]).toBe(`BDOS ${number}: Z80 Lens DOS には無い機能（何もせず、A = 0xFF を返す）`);
    expect(lines(bdos(number), en).values[0]).toBe(
      `BDOS ${number}: not a function of Z80 Lens DOS (it does nothing and returns A = 0xFF)`,
    );
  });

  it('条件付きの CALL でも、初めの行（判定の文の前）', () => {
    const taken = lines({ program: [0xCC, 0x05, 0x00], origin: 0x0100, state: { C: 2, F: 0x40, SP: 0xD000 }, mode: 'cpm' });
    expect(taken.values).toEqual([
      'BDOS 2: Console Output（E の文字を出す）',
      'Z = 1 なので Z が成立 → 0x0005 へ',
      '(0xCFFE) = 0x0103 ← PC',
      'SP: 0xD000 → 0xCFFE',
    ]);
    const notTaken = lines({ program: [0xC4, 0x05, 0x00], origin: 0x0100, state: { C: 2, F: 0x40, SP: 0xD000 }, mode: 'cpm' });
    expect(notTaken.values).toEqual(['Z = 1 なので NZ は不成立 → 次の 0x0103 へ']);
  });

  it('標準モードでは出さない（モードを渡さないときも）', () => {
    const plain = ['(0xCFFE) = 0x0103 ← PC', 'SP: 0xD000 → 0xCFFE', 'PC: 0x0100 → 0x0005'];
    expect(lines(bdos(9, 'standard')).values).toEqual(plain);
    expect(lines({ program: [0xCD, 0x05, 0x00], origin: 0x0100, state: { C: 9, SP: 0xD000 } }).values).toEqual(plain);
  });

  it('解説の帯（buildExplainBand）は、スナップショットのモードで見分ける', () => {
    const machine = createTestMachine({
      regions: STANDARD_MEMORY_MAP,
      program: [0xCD, 0x05, 0x00],
      origin: 0x0100,
      state: { C: 9, SP: 0xD000 },
    });
    const lastStep = machine.step();
    const source = { running: false, speedId: SPEED_OPTIONS[0]?.id ?? '', lastStep, cpu: machine.state() };
    const first = (band: ExplainBand): string | undefined => (band.kind === 'explained' ? band.lines.values[0] : band.kind);
    expect(first(buildExplainBand({ ...source, mode: 'cpm' }, ja.explain))).toBe(
      'BDOS 9: Print String（DE からの文字を、$ の前まで出す）',
    );
    expect(first(buildExplainBand({ ...source, mode: 'standard' }, ja.explain))).toBe('(0xCFFE) = 0x0103 ← PC');
    expect(first(buildExplainBand(source, ja.explain))).toBe('(0xCFFE) = 0x0103 ← PC');
  });

  it('短い説明は、21 個の機能のすべてにあり、ほかの番号には無い（日英）', () => {
    const numbers = [...BDOS_FUNCTIONS.keys()].map(String);
    expect(Object.keys(ja.explain.bdos.functions)).toEqual(numbers);
    expect(Object.keys(en.explain.bdos.functions)).toEqual(numbers);
    for (const [number, name] of BDOS_FUNCTIONS) {
      const japanese = lines(bdos(number)).values[0] ?? '';
      const english = lines(bdos(number), en).values[0] ?? '';
      const japaneseText = ja.explain.bdos.functions[number] ?? '';
      const englishText = en.explain.bdos.functions[number] ?? '';
      // 説明の文は、空でない（前後の空白も無い）。
      expect(japaneseText.trim().length, `ja ${number}`).toBeGreaterThan(0);
      expect(englishText.trim().length, `en ${number}`).toBeGreaterThan(0);
      expect(japaneseText.trim()).toBe(japaneseText);
      expect(englishText.trim()).toBe(englishText);
      // 行の全体: 番号・名前・かっこの中に説明。
      expect(japanese).toBe(`BDOS ${number}: ${name}（${japaneseText}）`);
      expect(english).toBe(`BDOS ${number}: ${name} (${englishText})`);
      expect(english).not.toMatch(JAPANESE);
      expect(japanese).toMatch(JAPANESE);
    }
  });

  it('説明の無い機能（辞書の抜け）は、説明できなかったことにする（画面を止めない）', () => {
    const machine = createTestMachine({
      regions: STANDARD_MEMORY_MAP,
      program: [0xCD, 0x05, 0x00],
      origin: 0x0100,
      state: { C: 9, SP: 0xD000 },
    });
    const lastStep = machine.step();
    const broken = { ...ja.explain, bdos: { ...ja.explain.bdos, functions: {} } };
    const band = buildExplainBand(
      { running: false, speedId: SPEED_OPTIONS[0]?.id ?? '', lastStep, cpu: machine.state(), mode: 'cpm' },
      broken,
    );
    expect(band).toEqual({ kind: 'failed', text: ja.explain.failed });
  });
});

/** `program` を 0x8000 から 1 命令実行した記録と、その直後の状態。 */
function executed(program: number[], state: Partial<CpuState> = {}): { step: StepResult; cpu: CpuState } {
  const machine = createTestMachine({ regions: STANDARD_MEMORY_MAP, program, origin: 0x8000, state });
  const step = machine.step();
  return { step, cpu: machine.state() };
}

/** 辞書の葉のパス（`meanings.load` など）。 */
function leafPaths(value: object, path = ''): string[] {
  return Object.entries(value).flatMap(([key, child]) => {
    const childPath = path === '' ? key : `${path}.${key}`;
    return typeof child === 'object' && child !== null ? leafPaths(child as object, childPath) : [childPath];
  });
}

/** 読んだ葉のパスを `used` に記録する辞書（読んだだけで、使ったとみなす）。 */
function recording<T extends object>(target: T, used: Set<string>, path = ''): T {
  return new Proxy(target, {
    get(object, key, receiver) {
      const value: unknown = Reflect.get(object, key, receiver);
      if (typeof key !== 'string') {
        return value;
      }
      const childPath = path === '' ? key : `${path}.${key}`;
      if (typeof value === 'object' && value !== null) {
        return recording(value, used, childPath);
      }
      used.add(childPath);
      return value;
    },
  });
}

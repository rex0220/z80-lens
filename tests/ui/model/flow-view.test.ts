// 命令の流れの図の組み立て（docs/architecture.md S2b-5 (b)、S2b-8 の model）。
//
// 代表の命令を決めた値で実行し、光らせる箱・枠、矢印（まとめ方・向き・色分け）、札の文を確かめる。加えて、
// 表のすべての並び（850）を、でたらめな状態で実行して、矢印がほかの箱をまたがない・札が図の中に収まり、
// 箱や枠やほかの札と重ならない・矢印が説明の矢印をすべて表す、を確かめる。

import { describe, expect, it } from 'vitest';
import { STANDARD_MEMORY_MAP } from '../../../src/core';
import type { CpuState, InterruptSource, MemoryRegion } from '../../../src/core';
import { explainStep } from '../../../src/explain';
import {
  ALTERNATE_FRAME,
  FLOW_BOXES,
  FLOW_BOX_IDS,
  FLOW_VIEW_BOX,
  MEMORY_RANGES,
  REGISTER_SLOTS,
  SLOT_IDS,
  boxOf,
  buildFlowView,
  slotsOf,
} from '../../../src/ui/model/flow-view';
import type { FlowArrow, FlowBoxId, FlowView, Point, Rect, SlotId } from '../../../src/ui/model/flow-view';
import { boundarySteps } from '../../helpers/explain-boundaries';
import { sweepTable } from '../../helpers/explain-sweep';
import { createTestMachine } from '../../helpers/machine';

interface Setup {
  program: number[];
  origin?: number;
  state?: Partial<CpuState>;
  memory?: [number, number[]][];
  inputs?: [number, number][];
  interrupts?: InterruptSource;
  regions?: readonly MemoryRegion[];
}

function view(setup: Setup): FlowView {
  const machine = createTestMachine({
    regions: setup.regions ?? STANDARD_MEMORY_MAP,
    program: setup.program,
    origin: setup.origin ?? 0x8000,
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
  const after = machine.state();
  return buildFlowView(explainStep(step, after), after);
}

/** 矢印の名前と札だけ（並びは説明の矢印の順）。 */
function arrows(result: FlowView): [string, string[]][] {
  return result.arrows.map((arrow) => [arrow.key, [...arrow.labels]]);
}

function arrow(result: FlowView, key: string): FlowArrow {
  const found = result.arrows.find((item) => item.key === key);
  if (found === undefined) {
    throw new Error(`No arrow ${key} in ${result.arrows.map((item) => item.key).join(', ')}`);
  }
  return found;
}

/** 光っている箱（`idle` でないもの）。 */
function litBoxes(result: FlowView): Partial<Record<FlowBoxId, string>> {
  return Object.fromEntries(Object.entries(result.boxes).filter(([, state]) => state !== 'idle'));
}

/** 光っている枠。 */
function litSlots(result: FlowView): Partial<Record<SlotId, string>> {
  return Object.fromEntries(Object.entries(result.slots).filter(([, state]) => state !== 'idle'));
}

function flagStates(result: FlowView): string {
  return result.flags.map((cell) => `${cell.label}${cell.value}${cell.state[0] ?? ''}`).join(' ');
}

describe('転送と演算', () => {
  it('LD A,B: 取り出しの矢印と、レジスタどうしの弧。読んだ枠と書いた枠を光らせる', () => {
    const result = view({ program: [0x78], state: { A: 0xFF, B: 0x12 } });
    expect(arrows(result)).toEqual([
      ['ram>control', ['(0x8000) 78']],
      ['registers:B>registers:A', ['B → A 0x12']],
    ]);
    expect(arrow(result, 'ram>control').tone).toBe('fetch');
    expect(arrow(result, 'registers:B>registers:A').tone).toBe('internal');
    expect(arrow(result, 'registers:B>registers:A').path).toMatch(/^M [\d.]+ 264 Q [\d.]+ 292 /);
    // 札は弧のいちばん下（264 + (292 - 264) / 2 = 278）より下に置き、弧を隠さない。長い弧でも同じ。
    expect(arrow(result, 'registers:B>registers:A').labelBox.y).toBeGreaterThanOrEqual(278);
    const long = view({ program: [0x7D], state: { L: 0x34 } });
    expect(arrow(long, 'registers:L>registers:A').labelBox.y).toBeGreaterThanOrEqual(278);
    expect(litBoxes(result)).toEqual({ control: 'used', registers: 'used', ram: 'used' });
    expect(litSlots(result)).toEqual({ A: 'written', B: 'used' });
    expect(result.instruction).toBe('LD A,B');
    expect(result.pc).toBe('0x8001');
  });

  it('LD (HL),A・LD A,n・LD SP,nn: メモリへの書き込み、即値（制御部から）。SP へ矢印があれば増減は書かない', () => {
    const store = view({ program: [0x77], state: { A: 0x05, H: 0x90, L: 0x00 } });
    expect(arrow(store, 'registers>ram').labels).toEqual(['A → (0x9000) 0x05']);
    expect(arrow(store, 'registers>ram').tone).toBe('write');
    expect(store.boxes.ram).toBe('written');
    // 番地を出した HL も、使ったものとして光らせる。
    expect(litSlots(store)).toEqual({ A: 'used', H: 'used', L: 'used' });

    const immediate = view({ program: [0x3E, 0x2A] });
    expect(arrows(immediate)).toEqual([
      ['ram>control', ['(0x8000) 3E 2A']],
      ['control>registers', ['A 0x2A']],
    ]);

    const sp = view({ program: [0x31, 0x00, 0x80] });
    expect(arrow(sp, 'control>sp').labels).toEqual(['0x8000']);
    expect(sp.boxes.sp).toBe('written');
    expect(sp.sp).toBe('0x8000');
    expect(sp.spDelta).toBeUndefined();
  });

  it('ADD A,B: 同じ 2 つの箱のあいだの矢印を 1 本にまとめ、逆向きの 2 本は離す。フラグの枠', () => {
    const result = view({ program: [0x80], state: { A: 0xFF, B: 0x01, F: 0x00 } });
    expect(arrows(result)).toEqual([
      ['ram>control', ['(0x8000) 80']],
      ['registers>alu', ['A 0xFF, B 0x01']],
      ['alu>registers', ['A 0x00']],
      ['alu>flags', ['F 0x51']],
    ]);
    // 逆向きの 2 本は、線の真ん中で離れる（重ならない）。
    expect(middleGap(arrow(result, 'registers>alu'), arrow(result, 'alu>registers'))).toBeGreaterThanOrEqual(20);
    expect(litSlots(result)).toEqual({ A: 'written', B: 'used' });
    // 中に枠を持つ箱は、書いても `used` まで。
    expect(result.boxes.registers).toBe('used');
    expect(result.boxes.flags).toBe('used');
    expect(flagStates(result)).toBe('S0w Z1w H1w P/V0w N0w C1w');
    // 短い線（ALU → フラグ）の札も、線のすぐそばに置き、線の両端は隠さない。
    expect(labelDistance(arrow(result, 'alu>flags'))).toBeLessThanOrEqual(8);
    expect(hidesEnds(arrow(result, 'alu>flags'))).toBe(false);
  });

  it('ADC A,(IX+d)・DAA: 演算に使ったフラグの矢印には、フラグの名前（多いときは行を分けない）', () => {
    const adc = view({ program: [0xDD, 0x8E, 0x05], state: { A: 0x10, F: 0x01, IX: 0x9000 }, memory: [[0x9005, [0x20]]] });
    expect(arrow(adc, 'flags>alu').labels).toEqual(['C 1']);
    expect(arrow(adc, 'ram>alu').labels).toEqual(['(0x9005) 0x20']);
    expect(arrow(adc, 'registers>alu').labels).toEqual(['A 0x10']);
    expect(adc.slots.IX).toBe('used');

    const daa = view({ program: [0x27], state: { A: 0x15, F: 0x13 } });
    expect(arrow(daa, 'flags>alu').labels).toEqual(['N 1, H 1, C 1']);
    expect(flagStates(daa)).toMatch(/H\dw .*N\du C\dw/);
  });

  it('札が長くなるとき（16 文字を越える）は、1 本の矢印ごとに 1 行', () => {
    const result = view({ program: [0xED, 0x6F], state: { A: 0x12, H: 0x90, L: 0x00 }, memory: [[0x9000, [0x34]]] });
    // RLD: A と (HL) から ALU へ（2 つの箱から）、ALU から A と (HL) へ。
    expect(arrow(result, 'alu>ram').labels).toEqual(['(0x9000) 0x42']);
    expect(arrow(result, 'alu>registers').labels).toEqual(['A 0x13']);
    const long = view({ program: [0xDD, 0x09], state: { IX: 0x1234, B: 0x11, C: 0x22 } });
    expect(arrow(long, 'registers>alu').labels).toEqual(['IX 0x1234', 'BC 0x1122']);
  });
});

describe('入れ替えとスタック', () => {
  it('EX DE,HL・EXX・EX AF,AF\': 両向きの 1 本。札は両側の名前と値', () => {
    const ex = view({ program: [0xEB], state: { D: 0x11, E: 0x11, H: 0x22, L: 0x22 } });
    expect(arrows(ex).slice(1)).toEqual([['registers:D+E<>registers:H+L', ['DE 0x1111 ⇄ HL 0x2222']]]);
    expect(arrow(ex, 'registers:D+E<>registers:H+L').both).toBe(true);
    expect(litSlots(ex)).toEqual({ D: 'written', E: 'written', H: 'written', L: 'written' });

    const exx = view({ program: [0xD9] });
    expect(exx.arrows.slice(1).map((item) => [item.key, item.both])).toEqual([
      ["registers:B+C<>registers:BC'", true],
      ["registers:D+E<>registers:DE'", true],
      ["registers:H+L<>registers:HL'", true],
    ]);
    // 弧の深さを変えるので、3 本の道筋はどれも違う。
    expect(new Set(exx.arrows.map((item) => item.path)).size).toBe(4);

    const af = view({ program: [0x08], state: { A: 0x12, F: 0x34, A_: 0x56, F_: 0x78 } });
    expect(arrows(af).slice(1)).toEqual([["registers:A+F<>registers:AF'", ["AF 0x1234 ⇄ AF' 0x5678"]]]);
    expect(flagStates(af).split(' ').every((cell) => cell.endsWith('w'))).toBe(true);
  });

  it('EX (SP),HL: メモリとの入れ替えは、書き込みの色の両向きの 1 本', () => {
    const result = view({
      program: [0xE3],
      state: { SP: 0x9000, H: 0x22, L: 0x33 },
      memory: [[0x9000, [0x11, 0x00]]],
    });
    expect(arrow(result, 'ram<>registers').labels).toEqual(['(0x9000) 0x0011 ⇄ HL 0x2233']);
    expect(arrow(result, 'ram<>registers').tone).toBe('write');
    expect(arrow(result, 'ram<>registers').both).toBe(true);
  });

  it('PUSH・POP: SP の箱に増減（矢印は無い）。POP AF はフラグの枠も書き先', () => {
    const push = view({ program: [0xC5], state: { SP: 0x9000, B: 0x01, C: 0x02 } });
    expect(arrow(push, 'registers>ram').labels).toEqual(['BC → (0x8FFE) 0x0102']);
    expect(push.spDelta).toBe('−2');
    expect(push.sp).toBe('0x8FFE');
    expect(push.boxes.sp).toBe('written');

    const pop = view({ program: [0xF1], state: { SP: 0x9000 }, memory: [[0x9000, [0xD7, 0x12]]] });
    expect(arrow(pop, 'ram>registers').labels).toEqual(['(0x9000) → AF 0x12D7']);
    expect(arrow(pop, 'ram>registers').tone).toBe('read');
    expect(pop.spDelta).toBe('+2');
    expect(litSlots(pop)).toEqual({ A: 'written', F: 'written' });
    expect(flagStates(pop)).toBe('S1w Z1w H1w P/V1w N1w C1w');
  });

  it('INC SP: ALU と SP のあいだの矢印があるので、増減は書かない', () => {
    const result = view({ program: [0x33], state: { SP: 0x9000 } });
    expect(arrows(result).slice(1)).toEqual([
      ['sp>alu', ['0x9000']],
      ['alu>sp', ['0x9001']],
    ]);
    expect(result.spDelta).toBeUndefined();
  });
});

describe('分岐', () => {
  it('JP Z の成立: 判定（フラグ → 制御部、点線の色分け）と、制御部 → PC', () => {
    const result = view({ program: [0xCA, 0x00, 0x90], state: { F: 0x40 } });
    expect(arrows(result)).toEqual([
      ['ram>control', ['(0x8000) CA 00 90']],
      ['flags>control', ['Z 1']],
      ['control>pc', ['0x9000']],
    ]);
    expect(arrow(result, 'flags>control').tone).toBe('condition');
    expect(arrow(result, 'control>pc').tone).toBe('jump');
    expect(result.boxes.pc).toBe('written');
    expect(flagStates(result)).toBe('S0i Z1u H0i P/V0i N0i C0i');
  });

  it('JR NZ の不成立: PC への矢印は無い', () => {
    const result = view({ program: [0x20, 0x05], state: { F: 0x40 } });
    expect(result.arrows.map((item) => item.key)).toEqual(['ram>control', 'flags>control']);
    expect(result.boxes.pc).toBe('idle');
  });

  it('DJNZ・JP (HL): B の判定、レジスタ → PC', () => {
    const djnz = view({ program: [0x10, 0xFE], state: { B: 0x02 } });
    expect(arrows(djnz).slice(1)).toEqual([
      ['registers>alu', ['B 0x02']],
      ['alu>registers', ['B 0x01']],
      ['registers>control', ['B 0x01']],
      ['control>pc', ['0x8000']],
    ]);
    expect(arrow(djnz, 'registers>control').tone).toBe('condition');
    const jump = view({ program: [0xE9], state: { H: 0x90, L: 0x00 } });
    expect(arrow(jump, 'registers>pc').labels).toEqual(['HL 0x9000']);
    expect(arrow(jump, 'registers>pc').tone).toBe('jump');
  });

  it('CALL・RET・RST: PC とスタックのあいだ。SP の増減', () => {
    const call = view({ program: [0xCD, 0x00, 0x90], state: { SP: 0x9100 } });
    expect(arrows(call).slice(1)).toEqual([
      ['pc>ram', ['(0x90FE) 0x8003']],
      ['control>pc', ['0x9000']],
    ]);
    expect(arrow(call, 'pc>ram').tone).toBe('write');
    expect(call.spDelta).toBe('−2');

    const ret = view({ program: [0xC9], state: { SP: 0x9000 }, memory: [[0x9000, [0x34, 0x12]]] });
    expect(arrows(ret).slice(1)).toEqual([['ram>pc', ['(0x9000) 0x1234']]]);
    expect(arrow(ret, 'ram>pc').tone).toBe('read');
    expect(ret.spDelta).toBe('+2');
    expect(ret.pc).toBe('0x1234');

    const rst = view({ program: [0xFF], state: { SP: 0x9000 } });
    expect(arrows(rst).slice(1)).toEqual([
      ['pc>ram', ['(0x8FFE) 0x8001']],
      ['control>pc', ['0x0038']],
    ]);
  });
});

describe('入出力とブロック', () => {
  it('OUT (n),A・IN r,(C): I/O の箱に、ポートと機器', () => {
    const out = view({ program: [0xD3, 0x10], state: { A: 0x03 } });
    expect(arrow(out, 'registers>io').labels).toEqual(['A → (0x10) 0x03']);
    expect(arrow(out, 'registers>io').tone).toBe('write');
    expect(out.port).toEqual({ port: '0x10', device: 'led' });
    expect(out.boxes.io).toBe('written');

    const input = view({ program: [0xED, 0x78], state: { B: 0x00, C: 0x00 }, inputs: [[0x00, 0x41]] });
    expect(arrow(input, 'io>registers').labels).toEqual(['(0x00) → A 0x41']);
    expect(arrow(input, 'io>registers').tone).toBe('read');
    expect(input.port).toEqual({ port: '0x00', device: 'uart-data' });
    expect(input.boxes.io).toBe('used');
  });

  it('ポート 0x01 は、書くと UART の制御、読むと UART のステータス（S2b-12）', () => {
    expect(view({ program: [0xD3, 0x01], state: { A: 0x04 } }).port).toEqual({ port: '0x01', device: 'uart-control' });
    expect(view({ program: [0xDB, 0x01] }).port).toEqual({ port: '0x01', device: 'uart-status' });
  });

  it('(C) のポートは、番号を出した C の枠も光らせる。即値のポートでは光らせない（S2b-12）', () => {
    const state = { A: 0x55, B: 0x02, C: 0x10, H: 0x90, L: 0x00 };
    expect(view({ program: [0xED, 0x79], state }).slots.C).toBe('used');
    expect(view({ program: [0xED, 0x40], state }).slots.C).toBe('used');
    expect(view({ program: [0xED, 0xA2], state }).slots.C).toBe('used');
    expect(view({ program: [0xED, 0xB3], state }).slots.C).toBe('used');
    // 書き先なら written のまま。
    expect(view({ program: [0xED, 0x48], state }).slots.C).toBe('written');
    expect(view({ program: [0xD3, 0x10], state }).slots.C).toBe('idle');
  });

  it('LDIR: メモリからメモリへは、箱の左の輪。カウンタの判定と、PC を戻す矢印', () => {
    const result = view({
      program: [0xED, 0xB0],
      state: { H: 0x90, L: 0x00, D: 0x91, E: 0x00, B: 0x00, C: 0x02 },
      memory: [[0x9000, [0xAB]]],
    });
    expect(arrows(result)).toEqual([
      ['ram>control', ['(0x8000) ED B0']],
      ['ram>ram', ['(0x9000) → (0x9100) 0xAB']],
      ['registers>control', ['BC 0x0001']],
      ['control>pc', ['0x8000']],
    ]);
    const loop = arrow(result, 'ram>ram');
    expect(loop.path).toMatch(/^M 600 [\d.]+ C /);
    expect(loop.tone).toBe('write');
    // 札は輪の左（箱の外）。
    expect(loop.labelBox.x + loop.labelBox.width).toBeLessThanOrEqual(FLOW_BOXES.ram.x);
    expect(litSlots(result)).toEqual({ B: 'written', C: 'written', D: 'written', E: 'written', H: 'written', L: 'written' });
  });

  it('OTIR: 外の箱どうし（メモリから I/O）は、箱の左へふくらませる', () => {
    const result = view({ program: [0xED, 0xB3], state: { H: 0x90, L: 0x00, B: 0x02, C: 0x10 }, memory: [[0x9000, [0x5A]]] });
    const side = arrow(result, 'ram>io');
    expect(side.labels).toEqual(['(0x9000) → (0x10) 0x5A']);
    expect(side.path).toMatch(/^M 600 [\d.]+ Q 552 /);
    expect(side.labelBox.x + side.labelBox.width).toBeLessThanOrEqual(FLOW_BOXES.io.x);
  });
});

describe('メモリの領域と、書けなかった書き込み', () => {
  it('ROM から取り出す。ROM への書き込みは、書けなかった印（✕）を付け、ROM の箱は書き先にしない', () => {
    const result = view({ program: [0x32, 0x10, 0x00], origin: 0x0100, state: { A: 0xFF } });
    expect(arrows(result)).toEqual([
      ['rom>control', ['(0x0100) 32 10 00']],
      ['registers>rom', ['A → (0x0010) 0xFF ✕']],
    ]);
    expect(arrow(result, 'registers>rom').blocked).toBe(true);
    expect(arrow(result, 'rom>control').blocked).toBe(false);
    expect(result.boxes.rom).toBe('used');
  });

  it('ROM と RAM の境目をまたぐ 16bit の書き込みは、バイトごとの 2 本。書けた RAM は書き先、書けなかった ROM は ✕（S2b-12）', () => {
    const state = { H: 0x12, L: 0x34 };
    const low = view({ program: [0x22, 0xFF, 0x3F], state });
    expect(arrows(low)).toEqual([
      ['ram>control', ['(0x8000) 22 FF 3F']],
      ['registers>rom', ['HL → (0x3FFF) 0x34 ✕']],
      ['registers>ram', ['HL → (0x4000) 0x12']],
    ]);
    expect(arrow(low, 'registers>rom').blocked).toBe(true);
    expect(arrow(low, 'registers>ram').blocked).toBe(false);
    expect([low.boxes.rom, low.boxes.ram]).toEqual(['used', 'written']);

    const high = view({ program: [0x22, 0xFF, 0xFF], state });
    expect(arrows(high).slice(1)).toEqual([
      ['registers>ram', ['HL → (0xFFFF) 0x34']],
      ['registers>rom', ['HL → (0x0000) 0x12 ✕']],
    ]);
    expect([high.boxes.rom, high.boxes.ram]).toEqual(['used', 'written']);

    // PUSH も（SP = 0x0001: 0xFFFF へ下位、0x0000 へ上位）。
    const push = view({ program: [0xC5], state: { SP: 0x0001, B: 0x12, C: 0x34 } });
    expect([push.boxes.rom, push.boxes.ram, push.spDelta]).toEqual(['used', 'written', '−2']);
  });

  it('IM 2 で、戻り先の積み込みと表の読み出しが同じ境目をまたぐ: 書けなかった ROM のバイトは元の値を読む（S2b-12）', () => {
    const interrupts = { intRequested: true, busValue: 0xFF };
    const state = { IFF1: true, IFF2: true, IM: 2 } as const;
    // SP = 0x4001・I = 0x3F: 戻り先 0x8000 の下位は ROM の 0x3FFF（書けない）、上位は RAM の 0x4000。表も 0x3FFF。
    const low = view({ program: [0x00], state: { ...state, I: 0x3F, SP: 0x4001 }, memory: [[0x3FFF, [0x78]]], interrupts });
    expect(arrows(low)).toEqual([
      ['interrupt>control', ['0xFF']],
      ['pc>rom', ['(0x3FFF) 0x00 ✕']],
      ['pc>ram', ['(0x4000) 0x80']],
      ['rom>pc', ['(0x3FFF) 0x78']],
      ['ram>pc', ['(0x4000) 0x80']],
    ]);
    expect([arrow(low, 'pc>rom').blocked, arrow(low, 'rom>pc').blocked, arrow(low, 'pc>ram').blocked]).toEqual([
      true,
      false,
      false,
    ]);
    expect([low.pc, low.spDelta, low.boxes.rom, low.boxes.ram]).toEqual(['0x8078', '−2', 'used', 'written']);

    // SP = 0x0001・I = 0xFF: 下位は RAM の 0xFFFF、上位は ROM の 0x0000（書けない）。表も 0xFFFF。
    const high = view({ program: [0x00], state: { ...state, I: 0xFF, SP: 0x0001 }, memory: [[0x0000, [0x56]]], interrupts });
    expect(arrows(high).slice(1)).toEqual([
      ['pc>ram', ['(0xFFFF) 0x00']],
      ['pc>rom', ['(0x0000) 0x80 ✕']],
      ['ram>pc', ['(0xFFFF) 0x00']],
      ['rom>pc', ['(0x0000) 0x56']],
    ]);
    expect([high.pc, high.boxes.rom, high.boxes.ram]).toEqual(['0x5600', 'used', 'written']);
  });

  it('EX (SP),HL が境目をまたぐ: バイトごとの両向きの 2 本。読んだ値を残し、ROM 側だけ ✕（S2b-12）', () => {
    for (const [SP, rom, ram] of [
      [0x3FFF, '(0x3FFF) 0x78 ⇄ HL 0x34 ✕', '(0x4000) 0x56 ⇄ HL 0x12'],
      [0xFFFF, '(0x0000) 0x56 ⇄ HL 0x12 ✕', '(0xFFFF) 0x78 ⇄ HL 0x34'],
    ] as const) {
      const result = view({
        program: [0xE3],
        state: { SP, H: 0x12, L: 0x34 },
        memory: [
          [SP, [0x78]],
          [(SP + 1) & 0xFFFF, [0x56]],
        ],
      });
      expect(result.arrows.map((item) => [item.key, [...item.labels], item.both, item.blocked])).toEqual([
        ['ram>control', ['(0x8000) E3'], false, false],
        ...(SP === 0x3FFF
          ? [
              ['registers<>rom', [rom], true, true],
              ['ram<>registers', [ram], true, false],
            ]
          : [
              ['ram<>registers', [ram], true, false],
              ['registers<>rom', [rom], true, true],
            ]),
      ]);
      expect([result.spDelta, result.boxes.rom, result.boxes.ram]).toEqual([undefined, 'used', 'written']);
    }
  });

  it('割り当ての無い番地は RAM の箱（今のボードでは起きない）', () => {
    const regions: MemoryRegion[] = [{ start: 0x8000, size: 0x8000, kind: 'ram' }];
    const result = view({ program: [0x32, 0x00, 0x40], state: { A: 0x01 }, regions });
    expect(arrow(result, 'registers>ram').labels).toEqual(['A → (0x4000) 0x01 ✕']);
    expect(boxOf({ kind: 'memory', address: 0x4000, area: 'unmapped' })).toBe('ram');
  });

  it('ROM・RAM の箱の範囲は、ボードのメモリの割り当てから', () => {
    expect(MEMORY_RANGES).toEqual({ rom: '0x0000–0x3FFF', ram: '0x4000–0xFFFF' });
  });
});

describe('命令以外のステップ', () => {
  it('IM 2 の割り込み: 発生元 → 制御部（データバスの値）、戻り先を積み、表から PC へ', () => {
    const result = view({
      program: [0x00],
      state: { IFF1: true, IFF2: true, IM: 2, I: 0x90, SP: 0xA000 },
      memory: [[0x9010, [0x34, 0x12]]],
      interrupts: { intRequested: true, busValue: 0x10 },
    });
    expect(arrows(result)).toEqual([
      ['interrupt>control', ['0x10']],
      ['pc>ram', ['(0x9FFE) 0x8000']],
      ['ram>pc', ['(0x9010) 0x1234']],
    ]);
    expect(arrow(result, 'interrupt>control').tone).toBe('read');
    expect(arrow(result, 'pc>ram').path).not.toBe(arrow(result, 'ram>pc').path);
    expect(result.interrupt).toBe('INT');
    expect(result.instruction).toBeUndefined();
    // IFF1・IFF2 を変えた（CPU の状態は制御部の箱）。
    expect(result.boxes.control).toBe('written');
    expect(result.spDelta).toBe('−2');
  });

  it('NMI: 割り込みの箱は NMI', () => {
    const result = view({ program: [0x00], state: { IFF1: true, SP: 0xA000, nmiPending: true } });
    expect(result.interrupt).toBe('NMI');
    expect(result.arrows.map((item) => item.key)).toContain('control>pc');
    // データバスの矢印が無くても、発生元として光らせる（S2b-12）。
    expect(result.boxes.interrupt).toBe('used');
  });

  it('IM 1: 割り込みの箱を光らせる。IM 2: 表の番地を作った I の枠も光らせる（S2b-12）', () => {
    const im1 = view({
      program: [0x00],
      state: { IFF1: true, IM: 1, SP: 0xA000 },
      interrupts: { intRequested: true, busValue: 0xFF },
    });
    expect([im1.interrupt, im1.boxes.interrupt]).toEqual(['INT', 'used']);
    expect(im1.arrows.map((item) => item.key)).not.toContain('interrupt>control');
    const im2 = view({
      program: [0x00],
      state: { IFF1: true, IM: 2, I: 0x90, SP: 0xA000 },
      interrupts: { intRequested: true, busValue: 0x10 },
    });
    expect(im2.slots.I).toBe('used');
    expect(view({ program: [0x00] }).boxes.interrupt).toBe('idle');
  });

  it('HALT で止まっている 1 サイクル: 矢印は無く、R の枠だけ', () => {
    const result = view({ program: [0x00], state: { halted: true, R: 0x05 } });
    expect(result.arrows).toEqual([]);
    expect(litSlots(result)).toEqual({ R: 'written' });
    expect(result.instruction).toBeUndefined();
  });

  it('未実装の並び: 何も光らない', () => {
    const result = view({ program: [0xED, 0x00] });
    expect(result.arrows).toEqual([]);
    expect(litBoxes(result)).toEqual({});
    expect(litSlots(result)).toEqual({});
  });

  it('同じレジスタへの転送（LD A,A）は、枠の下の小さな輪', () => {
    const result = view({ program: [0x7F], state: { A: 0x42 } });
    expect(arrow(result, 'registers:A>registers:A').path).toMatch(/^M [\d.]+ 264 C /);
    expect(arrow(result, 'registers:A>registers:A').labels).toEqual(['A → A 0x42']);
  });
});

describe('レジスタの枠', () => {
  it('組と、IX の半分は、その枠。SP と PC は自分の箱', () => {
    expect(slotsOf('BC')).toEqual(['B', 'C']);
    expect(slotsOf('IXH')).toEqual(['IX']);
    expect(slotsOf('IYL')).toEqual(['IY']);
    expect(slotsOf("HL'")).toEqual(["HL'"]);
    expect(slotsOf('SP')).toEqual([]);
    expect(boxOf({ kind: 'register', name: 'SP' })).toBe('sp');
    expect(boxOf({ kind: 'register', name: 'PC' })).toBe('pc');
    expect(boxOf({ kind: 'register', name: 'IXH' })).toBe('registers');
  });

  it('箱と枠は図の中に収まり、重ならない', () => {
    const boxes = FLOW_BOX_IDS.map((id) => FLOW_BOXES[id]);
    for (const rect of boxes) {
      expect(inside(FLOW_VIEW_BOX, rect)).toBe(true);
    }
    expect(pairsOverlapping(boxes)).toEqual([]);
    const slots = SLOT_IDS.map((id) => REGISTER_SLOTS[id]);
    expect(pairsOverlapping(slots)).toEqual([]);
    for (const rect of [...slots, ALTERNATE_FRAME]) {
      expect(inside(FLOW_BOXES.registers, rect)).toBe(true);
    }
  });

  it('同じ説明からは、同じ図（道筋は箱の組ごとに覚えた答え）', () => {
    const setup: Setup = { program: [0x80], state: { A: 0x01, B: 0x02 } };
    expect(view(setup)).toEqual(view(setup));
  });
});

// ---- 表のすべての並び ----

/** SVG の道筋（M・L・Q・C だけ）の上の点。 */
function samplePath(path: string): Point[] {
  const tokens = path.split(' ');
  const points: Point[] = [];
  let current: Point = { x: 0, y: 0 };
  const number = (index: number): number => Number(tokens[index]);
  for (let at = 0; at < tokens.length; ) {
    const command = tokens[at];
    if (command === 'M') {
      current = { x: number(at + 1), y: number(at + 2) };
      at += 3;
    } else if (command === 'L') {
      const end = { x: number(at + 1), y: number(at + 2) };
      points.push(...sample((t) => lerp(current, end, t)));
      current = end;
      at += 3;
    } else if (command === 'Q') {
      const control = { x: number(at + 1), y: number(at + 2) };
      const end = { x: number(at + 3), y: number(at + 4) };
      const start = current;
      points.push(...sample((t) => lerp(lerp(start, control, t), lerp(control, end, t), t)));
      current = end;
      at += 5;
    } else if (command === 'C') {
      const c1 = { x: number(at + 1), y: number(at + 2) };
      const c2 = { x: number(at + 3), y: number(at + 4) };
      const end = { x: number(at + 5), y: number(at + 6) };
      const start = current;
      points.push(
        ...sample((t) => {
          const a = lerp(start, c1, t);
          const b = lerp(c1, c2, t);
          const c = lerp(c2, end, t);
          return lerp(lerp(a, b, t), lerp(b, c, t), t);
        }),
      );
      current = end;
      at += 7;
    } else {
      throw new Error(`Unexpected path command ${String(command)} in "${path}"`);
    }
  }
  return points;
}

/** 2 本の矢印の、線の真ん中どうしの近さ。 */
function middleGap(a: FlowArrow, b: FlowArrow): number {
  const middle = (item: FlowArrow): Point => {
    const points = samplePath(item.path);
    return points[Math.floor(points.length / 2)] ?? { x: NaN, y: NaN };
  };
  const [p, q] = [middle(a), middle(b)];
  return Math.hypot(p.x - q.x, p.y - q.y);
}

/** 札から、自分の矢印の線までの近さ。 */
function labelDistance(item: FlowArrow): number {
  const box = item.labelBox;
  return Math.min(
    ...[...pathEnds(item.path), ...samplePath(item.path)].map((point) =>
      Math.hypot(
        Math.max(box.x - point.x, 0, point.x - (box.x + box.width)),
        Math.max(box.y - point.y, 0, point.y - (box.y + box.height)),
      ),
    ),
  );
}

/** 札が、自分の矢印の両端のあたり（端から 8 まで。矢じりと、線の出どころ）を隠すか。 */
function hidesEnds(item: FlowArrow): boolean {
  const ends = pathEnds(item.path);
  return [...ends, ...samplePath(item.path)]
    .filter((point) => ends.some((end) => Math.hypot(point.x - end.x, point.y - end.y) <= 8))
    .some((point) => strictlyInside(item.labelBox, point));
}

/** 線の始まりと終わりの点。 */
function pathEnds(path: string): [Point, Point] {
  const tokens = path.split(' ').map(Number);
  return [
    { x: tokens[1] ?? NaN, y: tokens[2] ?? NaN },
    { x: tokens.at(-2) ?? NaN, y: tokens.at(-1) ?? NaN },
  ];
}

function sample(at: (t: number) => Point): Point[] {
  return Array.from({ length: 39 }, (_, index) => at((index + 1) / 40));
}

function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function strictlyInside(rect: Rect, point: Point): boolean {
  return point.x > rect.x && point.x < rect.x + rect.width && point.y > rect.y && point.y < rect.y + rect.height;
}

function inside(outer: Rect, rect: Rect): boolean {
  return (
    rect.x >= outer.x &&
    rect.y >= outer.y &&
    rect.x + rect.width <= outer.x + outer.width &&
    rect.y + rect.height <= outer.y + outer.height
  );
}

function overlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function pairsOverlapping(rects: readonly Rect[]): [number, number][] {
  const pairs: [number, number][] = [];
  rects.forEach((a, i) =>
    rects.slice(i + 1).forEach((b, j) => {
      if (overlap(a, b)) {
        pairs.push([i, i + 1 + j]);
      }
    }),
  );
  return pairs;
}

/** 矢印の名前に出る、両端の箱。 */
function arrowBoxes(key: string): FlowBoxId[] {
  return key.split(/<>|>/).map((end) => end.split(':')[0] as FlowBoxId);
}

/** 札が重なってはいけないもの: レジスタの箱のほかの箱、レジスタの枠、裏レジスタの枠、レジスタの箱の名前の行。 */
const LABEL_OBSTACLES: readonly Rect[] = [
  ...FLOW_BOX_IDS.filter((id) => id !== 'registers').map((id) => FLOW_BOXES[id]),
  ...SLOT_IDS.map((id) => REGISTER_SLOTS[id]),
  ALTERNATE_FRAME,
  { ...FLOW_BOXES.registers, height: (REGISTER_SLOTS.A.y - FLOW_BOXES.registers.y) },
];

/** 札と自分の矢印とのあいだの上限（狭いところで、ほかの箱を避けて離れる場合を含む）。 */
const LABEL_REACH_LIMIT = 40;

/** レジスタの箱の、枠より下。 */
const REGISTER_LANE: Rect = {
  x: FLOW_BOXES.registers.x,
  y: REGISTER_SLOTS.A.y + REGISTER_SLOTS.A.height,
  width: FLOW_BOXES.registers.width,
  height: FLOW_BOXES.registers.y + FLOW_BOXES.registers.height - (REGISTER_SLOTS.A.y + REGISTER_SLOTS.A.height),
};

describe('表のすべての並び', () => {
  // でたらめな状態の全並びに、番地の境目と割り込みの決めた入力を足す（でたらめな状態では、16bit の値が ROM と
  // RAM の境目をまたぐことも、割り込みも、まず起きない。S2b-12）。
  const boundaries = boundarySteps();
  const views = [
    ...sweepTable(16).map(({ explanation, after }) => ({
      name: explanation.instruction?.text ?? explanation.kind,
      explanation,
      result: buildFlowView(explanation, after),
    })),
    ...boundaries.map(({ name, explanation, after }) => ({ name, explanation, result: buildFlowView(explanation, after) })),
  ];

  it('決めた入力は、境目をまたぐ 16bit の読み書きと、4 種類の割り込みの受け付けを通る（S2b-12）', () => {
    const crossing = boundaries.filter((item) => item.crossing);
    const kinds = new Set(
      boundaries.flatMap(({ explanation }) =>
        explanation.interrupt === undefined ? [] : [`${explanation.interrupt.interrupt}${explanation.interrupt.mode ?? ''}`],
      ),
    );
    expect(crossing.length).toBeGreaterThan(100);
    expect([...kinds].sort()).toEqual(['INT0', 'INT1', 'INT2', 'NMI']);
    // またぐものは、ROM と RAM の両方の箱へ、バイトごとの矢印がある。
    for (const { name, explanation, after } of crossing) {
      const keys = buildFlowView(explanation, after).arrows.map((item) => arrowBoxes(item.key));
      expect(keys.some((ends) => ends.includes('rom')) && keys.some((ends) => ends.includes('ram')), name).toBe(true);
    }
  });

  it('矢印は、両端のほかの箱をまたがず、図の中に収まる。逆向きの 2 本は重ならない', () => {
    const problems = new Set<string>();
    for (const { result } of views) {
      for (const item of result.arrows) {
        const ends = arrowBoxes(item.key);
        const points = samplePath(item.path);
        for (const id of FLOW_BOX_IDS.filter((box) => !ends.includes(box))) {
          if (points.some((point) => strictlyInside(FLOW_BOXES[id], point))) {
            problems.add(`${item.key} crosses ${id}`);
          }
        }
        if (points.some((point) => !strictlyInside(FLOW_VIEW_BOX, point))) {
          problems.add(`${item.key} leaves the view`);
        }
        const [from, to] = item.key.split('>');
        const back = result.arrows.find((other) => other !== item && other.key === `${to}>${from}`);
        if (back !== undefined && !item.key.startsWith('registers:') && middleGap(item, back) < 20) {
          problems.add(`${item.key} lies on ${back.key}`);
        }
      }
    }
    expect([...problems]).toEqual([]);
  });

  it('札は図の中に収まり、箱・枠・ほかの札と重ならず、自分の矢印の両端を隠さない', () => {
    const problems = new Set<string>();
    for (const { name, result } of views) {
      result.arrows.forEach((item, index) => {
        if (!inside(FLOW_VIEW_BOX, item.labelBox)) {
          problems.add(`${name}: label of ${item.key} leaves the view`);
        }
        if (LABEL_OBSTACLES.some((rect) => overlap(rect, item.labelBox))) {
          problems.add(`${name}: label of ${item.key} is on a box`);
        }
        // レジスタどうしの弧の札は、レジスタの箱の中（枠より下）。
        if (item.key.startsWith('registers:') && !inside(REGISTER_LANE, item.labelBox)) {
          problems.add(`${name}: label of ${item.key} leaves the registers`);
        }
        // 短い矢印でも、どこからどこへの矢印か読めるように。札は、自分の矢印のそばに。
        if (hidesEnds(item)) {
          problems.add(`${name}: label of ${item.key} hides an end of its arrow`);
        }
        if (labelDistance(item) > LABEL_REACH_LIMIT) {
          problems.add(`${name}: label of ${item.key} is far from its arrow`);
        }
        for (const other of result.arrows.slice(0, index)) {
          if (overlap(other.labelBox, item.labelBox)) {
            problems.add(`${name}: labels of ${other.key} and ${item.key} overlap`);
          }
        }
      });
    }
    expect([...problems]).toEqual([]);
  });

  it('札の文: 数は 2 桁か 4 桁の大文字の 16 進。フラグから出る矢印は、フラグの名前', () => {
    const problems = new Set<string>();
    for (const { name, result } of views) {
      for (const item of result.arrows) {
        for (const label of item.labels) {
          if (label === '' || /undefined|NaN/.test(label)) {
            problems.add(`${name}: "${label}"`);
          }
          const tokens = item.tone === 'fetch' ? label.replace(/^\(0x[0-9A-F]{4}\) /, '').split(' ') : [];
          if (item.tone === 'fetch' && tokens.some((token) => !/^[0-9A-F]{2}$/.test(token))) {
            problems.add(`${name}: fetch "${label}"`);
          }
          for (const match of label.matchAll(/0x[0-9A-Za-z]*/g)) {
            if (!/^0x([0-9A-F]{2}|[0-9A-F]{4})$/.test(match[0])) {
              problems.add(`${name}: ${match[0]} in "${label}"`);
            }
          }
        }
        if (item.key.startsWith('flags>') && !item.labels.join(', ').split(', ').every((part) => /^(S|Z|H|P\/V|N|C) [01]$/.test(part))) {
          problems.add(`${name}: flag label "${item.labels.join('|')}"`);
        }
      }
    }
    expect([...problems]).toEqual([]);
  });

  it('説明の矢印は、どれもいずれかの矢印に入る。書き先の枠と箱は書き先として光る', () => {
    const problems = new Set<string>();
    for (const { name, explanation, result } of views) {
      const keys = result.arrows.map((item) => arrowBoxes(item.key).join('>'));
      for (const flow of explanation.flows) {
        const from = boxOf(flow.from);
        const to = boxOf(flow.to);
        if (!keys.includes(`${from}>${to}`) && !(flow.role === 'exchange' && keys.includes(`${to}>${from}`))) {
          problems.add(`${name}: no arrow for ${from}>${to}`);
        }
      }
      for (const write of explanation.outputs) {
        if (write.place.kind === 'register') {
          const ids = slotsOf(write.place.name);
          const box = boxOf({ kind: 'register', name: write.place.name });
          const lit = ids.length === 0 ? result.boxes[box] === 'written' : ids.every((id) => result.slots[id] === 'written');
          if (!lit) {
            problems.add(`${name}: ${write.place.name} is not lit as written`);
          }
        }
      }
      // メモリの箱は、書けたバイトが 1 つでもあれば書き先、書けなかったバイトだけなら used（16bit の値が ROM と
      // RAM の境目をまたぐと、片方だけが書ける。S2b-12）。
      const memoryBoxes = new Map<FlowBoxId, 'written' | 'used'>();
      for (const write of explanation.outputs) {
        if (write.place.kind !== 'memory') {
          continue;
        }
        const bytes = write.bytes ?? [];
        if (bytes.length !== write.width / 8) {
          problems.add(`${name}: ${bytes.length} bytes for a ${write.width}-bit write`);
        }
        for (const byte of bytes) {
          const box = boxOf({ kind: 'memory', address: byte.address, area: byte.area });
          memoryBoxes.set(box, byte.status === 'written' || memoryBoxes.get(box) === 'written' ? 'written' : 'used');
        }
      }
      for (const [box, expected] of memoryBoxes) {
        if (result.boxes[box] !== expected) {
          problems.add(`${name}: memory ${box} is ${result.boxes[box]}, not ${expected}`);
        }
      }
      // ポートの番号を出した C の枠も光る（S2b-12）。
      const portC = [...explanation.inputs, ...explanation.outputs].some(
        (item) => item.place.kind === 'io' && item.place.source === 'C',
      );
      if (portC && result.slots.C === 'idle') {
        problems.add(`${name}: C is idle`);
      }
      const spWritten = explanation.outputs.some((write) => write.place.kind === 'register' && write.place.name === 'SP');
      const intoSp = result.arrows.some((item) => arrowBoxes(item.key)[1] === 'sp');
      if ((result.spDelta !== undefined) !== (spWritten && !intoSp)) {
        problems.add(`${name}: SP delta ${String(result.spDelta)}`);
      }
      if (result.arrows.length > explanation.flows.length) {
        problems.add(`${name}: more arrows than flows`);
      }
    }
    expect([...problems]).toEqual([]);
  });
});

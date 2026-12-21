// 命令の流れの図の組み立て（docs/architecture.md S2b-5 (b)）。React にも DOM にも依存しない。
//
// 箱の固定の配置（座標）と、説明（`StepExplanation`）の矢印・読み書きから、光らせる箱、矢印の道筋、
// 矢印の札を作る。札は数と名前だけで、言語によらない（箱の名前と機器の名前は、画面が辞書から出す）。

import { memoryMapOf } from '../../core';
import type { BoardMode, CpuState, InterruptKind } from '../../core';
import type {
  DataFlow,
  FlagName,
  FlowNode,
  PortDevice,
  RegisterName,
  StepExplanation,
} from '../../explain';
import { hex16, hex8 } from './format';

// ---- 配置 ----

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** 図の座標の広さ（SVG の `viewBox`）。画面の幅に合わせて縮める。 */
export const FLOW_VIEW_BOX: Rect = { x: 0, y: 0, width: 800, height: 336 };

/** CPU の枠（中の箱を囲む）。 */
export const CPU_FRAME: Rect = { x: 8, y: 8, width: 560, height: 320 };

/** 図の箱。CPU の中に 6 つ、外に 4 つ。 */
export type FlowBoxId = 'sp' | 'pc' | 'control' | 'flags' | 'alu' | 'registers' | 'interrupt' | 'rom' | 'ram' | 'io';

export const FLOW_BOX_IDS: readonly FlowBoxId[] = [
  'sp',
  'pc',
  'control',
  'flags',
  'alu',
  'registers',
  'interrupt',
  'rom',
  'ram',
  'io',
];

/**
 * 箱の場所。よく通る矢印（取り出し: メモリ → 制御部、レジスタ ⇄ ALU・メモリ、ALU → フラグ、制御部 → PC）が、
 * ほかの箱をまたがずに引けるように置く。CPU の中の右側（ALU と外の箱のあいだ）は、矢印の通り道として空けておく。
 */
export const FLOW_BOXES: Readonly<Record<FlowBoxId, Rect>> = {
  sp: { x: 24, y: 36, width: 120, height: 48 },
  pc: { x: 176, y: 36, width: 136, height: 48 },
  control: { x: 380, y: 36, width: 172, height: 48 },
  flags: { x: 24, y: 128, width: 168, height: 60 },
  alu: { x: 256, y: 132, width: 96, height: 52 },
  registers: { x: 24, y: 220, width: 528, height: 100 },
  interrupt: { x: 600, y: 8, width: 160, height: 30 },
  rom: { x: 600, y: 52, width: 160, height: 60 },
  ram: { x: 600, y: 126, width: 160, height: 80 },
  io: { x: 600, y: 220, width: 160, height: 100 },
};

/** レジスタの箱の中の枠。16bit の組（`BC` など）は 2 つの枠、`IXH`・`IXL` は `IX` の枠。 */
export type SlotId = 'A' | 'F' | 'B' | 'C' | 'D' | 'E' | 'H' | 'L' | 'IX' | 'IY' | 'I' | 'R' | "AF'" | "BC'" | "DE'" | "HL'";

export const SLOT_IDS: readonly SlotId[] = [
  'A',
  'F',
  'B',
  'C',
  'D',
  'E',
  'H',
  'L',
  'IX',
  'IY',
  'I',
  'R',
  "AF'",
  "BC'",
  "DE'",
  "HL'",
];

const SLOT_TOP = 242;
const SLOT_HEIGHT = 22;
/** 枠の下の端。レジスタどうしの矢印は、ここから下へ弧を描く。 */
const SLOT_BOTTOM = SLOT_TOP + SLOT_HEIGHT;

function slot(x: number, width: number): Rect {
  return { x, y: SLOT_TOP, width, height: SLOT_HEIGHT };
}

export const REGISTER_SLOTS: Readonly<Record<SlotId, Rect>> = {
  A: slot(34, 26),
  F: slot(62, 26),
  B: slot(96, 26),
  C: slot(124, 26),
  D: slot(158, 26),
  E: slot(186, 26),
  H: slot(220, 26),
  L: slot(248, 26),
  IX: slot(284, 30),
  IY: slot(318, 30),
  I: slot(358, 26),
  R: slot(386, 26),
  "AF'": slot(428, 28),
  "BC'": slot(458, 28),
  "DE'": slot(488, 28),
  "HL'": slot(518, 28),
};

/** 裏レジスタの 4 つの枠を囲む枠。 */
export const ALTERNATE_FRAME: Rect = { x: 424, y: SLOT_TOP - 4, width: 126, height: SLOT_HEIGHT + 8 };

/** フラグの箱の中の、6 つのフラグの枠（S Z H P/V N C の順）。 */
export const FLAG_CELLS: readonly { readonly flag: FlagName; readonly label: string; readonly rect: Rect }[] = (
  ['S', 'Z', 'H', 'PV', 'N', 'C'] as const
).map((flag, index) => ({
  flag,
  label: flag === 'PV' ? 'P/V' : flag,
  rect: { x: 30 + index * 26, y: 148, width: 24, height: 34 },
}));

/** ROM・RAM の箱に書く番地の範囲。その種類の領域が無ければ、空の文字（CP/M モードの ROM）。 */
export type MemoryRanges = Readonly<Record<'rom' | 'ram', string>>;

/** ボードのモードごとの、ROM・RAM の箱に書く番地の範囲（ボードのメモリの割り当てから）。 */
const MEMORY_RANGES_BY_MODE: Readonly<Record<BoardMode, MemoryRanges>> = {
  standard: { rom: memoryRange('standard', 'rom'), ram: memoryRange('standard', 'ram') },
  cpm: { rom: memoryRange('cpm', 'rom'), ram: memoryRange('cpm', 'ram') },
  // lrexos モードは、全 64 KB が RAM なので、ROM の箱は空の文字、RAM の箱は 0x0000–0xFFFF（ボードの
  // メモリの割り当てから作る。番地の領域の名前は、解説の文とメモリのパネルが出す。docs/architecture.md S4b-7）。
  lrexos: { rom: memoryRange('lrexos', 'rom'), ram: memoryRange('lrexos', 'ram') },
};

/** 標準モードの、ROM・RAM の箱に書く番地の範囲。 */
export const MEMORY_RANGES: MemoryRanges = MEMORY_RANGES_BY_MODE.standard;

/** `mode` のボードの、ROM・RAM の箱に書く番地の範囲。 */
export function memoryRangesOf(mode: BoardMode): MemoryRanges {
  return MEMORY_RANGES_BY_MODE[mode];
}

function memoryRange(mode: BoardMode, kind: 'rom' | 'ram'): string {
  const regions = memoryMapOf(mode).filter((region) => region.kind === kind);
  const first = regions[0];
  const last = regions[regions.length - 1];
  if (first === undefined || last === undefined) {
    return '';
  }
  return `0x${hex16(first.start)}–0x${hex16(last.start + last.size - 1)}`;
}

// ---- 返す形 ----

/** 箱・枠の光らせ方。`used`: 読んだ・矢印が通る。`written`: 書き先（命令が書いた。値が同じでも）。 */
export type FlowState = 'idle' | 'used' | 'written';

/** 矢印の色分け。 */
export type ArrowTone =
  /** メモリ・I/O・割り込みの発生元から読んだ。 */
  | 'read'
  /** メモリ・I/O へ書いた。 */
  | 'write'
  /** CPU の中の受け渡し。 */
  | 'internal'
  /** `PC` を書き換えた。 */
  | 'jump'
  /** 命令の取り出し。 */
  | 'fetch'
  /** 条件の判定。 */
  | 'condition';

export interface FlowArrow {
  /** 同じ図の中で、ほかの矢印と重ならない名前（React の key）。 */
  readonly key: string;
  /** SVG の `path` の `d`。 */
  readonly path: string;
  readonly tone: ArrowTone;
  /** 両向き（入れ替え）。 */
  readonly both: boolean;
  /** 書けなかった書き込み（ROM への書き込み）。 */
  readonly blocked: boolean;
  /** 札の行（値と番地）。 */
  readonly labels: readonly string[];
  /** 札の場所（背景の四角）。 */
  readonly labelBox: Rect;
}

export interface FlagCellView {
  readonly flag: FlagName;
  readonly label: string;
  readonly value: 0 | 1;
  readonly state: FlowState;
}

export interface FlowView {
  readonly boxes: Readonly<Record<FlowBoxId, FlowState>>;
  readonly slots: Readonly<Record<SlotId, FlowState>>;
  readonly flags: readonly FlagCellView[];
  /** `PC`・`SP` の箱の値（実行後）。 */
  readonly pc: string;
  readonly sp: string;
  /** 矢印なしで `SP` が動いたとき（スタックへ積む・戻す）の増減（`−2`・`+2`）。 */
  readonly spDelta: string | undefined;
  /** 制御部の箱に書く、実行した命令（逆アセンブルの文）。命令でないステップでは undefined。 */
  readonly instruction: string | undefined;
  /** 読み書きしたポートと機器。 */
  readonly port: { readonly port: string; readonly device: PortDevice } | undefined;
  /** 受け付けた割り込み。 */
  readonly interrupt: InterruptKind | undefined;
  readonly arrows: readonly FlowArrow[];
}

// ---- 組み立て ----

/** 矢印の端: 箱と、レジスタの箱ならそのレジスタ。 */
interface End {
  readonly box: FlowBoxId;
  readonly register: RegisterName | undefined;
}

interface Edge {
  readonly flow: DataFlow;
  readonly from: End;
  readonly to: End;
  readonly text: string;
  /** 書けなかった書き込み（ROM への書き込み）の矢印か。 */
  readonly blocked: boolean;
}

/**
 * 図を組み立てる。
 *
 * @param explanation 今の状態へ着いたステップの説明。
 * @param after そのステップの直後の状態（スナップショットの `cpu`）。
 */
export function buildFlowView(explanation: StepExplanation, after: Readonly<CpuState>): FlowView {
  const marks = new Marks();
  const edges = buildEdges(explanation);
  for (const edge of edges) {
    marks.mark(edge.from, 'used');
    marks.mark(edge.to, 'used');
  }
  for (const read of explanation.inputs) {
    if (read.place.kind !== 'immediate') {
      marks.mark(endOfPlace(read.place), 'used');
    }
    markAddressRegister(marks, read.place);
  }
  for (const write of explanation.outputs) {
    if (write.bytes === undefined) {
      marks.mark(endOfPlace(write.place), 'written');
    } else {
      // メモリはバイトごと（16bit の値が ROM と RAM の境目をまたぐと、片方だけが書ける）。書けなかった書き先は used。
      for (const byte of write.bytes) {
        marks.mark(endOf({ kind: 'memory', address: byte.address, area: byte.area }), byte.status === 'written' ? 'written' : 'used');
      }
    }
    markAddressRegister(marks, write.place);
  }
  if (explanation.interrupt !== undefined) {
    // 割り込みの発生元。IM 2・IM 0 のデータバスの矢印が無い受け付け（NMI・IM 1）でも光らせる。
    marks.raiseBox('interrupt', 'used');
  }
  const flags = flagCells(explanation, after);
  for (const cell of flags) {
    marks.raiseBox('flags', cell.state);
  }

  const spWrite = explanation.outputs.find((write) => write.place.kind === 'register' && write.place.name === 'SP');
  const spMoved = spWrite !== undefined && !edges.some((edge) => edge.to.box === 'sp');
  const ioNode = explanation.flows.flatMap((flow) => [flow.from, flow.to]).find((node) => node.kind === 'io');

  return {
    boxes: marks.boxes,
    slots: marks.slots,
    flags,
    pc: `0x${hex16(after.PC)}`,
    sp: `0x${hex16(after.SP)}`,
    spDelta: spMoved && spWrite.oldValue !== undefined ? signedDelta(spWrite.newValue - spWrite.oldValue) : undefined,
    instruction: explanation.instruction?.text,
    port: ioNode?.kind === 'io' ? { port: `0x${hex8(ioNode.port)}`, device: ioNode.device } : undefined,
    interrupt: explanation.interrupt?.interrupt,
    arrows: layoutArrows(groupEdges(edges)),
  };
}

const STATE_ORDER: Readonly<Record<FlowState, number>> = { idle: 0, used: 1, written: 2 };

/**
 * 番地・ポートの番号を出したレジスタ（`(HL)`・`(IX+d)`・スタックの `SP`、`(C)` の `C`、IM 2 の表の番地の `I`）も、
 * 使ったものとして光らせる。
 */
function markAddressRegister(marks: Marks, place: StepExplanation['inputs'][number]['place']): void {
  if (place.kind === 'memory' && place.source.kind === 'register') {
    marks.mark(endOf({ kind: 'register', name: place.source.register }), 'used');
  } else if (place.kind === 'memory' && place.source.kind === 'interrupt-table') {
    marks.mark(endOf({ kind: 'register', name: 'I' }), 'used');
  } else if (place.kind === 'io' && place.source === 'C') {
    marks.mark(endOf({ kind: 'register', name: 'C' }), 'used');
  }
}

class Marks {
  readonly boxes = Object.fromEntries(FLOW_BOX_IDS.map((id) => [id, 'idle'])) as Record<FlowBoxId, FlowState>;
  readonly slots = Object.fromEntries(SLOT_IDS.map((id) => [id, 'idle'])) as Record<SlotId, FlowState>;

  mark(end: End, state: FlowState): void {
    this.raiseBox(end.box, state);
    if (end.register !== undefined) {
      for (const id of slotsOf(end.register)) {
        if (STATE_ORDER[state] > STATE_ORDER[this.slots[id]]) {
          this.slots[id] = state;
        }
      }
    }
  }

  /** 箱を光らせる。中に枠を持つ箱（レジスタ・フラグ）は `used` まで（書いたことは、中の枠が示す）。 */
  raiseBox(box: FlowBoxId, state: FlowState): void {
    const capped = (box === 'registers' || box === 'flags') && state === 'written' ? 'used' : state;
    if (STATE_ORDER[capped] > STATE_ORDER[this.boxes[box]]) {
      this.boxes[box] = capped;
    }
  }
}

/**
 * フラグの箱の 6 つの枠: 実行後の値と、命令が決めた（`written`）・判定や演算に使った（`used`）か。
 * `POP AF`・`EX AF,AF'` も、説明が 6 つのフラグを決めたもの（理由 `loaded`・`exchanged`）として持つ。
 */
function flagCells(explanation: StepExplanation, after: Readonly<CpuState>): FlagCellView[] {
  return FLAG_CELLS.map(({ flag, label }) => {
    const roles = explanation.flags.filter((item) => item.flag === flag).map((item) => item.role);
    const state: FlowState = roles.includes('set') ? 'written' : roles.includes('used') ? 'used' : 'idle';
    return { flag, label, value: (after.F & FLAG_BITS[flag]) === 0 ? 0 : 1, state };
  });
}

const FLAG_BITS: Readonly<Record<FlagName, number>> = { S: 0x80, Z: 0x40, H: 0x10, PV: 0x04, N: 0x02, C: 0x01 };

/** 16bit の増減を、符号つきで（`−2`・`+2`）。 */
function signedDelta(difference: number): string {
  const masked = difference & 0xFFFF;
  const value = masked >= 0x8000 ? masked - 0x10000 : masked;
  return value < 0 ? `−${-value}` : `+${value}`;
}

/** レジスタが入る枠。`SP`・`PC` は自分の箱なので、枠は無い。 */
export function slotsOf(register: RegisterName): readonly SlotId[] {
  switch (register) {
    case 'AF':
      return ['A', 'F'];
    case 'BC':
      return ['B', 'C'];
    case 'DE':
      return ['D', 'E'];
    case 'HL':
      return ['H', 'L'];
    case 'IX':
    case 'IXH':
    case 'IXL':
      return ['IX'];
    case 'IY':
    case 'IYH':
    case 'IYL':
      return ['IY'];
    case 'SP':
    case 'PC':
      return [];
    default:
      return [register];
  }
}

/** 図の箱（`StepExplanation` の場所・矢印の端から）。番地の領域の外（今のボードでは起きない）は RAM の箱に置く。 */
export function boxOf(node: FlowNode): FlowBoxId {
  switch (node.kind) {
    case 'register':
      return node.name === 'SP' ? 'sp' : node.name === 'PC' ? 'pc' : 'registers';
    case 'memory':
      return node.area === 'rom' ? 'rom' : 'ram';
    case 'io':
      return 'io';
    case 'alu':
      return 'alu';
    case 'flags':
      return 'flags';
    case 'control':
      return 'control';
    case 'interrupt':
      return 'interrupt';
  }
}

function endOf(node: FlowNode): End {
  const box = boxOf(node);
  return { box, register: node.kind === 'register' && box === 'registers' ? node.name : undefined };
}

function endOfPlace(place: StepExplanation['outputs'][number]['place']): End {
  switch (place.kind) {
    case 'register':
      return endOf({ kind: 'register', name: place.name });
    case 'memory':
      return endOf({ kind: 'memory', address: place.address, area: place.area });
    case 'io':
      return endOf({ kind: 'io', port: place.port, device: place.device });
    case 'cpu-state':
    case 'immediate':
      return { box: 'control', register: undefined };
  }
}

/** 矢印ごとの端と札の文。判定・演算に使ったフラグの矢印には、そのフラグの名前を付ける（`C 1`）。 */
function buildEdges(explanation: StepExplanation): Edge[] {
  const usedFlags = {
    operand: explanation.flags.filter((flag) => flag.role === 'used' && flag.reason === 'operand'),
    condition: explanation.flags.filter((flag) => flag.role === 'used' && flag.reason === 'condition'),
  };
  const seen = { operand: 0, condition: 0 };
  // 書けなかったバイトの番地（16bit の値の矢印は、2 バイトとも書けなければ下位のバイトの番地。
  // 片方だけが書けたときは、解析層がバイトごとの 2 本に分けている）。
  const blockedAddresses = new Set(
    explanation.outputs.flatMap((write) =>
      (write.bytes ?? []).filter((byte) => byte.status !== 'written').map((byte) => byte.address),
    ),
  );
  return explanation.flows.map((flow) => {
    let flagName: string | undefined;
    if (flow.from.kind === 'flags' && (flow.role === 'operand' || flow.role === 'condition')) {
      const flag = usedFlags[flow.role][seen[flow.role]];
      seen[flow.role] += 1;
      flagName = flag === undefined ? undefined : FLAG_LABELS[flag.flag];
    }
    const from = endOf(flow.from);
    const to = endOf(flow.to);
    const names = [nodeName(flow.from, flagName), nodeName(flow.to, undefined)].filter((name) => name !== '');
    const value = flagName === undefined ? hexValue(flow.value, flow.width) : String(flow.value & 1);
    return {
      flow,
      from,
      to,
      text: [names.join(' → '), value].filter((part) => part !== '').join(' '),
      blocked: flow.to.kind === 'memory' && blockedAddresses.has(flow.to.address),
    };
  });
}

const FLAG_LABELS: Readonly<Record<FlagName, string>> = { S: 'S', Z: 'Z', H: 'H', PV: 'P/V', N: 'N', C: 'C' };

/** 札に書く場所の名前。箱がそのまま示す場所（ALU・制御部・`PC`・`SP`・割り込み）は書かない。 */
function nodeName(node: FlowNode, flagName: string | undefined): string {
  switch (node.kind) {
    case 'register':
      return node.name === 'SP' || node.name === 'PC' ? '' : node.name;
    case 'memory':
      return `(0x${hex16(node.address)})`;
    case 'io':
      return `(0x${hex8(node.port)})`;
    case 'flags':
      return flagName ?? 'F';
    case 'alu':
    case 'control':
    case 'interrupt':
      return '';
  }
}

function hexValue(value: number, width: 8 | 16): string {
  return `0x${width === 8 ? hex8(value) : hex16(value)}`;
}

// ---- 矢印のまとめ ----

interface ArrowGroup {
  readonly key: string;
  readonly from: End;
  readonly to: End;
  readonly role: DataFlow['role'];
  readonly edges: Edge[];
}

/** 端の名前。レジスタどうしの矢印は枠で、ほかは箱で区別する。 */
function endKey(end: End, internal: boolean): string {
  return internal && end.register !== undefined ? `registers:${slotsOf(end.register).join('+')}` : end.box;
}

/**
 * 同じ 2 つの箱（レジスタどうしは同じ枠）のあいだの矢印を 1 本にまとめる。入れ替えは、両向きを 1 本にする。
 * 命令の取り出しは、箱ごとに 1 本。
 */
function groupEdges(edges: readonly Edge[]): ArrowGroup[] {
  const groups = new Map<string, ArrowGroup>();
  for (const edge of edges) {
    const internal = edge.from.box === 'registers' && edge.to.box === 'registers';
    const from = endKey(edge.from, internal);
    const to = endKey(edge.to, internal);
    const exchange = edge.flow.role === 'exchange';
    const key = exchange ? `${[from, to].sort().join('<>')}` : `${from}>${to}`;
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, { key, from: edge.from, to: edge.to, role: edge.flow.role, edges: [edge] });
    } else {
      group.edges.push(edge);
    }
  }
  return [...groups.values()];
}

/** まとめた矢印の札の行。 */
function groupLabels(group: ArrowGroup): string[] {
  if (group.role === 'fetch') {
    const first = group.edges[0];
    const address = first?.flow.from.kind === 'memory' ? `(0x${hex16(first.flow.from.address)}) ` : '';
    return [`${address}${group.edges.map((edge) => hex8(edge.flow.value)).join(' ')}`];
  }
  if (group.role === 'exchange' && group.edges.length === 2) {
    const [first, second] = group.edges;
    if (first !== undefined && second !== undefined) {
      return [`${nodeLabel(first)} ⇄ ${nodeLabel(second)}`];
    }
  }
  const texts = group.edges.map((edge) => edge.text);
  const joined = texts.join(', ');
  return joined.length <= JOIN_LIMIT ? [joined] : texts;
}

/** 1 行にまとめる札の長さの上限（文字）。越えたら 1 本の矢印ごとに 1 行。 */
const JOIN_LIMIT = 16;

/** 入れ替えの札の片側（`DE 0x1111`）: 元の場所の名前と、運んだ値。 */
function nodeLabel(edge: Edge): string {
  return [nodeName(edge.flow.from, undefined), hexValue(edge.flow.value, edge.flow.width)]
    .filter((part) => part !== '')
    .join(' ');
}

function toneOf(group: ArrowGroup): ArrowTone {
  switch (group.role) {
    case 'fetch':
      return 'fetch';
    case 'condition':
      return 'condition';
    case 'jump':
      return 'jump';
    default:
      break;
  }
  // メモリとの入れ替え（`EX (SP),HL`）は、メモリへ書くので書き込みの色。
  if (isOutside(group.to.box) || (group.role === 'exchange' && isOutside(group.from.box))) {
    return 'write';
  }
  return isOutside(group.from.box) ? 'read' : 'internal';
}

function isOutside(box: FlowBoxId): boolean {
  return box === 'rom' || box === 'ram' || box === 'io' || box === 'interrupt';
}

// ---- 道筋と札の場所 ----

/** 札の文字の幅と行の高さ（等幅の 11 の文字）。 */
const CHAR_WIDTH = 6.7;
const LINE_HEIGHT = 12;
const LABEL_PADDING_X = 4;
const LABEL_PADDING_Y = 2;
/** 道筋がほかの箱から離れる幅。 */
const BOX_MARGIN = 5;

export function labelSize(labels: readonly string[]): { width: number; height: number } {
  const longest = Math.max(0, ...labels.map((label) => [...label].length));
  return {
    width: Math.ceil(longest * CHAR_WIDTH + LABEL_PADDING_X * 2),
    height: labels.length * LINE_HEIGHT + LABEL_PADDING_Y * 2,
  };
}

/** 矢印の道筋と札の場所を決める。札は、箱・枠・先に置いた札と重ならず、自分の矢印の両端を隠さない場所を探す。 */
function layoutArrows(groups: readonly ArrowGroup[]): FlowArrow[] {
  const placed: Rect[] = [];
  const internalRank = rankInternal(groups);
  return groups.map((group) => {
    const blocked = group.edges.some((edge) => edge.blocked);
    // 書けなかった書き込みは、札の終わりに ✕ を付ける（線も点線にする。画面）。
    const labels = groupLabels(group).map((label, index, all) =>
      blocked && index === all.length - 1 ? `${label} ✕` : label,
    );
    const size = labelSize(labels);
    const route = routeOf(group, groups, internalRank.get(group.key) ?? 0);
    const labelBox = placeLabel(route, size, placed);
    placed.push(labelBox);
    return {
      key: group.key,
      path: route.path,
      tone: toneOf(group),
      both: group.role === 'exchange',
      blocked,
      labels,
      labelBox,
    };
  });
}

/** 札の場所の候補。ふつうは札の真ん中、`anchorRight` なら札の右の端の真ん中、`anchorTop` なら札の上の端の真ん中。 */
interface LabelAnchor extends Point {
  readonly anchorRight?: boolean;
  readonly anchorTop?: boolean;
}

interface Route {
  readonly path: string;
  /** 札の場所の候補（よい順）。 */
  readonly labelCandidates: readonly LabelAnchor[];
  /** 札を収める範囲（省けば図の全体）。 */
  readonly labelBounds?: Rect;
  /** 札で隠さない点: 線の両端のあたり（隠すと、短い矢印では、どこからどこへの矢印か読めなくなる）。 */
  readonly keepClear: readonly Point[];
  /** `labelCandidates` のどれにも置けないときの候補（よい順。省けば無し）。 */
  readonly fallbackCandidates?: readonly LabelAnchor[];
}

function routeOf(group: ArrowGroup, groups: readonly ArrowGroup[], rank: number): Route {
  const internal = group.from.box === 'registers' && group.to.box === 'registers';
  if (internal && group.from.register !== undefined && group.to.register !== undefined) {
    return registerArc(group.from.register, group.to.register, rank);
  }
  if (group.from.box === group.to.box) {
    return selfLoop(FLOW_BOXES[group.from.box]);
  }
  if (isOutside(group.from.box) && isOutside(group.to.box)) {
    return sideCurve(FLOW_BOXES[group.from.box], FLOW_BOXES[group.to.box]);
  }
  const reverse = groups.some(
    (other) => other !== group && other.from.box === group.to.box && other.to.box === group.from.box,
  );
  return boxCurve(group.from.box, group.to.box, reverse);
}

/** レジスタどうしの矢印の、まとめた中での順（短いものから。弧の深さを変えて、重ならないようにする）。 */
function rankInternal(groups: readonly ArrowGroup[]): Map<string, number> {
  const spans = groups
    .filter((group) => group.from.box === 'registers' && group.to.box === 'registers')
    .flatMap((group) =>
      group.from.register !== undefined && group.to.register !== undefined
        ? [{ key: group.key, span: Math.abs(slotX(group.to.register) - slotX(group.from.register)) }]
        : [],
    )
    .sort((a, b) => a.span - b.span);
  return new Map(spans.map((item, index) => [item.key, index]));
}

/** レジスタの枠の真ん中の x（16bit の組は 2 つの枠の真ん中）。 */
function slotX(register: RegisterName): number {
  const rects = slotsOf(register).map((id) => REGISTER_SLOTS[id]);
  const left = Math.min(...rects.map((rect) => rect.x));
  const right = Math.max(...rects.map((rect) => rect.x + rect.width));
  return (left + right) / 2;
}

/** レジスタどうしの矢印: 枠の下から下へ弧を描く。 */
function registerArc(from: RegisterName, to: RegisterName, rank: number): Route {
  const start = slotX(from);
  const end = slotX(to);
  const depth = 14 + rank * 16;
  const bottom = SLOT_BOTTOM + depth;
  const middle = (start + end) / 2;
  if (Math.abs(end - start) < 1) {
    // 同じ枠へ（`LD A,A` など）: 枠の下の小さな輪。
    const path = `M ${n(start - 6)} ${SLOT_BOTTOM} C ${n(start - 16)} ${n(bottom + 6)} ${n(start + 16)} ${n(bottom + 6)} ${n(start + 6)} ${SLOT_BOTTOM}`;
    return {
      path,
      labelCandidates: arcLabelCandidates(middle, bottom + 6),
      labelBounds: ARC_LABEL_BOUNDS,
      keepClear: [
        { x: start - 6, y: SLOT_BOTTOM },
        { x: start + 6, y: SLOT_BOTTOM },
      ],
    };
  }
  const curve: Curve = {
    start: { x: start, y: SLOT_BOTTOM },
    control: { x: middle, y: SLOT_BOTTOM + depth * 2 },
    end: { x: end, y: SLOT_BOTTOM },
  };
  return {
    path: curvePath(curve),
    labelCandidates: arcLabelCandidates(middle, bottom),
    labelBounds: ARC_LABEL_BOUNDS,
    keepClear: curveEnds(curve),
  };
}

/**
 * レジスタどうしの弧の札: まず弧のすぐ下（弧を隠さない）、無理なら弧の上やそのまわり。レジスタの箱の中に収める。
 */
function arcLabelCandidates(x: number, y: number): LabelAnchor[] {
  return [{ x, y: y + 2, anchorTop: true }, ...nearby({ x, y }, 36, 8, 3)];
}

/** レジスタどうしの弧の札を収める範囲（レジスタの箱の、枠より下）。 */
const ARC_LABEL_BOUNDS: Rect = {
  x: FLOW_BOXES.registers.x + 2,
  y: SLOT_BOTTOM,
  width: FLOW_BOXES.registers.width - 4,
  height: FLOW_BOXES.registers.y + FLOW_BOXES.registers.height - 2 - SLOT_BOTTOM,
};

/**
 * `center` のまわりの格子の点（近い順）。札を置ける場所を探す候補。
 *
 * @param stepX 横の間隔。
 * @param stepY 縦の間隔。
 * @param reach 真ん中から、それぞれの向きに何目盛りまで。
 */
function nearby(center: Point, stepX: number, stepY: number, reach: number): Point[] {
  const points: { point: Point; distance: number }[] = [];
  for (let i = -reach; i <= reach; i++) {
    for (let j = -reach; j <= reach; j++) {
      points.push({
        point: { x: center.x + i * stepX, y: center.y + j * stepY },
        distance: Math.hypot(i * stepX, j * stepY),
      });
    }
  }
  return points.sort((a, b) => a.distance - b.distance).map((item) => item.point);
}

/** 同じ箱の中の矢印（メモリからメモリへの転送など）: 箱の左に輪を描く。札は輪の左。 */
function selfLoop(rect: Rect): Route {
  const x = rect.x;
  const y = rect.y + rect.height / 2;
  const path = `M ${n(x)} ${n(y - 10)} C ${n(x - 42)} ${n(y - 30)} ${n(x - 42)} ${n(y + 30)} ${n(x)} ${n(y + 10)}`;
  return {
    path,
    labelCandidates: nearby({ x: x - 36, y }, 0, 12, 4).map((point) => ({ ...point, anchorRight: true })),
    keepClear: [
      { x, y: y - 10 },
      { x, y: y + 10 },
    ],
  };
}

/**
 * 外の箱どうしの矢印（メモリから I/O へなど。外の箱は縦に並ぶ）: 箱の左へふくらませる。あいだが狭くて札を
 * 置けないので、札はふくらみの左に置く。
 */
function sideCurve(from: Rect, to: Rect): Route {
  const x = from.x;
  const y1 = from.y + from.height / 2;
  const y2 = to.y + to.height / 2;
  const control = { x: x - 48, y: (y1 + y2) / 2 };
  const curve: Curve = { start: { x, y: y1 }, control, end: pullBack({ x, y: y2 }, control, 3) };
  const bulge = pointOn(curve, 0.5);
  return {
    path: curvePath(curve),
    labelCandidates: nearby({ x: bulge.x - 4, y: bulge.y }, 20, LABEL_STEP_Y, LABEL_REACH).map((point) => ({
      ...point,
      anchorRight: true,
    })),
    keepClear: curveEnds(curve),
  };
}

/** 札を探す範囲（線の真ん中から、横 20 × 4、縦 11 × 4）。 */
const LABEL_STEP_X = 20;
const LABEL_STEP_Y = 11;
const LABEL_REACH = 4;

/** 箱から箱への矢印: まっすぐか、ほかの箱をまたがないように曲げた線。札の候補は線の真ん中のまわり。 */
function boxCurve(fromBox: FlowBoxId, toBox: FlowBoxId, reverse: boolean): Route {
  const curve = routeCurve(fromBox, toBox, reverse);
  return {
    path: curvePath(curve),
    labelCandidates: nearby(middleOf(curve), LABEL_STEP_X, LABEL_STEP_Y, LABEL_REACH),
    keepClear: curveEnds(curve),
    fallbackCandidates: alongCurve(curve),
  };
}

/**
 * 線の真ん中のまわりに札を置けないとき（矢印が多く、狭いところを通るとき。IM 2 で、戻り先の積み込みと表の
 * 読み出しが ROM と RAM の 2 本ずつになる場合など）の候補: 線の上の点（真ん中に近い順）のまわりの、細かい格子。
 * 札は、線のそばのまま（S2b-12）。
 */
function alongCurve(curve: Curve): LabelAnchor[] {
  const steps = Array.from({ length: ALONG_STEPS - 1 }, (_, index) => (index + 1) / ALONG_STEPS).sort(
    (p, q) => Math.abs(p - 0.5) - Math.abs(q - 0.5),
  );
  return steps.flatMap((t) => nearby(pointOn(curve, t), ALONG_STEP_X, ALONG_STEP_Y, ALONG_REACH));
}

/** 線を何等分した点から探すか。 */
const ALONG_STEPS = 20;
/** 線の上の点のまわりの、細かい格子（横 6 × 4、縦 5 × 4）。 */
const ALONG_STEP_X = 6;
const ALONG_STEP_Y = 5;
const ALONG_REACH = 4;

/**
 * 線の長さの真ん中の点。曲げる点が線の上の片側に寄ったまっすぐな線では、`t = 0.5` の点が真ん中からずれる
 * （札の候補が片側へ寄り、短い線では札を置ける場所が無くなる）。
 */
function middleOf(curve: Curve): Point {
  const samples = samplesOf(curve);
  const half = (samples.at(-1)?.distance ?? 0) / 2;
  return samples.find((sample) => sample.distance >= half)?.point ?? pointOn(curve, 0.5);
}

/** 線の両端から `END_CLEAR` までの点（終わりの側は矢じり。始まりの側は、矢印の出どころ）。 */
function curveEnds(curve: Curve): Point[] {
  const samples = samplesOf(curve);
  const total = samples.at(-1)?.distance ?? 0;
  return samples
    .filter((sample) => sample.distance <= END_CLEAR || total - sample.distance <= END_CLEAR)
    .map((sample) => sample.point);
}

/** 札で隠さない、線の両端からの長さ（矢じりの長さより少し長く）。 */
const END_CLEAR = 10;

/** 線の上の点を、ほぼ 1 ずつの間隔で並べる（始まりからの長さつき）。 */
function samplesOf(curve: Curve): { point: Point; distance: number }[] {
  const steps = Math.max(8, Math.ceil(curveLength(curve)));
  const samples = [{ point: curve.start, distance: 0 }];
  for (let step = 1; step <= steps; step++) {
    const point = pointOn(curve, step / steps);
    const previous = samples[samples.length - 1] ?? { point, distance: 0 };
    const distance = previous.distance + Math.hypot(point.x - previous.point.x, point.y - previous.point.y);
    samples.push({ point, distance });
  }
  return samples;
}

/** 道筋の探し方: 曲げる点（2 次のベジェの制御点）を、この間隔の格子から選ぶ。 */
const ROUTE_GRID = 16;
/** 逆向きの 2 本を離す幅（制御点と、2 つの箱の真ん中を結ぶ線との距離。線の真ん中では半分になる）。 */
const PAIR_SEPARATION = 28;
/** またいだ箱 1 つの重さ（道筋の長さに足す）。 */
const HIT_COST = 10_000;

const routeCache = new Map<string, Curve>();

/**
 * `fromBox` から `toBox` への道筋。ほかの箱をまたがず、図の中に収まる、いちばん短い線を選ぶ（まっすぐが通れば
 * まっすぐ）。逆向きの矢印もあるとき（`reverse`）は、2 本をいっしょに決める（`routePair`）。箱の組ごとに 1 度だけ
 * 探す。
 */
function routeCurve(fromBox: FlowBoxId, toBox: FlowBoxId, reverse: boolean): Curve {
  const key = routeKey(fromBox, toBox, reverse);
  const cached = routeCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  if (reverse) {
    const forward = FLOW_BOX_IDS.indexOf(fromBox) < FLOW_BOX_IDS.indexOf(toBox);
    const [low, high] = forward ? [fromBox, toBox] : [toBox, fromBox];
    const pair = routePair(low, high);
    routeCache.set(routeKey(low, high, true), pair.forward);
    routeCache.set(routeKey(high, low, true), pair.backward);
    return forward ? pair.forward : pair.backward;
  }
  const grid = routeGrid(fromBox, toBox);
  const best = cheapest([grid.middle, ...grid.points].map((control) => routeOption(fromBox, toBox, control)));
  const curve = best?.curve ?? { start: grid.a, control: grid.middle, end: grid.b };
  routeCache.set(key, curve);
  return curve;
}

function routeKey(fromBox: FlowBoxId, toBox: FlowBoxId, reverse: boolean): string {
  return `${fromBox}>${toBox}${reverse ? '*' : ''}`;
}

/** 道筋の候補: 曲げる点と、その線と、重さ（またいだ箱の数 × `HIT_COST` + 線の長さ）。 */
interface RouteOption {
  readonly control: Point;
  readonly curve: Curve;
  readonly hits: number;
  readonly cost: number;
}

function routeOption(fromBox: FlowBoxId, toBox: FlowBoxId, control: Point): RouteOption {
  const curve: Curve = {
    start: borderPoint(FLOW_BOXES[fromBox], control),
    control,
    end: pullBack(borderPoint(FLOW_BOXES[toBox], control), control, 3),
  };
  const obstacles = FLOW_BOX_IDS.filter((id) => id !== fromBox && id !== toBox).map((id) => FLOW_BOXES[id]);
  const hits = countHits(curve, obstacles);
  return { control, curve, hits, cost: hits * HIT_COST + curveLength(curve) };
}

/** 重さのいちばん小さい候補（同じなら先のもの）。 */
function cheapest(options: readonly RouteOption[]): RouteOption | undefined {
  let best: RouteOption | undefined;
  for (const option of options) {
    if (best === undefined || option.cost < best.cost) {
      best = option;
    }
  }
  return best;
}

/**
 * 曲げる点の格子。2 つの箱を決まった順（`FLOW_BOX_IDS`）に見た真ん中と、2 つの真ん中を結ぶ線の法線、
 * 格子の点ごとの、その線からの距離（`offset`。法線の向きが正）。
 */
function routeGrid(boxA: FlowBoxId, boxB: FlowBoxId): {
  a: Point;
  b: Point;
  middle: Point;
  points: Point[];
  offsetOf: (point: Point) => number;
} {
  const forward = FLOW_BOX_IDS.indexOf(boxA) < FLOW_BOX_IDS.indexOf(boxB);
  const a = centerOf(FLOW_BOXES[forward ? boxA : boxB]);
  const b = centerOf(FLOW_BOXES[forward ? boxB : boxA]);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const normal = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const points: Point[] = [];
  for (let x = 0; x <= FLOW_VIEW_BOX.width; x += ROUTE_GRID) {
    for (let y = 0; y <= FLOW_VIEW_BOX.height; y += ROUTE_GRID) {
      points.push({ x, y });
    }
  }
  return {
    a,
    b,
    middle,
    points,
    offsetOf: (point) => (point.x - middle.x) * normal.x + (point.y - middle.y) * normal.y,
  };
}

/**
 * 逆向きの 2 本（`low` → `high` と `high` → `low`。`low` は `FLOW_BOX_IDS` で先の箱）。2 本が重ならないように、
 * 曲げる点を、2 つの箱の真ん中を結ぶ線から離す。
 *
 * 1. まず、順向きは線の右の側（`offset` が `PAIR_SEPARATION` 以上）、逆向きは左の側（`-PAIR_SEPARATION` 以下）
 *    から、それぞれいちばん短い線を選ぶ。
 * 2. どちらかがほかの箱をまたぐときは（片側が箱でふさがれているとき。IM 2 の `PC` と `RAM` のあいだは、上の側を
 *    制御部がふさぐ）、2 本の曲げる点の距離が `PAIR_SEPARATION` の 2 倍以上という決まりだけを残し、同じ側も
 *    含めて、2 本の重さの和がいちばん小さい組を選ぶ（S2b-12）。1. で通るときは 1. の答え（今までの図を変えない）。
 */
function routePair(low: FlowBoxId, high: FlowBoxId): { forward: Curve; backward: Curve } {
  const grid = routeGrid(low, high);
  const options = grid.points.map((control) => ({
    offset: grid.offsetOf(control),
    forward: routeOption(low, high, control),
    backward: routeOption(high, low, control),
  }));
  const forward = cheapest(options.filter((option) => option.offset >= PAIR_SEPARATION).map((option) => option.forward));
  const backward = cheapest(options.filter((option) => option.offset <= -PAIR_SEPARATION).map((option) => option.backward));
  if (forward !== undefined && backward !== undefined && forward.hits === 0 && backward.hits === 0) {
    return { forward: forward.curve, backward: backward.curve };
  }
  // 2. 曲げる点の距離の決まりだけを残して、2 本をいっしょに選ぶ（逆向きの候補を `offset` の順に並べ、
  //    `offset` が順向きより `2 × PAIR_SEPARATION` 以上小さいものの中で、いちばん軽いものを使う）。
  const byOffset = [...options].sort((p, q) => p.offset - q.offset);
  const lightest: (typeof byOffset)[number][] = [];
  for (const option of byOffset) {
    const previous = lightest.at(-1);
    lightest.push(previous !== undefined && previous.backward.cost <= option.backward.cost ? previous : option);
  }
  let best: { forward: RouteOption; backward: RouteOption; cost: number } | undefined;
  let below = 0;
  for (const option of byOffset) {
    while (below < byOffset.length && (byOffset[below]?.offset ?? Infinity) <= option.offset - PAIR_SEPARATION * 2) {
      below += 1;
    }
    const partner = lightest[below - 1];
    if (partner !== undefined) {
      const cost = option.forward.cost + partner.backward.cost;
      if (best === undefined || cost < best.cost) {
        best = { forward: option.forward, backward: partner.backward, cost };
      }
    }
  }
  const fallback = { start: grid.a, control: grid.middle, end: grid.b };
  return {
    forward: best?.forward.curve ?? forward?.curve ?? fallback,
    backward: best?.backward.curve ?? backward?.curve ?? fallback,
  };
}

function curveLength(curve: Curve): number {
  let total = 0;
  let previous = curve.start;
  for (let step = 1; step <= 16; step++) {
    const point = pointOn(curve, step / 16);
    total += Math.hypot(point.x - previous.x, point.y - previous.y);
    previous = point;
  }
  return total;
}

interface Curve {
  readonly start: Point;
  readonly control: Point;
  readonly end: Point;
}

function curvePath(curve: Curve): string {
  const { start, control, end } = curve;
  const straight =
    Math.abs((control.x - start.x) * (end.y - start.y) - (control.y - start.y) * (end.x - start.x)) < 1e-6;
  return straight
    ? `M ${n(start.x)} ${n(start.y)} L ${n(end.x)} ${n(end.y)}`
    : `M ${n(start.x)} ${n(start.y)} Q ${n(control.x)} ${n(control.y)} ${n(end.x)} ${n(end.y)}`;
}

function pointOn(curve: Curve, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * curve.start.x + 2 * u * t * curve.control.x + t * t * curve.end.x,
    y: u * u * curve.start.y + 2 * u * t * curve.control.y + t * t * curve.end.y,
  };
}

/**
 * 道筋がまたぐ箱の数（線の上の点を調べる）。道筋は、両端と曲げる点（どれも図の中）を結ぶ三角形の中にあるので、
 * 図の外へは出ない。
 */
function countHits(curve: Curve, obstacles: readonly Rect[]): number {
  let hits = 0;
  for (const rect of obstacles) {
    const grown = inflate(rect, BOX_MARGIN);
    for (let step = 1; step < 25; step++) {
      if (contains(grown, pointOn(curve, step / 25))) {
        hits += 1;
        break;
      }
    }
  }
  return hits;
}

/** 箱の真ん中から `toward` へ向かう線が、箱の縁と交わる点。 */
function borderPoint(rect: Rect, toward: Point): Point {
  const center = centerOf(rect);
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  const tx = dx === 0 ? Number.POSITIVE_INFINITY : rect.width / 2 / Math.abs(dx);
  const ty = dy === 0 ? Number.POSITIVE_INFINITY : rect.height / 2 / Math.abs(dy);
  const t = Math.min(tx, ty);
  return { x: center.x + dx * t, y: center.y + dy * t };
}

/** 矢じりが箱の縁に重ならないように、端を `toward` の側へ少し戻す。 */
function pullBack(point: Point, toward: Point, distance: number): Point {
  const dx = toward.x - point.x;
  const dy = toward.y - point.y;
  const length = Math.hypot(dx, dy);
  return length === 0 ? point : { x: point.x + (dx / length) * distance, y: point.y + (dy / length) * distance };
}

/**
 * 札を置く: 候補のうち、範囲に収まり、箱・枠・先に置いた札と重ならず、自分の矢印の両端を隠さない最初の場所。
 * 無ければ、控えの候補（`fallbackCandidates`）から同じように探す。それも無ければ最初の候補（全並びと、境目・
 * 割り込みの決めた入力のテストで、起きないことを確かめる）。
 */
function placeLabel(route: Route, size: { width: number; height: number }, placed: readonly Rect[]): Rect {
  const bounds = route.labelBounds ?? FLOW_VIEW_BOX;
  const rectOf = (point: LabelAnchor): Rect => ({
    x: point.anchorRight === true ? point.x - size.width : point.x - size.width / 2,
    y: point.anchorTop === true ? point.y : point.y - size.height / 2,
    width: size.width,
    height: size.height,
  });
  const isFree = (rect: Rect): boolean =>
    inside(bounds, rect) &&
    !LABEL_OBSTACLES.some((box) => overlaps(box, rect)) &&
    !placed.some((other) => overlaps(other, rect)) &&
    !route.keepClear.some((point) => contains(inflate(rect, KEEP_CLEAR_MARGIN), point));
  const rects = route.labelCandidates.map(rectOf);
  const free = rects.find(isFree) ?? route.fallbackCandidates?.map(rectOf).find(isFree);
  const chosen = free ?? rects[0] ?? { x: 0, y: 0, ...size };
  return { x: n(chosen.x), y: n(chosen.y), width: chosen.width, height: chosen.height };
}

/** 札と、隠さない点とのあいだ。 */
const KEEP_CLEAR_MARGIN = 2;

/** レジスタの箱の、名前と枠の行（裏レジスタの枠の下の端まで）。 */
const REGISTER_HEADER: Rect = {
  ...FLOW_BOXES.registers,
  height: ALTERNATE_FRAME.y + ALTERNATE_FRAME.height - FLOW_BOXES.registers.y,
};

/**
 * 札が重なってはいけないもの: レジスタの箱のほかの箱と、レジスタの箱の上の部分（名前と枠の行。枠より下の空きには
 * 置ける）。
 */
const LABEL_OBSTACLES: readonly Rect[] = [
  ...FLOW_BOX_IDS.filter((id) => id !== 'registers').map((id) => FLOW_BOXES[id]),
  REGISTER_HEADER,
];

export function centerOf(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

function inflate(rect: Rect, by: number): Rect {
  return { x: rect.x - by, y: rect.y - by, width: rect.width + by * 2, height: rect.height + by * 2 };
}

export function contains(rect: Rect, point: Point): boolean {
  return point.x > rect.x && point.x < rect.x + rect.width && point.y > rect.y && point.y < rect.y + rect.height;
}

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function inside(outer: Rect, rect: Rect): boolean {
  return (
    rect.x >= outer.x &&
    rect.y >= outer.y &&
    rect.x + rect.width <= outer.x + outer.width &&
    rect.y + rect.height <= outer.y + outer.height
  );
}

/** 座標の数（小数 1 桁）。 */
function n(value: number): number {
  return Math.round(value * 10) / 10;
}

// レジスタとフラグの表示内容を、スナップショットから組み立てる。
//
// 何を・どの順に・どれを強調して出すかをここで決め、コンポーネントは並べるだけにする
// （React に依存しないので、Node.js 上で直接テストできる）。

import {
  CPU_STATE_FIELD_TYPES,
  FLAG_C,
  FLAG_H,
  FLAG_N,
  FLAG_PV,
  FLAG_S,
  FLAG_Z,
  REGISTER_LABELS,
  decodeInstruction,
} from '../../core';
import type { CpuState, CpuStateKey, StepResult } from '../../core';
import type { Messages } from '../i18n';
import { hex16, hex8 } from './format';

/** レジスタ 1 行。 */
export interface RegisterRow {
  /** 表示名（`A`、`A'`、`BC`、`SP` など）。 */
  readonly label: string;
  /** ビット幅。 */
  readonly bits: 8 | 16;
  readonly value: number;
  /** 直前の命令で値が変わった。 */
  readonly changed: boolean;
  /** 直前の命令を実行する前の値。変わっていなければ undefined。 */
  readonly previous: number | undefined;
  /**
   * 直前の命令（`EX AF,AF'` / `EXX`）で、表と裏が入れ替わった行。
   * 入れ替えた 2 つの値が同じで、値が変わっていない場合も true。
   */
  readonly swapped: boolean;
}

export interface RegisterGroup {
  readonly id: 'main' | 'shadow' | 'wide' | 'special';
  readonly title: string;
  readonly rows: readonly RegisterRow[];
}

/** CPU の状態を表す、真偽値や小さな数の表示（`IFF1` など）。 */
export interface StatusItem {
  readonly label: string;
  readonly text: string;
  /** 直前の命令で値が変わった。 */
  readonly changed: boolean;
  /** 何を表すかの説明（ツールチップ）。 */
  readonly description: string;
}

/** フラグ 1 つ。 */
export interface FlagBadge {
  /** Z80 のマニュアルの表記（`S` `Z` `H` `P/V` `N` `C`）。 */
  readonly name: string;
  /** 何を表すフラグかの説明。 */
  readonly description: string;
  /** F レジスタの中のビット（マスク）。 */
  readonly mask: number;
  /** 立っている（1）。 */
  readonly on: boolean;
  /** 直前の命令で値が変わった。 */
  readonly changed: boolean;
}

const MAIN_KEYS = ['A', 'F', 'B', 'C', 'D', 'E', 'H', 'L'] as const;
const SHADOW_KEYS = ['A_', 'F_', 'B_', 'C_', 'D_', 'E_', 'H_', 'L_'] as const;

/** 8bit のレジスタ 2 つを組にした 16bit の表示（上位、下位の順）。 */
const PAIRS = [
  ['BC', 'B', 'C'],
  ['DE', 'D', 'E'],
  ['HL', 'H', 'L'],
] as const;

const WIDE_KEYS = ['IX', 'IY', 'SP', 'PC'] as const;
const SPECIAL_KEYS = ['I', 'R'] as const;

/** フラグの名前、F のビット、説明の辞書のキー（`P/V` はキーに使えないので `PV`）。 */
const FLAGS = [
  ['S', FLAG_S, 'S'],
  ['Z', FLAG_Z, 'Z'],
  ['H', FLAG_H, 'H'],
  ['P/V', FLAG_PV, 'PV'],
  ['N', FLAG_N, 'N'],
  ['C', FLAG_C, 'C'],
] as const;

function changedKeys(lastStep: StepResult | undefined): ReadonlySet<CpuStateKey> {
  return new Set(lastStep?.stateChanges.map(({ key }) => key));
}

/** 変わったフィールドの、命令を実行する前の値。 */
function previousValues(lastStep: StepResult | undefined): ReadonlyMap<CpuStateKey, number> {
  return new Map(lastStep?.stateChanges.map(({ key, oldValue }) => [key, oldValue]));
}

/**
 * 表と裏のレジスタを入れ替える命令の種類。
 *
 * - `'af'`: `EX AF,AF'`（`A`・`F` と `A'`・`F'`）
 * - `'main'`: `EXX`（`B`〜`L` と `B'`〜`L'`）
 */
export type SwapKind = 'af' | 'main';

/** ニーモニック（core のオペコード表のもの）と、入れ替えの種類。 */
const SWAP_KINDS: ReadonlyMap<string, SwapKind> = new Map([
  ["EX AF,AF'", 'af'],
  ['EXX', 'main'],
]);

const SWAPPED_KEYS: Readonly<Record<SwapKind, ReadonlySet<CpuStateKey>>> = {
  af: new Set(['A', 'F', 'A_', 'F_']),
  main: new Set(['B', 'C', 'D', 'E', 'H', 'L', 'B_', 'C_', 'D_', 'E_', 'H_', 'L_']),
};

const NO_KEYS: ReadonlySet<CpuStateKey> = new Set();

/**
 * 直前の命令が、表と裏のレジスタを入れ替える命令なら、その種類。
 *
 * オペコードの番号ではなく、core のオペコード情報（ニーモニック）で判定する。
 * 停止中の 1 サイクルと、未実装で進めなかった命令は、入れ替えではない。
 */
export function swapKindOf(lastStep: StepResult | undefined): SwapKind | undefined {
  if (lastStep?.status !== 'executed' || lastStep.bytes.length === 0) {
    return undefined;
  }
  const bytes = lastStep.bytes;
  const mnemonic = decodeInstruction((address) => bytes[address] ?? 0, 0).info?.mnemonic;
  return mnemonic === undefined ? undefined : SWAP_KINDS.get(mnemonic);
}

/** レジスタの表示。主レジスタ、裏レジスタ、16bit、特殊の順。 */
export function buildRegisterGroups(
  cpu: Readonly<CpuState>,
  lastStep: StepResult | undefined,
  t: Messages['registerGroups'],
): RegisterGroup[] {
  const changed = changedKeys(lastStep);
  const previous = previousValues(lastStep);
  const swap = swapKindOf(lastStep);
  const swapped = swap === undefined ? NO_KEYS : SWAPPED_KEYS[swap];
  const row8 = (key: (typeof MAIN_KEYS | typeof SHADOW_KEYS | typeof SPECIAL_KEYS)[number]) => ({
    label: REGISTER_LABELS[key],
    bits: 8 as const,
    value: cpu[key] & 0xFF,
    changed: changed.has(key),
    previous: previous.get(key),
    swapped: swapped.has(key),
  });
  const row16 = (key: (typeof WIDE_KEYS)[number]) => ({
    label: REGISTER_LABELS[key],
    bits: 16 as const,
    value: cpu[key] & 0xFFFF,
    changed: changed.has(key),
    previous: previous.get(key),
    swapped: false,
  });
  const pairRow = ([label, high, low]: (typeof PAIRS)[number]) => {
    const isChanged = changed.has(high) || changed.has(low);
    // 片方だけが変わった場合、変わっていないほうは今の値が前の値でもある。
    const before =
      (((previous.get(high) ?? cpu[high]) & 0xFF) << 8) | ((previous.get(low) ?? cpu[low]) & 0xFF);
    return {
      label,
      bits: 16 as const,
      value: ((cpu[high] & 0xFF) << 8) | (cpu[low] & 0xFF),
      changed: isChanged,
      previous: isChanged ? before : undefined,
      swapped: swapped.has(high),
    };
  };

  return [
    { id: 'main', title: t.main, rows: MAIN_KEYS.map(row8) },
    { id: 'shadow', title: t.shadow, rows: SHADOW_KEYS.map(row8) },
    { id: 'wide', title: t.wide, rows: [...PAIRS.map(pairRow), ...WIDE_KEYS.map(row16)] },
    { id: 'special', title: t.special, rows: SPECIAL_KEYS.map(row8) },
  ];
}

/** INT の線（ボードの、割り込みの要求）の表示名。CPU の状態ではないので、`REGISTER_LABELS` に無い。 */
export const INT_LINE_LABEL = 'INT';

/**
 * 割り込みと停止の状態の表示: `IFF1` / `IFF2` / `IM` / `HALT`、INT の線、`EI delay` / `NMI pending`。
 *
 * INT の線は CPU の状態ではなく、ボード（UART の受信割り込み）から来る。変化の強調はしない
 * （直前の命令の変化として記録されるものではないため）。
 *
 * @param interruptRequested INT の線が有効か（`WorkbenchSnapshot.interruptRequested`）。
 */
export function buildStatusItems(
  cpu: Readonly<CpuState>,
  lastStep: StepResult | undefined,
  interruptRequested: boolean,
  t: Messages['statusItems'],
): StatusItem[] {
  const changed = changedKeys(lastStep);
  const flag = (value: boolean): string => (value ? '1' : '0');
  const item = (key: CpuStateKey, text: string, description: string): StatusItem => ({
    label: REGISTER_LABELS[key],
    text,
    changed: changed.has(key),
    description,
  });
  return [
    item('IFF1', flag(cpu.IFF1), t.IFF1),
    item('IFF2', flag(cpu.IFF2), t.IFF2),
    item('IM', String(cpu.IM), t.IM),
    item('halted', flag(cpu.halted), t.halted),
    {
      label: INT_LINE_LABEL,
      text: flag(interruptRequested),
      changed: false,
      description: t.intLine,
    },
    item('eiDelay', flag(cpu.eiDelay), t.eiDelay),
    item('nmiPending', flag(cpu.nmiPending), t.nmiPending),
  ];
}

/** フラグのバッジ。F レジスタの上位ビットから `S Z H P/V N C` の順。 */
export function buildFlagBadges(
  cpu: Readonly<CpuState>,
  lastStep: StepResult | undefined,
  t: Messages['flags'],
): FlagBadge[] {
  const changedFlags = lastStep?.changedFlags ?? 0;
  return FLAGS.map(([name, mask, key]) => ({
    name,
    description: t[key],
    mask,
    on: (cpu.F & mask) !== 0,
    changed: (changedFlags & mask) !== 0,
  }));
}

/** 直前の命令で変わったレジスタ 1 つの、前の値と今の値（画面に出す文字）。 */
export interface RegisterChange {
  /** 表示名（`A`、`A'`、`SP`、`IFF1` など）。 */
  readonly label: string;
  readonly before: string;
  readonly after: string;
}

/** フィールドの値を、種類に合った書き方にする（8bit は 16 進 2 桁、16bit は 4 桁、ほかは 10 進）。 */
function formatFieldValue(key: CpuStateKey, value: number): string {
  switch (CPU_STATE_FIELD_TYPES[key]) {
    case 'u8':
      return hex8(value);
    case 'u16':
      return hex16(value);
    case 'boolean':
    case 'im':
      return String(value);
  }
}

/**
 * 直前の命令で変わったレジスタと、その前後の値（`12 → 13` の形で出すため）。
 *
 * 並びは core の決まった順（主レジスタ、裏レジスタ、16bit、`I`・`R`、割り込みの状態）。
 * `PC` と `R` も、変わっていれば含める。直前の命令が無ければ空。
 */
export function buildRegisterChanges(lastStep: StepResult | undefined): RegisterChange[] {
  return (lastStep?.stateChanges ?? []).map(({ key, oldValue, newValue }) => ({
    label: REGISTER_LABELS[key],
    before: formatFieldValue(key, oldValue),
    after: formatFieldValue(key, newValue),
  }));
}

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

const FLAGS = [
  ['S', FLAG_S, '符号（Sign）: 結果の最上位ビットが 1'],
  ['Z', FLAG_Z, 'ゼロ（Zero）: 結果が 0'],
  ['H', FLAG_H, 'ハーフキャリー（Half carry）: 下位 4 ビットからの桁上がり・桁借り（16bit の加算では下位 12 ビットから）'],
  ['P/V', FLAG_PV, 'パリティ / オーバーフロー（Parity / Overflow）'],
  ['N', FLAG_N, '減算（Add / Subtract）: 直前の演算が引き算'],
  ['C', FLAG_C, 'キャリー（Carry）: 最上位ビットからの桁上がり・桁借り'],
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
    { id: 'main', title: '主レジスタ', rows: MAIN_KEYS.map(row8) },
    { id: 'shadow', title: '裏レジスタ', rows: SHADOW_KEYS.map(row8) },
    { id: 'wide', title: '16bit', rows: [...PAIRS.map(pairRow), ...WIDE_KEYS.map(row16)] },
    { id: 'special', title: '割り込み・リフレッシュ', rows: SPECIAL_KEYS.map(row8) },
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
    item('IFF1', flag(cpu.IFF1), '割り込みの許可。1 のとき INT を受け付ける（EI で 1、DI と受け付けで 0）'),
    item('IFF2', flag(cpu.IFF2), 'IFF1 の控え。NMI の処理から RETN で戻るときに IFF1 へ戻す'),
    item('IM', String(cpu.IM), '割り込みモード。IM 1 は 0x0038 へ、IM 2 は I と表から飛び先を決める'),
    item('halted', flag(cpu.halted), 'HALT で停止している。割り込みを受け付けると解除される'),
    {
      label: INT_LINE_LABEL,
      text: flag(interruptRequested),
      changed: false,
      description: 'INT の線が有効（UART の受信割り込みを許可していて、受信した文字が残っている）',
    },
    item('eiDelay', flag(cpu.eiDelay), 'EI の直後の 1 命令のあいだ 1。そのあいだは INT を受け付けない'),
    item('nmiPending', flag(cpu.nmiPending), 'NMI の控え。次のステップで受け付ける（このボードに発生元は無い）'),
  ];
}

/** フラグのバッジ。F レジスタの上位ビットから `S Z H P/V N C` の順。 */
export function buildFlagBadges(
  cpu: Readonly<CpuState>,
  lastStep: StepResult | undefined,
): FlagBadge[] {
  const changedFlags = lastStep?.changedFlags ?? 0;
  return FLAGS.map(([name, mask, description]) => ({
    name,
    description,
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

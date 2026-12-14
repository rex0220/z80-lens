// レジスタとフラグの表示内容を、スナップショットから組み立てる。
//
// 何を・どの順に・どれを強調して出すかをここで決め、コンポーネントは並べるだけにする
// （React に依存しないので、Node.js 上で直接テストできる）。

import {
  FLAG_C,
  FLAG_H,
  FLAG_N,
  FLAG_PV,
  FLAG_S,
  FLAG_Z,
  REGISTER_LABELS,
} from '../../core';
import type { CpuState, CpuStateKey, StepResult } from '../../core';

/** レジスタ 1 行。 */
export interface RegisterRow {
  /** 表示名（`A`、`A'`、`BC`、`SP` など）。 */
  readonly label: string;
  /** ビット幅。 */
  readonly bits: 8 | 16;
  readonly value: number;
  /** 直前の命令で値が変わった。 */
  readonly changed: boolean;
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

/** レジスタの表示。主レジスタ、裏レジスタ、16bit、特殊の順。 */
export function buildRegisterGroups(
  cpu: Readonly<CpuState>,
  lastStep: StepResult | undefined,
): RegisterGroup[] {
  const changed = changedKeys(lastStep);
  const row8 = (key: (typeof MAIN_KEYS | typeof SHADOW_KEYS | typeof SPECIAL_KEYS)[number]) => ({
    label: REGISTER_LABELS[key],
    bits: 8 as const,
    value: cpu[key] & 0xFF,
    changed: changed.has(key),
  });
  const row16 = (key: (typeof WIDE_KEYS)[number]) => ({
    label: REGISTER_LABELS[key],
    bits: 16 as const,
    value: cpu[key] & 0xFFFF,
    changed: changed.has(key),
  });
  const pairRow = ([label, high, low]: (typeof PAIRS)[number]) => ({
    label,
    bits: 16 as const,
    value: ((cpu[high] & 0xFF) << 8) | (cpu[low] & 0xFF),
    changed: changed.has(high) || changed.has(low),
  });

  return [
    { id: 'main', title: '主レジスタ', rows: MAIN_KEYS.map(row8) },
    { id: 'shadow', title: '裏レジスタ', rows: SHADOW_KEYS.map(row8) },
    { id: 'wide', title: '16bit', rows: [...PAIRS.map(pairRow), ...WIDE_KEYS.map(row16)] },
    { id: 'special', title: '割り込み・リフレッシュ', rows: SPECIAL_KEYS.map(row8) },
  ];
}

/** `IFF1` / `IFF2` / `IM` / `HALT` の表示。 */
export function buildStatusItems(
  cpu: Readonly<CpuState>,
  lastStep: StepResult | undefined,
): StatusItem[] {
  const changed = changedKeys(lastStep);
  const flag = (value: boolean): string => (value ? '1' : '0');
  return [
    { label: REGISTER_LABELS.IFF1, text: flag(cpu.IFF1), changed: changed.has('IFF1') },
    { label: REGISTER_LABELS.IFF2, text: flag(cpu.IFF2), changed: changed.has('IFF2') },
    { label: REGISTER_LABELS.IM, text: String(cpu.IM), changed: changed.has('IM') },
    { label: REGISTER_LABELS.halted, text: flag(cpu.halted), changed: changed.has('halted') },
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

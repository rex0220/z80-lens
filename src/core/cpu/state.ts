// Z80 CPU の状態（レジスタと割り込み関連のフラグ）。
//
// 状態は素のオブジェクトで持つ。8bit のフィールドには 0x00–0xFF、16bit のフィールドには
// 0x0000–0xFFFF の整数だけを入れること（書き込む側が `& 0xFF` / `& 0xFFFF` でマスクする）。

/**
 * CPU の全状態。フィールド名は Z80 マニュアルのレジスタ名に合わせる。
 *
 * 裏レジスタ（`A'` など）は、識別子に `'` が使えないため末尾を `_` にしている。
 * 表示用の名前は `REGISTER_LABELS` で得られる。
 */
export interface CpuState {
  // 主レジスタ（8bit）
  A: number;
  F: number;
  B: number;
  C: number;
  D: number;
  E: number;
  H: number;
  L: number;

  // 裏レジスタ（8bit）
  A_: number;
  F_: number;
  B_: number;
  C_: number;
  D_: number;
  E_: number;
  H_: number;
  L_: number;

  // インデックスレジスタ・スタックポインタ・プログラムカウンタ（16bit）
  IX: number;
  IY: number;
  SP: number;
  PC: number;

  /** 割り込みベクタレジスタ（8bit）。 */
  I: number;
  /** リフレッシュレジスタ（8bit）。オペコードフェッチごとに下位 7bit だけが進む。 */
  R: number;

  /** 割り込み許可フリップフロップ。 */
  IFF1: boolean;
  IFF2: boolean;
  /** 割り込みモード。 */
  IM: 0 | 1 | 2;

  /** `HALT` による停止状態。 */
  halted: boolean;
}

export type CpuStateKey = keyof CpuState;

/** `CpuState` の全フィールド名。表示や差分の計算で使う、決まった順序の一覧。 */
export const CPU_STATE_KEYS: readonly CpuStateKey[] = Object.freeze([
  'A',
  'F',
  'B',
  'C',
  'D',
  'E',
  'H',
  'L',
  'A_',
  'F_',
  'B_',
  'C_',
  'D_',
  'E_',
  'H_',
  'L_',
  'IX',
  'IY',
  'SP',
  'PC',
  'I',
  'R',
  'IFF1',
  'IFF2',
  'IM',
  'halted',
] as const);

/** フィールド名から表示用の名前への対応（`A_` → `A'`）。 */
export const REGISTER_LABELS: Readonly<Record<CpuStateKey, string>> = Object.freeze({
  A: 'A',
  F: 'F',
  B: 'B',
  C: 'C',
  D: 'D',
  E: 'E',
  H: 'H',
  L: 'L',
  A_: "A'",
  F_: "F'",
  B_: "B'",
  C_: "C'",
  D_: "D'",
  E_: "E'",
  H_: "H'",
  L_: "L'",
  IX: 'IX',
  IY: 'IY',
  SP: 'SP',
  PC: 'PC',
  I: 'I',
  R: 'R',
  IFF1: 'IFF1',
  IFF2: 'IFF2',
  IM: 'IM',
  halted: 'HALT',
});

/**
 * リセット直後の状態を作る。
 *
 * `PC`・`SP`・`AF`・`I`・`R`・`IFF1`・`IFF2`・`IM` は実機のリセットに合わせた値。
 * 実機で不定の残り（`B`〜`L`、裏レジスタ、`IX`、`IY`）は、再現性のため 0 にする。
 */
export function createResetState(): CpuState {
  return {
    A: 0xFF,
    F: 0xFF,
    B: 0x00,
    C: 0x00,
    D: 0x00,
    E: 0x00,
    H: 0x00,
    L: 0x00,
    A_: 0x00,
    F_: 0x00,
    B_: 0x00,
    C_: 0x00,
    D_: 0x00,
    E_: 0x00,
    H_: 0x00,
    L_: 0x00,
    IX: 0x0000,
    IY: 0x0000,
    SP: 0xFFFF,
    PC: 0x0000,
    I: 0x00,
    R: 0x00,
    IFF1: false,
    IFF2: false,
    IM: 0,
    halted: false,
  };
}

// ---------------------------------------------------------------------------
// レジスタペア
//
// BC・DE・HL・AF は状態として持たず、8bit の 2 本から組み立てる。
// 名前の 1 文字目が上位バイト、2 文字目が下位バイト。
// ---------------------------------------------------------------------------

export function getAF(state: CpuState): number {
  return (state.A << 8) | state.F;
}

export function setAF(state: CpuState, value: number): void {
  state.A = (value >> 8) & 0xFF;
  state.F = value & 0xFF;
}

export function getBC(state: CpuState): number {
  return (state.B << 8) | state.C;
}

export function setBC(state: CpuState, value: number): void {
  state.B = (value >> 8) & 0xFF;
  state.C = value & 0xFF;
}

export function getDE(state: CpuState): number {
  return (state.D << 8) | state.E;
}

export function setDE(state: CpuState, value: number): void {
  state.D = (value >> 8) & 0xFF;
  state.E = value & 0xFF;
}

export function getHL(state: CpuState): number {
  return (state.H << 8) | state.L;
}

export function setHL(state: CpuState, value: number): void {
  state.H = (value >> 8) & 0xFF;
  state.L = value & 0xFF;
}

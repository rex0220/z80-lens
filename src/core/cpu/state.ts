// Z80 CPU の状態（レジスタと、割り込みまわりの状態）。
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

  /**
   * 直前に実行した命令が `EI` だった。真のあいだ（次の 1 命令が終わるまで）、INT を受け付けない。
   * 次の命令を実行したとき・割り込みを受け付けたときに偽へ戻る。
   */
  eiDelay: boolean;
  /**
   * NMI の控え（`Z80Cpu.requestNmi()` で立つ）。次のステップで受け付けて、偽へ戻る。
   */
  nmiPending: boolean;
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
  'eiDelay',
  'nmiPending',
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
  eiDelay: 'EI delay',
  nmiPending: 'NMI pending',
});

/**
 * フィールドに入る値の種類。
 *
 * - `'u8'`: 0x00–0xFF の整数 / `'u16'`: 0x0000–0xFFFF の整数
 * - `'boolean'`: 真偽値 / `'im'`: 割り込みモード（0・1・2）
 */
export type CpuStateFieldType = 'u8' | 'u16' | 'boolean' | 'im';

export const CPU_STATE_FIELD_TYPES: Readonly<Record<CpuStateKey, CpuStateFieldType>> =
  Object.freeze({
    A: 'u8',
    F: 'u8',
    B: 'u8',
    C: 'u8',
    D: 'u8',
    E: 'u8',
    H: 'u8',
    L: 'u8',
    A_: 'u8',
    F_: 'u8',
    B_: 'u8',
    C_: 'u8',
    D_: 'u8',
    E_: 'u8',
    H_: 'u8',
    L_: 'u8',
    IX: 'u16',
    IY: 'u16',
    SP: 'u16',
    PC: 'u16',
    I: 'u8',
    R: 'u8',
    IFF1: 'boolean',
    IFF2: 'boolean',
    IM: 'im',
    halted: 'boolean',
    eiDelay: 'boolean',
    nmiPending: 'boolean',
  });

function isCpuStateKey(key: string): key is CpuStateKey {
  return Object.hasOwn(CPU_STATE_FIELD_TYPES, key);
}

/**
 * `key` が `CpuState` のフィールドで、`value` がそこに入れてよい値であることを確かめる。
 *
 * @throws フィールド名が存在しない、型が違う（`TypeError`）、範囲外（`RangeError`）の場合。
 */
export function assertValidStateValue(key: string, value: unknown): void {
  if (!isCpuStateKey(key)) {
    throw new TypeError(`Unknown CPU state field: ${key}`);
  }
  const fieldType = CPU_STATE_FIELD_TYPES[key];
  if (fieldType === 'boolean') {
    if (typeof value !== 'boolean') {
      throw new TypeError(`CPU state field ${key} must be a boolean: ${String(value)}`);
    }
    return;
  }
  if (typeof value !== 'number') {
    throw new TypeError(`CPU state field ${key} must be a number: ${String(value)}`);
  }
  const max = fieldType === 'u8' ? 0xFF : fieldType === 'u16' ? 0xFFFF : 2;
  if (!Number.isInteger(value) || value < 0 || value > max) {
    throw new RangeError(`CPU state field ${key} must be an integer in 0-${max}: ${value}`);
  }
}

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
    eiDelay: false,
    nmiPending: false,
  };
}

// ---------------------------------------------------------------------------
// 型付き配列への詰め込み
//
// 1 命令ごとの記録（実行前の状態）は、オブジェクトを作らずに型付き配列へ書く。
// 並びは `CPU_STATE_KEYS` と同じで、真偽値は 0 / 1 にする。
// ---------------------------------------------------------------------------

/** 詰めた状態 1 つぶんの要素数（`CPU_STATE_KEYS` の数）。 */
export const PACKED_STATE_LENGTH = CPU_STATE_KEYS.length;

/**
 * 状態を、`target` の `offset` から `PACKED_STATE_LENGTH` 個の要素へ書く。
 *
 * 1 命令ごとに呼ぶので、`CPU_STATE_KEYS` を回さずに 1 フィールドずつ書いている。
 * 並びが `CPU_STATE_KEYS` と一致することは、テストで確かめている。
 */
export function packState(state: Readonly<CpuState>, target: Uint16Array, offset: number): void {
  target[offset] = state.A;
  target[offset + 1] = state.F;
  target[offset + 2] = state.B;
  target[offset + 3] = state.C;
  target[offset + 4] = state.D;
  target[offset + 5] = state.E;
  target[offset + 6] = state.H;
  target[offset + 7] = state.L;
  target[offset + 8] = state.A_;
  target[offset + 9] = state.F_;
  target[offset + 10] = state.B_;
  target[offset + 11] = state.C_;
  target[offset + 12] = state.D_;
  target[offset + 13] = state.E_;
  target[offset + 14] = state.H_;
  target[offset + 15] = state.L_;
  target[offset + 16] = state.IX;
  target[offset + 17] = state.IY;
  target[offset + 18] = state.SP;
  target[offset + 19] = state.PC;
  target[offset + 20] = state.I;
  target[offset + 21] = state.R;
  target[offset + 22] = state.IFF1 ? 1 : 0;
  target[offset + 23] = state.IFF2 ? 1 : 0;
  target[offset + 24] = state.IM;
  target[offset + 25] = state.halted ? 1 : 0;
  target[offset + 26] = state.eiDelay ? 1 : 0;
  target[offset + 27] = state.nmiPending ? 1 : 0;
}

/**
 * `packState` で詰めた状態を、`target` へ書き戻す。
 *
 * 配列の中身は検査しない。フィールドの幅だけは守る（8bit のフィールドは下位 8bit、
 * 真偽値は 0 かどうか、`IM` は 1・2 以外なら 0）。
 */
export function unpackState(source: Uint16Array, offset: number, target: CpuState): void {
  target.A = (source[offset] ?? 0) & 0xFF;
  target.F = (source[offset + 1] ?? 0) & 0xFF;
  target.B = (source[offset + 2] ?? 0) & 0xFF;
  target.C = (source[offset + 3] ?? 0) & 0xFF;
  target.D = (source[offset + 4] ?? 0) & 0xFF;
  target.E = (source[offset + 5] ?? 0) & 0xFF;
  target.H = (source[offset + 6] ?? 0) & 0xFF;
  target.L = (source[offset + 7] ?? 0) & 0xFF;
  target.A_ = (source[offset + 8] ?? 0) & 0xFF;
  target.F_ = (source[offset + 9] ?? 0) & 0xFF;
  target.B_ = (source[offset + 10] ?? 0) & 0xFF;
  target.C_ = (source[offset + 11] ?? 0) & 0xFF;
  target.D_ = (source[offset + 12] ?? 0) & 0xFF;
  target.E_ = (source[offset + 13] ?? 0) & 0xFF;
  target.H_ = (source[offset + 14] ?? 0) & 0xFF;
  target.L_ = (source[offset + 15] ?? 0) & 0xFF;
  target.IX = source[offset + 16] ?? 0;
  target.IY = source[offset + 17] ?? 0;
  target.SP = source[offset + 18] ?? 0;
  target.PC = source[offset + 19] ?? 0;
  target.I = (source[offset + 20] ?? 0) & 0xFF;
  target.R = (source[offset + 21] ?? 0) & 0xFF;
  target.IFF1 = (source[offset + 22] ?? 0) !== 0;
  target.IFF2 = (source[offset + 23] ?? 0) !== 0;
  const im = source[offset + 24];
  target.IM = im === 1 ? 1 : im === 2 ? 2 : 0;
  target.halted = (source[offset + 25] ?? 0) !== 0;
  target.eiDelay = (source[offset + 26] ?? 0) !== 0;
  target.nmiPending = (source[offset + 27] ?? 0) !== 0;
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

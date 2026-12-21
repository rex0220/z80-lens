// 命令の解説とデータの流れの型（docs/architecture.md S2b-3 (b)）。
//
// 言語によらない構造化データだけを持つ。自然言語の文は、UI（src/ui/model/）が辞書から作る。

import type { Condition, InterruptKind, MemoryWriteStatus } from '../core';

/** レジスタの名前（表示の名前と同じ。裏レジスタは `'` 付き）。 */
export type RegisterName =
  | 'A'
  | 'F'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'H'
  | 'L'
  | 'IXH'
  | 'IXL'
  | 'IYH'
  | 'IYL'
  | 'I'
  | 'R'
  | 'AF'
  | 'BC'
  | 'DE'
  | 'HL'
  | 'IX'
  | 'IY'
  | 'SP'
  | 'PC'
  | "AF'"
  | "BC'"
  | "DE'"
  | "HL'";

/** レジスタのほかの、CPU の状態（割り込みまわりと停止）。 */
export type CpuFlagName = 'IFF1' | 'IFF2' | 'IM' | 'halted';

/** メモリの番地の領域（ボードのメモリの割り当て）。 */
export type MemoryArea = 'rom' | 'ram' | 'unmapped';

/** I/O のポートにつながっている機器。 */
export type PortDevice =
  | 'uart-data'
  /** UART のステータス（ポート 0x01 から読む）。 */
  | 'uart-status'
  /** UART の制御レジスタ（ポート 0x01 へ書く。読むとステータス）。 */
  | 'uart-control'
  | 'led'
  | 'dip-switch'
  | 'seven-segment'
  /** キー入力（ポート 0x20 から読む。Stage 3a。標準モードだけ）。 */
  | 'key-input'
  /** 仮想ディスクのドライブ・トラック・セクタのレジスタ（ポート 0x30〜0x32。Stage 3b。CP/M モードだけ）。 */
  | 'disk-drive'
  | 'disk-track'
  | 'disk-sector'
  /** 仮想ディスクのステータス（ポート 0x33 から読む）。 */
  | 'disk-status'
  /** 仮想ディスクのコマンド（ポート 0x33 へ書く）。 */
  | 'disk-command'
  /** 仮想ディスクのデータ（ポート 0x34。128 バイトのバッファを 1 バイトずつ）。 */
  | 'disk-data'
  /** HostFS のコマンド（ポート 0x40 へ書く。Stage 4b。lrexos モードだけ）。 */
  | 'hostfs-command'
  /** HostFS の状態（ポート 0x40 から読む）。 */
  | 'hostfs-status'
  /** HostFS の、直前のコマンドの誤りの番号（ポート 0x41）。 */
  | 'hostfs-error'
  /** HostFS のデータ（ポート 0x42。256 バイトまでのバッファを 1 バイトずつ）。 */
  | 'hostfs-data'
  /** HostFS のハンドル（ポート 0x43）。 */
  | 'hostfs-handle'
  /** HostFS の長さ（ポート 0x44〜0x45。下位・上位）。 */
  | 'hostfs-length'
  /** HostFS の引数（ポート 0x46〜0x49。ビット 0〜7 から順に）。 */
  | 'hostfs-argument'
  /** HostFS の予約のポート（0x4A〜0x4F。読むと 0x00、書いても無視する）。 */
  | 'hostfs-reserved'
  | 'none';

/**
 * lrexos モードの番地の領域（LrexOS の設計書 2.1 の表。docs/architecture.md S4b-7）。画面に出す名前だけで、
 * ボードのメモリの割り当て（全部 RAM）は変えない。
 */
export type LrexosRegion =
  /** 0x0000〜0x00FF: 0 ページ（入口の表）。 */
  | 'zero-page'
  /** 0x0100〜0x9FFF: アプリの領域。 */
  | 'application'
  /** 0xA000〜0xEFFF: OS のコードと定数。 */
  | 'os-code'
  /** 0xF000〜0xFBFF: OS の変数とバッファ。 */
  | 'os-data'
  /** 0xFC00〜0xFFFF: OS のスタック。 */
  | 'os-stack';

/** 番地の領域の表の 1 行（`start` から `end` まで。どちらも含む）。 */
export interface RegionRange<Name extends string> {
  readonly name: Name;
  readonly start: number;
  readonly end: number;
}

/** 番地の決め方。 */
export type AddressSource =
  /** レジスタの値（`(HL)`、`(IX+d)`、スタックの `SP` など）。`displacement` は `(IX+d)` / `(IY+d)` の変位。 */
  | {
      readonly kind: 'register';
      readonly register: 'BC' | 'DE' | 'HL' | 'SP' | 'IX' | 'IY';
      readonly base: number;
      readonly displacement: number | undefined;
    }
  /** 命令の中の番地（`(nn)`）。 */
  | { readonly kind: 'immediate' }
  /** IM 2 の割り込みの表（`I` × 256 + データバスの値）。 */
  | { readonly kind: 'interrupt-table'; readonly i: number; readonly busValue: number };

/** 値のある場所。 */
export type Place =
  | { readonly kind: 'register'; readonly name: RegisterName }
  | { readonly kind: 'cpu-state'; readonly name: CpuFlagName }
  | {
      readonly kind: 'memory';
      /** 16bit の値では、下位バイトの番地（上位バイトは次の番地）。 */
      readonly address: number;
      readonly area: MemoryArea;
      readonly source: AddressSource;
    }
  | {
      readonly kind: 'io';
      readonly port: number;
      readonly device: PortDevice;
      /** ポートの番号の決め方: 命令の中の値（`(n)`）か、`C` レジスタ（`(C)`）。 */
      readonly source: 'immediate' | 'C';
    }
  /** 命令の中の即値。 */
  | { readonly kind: 'immediate' };

/** 読んだ値（演算・転送の元）。 */
export interface ValueRead {
  readonly place: Place;
  readonly value: number;
  readonly width: 8 | 16;
}

/** メモリの 1 バイトへの書き込み（書き込みの記録の 1 つ）。 */
export interface ByteWrite {
  readonly address: number;
  readonly area: MemoryArea;
  readonly oldValue: number;
  /** 書こうとした値。 */
  readonly newValue: number;
  readonly status: MemoryWriteStatus;
}

/** 書いた値（書き先）。 */
export interface ValueWrite {
  readonly place: Place;
  /** 書く前の値。I/O のポートへの出力では undefined（ポートは値を持たない）。 */
  readonly oldValue: number | undefined;
  /** 書こうとした値。ROM への書き込みでは、メモリは `oldValue` のまま（`writeStatus`）。 */
  readonly newValue: number;
  readonly width: 8 | 16;
  /**
   * メモリへの書き込みのとき、書けたか。ほかでは undefined。16bit は、2 バイトとも書けたときだけ `'written'`、
   * そうでなければ、書けなかった最初のバイト（下位から）の理由。
   */
  readonly writeStatus: MemoryWriteStatus | undefined;
  /**
   * メモリへの書き込みのとき、バイトごとの書き込み（下位のバイトから。16bit は 2 つ）。ほかでは undefined。
   * 16bit の値が ROM と RAM の境目（`0x3FFF`→`0x4000`、`0xFFFF`→`0x0000`）をまたぐと、片方のバイトだけが書ける。
   */
  readonly bytes: readonly ByteWrite[] | undefined;
}

/** 解説の文の型を選ぶ単位（S2b-3 (c) の表）。 */
export type InstructionGroup =
  | 'load8'
  | 'load16'
  | 'load-special'
  | 'stack'
  | 'exchange'
  | 'alu8'
  | 'incdec8'
  | 'alu16'
  | 'incdec16'
  | 'accumulator'
  | 'rotate-a'
  | 'rotate-shift'
  | 'rotate-digit'
  | 'bit-test'
  | 'bit-change'
  | 'jump'
  | 'djnz'
  | 'call-return'
  | 'io'
  | 'block'
  | 'control';

/** 命令の名前（ニーモニックの名前の小文字）。 */
export type Operation =
  | 'adc'
  | 'add'
  | 'and'
  | 'bit'
  | 'call'
  | 'ccf'
  | 'cp'
  | 'cpd'
  | 'cpdr'
  | 'cpi'
  | 'cpir'
  | 'cpl'
  | 'daa'
  | 'dec'
  | 'di'
  | 'djnz'
  | 'ei'
  | 'ex'
  | 'exx'
  | 'halt'
  | 'im'
  | 'in'
  | 'inc'
  | 'ind'
  | 'indr'
  | 'ini'
  | 'inir'
  | 'jp'
  | 'jr'
  | 'ld'
  | 'ldd'
  | 'lddr'
  | 'ldi'
  | 'ldir'
  | 'neg'
  | 'nop'
  | 'or'
  | 'otdr'
  | 'otir'
  | 'out'
  | 'outd'
  | 'outi'
  | 'pop'
  | 'push'
  | 'res'
  | 'ret'
  | 'reti'
  | 'retn'
  | 'rl'
  | 'rla'
  | 'rlc'
  | 'rlca'
  | 'rld'
  | 'rr'
  | 'rra'
  | 'rrc'
  | 'rrca'
  | 'rrd'
  | 'rst'
  | 'sbc'
  | 'scf'
  | 'set'
  | 'sla'
  | 'sll'
  | 'sra'
  | 'srl'
  | 'sub'
  | 'xor';

/** 分岐とくり返しの結果。 */
export type BranchOutcome =
  /** `JP`・`JR`・`CALL`・`RET`・`RST`。`condition` が undefined なら条件なし。 */
  | {
      readonly kind: 'jump';
      readonly condition: Condition | undefined;
      readonly taken: boolean;
      /** 成立したときの飛び先。条件つきの `RET` が成立しなかったときは undefined（戻り先を読んでいない）。 */
      readonly target: number | undefined;
    }
  /** `DJNZ`。`counter` は 1 減らした後の `B`。 */
  | { readonly kind: 'djnz'; readonly counter: number; readonly taken: boolean; readonly target: number }
  /**
   * ブロック命令の 1 回ぶん。`counter` は 1 減らした後の `BC`（`INI` などは `B`）。
   * `found` は比較（`CPI` など）で一致したか。`repeating` はくり返す形で、まだ続けるか（`PC` を戻した）。
   */
  | {
      readonly kind: 'repeat';
      readonly counterRegister: 'BC' | 'B';
      readonly counter: number;
      readonly found: boolean | undefined;
      readonly repeats: boolean;
      readonly repeating: boolean;
    };

/** フラグの名前（ビット 3・5 は扱わない）。 */
export type FlagName = 'S' | 'Z' | 'H' | 'PV' | 'N' | 'C';

/** フラグがその値になった理由（S2b-3 (d)）。 */
export type FlagReason =
  /** 結果の最上位ビット。 */
  | 'sign'
  /** 結果が 0 か。 */
  | 'zero'
  /** ビット 3 から（16bit はビット 11 から）の桁上がり。 */
  | 'half-carry'
  /** ビット 3 から（16bit はビット 11 から）の桁借り。 */
  | 'half-borrow'
  /** 符号つきで範囲を越えたか。 */
  | 'overflow'
  /** 結果の 1 のビットが偶数個か。 */
  | 'parity'
  /** 最上位ビットからの桁上がり。 */
  | 'carry'
  /** 最上位ビットからの桁借り。 */
  | 'borrow'
  /** ローテート・シフトで押し出されたビット。 */
  | 'shifted-out'
  /** 命令が 1 にする。 */
  | 'fixed-set'
  /** 命令が 0 にする。 */
  | 'fixed-reset'
  /** 前の値を反転した（`CCF` の `C`）。 */
  | 'complemented'
  /** 前の `C` を写した（`CCF` の `H`）。 */
  | 'copied-carry'
  /** `IFF2` を写した（`LD A,I`・`LD A,R` の `P/V`）。 */
  | 'copied-iff2'
  /** `BC` がまだ 0 でないか（ブロックの転送と比較の `P/V`）。 */
  | 'counter-not-zero'
  /** `B` が 0 になったか（ブロックの入出力の `Z`）。 */
  | 'counter-zero'
  /** 調べたビットが 0 か（`BIT` の `Z`）。 */
  | 'bit-zero'
  /** `DAA` の補正のしかた。 */
  | 'daa-adjust'
  /** マニュアルが値を決めていない（この CPU は実機と同じ値にする。`BIT` の `S`・`P/V`）。 */
  | 'unspecified'
  /** スタックから `F` へ読み込んだ（`POP AF`）。 */
  | 'loaded'
  /** 裏の `F'` と入れ替えた（`EX AF,AF'`）。 */
  | 'exchanged'
  /** 条件の判定に使った（`role: 'used'`）。 */
  | 'condition'
  /** 演算の入力として使った（`ADC` の `C` など。`role: 'used'`）。 */
  | 'operand';

export interface FlagExplanation {
  readonly flag: FlagName;
  /** `role` が `'set'` なら実行後の値、`'used'` なら実行前の値。 */
  readonly value: 0 | 1;
  /** 実行の前と後で値が変わったか。 */
  readonly changed: boolean;
  /** `'set'`: 命令が決めた。`'used'`: 判定・演算に使った。 */
  readonly role: 'set' | 'used';
  readonly reason: FlagReason;
}

/** 図の箱と、その中の場所。 */
export type FlowNode =
  | { readonly kind: 'register'; readonly name: RegisterName }
  | { readonly kind: 'memory'; readonly address: number; readonly area: MemoryArea }
  | { readonly kind: 'io'; readonly port: number; readonly device: PortDevice }
  | { readonly kind: 'alu' }
  | { readonly kind: 'flags' }
  | { readonly kind: 'control' }
  | { readonly kind: 'interrupt'; readonly interrupt: InterruptKind };

/** 矢印の役目。 */
export type FlowRole =
  /** 命令の取り出し（メモリ → 制御部）。 */
  | 'fetch'
  /** そのままの転送。 */
  | 'transfer'
  /** 演算の入力（→ ALU）。 */
  | 'operand'
  /** 演算の結果（ALU →）。 */
  | 'result'
  /** 条件の判定（フラグ・`B` → 制御部）。 */
  | 'condition'
  /** `PC` を書き換える（制御部 → `PC` など）。 */
  | 'jump'
  /** スタックへ積む・スタックから戻す。 */
  | 'stack'
  /** IM 2 の割り込みの表から飛び先を読む。 */
  | 'vector'
  /** 入れ替え（両向き）。 */
  | 'exchange';

/** 図の矢印 1 本。 */
export interface DataFlow {
  readonly from: FlowNode;
  readonly to: FlowNode;
  readonly value: number;
  readonly width: 8 | 16;
  readonly role: FlowRole;
}

/**
 * CP/M モードの BDOS の呼び出し（`CALL 0x0005`。docs/architecture.md S3c-4）。
 */
export interface BdosCall {
  /** 機能の番号（実行の前の `C`）。 */
  readonly number: number;
  /** 機能の名前（英語。`Print String` など）。Z80 Lens DOS に無い番号では undefined。 */
  readonly name: string | undefined;
}

export interface InstructionExplanation {
  /** 逆アセンブルの文（`ADD A,(IX+0x05)`）。 */
  readonly text: string;
  /** 表のニーモニック（`ADD A,(IX+d)`）。 */
  readonly mnemonic: string;
  readonly group: InstructionGroup;
  readonly operation: Operation;
  readonly branch: BranchOutcome | undefined;
  /**
   * BDOS の呼び出しなら、その機能。CP/M モードで、`CALL` が実際に `0x0005` を呼んだときだけ
   * （標準モードと、ほかの命令では undefined）。
   */
  readonly bdos: BdosCall | undefined;
}

export interface InterruptExplanation {
  readonly interrupt: InterruptKind;
  /** INT のモード（実行前の `IM`）。NMI では undefined。 */
  readonly mode: 0 | 1 | 2 | undefined;
  /** スタックへ積んだ戻り先。 */
  readonly returnAddress: number;
  /** 割り込みの処理の先頭（実行後の `PC`）。 */
  readonly target: number;
  /** データバスの値（INT の IM 0・IM 2）。 */
  readonly busValue: number | undefined;
  /** 受け付ける前に `HALT` で止まっていたか。 */
  readonly wasHalted: boolean;
}

/** 今の状態へ着いた 1 ステップの説明。 */
export interface StepExplanation {
  readonly kind: 'instruction' | 'interrupt' | 'halted' | 'unimplemented';
  /** `step.pc`。命令なら先頭の番地、割り込みの受け付けなら積んだ戻り先。 */
  readonly address: number;
  readonly bytes: readonly number[];
  readonly tStates: number;
  /** `kind` が `'instruction'` のとき。 */
  readonly instruction: InstructionExplanation | undefined;
  /** `kind` が `'interrupt'` のとき。 */
  readonly interrupt: InterruptExplanation | undefined;
  /** 演算・転送の元。 */
  readonly inputs: readonly ValueRead[];
  /** 書き先（変わった状態。停止中の 1 サイクルでは `R`）。 */
  readonly outputs: readonly ValueWrite[];
  /** 図の矢印。起きた順。 */
  readonly flows: readonly DataFlow[];
  /** S Z H P/V N C のうち、命令が決めたものと、判定・演算に使ったもの。 */
  readonly flags: readonly FlagExplanation[];
}

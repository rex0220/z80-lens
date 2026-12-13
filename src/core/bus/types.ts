// バス層のインターフェース。
//
// CPU コアはこの 2 つのインターフェースだけを通してメモリと I/O に触れ、
// 具体的な実装（MappedMemory、PortIOBus、個々のデバイス）を知らない。

/** メモリ空間の大きさ（64KB）。アドレスは 0x0000–0xFFFF。 */
export const MEMORY_SIZE = 0x10000;

/** I/O ポートの数。ポート番号は 0x00–0xFF。 */
export const IO_PORT_COUNT = 0x100;

/** 何も割り当てられていないアドレス・ポートを読んだときに返る値。 */
export const UNMAPPED_READ_VALUE = 0xFF;

/**
 * メモリ書き込みの結果。`'written'` 以外はメモリの内容が変わっていない。
 *
 * - `'written'`: RAM に書き込んだ
 * - `'rom-protected'`: ROM 領域だったので書き込みを無視した
 * - `'unmapped'`: 何も割り当てられていない領域だったので書き込みを無視した
 */
export type MemoryWriteStatus = 'written' | 'rom-protected' | 'unmapped';

export interface MemoryBus {
  /** CPU からの読み出し。`address` は 0x0000–0xFFFF、戻り値は 0x00–0xFF。 */
  read(address: number): number;

  /** CPU からの書き込み。ROM と未割り当て領域では何も書かず、その旨を返す。 */
  write(address: number, value: number): MemoryWriteStatus;

  /**
   * 副作用のない読み出し。デバッガ・逆アセンブラ・メモリダンプ・履歴記録用。
   *
   * 読むだけで状態が変わるデバイスをメモリ空間に置いた場合でも、`peek` は状態を変えない。
   */
  peek(address: number): number;
}

export interface IOBus {
  /** `port` は 0x00–0xFF、戻り値は 0x00–0xFF。 */
  read(port: number): number;

  write(port: number, value: number): void;
}

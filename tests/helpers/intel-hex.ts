// テストで使う Intel HEX の書き出し（docs/architecture.md S2c1-8）。
//
// 読み込み（src/loader/）とは別に書く。チェックサムは、全部のバイトの和の下位 8 ビットが 0 になる値。

/** 1 つのレコードの行（`:` から、チェックサムまで。大文字の 16 進）。 */
export function hexRecord(type: number, offset: number, data: readonly number[]): string {
  const bytes = [data.length & 0xFF, (offset >> 8) & 0xFF, offset & 0xFF, type & 0xFF, ...data.map((byte) => byte & 0xFF)];
  const sum = bytes.reduce((total, byte) => total + byte, 0);
  bytes.push((0x100 - (sum & 0xFF)) & 0xFF);
  return `:${bytes.map((byte) => byte.toString(16).toUpperCase().padStart(2, '0')).join('')}`;
}

/** データのレコード。 */
export function dataRecord(offset: number, data: readonly number[]): string {
  return hexRecord(0x00, offset, data);
}

/** 終わりのレコード。 */
export const EOF_RECORD = ':00000001FF';

/** 2 バイトの値（上位が先）のレコード（`02`・`04`）。 */
export function wordRecord(type: 0x02 | 0x04, value: number): string {
  return hexRecord(type, 0, [(value >> 8) & 0xFF, value & 0xFF]);
}

/** 開始番地のレコード（`03` は CS と IP、`05` は 32 ビットの値。どちらも上位が先）。 */
export function startRecord(type: 0x03 | 0x05, high: number, low: number): string {
  return hexRecord(type, 0, [(high >> 8) & 0xFF, high & 0xFF, (low >> 8) & 0xFF, low & 0xFF]);
}

export interface WriteSegment {
  readonly address: number;
  readonly bytes: readonly number[];
}

/** `segments` を、`recordSize` バイトごとのデータのレコードに分けた行の並び（終わりのレコードは付けない）。 */
export function dataRecords(segments: readonly WriteSegment[], recordSize = 16): string[] {
  const lines: string[] = [];
  for (const { address, bytes } of segments) {
    for (let index = 0; index < bytes.length; index += recordSize) {
      lines.push(dataRecord(address + index, bytes.slice(index, index + recordSize)));
    }
  }
  return lines;
}

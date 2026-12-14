// 直前の命令が読み書きしたメモリ。メモリダンプとスタックの強調に使う。
//
// StepResult（core が 1 命令ごとに返す記録）から、アドレスごとの「何をしたか」を引けるようにする。

import type { StepResult } from '../../core';
import { hex16, hex8 } from './format';

/**
 * アドレスに対して行ったこと。
 *
 * - `'fetch'`: 命令の取り出し（オペコードと即値）
 * - `'read'`: データの読み出し
 * - `'write'`: 書き込み（メモリが書き換わった）
 * - `'blocked'`: 書き込もうとしたが、ROM や未割り当ての領域なので書き換わらなかった
 */
export type MemoryAccessKind = 'fetch' | 'read' | 'write' | 'blocked';

/**
 * 複数のアクセスを 1 つにまとめるときに、表示に残す順（大きいほうを残す）。
 *
 * まとめるのは、同じアドレスへの複数のアクセスと、スタックの 1 行（2 バイト）。
 * 同じアドレスが「書けた」と「書けなかった」の両方になることは無いので、この 2 つの順が効くのは
 * スタックの行だけ: 片方のバイトだけ書けなかった PUSH（ROM と RAM の境目）を、書けた PUSH と
 * 同じに見せないよう、書けなかったほうを残す。
 */
const PRIORITY: Readonly<Record<MemoryAccessKind, number>> = {
  fetch: 1,
  read: 2,
  write: 3,
  blocked: 4,
};

/** 画面に出す名前。 */
export const MEMORY_ACCESS_LABELS: Readonly<Record<MemoryAccessKind, string>> = {
  fetch: '命令の取り出し',
  read: '読み出し',
  write: '書き込み',
  blocked: '書けなかった書き込み',
};

export type MemoryAccessMap = ReadonlyMap<number, MemoryAccessKind>;

const NO_ACCESS: MemoryAccessMap = new Map();

/** 2 つのうち、表示に残すほう。 */
export function strongerAccess(
  a: MemoryAccessKind | undefined,
  b: MemoryAccessKind | undefined,
): MemoryAccessKind | undefined {
  if (a === undefined) {
    return b;
  }
  if (b === undefined) {
    return a;
  }
  return PRIORITY[b] > PRIORITY[a] ? b : a;
}

/**
 * 直前の命令が触れたアドレスと、そこで行ったこと。
 *
 * 同じアドレスを読んでから書いた場合（`INC (HL)` など）は、書き込みを残す。
 * 直前の命令が無ければ（Reset の直後など）空。
 */
export function buildAccessMap(lastStep: StepResult | undefined): MemoryAccessMap {
  if (lastStep === undefined) {
    return NO_ACCESS;
  }
  const map = new Map<number, MemoryAccessKind>();
  const add = (address: number, kind: MemoryAccessKind): void => {
    const key = address & 0xFFFF;
    const stronger = strongerAccess(map.get(key), kind);
    if (stronger !== undefined) {
      map.set(key, stronger);
    }
  };
  for (const read of lastStep.memoryReads) {
    add(read.address, read.kind === 'fetch' ? 'fetch' : 'read');
  }
  for (const write of lastStep.memoryWrites) {
    add(write.address, write.status === 'written' ? 'write' : 'blocked');
  }
  return map;
}

/** 連続したアドレスの範囲（両端を含む）。 */
export interface AddressRange {
  readonly start: number;
  readonly end: number;
}

/** 種類ごとの、触れたアドレスの範囲（アドレスの昇順）。 */
export type MemoryAccessSummary = Readonly<Record<MemoryAccessKind, readonly AddressRange[]>>;

/** アドレスの一覧（重複なし）を、連続した範囲にまとめる。 */
function toRanges(addresses: readonly number[]): AddressRange[] {
  const sorted = [...addresses].sort((a, b) => a - b);
  const ranges: { start: number; end: number }[] = [];
  for (const address of sorted) {
    const last = ranges.at(-1);
    if (last !== undefined && address === last.end + 1) {
      last.end = address;
    } else {
      ranges.push({ start: address, end: address });
    }
  }
  return ranges;
}

/** 直前の命令のメモリアクセスを、種類ごとの範囲にまとめる（画面に文字で出すため）。 */
export function summarizeAccesses(accessMap: MemoryAccessMap): MemoryAccessSummary {
  const addresses: Record<MemoryAccessKind, number[]> = { fetch: [], read: [], write: [], blocked: [] };
  for (const [address, kind] of accessMap) {
    addresses[kind].push(address);
  }
  return {
    fetch: toRanges(addresses.fetch),
    read: toRanges(addresses.read),
    write: toRanges(addresses.write),
    blocked: toRanges(addresses.blocked),
  };
}

/** 範囲を `4000` または `FFFE–FFFF` の形で表す。 */
export function formatAddressRange(range: AddressRange): string {
  return range.start === range.end ? hex16(range.start) : `${hex16(range.start)}–${hex16(range.end)}`;
}

/**
 * メモリダンプが追いかける場所: 直前の命令が書いた（書こうとした）最初のアドレス。
 * 書き込みが無ければ、データを読んだ最初のアドレス。どちらも無ければ undefined。
 * 命令の取り出しは追わない（毎命令 `PC` の場所へ動いてしまうため）。
 */
export function followTarget(lastStep: StepResult | undefined): number | undefined {
  if (lastStep === undefined) {
    return undefined;
  }
  const write = lastStep.memoryWrites[0];
  if (write !== undefined) {
    return write.address & 0xFFFF;
  }
  const read = lastStep.memoryReads.find(({ kind }) => kind === 'data');
  return read === undefined ? undefined : read.address & 0xFFFF;
}

/** 直前の命令の書き込み 1 回の、前の値と書いた値。 */
export interface WriteDetail {
  readonly address: number;
  /** 書き込む前に、そこにあった値。 */
  readonly oldValue: number;
  /** 書こうとした値。 */
  readonly newValue: number;
  /** メモリが書き換わったか。ROM や未割り当ての領域への書き込みは false。 */
  readonly written: boolean;
  /** 画面に出す文。`FFFE: 00 → 0A`、または `0000: 31 のまま（48 は書けなかった）`。 */
  readonly text: string;
}

/**
 * 直前の命令の書き込みを、起きた順に、前の値と書いた値つきで返す。
 * 書き込みが無ければ（直前の命令が無い場合も）空。
 */
export function buildWriteDetails(lastStep: StepResult | undefined): WriteDetail[] {
  return (lastStep?.memoryWrites ?? []).map(({ address, oldValue, newValue, status }) => {
    const written = status === 'written';
    const where = hex16(address);
    return {
      address: address & 0xFFFF,
      oldValue,
      newValue,
      written,
      text: written
        ? `${where}: ${hex8(oldValue)} → ${hex8(newValue)}`
        : `${where}: ${hex8(oldValue)} のまま（${hex8(newValue)} は書けなかった）`,
    };
  });
}

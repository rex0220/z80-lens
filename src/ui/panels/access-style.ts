import type { MemoryAccessKind } from '../model/memory-access';

/**
 * 直前の命令が読み書きしたバイトの見た目。メモリダンプとスタックで同じものを使う。
 * 色だけに頼らないよう、種類ごとに形（塗り・太字・点線の下線・破線の枠）も変える。
 */
const ACCESS_CLASSES: Readonly<Record<MemoryAccessKind, string>> = {
  fetch: 'underline decoration-mem-read decoration-dotted decoration-2 underline-offset-4',
  read: 'bg-mem-read/30 text-ink',
  write: 'bg-mem-write/45 text-ink font-bold',
  blocked: 'outline-1 -outline-offset-1 outline-dashed outline-mem-write',
};

export function accessClass(access: MemoryAccessKind | undefined): string {
  return access === undefined ? '' : ACCESS_CLASSES[access];
}

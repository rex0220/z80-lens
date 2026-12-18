// CP/M モードの部品を読む（docs/architecture.md S3b-7）。
//
// 部品（OS のイメージと、初期ディスクのもと）は、CP/M モードを選んだときに初めて読む。ここの `import()` で、
// Vite が別のファイルに分ける（始めに読むファイルには入らない。scripts/check-dist.mjs が確かめる）。

import { buildCpmKit } from './model/cpm-kit';
import type { CpmKit } from './model/cpm-kit';

/**
 * 部品を読んで、組み立てる。
 *
 * @throws 読めない場合（オフラインなど）と、部品が壊れている場合（どちらも、返した約束が断られる）。
 */
export async function loadCpmKit(): Promise<CpmKit> {
  const { CPM_PARTS } = await import('../roms/cpm');
  return buildCpmKit(CPM_PARTS);
}

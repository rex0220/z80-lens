// lrexos モードの部品を読む（docs/architecture.md S4b-3 (c)）。
//
// 部品（src/roms/lrexos/。LrexOS の OS と初期 FS）と組み立て（src/ui/model/lrexos-kit.ts。src/hostfs/ の実装を
// 含む）は、`import()` で読む。始めに読むファイルには入らず、lrexos モードを選んだときに、別のファイルとして読む。
// 画面から呼ぶのは、ステップ 4（S4b-10）。

import type { LrexosKit } from './model/lrexos-kit';

/**
 * lrexos モードの部品を読み、組み立てる。
 *
 * @throws 部品を読めない場合（回線の切断など）と、組み立てられない場合。
 */
export async function loadLrexosKit(): Promise<LrexosKit> {
  const [{ LREXOS_PARTS }, { buildLrexosKit }] = await Promise.all([import('../roms/lrexos'), import('./model/lrexos-kit')]);
  return buildLrexosKit(LREXOS_PARTS);
}

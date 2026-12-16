// 演出（光る・入れ替わるなどの動き）を出すための、小さな道具。React にも DOM にも依存しない。
// （docs/architecture.md P3-8 (c)）
//
// 動きそのものは CSS（theme.css の `effect-*`）で作る。動きを出すのは、スナップショットの
// `effect` に番号が入っているとき（1 命令ぶんの動きで、その命令に着いた直後）だけ。

/** 変化したレジスタ・フラグ・スタックの行を、短く光らせる。 */
export const EFFECT_FLASH_CLASS = 'effect-flash';
/** 読み書きしたメモリのバイトを、短く縁取る。CSS の動き（`@keyframes`）の名前も同じ。 */
export const EFFECT_RING_CLASS = 'effect-ring';
/** 裏レジスタと入れ替わった主レジスタの行（右から入ってくる）。 */
export const EFFECT_SWAP_FROM_RIGHT_CLASS = 'effect-swap-from-right';
/** 主レジスタと入れ替わった裏レジスタの行（左から入ってくる）。 */
export const EFFECT_SWAP_FROM_LEFT_CLASS = 'effect-swap-from-left';
/** 命令の流れの図の実線の矢印: 線を引くように出る（`pathLength="1"` の線に付ける。S2b-6）。 */
export const FLOW_DRAW_CLASS = 'flow-draw';
/** 命令の流れの図の矢印と札: 浮かび上がる（点線の模様を上書きしないので、点線の矢印はこちらだけ）。 */
export const FLOW_FADE_CLASS = 'flow-fade';

/**
 * 演出の対象になる要素の key。
 *
 * 対象（`active`）の要素は、`effect` の番号が変わるたびに key が変わる。React がその要素を
 * 作り直すので、CSS の動きが最初から始まる。対象でない要素と、`effect` が無いときは、
 * `base` のまま（作り直さない）。
 */
export function effectKey(base: string, effect: number | undefined, active: boolean): string {
  return active && effect !== undefined ? `${base}@${effect}` : base;
}

/**
 * 動きが終わった演出を、もう出さないようにする。
 *
 * 見えている行だけを描く表（メモリダンプ）では、スクロールで外へ出た行が、戻ってきたときに
 * 作り直される。動きのクラスが付いたままだと、終わったはずの動きがもう一度始まるので、
 * 終わった番号（`finished`）と同じ `effect` は「演出なし」として扱う。
 */
export function pendingEffect(effect: number | undefined, finished: number | undefined): number | undefined {
  return effect === finished ? undefined : effect;
}

/** 演出の対象の要素に付ける CSS のクラス。対象でないとき、`effect` が無いときは空文字列。 */
export function effectClass(name: string, effect: number | undefined, active: boolean): string {
  return active && effect !== undefined ? name : '';
}

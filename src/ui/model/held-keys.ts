// 押しているキーの入力元の覚え（docs/architecture.md S3a-4 (c)）。
//
// 1 つのキー（ポート 0x20 の 1 ビット）を、いくつもの入力元が同時に押すことがある: キーボードのキー、
// 画面の上のボタンを押しているポインター（指が 2 本なら 2 つ）、フォーカスのあるボタンの上の Space・Enter。
// どれか 1 つでも押している間は、そのビットを 1 にする（片方を離しても、もう片方が残る）。
//
// 入力元は、名前（文字）で見分ける。離すのは、押したと覚えた入力元だけ（押したときと離すときで、
// 修飾キーの状態が違っても離せる。覚えの無い入力元の「離す」は、ほかの入力元のビットを消さない）。

/** キーボードのキー（`KeyboardEvent.code`）の入力元の名前。 */
export function keyboardSource(code: string): string {
  return `key:${code}`;
}

/** ボタンを押しているポインター（`PointerEvent.pointerId`）の入力元の名前。 */
export function pointerSource(pointerId: number): string {
  return `pointer:${pointerId}`;
}

/** フォーカスのあるボタン（キーのビット `bit`）の上で押しているキー（Space・Enter）の入力元の名前。 */
export function buttonSource(bit: number, code: string): string {
  return `${buttonSourcePrefix(bit)}${code}`;
}

/** あるボタンの上のキーの入力元すべてに当たる、名前の始まり。 */
export function buttonSourcePrefix(bit: number): string {
  return `button:${bit}:`;
}

/** キーボードから来た入力元（キーボードのキーと、ボタンの上のキー）の名前か。 */
export function isKeyboardSource(source: string): boolean {
  return source.startsWith('key:') || source.startsWith('button:');
}

/** 押している入力元と、それぞれが押しているキーのビットの番号。 */
export class HeldKeys {
  private readonly sources = new Map<string, number>();

  /**
   * 入力元 `source` が、キー `bit` を押した。
   *
   * @returns 同じ入力元が別のキーを押していたら、そのキーのビットの番号（置き換えたので、その入力元は
   *          もう押していない）。そうでなければ undefined。
   */
  press(source: string, bit: number): number | undefined {
    const before = this.sources.get(source);
    this.sources.set(source, bit);
    return before === bit ? undefined : before;
  }

  /**
   * 入力元 `source` が離した。
   *
   * @returns 押していたキーのビットの番号。押したと覚えていない入力元なら undefined（何も変えない）。
   */
  release(source: string): number | undefined {
    const bit = this.sources.get(source);
    this.sources.delete(source);
    return bit;
  }

  /**
   * 入力元 `source` が、キー `bit` を離した。その入力元が今押しているのが別のキーなら、何もしない
   * （同じ入力元が別のキーを押し直した後に、前のキーの「離した」が遅れて届いたとき）。
   *
   * @returns 離したら、そのキーのビットの番号。何もしなかったら undefined。
   */
  releaseIfHolding(source: string, bit: number): number | undefined {
    if (this.sources.get(source) !== bit) {
      return undefined;
    }
    this.sources.delete(source);
    return bit;
  }

  /**
   * `matches` に当たる入力元を、すべて離す。
   *
   * @returns 離した入力元が押していたキーのビットの番号（重なりは 1 つにまとめる）。
   */
  releaseWhere(matches: (source: string) => boolean): readonly number[] {
    const bits = new Set<number>();
    for (const [source, bit] of Array.from(this.sources)) {
      if (matches(source)) {
        this.sources.delete(source);
        bits.add(bit);
      }
    }
    return Array.from(bits);
  }

  /** すべての入力元を離す。 */
  clear(): void {
    this.sources.clear();
  }

  /** 入力元 `source` が、押したと覚えているか。 */
  has(source: string): boolean {
    return this.sources.has(source);
  }

  /** キー `bit` を、どれかの入力元が押しているか。 */
  isHeld(bit: number): boolean {
    for (const held of this.sources.values()) {
      if (held === bit) {
        return true;
      }
    }
    return false;
  }
}

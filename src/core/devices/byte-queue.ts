// 固定容量のバイト列の待ち行列（リングバッファ）。UART の受信 FIFO と送信バッファに使う。

/**
 * 先入れ先出しの待ち行列。容量は構築時に決まり、後から変わらない。
 *
 * 満杯のときの扱いは呼ぶ側が選ぶ: `push` は入れずに false を返し（新しい側を捨てる）、
 * `pushOverwriting` は最も古い 1 バイトを捨ててから入れる。
 */
export class ByteQueue {
  private readonly buffer: Uint8Array;
  /** 先頭（次に取り出す位置）。 */
  private head = 0;
  private count = 0;

  /**
   * @throws `capacity` が 1 以上の整数でない場合。
   */
  constructor(readonly capacity: number) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError(`Queue capacity must be a positive integer: ${capacity}`);
    }
    this.buffer = new Uint8Array(capacity);
  }

  /** 入っているバイト数。 */
  get length(): number {
    return this.count;
  }

  get isEmpty(): boolean {
    return this.count === 0;
  }

  get isFull(): boolean {
    return this.count === this.capacity;
  }

  /**
   * 末尾に 1 バイト入れる。値は下位 8bit だけを使う。
   *
   * @returns 入ったら true。満杯で入らなければ false（中身は変わらない）。
   */
  push(value: number): boolean {
    if (this.count === this.capacity) {
      return false;
    }
    this.buffer[(this.head + this.count) % this.capacity] = value & 0xFF;
    this.count++;
    return true;
  }

  /**
   * 末尾に 1 バイト入れる。満杯なら、最も古い 1 バイトを捨ててから入れる。
   *
   * @returns 古いバイトを捨てたら true。
   */
  pushOverwriting(value: number): boolean {
    const overwrote = this.count === this.capacity;
    if (overwrote) {
      this.head = (this.head + 1) % this.capacity;
      this.count--;
    }
    this.push(value);
    return overwrote;
  }

  /** 先頭の 1 バイトを取り出す。空なら undefined。 */
  shift(): number | undefined {
    if (this.count === 0) {
      return undefined;
    }
    const value = this.buffer[this.head];
    this.head = (this.head + 1) % this.capacity;
    this.count--;
    return value;
  }

  /**
   * 先頭に 1 バイト戻す（`shift` の逆）。値は下位 8bit だけを使う。
   *
   * @returns 入ったら true。満杯で入らなければ false（中身は変わらない）。
   */
  unshift(value: number): boolean {
    if (this.count === this.capacity) {
      return false;
    }
    this.head = (this.head + this.capacity - 1) % this.capacity;
    this.buffer[this.head] = value & 0xFF;
    this.count++;
    return true;
  }

  /** 末尾の 1 バイトを取り除いて返す（`push` の逆）。空なら undefined。 */
  pop(): number | undefined {
    if (this.count === 0) {
      return undefined;
    }
    this.count--;
    return this.buffer[(this.head + this.count) % this.capacity];
  }

  /** 中身をすべて取り出し、古い順の配列で返す。取り出した後は空になる。 */
  drain(): number[] {
    const values = this.toArray();
    this.clear();
    return values;
  }

  /** 中身を古い順の配列で返す。待ち行列は変わらない。 */
  toArray(): number[] {
    const values = new Array<number>(this.count);
    for (let index = 0; index < this.count; index++) {
      values[index] = this.buffer[(this.head + index) % this.capacity] ?? 0;
    }
    return values;
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
  }
}

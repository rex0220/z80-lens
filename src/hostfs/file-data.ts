// ファイルの中身（docs/architecture.md S4a-7 (d)）。
//
// 4 KiB のかたまりの並びで持つ。1 回のコマンド（256 バイトまで）の読み書きは、多くて 2 つのかたまりに触れる
// だけで、ファイルの大きさに比例する仕事をしない（正本 docs/hostfs-protocol.md 10 章）。空にするのも、
// かたまりを手放すだけで、中身を写さない。

/** かたまりの大きさ。 */
const BLOCK_SIZE = 4096;

/**
 * 1 つのファイルの中身。穴（書いていない部分）は無い。
 *
 * 範囲の検査は、呼ぶ側（ファイルの木とハンドルの表）が済ませてから呼ぶ。
 */
export class FileData {
  private blocks: Uint8Array[] = [];
  private length = 0;

  /** `bytes` の写しを中身にした、新しいファイル。 */
  static from(bytes: Uint8Array): FileData {
    const data = new FileData();
    data.write(0, bytes, bytes.length);
    return data;
  }

  /** 大きさ（バイト）。 */
  get size(): number {
    return this.length;
  }

  /**
   * `[position, position + count)` を、新しいバイト列に写して返す。
   *
   * @param position 0 以上で、`position + count` が大きさ以下であること。
   */
  read(position: number, count: number): Uint8Array {
    const out = new Uint8Array(count);
    let done = 0;
    while (done < count) {
      const at = position + done;
      const offset = at % BLOCK_SIZE;
      const part = Math.min(count - done, BLOCK_SIZE - offset);
      out.set(this.blocks[(at - offset) / BLOCK_SIZE]!.subarray(offset, offset + part), done);
      done += part;
    }
    return out;
  }

  /**
   * `data` の先頭の `count` バイトを、`position` から書く。終わりが大きさを超えれば、大きさを広げる。
   *
   * @param position 0 以上で、大きさ以下であること（穴を作らない）。
   */
  write(position: number, data: Uint8Array, count: number): void {
    let done = 0;
    while (done < count) {
      const at = position + done;
      const offset = at % BLOCK_SIZE;
      const index = (at - offset) / BLOCK_SIZE;
      const part = Math.min(count - done, BLOCK_SIZE - offset);
      let block = this.blocks[index];
      if (block === undefined) {
        block = new Uint8Array(BLOCK_SIZE);
        this.blocks[index] = block;
      }
      block.set(data.subarray(done, done + part), offset);
      done += part;
    }
    this.length = Math.max(this.length, position + count);
  }

  /** 大きさを 0 にする。 */
  truncate(): void {
    this.blocks = [];
    this.length = 0;
  }

  /** 中身の全体の写し。 */
  toBytes(): Uint8Array {
    return this.read(0, this.length);
  }
}

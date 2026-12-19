// ボードの門: 状態を変える入口が、変える前に確かめるもの（docs/architecture.md S4a-3）。
//
// 履歴の分岐を禁止するボード（lrexos モード）は、過去の位置を見ている間と、記録の再生に失敗した
// 後に、新しい実行と状態の変更を止める。止めるかどうかを、ボードの部品（CPU・メモリ・I/O のバス・
// デバイス）が、この門 1 つで決める。分岐を禁止しないボード（標準モード・CP/M モード）と、単体で
// 作った部品の門は、いつも開いている。

/**
 * 門の状態。
 *
 * - `'open'`: 最新の位置。どの操作も許す
 * - `'past'`: 過去の位置。記録の再生と、状態を変えない読み出しだけを許す
 * - `'reset-required'`: 記録の再生に失敗した後など。ボードの Reset とプログラムの配置（立て直し）と、
 *   状態を変えない読み出しだけを許す
 */
export type GateState = 'open' | 'past' | 'reset-required';

/** 過去の位置で、ボードの状態を変える操作を呼んだ。ボードの状態は変わっていない。 */
export class PastPositionError extends Error {
  constructor(entry: string) {
    super(`${entry} is not allowed at a past history position`);
    this.name = 'PastPositionError';
  }
}

/** ボードの Reset が要る状態で、立て直しでない操作を呼んだ。ボードの状態は変わっていない。 */
export class ResetRequiredError extends Error {
  constructor(entry: string) {
    super(`${entry} is not allowed until the board is reset`);
    this.name = 'ResetRequiredError';
  }
}

/**
 * 門が開いているときの `BoardGate.code` の値。1 命令ごとに通る入口（`Z80Cpu.advance`・
 * `MappedMemory.write`）は、`gate.code` をこの値（各ファイルに置いた写し）と先に比べ、開いていれば、
 * 何も呼ばない。値を変えるときは、写しも変える（テストが、0 であることを確かめる）。
 */
export const GATE_OPEN = 0;
const OPEN = GATE_OPEN;
const PAST = 1;

const STATE_NAMES: readonly GateState[] = ['open', 'past', 'reset-required'];

/** 門の状態を変える操作。門を作った側（`Board`）と、`Board` が渡した `History` だけが持つ。 */
export interface GateControl {
  set(state: GateState): void;
}

/**
 * 門に従う部品と、その内部の道（門を見ない操作の束）の組。部品の `gated()` が返す。
 *
 * 内部の道は、ここでしか手に入らない。持つのは、作った側（`Board`）と、`Board` が渡した `History` だけ。
 */
export interface Gated<Part, Internal> {
  readonly part: Part;
  readonly internal: Internal;
}

/** 門と、その状態を変える操作の組。 */
export interface GateWithControl {
  readonly gate: BoardGate;
  readonly control: GateControl;
}

/**
 * 門。部品は、作るときに 1 つ受け取り、状態を変える前に確かめる。
 *
 * 門からは、状態を変えられない（変える操作は、`BoardGate.create()` が返す `control` だけ）。
 */
export class BoardGate {
  /**
   * 門の状態の番号（`STATE_NAMES` の添字。0 = 開、1 = 過去位置、2 = Reset が要る）。
   *
   * 1 命令ごとに見る入口が、メソッドを呼ばずに比べられるように、読めるフィールドにしてある
   * （メソッドの呼び出しにすると、記録なしの連続実行が約 9% 遅くなった。docs/architecture.md S4a-9）。
   * 書き換えるのは、`BoardGate.create()` が返す `control` だけ。
   */
  readonly code: number = OPEN;

  private constructor() {}

  /** 開いた門と、その状態を変える操作を作る。 */
  static create(): GateWithControl {
    const gate = new BoardGate();
    const control: GateControl = {
      set(state: GateState): void {
        const code = STATE_NAMES.indexOf(state);
        if (code < 0) {
          throw new RangeError(`Unknown gate state: ${String(state)}`);
        }
        (gate as { code: number }).code = code;
      },
    };
    return { gate, control };
  }

  /** 門の状態。 */
  get state(): GateState {
    return STATE_NAMES[this.code] ?? 'reset-required';
  }

  /** 開いているか（`state === 'open'`）。 */
  get isOpen(): boolean {
    return this.code === OPEN;
  }

  /**
   * 普通の変更の検査。状態を変える直前に呼ぶ。
   *
   * @param entry 呼ばれた入口の名前（例外の文に入れる。例: `'Uart.receive'`）。
   * @throws 過去の位置なら `PastPositionError`、Reset が要るなら `ResetRequiredError`。
   */
  assertOpen(entry: string): void {
    if (this.code !== OPEN) {
      this.refuse(entry);
    }
  }

  /**
   * 立て直しの始めの検査。ボードの Reset とプログラムの配置だけが使う（Reset が要る状態でも通す）。
   *
   * @throws 過去の位置なら `PastPositionError`。
   */
  assertNotPast(entry: string): void {
    if (this.code === PAST) {
      throw new PastPositionError(entry);
    }
  }

  private refuse(entry: string): never {
    throw this.code === PAST ? new PastPositionError(entry) : new ResetRequiredError(entry);
  }
}

/**
 * いつも開いている門。部品を単体で作ったとき（公開のコンストラクター）の既定。
 * 状態を変える操作を捨ててあるので、閉じられない。
 */
export const OPEN_GATE: BoardGate = BoardGate.create().gate;

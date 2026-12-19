// UART（シリアルコンソール）。既定のポートは 0x00（データ）と 0x01（ステータス / 制御）。
//
// UART は 8bit の値をそのまま運ぶ。改行の変換とローカルエコーは、相手側のターミナル
// （UI）の役目で、ここでは扱わない。

import { ByteQueue } from './byte-queue';
import type { BoardGate, Gated } from '../gate';
import { DeviceCore, assertValidByte, assertValidPort } from './device';
import type { Device, DeviceChangeListener, DeviceInternal } from './device';
import { PORT_UART_DATA, PORT_UART_STATUS } from './ports';

/** ステータス（0x01 の読み出し）bit0: 受信データあり（受信 FIFO が空でない）。 */
export const UART_STATUS_RX_READY = 0x01;
/** ステータス bit1: 送信可能。送信は即時に完了するので、常に 1。 */
export const UART_STATUS_TX_READY = 0x02;
/** ステータス bit2: Break（Ctrl+C）を検出した。制御の bit1 でだけ消える。 */
export const UART_STATUS_BREAK = 0x04;

/** 制御（0x01 への書き込み）bit0: 1 を書くと受信 FIFO を空にする（ワンショット）。 */
export const UART_CONTROL_CLEAR_RX = 0x01;
/** 制御 bit1: 1 を書くと Break フラグを消す（ワンショット）。 */
export const UART_CONTROL_CLEAR_BREAK = 0x02;
/**
 * 制御 bit2: 受信割り込みの許可。書いた値を保持する（1 で有効・0 で解除）。
 * 有効のあいだ、受信 FIFO にデータがあれば、割り込みを要求する（`Uart.interruptRequested`）。
 */
export const UART_CONTROL_RX_INTERRUPT_ENABLE = 0x04;

/** Break のときに受信 FIFO へ入れる文字（ASCII の ETX、Ctrl+C）。 */
export const UART_BREAK_CHARACTER = 0x03;

/** 受信 FIFO の既定の容量（バイト）。 */
export const UART_DEFAULT_RX_CAPACITY = 4096;
/** 送信バッファの既定の容量（バイト）。 */
export const UART_DEFAULT_TX_CAPACITY = 0x10000;

/** 受信 FIFO が空のときにデータポートを読むと返る値。 */
const EMPTY_RX_VALUE = 0x00;

const NO_BYTES: readonly number[] = Object.freeze([]);

/**
 * 変化の `undo` / `redo` の中で、受信 FIFO の操作が成り立ったことを確かめる。
 *
 * 成り立たないのは、変化を順序どおりに当てていない（戻す前に別の入力が入った、など）とき。
 * 黙って続けると FIFO の中身がずれたままになるので、止める。
 *
 * 複数のバイトを動かす変化は、動かす前に、全部を動かせることをこれで確かめる
 * （途中まで動かしてから止まると、UART が「当てる前」でも「当てた後」でもない状態で残るため）。
 *
 * @throws 操作が成り立たなかった場合。
 */
function assertApplied(succeeded: boolean): void {
  if (!succeeded) {
    throw new Error('UART change was applied out of order');
  }
}

export interface UartState {
  /** 受信 FIFO に入っているバイト数。 */
  readonly rxCount: number;
  readonly rxCapacity: number;
  /** 受信 FIFO が満杯で捨てたバイト数の累計（`reset()` で 0 に戻る）。 */
  readonly rxDroppedCount: number;
  /** Break フラグ。 */
  readonly breakDetected: boolean;
  /** 受信割り込みの許可（制御 bit2）。 */
  readonly rxInterruptEnabled: boolean;
  /** 送信バッファにたまっている（まだ引き取られていない）バイト数。 */
  readonly txCount: number;
  /** 送信バッファが満杯で捨てた、古い側のバイト数の累計（`reset()` で 0 に戻る）。 */
  readonly txDroppedCount: number;
}

export interface UartOptions {
  /** データポート。既定は 0x00。 */
  dataPort?: number;
  /** ステータス / 制御ポート。既定は 0x01。 */
  statusPort?: number;
  /** 受信 FIFO の容量。既定は 4096 バイト。 */
  rxCapacity?: number;
  /** 送信バッファの容量。既定は 64KB。 */
  txCapacity?: number;
}

/**
 * 門に従う `Uart` の、状態を変える公開の入口の中身。本物のインスタンスを閉じ込めた関数の組
 * （docs/architecture.md S4a-3 (c) の「本物のインスタンスで動かす」）。
 */
type UartEntries = Pick<Uart, 'read' | 'write' | 'receive' | 'sendBreak' | 'reset'>;

/**
 * 受信 FIFO と送信バッファを持つ UART。
 *
 * CPU から見た動作:
 *
 * | 操作 | 動作 |
 * | :--- | :--- |
 * | データを読む | 受信 FIFO の先頭を 1 バイト取り出す。空なら 0x00 |
 * | データを書く | 送信バッファの末尾に足す |
 * | ステータスを読む | bit0 = 受信あり、bit1 = 送信可能（常に 1）、bit2 = Break。読んでも何も変わらない |
 * | 制御を書く | bit0 = 1 で受信 FIFO を空に、bit1 = 1 で Break を消す。bit2 は書いた値を保持 |
 *
 * ホスト側（ターミナル）は、`receive` / `sendBreak` で CPU へ文字を送り、
 * `takeOutput` で CPU が送った文字を引き取る。
 *
 * 状態の変化（`changeListener`）として届けるのは、受信 FIFO・Break フラグ・割り込みの許可・
 * `rxDroppedCount` の変化。送信バッファと `txDroppedCount` は届けない: 送った文字は
 * ボードの外（ターミナル）へ出ていくものなので、巻き戻しの対象にしない。
 */
export class Uart implements Device<UartState> {
  /** 門と、変化の届け先。このクラスの中からしか、届かない。 */
  private readonly core = new DeviceCore<UartEntries>();

  readonly ports: readonly number[];
  private readonly dataPort: number;
  private readonly statusPort: number;
  private readonly rx: ByteQueue;
  private readonly tx: ByteQueue;
  private breakDetected = false;
  private rxInterruptEnabled = false;
  private rxDroppedCount = 0;
  private txDroppedCount = 0;

  /**
   * @throws ポート番号が 0x00–0xFF の整数でない、2 つのポートが同じ、
   *         容量が 1 以上の整数でない場合。
   */
  constructor(options: UartOptions = {}) {
    const dataPort = options.dataPort ?? PORT_UART_DATA;
    const statusPort = options.statusPort ?? PORT_UART_STATUS;
    assertValidPort(dataPort, 'UART data port');
    assertValidPort(statusPort, 'UART status port');
    if (dataPort === statusPort) {
      throw new RangeError('UART data port and status port must be different');
    }

    this.dataPort = dataPort;
    this.statusPort = statusPort;
    this.ports = Object.freeze([dataPort, statusPort]);
    this.rx = new ByteQueue(options.rxCapacity ?? UART_DEFAULT_RX_CAPACITY);
    this.tx = new ByteQueue(options.txCapacity ?? UART_DEFAULT_TX_CAPACITY);
  }

  /**
   * 門に従う UART と、その内部の道を作る（ボードの組み立て用）。`options` は、コンストラクターと同じ。
   * 状態を変える公開の入口は、`gate` が開いていなければ、何も変えずに例外を投げる。
   */
  static gated(options: UartOptions, gate: BoardGate): Gated<Uart, DeviceInternal> {
    const device = new Uart(options);
    return {
      part: device,
      internal: device.core.link(
        gate,
        {
          read: (port) => device.readNow(port),
          write: (port, value) => {
            device.writeNow(port, value);
          },
          receive: (data) => device.receiveNow(data),
          sendBreak: () => {
            device.sendBreakNow();
          },
          reset: () => {
            device.resetNow();
          },
        },
        () => {
          device.resetState();
        },
      ),
    };
  }

  get changeListener(): DeviceChangeListener | undefined {
    return this.core.publicListener;
  }

  /**
   * @throws 届け先を固定したデバイスの場合（何も変わらない）。
   */
  set changeListener(listener: DeviceChangeListener | undefined) {
    this.core.setPublicListener(listener);
  }

  // -------------------------------------------------------------------------
  // CPU 側
  // -------------------------------------------------------------------------

  /**
   * 受信割り込みを要求しているか（割り込みの線。レベル）。
   *
   * 「受信割り込みの許可（制御 bit2）が 1」かつ「受信 FIFO が空でない」あいだ、真。
   * CPU がデータを読んで FIFO が空になるか、許可を解除すると、偽に戻る。
   * Break（Ctrl+C）は `0x03` を FIFO に入れるので、受信割り込みとして届く。
   *
   * 状態から決まる値で、読んでも何も変わらない（履歴に覚えるものは増えない）。
   */
  get interruptRequested(): boolean {
    return this.rxInterruptEnabled && !this.rx.isEmpty;
  }

  read(port: number): number {
    // 門に従うデバイスは、本物のインスタンスで動かす（S4a-3 (c)）。
    const entries = this.core.entries;
    return entries === undefined ? this.readNow(port) : entries.read(port);
  }

  /** `read` の中身（受け手は、単体で作ったデバイスか、門に従うデバイスの本物のインスタンス）。 */
  private readNow(port: number): number {
    if (port === this.dataPort) {
      // データの読み出しは、受信 FIFO を 1 つ減らす（空のときも、同じ種類の操作として扱う）。
      this.core.gate.assertOpen('Uart.read');
      return this.readData();
    }
    if (port === this.statusPort) {
      return this.status();
    }
    return 0xFF;
  }

  write(port: number, value: number): void {
    // 門に従うデバイスは、本物のインスタンスで動かす（S4a-3 (c)）。
    const entries = this.core.entries;
    if (entries === undefined) {
      this.writeNow(port, value);
    } else {
      entries.write(port, value);
    }
  }

  /** `write` の中身（受け手は、単体で作ったデバイスか、門に従うデバイスの本物のインスタンス）。 */
  private writeNow(port: number, value: number): void {
    // どちらのポートも、数への変換（呼び出し元のコードが動きうる）を先に済ませ、門は、その後で確かめる。
    if (port === this.dataPort) {
      const byte = value & 0xFF;
      this.core.gate.assertOpen('Uart.write');
      if (this.tx.pushOverwriting(byte)) {
        this.txDroppedCount++;
      }
    } else if (port === this.statusPort) {
      const control = value & 0xFF;
      this.core.gate.assertOpen('Uart.write');
      this.writeControl(control);
    }
  }

  /** ステータスの値。読んでも状態は変わらない。 */
  private status(): number {
    return (
      (this.rx.isEmpty ? 0 : UART_STATUS_RX_READY) |
      UART_STATUS_TX_READY |
      (this.breakDetected ? UART_STATUS_BREAK : 0)
    );
  }

  /** 受信 FIFO の先頭を取り出す。空なら 0x00 を返し、何も変わらない。 */
  private readData(): number {
    const rx = this.rx;
    const value = rx.shift();
    if (value === undefined) {
      return EMPTY_RX_VALUE;
    }

    const listener = this.core.listener;
    if (listener !== undefined) {
      Reflect.apply(listener, this, [
        {
          undo: () => {
            assertApplied(rx.unshift(value));
          },
          redo: () => {
            assertApplied(rx.shift() !== undefined);
          },
        },
      ]);
    }
    return value;
  }

  private writeControl(value: number): void {
    const rx = this.rx;
    const oldBreak = this.breakDetected;
    const oldInterruptEnabled = this.rxInterruptEnabled;
    // 変化を届けるときだけ、消す前の中身を控える（戻すときに入れ直す）。
    const clearsRx = (value & UART_CONTROL_CLEAR_RX) !== 0 && !rx.isEmpty;
    const cleared = clearsRx && this.core.listener !== undefined ? rx.toArray() : NO_BYTES;

    // bit0 / bit1 は 1 を書いたときだけ作用する。0 は何もしない。
    if ((value & UART_CONTROL_CLEAR_RX) !== 0) {
      rx.clear();
    }
    if ((value & UART_CONTROL_CLEAR_BREAK) !== 0) {
      this.breakDetected = false;
    }
    // bit2 は書いた値をそのまま保持する。FIFO を消すだけのつもりで 0x01 を書くと、
    // 割り込みの許可も解除される（許可を保つなら 0x05 を書く）。
    this.rxInterruptEnabled = (value & UART_CONTROL_RX_INTERRUPT_ENABLE) !== 0;

    const newBreak = this.breakDetected;
    const newInterruptEnabled = this.rxInterruptEnabled;
    const listener = this.core.listener;
    if (
      listener !== undefined &&
      (clearsRx || newBreak !== oldBreak || newInterruptEnabled !== oldInterruptEnabled)
    ) {
      listener({
        undo: () => {
          // 消した直後の FIFO は空。空でなければ、順序どおりに当てていない。
          assertApplied(!clearsRx || rx.isEmpty);
          for (const byte of cleared) {
            rx.push(byte);
          }
          this.breakDetected = oldBreak;
          this.rxInterruptEnabled = oldInterruptEnabled;
        },
        redo: () => {
          if (clearsRx) {
            rx.clear();
          }
          this.breakDetected = newBreak;
          this.rxInterruptEnabled = newInterruptEnabled;
        },
      });
    }
  }

  // -------------------------------------------------------------------------
  // ホスト側（ターミナル・テスト）
  // -------------------------------------------------------------------------

  /**
   * CPU 宛ての文字を受信 FIFO に入れる。
   *
   * 満杯で入りきらない分（新しい側）は捨て、捨てた数を `rxDroppedCount` に積む。
   *
   * @returns 受信 FIFO に入ったバイト数。
   * @throws 0x00–0xFF の整数でない値が含まれる場合（1 バイトも入れない）。
   */
  receive(data: number | ArrayLike<number>): number {
    // 門に従うデバイスは、本物のインスタンスで動かす（S4a-3 (c)）。
    const entries = this.core.entries;
    return entries === undefined ? this.receiveNow(data) : entries.receive(data);
  }

  /** `receive` の中身（受け手は、単体で作ったデバイスか、門に従うデバイスの本物のインスタンス）。 */
  private receiveNow(data: number | ArrayLike<number>): number {
    const bytes = typeof data === 'number' ? [data] : Array.from(data);
    for (const [index, value] of bytes.entries()) {
      assertValidByte(value, `UART receive data[${index}]`);
    }
    // 渡された値は、ここまでに読み終えた。門は、状態を変える直前に確かめる。
    this.core.gate.assertOpen('Uart.receive');

    const rx = this.rx;
    let accepted = 0;
    for (const value of bytes) {
      if (!rx.push(value)) {
        break;
      }
      accepted++;
    }
    const dropped = bytes.length - accepted;
    this.rxDroppedCount += dropped;

    const listener = this.core.listener;
    if (listener !== undefined && bytes.length > 0) {
      // やり直すときに入れ直すのは、入った分だけ。入りきらなかった分（大きな貼り付けの残り）まで
      // 履歴に持たせない。
      const acceptedBytes = dropped === 0 ? bytes : bytes.slice(0, accepted);
      listener({
        undo: () => {
          assertApplied(rx.length >= accepted && this.rxDroppedCount >= dropped);
          for (let index = 0; index < accepted; index++) {
            rx.pop();
          }
          this.rxDroppedCount -= dropped;
        },
        redo: () => {
          assertApplied(rx.capacity - rx.length >= accepted);
          for (const byte of acceptedBytes) {
            rx.push(byte);
          }
          this.rxDroppedCount += dropped;
        },
      });
    }
    return accepted;
  }

  /**
   * Break（ターミナルの Ctrl+C）を送る。
   *
   * Break フラグを立て、0x03 を受信 FIFO に入れる。受信 FIFO が満杯なら 0x03 は捨てられるが
   * （`rxDroppedCount` に数える）、フラグは必ず立つ。
   */
  sendBreak(): void {
    // 門に従うデバイスは、本物のインスタンスで動かす（S4a-3 (c)）。
    const entries = this.core.entries;
    if (entries === undefined) {
      this.sendBreakNow();
    } else {
      entries.sendBreak();
    }
  }

  /** `sendBreak` の中身（受け手は、単体で作ったデバイスか、門に従うデバイスの本物のインスタンス）。 */
  private sendBreakNow(): void {
    this.core.gate.assertOpen('Uart.sendBreak');
    // ほかの変化と同じく、状態を変えてから届ける（届いた側が見る UART は、変化の後のもの）。
    const wasDetected = this.breakDetected;
    this.breakDetected = true;
    const listener = this.core.listener;
    if (listener !== undefined && !wasDetected) {
      listener({
        undo: () => {
          this.breakDetected = false;
        },
        redo: () => {
          this.breakDetected = true;
        },
      });
    }
    // 0x03 を入れたこと（または捨てたこと）は、receive が別の変化として届ける。
    this.receive(UART_BREAK_CHARACTER);
  }

  /**
   * 受信 FIFO の中身の写し（古い順）。CPU がまだ読んでいない文字で、読んでも状態は変わらない。
   */
  peekReceived(): number[] {
    return this.rx.toArray();
  }

  /**
   * CPU が送った文字（送信バッファの中身）をすべて引き取る。古い順に並ぶ。
   *
   * 引き取った後の送信バッファは空になる。UI は 1 フレームに 1 回これを呼ぶ。
   */
  takeOutput(): number[] {
    return this.tx.drain();
  }

  /**
   * 受信 FIFO・送信バッファ・Break フラグ・割り込みの許可・捨てた数の累計を、すべて初期化する。
   * 変化は届けない。
   */
  reset(): void {
    // 門に従うデバイスは、本物のインスタンスで動かす（S4a-3 (c)）。
    const entries = this.core.entries;
    if (entries === undefined) {
      this.resetNow();
    } else {
      entries.reset();
    }
  }

  /** `reset` の中身（受け手は、単体で作ったデバイスか、門に従うデバイスの本物のインスタンス）。 */
  private resetNow(): void {
    this.core.gate.assertOpen('Uart.reset');
    this.resetState();
  }

  private resetState(): void {
    this.rx.clear();
    this.tx.clear();
    this.breakDetected = false;
    this.rxInterruptEnabled = false;
    this.rxDroppedCount = 0;
    this.txDroppedCount = 0;
  }

  getState(): UartState {
    return {
      rxCount: this.rx.length,
      rxCapacity: this.rx.capacity,
      rxDroppedCount: this.rxDroppedCount,
      breakDetected: this.breakDetected,
      rxInterruptEnabled: this.rxInterruptEnabled,
      txCount: this.tx.length,
      txDroppedCount: this.txDroppedCount,
    };
  }
}

import { OPEN_GATE } from '../gate';
import type { BoardGate, Gated } from '../gate';
import { IO_PORT_COUNT, UNMAPPED_READ_VALUE } from './types';
import type { IOBus } from './types';

/**
 * I/O ポートに割り当てるデバイス。
 *
 * 入力専用のデバイスは `read` だけ、出力専用のデバイスは `write` だけを実装すればよい。
 * 複数のポートに割り当てたデバイスは、引数の `port` でどのポートかを区別する。
 */
export interface IODevice {
  /** `port` は 0x00–0xFF。戻り値の下位 8bit がバスに出る。 */
  read?(port: number): number;
  /** `port` と `value` はどちらも 0x00–0xFF。 */
  write?(port: number, value: number): void;
}

function hex(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(2, '0')}`;
}

/**
 * 256 個の I/O ポートにデバイスを割り当てるバス。
 *
 * デバイスの無いポート、または `read` を持たないデバイスのポートを読むと 0xFF が返る。
 * デバイスの無いポート、または `write` を持たないデバイスのポートへの書き込みは無視する。
 *
 * Z80 は I/O のときに 16bit のアドレスを出すが、このバスは下位 8bit だけをポート番号として使う。
 */
/**
 * I/O のバスの内部の道。`PortIOBus.gated()` で作った側だけが持つ（docs/architecture.md S4a-3 (c)）。
 */
export interface PortIOBusInternal {
  /** ポートの割り当てを固定する。この後の `attach` は、例外になる。元には戻せない。 */
  seal(): void;
}

export class PortIOBus implements IOBus {
  /** `attach` が、割り当てる前に確かめる門。単体で作ったバスでは、いつも開いている。 */
  private gate: BoardGate = OPEN_GATE;
  /** 割り当てを固定したか。 */
  private sealed = false;
  /**
   * `gated()` で作ったバスの、状態を変える公開の入口の中身（本物のインスタンスを閉じ込めた関数の組）。
   * 単体で作ったバスでは、undefined。門に従うバスの公開の入口は、受け手（`this`）を使わず、この関数で
   * 動かす（`Proxy` で包んで呼ばれても、門を確かめた後に、受け手を通して呼び出し元のコードが動くことが
   * 無い。docs/architecture.md S4a-3 (c) の「本物のインスタンスで動かす」）。
   */
  private entries: Pick<PortIOBus, 'attach'> | undefined = undefined;

  /**
   * 門に従うバスと、その内部の道を作る（ボードの組み立て用）。
   *
   * `attach` は、`gate` が開いていなければ、何も変えずに例外を投げる。`read`・`write` は、そのまま
   * デバイスへ渡す（拒否するかどうかは、デバイスが、ポートごとに決める。状態を変えない読み出しを
   * 止めないため）。
   */
  static gated(gate: BoardGate): Gated<PortIOBus, PortIOBusInternal> {
    const bus = new PortIOBus();
    bus.gate = gate;
    bus.entries = {
      attach: (ports, device) => {
        bus.attachNow(ports, device);
      },
    };
    return {
      part: bus,
      internal: {
        seal: () => {
          bus.sealed = true;
        },
      },
    };
  }

  private readonly devices: (IODevice | undefined)[] = new Array<IODevice | undefined>(
    IO_PORT_COUNT,
  ).fill(undefined);

  /**
   * ポート（複数可）にデバイスを割り当てる。
   *
   * 例外を投げた場合、どのポートにも割り当てられていない。
   *
   * @throws ポート番号が 0x00–0xFF の整数でない、指定が空、同じ番号が重複している、
   *         すでに別のデバイスが割り当て済みの場合。割り当てを固定したバスの場合。
   */
  attach(ports: number | readonly number[], device: IODevice): void {
    const entries = this.entries;
    if (entries !== undefined) {
      entries.attach(ports, device);
      return;
    }
    this.attachNow(ports, device);
  }

  /** `attach` の中身（受け手は、単体で作ったバスか、門に従うバスの本物のインスタンス）。 */
  private attachNow(ports: number | readonly number[], device: IODevice): void {
    const portList = typeof ports === 'number' ? [ports] : [...ports];
    if (portList.length === 0) {
      throw new RangeError('At least one I/O port is required');
    }

    const seen = new Set<number>();
    for (const port of portList) {
      if (!Number.isInteger(port) || port < 0 || port >= IO_PORT_COUNT) {
        throw new RangeError(`I/O port must be an integer in 0x00-0xFF: ${port}`);
      }
      if (seen.has(port)) {
        throw new Error(`I/O port ${hex(port)} is listed more than once`);
      }
      if (this.devices[port] !== undefined) {
        throw new Error(`I/O port ${hex(port)} already has a device attached`);
      }
      seen.add(port);
    }

    // 渡された並びは、ここまでに読み終えた。門は、状態を変える直前に確かめる。
    this.gate.assertOpen('PortIOBus.attach');
    if (this.sealed) {
      throw new Error('I/O ports of this board are fixed: attach is not allowed');
    }

    for (const port of portList) {
      this.devices[port] = device;
    }
  }

  read(port: number): number {
    const maskedPort = port & 0xFF;
    const device = this.devices[maskedPort];
    if (device?.read === undefined) {
      return UNMAPPED_READ_VALUE;
    }
    return device.read(maskedPort) & 0xFF;
  }

  write(port: number, value: number): void {
    const maskedPort = port & 0xFF;
    this.devices[maskedPort]?.write?.(maskedPort, value & 0xFF);
  }
}

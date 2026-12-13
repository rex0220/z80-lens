import { describe, expect, it } from 'vitest';
import { PortIOBus } from '../../../src/core';
import type { IOBus, IODevice } from '../../../src/core';

/** 呼び出しを記録するデバイス。`read` は `readValue` を返す。 */
function createRecordingDevice(readValue = 0x00) {
  const reads: number[] = [];
  const writes: { port: number; value: number }[] = [];
  const device: IODevice = {
    read(port) {
      reads.push(port);
      return readValue;
    },
    write(port, value) {
      writes.push({ port, value });
    },
  };
  return { device, reads, writes };
}

describe('PortIOBus: デバイスの割り当て', () => {
  it('割り当てたポートの読み書きがデバイスに届く', () => {
    const bus = new PortIOBus();
    const { device, reads, writes } = createRecordingDevice(0x5A);
    bus.attach(0x10, device);

    expect(bus.read(0x10)).toBe(0x5A);
    bus.write(0x10, 0xA5);

    expect(reads).toEqual([0x10]);
    expect(writes).toEqual([{ port: 0x10, value: 0xA5 }]);
  });

  it('1 つのデバイスを複数のポートに割り当てると、ポート番号で区別できる', () => {
    const bus = new PortIOBus();
    const { device, reads, writes } = createRecordingDevice();
    bus.attach([0x12, 0x13, 0x14, 0x15], device);

    bus.write(0x12, 0x01);
    bus.write(0x15, 0x04);
    bus.read(0x13);

    expect(writes).toEqual([
      { port: 0x12, value: 0x01 },
      { port: 0x15, value: 0x04 },
    ]);
    expect(reads).toEqual([0x13]);
  });

  it('別々のポートに別々のデバイスを割り当てられる', () => {
    const bus = new PortIOBus();
    const first = createRecordingDevice(0x11);
    const second = createRecordingDevice(0x22);
    bus.attach(0x00, first.device);
    bus.attach(0x01, second.device);

    expect(bus.read(0x00)).toBe(0x11);
    expect(bus.read(0x01)).toBe(0x22);
    bus.write(0x01, 0x33);

    expect(first.writes).toEqual([]);
    expect(second.writes).toEqual([{ port: 0x01, value: 0x33 }]);
  });

  it('両端のポート（0x00 と 0xFF）に割り当てられる', () => {
    const bus = new PortIOBus();
    const low = createRecordingDevice(0x01);
    const high = createRecordingDevice(0x02);
    bus.attach(0x00, low.device);
    bus.attach(0xFF, high.device);
    expect(bus.read(0x00)).toBe(0x01);
    expect(bus.read(0xFF)).toBe(0x02);
  });

  it('クラスで書いたデバイスの this が保たれる', () => {
    class Latch implements IODevice {
      private value = 0x00;
      read(): number {
        return this.value;
      }
      write(_port: number, value: number): void {
        this.value = value;
      }
    }
    const bus = new PortIOBus();
    bus.attach(0x10, new Latch());
    bus.write(0x10, 0x3C);
    expect(bus.read(0x10)).toBe(0x3C);
  });
});

describe('PortIOBus: 割り当ての誤り', () => {
  it('割り当て済みのポートへの二重割り当ては例外になる', () => {
    const bus = new PortIOBus();
    const first = createRecordingDevice(0x11);
    bus.attach(0x10, first.device);

    expect(() => bus.attach(0x10, createRecordingDevice().device)).toThrow(/0x10/);
    // 同じデバイスをもう一度割り当てるのも誤り
    expect(() => bus.attach(0x10, first.device)).toThrow(/0x10/);
    // 元の割り当ては残っている
    expect(bus.read(0x10)).toBe(0x11);
  });

  it('一部が割り当て済みなら例外になり、残りのポートにも割り当てない', () => {
    const bus = new PortIOBus();
    bus.attach(0x13, createRecordingDevice(0x11).device);
    const late = createRecordingDevice(0x22);

    expect(() => bus.attach([0x12, 0x13, 0x14], late.device)).toThrow(/0x13/);

    expect(bus.read(0x12)).toBe(0xFF);
    expect(bus.read(0x13)).toBe(0x11);
    expect(bus.read(0x14)).toBe(0xFF);
    expect(late.reads).toEqual([]);
  });

  it('同じポート番号を 2 回並べると例外になり、どのポートにも割り当てない', () => {
    const bus = new PortIOBus();
    const { device, reads } = createRecordingDevice(0x22);
    expect(() => bus.attach([0x20, 0x21, 0x20], device)).toThrow(/0x20/);
    expect(bus.read(0x20)).toBe(0xFF);
    expect(bus.read(0x21)).toBe(0xFF);
    expect(reads).toEqual([]);
  });

  it('0x00–0xFF の整数でないポート番号は例外になる', () => {
    const bus = new PortIOBus();
    const { device } = createRecordingDevice();
    expect(() => bus.attach(-1, device)).toThrow(RangeError);
    expect(() => bus.attach(0x100, device)).toThrow(RangeError);
    expect(() => bus.attach(1.5, device)).toThrow(RangeError);
    expect(() => bus.attach(Number.NaN, device)).toThrow(RangeError);
    expect(() => bus.attach([0x10, 0x100], device)).toThrow(RangeError);
    // 誤りがあれば、正しいほうのポートにも割り当てない
    expect(bus.read(0x10)).toBe(0xFF);
  });

  it('ポートの指定が空なら例外になる', () => {
    const bus = new PortIOBus();
    expect(() => bus.attach([], createRecordingDevice().device)).toThrow(RangeError);
  });
});

describe('PortIOBus: デバイスの無いポート', () => {
  it('読み出しは 0xFF を返す', () => {
    const bus = new PortIOBus();
    expect(bus.read(0x00)).toBe(0xFF);
    expect(bus.read(0x20)).toBe(0xFF);
    expect(bus.read(0xFF)).toBe(0xFF);
  });

  it('書き込みは無視する（例外にならない）', () => {
    const bus = new PortIOBus();
    expect(() => bus.write(0x00, 0x12)).not.toThrow();
    expect(bus.read(0x00)).toBe(0xFF);
  });

  it('read を持たないデバイス（出力専用）の読み出しは 0xFF を返す', () => {
    const bus = new PortIOBus();
    const writes: number[] = [];
    bus.attach(0x10, { write: (_port, value) => void writes.push(value) });

    expect(bus.read(0x10)).toBe(0xFF);
    bus.write(0x10, 0x81);
    expect(writes).toEqual([0x81]);
  });

  it('write を持たないデバイス（入力専用）への書き込みは無視する', () => {
    const bus = new PortIOBus();
    bus.attach(0x11, { read: () => 0x0F });

    expect(() => bus.write(0x11, 0xFF)).not.toThrow();
    expect(bus.read(0x11)).toBe(0x0F);
  });
});

describe('PortIOBus: ポートと値のマスク', () => {
  it('ポート番号は下位 8bit だけを使い、デバイスにもマスク後の番号を渡す', () => {
    const bus = new PortIOBus();
    const { device, reads, writes } = createRecordingDevice(0x77);
    bus.attach(0x10, device);

    expect(bus.read(0x0110)).toBe(0x77);
    expect(bus.read(0xFF10)).toBe(0x77);
    bus.write(0x1210, 0x01);

    expect(reads).toEqual([0x10, 0x10]);
    expect(writes).toEqual([{ port: 0x10, value: 0x01 }]);
  });

  it('書き込む値は下位 8bit だけをデバイスに渡す', () => {
    const bus = new PortIOBus();
    const { device, writes } = createRecordingDevice();
    bus.attach(0x10, device);

    bus.write(0x10, 0x1FF);
    bus.write(0x10, 0x100);
    bus.write(0x10, -1);

    expect(writes.map((entry) => entry.value)).toEqual([0xFF, 0x00, 0xFF]);
  });

  it('デバイスが返した値は下位 8bit だけを返す', () => {
    const bus = new PortIOBus();
    bus.attach(0x00, { read: () => 0x1A5 });
    bus.attach(0x01, { read: () => -1 });
    bus.attach(0x02, { read: () => 0x100 });

    expect(bus.read(0x00)).toBe(0xA5);
    expect(bus.read(0x01)).toBe(0xFF);
    expect(bus.read(0x02)).toBe(0x00);
  });
});

describe('PortIOBus: IOBus として使う', () => {
  it('IOBus 型の変数から read / write を呼べる', () => {
    const portBus = new PortIOBus();
    const { device, writes } = createRecordingDevice(0x42);
    portBus.attach(0x00, device);

    const bus: IOBus = portBus;
    expect(bus.read(0x00)).toBe(0x42);
    bus.write(0x00, 0x24);
    expect(writes).toEqual([{ port: 0x00, value: 0x24 }]);
  });
});

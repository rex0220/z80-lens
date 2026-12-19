// 履歴の分岐の禁止（`'forbid'`）と、lrexos モードのボードには載らないデバイス。
// 要件: Stage 4a「履歴の分岐の禁止」。設計: docs/architecture.md S4a-4 (a) の R6・R7。
//
// - R6: ディスクの入れ替え（`DiskController` は、lrexos モードのボードには無いので、単体で組む）
// - R7: 変化を届けないデバイスへの、ホスト側の変更（門に従う、試験用のデバイス。ステップ 4 で、
//   HostFS のアップロードに替わる）
import { describe, expect, it } from 'vitest';
import {
  DISK_MEDIUM_SIZE,
  DiskController,
  History,
  MappedMemory,
  PORT_DISK_DRIVE,
  PastPositionError,
  PortIOBus,
  ResetRequiredError,
  STANDARD_MEMORY_MAP,
  Z80Cpu,
} from '../../../src/core';
import type { Device, DeviceChangeListener } from '../../../src/core';
import { DeviceCore } from '../../../src/core/devices/device';
import type { DeviceInternal } from '../../../src/core/devices/device';
import { BoardGate } from '../../../src/core/gate';
import type { Gated } from '../../../src/core/gate';

const PORT_STORE = 0x50;

/**
 * 試験用のデバイス: ホスト側から中身を置ける入れ物。CPU からは、読めるだけ。
 * `put()` は、変化を届けない（履歴は、この変更を知らない）。門には従う。
 */
class HostStore implements Device<{ value: number }> {
  readonly ports: readonly number[] = [PORT_STORE];
  private readonly core = new DeviceCore<Pick<HostStore, 'put' | 'reset'>>();
  private value = 0x00;

  static gated(gate: BoardGate): Gated<HostStore, DeviceInternal> {
    const device = new HostStore();
    return {
      part: device,
      internal: device.core.link(
        gate,
        {
          put: (value) => {
            device.putNow(value);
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

  set changeListener(listener: DeviceChangeListener | undefined) {
    this.core.setPublicListener(listener);
  }

  read(): number {
    return this.value;
  }

  /** ホスト側の変更。変化を届けない。 */
  put(value: number): void {
    const entries = this.core.entries;
    if (entries === undefined) {
      this.putNow(value);
    } else {
      entries.put(value);
    }
  }

  private putNow(value: number): void {
    const byte = value & 0xFF;
    this.core.gate.assertOpen('HostStore.put');
    this.value = byte;
  }

  reset(): void {
    const entries = this.core.entries;
    if (entries === undefined) {
      this.resetNow();
    } else {
      entries.reset();
    }
  }

  private resetNow(): void {
    this.core.gate.assertOpen('HostStore.reset');
    this.resetState();
  }

  private resetState(): void {
    this.value = 0x00;
  }

  getState(): { value: number } {
    return { value: this.value };
  }
}

/** `'forbid'` の履歴と、ディスクと、試験用の入れ物。プログラム（0x4000）は、`IN A,(0x50)` / `LD (0x8000),A` の並び。 */
function machine() {
  const { gate, control } = BoardGate.create();
  const memory = MappedMemory.gated(STANDARD_MEMORY_MAP, gate);
  const io = PortIOBus.gated(gate);
  const disk = DiskController.gated({}, gate);
  const store = HostStore.gated(gate);
  io.part.attach(disk.part.ports, disk.part);
  io.part.attach(store.part.ports, store.part);
  const cpu = Z80Cpu.gated(memory.part, io.part, {}, gate);
  const program: number[] = [];
  for (let index = 0; index < 8; index++) {
    program.push(0xDB, PORT_STORE, 0x32, index, 0x80);
  }
  memory.part.load(0x4000, program);
  cpu.part.setState({ PC: 0x4000 });
  const history = History.forBoard({
    cpu: cpu.part,
    cpuInternal: cpu.internal,
    memory: memory.part,
    memoryInternal: memory.internal,
    deviceInternals: [disk.internal, store.internal],
    gate,
    gateControl: control,
    branchPolicy: 'forbid',
  }).part;
  const snapshot = () => ({
    cpu: cpu.part.getState(),
    ram: Array.from({ length: 8 }, (_, index) => memory.part.peek(0x8000 + index)),
    disk: disk.part.getState(),
    versions: [disk.part.mediumVersion(0), disk.part.mediumVersion(1)],
    mediumHead: [Array.from(disk.part.readMedium(0).subarray(0, 4)), Array.from(disk.part.readMedium(1).subarray(0, 4))],
    store: store.part.getState(),
    length: history.length,
    position: history.position,
    steps: history.totalSteps,
    gate: gate.state,
  });
  return { gate, control, disk: disk.part, store: store.part, io: io.part, history, snapshot };
}

const NEW_MEDIUM = new Uint8Array(DISK_MEDIUM_SIZE).fill(0x11);

describe("'forbid' の履歴: R6（ディスクの入れ替え）", () => {
  it('過去の位置では、拒否する。中身も、版の番号も変わらない', () => {
    const m = machine();
    for (let step = 0; step < 6; step++) {
      m.history.advance();
    }
    m.history.seek(2);
    const before = m.snapshot();
    for (const drive of [0, 1]) {
      expect(() => m.disk.setMedium(drive, NEW_MEDIUM)).toThrow(PastPositionError);
      expect(() => m.disk.setMedium(drive, NEW_MEDIUM)).toThrow(
        'DiskController.setMedium is not allowed at a past history position',
      );
    }
    expect(m.snapshot()).toEqual(before);
    expect(m.history.length).toBe(6);
    // 引数の誤りは、今までどおり、先に見つかる。
    expect(() => m.disk.setMedium(0, new Uint8Array(1))).toThrow(RangeError);
    expect(() => m.io.write(PORT_DISK_DRIVE, 1)).toThrow(PastPositionError);
    expect(m.snapshot()).toEqual(before);
  });

  it('Reset が要る間も、拒否する', () => {
    const m = machine();
    m.history.advance();
    m.control.set('reset-required');
    const before = m.snapshot();
    expect(() => m.disk.setMedium(0, NEW_MEDIUM)).toThrow(ResetRequiredError);
    expect(m.snapshot()).toEqual(before);
  });

  it('最新の位置では、今までどおり入れ替えられる（中身と版の番号は、巻き戻らない）', () => {
    const m = machine();
    for (let step = 0; step < 4; step++) {
      m.history.advance();
    }
    const before = m.snapshot();
    m.disk.setMedium(1, NEW_MEDIUM);
    expect(m.disk.readMedium(1)[0]).toBe(0x11);
    expect(m.disk.mediumVersion(1)).toBe((before.versions[1] ?? 0) + 1);
    expect(m.history.length).toBe(4);
    const after = m.snapshot();
    expect(after.disk).not.toEqual(before.disk);

    // 中身と版の番号は、今までどおり、履歴の位置によらない。
    m.history.seek(3);
    expect(m.disk.readMedium(1)[0]).toBe(0x11);
    expect(m.disk.mediumVersion(1)).toBe((before.versions[1] ?? 0) + 1);
    m.history.seek(4);
    expect(m.snapshot()).toEqual(after);
  });
});

describe("'forbid' の履歴: R7（変化を届けないデバイスへの、ホスト側の変更）", () => {
  it('過去の位置では、拒否する（履歴が知らない変更で、先の記録と食い違わせない）', () => {
    const m = machine();
    m.store.put(0x21);
    for (let step = 0; step < 6; step++) {
      m.history.advance();
    }
    m.history.seek(2);
    const before = m.snapshot();
    expect(() => m.store.put(0x99)).toThrow(PastPositionError);
    expect(() => m.store.put(0x21)).toThrow('HostStore.put is not allowed at a past history position');
    expect(() => m.store.reset()).toThrow(PastPositionError);
    expect(m.snapshot()).toEqual(before);
    // 読み出しは通る。
    expect(m.io.read(PORT_STORE)).toBe(0x21);

    // 先へ進むと、記録のとおり（0x21 を読んだ結果）になる。
    for (let step = 0; step < 4; step++) {
      m.history.advance();
    }
    expect(m.gate.state).toBe('open');
    expect(m.snapshot().ram.slice(0, 3)).toEqual([0x21, 0x21, 0x21]);
  });

  it('Reset が要る間も、拒否する', () => {
    const m = machine();
    m.history.advance();
    m.control.set('reset-required');
    const before = m.snapshot();
    expect(() => m.store.put(0x99)).toThrow(ResetRequiredError);
    expect(m.snapshot()).toEqual(before);
  });

  it('最新の位置では、通る（先の記録が無いので、分岐にならない）', () => {
    const m = machine();
    for (let step = 0; step < 4; step++) {
      m.history.advance();
    }
    m.store.put(0x33);
    expect(m.history.length).toBe(4);
    expect(m.history.isAtLatest).toBe(true);
    m.history.advance();
    m.history.advance();
    expect(m.snapshot().ram.slice(0, 3)).toEqual([0x00, 0x00, 0x33]);
  });
});

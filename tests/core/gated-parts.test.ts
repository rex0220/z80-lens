// 門に従う部品（docs/architecture.md S4a-3 (c)・(f)・(g)・(h)）。要件: Stage 4a「履歴の分岐の禁止」。
//
// 部品を `gated()` で作り、門を「過去位置」と「Reset が要る」にして、次を確かめる。
//   - 状態を変える公開の入口は、どれも、何も変えずに例外を投げる
//   - 状態を変えない読み出しは、通る
//   - 内部の道は、門を見ない
// 入口は、部品ごとの表（`ENTRIES`）に並べる。部品のメソッドとプロパティの名前を実行時に数え、
// 表に無い名前があれば失敗にする（入口を足して、表に書き忘れたときに気づく）。
import { describe, expect, it } from 'vitest';
import {
  CPM_MEMORY_MAP,
  DISK_MEDIUM_SIZE,
  DipSwitch,
  DiskController,
  HOST_FS_COMMAND,
  History,
  HostFsDevice,
  KeyInput,
  LedArray,
  MappedMemory,
  PORT_DIP_SWITCH,
  PORT_DISK_COMMAND,
  PORT_DISK_DATA,
  PORT_DISK_DRIVE,
  PORT_DISK_SECTOR,
  PORT_DISK_TRACK,
  PORT_HOST_FS_ARGUMENT,
  PORT_HOST_FS_COMMAND,
  PORT_HOST_FS_DATA,
  PORT_HOST_FS_ERROR,
  PORT_HOST_FS_HANDLE,
  PORT_HOST_FS_LENGTH,
  PORT_KEY_INPUT,
  PORT_LED,
  PORT_SEVEN_SEGMENT_BASE,
  PORT_UART_DATA,
  PORT_UART_STATUS,
  PastPositionError,
  PortIOBus,
  ResetRequiredError,
  STANDARD_MEMORY_MAP,
  SevenSegmentDisplay,
  UART_CONTROL_RX_INTERRUPT_ENABLE,
  Uart,
  Z80Cpu,
} from '../../src/core';
import type { Device, DeviceChange } from '../../src/core';
import type { DeviceInternal } from '../../src/core/devices/device';
import type { HostFsDeviceInternal } from '../../src/core/devices/host-fs-device';
import { BoardGate } from '../../src/core/gate';
import type { Gated } from '../../src/core/gate';
import { PACKED_STATE_LENGTH } from '../../src/core/cpu/state';
import { createFakeService } from '../helpers/host-fs-device';
import type { FakeService } from '../helpers/host-fs-device';

const CLOSED_STATES = ['past', 'reset-required'] as const;

const ERROR_OF = {
  past: PastPositionError,
  'reset-required': ResetRequiredError,
} as const;

/**
 * 入口 1 つ。
 *
 * - `'change'`: 状態を変える入口。門が閉じていたら、何も変えずに拒否する
 * - `'read'`: 状態を変えない読み出し。門が閉じていても通り、何も変えない
 * - `'output'`: 出力の引き取り（`Uart.takeOutput`）。門が閉じていても通る
 */
interface Entry<Part> {
  /** 表示用の名前。 */
  readonly name: string;
  /** 部品のメンバーの名前（名前の数え上げと照らす）。 */
  readonly member: string;
  readonly kind: 'change' | 'read' | 'output';
  readonly call: (part: Part) => unknown;
}

/** 部品 1 つぶんの、作り方・状態の写し方・入口の表。 */
interface PartCase<Part, Internal> {
  readonly label: string;
  /** 門に従う部品を作り、門が開いている間に、初期の状態（空でない状態）にする。 */
  readonly create: (gate: BoardGate) => Gated<Part, Internal>;
  /** 比べるための、状態の写し。 */
  readonly snapshot: (part: Part) => unknown;
  readonly entries: readonly Entry<Part>[];
  /** 公開でないメンバーの名前（TypeScript の `private`・`protected`。実行時には、名前が見える）。 */
  readonly hidden: readonly string[];
  /** 部品のクラス（名前を数える）。 */
  readonly type: { readonly prototype: object };
}

/** クラスと、その親（`Object` の手前まで）の、メソッドとアクセサーの名前。 */
function memberNames(type: { readonly prototype: object }): string[] {
  const names = new Set<string>();
  for (
    let prototype: object | null = type.prototype;
    prototype !== null && prototype !== Object.prototype;
    prototype = Object.getPrototypeOf(prototype) as object | null
  ) {
    for (const name of Object.getOwnPropertyNames(prototype)) {
      if (name !== 'constructor') {
        names.add(name);
      }
    }
  }
  return [...names].sort();
}

/** 読み書きを、そのまま渡す `Proxy`。`trip` は、読み書きのたびに呼ぶ。 */
function forwardingProxy<T extends object>(target: T, trip: () => void): T {
  return new Proxy(target, {
    get(inner, key, receiver): unknown {
      trip();
      return Reflect.get(inner, key, receiver);
    },
    set(inner, key, value, receiver): boolean {
      trip();
      return Reflect.set(inner, key, value, receiver);
    },
  });
}

/**
 * 読んだ値（オブジェクトと関数）も、同じ種類の `Proxy` で包んで返す `Proxy`（同じ値には、同じ `Proxy`）。
 * 並び（配列と、型付きの配列）と、凍結した値は、そのまま返す。
 */
function wrappingProxy<T extends object>(target: T, trip: () => void, cache = new WeakMap<object, object>()): T {
  const known = cache.get(target);
  if (known !== undefined) {
    return known as T;
  }
  const wrapValue = (value: unknown): unknown => {
    if ((typeof value !== 'object' && typeof value !== 'function') || value === null) {
      return value;
    }
    if (Array.isArray(value) || ArrayBuffer.isView(value) || Object.isFrozen(value)) {
      return value;
    }
    return wrappingProxy(value, trip, cache);
  };
  const proxy = new Proxy(target, {
    get(inner, key, receiver): unknown {
      trip();
      return wrapValue(Reflect.get(inner, key, receiver));
    },
    set(inner, key, value, receiver): boolean {
      trip();
      return Reflect.set(inner, key, value, receiver);
    },
    apply(inner, thisArg, args): unknown {
      trip();
      return wrapValue(Reflect.apply(inner as (...given: unknown[]) => unknown, thisArg, args));
    },
  });
  cache.set(target, proxy);
  return proxy;
}

const PROXY_KINDS: readonly { label: string; wrap: <T extends object>(target: T, trip: () => void) => T }[] = [
  { label: 'そのまま渡す', wrap: (target, trip) => forwardingProxy(target, trip) },
  { label: '読んだ値も包む', wrap: (target, trip) => wrappingProxy(target, trip) },
];

/** 部品の入口の表を、門の 2 つの閉じた状態で確かめるテストを作る。 */
function describePart<Part extends object, Internal>(partCase: PartCase<Part, Internal>): void {
  describe(partCase.label, () => {
    it('入口の表が、公開のメンバーをすべて持つ（書き忘れを見つける）', () => {
      const listed = new Set([...partCase.entries.map((entry) => entry.member), ...partCase.hidden]);
      const unlisted = memberNames(partCase.type).filter((name) => !listed.has(name));
      expect(unlisted).toEqual([]);
      // 表に、もう無い名前が残っていない。
      const known = new Set(memberNames(partCase.type));
      const stale = [...listed].filter((name) => !known.has(name) && name !== 'ports');
      expect(stale).toEqual([]);
      // インスタンス自身のフィールドに置いた関数（プロトタイプに出ない入口）が、無い（Codex S2-m01）。
      // 入口は、メソッドで書く（フィールドに置いた関数は、上の数え方に出ず、表への書き忘れに気づけない）。
      const instance = partCase.create(BoardGate.create().gate).part;
      const ownFunctions = Object.getOwnPropertyNames(instance).filter(
        (name) => typeof (instance as Record<string, unknown>)[name] === 'function',
      );
      expect(ownFunctions).toEqual([]);
      // 記号の名前のメンバーも、無い（インスタンスにも、クラスとその親にも。上の数え方は、文字列の名前だけを
      // 数えるので、記号の名前の入口を足すと、表への書き忘れに気づけない。S4a-20 の 10）。
      expect(Object.getOwnPropertySymbols(instance)).toEqual([]);
      for (
        let prototype: object | null = partCase.type.prototype;
        prototype !== null && prototype !== Object.prototype;
        prototype = Object.getPrototypeOf(prototype) as object | null
      ) {
        expect(Object.getOwnPropertySymbols(prototype)).toEqual([]);
      }
      // クラスの静的メンバー（コンストラクターと、その親）も（S4a-21 の 7）。
      for (
        let constructor: object | null = partCase.type;
        constructor !== null && constructor !== Function.prototype;
        constructor = Object.getPrototypeOf(constructor) as object | null
      ) {
        expect(Object.getOwnPropertySymbols(constructor)).toEqual([]);
      }
    });

    it('門が開いていれば、どの入口を呼んだ後も、インスタンスに、関数と記号の名前のメンバーが増えない', () => {
      // 棚卸しは、作った直後のインスタンスを数える。入口の中で、後から足すメンバー（RESET の中だけ、など）も、
      // ここで見つける（表の入口を、1 つずつ、開いた門で呼ぶ。S4a-21 の 7）。
      for (const entry of partCase.entries) {
        const { gate } = BoardGate.create();
        const { part } = partCase.create(gate);
        try {
          entry.call(part);
        } catch {
          // 読み出しの入口の中には、空の状態で例外を投げるものがある。ここでは、メンバーだけを見る。
        }
        const ownFunctions = Object.getOwnPropertyNames(part).filter(
          (name) => typeof (part as Record<string, unknown>)[name] === 'function',
        );
        expect(ownFunctions, entry.name).toEqual([]);
        expect(Object.getOwnPropertySymbols(part), entry.name).toEqual([]);
      }
    });

    for (const state of CLOSED_STATES) {
      describe(`門が ${state}`, () => {
        for (const entry of partCase.entries) {
          if (entry.kind === 'change') {
            it(`${entry.name} は、何も変えずに拒否する`, () => {
              const { gate, control } = BoardGate.create();
              const { part } = partCase.create(gate);
              control.set(state);
              const before = partCase.snapshot(part);
              expect(() => entry.call(part)).toThrow(ERROR_OF[state]);
              expect(partCase.snapshot(part)).toEqual(before);
            });
          } else if (entry.kind === 'read') {
            it(`${entry.name} は、通り、何も変えない`, () => {
              const { gate, control } = BoardGate.create();
              const { part } = partCase.create(gate);
              control.set(state);
              const before = partCase.snapshot(part);
              expect(() => entry.call(part)).not.toThrow();
              expect(partCase.snapshot(part)).toEqual(before);
            });
          } else {
            it(`${entry.name} は、通る`, () => {
              const { gate, control } = BoardGate.create();
              const { part } = partCase.create(gate);
              control.set(state);
              expect(() => entry.call(part)).not.toThrow();
            });
          }
        }
      });
    }

    it('門が開いていれば、状態を変える入口は、どれも通る', () => {
      for (const entry of partCase.entries) {
        if (entry.kind !== 'change') {
          continue;
        }
        const { gate } = BoardGate.create();
        const { part } = partCase.create(gate);
        expect(() => entry.call(part), entry.name).not.toThrow();
      }
    });

    // 受け手（`this`）を `Proxy` で包んで呼ぶ。`Proxy` は、部品のメンバーが読まれる・書かれるたびに、
    // 呼び出し元のコードを動かせる。そこで門が閉じても、閉じた後には、何も変わらないこと
    // （Codex の再レビュー R1-C01・R1-C02。S4a-3 (c) の「本物のインスタンスで動かす」）。
    // `Proxy` は 2 種類: 読み書きを、そのまま渡すもの。読んだ値（オブジェクトと関数）も、同じ `Proxy` で
    // 包んで返すもの（部品自身を指す値は、包んだものになる）。
    describe.each(PROXY_KINDS)('受け手を Proxy で包み、読み書きの途中で門を閉じる（$label）', ({ wrap }) => {
      for (const entry of partCase.entries) {
        if (entry.kind !== 'change') {
          continue;
        }
        it(`${entry.name} は、門が閉じた後には、何も変えない`, () => {
          let tried = 0;
          // `at` 番目の読み書きで、門を閉じる。閉じる前に呼び出しが終わるようになったら、やめる。
          for (let at = 1; at <= 500; at++) {
            const { gate, control } = BoardGate.create();
            const { part } = partCase.create(gate);
            let count = 0;
            let atClose: unknown;
            let closed = false;
            const trip = (): void => {
              count++;
              if (count === at) {
                control.set('past');
                closed = true;
                atClose = partCase.snapshot(part);
              }
            };
            const proxy = wrap(part, trip);
            try {
              entry.call(proxy);
            } catch {
              // 拒否の例外は、ここでは見ない（門が閉じた後に、何も変わらないことだけを見る）。
            }
            if (!closed) {
              break;
            }
            tried++;
            expect(partCase.snapshot(part), `${at} 番目の読み書きで閉じた`).toEqual(atClose);
          }
          expect(tried).toBeGreaterThan(0);
        });
      }
    });
  });
}

// ---------------------------------------------------------------------------
// デバイス
// ---------------------------------------------------------------------------

/** デバイスに共通の入口（`Device`）。 */
function deviceEntries<D extends { changeListener: unknown; getState(): unknown; reset(): void; ports: readonly number[] }>(
  label: string,
): Entry<D>[] {
  return [
    { name: `${label}.reset`, member: 'reset', kind: 'change', call: (device) => device.reset() },
    { name: `${label}.getState`, member: 'getState', kind: 'read', call: (device) => device.getState() },
    { name: `${label}.ports`, member: 'ports', kind: 'read', call: (device) => device.ports },
    {
      name: `${label}.changeListener（読む）`,
      member: 'changeListener',
      kind: 'read',
      call: (device) => device.changeListener,
    },
  ];
}

const DEVICE_HIDDEN = ['resetState', 'resetNow'];

describePart<Uart, DeviceInternal>({
  label: 'Uart',
  type: Uart,
  create: (gate) => {
    const gated = Uart.gated({}, gate);
    gated.part.receive([0x41, 0x42]);
    gated.part.write(PORT_UART_DATA, 0x58);
    gated.part.write(PORT_UART_STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
    return gated;
  },
  snapshot: (uart) => ({ state: uart.getState(), received: uart.peekReceived() }),
  hidden: [...DEVICE_HIDDEN, 'status', 'readData', 'writeControl', 'readNow', 'writeNow', 'receiveNow', 'sendBreakNow'],
  entries: [
    ...deviceEntries<Uart>('Uart'),
    { name: 'Uart.read（データ）', member: 'read', kind: 'change', call: (uart) => uart.read(PORT_UART_DATA) },
    { name: 'Uart.read（ステータス）', member: 'read', kind: 'read', call: (uart) => uart.read(PORT_UART_STATUS) },
    { name: 'Uart.write（データ）', member: 'write', kind: 'change', call: (uart) => uart.write(PORT_UART_DATA, 0x59) },
    { name: 'Uart.write（制御）', member: 'write', kind: 'change', call: (uart) => uart.write(PORT_UART_STATUS, 0x00) },
    // 何も変わらない制御の書き込み（今と同じ値）も、操作の種類で拒否する。
    {
      name: 'Uart.write（制御。今と同じ値）',
      member: 'write',
      kind: 'change',
      call: (uart) => uart.write(PORT_UART_STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE),
    },
    { name: 'Uart.receive', member: 'receive', kind: 'change', call: (uart) => uart.receive(0x43) },
    { name: 'Uart.receive（空の並び）', member: 'receive', kind: 'change', call: (uart) => uart.receive([]) },
    { name: 'Uart.sendBreak', member: 'sendBreak', kind: 'change', call: (uart) => uart.sendBreak() },
    { name: 'Uart.interruptRequested', member: 'interruptRequested', kind: 'read', call: (uart) => uart.interruptRequested },
    { name: 'Uart.peekReceived', member: 'peekReceived', kind: 'read', call: (uart) => uart.peekReceived() },
    { name: 'Uart.takeOutput', member: 'takeOutput', kind: 'output', call: (uart) => uart.takeOutput() },
  ],
});

describePart<LedArray, DeviceInternal>({
  label: 'LedArray',
  type: LedArray,
  create: (gate) => {
    const gated = LedArray.gated({}, gate);
    gated.part.write(PORT_LED, 0xA5);
    return gated;
  },
  snapshot: (leds) => leds.getState(),
  hidden: [...DEVICE_HIDDEN, 'writeNow'],
  entries: [
    ...deviceEntries<LedArray>('LedArray'),
    { name: 'LedArray.write', member: 'write', kind: 'change', call: (leds) => leds.write(PORT_LED, 0x01) },
    { name: 'LedArray.write（今と同じ値）', member: 'write', kind: 'change', call: (leds) => leds.write(PORT_LED, 0xA5) },
    { name: 'LedArray.value', member: 'value', kind: 'read', call: (leds) => leds.value },
    { name: 'LedArray.isOn', member: 'isOn', kind: 'read', call: (leds) => leds.isOn(0) },
  ],
});

describePart<SevenSegmentDisplay, DeviceInternal>({
  label: 'SevenSegmentDisplay',
  type: SevenSegmentDisplay,
  create: (gate) => {
    const gated = SevenSegmentDisplay.gated({}, gate);
    gated.part.write(PORT_SEVEN_SEGMENT_BASE + 1, 0x3F);
    return gated;
  },
  snapshot: (display) => display.getState(),
  hidden: [...DEVICE_HIDDEN, 'writeNow'],
  entries: [
    ...deviceEntries<SevenSegmentDisplay>('SevenSegmentDisplay'),
    {
      name: 'SevenSegmentDisplay.write',
      member: 'write',
      kind: 'change',
      call: (display) => display.write(PORT_SEVEN_SEGMENT_BASE, 0x06),
    },
    {
      name: 'SevenSegmentDisplay.write（今と同じ値）',
      member: 'write',
      kind: 'change',
      call: (display) => display.write(PORT_SEVEN_SEGMENT_BASE + 1, 0x3F),
    },
    { name: 'SevenSegmentDisplay.digitAt', member: 'digitAt', kind: 'read', call: (display) => display.digitAt(1) },
  ],
});

describePart<DipSwitch, DeviceInternal>({
  label: 'DipSwitch',
  type: DipSwitch,
  create: (gate) => {
    const gated = DipSwitch.gated({}, gate);
    gated.part.setValue(0x0F);
    return gated;
  },
  snapshot: (dip) => dip.getState(),
  hidden: [...DEVICE_HIDDEN, 'change', 'setValueNow', 'toggleNow'],
  entries: [
    ...deviceEntries<DipSwitch>('DipSwitch'),
    { name: 'DipSwitch.setValue', member: 'setValue', kind: 'change', call: (dip) => dip.setValue(0xF0) },
    // LrexOS の Phase 0 の R5: 今と同じ値を置く（状態が変わらない）ときも、同じく拒否する。
    { name: 'DipSwitch.setValue（今と同じ値）', member: 'setValue', kind: 'change', call: (dip) => dip.setValue(0x0F) },
    { name: 'DipSwitch.toggle', member: 'toggle', kind: 'change', call: (dip) => dip.toggle(7) },
    { name: 'DipSwitch.read', member: 'read', kind: 'read', call: (dip) => dip.read() },
    { name: 'DipSwitch.value', member: 'value', kind: 'read', call: (dip) => dip.value },
    { name: 'DipSwitch.isOn', member: 'isOn', kind: 'read', call: (dip) => dip.isOn(0) },
  ],
});

describePart<KeyInput, DeviceInternal>({
  label: 'KeyInput',
  type: KeyInput,
  create: (gate) => {
    const gated = KeyInput.gated({}, gate);
    gated.part.setValue(0x11);
    return gated;
  },
  snapshot: (keys) => keys.getState(),
  hidden: [...DEVICE_HIDDEN, 'change', 'setValueNow', 'setKeyNow'],
  entries: [
    ...deviceEntries<KeyInput>('KeyInput'),
    { name: 'KeyInput.setValue', member: 'setValue', kind: 'change', call: (keys) => keys.setValue(0x22) },
    { name: 'KeyInput.setValue（今と同じ値）', member: 'setValue', kind: 'change', call: (keys) => keys.setValue(0x11) },
    { name: 'KeyInput.setKey', member: 'setKey', kind: 'change', call: (keys) => keys.setKey(3, true) },
    { name: 'KeyInput.setKey（今と同じ）', member: 'setKey', kind: 'change', call: (keys) => keys.setKey(0, true) },
    { name: 'KeyInput.read', member: 'read', kind: 'read', call: (keys) => keys.read() },
    { name: 'KeyInput.value', member: 'value', kind: 'read', call: (keys) => keys.value },
    { name: 'KeyInput.isPressed', member: 'isPressed', kind: 'read', call: (keys) => keys.isPressed(0) },
  ],
});

/** 決まった中身のディスク（先頭が `fill`）。 */
function medium(fill: number): Uint8Array {
  return new Uint8Array(DISK_MEDIUM_SIZE).fill(fill);
}

describePart<DiskController, DeviceInternal>({
  label: 'DiskController',
  type: DiskController,
  create: (gate) => {
    const gated = DiskController.gated({}, gate);
    const disk = gated.part;
    disk.setMedium(0, medium(0x11));
    disk.write(PORT_DISK_TRACK, 2);
    disk.write(PORT_DISK_SECTOR, 3);
    disk.write(PORT_DISK_COMMAND, 0x01); // 読む（ディスク → バッファ）
    disk.read(PORT_DISK_DATA);
    return gated;
  },
  // LrexOS の Phase 0 の R6: ディスクの中身と版の番号も、変わらない。
  snapshot: (disk) => ({
    state: disk.getState(),
    buffer: disk.peekBuffer(),
    first: [disk.readMedium(0)[0], disk.readMedium(1)[0]],
    versions: [disk.mediumVersion(0), disk.mediumVersion(1)],
  }),
  hidden: [
    ...DEVICE_HIDDEN,
    'readNow',
    'writeNow',
    'setMediumNow',
    'setRegister',
    'readData',
    'writeData',
    'runCommand',
    'registersForCommand',
    'selectedOffset',
    'mediumOf',
  ],
  entries: [
    ...deviceEntries<DiskController>('DiskController'),
    { name: 'DiskController.read（データ）', member: 'read', kind: 'change', call: (disk) => disk.read(PORT_DISK_DATA) },
    { name: 'DiskController.read（ドライブ）', member: 'read', kind: 'read', call: (disk) => disk.read(PORT_DISK_DRIVE) },
    { name: 'DiskController.read（トラック）', member: 'read', kind: 'read', call: (disk) => disk.read(PORT_DISK_TRACK) },
    { name: 'DiskController.read（セクタ）', member: 'read', kind: 'read', call: (disk) => disk.read(PORT_DISK_SECTOR) },
    { name: 'DiskController.read（ステータス）', member: 'read', kind: 'read', call: (disk) => disk.read(PORT_DISK_COMMAND) },
    { name: 'DiskController.write（ドライブ）', member: 'write', kind: 'change', call: (disk) => disk.write(PORT_DISK_DRIVE, 1) },
    { name: 'DiskController.write（トラック）', member: 'write', kind: 'change', call: (disk) => disk.write(PORT_DISK_TRACK, 5) },
    { name: 'DiskController.write（セクタ）', member: 'write', kind: 'change', call: (disk) => disk.write(PORT_DISK_SECTOR, 6) },
    { name: 'DiskController.write（コマンド）', member: 'write', kind: 'change', call: (disk) => disk.write(PORT_DISK_COMMAND, 0x02) },
    { name: 'DiskController.write（データ）', member: 'write', kind: 'change', call: (disk) => disk.write(PORT_DISK_DATA, 0x77) },
    { name: 'DiskController.setMedium', member: 'setMedium', kind: 'change', call: (disk) => disk.setMedium(0, medium(0x22)) },
    { name: 'DiskController.status', member: 'status', kind: 'read', call: (disk) => disk.status },
    { name: 'DiskController.readMedium', member: 'readMedium', kind: 'read', call: (disk) => disk.readMedium(0) },
    { name: 'DiskController.mediumVersion', member: 'mediumVersion', kind: 'read', call: (disk) => disk.mediumVersion(0) },
    { name: 'DiskController.peekBuffer', member: 'peekBuffer', kind: 'read', call: (disk) => disk.peekBuffer() },
  ],
});

// HostFS のデバイス（S4a-8 (d)・(i)）。履歴には入らない（`changeListener` を持たない）。状態の写しに、
// 試験用のサービスの呼び出しの記録を入れる: 拒否のときに、サービスが 1 度も呼ばれていないことを、
// 「何も変えない」の比べ方で確かめる（`handles()` は、状態を変えない読み出しなので、記録に入れない）。
const HOST_FS_SERVICES = new WeakMap<HostFsDevice, FakeService>();

function hostFsWrite(label: string, port: number, value: number): Entry<HostFsDevice> {
  return { name: `HostFsDevice.write（${label}）`, member: 'write', kind: 'change', call: (device) => device.write(port, value) };
}

function hostFsRead(label: string, port: number): Entry<HostFsDevice> {
  return { name: `HostFsDevice.read（${label}）`, member: 'read', kind: 'read', call: (device) => device.read(port) };
}

describePart<HostFsDevice, HostFsDeviceInternal>({
  label: 'HostFsDevice',
  type: HostFsDevice,
  create: (gate) => {
    const service = createFakeService();
    const gated = HostFsDevice.gated(service, {}, gate, { beginOutsideCall: () => {}, endOutsideCall: () => {} });
    const device = gated.part;
    HOST_FS_SERVICES.set(device, service);
    // 空でない状態: 出力のバッファに、読まれていない残りがあり、入力のバッファにもバイトがある。
    device.write(PORT_HOST_FS_LENGTH, 4);
    device.write(PORT_HOST_FS_COMMAND, HOST_FS_COMMAND.READ);
    device.read(PORT_HOST_FS_DATA);
    device.write(PORT_HOST_FS_HANDLE, 0x05);
    device.write(PORT_HOST_FS_ARGUMENT, 0x12);
    device.write(PORT_HOST_FS_DATA, 0x61);
    return gated;
  },
  snapshot: (device) => ({ state: device.getState(), calls: HOST_FS_SERVICES.get(device)?.names() }),
  hidden: [
    'readNow',
    'writeNow',
    'resetNow',
    'resetAll',
    'initialize',
    'owns',
    'assertNotBusy',
    'readData',
    'writeData',
    'runCommand',
    'inputMatches',
    'callService',
    'inputCopy',
    'transferNow',
    'stateNow',
    'readHandles',
    'invoke',
  ],
  entries: [
    { name: 'HostFsDevice.reset', member: 'reset', kind: 'change', call: (device) => device.reset() },
    { name: 'HostFsDevice.getState', member: 'getState', kind: 'read', call: (device) => device.getState() },
    { name: 'HostFsDevice.ports', member: 'ports', kind: 'read', call: (device) => device.ports },
    {
      name: 'HostFsDevice.transferInProgress',
      member: 'transferInProgress',
      kind: 'read',
      call: (device) => device.transferInProgress,
    },
    // 状態を変える読み出しは、DATA だけ。
    { name: 'HostFsDevice.read（DATA）', member: 'read', kind: 'change', call: (device) => device.read(PORT_HOST_FS_DATA) },
    {
      name: 'HostFsDevice.read（DATA。番地の上位つき）',
      member: 'read',
      kind: 'change',
      call: (device) => device.read(0x1200 | PORT_HOST_FS_DATA),
    },
    hostFsRead('STATUS', PORT_HOST_FS_COMMAND),
    hostFsRead('ERROR', PORT_HOST_FS_ERROR),
    hostFsRead('HANDLE', PORT_HOST_FS_HANDLE),
    hostFsRead('LENGTH の下位', PORT_HOST_FS_LENGTH),
    hostFsRead('LENGTH の上位', PORT_HOST_FS_LENGTH + 1),
    hostFsRead('ARGUMENT のビット 0〜7', PORT_HOST_FS_ARGUMENT),
    hostFsRead('ARGUMENT のビット 24〜31', PORT_HOST_FS_ARGUMENT + 3),
    hostFsRead('予約', 0x4A),
    hostFsRead('予約の最後', 0x4F),
    // 書き込みは、どのポートも、状態を変える操作（無視する書き込みも、操作の種類で拒否する）。
    hostFsWrite('COMMAND。RESET', PORT_HOST_FS_COMMAND, HOST_FS_COMMAND.RESET),
    hostFsWrite('COMMAND。GET_VERSION', PORT_HOST_FS_COMMAND, HOST_FS_COMMAND.GET_VERSION),
    hostFsWrite('COMMAND。CLOSE', PORT_HOST_FS_COMMAND, HOST_FS_COMMAND.CLOSE),
    hostFsWrite('COMMAND。未定義の番号', PORT_HOST_FS_COMMAND, 0x00),
    hostFsWrite('ERROR。無視する', PORT_HOST_FS_ERROR, 0x01),
    hostFsWrite('DATA', PORT_HOST_FS_DATA, 0x62),
    hostFsWrite('DATA。番地の上位つき', 0x1200 | PORT_HOST_FS_DATA, 0x62),
    hostFsWrite('HANDLE', PORT_HOST_FS_HANDLE, 0x06),
    hostFsWrite('HANDLE。今と同じ値', PORT_HOST_FS_HANDLE, 0x05),
    hostFsWrite('LENGTH の下位', PORT_HOST_FS_LENGTH, 0x01),
    hostFsWrite('LENGTH の上位', PORT_HOST_FS_LENGTH + 1, 0x01),
    hostFsWrite('ARGUMENT のビット 0〜7', PORT_HOST_FS_ARGUMENT, 0x01),
    hostFsWrite('ARGUMENT のビット 24〜31', PORT_HOST_FS_ARGUMENT + 3, 0x01),
    hostFsWrite('予約。無視する', 0x4A, 0x01),
    hostFsWrite('予約の最後。無視する', 0x4F, 0x01),
  ],
});

describe('HostFsDevice の内部の道と、門', () => {
  const guard = { beginOutsideCall: (): void => {}, endOutsideCall: (): void => {} };

  it.each(CLOSED_STATES)('門が %s: 内部の道の reset()・afterReplace() は、門を見ない', (state) => {
    for (const path of ['reset', 'afterReplace'] as const) {
      const service = createFakeService();
      const { gate, control } = BoardGate.create();
      const { part, internal } = HostFsDevice.gated(service, {}, gate, guard);
      part.write(PORT_HOST_FS_HANDLE, 0x05);
      part.write(PORT_HOST_FS_DATA, 0x61);
      control.set(state);
      internal[path]();
      expect(part.getState()).toMatchObject({ handle: 0, inputCount: 0, transferInProgress: false });
      // サービスを呼ぶのは、reset() だけ。
      expect(service.names()).toEqual(path === 'reset' ? ['reset'] : []);
    }
  });

  it.each(CLOSED_STATES)('門が %s: 拒否された操作では、サービスが 1 度も呼ばれない（handles() も）', (state) => {
    const service = createFakeService();
    const { gate, control } = BoardGate.create();
    const { part } = HostFsDevice.gated(service, {}, gate, guard);
    control.set(state);
    // コマンドの番号の全部（0x00〜0x0F と、未定義の 0xFF）。
    for (const number of [...Array.from({ length: 16 }, (_, at) => at), 0xFF]) {
      expect(() => part.write(PORT_HOST_FS_COMMAND, number), `command ${number}`).toThrow(ERROR_OF[state]);
    }
    // 16 個のポートの全部への書き込みと、読み出し（状態を変える読み出しは、DATA だけ）。
    for (const port of part.ports) {
      expect(() => part.write(port, 0x01), `write ${port}`).toThrow(ERROR_OF[state]);
      if (port === PORT_HOST_FS_DATA) {
        expect(() => part.read(port)).toThrow(ERROR_OF[state]);
      } else {
        expect(() => part.read(port), `read ${port}`).not.toThrow();
      }
    }
    expect(part.ports).toHaveLength(16);
    expect(() => part.reset()).toThrow(ERROR_OF[state]);
    void part.transferInProgress;
    expect(service.calls).toEqual([]);
    expect(service.handleCalls).toBe(0);
  });

  it('例外の文に、入口の名前が入る', () => {
    const { gate, control } = BoardGate.create();
    const { part } = HostFsDevice.gated(createFakeService(), {}, gate, guard);
    control.set('past');
    expect(() => part.write(PORT_HOST_FS_COMMAND, 0x01)).toThrow('HostFsDevice.write is not allowed at a past history position');
    expect(() => part.read(PORT_HOST_FS_DATA)).toThrow('HostFsDevice.read is not allowed at a past history position');
    expect(() => part.reset()).toThrow('HostFsDevice.reset is not allowed at a past history position');
    control.set('reset-required');
    expect(() => part.write(PORT_HOST_FS_DATA, 0x01)).toThrow('HostFsDevice.write is not allowed until the board is reset');
  });

  it('このデバイスのものでないポートへの書き込みは、門が閉じていても、何もしない（例外にもしない）', () => {
    const service = createFakeService();
    const { gate, control } = BoardGate.create();
    const { part } = HostFsDevice.gated(service, {}, gate, guard);
    control.set('past');
    const before = part.getState();
    expect(() => part.write(0x3F, 0x01)).not.toThrow();
    expect(() => part.write(0x50, 0x01)).not.toThrow();
    expect(part.read(0x50)).toBe(0xFF);
    expect(part.getState()).toEqual(before);
  });

  it('値を数にする途中で門が閉じたら（引数の valueOf から、履歴の位置を動かされたら）、何も変えない', () => {
    const service = createFakeService();
    const { gate, control } = BoardGate.create();
    const { part } = HostFsDevice.gated(service, {}, gate, guard);
    const before = part.getState();
    const closing = {
      valueOf(): number {
        control.set('past');
        return HOST_FS_COMMAND.CLOSE;
      },
    };
    expect(() => part.write(PORT_HOST_FS_COMMAND, closing as unknown as number)).toThrow(PastPositionError);
    expect(part.getState()).toEqual(before);
    expect(service.calls).toEqual([]);
  });

  it('公開のコンストラクターで作ったデバイスは、門が無い（いつも通る）', () => {
    const service = createFakeService();
    const device = new HostFsDevice(service);
    device.write(PORT_HOST_FS_COMMAND, HOST_FS_COMMAND.CLOSE);
    device.reset();
    expect(service.names()).toEqual(['close', 'reset']);
  });
});

describe('DiskController.setMedium の検査の時点（門に従うディスク）', () => {
  for (const state of CLOSED_STATES) {
    it(`渡された並びを読む途中で門が ${state} になったら、何も置かない`, () => {
      // 長さは 2 度読まれる（長さの検査と、写すとき）。何度目の読み出しで閉じても、同じ。
      for (const closeAt of [1, 2]) {
        const { gate, control } = BoardGate.create();
        const { part } = DiskController.gated({}, gate);
        part.setMedium(0, medium(0x11));
        const before = { bytes: [...part.readMedium(0).slice(0, 4)], version: part.mediumVersion(0), state: part.getState() };
        let lengthReads = 0;
        const bytes = new Proxy(medium(0x22), {
          get(target, key): unknown {
            if (key === 'length') {
              lengthReads++;
              if (lengthReads === closeAt) {
                control.set(state);
              }
            }
            return Reflect.get(target, key) as unknown;
          },
        });
        expect(() => part.setMedium(0, bytes), `${closeAt}`).toThrow(ERROR_OF[state]);
        expect(lengthReads, `${closeAt}`).toBeGreaterThanOrEqual(closeAt);
        expect(
          { bytes: [...part.readMedium(0).slice(0, 4)], version: part.mediumVersion(0), state: part.getState() },
          `${closeAt}`,
        ).toEqual(before);
      }
    });
  }
});

describe('デバイスの内部の道と、変化の届け先', () => {
  const makers: readonly { label: string; make: (gate: BoardGate) => Gated<Device<unknown>, DeviceInternal>; dirty: (device: never) => void }[] = [
    { label: 'Uart', make: (gate) => Uart.gated({}, gate), dirty: (device: Uart) => device.receive(0x41) },
    { label: 'LedArray', make: (gate) => LedArray.gated({}, gate), dirty: (device: LedArray) => device.write(PORT_LED, 0xFF) },
    {
      label: 'SevenSegmentDisplay',
      make: (gate) => SevenSegmentDisplay.gated({}, gate),
      dirty: (device: SevenSegmentDisplay) => device.write(PORT_SEVEN_SEGMENT_BASE, 0xFF),
    },
    { label: 'DipSwitch', make: (gate) => DipSwitch.gated({}, gate), dirty: (device: DipSwitch) => device.setValue(0xFF) },
    { label: 'KeyInput', make: (gate) => KeyInput.gated({}, gate), dirty: (device: KeyInput) => device.setValue(0xFF) },
    {
      label: 'DiskController',
      make: (gate) => DiskController.gated({}, gate),
      dirty: (device: DiskController) => device.write(PORT_DISK_TRACK, 9),
    },
  ];

  for (const { label, make, dirty } of makers) {
    for (const state of CLOSED_STATES) {
      it(`${label}: 内部の道の reset は、門が ${state} でも初期化する`, () => {
        const { gate, control } = BoardGate.create();
        const initial = make(gate).part.getState();
        const { part, internal } = make(gate);
        dirty(part as never);
        expect(part.getState()).not.toEqual(initial);
        control.set(state);
        expect(() => part.reset()).toThrow(ERROR_OF[state]);
        internal.reset();
        expect(part.getState()).toEqual(initial);
      });
    }

    it(`${label}: 固定していないデバイスの changeListener は、今までどおり読み書きできる`, () => {
      const { gate } = BoardGate.create();
      const { part, internal } = make(gate);
      const changes: DeviceChange[] = [];
      const listener = (change: DeviceChange): void => {
        changes.push(change);
      };
      part.changeListener = listener;
      expect(part.changeListener).toBe(listener);
      dirty(part as never);
      expect(changes.length).toBeGreaterThan(0);
      internal.setChangeListener(undefined);
      expect(part.changeListener).toBeUndefined();
    });

    it(`${label}: 固定すると、代入は例外になり、読むと undefined。届け先は変わらない`, () => {
      const { gate } = BoardGate.create();
      const { part, internal } = make(gate);
      const changes: DeviceChange[] = [];
      internal.setChangeListener((change) => {
        changes.push(change);
      });
      internal.lockChangeListener();
      expect(part.changeListener).toBeUndefined();
      expect(() => {
        part.changeListener = undefined;
      }).toThrow('The change listener of this device is fixed by its board');
      expect(() => {
        part.changeListener = () => {};
      }).toThrow();
      dirty(part as never);
      expect(changes.length).toBeGreaterThan(0);
      // 内部の道は、固定の後も、届け先を入れ替えられる（記録の切り替え）。
      const count = changes.length;
      internal.setChangeListener(undefined);
      part.reset();
      dirty(part as never);
      expect(changes.length).toBe(count);
    });

    it(`${label}: 公開のコンストラクターで作ったデバイスは、ほかの門を閉じても動く`, () => {
      const { control } = BoardGate.create();
      control.set('past');
      const Type = make(BoardGate.create().gate).part.constructor as new () => Device<unknown>;
      const device = new Type();
      expect(() => dirty(device as never)).not.toThrow();
      expect(() => device.reset()).not.toThrow();
    });
  }

  it('門を付けたデバイスに、もう一度、門を付けることはできない', () => {
    const { gate, control } = BoardGate.create();
    const { part } = Uart.gated({}, gate);
    control.set('past');
    // 門と届け先は、デバイスの `private` のフィールド（`core`）にある。型の上では届かないが、
    // 実行時に取り出されても、付け替えないことを確かめる。
    const core = (part as unknown as { core: { link(gate: BoardGate, entries: unknown, reset: () => void): unknown } }).core;
    expect(() => core.link(BoardGate.create().gate, {}, () => {})).toThrow('Device is already linked to a gate');
    expect(() => part.receive(0x41)).toThrow(PastPositionError);
  });

  it('届け先を固定したデバイスを、別の History に渡すと、作るときに例外になり、届け先は変わらない', () => {
    const { gate } = BoardGate.create();
    const memory = MappedMemory.gated(STANDARD_MEMORY_MAP, gate);
    const io = PortIOBus.gated(gate);
    const cpu = Z80Cpu.gated(memory.part, io.part, {}, gate);
    const uart = Uart.gated({}, gate);
    const changes: DeviceChange[] = [];
    uart.internal.setChangeListener((change) => {
      changes.push(change);
    });
    uart.internal.lockChangeListener();

    expect(() => new History(cpu.part, memory.part, [uart.part])).toThrow(
      'The change listener of this device is fixed by its board',
    );
    uart.part.receive(0x41);
    expect(changes).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// メモリ
// ---------------------------------------------------------------------------

describePart<MappedMemory, unknown>({
  label: 'MappedMemory',
  type: MappedMemory,
  create: (gate) => {
    const gated = MappedMemory.gated(STANDARD_MEMORY_MAP, gate);
    gated.part.load(0x0000, [0x11, 0x22]);
    gated.part.write(0x4000, 0x33);
    return gated;
  },
  snapshot: (memory) => [memory.peek(0x0000), memory.peek(0x0001), memory.peek(0x4000), memory.peek(0x4001), memory.peek(0x8000)],
  hidden: ['poke', 'checkLoad', 'place', 'wipe', 'writeGuarded', 'loadNow', 'clearNow'],
  entries: [
    { name: 'MappedMemory.write（RAM）', member: 'write', kind: 'change', call: (memory) => memory.write(0x4001, 0x44) },
    { name: 'MappedMemory.write（今と同じ値）', member: 'write', kind: 'change', call: (memory) => memory.write(0x4000, 0x33) },
    // 書けない番地（ROM）への書き込みも、操作の種類で拒否する。
    { name: 'MappedMemory.write（ROM）', member: 'write', kind: 'change', call: (memory) => memory.write(0x0000, 0x55) },
    { name: 'MappedMemory.load', member: 'load', kind: 'change', call: (memory) => memory.load(0x8000, [0x66]) },
    { name: 'MappedMemory.load（空の並び）', member: 'load', kind: 'change', call: (memory) => memory.load(0x8000, []) },
    { name: 'MappedMemory.clear', member: 'clear', kind: 'change', call: (memory) => memory.clear() },
    { name: 'MappedMemory.read', member: 'read', kind: 'read', call: (memory) => memory.read(0x4000) },
    { name: 'MappedMemory.peek', member: 'peek', kind: 'read', call: (memory) => memory.peek(0x4000) },
    { name: 'MappedMemory.regions', member: 'regions', kind: 'read', call: (memory) => memory.regions() },
  ],
});

describe('MappedMemory の内部の道と、検査の時点', () => {
  for (const state of CLOSED_STATES) {
    it(`内部の道は、門が ${state} でも書ける`, () => {
      const { gate, control } = BoardGate.create();
      const { part, internal } = MappedMemory.gated(STANDARD_MEMORY_MAP, gate);
      control.set(state);
      expect(internal.write(0x4000, 0x12)).toBe('written');
      expect(internal.write(0x0000, 0x12)).toBe('rom-protected');
      internal.load(0x0000, [0xAA, 0xBB]);
      expect([part.peek(0x4000), part.peek(0x0000), part.peek(0x0001)]).toEqual([0x12, 0xAA, 0xBB]);
      internal.clear();
      expect([part.peek(0x4000), part.peek(0x0000), part.peek(0x0001)]).toEqual([0x00, 0x00, 0x00]);
    });
  }

  it('内部の道の load も、値を検査する（誤りなら、何も置かない）', () => {
    const { gate } = BoardGate.create();
    const { part, internal } = MappedMemory.gated(STANDARD_MEMORY_MAP, gate);
    expect(() => internal.load(0x4000, [0x01, 0x100])).toThrow(RangeError);
    expect(part.peek(0x4000)).toBe(0x00);
  });

  it('load: 値を読む途中で門が閉じたら（引数の getter から、履歴の位置を動かされたら）、何も置かない', () => {
    const { gate, control } = BoardGate.create();
    const { part } = MappedMemory.gated(STANDARD_MEMORY_MAP, gate);
    const data = {
      length: 2,
      0: 0x11,
      get 1(): number {
        control.set('past');
        return 0x22;
      },
    };
    expect(() => part.load(0x4000, data)).toThrow(PastPositionError);
    expect([part.peek(0x4000), part.peek(0x4001)]).toEqual([0x00, 0x00]);
  });

  it('load: 引数の誤りは、門が閉じていても、引数の誤りとして知らせる（どちらでも、何も置かない）', () => {
    const { gate, control } = BoardGate.create();
    const { part } = MappedMemory.gated(STANDARD_MEMORY_MAP, gate);
    control.set('past');
    expect(() => part.load(0x4000, [0x100])).toThrow(RangeError);
    expect(part.peek(0x4000)).toBe(0x00);
  });
});

// ---------------------------------------------------------------------------
// I/O のバス
// ---------------------------------------------------------------------------

describe('PortIOBus', () => {
  it('入口の表が、公開のメンバーをすべて持つ（書き忘れを見つける）', () => {
    expect(memberNames(PortIOBus)).toEqual(['attach', 'attachNow', 'read', 'write']);
  });

  for (const state of CLOSED_STATES) {
    it(`門が ${state}: attach は、何も割り当てずに拒否する`, () => {
      const { gate, control } = BoardGate.create();
      const { part } = PortIOBus.gated(gate);
      control.set(state);
      const leds = new LedArray();
      expect(() => part.attach(leds.ports, leds)).toThrow(ERROR_OF[state]);
      control.set('open');
      part.write(PORT_LED, 0x55);
      expect(leds.value).toBe(0x00);
    });

    it(`門が ${state}: read・write は、デバイスへ渡す（拒否するかどうかは、デバイスが決める）`, () => {
      const { gate, control } = BoardGate.create();
      const { part } = PortIOBus.gated(gate);
      const uart = Uart.gated({}, gate).part;
      const dip = DipSwitch.gated({}, gate).part;
      part.attach(uart.ports, uart);
      part.attach(dip.ports, dip);
      uart.receive(0x41);
      dip.setValue(0x3C);
      control.set(state);

      // 状態を変えない読み出しは、通る。
      expect(part.read(PORT_UART_STATUS) & 0x01).toBe(0x01);
      expect(part.read(PORT_DIP_SWITCH)).toBe(0x3C);
      // 何もつながっていないポートと、書き込みを受けないデバイスへの書き込みは、何も起きない。
      expect(part.read(PORT_KEY_INPUT)).toBe(0xFF);
      expect(() => part.write(PORT_KEY_INPUT, 0x01)).not.toThrow();
      expect(() => part.write(PORT_DIP_SWITCH, 0x01)).not.toThrow();
      // 状態を変えるポートの操作は、デバイスが拒否する。
      expect(() => part.read(PORT_UART_DATA)).toThrow(ERROR_OF[state]);
      expect(() => part.write(PORT_UART_DATA, 65)).toThrow(ERROR_OF[state]);
      expect(uart.getState().rxCount).toBe(1);
      expect(uart.getState().txCount).toBe(0);
    });
  }

  it('attach: ポートの並びを読む途中で門が閉じたら、何も割り当てない', () => {
    const { gate, control } = BoardGate.create();
    const { part } = PortIOBus.gated(gate);
    const leds = new LedArray();
    const ports = [0x50, 0x51];
    Object.defineProperty(ports, 1, {
      get(): number {
        control.set('past');
        return 0x51;
      },
    });
    expect(() => part.attach(ports, leds)).toThrow(PastPositionError);
    control.set('open');
    part.write(0x50, 0x77);
    expect(leds.value).toBe(0x00);
  });

  it('固定（seal）の後の attach は、門が開いていても例外になる。read・write は動く', () => {
    const { gate } = BoardGate.create();
    const { part, internal } = PortIOBus.gated(gate);
    const leds = new LedArray();
    part.attach(leds.ports, leds);
    internal.seal();
    const other = new LedArray({ port: 0x50 });
    expect(() => part.attach(other.ports, other)).toThrow('I/O ports of this board are fixed');
    part.write(0x50, 0x77);
    expect(other.value).toBe(0x00);
    part.write(PORT_LED, 0x12);
    expect(leds.value).toBe(0x12);
    // 引数の誤りは、固定の後も、引数の誤りとして知らせる。
    expect(() => part.attach(0x100, other)).toThrow(RangeError);
  });

  it('公開のコンストラクターで作ったバスは、固定も門も無い（今までどおり）', () => {
    const bus = new PortIOBus();
    const leds = new LedArray();
    expect(() => bus.attach(leds.ports, leds)).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// CPU
// ---------------------------------------------------------------------------

/** 門に従うメモリ・バス・CPU。RAM の 0x4000 に、`LD A,0x5A` / `LD (0x8000),A` / `HALT` を置く。 */
function cpuMachine(gate: BoardGate) {
  const memory = MappedMemory.gated(STANDARD_MEMORY_MAP, gate);
  const io = PortIOBus.gated(gate);
  const cpu = Z80Cpu.gated(memory.part, io.part, {}, gate);
  memory.part.load(0x4000, [0x3E, 0x5A, 0x32, 0x00, 0x80, 0x76]);
  cpu.part.setState({ PC: 0x4000, SP: 0xFFF0 });
  cpu.part.advance();
  return { memory, io, cpu };
}

const machines = new WeakMap<Z80Cpu, ReturnType<typeof cpuMachine>>();
const packed = new Uint16Array(PACKED_STATE_LENGTH);

describePart<Z80Cpu, unknown>({
  label: 'Z80Cpu',
  type: Z80Cpu,
  create: (gate) => {
    const machine = cpuMachine(gate);
    machines.set(machine.cpu.part, machine);
    return machine.cpu;
  },
  snapshot: (cpu) => ({
    state: cpu.getState(),
    memory: machines.get(cpu)?.memory.part.peek(0x8000),
    hasResult: cpu.lastResult() !== undefined,
  }),
  hidden: [
    'resetState',
    'applyState',
    'restorePackedState',
    'advanceGuarded',
    'loadPackedStateGuarded',
    'resetNow',
    'requestNmiNow',
    'setStateNow',
    'refuseAdvance',
    'run',
    'advancePrefixed',
    'executePrefixed',
    'stopAtUnimplemented',
    'acceptNmi',
    'acceptInt',
    'beginAcceptance',
    'finishAcceptance',
    'buildResult',
    'fetchOpcode',
    'incrementR',
  ],
  entries: [
    { name: 'Z80Cpu.reset', member: 'reset', kind: 'change', call: (cpu) => cpu.reset() },
    { name: 'Z80Cpu.setState', member: 'setState', kind: 'change', call: (cpu) => cpu.setState({ A: 0x01 }) },
    { name: 'Z80Cpu.setState（空）', member: 'setState', kind: 'change', call: (cpu) => cpu.setState({}) },
    { name: 'Z80Cpu.requestNmi', member: 'requestNmi', kind: 'change', call: (cpu) => cpu.requestNmi() },
    { name: 'Z80Cpu.step', member: 'step', kind: 'change', call: (cpu) => cpu.step() },
    { name: 'Z80Cpu.advance', member: 'advance', kind: 'change', call: (cpu) => cpu.advance() },
    {
      name: 'Z80Cpu.loadPackedState',
      member: 'loadPackedState',
      kind: 'change',
      call: (cpu) => cpu.loadPackedState(new Uint16Array(PACKED_STATE_LENGTH), 0),
    },
    { name: 'Z80Cpu.getState', member: 'getState', kind: 'read', call: (cpu) => cpu.getState() },
    { name: 'Z80Cpu.pc', member: 'pc', kind: 'read', call: (cpu) => cpu.pc },
    { name: 'Z80Cpu.halted', member: 'halted', kind: 'read', call: (cpu) => cpu.halted },
    { name: 'Z80Cpu.iff1', member: 'iff1', kind: 'read', call: (cpu) => cpu.iff1 },
    { name: 'Z80Cpu.interruptPending', member: 'interruptPending', kind: 'read', call: (cpu) => cpu.interruptPending },
    { name: 'Z80Cpu.lastResult', member: 'lastResult', kind: 'read', call: (cpu) => cpu.lastResult() },
    { name: 'Z80Cpu.lastTrace', member: 'lastTrace', kind: 'read', call: (cpu) => cpu.lastTrace },
    { name: 'Z80Cpu.savePackedState', member: 'savePackedState', kind: 'read', call: (cpu) => cpu.savePackedState(packed, 0) },
  ],
});

describe('Z80Cpu の内部の道と、検査の時点', () => {
  for (const state of CLOSED_STATES) {
    it(`内部の道は、門が ${state} でも、状態を入れられる`, () => {
      const { gate, control } = BoardGate.create();
      const { cpu } = cpuMachine(gate);
      const saved = new Uint16Array(PACKED_STATE_LENGTH);
      cpu.part.savePackedState(saved, 0);
      control.set(state);

      cpu.internal.setState({ A: 0x77, PC: 0x1234 });
      expect(cpu.part.getState().A).toBe(0x77);
      expect(cpu.part.pc).toBe(0x1234);
      expect(cpu.part.lastResult()).toBeUndefined();

      cpu.internal.loadPackedState(saved, 0);
      expect(cpu.part.getState().A).toBe(0x5A);
      expect(cpu.part.pc).toBe(0x4002);

      cpu.internal.reset();
      expect(cpu.part.pc).toBe(0x0000);
      expect(cpu.part.getState().A).toBe(new Z80Cpu(new MappedMemory(CPM_MEMORY_MAP), new PortIOBus()).getState().A);
    });
  }

  it('内部の道も、値を検査する（誤りなら、何も変えない）', () => {
    const { gate } = BoardGate.create();
    const { cpu } = cpuMachine(gate);
    const before = cpu.part.getState();
    expect(() => cpu.internal.setState({ A: 0x100 })).toThrow();
    expect(() => cpu.internal.loadPackedState(new Uint16Array(1), 0)).toThrow(RangeError);
    expect(cpu.part.getState()).toEqual(before);
  });

  it('setState: 値を読む途中で門が閉じたら、何も変えない', () => {
    const { gate, control } = BoardGate.create();
    const { cpu } = cpuMachine(gate);
    const before = cpu.part.getState();
    const patch = {
      A: 0x01,
      get B(): number {
        control.set('past');
        return 0x02;
      },
    };
    expect(() => cpu.part.setState(patch)).toThrow(PastPositionError);
    expect(cpu.part.getState()).toEqual(before);
  });

  it('門が閉じている間、命令は 1 つも実行されない（メモリへの書き込みも、I/O も起きない）', () => {
    for (const state of CLOSED_STATES) {
      const { gate, control } = BoardGate.create();
      const { cpu, memory } = cpuMachine(gate);
      control.set(state);
      expect(() => cpu.part.advance()).toThrow(ERROR_OF[state]);
      expect(() => cpu.part.step()).toThrow(ERROR_OF[state]);
      expect(memory.part.peek(0x8000)).toBe(0x00);
      expect(cpu.part.pc).toBe(0x4002);
      // 門が開けば、続きを実行できる。
      control.set('open');
      cpu.part.advance();
      expect(memory.part.peek(0x8000)).toBe(0x5A);
    }
  });
});

// ---------------------------------------------------------------------------
// 履歴（ボードの作り方）
// ---------------------------------------------------------------------------

/**
 * 門に従う部品と、`History.forBoard` で作った履歴。
 * プログラム: `LD A,0x5A` / `LD (0x8000),A` / `OUT (0x10),A` / `LD A,0x01` / `HALT`。
 */
function historyMachine() {
  const { gate, control } = BoardGate.create();
  const memory = MappedMemory.gated(STANDARD_MEMORY_MAP, gate);
  const io = PortIOBus.gated(gate);
  const leds = LedArray.gated({}, gate);
  const uart = Uart.gated({}, gate);
  io.part.attach(leds.part.ports, leds.part);
  io.part.attach(uart.part.ports, uart.part);
  const cpu = Z80Cpu.gated(memory.part, io.part, {}, gate);
  memory.part.load(0x4000, [0x3E, 0x5A, 0x32, 0x00, 0x80, 0xD3, PORT_LED, 0x3E, 0x01, 0x76]);
  cpu.part.setState({ PC: 0x4000, SP: 0xFFF0 });
  const history = History.forBoard({
    cpu: cpu.part,
    cpuInternal: cpu.internal,
    memory: memory.part,
    memoryInternal: memory.internal,
    deviceInternals: [leds.internal, uart.internal],
    gate,
    gateControl: control,
    // 門の切り替えは、このテストが手で行う（`'forbid'` の履歴の動きは、ボードのテストで確かめる）。
    branchPolicy: 'truncate',
  });
  const snapshot = () => ({
    cpu: cpu.part.getState(),
    memory: memory.part.peek(0x8000),
    leds: leds.part.value,
    uart: uart.part.getState(),
    length: history.part.length,
    position: history.part.position,
    steps: history.part.totalSteps,
    tStates: history.part.totalTStates,
    recording: history.part.recording,
  });
  return { gate, control, memory, io, leds, uart, cpu, history, snapshot };
}

describe('History.forBoard', () => {
  it('入口の表: 公開のメンバーが、設計の表（S4a-3 (h)）と同じ', () => {
    const hidden = [
      'matcherOf',
      'accessMatcher',
      'registerMatcher',
      'slotOf',
      'handleDeviceChange',
      'truncate',
      'append',
      'undoRecord',
      'redoRecord',
      'writeMemory',
      'restoreCpu',
      'abandon',
      'discard',
      'resetRecords',
      'assertIdle',
      'requireReset',
      'advanceUnrecorded',
      'runForbid',
      'closeForPast',
      'reopenAtLatest',
      'assertNoBreach',
      'advancePlain',
      'advanceGuarded',
      'setRecordingNow',
      'resetNow',
      'clearNow',
      'stepBackNow',
      'stepForwardNow',
      'seekNow',
      'resultAtNow',
      'traceAtNow',
      'drop',
    ];
    const publicNames = memberNames(History).filter((name) => !hidden.includes(name));
    expect(publicNames).toEqual(
      [
        'advance',
        'branchPolicy',
        'clear',
        'find',
        'isAtLatest',
        'length',
        'position',
        'recording',
        'reset',
        'resultAt',
        'seek',
        'setRecording',
        'stepBack',
        'stepForward',
        'totalSteps',
        'totalTStates',
        'traceAt',
      ].sort(),
    );
  });

  it('門が開いている間は、公開のコンストラクターで作った履歴と同じに動く（実行・戻る・進む）', () => {
    const machine = historyMachine();
    const { history } = machine;
    for (let step = 0; step < 4; step++) {
      history.part.advance();
    }
    const latest = machine.snapshot();
    expect(latest.memory).toBe(0x5A);
    expect(latest.leds).toBe(0x5A);
    expect(latest.cpu.A).toBe(0x01);

    history.part.seek(1);
    expect(machine.memory.part.peek(0x8000)).toBe(0x00);
    expect(machine.leds.part.value).toBe(0x00);
    expect(machine.cpu.part.getState().A).toBe(0x5A);
    history.part.seek(4);
    expect(machine.snapshot()).toEqual(latest);
  });

  for (const state of CLOSED_STATES) {
    it(`記録の再生は、門が ${state} でも通る（部品の内部の道を使う）`, () => {
      const machine = historyMachine();
      const { history, control } = machine;
      for (let step = 0; step < 4; step++) {
        history.part.advance();
      }
      const latest = machine.snapshot();

      control.set(state);
      history.part.seek(0);
      expect(machine.memory.part.peek(0x8000)).toBe(0x00);
      expect(machine.leds.part.value).toBe(0x00);
      expect(machine.cpu.part.pc).toBe(0x4000);
      expect(history.part.stepForward()).toBe(true);
      expect(machine.cpu.part.getState().A).toBe(0x5A);
      // 過去の位置からの advance は、記録を当てるだけ（CPU の公開の入口は、門で止まるので、呼んでいない）。
      history.part.advance();
      history.part.advance();
      history.part.advance();
      expect(machine.snapshot()).toEqual(latest);
      expect(history.part.stepBack()).toBe(true);
      expect(machine.cpu.part.getState().A).toBe(0x5A);
    });

    it(`門が ${state}: clear・reset・setRecording は、何も変えずに拒否する`, () => {
      const machine = historyMachine();
      const { history, control } = machine;
      history.part.advance();
      history.part.advance();
      control.set(state);
      const before = machine.snapshot();
      expect(() => history.part.clear()).toThrow(ERROR_OF[state]);
      expect(() => history.part.reset()).toThrow(ERROR_OF[state]);
      expect(() => history.part.setRecording(false)).toThrow(ERROR_OF[state]);
      expect(machine.snapshot()).toEqual(before);
      // 今と同じ設定を渡したときも、拒否する（拒否は、操作の種類で決める。ステップ 2 で変えた）。
      expect(() => history.part.setRecording(true)).toThrow(ERROR_OF[state]);
      expect(machine.snapshot()).toEqual(before);
    });

    it(`門が ${state}: 内部の道の reset は、記録と累計を消す`, () => {
      const machine = historyMachine();
      const { history, control } = machine;
      history.part.advance();
      history.part.advance();
      control.set(state);
      history.internal.reset();
      expect(history.part.length).toBe(0);
      expect(history.part.position).toBe(0);
      expect(history.part.totalSteps).toBe(0);
      expect(history.part.totalTStates).toBe(0);
      expect(history.part.recording).toBe(true);
    });
  }

  it('記録の切り替えは、内部の道で、届け先を外し、入れ直す', () => {
    const machine = historyMachine();
    const { history, uart } = machine;
    history.part.advance();
    history.part.setRecording(false);
    expect(history.part.length).toBe(0);
    // 記録を切っている間、デバイスは変化を作らない。
    expect(uart.part.changeListener).toBeUndefined();
    history.part.setRecording(true);
    expect(uart.part.changeListener).toBeDefined();
    history.part.advance();
    uart.part.receive(0x41);
    history.part.seek(0);
    expect(uart.part.getState().rxCount).toBe(0);
    history.part.seek(1);
    expect(uart.part.getState().rxCount).toBe(1);
  });

  it('capacity の誤りは、公開のコンストラクターと同じに知らせる', () => {
    const { gate, control } = BoardGate.create();
    const memory = MappedMemory.gated(STANDARD_MEMORY_MAP, gate);
    const cpu = Z80Cpu.gated(memory.part, PortIOBus.gated(gate).part, {}, gate);
    expect(() =>
      History.forBoard({
        cpu: cpu.part,
        cpuInternal: cpu.internal,
        memory: memory.part,
        memoryInternal: memory.internal,
        deviceInternals: [],
        gate,
        gateControl: control,
        branchPolicy: 'truncate',
        capacity: 0,
      }),
    ).toThrow(RangeError);
  });
});

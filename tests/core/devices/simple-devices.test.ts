// LED アレイ・DIP スイッチ・7 セグメント LED（状態を 1 つ持つだけの単純なデバイス）。

import { describe, expect, it } from 'vitest';
import {
  DipSwitch,
  LedArray,
  PORT_DIP_SWITCH,
  PORT_LED,
  PORT_RESERVED_KEYPAD,
  PORT_SEVEN_SEGMENT_BASE,
  PORT_UART_DATA,
  PORT_UART_STATUS,
  PortIOBus,
  SEGMENT_A,
  SEGMENT_B,
  SEGMENT_C,
  SEGMENT_D,
  SEGMENT_DP,
  SEGMENT_E,
  SEGMENT_F,
  SEGMENT_G,
  SEVEN_SEGMENT_DIGIT_COUNT,
  SevenSegmentDisplay,
} from '../../../src/core';

describe('ポートマップ（requirements.md の 4 節）', () => {
  it('要件の表のとおり', () => {
    expect(PORT_UART_DATA).toBe(0x00);
    expect(PORT_UART_STATUS).toBe(0x01);
    expect(PORT_LED).toBe(0x10);
    expect(PORT_DIP_SWITCH).toBe(0x11);
    expect(PORT_SEVEN_SEGMENT_BASE).toBe(0x12);
    expect(SEVEN_SEGMENT_DIGIT_COUNT).toBe(4);
    expect(PORT_RESERVED_KEYPAD).toBe(0x20);
  });

  it('セグメントのビットは bit0 = a … bit6 = g、bit7 = DP', () => {
    expect([
      SEGMENT_A, SEGMENT_B, SEGMENT_C, SEGMENT_D, SEGMENT_E, SEGMENT_F, SEGMENT_G, SEGMENT_DP,
    ]).toEqual([0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80]);
  });
});

// ---------------------------------------------------------------------------
// LED
// ---------------------------------------------------------------------------

describe('LedArray', () => {
  it('既定のポートは 0x10 で、最初はすべて消灯', () => {
    const leds = new LedArray();
    expect(leds.ports).toEqual([0x10]);
    expect(leds.value).toBe(0x00);
    expect(leds.getState()).toEqual({ value: 0x00 });
  });

  it('書いた値を保持し、次に書くまで変わらない', () => {
    const leds = new LedArray();
    leds.write(0x10, 0xA5);
    expect(leds.value).toBe(0xA5);
    leds.write(0x10, 0x00);
    expect(leds.value).toBe(0x00);
    leds.write(0x10, 0xFF);
    expect(leds.getState()).toEqual({ value: 0xFF });
  });

  it('bit0 が LED 0、bit7 が LED 7', () => {
    const leds = new LedArray();
    leds.write(0x10, 0b1000_0001);
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((bit) => leds.isOn(bit))).toEqual([
      true, false, false, false, false, false, false, true,
    ]);
  });

  it('isOn は範囲外の番号に false を返す', () => {
    const leds = new LedArray();
    leds.write(0x10, 0xFF);
    expect(leds.isOn(8)).toBe(false);
    expect(leds.isOn(-1)).toBe(false);
    expect(leds.isOn(1.5)).toBe(false);
  });

  it('値は下位 8bit だけを保持する', () => {
    const leds = new LedArray();
    leds.write(0x10, 0x1A5);
    expect(leds.value).toBe(0xA5);
  });

  it('reset で消灯に戻る', () => {
    const leds = new LedArray();
    leds.write(0x10, 0xFF);
    leds.reset();
    expect(leds.value).toBe(0x00);
  });

  it('read を持たない（バス経由で読むと 0xFF）', () => {
    const leds = new LedArray();
    expect('read' in leds).toBe(false);

    const bus = new PortIOBus();
    bus.attach(leds.ports, leds);
    bus.write(0x10, 0x3C);
    expect(bus.read(0x10)).toBe(0xFF);
    expect(leds.value).toBe(0x3C);
  });

  it('ポートを変えられる。範囲外は例外', () => {
    expect(new LedArray({ port: 0x80 }).ports).toEqual([0x80]);
    expect(() => new LedArray({ port: 0x100 })).toThrow(RangeError);
    expect(() => new LedArray({ port: -1 })).toThrow(RangeError);
    expect(() => new LedArray({ port: 1.5 })).toThrow(RangeError);
  });

  it('getState が返したオブジェクトは、後の書き込みで変わらない', () => {
    const leds = new LedArray();
    leds.write(0x10, 0x11);
    const state = leds.getState();
    leds.write(0x10, 0x22);
    expect(state).toEqual({ value: 0x11 });
  });
});

// ---------------------------------------------------------------------------
// DIP スイッチ
// ---------------------------------------------------------------------------

describe('DipSwitch', () => {
  it('既定のポートは 0x11 で、最初はすべて OFF', () => {
    const dip = new DipSwitch();
    expect(dip.ports).toEqual([0x11]);
    expect(dip.value).toBe(0x00);
    expect(dip.read()).toBe(0x00);
    expect(dip.getState()).toEqual({ value: 0x00 });
  });

  it('setValue で決めた値を、何度読んでも返す', () => {
    const dip = new DipSwitch();
    dip.setValue(0xA5);
    expect(dip.read()).toBe(0xA5);
    expect(dip.read()).toBe(0xA5);
    expect(dip.value).toBe(0xA5);
  });

  it.each([-1, 0x100, 1.5, Number.NaN])('setValue(%s) は例外になり、値は変わらない', (value) => {
    const dip = new DipSwitch();
    dip.setValue(0x5A);
    expect(() => dip.setValue(value)).toThrow(RangeError);
    expect(dip.value).toBe(0x5A);
  });

  it('toggle はそのスイッチだけを切り替える', () => {
    const dip = new DipSwitch();
    dip.toggle(0);
    expect(dip.value).toBe(0b0000_0001);
    dip.toggle(7);
    expect(dip.value).toBe(0b1000_0001);
    dip.toggle(0);
    expect(dip.value).toBe(0b1000_0000);
    dip.toggle(3);
    expect(dip.value).toBe(0b1000_1000);
  });

  it('8 個すべてを切り替えると 0xFF、もう一度で 0x00', () => {
    const dip = new DipSwitch();
    for (let bit = 0; bit < 8; bit++) {
      dip.toggle(bit);
    }
    expect(dip.value).toBe(0xFF);
    for (let bit = 0; bit < 8; bit++) {
      dip.toggle(bit);
    }
    expect(dip.value).toBe(0x00);
  });

  it.each([-1, 8, 1.5, Number.NaN])('toggle(%s) と isOn(%s) は例外になり、値は変わらない', (bit) => {
    const dip = new DipSwitch();
    dip.setValue(0x5A);
    expect(() => dip.toggle(bit)).toThrow(RangeError);
    expect(() => dip.isOn(bit)).toThrow(RangeError);
    expect(dip.value).toBe(0x5A);
  });

  it('isOn は bit0 がスイッチ 0、bit7 がスイッチ 7', () => {
    const dip = new DipSwitch();
    dip.setValue(0b0100_0010);
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((bit) => dip.isOn(bit))).toEqual([
      false, true, false, false, false, false, true, false,
    ]);
  });

  it('write を持たない（バス経由で書いても値は変わらない）', () => {
    const dip = new DipSwitch();
    expect('write' in dip).toBe(false);

    const bus = new PortIOBus();
    bus.attach(dip.ports, dip);
    dip.setValue(0x3C);
    bus.write(0x11, 0xFF);
    expect(bus.read(0x11)).toBe(0x3C);
  });

  it('initialValue で最初の値を決められ、reset でその値に戻る', () => {
    const dip = new DipSwitch({ initialValue: 0x0F });
    expect(dip.value).toBe(0x0F);
    dip.setValue(0xF0);
    dip.reset();
    expect(dip.value).toBe(0x0F);
  });

  it('既定では reset で 0x00 に戻る', () => {
    const dip = new DipSwitch();
    dip.setValue(0xFF);
    dip.reset();
    expect(dip.value).toBe(0x00);
  });

  it('ポートと初期値の範囲外は例外', () => {
    expect(new DipSwitch({ port: 0x90 }).ports).toEqual([0x90]);
    expect(() => new DipSwitch({ port: 0x100 })).toThrow(RangeError);
    expect(() => new DipSwitch({ initialValue: 0x100 })).toThrow(RangeError);
    expect(() => new DipSwitch({ initialValue: -1 })).toThrow(RangeError);
  });
});

// ---------------------------------------------------------------------------
// 7 セグメント LED
// ---------------------------------------------------------------------------

describe('SevenSegmentDisplay', () => {
  it('既定のポートは 0x12〜0x15 で、最初はすべて消灯', () => {
    const display = new SevenSegmentDisplay();
    expect(display.ports).toEqual([0x12, 0x13, 0x14, 0x15]);
    expect(display.getState()).toEqual({ digits: [0x00, 0x00, 0x00, 0x00] });
  });

  it('0x12 が左端（添字 0）、0x15 が右端（添字 3）', () => {
    const display = new SevenSegmentDisplay();
    display.write(0x12, 0x06); // 1
    display.write(0x13, 0x5B); // 2
    display.write(0x14, 0x4F); // 3
    display.write(0x15, 0x66); // 4

    expect(display.getState().digits).toEqual([0x06, 0x5B, 0x4F, 0x66]);
    expect(display.digitAt(0)).toBe(0x06);
    expect(display.digitAt(3)).toBe(0x66);
  });

  it('1 つの桁に書いても、ほかの桁は変わらない', () => {
    const display = new SevenSegmentDisplay();
    display.write(0x12, 0x11);
    display.write(0x13, 0x22);
    display.write(0x14, 0x33);
    display.write(0x15, 0x44);

    display.write(0x13, 0xAA);

    expect(display.getState().digits).toEqual([0x11, 0xAA, 0x33, 0x44]);
  });

  it('書いた値はセグメントビットとしてそのまま保持する（数字へは変換しない）', () => {
    const display = new SevenSegmentDisplay();
    display.write(0x12, SEGMENT_A | SEGMENT_G | SEGMENT_DP);
    expect(display.digitAt(0)).toBe(0xC1);
    display.write(0x12, 0xFF);
    expect(display.digitAt(0)).toBe(0xFF);
    display.write(0x12, 0x1FF);
    expect(display.digitAt(0)).toBe(0xFF);
  });

  it('範囲の外のポートへの書き込みは無視する', () => {
    const display = new SevenSegmentDisplay();
    display.write(0x11, 0xFF);
    display.write(0x16, 0xFF);
    expect(display.getState().digits).toEqual([0x00, 0x00, 0x00, 0x00]);
  });

  it.each([-1, 4, 1.5, Number.NaN])('digitAt(%s) は例外になる', (digit) => {
    expect(() => new SevenSegmentDisplay().digitAt(digit)).toThrow(RangeError);
  });

  it('reset で全桁が消灯に戻る', () => {
    const display = new SevenSegmentDisplay();
    for (const port of display.ports) {
      display.write(port, 0xFF);
    }
    display.reset();
    expect(display.getState().digits).toEqual([0x00, 0x00, 0x00, 0x00]);
  });

  it('read を持たない（バス経由で読むと 0xFF）', () => {
    const display = new SevenSegmentDisplay();
    expect('read' in display).toBe(false);

    const bus = new PortIOBus();
    bus.attach(display.ports, display);
    bus.write(0x14, 0x7F);
    expect(bus.read(0x14)).toBe(0xFF);
    expect(display.digitAt(2)).toBe(0x7F);
  });

  it('getState が返した配列を書き換えても、デバイスには影響しない', () => {
    const display = new SevenSegmentDisplay();
    display.write(0x12, 0x3F);
    const state = display.getState();
    (state.digits as number[])[0] = 0x00;
    expect(display.digitAt(0)).toBe(0x3F);
  });

  it('basePort を変えると、そこから 4 ポートを使う', () => {
    const display = new SevenSegmentDisplay({ basePort: 0x40 });
    expect(display.ports).toEqual([0x40, 0x41, 0x42, 0x43]);
    display.write(0x43, 0x55);
    expect(display.digitAt(3)).toBe(0x55);
    // 既定のポートには反応しない
    display.write(0x12, 0xFF);
    expect(display.digitAt(0)).toBe(0x00);
  });

  it('4 ポートが 0xFF に収まらない basePort は例外', () => {
    expect(new SevenSegmentDisplay({ basePort: 0xFC }).ports).toEqual([0xFC, 0xFD, 0xFE, 0xFF]);
    expect(() => new SevenSegmentDisplay({ basePort: 0xFD })).toThrow(RangeError);
    expect(() => new SevenSegmentDisplay({ basePort: -1 })).toThrow(RangeError);
  });
});

describe('ポートの重なり', () => {
  it('既定のポートどうしは重ならないので、1 本のバスにすべて割り当てられる', () => {
    const bus = new PortIOBus();
    const leds = new LedArray();
    const dip = new DipSwitch();
    const display = new SevenSegmentDisplay();
    expect(() => {
      bus.attach(leds.ports, leds);
      bus.attach(dip.ports, dip);
      bus.attach(display.ports, display);
    }).not.toThrow();
  });

  it('同じポートを使う設定は、バスへの割り当てで例外になる', () => {
    const bus = new PortIOBus();
    const leds = new LedArray({ port: 0x12 });
    const display = new SevenSegmentDisplay();
    bus.attach(display.ports, display);
    expect(() => bus.attach(leds.ports, leds)).toThrow();
  });
});

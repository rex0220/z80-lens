// CP/M の初期ディスクに入れる、アセンブリのサンプル（os/cpm/samples/。docs/architecture.md CS-3・CS-4）。
//
// - ソース（.ASM）が正本。ビルド済み（.ihx）は、このテストが、サイトと同じアセンブラで作ったものと比べる。
//   ソースを直したら、`npx vitest run tests/os/samples.test.ts -u` で作り直す。
// - .COM にして、OS の上で動かす（部品と初期ディスクの組み立ては tests/ui/model/cpm-kit.test.ts）。

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';
import { runBatch } from '../../src/core';
import { buildDisk, createBlankDisk, listFiles, readFile } from '../../src/disk';
import { sevenSegmentCounter } from '../../src/roms/samples/seven-segment-counter';
import { comImageOf } from '../../src/ui/model/com-image';
import { EOF_RECORD, dataRecords } from '../helpers/intel-hex';
import { Machine, TPA, bytesOf } from './machine';

type SampleName = 'LED' | 'DIP' | 'SEG7';

const NAMES: readonly SampleName[] = ['LED', 'DIP', 'SEG7'];

/** 4 MHz の 1 秒。 */
const CLOCK_HZ = 4_000_000;

/** プログラムの 1 行の説明（改行は付かない。終わるときに、OS が CR LF を出す）。 */
const MESSAGES: Readonly<Record<SampleName, string>> = {
  LED: 'Counting on the LEDs. Press Enter to stop.',
  DIP: 'Click the DIP switches. Press Enter to stop.',
  SEG7: 'Counting from 0 to F. Press Enter to stop.',
};

function sourceOf(name: SampleName): string {
  return readFileSync(new URL(`../../os/cpm/samples/${name}.ASM`, import.meta.url), 'utf8');
}

/** ソースを、サイトのアセンブラと「CP/M へ送る…」の変換で、`.COM` のバイト列にする。 */
async function assembleSample(source: string): Promise<number[]> {
  const result = await createAsm80Adapter().assemble(source);
  if (!result.ok) {
    throw new Error(`assemble failed: ${JSON.stringify(result.errors)}`);
  }
  const image = comImageOf(result.program.segments);
  if (!image.ok) {
    throw new Error(`not a .COM image: ${image.reason}`);
  }
  return Array.from(image.bytes);
}

const IMAGES: Readonly<Record<SampleName, readonly number[]>> = {
  LED: await assembleSample(sourceOf('LED')),
  DIP: await assembleSample(sourceOf('DIP')),
  SEG7: await assembleSample(sourceOf('SEG7')),
};

/** 3 本と、消えたら分かるファイルを 1 つ入れたディスクで起動した OS。 */
function booted(): Machine {
  const machine = new Machine();
  machine.disk.setMedium(
    0,
    buildDisk([
      ...NAMES.map((name) => ({ name: `${name}.COM`, data: Uint8Array.from(IMAGES[name]) })),
      { name: 'KEEP.TXT', data: bytesOf('keep\r\n') },
    ]),
  );
  machine.disk.setMedium(1, createBlankDisk());
  machine.run();
  return machine;
}

function send(machine: Machine, text: string): void {
  expect(machine.board.uart.receive(Array.from(bytesOf(text)))).toBe(text.length);
}

/** 名前を打って、プログラムが説明を出し、最初の値をポートに出すところまで動かす。それまでに出た文字を返す。 */
function start(machine: Machine, name: SampleName): string {
  send(machine, `${name}\r`);
  let output = '';
  for (let spent = 0; spent < CLOCK_HZ; spent += 1_000) {
    runBatch(machine.board, { maxTStates: 1_000 });
    output += String.fromCharCode(...machine.board.uart.takeOutput());
    if (output.endsWith(MESSAGES[name])) {
      // 説明の後、最初の OUT まで（次に進むまでの待ちより、ずっと短い）。
      runBatch(machine.board, { maxTStates: 5_000 });
      return output + String.fromCharCode(...machine.board.uart.takeOutput());
    }
  }
  throw new Error(`${name} did not start. Output so far: ${JSON.stringify(output)}`);
}

/** `read` の値が変わるたびに、変わった後の値と、それまでの T ステートの数を記録する。`count` 回まで。 */
function changes(machine: Machine, read: () => number, count: number, slice: number): { readonly value: number; readonly at: number }[] {
  const found: { value: number; at: number }[] = [];
  let last = read();
  let at = 0;
  while (found.length < count) {
    at += runBatch(machine.board, { maxTStates: slice }).tStates;
    const value = read();
    if (value !== last) {
      found.push({ value, at });
      last = value;
    }
    if (at > (count + 2) * CLOCK_HZ) {
      throw new Error(`Only ${found.length} of ${count} changes`);
    }
  }
  return found;
}

/** 続く 2 つの変化の間の T ステートの数。 */
function intervals(found: readonly { readonly at: number }[]): number[] {
  return found.slice(1).map(({ at }, index) => at - (found[index]?.at ?? 0));
}

describe('ソース（.ASM）', () => {
  it.each(NAMES)('%s.ASM は、MIT の印で始まり、ASCII だけ・1 行 64 文字まで・タブなし', (name) => {
    const source = sourceOf(name);
    expect(source.split('\n')[0]).toBe('; SPDX-License-Identifier: MIT');
    expect(source.split('\n')[1]?.startsWith(`; ${name}.COM - `)).toBe(true);
    expect(source).toMatch(/^[\x20-\x7E\n]+$/);
    expect(source.endsWith('\n')).toBe(true);
    expect(Math.max(...source.split('\n').map((line) => line.length))).toBeLessThanOrEqual(64);
  });

  it.each(NAMES)('%s のビルド済み（.ihx）は、ソースを組み立てたもの', async (name) => {
    const hex = `${[...dataRecords([{ address: TPA, bytes: IMAGES[name] }]), EOF_RECORD].join('\n')}\n`;
    await expect(hex).toMatchFileSnapshot(`../../os/cpm/samples/${name.toLowerCase()}.ihx`);
  });
});

describe('LED', () => {
  const machine = booted();

  it('説明を 1 行出して、0 から順に数え、255 の次は 0 に戻る', () => {
    expect(start(machine, 'LED')).toBe(`LED\r\r\n${MESSAGES.LED}`);
    expect(machine.board.leds.value).toBe(0);
    const values = changes(machine, () => machine.board.leds.value, 257, 66_000).map(({ value }) => value);
    expect(values).toEqual([...Array.from({ length: 255 }, (_, index) => index + 1), 0, 1]);
  }, 60_000);

  it('進む間隔は、4 MHz で 0.1〜0.15 秒', () => {
    for (const interval of intervals(changes(machine, () => machine.board.leds.value, 4, 1_000))) {
      expect(interval).toBeGreaterThan(CLOCK_HZ * 0.1);
      expect(interval).toBeLessThan(CLOCK_HZ * 0.15);
    }
  });
});

describe('DIP', () => {
  it('256 の値のすべてで、LED は、スイッチの値（128 未満）か、その反転（128 以上）', () => {
    const machine = booted();
    expect(start(machine, 'DIP')).toBe(`DIP\r\r\n${MESSAGES.DIP}`);
    const shown = Array.from({ length: 256 }, (_, value) => {
      machine.board.dip.setValue(value);
      runBatch(machine.board, { maxTStates: 5_000 });
      return machine.board.leds.value;
    });
    expect(shown).toEqual(Array.from({ length: 256 }, (_, value) => (value < 0x80 ? value : 0xFF - value)));
  });
});

describe('SEG7', () => {
  /** 0〜F の形（ソースの `TABLE` の行の値）。 */
  function shapesIn(source: string): number[] {
    const lines = source.split('\n');
    const first = lines.findIndex((line) => line.startsWith('TABLE:'));
    return lines
      .slice(first, first + 2)
      .flatMap((line) => [...(line.split(';')[0] ?? '').matchAll(/0x([0-9A-F]{2})/g)].map(([, digits]) => Number.parseInt(digits ?? '', 16)));
  }

  const SHAPES = shapesIn(sourceOf('SEG7'));

  it('形の表は、標準モードのサンプルと同じ 16 個', () => {
    expect(SHAPES).toHaveLength(16);
    expect(new Set(SHAPES).size).toBe(16);
    expect(SHAPES).toEqual(shapesIn(sevenSegmentCounter.source));
  });

  it('いちばん右の桁に 0〜F を順に出し、F の次は 0。間隔は 4 MHz で 0.2〜0.3 秒。ほかの 3 桁は消えたまま', () => {
    const machine = booted();
    const digits = (): readonly number[] => machine.board.sevenSegment.getState().digits;
    expect(digits()).toEqual([0, 0, 0, 0]);
    expect(start(machine, 'SEG7')).toBe(`SEG7\r\r\n${MESSAGES.SEG7}`);
    const others = new Set<number>();
    expect(digits()).toEqual([0, 0, 0, SHAPES[0]]);
    const found = changes(
      machine,
      () => {
        const [first = -1, second = -1, third = -1, rightmost = -1] = digits();
        others.add(first).add(second).add(third);
        return rightmost;
      },
      17,
      1_000,
    );
    expect(found.map(({ value }) => value)).toEqual([...SHAPES.slice(1), SHAPES[0], SHAPES[1]]);
    expect([...others]).toEqual([0]);
    for (const interval of intervals(found)) {
      expect(interval).toBeGreaterThan(CLOCK_HZ * 0.2);
      expect(interval).toBeLessThan(CLOCK_HZ * 0.3);
    }
  });
});

describe('終わり方（3 本とも）', () => {
  const INPUTS: readonly (readonly [string, string])[] = [
    ['Enter だけ', '\r'],
    ['文字のある行', 'ERA *.COM\r'],
    ['2 行', 'ERA *.*\rY\r'],
    ['Ctrl+C（0x03）', '\x03'],
    ['1 文字（Enter なし）', 'x'],
  ];

  it.each(NAMES.flatMap((name) => INPUTS.map(([label, input]) => [name, label, input] as const)))(
    '%s は、%s で終わって A> に戻る。打ったものは、画面に出ず、コマンドにもならない',
    (name, _label, input) => {
      const machine = booted();
      const before = Array.from(machine.disk.readMedium(0));
      start(machine, name);
      expect(machine.type(input)).toBe('\r\nA>');
      expect(Array.from(machine.disk.readMedium(0))).toEqual(before);
      // 受信には何も残っていない（次に打った行が、そのまま動く）。
      expect(machine.line('TYPE KEEP.TXT')).toBe('TYPE KEEP.TXT\r\r\nkeep\r\n\r\nA>');
    },
  );

  it.each(NAMES)('%s は、Enter から 4 MHz で 0.26 秒までに終わる', (name) => {
    const machine = booted();
    start(machine, name);
    send(machine, '\r');
    let spent = 0;
    while (!machine.waiting && spent < CLOCK_HZ) {
      spent += runBatch(machine.board, { maxTStates: 1_000 }).tStates;
    }
    expect(machine.waiting).toBe(true);
    expect(spent).toBeLessThan(CLOCK_HZ * 0.26);
  });

  it('終わったあと、LED と 7 セグメントは最後の値のまま。もう一度動かすと、0 から始まる', () => {
    const machine = booted();
    start(machine, 'LED');
    changes(machine, () => machine.board.leds.value, 5, 66_000);
    machine.type('\r');
    const last = machine.board.leds.value;
    expect(last).toBeGreaterThanOrEqual(5);
    machine.line('DIR');
    expect(machine.board.leds.value).toBe(last);
    start(machine, 'LED');
    expect(machine.board.leds.value).toBe(0);
    expect(changes(machine, () => machine.board.leds.value, 2, 66_000).map(({ value }) => value)).toEqual([1, 2]);
    machine.type('\r');

    start(machine, 'SEG7');
    changes(machine, () => machine.board.sevenSegment.getState().digits[3] ?? 0, 3, 66_000);
    machine.type('\r');
    const shape = machine.board.sevenSegment.getState().digits[3];
    expect(shape).not.toBe(0);
    machine.line('DIR');
    expect(machine.board.sevenSegment.getState().digits[3]).toBe(shape);
    expect(listFiles(machine.disk.readMedium(0))).toHaveLength(4);
    expect(readFile(machine.disk.readMedium(0), 'KEEP.TXT')).toBeDefined();
  });
});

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

/** Enter キーが送るバイト（ターミナルの設定の 3 つ。CR+LF は、2 バイトが一度に届く）。 */
const ENTER_KEYS: readonly (readonly [string, string])[] = [
  ['CR', '\r'],
  ['LF', '\n'],
  ['CR+LF', '\r\n'],
];

/** SEG7 の 0〜F の形（ソースの `TABLE` の行の値）。 */
function shapesIn(source: string): number[] {
  const lines = source.split('\n');
  const first = lines.findIndex((line) => line.startsWith('TABLE:'));
  return lines
    .slice(first, first + 2)
    .flatMap((line) => [...(line.split(';')[0] ?? '').matchAll(/0x([0-9A-F]{2})/g)].map(([, digits]) => Number.parseInt(digits ?? '', 16)));
}

const SHAPES = shapesIn(sourceOf('SEG7'));

/**
 * 名前を打って、プログラムが説明を出し、最初の値をポートに出すところまで動かす。それまでに出た文字を返す。
 * `after` は、名前の後に一度に届くもの（ふつうは Enter の CR）。
 */
function start(machine: Machine, name: SampleName, after = '\r'): string {
  send(machine, `${name}${after}`);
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
  it('説明を 1 行出して、0 から順に数え、255 の次は 0 に戻る', () => {
    const machine = booted();
    expect(start(machine, 'LED')).toBe(`LED\r\r\n${MESSAGES.LED}`);
    expect(machine.board.leds.value).toBe(0);
    const values = changes(machine, () => machine.board.leds.value, 257, 66_000).map(({ value }) => value);
    expect(values).toEqual([...Array.from({ length: 255 }, (_, index) => index + 1), 0, 1]);
  }, 60_000);

  it('進む間隔は、4 MHz で 0.1〜0.15 秒', () => {
    const machine = booted();
    start(machine, 'LED');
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

describe('始まり方（3 本とも）', () => {
  /** 動いているプログラムの出す値が、4 MHz の 0.6 秒の間に変わる（DIP は、スイッチを変える）。 */
  function expectRunning(machine: Machine, name: SampleName): void {
    const before = [machine.board.leds.value, ...machine.board.sevenSegment.getState().digits];
    if (name === 'DIP') {
      machine.board.dip.setValue(0x11);
    }
    runBatch(machine.board, { maxTStates: CLOCK_HZ * 0.6 });
    expect([machine.board.leds.value, ...machine.board.sevenSegment.getState().digits]).not.toEqual(before);
    expect(String.fromCharCode(...machine.board.uart.takeOutput())).toBe('');
  }

  // CCP は CR で行を終えるので、CR+LF の LF は、受信に残ったまま、プログラムが始まる（4B20A-M01）。
  it.each(NAMES.flatMap((name) => ENTER_KEYS.map(([label, enter]) => [name, label, enter] as const)))(
    '%s は、Enter が %s でも、始まって動き続け、同じ Enter で終わる',
    (name, _label, enter) => {
      const machine = booted();
      expect(start(machine, name, enter)).toBe(`${name}\r\r\n${MESSAGES[name]}`);
      expectRunning(machine, name);
      expect(machine.type(enter)).toBe('\r\nA>');
      expect(machine.line('TYPE KEEP.TXT')).toBe('TYPE KEEP.TXT\r\r\nkeep\r\n\r\nA>');
    },
  );

  it.each(NAMES)('%s は、名前と一緒に貼り付けた続きの行で終わらない。続きの行は、コマンドにもならない', (name) => {
    const machine = booted();
    const before = Array.from(machine.disk.readMedium(0));
    expect(start(machine, name, '\rERA *.*\rY\r')).toBe(`${name}\r\r\n${MESSAGES[name]}`);
    expectRunning(machine, name);
    expect(machine.type('\r')).toBe('\r\nA>');
    expect(Array.from(machine.disk.readMedium(0))).toEqual(before);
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

  // 入力を見るのは、1 つ進むごと。読み捨てる文字が多いと、その分だけ長くなる。
  it.each(NAMES)('%s は、Enter だけなら、4 MHz で 0.26 秒までに終わる', (name) => {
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

  it.each(NAMES)('%s は、1 文字ずつ打つと、最初の 1 文字で終わる。続きは、A> に入る', (name) => {
    const machine = booted();
    start(machine, name);
    // ターミナルは、打った文字を 1 つずつ送る（Enter を待たない）。
    const [first = '', ...rest] = 'TYPE KEEP.TXT\r';
    expect(machine.type(first)).toBe('\r\nA>');
    expect(rest.map((character) => machine.type(character)).join('')).toBe('YPE KEEP.TXT\r\r\nYPE?\r\nA>');
    expect(machine.line('TYPE KEEP.TXT')).toBe('TYPE KEEP.TXT\r\r\nkeep\r\n\r\nA>');
  });
});

describe('終わった後の表示と、2 回目の実行（3 本とも）', () => {
  /** LED と 7 セグメントに、今出ている値。 */
  function shown(machine: Machine): { readonly leds: number; readonly digits: readonly number[] } {
    return { leds: machine.board.leds.value, digits: [...machine.board.sevenSegment.getState().digits] };
  }

  /** 動いている間に、値を 3 つ進める（DIP は、スイッチを 3 回変える）。進むたびの値を返す。 */
  function advance(machine: Machine, name: SampleName): number[] {
    if (name === 'DIP') {
      return [0x12, 0x25, 0xA5].map((value) => {
        machine.board.dip.setValue(value);
        runBatch(machine.board, { maxTStates: 5_000 });
        return machine.board.leds.value;
      });
    }
    const read = name === 'LED' ? () => machine.board.leds.value : () => machine.board.sevenSegment.getState().digits[3] ?? -1;
    return changes(machine, read, 3, 1_000).map(({ value }) => value);
  }

  const RUNS: readonly {
    readonly name: SampleName;
    readonly first: ReturnType<typeof shown>;
    readonly steps: readonly number[];
    readonly last: ReturnType<typeof shown>;
  }[] = [
    { name: 'LED', first: { leds: 0, digits: [0, 0, 0, 0] }, steps: [1, 2, 3], last: { leds: 3, digits: [0, 0, 0, 0] } },
    // スイッチ 7 が入っている 0xA5 は、反転して 0x5A
    { name: 'DIP', first: { leds: 0, digits: [0, 0, 0, 0] }, steps: [0x12, 0x25, 0x5A], last: { leds: 0x5A, digits: [0, 0, 0, 0] } },
    {
      name: 'SEG7',
      first: { leds: 0, digits: [0, 0, 0, SHAPES[0] ?? -1] },
      steps: SHAPES.slice(1, 4),
      last: { leds: 0, digits: [0, 0, 0, SHAPES[3] ?? -1] },
    },
  ];

  it.each(RUNS)('$name は、終わる直前の値を残し、次に動かすと、初めの値から始まる', ({ name, first, steps, last }) => {
    const machine = booted();
    for (let run = 0; run < 2; run += 1) {
      machine.board.dip.setValue(0);
      start(machine, name);
      expect(shown(machine)).toEqual(first);
      expect(advance(machine, name)).toEqual(steps);
      expect(shown(machine)).toEqual(last);
      expect(machine.type('\r')).toBe('\r\nA>');
      expect(shown(machine)).toEqual(last);
      // 終わった後は、スイッチを変えても、ほかのコマンドを動かしても、変わらない。
      machine.board.dip.setValue(0x0F);
      expect(machine.line('DIR')).toContain('KEEP     TXT');
      expect(shown(machine)).toEqual(last);
    }
    expect(listFiles(machine.disk.readMedium(0))).toHaveLength(4);
    expect(readFile(machine.disk.readMedium(0), 'KEEP.TXT')).toBeDefined();
  });
});

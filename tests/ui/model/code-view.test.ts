import { describe, expect, it } from 'vitest';
import { createAsm80Adapter, createSourceMap } from '../../../src/assembler';
import type { AssembleError } from '../../../src/assembler';
import {
  DISASSEMBLY_DEFAULT_VISIBLE_ROWS,
  DISASSEMBLY_OVERSCAN_ROWS,
  DISASSEMBLY_ROW_HEIGHT,
  MAX_DISASSEMBLY_BYTES,
  UNMAPPED_WINDOW_BYTES,
  breakpointAddressOfLine,
  breakpointsOnLine,
  buildDisassemblyView,
  buildSourceMarks,
  clampErrorLines,
  countLines,
  disassemblyTableLines,
  programSegments,
  programSourceMap,
  visibleDisassemblyWindow,
} from '../../../src/ui/model/code-view';
import type { DisassemblyView } from '../../../src/ui/model/code-view';
import type { LoadedProgram } from '../../../src/ui/model/workbench';
import { Workbench } from '../../../src/ui/model/workbench';
import type { WorkbenchSnapshot } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';
import { EOF_RECORD, dataRecord } from '../../helpers/intel-hex';
import { assembledProgram } from '../../helpers/loaded-program';

// 行番号: 1 空行、2 ORG、3 XOR A、4 INC A、5 OUT、6 JR、7 DB（12 バイト）
const PROGRAM = `
        ORG  0x0000
START:  XOR  A
LOOP:   INC  A
        OUT  (0x10),A
        JR   LOOP
TABLE:  DB   1,2,3,4,5,6,7,8,9,10,11,12
`;
const LINE_XOR = 3;
const LINE_INC = 4;
const LINE_OUT = 5;
const LINE_JR = 6;
const LINE_TABLE = 7;
const ADDRESS_INC = 0x0001;
const ADDRESS_OUT = 0x0002;
const ADDRESS_JR = 0x0004;
const ADDRESS_TABLE = 0x0006;

interface Loaded {
  readonly workbench: Workbench;
  readonly peek: (address: number) => number;
  snapshot(): WorkbenchSnapshot;
  /** `PC` だけを差し替えたスナップショット。 */
  at(pc: number): WorkbenchSnapshot;
}

function create(): Loaded {
  const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
  const snapshot = (): WorkbenchSnapshot => workbench.getSnapshot();
  return {
    workbench,
    peek: (address) => workbench.board.memory.peek(address),
    snapshot,
    at: (pc) => ({ ...snapshot(), cpu: { ...snapshot().cpu, PC: pc } }),
  };
}

async function load(source: string): Promise<Loaded> {
  const loaded = create();
  expect((await loaded.workbench.loadSource(source)).status).toBe('loaded');
  return loaded;
}

/** 逆アセンブルの行を「アドレス 文字列」の形にして、まとまりごとに並べる。 */
function textOf(view: DisassemblyView): string[][] {
  return view.blocks.map(({ rows }) =>
    rows.map(({ address, text }) => `${address.toString(16).padStart(4, '0')} ${text}`),
  );
}

describe('countLines', () => {
  it.each([
    ['', 1],
    ['a', 1],
    ['a\n', 2],
    ['a\nb', 2],
    ['\n\n', 3],
    ['a\nb\nc\n', 4],
    // CR だけの改行と CRLF も数える（CRLF は 1 つ）。エディタとアセンブラの数え方と同じ。
    ['a\rb', 2],
    ['a\r\nb', 2],
    ['a\r\n', 2],
    ['a\n\rb', 3],
    ['\r\r\n\n', 4],
  ])('%j は %i 行', (source, expected) => {
    expect(countLines(source)).toBe(expected);
  });
});

describe('clampErrorLines', () => {
  const clamp = (lines: (number | undefined)[], source: string): (number | undefined)[] =>
    clampErrorLines(
      lines.map((line) => ({ line, message: 'm' })),
      source,
    ).map(({ line }) => line);

  it('範囲内の行番号はそのまま', () => {
    expect(clamp([1, 2, 3], 'a\nb\nc')).toEqual([1, 2, 3]);
  });

  it('範囲外の行番号は、1〜総行数に収める', () => {
    expect(clamp([0, -5, 4, 1000], 'a\nb\nc')).toEqual([1, 1, 3, 3]);
  });

  it('空のソースは 1 行として扱う', () => {
    expect(clamp([0, 1, 2], '')).toEqual([1, 1, 1]);
  });

  it('行番号が分からないものは、分からないまま', () => {
    expect(clamp([undefined, 1.5, Number.NaN, Number.POSITIVE_INFINITY], 'a\nb')).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('メッセージと順序は変えず、元の配列も変えない', () => {
    const errors: AssembleError[] = [
      { line: 9, message: 'second line' },
      { line: undefined, message: 'unknown' },
    ];
    expect(clampErrorLines(errors, 'a\nb')).toEqual([
      { line: 2, message: 'second line' },
      { line: undefined, message: 'unknown' },
    ]);
    expect(errors[0]?.line).toBe(9);
  });
});

describe('breakpointAddressOfLine / breakpointsOnLine', () => {
  it('命令の行は、その命令のアドレス', async () => {
    const { snapshot } = await load(PROGRAM);
    const sourceMap = assembledProgram(snapshot().program)?.assembled.sourceMap ?? createSourceMap([]);
    expect(breakpointAddressOfLine(sourceMap, LINE_XOR)).toBe(0x0000);
    expect(breakpointAddressOfLine(sourceMap, LINE_INC)).toBe(ADDRESS_INC);
    expect(breakpointAddressOfLine(sourceMap, LINE_JR)).toBe(ADDRESS_JR);
  });

  it.each([0, 1, 2, LINE_TABLE, 8, 99, -1])('命令の無い行 %i は undefined', async (line) => {
    const { snapshot } = await load(PROGRAM);
    const sourceMap = assembledProgram(snapshot().program)?.assembled.sourceMap ?? createSourceMap([]);
    expect(breakpointAddressOfLine(sourceMap, line)).toBeUndefined();
  });

  it('行の命令の先頭にあるブレークポイントだけを、昇順で返す', async () => {
    const { snapshot } = await load(PROGRAM);
    const sourceMap = assembledProgram(snapshot().program)?.assembled.sourceMap ?? createSourceMap([]);
    // 0x0003 は OUT の 2 バイト目（命令の途中）。
    const breakpoints = new Set([ADDRESS_JR, 0x0003, ADDRESS_OUT, ADDRESS_TABLE, 0x8000]);
    expect(breakpointsOnLine(sourceMap, breakpoints, LINE_OUT)).toEqual([ADDRESS_OUT]);
    expect(breakpointsOnLine(sourceMap, breakpoints, LINE_JR)).toEqual([ADDRESS_JR]);
    expect(breakpointsOnLine(sourceMap, breakpoints, LINE_TABLE)).toEqual([]);
    expect(breakpointsOnLine(sourceMap, breakpoints, LINE_INC)).toEqual([]);
  });
});

describe('マクロの本体の行（1 行が複数のアドレスに対応する）', () => {
  // 本体の行（2 行目）は 0x0000 と 0x0002 の 2 か所に展開される。
  const MACRO = [
    'BUMP:   .MACRO',
    '        INC  A',
    '        .ENDM',
    '        BUMP',
    '        NOP',
    '        BUMP',
    '        HALT',
  ].join('\n');

  it('その行のブレークポイントを、置いた順によらず昇順で返す', async () => {
    const { snapshot } = await load(MACRO);
    const sourceMap = assembledProgram(snapshot().program)?.assembled.sourceMap ?? createSourceMap([]);
    expect(breakpointAddressOfLine(sourceMap, 2)).toBe(0x0000);
    expect(breakpointsOnLine(sourceMap, new Set([0x0002, 0x0001, 0x0000]), 2)).toEqual([0x0000, 0x0002]);
    expect(breakpointsOnLine(sourceMap, new Set([0x0002]), 2)).toEqual([0x0002]);
  });

  it('どちらか一方にあれば、その行に印を出す（1 つだけ）', async () => {
    const { workbench, snapshot } = await load(MACRO);
    workbench.toggleBreakpoint(0x0002);
    expect(buildSourceMarks(snapshot()).breakpointLines).toEqual([2]);
    workbench.toggleBreakpoint(0x0000);
    expect(buildSourceMarks(snapshot()).breakpointLines).toEqual([2]);
  });
});

describe('buildSourceMarks', () => {
  it('プログラムを載せる前は、印が無い', () => {
    const { snapshot } = create();
    expect(buildSourceMarks(snapshot())).toEqual({
      currentLine: undefined,
      breakpointLines: [],
      breakableLines: [],
      errorLines: [],
    });
  });

  it('載せた直後は、最初の命令の行が実行中の行', async () => {
    const { snapshot } = await load(PROGRAM);
    expect(buildSourceMarks(snapshot())).toEqual({
      currentLine: LINE_XOR,
      breakpointLines: [],
      breakableLines: [LINE_XOR, LINE_INC, LINE_OUT, LINE_JR],
      errorLines: [],
    });
  });

  it('Step のたびに、実行中の行が進む', async () => {
    const { workbench, snapshot } = await load(PROGRAM);
    const lines: (number | undefined)[] = [];
    for (let step = 0; step < 6; step++) {
      workbench.step();
      lines.push(buildSourceMarks(snapshot()).currentLine);
    }
    expect(lines).toEqual([LINE_INC, LINE_OUT, LINE_JR, LINE_INC, LINE_OUT, LINE_JR]);
  });

  it('PC が命令の途中やデータの中にあっても、その行を指す', async () => {
    const { at } = await load(PROGRAM);
    expect(buildSourceMarks(at(0x0003)).currentLine).toBe(LINE_OUT);
    expect(buildSourceMarks(at(ADDRESS_TABLE)).currentLine).toBe(LINE_TABLE);
    expect(buildSourceMarks(at(ADDRESS_TABLE + 11)).currentLine).toBe(LINE_TABLE);
  });

  it('PC がプログラムの外にあれば、実行中の行は無い', async () => {
    const { at } = await load(PROGRAM);
    expect(buildSourceMarks(at(ADDRESS_TABLE + 12)).currentLine).toBeUndefined();
    expect(buildSourceMarks(at(0x4000)).currentLine).toBeUndefined();
    expect(buildSourceMarks(at(0xFFFF)).currentLine).toBeUndefined();
  });

  it('ブレークポイントの行は昇順で、命令の先頭に無いものは含めない', async () => {
    const { workbench, snapshot } = await load(PROGRAM);
    for (const address of [ADDRESS_JR, 0x0003, ADDRESS_INC, ADDRESS_TABLE, 0x8000]) {
      workbench.toggleBreakpoint(address);
    }
    expect(buildSourceMarks(snapshot()).breakpointLines).toEqual([LINE_INC, LINE_JR]);
  });

  it('未反映の変更があるあいだは、実行中の行とブレークポイントの印を出さない', async () => {
    const { workbench, snapshot } = await load(PROGRAM);
    workbench.toggleBreakpoint(ADDRESS_JR);
    workbench.setSource(`\n${PROGRAM}`);
    expect(buildSourceMarks(snapshot())).toEqual({
      currentLine: undefined,
      breakpointLines: [],
      breakableLines: [],
      errorLines: [],
    });
    // 元に戻せば、また出る。
    workbench.setSource(PROGRAM);
    expect(buildSourceMarks(snapshot())).toMatchObject({
      currentLine: LINE_XOR,
      breakpointLines: [LINE_JR],
    });
  });

  it('エラーの行は昇順で重複なし。行の分からないエラーは含めない', async () => {
    const { snapshot } = await load(PROGRAM);
    const assembleErrors: AssembleError[] = [
      { line: 5, message: 'b' },
      { line: undefined, message: 'unknown' },
      { line: 2, message: 'a' },
      { line: 5, message: 'c' },
    ];
    expect(buildSourceMarks({ ...snapshot(), assembleErrors }).errorLines).toEqual([2, 5]);
  });

  it('アセンブルに失敗した後は、エラーの行だけを出す（前のプログラムの印は出さない）', async () => {
    const { workbench, snapshot } = await load(PROGRAM);
    workbench.toggleBreakpoint(ADDRESS_JR);
    await workbench.loadSource('        ORG 0\n        NOP\n        LD   A,\n');
    expect(buildSourceMarks(snapshot())).toEqual({
      currentLine: undefined,
      breakpointLines: [],
      breakableLines: [],
      errorLines: [3],
    });
  });
});

/** 0x0010 に `XOR A` / `INC A`、0x0020 に `HALT` を置く HEX。 */
const HEX_TEXT = [dataRecord(0x0020, [0x76]), dataRecord(0x0010, [0xAF, 0x3C]), EOF_RECORD].join('\n');

function loadHex(loaded: Loaded): Loaded {
  expect(loaded.workbench.loadHex('code.ihx', HEX_TEXT).status).toBe('loaded');
  return loaded;
}

describe('programSourceMap / programSegments', () => {
  it('何も載っていなければ、対応も範囲も無い', () => {
    expect(programSourceMap(undefined)).toBeUndefined();
    expect(programSegments(undefined)).toEqual([]);
  });

  it('アセンブルしたものは、アセンブラの対応と範囲', async () => {
    const { snapshot } = await load(PROGRAM);
    const assembled = assembledProgram(snapshot().program)?.assembled;
    expect(programSourceMap(snapshot().program)).toBe(assembled?.sourceMap);
    expect(programSegments(snapshot().program)).toBe(assembled?.segments);
  });

  it('Intel HEX は、対応が無く、範囲は読み込みの結果', () => {
    const { snapshot } = loadHex(create());
    const program = snapshot().program;
    expect(programSourceMap(program)).toBeUndefined();
    expect(programSegments(program)).toBe(program?.kind === 'hex' ? program.hex.segments : undefined);
    expect(programSegments(program).map(({ address, bytes }) => [address, Array.from(bytes)])).toEqual([
      [0x0010, [0xAF, 0x3C]],
      [0x0020, [0x76]],
    ]);
  });
});

describe('buildSourceMarks: Intel HEX', () => {
  it('HEX を表示しているあいだは、印が無い（ブレークポイントがあっても）', async () => {
    const loaded = loadHex(await load(PROGRAM));
    loaded.workbench.toggleBreakpoint(0x0010);
    expect(loaded.snapshot().dirty).toBe(false);
    expect(buildSourceMarks(loaded.snapshot())).toEqual({
      currentLine: undefined,
      breakpointLines: [],
      breakableLines: [],
      errorLines: [],
    });
  });

  it('エディタに戻しても、行と番地の対応は無い。アセンブルのエラーの行は出す', async () => {
    const loaded = loadHex(await load(PROGRAM));
    loaded.workbench.showEditor();
    expect(buildSourceMarks(loaded.snapshot())).toEqual({
      currentLine: undefined,
      breakpointLines: [],
      breakableLines: [],
      errorLines: [],
    });
    expect((await loaded.workbench.loadSource('        ORG 0\n        LD A,\n')).status).toBe('failed');
    expect(loaded.snapshot().program?.kind).toBe('hex');
    expect(buildSourceMarks(loaded.snapshot())).toMatchObject({ currentLine: undefined, errorLines: [2] });
  });
});

describe('buildDisassemblyView', () => {
  it('プログラムを載せる前は、PC から 32 バイトぶんを表示する', () => {
    const { snapshot, peek } = create();
    const view = buildDisassemblyView(peek, snapshot());
    expect(view.truncated).toBe(false);
    expect(view.blocks).toHaveLength(1);
    const rows = view.blocks[0]?.rows ?? [];
    expect(rows).toHaveLength(UNMAPPED_WINDOW_BYTES);
    expect(rows[0]).toEqual({
      address: 0x0000,
      bytes: [0x00],
      text: 'NOP',
      kind: 'instruction',
      current: true,
      breakpoint: false,
      sourceLine: undefined,
    });
    expect(rows.filter(({ current }) => current)).toHaveLength(1);
  });

  it('プログラムの範囲を、ソースの行の切れ目どおりに表示する', async () => {
    const { snapshot, peek } = await load(PROGRAM);
    const view = buildDisassemblyView(peek, snapshot());
    expect(view.truncated).toBe(false);
    expect(textOf(view)).toEqual([
      [
        '0000 XOR A',
        '0001 INC A',
        '0002 OUT (0x10),A',
        '0004 JR 0x0001',
        '0006 DB 0x01,0x02,0x03,0x04,0x05,0x06,0x07,0x08',
        '000e DB 0x09,0x0A,0x0B,0x0C',
      ],
    ]);
  });

  it('それぞれの行に、ソースの行番号・バイト列・種類が付く', async () => {
    const { snapshot, peek } = await load(PROGRAM);
    const rows = buildDisassemblyView(peek, snapshot()).blocks[0]?.rows ?? [];
    expect(rows.map(({ sourceLine }) => sourceLine)).toEqual([
      LINE_XOR,
      LINE_INC,
      LINE_OUT,
      LINE_JR,
      LINE_TABLE,
      LINE_TABLE,
    ]);
    expect(rows.map(({ kind }) => kind)).toEqual([
      'instruction',
      'instruction',
      'instruction',
      'instruction',
      'data',
      'data',
    ]);
    expect(rows[2]?.bytes).toEqual([0xD3, 0x10]);
  });

  it('PC の行だけが current。Step のたびに動く', async () => {
    const { workbench, snapshot, peek } = await load(PROGRAM);
    const currentAddresses = (): number[] =>
      (buildDisassemblyView(peek, snapshot()).blocks[0]?.rows ?? [])
        .filter(({ current }) => current)
        .map(({ address }) => address);
    expect(currentAddresses()).toEqual([0x0000]);
    workbench.step();
    expect(currentAddresses()).toEqual([ADDRESS_INC]);
    workbench.step();
    workbench.step();
    expect(currentAddresses()).toEqual([ADDRESS_JR]);
    workbench.step();
    expect(currentAddresses()).toEqual([ADDRESS_INC]);
  });

  it('ブレークポイントの印は、行の先頭アドレスに置かれたものだけ', async () => {
    const { workbench, snapshot, peek } = await load(PROGRAM);
    workbench.toggleBreakpoint(ADDRESS_OUT);
    workbench.toggleBreakpoint(0x0005);
    workbench.toggleBreakpoint(ADDRESS_TABLE);
    const rows = buildDisassemblyView(peek, snapshot()).blocks[0]?.rows ?? [];
    expect(rows.filter(({ breakpoint }) => breakpoint).map(({ address }) => address)).toEqual([
      ADDRESS_OUT,
      ADDRESS_TABLE,
    ]);
  });

  it('エディタで編集中でも、メモリに載っているプログラムの対応表で表示する', async () => {
    const { workbench, snapshot, peek } = await load(PROGRAM);
    const before = buildDisassemblyView(peek, snapshot());
    workbench.setSource('; まったく別の内容');
    expect(buildDisassemblyView(peek, snapshot())).toEqual(before);
  });

  it('PC がプログラムの外にあるときは、PC からの範囲を別のまとまりで足す', async () => {
    const { at, peek } = await load(PROGRAM);
    const view = buildDisassemblyView(peek, at(0x4000));
    expect(view.blocks).toHaveLength(2);
    expect(view.blocks[0]?.rows[0]?.address).toBe(0x0000);
    expect(view.blocks[0]?.rows.some(({ current }) => current)).toBe(false);
    const window = view.blocks[1]?.rows ?? [];
    expect(window).toHaveLength(UNMAPPED_WINDOW_BYTES);
    expect(window[0]).toMatchObject({ address: 0x4000, current: true, sourceLine: undefined });
    expect(window.at(-1)?.address).toBe(0x4000 + UNMAPPED_WINDOW_BYTES - 1);
  });

  it('プログラムの終わりの次のアドレスは、もうプログラムの外', async () => {
    const { at, peek } = await load(PROGRAM);
    const end = ADDRESS_TABLE + 12;
    const inside = buildDisassemblyView(peek, at(end - 1));
    expect(inside.blocks).toHaveLength(1);
    const outside = buildDisassemblyView(peek, at(end));
    expect(outside.blocks).toHaveLength(2);
    expect(outside.blocks[1]?.rows[0]).toMatchObject({ address: end, current: true });
    expect(outside.blocks[1]?.rows).toHaveLength(UNMAPPED_WINDOW_BYTES);
  });

  it('セグメントが番地の順に並んでいなくても、番地の順に表示する', async () => {
    const { snapshot, peek } = await load(PROGRAM);
    const base = snapshot();
    const assembled = assembledProgram(base.program)?.assembled;
    if (assembled === undefined) {
      throw new Error('The program is not loaded');
    }
    // アダプタは番地の順に返すが、表示の側もそれに頼らない。
    const segments = [
      { address: 0x0004, bytes: Uint8Array.of(0x18, 0xFB) },
      { address: 0x0000, bytes: Uint8Array.of(0xAF, 0x3C) },
    ];
    const view = buildDisassemblyView(peek, {
      ...base,
      program: { kind: 'assembly', source: PROGRAM, assembled: { ...assembled, segments } },
    });
    expect(textOf(view)).toEqual([
      ['0000 XOR A', '0001 INC A'],
      ['0004 JR 0x0001'],
    ]);
  });

  it('ソースに後ろの番地から先に書いてあっても、番地の順に並べる', async () => {
    const source = '        ORG 0x4000\n        HALT\n        ORG 0x0000\n        JP   0x4000\n';
    const { snapshot, peek } = await load(source);
    expect(textOf(buildDisassemblyView(peek, snapshot()))).toEqual([
      ['0000 JP 0x4000'],
      ['4000 HALT'],
    ]);
  });

  it('PC からの範囲は、プログラムの手前にあれば先に並び、プログラムに重ならない', async () => {
    const { at, peek } = await load('        ORG 0x0010\n        NOP\n        HALT\n');
    const view = buildDisassemblyView(peek, at(0x0008));
    expect(view.blocks.map(({ rows }) => rows[0]?.address)).toEqual([0x0008, 0x0010]);
    // 0x0008 から、プログラムの始まり（0x0010）の手前まで。
    expect(view.blocks[0]?.rows.map(({ address }) => address)).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
    expect(textOf(view)[1]).toEqual(['0010 NOP', '0011 HALT']);
  });

  it('PC からの範囲は、メモリの終わりを越えない', async () => {
    const { at, peek } = await load(PROGRAM);
    const view = buildDisassemblyView(peek, at(0xFFF8));
    const window = view.blocks[1]?.rows ?? [];
    expect(window.map(({ address }) => address)).toEqual([
      0xFFF8, 0xFFF9, 0xFFFA, 0xFFFB, 0xFFFC, 0xFFFD, 0xFFFE, 0xFFFF,
    ]);
  });

  it('PC が命令の途中にあるときは、PC を行の先頭にして、手前の半端を DB にする', async () => {
    const { at, peek } = await load(PROGRAM);
    // 0x0003 は OUT (0x10),A の 2 バイト目（0x10 = DJNZ のオペコード）。
    const view = buildDisassemblyView(peek, at(0x0003));
    const rows = view.blocks[0]?.rows ?? [];
    expect(rows.find(({ address }) => address === ADDRESS_OUT)).toMatchObject({
      text: 'DB 0xD3',
      kind: 'data',
      current: false,
    });
    expect(rows.find(({ address }) => address === 0x0003)).toMatchObject({ current: true });
    expect(rows.filter(({ current }) => current)).toHaveLength(1);
  });

  it('離れた場所に置いたプログラムは、まとまりを分ける', async () => {
    const source = '        ORG 0x0000\n        JP   0x4000\n        ORG 0x4000\n        HALT\n';
    const { snapshot, peek } = await load(source);
    expect(textOf(buildDisassemblyView(peek, snapshot()))).toEqual([
      ['0000 JP 0x4000'],
      ['4000 HALT'],
    ]);
  });

  it('未実装の命令の行は、DB として表示する', async () => {
    // IN F,(C)（ED 70）は、アセンブラは組み立てるが、マニュアルに無いので実装しない命令
    const { snapshot, peek } = await load('        ORG 0\n        IN F,(C)\n        NOP\n');
    const rows = buildDisassemblyView(peek, snapshot()).blocks[0]?.rows ?? [];
    expect(rows.map(({ text, kind }) => [text, kind])).toEqual([
      ['DB 0xED,0x70', 'unimplemented'],
      ['NOP', 'instruction'],
    ]);
  });

  it('行のバイト列をつなぐと、メモリの内容と一致する', async () => {
    const { snapshot, peek } = await load(PROGRAM);
    const rows = buildDisassemblyView(peek, snapshot()).blocks[0]?.rows ?? [];
    const bytes = rows.flatMap((row) => row.bytes);
    expect(bytes).toEqual(Array.from({ length: bytes.length }, (_, address) => peek(address)));
    expect(bytes).toHaveLength(6 + 12);
  });

  describe('大きなプログラム', () => {
    // LD A,n（2 バイト）を 600 行: 1200 バイトで、上限の 1024 を越える。
    const BIG = `        ORG 0x0000\n${'        LD   A,0x12\n'.repeat(600)}`;

    it(`${MAX_DISASSEMBLY_BYTES} バイトまでは全部を表示する`, async () => {
      const source = `        ORG 0x0000\n${'        LD   A,0x12\n'.repeat(512)}`;
      const { snapshot, peek } = await load(source);
      const view = buildDisassemblyView(peek, snapshot());
      expect(view.truncated).toBe(false);
      expect(view.blocks[0]?.rows).toHaveLength(512);
    });

    it('越えたら、PC の周辺だけを表示する（PC が先頭に近いときは先頭から）', async () => {
      const { snapshot, peek } = await load(BIG);
      const view = buildDisassemblyView(peek, snapshot());
      expect(view.truncated).toBe(true);
      expect(view.blocks).toHaveLength(1);
      const rows = view.blocks[0]?.rows ?? [];
      expect(rows[0]?.address).toBe(0x0000);
      expect(rows).toHaveLength(MAX_DISASSEMBLY_BYTES / 2);
      expect(rows[0]?.current).toBe(true);
    });

    it('PC が奥にあるときは、PC の少し手前から、プログラムの終わりまで', async () => {
      const { at, peek } = await load(BIG);
      const view = buildDisassemblyView(peek, at(1000));
      const rows = view.blocks[0]?.rows ?? [];
      expect(rows[0]?.address).toBe(1000 - MAX_DISASSEMBLY_BYTES / 4);
      expect(rows.at(-1)?.address).toBe(1198);
      expect(rows.filter(({ current }) => current).map(({ address }) => address)).toEqual([1000]);
      expect(rows.every(({ kind }) => kind === 'instruction')).toBe(true);
    });

    it('手前の始まりは、命令の途中にならないよう行の先頭にそろえる', async () => {
      const { at, peek } = await load(BIG);
      // PC = 1001（命令の途中）。256 バイト手前の 745 も命令の途中なので、744 から始める。
      const view = buildDisassemblyView(peek, at(1001));
      const rows = view.blocks[0]?.rows ?? [];
      expect(rows[0]).toMatchObject({ address: 744, text: 'LD A,0x12' });
      expect(rows.filter(({ current }) => current).map(({ address }) => address)).toEqual([1001]);
    });

    describe('1 行で数百バイトあるデータの行', () => {
      /** `JP`（3 バイト）、`length` バイトのデータの行、`TARGET`、1000 バイトのデータの行。 */
      const withDataRow = (length: number): string =>
        ` JP TARGET\n DS ${length},0x55\nTARGET: HALT\n DS 1000,0xAA\n`;
      const DATA_START = 0x0003;

      it('その直後へ飛んでも、現在の命令がちょうど 1 行ある', async () => {
        const { workbench, snapshot, peek } = await load(withDataRow(2048));
        workbench.step();
        const target = DATA_START + 2048;
        expect(snapshot().cpu.PC).toBe(target);

        const view = buildDisassemblyView(peek, snapshot());

        expect(view.truncated).toBe(true);
        const rows = view.blocks[0]?.rows ?? [];
        expect(rows.filter(({ current }) => current).map(({ address, text }) => [address, text])).toEqual([
          [target, 'HALT'],
        ]);
        // データの行の先頭（0x0003）まで戻らず、PC の 256 バイト手前の、行の途中から始める。
        expect(rows[0]).toMatchObject({ address: target - MAX_DISASSEMBLY_BYTES / 4, kind: 'data' });
        expect(rows.at(-1)!.address).toBeLessThan(target - MAX_DISASSEMBLY_BYTES / 4 + MAX_DISASSEMBLY_BYTES);
      });

      it('行の先頭にそろえるのは、PC が範囲の前半に入る場合だけ', async () => {
        // データの行の長さが、PC から行の先頭までの距離になる。
        const near = await load(withDataRow(MAX_DISASSEMBLY_BYTES / 2 - 1));
        const nearPc = DATA_START + MAX_DISASSEMBLY_BYTES / 2 - 1;
        const nearRows = buildDisassemblyView(near.peek, near.at(nearPc)).blocks[0]?.rows ?? [];
        expect(nearRows[0]?.address).toBe(DATA_START);
        expect(nearRows.filter(({ current }) => current).map(({ address }) => address)).toEqual([nearPc]);

        const far = await load(withDataRow(MAX_DISASSEMBLY_BYTES / 2));
        const farPc = DATA_START + MAX_DISASSEMBLY_BYTES / 2;
        const farRows = buildDisassemblyView(far.peek, far.at(farPc)).blocks[0]?.rows ?? [];
        expect(farRows[0]?.address).toBe(farPc - MAX_DISASSEMBLY_BYTES / 4);
        expect(farRows.filter(({ current }) => current).map(({ address }) => address)).toEqual([farPc]);
      });

      it('どの長さでも、現在の命令は範囲に入り、行のバイト列はメモリと一致する', async () => {
        for (const length of [255, 256, 257, 300, 511, 512, 513, 767, 768, 769, 1024, 5000]) {
          const { at, peek } = await load(withDataRow(length));
          const pc = DATA_START + length;
          const rows = buildDisassemblyView(peek, at(pc)).blocks[0]?.rows ?? [];
          expect(rows.filter(({ current }) => current).map(({ text }) => text), String(length)).toEqual(['HALT']);
          let address = rows[0]!.address;
          for (const row of rows) {
            expect(row.address, String(length)).toBe(address);
            expect(row.bytes, String(length)).toEqual(row.bytes.map((_, offset) => peek(address + offset)));
            address += row.bytes.length;
          }
        }
      });
    });

    it('プログラムの途中までしか表示しないこともある', async () => {
      const source = `        ORG 0x0000\n${'        LD   A,0x12\n'.repeat(2000)}`;
      const { at, peek } = await load(source);
      const rows = buildDisassemblyView(peek, at(2000)).blocks[0]?.rows ?? [];
      expect(rows[0]?.address).toBe(2000 - MAX_DISASSEMBLY_BYTES / 4);
      expect(rows.at(-1)?.address).toBe(2000 - MAX_DISASSEMBLY_BYTES / 4 + MAX_DISASSEMBLY_BYTES - 2);
      expect(rows).toHaveLength(MAX_DISASSEMBLY_BYTES / 2);
    });

    it('PC がプログラムの外にあるときは、PC からの範囲だけを表示する', async () => {
      const { at, peek } = await load(BIG);
      const view = buildDisassemblyView(peek, at(0x8000));
      expect(view.truncated).toBe(true);
      expect(view.blocks).toHaveLength(1);
      expect(view.blocks[0]?.rows).toHaveLength(UNMAPPED_WINDOW_BYTES);
      expect(view.blocks[0]?.rows[0]).toMatchObject({ address: 0x8000, current: true });
    });
  });

  describe('Intel HEX', () => {
    it('読み込んだ範囲を番地の順に出し、ソースの行は無い。PC とブレークポイントの印は出す', () => {
      const loaded = loadHex(create());
      loaded.workbench.toggleBreakpoint(0x0011);
      const view = buildDisassemblyView(loaded.peek, loaded.snapshot());
      expect(textOf(view)).toEqual([['0010 XOR A', '0011 INC A'], ['0020 HALT']]);
      expect(view.truncated).toBe(false);
      const rows = view.blocks.flatMap((block) => block.rows);
      expect(rows.map(({ sourceLine }) => sourceLine)).toEqual([undefined, undefined, undefined]);
      expect(rows.map(({ current }) => current)).toEqual([true, false, false]);
      expect(rows.map(({ breakpoint }) => breakpoint)).toEqual([false, true, false]);
    });

    it('PC が範囲の外なら、PC からのまとまりを足す', () => {
      const { peek, at } = loadHex(create());
      const view = buildDisassemblyView(peek, at(0x0100));
      expect(view.blocks).toHaveLength(3);
      expect(view.blocks[2]?.rows[0]).toMatchObject({ address: 0x0100, current: true, sourceLine: undefined });
    });

    it('範囲の一覧は、プログラムごとに 1 回だけ作る（離れたバイトの多い HEX。S2c1-12 の m-4）', () => {
      // 0x0000 から 2 バイトごとに 1 バイト（セグメント 4,096 個）。
      const segments = Array.from({ length: 4096 }, (_, index) => ({ address: index * 2, bytes: Uint8Array.of(0x00) }));
      let reads = 0;
      const sparse = (): LoadedProgram => ({
        kind: 'hex',
        fileName: 'sparse.ihx',
        text: '',
        hex: {
          get segments() {
            reads++;
            return segments;
          },
          entry: 0,
          entrySource: 'lowest-address',
          byteCount: segments.length,
        },
      });
      const { peek, at } = create();
      const program = sparse();
      const frame = (pc: number): DisassemblyView => buildDisassemblyView(peek, { ...at(pc), program });

      // 合計が上限を越えるので、PC を含む範囲（1 バイト）だけ。
      expect(textOf(frame(0x1000))).toEqual([['1000 NOP']]);
      // PC が範囲の外（間の番地）なら、次の範囲の手前までの短い範囲。
      expect(textOf(frame(0x1001))).toEqual([['1001 NOP']]);
      expect(frame(0x1FFE).truncated).toBe(true);
      expect(reads).toBe(1);
      // 別のプログラムなら、作り直す。
      buildDisassemblyView(peek, { ...at(0x1000), program: sparse() });
      expect(reads).toBe(2);
    });
  });
});

describe('disassemblyTableLines', () => {
  it('まとまりが 1 つなら、行をそのまま並べる', async () => {
    const { peek, snapshot } = await load(PROGRAM);
    const view = buildDisassemblyView(peek, snapshot());
    const lines = disassemblyTableLines(view);
    expect(view.blocks).toHaveLength(1);
    expect(lines.every((line) => line.kind === 'row')).toBe(true);
    expect(lines.map((line) => (line.kind === 'row' ? line.row : undefined))).toEqual(view.blocks[0]?.rows);
    // 読み上げ用の行の番号は、見出し（1）の次から 1 ずつ
    expect(lines.map((line) => (line.kind === 'row' ? line.rowIndex : undefined))).toEqual(
      lines.map((_, index) => index + 2),
    );
  });

  it('まとまりの間に、区切りの行を 1 行ずつはさむ', async () => {
    const { at, peek } = await load(PROGRAM);
    const view = buildDisassemblyView(peek, at(0x4000));
    const lines = disassemblyTableLines(view);
    const programRows = view.blocks[0]?.rows.length ?? 0;
    expect(programRows).toBeGreaterThan(0);
    expect(lines).toHaveLength(programRows + 1 + UNMAPPED_WINDOW_BYTES);
    expect(lines.findIndex((line) => line.kind === 'gap')).toBe(programRows);
    expect(lines.filter((line) => line.kind === 'gap')).toHaveLength(1);
    expect(lines[programRows + 1]).toMatchObject({ kind: 'row', row: { address: 0x4000, current: true } });
    // 区切りの行は、読み上げ用の行の番号に数えない
    expect(lines[programRows - 1]).toMatchObject({ kind: 'row', rowIndex: programRows + 1 });
    expect(lines[programRows + 1]).toMatchObject({ kind: 'row', rowIndex: programRows + 2 });
    expect(lines.at(-1)).toMatchObject({ kind: 'row', rowIndex: lines.length });
  });

  it('まとまりが無ければ、行も無い', () => {
    expect(disassemblyTableLines({ blocks: [], truncated: false })).toEqual([]);
  });
});

describe('visibleDisassemblyWindow', () => {
  const height = DISASSEMBLY_ROW_HEIGHT;

  it('先頭: 見えている行と、後ろの余分', () => {
    // 10 行ぶんの高さなら、端数の行を含めて 11 行が見える。
    expect(visibleDisassemblyWindow(500, 0, 10 * height)).toEqual({
      first: 0,
      count: 11 + DISASSEMBLY_OVERSCAN_ROWS,
    });
  });

  it('途中: 前後に余分を付ける', () => {
    expect(visibleDisassemblyWindow(500, 100 * height + 5, 10 * height)).toEqual({
      first: 100 - DISASSEMBLY_OVERSCAN_ROWS,
      count: DISASSEMBLY_OVERSCAN_ROWS + 11 + DISASSEMBLY_OVERSCAN_ROWS,
    });
  });

  it('末尾: 行の総数で切る', () => {
    // 500 行・10 行ぶんの高さなら、スクロールできるのは 490 行目まで。490〜499 行目が見える。
    expect(visibleDisassemblyWindow(500, 490 * height, 10 * height)).toEqual({
      first: 490 - DISASSEMBLY_OVERSCAN_ROWS,
      count: DISASSEMBLY_OVERSCAN_ROWS + 10,
    });
  });

  it('取りうる範囲より先のスクロール位置は、範囲の終わりとみなす（行が減った直後）', () => {
    // 表のほうが短い: 全部の行を描く
    expect(visibleDisassemblyWindow(5, 400 * height, 10 * height)).toEqual({ first: 0, count: 5 });
    // 100 行に減った: ブラウザが詰めた後の位置（90 行目）と同じ範囲を描く
    const clamped = visibleDisassemblyWindow(100, 90 * height, 10 * height);
    expect(clamped).toEqual({ first: 90 - DISASSEMBLY_OVERSCAN_ROWS, count: DISASSEMBLY_OVERSCAN_ROWS + 10 });
    expect(visibleDisassemblyWindow(100, 400 * height, 10 * height)).toEqual(clamped);
    expect(visibleDisassemblyWindow(100, 90 * height + 1, 10 * height)).toEqual(clamped);
    // 範囲の終わりの 1 ピクセル手前は、まだ 89 行目が見えている
    expect(visibleDisassemblyWindow(100, 90 * height - 1, 10 * height)).toEqual({
      first: 89 - DISASSEMBLY_OVERSCAN_ROWS,
      count: DISASSEMBLY_OVERSCAN_ROWS + 11,
    });
  });

  it('高さが測れなければ、行の総数で収める（取りうる範囲が分からないため）', () => {
    expect(visibleDisassemblyWindow(100, 400 * height, 0)).toEqual({
      first: 99 - DISASSEMBLY_OVERSCAN_ROWS,
      count: 1 + DISASSEMBLY_OVERSCAN_ROWS,
    });
  });

  it('高さが測れなければ、決まった行数が見えているとみなす', () => {
    for (const viewportHeight of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(visibleDisassemblyWindow(500, 0, viewportHeight)).toEqual({
        first: 0,
        count: DISASSEMBLY_DEFAULT_VISIBLE_ROWS + DISASSEMBLY_OVERSCAN_ROWS,
      });
    }
  });

  it('スクロール位置が読めない値なら、先頭とみなす', () => {
    for (const scrollTop of [-50, Number.NaN, Number.NEGATIVE_INFINITY]) {
      expect(visibleDisassemblyWindow(500, scrollTop, 10 * height)).toEqual({
        first: 0,
        count: 11 + DISASSEMBLY_OVERSCAN_ROWS,
      });
    }
  });

  it('行が無ければ、何も描かない', () => {
    expect(visibleDisassemblyWindow(0, 0, 10 * height)).toEqual({ first: 0, count: 0 });
    expect(visibleDisassemblyWindow(0, 0, 0)).toEqual({ first: 0, count: 0 });
  });
});

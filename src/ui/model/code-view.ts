// ソースと逆アセンブルの表示内容を、スナップショットから組み立てる。
//
// 「どの行を強調するか」「どこにブレークポイントの印を出すか」「どの範囲を逆アセンブルするか」を
// ここで決め、コンポーネントは並べるだけにする（React に依存しないので、Node.js 上で直接テストできる）。

import { disassembleRange } from '../../assembler';
import type {
  AssembleError,
  DisassembledLineKind,
  PeekFunction,
  SourceMap,
} from '../../assembler';
import type { LoadedProgram, WorkbenchSnapshot } from './workbench';

const ADDRESS_SPACE_SIZE = 0x10000;

/**
 * ソースの行数。空のソースも 1 行と数える。改行は LF・CRLF・CR だけのもの（エディタとアセンブラの
 * 数え方と同じ。CRLF は 1 つの改行。URL から受け取ったソースは、CR だけの改行のこともある）。
 */
export function countLines(source: string): number {
  let lines = 1;
  for (let index = 0; index < source.length; index++) {
    const code = source.charCodeAt(index);
    if (code === 0x0A) {
      lines++;
    } else if (code === 0x0D) {
      lines++;
      if (source.charCodeAt(index + 1) === 0x0A) {
        index++;
      }
    }
  }
  return lines;
}

/**
 * エラーの行番号を、ソースの `1〜総行数` に収める。
 *
 * アセンブラライブラリが範囲外の行番号を返すことがあっても、画面が存在しない行を指さないようにする。
 * 行番号が分からないエラー（`undefined`、整数でない値）は「行不明」のまま返す。
 */
export function clampErrorLines(
  errors: readonly AssembleError[],
  source: string,
): AssembleError[] {
  const lineCount = countLines(source);
  return errors.map(({ line, message }) => ({
    line:
      line === undefined || !Number.isInteger(line)
        ? undefined
        : Math.min(Math.max(line, 1), lineCount),
    message,
  }));
}

/**
 * ソースの `line` 行目に置くブレークポイントのアドレス。
 * 命令を出力した行だけに置ける。それ以外の行（コメント、`EQU`、`DB` など）は undefined。
 */
export function breakpointAddressOfLine(sourceMap: SourceMap, line: number): number | undefined {
  const address = sourceMap.addressOfLine(line);
  if (address === undefined) {
    return undefined;
  }
  return sourceMap.entryAt(address)?.kind === 'code' ? address : undefined;
}

/** アドレス `address` のブレークポイントが、ソースのどの行の命令の先頭にあたるか。 */
function lineOfBreakpoint(sourceMap: SourceMap, address: number): number | undefined {
  const entry = sourceMap.entryAt(address);
  return entry !== undefined && entry.address === address && entry.kind === 'code'
    ? entry.line
    : undefined;
}

/** `line` 行目の命令の先頭に置かれているブレークポイントのアドレス（昇順）。 */
export function breakpointsOnLine(
  sourceMap: SourceMap,
  breakpoints: ReadonlySet<number>,
  line: number,
): number[] {
  return Array.from(breakpoints)
    .filter((address) => lineOfBreakpoint(sourceMap, address) === line)
    .sort((a, b) => a - b);
}

/**
 * 載っているプログラムの、行と番地の対応。アセンブルしたものだけが持ち、Intel HEX と、何も載っていない
 * ときは undefined（docs/architecture.md S2c1-4 (a)）。
 */
export function programSourceMap(program: LoadedProgram | undefined): SourceMap | undefined {
  return program?.kind === 'assembly' ? program.assembled.sourceMap : undefined;
}

/** 載っているプログラムを置いた範囲（アセンブルしたものも Intel HEX も）。何も載っていなければ空。 */
export function programSegments(
  program: LoadedProgram | undefined,
): readonly { readonly address: number; readonly bytes: ArrayLike<number> }[] {
  if (program === undefined) {
    return [];
  }
  return program.kind === 'assembly' ? program.assembled.segments : program.hex.segments;
}

/** ソースのエディタに出す印。行番号は 1 始まりで、昇順に並ぶ。 */
export interface SourceMarks {
  /** 次に実行する命令の行。ソースに対応する行が無ければ undefined。 */
  readonly currentLine: number | undefined;
  /** ブレークポイントが置かれている行。 */
  readonly breakpointLines: readonly number[];
  /** ブレークポイントを置ける行（命令を出力した行）。 */
  readonly breakableLines: readonly number[];
  /** アセンブルのエラーがあった行。 */
  readonly errorLines: readonly number[];
}

type MarksInput = Pick<
  WorkbenchSnapshot,
  'program' | 'dirty' | 'cpu' | 'breakpoints' | 'assembleErrors'
>;

const sortedUnique = (lines: Iterable<number>): number[] =>
  Array.from(new Set(lines)).sort((a, b) => a - b);

/** エラーのあった行（昇順、重複なし）。行の分からないエラーは含めない。 */
export function errorLinesOf(errors: readonly AssembleError[]): number[] {
  return sortedUnique(errors.flatMap(({ line }) => (line === undefined ? [] : [line])));
}

/**
 * ソースのエディタに出す印を組み立てる。
 *
 * ソースを編集してからアセンブルし直すまで（`dirty`）は、メモリの内容とソースが食い違う。
 * その間は、古い対応表のまま行を指さないよう、実行中の行とブレークポイントの印を出さない。
 * Intel HEX が載っているとき（行と番地の対応が無い）も出さない。
 * エラーの行は、最後にアセンブルしたときのものをそのまま出す。
 */
export function buildSourceMarks(snapshot: MarksInput): SourceMarks {
  const errorLines = errorLinesOf(snapshot.assembleErrors);
  const sourceMap = programSourceMap(snapshot.program);
  if (sourceMap === undefined || snapshot.dirty) {
    return { currentLine: undefined, breakpointLines: [], breakableLines: [], errorLines };
  }

  const breakpointLines = sortedUnique(
    Array.from(snapshot.breakpoints).flatMap((address) => {
      const line = lineOfBreakpoint(sourceMap, address);
      return line === undefined ? [] : [line];
    }),
  );
  const breakableLines = sortedUnique(
    sourceMap.entries.filter(({ kind }) => kind === 'code').map(({ line }) => line),
  );
  return {
    currentLine: sourceMap.entryAt(snapshot.cpu.PC)?.line,
    breakpointLines,
    breakableLines,
    errorLines,
  };
}

/** 逆アセンブルの 1 行。 */
export interface DisassemblyRow {
  readonly address: number;
  readonly bytes: readonly number[];
  readonly text: string;
  readonly kind: DisassembledLineKind;
  /** 次に実行する命令（`PC` の位置）。 */
  readonly current: boolean;
  /** この行の先頭アドレスに、ブレークポイントが置かれている。 */
  readonly breakpoint: boolean;
  /** 対応するソースの行（1 始まり）。ソースから作られたバイト列でなければ undefined。 */
  readonly sourceLine: number | undefined;
}

/** アドレスが連続している行のまとまり。 */
export interface DisassemblyBlock {
  readonly rows: readonly DisassemblyRow[];
}

export interface DisassemblyView {
  /** アドレスの昇順。まとまりどうしの間には、表示していないアドレスがある。 */
  readonly blocks: readonly DisassemblyBlock[];
  /** プログラムが大きく、`PC` の周辺だけを表示している。 */
  readonly truncated: boolean;
}

/** 一度に逆アセンブルするバイト数の上限。越えるプログラムでは、`PC` の周辺だけを表示する。 */
export const MAX_DISASSEMBLY_BYTES = 1024;

/** `PC` がプログラムの外にあるときに、`PC` から表示するバイト数。 */
export const UNMAPPED_WINDOW_BYTES = 32;

interface Region {
  readonly start: number;
  /** 終わりのアドレス（このアドレスは含まない）。 */
  readonly end: number;
}

type DisassemblyInput = Pick<WorkbenchSnapshot, 'program' | 'cpu' | 'breakpoints'>;

/**
 * 逆アセンブルの表示内容を組み立てる。
 *
 * - プログラムを置いた範囲（アセンブル結果・Intel HEX のセグメント）を、ソースの対応表の切れ目に従って
 *   表示する（Intel HEX には対応表が無いので、行番号の欄は空）
 * - `PC` がその外にあるときは、`PC` から `UNMAPPED_WINDOW_BYTES` バイトぶんも表示する
 * - 合計が `MAX_DISASSEMBLY_BYTES` を越えるときは、`PC` を含む範囲の、`PC` の周辺だけにする
 *
 * 対応表は、メモリに置いたプログラムのものを使う（エディタで編集中でも、メモリとは一致している）。
 */
export function buildDisassemblyView(peek: PeekFunction, snapshot: DisassemblyInput): DisassemblyView {
  const pc = snapshot.cpu.PC & 0xFFFF;
  const sourceMap = programSourceMap(snapshot.program);
  const regions = listRegions(programRegions(snapshot.program), pc);
  const totalBytes = regions.reduce((sum, { start, end }) => sum + (end - start), 0);

  const truncated = totalBytes > MAX_DISASSEMBLY_BYTES;
  const shown = truncated ? [windowAroundPc(regions, pc, sourceMap)] : regions;

  const blocks = shown.map(({ start, end }) => ({
    rows: disassembleRange(peek, start, end, { sourceMap, pc }).map((line) => ({
      address: line.address,
      bytes: line.bytes,
      text: line.text,
      kind: line.kind,
      current: line.address === pc,
      breakpoint: snapshot.breakpoints.has(line.address),
      sourceLine: sourceMap?.entryAt(line.address)?.line,
    })),
  }));
  return { blocks, truncated };
}

/**
 * プログラムを置いた範囲（番地の昇順。空のセグメントは除く）。プログラムごとに 1 回だけ作って覚えておく
 * （連続実行中はフレームごとに呼ばれる。離れたバイトの多い Intel HEX では、セグメントが数万になる。S2c1-12 の m-4）。
 */
const regionsOfProgram = new WeakMap<LoadedProgram, readonly Region[]>();

function programRegions(program: LoadedProgram | undefined): readonly Region[] {
  if (program === undefined) {
    return [];
  }
  let regions = regionsOfProgram.get(program);
  if (regions === undefined) {
    regions = Object.freeze(
      programSegments(program)
        .filter(({ bytes }) => bytes.length > 0)
        .map(({ address, bytes }) => Object.freeze({ start: address, end: address + bytes.length }))
        .sort((a, b) => a.start - b.start),
    );
    regionsOfProgram.set(program, regions);
  }
  return regions;
}

/** 表示する範囲: プログラムのセグメントと、`PC` がその外にあるなら `PC` からの短い範囲。 */
function listRegions(programRanges: readonly Region[], pc: number): readonly Region[] {
  if (programRanges.some(({ start, end }) => start <= pc && pc < end)) {
    return programRanges;
  }
  // 次のセグメントに重ならず、メモリの終わりも越えないところまで。
  const nextStart = programRanges.find(({ start }) => start > pc)?.start ?? ADDRESS_SPACE_SIZE;
  const end = Math.min(pc + UNMAPPED_WINDOW_BYTES, nextStart);
  return [...programRanges, { start: pc, end }].sort((a, b) => a.start - b.start);
}

/** `PC` を含む範囲のうち、`PC` の少し手前から `MAX_DISASSEMBLY_BYTES` バイトぶん。 */
function windowAroundPc(
  regions: readonly Region[],
  pc: number,
  sourceMap: SourceMap | undefined,
): Region {
  const region = regions.find(({ start, end }) => start <= pc && pc < end);
  if (region === undefined) {
    // listRegions が必ず PC を含む範囲を入れるので、ここには来ない。
    return { start: pc, end: Math.min(pc + UNMAPPED_WINDOW_BYTES, ADDRESS_SPACE_SIZE) };
  }
  const lead = MAX_DISASSEMBLY_BYTES / 4;
  let start = region.start;
  if (pc - region.start > lead) {
    // 命令の途中から始めないよう、対応表の行の先頭にそろえる。
    // ただし、長いデータの行（1 行で数百バイトの `DS` や `DB`）の先頭まで戻ると、`PC` が範囲の
    // 後ろへ押し出される。`PC` が範囲の前半に入らなくなるなら、そろえずに行の途中から始める
    // （行の途中から始めた分は、`DB` として表示される）。
    const target = pc - lead;
    const aligned = sourceMap?.entryAt(target)?.address ?? target;
    start = pc - aligned < MAX_DISASSEMBLY_BYTES / 2 ? aligned : target;
  }
  return { start, end: Math.min(region.end, start + MAX_DISASSEMBLY_BYTES) };
}

/** 逆アセンブルの表の 1 行の高さ（ピクセル）。表の行にこの高さを付け、描く行の範囲を決めるのに使う。 */
export const DISASSEMBLY_ROW_HEIGHT = 24;

/** 枠の高さが測れないとき（表示前、テスト環境）に、見えているとみなす行数。 */
export const DISASSEMBLY_DEFAULT_VISIBLE_ROWS = 40;

/** 見えている範囲の前後に、余分に描いておく行数（スクロールしたときに空白が見えないように）。 */
export const DISASSEMBLY_OVERSCAN_ROWS = 8;

/**
 * 逆アセンブルの表の 1 行: 命令やデータの行か、まとまりの間の区切り（表示していないアドレスがある印）。
 *
 * `rowIndex` は、読み上げ用の表の中での行の番号（`aria-rowindex`）。見出しの行が 1 で、命令やデータの
 * 行は 2 から数える。区切りの行は読み上げに出さない（`aria-hidden`）ので、数えない。
 * 見えている行だけを描くので、描いた行の並びからは番号が分からないため。
 */
export type DisassemblyTableLine =
  | { readonly kind: 'row'; readonly row: DisassemblyRow; readonly rowIndex: number }
  | { readonly kind: 'gap' };

/** 見出しの行の `aria-rowindex`。 */
export const DISASSEMBLY_HEADER_ROW_INDEX = 1;

/** まとまりを、間に区切りの行をはさんで、表の行の並びにする。 */
export function disassemblyTableLines(view: DisassemblyView): DisassemblyTableLine[] {
  const lines: DisassemblyTableLine[] = [];
  let rowIndex = DISASSEMBLY_HEADER_ROW_INDEX;
  view.blocks.forEach((block, index) => {
    if (index > 0) {
      lines.push({ kind: 'gap' });
    }
    for (const row of block.rows) {
      rowIndex++;
      lines.push({ kind: 'row', row, rowIndex });
    }
  });
  return lines;
}

/** 描く行の範囲。 */
export interface DisassemblyLineWindow {
  /** 最初の行（表の行の並びの添字）。 */
  readonly first: number;
  /** 行数。 */
  readonly count: number;
}

/**
 * スクロール位置から、描く行の範囲を決める（見えている行と、その前後の余分）。
 *
 * 大きなプログラムでは表が数百行になる（BASIC で 150〜640 行）。連続実行中は毎フレーム実行中の行が動くので、全部の行を
 * 描いていると、そのたびに表全体のレイアウトがやり直しになり、CPU が遅い状態では 4MHz に届かない。
 *
 * スクロール位置は、実際に取りうる範囲（0 から「行の総数ぶんの高さ − 見えている高さ」まで）に
 * 収めてから使う。表が短くなった直後は、ブラウザがスクロール位置を詰める前の古い値が来ることが
 * あり、そのまま使うと、描く範囲が下に寄って、見えている上の行が欠けるため。
 *
 * @param lineCount 表の行の総数（区切りの行を含む）。
 * @param scrollTop 枠のスクロール位置（ピクセル）。
 * @param viewportHeight 行が見えている部分の高さ（ピクセル。見出しの行は除く）。測れなければ 0。
 */
export function visibleDisassemblyWindow(
  lineCount: number,
  scrollTop: number,
  viewportHeight: number,
): DisassemblyLineWindow {
  const measured = Number.isFinite(viewportHeight) && viewportHeight > 0;
  const maxTop = measured
    ? Math.max(lineCount * DISASSEMBLY_ROW_HEIGHT - viewportHeight, 0)
    : Number.POSITIVE_INFINITY;
  const top = Number.isFinite(scrollTop) ? Math.min(Math.max(scrollTop, 0), maxTop) : 0;
  const firstVisible = Math.min(
    Math.floor(top / DISASSEMBLY_ROW_HEIGHT),
    Math.max(lineCount - 1, 0),
  );
  const visibleRows = measured
    ? Math.ceil(viewportHeight / DISASSEMBLY_ROW_HEIGHT) + 1
    : DISASSEMBLY_DEFAULT_VISIBLE_ROWS;
  const first = Math.max(firstVisible - DISASSEMBLY_OVERSCAN_ROWS, 0);
  const end = Math.min(firstVisible + visibleRows + DISASSEMBLY_OVERSCAN_ROWS, lineCount);
  return { first, count: end - first };
}

// 連続実行: 上限・ブレークポイント・Watchpoint を見ながら、ボードを複数命令ぶん進める。
//
// 時刻や requestAnimationFrame はここでは扱わない。「1 フレームに何命令ぶん進めるか」は
// 呼ぶ側（UI）が決め、この関数は言われた分だけ進める。

import { decodeInstruction } from '../cpu/decode';
import type { StepResult } from '../cpu/step-result';
import { ResetRequiredError } from '../gate';
import { BATCH_FRAME, RUN_MARKED } from './batch-mark';
import type { BatchMark, RunMarked } from './batch-mark';
import type { Board } from './board';
import type { WatchHit, WatchSet } from './watch';

export interface RunLimits {
  /** 実行する命令数の上限（0 以上の整数）。 */
  readonly maxSteps?: number;
  /**
   * 消費する T ステート数の上限（0 以上の数）。
   *
   * 合計がこの値に達するまで命令を実行するので、最後の命令の分だけ上限を越えることがある
   * （命令の途中では止められない）。
   */
  readonly maxTStates?: number;
  /**
   * ブレークポイントのアドレス。これから実行する命令の `PC` と照合する。
   *
   * ただし、次の 2 つの場合は、`PC` がブレークポイントでも止まらない（Phase 4 で決めた）:
   * - 次のステップが割り込みの受け付け（`PC` の命令は、まだ実行しない。処理から戻ってきて、
   *   その命令を実行する直前に止まる）
   * - くり返す命令（`LDIR` など）の 2 回目からのくり返し（最初の 1 回の前だけ止まる）
   */
  readonly breakpoints?: ReadonlySet<number>;
  /**
   * 真なら、この呼び出しで最初に実行する命令に限り、ブレークポイントを無視する。
   * ブレークポイントで止まっている状態から実行を再開するときに使う。
   */
  readonly ignoreBreakpointAtStart?: boolean;
  /**
   * Watchpoint。ステップを進めた直後に、そのステップのアクセス（取り出しを除く）と割り込みの
   * 受け付けを照合し、当たったら止まる（そのステップは実行済み）。
   *
   * 履歴の過去の位置から記録をなぞって進むときも、なぞった記録で同じに照合する。
   */
  readonly watchpoints?: WatchSet;
}

/**
 * 連続実行が止まった理由。
 *
 * - `'limit'`: `maxSteps` または `maxTStates` に達した（続きは次の呼び出しで実行できる）
 * - `'breakpoint'`: 次に実行する命令がブレークポイントだった（その命令はまだ実行していない）
 * - `'watchpoint'`: 進めたステップが Watchpoint に当たった（そのステップは実行済み。
 *   当たったものは `RunSummary.watch`）
 * - `'halted'`: `HALT` で停止していて、INT では起きない（`IFF1` が 0）。ボードには NMI の発生元が
 *   無いので、`reset()` まで動かない（`cpu.requestNmi()` を呼べば、NMI で起きる）
 * - `'waiting'`: `HALT` で停止していて、割り込みを待っている（`IFF1` が 1 で、まだ来ていない）。
 *   何も進めずに戻る。割り込みが来た後で呼べば、受け付けて続きを実行する
 * - `'unimplemented'`: 未実装のオペコードに出会った（状態は変わっていない）
 */
export type StopReason =
  | 'limit'
  | 'breakpoint'
  | 'watchpoint'
  | 'halted'
  | 'waiting'
  | 'unimplemented';

/** くり返す命令（1 回のステップで 1 回ぶんだけ進み、続けるあいだは `PC` が命令の先頭に戻る）。 */
const REPEATING_MNEMONICS: ReadonlySet<string> = new Set([
  'LDIR',
  'LDDR',
  'CPIR',
  'CPDR',
  'INIR',
  'INDR',
  'OTIR',
  'OTDR',
]);

/**
 * `PC` がブレークポイントでも、止まらずに進むか。ブレークポイントに当たったときだけ呼ぶ
 * （命令ごとには呼ばないので、結果のオブジェクトを作っても速度に響かない）。
 *
 * - 停止（`HALT`）していれば、進む。次のステップは停止中の 1 サイクルか割り込みの受け付けで、
 *   `PC`（`HALT` の次の番地）の命令ではない。ブレークポイントは「その番地の命令を実行する
 *   直前で止まる」もの。履歴の最新の位置で、受け付けられる割り込みも無ければ、ここへ来る前に
 *   `isStuckInHalt` で戻るので、ここで進むのは、過去の位置で停止中の記録をなぞる場合と、
 *   割り込みを受け付ける場合
 * - 次のステップが割り込みの受け付けなら、進む（同じ理由）
 * - くり返す命令の、くり返しの途中なら、進む: 直前のステップが同じ番地で、同じバイト列の
 *   くり返す命令を実行していて、`PC` がそこへ戻っている場合。途中で割り込まれて戻ってきた
 *   ときは、直前のステップが `RETI` などになるので、もう一度止まる
 */
function passesBreakpoint(board: Board): boolean {
  const cpu = board.cpu;
  if (cpu.halted || cpu.interruptPending) {
    return true;
  }
  const last = board.lastStep;
  const pc = cpu.pc;
  if (last === undefined || last.status !== 'executed' || last.pc !== pc) {
    return false;
  }
  const memory = board.memory;
  const peek = (address: number): number => memory.peek(address & 0xFFFF);
  const info = decodeInstruction(peek, pc).info;
  if (info === undefined || !REPEATING_MNEMONICS.has(info.mnemonic)) {
    return false;
  }
  // 直前に実行したのと同じ命令か（くり返しの中で、命令そのものを書き換えていないか）。
  const bytes = last.bytes;
  return bytes.length === info.length && bytes.every((byte, offset) => byte === peek(pc + offset));
}

/**
 * 停止（`HALT`）していて、次へ進めないか: 受け付けられる割り込みが来ておらず、履歴の最新の位置にいる。
 *
 * 履歴の過去の位置では、停止していても次の記録（停止中の 1 サイクル、割り込みの受け付けなど）が
 * あるので、それを当てて進む（記録は、その位置から先で実際に起きたこと）。停止中の 1 サイクルの
 * 記録は、Step（`Board.step()`）で作られる。
 */
function isStuckInHalt(board: Board): boolean {
  const cpu = board.cpu;
  return cpu.halted && !cpu.interruptPending && board.history.isAtLatest;
}

/** 停止（`HALT`）していて、受け付けられる割り込みも来ていない CPU の、止まった理由。 */
function haltReason(cpu: Board['cpu']): 'halted' | 'waiting' {
  return cpu.iff1 ? 'waiting' : 'halted';
}

export interface RunSummary {
  /** 実行した命令数。 */
  readonly steps: number;
  /** 消費した T ステート数の合計。 */
  readonly tStates: number;
  readonly stopReason: StopReason;
  /**
   * 最後に進めた命令の結果（UI のハイライト用）。1 命令も進めなかった場合は undefined。
   * `stopReason` が `'unimplemented'` なら、未実装のオペコードを示す結果が入る。
   *
   * 結果のオブジェクトは命令ごとには作らず、戻るときに 1 度だけ作る。
   */
  readonly last: StepResult | undefined;
  /** `stopReason` が `'watchpoint'` のときの、当たったもの。ほかでは undefined。 */
  readonly watch: WatchHit | undefined;
}

function validateLimits(maxSteps: number | undefined, maxTStates: number | undefined): void {
  if (maxSteps === undefined && maxTStates === undefined) {
    throw new RangeError('runBatch requires maxSteps or maxTStates');
  }
  if (maxSteps !== undefined && (!Number.isInteger(maxSteps) || maxSteps < 0)) {
    throw new RangeError(`maxSteps must be a non-negative integer: ${maxSteps}`);
  }
  if (maxTStates !== undefined && (!Number.isFinite(maxTStates) || maxTStates < 0)) {
    throw new RangeError(`maxTStates must be a non-negative finite number: ${maxTStates}`);
  }
}

/**
 * ボードを、上限に達するか、止まる理由ができるまで進める。
 *
 * 1 命令ごとの確認の順序:
 * 1. ブレークポイント（次に実行する命令のアドレス。停止中のサイクル・割り込みの受け付けの前と、
 *    くり返す命令のくり返しの途中では止まらない。`RunLimits.breakpoints`）
 * 2. 上限（`maxSteps` / `maxTStates`）
 * 3. 命令を実行し（割り込みが来ていれば、受け付ける。これも 1 命令に数える）、未実装を確認
 * 4. Watchpoint（実行したステップのアクセスと割り込みの受け付け。`RunLimits.watchpoints`）
 * 5. 停止（`HALT`）を確認
 *
 * 停止（`HALT`）した CPU は、受け付けられる割り込みが来ていれば、受け付けて続ける。
 * 来ていなければ、何も進めずに戻る（`'waiting'` / `'halted'`）。ただし履歴の過去の位置では、
 * 停止していても次の記録を当てて進み、最新の位置に着いてから同じ確認をする。待っているあいだ、命令数も
 * T ステートも `R` も進めず、履歴にも記録しない（実機は 4 T ずつ進むが、再現しない。
 * `Board.step()` は、停止中の 1 サイクルを進める）。
 *
 * ブレークポイントを上限より先に見るので、上限ちょうどでブレークポイントに着いた場合も
 * `'breakpoint'` を返す。
 *
 * 履歴の過去の位置から呼んだ場合は、記録を当てながら同じ確認をして進み、最新の位置に着いたら
 * そのまま実行を続ける（`Board.advance()`）。確認に使う `PC` と停止状態は、その位置のもの。
 *
 * lrexos モードのボードが、Reset が要る状態のときは、何も進めずに `ResetRequiredError` を投げる
 * （`Board.gateState`。docs/architecture.md S4a-3 (e)）。
 *
 * HostFS をつないだボードでは、この呼び出しの間（上限などを読むところから、戻るまで）、HostFS のホスト側の
 * 変更（アップロード・全体の置き換え）を、`'cpu-running'` で断る（命令と命令の間に呼ぶ、ブレークポイントの
 * 集合の `has()` や、Watchpoint の照合の中からも。docs/architecture.md S4a-8 (h)）。
 *
 * @throws 上限が 1 つも指定されていない、または上限の値が不正な場合
 *         （無限ループで戻ってこない呼び出しを作らないため、上限は必須）。
 */
export function runBatch(board: Board, limits: RunLimits): RunSummary {
  // 印を持つのは、HostFS をつないだボードだけ。ほかのボードは、そのまま進める。印を上げ下げするのは、
  // 本物のボードが持つ関数（渡されたボードや、その部品が `Proxy` で包まれていても、同じ印が上がる）。
  const runMarked = board[RUN_MARKED];
  if (runMarked === undefined) {
    return runBatchNow(board, limits);
  }
  // 渡すのは、上限だけ。命令を進めるのは、その関数を作ったボード（渡されたボードが `Proxy` でも、本物の
  // ボードで進める）。印を上げずに中身を動かせる関数も、別のボードも、渡さない（docs/architecture.md
  // S4a-19 の 1・S4a-20 の 1）。
  return runMarked(limits);
}

/**
 * `mark` を上げて、`board` の連続実行の中身を動かし、戻るとき（例外でも）に下ろす関数を作る。HostFS をつないだ
 * ボードが、作るときに、自分（本物のインスタンス）を渡して、1 度だけ呼ぶ（core の中だけ。`src/core/index.ts`
 * からは、出さない）。
 */
export function markedBatchRunner(board: Board, mark: BatchMark): RunMarked {
  return (limits) => {
    mark.depth++;
    try {
      return runBatchNow(board, limits);
    } finally {
      mark.depth--;
    }
  };
}

/**
 * `runBatch` の中身。連続実行の呼び出しの枠の深さを数え（戻るときに、例外でも、戻す）、いちばん外の呼び出しが
 * 始まるときに、枠の番号を進める。呼び出しの中で、新しい命令を実行した HostFS のボードは、いちばん外の
 * 呼び出しが戻るまで、印が上がっているとみなされる（`batch-mark.ts` の `batchMarkRaised`。どのボードを渡した
 * 呼び出しでも。印を上げる理由を、渡されたボードではなく、実際に実行した命令に結びつける。docs/architecture.md
 * S4a-21 の 1。オーナーの裁定）。
 */
function runBatchNow(board: Board, limits: RunLimits): RunSummary {
  const frame = BATCH_FRAME;
  if (frame.depth++ === 0) {
    frame.serial++;
  }
  try {
    return runBatchSteps(board, limits);
  } finally {
    frame.depth--;
  }
}

/** 連続実行の 1 回の呼び出しの、命令を進める部分。 */
function runBatchSteps(board: Board, limits: RunLimits): RunSummary {
  // 上限・ブレークポイント・Watchpoint は 1 度だけ読み、確かめた値をそのまま使う（読むたびに値の
  // 変わるオブジェクトを渡されても、確かめていない値では進めない）。
  const givenMaxSteps = limits.maxSteps;
  const givenMaxTStates = limits.maxTStates;
  validateLimits(givenMaxSteps, givenMaxTStates);
  const maxSteps = givenMaxSteps ?? Number.POSITIVE_INFINITY;
  const maxTStates = givenMaxTStates ?? Number.POSITIVE_INFINITY;
  const givenBreakpoints = limits.breakpoints;
  const breakpoints = givenBreakpoints !== undefined && givenBreakpoints.size > 0 ? givenBreakpoints : undefined;
  const ignoreBreakpointAtStart = limits.ignoreBreakpointAtStart === true;
  // 空の Watchpoint は、渡さないのと同じ（1 命令ごとの手間を増やさない）。
  const givenWatchpoints = limits.watchpoints;
  const watchpoints = givenWatchpoints !== undefined && givenWatchpoints.size > 0 ? givenWatchpoints : undefined;
  const cpu = board.cpu;

  // Reset が要るボード（lrexos モードで、記録の再生に失敗した後など）は、止まった理由
  // （HALT・ブレークポイント）を返す前に断る。
  if (board.gateState === 'reset-required') {
    throw new ResetRequiredError('runBatch');
  }

  let steps = 0;
  let tStates = 0;

  // 停止した CPU は、割り込みが来ていなければ動かない。何も実行せずに返す。
  if (isStuckInHalt(board)) {
    return { steps, tStates, stopReason: haltReason(cpu), last: undefined, watch: undefined };
  }

  // このループは必ず終わる: 1 周ごとに return するか、steps が 1、tStates が 4 以上増え、
  // 上限のどちらかは有限（validateLimits で確認済み）。
  for (;;) {
    if (
      breakpoints !== undefined &&
      breakpoints.has(cpu.pc) &&
      !(steps === 0 && ignoreBreakpointAtStart) &&
      !passesBreakpoint(board)
    ) {
      return {
        steps,
        tStates,
        stopReason: 'breakpoint',
        last: lastOf(board, steps),
        watch: undefined,
      };
    }
    if (steps >= maxSteps || tStates >= maxTStates) {
      return { steps, tStates, stopReason: 'limit', last: lastOf(board, steps), watch: undefined };
    }

    const consumed = board.advance();
    if (consumed === 0) {
      // 未実装のオペコード。何も進めていなくても、そのオペコードを示す結果を返す。
      return {
        steps,
        tStates,
        stopReason: 'unimplemented',
        last: board.lastStep,
        watch: undefined,
      };
    }
    steps++;
    tStates += consumed;
    if (watchpoints !== undefined) {
      // 照合はその場で済ませる（`lastTrace` は使い回しの領域。`lastStep` を読む前に照合する）。
      const trace = board.lastTrace;
      const hit = trace === undefined ? undefined : watchpoints.match(trace);
      if (hit !== undefined) {
        return { steps, tStates, stopReason: 'watchpoint', last: board.lastStep, watch: hit };
      }
    }
    if (isStuckInHalt(board)) {
      return {
        steps,
        tStates,
        stopReason: haltReason(cpu),
        last: board.lastStep,
        watch: undefined,
      };
    }
  }
}

/** この呼び出しで 1 命令でも進めていれば、最後の命令の結果。 */
function lastOf(board: Board, steps: number): StepResult | undefined {
  return steps > 0 ? board.lastStep : undefined;
}

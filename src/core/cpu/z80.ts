// Z80 CPU 本体。
//
// メモリと I/O には MemoryBus / IOBus だけを通して触れ、具体的な実装を知らない。

import type { InterruptSource, IOBus, MemoryBus } from '../bus/types';
import { OPEN_GATE } from '../gate';
import type { BoardGate, Gated } from '../gate';
import { ExecutionContext } from './context';
import {
  INSTRUCTION_SET,
  PREFIX_CB,
  PREFIX_DD,
  PREFIX_ED,
  PREFIX_FD,
  assertValidInstructionSet,
} from './instructions/index';
import type { InstructionSet } from './instructions/index';
import type { InstructionDefinition } from './opcode-table';
import {
  CPU_STATE_KEYS,
  PACKED_STATE_LENGTH,
  assertValidStateValue,
  createResetState,
  packState,
  unpackState,
} from './state';
import type { CpuState } from './state';
import type { InterruptKind, StepResult } from './step-result';
import { StepTrace, buildStepResult } from './step-trace';

/**
 * 門が開いているときの `BoardGate.code` の値（`gate.ts` の `GATE_OPEN` と同じ。テストが、同じ値で
 * あることを確かめる）。1 命令ごとに比べるので、import した定数ではなく、このファイルの定数にする
 * （import した定数は、テストの実行環境では、読むたびにモジュールをたどるので遅い。
 * docs/architecture.md S4a-9）。
 */
const GATE_OPEN_CODE = 0;

/** 停止中（HALT）の 1 サイクルで消費する T ステート数。実機は NOP を実行し続ける。 */
const HALT_CYCLE_T_STATES = 4;

/** NMI の処理の先頭（固定）。 */
const NMI_ADDRESS = 0x0066;
/** `IM 1` の INT の処理の先頭（`RST 38H` と同じ場所）。 */
const INT_MODE_1_ADDRESS = 0x0038;

/** 割り込みの受け付けで消費する T ステート数。 */
const NMI_T_STATES = 11;
/** `IM 0`（`RST p` を実行する）と `IM 1`。 */
const INT_RST_T_STATES = 13;
const INT_MODE_2_T_STATES = 19;

/**
 * `buffer` の `offset` から、詰めた状態 1 つぶん（`PACKED_STATE_LENGTH` 個）が収まることを確かめる。
 *
 * @throws 収まらない場合、`offset` が 0 以上の整数でない場合。
 */
function assertPackedStateRange(buffer: Uint16Array, offset: number): void {
  if (!Number.isInteger(offset) || offset < 0 || offset + PACKED_STATE_LENGTH > buffer.length) {
    throw new RangeError(
      `Packed state does not fit: offset ${offset}, length ${buffer.length} (needs ${PACKED_STATE_LENGTH})`,
    );
  }
}

/**
 * `setState` に渡された値を検査し、写しを返す（状態に触れる前に、すべての誤りを見つけるため）。
 *
 * @throws フィールド名が存在しない、型が違う、範囲外の場合。
 */
function checkStatePatch(patch: Partial<CpuState>): Record<string, number | boolean> {
  const validated: Record<string, number | boolean> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) {
      continue;
    }
    assertValidStateValue(key, value);
    validated[key] = value;
  }
  return validated;
}

/** 詰めた状態（`packState` の形）の中での、`PC` の位置。 */
const PACKED_PC = CPU_STATE_KEYS.indexOf('PC');

export interface Z80CpuOptions {
  /**
   * 実行する命令の表の組。既定は、実装済みの命令すべて（`INSTRUCTION_SET`）。
   * 取り出しの流れを、仮の命令で確かめるテストのためのもの。
   */
  readonly instructionSet?: InstructionSet;
  /**
   * マスクできる割り込み（INT）の線。省くと、INT は来ない。
   * NMI は、線ではなく `requestNmi()` で知らせる。
   */
  readonly interrupts?: InterruptSource;
}

/**
 * CPU の内部の道（門を見ない操作）。`Z80Cpu.gated()` で作った側だけが持つ
 * （ボードの Reset と、履歴が記録を当てた後の状態の入れ直し。docs/architecture.md S4a-3 (c)）。
 */
export interface Z80CpuInternal {
  reset(): void;
  setState(patch: Partial<CpuState>): void;
  loadPackedState(source: Uint16Array, offset: number): void;
  /** 門も、実行の入口の固定も見ない `advance()`（履歴が、命令を実行するために使う）。 */
  advance(): number;
  /**
   * 公開の `step()`・`advance()` を固定する（門が開いていても、拒否する）。元には戻せない。
   * 履歴の分岐を禁止するボードの履歴が呼ぶ: 命令を実行できるのは、その履歴だけになる
   * （命令の途中の例外と、再入を、履歴が 1 か所で見るため。docs/architecture.md S4a-3 (d)）。
   */
  lockExecution(): void;
}

export class Z80Cpu {
  /** 状態を変える公開の入口が、変える前に確かめる門。単体で作った CPU では、いつも開いている。 */
  private gate: BoardGate = OPEN_GATE;
  /**
   * `gated()` で作った CPU の、状態を変える公開の入口の中身（本物のインスタンスを閉じ込めた関数の組）。
   * 単体で作った CPU では、undefined。門に従う CPU の公開の入口は、受け手（`this`）を使わず、この関数で
   * 動かす（`Proxy` で包んで呼ばれても、門を確かめた後に、受け手を通して呼び出し元のコードが動くことが
   * 無い。docs/architecture.md S4a-3 (c) の「本物のインスタンスで動かす」）。
   */
  private entries:
    | Pick<Z80Cpu, 'reset' | 'requestNmi' | 'setState' | 'advance' | 'loadPackedState'>
    | undefined = undefined;
  /** 公開の `step()`・`advance()` を固定したか（`Z80CpuInternal.lockExecution`）。 */
  private executionLocked = false;

  /** 現在の状態。`context` と同じオブジェクトを共有するので、作り直さず中身を書き換える。 */
  private readonly state: CpuState = createResetState();

  /** 直前の 1 命令の記録（実行前の状態と、メモリ・I/O アクセス）。命令ごとに使い回す。 */
  private readonly trace = new StepTrace();

  /** `lastResult()` が、実行後の状態を詰めるために使い回す領域。 */
  private readonly after = new Uint16Array(PACKED_STATE_LENGTH);

  /**
   * `trace` が、現在の状態へ着いた命令の記録になっているか。
   * まだ実行していない、または実行の後に `reset()` / `setState()` で状態を変えたら偽。
   */
  private traceIsCurrent = false;

  /**
   * `trace.status` が `'unimplemented'` のときの、命令が決まらなかったバイト列
   * （プレフィックスを含む 1・2・4 バイト）。
   */
  private unimplementedBytes: readonly number[] = [];

  private readonly context: ExecutionContext;

  /** 命令の表の組。組み立て後は変更しないので、既定の組は全インスタンスで共有する。 */
  private readonly instructions: InstructionSet;

  /** INT の線。つながっていなければ undefined。 */
  private readonly interrupts: InterruptSource | undefined;

  /**
   * @throws `options.instructionSet` が、取り出しの流れの前提を満たさない場合
   *         （`assertValidInstructionSet`）。
   */
  constructor(
    private readonly memory: MemoryBus,
    io: IOBus,
    options: Z80CpuOptions = {},
  ) {
    const instructions = options.instructionSet;
    if (instructions !== undefined) {
      assertValidInstructionSet(instructions);
    }
    this.instructions = instructions ?? INSTRUCTION_SET;
    this.interrupts = options.interrupts;
    this.context = new ExecutionContext(this.state, memory, io, this.trace);
  }

  /**
   * 門に従う CPU と、その内部の道を作る（ボードの組み立て用）。引数は、コンストラクターと同じ。
   *
   * 状態を変える公開の入口（`reset`・`setState`・`requestNmi`・`step`・`advance`・`loadPackedState`）は、
   * `gate` が開いていなければ、何も変えずに例外を投げる。内部の道は、門を見ない。
   */
  static gated(
    memory: MemoryBus,
    io: IOBus,
    options: Z80CpuOptions,
    gate: BoardGate,
  ): Gated<Z80Cpu, Z80CpuInternal> {
    const cpu = new Z80Cpu(memory, io, options);
    cpu.gate = gate;
    cpu.entries = {
      reset: () => {
        cpu.resetNow();
      },
      requestNmi: () => {
        cpu.requestNmiNow();
      },
      setState: (patch) => {
        cpu.setStateNow(patch);
      },
      advance: () => cpu.advanceGuarded(),
      loadPackedState: (source, offset) => {
        cpu.loadPackedStateGuarded(source, offset);
      },
    };
    return {
      part: cpu,
      internal: {
        reset: () => {
          cpu.resetState();
        },
        setState: (patch) => {
          cpu.applyState(checkStatePatch(patch));
        },
        loadPackedState: (source, offset) => {
          assertPackedStateRange(source, offset);
          cpu.restorePackedState(source, offset);
        },
        advance: () => cpu.run(),
        lockExecution: () => {
          cpu.executionLocked = true;
        },
      },
    };
  }

  /** CPU の状態をリセット直後の値に戻す。メモリと I/O には触れない。 */
  reset(): void {
    const entries = this.entries;
    if (entries !== undefined) {
      entries.reset();
      return;
    }
    this.resetNow();
  }

  /** `reset` の中身（受け手は、単体で作った CPU か、門に従う CPU の本物のインスタンス）。 */
  private resetNow(): void {
    this.gate.assertOpen('Z80Cpu.reset');
    this.resetState();
  }

  private resetState(): void {
    Object.assign(this.state, createResetState());
    this.traceIsCurrent = false;
  }

  /** 現在の状態のコピーを返す。 */
  getState(): CpuState {
    return { ...this.state };
  }

  /**
   * 現在の `PC`。`getState().PC` と同じ値だが、状態全体を複製しない
   * （連続実行のループが、1 命令ごとにブレークポイントと照合するために使う）。
   */
  get pc(): number {
    return this.state.PC;
  }

  /** `HALT` による停止状態か。`getState().halted` と同じ値だが、状態全体を複製しない。 */
  get halted(): boolean {
    return this.state.halted;
  }

  /** INT を受け付ける状態か（`IFF1`）。`getState().IFF1` と同じ値だが、状態全体を複製しない。 */
  get iff1(): boolean {
    return this.state.IFF1;
  }

  /**
   * 次の `advance()` / `step()` が、割り込みの受け付けになるか（命令を実行しない）。
   *
   * NMI の控えがあるか、INT を受け付ける条件（`IFF1` が立っていて、直前の命令が `EI` でなく、
   * INT の線が有効）がそろっているとき。読んでも何も変わらない。
   */
  get interruptPending(): boolean {
    const state = this.state;
    return (
      state.nmiPending ||
      (state.IFF1 && !state.eiDelay && this.interrupts !== undefined && this.interrupts.intRequested)
    );
  }

  /**
   * NMI（マスクできない割り込み）を知らせる。線の立ち下がり 1 回にあたる。
   *
   * 控えるだけで、受け付けは次の `advance()` / `step()` で行う（`IFF1` に関係なく、必ず受け付ける）。
   * 受け付ける前に何度呼んでも、受け付けは 1 回。
   *
   * CPU の状態（`nmiPending`）を、命令の実行の外で変える。`setState` と同じく、直前の命令の
   * 記録（`lastResult()`）は無効になる。
   */
  requestNmi(): void {
    const entries = this.entries;
    if (entries !== undefined) {
      entries.requestNmi();
      return;
    }
    this.requestNmiNow();
  }

  /** `requestNmi` の中身（受け手は、単体で作った CPU か、門に従う CPU の本物のインスタンス）。 */
  private requestNmiNow(): void {
    this.gate.assertOpen('Z80Cpu.requestNmi');
    this.state.nmiPending = true;
    this.traceIsCurrent = false;
  }

  /**
   * 状態の一部を書き換える（テストの初期値設定、ボードの Reset での開始アドレスの設定）。
   * 履歴の巻き戻しは、値を検査しない `loadPackedState` を使う。
   *
   * 値は黙ってマスクせず、誤りは例外にする。例外を投げた場合、状態は一切変わっていない。
   *
   * @throws フィールド名が存在しない、型が違う、範囲外の場合。
   */
  setState(patch: Partial<CpuState>): void {
    const entries = this.entries;
    if (entries !== undefined) {
      entries.setState(patch);
      return;
    }
    this.setStateNow(patch);
  }

  /** `setState` の中身（受け手は、単体で作った CPU か、門に従う CPU の本物のインスタンス）。 */
  private setStateNow(patch: Partial<CpuState>): void {
    // 先に、渡された値を読み終える（読むときに、呼び出し元のコードが動きうる）。門は、その後で確かめる。
    const validated = checkStatePatch(patch);
    this.gate.assertOpen('Z80Cpu.setState');
    this.applyState(validated);
  }

  private applyState(validated: Record<string, number | boolean>): void {
    Object.assign(this.state, validated);
    this.traceIsCurrent = false;
  }

  /**
   * 1 命令（停止中なら 1 サイクル）を実行し、起きたことを返す。
   *
   * `advance()` の後に `lastResult()` を返すのと同じ。1 命令ごとに結果のオブジェクトを作るので、
   * 連続実行のループは `advance()` を使う。
   */
  step(): StepResult {
    this.advance();
    return this.buildResult();
  }

  /**
   * 1 命令（停止中なら 1 サイクル）を実行する。結果のオブジェクトを作らない。
   *
   * 処理の順序:
   * 1. 割り込みの受け付け。受け付けたら、それだけで 1 ステップにする（命令は実行しない。
   *    `halted` を解除し、戻り先を積んで、割り込み処理の先頭へ `PC` を移す）
   * 2. 停止中なら、命令を取り出さずに 1 サイクルだけ進める
   * 3. `PC` からのバイト列（プレフィックスがあれば 2〜4 バイト）を調べ、命令が決まらなければ
   *    （未実装）、何も変えずに返す
   * 4. 命令を実行する
   *
   * @returns 消費した T ステート数。未実装の並びなら 0（状態は一切変わっていない）。
   *          実行した場合・停止中の 1 サイクル・割り込みの受け付けは、必ず 4 以上になる。
   */
  advance(): number {
    // 1 命令ごとに通る。単体で作った CPU（門は、いつも開いていて、固定も無い）は、そのまま実行する。
    // 門に従う CPU は、本物のインスタンスで、門と固定を確かめる。
    const entries = this.entries;
    return entries === undefined ? this.run() : entries.advance();
  }

  /** 門に従う CPU の `advance()`。開いていて、固定もしていなければ、実行する。 */
  private advanceGuarded(): number {
    if (this.executionLocked || this.gate.code !== GATE_OPEN_CODE) {
      this.refuseAdvance();
    }
    return this.run();
  }

  /**
   * 公開の `advance()` を断る。門が閉じていれば、門の例外（過去の位置・Reset が要る）。
   * 門が開いていれば、実行の入口を固定した CPU なので、その旨の例外。
   */
  private refuseAdvance(): never {
    this.gate.assertOpen('Z80Cpu.advance');
    throw new Error('Z80Cpu.advance is not allowed: this CPU is driven by its board (use Board.step or Board.advance)');
  }

  /** `advance()` の中身（門も、固定も見ない）。 */
  private run(): number {
    const state = this.state;
    const trace = this.trace;

    // 途中で例外が出た場合に、中途半端な記録を結果として返さないようにする。
    this.traceIsCurrent = false;

    // 1. 割り込み。割り込みを使わないプログラムでは、`nmiPending` も `IFF1` も偽で、ここを素通りする。
    //    NMI が INT より先。INT の線を読むのは、IFF1 が立っていて、直前の命令が EI でないときだけ。
    if (state.nmiPending) {
      return this.acceptNmi();
    }
    if (state.IFF1 && !state.eiDelay) {
      const interrupts = this.interrupts;
      if (interrupts !== undefined && interrupts.intRequested) {
        return this.acceptInt(interrupts.busValue);
      }
    }

    // 2. 停止中: 実機は NOP を実行し続けるので、R と T ステートだけが進む。
    if (state.halted) {
      trace.begin(state);
      state.eiDelay = false;
      this.incrementR();
      trace.status = 'halted';
      trace.tStates = HALT_CYCLE_T_STATES;
      this.traceIsCurrent = true;
      return HALT_CYCLE_T_STATES;
    }

    // 3. 未実装かどうかは、副作用のない peek で先に調べる。
    //    未実装なら PC も R も進めず、バスの読み出しも起こさない。
    const opcode = this.memory.peek(state.PC) & 0xFF;
    const instruction = this.instructions.main.lookup(opcode);
    trace.begin(state);
    if (instruction === undefined) {
      // プレフィックスなしの表に無いもの: プレフィックスつきの命令か、未実装。
      // プレフィックスなしの命令（大多数）は、ここを通らない。
      return this.advancePrefixed(opcode);
    }

    // 4. 実行: オペコードを取り出して PC と R を進め、命令の処理を呼ぶ。
    //    「直前の命令が EI」の印は、命令が決まってから、次の 1 命令（これから実行する命令）で
    //    消す。その命令が EI なら、命令の処理が立て直す。未実装の並びでは消さない（何も変えない）。
    state.eiDelay = false;
    this.fetchOpcode();
    const tStates = instruction.execute(this.context);
    trace.status = 'executed';
    trace.tStates = tStates;
    this.traceIsCurrent = true;
    return tStates;
  }

  /**
   * `advance()` の 3 と 4 の、プレフィックスなしの表に無かった場合。
   *
   * 表のたどり方は `decode.ts`（逆アセンブラ用）と同じ:
   * `CB xx` → cb、`ED xx` → ed、`DD xx` / `FD xx` → dd / fd、
   * `DD CB d xx` / `FD CB d xx` → ddcb / fdcb（最後のバイトで決まる）。
   *
   * `R` は、オペコードの取り出し（M1 サイクル）ごとに進む。プレフィックスつきの命令では
   * 2 回（`DD CB d xx` の `d` と `xx` は、M1 サイクルではないので数えない）。
   *
   * @param first `PC` の位置のバイト（`peek` で読んだもの）。
   */
  private advancePrefixed(first: number): number {
    const state = this.state;
    const context = this.context;
    const instructions = this.instructions;
    const pc = state.PC;
    let tStates: number;

    if (first === PREFIX_CB || first === PREFIX_ED) {
      const second = this.memory.peek((pc + 1) & 0xFFFF) & 0xFF;
      const instruction = (first === PREFIX_CB ? instructions.cb : instructions.ed).lookup(second);
      if (instruction === undefined) {
        return this.stopAtUnimplemented(2);
      }
      tStates = this.executePrefixed(instruction);
    } else if (first === PREFIX_DD || first === PREFIX_FD) {
      const indexed = first === PREFIX_DD;
      const second = this.memory.peek((pc + 1) & 0xFFFF) & 0xFF;
      if (second === PREFIX_CB) {
        const last = this.memory.peek((pc + 3) & 0xFFFF) & 0xFF;
        const instruction = (indexed ? instructions.ddcb : instructions.fdcb).lookup(last);
        if (instruction === undefined) {
          return this.stopAtUnimplemented(4);
        }
        state.eiDelay = false;
        this.fetchOpcode();
        this.fetchOpcode();
        const displacement = context.fetch8();
        context.fetch8();
        // 変位は符号付き 8bit。番地は 16bit で一周する。
        const base = indexed ? state.IX : state.IY;
        const address = (base + (displacement >= 0x80 ? displacement - 0x100 : displacement)) & 0xFFFF;
        tStates = instruction.execute(context, address);
      } else {
        const instruction = (indexed ? instructions.dd : instructions.fd).lookup(second);
        if (instruction === undefined) {
          return this.stopAtUnimplemented(2);
        }
        tStates = this.executePrefixed(instruction);
      }
    } else {
      return this.stopAtUnimplemented(1);
    }

    this.trace.status = 'executed';
    this.trace.tStates = tStates;
    this.traceIsCurrent = true;
    return tStates;
  }

  /** 「直前の命令が EI」の印を消し、プレフィックスとオペコードの 2 バイトを取り出して、命令の処理を呼ぶ。 */
  private executePrefixed(instruction: InstructionDefinition): number {
    this.state.eiDelay = false;
    this.fetchOpcode();
    this.fetchOpcode();
    return instruction.execute(this.context);
  }

  /**
   * 未実装の並びに出会った: 何も変えず（`PC` も `R` も進めず、バスの読み出しも起こさず）、
   * 見たバイト列だけを控える。
   *
   * @param length 命令を決めるために見たバイト数（`PC` から）。
   */
  private stopAtUnimplemented(length: number): number {
    // 何も変えない（「直前の命令が EI」の印も、命令が決まるまでは消していない）。
    const pc = this.state.PC;
    const bytes: number[] = [];
    for (let offset = 0; offset < length; offset++) {
      bytes.push(this.memory.peek((pc + offset) & 0xFFFF) & 0xFF);
    }
    this.unimplementedBytes = bytes;
    this.trace.status = 'unimplemented';
    this.trace.tStates = 0;
    this.traceIsCurrent = true;
    return 0;
  }

  /**
   * NMI を受け付ける（`advance()` の 1）。命令は実行しない。
   *
   * `IFF1` を下ろし（`IFF2` はそのまま。`RETN` が `IFF1` へ戻す）、`PC` を積んで `0x0066` へ。11 T。
   */
  private acceptNmi(): number {
    const state = this.beginAcceptance();
    state.nmiPending = false;
    state.IFF1 = false;
    this.context.push16(state.PC);
    state.PC = NMI_ADDRESS;
    return this.finishAcceptance('NMI', NMI_T_STATES);
  }

  /**
   * INT を受け付ける（`advance()` の 1）。命令は実行しない。`IFF1` と `IFF2` を下ろす。
   *
   * | モード | 動き | T |
   * | :--- | :--- | :--- |
   * | `IM 0` | データバスの命令を実行する。`RST p`（`11 ppp 111`）だけに対応し、それ以外の値は `RST 38H` として扱う | 13 |
   * | `IM 1` | `PC` を積んで `0x0038` へ（`RST 38H` と同じ） | 13 |
   * | `IM 2` | `PC` を積み、`I` × 256 + データバスの値、の番地から飛び先を読む（下位バイトが先） | 19 |
   *
   * @param busValue データバスに載っている値（下位 8bit だけを使う）。
   */
  private acceptInt(busValue: number): number {
    const state = this.beginAcceptance();
    const context = this.context;
    const vector = busValue & 0xFF;
    state.IFF1 = false;
    state.IFF2 = false;
    context.push16(state.PC);
    if (state.IM === 2) {
      state.PC = context.read16((state.I << 8) | vector);
      return this.finishAcceptance('INT', INT_MODE_2_T_STATES);
    }
    // IM 0 で、データバスの命令が RST p なら、その番地（00 ppp 000）へ。それ以外は RST 38H。
    const isRst = state.IM === 0 && (vector & 0xC7) === 0xC7;
    state.PC = isRst ? vector & 0x38 : INT_MODE_1_ADDRESS;
    return this.finishAcceptance('INT', INT_RST_T_STATES);
  }

  /**
   * 割り込みの受け付けの始め: 記録を始め、停止（`HALT`）と「直前の命令が EI」の印を解き、
   * `R` を 1 進める。積む戻り先は、今の `PC`（`HALT` で止まっていた場合は、`HALT` の次の命令）。
   */
  private beginAcceptance(): CpuState {
    const state = this.state;
    this.trace.begin(state);
    state.halted = false;
    state.eiDelay = false;
    this.incrementR();
    return state;
  }

  private finishAcceptance(kind: InterruptKind, tStates: number): number {
    const trace = this.trace;
    trace.status = 'interrupt';
    trace.interrupt = kind;
    trace.tStates = tStates;
    this.traceIsCurrent = true;
    return tStates;
  }

  /**
   * 直前の `advance()` / `step()` で起きたこと。
   *
   * 呼ぶたびに新しいオブジェクトを作るので、返した結果が後の実行で書き換わることはない。
   *
   * @returns まだ実行していない、または実行の後に `reset()` / `setState()` を呼んだ場合は
   *          undefined（記録が、現在の状態へ着いた命令のものではなくなるため）。
   */
  lastResult(): StepResult | undefined {
    return this.traceIsCurrent ? this.buildResult() : undefined;
  }

  /**
   * 直前の `advance()` / `step()` の記録（履歴が写すためのもの）。書き換えてはならない。
   *
   * 次の実行で中身が変わるので、残したいものは、次の実行の前に写しておくこと。
   *
   * @returns `lastResult()` と同じ条件で undefined。
   */
  get lastTrace(): StepTrace | undefined {
    return this.traceIsCurrent ? this.trace : undefined;
  }

  /**
   * 現在の状態を、`target` の `offset` から `packState` の形で書く（状態を複製しない）。
   *
   * @throws `offset` から `PACKED_STATE_LENGTH` 個ぶんが `target` に収まらない場合（何も書かない）。
   */
  savePackedState(target: Uint16Array, offset: number): void {
    assertPackedStateRange(target, offset);
    packState(this.state, target, offset);
  }

  /**
   * `savePackedState`（または `StepTrace.before`）の形で控えた状態に戻す（履歴の巻き戻し用）。
   *
   * 値は検査しない。この CPU が詰めた値だけを渡すこと。
   *
   * @throws `offset` から `PACKED_STATE_LENGTH` 個ぶんが `source` に収まらない場合
   *         （状態は変わらない。足りない分を 0 として読み込むことはしない）。
   */
  loadPackedState(source: Uint16Array, offset: number): void {
    const entries = this.entries;
    if (entries !== undefined) {
      entries.loadPackedState(source, offset);
      return;
    }
    // 単体で作った CPU（門は、いつも開いている）は、Stage 4a の前と同じ道（履歴の再生が、1 件ごとに通る）。
    assertPackedStateRange(source, offset);
    this.restorePackedState(source, offset);
  }

  /**
   * 門に従う CPU の `loadPackedState`。先に、渡された値を読み終える（読むときに、呼び出し元のコードが
   * 動きうる）。門は、その後で確かめ、入れるのは、写しだけ。
   */
  private loadPackedStateGuarded(source: Uint16Array, offset: number): void {
    assertPackedStateRange(source, offset);
    const copy = new Uint16Array(PACKED_STATE_LENGTH);
    for (let index = 0; index < PACKED_STATE_LENGTH; index++) {
      copy[index] = source[offset + index] ?? 0;
    }
    this.gate.assertOpen('Z80Cpu.loadPackedState');
    this.restorePackedState(copy, 0);
  }

  private restorePackedState(source: Uint16Array, offset: number): void {
    unpackState(source, offset, this.state);
    this.traceIsCurrent = false;
  }

  /** 記録と現在の状態から、`StepResult` を組み立てる。 */
  private buildResult(): StepResult {
    const state = this.state;
    const trace = this.trace;

    if (trace.status === 'unimplemented') {
      return {
        status: 'unimplemented',
        interrupt: undefined,
        pc: trace.before[PACKED_PC] ?? 0,
        bytes: [...this.unimplementedBytes],
        tStates: 0,
        halted: state.halted,
        stateChanges: [],
        changedFlags: 0,
        memoryReads: [],
        memoryWrites: [],
        ioEvents: [],
      };
    }

    packState(state, this.after, 0);
    return buildStepResult(trace, this.after, 0);
  }

  /** オペコード（またはプレフィックス）1 バイトの取り出し（M1 サイクル）: `PC` と `R` を進める。 */
  private fetchOpcode(): void {
    this.context.fetch8();
    this.incrementR();
  }

  /** オペコードフェッチ（M1 サイクル）ごとに、R の下位 7bit だけを進める。bit7 は保持する。 */
  private incrementR(): void {
    const r = this.state.R;
    this.state.R = (r & 0x80) | ((r + 1) & 0x7F);
  }
}

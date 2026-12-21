// 命令の解説の帯の文（docs/architecture.md S2b-5 (a)）。React にも DOM にも依存しない。
//
// explain 層の、言語によらない説明（`StepExplanation`）と、辞書（`t.explain`）から、帯の行を作る:
// 見出し、1. 意味、2. 実際の値、3. フラグの理由、4. T ステート。
// 辞書は、命令の名前・フラグの理由ごとの文を、文字列のキーで持つ。ここで `Record<Operation, …>`・
// `Record<FlagReason, …>` の表に当て、抜けが無いことを型で確かめる。
// 数は、今の画面と同じ書き方（`0x` と大文字の 16 進。8bit は 2 桁、16bit は 4 桁）。

import { REGISTER_LABELS } from '../../core';
import type { BoardMode, Condition, CpuState, StepResult } from '../../core';
import { explainStep, memoryRegion } from '../../explain';
import type {
  BdosCall,
  BranchOutcome,
  FlagExplanation,
  FlagName,
  FlagReason,
  InstructionExplanation,
  InterruptExplanation,
  Operation,
  Place,
  StepExplanation,
  ValueRead,
  ValueWrite,
} from '../../explain';
import type { Messages } from '../i18n';
import { formatBinary, formatCount, hex16, hex8 } from './format';
import { findSpeedOption } from './run-scheduler';

type ExplainMessages = Messages['explain'];
type MeaningMessages = ExplainMessages['meanings'];
type ReasonMessages = ExplainMessages['reasons'];

/** フラグの理由の 1 行。 */
export interface ExplainFlagLine {
  readonly text: string;
  /** 実行の前と後で値が変わったか（変わったものを先に並べる）。 */
  readonly changed: boolean;
}

/** 解説の帯の行。 */
export interface ExplainLines {
  /** 見出し（命令の文と番地、割り込みの種類など）。 */
  readonly title: string;
  /** 1. 意味。 */
  readonly meaning: string;
  /** 2. 実際の値（式・転送・分岐）。無いこともある（`NOP` など）。 */
  readonly values: readonly string[];
  /** 3. 命令が決めたフラグと、その理由（`S Z H P/V N C` のうち）。判定・演算に使ったフラグは、2. の中で示す。 */
  readonly flags: readonly ExplainFlagLine[];
  /** 4. T ステート。未実装の並び（何も実行していない）では undefined。 */
  readonly tStates: string | undefined;
}

/** 連続実行中も解説を作る速さの上限（毎秒の命令数。選択肢の `1` と `10`。S2b-7、S2b-10 の 1）。 */
export const EXPLAIN_WHILE_RUNNING_MAX_RATE = 10;

/** 連続実行中も、フレームごとに解説を作る速さか（毎秒 10 命令以下）。 */
export function explainsWhileRunning(speedId: string): boolean {
  const setting = findSpeedOption(speedId)?.setting;
  return setting?.kind === 'instructions' && setting.perSecond <= EXPLAIN_WHILE_RUNNING_MAX_RATE;
}

/** 解説の帯に出すものを決める材料（スナップショットの一部）。 */
export interface ExplainSource {
  readonly running: boolean;
  readonly speedId: string;
  /** 今の状態へ着いたステップ。Reset・配置の直後と、履歴の位置 0 では undefined。 */
  readonly lastStep: StepResult | undefined;
  /** `lastStep` の直後の状態。 */
  readonly cpu: Readonly<CpuState>;
  /** ボードのモード（番地の領域とポートの機器を、ボードの形から出す）。無ければ、標準モード。 */
  readonly mode?: BoardMode | undefined;
}

/** 解説の帯に出すもの。 */
export type ExplainBand =
  /** 対象のステップが無い（Reset・配置の直後、履歴の位置 0）。 */
  | { readonly kind: 'guide'; readonly text: string }
  /**
   * 高速の連続実行中（毎秒 10 命令を越える速度）、または低速の連続実行中で着いたステップが無いとき（Reset・配置の
   * 直後に Run したとき）の案内。解説は作らない。
   */
  | { readonly kind: 'running'; readonly text: string }
  /** 説明を作れなかった（ステップと状態が組でないなど。ふつうは起きない）。 */
  | { readonly kind: 'failed'; readonly text: string }
  /** 説明。`explanation` は図（ステップ 5）も使う。 */
  | { readonly kind: 'explained'; readonly explanation: StepExplanation; readonly lines: ExplainLines };

/**
 * 解説の帯に出すものを決める（S2b-5 (a)、S2b-7）。
 *
 * 連続実行中は、解説を作らずに固定の案内を出す。ただし、毎秒 10 命令以下の速度では、そのフレームの
 * 最後のステップを説明する。説明を作る途中の例外は受け止め、`failed` にする（画面を止めない）。
 *
 * 低速の連続実行を始めてから CPU が次のステップを実行するまでは、今の状態へ着いたステップ（Step などで
 * 着いた前の位置）の説明のまま（CPU はまだ動いていないので、今の状態の説明として正しい）。ふつうは最初の
 * フレームで 1 ステップ進む。履歴の最新の位置で HALT で止まっていて、受け付けられる割り込みが来ていないときは
 * 進まない（そのあいだも、止まった位置の説明のまま）。履歴の過去の位置では、止まっていても次の記録（停止中の
 * 1 サイクルなど）を再生して進み、そのステップの説明になる。案内に替えると、帯の高さが縮み、下の画面が跳ねる
 * （S2b-12）。着いたステップが無ければ（Reset・配置の直後に Run したとき）、連続実行中の案内。
 */
export function buildExplainBand(source: ExplainSource, t: ExplainMessages): ExplainBand {
  const { running, speedId, lastStep, cpu, mode } = source;
  if (running && (lastStep === undefined || !explainsWhileRunning(speedId))) {
    return { kind: 'running', text: t.running };
  }
  if (lastStep === undefined) {
    return { kind: 'guide', text: t.guide };
  }
  try {
    const explanation = explainStep(lastStep, cpu, mode);
    return { kind: 'explained', explanation, lines: describeExplanation(explanation, t, mode) };
  } catch {
    return { kind: 'failed', text: t.failed };
  }
}

/**
 * 今の状態へ着いたステップの説明を、帯の行にする。
 *
 * @param boardMode ボードのモード。無ければ、標準モード。lrexos モードでは、メモリの場所に、番地の領域の名前を
 *                  添える（S4b-7）。
 * @throws 説明の形が、命令の種類と合わない場合（explain 層の誤り）。
 */
export function describeExplanation(
  explanation: StepExplanation,
  t: ExplainMessages,
  boardMode: BoardMode = 'standard',
): ExplainLines {
  const address = hexValue(explanation.address, 16);
  switch (explanation.kind) {
    case 'instruction':
      return describeInstruction(explanation, required(explanation.instruction, 'instruction'), t, boardMode);
    case 'interrupt':
      return describeInterrupt(explanation, required(explanation.interrupt, 'interrupt'), t, boardMode);
    case 'halted': {
      const values = new ValueLines(t, boardMode);
      values.rest(false, explanation.outputs);
      return {
        title: t.titles.halted(address),
        meaning: t.halted,
        values: values.lines,
        flags: [],
        tStates: t.tStates(formatCount(explanation.tStates)),
      };
    }
    case 'unimplemented':
      return {
        title: t.titles.unimplemented(explanation.bytes.map((byte) => hexValue(byte, 8)).join(' '), address),
        meaning: t.unimplemented,
        values: [],
        flags: [],
        tStates: undefined,
      };
  }
}

// ---- 命令 ----

function describeInstruction(
  explanation: StepExplanation,
  instruction: InstructionExplanation,
  t: ExplainMessages,
  boardMode: BoardMode,
): ExplainLines {
  const operands = operandTexts(instruction.text);
  const branch = instruction.branch;
  const condition = branch?.kind === 'jump' ? branch.condition : undefined;
  const meaning = MEANINGS[instruction.operation]({
    t: t.meanings,
    operands,
    condition: condition === undefined ? undefined : t.condition(condition, CONDITION_TESTS[condition]),
  });

  const values = new ValueLines(t, boardMode);
  if (instruction.bdos !== undefined) {
    // BDOS の呼び出し（CP/M モードの `CALL 0x0005`）: どの機能かを、初めに書く。
    values.add(bdosLine(instruction.bdos, t));
  }
  const next = hexValue(explanation.address + explanation.bytes.length, 16);
  if (branch?.kind === 'jump' && condition !== undefined) {
    // 条件の判定を先に書き、その後に、積んだ・取り出した値を書く。PC の行き先は判定の文が示す。
    values.add(conditionLine(branch, condition, explanation, next, t));
    mainValues(values, explanation, instruction, operands, t);
    values.rest(true, explanation.outputs);
  } else if (branch?.kind === 'djnz' || (branch?.kind === 'repeat' && branch.repeats)) {
    // B（BC）を減らした値を書き、最後に、続けるか終わるかを書く。
    mainValues(values, explanation, instruction, operands, t);
    values.rest(true, explanation.outputs);
    values.add(loopLine(branch, explanation, next, t));
  } else {
    mainValues(values, explanation, instruction, operands, t);
    values.rest(false, explanation.outputs);
  }

  return {
    title: t.titles.instruction(instruction.text, hexValue(explanation.address, 16)),
    meaning,
    values: values.lines,
    flags: flagLines(explanation.flags, reasonContext(instruction, operands), t),
    tStates: tStatesText(explanation.tStates, branch, t),
  };
}

/**
 * BDOS の機能の行（`BDOS 9: Print String（DE からの文字を、$ の前まで出す）`）。名前は英語のまま
 * （CP/M の決まった呼び名）、かっこの中の説明は、表示の言語。Z80 Lens DOS に無い番号は、無いと書く。
 */
function bdosLine(bdos: BdosCall, t: ExplainMessages): string {
  const number = String(bdos.number);
  if (bdos.name === undefined) {
    return t.bdos.unknown(number);
  }
  return t.bdos.known(number, bdos.name, required(t.bdos.functions[bdos.number], 'BDOS function description'));
}

/** 逆アセンブルした文の被演算子（`LD (IX+0x05),0x2A` → `(IX+0x05)`、`0x2A`）。 */
function operandTexts(text: string): readonly string[] {
  const space = text.indexOf(' ');
  return space < 0 ? [] : text.slice(space + 1).split(',');
}

interface MeaningSource {
  readonly t: MeaningMessages;
  readonly operands: readonly string[];
  /** 条件つきの分岐の、条件の文（`NZ (Z = 0)`）。 */
  readonly condition: string | undefined;
}

/** `index` 番目の被演算子。 */
function operand(source: MeaningSource, index: number): string {
  return required(source.operands[index], `operand ${index}`);
}

/** 最後の被演算子（条件つきの分岐の飛び先）。 */
function lastOperand(source: MeaningSource): string {
  return operand(source, source.operands.length - 1);
}

/** `(0x10)` → `0x10`、`(HL)` → `HL`。 */
function inner(text: string): string {
  return text.startsWith('(') && text.endsWith(')') ? text.slice(1, -1) : text;
}

const PORT_C = '(C)';

/** 1. 意味。命令の名前ごとに、辞書のどの文に、どの被演算子を入れるか。 */
const MEANINGS: Readonly<Record<Operation, (source: MeaningSource) => string>> = {
  ld: (s) => s.t.load(operand(s, 0), operand(s, 1)),
  push: (s) => s.t.push(operand(s, 0)),
  pop: (s) => s.t.pop(operand(s, 0)),
  ex: (s) => s.t.exchange(operand(s, 0), operand(s, 1)),
  exx: (s) => s.t.exx,
  add: (s) => s.t.add(operand(s, 0), operand(s, 1)),
  adc: (s) => s.t.adc(operand(s, 0), operand(s, 1)),
  // SUB s は A を書かない形（`SUB B`）。
  sub: (s) => s.t.sub('A', operand(s, 0)),
  sbc: (s) => s.t.sbc(operand(s, 0), operand(s, 1)),
  and: (s) => s.t.and(operand(s, 0)),
  xor: (s) => s.t.xor(operand(s, 0)),
  or: (s) => s.t.or(operand(s, 0)),
  cp: (s) => s.t.cp(operand(s, 0)),
  inc: (s) => s.t.inc(operand(s, 0)),
  dec: (s) => s.t.dec(operand(s, 0)),
  daa: (s) => s.t.daa,
  cpl: (s) => s.t.cpl,
  neg: (s) => s.t.neg,
  scf: (s) => s.t.scf,
  ccf: (s) => s.t.ccf,
  rlca: (s) => s.t.rotateLeft('A'),
  rrca: (s) => s.t.rotateRight('A'),
  rla: (s) => s.t.rotateLeftCarry('A'),
  rra: (s) => s.t.rotateRightCarry('A'),
  rlc: (s) => s.t.rotateLeft(operand(s, 0)),
  rrc: (s) => s.t.rotateRight(operand(s, 0)),
  rl: (s) => s.t.rotateLeftCarry(operand(s, 0)),
  rr: (s) => s.t.rotateRightCarry(operand(s, 0)),
  sla: (s) => s.t.shiftLeft(operand(s, 0)),
  sra: (s) => s.t.shiftRightArithmetic(operand(s, 0)),
  sll: (s) => s.t.shiftLeftSetting(operand(s, 0)),
  srl: (s) => s.t.shiftRightLogical(operand(s, 0)),
  rld: (s) => s.t.rld,
  rrd: (s) => s.t.rrd,
  bit: (s) => s.t.bit(operand(s, 0), operand(s, 1)),
  set: (s) => s.t.set(operand(s, 0), operand(s, 1)),
  res: (s) => s.t.res(operand(s, 0), operand(s, 1)),
  jp: (s) => {
    // JP (HL) / (IX) / (IY): 番地のメモリではなく、レジスタの値へ飛ぶ。
    const target = lastOperand(s);
    if (target.startsWith('(')) {
      return s.t.jumpRegister(inner(target));
    }
    return s.condition === undefined ? s.t.jump(target) : s.t.jumpIf(s.condition, target);
  },
  jr: (s) => (s.condition === undefined ? s.t.jump(lastOperand(s)) : s.t.jumpIf(s.condition, lastOperand(s))),
  djnz: (s) => s.t.djnz(operand(s, 0)),
  call: (s) => (s.condition === undefined ? s.t.call(lastOperand(s)) : s.t.callIf(s.condition, lastOperand(s))),
  ret: (s) => (s.condition === undefined ? s.t.ret : s.t.retIf(s.condition)),
  reti: (s) => s.t.reti,
  retn: (s) => s.t.retn,
  rst: (s) => s.t.rst(operand(s, 0)),
  in: (s) => (operand(s, 1) === PORT_C ? s.t.inC(operand(s, 0)) : s.t.in(operand(s, 0), inner(operand(s, 1)))),
  out: (s) => (operand(s, 0) === PORT_C ? s.t.outC(operand(s, 1)) : s.t.out(inner(operand(s, 0)), operand(s, 1))),
  ldi: (s) => s.t.ldi,
  ldd: (s) => s.t.ldd,
  ldir: (s) => s.t.ldir,
  lddr: (s) => s.t.lddr,
  cpi: (s) => s.t.cpi,
  cpd: (s) => s.t.cpd,
  cpir: (s) => s.t.cpir,
  cpdr: (s) => s.t.cpdr,
  ini: (s) => s.t.ini,
  ind: (s) => s.t.ind,
  inir: (s) => s.t.inir,
  indr: (s) => s.t.indr,
  outi: (s) => s.t.outi,
  outd: (s) => s.t.outd,
  otir: (s) => s.t.otir,
  otdr: (s) => s.t.otdr,
  nop: (s) => s.t.nop,
  halt: (s) => s.t.halt,
  di: (s) => s.t.di,
  ei: (s) => s.t.ei,
  im: (s) => s.t.im(operand(s, 0)),
};

/** 条件が成り立つときのフラグ。 */
const CONDITION_TESTS: Readonly<Record<Condition, string>> = {
  NZ: 'Z = 0',
  Z: 'Z = 1',
  NC: 'C = 0',
  C: 'C = 1',
  PO: 'P/V = 0',
  PE: 'P/V = 1',
  P: 'S = 0',
  M: 'S = 1',
};

/** 8bit の算術・論理の演算子。 */
const ALU_SYMBOLS: Readonly<Partial<Record<Operation, string>>> = {
  add: '+',
  adc: '+',
  sub: '−',
  sbc: '−',
  cp: '−',
  and: 'AND',
  xor: 'XOR',
  or: 'OR',
};

/** 2. 実際の値のうち、命令の種類ごとの主な行（式・転送）。 */
function mainValues(
  values: ValueLines,
  explanation: StepExplanation,
  instruction: InstructionExplanation,
  operands: readonly string[],
  t: ExplainMessages,
): void {
  const input = (index: number): ValueRead => required(explanation.inputs[index], `input ${index}`);
  const output = (index: number): ValueWrite => required(explanation.outputs[index], `output ${index}`);
  const operation = instruction.operation;
  const usedFlag = (flag: FlagName): FlagExplanation | undefined =>
    explanation.flags.find((entry) => entry.role === 'used' && entry.reason === 'operand' && entry.flag === flag);

  switch (instruction.group) {
    case 'load8':
    case 'load16':
    case 'load-special':
    case 'stack':
    case 'io':
      values.transfer(input(0), output(0));
      return;
    case 'exchange':
      for (let index = 0; index + 1 < explanation.outputs.length; index += 2) {
        values.exchange(output(index), output(index + 1));
      }
      return;
    case 'alu8':
    case 'alu16': {
      const symbol = required(ALU_SYMBOLS[operation], `ALU symbol for ${operation}`);
      const left = input(0);
      const right = input(1);
      const carry = usedFlag('C');
      const expression =
        carry === undefined
          ? `${values.term(left)} ${symbol} ${values.term(right)}`
          : `${values.term(left)} ${symbol} ${values.term(right)} ${symbol} ${flagTerm(carry)}`;
      if (operation === 'cp') {
        values.add(t.compareOnly(`${expression} → ${hexValue(left.value - right.value, 8)}`));
        return;
      }
      values.expression(expression, output(0));
      return;
    }
    case 'incdec8':
    case 'incdec16':
      values.expression(`${values.term(input(0))} ${operation === 'inc' ? '+' : '−'} 1`, output(0));
      return;
    case 'accumulator':
      accumulatorValues(values, explanation, operation, input, output, usedFlag, t);
      return;
    case 'rotate-a':
    case 'rotate-shift': {
      const read = input(0);
      const write = output(0);
      const carry = usedFlag('C');
      values.expression(carry === undefined ? values.term(read) : `${values.term(read)}, ${flagTerm(carry)}`, write);
      values.add(`${formatBinary(read.value, 8)} → ${formatBinary(write.newValue, 8)}`);
      return;
    }
    case 'rotate-digit':
      values.expression(`${values.term(input(0))}, ${values.term(input(1))}`, output(0), output(1));
      return;
    case 'bit-test': {
      const read = input(0);
      const bit = Number(required(operands[0], 'bit number'));
      values.add(t.bitTest(String(bit), values.term(read), String((read.value >> bit) & 1)));
      return;
    }
    case 'bit-change': {
      const read = input(0);
      const write = output(0);
      values.expression(values.term(read), write);
      values.add(`${formatBinary(read.value, 8)} → ${formatBinary(write.newValue, 8)}`);
      return;
    }
    case 'jump':
      // JP (HL) / (IX) / (IY) だけ、レジスタの値を PC へ写す。ほかは、PC の行き先を残りの行か判定の文が示す。
      if (operands[operands.length - 1]?.startsWith('(') === true) {
        values.transfer(input(0), output(0));
      }
      return;
    case 'djnz':
      values.expression(`${values.term(input(0))} − 1`, output(0));
      return;
    case 'call-return':
      callReturnValues(values, explanation, operation, input, output);
      return;
    case 'block':
      if (operation === 'cpi' || operation === 'cpd' || operation === 'cpir' || operation === 'cpdr') {
        const a = input(0);
        const memory = input(1);
        values.add(
          t.compareOnly(`${values.term(a)} − ${values.term(memory)} → ${hexValue(a.value - memory.value, 8)}`),
        );
        return;
      }
      // 転送と入出力: 1 バイトを写す。HL・DE・BC（B）の変化は残りの行が示す。
      values.transfer(input(0), output(0));
      return;
    case 'control':
      return;
  }
}

function accumulatorValues(
  values: ValueLines,
  explanation: StepExplanation,
  operation: Operation,
  input: (index: number) => ValueRead,
  output: (index: number) => ValueWrite,
  usedFlag: (flag: FlagName) => FlagExplanation | undefined,
  t: ExplainMessages,
): void {
  switch (operation) {
    case 'daa': {
      // 補正の値は、前と後の A の差（引き算の後なら、引いた値）。
      const a = input(0);
      const write = output(0);
      const subtract = usedFlag('N')?.value === 1;
      const correction = subtract ? a.value - write.newValue : write.newValue - a.value;
      const used = (['N', 'H', 'C'] as const)
        .map((flag) => required(usedFlag(flag), `DAA flag ${flag}`))
        .map((flag) => `${FLAG_LABELS[flag.flag]} = ${flag.value}`)
        .join(', ');
      values.add(t.daaCorrection(used, hexValue(correction, 8)));
      values.expression(`${values.term(a)} ${subtract ? '−' : '+'} ${hexValue(correction, 8)}`, write);
      return;
    }
    case 'cpl':
      values.expression(`NOT ${values.term(input(0))}`, output(0));
      return;
    case 'neg':
      values.expression(`0 − ${values.term(input(0))}`, output(0));
      return;
    default:
      // SCF・CCF はフラグだけを変える（3. が示す）。
      if (explanation.outputs.length !== 0) {
        throw new Error(`Unexpected outputs for ${operation}`);
      }
  }
}

function callReturnValues(
  values: ValueLines,
  explanation: StepExplanation,
  operation: Operation,
  input: (index: number) => ValueRead,
  output: (index: number) => ValueWrite,
): void {
  if (explanation.outputs.length === 0) {
    // 条件が成り立たなかった（判定の文だけ）。
    return;
  }
  if (operation === 'call' || operation === 'rst') {
    // 戻り先（次の命令の番地。取り出しの後の PC）をスタックへ積む。
    const returnAddress = required(
      explanation.inputs.find((read) => read.place.kind === 'register' && read.place.name === 'PC'),
      'return address',
    );
    values.transfer(returnAddress, output(0));
    return;
  }
  // RET・RETI・RETN: スタックの値を PC へ取り出す。RETN は IFF2 を IFF1 へ写す。
  values.transfer(input(0), output(0));
  if (operation === 'retn') {
    values.transfer(input(1), output(2));
  }
}

/** 条件つきの分岐の判定（`Z = 1 なので NZ は不成立 → 次の 0x0103 へ`）。 */
function conditionLine(
  branch: Extract<BranchOutcome, { kind: 'jump' }>,
  condition: Condition,
  explanation: StepExplanation,
  next: string,
  t: ExplainMessages,
): string {
  const used = required(
    explanation.flags.find((flag) => flag.role === 'used' && flag.reason === 'condition'),
    'condition flag',
  );
  const test = `${FLAG_LABELS[used.flag]} = ${used.value}`;
  if (!branch.taken) {
    return t.notTaken(test, condition, next);
  }
  return t.taken(test, condition, hexValue(required(branch.target, 'branch target'), 16));
}

/** `DJNZ` とくり返すブロック命令の、続けるか終わるか。 */
function loopLine(
  branch: Extract<BranchOutcome, { kind: 'djnz' | 'repeat' }>,
  explanation: StepExplanation,
  next: string,
  t: ExplainMessages,
): string {
  if (branch.kind === 'djnz') {
    return branch.taken ? t.djnzTaken(hexValue(branch.counter, 8), hexValue(branch.target, 16)) : t.djnzDone(next);
  }
  const counter = hexValue(branch.counter, branch.counterRegister === 'BC' ? 16 : 8);
  if (branch.found === true) {
    return t.repeatFound(branch.counterRegister, counter);
  }
  return branch.repeating
    ? t.repeating(branch.counterRegister, counter, hexValue(explanation.address, 16))
    : t.repeatDone(branch.counterRegister, counter);
}

/** 4. T ステート。条件つきの分岐と `DJNZ` は成立したか、くり返す形は続けるかを添える。 */
function tStatesText(tStates: number, branch: BranchOutcome | undefined, t: ExplainMessages): string {
  const count = formatCount(tStates);
  if ((branch?.kind === 'jump' && branch.condition !== undefined) || branch?.kind === 'djnz') {
    return branch.taken ? t.tStatesTaken(count) : t.tStatesNotTaken(count);
  }
  if (branch?.kind === 'repeat' && branch.repeats) {
    return branch.repeating ? t.tStatesRepeating(count) : t.tStatesDone(count);
  }
  return t.tStates(count);
}

// ---- 割り込みの受け付け ----

function describeInterrupt(
  explanation: StepExplanation,
  interrupt: InterruptExplanation,
  t: ExplainMessages,
  boardMode: BoardMode,
): ExplainLines {
  const returnAddress = hexValue(interrupt.returnAddress, 16);
  const target = hexValue(interrupt.target, 16);
  const vector = explanation.inputs.find(
    (read) => read.place.kind === 'memory' && read.place.source.kind === 'interrupt-table',
  );

  let title: string;
  let meaning: string;
  if (interrupt.interrupt === 'NMI') {
    title = t.titles.nmi;
    meaning = t.interrupts.nmi(returnAddress, target);
  } else {
    const mode = required(interrupt.mode, 'interrupt mode');
    title = t.titles.int(String(mode));
    switch (mode) {
      case 0:
        meaning = t.interrupts.im0(hexValue(required(interrupt.busValue, 'bus value'), 8), returnAddress, target);
        break;
      case 1:
        meaning = t.interrupts.im1(returnAddress, target);
        break;
      case 2: {
        const place = required(vector, 'interrupt vector').place;
        if (place.kind !== 'memory' || place.source.kind !== 'interrupt-table') {
          throw new Error('The interrupt vector is not read from the table');
        }
        meaning = t.interrupts.im2(
          hexValue(place.source.i, 8),
          hexValue(place.source.busValue, 8),
          hexValue(place.address, 16),
          returnAddress,
          target,
        );
        break;
      }
    }
  }

  // 戻り先を積み、IM 2 では表から読んだ値を PC へ入れる。SP・PC・IFF1・IFF2・HALT の変化は残りの行。
  const values = new ValueLines(t, boardMode);
  const pc = required(
    explanation.inputs.find((read) => read.place.kind === 'register' && read.place.name === 'PC'),
    'return address',
  );
  const stack = required(
    explanation.outputs.find((write) => write.place.kind === 'memory'),
    'stack write',
  );
  values.transfer(pc, stack);
  if (vector !== undefined) {
    values.transfer(
      vector,
      required(
        explanation.outputs.find((write) => write.place.kind === 'register' && write.place.name === 'PC'),
        'PC write',
      ),
    );
  }
  values.rest(false, explanation.outputs);

  return {
    title,
    meaning,
    values: values.lines,
    flags: [],
    tStates: t.tStates(formatCount(explanation.tStates)),
  };
}

// ---- 2. 実際の値の行 ----

/** 2. の行を集める。文にした書き先を覚えておき、残りを最後に `名前: 前 → 後` で足す。 */
class ValueLines {
  readonly lines: string[] = [];
  private readonly described = new Set<ValueWrite>();

  constructor(
    private readonly t: ExplainMessages,
    private readonly boardMode: BoardMode,
  ) {}

  add(line: string, ...writes: readonly ValueWrite[]): void {
    this.lines.push(line);
    for (const write of writes) {
      this.described.add(write);
    }
  }

  /** 転送（`(0x8000) = 0x2A ← A`）。即値の転送は、元を書かない（`A = 0x2A`）。 */
  transfer(read: ValueRead, write: ValueWrite): void {
    const result = this.result(write);
    const line = read.place.kind === 'immediate' ? result : `${result} ← ${placeText(read.place, read.width, this.t, this.boardMode)}`;
    this.add(this.withWriteStatus(line, [write]), write);
  }

  /** 入れ替え（`DE ⇄ HL: DE = 0x2222, HL = 0x1111`）。値は入れ替えた後のもの。 */
  exchange(first: ValueWrite, second: ValueWrite): void {
    const line = `${placeText(first.place, first.width, this.t, this.boardMode)} ⇄ ${placeText(second.place, second.width, this.t, this.boardMode)}: ${this.result(first)}, ${this.result(second)}`;
    this.add(this.withWriteStatus(line, [first, second]), first, second);
  }

  /** 式と結果（`A(0xFF) + B(0x01) → A = 0x00`）。 */
  expression(expression: string, ...writes: readonly ValueWrite[]): void {
    const line = `${expression} → ${writes.map((write) => this.result(write)).join(', ')}`;
    this.add(this.withWriteStatus(line, writes), ...writes);
  }

  /** 式の中の値（`B(0x01)`、`(0x8000)(0x05)`、即値は `0x05`）。 */
  term(read: ValueRead): string {
    const value = valueText(read.place, read.value, read.width);
    return read.place.kind === 'immediate' ? value : `${placeText(read.place, read.width, this.t, this.boardMode)}(${value})`;
  }

  /**
   * まだ文にしていない書き先を、`名前: 前 → 後` で足す（`SP: 0x8000 → 0x7FFE`、`IFF1: 1 → 0`）。
   * `skipPc` のとき、PC は判定の文が示すので足さない。
   */
  rest(skipPc: boolean, outputs: readonly ValueWrite[]): void {
    for (const write of outputs) {
      if (this.described.has(write) || (skipPc && write.place.kind === 'register' && write.place.name === 'PC')) {
        continue;
      }
      const name = placeText(write.place, write.width, this.t, this.boardMode);
      const newValue = valueText(write.place, write.newValue, write.width);
      const line =
        write.oldValue === undefined
          ? `${name} = ${newValue}`
          : `${name}: ${valueText(write.place, write.oldValue, write.width)} → ${newValue}`;
      this.add(this.withWriteStatus(line, [write]), write);
    }
  }

  private result(write: ValueWrite): string {
    return `${placeText(write.place, write.width, this.t, this.boardMode)} = ${valueText(write.place, write.newValue, write.width)}`;
  }

  /**
   * ROM などへの、書けなかった書き込みを添える。16bit の値の片方のバイトだけが書けたとき（ROM と RAM の境目を
   * またぐ書き込み）は、書けたバイトと、書けなかったバイトの番地を添える。
   */
  private withWriteStatus(line: string, writes: readonly ValueWrite[]): string {
    for (const write of writes) {
      if (write.writeStatus === undefined || write.writeStatus === 'written') {
        continue;
      }
      const written = write.bytes?.find((byte) => byte.status === 'written');
      const blocked = write.bytes?.find((byte) => byte.status !== 'written');
      if (written !== undefined && blocked !== undefined && blocked.status !== 'written') {
        return this.t.partlyWritten(
          line,
          `(${hexValue(written.address, 16)}) = ${hexValue(written.newValue, 8)}`,
          `(${hexValue(blocked.address, 16)})`,
          this.t.notWritten[blocked.status],
        );
      }
      return this.t.blockedWrite(line, this.t.notWritten[write.writeStatus]);
    }
    return line;
  }
}

/**
 * 場所の名前（`A`、`(0x8000)`、`ポート 0x10（LED）`、`IFF1`）。lrexos モードのメモリは、番地の領域の名前を
 * 添える（`(0xF000)（OS の変数とバッファ）`。S4b-7）。16bit の値の上位バイト（次の番地）が別の領域にあれば、
 * 両方の名前を、下位バイトの方から並べる。
 *
 * @param width 値の幅（16 のとき、メモリの場所は 2 バイト）。
 */
function placeText(place: Place, width: 8 | 16, t: ExplainMessages, boardMode: BoardMode): string {
  switch (place.kind) {
    case 'register':
      return place.name;
    case 'cpu-state':
      return place.name === 'halted' ? REGISTER_LABELS.halted : place.name;
    case 'memory': {
      const address = `(${hexValue(place.address, 16)})`;
      const low = memoryRegion(place.address, boardMode);
      if (low === undefined) {
        return address;
      }
      const high = width === 16 ? memoryRegion(place.address + 1, boardMode) : low;
      const regions = high === undefined || high === low ? [low] : [low, high];
      return t.memoryIn(address, regions.map((region) => t.regions[region]));
    }
    case 'io':
      return t.port(hexValue(place.port, 8), t.devices[place.device]);
    case 'immediate':
      throw new Error('An immediate value has no place name');
  }
}

/** 値。CPU の状態（`IFF1`・`IM` など）は 10 進、ほかは 16 進。 */
function valueText(place: Place, value: number, width: 8 | 16): string {
  return place.kind === 'cpu-state' ? String(value) : hexValue(value, width);
}

/** `0x` と大文字の 16 進（8bit は 2 桁、16bit は 4 桁）。 */
function hexValue(value: number, width: 8 | 16): string {
  return `0x${width === 8 ? hex8(value) : hex16(value)}`;
}

// ---- 3. フラグの理由 ----

/** フラグの表示の名前（Z80 のマニュアルの表記）。 */
const FLAG_LABELS: Readonly<Record<FlagName, string>> = {
  S: 'S',
  Z: 'Z',
  H: 'H',
  PV: 'P/V',
  N: 'N',
  C: 'C',
};

/** 式の中のフラグ（`C(1)`）。 */
function flagTerm(flag: FlagExplanation): string {
  return `${FLAG_LABELS[flag.flag]}(${flag.value})`;
}

/** 理由の文に入れる、命令からわかること。 */
interface ReasonContext {
  /** 演算の幅（16bit の `ADD HL,ss`・`ADC HL,ss`・`SBC HL,ss` は 16）。 */
  readonly width: 8 | 16;
  /** 押し出されるのが bit 7（左へ回す・ずらす）か。 */
  readonly shiftsLeft: boolean;
  /** `BIT b,m` の `b`。 */
  readonly bit: string | undefined;
}

/** 結果の最上位のビット（符号と桁上がり）。 */
function topBit(context: ReasonContext): string {
  return context.width === 16 ? '15' : '7';
}

/** ハーフキャリーを見る、下のビットの数。 */
function lowBits(context: ReasonContext): string {
  return context.width === 16 ? '12' : '4';
}

const SHIFTS_LEFT: ReadonlySet<Operation> = new Set<Operation>(['rlca', 'rla', 'rlc', 'rl', 'sla', 'sll']);

function reasonContext(instruction: InstructionExplanation, operands: readonly string[]): ReasonContext {
  return {
    width: instruction.group === 'alu16' ? 16 : 8,
    shiftsLeft: SHIFTS_LEFT.has(instruction.operation),
    bit: instruction.group === 'bit-test' ? operands[0] : undefined,
  };
}

/** 命令が決めたフラグの理由（判定・演算に使ったフラグの理由を除く。それらは 2. の行で示す）。 */
type SetReason = Exclude<FlagReason, 'condition' | 'operand'>;

function isSetReason(reason: FlagReason): reason is SetReason {
  return reason !== 'condition' && reason !== 'operand';
}

/** 3. の理由。フラグの理由ごとに、辞書のどの文を使うか。 */
const REASONS: Readonly<
  Record<SetReason, (flag: FlagExplanation, context: ReasonContext, t: ReasonMessages) => string>
> = {
  sign: (f, c, t) => (f.value === 1 ? t.signSet(topBit(c)) : t.signClear(topBit(c))),
  zero: (f, _c, t) => (f.value === 1 ? t.zeroSet : t.zeroClear),
  'half-carry': (f, c, t) => (f.value === 1 ? t.halfCarrySet(lowBits(c)) : t.halfCarryClear(lowBits(c))),
  'half-borrow': (f, c, t) => (f.value === 1 ? t.halfBorrowSet(lowBits(c)) : t.halfBorrowClear(lowBits(c))),
  overflow: (f, c, t) => {
    const [min, max] = c.width === 16 ? ['-32768', '32767'] : ['-128', '127'];
    return f.value === 1 ? t.overflowSet(min, max) : t.overflowClear(min, max);
  },
  parity: (f, _c, t) => (f.value === 1 ? t.paritySet : t.parityClear),
  carry: (f, c, t) => (f.value === 1 ? t.carrySet(topBit(c)) : t.carryClear(topBit(c))),
  borrow: (f, _c, t) => (f.value === 1 ? t.borrowSet : t.borrowClear),
  'shifted-out': (_f, c, t) => t.shiftedOut(c.shiftsLeft ? '7' : '0'),
  'fixed-set': (_f, _c, t) => t.fixedSet,
  'fixed-reset': (_f, _c, t) => t.fixedReset,
  complemented: (_f, _c, t) => t.complemented,
  'copied-carry': (_f, _c, t) => t.copiedCarry,
  'copied-iff2': (_f, _c, t) => t.copiedIff2,
  'counter-not-zero': (f, _c, t) => (f.value === 1 ? t.counterNotZeroSet : t.counterNotZeroClear),
  'counter-zero': (f, _c, t) => (f.value === 1 ? t.counterZeroSet : t.counterZeroClear),
  'bit-zero': (f, c, t) => {
    const bit = required(c.bit, 'bit number');
    return f.value === 1 ? t.bitZeroSet(bit) : t.bitZeroClear(bit);
  },
  'daa-adjust': (f, _c, t) => {
    if (f.flag === 'H') {
      return f.value === 1 ? t.daaHalfSet : t.daaHalfClear;
    }
    return f.value === 1 ? t.daaCarrySet : t.daaCarryClear;
  },
  unspecified: (f, _c, t) => (f.flag === 'S' ? t.unspecifiedSign : t.unspecifiedParity),
  loaded: (_f, _c, t) => t.loaded,
  exchanged: (_f, _c, t) => t.exchanged,
};

/** フラグの呼び名。`P/V` は、理由がオーバーフローかパリティなら、その名前で呼ぶ。 */
function flagTermKey(flag: FlagExplanation): keyof ExplainMessages['flagTerms'] {
  switch (flag.flag) {
    case 'S':
      return 'sign';
    case 'Z':
      return 'zero';
    case 'H':
      return 'halfCarry';
    case 'PV':
      return flag.reason === 'overflow' ? 'overflow' : flag.reason === 'parity' ? 'parity' : 'parityOverflow';
    case 'N':
      return 'subtract';
    case 'C':
      return 'carry';
  }
}

/** 3. 命令が決めたフラグ（変わったものを先に。それぞれの中は `S Z H P/V N C` の順）。 */
function flagLines(
  flags: readonly FlagExplanation[],
  context: ReasonContext,
  t: ExplainMessages,
): ExplainFlagLine[] {
  const set = flags.filter((flag) => flag.role === 'set');
  return [...set.filter((flag) => flag.changed), ...set.filter((flag) => !flag.changed)].map((flag) => {
    const reason = flag.reason;
    if (!isSetReason(reason)) {
      throw new Error(`The flag ${flag.flag} was set for "${reason}"`);
    }
    return {
      text: t.flag(
        t.flagTerms[flagTermKey(flag)],
        FLAG_LABELS[flag.flag],
        String(flag.value),
        REASONS[reason](flag, context, t.reasons),
      ),
      changed: flag.changed,
    };
  });
}

function required<T>(value: T | undefined, what: string): T {
  if (value === undefined) {
    throw new Error(`The explanation has no ${what}`);
  }
  return value;
}

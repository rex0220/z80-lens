// 1 命令の解説を組み立てる道具: 被演算子の場所と値の取り方、記録の引き方、図の矢印、フラグ
// （docs/architecture.md S2b-3 (c)・(d)）。
//
// 値は記録から取る: 元は実行前の状態・データの読み出しの記録・命令の中の即値から、
// 書き先は実行後の状態・書き込みの記録から。グループの解説（transfer.ts など）は、
// 「どこからどこへ」「何の演算か」「フラグがなぜその値か」だけを決める。

import { FLAG_C, FLAG_H, FLAG_N, FLAG_PV, FLAG_S, FLAG_Z } from '../core';
import type {
  BoardMode,
  CpuState,
  InstructionInfo,
  MemoryWriteStatus,
  OperandSymbol,
  StepResult,
} from '../core';
import type { OperandSpec, ParsedMnemonic } from './mnemonic';
import { cpuFlagValue, memoryArea, portDevice, registerValue, registerWidth } from './state';
import type {
  AddressSource,
  BranchOutcome,
  ByteWrite,
  CpuFlagName,
  DataFlow,
  FlagExplanation,
  FlagName,
  FlagReason,
  FlowNode,
  FlowRole,
  Operation,
  Place,
  RegisterName,
  ValueRead,
  ValueWrite,
} from './types';

const FLAG_MASKS: Readonly<Record<FlagName, number>> = {
  S: FLAG_S,
  Z: FLAG_Z,
  H: FLAG_H,
  PV: FLAG_PV,
  N: FLAG_N,
  C: FLAG_C,
};

/** 1 つのステップの解説を組み立てる。グループの解説は、ここへ元・書き先・矢印・フラグを足していく。 */
export class Explainer {
  readonly inputs: ValueRead[] = [];
  readonly outputs: ValueWrite[] = [];
  readonly flows: DataFlow[] = [];
  readonly flags: FlagExplanation[] = [];
  branch: BranchOutcome | undefined = undefined;

  /**
   * @param info 命令のとき、その情報。命令以外のステップ（割り込みの受け付けなど）では undefined。
   * @param parsed 命令のとき、ニーモニックを分けたもの。
   */
  constructor(
    readonly step: StepResult,
    readonly before: Readonly<CpuState>,
    readonly after: Readonly<CpuState>,
    readonly info: InstructionInfo | undefined,
    readonly parsed: ParsedMnemonic | undefined,
    /** ボードのモード（番地の領域とポートの機器を決める）。 */
    readonly mode: BoardMode = 'standard',
  ) {}

  // ---- 命令の中の値 ----

  /** 命令の名前。 */
  get operation(): Operation {
    if (this.parsed === undefined) {
      throw new Error('The step is not an instruction');
    }
    return this.parsed.operation;
  }

  /** `index` 番目の被演算子。 */
  operand(index: number): OperandSpec {
    const operand = this.parsed?.operands[index];
    if (operand === undefined) {
      throw new Error(`Operand ${index} is missing in "${this.info?.mnemonic ?? ''}"`);
    }
    return operand;
  }

  /** 命令の長さ。 */
  get length(): number {
    return this.step.bytes.length;
  }

  /** 次の命令の番地（`CALL` の戻り先、相対ジャンプの基準）。 */
  get nextAddress(): number {
    return (this.step.pc + this.length) & 0xFFFF;
  }

  /** 8bit の即値 `n`。 */
  immediate8(): number {
    return this.operandByte('n');
  }

  /** 16bit の即値 `nn`（下位バイトが先）。 */
  immediate16(): number {
    const offset = this.operandOffset('nn');
    return (this.byteAt(offset) | (this.byteAt(offset + 1) << 8)) & 0xFFFF;
  }

  /** 相対ジャンプの変位 `e`（符号つき）。 */
  relative(): number {
    return signed8(this.operandByte('e'));
  }

  /** `(IX+d)` / `(IY+d)` の変位 `d`（符号つき）。 */
  displacement(): number {
    return signed8(this.operandByte('d'));
  }

  /** 相対ジャンプの飛び先（次の命令の番地 + `e`）。 */
  relativeTarget(): number {
    return (this.nextAddress + this.relative()) & 0xFFFF;
  }

  private operandByte(symbol: OperandSymbol): number {
    return this.byteAt(this.operandOffset(symbol));
  }

  private operandOffset(symbol: OperandSymbol): number {
    const operand = this.info?.operands.find((candidate) => candidate.symbol === symbol);
    if (operand === undefined) {
      throw new Error(`Operand "${symbol}" is missing in "${this.info?.mnemonic ?? ''}"`);
    }
    return operand.offset;
  }

  private byteAt(offset: number): number {
    const byte = this.step.bytes[offset];
    if (byte === undefined) {
      throw new Error(`Byte ${offset} is missing in the recorded instruction`);
    }
    return byte & 0xFF;
  }

  // ---- 場所 ----

  /**
   * 被演算子の場所。番地とポートは、実行前の状態と即値から決める。
   *
   * @param access 読むか書くか（ポートの機器の名前が、向きで変わるため。ポート 0x01 は読むとステータス、書くと制御）。
   */
  place(operand: OperandSpec, access: 'in' | 'out'): Place {
    switch (operand.kind) {
      case 'register':
        return { kind: 'register', name: operand.name };
      case 'imm8':
      case 'imm16':
        return { kind: 'immediate' };
      case 'indirect': {
        const base = registerValue(this.before, operand.register);
        return this.memoryPlace(base, {
          kind: 'register',
          register: operand.register,
          base,
          displacement: undefined,
        });
      }
      case 'indexed': {
        const base = registerValue(this.before, operand.register);
        const displacement = this.displacement();
        return this.memoryPlace((base + displacement) & 0xFFFF, {
          kind: 'register',
          register: operand.register,
          base,
          displacement,
        });
      }
      case 'absolute':
        return this.memoryPlace(this.immediate16(), { kind: 'immediate' });
      case 'port-immediate':
        return ioPlace(this.immediate8(), 'immediate', access, this.mode);
      case 'port-c':
        return ioPlace(this.before.C, 'C', access, this.mode);
      case 'relative':
      case 'condition':
      case 'number':
        throw new Error(`Operand "${operand.kind}" is not a place in "${this.info?.mnemonic ?? ''}"`);
    }
  }

  memoryPlace(address: number, source: AddressSource): Place {
    const at = address & 0xFFFF;
    return { kind: 'memory', address: at, area: memoryArea(at, this.mode), source };
  }

  /** スタックの番地（`SP` の値）の場所。 */
  stackPlace(sp: number): Place {
    const base = sp & 0xFFFF;
    return this.memoryPlace(base, { kind: 'register', register: 'SP', base, displacement: undefined });
  }

  // ---- 元（inputs） ----

  /** 被演算子を読む。`width` は番地の場所の幅（レジスタと即値は、それ自身の幅）。 */
  read(operand: OperandSpec, width: 8 | 16): ValueRead {
    switch (operand.kind) {
      case 'register':
        return this.readRegister(operand.name);
      case 'imm8':
        return this.addInput({ kind: 'immediate' }, this.immediate8(), 8);
      case 'imm16':
        return this.addInput({ kind: 'immediate' }, this.immediate16(), 16);
      default:
        return this.readPlace(this.place(operand, 'in'), width);
    }
  }

  /**
   * レジスタを読む。値は実行前の状態から取る。ただし `R` は、この命令の取り出しで進んだ後の値
   * （`LD A,R` が読む値。`R` は取り出しのほかでは変わらないので、実行後の値と同じ）。
   */
  readRegister(name: RegisterName): ValueRead {
    const value = name === 'R' ? this.after.R : registerValue(this.before, name);
    return this.addInput({ kind: 'register', name }, value, registerWidth(name));
  }

  /** 相対ジャンプの変位 `e` を読む（値は、命令の中のバイトのまま。符号つきの値は `relative()`）。 */
  readRelative(): ValueRead {
    return this.addInput({ kind: 'immediate' }, this.operandByte('e'), 8);
  }

  /** `PC` を読む（`CALL`・`RST` が積む戻り先。この命令の取り出しで進んだ後の値）。 */
  readReturnAddress(): ValueRead {
    return this.addInput({ kind: 'register', name: 'PC' }, this.nextAddress, 16);
  }

  /** CPU の状態（`IFF2` など）を読む。値は実行前の状態から取る。 */
  readCpuState(name: CpuFlagName): ValueRead {
    return this.addInput({ kind: 'cpu-state', name }, cpuFlagValue(this.before, name), 8);
  }

  /** 番地・ポートの場所を読む。値は読み出しの記録から取る。 */
  readPlace(place: Place, width: 8 | 16): ValueRead {
    switch (place.kind) {
      case 'memory':
        return this.addInput(place, this.recordedRead(place.address, width), width);
      case 'io':
        return this.addInput(place, this.recordedIo('in', place.port), 8);
      default:
        throw new Error(`Place "${place.kind}" is not read from the record`);
    }
  }

  private addInput(place: Place, value: number, width: 8 | 16): ValueRead {
    const read: ValueRead = { place, value, width };
    this.inputs.push(read);
    return read;
  }

  // ---- 書き先（outputs） ----

  /** 被演算子へ書く。`width` は番地の場所の幅（レジスタは、それ自身の幅）。 */
  write(operand: OperandSpec, width: 8 | 16): ValueWrite {
    if (operand.kind === 'register') {
      return this.writeRegister(operand.name);
    }
    return this.writePlace(this.place(operand, 'out'), width);
  }

  /** レジスタへ書く。旧値と新値は、実行前と実行後の状態から取る。 */
  writeRegister(name: RegisterName): ValueWrite {
    return this.addOutput(
      { kind: 'register', name },
      registerValue(this.before, name),
      registerValue(this.after, name),
      registerWidth(name),
      undefined,
      undefined,
    );
  }

  /** CPU の状態（`IFF1`・`halted` など）へ書く。 */
  writeCpuState(name: CpuFlagName): ValueWrite {
    return this.addOutput(
      { kind: 'cpu-state', name },
      cpuFlagValue(this.before, name),
      cpuFlagValue(this.after, name),
      8,
      undefined,
      undefined,
    );
  }

  /** 番地・ポートの場所へ書く。値は書き込みの記録から取る。 */
  writePlace(place: Place, width: 8 | 16): ValueWrite {
    switch (place.kind) {
      case 'memory': {
        const low = this.recordedWrite(place.address);
        if (width === 8) {
          return this.addOutput(place, low.oldValue, low.newValue, 8, low.status, [low]);
        }
        const high = this.recordedWrite((place.address + 1) & 0xFFFF);
        // 2 バイトとも書けたときだけ 'written'。そうでなければ、書けなかった最初のバイト（下位から）の理由。
        const status = low.status === 'written' ? high.status : low.status;
        return this.addOutput(
          place,
          (low.oldValue | (high.oldValue << 8)) & 0xFFFF,
          (low.newValue | (high.newValue << 8)) & 0xFFFF,
          16,
          status,
          [low, high],
        );
      }
      case 'io':
        return this.addOutput(place, undefined, this.recordedIo('out', place.port), 8, undefined, undefined);
      default:
        throw new Error(`Place "${place.kind}" is not written to the record`);
    }
  }

  private addOutput(
    place: Place,
    oldValue: number | undefined,
    newValue: number,
    width: 8 | 16,
    writeStatus: MemoryWriteStatus | undefined,
    bytes: readonly ByteWrite[] | undefined,
  ): ValueWrite {
    const write: ValueWrite = { place, oldValue, newValue, width, writeStatus, bytes };
    this.outputs.push(write);
    return write;
  }

  // ---- 記録 ----

  /** データの読み出しの記録から、`address` の値（16bit は下位バイトが先）。 */
  private recordedRead(address: number, width: 8 | 16): number {
    const low = this.recordedByte(address);
    return width === 8 ? low : (low | (this.recordedByte((address + 1) & 0xFFFF) << 8)) & 0xFFFF;
  }

  private recordedByte(address: number): number {
    const read = this.step.memoryReads.find((entry) => entry.kind === 'data' && entry.address === address);
    if (read === undefined) {
      throw new Error(`No data read at ${hex(address, 4)} in the step record`);
    }
    return read.value & 0xFF;
  }

  private recordedWrite(address: number): ByteWrite {
    const write = this.step.memoryWrites.find((entry) => entry.address === address);
    if (write === undefined) {
      throw new Error(`No memory write at ${hex(address, 4)} in the step record`);
    }
    return {
      address,
      area: memoryArea(address, this.mode),
      oldValue: write.oldValue & 0xFF,
      newValue: write.newValue & 0xFF,
      status: write.status,
    };
  }

  private recordedIo(direction: 'in' | 'out', port: number): number {
    const event = this.step.ioEvents.find((entry) => entry.direction === direction && entry.port === port);
    if (event === undefined) {
      throw new Error(`No I/O ${direction} at port ${hex(port, 2)} in the step record`);
    }
    return event.value & 0xFF;
  }

  // ---- 図の矢印 ----

  /**
   * 矢印を足す。場所は図の箱に直す（即値と CPU の状態は制御部）。
   *
   * 16bit の値のメモリの 2 バイトが ROM と RAM の境目（`0x3FFF`→`0x4000`、`0xFFFF`→`0x0000`）をまたぐときは、
   * バイトごとの 2 本（下位のバイトから）にする。2 バイトの箱が違い、書き込みなら片方だけが書けるため。
   */
  flow(from: Place | FlowNode, to: Place | FlowNode, value: number, width: 8 | 16, role: FlowRole): void {
    const { mode } = this;
    if (width === 16 && (spansAreas(from, mode) || spansAreas(to, mode))) {
      this.flows.push(
        { from: nodeOf(from, 0, mode), to: nodeOf(to, 0, mode), value: value & 0xFF, width: 8, role },
        { from: nodeOf(from, 1, mode), to: nodeOf(to, 1, mode), value: (value >> 8) & 0xFF, width: 8, role },
      );
      return;
    }
    this.flows.push({ from: nodeOf(from, 0, mode), to: nodeOf(to, 0, mode), value, width, role });
  }

  /** 読んだ値を、そのまま書き先へ運ぶ矢印。 */
  transfer(read: ValueRead, write: ValueWrite, role: FlowRole = 'transfer'): void {
    this.flow(read.place, write.place, read.value, read.width, role);
  }

  /** 演算の入力の矢印（元 → ALU）。 */
  toAlu(...reads: readonly ValueRead[]): void {
    for (const read of reads) {
      this.flow(read.place, ALU, read.value, read.width, 'operand');
    }
  }

  /** 演算の結果の矢印（ALU → 書き先）と、フラグを決めたときは ALU → フラグ（値は実行後の `F`）。 */
  fromAlu(...writes: readonly ValueWrite[]): void {
    for (const write of writes) {
      this.flow(ALU, write.place, write.newValue, write.width, 'result');
    }
    if (this.flags.some((flag) => flag.role === 'set')) {
      this.flow(ALU, FLAGS, this.after.F & 0xFF, 8, 'result');
    }
  }

  /**
   * 意味から求めた結果が、書き先の新しい値（実行後の状態・書き込みの記録）と合うことを確かめる。
   *
   * @throws 合わない場合（意味の表の誤り。突き合わせのテストが見つける）。
   */
  expectResult(write: ValueWrite, computed: number): void {
    if (write.newValue !== computed) {
      throw new Error(
        `The result of "${this.info?.mnemonic ?? ''}" (${hex(computed, 4)}) does not match the record (${hex(write.newValue, 4)})`,
      );
    }
  }

  /** 命令の取り出し（記録の `'fetch'` の読み出し 1 回ごとに、メモリ → 制御部）。 */
  fetchFlows(): void {
    for (const read of this.step.memoryReads) {
      if (read.kind === 'fetch') {
        const address = read.address & 0xFFFF;
        this.flow({ kind: 'memory', address, area: memoryArea(address, this.mode) }, CONTROL, read.value & 0xFF, 8, 'fetch');
      }
    }
  }

  // ---- フラグ ----

  /**
   * 命令が決めたフラグ（`role: 'set'`）。`value` は意味から求めた値。
   *
   * @throws 実行後の `F` と合わない場合（意味の表の誤りか、`step` と `after` が別のステップのもの）。
   */
  setFlag(flag: FlagName, value: boolean | 0 | 1, reason: FlagReason): void {
    const bit: 0 | 1 = value === true || value === 1 ? 1 : 0;
    if (bit !== this.flagAfter(flag)) {
      throw new Error(`The flag ${flag} of "${this.info?.mnemonic ?? ''}" (${bit}) does not match the state after the step`);
    }
    this.flags.push({ flag, value: bit, changed: bit !== this.flagBefore(flag), role: 'set', reason });
  }

  /** 演算の入力として使ったフラグ（`ADC` の `C` など）。フラグ → ALU の矢印も足す。値は実行前のもの。 */
  useOperandFlag(flag: FlagName): 0 | 1 {
    const value = this.useFlag(flag, 'operand');
    this.flow(FLAGS, ALU, value, 8, 'operand');
    return value;
  }

  /** 判定・演算に使ったフラグ（`role: 'used'`）。値は実行前のもの。 */
  useFlag(flag: FlagName, reason: FlagReason): 0 | 1 {
    const value = this.flagBefore(flag);
    this.flags.push({ flag, value, changed: value !== this.flagAfter(flag), role: 'used', reason });
    return value;
  }

  flagBefore(flag: FlagName): 0 | 1 {
    return flagOf(this.before.F, flag);
  }

  flagAfter(flag: FlagName): 0 | 1 {
    return flagOf(this.after.F, flag);
  }
}

/** フラグの並び（`F` の上位ビットから。ビット 3・5 を除く）。 */
export const FLAG_NAMES: readonly FlagName[] = ['S', 'Z', 'H', 'PV', 'N', 'C'];

/** `F` の値の中の、フラグ 1 つ。 */
export function flagOf(f: number, flag: FlagName): 0 | 1 {
  return (f & FLAG_MASKS[flag]) === 0 ? 0 : 1;
}

// 矢印の端に渡す箱の印。返す説明には入れない（`nodeOf` が新しいオブジェクトにする）。

/** 図の制御部の箱。 */
export const CONTROL: FlowNode = Object.freeze({ kind: 'control' });
/** 図の ALU の箱。 */
export const ALU: FlowNode = Object.freeze({ kind: 'alu' });
/** 図のフラグの箱。 */
export const FLAGS: FlowNode = Object.freeze({ kind: 'flags' });

/**
 * 場所・箱を、矢印の端（いつも新しいオブジェクト。返した説明を書き換えられても、次の説明に響かないように）。
 *
 * @param byte メモリなら、何バイト目の番地か（16bit の値を 2 本に分けるとき、上位のバイトは 1）。
 */
function nodeOf(target: Place | FlowNode, byte: 0 | 1, mode: BoardMode): FlowNode {
  switch (target.kind) {
    case 'register':
      return { kind: 'register', name: target.name };
    case 'memory': {
      const address = (target.address + byte) & 0xFFFF;
      return { kind: 'memory', address, area: memoryArea(address, mode) };
    }
    case 'io':
      return { kind: 'io', port: target.port, device: target.device };
    case 'immediate':
    case 'cpu-state':
    case 'control':
      return { kind: 'control' };
    case 'alu':
      return { kind: 'alu' };
    case 'flags':
      return { kind: 'flags' };
    case 'interrupt':
      return { kind: 'interrupt', interrupt: target.interrupt };
  }
}

/** メモリの場所で、16bit の値の 2 バイトが、別の領域（ROM と RAM）にあるか。 */
function spansAreas(target: Place | FlowNode, mode: BoardMode): boolean {
  return (
    target.kind === 'memory' &&
    memoryArea(target.address, mode) !== memoryArea((target.address + 1) & 0xFFFF, mode)
  );
}

function ioPlace(port: number, source: 'immediate' | 'C', direction: 'in' | 'out', mode: BoardMode): Place {
  const at = port & 0xFF;
  return { kind: 'io', port: at, device: portDevice(at, direction, mode), source };
}

/** 符号つき 8bit として読む（0x80–0xFF は負）。 */
export function signed8(byte: number): number {
  return ((byte & 0xFF) ^ 0x80) - 0x80;
}

export function hex(value: number, digits: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(digits, '0')}`;
}

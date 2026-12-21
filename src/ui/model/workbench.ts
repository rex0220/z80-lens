// Workbench: ボード・アセンブル結果・ブレークポイント・実行状態を束ねる、UI の中心。
//
// React の外にある変更可能なオブジェクトで、画面には「スナップショット」（その時点の写し）を渡す。
// スナップショットを作り直すのは、連続実行中は 1 フレームに 1 回だけ、停止中は操作のたびに 1 回。
// 1 命令ごとに画面を描き直さないための仕組み（docs/architecture.md P2-8.2）。
//
// React にも DOM にも依存しない。時計とフレームの予約は FrameClock として外から受け取る。
//
// モードは 3 つ（標準・CP/M・lrexos）。lrexos モード（docs/architecture.md S4b-4）では、HostFS のファイルの操作と、
// 門（`Board.gateState`）に従う入力・実行と、実行の失敗の扱い（1 か所）を足す。標準・CP/M モードの動きは変えない。

import type { AssembleError, AssembledProgram, AssembledSegment, AssemblerAdapter } from '../../assembler';
import { Board, HostFsChangeError, KEY_COUNT, WatchSet, runBatch } from '../../core';
import type {
  BoardMode,
  CpuState,
  DiskController,
  GateState,
  HistoryQuery,
  HostFsChangeRefusal,
  HostFsHostChangeKind,
  InterruptKind,
  StepResult,
  WatchHit,
  WatchTarget,
} from '../../core';
import type { FsImageResult, HostFs } from '../../hostfs';
import { parseIntelHex } from '../../loader';
import type { IntelHexError, IntelHexProgram } from '../../loader';
import { breakpointAddressOfLine, breakpointsOnLine, clampErrorLines } from './code-view';
import { checkDiskImage, createBlankDisk, readListedFile, writeFile } from '../../disk';
import { COM_EXTENSION } from './com-image';
import { CPM_TPA_START } from './cpm-kit';
import type { CpmKit } from './cpm-kit';
import { diskImageFileName } from './disk-view';
import type {
  AddDiskFileResult,
  DiskDriveSnapshot,
  DiskOrigin,
  LoadDiskImageResult,
  SavedDiskImage,
} from './disk-view';
import { readDevices } from './device-view';
import type { DeviceSnapshot } from './device-view';
import { fsImageFileName, lastPathName } from './files-view';
import type {
  DownloadFileResult,
  ExportFsResult,
  FileChangeEvidence,
  FileChanges,
  FilesSnapshot,
  ImportFsResult,
  ListFilesResult,
  LrexosFsOrigin,
  ResetFsResult,
  UploadFileResult,
} from './files-view';
import type { HistorySearchResult, SearchDirection } from './history-search';
import type { HistorySnapshot } from './history-view';
import type { LrexosKit } from './lrexos-kit';
import {
  DEFAULT_SPEED_ID,
  RunScheduler,
  SpeedMeter,
  findSpeedOption,
} from './run-scheduler';
import type { FrameClock, FrameLimits, FrameReport, MeasuredSpeed, RunningChangeCause } from './run-scheduler';
import {
  BREAK_ECHO,
  DEFAULT_TERMINAL_SETTINGS,
  END_OF_FILE,
  END_OF_FILE_ECHO,
  ENTER_KEY_MODES,
  NEWLINE_MODES,
  TerminalBuffer,
  echoOfAccepted,
  encodeInput,
} from './terminal';
import type { TerminalScreen, TerminalSettings } from './terminal';
import { MAX_WATCHPOINTS, compileWatchpoints, sameWatchTarget } from './watchpoints';
import type { AddWatchpointResult, CompiledWatchpoints, Watchpoint } from './watchpoints';

/**
 * 実行が止まっている理由。
 *
 * - `'paused'`: Pause を押した
 * - `'breakpoint'`: ブレークポイントに着いた（その命令はまだ実行していない）
 * - `'watchpoint'`: Watchpoint に当たった（当たった命令・割り込みの受け付けは実行済み）
 * - `'halted'`: `HALT` 命令で CPU が停止し、割り込みでも起きない（`IFF1` が 0。Reset するまで動かない）。
 *   `IFF1` が 1 の `HALT` は、止まった理由にしない（割り込みを待っている。Step と Run で進められる）
 * - `'unimplemented'`: 未実装の命令に出会った（その命令は実行していない）
 * - `'failed'`: lrexos モードだけ。実行・記録の再生・立て直しが失敗し、門が「Reset が要る」になった（Reset で
 *   立て直す。docs/architecture.md S4b-4 (d)）
 */
export type StopCause = 'paused' | 'breakpoint' | 'watchpoint' | 'halted' | 'unimplemented' | 'failed';

/**
 * 入力（DIP スイッチ・ターミナル・Break・Ctrl+D）を受けない理由（docs/architecture.md S4b-4 (c)）。
 *
 * - `'past'`: 履歴の過去の位置を見ている
 * - `'reset-required'`: lrexos モードで、門が「Reset が要る」か、「立て直しが要る」
 */
export type InputBlock = 'past' | 'reset-required';

export interface StopNotice {
  readonly cause: StopCause;
  /** 止まったときの `PC`。 */
  readonly address: number;
  /**
   * `'unimplemented'` のときの、命令が決まらなかったバイト列（プレフィックスを含む 1・2・4 バイト）。
   * それ以外では undefined。
   */
  readonly bytes: readonly number[] | undefined;
  /** `'watchpoint'` のときの、当たったもの。それ以外では undefined。 */
  readonly watch?: WatchStop | undefined;
}

/** Watchpoint で止まったときの、当たったもの（docs/architecture.md S2a-5 (b)）。 */
export interface WatchStop {
  /** 当たった Watchpoint の `id`（一覧の行に印を付ける）。 */
  readonly id: number;
  /** 当たった条件。 */
  readonly target: WatchTarget;
  readonly hit: WatchHit;
  /** 当たったステップの、実行前の `PC`（命令の番地。割り込みの受け付けなら、積んだ戻り先）。 */
  readonly pc: number;
  /** 当たったステップの命令のバイト列（記録したもの）。割り込みの受け付けなら空。 */
  readonly bytes: readonly number[];
  /** 割り込みの受け付けで当たったなら、その種類。命令なら undefined。 */
  readonly interrupt: InterruptKind | undefined;
}

/**
 * ボードに載っているプログラム。アセンブルしたもの（`'assembly'`）か、読み込んだ Intel HEX（`'hex'`）か
 * （docs/architecture.md S2c1-4 (a)）。
 */
export type LoadedProgram = AssembledLoadedProgram | HexLoadedProgram;

export interface AssembledLoadedProgram {
  readonly kind: 'assembly';
  /** アセンブルしたソース。 */
  readonly source: string;
  readonly assembled: AssembledProgram;
}

export interface HexLoadedProgram {
  readonly kind: 'hex';
  /** 読み込んだファイルの名前（画面に出すだけ）。 */
  readonly fileName: string;
  /** 読み込んだ Intel HEX の文字（ソースのパネルに、読み取り専用で出す）。 */
  readonly text: string;
  readonly hex: IntelHexProgram;
}

/**
 * ソースのパネルに出すもの。`'hex'` は、載っている Intel HEX を読み取り専用で出す（HEX を載せたときだけ
 * なる）。`'editor'` は、エディタ（docs/architecture.md S2c1-4 (c)）。
 */
export type SourceView = 'editor' | 'hex';

/** ある時点の Workbench の写し。作った後は変わらない。 */
export interface WorkbenchSnapshot {
  /** スナップショットを作り直すたびに 1 増える。 */
  readonly version: number;
  /** ボードのモード（作るときに決まり、変わらない。docs/architecture.md S3b-8 (a)）。 */
  readonly mode: BoardMode;
  readonly cpu: Readonly<CpuState>;
  /**
   * 今の状態へ着いた命令の結果（変化したレジスタやメモリの強調に使う）。
   * 履歴の過去の位置では、その位置へ着いた命令の結果。
   * Reset・プログラムの配置の直後と、履歴のいちばん古い位置では undefined。
   */
  readonly lastStep: StepResult | undefined;
  /**
   * 演出（光る・入れ替わるなどの動き）を出す合図。1 命令ぶんの動き（Step、Step Back、
   * 履歴の位置の移動）で `lastStep` の命令に着くたびに、新しい番号になる。
   * 連続実行中とその後、Reset・配置の後、演出する命令が無いときは undefined。
   */
  readonly effect: number | undefined;
  /** 履歴の状態。変わっていなければ、前のスナップショットと同じオブジェクトになる。 */
  readonly history: HistorySnapshot;
  /** 連続実行中か。 */
  readonly running: boolean;
  /**
   * INT の線が有効か（UART の受信割り込みの要求）。履歴の過去の位置では、その時点の値。
   * CPU が受け付けるのは、これに加えて `IFF1` が 1 で、`EI` の直後でないとき。
   */
  readonly interruptRequested: boolean;
  /** 止まっている理由。知らせることが無ければ undefined（起動直後、Step の後、Reset の後）。 */
  readonly stop: StopNotice | undefined;
  /** Reset・配置の後に実行した命令数。履歴の過去の位置では、その時点の値。 */
  readonly totalSteps: number;
  /** Reset・配置の後に消費した T ステート数。履歴の過去の位置では、その時点の値。 */
  readonly totalTStates: number;
  /** 選ばれている速度（`SPEED_OPTIONS` の `id`）。 */
  readonly speedId: string;
  /** 連続実行で実際に出ている速度。測れていなければ undefined。 */
  readonly measuredSpeed: MeasuredSpeed | undefined;
  /** ブレークポイントのアドレス。 */
  readonly breakpoints: ReadonlySet<number>;
  /** Watchpoint の一覧（足した順）。変わっていなければ、前のスナップショットと同じ配列になる。 */
  readonly watchpoints: readonly Watchpoint[];
  /** ボードに載っているプログラム。まだ何も載せていなければ undefined。 */
  readonly program: LoadedProgram | undefined;
  /**
   * エディタのソース。Intel HEX を載せても変わらない（取っておく。HEX を出しているあいだは、エディタは
   * 見えないが、消さない）。
   */
  readonly source: string;
  /** ソースのパネルに出すもの（エディタか、載っている Intel HEX か）。 */
  readonly sourceView: SourceView;
  /**
   * 未反映の変更がある: エディタのソースが、ボードに載っているプログラムのソースと違う。
   * この間は、ソースの行とメモリの内容が対応しない。Intel HEX が載っているときは、エディタを出していれば
   * true（エディタのソースはボードに無い）、HEX を出していれば false。
   */
  readonly dirty: boolean;
  /**
   * 最後のアセンブルで出たエラー（成功したら空）。
   * 行番号は、そのときのソースの `1〜総行数` に収めてある。
   */
  readonly assembleErrors: readonly AssembleError[];
  /**
   * デバイス（LED・DIP スイッチ・7 セグメント LED・UART）の状態。
   * 変わっていない部分は、前のスナップショットと同じオブジェクトになる。
   */
  readonly devices: DeviceSnapshot;
  /** ターミナルの画面。内容が変わっていなければ、前のスナップショットと同じオブジェクトになる。 */
  readonly terminal: TerminalScreen;
  readonly terminalSettings: TerminalSettings;
  /**
   * ドライブ（A:・B:）ごとの、ディスクの状態（docs/architecture.md S3b-8 (a)）。標準モードでは空。
   * 変わっていなければ、前のスナップショットと同じオブジェクトになる（並びも、中のドライブも）。
   * ディスクの中身は巻き戻らないので、履歴の過去の位置でも、今の状態。
   */
  readonly disks: readonly DiskDriveSnapshot[];
  /**
   * 門の状態（`Board.gateState`。docs/architecture.md S4b-4 (c)）。標準・CP/M モードは、いつも `'open'`。lrexos
   * モードで「立て直しが要る」（S4b-4 (e)）の間は、`'reset-required'`。`'reset-required'` の間は、`lastStep`・
   * `effect` は、いつも undefined。
   */
  readonly gate: GateState;
  /** 入力を受けない理由。受けるなら undefined。標準・CP/M モードでは、`'past'` か undefined だけ。 */
  readonly inputBlocked: InputBlock | undefined;
  /** lrexos モードのファイル（HostFS）の写し。ほかのモードは undefined。 */
  readonly files: FilesSnapshot | undefined;
}

/** `typeText` の結果。 */
export interface TerminalInputResult {
  /** UART の受信バッファに入ったバイト数。 */
  readonly sent: number;
  /** 受信バッファがいっぱいで、入らなかったバイト数。 */
  readonly dropped: number;
  /** ASCII でないので、送らなかった文字の数。 */
  readonly skipped: number;
  /** 履歴の過去の位置を表示中なので、何も送らなかった（ほかの数はすべて 0）。 */
  readonly refused: boolean;
}

/**
 * `loadSource` の結果。
 *
 * - `'loaded'`: アセンブルが通り、ボードに載せた
 * - `'failed'`: エラーがあった。ボードは変わっていない（エラーは `assembleErrors` にも残る）
 * - `'superseded'`: アセンブルの間に次の `loadSource` が呼ばれたので、この結果は捨てた
 */
export type LoadOutcome =
  | { readonly status: 'loaded'; readonly program: AssembledLoadedProgram }
  | { readonly status: 'failed'; readonly errors: readonly AssembleError[] }
  | { readonly status: 'superseded' };

/**
 * `loadHex` の結果。
 *
 * - `'loaded'`: 読めたので、ボードに載せた
 * - `'failed'`: 読めなかった。ボード・表示・エディタのソースは変わっていない
 */
export type HexLoadOutcome =
  | { readonly status: 'loaded'; readonly program: HexLoadedProgram }
  | { readonly status: 'failed'; readonly error: IntelHexError };

/**
 * `assembleCom` の結果。
 *
 * - `'assembled'`: アセンブルが通った（ボードには載せていない）。`segments` は、番地の昇順の区切り
 * - `'failed'`: エラーがあった（エラーは `assembleErrors` にも残る）
 * - `'superseded'`: アセンブルの間に、エディタのソースが変わったか、ボードに別のものを載せ始めたので、
 *   この結果は捨てた
 */
export type ComAssembleOutcome =
  | { readonly status: 'assembled'; readonly segments: readonly AssembledSegment[] }
  | { readonly status: 'failed'; readonly errors: readonly AssembleError[] }
  | { readonly status: 'superseded' };

/** 初期ディスクに足して始めるファイル（`WorkbenchOptions.cpmFiles`）。 */
export interface CpmStartFile {
  /** ファイルの名前（`PROG.COM`。8 文字 + 3 文字の大文字にして入れる）。 */
  readonly name: string;
  readonly data: Uint8Array;
}

export interface WorkbenchOptions {
  readonly clock: FrameClock;
  readonly assembler: AssemblerAdapter;
  /**
   * CP/M モードの部品（OS のイメージと初期ディスク）。渡すと、CP/M モードのボードを作る
   * （docs/architecture.md S3b-8 (a)）。渡さなければ、標準モード。
   */
  readonly cpm?: CpmKit | undefined;
  /**
   * A: の初期ディスクに足して始めるファイル（「CP/M へ送る…」のプログラム。docs/architecture.md S3c-3 (c)）。
   * 同じ名前のファイルがあれば、置き換える。足したファイルは、保存していない変更に数えない。
   * プログラム（`.COM`）があれば、TPA の先頭（0x0100）にブレークポイントを置いて始める（実行すると、
   * プログラムの 1 命令目の前で止まる）。CP/M モードだけ（`cpm` と一緒に渡す）。
   */
  readonly cpmFiles?: readonly CpmStartFile[] | undefined;
  /**
   * lrexos モードの部品（OS のイメージと初期 FS。`src/ui/lrexos-kit-loader.ts` が組み立てる）。渡すと、lrexos モードの
   * ボードを作る（docs/architecture.md S4b-4 (a)）。`cpm` と一緒には渡せない。
   */
  readonly lrexos?: LrexosKit | undefined;
}

/** CP/M モードの速度（`SPEED_OPTIONS` の `id`）。当時の機械に近い 4 MHz で始める。 */
export const CPM_SPEED_ID = '4mhz';

/** lrexos モードの速度（`SPEED_OPTIONS` の `id`。CP/M モードと同じ 4 MHz）。 */
export const LREXOS_SPEED_ID = '4mhz';

/**
 * lrexos モードの履歴の容量（命令の数。docs/architecture.md S4b-8）。4 MHz の連続実行の約 1 秒分（約 50 MB）。
 * ステップ 6 のブラウザの測定で、この値に決めた（S4b-33）。core の既定と、標準・CP/M モードは変えない。
 */
export const LREXOS_HISTORY_CAPACITY = 500_000;

/** 初期 FS のもと。 */
const INITIAL_FS_ORIGIN: LrexosFsOrigin = Object.freeze({ kind: 'initial' });

/** 入力を受けなかったときの、`typeText`・`sendEndOfFile` の結果。 */
const REFUSED_INPUT: TerminalInputResult = Object.freeze({ sent: 0, dropped: 0, skipped: 0, refused: true });

/** 失敗の扱い（`attempt`）が、例外を受けたことを示す値。 */
const FAILED: unique symbol = Symbol('failed');

/** 観察（画面のための、HostFS の読み出し）の種類。続けて失敗する間、種類ごとに、コンソールに 1 回だけ出す。 */
type ObservationKind = 'revision' | 'list' | 'download' | 'export';

/** ディスクのドライブの番号。 */
const DRIVE_A = 0;

/** ドライブに入れ直せるディスク（`Workbench.resetDisk`）。 */
export type DiskResetKind = 'initial' | 'blank';

/** 始めのディスクのもと（A: は初期ディスク、B: は空のディスク）。 */
const INITIAL_ORIGINS: readonly DiskOrigin[] = Object.freeze([
  Object.freeze({ kind: 'initial' }),
  Object.freeze({ kind: 'blank' }),
]);

export class Workbench {
  /**
   * 仮想ワンボードマイコン。メモリダンプなど、スナップショットに入れない大きなデータは
   * ここから直接読む（`board.memory.peek`）。状態を変える操作は Workbench のメソッドを通す。
   */
  readonly board: Board;

  /** CP/M モードの部品。標準モードでは undefined。 */
  private readonly cpm: CpmKit | undefined;
  /** lrexos モードの部品。ほかのモードでは undefined。 */
  private readonly lrexos: LrexosKit | undefined;
  /** lrexos モードの HostFS のサービス（ボードにつないだもの）。ほかのモードでは undefined。 */
  private readonly hostFs: HostFs | undefined;
  private readonly assembler: AssemblerAdapter;
  private readonly scheduler: RunScheduler;
  private readonly meter = new SpeedMeter();
  private readonly listeners = new Set<() => void>();

  private version = 0;
  private lastStep: StepResult | undefined;
  private effect: number | undefined;
  /** 演出の合図に使った、最後の番号。 */
  private effectSerial = 0;
  private history: HistorySnapshot;
  private stop: StopNotice | undefined;
  private speedId: string;
  private breakpoints: ReadonlySet<number> = new Set<number>();
  private watchpoints: readonly Watchpoint[] = NO_WATCHPOINTS;
  /** 次に足す Watchpoint の `id`。 */
  private nextWatchpointId = 1;
  /** 連続実行に渡す形。一覧を変えるたびに作り直す（有効なものが無ければ undefined）。 */
  private compiledWatchpoints: CompiledWatchpoints | undefined;
  /** 直前のフレームが使った `compiledWatchpoints`（当たった並びの場所から、`id` を引く）。 */
  private frameWatchpoints: CompiledWatchpoints | undefined;
  private program: LoadedProgram | undefined;
  private source = '';
  private sourceView: SourceView = 'editor';
  private assembleErrors: readonly AssembleError[] = NO_ERRORS;
  /** `loadSource` を呼ぶたびに 1 増える。古いアセンブル結果を捨てるための番号。 */
  private loadGeneration = 0;
  /** 履歴の過去の位置にいるあいだに離したキー（ビットの集まり）。最新の位置に着いたときに離す。 */
  private pendingKeyRelease = 0x00;
  private readonly terminal = new TerminalBuffer();
  private terminalSettings: TerminalSettings = DEFAULT_TERMINAL_SETTINGS;
  private devices: DeviceSnapshot;
  /** ドライブごとの、ディスクのもと（CP/M モードだけ）。 */
  private readonly diskOrigins: DiskOrigin[] = [];
  /** ドライブごとの、入れたとき・保存したときの版の番号（これと今の番号が違えば、保存していない変更がある）。 */
  private readonly diskSavedVersions: number[] = [];
  private disks: readonly DiskDriveSnapshot[] = NO_DISKS;
  /**
   * 「立て直しが要る」（docs/architecture.md S4b-4 (e)）: Import・初期化が予想しない例外で失敗し、木を替えた・替えたか
   * 分からないのに、core の門が開のまま。立っている間は、門が「Reset が要る」のときと同じに扱う。Reset で下ろす。
   */
  private rebuildRequired = false;
  /** 今の FS のもと（lrexos モード）。 */
  private filesOrigin: LrexosFsOrigin = INITIAL_FS_ORIGIN;
  /** 変更の基準の `revision`（初期 FS の読み込み・Import・初期化・Export のとき）。読めなかったなら undefined。 */
  private baseRevision: number | undefined;
  /**
   * 基準の番号（基準を実際に新しくした時と、変更の状態を「分からない」に固定した時に 1 進める。Export の `deliver`
   * の間の追い越しを見る。4B7-M03）。
   */
  private baseSerial = 0;
  /** 変更の状態を「分からない」に固定している（基準を新しくするまで）。 */
  private changesPinned = false;
  private files: FilesSnapshot | undefined;
  /** 続けて失敗している観察の種類（コンソールに出し済み）。 */
  private readonly failingObservations = new Set<ObservationKind>();
  private snapshot: WorkbenchSnapshot;

  /**
   * 標準モードでは、空のボードを作る。CP/M モード（`options.cpm`）では、OS を置き、A: に初期ディスクを
   * 入れて（B: は空のディスク）、コールドブートの入口から始める。速度は 4 MHz。
   *
   * lrexos モード（`options.lrexos`）では、初期 FS を読み込んだ HostFS のサービスを作り、それをつないだボード
   * （履歴の容量は `LREXOS_HISTORY_CAPACITY`）に OS を置いて、コールドブートの入口から始める（止まったまま。Run で
   * 起動する）。速度は 4 MHz（docs/architecture.md S4b-4 (a)）。
   *
   * @throws `cpm` と `lrexos` を両方渡した場合。空でない `cpmFiles` を、標準・lrexos モードで渡した場合。`cpmFiles` の
   *   ファイルが、初期ディスクに入らない場合（名前が使えない・いっぱい）。
   */
  constructor(options: WorkbenchOptions) {
    this.assembler = options.assembler;
    this.cpm = options.cpm;
    this.lrexos = options.lrexos;
    if (this.cpm !== undefined && this.lrexos !== undefined) {
      throw new Error('Workbench: cpm and lrexos cannot be used together');
    }
    if (this.lrexos === undefined) {
      this.hostFs = undefined;
      this.board = new Board(this.cpm === undefined ? {} : { mode: 'cpm' });
    } else {
      // 作る順は S4a-8 (f) のとおり（サービス → ボード → OS を置く）。
      this.hostFs = this.lrexos.createHostFs();
      this.board = new Board({ mode: 'lrexos', hostFs: this.hostFs, historyCapacity: LREXOS_HISTORY_CAPACITY });
    }
    this.speedId =
      this.lrexos !== undefined ? LREXOS_SPEED_ID : this.cpm === undefined ? DEFAULT_SPEED_ID : CPM_SPEED_ID;
    this.scheduler = new RunScheduler(
      options.clock,
      this.executeFrame,
      this.handleFrame,
      speedSettingOf(this.speedId),
      // 知らせを渡すのは、lrexos モードだけ（標準・CP/M モードは、今のまま。S4b-4 (d)）。
      this.lrexos === undefined
        ? undefined
        : { onRunningChange: this.handleRunningChange, onError: this.handleRunError },
    );
    const startFiles = options.cpmFiles ?? [];
    if (this.cpm === undefined) {
      if (startFiles.length > 0) {
        throw new Error('Workbench: cpmFiles needs the CP/M kit (cpm)');
      }
      if (this.lrexos !== undefined) {
        this.board.loadProgram(this.lrexos.os);
        // 初期 FS を読み込んだときの数を、変更の基準にする（S4b-4 (f)）。
        this.renewBase(this.readRevision());
      }
    } else {
      const { disk } = this.cpmOf('constructor');
      const { image, added } = addStartFiles(this.cpm.createInitialDisk(), startFiles);
      // B: は、デバイスの始めのまま（空のディスク。全部 0xE5）。
      disk.setMedium(DRIVE_A, image);
      this.board.loadProgram(this.cpm.os);
      for (const [drive, origin] of INITIAL_ORIGINS.entries()) {
        // 足したファイルは、ディスクのもとに書く（入れた後の版を覚えるので、保存していない変更にはならない）。
        this.diskOrigins[drive] =
          drive === DRIVE_A && added.length > 0 ? Object.freeze({ kind: 'initial', added }) : origin;
        this.diskSavedVersions[drive] = disk.mediumVersion(drive);
      }
      if (added.some((name) => name.endsWith(`.${COM_EXTENSION}`))) {
        this.breakpoints = new Set([CPM_TPA_START]);
      }
    }
    this.devices = readDevices(this.board);
    this.disks = this.readDisks(this.disks);
    this.history = this.readHistory(undefined);
    this.files = this.readFiles(undefined);
    this.snapshot = this.createSnapshot();
  }

  // -------------------------------------------------------------------------
  // React とのつなぎ（useSyncExternalStore）
  // -------------------------------------------------------------------------

  /** スナップショットが新しくなるたびに `listener` を呼ぶ。戻り値は解除の関数。 */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** 今のスナップショット。作り直すまでは、何度呼んでも同じオブジェクトを返す。 */
  readonly getSnapshot = (): WorkbenchSnapshot => this.snapshot;

  /**
   * lrexos モードの、取り込んだ LrexOS の版（部品の `version`。画面の案内に出す。docs/architecture.md S4b-6 (a)）。
   * ほかのモードでは undefined。
   */
  get lrexosVersion(): string | undefined {
    return this.lrexos?.version;
  }

  // -------------------------------------------------------------------------
  // プログラム
  // -------------------------------------------------------------------------

  /**
   * エディタのソースを書き換える（キー入力のたびと、URL の `#code=` のソースを入れるときに呼ばれる）。
   * ボードは変わらない。アセンブルし直すまで、未反映の変更（`dirty`）として扱う。
   * Intel HEX を出していたら、エディタを出す（外から入れたソースが見えるように。同じ文でも）。
   */
  setSource(source: string): void {
    this.assertStandardMode('setSource');
    if (source === this.source && this.sourceView === 'editor') {
      return;
    }
    this.source = source;
    this.sourceView = 'editor';
    this.publish();
  }

  /** エディタのソースをアセンブルして、ボードに載せる。`loadSource(今のソース)` と同じ。 */
  assemble(): Promise<LoadOutcome> {
    return this.loadSource(this.source);
  }

  /**
   * `source` をエディタに入れ、アセンブルして、ボードに載せる。
   *
   * 成功したら、連続実行を止め、メモリを置き換え、CPU とデバイスを Reset し、
   * 命令数などの累計を 0 に戻す。履歴も消える。ブレークポイントはすべて外す（アドレスの意味が
   * 変わるため）。Watchpoint は残す（要件の「再アセンブルでは保持」。プリセットは `loadPreset`）。
   * ターミナルの画面も消す（前のプログラムの出力を残さない）。
   * 履歴の過去の位置を表示中なら、最新へ戻してから載せる（`reset` と同じ理由）。
   * エラーがあれば、ボードも実行状態も変えず、エラーを `assembleErrors` に残す。
   * どちらの場合も、エディタのソースは `source` になり、ソースのパネルはエディタを出す（Intel HEX を
   * 出していても。HEX は、載せられたときだけ外れる）。
   */
  loadSource(source: string): Promise<LoadOutcome> {
    return this.load(source, false);
  }

  /**
   * プリセット（サンプル。BASIC を含む）を開く。`loadSource` と同じに載せ、載せられたら
   * Watchpoint をすべて消す（要件の「プリセット切替時にすべて解除」）。失敗・`'superseded'` では
   * 消さない。
   */
  loadPreset(source: string): Promise<LoadOutcome> {
    return this.load(source, true);
  }

  /**
   * エディタの今のソースをアセンブルして、区切りを返す（「CP/M へ送る…」。docs/architecture.md S3c-3 (b)）。
   * **ボードには載せない**: ボード・履歴・ブレークポイント・載っているプログラム・連続実行は、そのまま。
   *
   * エラーがあれば `assembleErrors` に残し、エディタを出す（`loadSource` の失敗と同じ）。通ったら、
   * `assembleErrors` を空にする（エラーは、エディタのソースのもの。今のソースには無い）。
   * アセンブルが終わったときに、エディタのソースが、始めたときと違うか、ボードに別のものを載せ始めて
   * いたら（`loadSource`・`loadPreset`・`loadHex`）、何も変えずに `'superseded'`。途中でソースを変えて、
   * 同じ文に戻したときは、捨てない（結果は、今のソースのもの）。
   *
   * @throws CP/M モードの場合。
   */
  async assembleCom(): Promise<ComAssembleOutcome> {
    this.assertStandardMode('assembleCom');
    const { source } = this;
    const generation = this.loadGeneration;
    const result = await this.assembler.assemble(source);
    if (generation !== this.loadGeneration || source !== this.source) {
      return { status: 'superseded' };
    }
    if (!result.ok) {
      const errors = clampErrorLines(result.errors, source);
      this.assembleErrors = Object.freeze(errors.slice());
      this.sourceView = 'editor';
      this.publish();
      return { status: 'failed', errors: this.assembleErrors };
    }
    if (this.assembleErrors.length > 0) {
      this.assembleErrors = NO_ERRORS;
      this.publish();
    }
    return { status: 'assembled', segments: result.program.segments };
  }

  private async load(source: string, preset: boolean): Promise<LoadOutcome> {
    this.assertStandardMode(preset ? 'loadPreset' : 'loadSource');
    const generation = ++this.loadGeneration;
    if (source !== this.source || this.sourceView !== 'editor') {
      // アセンブルを待たずに、エディタの表示を先に切り替える。
      this.source = source;
      this.sourceView = 'editor';
      this.publish();
    }

    const result = await this.assembler.assemble(source);
    if (generation !== this.loadGeneration) {
      return { status: 'superseded' };
    }
    if (!result.ok) {
      return this.failLoad(clampErrorLines(result.errors, source));
    }

    const assembled = result.program;
    const { history } = this.board;
    const position = history.position;
    try {
      // フレームの合間に呼ばれるので、連続実行中でもそのまま置き換えられる。
      history.seek(history.length);
      this.board.loadProgram({ segments: assembled.segments, entry: assembled.entry });
    } catch (error) {
      // アダプタが検査済みなので、通常はここに来ない。来た場合も、ボードは変わっていない
      // （履歴の位置も、元へ戻す）。
      if (position <= history.length) {
        history.seek(position);
      }
      const message = error instanceof Error ? error.message : String(error);
      return this.failLoad([{ line: undefined, message }]);
    }
    this.scheduler.stop();

    const program: AssembledLoadedProgram = Object.freeze({ kind: 'assembly', source, assembled });
    this.afterLoad(program);
    if (preset) {
      this.setWatchpoints(NO_WATCHPOINTS);
    }
    this.sourceView = 'editor';
    this.publish();
    return { status: 'loaded', program };
  }

  /**
   * Intel HEX の文字を読み、ボードに載せる（docs/architecture.md S2c1-4 (b)）。
   *
   * 載せたときの始末は `loadSource` と同じ（連続実行を止め、履歴の過去の位置なら最新へ戻してから置き、
   * ブレークポイントを外し、ターミナルの画面・実行の記録・アセンブルのエラーを消す）。Watchpoint は残す
   * （再アセンブルと同じ。S2c1-10 の 3）。エディタのソースは変えず、ソースのパネルに HEX を出す。
   * アセンブルを待っているあいだに呼ばれたら、そのアセンブルの結果は捨てる（後から来たほうを使う）。
   *
   * 読めなければ、何も変えずに誤りを返す（アセンブルを待っているなら、そのまま待つ）。
   */
  loadHex(fileName: string, text: string): HexLoadOutcome {
    this.assertStandardMode('loadHex');
    const result = parseIntelHex(text);
    if (!result.ok) {
      return { status: 'failed', error: result.error };
    }
    // 読めたものを載せる前に、待っているアセンブルの結果を捨てる。
    this.loadGeneration++;
    const { history } = this.board;
    history.seek(history.length);
    // 読み込みが検査した形なので、例外は出ない（範囲の外・重なりは、読み込みが誤りにする）。
    this.board.loadProgram(result.program);
    this.scheduler.stop();

    const program: HexLoadedProgram = Object.freeze({ kind: 'hex', fileName, text, hex: result.program });
    this.afterLoad(program);
    this.sourceView = 'hex';
    this.publish();
    return { status: 'loaded', program };
  }

  /** プログラムを載せた後の始末（知らせるのは呼んだ側）。 */
  private afterLoad(program: LoadedProgram): void {
    this.program = program;
    this.assembleErrors = NO_ERRORS;
    this.breakpoints = new Set<number>();
    this.terminal.clear();
    this.clearExecutionRecord();
  }

  /** ソースのパネルにエディタを出す（Intel HEX は、ボードに載ったまま）。すでにエディタなら何もしない。 */
  showEditor(): void {
    if (this.sourceView === 'editor') {
      return;
    }
    this.sourceView = 'editor';
    this.publish();
  }

  /** 載っている Intel HEX を、ソースのパネルに出す。HEX が載っていない・すでに出しているなら何もしない。 */
  showHex(): void {
    if (this.program?.kind !== 'hex' || this.sourceView === 'hex') {
      return;
    }
    this.sourceView = 'hex';
    this.publish();
  }

  private failLoad(errors: readonly AssembleError[]): LoadOutcome {
    this.assembleErrors = Object.freeze(errors.slice());
    // 誤りは、エディタのソースのもの。待つあいだに HEX を出されていても、エディタを出す（S2c1-12 の M-3）。
    this.sourceView = 'editor';
    this.publish();
    return { status: 'failed', errors: this.assembleErrors };
  }

  // -------------------------------------------------------------------------
  // 実行
  // -------------------------------------------------------------------------

  /**
   * 1 命令だけ進める。連続実行中は何もしない。
   * 履歴の過去の位置では、記録を 1 つ先へ進める（実行し直さない）。
   * lrexos モードで、門が「Reset が要る」の間は何もしない。実行・再生の失敗は、失敗の扱い（S4b-4 (d)）。
   */
  step(): void {
    if (this.scheduler.running) {
      return;
    }
    if (this.gateNow() === 'reset-required') {
      return;
    }
    if (this.isHaltedForGood()) {
      // 割り込みでも起きない停止は、Reset するまで動かない（runBatch の 'halted' と同じ扱い）。
      this.stop = this.haltedNotice();
      this.publish();
      return;
    }

    // 割り込みを待っている停止なら、停止中の 1 サイクル（4 T）を進める。割り込みが来ていれば、受け付ける。
    const result = this.attempt(() => this.board.step());
    if (result === FAILED) {
      return;
    }
    this.lastStep = result;
    if (result.status === 'unimplemented') {
      this.stop = { cause: 'unimplemented', address: result.pc, bytes: result.bytes };
      // 何も変わっていないので、演出するものが無い。
      this.effect = undefined;
    } else {
      this.stop = this.isHaltedForGood() ? this.haltedNotice() : undefined;
      this.effect = ++this.effectSerial;
    }
    this.publish();
  }

  /**
   * 履歴の位置を 1 つ戻す（直前の 1 命令を取り消した状態を表示する）。
   * 連続実行中と、戻れる記録が無いとき（いちばん古い位置、記録を切っているとき）は何もしない。
   */
  stepBack(): void {
    if (this.scheduler.running) {
      return;
    }
    const moved = this.attempt(() => this.board.history.stepBack());
    if (moved === FAILED || !moved) {
      return;
    }
    this.afterMove();
  }

  /**
   * 履歴の任意の位置へ移る（スライダー）。連続実行中と、今の位置を指した場合は何もしない。
   *
   * @throws `position` が 0〜（持っている記録の数）の整数でない場合。
   */
  seekHistory(position: number): void {
    const { history } = this.board;
    if (this.scheduler.running) {
      return;
    }
    if (position === history.position) {
      return;
    }
    // 範囲の外は、`history.seek` が投げる（門が開のままなので、失敗の扱いにしない）。
    if (this.attempt(() => history.seek(position)) === FAILED) {
      return;
    }
    this.afterMove();
  }

  /** 履歴の最新の位置へ移る。連続実行中と、すでに最新にいるときは何もしない。 */
  goToLatest(): void {
    const { history } = this.board;
    if (this.scheduler.running || history.isAtLatest) {
      return;
    }
    if (this.attempt(() => history.seek(history.length)) === FAILED) {
      return;
    }
    this.afterMove();
  }

  /**
   * 履歴の中から、今の位置から `direction` の向きに `query` に当たるステップを探し、当たれば
   * その位置へ移る（スライダーで移ったときと同じ始末をする）。今の位置そのものは見ない。
   *
   * @returns `'moved'`（移った）、`'notFound'`（位置は動かさない）、`'unavailable'`（実行中・
   *          記録を切っている・履歴が空。何もしない。lrexos モードで、移る途中の再生が失敗したときも。
   *          そのときは、失敗の扱い）。
   * @throws `query` か `direction` が不正な場合（RangeError。探せないときも検査する）。
   */
  searchHistory(query: HistoryQuery, direction: SearchDirection): HistorySearchResult {
    const { history } = this.board;
    // 条件と向きは、いつも検査する（History.find が投げる）。記録を切っている・空なら undefined。
    const position = history.find(query, direction);
    if (this.scheduler.running || !history.recording || history.length === 0) {
      return 'unavailable';
    }
    if (position === undefined) {
      return 'notFound';
    }
    if (this.attempt(() => history.seek(position)) === FAILED) {
      return 'unavailable';
    }
    this.afterMove();
    return 'moved';
  }

  /**
   * 履歴を記録するかどうかを切り替える。変えられるのは、止まっているあいだだけ
   * （連続実行中は何もしない）。
   *
   * 切ると、持っている履歴を消す（その後は戻れない）。過去の位置を表示中なら、最新へ戻してから
   * 消す（過去は見ているだけで、ボードの今の状態は最新の位置のもの、という扱いにそろえる）。
   *
   * lrexos モードで、門が「Reset が要る」の間は何もしない。最新へ戻す再生が失敗したら、切り替えずに、
   * 失敗の扱い（docs/architecture.md S4b-4 (c)）。
   */
  setHistoryRecording(recording: boolean): void {
    const { history } = this.board;
    if (this.scheduler.running || recording === history.recording) {
      return;
    }
    if (this.gateNow() === 'reset-required') {
      return;
    }
    if (!history.isAtLatest) {
      if (this.attempt(() => history.seek(history.length)) === FAILED) {
        return;
      }
      this.afterMove(false);
    }
    history.setRecording(recording);
    this.publish();
  }

  /**
   * 連続実行を始める。すでに実行中なら何もしない。lrexos モードで、門が「Reset が要る」の間も何もしない。
   */
  run(): void {
    if (this.scheduler.running) {
      return;
    }
    if (this.gateNow() === 'reset-required') {
      return;
    }
    if (this.isHaltedForGood()) {
      this.stop = this.haltedNotice();
      this.publish();
      return;
    }
    // 割り込みを待っている停止からも始められる（届くまで、何も進めずに待ち続ける）。
    this.stop = undefined;
    this.effect = undefined;
    this.meter.reset();
    this.scheduler.start();
    this.publish();
  }

  /** 連続実行を止める。止まっているなら何もしない。 */
  pause(): void {
    if (!this.scheduler.running) {
      return;
    }
    this.scheduler.stop();
    this.stop = { cause: 'paused', address: this.board.cpu.pc, bytes: undefined };
    this.publish();
  }

  /**
   * ボードの Reset ボタン。連続実行を止め、CPU・UART・LED・7 セグを初期化する。
   * メモリ、DIP スイッチ、ブレークポイント、速度の選択は変えない。
   * ターミナルの画面も残す（ボードの外にある端末なので、ボードの Reset では消えない）。
   *
   * 履歴は消える（Reset をまたいでは戻れない）。過去の位置を表示中なら、最新へ戻してから
   * Reset する: 過去は見ているだけなので、残るメモリと DIP スイッチは、最新の位置のものにする。
   *
   * CP/M モードでは、OS のイメージを置き直して、コールドブートする（メモリは消える。ディスクの中身と
   * ターミナルの画面、DIP スイッチは残る。docs/architecture.md S3b-8 (a)）。
   *
   * lrexos モードでも、OS のイメージを置き直して、コールドブートする（HostFS のハンドル・転送の状態は初期化され、
   * ファイルは残る。BOOT-05）。最新へ戻す再生が失敗しても、続けて置き直す（立て直す）。置き直しも失敗したら、
   * 失敗の扱い（門は「Reset が要る」のまま。もう一度 Reset を押せる。docs/architecture.md S4b-4 (b)）。
   */
  reset(): void {
    this.scheduler.stop();
    if (this.lrexos !== undefined) {
      this.resetLrexos(this.lrexos);
      return;
    }
    const { history } = this.board;
    history.seek(history.length);
    if (this.cpm === undefined) {
      this.board.reset();
    } else {
      this.board.loadProgram(this.cpm.os);
    }
    this.clearExecutionRecord();
    this.publish();
  }

  /**
   * 速度を選ぶ。実行中でも変えられる。
   *
   * @throws `id` が `SPEED_OPTIONS` に無い場合。
   */
  setSpeed(id: string): void {
    const setting = speedSettingOf(id);
    if (id === this.speedId) {
      return;
    }
    this.speedId = id;
    this.scheduler.setSpeed(setting);
    this.meter.reset();
    this.publish();
  }

  // -------------------------------------------------------------------------
  // ブレークポイント
  // -------------------------------------------------------------------------

  /**
   * アドレス `address` のブレークポイントを、無ければ置き、あれば外す。
   *
   * @throws `address` が 0x0000–0xFFFF の整数でない場合。
   */
  toggleBreakpoint(address: number): void {
    if (!Number.isInteger(address) || address < 0x0000 || address > 0xFFFF) {
      throw new RangeError(`Breakpoint address must be an integer in 0x0000-0xFFFF: ${address}`);
    }
    // 実行中の runBatch が持っている集合を書き換えないよう、新しい集合に作り直す。
    const next = new Set(this.breakpoints);
    if (!next.delete(address)) {
      next.add(address);
    }
    this.breakpoints = next;
    this.publish();
  }

  /**
   * ソースの `line` 行目（1 始まり）のブレークポイントを、無ければ置き、あれば外す。
   *
   * 置けるのは命令を出力した行だけ。未反映の変更があるあいだ（`dirty`）は、ソースの行と
   * メモリの内容が対応しないので、何もしない。
   *
   * @returns ブレークポイントを置いた、または外したなら true。何もしなかったなら false。
   */
  toggleBreakpointAtLine(line: number): boolean {
    // 行と番地の対応は、アセンブルしたものだけが持つ（Intel HEX には無い）。
    const sourceMap = this.program?.kind === 'assembly' ? this.program.assembled.sourceMap : undefined;
    if (sourceMap === undefined || this.isDirty()) {
      return false;
    }
    // マクロの本体の行は複数のアドレスに対応する。その行の印を消すには、全部を外す。
    const existing = breakpointsOnLine(sourceMap, this.breakpoints, line);
    if (existing.length > 0) {
      const next = new Set(this.breakpoints);
      for (const address of existing) {
        next.delete(address);
      }
      this.breakpoints = next;
      this.publish();
      return true;
    }
    const address = breakpointAddressOfLine(sourceMap, line);
    if (address === undefined) {
      return false;
    }
    this.toggleBreakpoint(address);
    return true;
  }

  /** ブレークポイントをすべて外す。 */
  clearBreakpoints(): void {
    if (this.breakpoints.size === 0) {
      return;
    }
    this.breakpoints = new Set<number>();
    this.publish();
  }

  // -------------------------------------------------------------------------
  // Watchpoint
  // -------------------------------------------------------------------------

  /**
   * Watchpoint を一覧の最後に足す（有効にして）。実行中も足せる（次のフレームから効く）。
   *
   * @returns `'added'`。一覧が `MAX_WATCHPOINTS` 件（有効と無効の合計）なら `'full'`、同じ条件が
   *          あれば `'duplicate'` で、どちらも何も変えない。
   * @throws 条件が不正な場合（番地・ポートが範囲外など。RangeError。一覧は変わらない）。
   */
  addWatchpoint(target: WatchTarget): AddWatchpointResult {
    // 写しを作ってから、照合に渡せるかを確かめる（渡したオブジェクトを後で書き換えられても困らない）。
    const copy = copyWatchTarget(target);
    new WatchSet([copy]);
    if (this.watchpoints.some((watchpoint) => sameWatchTarget(watchpoint.target, copy))) {
      return 'duplicate';
    }
    if (this.watchpoints.length >= MAX_WATCHPOINTS) {
      return 'full';
    }
    const added: Watchpoint = Object.freeze({ id: this.nextWatchpointId++, target: copy, enabled: true });
    this.setWatchpoints([...this.watchpoints, added]);
    this.publish();
    return 'added';
  }

  /** Watchpoint を消す。実行中もできる。無い `id` なら何もしない。 */
  removeWatchpoint(id: number): void {
    const next = this.watchpoints.filter((watchpoint) => watchpoint.id !== id);
    if (next.length === this.watchpoints.length) {
      return;
    }
    this.setWatchpoints(next);
    this.publish();
  }

  /** Watchpoint の有効と無効を切り替える。実行中もできる。無い `id`・同じ値なら何もしない。 */
  setWatchpointEnabled(id: number, enabled: boolean): void {
    const index = this.watchpoints.findIndex((watchpoint) => watchpoint.id === id);
    const current = this.watchpoints[index];
    if (current === undefined || current.enabled === enabled) {
      return;
    }
    const next = this.watchpoints.slice();
    next[index] = Object.freeze({ ...current, enabled });
    this.setWatchpoints(next);
    this.publish();
  }

  // -------------------------------------------------------------------------
  // デバイス
  // -------------------------------------------------------------------------

  /**
   * DIP スイッチ `bit`（0〜7）を切り替える。連続実行中でも切り替えられる。
   * 履歴の過去の位置を表示中は、何もしない（過去は見るだけ。入力は最新へ戻ってから）。
   * lrexos モードで、門が「Reset が要る」の間も、何もしない（`bit` は検査する）。
   *
   * @throws `bit` が 0〜7 の整数でない場合（値は変わらない）。過去の位置では検査しない。
   */
  toggleDipSwitch(bit: number): void {
    if (!this.board.history.isAtLatest) {
      return;
    }
    if (this.gateNow() !== 'open') {
      // 今ある確かめ（過去の位置）の後ろで断る。引数の検査は飛ばさない（読むだけの `isOn` が検査する）。
      this.board.dip.isOn(bit);
      return;
    }
    this.board.dip.toggle(bit);
    this.publish();
  }

  /**
   * キー `bit`（0〜7）を押す・離す（ポート 0x20。Stage 3a）。連続実行中でも受ける。
   *
   * 履歴の過去の位置を表示中は、ボードを変えない（過去は見るだけ。DIP スイッチと同じ）。押すのは
   * 受けない。離すのは覚えておき、最新の位置に着いたときに離す（最新の位置では押されたままなので、
   * 覚えておかないと、戻ったときに押しっぱなしになる）。
   *
   * lrexos モードでは、いつも何もしない（キー入力のデバイスは、つながっていない。保留も作らない。引数も見ない。
   * docs/architecture.md S4b-4 (c)）。
   *
   * @throws `bit` が 0〜7 の整数でない場合（値は変わらない）。過去の位置と、lrexos モードでは検査しない。
   */
  setKey(bit: number, pressed: boolean): void {
    if (this.lrexos !== undefined) {
      return;
    }
    if (!this.board.history.isAtLatest) {
      if (!pressed && Number.isInteger(bit) && bit >= 0 && bit < KEY_COUNT) {
        this.pendingKeyRelease |= 1 << bit;
      }
      return;
    }
    const before = this.board.keys.value;
    this.board.keys.setKey(bit, pressed);
    if (this.board.keys.value !== before) {
      this.publish();
    }
  }

  /**
   * すべてのキーを離す（パネルがフォーカスを失ったとき・閉じたとき）。過去の位置では、覚えておき、
   * 最新の位置に着いたときに離す。lrexos モードでは、いつも何もしない。
   */
  releaseAllKeys(): void {
    if (this.lrexos !== undefined) {
      return;
    }
    if (!this.board.history.isAtLatest) {
      this.pendingKeyRelease = 0xFF;
      return;
    }
    if (this.board.keys.value === 0x00) {
      return;
    }
    this.board.keys.setValue(0x00);
    this.publish();
  }

  /**
   * ターミナルで打った（貼り付けた）文字列を、UART へ送る。
   *
   * 改行は Enter キーの設定に従って送り、ASCII でない文字は送らない。受信バッファに入りきらない
   * 分は捨てられる（UART が数える）。ローカルエコーが ON なら、受信バッファに入った文字を
   * 画面にも書く（捨てられた文字は書かない）。
   *
   * 履歴の過去の位置を表示中は、何も送らず、`refused` で知らせる。lrexos モードで、門が「Reset が要る」の間も同じ。
   */
  typeText(text: string): TerminalInputResult {
    if (this.inputBlock() !== undefined) {
      return { sent: 0, dropped: 0, skipped: 0, refused: true };
    }
    const { enterKey, newline, localEcho } = this.terminalSettings;
    const encoded = encodeInput(text, enterKey);
    const { bytes, skipped } = encoded;
    if (bytes.length === 0) {
      return { sent: 0, dropped: 0, skipped, refused: false };
    }
    const sent = this.board.uart.receive(bytes);
    if (localEcho) {
      this.terminal.write(echoOfAccepted(encoded, sent), newline);
    }
    this.publish();
    return { sent, dropped: bytes.length - sent, skipped, refused: false };
  }

  /**
   * ターミナルの Ctrl+C: UART へ Break を送る。ローカルエコーが ON なら、画面に `^C` を書く。
   * 履歴の過去の位置を表示中は、何もしない。lrexos モードで、門が「Reset が要る」の間も同じ。
   *
   * @returns 送ったなら true。
   */
  sendBreak(): boolean {
    if (this.inputBlock() !== undefined) {
      return false;
    }
    this.board.uart.sendBreak();
    if (this.terminalSettings.localEcho) {
      this.terminal.write(BREAK_ECHO, this.terminalSettings.newline);
    }
    this.publish();
    return true;
  }

  /**
   * ターミナルの Ctrl+D（lrexos モードだけ。docs/architecture.md S4b-4 (h)）: UART へ `0x04` を送る。受けたときだけ、
   * ローカルエコーが ON なら、画面に `^D` を書く。受信バッファがいっぱいで受けなければ `dropped: 1`。
   * 入力を受けないとき（過去の位置・「Reset が要る」）は、何も送らず、`refused` で知らせる。
   *
   * @throws lrexos モードでない場合。
   */
  sendEndOfFile(): TerminalInputResult {
    this.lrexosOf('sendEndOfFile');
    if (this.inputBlock() !== undefined) {
      return REFUSED_INPUT;
    }
    const sent = this.board.uart.receive(END_OF_FILE);
    if (sent === 1 && this.terminalSettings.localEcho) {
      this.terminal.write(END_OF_FILE_ECHO, this.terminalSettings.newline);
    }
    this.publish();
    return { sent, dropped: 1 - sent, skipped: 0, refused: false };
  }

  /**
   * ターミナルの設定を変える（渡した項目だけ）。すでに画面に出ている文字は変わらない。
   *
   * @throws `enterKey` か `newline` が、選べる値でない場合（設定は変わらない）。
   */
  setTerminalSettings(patch: Partial<TerminalSettings>): void {
    const next: TerminalSettings = { ...this.terminalSettings, ...patch };
    if (!ENTER_KEY_MODES.includes(next.enterKey)) {
      throw new RangeError(`Unknown Enter key mode: ${String(next.enterKey)}`);
    }
    if (!NEWLINE_MODES.includes(next.newline)) {
      throw new RangeError(`Unknown newline mode: ${String(next.newline)}`);
    }
    const current = this.terminalSettings;
    if (
      next.enterKey === current.enterKey &&
      next.newline === current.newline &&
      next.localEcho === current.localEcho
    ) {
      return;
    }
    this.terminalSettings = Object.freeze({
      enterKey: next.enterKey,
      newline: next.newline,
      localEcho: next.localEcho,
    });
    this.publish();
  }

  // -------------------------------------------------------------------------
  // ディスク（CP/M モードだけ。docs/architecture.md S3b-8 (a)）
  // -------------------------------------------------------------------------

  /**
   * ドライブ `drive`（0 = A:、1 = B:）のディスクの中身の写し（256,256 バイト）。いつも今の中身
   * （ディスクの中身は巻き戻らない。履歴の過去の位置でも同じ）。パネルは、版の番号が変わったときに読む。
   *
   * @throws 標準モードの場合、`drive` が 0・1 でない場合。
   */
  readDisk(drive: number): Uint8Array {
    return this.cpmOf('readDisk').disk.readMedium(drive);
  }

  /**
   * ドライブ `drive` のディスクにある、ファイル `name`（`README.TXT`）の中身（docs/architecture.md S3c-5）。
   * ディスクにあるまま（128 バイトの倍数。最後のレコードの詰め物も、取り除かない。このアプリが入れた
   * ファイルの詰め物は 0x1A。プログラムが BDOS で書いたレコードは、書いたとおり）。新しいバイト列を返す。
   *
   * `name` は、ファイルの一覧（`listFiles`）に出ている名前そのまま。大文字と小文字を区別する（プログラムが
   * 作った小文字の名前のファイルも、その名前で読める。`a.TXT` で `A.TXT` を読むことは無い）。
   *
   * 何も変えない（ディスクも、保存していない変更の印も）。履歴の過去の位置でも、連続実行中でも読める
   * （ディスクの中身は巻き戻らないので、いつも今の中身）。
   *
   * @returns 一覧に、その名前のファイルが無い場合は undefined。
   * @throws 標準モードの場合、`drive` が 0・1 でない場合。
   */
  readDiskFile(drive: number, name: string): Uint8Array | undefined {
    return readListedFile(this.cpmOf('readDiskFile').disk.readMedium(drive), name);
  }

  /**
   * ドライブ `drive` のディスクを、イメージ `bytes`（ファイルの名前は `name`）に入れ替える。連続実行中でも
   * 受ける（OS は、次にディスクを使うときに、入れ替わったことに気づく）。
   *
   * 履歴の過去の位置を表示中は、何もしない（`in-past`）。大きさが違えば、何も変えずに `size`。
   *
   * @throws 標準モードの場合、`drive` が 0・1 でない場合。
   */
  loadDiskImage(drive: number, name: string, bytes: Uint8Array): LoadDiskImageResult {
    const { disk } = this.cpmOf('loadDiskImage');
    if (!this.board.history.isAtLatest) {
      return { ok: false, error: 'in-past' };
    }
    const problem = checkDiskImage(bytes);
    if (problem !== undefined) {
      return { ok: false, error: 'size', expected: problem.expected, actual: problem.actual };
    }
    this.insertDisk(disk, drive, bytes, { kind: 'image', name });
    return { ok: true };
  }

  /**
   * ドライブ `drive` のディスクを、初期ディスク（`initial`）か、空のディスク（`blank`）に入れ替える。
   *
   * @returns 入れ替えたか。履歴の過去の位置を表示中は、何もせずに false。
   * @throws 標準モードの場合、`drive` が 0・1 でない場合。
   */
  resetDisk(drive: number, kind: DiskResetKind): boolean {
    const { disk, kit } = this.cpmOf('resetDisk');
    if (!this.board.history.isAtLatest) {
      return false;
    }
    this.insertDisk(disk, drive, kind === 'initial' ? kit.createInitialDisk() : createBlankDisk(), { kind });
    return true;
  }

  /**
   * ドライブ `drive` のディスクに、ファイルを入れる（名前は、8 文字 + 3 文字の大文字にする）。同じ名前の
   * ファイルがあれば、置き換える。入らない（名前が使えない・いっぱい）ときは、何も変えない。
   * ディスクのもとは変わらず、保存していない変更になる。
   *
   * 履歴の過去の位置を表示中は、何もしない（`in-past`）。
   *
   * @throws 標準モードの場合、`drive` が 0・1 でない場合。
   */
  addDiskFile(drive: number, name: string, data: Uint8Array): AddDiskFileResult {
    const { disk } = this.cpmOf('addDiskFile');
    if (!this.board.history.isAtLatest) {
      return { ok: false, error: 'in-past' };
    }
    const result = writeFile(disk.readMedium(drive), name, data);
    if (!result.ok) {
      return result;
    }
    disk.setMedium(drive, result.image);
    this.publish();
    return { ok: true, name: result.name, replaced: result.replaced };
  }

  /**
   * ドライブ `drive` のディスクの今の中身を、保存するイメージとして取り出す。取り出したら、保存していない
   * 変更は無いものとし、ディスクのもとを、保存したファイルにする。
   *
   * @param deliver 取り出した名前と中身を、渡す先（ブラウザのダウンロード）。例外を投げたら、何も変えずに、
   *   その例外をそのまま投げる（渡せなかったのに、保存していない変更が無いことにしない）。
   *   保存したことにするのは、取り出したときの中身だけ: 渡している間にこのドライブのディスクが変わったら、
   *   その分は、保存していない変更として残る。渡している間に、このドライブの「保存した版」が変わったら
   *   （ディスクの入れ替えか、変更のあるディスクの別の保存）、その後の状態（もと・保存した版）には触らず、
   *   知らせも出さない。保存した版が変わらない保存し直しは、この保存を妨げない。
   * @returns ファイルの名前と中身。履歴の過去の位置を表示中は、何もせずに undefined。
   * @throws 標準モードの場合、`drive` が 0・1 でない場合、`deliver` が例外を投げた場合。
   */
  saveDiskImage(drive: number, deliver?: (name: string, bytes: Uint8Array) => void): SavedDiskImage | undefined {
    const { disk } = this.cpmOf('saveDiskImage');
    // 中身と、その中身の版は、同じときに取る（`deliver` の後に版を読むと、渡していない変更まで、保存したことになる）。
    const version = disk.mediumVersion(drive);
    const savedBefore = this.diskSavedVersions[drive];
    const bytes = disk.readMedium(drive);
    const origin = this.diskOrigins[drive];
    if (origin === undefined || !this.board.history.isAtLatest) {
      return undefined;
    }
    const name = diskImageFileName(origin, drive);
    deliver?.(name, bytes);
    if (this.diskSavedVersions[drive] !== savedBefore) {
      // 渡している間に、このドライブの「保存した版」が変わった = 別のディスクに入れ替わった（入れると、
      // 新しい版を覚える）か、別の保存が済んだ。ここで渡したのは、それより前の中身なので、今の状態は、そのまま。
      return { name, bytes };
    }
    // 同じ名前で保存し直したときは、もとのオブジェクトをそのまま使う（写しの `disks` が、変わらない）。
    if (origin.kind !== 'image' || origin.name !== name) {
      this.diskOrigins[drive] = { kind: 'image', name };
    }
    this.diskSavedVersions[drive] = version;
    this.publish();
    return { name, bytes };
  }

  // -------------------------------------------------------------------------
  // ファイル（lrexos モードだけ。docs/architecture.md S4b-4 (e)〜(g)）
  // -------------------------------------------------------------------------

  /**
   * ディレクトリ `path` の中の一覧（最新の中身。どの状態でも読める）。サービスが例外を投げたら `'failed'`
   * （観察の例外。続く間は、コンソールに 1 回だけ出す）。
   *
   * @throws lrexos モードでない場合、`path` が文字列でない場合。
   */
  listFiles(path: string): ListFilesResult {
    const { hostFs } = this.lrexosOf('listFiles');
    assertPathText(path, 'listFiles');
    const read = this.observe('list', () => hostFs.list(path));
    return read === FAILED ? { ok: false, error: 'failed' } : read;
  }

  /**
   * ファイル `path` の中身（生のバイト）と、名前（パスの最後の名前）を、`deliver`（ブラウザのダウンロード）に渡す。
   * 連続実行中は断る。過去の位置と「Reset が要る」の間も読める（最新の中身。ファイルは巻き戻らない）。何も変えない。
   *
   * @throws lrexos モードでない場合、`path` が文字列でない場合、`deliver` が例外を投げた場合。
   */
  downloadFile(path: string, deliver: (name: string, bytes: Uint8Array) => void): DownloadFileResult {
    const { hostFs } = this.lrexosOf('downloadFile');
    assertPathText(path, 'downloadFile');
    if (this.scheduler.running) {
      return { status: 'refused', reason: 'cpu-running' };
    }
    const read = this.observe('download', () => hostFs.readFile(path));
    if (read === FAILED) {
      return { status: 'failed' };
    }
    if (!read.ok) {
      return { status: 'invalid', error: read.error };
    }
    const name = lastPathName(path);
    deliver(name, read.value);
    return { status: 'done', name };
  }

  /**
   * FS の全体（正規の形の FS イメージ）と、名前（Import したファイルの名前か、`lrexos-fs.json`）を、`deliver` に渡す
   * （Export。UI-06）。連続実行中は断る。
   *
   * 渡せたときだけ、Export したことにする（変更の基準を、渡す前の `revision` にする）。渡している間に変わった分は、
   * 変更として残る。渡している間に、Import・初期化・別の Export が基準を新しくしていたら、または失敗した操作が
   * 「分からない」に固定していたら、上書きしない（docs/architecture.md S4b-4 (f)）。`revision` が読めなければ、
   * 基準は前のまま。渡した後は、いつも写しを知らせる（読めなかった「分からない」も出す。4B7-M04）。
   *
   * @throws lrexos モードでない場合、`deliver` が例外を投げた場合（何も変えない）。
   */
  exportFs(deliver: (name: string, bytes: Uint8Array) => void): ExportFsResult {
    const { hostFs } = this.lrexosOf('exportFs');
    if (this.scheduler.running) {
      return { status: 'refused', reason: 'cpu-running' };
    }
    const revision = this.readRevision();
    const serial = this.baseSerial;
    const image = this.observe('export', () => hostFs.exportImage());
    if (image === FAILED) {
      return { status: 'failed' };
    }
    const name = fsImageFileName(this.filesOrigin);
    deliver(name, image);
    if (this.baseSerial === serial && revision !== undefined) {
      this.renewBase(revision);
    }
    this.publish();
    return { status: 'done', name };
  }

  /**
   * ファイル `path` に `data` を置く（アップロード。無ければ作り、あれば置き換える）。変えられないとき（過去の位置・
   * 「Reset が要る」・連続実行中・転送の途中など。core の判定）は、サービスを呼ばずに断る。変更の基準ともとは、
   * 成功でも失敗でも変えない（docs/architecture.md S4b-4 (e)）。
   *
   * @throws lrexos モードでない場合、`path` が文字列でない、`data` が `Uint8Array` でない場合。
   */
  uploadFile(path: string, data: Uint8Array): UploadFileResult {
    const { hostFs } = this.lrexosOf('uploadFile');
    assertPathText(path, 'uploadFile');
    if (!(data instanceof Uint8Array)) {
      throw new TypeError('Workbench.uploadFile: data must be a Uint8Array');
    }
    const refusal = this.changeRefusal('upload');
    if (refusal !== undefined) {
      return { status: 'refused', reason: refusal };
    }
    const before = this.readRevision();
    let replaced: boolean;
    let result: ReturnType<HostFs['writeFile']>;
    try {
      // 置き換えたか、新しく作ったかは、呼ぶ前の `stat` で分かる。
      const existing = hostFs.stat(path);
      replaced = existing.ok && existing.value.kind === 'file';
      result = hostFs.writeFile(path, data);
    } catch (error) {
      if (error instanceof HostFsChangeError) {
        return { status: 'refused', reason: error.reason };
      }
      logError(error);
      const { change } = this.changeEvidence(before);
      if (change === 'unknown') {
        this.pinChanges();
      }
      this.publish();
      return { status: 'failed', change };
    }
    if (!result.ok) {
      return { status: 'invalid', error: result.error };
    }
    this.publish();
    return { status: 'done', replaced };
  }

  /**
   * FS の全体を、FS イメージ `bytes`（ファイルの名前は `name`）に置き換え（Import。UI-05）、OS を起動し直す。
   * 結果は 5 つ（docs/architecture.md S4b-4 (e)）。ターミナルの画面は残す。
   *
   * @throws lrexos モードでない場合、`name` が文字列でない、`bytes` が `Uint8Array` でない場合。
   */
  importFs(name: string, bytes: Uint8Array): ImportFsResult {
    const { kit, hostFs } = this.lrexosOf('importFs');
    if (typeof name !== 'string') {
      throw new TypeError('Workbench.importFs: name must be a string');
    }
    if (!(bytes instanceof Uint8Array)) {
      throw new TypeError('Workbench.importFs: bytes must be a Uint8Array');
    }
    return this.replaceFs(kit, hostFs, bytes, Object.freeze({ kind: 'imported', name }));
  }

  /**
   * FS の全体を、初期 FS に戻し、OS を起動し直す（UI-05）。結果は、`importFs` の 5 つのうち `'invalid'` を除く 4 つ。
   *
   * @throws lrexos モードでない場合。
   */
  resetFs(): ResetFsResult {
    const { kit, hostFs } = this.lrexosOf('resetFs');
    const result = this.replaceFs(kit, hostFs, kit.createInitialImage(), INITIAL_FS_ORIGIN);
    if (result.status === 'invalid') {
      // 初期 FS は、組み立てるときに確かめてある。来たら、作りの誤り（誤りを値で返したので、木は変わっていない）。
      logError(new Error(`Workbench.resetFs: the initial FS was rejected (${result.error.kind})`));
      return { status: 'failed', change: 'unchanged' };
    }
    return result;
  }

  /** ターミナルの画面を消す。UART の受信バッファなど、ボードの側は変えない。 */
  clearTerminal(): void {
    this.terminal.clear();
    this.publish();
  }

  /**
   * 連続実行を止め、購読をすべて解除する。この後は使わない。lrexos モードでは、CPU の実行中の申告も下ろす
   * （スケジューラの `stop()` の知らせ）。
   */
  dispose(): void {
    if (this.lrexos === undefined) {
      this.scheduler.stop();
      this.listeners.clear();
      return;
    }
    // lrexos モードは、先に知らせ先を外してから止める。止めるのが投げても（予約の取り消しの失敗）、知らせ先は
    // 外れている（4B7-M02）。止める途中の写しの知らせから、知らせ先が Run し直すこともない（4B8-C01）。
    this.listeners.clear();
    this.scheduler.stop();
  }

  // -------------------------------------------------------------------------
  // 内部
  // -------------------------------------------------------------------------

  /**
   * 標準モードだけの操作（アセンブル・サンプルと Intel HEX の読み込み・エディタのソース）を、CP/M・lrexos モードで
   * 呼んでいないか。それらのモードの画面は、これらを呼ばない（呼んだら、作りの誤り）。
   */
  private assertStandardMode(operation: string): void {
    if (this.cpm !== undefined) {
      throw new Error(`Workbench.${operation} is not available in CP/M mode`);
    }
    if (this.lrexos !== undefined) {
      throw new Error(`Workbench.${operation} is not available in lrexos mode`);
    }
  }

  /** lrexos モードの部品と、HostFS のサービス。ファイルの操作と Ctrl+D は、lrexos モードだけ（ほかで呼んだら、作りの誤り）。 */
  private lrexosOf(operation: string): { readonly kit: LrexosKit; readonly hostFs: HostFs } {
    const { lrexos, hostFs } = this;
    if (lrexos === undefined || hostFs === undefined) {
      throw new Error(`Workbench.${operation} is only available in lrexos mode`);
    }
    return { kit: lrexos, hostFs };
  }

  /**
   * 門の状態（写しの `gate`）。core の門に、「立て直しが要る」（`rebuildRequired`）を重ねる。標準・CP/M モードは、
   * いつも `'open'`。
   */
  private gateNow(): GateState {
    return this.rebuildRequired ? 'reset-required' : this.board.gateState;
  }

  /** 入力を受けない理由（写しの `inputBlocked`）。入力は、最新の位置で、門が開のときだけ受ける。 */
  private inputBlock(): InputBlock | undefined {
    if (this.gateNow() === 'reset-required') {
      return 'reset-required';
    }
    return this.board.history.isAtLatest ? undefined : 'past';
  }

  /** ホスト側の変更を、今は断る理由（core の判定に、「立て直しが要る」を重ねる）。 */
  private changeRefusal(kind: HostFsHostChangeKind): HostFsChangeRefusal | undefined {
    return this.rebuildRequired ? 'reset-required' : this.board.hostFsChangeRefusal(kind);
  }

  /**
   * 失敗の扱い（1 か所。docs/architecture.md S4b-4 (d)）: ボードを進める・立て直す入口の `action` を呼ぶ。
   *
   * lrexos モードで、`action` の例外の後に、門が「Reset が要る」になっていれば（`rebuild` でなければ、呼ぶ前は
   * 「Reset が要る」でなかったのに）、失敗として扱い（止まった理由を `'failed'` にし、直前の命令と演出を消し、
   * 例外をコンソールに出して、知らせる）、`FAILED` を返す。門が開のまま（作りの誤り・引数の誤り）と、もともと
   * 「Reset が要る」だった（記録が空のときの、範囲の外の位置など）例外は、そのまま投げる。標準・CP/M モードは、
   * いつも、そのまま投げる。
   *
   * @param rebuild 立て直し（`loadProgram`）の入口。「Reset が要る」のまま投げたら、失敗として扱う。
   */
  private attempt<T>(action: () => T, rebuild = false): T | typeof FAILED {
    if (this.lrexos === undefined) {
      return action();
    }
    const before = this.board.gateState;
    try {
      return action();
    } catch (error) {
      if (this.board.gateState !== 'reset-required' || (!rebuild && before === 'reset-required')) {
        throw error;
      }
      this.recordFailure(error);
      return FAILED;
    }
  }

  /**
   * 失敗を写しに出す（止まった理由を `'failed'` にし、直前の命令と演出を消す。例外をコンソールに出す）。連続実行は、
   * 止まっている（入口は、どれも実行中には呼ばない。連続実行のフレームの例外は、スケジューラが止めてから渡す）。
   */
  private recordFailure(error: unknown): void {
    logError(error);
    this.markFailed();
    this.publish();
  }

  /** 止まった理由を `'failed'` にし、直前の命令と演出を消す（古い命令の結果を出さない）。知らせるのは呼んだ側。 */
  private markFailed(): void {
    this.stop = { cause: 'failed', address: this.board.cpu.pc, bytes: undefined };
    this.lastStep = undefined;
    this.effect = undefined;
  }

  /**
   * スケジューラの知らせ（lrexos モード）: 実行中かどうかが変わった。CPU の実行中の申告を上げ下げするのは、
   * ここだけ（docs/architecture.md S4b-4 (d)）。理由のある停止（次のフレームの予約の失敗・フレームの途中の例外・
   * 予約の取り消しの失敗）では、`onFrame` を待たずに、止まった写しを知らせる（そのフレームの報告は来ない、または
   * 止めた側がこの後に投げて自分では知らせないため。4B7-C01・4B7-M02）。
   */
  private readonly handleRunningChange = (running: boolean, cause?: RunningChangeCause): void => {
    this.board.setCpuRunning(running);
    if (cause !== undefined) {
      this.publishStopped();
    }
  };

  /**
   * スケジューラの知らせ（lrexos モード）: 連続実行のフレームの `runBatch` が投げた（スケジューラは止まっている）。
   * 門が「Reset が要る」なら、失敗の扱い。開のまま（作りの誤り）なら、そのまま投げる。
   */
  private readonly handleRunError = (error: unknown): void => {
    if (this.board.gateState !== 'reset-required') {
      // 作りの誤り。止まった写しを知らせてから、投げる（画面に、実行中の写しを残さない。4B7-M01）。
      this.publishStopped();
      throw error;
    }
    this.recordFailure(error);
  };

  /**
   * 連続実行が、フレームの報告（`onFrame`）無しに止まったときの写しを知らせる。直前の命令は、ボードが知っている
   * 今の値にする。止まった理由は変えない（失敗の扱いではない）。演出は、Run の始めに消してあり、実行中は付かない
   * （Step・履歴の移動は、実行中には断る）。
   */
  private publishStopped(): void {
    this.lastStep = this.board.lastStep;
    this.publish();
  }

  /** lrexos モードの Reset（`reset` の続き。連続実行は止めてある）。 */
  private resetLrexos(kit: LrexosKit): void {
    const { history } = this.board;
    try {
      history.seek(history.length);
    } catch (error) {
      // 再生の失敗（門は「Reset が要る」、履歴は空）でも、続けて立て直す。門が開のままの例外は、作りの誤り。
      if (this.board.gateState !== 'reset-required') {
        throw error;
      }
      logError(error);
    }
    this.reboot(kit);
  }

  /**
   * OS を置き直して、コールドブートの入口から始める（立て直し）。成功なら、「立て直しが要る」を下ろし、実行の記録を
   * 消して、知らせる。失敗（HostFS のサービスの `reset` が投げた）は、失敗の扱い（門は「Reset が要る」のまま）。
   *
   * @returns 立て直せたか。
   */
  private reboot(kit: LrexosKit): boolean {
    if (this.attempt(() => this.board.loadProgram(kit.os), true) === FAILED) {
      return false;
    }
    this.rebuildRequired = false;
    this.clearExecutionRecord();
    this.publish();
    return true;
  }

  /** Import・初期化の本体（docs/architecture.md S4b-4 (e) の表）。 */
  private replaceFs(kit: LrexosKit, hostFs: HostFs, bytes: Uint8Array, origin: LrexosFsOrigin): ImportFsResult {
    const refusal = this.changeRefusal('replace');
    if (refusal !== undefined) {
      return { status: 'refused', reason: refusal };
    }
    const before = this.readRevision();
    let result: FsImageResult;
    try {
      result = hostFs.importImage(bytes);
    } catch (error) {
      if (error instanceof HostFsChangeError) {
        return { status: 'refused', reason: error.reason };
      }
      logError(error);
      return this.afterReplaceFailure(origin, before);
    }
    if (!result.ok) {
      return { status: 'invalid', error: result.error };
    }
    // ここで、木を替えたと決める（core は、ハンドル・転送・履歴を捨て、門を「Reset が要る」にしている）。
    this.filesOrigin = origin;
    this.renewBase(this.readRevision());
    return this.reboot(kit) ? { status: 'done' } : { status: 'reboot-failed' };
  }

  /**
   * Import・初期化が、予想しない例外で失敗した後の始末。木を替えたかを `revision` で決め、替えたなら、もとと基準を
   * 新しくする。分からなければ、変更の状態を「分からない」に固定する。替えた・分からないのに core の門が開のまま
   * なら、「立て直しが要る」にする（ボードへの知らせが済んだか分からないため）。
   */
  private afterReplaceFailure(origin: LrexosFsOrigin, before: number | undefined): ImportFsResult {
    const { change, after } = this.changeEvidence(before);
    if (change === 'unchanged') {
      return { status: 'failed', change };
    }
    if (change === 'changed') {
      // 比べるときに読んだ値を使う（読み直さない。読み直しが投げると、替えたのに基準が古いまま残る。4B7-M05）。
      this.filesOrigin = origin;
      this.renewBase(after);
    } else {
      this.pinChanges();
    }
    if (this.board.gateState === 'open') {
      this.raiseRebuildRequired();
    }
    this.markFailed();
    this.publish();
    return { status: 'failed', change };
  }

  /**
   * 「立て直しが要る」を立て、履歴を消す（core の門が「Reset が要る」になったときと同じく、記録は空。移る入口は、
   * 記録が空のときの今の動きになる）。連続実行は、止まっている（Import・初期化は、実行中には断る）。
   */
  private raiseRebuildRequired(): void {
    this.rebuildRequired = true;
    try {
      this.board.history.clear();
    } catch (error) {
      // 門が開いていて、実行の途中でもないので、ここには来ない。来ても、印は立っている（実行・入力は断る）。
      logError(error);
    }
  }

  /** 予想しない例外の後に、呼ぶ前の `revision`（`before`）と今の値（`after`。読めなければ undefined）を比べる。 */
  private changeEvidence(before: number | undefined): {
    readonly change: FileChangeEvidence;
    readonly after: number | undefined;
  } {
    const after = this.readRevision();
    if (before === undefined || after === undefined) {
      return { change: 'unknown', after };
    }
    return { change: before === after ? 'unchanged' : 'changed', after };
  }

  /**
   * 変更の状態を「分からない」に固定する（Import・初期化・Export のどれかが基準を新しくするまで）。基準の番号も
   * 進める（渡している途中の Export が、固定を解かないように。4B7-M03）。
   */
  private pinChanges(): void {
    this.changesPinned = true;
    this.baseSerial += 1;
  }

  /** HostFS の `revision()`（観察の例外の 1 か所を通す）。lrexos モードでないか、読めなければ undefined。 */
  private readRevision(): number | undefined {
    const { hostFs } = this;
    if (hostFs === undefined) {
      return undefined;
    }
    const read = this.observe('revision', () => hostFs.revision());
    return read === FAILED ? undefined : read;
  }

  /**
   * 変更の基準を、`revision` にする（基準の番号を進め、「分からない」の固定を解く）。読めなかった（undefined）なら、
   * 基準は前のまま（docs/architecture.md S4b-4 (f)）。
   */
  private renewBase(revision: number | undefined): void {
    if (revision === undefined) {
      return;
    }
    this.baseRevision = revision;
    this.baseSerial += 1;
    this.changesPinned = false;
  }

  /**
   * 観察の例外（1 か所。docs/architecture.md S4b-4 (g)）: 画面のための、HostFS の読み出し `read` を呼ぶ。投げたら
   * `FAILED` を返し、例外をコンソールに出す（同じ種類の観察が続けて失敗する間は、1 回だけ）。連続実行と、写しの
   * 更新は止めない。
   */
  private observe<T>(kind: ObservationKind, read: () => T): T | typeof FAILED {
    try {
      const value = read();
      this.failingObservations.delete(kind);
      return value;
    } catch (error) {
      if (!this.failingObservations.has(kind)) {
        this.failingObservations.add(kind);
        logError(error);
      }
      return FAILED;
    }
  }

  /** ファイルの写し。変わっていなければ、`previous` をそのまま返す。lrexos モードでなければ undefined。 */
  private readFiles(previous: FilesSnapshot | undefined): FilesSnapshot | undefined {
    if (this.hostFs === undefined) {
      return undefined;
    }
    const revision = this.readRevision();
    const changes: FileChanges =
      revision === undefined || this.changesPinned || this.baseRevision === undefined
        ? 'unknown'
        : revision === this.baseRevision
          ? 'none'
          : 'changed';
    const uploadRefusal = this.changeRefusal('upload');
    const replaceRefusal = this.changeRefusal('replace');
    if (
      previous !== undefined &&
      previous.origin === this.filesOrigin &&
      previous.revision === revision &&
      previous.changes === changes &&
      previous.uploadRefusal === uploadRefusal &&
      previous.replaceRefusal === replaceRefusal
    ) {
      return previous;
    }
    return Object.freeze({ origin: this.filesOrigin, revision, changes, uploadRefusal, replaceRefusal });
  }

  /**
   * ディスクのデバイスと、CP/M モードの部品。ディスクの操作は、CP/M モードだけ（標準モードの画面は、
   * これらを呼ばない。呼んだら、作りの誤り）。
   */
  private cpmOf(operation: string): { readonly disk: DiskController; readonly kit: CpmKit } {
    const { disk } = this.board;
    if (this.cpm === undefined || disk === undefined) {
      throw new Error(`Workbench.${operation} is only available in CP/M mode`);
    }
    return { disk, kit: this.cpm };
  }

  /** ドライブ `drive` に、`bytes` のディスクを入れる（もとを覚え、保存していない変更は無いものとする）。 */
  private insertDisk(disk: DiskController, drive: number, bytes: Uint8Array, origin: DiskOrigin): void {
    disk.setMedium(drive, bytes);
    this.diskOrigins[drive] = origin;
    this.diskSavedVersions[drive] = disk.mediumVersion(drive);
    this.publish();
  }

  /** ドライブごとのディスクの状態。変わっていないものは、`previous` のオブジェクトをそのまま使う。 */
  private readDisks(previous: readonly DiskDriveSnapshot[]): readonly DiskDriveSnapshot[] {
    const { disk } = this.board;
    if (disk === undefined) {
      return NO_DISKS;
    }
    const next = this.diskOrigins.map((origin, drive) => {
      const version = disk.mediumVersion(drive);
      const dirty = version !== this.diskSavedVersions[drive];
      const before = previous[drive];
      return before !== undefined && before.origin === origin && before.version === version && before.dirty === dirty
        ? before
        : Object.freeze({ origin, version, dirty });
    });
    return next.length === previous.length && next.every((drive, index) => drive === previous[index])
      ? previous
      : Object.freeze(next);
  }

  /** スケジューラから呼ばれる: 言われた量だけボードを進める。画面には知らせない。 */
  private readonly executeFrame = (limits: FrameLimits) => {
    // 実行中の runBatch が持っている WatchSet は書き換えない（一覧を変えたら、作り直したものを次に渡す）。
    const watchpoints = this.compiledWatchpoints;
    this.frameWatchpoints = watchpoints;
    return runBatch(this.board, {
      ...limits,
      breakpoints: this.breakpoints,
      watchpoints: watchpoints?.set,
    });
  };

  /** スケジューラから 1 フレームに 1 回呼ばれる: 結果を記録して、画面に知らせる。 */
  private readonly handleFrame = (report: FrameReport): void => {
    if (report.last !== undefined) {
      this.lastStep = report.last;
    }
    const measured = this.meter.add(report);

    if (report.stopReason !== undefined) {
      const last = report.last;
      this.stop = {
        cause: report.stopReason,
        address: this.board.cpu.pc,
        bytes: report.stopReason === 'unimplemented' ? last?.bytes : undefined,
        watch: report.stopReason === 'watchpoint' ? this.watchStopOf(report.watch, last) : undefined,
      };
    } else if (report.steps === 0 && !measured) {
      // 遅い速度では、1 命令も実行しないフレームが続く。何も変わっていないので知らせない。
      return;
    }
    this.publish();
  };

  /** フレームの報告から、Watchpoint で止まったときの知らせを作る。分からなければ undefined。 */
  private watchStopOf(hit: WatchHit | undefined, last: StepResult | undefined): WatchStop | undefined {
    const compiled = this.frameWatchpoints;
    const id = hit === undefined ? undefined : compiled?.ids[hit.index];
    const target = hit === undefined ? undefined : compiled?.targets[hit.index];
    if (hit === undefined || last === undefined || id === undefined || target === undefined) {
      return undefined;
    }
    const interrupt = last.status === 'interrupt' ? (last.interrupt ?? 'INT') : undefined;
    return Object.freeze({
      id,
      target,
      hit,
      pc: last.pc,
      bytes: interrupt === undefined ? Object.freeze(last.bytes.slice()) : NO_BYTES,
      interrupt,
    });
  }

  /** Watchpoint の一覧を入れ替え、連続実行に渡す形を作り直す（知らせるのは呼んだ側）。 */
  private setWatchpoints(next: readonly Watchpoint[]): void {
    this.watchpoints = next.length === 0 ? NO_WATCHPOINTS : Object.freeze(next.slice());
    this.compiledWatchpoints = compileWatchpoints(this.watchpoints);
  }

  /**
   * 実行の記録（直前の命令、止まった理由、実測の速度）を消す。
   * 命令数と T ステート数の累計はボードが持ち、ボードの Reset と配置で 0 に戻る。
   */
  private clearExecutionRecord(): void {
    this.lastStep = undefined;
    this.effect = undefined;
    this.stop = undefined;
    this.meter.reset();
  }

  /**
   * 履歴の位置を動かした後の始末: 着いた位置の命令を「直前の命令」にし、止まった理由を
   * その位置のものにして、画面に知らせる（`publish` が false なら、知らせるのは呼んだ側）。
   */
  private afterMove(publish = true): void {
    this.lastStep = this.board.lastStep;
    this.effect = this.lastStep === undefined ? undefined : ++this.effectSerial;
    // Pause やブレークポイントで止まった、という知らせは、動かす前の位置のものなので消す。
    this.stop = this.isHaltedForGood() ? this.haltedNotice() : undefined;
    if (publish) {
      this.publish();
    }
  }

  /**
   * `HALT` で停止していて、割り込みでも起きない（`IFF1` が 0 で、受け付けられる割り込みも無い）。
   * `runBatch` が `'halted'` を返す条件と同じ。`IFF1` が 1 の停止は、割り込みを待っているだけ。
   */
  private isHaltedForGood(): boolean {
    const cpu = this.board.cpu;
    return cpu.halted && !cpu.iff1 && !cpu.interruptPending;
  }

  private haltedNotice(): StopNotice {
    return { cause: 'halted', address: this.board.cpu.pc, bytes: undefined };
  }

  /** 履歴の状態の写し。`previous` と同じ内容なら、`previous` をそのまま返す。 */
  private readHistory(previous: HistorySnapshot | undefined): HistorySnapshot {
    const { recording, capacity, length, position } = this.board.history;
    if (
      previous !== undefined &&
      previous.recording === recording &&
      previous.capacity === capacity &&
      previous.length === length &&
      previous.position === position
    ) {
      return previous;
    }
    return Object.freeze({ recording, capacity, length, position });
  }

  /**
   * エディタのソースが、ボードに載っているプログラムのソースと違うか。Intel HEX が載っているときは、
   * エディタを出していれば違う（エディタのソースはボードに無い）、HEX を出していれば違わない。
   */
  private isDirty(): boolean {
    const { program } = this;
    if (program === undefined) {
      return this.source !== '';
    }
    return program.kind === 'hex' ? this.sourceView === 'editor' : this.source !== program.source;
  }

  private createSnapshot(): WorkbenchSnapshot {
    const gate = this.gateNow();
    // 「Reset が要る」の間は、古い命令の結果を出さない（S4b-4 (d)）。
    const failed = gate === 'reset-required';
    return Object.freeze({
      version: this.version,
      mode: this.board.mode,
      cpu: Object.freeze(this.board.cpu.getState()),
      lastStep: failed ? undefined : this.lastStep,
      effect: failed ? undefined : this.effect,
      history: this.history,
      running: this.scheduler.running,
      interruptRequested: this.board.uart.interruptRequested,
      stop: this.stop,
      totalSteps: this.board.totalSteps,
      totalTStates: this.board.totalTStates,
      speedId: this.speedId,
      measuredSpeed: this.meter.value,
      breakpoints: this.breakpoints,
      watchpoints: this.watchpoints,
      program: this.program,
      source: this.source,
      sourceView: this.sourceView,
      dirty: this.isDirty(),
      assembleErrors: this.assembleErrors,
      devices: this.devices,
      terminal: this.terminal.screen,
      terminalSettings: this.terminalSettings,
      disks: this.disks,
      gate,
      inputBlocked: this.inputBlock(),
      files: this.files,
    });
  }

  /**
   * CPU が UART へ送った文字を引き取って、ターミナルの画面に書く。
   * スナップショットを作り直すたびに呼ぶので、連続実行中は 1 フレームに 1 回になる。
   */
  private collectUartOutput(): void {
    const output = this.board.uart.takeOutput();
    if (output.length > 0) {
      this.terminal.write(output, this.terminalSettings.newline);
    }
  }

  /**
   * 過去の位置にいるあいだに離したキーを、最新の位置に着いていれば離す。
   *
   * 履歴の中の当時の値は変えない（離したのは、最新の位置での出来事になる）。写しを作り直す前に呼ぶので、
   * 位置を動かす操作（最新へ・Step・Run・読み込み・Reset）のどれで着いても、その知らせに入る。
   */
  private applyPendingKeyRelease(): void {
    // 門が開でなければ（lrexos モードの「Reset が要る」）、保留があっても何もしない（標準モードの門は、いつも開）。
    if (this.pendingKeyRelease === 0x00 || !this.board.history.isAtLatest || this.gateNow() !== 'open') {
      return;
    }
    const released = this.board.keys.value & ~this.pendingKeyRelease & 0xFF;
    this.pendingKeyRelease = 0x00;
    if (released !== this.board.keys.value) {
      this.board.keys.setValue(released);
    }
  }

  /** スナップショットを作り直して、購読している側に知らせる。 */
  private publish(): void {
    this.applyPendingKeyRelease();
    this.version += 1;
    this.collectUartOutput();
    this.devices = readDevices(this.board, this.devices);
    this.history = this.readHistory(this.history);
    this.disks = this.readDisks(this.disks);
    this.files = this.readFiles(this.files);
    this.snapshot = this.createSnapshot();
    // 呼び出しの途中で購読が増減しても影響しないよう、写しをまわす。
    for (const listener of Array.from(this.listeners)) {
      listener();
    }
  }
}

const NO_ERRORS: readonly AssembleError[] = Object.freeze([]);
const NO_WATCHPOINTS: readonly Watchpoint[] = Object.freeze([]);
const NO_DISKS: readonly DiskDriveSnapshot[] = Object.freeze([]);
const NO_BYTES: readonly number[] = Object.freeze([]);

/** 条件の写し（作った後は変わらない）。 */
function copyWatchTarget(target: WatchTarget): WatchTarget {
  switch (target.kind) {
    case 'memory':
      return Object.freeze({ kind: 'memory', access: target.access, start: target.start, end: target.end });
    case 'io':
      return Object.freeze({ kind: 'io', direction: target.direction, port: target.port });
    case 'interrupt':
      return Object.freeze({ kind: 'interrupt', interrupt: target.interrupt });
  }
}

/**
 * 初期ディスクのイメージに、始めのファイルを足す。
 *
 * @returns 足した後のイメージと、足したファイルの、ディスクでの名前（渡した順）。
 * @throws 入らないファイルがある場合（名前が使えない・いっぱい）。
 */
function addStartFiles(
  initial: Uint8Array,
  files: readonly CpmStartFile[],
): { readonly image: Uint8Array; readonly added: readonly string[] } {
  let image = initial;
  const added: string[] = [];
  for (const file of files) {
    const result = writeFile(image, file.name, file.data);
    if (!result.ok) {
      throw new Error(`Workbench: cannot put ${file.name} on the initial disk (${result.error})`);
    }
    image = result.image;
    // 同じ名前が 2 つあれば、中身は後のもの（置き換え）。出どころに書く名前は、1 回だけ。
    if (!added.includes(result.name)) {
      added.push(result.name);
    }
  }
  return { image, added: Object.freeze(added) };
}

/**
 * 例外をコンソールに出す（失敗の扱いと、観察の例外。docs/architecture.md S4b-4 (d)・(g)）。この層は ES2022 だけで書く
 * （型に `console` が無い）ので、実行環境の `console` を、あれば使う（ブラウザ・Node.js・Vitest には、ある）。
 */
function logError(error: unknown): void {
  (globalThis as { readonly console?: { error(...data: unknown[]): void } }).console?.error(error);
}

/** ファイルの操作の `path` が、文字列であること（呼ぶ側の約束。違えば、作りの誤り）。 */
function assertPathText(path: unknown, operation: string): asserts path is string {
  if (typeof path !== 'string') {
    throw new TypeError(`Workbench.${operation}: path must be a string`);
  }
}

function speedSettingOf(id: string) {
  const option = findSpeedOption(id);
  if (option === undefined) {
    throw new RangeError(`Unknown speed: ${id}`);
  }
  return option.setting;
}

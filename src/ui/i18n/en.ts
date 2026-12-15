// 英語の辞書。日本語の辞書（ja.ts）の型の基準でもある（docs/architecture.md S1-3）。
//
// - `as const` を付けない。値の型が string になり、ja.ts に違う文を入れられる
// - 文の中に値を入れるものは、関数にする（語順が言語で違うため）
// - 数は、書式を整えた文字列（`1,234`）で受け取る。英語の単数・複数は、その文字列が `1` かで選ぶ
// - このフォルダーは DOM も React も使わない（src/ui/model/ からも使う）

/** 数 `count`（書式を整えた文字列）に合わせて、単数か複数の形を選ぶ。 */
function plural(count: string, one: string, other: string): string {
  return count === '1' ? one : other;
}

export const en = {
  /** ヘッダーの言語の切り替え。 */
  lang: {
    /** 切り替えのボタンの組の名前（読み上げに使う）。 */
    switcher: 'Display language',
  },

  /** 実行の状態（ヘッダーの「状態」）。 */
  runState: {
    running: 'Running',
    runningHalted: 'Running · waiting for an interrupt (HALT)',
    acceptedNmi: 'Accepted an interrupt (NMI)',
    acceptedInt: (mode: string) => `Accepted an interrupt (INT, IM ${mode})`,
    stopped: 'Stopped',
    waitingHalt: 'Waiting for an interrupt (HALT; Run keeps waiting and handles it when it arrives)',
    paused: (address: string) => `Paused (PC = ${address})`,
    pausedHalted: (address: string) => `Paused (PC = ${address}; waiting for an interrupt in HALT)`,
    breakpoint: (address: string) => `Stopped at a breakpoint (${address})`,
    halted: 'Stopped by HALT (press Reset to run from the start)',
    unimplemented: (address: string) => `Stopped at an unimplemented instruction (${address})`,
    /** `bytes` は CPU が見たバイト（`0xED 0x00`）。 */
    unimplementedBytes: (bytes: string, address: string) =>
      `Stopped at an unimplemented instruction ${bytes} (${address})`,
  },

  /** ヘッダーの累計と実測の速度。 */
  runInfo: {
    measuredSpeed: (instructions: string, tStates: string) =>
      `${instructions} inst/s · ${tStates} T-states/s`,
    totals: (steps: string, tStates: string) =>
      `${steps} ${plural(steps, 'instruction', 'instructions')} · ${tStates} ${plural(tStates, 'T-state', 'T-states')}`,
  },

  /** メモリの書き込みの見出し（今の状態へ着いたステップの種類で選ぶ）。 */
  lastStep: {
    instruction: 'Last instruction',
    interrupt: 'Last interrupt acceptance',
  },

  /** レジスタの変化の見出し（今の状態へ着いたステップの種類で選ぶ）。 */
  registerChanges: {
    instruction: 'Changes by the last instruction',
    interrupt: 'Changes by the last interrupt acceptance',
  },

  /** 履歴（タイムトラベル）。 */
  history: {
    /** 過去の位置にいるあいだ、入力の部品（ターミナル、DIP スイッチ）に添える文。 */
    pastInputNotice: 'Showing the past. Return to the latest to enter input.',
    replaying: 'Replaying the history',
    viewingPast: 'Viewing the past',
    notRecording: 'Not recording (cannot step back)',
    empty: 'History 0 / 0 (nothing recorded yet)',
    latest: (position: string, length: string) => `History ${position} / ${length} (latest)`,
    behind: (position: string, length: string, back: string) =>
      `History ${position} / ${length} (${back} ${plural(back, 'instruction', 'instructions')} before the latest)`,
  },

  /** デバイス（7 セグ、UART）。 */
  devices: {
    /** 7 セグの桁が何も点いていない。 */
    segmentsOff: 'off',
    /** 数字や文字の形でないときの、点いているセグメントの名前（`a b g`）。 */
    segments: (names: string) => `segments ${names}`,
    uartQueue: (count: string, capacity: string) => `${count} / ${capacity} bytes`,
    uartRxDropped: (count: string) =>
      `The receive buffer was full, so ${count} input ${plural(count, 'byte was', 'bytes were')} dropped (wait for the program to read the input before typing more).`,
    uartTxDropped: (count: string) =>
      `Too much output: ${count} ${plural(count, 'byte', 'bytes')} could not be shown.`,
    /** 警告の文をつなぐ。 */
    joinWarnings: (sentences: readonly string[]) => sentences.join(' '),
  },

  /** メモリへのアクセスの種類（メモリダンプとスタックの強調）。 */
  memoryAccess: {
    fetch: 'Instruction fetch',
    read: 'Read',
    write: 'Write',
    blocked: 'Blocked write',
  },

  /** 直前の命令の書き込みの一覧。 */
  writeDetail: {
    /** ROM などへの、書き換わらなかった書き込み。 */
    blocked: (address: string, oldValue: string, newValue: string) =>
      `${address}: stays ${oldValue} (${newValue} was not written)`,
  },

  /** レジスタの表の組。 */
  registerGroups: {
    main: 'Main registers',
    shadow: 'Shadow registers',
    wide: '16-bit',
    special: 'Interrupt & refresh',
  },

  /** フラグの説明（ツールチップ）。 */
  flags: {
    S: 'Sign: the top bit of the result is 1',
    Z: 'Zero: the result is 0',
    H: 'Half carry: carry or borrow out of the low 4 bits (the low 12 bits for 16-bit additions)',
    PV: 'Parity / Overflow',
    N: 'Add / Subtract: the last operation was a subtraction',
    C: 'Carry: carry or borrow out of the top bit',
  },

  /** 割り込みと停止の状態の説明（ツールチップ）。 */
  statusItems: {
    IFF1: 'Interrupt enable. INT is accepted while it is 1 (EI sets it; DI and accepting an interrupt clear it)',
    IFF2: 'Copy of IFF1. RETN copies it back to IFF1 when returning from an NMI handler',
    IM: 'Interrupt mode. IM 1 jumps to 0x0038; IM 2 takes the target from I and a table',
    halted: 'Stopped by HALT. Accepting an interrupt releases it',
    intLine: 'The INT line is active (the UART receive interrupt is enabled and received characters remain)',
    eiDelay: '1 for the one instruction right after EI. INT is not accepted meanwhile',
    nmiPending: 'Pending NMI. It is accepted at the next step (this board has no NMI source)',
  },

  /** スタックの行の印と、スタックの動き。 */
  stack: {
    pushed: 'pushed',
    popped: 'popped',
    /** 片方のバイトが書けなかった行の印。 */
    partial: (mark: string) => `${mark} (partly not written)`,
    push: (bytes: string) => `SP −${bytes} (pushed)`,
    /** 積んだが、`addresses` のバイトが書けなかった。 */
    pushBlocked: (bytes: string, addresses: readonly string[]) =>
      `SP −${bytes} (pushed; ${addresses.join(', ')} ${addresses.length === 1 ? 'was' : 'were'} not written)`,
    pop: (bytes: string) => `SP +${bytes} (popped)`,
  },

  /** 速度の選択。単位つきの名前は言語で変わらないので、ここには無い。 */
  speed: {
    max: 'Max',
  },
};

/** 辞書の型。ja.ts はこの型に合わせる（キーの抜けや余り、関数の引数の違いは、型の誤りになる）。 */
export type Messages = typeof en;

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
    /**
     * Watchpoint で止まったが、当たったものが分からない（ふつうは起きない）。`address` は止まった後の
     * `PC`（当たった命令の次）。
     */
    watchpoint: (address: string) => `Stopped at a watchpoint (PC = ${address})`,
    /**
     * Watchpoint で止まった。`detail` は `watchRead` などの文、`source` はアクセスしたもの
     * （`watchInstruction` か `watchInterrupt`）。
     */
    watchStop: (detail: string, source: string) => `Stopped at a watchpoint: ${detail} (${source})`,
    /** 書けなかった書き込みで止まった。`reason` は `watchNotWritten` の文。 */
    watchStopNotWritten: (detail: string, reason: string, source: string) =>
      `Stopped at a watchpoint: ${detail} (${reason}; ${source})`,
    /** 割り込みの条件で止まった。`kind` は INT か NMI、`returnAddress` は積んだ戻り先。 */
    watchAccepted: (kind: string, returnAddress: string) =>
      `Stopped at a watchpoint: accepted ${kind} (return address ${returnAddress})`,
    watchRead: (value: string, address: string) => `read ${value} from ${address}`,
    watchWrite: (value: string, address: string) => `wrote ${value} to ${address}`,
    watchIn: (value: string, port: string) => `input ${value} from port ${port}`,
    watchOut: (value: string, port: string) => `output ${value} to port ${port}`,
    /** アクセスした命令。`text` は逆アセンブルした文（`LD (HL),A`）。 */
    watchInstruction: (address: string, text: string) => `${text} at ${address}`,
    /** 割り込みの受け付け（戻り先を積む書き込み・`IM 2` の表の読み出し）でアクセスした。 */
    watchInterrupt: (kind: string) => `while accepting ${kind}`,
    watchNotWritten: {
      'rom-protected': 'not written: ROM',
      unmapped: 'not written: nothing at that address',
    },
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
      `History ${position} / ${length} (${back} ${plural(back, 'step', 'steps')} back)`,
  },

  /** 履歴の検索の欄（実行コントロールの履歴の行から開く。docs/architecture.md S2a-6 (a)）。 */
  historySearch: {
    /** 欄を開閉するボタン。 */
    toggle: 'Search',
    /** 欄の名前（読み上げ）。 */
    formLabel: 'Search the history',
    kind: 'Condition',
    kinds: {
      pc: 'PC (address)',
      line: 'PC (source line)',
      memory: 'Memory',
      io: 'I/O port',
      interrupt: 'Interrupt accepted',
      register: 'Register/flag changed',
    },
    address: 'Address',
    line: 'Line',
    register: 'Register/flag',
    /** レジスタの選択肢のまとまりの名前。 */
    registers: 'Registers',
    flags: 'Flags',
    /** ボタン（矢印は画面だけに付け、読み上げない）。 */
    backward: 'Find previous',
    forward: 'Find next',
    /** 当たらなかったときの知らせ。 */
    notFound: 'Not found (position unchanged).',
    /** ボタンを押せない理由。 */
    unavailable: {
      running: 'Pause to search.',
      notRecording: 'History is not being recorded.',
      empty: 'Nothing recorded yet.',
      noEarlier: 'No earlier steps to search.',
      noLater: 'At the latest position; no later steps to search.',
    },
    /** 入力を読めなかった理由（範囲とポートは Watchpoint と同じ文）。 */
    draftErrors: {
      address: 'Enter the address in hexadecimal (0000–FFFF).',
      line: 'Enter a line number (1 or more).',
      lineDirty: 'The source has changed since the last assembly. Assemble it to search by line.',
      lineNoCode: 'That line has no instruction.',
    },
  },

  /** Watchpoint の条件の文と、入力を読めなかった理由（docs/architecture.md S2a-5）。 */
  watchpoints: {
    access: { read: 'Read', write: 'Write', readwrite: 'Read/write' },
    direction: { in: 'In', out: 'Out', both: 'In/out' },
    /** INT と NMI の両方（INT・NMI だけの条件は、その名前をそのまま出す）。 */
    interruptBoth: 'INT/NMI',
    /** メモリの条件。`range` は `0x8000` か `0x8000–0x80FF`。 */
    memoryTarget: (access: string, range: string) => `${access} ${range}`,
    ioTarget: (direction: string, port: string) => `${direction} port ${port}`,
    interruptTarget: (kind: string) => `Interrupt ${kind}`,
    draftErrors: {
      start: 'Enter the start address in hexadecimal (0000–FFFF).',
      end: 'Enter the end address in hexadecimal (0000–FFFF), or leave it empty.',
      order: 'The start address is after the end address.',
      port: 'Enter the port in hexadecimal (00–FF).',
    },
  },

  /** Watchpoint の一覧（実行コントロールの中。docs/architecture.md S2a-6 (b)）。 */
  watchpointList: {
    /** 開閉のボタン。閉じていても数が見える。 */
    toggle: (count: string, max: string) => `Watchpoints (${count} / ${max})`,
    /** 一覧の名前（読み上げ）。 */
    listLabel: 'Watchpoints',
    empty: 'No watchpoints yet. Add one below.',
    /** 有効と無効のチェックボックスの名前（読み上げ）。 */
    enable: (target: string) => `Enable ${target}`,
    remove: 'Remove',
    /** 消すボタンの名前（読み上げ）。 */
    removeLabel: (target: string) => `Remove ${target}`,
    /** 当たって止まった行の印。 */
    hit: 'Hit',
    /** 足すための行の名前（読み上げ）。 */
    addLabel: 'Add a watchpoint',
    kind: 'Kind',
    kinds: { memory: 'Memory', io: 'I/O port', interrupt: 'Interrupt' },
    access: 'Access',
    direction: 'Direction',
    interrupt: 'Interrupt',
    start: 'Start',
    end: 'End (optional)',
    port: 'Port',
    add: 'Add',
    full: (max: string) => `Up to ${max} watchpoints. Remove one before adding another.`,
    duplicate: 'The same watchpoint is already in the list.',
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
    H: 'Half carry: carry or borrow out of the low 4 bits (the low 12 bits for 16-bit additions and subtractions)',
    PV: 'Parity / Overflow',
    N: 'Add / Subtract: the last operation was a subtraction',
    C: 'Carry: carry or borrow out of the top bit',
  },

  /** 割り込みと停止の状態の説明（ツールチップ）。 */
  statusItems: {
    IFF1: 'Interrupt enable. INT is accepted while it is 1, except during the one instruction right after EI (EI sets it; DI and accepting an interrupt clear it)',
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

  // ここから下は、パネルそのものの文（見出し・ラベル・ツールチップ・読み上げ・案内）。

  /** 実行コントロール（ヘッダー）。ボタンの Run / Pause / Step Back / Step / Reset は英語のまま。 */
  controls: {
    speed: 'Speed',
    /** 履歴のスライダーの名前（読み上げ）。 */
    historyPosition: 'History position',
    goToLatest: 'Go to latest',
    recordHistory: 'Record history',
    recordHistoryTitle:
      'Turning this off discards the recorded history (you can no longer step back, but Max runs faster). It can be changed only while stopped',
    status: 'Status',
    totals: 'Total',
    measuredSpeed: 'Measured speed',
  },

  /** サンプルの選択（ヘッダー）。 */
  sampleSelect: {
    label: 'Sample',
    /** 今のソースがどのサンプルでもないとき。 */
    edited: '(edited)',
    choose: 'Choose one to load',
    /** 読み込む前に確かめる部品の名前（読み上げ）。 */
    confirm: 'Confirm loading a sample',
    willLose: 'The editor contents will be lost.',
    load: 'Load',
    cancel: 'Cancel',
  },

  /** ソースのパネル。Assemble のボタンは英語のまま。 */
  source: {
    title: 'Source',
    dirty: 'Unapplied changes',
    applied: 'Loaded on the board',
    /** エディタの名前（読み上げ）。 */
    editorLabel: 'Assembly source',
    errors: (count: string) => `Assembly errors: ${count} (the program on the board is unchanged)`,
    unknownLine: 'Line ?',
    line: (line: string) => `Line ${line}`,
    hint: 'Click a line number or press F9: breakpoint / Ctrl+Enter (⌘+Enter on macOS): Assemble',
  },

  /** 逆アセンブルのパネル。 */
  disassembly: {
    title: 'Disassembly',
    truncated: 'Showing only around PC',
    breakpointFor: (address: string) => `Breakpoint at 0x${address}`,
    unimplemented: 'unimplemented',
    /** 次に実行する行に添える（読み上げ）。 */
    current: '(next instruction)',
    columns: {
      breakpoint: 'Breakpoint',
      pc: 'Execution position',
      address: 'Address',
      bytes: 'Bytes',
      instruction: 'Instruction',
      line: 'Line',
    },
  },

  /** フラグのパネル。 */
  flagPanel: {
    title: 'Flags',
    /** 直前の命令で変わったフラグに添える（読み上げ）。 */
    changed: '(changed)',
  },

  /** レジスタのパネル。 */
  registerPanel: {
    title: 'Registers',
    previous: (value: string) => `Previous: ${value}`,
    /** 入れ替わったレジスタに添える（読み上げ）。 */
    swapped: '(swapped)',
    /** 変わったレジスタに添える（読み上げ）。 */
    changed: (previous: string) => `(changed; previous ${previous})`,
    signed: (value: string) => `Signed: ${value}`,
    columns: {
      name: 'Name',
      hex: 'Hex',
      dec: 'Dec',
      bin: 'Bin',
    },
    none: 'none',
    /** 変化の一覧の、前の値と今の値の間（読み上げ）。 */
    to: 'to',
  },

  /** メモリのパネル。 */
  memoryPanel: {
    title: 'Memory',
    address: 'Address',
    go: 'Go',
    jumpTo: (address: string) => `Go to ${address}`,
    follow: 'Follow memory accesses',
    invalidAddress: 'Enter the address in hexadecimal (0000–FFFF).',
    /** 番地（空なら表示の先頭の番地）への書き込みの Watchpoint を足すボタン。 */
    watchWrites: 'Watch writes',
    watchWritesTitle: 'Add a watchpoint for writes to this address (the top row if empty)',
    watchAdded: (address: string) => `Watching writes to ${address}.`,
    watchDuplicate: (address: string) => `Already watching writes to ${address}.`,
    /** 同じ条件が一覧にあるが、無効になっているとき。 */
    watchDisabled: (address: string) =>
      `A watchpoint for writes to ${address} is already in the list, but it is disabled.`,
    /** ダンプの枠の名前（読み上げ）。 */
    contents: 'Memory contents',
    columns: {
      address: 'Address',
      region: 'Region',
    },
    noAccess: 'No memory access',
    writes: 'Writes (before → after):',
  },

  /** スタックのパネル。 */
  stackPanel: {
    title: 'Stack',
    columns: {
      spPosition: 'SP position',
      position: 'Position',
      address: 'Address',
      value: 'Value (16-bit)',
    },
    /** SP の行に添える（読み上げ）。 */
    top: '(top of stack)',
    /** 番地が FFFF から 0000 へ回り込む境目。 */
    wrapEdge: 'Address wrap (0000 side above, FFFF side below)',
    hint: 'Higher rows are higher addresses. PUSH and CALL move SP down; POP and RET move it up. Below SP (dimmed rows) is where the next push goes.',
  },

  /** UART のターミナル。 */
  terminal: {
    title: 'UART terminal',
    enterKey: 'Enter key',
    newline: 'Received newline',
    newlineModes: {
      lf: 'LF: next line, CR: line start',
      cr: 'CR: new line (LF ignored)',
    },
    localEcho: 'Local echo',
    breakTitle: 'Send a Break to the UART (Ctrl+C inside the terminal)',
    breakButton: 'Break (Ctrl+C)',
    clear: 'Clear screen',
    /** 画面と入力欄の名前（読み上げ）。 */
    output: 'UART output',
    input: 'UART input',
    queueTitle: 'Input the CPU has not read yet',
    queue: 'Receive queue',
    breakFlag: 'Break flag',
    breakSet: '1 (set)',
    clickToType: 'Click the screen to type. Pasting works too.',
    skipped: (count: string) =>
      `${count} non-ASCII ${plural(count, 'character was', 'characters were')} not sent (the UART accepts only ASCII letters, digits and symbols).`,
  },

  /** LED・DIP スイッチ・7 セグのパネルに共通の書き方。 */
  ports: {
    /** ポートの値の 16 進と 2 進（`05 (00000101)`）。 */
    hexWithBinary: (hex: string, binary: string) => `${hex} (${binary})`,
  },

  /** LED のパネル。 */
  led: {
    valueTitle: 'Last value written to port 0x10',
    on: 'on',
    off: 'off',
  },

  /** DIP スイッチのパネル。 */
  dip: {
    title: 'DIP switches',
    valueTitle: 'Value returned when port 0x11 is read',
    switchLabel: (bit: string) => `Switch ${bit}`,
  },

  /** 7 セグのパネル。 */
  sevenSegment: {
    title: '7-segment LED',
    ports: '0x12–0x15',
    lastValue: (port: string, value: string) => `Last value written to port 0x${port}: ${value}`,
    /** 桁の名前と、表示の読み方（読み上げ）。`position` は左から 1 始まり。 */
    digit: (position: string, description: string) => `Digit ${position} from the left: ${description}`,
  },

  /**
   * URL から受け取ったものについての帯（docs/architecture.md S1-4 (b)(g)）。開けなかったときの警告と、
   * URL のソースをエディタに入れたことの知らせ。
   * 警告のキーは src/ui/url-share.ts の `ShareWarning` と同じ。URL の中の文字は、文に入れない。
   */
  urlNotice: {
    label: 'Problems with this URL',
    codeUnsupportedVersion: 'The code in this URL is in a format that this version of Z80 Lens cannot read.',
    codeTooLarge: 'The code in this URL is too large to open (the limit is 256 KiB after decompression).',
    codeInvalid: 'The code in this URL could not be read. It may be damaged or cut off.',
    unknownSample: 'The sample named in this URL does not exist.',
    /** 代わりに開いたプログラム。 */
    opened: (title: string) => `Opened "${title}" instead.`,
    /** 開かずに、エディタの内容をそのままにした（開いた後に URL の `#` の後ろが変わったとき）。 */
    keptCurrent: 'The editor was left unchanged.',
    /** URL のソースをエディタに入れた（アセンブルはしていない）ことの知らせ。 */
    sourceLabel: 'Source from the URL',
    sourceInEditor: 'The source from the URL is in the editor. Press Assemble to load it onto the board.',
    dismiss: 'Dismiss',
    /** 開いた後に URL のソースが届き、読み込むと手を加えた内容が失われるとき。 */
    confirmLabel: 'Confirm opening the source in the URL',
    willLose: 'Opening the source in the URL will discard the editor contents.',
    open: 'Open',
    cancel: 'Cancel',
  },

  /** ソースのパネルの、共有のボタン（docs/architecture.md S1-4 (e)）。 */
  share: {
    button: 'Copy URL',
    title: 'Copy a URL that opens the current source. An unchanged sample is shared by its name.',
    copied: 'Copied',
    codeTooLarge: 'The source is too large to share as a URL (the limit is 256 KiB in UTF-8).',
    shareFailed: 'This browser could not make the URL.',
    manual: 'Could not copy automatically. Copy the URL below.',
    /** 手でコピーする欄の名前（読み上げ）。 */
    urlLabel: 'URL to share',
    close: 'Close',
  },
};

/**
 * 辞書の型。ja.ts はこの型に合わせる（キーの抜けや余り、関数の引数の型の違いは、型の誤りになる）。
 * 関数の引数の数は、型では揃わないことがある（少ない引数の関数も代入できる）ので、
 * tests/ui/i18n/messages.test.ts が実行時にも比べる。
 */
export type Messages = typeof en;

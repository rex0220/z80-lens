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
    /** lrexos モードの、実行・記録の再生・立て直しの失敗（門が「Reset が要る」）。 */
    failed: 'Stopped by a failure (press Reset; see the browser console for details)',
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
      /** Intel HEX が載っている（行と番地の対応が無い。docs/architecture.md S2c1-4 (d)）。 */
      lineHex: 'Intel HEX is loaded, so you cannot search by source line (search by PC address instead).',
      /** ソースの無いモード（CP/M モード）。 */
      lineNoSource: 'CP/M mode has no source, so you cannot search by source line (search by PC address instead).',
    },
    /** lrexos モードの「ソースの行」（draftErrors.lineNoSource の代わり。docs/architecture.md S4b-5 (b)）。 */
    lineNoSourceLrexos:
      'LrexOS mode has no source, so you cannot search by source line (search by PC address instead).',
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
    /** lrexos モードの Reset のボタンの説明（docs/architecture.md S4b-5 (b)）。 */
    resetTitleLrexos: 'Puts the OS back at its start. Press Run to boot it. Files are kept; the history is cleared.',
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
    /** Intel HEX が載っているとき（どのサンプルも選んでいない。docs/architecture.md S2c1-4 (e)）。 */
    hex: '(Intel HEX loaded)',
  },

  /** ボードのモード（標準 / CP/M）の切り替えと、CP/M モードの案内（docs/architecture.md S3b-8）。 */
  mode: {
    switcher: 'Board mode',
    /** 切り替えの「標準」のボタン。「CP/M」のボタンは、言語によらず同じ（辞書に置かない）。 */
    standard: 'Standard',
    /** 切り替えのボタンのツールチップ。 */
    titles: {
      standard: 'Standard mode (16 KB ROM and 48 KB RAM, with the editor and the samples)',
      cpm: 'CP/M mode (all 64 KB is RAM; Z80 Lens DOS with two virtual disk drives)',
      lrexos: 'LrexOS mode (all 64 KB is RAM; the small Unix-like OS "LrexOS" with host files (HostFS))',
    },
    loading: 'Loading CP/M mode…',
    /** lrexos モードの部品を読んでいる間。 */
    loadingLrexos: 'Loading LrexOS mode…',
    noticeLabel: 'Mode notice',
    notices: {
      unknownMode: 'The mode value in the URL is not recognized. Opened in Standard mode.',
      modeUnused: 'The URL has code or sample, so mode was not used. Opened in Standard mode.',
      cpmLoadFailed:
        'Could not load the CP/M mode files. Still in Standard mode. Check your connection and choose it again.',
      /** 読めなかった知らせ。行き先と今のモードで選ぶ（docs/architecture.md S4b-5 (a)。4B2-m04）。 */
      cpmLoadFailedStayLrexos:
        'Could not load the CP/M mode files. Still in LrexOS mode. Check your connection and choose it again.',
      lrexosLoadFailed:
        'Could not start LrexOS mode. Still in Standard mode. Choose LrexOS again.',
      lrexosLoadFailedStayCpm:
        'Could not start LrexOS mode. Still in CP/M mode. Choose LrexOS again.',
    },
    dismiss: 'Dismiss',
    /** エディタの代わりに出す案内。 */
    noEditor: 'The editor is not available in CP/M mode. To write and assemble source, go back to Standard mode.',
    /** lrexos モードの、エディタの代わりの案内。 */
    noEditorLrexos: 'The editor is not available in LrexOS mode. To write and assemble source, go back to Standard mode.',
    backToStandard: 'Back to Standard mode',
    /** CP/M モードの、サンプルの選択の最初の項目。 */
    sampleChoose: 'Choose one to open in Standard mode',
    /** 標準モードへ切り替える前に確かめる部品の名前（読み上げ）。 */
    confirmLabel: 'Confirm switching to Standard mode',
    switchForSample: (title: string) => `Switch to Standard mode and open "${title}"?`,
    switchForCode: 'A source arrived in the URL. Switch to Standard mode and open it?',
    switchAndOpen: 'Switch and open',
    /** 切り替える前の確かめの文の後ろに足す（ディスクに保存していない変更があるとき）。 */
    withDiskLoss: (text: string) => `${text} Unsaved disk changes will be lost.`,
    /**
     * 切り替える前の確かめの文の後ろに足す（lrexos モード。Export していない変更があるとき・あるか分からないとき・
     * 確かめた後にファイルが変わったとき。docs/architecture.md S4b-5 (a)）。
     */
    withFilesLoss: (text: string) => `${text} Unexported file changes will be lost.`,
    withFilesUnknown: (text: string) =>
      `${text} Cannot tell whether the files have changed; unexported changes will be lost.`,
    withFilesChangedSince: (text: string) =>
      `${text} The files changed after you confirmed. Unexported changes will be lost.`,
    /** 何も開かずに戻ろうとしたときの確かめ（ディスクに保存していない変更があるとき）。 */
    leaveDirty: 'The disks have unsaved changes. They will be lost if you go back to Standard mode.',
    /** lrexos モードから、何も開かずに戻ろうとしたときの確かめ（変更の状態ごと）。 */
    leaveUnexported: 'The files have unexported changes. They will be lost if you go back to Standard mode.',
    leaveUnknown:
      'Cannot tell whether the files have changed. Unexported changes will be lost if you go back to Standard mode.',
    leaveChangedSince:
      'The files changed after you confirmed. Unexported changes will be lost if you go back to Standard mode.',
    /** ファイルが変わり続けるとき（実行中）に、確かめの文の後ろに足す。 */
    withPauseFirst: (text: string) => `${text} Pause before switching.`,
    /** CP/M と LrexOS の間の切り替えの確かめ（出る側の画面の帯。docs/architecture.md S4b-5 (a)）。 */
    switchLabel: 'Confirm switching the board mode',
    switchLossDisk: (target: string) => `Switch to ${target} mode? Unsaved disk changes will be lost.`,
    switchLossFiles: (target: string) => `Switch to ${target} mode? Unexported file changes will be lost.`,
    switchLossUnknown: (target: string) =>
      `Switch to ${target} mode? Cannot tell whether the files have changed; unexported changes will be lost.`,
    switchLossChangedSince: (target: string) =>
      `The files changed after you confirmed. Switch to ${target} mode? Unexported changes will be lost.`,
    switchConfirm: 'Switch',
    cancel: 'Cancel',
    /** ページにファイルを落としたときの帯の名前（読み上げ）。 */
    dropLabel: 'File drop notice',
    dropNotAccepted: 'Files dropped on the page cannot be opened in CP/M mode. Add files from the Disk panel.',
    dropNotAcceptedLrexos:
      'Files dropped on the page cannot be opened in LrexOS mode. Add files from the Files panel.',
    /** 「CP/M へ送る…」で入ったときの帯（docs/architecture.md S3c-3 (c)）。帯の名前（読み上げ）。 */
    sentLabel: 'Program notice',
    sent: (fileName: string, command: string) =>
      `${fileName} is on A:. Press Run and type ${command} in the terminal. Execution stops at the start of the program (0x0100).`,
  },

  /** ディスクのパネル（CP/M モード。docs/architecture.md S3b-8 (b)）。 */
  /** lrexos モードの画面（docs/architecture.md S4b-5 (b)）。 */
  lrexos: {
    /** 門が「Reset が要る」の間の帯。 */
    bandLabel: 'Execution failure notice',
    resetRequired:
      'An error occurred during execution. Press Reset to boot the OS again (files are kept).',
  },

  /** ファイルのパネル（lrexos モード。docs/architecture.md S4b-6）。 */
  files: {
    title: 'Files',
    location: 'HostFS (ports 0x40–0x4F)',
    changed: 'Unexported changes',
    unknown: 'Cannot tell whether there are changes (Export is recommended)',
    note: 'Files exist only in this page. Closing or reloading the page loses unexported changes.',
    pastNotice: 'Files are not rewound (showing the latest state).',
    version: (version: string) => `LrexOS ${version}`,
    /** 今いるディレクトリの入力欄と、そのボタン。 */
    directory: 'Directory',
    open: 'Open',
    up: 'Up',
    upTitle: 'Open the parent directory',
    /** 一覧の表の名前（読み上げ）。 */
    listLabel: (path: string) => `Contents of ${path}`,
    columns: { name: 'Name', size: 'Bytes', download: 'Download' },
    openDirectoryLabel: (path: string) => `Open ${path}`,
    empty: 'The directory is empty.',
    listFailed: 'Could not read the list (see the browser console for details).',
    download: 'Download',
    downloadLabel: (path: string) => `Download ${path}`,
    downloadTitle: 'Download this file as it is (the raw bytes). The files do not change.',
    upload: 'Put a file…',
    uploadTitle: (directory: string) =>
      `Put a file from your computer into ${directory} (up to 1 MiB). A file with the same name is replaced.`,
    exportTitle:
      'Download all files as one FS image (JSON). Import restores them. Unexported changes are cleared once the download starts.',
    importTitle:
      'Replace all files with an FS image (JSON, up to 8 MiB) and put the OS back at its start. Press Run to boot it.',
    resetFs: 'Restore the initial FS',
    resetFsTitle: 'Replace all files with the initial FS and put the OS back at its start. Press Run to boot it.',
    /** 置き換える前の確かめ（Import・初期 FS に戻す）。 */
    confirmLabel: 'Confirm before replacing the files',
    /** 確かめの文の頭（何を置き換えるか。4B13-M04）。 */
    confirmTarget: {
      import: (name: string) => `This imports "${name}".`,
      reset: 'This restores the initial FS.',
    },
    /** 確かめの文（何を置き換えるか `target` と、失うもの `loss`）。 */
    confirmText: (target: string, loss: string) => `${target} ${loss}`,
    /** 読み終わりで出した確かめを、フォーカスを移さずに知らせる文（読み上げだけ。4B14-M01）。 */
    confirmWaiting: (text: string) => `A confirmation is waiting in the Files panel. ${text}`,
    confirm: {
      files: 'Unexported changes will be lost.',
      'files-unknown': 'Cannot tell whether there are changes. Unexported changes will be lost.',
      'files-changed-since': 'The files changed after the check. Unexported changes will be lost.',
    },
    replace: 'Replace',
    cancel: 'Cancel',
    /** 操作を断る理由（docs/architecture.md S4b-6 (d)）。 */
    refusals: {
      past: 'You are viewing a past position. Return to the latest position first.',
      'reset-required': 'Reset is required.',
      'step-in-progress': 'An instruction or a HostFS operation is in progress.',
      'cpu-running': 'Running. Press Pause first.',
      'transfer-in-progress':
        'The guest is in the middle of a data transfer with HostFS. Run until the transfer finishes.',
      'not-connected': 'HostFS is not connected.',
    },
    /** サービスが値で返した誤り（`path` は、そのパス）。 */
    hostErrors: {
      'invalid-path': (path: string) => `"${path}" is not a valid path.`,
      'name-too-long': (path: string) =>
        `"${path}" has a name or path that is too long (names up to 63 bytes, paths up to 127 bytes).`,
      'not-found': (path: string) => `"${path}" does not exist.`,
      'not-directory': (path: string) => `"${path}" is not a directory (or a name on the way is a file).`,
      'is-directory': (path: string) => `"${path}" is a directory.`,
      reserved: (path: string) => `"${path}" is inside a reserved directory, so nothing can be put there.`,
      busy: (path: string) => `A file the guest has open cannot be replaced (${path}).`,
      'file-too-large': (path: string) => `"${path}" exceeds the limit for one file (1 MiB).`,
      'too-many-entries': (path: string) =>
        `"${path}" cannot be created: the limit on files and directories (1,024) has been reached.`,
      'no-space': (path: string) => `"${path}" cannot be put: it would exceed the limit for all files (4 MiB).`,
    },
    /** 操作の結果（docs/architecture.md S4b-6 (c)）。 */
    messages: {
      uploaded: (path: string) => `Put ${path}.`,
      replacedFile: (path: string) => `Replaced ${path}.`,
      imported: (name: string) => `Loaded "${name}" and put the OS back at its start. Press Run to boot it.`,
      reset: 'Restored the initial FS and put the OS back at its start. Press Run to boot it.',
      downloadStarted: (name: string) => `Started downloading "${name}".`,
      importRebootFailed: (name: string) => `Loaded "${name}", but the OS failed to start. Press Reset.`,
      resetRebootFailed: 'Restored the initial FS, but the OS failed to start. Press Reset.',
      importFailed: {
        unchanged: (_name: string) => 'Loading failed. The files have not changed.',
        changed: (name: string) => `Loaded "${name}", but an error occurred on the way. Press Reset.`,
        unknown: (_name: string) =>
          'An error occurred while loading. It is not known whether the files changed. Press Reset.',
      },
      resetFailed: {
        unchanged: 'Could not restore the initial FS. The files have not changed.',
        changed: 'Restored the initial FS, but an error occurred on the way. Press Reset.',
        unknown: 'An error occurred while restoring the initial FS. It is not known whether the files changed. Press Reset.',
      },
      uploadFailed: (path: string, change: string) => `An error occurred while putting ${path}. ${change}`,
      uploadChange: {
        unchanged: 'The files have not changed.',
        changed: 'The files may have changed.',
        unknown: 'It is not known whether the files changed.',
      },
      tooLarge: (name: string, limit: string) => `"${name}" is too large (the limit is ${limit}).`,
      readFailed: (name: string) => `Could not read "${name}".`,
      saveFailed: 'Could not start the download (see the browser console for details).',
      failed: 'The operation failed (see the browser console for details).',
      imageInvalid: (name: string, reason: string) => `"${name}" cannot be loaded. ${reason}`,
      imageInvalidPath: (name: string, reason: string, path: string) => `"${name}" cannot be loaded. ${reason} (${path})`,
      imageInvalidAt: (name: string, reason: string, index: number, path: string | undefined) =>
        `"${name}" cannot be loaded. ${reason} (entries[${index}]${path === undefined ? '' : `: ${path}`})`,
      /** FS イメージの誤りの種類ごとの文（UI-05）。 */
      imageErrors: {
        'too-large': 'It is larger than 8 MiB.',
        'invalid-utf8': 'It is not valid UTF-8.',
        'invalid-json': 'It is not valid JSON.',
        'invalid-root': 'The top level is not an object.',
        'invalid-root-keys': 'The top-level keys are not exactly format, version and entries.',
        'invalid-format': 'format is not "lrexos-fs".',
        'invalid-version': 'version is not 1.',
        'invalid-entries': 'entries is not an array.',
        'too-many-entries': 'There are more than 1,024 entries.',
        'invalid-entry': 'An entry is not an object.',
        'invalid-type': 'type is not "file" or "dir".',
        'invalid-entry-keys': 'The keys of an entry do not match its type.',
        'invalid-path': 'path is not a valid path.',
        'name-too-long': 'A name is longer than 63 bytes, or the path is longer than 127 bytes.',
        'invalid-content': 'content is not valid base64.',
        'file-too-large': 'A file is larger than 1 MiB.',
        'duplicate-path': 'Another entry has the same path.',
        'missing-parent': 'The parent directory is missing.',
        'too-deep': 'Directories are nested more than 16 deep.',
        'no-space': 'The files total more than 4 MiB.',
        'reserved-missing': 'A reserved directory is missing.',
        'reserved-not-empty': 'A reserved directory has entries in it.',
      },
    },
  },

  disk: {
    title: 'Disks',
    location: 'Ports 0x30–0x34',
    /** 履歴の過去の位置で出す注意。 */
    pastNotice:
      'Disk contents do not rewind (the current contents are shown). At a past history position, operations that change a disk and "Save image" are not available. Saving a single file still works.',
    drive: (letter: string) => `Drive ${letter}:`,
    /** 入っているディスクのもと。開いたイメージは、ファイルの名前を出す。 */
    origins: { initial: 'Initial disk', blank: 'Blank disk' },
    dirty: 'Modified',
    dirtyTitle: 'The contents changed after the disk was inserted (or saved). Use "Save image" to keep them.',
    columns: { name: 'File', size: 'Bytes', save: 'Save' },
    /** ファイルごとの「保存」（docs/architecture.md S3c-5）。ボタンの文と、読み上げの名前、ツールチップ。 */
    saveFile: 'Save',
    saveFileLabel: (name: string) => `Save ${name}`,
    saveFileTitle:
      'Downloads this file as it is on the disk (a multiple of 128 bytes; any padding in the last record is kept). The disk is not changed.',
    noFiles: 'No files',
    summary: (files: string, freeKb: string) => `${files} files, ${freeKb} KB free`,
    openImage: 'Open image…',
    openImageTitle: 'Insert a disk image (.img / .dsk, 256,256 bytes) into this drive.',
    saveImage: 'Save image',
    saveImageTitle:
      'Download the current contents as a disk image. "Modified" is cleared as soon as the download starts; if you cancel the download, save again.',
    addFile: 'Add file…',
    addFileTitle: 'Write one file to this disk (the name becomes an 8.3 name in capital letters).',
    makeBlank: 'Make blank',
    restoreInitial: 'Restore initial disk',
    /** 入れ替える前に確かめる部品の名前（読み上げ）。 */
    confirmLabel: (letter: string) => `Confirm replacing the disk in ${letter}:`,
    willLose: (letter: string) => `Unsaved changes on ${letter}: will be lost.`,
    replace: 'Replace',
    cancel: 'Cancel',
    /** 操作の結果。 */
    messages: {
      opened: (name: string) => `Inserted "${name}".`,
      /** ブラウザに渡したところまで（保存できたかは、分からない）。 */
      saved: (name: string) => `Started downloading "${name}".`,
      added: (name: string) => `Added ${name}.`,
      replaced: (name: string) => `Replaced ${name}.`,
      resetInitial: 'Restored the initial disk.',
      resetBlank: 'Made the disk blank.',
      size: (name: string, expected: string, actual: string) =>
        `"${name}" cannot be opened as a disk image (${actual} bytes; only ${expected}-byte images can be opened). The disk is unchanged.`,
      badName: (name: string) =>
        `"${name}" cannot be added. Use up to 8 characters for the name and 3 for the extension, in ASCII letters, digits and symbols, without spaces or < > . , ; : = ? * [ ]. The disk is unchanged.`,
      diskFull: (name: string) => `"${name}" does not fit (not enough free space on the disk). The disk is unchanged.`,
      directoryFull: (name: string) => `"${name}" does not fit (the directory is full). The disk is unchanged.`,
      readFailed: (name: string) => `Could not read "${name}". The disk is unchanged.`,
      /** ブラウザに渡せなかった（「変更あり」は、そのまま）。 */
      saveFailed: 'Could not start the download. The disk and its unsaved changes are unchanged.',
      fileMissing: (name: string) => `${name} is no longer on the disk.`,
      inPast:
        'At a past history position, operations that change a disk and "Save image" are not available, so this was not done. Try again at the latest position. Saving a single file works at a past position too.',
    },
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
    /** Intel HEX の表示（docs/architecture.md S2c1-5 (e)）。表示の名前（読み上げ）。 */
    hexLabel: 'Intel HEX (read-only)',
    /** 出している HEX のファイルの名前と、データのバイト数。 */
    hexFile: (name: string, bytes: string) => `${name} · ${bytes} ${plural(bytes, 'byte', 'bytes')}`,
    /** エディタを出していて、ボードに Intel HEX が載っているとき。 */
    hexOnBoard: (name: string) => `On the board: ${name} (Intel HEX)`,
    showEditor: 'Back to editing the source',
    showHex: 'Show Intel HEX',
    /** HEX を出しているあいだの案内（Assemble と共有を押せない理由でもある）。 */
    hexHint:
      'Showing Intel HEX. Assemble, Copy URL and Send to CP/M work only with assembly source (use "Back to editing the source"). Disassembly, address breakpoints, watchpoints, history and the explanation work as usual.',
    /** エディタを出していて、ボードに Intel HEX が載っているときの案内（行のブレークポイントは使えない。S2c1-12）。 */
    hexOnBoardHint:
      'Intel HEX is on the board. Breakpoints on lines work once you assemble this source / Ctrl+Enter (⌘+Enter on macOS): Assemble',
    /** 「CP/M へ送る…」（docs/architecture.md S3c-3）。欄を開くボタン。 */
    sendToCpm: 'Send to CP/M…',
    com: {
      /** 欄の名前（読み上げ）。 */
      formLabel: 'Send to CP/M',
      nameLabel: 'Program name',
      submit: 'Put on A: and switch to CP/M mode',
      cancel: 'Cancel',
      hint: 'Assembles the source in the editor and puts it on drive A: in CP/M mode as a .COM file. The program is not loaded onto the Standard board. Switching to CP/M mode resets the Standard board and clears its history (the source is kept). Start the source with ORG 0x0100.',
      problems: {
        badName:
          'Enter a name of 1 to 8 letters, digits or symbols. Spaces and < > . , ; : = ? * [ ] cannot be used.',
        builtIn: (names: string) => `${names} are built-in CP/M commands. Choose another name.`,
        assembleFailed: 'The source has assembly errors. Fix them and send again.',
        empty: 'The source has no machine code.',
        start: (address: string) =>
          `The program starts at 0x${address}. A CP/M program starts at 0x0100 (put ORG 0x0100 at the top of the source).`,
        tooLarge: (end: string) => `The program reaches 0x${end}. CP/M mode can use up to 0xCFFF.`,
      },
    },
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
    /** lrexos モードの番地の領域の名前（「領域」の列と、跳ぶボタン。docs/architecture.md S4b-7）。 */
    regions: {
      'zero-page': 'Zero page (entry table)',
      application: 'Application area',
      'os-code': 'OS code and constants',
      'os-data': 'OS variables and buffers',
      'os-stack': 'OS stack',
    },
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
    /** lrexos モードの Ctrl+D のボタンの説明（docs/architecture.md S4b-5 (b)・S4b-4 (h)）。 */
    endOfFileTitle: 'Send end of input (0x04) to the UART (Ctrl+D inside the terminal)',
    /** 「Reset が要る」の間の、入力できない理由。 */
    resetRequiredNotice: 'Input is not accepted until you press Reset.',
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
    /** 「Reset が要る」の間の、押せない理由。 */
    resetRequiredNotice: 'The switches cannot be changed until you press Reset.',
  },

  /** 画面（VRAM）とキー入力のパネル（docs/architecture.md S3a-4）。 */
  screen: {
    /** パネルの名前。見出しの開閉のボタンの文でもある。 */
    title: 'Screen and keys',
    /** 見出しの右に出す、番地とポート。 */
    location: '0xF000–0xF3FF · port 0x20',
    /** 画面の読み上げの名前。 */
    canvasLabel: '128 × 64 dot screen (RAM 0xF000–0xF3FF)',
    /** 画面とキーを受ける領域の名前（読み上げ）。 */
    regionLabel: 'Screen and key input. Focus here to use the keyboard.',
    /** キーの値の補足。 */
    valueTitle: 'Value returned when port 0x20 is read',
    /** 方向のキーの名前（読み上げ）。A〜D のキーは、どの言語でも文字そのまま。 */
    directions: {
      up: 'Up',
      down: 'Down',
      left: 'Left',
      right: 'Right',
    },
    /** ボタンの読み上げ。`bit` はビットの番号。 */
    keyLabel: (name: string, bit: string) => `${name} key (bit ${bit})`,
    /** キーボードの案内。 */
    keyboardHint:
      'Keyboard (while this panel has focus): arrow keys, Z X C V = A B C D. On a focused key button, hold Space or Enter.',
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

  /** ソースを載せないまま Run か Step を押したことの知らせ（docs/architecture.md NA-2）。 */
  unassembled: {
    /** 知らせの名前（読み上げ）。 */
    label: 'The source is not on the board',
    /** ボードに何も載っていないとき（0 バイトのプログラムを含む）。 */
    empty:
      'The source is not on the board yet. The board is empty, so only NOPs (instructions that do nothing) run. Press Assemble first.',
    /** 前に載せたプログラム（アセンブルしたものか Intel HEX）があるとき。HALT で止まっていて何も動かないこともあるので、動くとは言わない。 */
    loaded:
      'The source in the editor is not on the board yet. The board still has the program loaded earlier. To run this source, press Assemble first.',
    dismiss: 'Dismiss',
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

  /** Intel HEX の読み込み（docs/architecture.md S2c1-5）。 */
  hexLoad: {
    /** ヘッダーのボタン。 */
    open: 'Open Intel HEX…',
    openTitle: 'Load an Intel HEX file (.ihx / .hex) onto the board. You can also drop the file onto the page.',
    /** ファイルを運んでいるあいだの案内の枠。 */
    dropHint: 'Drop here to load the Intel HEX file (.ihx / .hex)',
    /** 読み込めなかったときの帯の名前（読み上げ）。 */
    failedLabel: 'Could not load the Intel HEX file',
    /** `detail` は、行と理由（`atLine`）か、ファイルの理由（`files`）。どちらも文の終わりまで。 */
    failed: (name: string, detail: string) => `Could not load ${name}. ${detail} The board is unchanged.`,
    /** 2 つ以上のファイルを落としたとき（名前を出さない）。 */
    failedFiles: (detail: string) => `Could not load the files. ${detail} The board is unchanged.`,
    atLine: (line: string, detail: string) => `Line ${line}: ${detail}`,
    dismiss: 'Dismiss',
    /** 読む前の確かめで読めなかった理由。 */
    files: {
      tooMany: 'Drop only one file.',
      extension: 'Only Intel HEX files (.ihx / .hex) can be loaded.',
      tooLarge: (limit: string) => `The file is too large (the limit is ${limit}).`,
      unreadable: 'The file could not be read.',
    },
    /** 読み込みの誤り（src/loader/ の `IntelHexError` の種類ごと）。数は書式を整えたもの。 */
    errors: {
      notRecord: 'The line does not start with ":".',
      syntax: 'The record has a character that is not hexadecimal or an odd number of digits, or is too short.',
      length: (declared: string, actual: string) =>
        `The length field says ${declared} ${plural(declared, 'byte', 'bytes')}, but the record has ${actual} ${plural(actual, 'byte', 'bytes')} of data.`,
      checksum: (written: string, expected: string) =>
        `The checksum does not match (written ${written}, correct value ${expected}).`,
      afterEof: 'There is a record after the end-of-file record (01).',
      recordType: (type: string) => `Unknown record type (${type}).`,
      recordLength: (type: string, length: string, required: string) =>
        `A record of type ${type} must have ${required} ${plural(required, 'byte', 'bytes')} of data, but this one has ${length}.`,
      extendedAddress: (type: string, value: string) =>
        `The extended address record (${type}) has the value ${value}. Only 0 is accepted, because addresses beyond 0xFFFF cannot be used.`,
      beyondData: (first: string, last: string) => `The data at ${first}–${last} goes beyond 0xFFFF.`,
      beyondStart: (address: string) => `The start address ${address} is beyond 0xFFFF.`,
      overlap: (address: string, previousLine: string) =>
        `Address ${address} was already written on line ${previousLine}.`,
      startTwice: 'There is more than one start address record (03 / 05).',
      noEof: 'The end-of-file record (01) is missing.',
      empty: 'There is no data to load.',
    },
  },

  /** 1 画面の並び（docs/architecture.md SU2-3 (b)）。 */
  layout: {
    /** LED・DIP スイッチ・7 セグメント LED をまとめた置き場所の名前（切り替えの行）。 */
    devices: 'Devices',
    /** 区画の切り替えの行の名前（読み上げ。docs/architecture.md SU3-3 (e)）。区画の読み上げの名前ごと。 */
    tabLists: {
      /** 左の列の、切り替えの区画。 */
      main: 'Main panels',
      /** もう 1 つの、切り替えの区画。 */
      other: 'Other panels',
    },
    /** 並びの選ぶ欄（docs/architecture.md SU3-3 (g)）。 */
    choice: {
      /** 選ぶ欄の、見える名前。 */
      label: 'Layout',
      /** 選べる並びの名前（並びの名前ごと）。 */
      options: {
        debug: 'Debug',
        learn: 'CPU learning',
        os: 'OS',
        stacked: 'Stacked',
      },
      /** 選んだ並びが画面に入らず、縦に積んでいるときの文（選ぶ欄の説明）。 */
      tooSmall: 'Stacked: the window is too small',
    },
  },

  /** 命令の解説の帯の、画面の文（docs/architecture.md S2b-6）。 */
  explainPanel: {
    /** 帯の名前。見出しの開閉のボタンの文でもある。 */
    title: 'Instruction explanation',
    /** 値の行とフラグの行の名前（読み上げ）。 */
    values: 'Values',
    flags: 'Flags',
    /** 直前の命令で変わったフラグに添える（読み上げ）。 */
    changed: '(changed)',
    /** 図の開閉のボタンの文。 */
    diagram: 'Data flow diagram',
    /** 図の読み上げ（`role="img"` の名前）。`meaning` は帯の意味の文。 */
    diagramLabel: (meaning: string) => `Data flow diagram: ${meaning}`,
    /** 図の箱の名前のうち、訳すもの（ALU・PC・SP・ROM・RAM・CPU は英語のまま）。 */
    boxes: {
      registers: 'Registers',
      flags: 'Flags',
      control: 'Control Unit',
      io: 'I/O Ports',
    },
  },

  /**
   * 命令の解説の帯（docs/architecture.md S2b-5 (a)）。行の組み立ては src/ui/model/explain-text.ts。
   * 値は書式を整えた文字列（`0x2A`、`(0x8000)`、`B(0x01)`）で受け取る。ニーモニック・レジスタ名・フラグ名は英語のまま。
   * 命令の名前・フラグの理由の符号ごとの文は、ここでは文字列のキーで持ち、model が型（`Record<Operation, …>` など）に当てる。
   */
  explain: {
    /** 対象のステップが無いとき（Reset・配置の直後、履歴の位置 0）。 */
    guide: 'Press Step to see the executed instruction explained here',
    /** 連続実行中（毎秒 10 命令以下の速度を除く）。 */
    running: 'Running. Pause to see the last executed instruction explained',
    /** 説明を作れなかった（ステップと状態が組でないなど。ふつうは起きない）。 */
    failed: 'This step could not be explained',

    /** 見出し。番地は先頭に置き、後ろと空白 2 つで分ける（逆アセンブルの行と同じ形。日本語と同じ）。 */
    titles: {
      /** `text` は逆アセンブルした文（`ADD A,B`）。 */
      instruction: (text: string, address: string) => `${address}  ${text}`,
      int: (mode: string) => `Interrupt accepted (INT, IM ${mode})`,
      nmi: 'Interrupt accepted (NMI)',
      halted: (address: string) => `${address}  Waiting in HALT`,
      /** `bytes` は CPU が見たバイト（`0xED 0x00`）。 */
      unimplemented: (bytes: string, address: string) => `${address}  Unimplemented instruction ${bytes}`,
    },

    /** 1 行目: 命令の意味。被演算子は逆アセンブルした文のまま（`B`、`(HL)`、`(IX+0x05)`、`0x2A`）。 */
    meanings: {
      load: (destination: string, source: string) => `Load ${destination} with ${source}`,
      push: (register: string) => `Push ${register} onto the stack`,
      pop: (register: string) => `Pop the top of the stack into ${register}`,
      exchange: (first: string, second: string) => `Swap the values of ${first} and ${second}`,
      exx: "Swap BC, DE and HL with the shadow registers BC', DE' and HL'",
      add: (destination: string, source: string) =>
        `Add ${source} to ${destination} and put the result in ${destination}`,
      adc: (destination: string, source: string) =>
        `Add ${source} and the carry C to ${destination} and put the result in ${destination}`,
      sub: (destination: string, source: string) =>
        `Subtract ${source} from ${destination} and put the result in ${destination}`,
      sbc: (destination: string, source: string) =>
        `Subtract ${source} and the carry C from ${destination} and put the result in ${destination}`,
      and: (source: string) => `AND each bit of A with ${source} and put the result in A`,
      xor: (source: string) => `XOR each bit of A with ${source} and put the result in A`,
      or: (source: string) => `OR each bit of A with ${source} and put the result in A`,
      cp: (source: string) => `Compare A with ${source}: subtract only to set the flags, leaving A unchanged`,
      inc: (target: string) => `Add 1 to ${target}`,
      dec: (target: string) => `Subtract 1 from ${target}`,
      daa: 'Adjust A to BCD (two decimal digits) after an addition or subtraction',
      cpl: 'Invert every bit of A',
      neg: 'Negate A (0 − A)',
      scf: 'Set the carry C to 1',
      ccf: 'Invert the carry C',
      rotateLeft: (target: string) => `Rotate ${target} left by 1 bit (bit 7 goes to bit 0 and to the carry C)`,
      rotateRight: (target: string) => `Rotate ${target} right by 1 bit (bit 0 goes to bit 7 and to the carry C)`,
      rotateLeftCarry: (target: string) =>
        `Rotate ${target} left by 1 bit through the carry C (C goes to bit 0, bit 7 goes to C)`,
      rotateRightCarry: (target: string) =>
        `Rotate ${target} right by 1 bit through the carry C (C goes to bit 7, bit 0 goes to C)`,
      shiftLeft: (target: string) => `Shift ${target} left by 1 bit (bit 0 becomes 0, bit 7 goes to the carry C)`,
      shiftRightArithmetic: (target: string) =>
        `Shift ${target} right by 1 bit (bit 7, the sign, stays; bit 0 goes to the carry C)`,
      shiftLeftSetting: (target: string) =>
        `Shift ${target} left by 1 bit (bit 0 becomes 1, bit 7 goes to the carry C; an undocumented instruction)`,
      shiftRightLogical: (target: string) =>
        `Shift ${target} right by 1 bit (bit 7 becomes 0, bit 0 goes to the carry C)`,
      rld: 'Rotate the low digit of A and the two digits of (HL) left by one digit (4 bits); the high digit of A stays',
      rrd: 'Rotate the low digit of A and the two digits of (HL) right by one digit (4 bits); the high digit of A stays',
      bit: (bit: string, target: string) => `Test whether bit ${bit} of ${target} is 0 (only the flags change)`,
      set: (bit: string, target: string) => `Set bit ${bit} of ${target} to 1`,
      res: (bit: string, target: string) => `Reset bit ${bit} of ${target} to 0`,
      jump: (target: string) => `Jump to ${target}`,
      /** `condition` は `condition` の文（`NZ (Z = 0)`）。 */
      jumpIf: (condition: string, target: string) => `Jump to ${target} if ${condition}`,
      /** `JP (HL)`・`JP (IX)`・`JP (IY)`。 */
      jumpRegister: (register: string) => `Jump to the address held in ${register}`,
      djnz: (target: string) => `Subtract 1 from B, and jump to ${target} if B is not 0`,
      call: (target: string) => `Call the subroutine at ${target} (push the return address, then jump)`,
      callIf: (condition: string, target: string) =>
        `If ${condition}, call the subroutine at ${target} (push the return address, then jump)`,
      ret: 'Return from a subroutine (pop the return address into PC)',
      retIf: (condition: string) => `If ${condition}, return from a subroutine (pop the return address into PC)`,
      reti: 'Return from an interrupt handler (pop the return address into PC)',
      retn: 'Return from an NMI handler (pop the return address into PC and copy IFF2 back to IFF1)',
      rst: (target: string) => `Call the fixed address ${target} (push the return address, then jump)`,
      /** `IN A,(n)`。`port` は `0x10`。 */
      in: (destination: string, port: string) => `Read port ${port} into ${destination}`,
      /** `IN r,(C)`。 */
      inC: (destination: string) => `Read the port numbered by C into ${destination}`,
      out: (port: string, source: string) => `Write ${source} to port ${port}`,
      outC: (source: string) => `Write ${source} to the port numbered by C`,
      ldi: 'Copy (HL) to (DE), add 1 to HL and DE, and subtract 1 from BC',
      ldd: 'Copy (HL) to (DE), subtract 1 from HL and DE, and subtract 1 from BC',
      ldir: 'Copy (HL) to (DE), add 1 to HL and DE, subtract 1 from BC, and repeat until BC is 0',
      lddr: 'Copy (HL) to (DE), subtract 1 from HL and DE, subtract 1 from BC, and repeat until BC is 0',
      cpi: 'Compare A with (HL), add 1 to HL, and subtract 1 from BC',
      cpd: 'Compare A with (HL), subtract 1 from HL, and subtract 1 from BC',
      cpir: 'Compare A with (HL), add 1 to HL, subtract 1 from BC, and repeat until they match or BC is 0',
      cpdr: 'Compare A with (HL), subtract 1 from HL, subtract 1 from BC, and repeat until they match or BC is 0',
      ini: 'Read the port numbered by C into (HL), add 1 to HL, and subtract 1 from B',
      ind: 'Read the port numbered by C into (HL), subtract 1 from HL, and subtract 1 from B',
      inir: 'Read the port numbered by C into (HL), add 1 to HL, subtract 1 from B, and repeat until B is 0',
      indr: 'Read the port numbered by C into (HL), subtract 1 from HL, subtract 1 from B, and repeat until B is 0',
      outi: 'Write (HL) to the port numbered by C, add 1 to HL, and subtract 1 from B',
      outd: 'Write (HL) to the port numbered by C, subtract 1 from HL, and subtract 1 from B',
      otir: 'Write (HL) to the port numbered by C, add 1 to HL, subtract 1 from B, and repeat until B is 0',
      otdr: 'Write (HL) to the port numbered by C, subtract 1 from HL, subtract 1 from B, and repeat until B is 0',
      nop: 'Do nothing',
      halt: 'Stop and wait for an interrupt or Reset',
      di: 'Disable interrupts (IFF1 and IFF2 to 0)',
      ei: 'Enable interrupts (IFF1 and IFF2 to 1; INT is accepted only after the next instruction)',
      im: (mode: string) => `Set the interrupt mode to IM ${mode}`,
    },
    /** 条件の名前と、成り立つときのフラグ（`NZ (Z = 0)`）。日本語は全角の括弧で終わるので、続く文との間に空白を入れない。 */
    condition: (name: string, test: string) => `${name} (${test})`,

    /** 命令以外のステップの意味（1 行目）。 */
    interrupts: {
      nmi: (returnAddress: string, target: string) =>
        `Accept the NMI: push the return address ${returnAddress} and jump to ${target} (IFF1 to 0; IFF2 stays as it was, so RETN can restore IFF1)`,
      /** `bus` はデータバスの値（`0xFF`）。 */
      im0: (bus: string, returnAddress: string, target: string) =>
        `Accept the INT in IM 0: run the data bus value ${bus} as an RST instruction, pushing the return address ${returnAddress} and jumping to ${target}`,
      im1: (returnAddress: string, target: string) =>
        `Accept the INT in IM 1: push the return address ${returnAddress} and jump to ${target}`,
      /** `table` は表の番地（`I` × 256 + データバスの値）。 */
      im2: (i: string, bus: string, table: string, returnAddress: string, target: string) =>
        `Accept the INT in IM 2: push the return address ${returnAddress}, then jump to ${target}, read from the table at ${table} (I = ${i}, data bus ${bus})`,
    },
    halted: 'Stopped by HALT. Until an interrupt or Reset, only R advances',
    unimplemented: 'This CPU cannot execute this byte sequence, so it stopped without changing anything',

    /** 2 行目: 実際の値。 */
    port: (port: string, device: string) => `port ${port} (${device})`,
    devices: {
      'uart-data': 'UART data',
      'uart-status': 'UART status',
      'uart-control': 'UART control',
      led: 'LEDs',
      'dip-switch': 'DIP switches',
      'seven-segment': '7-segment LED',
      'key-input': 'key input',
      'disk-drive': 'disk drive',
      'disk-track': 'disk track',
      'disk-sector': 'disk sector',
      'disk-status': 'disk status',
      'disk-command': 'disk command',
      'disk-data': 'disk data',
      'hostfs-command': 'HostFS command',
      'hostfs-status': 'HostFS status',
      'hostfs-error': 'HostFS error number',
      'hostfs-data': 'HostFS data',
      'hostfs-handle': 'HostFS handle',
      'hostfs-length': 'HostFS length',
      'hostfs-argument': 'HostFS argument',
      'hostfs-reserved': 'HostFS reserved',
      none: 'nothing connected',
    },
    /**
     * lrexos モードのメモリの場所。`address` は `(0xF000)` の形、`regions` は `regions` の文（1 つか、16bit の値が
     * 2 つの領域にまたがるときは 2 つ。下位バイトの方から。S4b-7）。
     */
    memoryIn: (address: string, regions: readonly string[]) => `${address} (${regions.join(' / ')})`,
    /** lrexos モードの番地の領域の名前（LrexOS の設計書 2.1 の表）。 */
    regions: {
      'zero-page': 'zero page',
      application: 'application area',
      'os-code': 'OS code and constants',
      'os-data': 'OS variables and buffers',
      'os-stack': 'OS stack',
    },
    /** 書けなかった書き込み。`line` は転送や式の文、`reason` は `notWritten` の文。 */
    blockedWrite: (line: string, reason: string) => `${line} (not written: ${reason})`,
    /**
     * 16bit の値の片方のバイトだけが書けた書き込み（ROM と RAM の境目をまたぐ）。`written` は書けたバイト
     * （`(0x4000) = 0x12`）、`address` は書けなかったバイトの番地（`(0x3FFF)`）、`reason` は `notWritten` の文。
     */
    partlyWritten: (line: string, written: string, address: string, reason: string) =>
      `${line} (partly written: ${written}; ${address} not written: ${reason})`,
    notWritten: {
      'rom-protected': 'ROM cannot be changed',
      unmapped: 'nothing at that address',
    },
    /** `CP`・`CPI` などの式（`A(0x41) − B(0x41) → 0x00`）。 */
    compareOnly: (expression: string) => `${expression} (compare only; A is unchanged)`,
    /** `term` は `B(0x80)`。 */
    bitTest: (bit: string, term: string, value: string) => `Bit ${bit} of ${term} is ${value}`,
    /** `flags` は `N = 0, H = 1, C = 0`、`correction` は `0x06`。 */
    daaCorrection: (flags: string, correction: string) => `From ${flags} and A, the adjustment is ${correction}`,
    /** 条件の判定。`test` は実行前のフラグ（`Z = 1`）、`condition` は条件の名前（`NZ`）。 */
    taken: (test: string, condition: string, target: string) => `${test}, so ${condition} holds → to ${target}`,
    notTaken: (test: string, condition: string, next: string) =>
      `${test}, so ${condition} does not hold → on to ${next}`,
    djnzTaken: (counter: string, target: string) => `B = ${counter}, not 0 → to ${target}`,
    djnzDone: (next: string) => `B = 0x00, so the loop ends → on to ${next}`,
    /** くり返す形のブロック命令。`register` は `BC` か `B`。 */
    repeating: (register: string, counter: string, address: string) =>
      `${register} = ${counter}, not 0, so it repeats (PC goes back to ${address})`,
    repeatDone: (register: string, counter: string) => `${register} = ${counter}, so it ends`,
    repeatFound: (register: string, counter: string) => `A matched (HL), so it ends (${register} = ${counter})`,

    /** 3 行目: フラグの理由。`term` は `flagTerms` の文、`name` は `Z`・`P/V` など。 */
    flag: (term: string, name: string, value: string, reason: string) => `${name} (${term}) = ${value}: ${reason}`,
    flagTerms: {
      sign: 'sign',
      zero: 'zero',
      halfCarry: 'half carry',
      parity: 'parity',
      overflow: 'overflow',
      parityOverflow: 'parity/overflow',
      subtract: 'subtract',
      carry: 'carry',
    },
    /** 理由。`…Set` は値が 1、`…Clear` は 0 のときの文。 */
    reasons: {
      signSet: (bit: string) => `bit ${bit} of the result is 1 (negative)`,
      signClear: (bit: string) => `bit ${bit} of the result is 0`,
      zeroSet: 'the result is 0',
      zeroClear: 'the result is not 0',
      /** `bits` は `4`（16bit の演算では `12`）。 */
      halfCarrySet: (bits: string) => `carry out of the low ${bits} bits`,
      halfCarryClear: (bits: string) => `no carry out of the low ${bits} bits`,
      halfBorrowSet: (bits: string) => `borrow out of the low ${bits} bits`,
      halfBorrowClear: (bits: string) => `no borrow out of the low ${bits} bits`,
      overflowSet: (min: string, max: string) => `as a signed number, the result went outside ${min} to ${max}`,
      overflowClear: (min: string, max: string) => `as a signed number, the result stays within ${min} to ${max}`,
      paritySet: 'the result has an even number of 1 bits',
      parityClear: 'the result has an odd number of 1 bits',
      carrySet: (bit: string) => `carry out of bit ${bit}`,
      carryClear: (bit: string) => `no carry out of bit ${bit}`,
      borrowSet: 'borrow out of the top bit',
      borrowClear: 'no borrow out of the top bit',
      shiftedOut: (bit: string) => `bit ${bit} was shifted out`,
      fixedSet: 'this instruction always sets it to 1',
      fixedReset: 'this instruction always resets it to 0',
      complemented: 'inverted from the previous value',
      copiedCarry: 'copy of C before inverting',
      copiedIff2: 'copy of IFF2 (interrupt enable)',
      counterNotZeroSet: 'BC is not 0 yet',
      counterNotZeroClear: 'BC reached 0',
      counterZeroSet: 'B reached 0',
      counterZeroClear: 'B is not 0 yet',
      bitZeroSet: (bit: string) => `the tested bit ${bit} is 0`,
      bitZeroClear: (bit: string) => `the tested bit ${bit} is 1`,
      daaHalfSet: 'adjusting the low digit carried or borrowed into the high digit',
      daaHalfClear: 'adjusting the low digit did not reach the high digit',
      daaCarrySet: 'the high digit was adjusted too (a decimal carry or borrow)',
      daaCarryClear: 'the high digit needed no adjustment',
      unspecifiedSign: 'unspecified in the manual; this CPU sets it to 1 when bit 7 is tested and is 1',
      unspecifiedParity: 'unspecified in the manual; this CPU sets it to the same value as Z',
      loaded: 'loaded into F from the stack',
      exchanged: "the value that was in the shadow F'",
    },

    /** 4 行目: T ステート。 */
    tStates: (count: string) => `${count} ${plural(count, 'T-state', 'T-states')}`,
    tStatesTaken: (count: string) => `${count} ${plural(count, 'T-state', 'T-states')} (taken)`,
    tStatesNotTaken: (count: string) => `${count} ${plural(count, 'T-state', 'T-states')} (not taken)`,
    tStatesRepeating: (count: string) => `${count} ${plural(count, 'T-state', 'T-states')} (repeating)`,
    tStatesDone: (count: string) => `${count} ${plural(count, 'T-state', 'T-states')} (finished)`,

    /**
     * CP/M モードの BDOS の呼び出し（`CALL 0x0005`）の行。機能の名前は英語のまま、かっこの中の説明は、
     * 表示の言語。`functions` は、Z80 Lens DOS が持つ機能の番号 → 短い説明。
     */
    bdos: {
      known: (number: string, name: string, description: string) => `BDOS ${number}: ${name} (${description})`,
      unknown: (number: string) =>
        `BDOS ${number}: not a function of Z80 Lens DOS (it does nothing and returns A = 0xFF)`,
      functions: {
        0: 'ends the program and goes back to the prompt',
        1: 'waits for a character and shows it; A = the character',
        2: 'writes the character in E',
        6: 'E = 0xFF reads a character (A = 0 if there is none); any other E is written',
        9: 'writes the characters from DE up to the $',
        10: 'reads a line into the buffer at DE',
        11: 'A = 0xFF if a character is waiting, 0x00 if not',
        12: 'HL = 0x0022 (CP/M 2.2)',
        13: 'selects A:, sets the DMA address to 0x0080 and forgets what it knows about the disks',
        14: 'selects the drive in E (0 = A:, 1 = B:)',
        15: 'opens the file named in the FCB at DE',
        16: 'closes the file of the FCB at DE',
        17: 'finds the first file that matches the FCB at DE (? matches any character)',
        18: 'finds the next file that matches',
        19: 'deletes the files that match the FCB at DE',
        20: 'reads the next 128 bytes of the file to the DMA address',
        21: 'writes 128 bytes from the DMA address to the file',
        22: 'makes a new, empty file named in the FCB at DE',
        23: 'renames a file (the FCB at DE holds the old name, then the new name)',
        25: 'A = the current drive (0 = A:, 1 = B:)',
        26: 'sets the DMA address (where file data is read and written) to DE',
      } as Readonly<Record<number, string>>,
    },
  },
};

/**
 * 辞書の型。ja.ts はこの型に合わせる（キーの抜けや余り、関数の引数の型の違いは、型の誤りになる）。
 * 関数の引数の数は、型では揃わないことがある（少ない引数の関数も代入できる）ので、
 * tests/ui/i18n/messages.test.ts が実行時にも比べる。
 */
export type Messages = typeof en;

// 日本語の辞書（docs/architecture.md S1-3）。形は英語の辞書（en.ts）に合わせる。

import type { Messages } from './en';

export const ja: Messages = {
  lang: {
    switcher: '表示の言語',
  },

  runState: {
    running: '実行中',
    runningHalted: '実行中・割り込み待ち（HALT）',
    acceptedNmi: '割り込みを受け付けた（NMI）',
    acceptedInt: (mode) => `割り込みを受け付けた（INT、IM ${mode}）`,
    stopped: '停止中',
    waitingHalt: '割り込み待ち（HALT。Run で待ち続け、届いたら処理へ進みます）',
    paused: (address) => `Pause で停止（PC = ${address}）`,
    pausedHalted: (address) => `Pause で停止（PC = ${address}。HALT で割り込み待ち）`,
    breakpoint: (address) => `ブレークポイントで停止（${address}）`,
    watchpoint: (address) => `ウォッチポイントで停止（PC = ${address}）`,
    watchStop: (detail, source) => `ウォッチポイントで停止: ${detail}（${source}）`,
    watchStopNotWritten: (detail, reason, source) => `ウォッチポイントで停止: ${detail}（${reason}。${source}）`,
    watchAccepted: (kind, returnAddress) => `ウォッチポイントで停止: ${kind} を受け付け（戻り先 ${returnAddress}）`,
    watchRead: (value, address) => `${address} から ${value} を読み出し`,
    watchWrite: (value, address) => `${address} に ${value} を書き込み`,
    watchIn: (value, port) => `ポート ${port} から ${value} を入力`,
    watchOut: (value, port) => `ポート ${port} へ ${value} を出力`,
    watchInstruction: (address, text) => `${address} の ${text}`,
    watchInterrupt: (kind) => `${kind} の受け付け`,
    watchNotWritten: {
      'rom-protected': 'ROM なので書けなかった',
      unmapped: '割り当ての無い番地なので書けなかった',
    },
    halted: 'HALT で停止（Reset で最初から実行できます）',
    unimplemented: (address) => `未実装の命令で停止（${address}）`,
    unimplementedBytes: (bytes, address) => `未実装の命令 ${bytes} で停止（${address}）`,
  },

  runInfo: {
    measuredSpeed: (instructions, tStates) => `${instructions} inst/s・${tStates} T-states/s`,
    totals: (steps, tStates) => `${steps} 命令・${tStates} T ステート`,
  },

  lastStep: {
    instruction: '直前の命令',
    interrupt: '直前の割り込みの受け付け',
  },

  registerChanges: {
    instruction: '直前の命令での変化',
    interrupt: '直前の割り込みの受け付けでの変化',
  },

  history: {
    pastInputNotice: '過去を表示中です。最新へ戻ると入力できます。',
    replaying: '過去の記録を再生中',
    viewingPast: '過去を表示中',
    notRecording: '記録していません（戻れません）',
    empty: '履歴 0 / 0（まだ記録がありません）',
    latest: (position, length) => `履歴 ${position} / ${length}（最新）`,
    behind: (position, length, back) => `履歴 ${position} / ${length}（最新の ${back} 命令前）`,
  },

  historySearch: {
    toggle: '検索',
    formLabel: '履歴の検索',
    kind: '条件',
    kinds: {
      pc: 'PC（番地）',
      line: 'PC（ソースの行）',
      memory: 'メモリ',
      io: 'I/O ポート',
      interrupt: '割り込みの受け付け',
      register: 'レジスタ・フラグの変化',
    },
    address: '番地',
    line: '行',
    register: 'レジスタ・フラグ',
    registers: 'レジスタ',
    flags: 'フラグ',
    backward: '前を探す',
    forward: '次を探す',
    notFound: '見つかりませんでした（位置は変えていません）。',
    unavailable: {
      running: '止めてから探してください。',
      notRecording: '履歴を記録していません。',
      empty: 'まだ記録がありません。',
      noEarlier: 'これより前に、探せる記録がありません。',
      noLater: '最新の位置なので、これより後に探せる記録がありません。',
    },
    draftErrors: {
      address: '番地を 16 進で入れてください（0000–FFFF）。',
      line: '行の番号を、1 以上の整数で入れてください。',
      lineDirty: 'ソースを書き換えた後は、行では探せません。Assemble してから探してください。',
      lineNoCode: 'その行には命令がありません。',
    },
  },

  watchpoints: {
    access: { read: '読み出し', write: '書き込み', readwrite: '読み書き' },
    direction: { in: '入力', out: '出力', both: '入出力' },
    interruptBoth: 'INT・NMI',
    memoryTarget: (access, range) => `${access} ${range}`,
    ioTarget: (direction, port) => `${direction} ポート ${port}`,
    interruptTarget: (kind) => `割り込み ${kind}`,
    draftErrors: {
      start: '始めの番地を 16 進で入れてください（0000–FFFF）。',
      end: '終わりの番地を 16 進で入れるか、空にしてください（0000–FFFF）。',
      order: '始めの番地が、終わりの番地より後です。',
      port: 'ポートを 16 進で入れてください（00–FF）。',
    },
  },

  watchpointList: {
    toggle: (count, max) => `ウォッチポイント（${count} / ${max}）`,
    listLabel: 'ウォッチポイントの一覧',
    empty: 'ウォッチポイントはまだありません。下の行から足せます。',
    enable: (target) => `有効にする: ${target}`,
    remove: '消す',
    removeLabel: (target) => `消す: ${target}`,
    hit: '当たった',
    addLabel: 'ウォッチポイントを足す',
    kind: '種類',
    kinds: { memory: 'メモリ', io: 'I/O ポート', interrupt: '割り込み' },
    access: '読み書き',
    direction: '向き',
    interrupt: '割り込み',
    start: '始め',
    end: '終わり（省略可）',
    port: 'ポート',
    add: '追加',
    full: (max) => `ウォッチポイントは ${max} 件までです。消してから足してください。`,
    duplicate: '同じウォッチポイントが、もう一覧にあります。',
  },

  devices: {
    segmentsOff: '消灯',
    segments: (names) => `セグメント ${names}`,
    uartQueue: (count, capacity) => `${count} / ${capacity} バイト`,
    uartRxDropped: (count) =>
      `受信バッファがいっぱいで、入力の ${count} バイトを捨てました（プログラムが読み出すのを待ってから、入力してください）。`,
    uartTxDropped: (count) => `出力が多すぎて、${count} バイトを表示できませんでした。`,
    joinWarnings: (sentences) => sentences.join(''),
  },

  memoryAccess: {
    fetch: '命令の取り出し',
    read: '読み出し',
    write: '書き込み',
    blocked: '書けなかった書き込み',
  },

  writeDetail: {
    blocked: (address, oldValue, newValue) => `${address}: ${oldValue} のまま（${newValue} は書けなかった）`,
  },

  registerGroups: {
    main: '主レジスタ',
    shadow: '裏レジスタ',
    wide: '16bit',
    special: '割り込み・リフレッシュ',
  },

  flags: {
    S: '符号（Sign）: 結果の最上位ビットが 1',
    Z: 'ゼロ（Zero）: 結果が 0',
    H: 'ハーフキャリー（Half carry）: 下位 4 ビットからの桁上がり・桁借り（16bit の加減算では下位 12 ビットから）',
    PV: 'パリティ / オーバーフロー（Parity / Overflow）',
    N: '減算（Add / Subtract）: 直前の演算が引き算',
    C: 'キャリー（Carry）: 最上位ビットからの桁上がり・桁借り',
  },

  statusItems: {
    IFF1: '割り込みの許可。1 のとき INT を受け付ける。ただし EI の直後の 1 命令のあいだは受け付けない（EI で 1、DI と受け付けで 0）',
    IFF2: 'IFF1 の控え。NMI の処理から RETN で戻るときに IFF1 へ戻す',
    IM: '割り込みモード。IM 1 は 0x0038 へ、IM 2 は I と表から飛び先を決める',
    halted: 'HALT で停止している。割り込みを受け付けると解除される',
    intLine: 'INT の線が有効（UART の受信割り込みを許可していて、受信した文字が残っている）',
    eiDelay: 'EI の直後の 1 命令のあいだ 1。そのあいだは INT を受け付けない',
    nmiPending: 'NMI の控え。次のステップで受け付ける（このボードに発生元は無い）',
  },

  stack: {
    pushed: '積んだ',
    popped: '取り出した',
    partial: (mark) => `${mark}（一部は書けず）`,
    push: (bytes) => `SP −${bytes}（積んだ）`,
    pushBlocked: (bytes, addresses) => `SP −${bytes}（積んだ。${addresses.join('・')} は書けなかった）`,
    pop: (bytes) => `SP +${bytes}（取り出した）`,
  },

  speed: {
    max: '最高速',
  },

  controls: {
    speed: '速度',
    historyPosition: '履歴の位置',
    goToLatest: '最新へ',
    recordHistory: '履歴を記録',
    recordHistoryTitle:
      '切ると、持っている履歴を消します（戻れなくなりますが、最高速が速くなります）。止まっているあいだだけ変えられます',
    status: '状態',
    totals: '累計',
    measuredSpeed: '実測の速度',
  },

  sampleSelect: {
    label: 'サンプル',
    edited: '（編集した内容）',
    choose: '選んで読み込む',
    confirm: 'サンプルの読み込みの確認',
    willLose: 'エディタの内容は失われます。',
    load: '読み込む',
    cancel: 'やめる',
  },

  source: {
    title: 'ソース',
    dirty: '未反映の変更あり',
    applied: 'ボードに反映済み',
    editorLabel: 'アセンブリのソース',
    errors: (count) => `アセンブルエラー: ${count} 件（ボードのプログラムは変わっていません）`,
    unknownLine: '行不明',
    line: (line) => `行 ${line}`,
    hint: '行番号をクリック、または F9: ブレークポイント ／ Ctrl+Enter（macOS は ⌘+Enter）: Assemble',
  },

  disassembly: {
    title: '逆アセンブル',
    truncated: 'PC の周辺だけを表示',
    breakpointFor: (address) => `0x${address} のブレークポイント`,
    unimplemented: '未実装',
    current: '（次に実行する命令）',
    columns: {
      breakpoint: 'ブレークポイント',
      pc: '実行位置',
      address: '番地',
      bytes: 'バイト',
      instruction: '命令',
      line: '行',
    },
  },

  flagPanel: {
    title: 'フラグ',
    changed: '（変化）',
  },

  registerPanel: {
    title: 'レジスタ',
    previous: (value) => `前の値: ${value}`,
    swapped: '（入れ替え）',
    changed: (previous) => `（変化。前の値 ${previous}）`,
    signed: (value) => `符号つき: ${value}`,
    columns: {
      name: '名前',
      hex: '16 進',
      dec: '10 進',
      bin: '2 進',
    },
    none: 'なし',
    to: 'から',
  },

  memoryPanel: {
    title: 'メモリ',
    address: '番地',
    go: '移動',
    jumpTo: (address) => `${address} へ移動`,
    follow: '読み書きした場所へ移動',
    watchWrites: '書き込みを監視',
    watchWritesTitle: 'この番地（空なら表示の先頭の番地）への書き込みのウォッチポイントを足す',
    watchAdded: (address) => `${address} への書き込みを監視します。`,
    watchDuplicate: (address) => `${address} への書き込みは、もう監視しています。`,
    watchDisabled: (address) => `${address} への書き込みのウォッチポイントは一覧にありますが、無効になっています。`,
    invalidAddress: '番地は 16 進数（0000〜FFFF）で入力してください。',
    contents: 'メモリの内容',
    columns: {
      address: '番地',
      region: '領域',
    },
    noAccess: 'メモリの読み書きなし',
    writes: '書き込みの前 → 後:',
  },

  stackPanel: {
    title: 'スタック',
    columns: {
      spPosition: 'SP の位置',
      position: '位置',
      address: '番地',
      value: '値（16bit）',
    },
    top: '（スタックの一番上）',
    wrapEdge: '番地の端（上が 0000 側、下が FFFF 側）',
    hint: '上ほど大きい番地。PUSH・CALL で SP は下へ、POP・RET で上へ動く。SP より下（薄い行）は、次に積む場所。',
  },

  terminal: {
    title: 'UART ターミナル',
    enterKey: 'Enter キー',
    newline: '受信した改行',
    newlineModes: {
      lf: 'LF で次の行、CR で行頭',
      cr: 'CR で改行（LF は無視）',
    },
    localEcho: 'ローカルエコー',
    breakTitle: 'UART へ Break を送る（ターミナルの中では Ctrl+C）',
    breakButton: 'Break（Ctrl+C）',
    clear: '画面を消去',
    output: 'UART の出力',
    input: 'UART への入力',
    queueTitle: 'CPU がまだ読み出していない入力',
    queue: '受信待ち',
    breakFlag: 'Break フラグ',
    breakSet: '1（立っている）',
    clickToType: '画面をクリックして入力。貼り付けもできます。',
    skipped: (count) =>
      `ASCII でない ${count} 文字は送りませんでした（UART へ送れるのは半角の英数字と記号だけです）。`,
  },

  ports: {
    hexWithBinary: (hex, binary) => `${hex}（${binary}）`,
  },

  led: {
    valueTitle: 'ポート 0x10 に最後に書かれた値',
    on: '点灯',
    off: '消灯',
  },

  dip: {
    title: 'DIP スイッチ',
    valueTitle: 'ポート 0x11 を読むと返る値',
    switchLabel: (bit) => `スイッチ ${bit}`,
  },

  sevenSegment: {
    title: '7 セグメント LED',
    ports: '0x12〜0x15',
    lastValue: (port, value) => `ポート 0x${port} に最後に書かれた値: ${value}`,
    digit: (position, description) => `左から ${position} 桁目: ${description}`,
  },

  urlNotice: {
    label: 'URL についての警告',
    codeUnsupportedVersion: 'この URL のコードは、この版の Z80 Lens では読めない形で書かれています。',
    codeTooLarge: 'この URL のコードは大きすぎるため、開きませんでした（展開した後の上限は 256 KiB）。',
    codeInvalid: 'この URL のコードを読めませんでした。壊れているか、途中で切れている可能性があります。',
    unknownSample: 'この URL が指定したサンプルはありません。',
    opened: (title) => `代わりに「${title}」を開きました。`,
    keptCurrent: 'エディタの内容は、そのままです。',
    sourceLabel: 'URL のソース',
    sourceInEditor: 'URL のソースをエディタに入れました。Assemble を押すと、ボードに載ります。',
    dismiss: '閉じる',
    confirmLabel: 'URL のソースを開く前の確認',
    willLose: 'URL のソースを開くと、エディタの内容は失われます。',
    open: '開く',
    cancel: 'やめる',
  },

  share: {
    button: 'URL をコピー',
    title: '今のソースを開く URL をコピーします。手を加えていないサンプルは、サンプルの名前で渡します。',
    copied: 'コピーしました',
    codeTooLarge: 'ソースが大きすぎるため、URL にできません（上限は UTF-8 で 256 KiB）。',
    shareFailed: 'このブラウザーでは URL を作れませんでした。',
    manual: '自動でコピーできませんでした。下の URL をコピーしてください。',
    urlLabel: '共有する URL',
    close: '閉じる',
  },
};

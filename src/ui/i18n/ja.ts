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
    H: 'ハーフキャリー（Half carry）: 下位 4 ビットからの桁上がり・桁借り（16bit の加算では下位 12 ビットから）',
    PV: 'パリティ / オーバーフロー（Parity / Overflow）',
    N: '減算（Add / Subtract）: 直前の演算が引き算',
    C: 'キャリー（Carry）: 最上位ビットからの桁上がり・桁借り',
  },

  statusItems: {
    IFF1: '割り込みの許可。1 のとき INT を受け付ける（EI で 1、DI と受け付けで 0）',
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
};

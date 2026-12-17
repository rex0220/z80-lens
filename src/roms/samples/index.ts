// プリセットのサンプルプログラム。
//
// 最初の 8 本は Phase 2 までに実装した命令だけで書いてある。「UART エコー（割り込み）」は Phase 4 で
// 足した（割り込みの命令を使う）。「流れ星キャッチ」は Stage 3a で足した（画面とキーを使う）。tests/roms/samples.test.ts が
// 「アセンブルが通る・未実装の命令に当たらない・説明どおりに動く」ことを確かめる。

import { arithmeticFlags } from './arithmetic-flags';
import { dipToLed } from './dip-to-led';
import { ledCounter } from './led-counter';
import { sevenSegmentCounter } from './seven-segment-counter';
import { shadowRegisters } from './shadow-registers';
import { stackSubroutine } from './stack-subroutine';
import { starCatch } from './star-catch';
import type { SampleProgram } from './types';
import { uartEcho } from './uart-echo';
import { uartEchoInterrupt } from './uart-echo-interrupt';
import { uartHello } from './uart-hello';

export type { LocalizedText, SampleProgram } from './types';

/** サンプルの一覧。やさしいものから順に並べてある（UI はこの順で表示する）。 */
export const SAMPLE_PROGRAMS: readonly SampleProgram[] = Object.freeze([
  ledCounter,
  dipToLed,
  arithmeticFlags,
  uartHello,
  uartEcho,
  stackSubroutine,
  sevenSegmentCounter,
  shadowRegisters,
  uartEchoInterrupt,
  starCatch,
]);

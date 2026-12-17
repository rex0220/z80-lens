// 画面の「サンプル」の選択に並べるプログラムの一覧（サンプル 10 本と BASIC）。
//
// サンプルの一覧（`SAMPLE_PROGRAMS`）は、サンプルに共通の検査（tests/roms/samples.test.ts）の対象。
// BASIC はそこに入れず、ここで最後に足す（BASIC の検査は tests/roms/tiny-basic.test.ts）。

import { TINY_BASIC } from './basic';
import { SAMPLE_PROGRAMS } from './samples';
import type { SampleProgram } from './samples';

/** 画面に並べる順の一覧。サンプルをやさしい順に並べ、最後に BASIC を置く。 */
export const PRESET_PROGRAMS: readonly SampleProgram[] = Object.freeze([...SAMPLE_PROGRAMS, TINY_BASIC]);

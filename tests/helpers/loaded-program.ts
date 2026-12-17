// テストで使う: 載っているプログラムのうち、アセンブルしたもの（docs/architecture.md S2c1-4 (a)）。

import type { AssembledLoadedProgram, LoadedProgram } from '../../src/ui/model/workbench';

/** 載っているのがアセンブルしたプログラムなら、それ。Intel HEX や、何も載っていなければ undefined。 */
export function assembledProgram(program: LoadedProgram | undefined): AssembledLoadedProgram | undefined {
  return program?.kind === 'assembly' ? program : undefined;
}

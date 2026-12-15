import { describe, expect, it } from 'vitest';
import { listZexTests, loadZexdocBinary, runCpmProgram } from './harness';

// ZEXDOC の 67 件を、1 件ずつ実行する。`npm run test:zexdoc` で動かす
// （時間がかかるので、既定の `npm run test` には入っていない）。
//
// ZEXDOC は、命令を次々に条件を変えて実行し、結果の CRC を、実機で得た値と比べる。
// 合えば `OK`、違えば `ERROR **** crc expected:xxxxxxxx found:yyyyyyyy` を出力する。

const binary = loadZexdocBinary();

// 1 件の検査で実行する命令数の上限。CPU の誤りで止まらなくなったときにも戻ってくるため
// （テストの時間切れ（testTimeout）では、同期で回り続ける処理を止められない）。
// いちばん多い検査（`aluop a,<b,c,d,e,h,l,(hl),a>`）は 2,461,064,641 命令（P4-13 で実測）で、その約 2 倍。
const MAX_INSTRUCTIONS = 5_000_000_000;

describe('ZEXDOC', () => {
  it.each(listZexTests(binary))('$name', ({ index, name }) => {
    const result = runCpmProgram(binary, { only: index, maxInstructions: MAX_INSTRUCTIONS });

    // 途中で止まった場合は、理由と場所が分かるように、まとめて比べる。
    expect({
      stop: result.stop,
      unimplemented: result.unimplemented,
      output: result.output,
    }).toEqual({
      stop: 'completed',
      unimplemented: undefined,
      output: `Z80 instruction exerciser\n\r${name.padEnd(30, '.')}  OK\n\rTests complete`,
    });
  });
});

import { describe, expect, it } from 'vitest';
import { listZexTests, loadZexdocBinary, runCpmProgram } from './harness';

// ZEXDOC の 67 件を、1 件ずつ実行する。`npm run test:zexdoc` で動かす
// （時間がかかるので、既定の `npm run test` には入っていない）。
//
// ZEXDOC は、命令を次々に条件を変えて実行し、結果の CRC を、実機で得た値と比べる。
// 合えば `OK`、違えば `ERROR **** crc expected:xxxxxxxx found:yyyyyyyy` を出力する。

const binary = loadZexdocBinary();

describe('ZEXDOC', () => {
  it.each(listZexTests(binary))('$name', ({ index, name }) => {
    const result = runCpmProgram(binary, { only: index });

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

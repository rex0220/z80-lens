import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  CPM_LOAD_ADDRESS,
  findTestTable,
  listZexTests,
  loadZexdocBinary,
  runCpmProgram,
} from './harness';

// ここは、ハーネス（CP/M の代わり）と、ZEXDOC のファイルそのものの確認。既定の `npm run test` で動く。
// ZEXDOC の検査の本体（時間がかかる）は zexdoc.run.ts にあり、`npm run test:zexdoc` で動かす。

/** CP/M 用の小さなプログラム（0x0100 から置かれる）を、機械語で書く。 */
function program(...bytes: number[]): Uint8Array {
  return Uint8Array.from(bytes);
}

function text(value: string): number[] {
  return [...value].map((character) => character.charCodeAt(0));
}

describe('runCpmProgram: BDOS の代わり', () => {
  it('C = 9 は DE からの文字列（$ の手前まで）、C = 2 は E の 1 文字を出力する', () => {
    const result = runCpmProgram(
      program(
        0x0E, 0x09, //       0100 LD C,9
        0x11, 0x12, 0x01, // 0102 LD DE,0x0112
        0xCD, 0x05, 0x00, // 0105 CALL 5
        0x0E, 0x02, //       0108 LD C,2
        0x1E, 0x21, //       010A LD E,'!'
        0xCD, 0x05, 0x00, // 010C CALL 5
        0xC3, 0x00, 0x00, // 010F JP 0
        ...text('HI$XX'), // 0112
      ),
    );

    expect(result.output).toBe('HI!');
    expect(result.stop).toBe('completed');
    expect(result.pc).toBe(0x0000);
    // LD, LD, CALL, RET, LD, LD, CALL, RET, JP
    expect(result.instructions).toBe(9);
    expect(result.tStates).toBe(7 + 10 + 17 + 10 + 7 + 7 + 17 + 10 + 10);
    expect(result.unimplemented).toBeUndefined();
  });

  it('それ以外の機能は、何も出力せずに戻る', () => {
    const result = runCpmProgram(
      program(
        0x0E, 0x01, //       LD C,1（コンソール入力）
        0x1E, 0x41, //       LD E,'A'
        0xCD, 0x05, 0x00, // CALL 5
        0xC3, 0x00, 0x00, // JP 0
      ),
    );
    expect(result.output).toBe('');
    expect(result.stop).toBe('completed');
  });

  it('BDOS から戻った後、レジスタとスタックは呼ぶ前のまま', () => {
    // 呼ぶ前に積んだ値を、戻った後に取り出して出力する
    const result = runCpmProgram(
      program(
        0x21, 0x42, 0x41, // LD HL,0x4142
        0xE5, //             PUSH HL
        0x0E, 0x02, //       LD C,2
        0x1E, 0x2D, //       LD E,'-'
        0xCD, 0x05, 0x00, // CALL 5
        0xD1, //             POP DE      ; E = 0x42 'B'
        0xCD, 0x05, 0x00, // CALL 5
        0x5A, //             LD E,D      ; E = 0x41 'A'
        0xCD, 0x05, 0x00, // CALL 5
        0xC3, 0x00, 0x00, // JP 0
      ),
    );
    expect(result.output).toBe('-BA');
  });

  it('0x0006 には、使えるメモリの終わり（0xF000）が置いてある', () => {
    const result = runCpmProgram(
      program(
        0x2A, 0x06, 0x00, // LD HL,(6)
        0x0E, 0x02, //       LD C,2
        0x5C, //             LD E,H
        0xCD, 0x05, 0x00, // CALL 5
        0x5D, //             LD E,L
        0xCD, 0x05, 0x00, // CALL 5
        0xC3, 0x00, 0x00, // JP 0
      ),
    );
    expect([...result.output].map((character) => character.charCodeAt(0))).toEqual([0xF0, 0x00]);
  });

  it('$ の無い文字列は、メモリを 1 周したところで打ち切る（止まらなくならない）', () => {
    // プログラムの中に 0x24（$）を置かない。メモリのほかの場所は 0x00。
    const result = runCpmProgram(
      program(
        0x0E, 0x09, //       LD C,9
        0x11, 0x00, 0x80, // LD DE,0x8000
        0xCD, 0x05, 0x00, // CALL 5
        0xC3, 0x00, 0x00, // JP 0
      ),
    );
    expect(result.output).toHaveLength(0x10000);
    expect(result.stop).toBe('completed');
  });

  it('出力が長くても（$ の無い文字列を 3 回。192KB）、終わった結果を返す', () => {
    const result = runCpmProgram(
      program(
        0x0E, 0x09, //       LD C,9
        0x11, 0x00, 0x80, // LD DE,0x8000
        0xCD, 0x05, 0x00, // CALL 5
        0xCD, 0x05, 0x00, // CALL 5
        0xCD, 0x05, 0x00, // CALL 5
        0xC3, 0x00, 0x00, // JP 0
      ),
      { maxInstructions: 20 },
    );
    expect(result.stop).toBe('completed');
    expect(result.output).toHaveLength(3 * 0x10000);
    // 分けて変換した境目でも、文字の並びは変わらない（メモリは 0x00 で、プログラムの範囲だけ違う）
    expect(result.output.slice(0x10000, 0x10000 + 0x100)).toBe(result.output.slice(0, 0x100));
  });
});

describe('runCpmProgram: 止まる理由', () => {
  it('HALT で止まる', () => {
    const result = runCpmProgram(program(0x00, 0x76, 0x00));
    expect(result).toMatchObject({ stop: 'halted', pc: 0x0102, instructions: 2, tStates: 8 });
  });

  it('未実装の命令で止まり、そのバイト列を返す', () => {
    // ED 0x00 は、どの Phase でも命令ではない
    const result = runCpmProgram(program(0x00, 0xED, 0x00));
    expect(result).toMatchObject({
      stop: 'unimplemented',
      pc: 0x0101,
      instructions: 1,
      unimplemented: [0xED, 0x00],
    });
  });

  it('命令数の上限で止まる', () => {
    const loop = program(0xC3, 0x00, 0x01); // JP 0x0100
    expect(runCpmProgram(loop, { maxInstructions: 1000 })).toMatchObject({
      stop: 'limit',
      pc: 0x0100,
      instructions: 1000,
      tStates: 10_000,
    });
    expect(runCpmProgram(loop, { maxInstructions: 0 })).toMatchObject({ stop: 'limit', instructions: 0 });
  });

  it('上限ちょうどで終わるプログラムは、終わったことになる', () => {
    const result = runCpmProgram(program(0x00, 0xC3, 0x00, 0x00), { maxInstructions: 2 });
    expect(result).toMatchObject({ stop: 'completed', instructions: 2 });
  });

  it('出力が文字数の上限を越えたら、命令数の上限より先に止まり、上限までの出力を返す', () => {
    // $ の無い文字列（1 回で 65,536 文字）を出力し続ける。
    const loop = program(
      0x0E, 0x09, //       LD C,9
      0x11, 0x00, 0x80, // LD DE,0x8000
      0xCD, 0x05, 0x00, // CALL 5
      0x18, 0xFB, //       JR -5（CALL 5 へ）
    );
    const result = runCpmProgram(loop, { maxInstructions: 1_000_000, maxOutput: 100_000 });
    // LD・LD・CALL（65,536 文字）・RET・JR・CALL の後、2 回目の BDOS の出力の途中で上限を越える。
    expect(result).toMatchObject({ stop: 'output-limit', pc: 0x0005, instructions: 6 });
    expect(result.output).toHaveLength(100_000);
  });

  it('出力が上限ちょうどなら止まらず、1 文字でも越えたら止まる', () => {
    const twoCharacters = program(
      0x0E, 0x02, //       LD C,2
      0x1E, 0x41, //       LD E,'A'
      0xCD, 0x05, 0x00, // CALL 5
      0xCD, 0x05, 0x00, // CALL 5
      0xC3, 0x00, 0x00, // JP 0
    );
    expect(runCpmProgram(twoCharacters, { maxOutput: 2 })).toMatchObject({ stop: 'completed', output: 'AA' });
    expect(runCpmProgram(twoCharacters, { maxOutput: 1 })).toMatchObject({ stop: 'output-limit', output: 'A' });
    expect(runCpmProgram(twoCharacters, { maxOutput: 0 })).toMatchObject({ stop: 'output-limit', output: '' });
  });
});

describe('ZEXDOC のファイル', () => {
  const binary = loadZexdocBinary();

  it('入手したままの内容（大きさと SHA-256 が、README に書いたものと同じ）', () => {
    expect(binary).toHaveLength(8704);
    expect(createHash('sha256').update(binary).digest('hex')).toBe(
      '34923a7ed82285d3038b2d54bd64899e12173eebb61f9d07b4fc72e78af2ae8f',
    );
  });

  it('検査は 67 件。一覧は、ソース（zexdoc.z80）の並びと同じ', () => {
    const tests = listZexTests(binary);
    expect(tests.map(({ index }) => index)).toEqual(Array.from({ length: 67 }, (_, index) => index));
    expect(tests.map(({ name }) => name)).toEqual([
      '<adc,sbc> hl,<bc,de,hl,sp>',
      'add hl,<bc,de,hl,sp>',
      'add ix,<bc,de,ix,sp>',
      'add iy,<bc,de,iy,sp>',
      'aluop a,nn',
      'aluop a,<b,c,d,e,h,l,(hl),a>',
      'aluop a,<ixh,ixl,iyh,iyl>',
      'aluop a,(<ix,iy>+1)',
      'bit n,(<ix,iy>+1)',
      'bit n,<b,c,d,e,h,l,(hl),a>',
      'cpd<r>',
      'cpi<r>',
      '<daa,cpl,scf,ccf>',
      '<inc,dec> a',
      '<inc,dec> b',
      '<inc,dec> bc',
      '<inc,dec> c',
      '<inc,dec> d',
      '<inc,dec> de',
      '<inc,dec> e',
      '<inc,dec> h',
      '<inc,dec> hl',
      '<inc,dec> ix',
      '<inc,dec> iy',
      '<inc,dec> l',
      '<inc,dec> (hl)',
      '<inc,dec> sp',
      '<inc,dec> (<ix,iy>+1)',
      '<inc,dec> ixh',
      '<inc,dec> ixl',
      '<inc,dec> iyh',
      '<inc,dec> iyl',
      'ld <bc,de>,(nnnn)',
      'ld hl,(nnnn)',
      'ld sp,(nnnn)',
      'ld <ix,iy>,(nnnn)',
      'ld (nnnn),<bc,de>',
      'ld (nnnn),hl',
      'ld (nnnn),sp',
      'ld (nnnn),<ix,iy>',
      'ld <bc,de,hl,sp>,nnnn',
      'ld <ix,iy>,nnnn',
      'ld a,<(bc),(de)>',
      'ld <b,c,d,e,h,l,(hl),a>,nn',
      'ld (<ix,iy>+1),nn',
      'ld <b,c,d,e>,(<ix,iy>+1)',
      'ld <h,l>,(<ix,iy>+1)',
      'ld a,(<ix,iy>+1)',
      'ld <ixh,ixl,iyh,iyl>,nn',
      'ld <bcdehla>,<bcdehla>',
      'ld <bcdexya>,<bcdexya>',
      'ld a,(nnnn) / ld (nnnn),a',
      'ldd<r> (1)',
      'ldd<r> (2)',
      'ldi<r> (1)',
      'ldi<r> (2)',
      'neg',
      '<rrd,rld>',
      '<rlca,rrca,rla,rra>',
      'shf/rot (<ix,iy>+1)',
      'shf/rot <b,c,d,e,h,l,(hl),a>',
      '<set,res> n,<bcdehl(hl)a>',
      '<set,res> n,(<ix,iy>+1)',
      'ld (<ix,iy>+1),<b,c,d,e>',
      'ld (<ix,iy>+1),<h,l>',
      'ld (<ix,iy>+1),a',
      'ld (<bc,de>),a',
    ]);
  });

  it('検査の記述は、どれもプログラムの中にあり、互いに違う場所にある', () => {
    const tests = listZexTests(binary);
    const end = CPM_LOAD_ADDRESS + binary.length;
    for (const { name, descriptor } of tests) {
      expect(descriptor, name).toBeGreaterThan(findTestTable(binary));
      expect(descriptor, name).toBeLessThan(end);
    }
    expect(new Set(tests.map(({ descriptor }) => descriptor)).size).toBe(67);
  });

  it('始めに、あいさつを出力する', () => {
    const result = runCpmProgram(binary, { maxInstructions: 30 });
    expect(result.output).toBe('Z80 instruction exerciser\n\r');
    expect(result.stop).toBe('limit');
  });

  it('ZEXDOC でないプログラムから、検査の一覧は読めない', () => {
    expect(() => findTestTable(program(0x00, 0x00, 0x00))).toThrow(/Is this the ZEXDOC binary/);
    expect(() => listZexTests(program(0xC3, 0x03, 0x01, 0x00))).toThrow(/Is this the ZEXDOC binary/);
    expect(() => runCpmProgram(program(0x76), { only: 0 })).toThrow(/Is this the ZEXDOC binary/);
  });

  it('一覧に無い番号は、例外にする', () => {
    expect(() => runCpmProgram(binary, { only: 67 })).toThrow(/No such test: 67/);
    expect(() => runCpmProgram(binary, { only: -1 })).toThrow(/No such test: -1/);
  });
});

// Stage 3c: CP/M モードの BDOS の呼び出し（`CALL 0x0005`）を見分ける（docs/architecture.md S3c-4）。

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Board } from '../../src/core';
import type { BoardMode } from '../../src/core';
import { BDOS_ENTRY, BDOS_FUNCTIONS, explainStep } from '../../src/explain';
import type { StepExplanation } from '../../src/explain';

/** プログラムを 0x0100 に置いて `steps` 命令を進める。最後の命令の結果と、その後の CPU。 */
function runLast(mode: BoardMode, bytes: readonly number[], steps: number) {
  const board = new Board({ mode });
  board.loadProgram({ entry: 0x0100, segments: [{ address: 0x0100, bytes }] });
  let step = board.step();
  for (let count = 1; count < steps; count++) {
    step = board.step();
  }
  return { step, after: board.cpu.getState() };
}

/** `steps` 命令を進め、最後の命令を、`explainAs` のモードで解説する。 */
function explainLast(mode: BoardMode, bytes: readonly number[], steps: number, explainAs: BoardMode = mode): StepExplanation {
  const { step, after } = runLast(mode, bytes, steps);
  return explainStep(step, after, explainAs);
}

/** `steps` 命令を進め、最後の命令を、モードを渡さずに解説する（`explainStep` の 3 つ目の引数を省く）。 */
function explainLastWithoutMode(mode: BoardMode, bytes: readonly number[], steps: number): StepExplanation {
  const { step, after } = runLast(mode, bytes, steps);
  return explainStep(step, after);
}

/** `LD C,n` / `CALL nn`。 */
function call(number: number, target = 0x0005): number[] {
  return [0x0E, number, 0xCD, target & 0xFF, target >> 8];
}

describe('BDOS の機能の一覧', () => {
  it('入口は 0x0005', () => {
    expect(BDOS_ENTRY).toBe(0x0005);
  });

  it('Z80 Lens DOS の振り分け（os/cpm/src/bdos.c）と、同じ番号・同じ名前', () => {
    const source = readFileSync(new URL('../../os/cpm/src/bdos.c', import.meta.url), 'utf8');
    const cases = [...source.matchAll(/^ {4}case (\d+): \/\* (.+) \*\/$/gm)].map(([, number, name]) => [
      Number(number),
      // README の表（と、ここ）は、`Search First`・`Search Next` と書く。
      (name ?? '').replace('Search for ', 'Search '),
    ]);
    expect(cases).toHaveLength(21);
    expect([...BDOS_FUNCTIONS]).toEqual(cases);
  });
});

describe('explainStep: BDOS の呼び出し', () => {
  it.each([...BDOS_FUNCTIONS])('CP/M モードの CALL 0x0005（C = %i）は、%s', (number, name) => {
    const explanation = explainLast('cpm', call(number), 2);
    expect(explanation.instruction?.text).toBe('CALL 0x0005');
    expect(explanation.instruction?.bdos).toEqual({ number, name });
  });

  it.each([3, 4, 5, 7, 8, 24, 27, 33, 40, 0xFF])('Z80 Lens DOS に無い番号（C = %i）は、名前が無い', (number) => {
    expect(explainLast('cpm', call(number), 2).instruction?.bdos).toEqual({ number, name: undefined });
  });

  it('番号は、C の 8 ビット（B は関係ない）', () => {
    // LD BC,0x1209 / CALL 0x0005
    expect(explainLast('cpm', [0x01, 0x09, 0x12, 0xCD, 0x05, 0x00], 2).instruction?.bdos).toEqual({
      number: 9,
      name: 'Print String',
    });
  });

  it('標準モード（モードを渡さないときも）では、見分けない', () => {
    expect(explainLast('standard', call(9), 2).instruction?.bdos).toBeUndefined();
    // モードを渡さなければ、標準モード（ボードが CP/M モードでも）。
    expect(explainLastWithoutMode('standard', call(9), 2).instruction?.bdos).toBeUndefined();
    expect(explainLastWithoutMode('cpm', call(9), 2).instruction?.bdos).toBeUndefined();
    expect(explainLastWithoutMode('cpm', call(9), 2)).toEqual(explainLast('cpm', call(9), 2, 'standard'));
    expect(explainLastWithoutMode('cpm', call(0xFF), 2).instruction?.bdos).toBeUndefined();
    // 決めるのは、解説に渡したモード（ボードではない）。
    expect(explainLast('cpm', call(9), 2, 'standard').instruction?.bdos).toBeUndefined();
    expect(explainLast('standard', call(9), 2, 'cpm').instruction?.bdos).toEqual({ number: 9, name: 'Print String' });
  });

  it.each([0x0000, 0x0004, 0x0006, 0x0105, 0x0500, 0xD000])('ほかの番地への CALL（0x%s）は、BDOS ではない', (target) => {
    expect(explainLast('cpm', call(9, target), 2).instruction?.bdos).toBeUndefined();
  });

  it('条件付きの CALL は、呼んだときだけ', () => {
    // LD C,9 / XOR A（Z = 1） / CALL Z,0x0005
    const taken = explainLast('cpm', [0x0E, 0x09, 0xAF, 0xCC, 0x05, 0x00], 3);
    expect(taken.instruction?.branch).toMatchObject({ taken: true, target: 0x0005 });
    expect(taken.instruction?.bdos).toEqual({ number: 9, name: 'Print String' });
    // LD C,9 / XOR A（Z = 1） / CALL NZ,0x0005
    const notTaken = explainLast('cpm', [0x0E, 0x09, 0xAF, 0xC4, 0x05, 0x00], 3);
    expect(notTaken.instruction?.branch).toMatchObject({ taken: false });
    expect(notTaken.instruction?.bdos).toBeUndefined();
  });

  it('CALL でない命令（JP 0x0005・JP (HL)・RET で 0x0005 へ・LD C,n）は、BDOS ではない', () => {
    // LD C,9 / JP 0x0005
    expect(explainLast('cpm', [0x0E, 0x09, 0xC3, 0x05, 0x00], 2).instruction?.bdos).toBeUndefined();
    // LD C,9 / LD HL,0x0005 / JP (HL)
    expect(explainLast('cpm', [0x0E, 0x09, 0x21, 0x05, 0x00, 0xE9], 3).instruction?.bdos).toBeUndefined();
    // LD C,9 / LD HL,0x0005 / PUSH HL / RET
    const ret = explainLast('cpm', [0x0E, 0x09, 0x21, 0x05, 0x00, 0xE5, 0xC9], 4);
    expect(ret.instruction?.branch).toMatchObject({ taken: true, target: 0x0005 });
    expect(ret.instruction?.bdos).toBeUndefined();
    expect(explainLast('cpm', call(9), 1).instruction?.bdos).toBeUndefined();
  });

  it('BDOS の呼び出しでも、ほかの説明（戻り先を積む・PC）は、ふつうの CALL と同じ', () => {
    const { instruction: bdos, ...rest } = explainLast('cpm', call(9), 2);
    const { instruction: plain, ...restPlain } = explainLast('cpm', call(9), 2, 'standard');
    expect({ ...bdos, bdos: undefined }).toEqual(plain);
    // 番地の領域は、モードで答えが変わる（CP/M モードは、すべて RAM）ので、領域の名前を除いて比べる。
    const withoutAreas = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (key, inner: unknown) => (key === 'area' ? undefined : inner)));
    expect(withoutAreas(rest)).toEqual(withoutAreas(restPlain));
  });
});

import { describe, expect, it } from 'vitest';
import { createMainOpcodeTable } from '../../../../src/core/cpu/instructions/index';
import { executeOne, expectedAfter } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';

// 割り込みを制御する命令: DI / EI
//
// いまは、IFF1 / IFF2 を書き換えるだけ（割り込みの受け付けは、Phase 4 のステップ 5）。

const DI = 0xF3;
const EI = 0xFB;

describe('割り込みの制御: オペコードの割り当て', () => {
  it('0xF3 は DI、0xFB は EI', () => {
    const table = createMainOpcodeTable();
    expect(table.lookup(DI)?.mnemonic).toBe('DI');
    expect(table.lookup(EI)?.mnemonic).toBe('EI');
  });
});

describe('DI / EI', () => {
  it.each([
    { name: 'DI', opcode: DI, before: true, after: false },
    { name: 'EI', opcode: EI, before: false, after: true },
  ])(
    '$name: IFF1 と IFF2 を $after にする。ほかは何も変えない。1 バイト、4 T ステート',
    ({ opcode, before: initial, after: expected }) => {
      for (const flags of [0x00, 0xFF]) {
        const { before, after, result } = executeOne({
          program: [opcode],
          state: { IFF1: initial, IFF2: initial, F: flags },
        });

        expect(after).toEqual(expectedAfter(before, 1, { IFF1: expected, IFF2: expected }));
        expect(result.tStates).toBe(4);
        expect(result.bytes).toEqual([opcode]);
        expect(result.changedFlags).toBe(0);
        expect(result.stateChanges.map(({ key }) => key)).toEqual(['PC', 'R', 'IFF1', 'IFF2']);
        expect(result.memoryReads).toEqual([{ address: 0x0000, value: opcode, kind: 'fetch' }]);
        expect(result.memoryWrites).toEqual([]);
        expect(result.ioEvents).toEqual([]);
      }
    },
  );

  it('2 つのフリップフロップが食い違っていても、両方をそろえる', () => {
    const di = executeOne({ program: [DI], state: { IFF1: false, IFF2: true } });
    expect([di.after.IFF1, di.after.IFF2]).toEqual([false, false]);
    const di2 = executeOne({ program: [DI], state: { IFF1: true, IFF2: false } });
    expect([di2.after.IFF1, di2.after.IFF2]).toEqual([false, false]);

    const ei = executeOne({ program: [EI], state: { IFF1: false, IFF2: true } });
    expect([ei.after.IFF1, ei.after.IFF2]).toEqual([true, true]);
    const ei2 = executeOne({ program: [EI], state: { IFF1: true, IFF2: false } });
    expect([ei2.after.IFF1, ei2.after.IFF2]).toEqual([true, true]);
  });

  it('もともとその状態なら、変化は PC と R だけ', () => {
    const di = executeOne({ program: [DI], state: { IFF1: false, IFF2: false } });
    expect(di.result.stateChanges.map(({ key }) => key)).toEqual(['PC', 'R']);
    const ei = executeOne({ program: [EI], state: { IFF1: true, IFF2: true } });
    expect(ei.result.stateChanges.map(({ key }) => key)).toEqual(['PC', 'R']);
  });

  it('リセット直後は割り込み禁止（IFF1 = IFF2 = 0）。EI → DI で、許可してから禁止に戻る', () => {
    const machine = createTestMachine({ program: [EI, 0x00, DI, 0x76] });
    expect([machine.state().IFF1, machine.state().IFF2]).toEqual([false, false]);

    machine.step();
    expect([machine.state().IFF1, machine.state().IFF2]).toEqual([true, true]);
    machine.step();
    expect([machine.state().IFF1, machine.state().IFF2]).toEqual([true, true]);
    machine.step();
    expect([machine.state().IFF1, machine.state().IFF2]).toEqual([false, false]);
  });

  it('割り込みの受け付けは、まだ無い: EI の後も、命令は順に実行される', () => {
    const machine = createTestMachine({
      program: [
        EI, //         EI
        0x3E, 0x12, // LD A,0x12
        0x76, //       HALT
      ],
    });
    const summary = machine.runUntilHalt();

    expect(summary.steps).toBe(3);
    expect(machine.state().A).toBe(0x12);
    expect(machine.state().PC).toBe(0x0004);
    expect(machine.state().halted).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { MappedMemory, PortIOBus, Z80Cpu } from '../../../../src/core';
import { createMainOpcodeTable } from '../../../../src/core/cpu/instructions/index';
import { executeOne, expectedAfter } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';

describe('I/O: オペコードの割り当て', () => {
  const table = createMainOpcodeTable();

  it('0xDB は IN A,(n)、0xD3 は OUT (n),A', () => {
    expect(table.lookup(0xDB)?.mnemonic).toBe('IN A,(n)');
    expect(table.lookup(0xD3)?.mnemonic).toBe('OUT (n),A');
  });
});

describe('IN A,(n)', () => {
  it('ポート n の値を A へ読み、PC が 2 進み、11 T ステート', () => {
    const machine = createTestMachine({ program: [0xDB, 0x11], state: { A: 0x00, F: 0x00 } });
    machine.ioDevice.setInput(0x11, 0x5A);
    const before = machine.state();

    const result = machine.step();

    expect(machine.state()).toEqual(expectedAfter(before, 2, { A: 0x5A }));
    expect(result.tStates).toBe(11);
    expect(result.bytes).toEqual([0xDB, 0x11]);
    expect(result.ioEvents).toEqual([{ direction: 'in', port: 0x11, value: 0x5A }]);
    expect(machine.ioDevice.reads).toEqual([0x11]);
    expect(machine.ioDevice.writes).toEqual([]);
    // メモリへのアクセスは命令の取り出しだけ
    expect(result.memoryReads).toEqual([
      { address: 0x0000, value: 0xDB, kind: 'fetch' },
      { address: 0x0001, value: 0x11, kind: 'fetch' },
    ]);
    expect(result.memoryWrites).toEqual([]);
  });

  it('フラグを変えない（0x00 を読んでも Z は立たない）', () => {
    for (const flags of [0x00, 0xFF]) {
      for (const input of [0x00, 0x80, 0xFF]) {
        const machine = createTestMachine({ program: [0xDB, 0x20], state: { F: flags } });
        machine.ioDevice.setInput(0x20, input);
        const result = machine.step();
        expect(machine.state().A).toBe(input);
        expect(machine.state().F).toBe(flags);
        expect(result.changedFlags).toBe(0x00);
      }
    }
  });

  it('ポート番号は即値 n だけで決まり、A の値は関係しない', () => {
    const machine = createTestMachine({ program: [0xDB, 0x34], state: { A: 0x12 } });
    machine.ioDevice.setInput(0x34, 0x77);
    machine.ioDevice.setInput(0x12, 0x99);

    machine.step();

    expect(machine.state().A).toBe(0x77);
    expect(machine.ioDevice.reads).toEqual([0x34]);
  });

  it('ポートの両端（0x00 と 0xFF）から読める', () => {
    const machine = createTestMachine({ program: [0xDB, 0x00, 0x47, 0xDB, 0xFF, 0x76] });
    machine.ioDevice.setInput(0x00, 0x11);
    machine.ioDevice.setInput(0xFF, 0x22);

    machine.runUntilHalt();

    expect(machine.state().B).toBe(0x11); // LD B,A で退避した 1 回目の値
    expect(machine.state().A).toBe(0x22);
    expect(machine.ioDevice.reads).toEqual([0x00, 0xFF]);
  });

  it('デバイスの無いポートからは 0xFF を読む', () => {
    const memory = new MappedMemory([{ start: 0x0000, size: 0x10000, kind: 'ram' }]);
    memory.load(0x0000, [0xDB, 0x20]);
    const cpu = new Z80Cpu(memory, new PortIOBus());
    cpu.setState({ A: 0x00 });

    const result = cpu.step();

    expect(cpu.getState().A).toBe(0xFF);
    expect(result.ioEvents).toEqual([{ direction: 'in', port: 0x20, value: 0xFF }]);
  });
});

describe('OUT (n),A', () => {
  it('A の値をポート n へ書き、PC が 2 進み、11 T ステート', () => {
    const { machine, before, after, result } = executeOne({ program: [0xD3, 0x10] });

    // レジスタは何も変わらない
    expect(after).toEqual(expectedAfter(before, 2));
    expect(result.tStates).toBe(11);
    expect(result.bytes).toEqual([0xD3, 0x10]);
    expect(result.ioEvents).toEqual([{ direction: 'out', port: 0x10, value: 0xA5 }]);
    expect(machine.ioDevice.writes).toEqual([{ port: 0x10, value: 0xA5 }]);
    expect(machine.ioDevice.reads).toEqual([]);
    expect(result.memoryWrites).toEqual([]);
  });

  it('フラグを変えない', () => {
    for (const flags of [0x00, 0xFF]) {
      const { after, result } = executeOne({ program: [0xD3, 0x10], state: { F: flags } });
      expect(after.F).toBe(flags);
      expect(result.changedFlags).toBe(0x00);
    }
  });

  it('ポート番号は即値 n だけで決まり、A の値は関係しない', () => {
    const { machine } = executeOne({ program: [0xD3, 0x34], state: { A: 0x12 } });
    expect(machine.ioDevice.writes).toEqual([{ port: 0x34, value: 0x12 }]);
  });

  it('ポートの両端（0x00 と 0xFF）へ書ける', () => {
    const machine = createTestMachine({
      program: [0x3E, 0x41, 0xD3, 0x00, 0x3E, 0x42, 0xD3, 0xFF, 0x76],
    });
    machine.runUntilHalt();
    expect(machine.ioDevice.writes).toEqual([
      { port: 0x00, value: 0x41 },
      { port: 0xFF, value: 0x42 },
    ]);
  });

  it('デバイスの無いポートへ書いても何も起きない（記録には残る）', () => {
    const memory = new MappedMemory([{ start: 0x0000, size: 0x10000, kind: 'ram' }]);
    memory.load(0x0000, [0xD3, 0x20]);
    const cpu = new Z80Cpu(memory, new PortIOBus());

    const result = cpu.step();

    expect(result.status).toBe('executed');
    expect(result.ioEvents).toEqual([{ direction: 'out', port: 0x20, value: 0xFF }]);
  });
});

describe('I/O: 小さなプログラム', () => {
  it('DIP スイッチ（0x11）を読んで、そのまま LED（0x10）へ出す', () => {
    const machine = createTestMachine({
      program: [
        0xDB, 0x11, // IN A,(0x11)
        0xD3, 0x10, // OUT (0x10),A
        0x76, //       HALT
      ],
    });
    machine.ioDevice.setInput(0x11, 0b1010_0101);

    const summary = machine.runUntilHalt();

    expect(machine.ioDevice.writes).toEqual([{ port: 0x10, value: 0b1010_0101 }]);
    expect(summary.tStates).toBe(11 + 11 + 4);
  });

  it('1 回の step の ioEvents には、その命令の分だけが入る', () => {
    const machine = createTestMachine({ program: [0xDB, 0x11, 0xD3, 0x10, 0x00, 0x76] });
    machine.ioDevice.setInput(0x11, 0x3C);

    const results = machine.stepN(4);

    expect(results.map((result) => result.ioEvents)).toEqual([
      [{ direction: 'in', port: 0x11, value: 0x3C }],
      [{ direction: 'out', port: 0x10, value: 0x3C }],
      [], // NOP
      [], // HALT
    ]);
  });
});

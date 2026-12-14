// 分岐命令: JP / JR / DJNZ / CALL / RET / RST と、DD / FD の JP (IX) / JP (IY)
//
// どの命令もフラグを変えない。
//
// 条件付きの命令は、即値（飛び先 nn・変位 e）を条件によらず必ず読み飛ばす。
// JR cc / DJNZ / CALL cc / RET cc は、条件が成立したか否かで T ステート数が違う。

import { CONDITIONS, testCondition } from '../flags';
import type { OpcodeTable } from '../opcode-table';
import { getHL } from '../state';
import type { IndexRegister } from './operands';

export function registerJump(table: OpcodeTable): void {
  registerAbsoluteJump(table);
  registerRelativeJump(table);
  registerCall(table);
  registerReturn(table);
  registerRestart(table);
}

/** 変位バイト `e` を符号付き 8bit（-128〜+127）として読む。 */
function toSignedDisplacement(value: number): number {
  return value >= 0x80 ? value - 0x100 : value;
}

function registerAbsoluteJump(table: OpcodeTable): void {
  table.define(0xC3, 'JP nn', (cpu) => {
    cpu.state.PC = cpu.fetch16();
    return 10;
  });

  // JP cc,nn: `11 ccc 010`。成立・不成立にかかわらず 10 T ステート。
  for (const [code, condition] of CONDITIONS.entries()) {
    table.define(0xC2 | (code << 3), `JP ${condition},nn`, (cpu) => {
      const target = cpu.fetch16();
      if (testCondition(condition, cpu.state.F)) {
        cpu.state.PC = target;
      }
      return 10;
    });
  }

  // JP (HL): HL の値そのものへ飛ぶ。表記に括弧があるが、メモリは読まない。
  table.define(0xE9, 'JP (HL)', (cpu) => {
    cpu.state.PC = getHL(cpu.state);
    return 4;
  });
}

function registerRelativeJump(table: OpcodeTable): void {
  // JR e: 変位の基準は、変位バイトの次のアドレス（＝この命令の次の命令）。
  table.define(0x18, 'JR e', (cpu) => {
    const displacement = toSignedDisplacement(cpu.fetch8());
    cpu.state.PC = (cpu.state.PC + displacement) & 0xFFFF;
    return 12;
  });

  // JR cc,e: `00 1cc 000`。使える条件は NZ・Z・NC・C（コード 0〜3）だけ。
  for (const [code, condition] of CONDITIONS.slice(0, 4).entries()) {
    table.define(0x20 | (code << 3), `JR ${condition},e`, (cpu) => {
      const displacement = toSignedDisplacement(cpu.fetch8());
      if (testCondition(condition, cpu.state.F)) {
        cpu.state.PC = (cpu.state.PC + displacement) & 0xFFFF;
        return 12;
      }
      return 7;
    });
  }

  // DJNZ e: B を 1 減らし、0 でなければ相対ジャンプ。成立 13 / 不成立 8 T ステート。
  // B = 0x00 から始めると 0xFF になって成立するので、256 回まわる。
  table.define(0x10, 'DJNZ e', (cpu) => {
    const displacement = toSignedDisplacement(cpu.fetch8());
    cpu.state.B = (cpu.state.B - 1) & 0xFF;
    if (cpu.state.B !== 0) {
      cpu.state.PC = (cpu.state.PC + displacement) & 0xFFFF;
      return 13;
    }
    return 8;
  });
}

function registerCall(table: OpcodeTable): void {
  // CALL nn: 戻り先（この命令の次のアドレス）をスタックに積んでから飛ぶ。
  table.define(0xCD, 'CALL nn', (cpu) => {
    const target = cpu.fetch16();
    cpu.push16(cpu.state.PC);
    cpu.state.PC = target;
    return 17;
  });

  // CALL cc,nn: `11 ccc 100`。成立 17 / 不成立 10 T ステート。
  for (const [code, condition] of CONDITIONS.entries()) {
    table.define(0xC4 | (code << 3), `CALL ${condition},nn`, (cpu) => {
      const target = cpu.fetch16();
      if (testCondition(condition, cpu.state.F)) {
        cpu.push16(cpu.state.PC);
        cpu.state.PC = target;
        return 17;
      }
      return 10;
    });
  }
}

function registerReturn(table: OpcodeTable): void {
  table.define(0xC9, 'RET', (cpu) => {
    cpu.state.PC = cpu.pop16();
    return 10;
  });

  // RET cc: `11 ccc 000`。成立 11 / 不成立 5 T ステート。
  for (const [code, condition] of CONDITIONS.entries()) {
    table.define(0xC0 | (code << 3), `RET ${condition}`, (cpu) => {
      if (testCondition(condition, cpu.state.F)) {
        cpu.state.PC = cpu.pop16();
        return 11;
      }
      return 5;
    });
  }
}

function registerRestart(table: OpcodeTable): void {
  // RST p: `11 ttt 111`。1 バイトの CALL で、飛び先は p = ttt × 8（0x00, 0x08, …, 0x38）。
  for (let code = 0; code < 8; code++) {
    const target = code << 3;
    const label = target.toString(16).toUpperCase().padStart(2, '0');
    table.define(0xC7 | (code << 3), `RST 0x${label}`, (cpu) => {
      cpu.push16(cpu.state.PC);
      cpu.state.PC = target;
      return 11;
    });
  }
}

/**
 * `DD` / `FD` の表に、`JP (IX)` / `JP (IY)`（`DD E9` / `FD E9`）を登録する。8 T。
 *
 * `JP (HL)` と同じく、レジスタの値そのものへ飛ぶ（メモリは読まず、変位 `d` も無い）。
 */
export function registerJumpIndexed(table: OpcodeTable, index: IndexRegister): void {
  table.define(0xE9, `JP (${index.name})`, (cpu) => {
    cpu.state.PC = index.pair.get(cpu.state);
    return 8;
  });
}

import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { AssemblerAdapter } from '../../../src/assembler';
import { ja } from '../../../src/ui/i18n/ja';
import { Workbench } from '../../../src/ui/model/workbench';
import {
  buildRegisterChanges,
  buildRegisterGroups,
  swapKindOf,
} from '../../../src/ui/model/register-view';
import {
  buildAccessMap,
  buildWriteDetails,
} from '../../../src/ui/model/memory-access';
import { isDataAccess } from '../../../src/ui/model/memory-view';
import {
  buildStackMotion,
  buildStackRows,
  nextStackAnchor,
} from '../../../src/ui/model/stack-view';
import { FakeClock } from '../../helpers/fake-clock';

const FLAG_MASK = 0xD7;

async function setup(
  body: string,
  assembler: AssemblerAdapter = createAsm80Adapter(),
) {
  const clock = new FakeClock();
  const wb = new Workbench({ clock, assembler });
  const source = `        ORG 0x8000\n${body}\n`;

  expect((await wb.loadSource(source)).status).toBe('loaded');

  const step = (count: number): void => {
    for (let index = 0; index < count; index++) {
      wb.step();
    }
  };

  return { wb, clock, step, snapshot: wb.getSnapshot };
}

describe('算術境界値と表裏交換の履歴復元', () => {
  it.each([
    { a: 0x0F, op: 'ADD A,1', value: 0x10, flags: 0x10 },
    { a: 0x7F, op: 'ADD A,1', value: 0x80, flags: 0x94 },
    { a: 0x80, op: 'SUB 1', value: 0x7F, flags: 0x16 },
    { a: 0xFF, op: 'ADD A,1', value: 0x00, flags: 0x51 },
    { a: 0x00, op: 'SUB 1', value: 0xFF, flags: 0x93 },
    { a: 0x80, op: 'CP 1', value: 0x80, flags: 0x16 },
  ])(
    '$a / $op の結果が EX AF,AF\' の前後で復元される',
    async ({ a, op, value, flags }) => {
      const { wb, step, snapshot } = await setup(`
        LD A,${a}
        ${op}
        EX AF,AF'
        NOP
      `);

      step(2);
      const calculated = snapshot();

      expect(calculated.cpu.A).toBe(value);
      expect(calculated.cpu.F & FLAG_MASK).toBe(flags);

      step(2);
      wb.seekHistory(2);

      const restored = snapshot();

      expect(restored.cpu).toEqual(calculated.cpu);
      expect(restored.lastStep).toEqual(calculated.lastStep);
      expect(restored.totalTStates).toBe(calculated.totalTStates);
      expect(buildRegisterChanges(restored.lastStep)).toEqual(
        buildRegisterChanges(calculated.lastStep),
      );

      wb.step();

      expect(swapKindOf(snapshot().lastStep)).toBe('af');
      expect(snapshot().cpu.A_).toBe(value);
      expect(snapshot().cpu.F_ & FLAG_MASK).toBe(flags);

      wb.stepBack();

      expect(snapshot().cpu).toEqual(calculated.cpu);
      expect(snapshot().effect).not.toBe(restored.effect);
    },
  );

  it('Carry を保持する INC と EXX をまたいで BC の旧値を復元する', async () => {
    const { wb, step, snapshot } = await setup(`
        LD BC,0x7FFF
        SCF
        INC B
        EXX
        INC C
        EXX
    `);

    step(6);
    const latest = snapshot();

    wb.seekHistory(3);
    const s = snapshot();

    expect(s.cpu.B).toBe(0x80);
    expect(s.cpu.C).toBe(0xFF);
    expect(s.cpu.F & FLAG_MASK).toBe(0x95);

    const bc = buildRegisterGroups(s.cpu, s.lastStep, ja.registerGroups)
      .flatMap((group) => group.rows)
      .find((row) => row.label === 'BC');

    expect(bc).toMatchObject({
      value: 0x80FF,
      previous: 0x7FFF,
      changed: true,
      swapped: false,
    });

    wb.step();
    expect(swapKindOf(snapshot().lastStep)).toBe('main');
    expect(snapshot().cpu.B_).toBe(0x80);
    expect(snapshot().cpu.C_).toBe(0xFF);

    wb.goToLatest();
    expect(snapshot().cpu).toEqual(latest.cpu);
  });
});

describe('スタックの番地境界と ROM 保護の復元', () => {
  it.each([
    { sp: 0x4001, low: 0x3FFF, high: 0x4000, value: 0x1200 },
    { sp: 0x0001, low: 0xFFFF, high: 0x0000, value: 0x0034 },
    { sp: 0x0000, low: 0xFFFE, high: 0xFFFF, value: 0x1234 },
  ])(
    'SP=$sp の PUSH → POP → 巻き戻しで実メモリと表示が一致する',
    async ({ sp, low, high, value }) => {
      const { wb, step, snapshot } = await setup(`
        LD SP,${sp}
        LD BC,0x1234
        PUSH BC
        POP DE
      `);

      step(4);

      expect(snapshot().cpu.SP).toBe(sp);
      expect((snapshot().cpu.D << 8) | snapshot().cpu.E).toBe(value);
      expect(buildStackMotion(snapshot().lastStep)).toMatchObject({
        kind: 'pop',
        from: low,
        to: sp,
        bytes: 2,
      });

      wb.stepBack();
      const s = snapshot();
      const access = buildAccessMap(s.lastStep);
      const motion = buildStackMotion(s.lastStep);
      const details = buildWriteDetails(s.lastStep, ja.writeDetail);

      expect(s.cpu.SP).toBe(low);
      expect(motion?.kind).toBe('push');
      expect(motion?.bytes).toBe(2);

      // PUSH は上位バイトから書く。
      expect(details.map((entry) => entry.address)).toEqual([high, low]);
      expect(details.map((entry) => entry.newValue)).toEqual([0x12, 0x34]);

      const written = [low, high].filter((address) => address >= 0x4000);

      expect(motion?.addresses).toEqual(new Set(written));

      for (const address of [low, high]) {
        const writable = address >= 0x4000;
        expect(access.get(address)).toBe(writable ? 'write' : 'blocked');
        expect(isDataAccess(access.get(address))).toBe(true);

        if (!writable) {
          expect(wb.board.memory.peek(address)).toBe(0x00);
          expect(details.find((d) => d.address === address)?.text)
            .toContain('書けなかった');
        }
      }

      const rows = buildStackRows(
        (address) => wb.board.memory.peek(address),
        s.cpu.SP,
        nextStackAnchor(undefined, s.cpu.SP),
        access,
        motion,
      );

      expect(rows.filter((row) => row.mark === 'pushed')).toHaveLength(1);
      expect(rows.find((row) => row.position === 'sp')?.value).toBe(value);

      wb.stepBack();
      expect(wb.board.memory.peek(low)).toBe(0x00);
      expect(wb.board.memory.peek(high)).toBe(0x00);

      wb.goToLatest();
      expect((snapshot().cpu.D << 8) | snapshot().cpu.E).toBe(value);
    },
  );

  it('EX (SP),HL が FFFF/0000 をまたいでも積み降ろしと判定しない', async () => {
    const { wb, step, snapshot } = await setup(`
        LD SP,0xFFFF
        LD HL,0xABCD
        EX (SP),HL
        NOP
    `);

    step(4);
    wb.stepBack();

    const s = snapshot();

    expect(s.cpu.SP).toBe(0xFFFF);
    expect(s.cpu.H).toBe(0x00);
    expect(s.cpu.L).toBe(0x00);
    expect(buildStackMotion(s.lastStep)).toBeUndefined();
    expect(swapKindOf(s.lastStep)).toBeUndefined();

    expect(wb.board.memory.peek(0xFFFF)).toBe(0xCD);
    expect(wb.board.memory.peek(0x0000)).toBe(0x00);

    wb.stepBack();

    expect(snapshot().cpu.H).toBe(0xAB);
    expect(snapshot().cpu.L).toBe(0xCD);
    expect(wb.board.memory.peek(0xFFFF)).toBe(0x00);
  });

  it('RST 38h が SP=0000 から積んだ戻り先と演出を復元する', async () => {
    const { wb, step, snapshot } = await setup(`
        LD SP,0x0000
        RST 0x38
    `);

    step(2);
    const after = snapshot();

    expect(after.cpu.PC).toBe(0x0038);
    expect(after.cpu.SP).toBe(0xFFFE);
    expect(wb.board.memory.peek(0xFFFE)).toBe(0x04);
    expect(wb.board.memory.peek(0xFFFF)).toBe(0x80);
    expect(buildStackMotion(after.lastStep)?.kind).toBe('push');

    wb.stepBack();

    expect(snapshot().cpu.PC).toBe(0x8003);
    expect(snapshot().cpu.SP).toBe(0x0000);
    expect(wb.board.memory.peek(0xFFFF)).toBe(0x00);

    wb.step();

    expect(snapshot().cpu).toEqual(after.cpu);
    expect(snapshot().lastStep).toEqual(after.lastStep);
    expect(snapshot().effect).not.toBe(after.effect);
  });
});

describe('UART・Reset・非同期配置の複合境界', () => {
  it('満杯の FIFO、Break、破棄数を復元し、再送信せず Reset する', async () => {
    const { wb, step, snapshot } = await setup(`
        NOP
        IN A,(0x00)
        OUT (0x00),A
        LD (0x9000),A
    `);

    step(1);
    const capacity = snapshot().devices.uart.rxCapacity;

    expect(wb.typeText('A'.repeat(capacity) + 'B')).toMatchObject({
      sent: capacity,
      dropped: 1,
      refused: false,
    });

    expect(wb.sendBreak()).toBe(true);
    wb.toggleDipSwitch(7);
    step(3);

    const latest = snapshot();

    expect(latest.devices.uart).toMatchObject({
      rxCount: capacity - 1,
      rxDroppedCount: 2,
      breakDetected: true,
    });
    expect(latest.terminal.lines).toEqual(['A']);

    wb.seekHistory(0);

    expect(snapshot().devices.uart).toMatchObject({
      rxCount: 0,
      rxDroppedCount: 0,
      breakDetected: false,
    });
    expect(snapshot().devices.dip).toBe(0x00);

    wb.goToLatest();

    expect(snapshot().devices).toEqual(latest.devices);
    expect(snapshot().terminal).toBe(latest.terminal);

    wb.seekHistory(0);
    wb.reset();

    expect(snapshot().cpu.PC).toBe(0x8000);
    expect(snapshot().devices.dip).toBe(0x80);
    expect(wb.board.memory.peek(0x9000)).toBe(0x41);
    expect(snapshot().devices.uart).toMatchObject({
      rxCount: 0,
      rxDroppedCount: 0,
      breakDetected: false,
      rxInterruptEnabled: false,
    });
    expect(snapshot().terminal.lines).toEqual(['A']);
    expect(snapshot().history).toMatchObject({ length: 0, position: 0 });
    expect(snapshot().effect).toBeUndefined();
  });

  it('配置待ちに移動した位置を、重複セグメントによる失敗後も保持する', async () => {
    const real = createAsm80Adapter();
    let rejectPlacement = false;

    const assembler: AssemblerAdapter = {
      name: 'overlapping-after-navigation',
      async assemble(source) {
        const result = await real.assemble(source);
        if (!rejectPlacement || !result.ok) {
          return result;
        }
        const segments = [
          ...result.program.segments,
          ...result.program.segments,
        ];
        return { ok: true, program: { ...result.program, segments } };
      },
    };

    const { wb, step, snapshot } = await setup(`
        NOP
        INC A
        INC A
        HALT
    `, assembler);

    step(3);
    wb.seekHistory(0);
    rejectPlacement = true;

    const pending = wb.loadSource('        NOP\n');
    wb.seekHistory(2);

    const before = snapshot();
    expect((await pending).status).toBe('failed');

    expect(snapshot().history).toBe(before.history);
    expect(snapshot().cpu).toEqual(before.cpu);
    expect(snapshot().lastStep).toBe(before.lastStep);
    expect(snapshot().effect).toBe(before.effect);
    expect(snapshot().totalTStates).toBe(before.totalTStates);

    wb.goToLatest();
    expect(snapshot().history.position).toBe(3);
  });

  // M-2: 連続実行中の人の入力は、次のフレームを待たずに、その場で反映する。フレームにまとめるのは、
  // CPU の実行による更新だけ（docs/architecture.md P2-8.2、P3-12）。
  it('Run 中の再生が終わった後の入力は、その場で反映し、CPU の実行は次のフレームで 1 度に反映する', async () => {
    const { wb, clock, step, snapshot } = await setup(`
        NOP
        INC A
        INC A
        HALT
    `);

    step(3);
    wb.seekHistory(1);
    wb.setSpeed('1k');
    wb.run();
    clock.frame();

    expect(snapshot().history.position).toBe(2);
    expect(wb.sendBreak()).toBe(false);
    expect(wb.typeText('a').refused).toBe(true);

    clock.frame(1);
    expect(snapshot().history.position).toBe(3);
    expect(snapshot().running).toBe(true);

    const before = snapshot().version;
    const steps = snapshot().totalSteps;

    expect(wb.sendBreak()).toBe(true);
    expect(snapshot().version).toBe(before + 1);
    expect(snapshot().devices.uart.breakDetected).toBe(true);
    expect(snapshot().devices.uart.rxCount).toBe(1);

    expect(wb.typeText('a').sent).toBe(1);
    expect(snapshot().version).toBe(before + 2);
    expect(snapshot().devices.uart.rxCount).toBe(2);

    wb.toggleDipSwitch(0);
    expect(snapshot().version).toBe(before + 3);
    expect(snapshot().devices.dip).toBe(0x01);

    // 入力では、CPU は進まない。
    expect(snapshot().totalSteps).toBe(steps);
    expect(snapshot().running).toBe(true);

    clock.frame(1);

    expect(snapshot().version).toBe(before + 4);
    expect(snapshot().totalSteps).toBeGreaterThan(steps);
    expect(snapshot().stop?.cause).toBe('halted');
  });
});

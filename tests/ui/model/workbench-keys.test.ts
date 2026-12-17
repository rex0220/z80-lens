import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// Workbench のキー入力（ポート 0x20。docs/architecture.md S3a-4 (a)）。

/** キーの値を、LED と画面の左上のバイトに写し続ける。 */
const MIRROR = `
        ORG  0x0000
LOOP:   IN   A,(0x20)
        OUT  (0x10),A
        LD   (0xF000),A
        JR   LOOP
`;

async function loaded(): Promise<{ workbench: Workbench; clock: FakeClock; notifications: () => number }> {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(MIRROR)).status).toBe('loaded');
  let count = 0;
  workbench.subscribe(() => {
    count++;
  });
  return { workbench, clock, notifications: () => count };
}

describe('Workbench のキー入力', () => {
  it('押す・離すが、写しとボードに出る。変わったときだけ知らせる', async () => {
    const { workbench, notifications } = await loaded();
    expect(workbench.getSnapshot().devices.keys).toBe(0x00);

    workbench.setKey(2, true);
    expect(workbench.board.keys.value).toBe(0x04);
    expect(workbench.getSnapshot().devices.keys).toBe(0x04);
    expect(notifications()).toBe(1);

    // 押したままの繰り返しは、何も変えず、知らせない。
    workbench.setKey(2, true);
    expect(notifications()).toBe(1);

    workbench.setKey(7, true);
    workbench.setKey(2, false);
    expect(workbench.getSnapshot().devices.keys).toBe(0x80);
    expect(notifications()).toBe(3);

    // 離してあるキーを離しても、知らせない。
    workbench.setKey(2, false);
    expect(notifications()).toBe(3);
  });

  it('キーだけが変わったとき、ほかのデバイスの写しは使い回す', async () => {
    const { workbench } = await loaded();
    const before = workbench.getSnapshot().devices;
    workbench.setKey(0, true);
    const after = workbench.getSnapshot().devices;
    expect(after).not.toBe(before);
    expect(after.uart).toBe(before.uart);
    expect(after.sevenSegment).toBe(before.sevenSegment);
  });

  it('プログラムが読める。連続実行中でも受ける', async () => {
    const { workbench, clock } = await loaded();
    workbench.setKey(4, true);
    workbench.step();
    workbench.step();
    expect(workbench.getSnapshot().devices.leds).toBe(0x10);

    workbench.setSpeed('10k');
    workbench.run();
    clock.frames(3, 20);
    workbench.setKey(0, true);
    clock.frames(3, 20);
    expect(workbench.getSnapshot().running).toBe(true);
    expect(workbench.getSnapshot().devices.leds).toBe(0x11);
    expect(workbench.board.memory.peek(0xF000)).toBe(0x11);
    workbench.pause();
  });

  it('すべて離す。何も押していなければ、知らせない', async () => {
    const { workbench, notifications } = await loaded();
    workbench.releaseAllKeys();
    expect(notifications()).toBe(0);
    workbench.setKey(1, true);
    workbench.setKey(5, true);
    workbench.releaseAllKeys();
    expect(workbench.getSnapshot().devices.keys).toBe(0x00);
    expect(notifications()).toBe(3);
  });

  it('過去の位置では、押す・離す・すべて離すのどれも受けない（その位置のキーの状態を表す）', async () => {
    const { workbench, notifications } = await loaded();
    workbench.step();
    workbench.setKey(3, true);
    workbench.step();
    workbench.step();
    workbench.stepBack();
    workbench.stepBack();
    workbench.stepBack();
    // 位置 0: キーを押す前。
    expect(workbench.getSnapshot().devices.keys).toBe(0x00);
    workbench.seekHistory(2);
    expect(workbench.getSnapshot().devices.keys).toBe(0x08);
    const before = notifications();

    workbench.setKey(0, true);
    workbench.setKey(3, false);
    workbench.releaseAllKeys();
    // 番号の検査もしない（何もしない）。
    workbench.setKey(99, true);
    expect(workbench.board.keys.value).toBe(0x08);
    expect(notifications()).toBe(before);
    expect(workbench.board.history.length).toBe(3);
  });

  it('最新の位置では、キーの番号を検査する', async () => {
    const { workbench } = await loaded();
    expect(() => workbench.setKey(8, true)).toThrow(RangeError);
    expect(() => workbench.setKey(-1, false)).toThrow(RangeError);
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('Reset と載せ直しでは、キーは変わらない', async () => {
    const { workbench } = await loaded();
    workbench.setKey(6, true);
    workbench.reset();
    expect(workbench.getSnapshot().devices.keys).toBe(0x40);
    expect((await workbench.loadSource(MIRROR)).status).toBe('loaded');
    expect(workbench.getSnapshot().devices.keys).toBe(0x40);
  });
});

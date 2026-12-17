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

  it('過去の位置では、ボードを変えず、知らせない（その位置のキーの状態を表す）。押すのは受けない', async () => {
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
    // 押してあるキーを、過去の位置でもう一度押しても、何も起きない（最新へ戻ったときに離れたりしない）。
    workbench.setKey(3, true);
    // 番号の検査もしない（何もしない）。0〜7 でない番号の「離す」は、覚えない
    // （シフトの数が 32 で回って、ビット 3 に当たる番号を選んである）。
    workbench.setKey(99, true);
    workbench.setKey(99, false);
    workbench.setKey(35, false);
    workbench.setKey(-29, false);
    workbench.setKey(3.5, false);
    expect(workbench.board.keys.value).toBe(0x08);
    expect(notifications()).toBe(before);
    expect(workbench.board.history.length).toBe(3);

    // 最新へ戻っても、過去の位置で押したキーは押されていない。押してあったキーは、そのまま。
    workbench.goToLatest();
    expect(workbench.getSnapshot().devices.keys).toBe(0x08);
  });

  it('過去の位置で離したキーは、その位置では変わらず、最新へ戻ったときに離れる', async () => {
    const { workbench, notifications } = await loaded();
    workbench.step();
    workbench.setKey(3, true);
    workbench.setKey(4, true);
    workbench.step();
    workbench.stepBack();
    expect(workbench.board.keys.value).toBe(0x18);
    const before = notifications();

    workbench.setKey(3, false);
    expect(workbench.board.keys.value).toBe(0x18);
    expect(notifications()).toBe(before);

    workbench.goToLatest();
    // 離したキーだけが離れ、ほかのキーは押されたまま。その知らせ 1 回に入っている。
    expect(workbench.getSnapshot().devices.keys).toBe(0x10);
    expect(notifications()).toBe(before + 1);
    expect(workbench.board.history.length).toBe(2);

    // 履歴の中の当時の値は変わらない。離したのは、最新の位置での出来事。
    workbench.stepBack();
    expect(workbench.getSnapshot().devices.keys).toBe(0x18);
    workbench.goToLatest();
    expect(workbench.getSnapshot().devices.keys).toBe(0x10);

    // 覚えは 1 度きり。後から押したキーを、次に過去から戻ったときに離さない。
    workbench.setKey(3, true);
    workbench.step();
    workbench.stepBack();
    workbench.goToLatest();
    expect(workbench.getSnapshot().devices.keys).toBe(0x18);
  });

  it('過去の位置で 2 つのキーを順に離すと、最新へ戻ったときに両方が離れる', async () => {
    const { workbench } = await loaded();
    workbench.setKey(1, true);
    workbench.setKey(3, true);
    workbench.setKey(6, true);
    workbench.step();
    workbench.stepBack();
    workbench.setKey(3, false);
    workbench.setKey(6, false);
    workbench.goToLatest();
    expect(workbench.getSnapshot().devices.keys).toBe(0x02);
  });

  it('過去の位置での「すべて離す」も、最新へ戻ったときに効く', async () => {
    const { workbench } = await loaded();
    workbench.setKey(0, true);
    workbench.setKey(7, true);
    workbench.step();
    workbench.stepBack();
    workbench.releaseAllKeys();
    expect(workbench.board.keys.value).toBe(0x81);
    workbench.goToLatest();
    expect(workbench.getSnapshot().devices.keys).toBe(0x00);
  });

  it.each([
    ['スライダーで最新へ', (workbench: Workbench) => workbench.seekHistory(workbench.board.history.length)],
    ['Step で最新に着く', (workbench: Workbench) => workbench.step()],
    ['Reset', (workbench: Workbench) => workbench.reset()],
    ['Intel HEX の読み込み', (workbench: Workbench) => workbench.loadHex('a.hex', ':0100000076 89\n:00000001FF'.replace(' ', ''))],
    ['履歴の記録を切る', (workbench: Workbench) => workbench.setHistoryRecording(false)],
  ])('過去の位置で離したキーは、%s でも離れる', async (_name, arrive) => {
    const { workbench } = await loaded();
    workbench.setKey(5, true);
    workbench.step();
    workbench.stepBack();
    workbench.setKey(5, false);
    expect(workbench.board.keys.value).toBe(0x20);
    arrive(workbench);
    expect(workbench.board.history.isAtLatest).toBe(true);
    expect(workbench.board.keys.value).toBe(0x00);
    expect(workbench.getSnapshot().devices.keys).toBe(0x00);
  });

  it('過去の位置で離し、まだ過去にいるあいだは離れない。Run でなぞって最新に着くと離れる', async () => {
    const { workbench, clock } = await loaded();
    workbench.setKey(2, true);
    for (let count = 0; count < 8; count++) {
      workbench.step();
    }
    workbench.seekHistory(2);
    workbench.setKey(2, false);
    // 過去の中を動いても、離れない。
    workbench.seekHistory(5);
    expect(workbench.getSnapshot().devices.keys).toBe(0x04);
    expect(workbench.board.history.isAtLatest).toBe(false);

    workbench.setSpeed('4mhz');
    workbench.run();
    // 初めのフレームは 1 命令だけ進む。まだ過去にいて、離れない。
    clock.frame();
    expect(workbench.board.history.isAtLatest).toBe(false);
    expect(workbench.board.keys.value).toBe(0x04);
    expect(workbench.getSnapshot().devices.keys).toBe(0x04);
    // 最新に着いたフレームの終わりに離れる（次のフレームや Pause を待たない）。
    clock.frame();
    expect(workbench.board.history.isAtLatest).toBe(true);
    expect(workbench.board.keys.value).toBe(0x00);
    expect(workbench.getSnapshot().devices.keys).toBe(0x00);
    workbench.pause();
    expect(workbench.getSnapshot().devices.keys).toBe(0x00);
    // 離した後に実行した命令は、離れた値を読む（LED に写る）。
    for (let count = 0; count < 4; count++) {
      workbench.step();
    }
    expect(workbench.board.leds.value).toBe(0x00);
  });

  it('プログラムの読み込み（アセンブル）でも、過去の位置で離したキーは離れる', async () => {
    const { workbench } = await loaded();
    workbench.setKey(6, true);
    workbench.step();
    workbench.stepBack();
    workbench.setKey(6, false);
    expect((await workbench.loadSource(MIRROR)).status).toBe('loaded');
    expect(workbench.getSnapshot().devices.keys).toBe(0x00);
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

import { createAsm80Adapter } from '../../src/assembler';
import type { HostFsService, ProgramImage, ProgramSegment } from '../../src/core';
import type { HostFs } from '../../src/hostfs';
import type { LrexosKit } from '../../src/ui/model/lrexos-kit';
import { Workbench } from '../../src/ui/model/workbench';
import { FakeClock } from './fake-clock';
import { utf8 } from './host-fs';
import { INITIAL_IMAGE, PROGRAM_START, initialFs } from './host-fs-device';

// lrexos モードの Workbench のテストの道具（docs/architecture.md S4b-4・S4b-9 (a)）。
//
// OS の代わりに、小さなプログラム（機械語を並べたもの）を置いた部品で作る。HostFS のサービスは `src/hostfs/` の
// 本物で、関数を、テストの中から差し替えられる（呼ぶたびに見る）。差し替えないものは、本物がそのまま動く。

/** 差し替えられる、ホストの側の関数。 */
type HostHooks = Partial<
  Pick<HostFs, 'revision' | 'stat' | 'list' | 'readFile' | 'exportImage' | 'writeFile' | 'importImage'>
>;

/** HostFS のサービスの差し替え（呼ぶたびに見る。入れていなければ、本物）。 */
export interface FsHooks {
  readonly host: HostHooks;
  /** ゲストの側（ボードのデバイスが呼ぶもの）。 */
  readonly guest: Partial<Pick<HostFsService, 'reset' | 'write'>>;
}

/** `real` を包み、`hooks` で差し替えられるようにしたサービス。 */
function hookedFs(real: HostFs, hooks: FsHooks): HostFs {
  const { host, guest } = hooks;
  return Object.freeze<HostFs>({
    ...real,
    revision: () => (host.revision ?? real.revision)(),
    stat: (path) => (host.stat ?? real.stat)(path),
    list: (path) => (host.list ?? real.list)(path),
    readFile: (path) => (host.readFile ?? real.readFile)(path),
    exportImage: () => (host.exportImage ?? real.exportImage)(),
    writeFile: (path, data) => (host.writeFile ?? real.writeFile)(path, data),
    importImage: (image) => (host.importImage ?? real.importImage)(image),
    connect: (link) => {
      const service = real.connect(link);
      return Object.freeze<HostFsService>({
        ...service,
        reset: () => (guest.reset ?? service.reset)(),
        write: (handle, data) => (guest.write ?? service.write)(handle, data),
      });
    },
  });
}

/** 0x0100 から置く機械語（`bytes`）と、ほかに置くデータで、OS の代わりのイメージを作る。 */
export function programImage(bytes: readonly number[], data: readonly ProgramSegment[] = []): ProgramImage {
  return { entry: PROGRAM_START, segments: [{ address: PROGRAM_START, bytes: Uint8Array.from(bytes) }, ...data] };
}

/** NOP を `count` 個並べて、最後に自分へ跳び続ける（`JR $`）プログラム。連続実行は止まらない。 */
export function loopBytes(count = 4): number[] {
  return [...new Array<number>(count).fill(0x00), 0x18, 0xFE];
}

/** NOP を `count` 個並べて、HALT（`IFF1` は 0 なので、割り込みでも起きない）。 */
export function haltBytes(count = 4): number[] {
  return [...new Array<number>(count).fill(0x00), 0x76];
}

/** LED（ポート 0x10）へ、`values` を順に出して、自分へ跳び続ける。 */
export function ledBytes(values: readonly number[]): number[] {
  return [...values.flatMap((value) => [0x3E, value & 0xFF, 0xD3, 0x10]), 0x18, 0xFE];
}

export interface LrexosBench {
  readonly workbench: Workbench;
  readonly clock: FakeClock;
  readonly hooks: FsHooks;
  /** ボードにつないだサービス（差し替えの包みの中の、本物）。 */
  readonly fs: HostFs;
  /** 部品（`createHostFs` は、1 回目に作った包みを返す）。 */
  readonly kit: LrexosKit;
}

/**
 * 小さなプログラムを OS の代わりにした部品で、lrexos モードの Workbench を作る。初期 FS は、`/dev` だけ
 * （`INITIAL_IMAGE`）。
 */
export function lrexosBench(os: ProgramImage = programImage(loopBytes())): LrexosBench {
  const hooks: FsHooks = { host: {}, guest: {} };
  const fs = initialFs();
  const wrapped = hookedFs(fs, hooks);
  let created = false;
  const kit: LrexosKit = {
    os,
    version: '0.0.0',
    createHostFs: () => {
      if (created) {
        throw new Error('The test kit makes only one HostFS');
      }
      created = true;
      return wrapped;
    },
    createInitialImage: () => utf8(INITIAL_IMAGE),
  };
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter(), lrexos: kit });
  return { workbench, clock, hooks, fs, kit };
}

/** `withFailedAllocation` が断る、型付き配列の長さ（要素の数）。lrexos モードの履歴の最初の配列は、これより大きい。 */
export const FAILED_ALLOCATION_LENGTH = 1_000_000;

/**
 * `action` の間だけ、`FAILED_ALLOCATION_LENGTH` 以上の長さの `Uint16Array` を作ると、ブラウザが確保に失敗したときと
 * 同じ `RangeError`（`Array buffer allocation failed`）を投げるようにする（lrexos モードの履歴の確保の失敗を起こす。
 * docs/architecture.md S4b-8・4B17-M05）。終わったら、もとに戻す。`action` は同期の処理だけにする（非同期の関数を
 * 渡すと、最初の `await` の後には、もう戻っている。4B18）。
 */
export function withFailedAllocation<T>(action: () => T): T {
  const original = globalThis.Uint16Array;
  globalThis.Uint16Array = new Proxy(original, {
    construct(target, args: unknown[], newTarget) {
      const [length] = args;
      if (typeof length === 'number' && length >= FAILED_ALLOCATION_LENGTH) {
        throw new RangeError('Array buffer allocation failed');
      }
      return Reflect.construct(target, args, newTarget) as object;
    },
  });
  try {
    return action();
  } finally {
    globalThis.Uint16Array = original;
  }
}

/**
 * 履歴の記録に、変化を足す（いちばん新しい記録に付く）。履歴の、公開でない入口を使う
 * （tests/core/board/lrexos-mode.test.ts・tests/helpers/host-fs-device.ts の `plantFailingUndo` と同じやり方）。
 */
export function plantChange(workbench: Workbench, change: { undo(): void; redo(): void }): void {
  (
    workbench.board.history as unknown as { handleDeviceChange(change: { undo(): void; redo(): void }): void }
  ).handleDeviceChange(change);
}

/** 次に、最新へ向かって記録を当てると、失敗する変化（戻すのは通る）。 */
export const FAILING_REDO = Object.freeze({
  undo: () => undefined,
  redo: () => {
    throw new Error('redo failed');
  },
});

/** 次に、記録を戻すと、失敗する変化。 */
export const FAILING_UNDO = Object.freeze({
  undo: () => {
    throw new Error('undo failed');
  },
  redo: () => undefined,
});

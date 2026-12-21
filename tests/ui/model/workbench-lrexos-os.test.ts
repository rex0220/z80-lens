import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { LREXOS_PARTS } from '../../../src/roms/lrexos';
import { buildLrexosKit } from '../../../src/ui/model/lrexos-kit';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';
import { textOf, utf8 } from '../../helpers/host-fs';

// 本物の LrexOS（os/lrexos/）を置いた lrexos モードの Workbench（docs/architecture.md S4b-4・S4b-9 (a)）。偽の時計の
// フレームで、起動・コマンド・ファイルの変更の印・Export・Reset・Import の往復を確かめる。
// 要件: Stage 4b の Z-08・TST-02 の 5、LrexOS の BOOT-05・UI-05〜UI-07。

const KIT = buildLrexosKit(LREXOS_PARTS);
const PROMPT = 'lrex:/$ ';

/** 画面の最後の行がプロンプトになるまで待つフレームの上限（4 MHz で 6 秒ほど）。 */
const MAX_FRAMES = 400;

function created() {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter(), lrexos: KIT });
  const screen = () => workbench.getSnapshot().terminal.lines.join('\n');
  /** 最後の行がプロンプトになるまで、フレームを進める（プロンプトの数が `count` を超えるまで）。 */
  const settle = (count: number) => {
    for (let frame = 0; frame < MAX_FRAMES; frame++) {
      const prompts = screen().split(PROMPT).length - 1;
      if (prompts > count && workbench.getSnapshot().terminal.lines.at(-1)?.trimEnd() === PROMPT.trimEnd()) {
        return;
      }
      clock.frame();
    }
    throw new Error(`No prompt: ${JSON.stringify(screen().slice(-200))}`);
  };
  const files = () => {
    const value = workbench.getSnapshot().files;
    if (value === undefined) {
      throw new Error('No files');
    }
    return value;
  };
  return { clock, workbench, screen, settle, files };
}

/** 起動して、最初のプロンプトまで進めたもの。 */
function booted() {
  const context = created();
  context.workbench.run();
  context.settle(0);
  return context;
}

describe('本物の LrexOS', () => {
  it('Run で起動し、プロンプトを出す。実行中は、ファイルの変更を断る', () => {
    const { workbench, files } = booted();
    expect(workbench.getSnapshot().running).toBe(true);
    expect(workbench.board.cpuRunning).toBe(true);
    expect(files()).toMatchObject({ origin: { kind: 'initial' }, changes: 'none', uploadRefusal: 'cpu-running' });
  });

  it('ゲストがファイルを作ると、変更の印が立つ。Pause の後にダウンロードでき、Export で消える', () => {
    const { workbench, settle, files } = booted();
    workbench.typeText('echo hi > /home/a.txt\r');
    settle(1);
    expect(files().changes).toBe('changed');
    workbench.pause();
    expect(workbench.board.cpuRunning).toBe(false);
    let downloaded = '';
    expect(workbench.downloadFile('/home/a.txt', (_name, bytes) => (downloaded = textOf(bytes)))).toEqual({
      status: 'done',
      name: 'a.txt',
    });
    expect(downloaded).toBe('hi\n');
    let exported = '';
    expect(workbench.exportFs((_name, bytes) => (exported = textOf(bytes)))).toEqual({
      status: 'done',
      name: 'lrexos-fs.json',
    });
    expect(exported).toContain('"path": "/home/a.txt"');
    expect(files().changes).toBe('none');
  });

  it('Reset の後も、ファイルは残る（起動し直して、cat で読める）。画面は残る', () => {
    const { workbench, settle, screen } = booted();
    workbench.typeText('echo kept > /home/k.txt\r');
    settle(1);
    workbench.reset();
    const snapshot = workbench.getSnapshot();
    expect(snapshot.running).toBe(false);
    expect(snapshot.cpu.PC).toBe(0x0000);
    expect(snapshot.history.length).toBe(0);
    expect(screen()).toContain('echo kept > /home/k.txt');
    workbench.run();
    settle(2);
    workbench.typeText('cat /home/k.txt\r');
    settle(3);
    expect(screen()).toContain('cat /home/k.txt\nkept\n');
  });

  it('アップロードしたファイルを、ゲストが読める', () => {
    const { workbench, settle, screen } = booted();
    workbench.pause();
    expect(workbench.uploadFile('/home/up.txt', utf8('from host\n'))).toEqual({ status: 'done', replaced: false });
    workbench.run();
    workbench.typeText('cat /home/up.txt\r');
    settle(1);
    expect(screen()).toContain('cat /home/up.txt\nfrom host\n');
  });

  it('Export → 初期化 → Import で、もとに戻る（もう一度 Export すると、バイトが同じ）', () => {
    const { workbench, settle, screen, files } = booted();
    workbench.typeText('mkdir /home/d\r');
    settle(1);
    workbench.typeText('echo round trip > /home/d/r.txt\r');
    settle(2);
    workbench.pause();
    let first: Uint8Array = new Uint8Array();
    workbench.exportFs((_name, bytes) => (first = bytes));
    expect(workbench.resetFs()).toEqual({ status: 'done' });
    expect(workbench.listFiles('/home/d')).toEqual({ ok: false, error: 'not-found' });
    expect(workbench.importFs('backup.json', first)).toEqual({ status: 'done' });
    expect(files()).toMatchObject({ origin: { kind: 'imported', name: 'backup.json' }, changes: 'none' });
    let second: Uint8Array = new Uint8Array();
    expect(workbench.exportFs((_name, bytes) => (second = bytes))).toEqual({ status: 'done', name: 'backup.json' });
    expect(textOf(second)).toBe(textOf(first));
    // 起動し直している（入口から、止まったまま）。Run で、ファイルが読める。
    expect(workbench.getSnapshot().cpu.PC).toBe(0x0000);
    workbench.run();
    settle(3);
    workbench.typeText('cat /home/d/r.txt\r');
    settle(4);
    expect(screen()).toContain('cat /home/d/r.txt\nround trip\n');
  });
});

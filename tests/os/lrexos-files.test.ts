// LrexOS（os/lrexos/）のファイルの作成と読み出し、Reset の後に残ること、Import / Export の往復
// （docs/architecture.md S4b-3 (e)）。要件: Stage 4b の Z-05・TST-02 の 5・8、TST-03、BOOT-05（Reset でファイルが残る）。
import { describe, expect, it } from 'vitest';
import { LrexosMachine, lrexosKit, PROMPT } from './lrexos-machine';

/** UTF-8 のバイト列を、文字に（テストの文字は ASCII だけ）。 */
function text(bytes: Uint8Array): string {
  return String.fromCharCode(...bytes);
}

/** 1 行を打って、エコーの後の出力を返す。 */
function run(machine: LrexosMachine, command: string): string {
  const output = machine.line(command);
  expect(output.startsWith(`${command}\n`), output).toBe(true);
  return output.slice(command.length + 1);
}

/** ボードにつないだ HostFS（つないでいなければ、テストの誤り）。 */
function hostFs(machine: LrexosMachine) {
  const { fs } = machine;
  if (fs === undefined) {
    throw new Error('The machine has no HostFS');
  }
  return fs;
}

/** ホストの側から読んだ、ファイルの中身（無ければ、誤りの種類）。 */
function hostRead(machine: LrexosMachine, path: string): string {
  const result = hostFs(machine).readFile(path);
  return result.ok ? text(result.value) : `<${result.error}>`;
}

/** 起動の表示の最後の行まで走らせる（起動の表示そのものは lrexos-shell.test.ts が見る）。 */
function boot(machine: LrexosMachine): void {
  expect(machine.run().endsWith(`\n\n${PROMPT}`)).toBe(true);
}

describe('ファイルの作成と読み出し', () => {
  it('echo hi > /home/a.txt の後、cat で読め、ホストの側の readFile でも同じ中身', () => {
    const machine = new LrexosMachine();
    boot(machine);
    expect(hostRead(machine, '/home/a.txt')).toBe('<not-found>');
    expect(run(machine, 'echo hi > /home/a.txt')).toBe(PROMPT);
    expect(run(machine, 'cat /home/a.txt')).toBe(`hi\n${PROMPT}`);
    expect(hostRead(machine, '/home/a.txt')).toBe('hi\n');
    expect(run(machine, 'ls /home')).toBe(`a.txt  readme.txt\n${PROMPT}`);
  });

  it('ホストの側で置いたファイル（アップロード）を、ゲストの cat で読める', () => {
    const machine = new LrexosMachine();
    boot(machine);
    const put = hostFs(machine).writeFile('/home/up.txt', Uint8Array.from('from host\n', (c) => c.charCodeAt(0)));
    expect(put).toEqual({ ok: true, value: undefined });
    expect(run(machine, 'cat /home/up.txt')).toBe(`from host\n${PROMPT}`);
  });
});

describe('Reset（OS の置き直し）', () => {
  it('作ったファイルは、Reset の後も残る（起動し直して、cat で読める）', () => {
    const machine = new LrexosMachine();
    boot(machine);
    expect(run(machine, 'echo kept > /home/k.txt')).toBe(PROMPT);
    machine.reset();
    boot(machine);
    expect(run(machine, 'cat /home/k.txt')).toBe(`kept\n${PROMPT}`);
    expect(hostRead(machine, '/home/k.txt')).toBe('kept\n');
  });
});

describe('Import / Export の往復', () => {
  it('Export したイメージを、新しいサービスに Import して起動すると、ファイルが読める。もう一度 Export すると、バイトが同じ', () => {
    const first = new LrexosMachine();
    boot(first);
    expect(run(first, 'mkdir /home/d')).toBe(PROMPT);
    expect(run(first, 'echo round trip > /home/d/r.txt')).toBe(PROMPT);
    const exported = hostFs(first).exportImage();

    const fs = lrexosKit().createHostFs();
    expect(fs.importImage(exported.slice())).toEqual({ ok: true });
    const second = new LrexosMachine({ hostFs: fs });
    boot(second);
    expect(run(second, 'cat /home/d/r.txt')).toBe(`round trip\n${PROMPT}`);
    expect(run(second, 'wc /home/readme.txt')).toBe(`      3      16      94 /home/readme.txt\n${PROMPT}`);
    expect(Array.from(fs.exportImage())).toEqual(Array.from(exported));
  });

  it('memo で書いたメモが、Export → 初期 FS → Import で戻る（S4b-38）', () => {
    const machine = new LrexosMachine();
    boot(machine);
    expect(run(machine, 'memo buy milk')).toBe(PROMPT);
    const exported = hostFs(machine).exportImage();

    expect(hostFs(machine).importImage(lrexosKit().createInitialImage())).toEqual({ ok: true });
    machine.reset();
    boot(machine);
    expect(run(machine, 'memo')).toBe(`No memos yet. Try: memo buy milk\n${PROMPT}`);

    expect(hostFs(machine).importImage(exported)).toEqual({ ok: true });
    machine.reset();
    boot(machine);
    expect(run(machine, 'memo')).toBe(`buy milk\n${PROMPT}`);
  });

  it('つないだサービスに Import すると、Reset が要る。Reset の後、新しい木で起動する', () => {
    const machine = new LrexosMachine();
    boot(machine);
    expect(run(machine, 'echo old > /home/old.txt')).toBe(PROMPT);
    const image = lrexosKit().createHostFs();
    expect(image.writeFile('/home/new.txt', Uint8Array.from('new\n', (c) => c.charCodeAt(0)))).toEqual({ ok: true, value: undefined });

    expect(hostFs(machine).importImage(image.exportImage())).toEqual({ ok: true });
    expect(machine.board.gateState).toBe('reset-required');
    machine.reset();
    expect(machine.board.gateState).toBe('open');
    boot(machine);
    expect(run(machine, 'cat /home/new.txt')).toBe(`new\n${PROMPT}`);
    expect(run(machine, 'ls /home')).toBe(`new.txt  readme.txt\n${PROMPT}`);
  });

  it('初期 FS のイメージ（createInitialImage）で初期化すると、作ったファイルが消え、初期 FS に戻る', () => {
    const machine = new LrexosMachine();
    boot(machine);
    const initial = text(hostFs(machine).exportImage());
    expect(run(machine, 'echo gone > /home/g.txt')).toBe(PROMPT);
    expect(text(hostFs(machine).exportImage())).not.toBe(initial);

    expect(hostFs(machine).importImage(lrexosKit().createInitialImage())).toEqual({ ok: true });
    machine.reset();
    boot(machine);
    expect(run(machine, 'ls /home')).toBe(`readme.txt\n${PROMPT}`);
    expect(text(hostFs(machine).exportImage())).toBe(initial);
  });
});

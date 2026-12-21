// LrexOS（os/lrexos/）の起動・シェル・外部コマンドを、lrexos モードのボードで動かす（docs/architecture.md S4b-3 (e)）。
// 要件: Stage 4b の Z-05・TST-03（取り込んだ成果物だけで動く）。期待する出力は、LrexOS のテスト（tests/z80/）と
// 操作マニュアルのとおり。
import { describe, expect, it } from 'vitest';
import { consoleWaitAddress, LrexosMachine, lrexosKit, PROMPT } from './lrexos-machine';

/** 起動の表示（LrexOS の docs/architecture.md の 3.7）。`storage` は HostFS の状態。 */
function banner(storage: string): string {
  return [
    `LrexOS v${lrexosKit().version}`,
    'Copyright (c) 2026 rex0220',
    'Licensed under the MIT License.',
    '',
    'Platform : Z80-Lens',
    'CPU      : Z80',
    'Memory   : 64 KiB',
    `Storage  : ${storage}`,
    '',
    PROMPT,
  ].join('\n');
}

const HELP = [
  'Built-in commands:',
  '  help            show this help',
  '  cd [dir]        change the current directory',
  '  pwd             print the current directory',
  '  echo [arg...]   print the arguments',
  '  reboot          restart the OS',
  'External commands (in /bin):',
  '  ls [-1] [path]   cat [file...]   cp src dst   rm file...',
  '  mkdir dir...   uname   hello [arg...]',
  '  grep text [file...]   wc [file...]   head [-n lines] [file]',
  '  hexdump [file...]',
  'Redirection and pipes:',
  '  command < file   command > file   command >> file',
  '  command | command',
  '',
].join('\n');

/** 1 行を打って、エコーの後の出力を返す（エコーが打った行と同じことも確かめる）。 */
function run(machine: LrexosMachine, command: string): string {
  const text = machine.line(command);
  expect(text.startsWith(`${command}\n`), text).toBe(true);
  return text.slice(command.length + 1);
}

describe('起動', () => {
  it('部品の初期 FS で起動して、プロンプトを出す（版は、マニフェストの版）', () => {
    const machine = new LrexosMachine();
    expect(lrexosKit().version).toBe('0.5.0');
    expect(machine.run()).toBe(banner('HostFS (protocol 1)'));
    expect(machine.board.cpu.pc).toBe(consoleWaitAddress());
  });

  it('HostFS の無いボードでも、起動してシェルのプロンプトを出す（LrexOS の正本 11 章。S4a-21 から送られた確かめ）', () => {
    const machine = new LrexosMachine({ hostFs: 'none' });
    expect(machine.fs).toBeUndefined();
    expect(machine.board.hostFs).toBeUndefined();
    expect(machine.run()).toBe(banner('none (HostFS not found)'));
    // ファイルの操作は I/O の誤りになり、シェルに戻る。組み込みのコマンドは動く。
    expect(run(machine, 'ls /')).toBe(`ls: I/O error\n${PROMPT}`);
    expect(run(machine, 'echo still here')).toBe(`still here\n${PROMPT}`);
  });
});

describe('シェルと外部コマンド', () => {
  const machine = new LrexosMachine();
  machine.run();

  it('help（組み込み）', () => {
    expect(run(machine, 'help')).toBe(`${HELP}${PROMPT}`);
  });

  it('ls /bin（初期 FS の外部コマンドが、名前の順に並ぶ）', () => {
    expect(run(machine, 'ls /bin')).toBe(`cat  cp  grep  head  hello  hexdump  ls  mkdir  rm  uname  wc\n${PROMPT}`);
  });

  it('cat /home/readme.txt（初期 FS の案内）', () => {
    expect(run(machine, 'cat /home/readme.txt')).toBe(`Welcome to LrexOS.\nType "help" to see the commands.\n${PROMPT}`);
  });

  it('hello（引数なし・あり）', () => {
    expect(run(machine, 'hello')).toBe(`Hello from a C application!\n${PROMPT}`);
    expect(run(machine, 'hello a b')).toBe(`Hello from a C application!\na\nb\n${PROMPT}`);
  });

  it('wc（行・語・バイトの数。案内は 2 行・9 語・52 バイト）', () => {
    expect(run(machine, 'wc /home/readme.txt')).toBe(`      2       9      52 /home/readme.txt\n${PROMPT}`);
  });

  it('パイプ（ls -1 /bin | grep he）', () => {
    expect(run(machine, 'ls -1 /bin | grep he')).toBe(`head\nhello\nhexdump\n${PROMPT}`);
  });

  it('無いコマンドは、誤りを出してシェルに戻る', () => {
    expect(run(machine, 'nosuch')).toBe(`nosuch: No such file or directory\n${PROMPT}`);
  });
});

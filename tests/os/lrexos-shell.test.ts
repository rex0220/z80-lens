// LrexOS（os/lrexos/）の起動・シェル・外部コマンドを、lrexos モードのボードで動かす（docs/architecture.md S4b-3 (e)）。
// 要件: Stage 4b の Z-05・TST-03（取り込んだ成果物だけで動く）。期待する出力は、LrexOS のテスト（tests/z80/）と
// 操作マニュアルのとおり。サンプルアプリ（S4b-38）は、1 本に 1 つずつ動かす（細かい場合分けは、LrexOS の側のテストが見る）。
import { describe, expect, it } from 'vitest';
import { runBatch } from '../../src/core';
import { consoleWaitAddress, lf, LrexosMachine, lrexosKit, PROMPT } from './lrexos-machine';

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
    expect(lrexosKit().version).toBe('1.0.0');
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

  it('ls /bin（初期 FS の外部コマンド 11 本とサンプルアプリ 4 本が、名前の順に並ぶ）', () => {
    expect(run(machine, 'ls /bin')).toBe(
      `cat  cp  grep  guess  head  hello  hexdump  led  ls  memo  mkdir  primes  rm  uname  wc\n${PROMPT}`,
    );
  });

  it('cat /home/readme.txt（初期 FS の案内）', () => {
    expect(run(machine, 'cat /home/readme.txt')).toBe(
      `Welcome to LrexOS.\nType "help" to see the commands.\nTry the samples: led, guess, memo, primes\n${PROMPT}`,
    );
  });

  it('hello（引数なし・あり）', () => {
    expect(run(machine, 'hello')).toBe(`Hello from a C application!\n${PROMPT}`);
    expect(run(machine, 'hello a b')).toBe(`Hello from a C application!\na\nb\n${PROMPT}`);
  });

  it('wc（行・語・バイトの数。案内は 3 行・16 語・94 バイト）', () => {
    expect(run(machine, 'wc /home/readme.txt')).toBe(`      3      16      94 /home/readme.txt\n${PROMPT}`);
  });

  it('パイプ（ls -1 /bin | grep he）', () => {
    expect(run(machine, 'ls -1 /bin | grep he')).toBe(`head\nhello\nhexdump\n${PROMPT}`);
  });

  it('無いコマンドは、誤りを出してシェルに戻る', () => {
    expect(run(machine, 'nosuch')).toBe(`nosuch: No such file or directory\n${PROMPT}`);
  });
});

describe('サンプルアプリ（S4b-38。LrexOS の docs/syscall.md の 8.1）', () => {
  it('led: 案内の文の後、LED が 0 から 1 つずつ進む。Ctrl+C で戻り、LED は最後の値のまま', () => {
    const machine = new LrexosMachine();
    machine.run();
    const { board } = machine;
    // 起動した時の 0 と、led が初めに書く 0 を見分けるため、先に 255 にしておく（4B20B-m03）
    expect(run(machine, 'echo 255 > /dev/led')).toBe(PROMPT);
    expect(board.leds.value).toBe(255);
    board.uart.receive(Array.from('led\r', (character) => character.charCodeAt(0)));
    // 1 つ進むのに約 507,000 T ステート（4 MHz で約 0.13 秒）。5 になるまで走らせて、変わった値を集める
    const seen = [board.leds.value];
    let output = '';
    for (let spent = 0; spent < 10_000_000 && board.leds.value !== 5; ) {
      spent += runBatch(board, { maxTStates: 10_000 }).tStates;
      output += String.fromCharCode(...board.uart.takeOutput());
      if (board.leds.value !== seen.at(-1)) {
        seen.push(board.leds.value);
      }
    }
    expect(seen).toEqual([255, 0, 1, 2, 3, 4, 5]);
    expect(lf(output)).toBe('led\nCounting on the LEDs. Press Ctrl-C to stop.\n');
    board.uart.sendBreak();
    expect(machine.run()).toBe(`^C\n${PROMPT}`);
    expect(board.leds.value).toBe(5);
    expect(machine.fs?.handles()).toEqual([]);
  });

  it('guess: 200 を、8 回の質問で当てる。尋ねている数と、当てた数が LED に出る', () => {
    const machine = new LrexosMachine();
    machine.run();
    expect(run(machine, 'guess')).toBe(
      'Think of a number from 0 to 255. I will find it in 8 questions.\n' +
        'Answer y (yes) or n (no), and press Enter.\nIs it 128 or more? ',
    );
    const asked = [128, 192, 224, 208, 200, 204, 202, 201];
    asked.forEach((number, index) => {
      expect(machine.board.leds.value).toBe(number);
      const next = asked[index + 1];
      expect(run(machine, number <= 200 ? 'y' : 'n')).toBe(
        next === undefined ? `Your number is 200.\n${PROMPT}` : `Is it ${next} or more? `,
      );
    });
    expect(machine.board.leds.value).toBe(200);
  });

  it('memo: 無いときの案内、追記。Reset の後も残る', () => {
    const machine = new LrexosMachine();
    machine.run();
    expect(run(machine, 'memo')).toBe(`No memos yet. Try: memo buy milk\n${PROMPT}`);
    expect(run(machine, 'memo buy milk')).toBe(PROMPT);
    machine.reset();
    machine.run();
    expect(run(machine, 'memo call Alice at 3')).toBe(PROMPT);
    expect(run(machine, 'memo')).toBe(`buy milk\ncall Alice at 3\n${PROMPT}`);
  });

  it('memo > /dev/led: LF で終わらないメモの、数でない最後の行の失敗を知らせる（LrexOS v1.0.0 から。S4b-42）', () => {
    const machine = new LrexosMachine();
    machine.run();
    const put = (text: string): unknown =>
      machine.fs?.writeFile('/home/memo.txt', Uint8Array.from(text, (c) => c.charCodeAt(0)));
    expect(put('300')).toMatchObject({ ok: true });
    expect(run(machine, 'memo > /dev/led')).toBe(`memo: Invalid argument\n${PROMPT}`);
    expect(put('42')).toMatchObject({ ok: true });
    expect(run(machine, 'memo > /dev/led')).toBe(PROMPT);
    expect(machine.board.leds.value).toBe(42);
  });

  it('primes: 1000 までの 168 個を、パイプで wc に渡す', () => {
    const machine = new LrexosMachine();
    machine.run();
    expect(run(machine, 'primes 10')).toBe(`2\n3\n5\n7\n${PROMPT}`);
    expect(run(machine, 'primes 1000 | wc')).toBe(`    168     168     643\n${PROMPT}`);
  });
});

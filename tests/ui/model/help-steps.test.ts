import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { LREXOS_PARTS } from '../../../src/roms/lrexos';
import { PRESET_PROGRAMS } from '../../../src/roms/presets';
import { arithmeticFlags } from '../../../src/roms/samples/arithmetic-flags';
import { HELP_TEXTS } from '../../../src/ui/i18n/help';
import type { HelpStep } from '../../../src/ui/i18n/help';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { parseHelpText } from '../../../src/ui/model/help';
import type { HelpPart } from '../../../src/ui/model/help';
import { isInPast } from '../../../src/ui/model/history-view';
import type { BoardMode } from '../../../src/ui/model/layout';
import { buildLrexosKit } from '../../../src/ui/model/lrexos-kit';
import { Workbench } from '../../../src/ui/model/workbench';
import type { WorkbenchOptions } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';
import { textOf } from '../../helpers/host-fs';

// 使い方の案内の「はじめに」の手順が、書いたとおりに動くこと（docs/architecture.md HL-5 (b)）。
//
// 打つコマンドは、案内の文の `…` から取り出して、そのまま打つ（文とテストに、同じコマンドを 2 回書かない）。
// 押すボタン（`[…]`）・コマンド・キー（`{…}`）の並びは、ここに書いて、日英の両方の文と比べる（手順の文を
// 変えたら、ここも見直す）。OS は本物の部品で動かす。日英で `…` が同じことは help-texts.test.ts が見るので、
// 日本語の文で動かす。

/** コマンドが終わるまで待つフレームの上限（4 MHz で 10 秒ほど）。 */
const MAX_FRAMES = 600;

function partsOf(kind: HelpPart['kind'], text: string): string[] {
  return parseHelpText(text).flatMap((part) => (part.kind === kind ? [part.text] : []));
}

/** コマンドを 1 つ打って、Enter を押す。 */
const COMMAND = ['`…`', '{Enter}'] as const;

/** 文の中の印の並び。打つ文字は、中身によらず `…` にする。 */
function marksOf(text: string): string[] {
  return parseHelpText(text).flatMap((part) => {
    switch (part.kind) {
      case 'text':
        return [];
      case 'name':
        return [`[${part.text}]`];
      case 'code':
        return ['`…`'];
      case 'key':
        return [`{${part.text}}`];
    }
  });
}

interface StepReader {
  /** 次の手順。「すること」の印の並びが、日本語は `ja`、英語は `en`（書かなければ同じ）であることを確かめる。 */
  next(ja: readonly string[], en?: readonly string[]): { typed: string[]; shown: string[]; keys: string[] };
  done(): void;
}

/** 手順を 1 つずつ取り出す。 */
function stepReader(mode: BoardMode): StepReader {
  const ja: HelpStep[] = [...HELP_TEXTS.ja.start.steps[mode]];
  const en: HelpStep[] = [...HELP_TEXTS.en.start.steps[mode]];
  return {
    next: (marks, englishMarks = marks) => {
      const step = ja.shift();
      const english = en.shift();
      if (step === undefined || english === undefined) {
        throw new Error('手順が足りない');
      }
      expect(marksOf(step.action)).toEqual(marks);
      expect(marksOf(english.action)).toEqual(englishMarks);
      return {
        typed: partsOf('code', step.action),
        shown: partsOf('code', step.result),
        keys: partsOf('key', step.result),
      };
    },
    done: () => expect([ja, en]).toEqual([[], []]),
  };
}

/** ボードの状態のすべて（CPU・メモリ・デバイス・履歴・載っているプログラム）。 */
function boardOf(workbench: Workbench) {
  const { cpu, devices, history, lastStep, program, totalSteps, totalTStates } = workbench.getSnapshot();
  const memory = Uint8Array.from({ length: 0x1_0000 }, (_value, address) => workbench.board.memory.read(address));
  return { cpu, devices, history, lastStep, program, totalSteps, totalTStates, memory };
}

function created(options: Partial<WorkbenchOptions> = {}) {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter(), ...options });
  return { clock, workbench, state: () => workbench.getSnapshot() };
}

/** 本物の OS の画面。`prompt` は、入力を待っているときの最後の行。 */
function osScreen(options: Partial<WorkbenchOptions>, prompt: string) {
  const context = created(options);
  const { clock, workbench, state } = context;
  const screen = (): string => state().terminal.lines.join('\n');
  const waitFor = (ready: () => boolean): void => {
    for (let frame = 0; frame < MAX_FRAMES; frame++) {
      if (ready()) {
        return;
      }
      clock.frame();
    }
    throw new Error(`待っても終わらない: ${JSON.stringify(screen().slice(-300))}`);
  };
  const atPrompt = (): boolean => state().terminal.lines.at(-1)?.trimEnd() === prompt;
  /** 1 行を打って Enter を押し、`ready`（既定はプロンプトに戻る）まで待つ。打った後に出た文字を返す。 */
  const enter = (line: string, ready: () => boolean = atPrompt): string => {
    const before = screen().length;
    expect(workbench.typeText(`${line}\r`)).toMatchObject({ dropped: 0, skipped: 0, refused: false });
    // 打った文字が出る（改行で行が替わる）まで待ってから、終わりを待つ。
    waitFor(() => screen().slice(before).includes('\n'));
    waitFor(ready);
    return screen().slice(before);
  };
  return { ...context, screen, waitFor, atPrompt, enter };
}

describe('標準モード', () => {
  it('手順 1〜7', async () => {
    const steps = stepReader('standard');
    const { clock, workbench, state } = created();
    // 一覧の最初のプログラムが、何も指定せずに開いた時に載る（tests/ui/url-startup.test.ts）。
    expect((await workbench.loadPreset(PRESET_PROGRAMS[0]!.source)).status).toBe('loaded');

    // 1. Step: 1 命令だけ動き、解説するもの（最後に動いた命令）ができる。
    steps.next(['[Step]']);
    expect(state().lastStep).toBeUndefined();
    workbench.step();
    expect(state().totalSteps).toBe(1);
    expect(state().lastStep).toBeDefined();

    // 2. もう何回か: 次に動く命令（PC）が動き、レジスタとフラグが変わる（画面は、この変わったものに色を付ける）。
    steps.next(['[Step]']);
    const visited = [boardOf(workbench)];
    const changed = { registers: new Set<string>(), flags: 0 };
    for (let count = 0; count < 4; count += 1) {
      workbench.step();
      visited.push(boardOf(workbench));
      state().lastStep?.stateChanges.forEach(({ key }) => changed.registers.add(key));
      changed.flags |= state().lastStep?.changedFlags ?? 0;
    }
    expect(state().totalSteps).toBe(5);
    expect(new Set(visited.map(({ cpu }) => cpu.PC)).size).toBe(visited.length);
    expect([...changed.registers]).toContain('A');
    expect(changed.flags).not.toBe(0);

    // 3. Step Back: 1 命令前の、レジスタとメモリに戻る。
    steps.next(['[Step Back]']);
    workbench.stepBack();
    const [previous, latest] = visited.slice(-2);
    expect(state().cpu).toEqual(previous!.cpu);
    expect(state().cpu).not.toEqual(latest!.cpu);
    expect(boardOf(workbench).memory).toEqual(previous!.memory);

    // 4. Run: 止めるまで動き、LED の数が増える。
    steps.next(['[Run]']);
    const lit = state().devices.leds;
    workbench.run();
    clock.frames(120);
    expect(state().running).toBe(true);
    expect(state().devices.leds).toBeGreaterThan(lit);

    // 5. Pause: 止まり、そこから 1 命令ずつ進む・戻る。
    steps.next(['[Pause]']);
    workbench.pause();
    expect(state()).toMatchObject({ running: false, stop: { cause: 'paused' } });
    const paused = state().cpu;
    workbench.step();
    workbench.stepBack();
    expect(state().cpu).toEqual(paused);

    // 6. ほかのサンプル: すぐに載り、初めから動く。
    steps.next(['[サンプル]'], ['[Sample]']);
    expect((await workbench.loadPreset(arithmeticFlags.source)).status).toBe('loaded');
    expect(state()).toMatchObject({ source: arithmeticFlags.source, dirty: false, totalSteps: 0 });
    expect(state().cpu.PC).toBe(0);
    workbench.step();
    expect(state().totalSteps).toBe(1);

    // 7. 書き換えて Assemble: 載る。間違いは行の番号と理由が出て、ボードは前のまま。
    steps.next(['[ソース]', '[Assemble]'], ['[Source]', '[Assemble]']);
    workbench.setSource('        LD   A,0x5A\n        HALT\n');
    await workbench.assemble();
    expect(state()).toMatchObject({ dirty: false, assembleErrors: [] });
    expect(workbench.board.memory.read(1)).toBe(0x5A);
    workbench.step();
    workbench.setSource('        LD   A,0x5A\n        LDX  A,1\n');
    const kept = boardOf(workbench);
    expect(kept).toMatchObject({ totalSteps: 1, cpu: { A: 0x5A } });
    await workbench.assemble();
    expect(state().assembleErrors).toHaveLength(1);
    expect(state().assembleErrors[0]).toMatchObject({ line: 2 });
    expect(state().assembleErrors[0]?.message).not.toBe('');
    expect(boardOf(workbench)).toEqual(kept);
    steps.done();
  });
});

describe('CP/M モード', () => {
  it('手順 1〜5', () => {
    const steps = stepReader('cpm');
    const os = osScreen({ cpm: buildCpmKit(CPM_PARTS) }, 'A>');
    const { clock, workbench, state } = os;

    // 1. Run: 起動して、プロンプトが出る。
    const boot = steps.next(['[Run]']);
    workbench.run();
    os.waitFor(os.atPrompt);
    expect(boot.shown).toEqual(['A>']);
    expect(state().terminal.lines.at(-1)).toBe('A>');

    // 2. HELP: コマンドの一覧。後の手順で打つ DIR も載っている。
    const help = steps.next(COMMAND);
    const list = os.enter(help.typed[0]!);
    expect(list).toContain('Commands');

    // 3. DIR: ファイルの一覧。COM の付くものに、次の手順で打つ名前がある。
    const dir = steps.next(COMMAND);
    const files = os.enter(dir.typed[0]!);
    expect(list).toContain(dir.typed[0]!);
    expect(dir.shown).toEqual(['COM']);

    // 4. LED: LED の数が増え続け、Enter で終わってプロンプトに戻る。
    const led = steps.next(COMMAND);
    expect(files).toMatch(new RegExp(`${led.typed[0]!} +COM`));
    os.enter(led.typed[0]!, () => state().devices.leds > 0);
    const lit = state().devices.leds;
    clock.frames(60);
    expect(state().devices.leds).toBeGreaterThan(lit);
    expect(os.atPrompt()).toBe(false);
    expect(led.keys).toEqual(['Enter']);
    os.enter('');
    expect(led.shown).toEqual(['A>']);
    const stopped = state().devices.leds;
    clock.frames(60);
    expect(state().devices.leds).toBe(stopped);

    // 5. Pause と Step: OS の命令が 1 つずつ動く。戻れて、Run で続きが動く。
    steps.next(['[Pause]', '[Step]']);
    workbench.pause();
    const paused = state();
    workbench.step();
    workbench.step();
    expect(state().totalSteps).toBe(paused.totalSteps + 2);
    expect(state().lastStep).toBeDefined();
    workbench.stepBack();
    workbench.stepBack();
    expect(state().cpu).toEqual(paused.cpu);
    workbench.run();
    // 過去の位置では入力を受けない（画面が知らせる）。最新の位置に着くまで進めてから打つ。
    os.waitFor(() => !isInPast(state().history));
    expect(os.enter(dir.typed[0]!)).toContain('COM');
    steps.done();
  });
});

describe('LrexOS モード', () => {
  it('手順 1〜6', () => {
    const steps = stepReader('lrexos');
    const os = osScreen({ lrexos: buildLrexosKit(LREXOS_PARTS) }, 'lrex:/$');
    const { workbench, state } = os;

    // 1. Run: 起動して、プロンプトが出る。
    const boot = steps.next(['[Run]']);
    workbench.run();
    os.waitFor(os.atPrompt);
    expect(boot.shown).toEqual([state().terminal.lines.at(-1)?.trimEnd()]);

    // 2. help: コマンドの一覧。
    const help = steps.next(COMMAND);
    expect(os.enter(help.typed[0]!)).toContain('Built-in commands:');

    // 3. ls -1 /bin: 1 行に 1 つ。サンプルとして書いた名前が、どれもある。
    const ls = steps.next(COMMAND);
    const programs = os.enter(ls.typed[0]!).split('\n');
    expect(ls.shown.length).toBeGreaterThan(0);
    for (const name of ls.shown) {
      expect(programs).toContain(name);
    }

    // 4. guess: 8 つの質問に y か n で答えると、思い浮かべた数を当てる。
    const guess = steps.next(COMMAND);
    const secret = 130;
    let output = os.enter(guess.typed[0]!, () => state().terminal.lines.at(-1)?.endsWith('? ') === true);
    let questions = 0;
    const [yes, no] = guess.shown;
    expect([yes, no]).toEqual(['y', 'n']);
    for (;;) {
      const asked = /Is it (\d+) or more\? $/.exec(output);
      if (asked === null) {
        break;
      }
      questions += 1;
      output = os.enter(secret >= Number(asked[1]) ? yes! : no!, () =>
        os.atPrompt() || state().terminal.lines.at(-1)?.endsWith('? ') === true,
      );
    }
    expect(output).toContain(`Your number is ${secret}.`);
    expect(HELP_TEXTS.ja.start.steps.lrexos[3]?.result).toContain(`${questions} つの質問`);
    expect(HELP_TEXTS.en.start.steps.lrexos[3]?.result).toContain(`${questions} questions`);

    // 5. echo と cat: ファイルができて、中身が出る。ファイルのパネルでは、書いたディレクトリの中にある。
    const file = steps.next([...COMMAND, ...COMMAND]);
    const [content, directory] = file.shown;
    os.enter(file.typed[0]!);
    expect(os.enter(file.typed[1]!).split('\n')).toContain(content);
    const path = file.typed[1]!.replace(/^cat /, '');
    expect(path.startsWith(`/${directory}/`)).toBe(true);
    expect(state().files?.changes).toBe('changed');
    // 同じ名前のファイルがあれば、前の中身は消える。その注意は、日英とも、初めのコマンドより前にある。
    const contents = (): string[] => os.enter(file.typed[1]!).split('\n');
    os.enter(`echo Old text > ${path}`);
    expect(contents()).toContain('Old text');
    os.enter(file.typed[0]!);
    const replaced = contents();
    expect(replaced).toContain(content);
    expect(replaced).not.toContain('Old text');
    expect(HELP_TEXTS.ja.start.steps.lrexos[4]?.action).toMatch(/^[^`]*中身が消える[^`]*別の名前[^`]*`echo /);
    expect(HELP_TEXTS.en.start.steps.lrexos[4]?.action).toMatch(/^[^`]*contents are lost[^`]*another name[^`]*`echo /);

    // 6. Pause と Export: 実行中は断られ、止めれば、作ったファイルの入った 1 つのファイルになる。
    steps.next(['[Pause]', '[ファイル]', '[Export]'], ['[Pause]', '[Export]', '[Files]']);
    let exported = '';
    const save = (_name: string, bytes: Uint8Array): void => {
      exported = textOf(bytes);
    };
    expect(workbench.exportFs(save)).not.toMatchObject({ status: 'done' });
    expect(exported).toBe('');
    workbench.pause();
    expect(workbench.exportFs(save)).toMatchObject({ status: 'done' });
    expect(exported).toContain(`"path": "${path}"`);
    expect(state().files?.changes).toBe('none');
    steps.done();
  });
});

describe('「戻る・止める・探す」に書いた、つまずきやすい所', () => {
  async function counter() {
    const context = created();
    expect((await context.workbench.loadPreset(PRESET_PROGRAMS[0]!.source)).status).toBe('loaded');
    return context;
  }

  it('今いる命令に付けたブレークポイントでは、次にそこへ来たときに止まる', async () => {
    const { clock, workbench, state } = await counter();
    // 数を数える繰り返しの中まで進めて、今いる命令に付ける。
    workbench.run();
    clock.frames(120);
    workbench.pause();
    const { totalSteps } = state();
    const { PC } = state().cpu;
    workbench.toggleBreakpoint(PC);
    workbench.run();
    clock.frames(2);
    expect(state().totalSteps).toBeGreaterThan(totalSteps);
    for (let frame = 0; frame < MAX_FRAMES && state().running; frame += 1) {
      clock.frame();
    }
    expect(state()).toMatchObject({ running: false, cpu: { PC }, stop: { cause: 'breakpoint' } });
  });

  it('最新の時点に着くまでは、記録をたどるだけで、ターミナルには打てない。着けば打てる', async () => {
    const { workbench, state } = await counter();
    for (let count = 0; count < 3; count += 1) {
      workbench.step();
    }
    const latest = state().cpu;
    workbench.stepBack();
    workbench.stepBack();
    workbench.step();
    expect(isInPast(state().history)).toBe(true);
    expect(workbench.typeText('A')).toMatchObject({ refused: true });
    workbench.step();
    expect(isInPast(state().history)).toBe(false);
    expect(state().cpu).toEqual(latest);
    expect(workbench.typeText('A')).toMatchObject({ refused: false });
  });

  it('書き込みの検索は、値が変わらなかった書き込み（ROM への書き込みなど）も見つける', async () => {
    const { workbench, state } = created();
    workbench.setSource('        LD   A,0x5A\n        LD   (0),A\n        HALT\n');
    await workbench.assemble();
    const before = workbench.board.memory.read(0);
    expect(before).not.toBe(0x5A);
    workbench.step();
    workbench.step();
    workbench.step();
    expect(workbench.board.memory.read(0)).toBe(before);
    expect(workbench.searchHistory({ kind: 'memory', access: 'write', start: 0, end: 0 }, 'backward')).toBe('moved');
    expect(state().history.position).toBe(2);
  });

  it.each([
    ['Reset', (workbench: Workbench) => workbench.reset()],
    ['履歴を記録しない', (workbench: Workbench) => workbench.setHistoryRecording(false)],
  ])('%s で、履歴は消える', async (_label, clear) => {
    const { workbench, state } = await counter();
    workbench.step();
    workbench.step();
    expect(workbench.board.history.length).toBe(2);
    clear(workbench);
    expect(workbench.board.history.length).toBe(0);
    const { cpu } = state();
    workbench.stepBack();
    expect(state().cpu).toEqual(cpu);
  });
});

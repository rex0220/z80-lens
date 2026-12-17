import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';
import { TINY_BASIC } from '../../src/roms/basic';
import { PRESET_PROGRAMS } from '../../src/roms/presets';
import type { AssemblerAdapter } from '../../src/assembler';
import { DEFAULT_SPEED_ID } from '../../src/ui/model/run-scheduler';
import { Workbench } from '../../src/ui/model/workbench';
import { encodeSharedSource } from '../../src/share';
import { buildShareUrl, openStartup, SOURCE_IN_EDITOR_NOTICE } from '../../src/ui/url-share';
import { FakeClock } from '../helpers/fake-clock';
import { assembledProgram } from '../helpers/loaded-program';

// 起動のときに、URL で開くものを決めて入れる（docs/architecture.md S1-4 (a)(b)）。
// 本物の Workbench とアセンブラで確かめる。
// `code` のソースはエディタに入れるだけで、アセンブルしない（他人が作ったソースは、利用者が Assemble を押してから）。

const BASE = 'https://example.test/z80-lens/';

const SHARED = `; Shared program
        ORG  0x0000
        LD   A,0x2A
        HALT
`;

async function codeOf(source: string): Promise<string> {
  const result = await encodeSharedSource(source);
  if (!result.ok) {
    throw new Error(result.reason);
  }
  return result.code;
}

/** 本物のアセンブラを包み、呼ばれた回数を数える。 */
function countingAssembler(): { readonly assembler: AssemblerAdapter; readonly calls: () => number } {
  const real = createAsm80Adapter();
  let calls = 0;
  return {
    assembler: {
      name: real.name,
      assemble: (source) => {
        calls += 1;
        return real.assemble(source);
      },
    },
    calls: () => calls,
  };
}

async function open(href: string) {
  const counting = countingAssembler();
  const workbench = new Workbench({ clock: new FakeClock(), assembler: counting.assembler });
  const result = await openStartup(workbench, href, PRESET_PROGRAMS);
  const outcome = await result.loading;
  return { workbench, snapshot: workbench.getSnapshot(), notice: result.notice, outcome, assembleCalls: counting.calls() };
}

const first = PRESET_PROGRAMS[0]!;

describe('openStartup', () => {
  it('何も無ければ、一覧の最初を載せる（速度は既定のまま、帯なし）', async () => {
    const { snapshot, notice, outcome } = await open(BASE);
    expect(outcome?.status).toBe('loaded');
    expect(snapshot.source).toBe(first.source);
    expect(assembledProgram(snapshot.program)?.source).toBe(first.source);
    expect(snapshot.speedId).toBe(DEFAULT_SPEED_ID);
    expect(notice).toBeUndefined();
  });

  it('?sample= のプログラムを載せ、勧める速度にする（BASIC は 4MHz）', async () => {
    expect(TINY_BASIC.recommendedSpeedId).toBe('4mhz');
    const { snapshot, notice, outcome } = await open(`${BASE}?sample=tiny-basic`);
    expect(outcome?.status).toBe('loaded');
    expect(snapshot.source).toBe(TINY_BASIC.source);
    expect(snapshot.speedId).toBe('4mhz');
    expect(notice).toBeUndefined();
  });

  it('#code= のソースは、エディタに入れるだけ（アセンブルしない。ボードは空、速度は変えない。sample より優先）', async () => {
    const { snapshot, notice, outcome, assembleCalls } = await open(
      `${BASE}?sample=tiny-basic#code=${await codeOf(SHARED)}`,
    );
    expect(outcome).toBeUndefined();
    expect(assembleCalls).toBe(0);
    expect(snapshot.source).toBe(SHARED);
    expect(snapshot.program).toBeUndefined();
    expect(snapshot.dirty).toBe(true);
    expect(snapshot.assembleErrors).toEqual([]);
    expect(snapshot.speedId).toBe(DEFAULT_SPEED_ID);
    expect(notice).toBe(SOURCE_IN_EDITOR_NOTICE);
  });

  it('Assemble を押すと、URL のソースがボードに載る', async () => {
    const { workbench } = await open(`${BASE}#code=${await codeOf(SHARED)}`);
    const outcome = await workbench.assemble();
    expect(outcome.status).toBe('loaded');
    expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(SHARED);
    expect(assembledProgram(workbench.getSnapshot().program)?.assembled.entry).toBe(0x0000);
    expect(workbench.getSnapshot().dirty).toBe(false);
  });

  it('?code= も読む（同じく、エディタに入れるだけ）', async () => {
    const { snapshot, notice, assembleCalls } = await open(`${BASE}?code=${await codeOf(SHARED)}`);
    expect(snapshot.source).toBe(SHARED);
    expect(snapshot.program).toBeUndefined();
    expect(assembleCalls).toBe(0);
    expect(notice).toBe(SOURCE_IN_EDITOR_NOTICE);
  });

  it('アセンブルできないソースも、エディタに入る（エラーは Assemble を押したときに出る）', async () => {
    const broken = '        LD   A,\n';
    const { workbench, snapshot, notice, outcome } = await open(`${BASE}#code=${await codeOf(broken)}`);
    expect(outcome).toBeUndefined();
    expect(snapshot.source).toBe(broken);
    expect(snapshot.program).toBeUndefined();
    expect(snapshot.assembleErrors).toEqual([]);
    expect(notice).toBe(SOURCE_IN_EDITOR_NOTICE);
    expect((await workbench.assemble()).status).toBe('failed');
    expect(workbench.getSnapshot().assembleErrors.length).toBeGreaterThan(0);
  });

  it('CR だけの改行のソースでも、Assemble のエラーは正しい行を指す（エディタと同じ数え方）', async () => {
    const source = '        NOP\r        BADOP 1';
    const { workbench, snapshot } = await open(`${BASE}#code=${await codeOf(source)}`);
    expect(snapshot.source).toBe(source);
    expect((await workbench.assemble()).status).toBe('failed');
    expect(workbench.getSnapshot().assembleErrors.map(({ line }) => line)).toEqual([2]);
  });

  it('サンプル（sample と、一覧の最初）は、今までどおりアセンブルして載せる', async () => {
    expect((await open(`${BASE}?sample=tiny-basic`)).assembleCalls).toBe(1);
    expect((await open(BASE)).assembleCalls).toBe(1);
    expect((await open(`${BASE}?sample=nope#code=1.%%%`)).assembleCalls).toBe(1);
  });

  it('読めない code と sample → 一覧の最初と、2 つの警告', async () => {
    const { snapshot, notice } = await open(`${BASE}?sample=nope#code=1.%%%`);
    expect(snapshot.source).toBe(first.source);
    expect(notice).toEqual({ kind: 'warning', warnings: ['codeInvalid', 'unknownSample'], fallbackTitle: first.title });
  });

  it('読めない code でも、sample が正しければ、そのプログラムと勧める速度', async () => {
    const { snapshot, notice } = await open(`${BASE}?sample=tiny-basic#code=2.AwA`);
    expect(snapshot.source).toBe(TINY_BASIC.source);
    expect(snapshot.speedId).toBe('4mhz');
    expect(notice).toEqual({ kind: 'warning', warnings: ['codeUnsupportedVersion'], fallbackTitle: TINY_BASIC.title });
  });

  it('ソースは、戻った時点でエディタに入っている（アセンブルを待たずに画面を描ける）', async () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    const result = await openStartup(workbench, `${BASE}?sample=tiny-basic`, PRESET_PROGRAMS);
    expect(workbench.getSnapshot().source).toBe(TINY_BASIC.source);
    await result.loading;
  });

  it('画面を使うサンプル（sample=star-catch）を開いたときだけ、usesScreen で知らせる', async () => {
    const results: Record<string, boolean> = {};
    for (const href of [
      `${BASE}?sample=star-catch`,
      `${BASE}?sample=tiny-basic`,
      BASE,
      `${BASE}?sample=nope`,
      `${BASE}?sample=star-catch#code=1.%%%`,
      `${BASE}?sample=star-catch#code=${await codeOf(SHARED)}`,
    ]) {
      const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
      const result = await openStartup(workbench, href, PRESET_PROGRAMS);
      await result.loading;
      results[href.slice(BASE.length).replace(/#code=(?!1\.%%%).*/, '#code=…')] = result.usesScreen;
    }
    expect(results).toEqual({
      '?sample=star-catch': true,
      '?sample=tiny-basic': false,
      '': false,
      '?sample=nope': false,
      // code が読めなければ、sample のほうを開く。
      '?sample=star-catch#code=1.%%%': true,
      // code が先。エディタに入れるだけなので、パネルは開かない。
      '?sample=star-catch#code=…': false,
    });
  });

  it('lang などほかの名前は、開くものに関係しない', async () => {
    const { snapshot, notice } = await open(`${BASE}?lang=en&autorun=1&x=y`);
    expect(snapshot.source).toBe(first.source);
    expect(notice).toBeUndefined();
  });

  it('一覧が空なら、何も載せない', async () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    const result = await openStartup(workbench, `${BASE}?sample=x`, []);
    expect(result).toEqual({
      notice: { kind: 'warning', warnings: ['unknownSample'], fallbackTitle: undefined },
      loading: undefined,
      usesScreen: false,
    });
    expect(workbench.getSnapshot().source).toBe('');
  });
});

describe('共有の URL で開き直す（往復）', () => {
  it.each(PRESET_PROGRAMS.map((preset) => [preset.id, preset] as const))(
    '%s: 同じプログラムが、勧める速度で開く',
    async (_id, preset) => {
      const shared = await buildShareUrl(BASE, preset.source, PRESET_PROGRAMS);
      if (!shared.ok) {
        throw new Error(shared.reason);
      }
      const { snapshot, notice } = await open(shared.url);
      expect(snapshot.source).toBe(preset.source);
      expect(snapshot.speedId).toBe(preset.recommendedSpeedId ?? DEFAULT_SPEED_ID);
      expect(notice).toBeUndefined();
    },
  );

  it('手を加えた BASIC: 同じソースがエディタに入り、Assemble でボードに載る', async () => {
    const edited = TINY_BASIC.source.replace('; Palo Alto Tiny BASIC 2.0', '; Palo Alto Tiny BASIC 2.0 (edited)');
    expect(edited).not.toBe(TINY_BASIC.source);
    const shared = await buildShareUrl(BASE, edited, PRESET_PROGRAMS);
    if (!shared.ok) {
      throw new Error(shared.reason);
    }
    expect(shared.kind).toBe('code');
    const { workbench, snapshot, outcome, notice } = await open(shared.url);
    expect(outcome).toBeUndefined();
    expect(snapshot.source).toBe(edited);
    expect(snapshot.program).toBeUndefined();
    expect(notice).toBe(SOURCE_IN_EDITOR_NOTICE);
    expect((await workbench.assemble()).status).toBe('loaded');
  });
});

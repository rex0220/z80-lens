import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';
import { TINY_BASIC } from '../../src/roms/basic';
import { PRESET_PROGRAMS } from '../../src/roms/presets';
import { DEFAULT_SPEED_ID } from '../../src/ui/model/run-scheduler';
import { Workbench } from '../../src/ui/model/workbench';
import { buildShareUrl, encodeSharedSource, openStartup } from '../../src/ui/url-share';
import { FakeClock } from '../helpers/fake-clock';

// 起動のときに、URL で開くものを決めて載せる（docs/architecture.md S1-4 (a)(b)）。
// 本物の Workbench とアセンブラで確かめる。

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

async function open(href: string) {
  const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
  const result = await openStartup(workbench, href, PRESET_PROGRAMS);
  const outcome = await result.loading;
  return { workbench, snapshot: workbench.getSnapshot(), notice: result.notice, outcome };
}

const first = PRESET_PROGRAMS[0]!;

describe('openStartup', () => {
  it('何も無ければ、一覧の最初を載せる（速度は既定のまま、帯なし）', async () => {
    const { snapshot, notice, outcome } = await open(BASE);
    expect(outcome?.status).toBe('loaded');
    expect(snapshot.source).toBe(first.source);
    expect(snapshot.program?.source).toBe(first.source);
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

  it('#code= のソースを載せる（速度は変えない。sample より優先）', async () => {
    const { snapshot, notice, outcome } = await open(`${BASE}?sample=tiny-basic#code=${await codeOf(SHARED)}`);
    expect(outcome?.status).toBe('loaded');
    expect(snapshot.source).toBe(SHARED);
    expect(snapshot.program?.assembled.entry).toBe(0x0000);
    expect(snapshot.speedId).toBe(DEFAULT_SPEED_ID);
    expect(notice).toBeUndefined();
  });

  it('?code= も読む', async () => {
    const { snapshot } = await open(`${BASE}?code=${await codeOf(SHARED)}`);
    expect(snapshot.source).toBe(SHARED);
  });

  it('アセンブルできないソースも、エディタに入り、アセンブルのエラーを出す', async () => {
    const broken = '        LD   A,\n';
    const { snapshot, notice, outcome } = await open(`${BASE}#code=${await codeOf(broken)}`);
    expect(outcome?.status).toBe('failed');
    expect(snapshot.source).toBe(broken);
    expect(snapshot.program).toBeUndefined();
    expect(snapshot.assembleErrors.length).toBeGreaterThan(0);
    expect(notice).toBeUndefined();
  });

  it('読めない code と sample → 一覧の最初と、2 つの警告', async () => {
    const { snapshot, notice } = await open(`${BASE}?sample=nope#code=1.%%%`);
    expect(snapshot.source).toBe(first.source);
    expect(notice).toEqual({ warnings: ['codeInvalid', 'unknownSample'], fallbackTitle: first.title });
  });

  it('読めない code でも、sample が正しければ、そのプログラムと勧める速度', async () => {
    const { snapshot, notice } = await open(`${BASE}?sample=tiny-basic#code=2.AwA`);
    expect(snapshot.source).toBe(TINY_BASIC.source);
    expect(snapshot.speedId).toBe('4mhz');
    expect(notice).toEqual({ warnings: ['codeUnsupportedVersion'], fallbackTitle: TINY_BASIC.title });
  });

  it('ソースは、戻った時点でエディタに入っている（アセンブルを待たずに画面を描ける）', async () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    const result = await openStartup(workbench, `${BASE}?sample=tiny-basic`, PRESET_PROGRAMS);
    expect(workbench.getSnapshot().source).toBe(TINY_BASIC.source);
    await result.loading;
  });

  it('lang などほかの名前は、開くものに関係しない', async () => {
    const { snapshot, notice } = await open(`${BASE}?lang=en&autorun=1&x=y`);
    expect(snapshot.source).toBe(first.source);
    expect(notice).toBeUndefined();
  });

  it('一覧が空なら、何も載せない', async () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    const result = await openStartup(workbench, `${BASE}?sample=x`, []);
    expect(result).toEqual({ notice: { warnings: ['unknownSample'], fallbackTitle: undefined }, loading: undefined });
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

  it('手を加えた BASIC: 同じソースが開き、ボードに載る', async () => {
    const edited = TINY_BASIC.source.replace('; Palo Alto Tiny BASIC 2.0', '; Palo Alto Tiny BASIC 2.0 (edited)');
    expect(edited).not.toBe(TINY_BASIC.source);
    const shared = await buildShareUrl(BASE, edited, PRESET_PROGRAMS);
    if (!shared.ok) {
      throw new Error(shared.reason);
    }
    expect(shared.kind).toBe('code');
    const { snapshot, outcome, notice } = await open(shared.url);
    expect(outcome?.status).toBe('loaded');
    expect(snapshot.source).toBe(edited);
    expect(notice).toBeUndefined();
  });
});

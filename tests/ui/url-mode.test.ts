import { describe, expect, it } from 'vitest';
import { MODE_PARAM, hasCodeHash, openStartupMode, planStartupMode, withoutHash } from '../../src/ui/url-mode';
import { lrexosBench, withFailedAllocation } from '../helpers/lrexos-workbench';

// URL で渡すボードのモード（`?mode=cpm`。docs/architecture.md S3b-8 (c)）。

const BASE = 'https://example.test/z80-lens/';

describe('起動のときのモード', () => {
  it('名前は mode', () => {
    expect(MODE_PARAM).toBe('mode');
  });

  it.each([
    ['mode が無い', BASE],
    ['mode=standard', `${BASE}?mode=standard`],
    ['ほかの名前だけ', `${BASE}?lang=ja&sample=led-counter`],
    ['# の後ろの mode は読まない', `${BASE}#mode=cpm`],
    ['名前の大文字は別の名前', `${BASE}?MODE=cpm`],
  ])('%s: 標準モード（知らせは無い）', (_, href) => {
    expect(planStartupMode(href)).toEqual({ mode: 'standard', notice: undefined });
  });

  it.each([
    ['mode=cpm だけ', `${BASE}?mode=cpm`],
    ['言語と一緒', `${BASE}?lang=en&mode=cpm`],
    ['# の後ろに、code でないものがある', `${BASE}?mode=cpm#top`],
    ['mode が 2 つあれば、最初のもの', `${BASE}?mode=cpm&mode=x`],
  ])('%s: CP/M モード', (_, href) => {
    expect(planStartupMode(href)).toEqual({ mode: 'cpm', notice: undefined });
  });

  it.each([
    ['知らない値', `${BASE}?mode=msx`],
    ['空の値', `${BASE}?mode=`],
    ['大文字', `${BASE}?mode=CPM`],
    ['前後の空白', `${BASE}?mode=%20cpm`],
    ['知らない値と sample', `${BASE}?mode=x&sample=led-counter`],
    ['mode が 2 つあれば、最初のもの', `${BASE}?mode=x&mode=cpm`],
  ])('%s: 標準モードと警告', (_, href) => {
    expect(planStartupMode(href)).toEqual({ mode: 'standard', notice: 'unknownMode' });
  });

  it.each([
    ['sample', `${BASE}?mode=cpm&sample=led-counter`],
    ['無い sample（開けるかは見ない）', `${BASE}?sample=nothing&mode=cpm`],
    ['空の sample', `${BASE}?mode=cpm&sample=`],
    ['#code=', `${BASE}?mode=cpm#code=1.abc`],
    ['?code=', `${BASE}?code=1.abc&mode=cpm`],
    ['空の #code=', `${BASE}?mode=cpm#code=`],
  ])('mode=cpm と %s: 標準モードで、mode を使わなかったことを知らせる', (_, href) => {
    expect(planStartupMode(href)).toEqual({ mode: 'standard', notice: 'modeUnused' });
  });
});

describe('起動のときに、CP/M モードの部品を読む', () => {
  it('CP/M モードで始めるときだけ読む', async () => {
    let calls = 0;
    const load = () => {
      calls += 1;
      return Promise.resolve('workbench');
    };
    expect(await openStartupMode(`${BASE}?mode=cpm`, load)).toEqual({ cpm: 'workbench', notice: undefined });
    expect(calls).toBe(1);
    expect(await openStartupMode(BASE, load)).toEqual({ cpm: undefined, notice: undefined });
    expect(await openStartupMode(`${BASE}?mode=x`, load)).toEqual({ cpm: undefined, notice: 'unknownMode' });
    expect(await openStartupMode(`${BASE}?mode=cpm&sample=a`, load)).toEqual({ cpm: undefined, notice: 'modeUnused' });
    expect(calls).toBe(1);
  });

  it('読めなければ、標準モードで始めて知らせる（理由は report へ。例外は外へ出さない）', async () => {
    const failure = new Error('offline');
    const reported: unknown[] = [];
    const result = await openStartupMode(`${BASE}?mode=cpm`, () => Promise.reject(failure), (error) => reported.push(error));
    expect(result).toEqual({ cpm: undefined, notice: 'cpmLoadFailed' });
    expect(reported).toEqual([failure]);
  });

  it('読めたときと、読まないときは、report を呼ばない', async () => {
    const reported: unknown[] = [];
    const report = (error: unknown) => reported.push(error);
    await openStartupMode(`${BASE}?mode=cpm`, () => Promise.resolve(1), report);
    await openStartupMode(`${BASE}?mode=x`, () => Promise.reject(new Error('unused')), report);
    expect(reported).toEqual([]);
  });
});

describe('# の後ろのソース', () => {
  it.each([
    [`${BASE}#code=1.abc`, true],
    [`${BASE}#code=`, true],
    [`${BASE}#code`, true],
    [`${BASE}#a=1&code=2`, true],
    [`${BASE}`, false],
    [`${BASE}#`, false],
    [`${BASE}#top`, false],
    [`${BASE}#codes=1`, false],
    [`${BASE}?code=1.abc`, false],
    [`${BASE}?code=1.abc#sample=x`, false],
  ])('%s: %s', (href, expected) => {
    expect(hasCodeHash(href)).toBe(expected);
  });

  it('# の後ろを除いた URL（ほかの部分は変えない）', () => {
    expect(withoutHash(`${BASE}?lang=ja&mode=cpm#code=1.abc`)).toBe(`${BASE}?lang=ja&mode=cpm`);
    expect(withoutHash(`${BASE}#`)).toBe(BASE);
    expect(withoutHash(BASE)).toBe(BASE);
  });
});

// `?mode=lrexos`（docs/architecture.md S4b-5 (a)。要件: Stage 4b の UI-01）。`?mode=cpm` と同じ扱い。
describe('起動のときのモード: lrexos', () => {
  it.each([
    ['mode=lrexos だけ', `${BASE}?mode=lrexos`],
    ['言語と一緒', `${BASE}?lang=en&mode=lrexos`],
    ['# の後ろに、code でないものがある', `${BASE}?mode=lrexos#top`],
    ['mode が 2 つあれば、最初のもの', `${BASE}?mode=lrexos&mode=cpm`],
  ])('%s: lrexos モード', (_, href) => {
    expect(planStartupMode(href)).toEqual({ mode: 'lrexos', notice: undefined });
  });

  it.each([
    ['大文字', `${BASE}?mode=LrexOS`],
    ['前後の空白', `${BASE}?mode=lrexos%20`],
    ['似た名前', `${BASE}?mode=lrexo`],
    ['mode が 2 つあれば、最初のもの', `${BASE}?mode=x&mode=lrexos`],
  ])('%s: 標準モードと警告', (_, href) => {
    expect(planStartupMode(href)).toEqual({ mode: 'standard', notice: 'unknownMode' });
  });

  it.each([
    ['sample', `${BASE}?mode=lrexos&sample=led-counter`],
    ['空の sample', `${BASE}?mode=lrexos&sample=`],
    ['#code=', `${BASE}?mode=lrexos#code=1.abc`],
    ['?code=', `${BASE}?code=1.abc&mode=lrexos`],
  ])('mode=lrexos と %s: 標準モードで、mode を使わなかったことを知らせる', (_, href) => {
    expect(planStartupMode(href)).toEqual({ mode: 'standard', notice: 'modeUnused' });
  });

  it('lrexos モードで始めるときだけ、lrexos モードの部品を読む（CP/M モードの部品は読まない）', async () => {
    const calls = { cpm: 0, lrexos: 0 };
    const loadCpm = () => {
      calls.cpm += 1;
      return Promise.resolve('cpm');
    };
    const loadLrexos = () => {
      calls.lrexos += 1;
      return Promise.resolve('lrexos');
    };
    const reported: unknown[] = [];
    const report = (error: unknown) => reported.push(error);
    expect(await openStartupMode(`${BASE}?mode=lrexos`, loadCpm, report, loadLrexos)).toEqual({
      cpm: undefined,
      lrexos: 'lrexos',
      notice: undefined,
    });
    expect(calls).toEqual({ cpm: 0, lrexos: 1 });
    expect(await openStartupMode(`${BASE}?mode=cpm`, loadCpm, report, loadLrexos)).toEqual({ cpm: 'cpm', notice: undefined });
    expect(await openStartupMode(BASE, loadCpm, report, loadLrexos)).toEqual({ cpm: undefined, notice: undefined });
    expect(await openStartupMode(`${BASE}?mode=lrexos&sample=a`, loadCpm, report, loadLrexos)).toEqual({
      cpm: undefined,
      notice: 'modeUnused',
    });
    expect(calls).toEqual({ cpm: 1, lrexos: 1 });
    expect(reported).toEqual([]);
  });

  it('読めなければ、標準モードで始めて lrexosLoadFailed を知らせる（理由は report へ。例外は外へ出さない）', async () => {
    const failure = new Error('offline');
    const reported: unknown[] = [];
    const result = await openStartupMode(
      `${BASE}?mode=lrexos`,
      () => Promise.resolve('cpm'),
      (error) => reported.push(error),
      () => Promise.reject(failure),
    );
    expect(result).toEqual({ cpm: undefined, notice: 'lrexosLoadFailed' });
    expect(reported).toEqual([failure]);
  });

  it('履歴の確保に失敗して Workbench を作れなければ、読めないときと同じ（標準モードと lrexosLoadFailed。S4b-8。4B17-M05）', async () => {
    const reported: unknown[] = [];
    // 本物の loadLrexos と同じく async（構築の例外は、断られた Promise になる）。
    const loadLrexos = async () => {
      await Promise.resolve();
      return withFailedAllocation(() => lrexosBench().workbench);
    };
    const result = await openStartupMode(
      `${BASE}?mode=lrexos`,
      () => Promise.resolve('cpm'),
      (error) => reported.push(error),
      loadLrexos,
    );
    expect(result).toEqual({ cpm: undefined, notice: 'lrexosLoadFailed' });
    expect(reported).toHaveLength(1);
    expect(reported[0]).toBeInstanceOf(RangeError);
    expect(String(reported[0])).toContain('Array buffer allocation failed');
    // 戻した後は、作れる（もとの Uint16Array に戻っている）。
    expect(Uint16Array.name).toBe('Uint16Array');
    expect(lrexosBench().workbench.getSnapshot().mode).toBe('lrexos');
  });

  it('lrexos モードの部品を読む関数が無ければ、読めないときと同じ（知らせと、report に理由）', async () => {
    const reported: unknown[] = [];
    const result = await openStartupMode(`${BASE}?mode=lrexos`, () => Promise.resolve('cpm'), (error) => reported.push(error));
    expect(result).toEqual({ cpm: undefined, notice: 'lrexosLoadFailed' });
    expect(reported).toHaveLength(1);
    expect(String(reported[0])).toContain('loadLrexos');
  });

  it('読む関数が、同期で投げても、外へ出さない', async () => {
    const reported: unknown[] = [];
    const failure = new Error('sync');
    const result = await openStartupMode(
      `${BASE}?mode=lrexos`,
      () => Promise.resolve('cpm'),
      (error) => reported.push(error),
      () => {
        throw failure;
      },
    );
    expect(result).toEqual({ cpm: undefined, notice: 'lrexosLoadFailed' });
    expect(reported).toEqual([failure]);
  });
});

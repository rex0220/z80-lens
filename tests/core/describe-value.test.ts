import { describe, expect, it } from 'vitest';
import { describeValue } from '../../src/core/describe-value';

// 例外の文に入れる値の書き方（docs/architecture.md S2a-12 (b)・(h)。Codex のレビュー 1 回目と再レビュー 1 回目）。

describe('describeValue', () => {
  it.each([
    { value: 1.5, text: '1.5' },
    { value: -1, text: '-1' },
    { value: Number.NaN, text: 'NaN' },
    { value: 'x', text: 'x' },
    { value: true, text: 'true' },
    { value: undefined, text: 'undefined' },
    { value: null, text: 'null' },
    { value: 10n, text: '10' },
    { value: Symbol('s'), text: 'Symbol(s)' },
  ])('$text: そのまま文字列にする', ({ value, text }) => {
    expect(describeValue(value)).toBe(text);
  });

  it('オブジェクト・配列・関数は種類だけを書き、toString などを呼ばない', () => {
    let calls = 0;
    const counting = {
      toString() {
        calls++;
        return 'called';
      },
      [Symbol.toPrimitive]() {
        calls++;
        return 'called';
      },
    };
    expect(describeValue(counting)).toBe('<object>');
    expect(describeValue({ toString: 0 })).toBe('<object>');
    expect(describeValue(Object.create(null))).toBe('<object>');
    expect(describeValue([1, 2])).toBe('<array>');
    expect(describeValue(() => 0)).toBe('<function>');
    expect(calls).toBe(0);
  });

  it('取り消した Proxy（配列かどうかを判定できない）も落ちない', () => {
    const revokedArray = Proxy.revocable([], {});
    const revokedObject = Proxy.revocable({}, {});
    const revokedFunction = Proxy.revocable(() => 0, {});
    revokedArray.revoke();
    revokedObject.revoke();
    revokedFunction.revoke();
    expect(describeValue(revokedArray.proxy)).toBe('<object>');
    expect(describeValue(revokedObject.proxy)).toBe('<object>');
    expect(describeValue(revokedFunction.proxy)).toBe('<function>');
  });

  it('Proxy のプロパティは読まない（配列の Proxy は配列と書く）', () => {
    let reads = 0;
    const trap = {
      get() {
        reads++;
        throw new Error('unexpected property access');
      },
    };
    expect(describeValue(new Proxy([], trap))).toBe('<array>');
    expect(describeValue(new Proxy({}, trap))).toBe('<object>');
    expect(reads).toBe(0);
  });
});

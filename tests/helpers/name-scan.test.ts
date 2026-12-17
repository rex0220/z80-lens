import { describe, expect, it } from 'vitest';
import { nameReferences } from './name-scan';

const NAMES: ReadonlySet<string> = new Set(['window', 'process', 'location']);
const namesIn = (source: string, file = 'module.ts'): string[] =>
  nameReferences(file, source, NAMES).map(({ name }) => name);

describe('nameReferences（構文木で、決めた名前への参照を探す。S2c2-3 (c)）', () => {
  it('大域の名前の参照を、書かれた順に拾う', () => {
    const source = [
      'const w = window.innerWidth;',
      'process.exit(1);',
      'export const here = () => location.href;',
      'const env = globalThis.process;',
      'type W = typeof window;',
      'const { window: win } = obj;',
    ].join('\n');
    expect(namesIn(source)).toEqual(['window', 'process', 'location', 'window']);
  });

  it('プロパティの名前・オブジェクトのキー・クラスのメンバーの名前は、参照でない', () => {
    const source = [
      'const a = obj.window;',
      'const b = { process: 1, location() { return 1; } };',
      'class C { window = 1; process(): void {} }',
      'interface I { location: string; window(): void }',
      'type Q = Foo.process;',
      "import { window as w } from './x';",
      'export { w as location };',
    ].join('\n');
    expect(namesIn(source)).toEqual([]);
  });

  it('計算するキーと、略記のオブジェクトの値は参照', () => {
    expect(namesIn('const a = obj[window];\nconst b = { [process]: 1 };\nconst c = { location };')).toEqual([
      'window',
      'process',
      'location',
    ]);
  });

  it('同じ名前の局所の変数・引数も数える（厳しい側）', () => {
    expect(namesIn('function f(location: string) { return location; }')).toEqual(['location', 'location']);
  });

  it('コメントと文字列の中は見ない', () => {
    expect(namesIn("// window\n/* process */\nconst s = 'location';\nconst t = `window`;")).toEqual([]);
  });

  it('JSX の要素と属性の名前は参照でない（TSX）', () => {
    expect(namesIn('export const V = () => <div location="x"><window /></div>;', 'view.tsx')).toEqual([]);
  });

  it('読めないソースは、例外にする', () => {
    expect(() => nameReferences('/project/src/share/x.ts', 'const = ;', NAMES)).toThrow(/x\.ts を読めない/);
  });
});

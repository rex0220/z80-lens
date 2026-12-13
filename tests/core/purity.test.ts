import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findOutsideImports, listTypeScriptFiles } from '../helpers/import-scan';

// src/core/ は純粋な TypeScript とする（CLAUDE.md「アーキテクチャ & レイヤー分離」）。
//
// ここでは「src/core/ の外を import していないこと」を検査する。
// window・document・process などグローバルの参照は、DOM と Node.js の型を含めない
// tsconfig.json による型チェック（npm run typecheck）が検出する。
const CORE_DIR = fileURLToPath(new URL('../../src/core', import.meta.url));

describe('src/core の純粋性', () => {
  it('検査対象のファイルが存在する（検査の空振りを防ぐ）', () => {
    expect(listTypeScriptFiles(CORE_DIR).length).toBeGreaterThan(0);
  });

  it('src/core の外（npm パッケージ・Node.js 組み込み・ほかの層）を import していない', () => {
    expect(findOutsideImports(CORE_DIR)).toEqual([]);
  });
});

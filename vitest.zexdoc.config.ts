import { defineConfig } from 'vitest/config';

// ZEXDOC（Z80 の命令セットの検査）を動かす設定。`npm run test:zexdoc` で使う。
//
// 全体で数十億命令を実行するので、既定の `npm run test`（vitest.config.ts）とは分けてある。
export default defineConfig({
  test: {
    name: 'zexdoc',
    environment: 'node',
    include: ['tests/zexdoc/**/*.run.ts'],
    // いちばん大きい検査 1 件でも収まる時間。
    testTimeout: 30 * 60 * 1000,
  },
});

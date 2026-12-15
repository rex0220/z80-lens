import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// テストは 2 つの環境で動かす。
//
// - node: core・assembler・roms と、UI のロジック（src/ui/model/）。DOM の無い Node.js 上で動く
// - dom:  UI のコンポーネント（tests/ui/panels/）と、エディタの画面側（tests/ui/editor/ の .tsx）。
//         happy-dom の上で動く
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'node',
          environment: 'node',
          include: ['tests/**/*.test.ts'],
          // 1 件の制限時間（既定は 5 秒）。重いテスト（命令の総当たり・履歴のでたらめな移動）は、
          // 単独では 1〜2.5 秒でも、ほかのテストと並んで走ると手元で 3.5 秒かかる。
          // GitHub Actions の実行環境は手元より遅いので、余裕を持たせる（docs/architecture.md S1-6 (b)）。
          testTimeout: 30_000,
        },
      },
      {
        plugins: [react()],
        test: {
          name: 'dom',
          environment: 'happy-dom',
          include: ['tests/ui/panels/**/*.test.tsx', 'tests/ui/editor/**/*.test.tsx'],
        },
      },
    ],
  },
});

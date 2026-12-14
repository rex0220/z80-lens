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

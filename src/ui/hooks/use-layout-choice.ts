import { useCallback, useState } from 'react';
import { readLayoutChoice, rememberLayoutChoice } from '../browser-layout';
import type { BoardMode, LayoutChoice } from '../model/layout';

/**
 * 選んだ並び（docs/architecture.md SU3-3 (f)）。始めは、そのモードで覚えた並び（画面を作る時に 1 回だけ読む。
 * モードを切り替えると、画面を作り直すので、切り替えた先のモードの値になる）。
 *
 * 返すのは、今の並びと、選ぶ関数。選ぶ関数は、利用者が選んだ時に呼ぶ（その時だけ覚える。読んだ時や、
 * 画面の大きさで縦に積んだ時は、書かない）。
 */
export function useLayoutChoice(mode: BoardMode): readonly [LayoutChoice, (choice: LayoutChoice) => void] {
  const [choice, setChoice] = useState(() => readLayoutChoice(mode));
  const choose = useCallback(
    (next: LayoutChoice) => {
      setChoice(next);
      rememberLayoutChoice(mode, next);
    },
    [mode],
  );
  return [choice, choose];
}

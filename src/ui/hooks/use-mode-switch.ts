import { useEffect, useRef, useState } from 'react';
import type { BoardMode } from '../../core';
import type { ModeSwitchControl } from '../model/mode-switch';

/** CP/M・lrexos モードの画面の、モードのボタンと切り替えの帯の扱い。 */
export interface ModeSwitchHandlers {
  /** モードのボタン（`ModeToggle` の `onSelect`）。 */
  readonly select: (mode: BoardMode, opener: HTMLButtonElement) => void;
  /** 切り替えの帯の「やめる」。押したモードのボタンへ、フォーカスを戻す。 */
  readonly cancel: () => void;
}

/**
 * CP/M・lrexos モードの画面の、モードのボタンの扱い（docs/architecture.md S4b-5 (a)）。
 *
 * - 「標準」: `leave` を呼ぶ（今の CP/M の流れ）
 * - ほかの OS のモード: 先に `closeOwn` で、画面の持つ標準モードへ戻る確かめを閉じ、ModeShell に頼む
 *   （`control` が無ければ、何もしない）
 * - 切り替えの帯の「やめる」: ModeShell に伝え、押したボタンへフォーカスを戻す。ボタンは、確かめの間は
 *   止まっているので、描き直した後に戻す
 */
export function useModeSwitch(
  control: ModeSwitchControl | undefined,
  leave: (opener: HTMLElement) => void,
  closeOwn: () => void,
): ModeSwitchHandlers {
  const opener = useRef<HTMLElement | null>(null);
  const refocusTarget = useRef<HTMLElement | null>(null);
  const [refocus, setRefocus] = useState(0);

  useEffect(() => {
    const target = refocusTarget.current;
    refocusTarget.current = null;
    target?.focus();
  }, [refocus]);

  return {
    select: (mode, button) => {
      if (mode === 'standard') {
        leave(button);
        return;
      }
      if (control === undefined) {
        return;
      }
      closeOwn();
      opener.current = button;
      control.onSelect(mode);
    },
    cancel: () => {
      control?.confirm?.onCancel();
      if (opener.current !== null) {
        refocusTarget.current = opener.current;
        setRefocus((count) => count + 1);
      }
    },
  };
}

import { useEffect, useState } from 'react';
import { PRESET_PROGRAMS } from '../../roms/presets';
import type { Workbench } from '../model/workbench';
import { planHashChange } from '../url-share';
import type { ShareNotice } from '../url-share';

/** `#` の後ろの変化を受け取るのに使う、ブラウザの部分。`window` がこの形に合う。 */
export interface HashBrowser {
  readonly location: { readonly href: string };
  addEventListener(type: 'hashchange', listener: () => void): void;
  removeEventListener(type: 'hashchange', listener: () => void): void;
}

export interface HashShare {
  /** 読み込む前に確かめている、URL のソース。無ければ undefined。 */
  readonly pendingSource: string | undefined;
  /** 確かめていたソースを読み込む。 */
  readonly openPending: () => void;
  /** 確かめていたソースを読み込まない（エディタはそのまま）。 */
  readonly cancelPending: () => void;
}

/**
 * 開いた後に URL の `#` の後ろが変わったら、`#code=` のソースを開く（docs/architecture.md S1-4 (g)）。
 *
 * - 読めなければ、警告の帯に理由と「エディタの内容は、そのまま」を出す
 * - 手を加えた内容が失われるときは、読み込む前に確かめる（`pendingSource`）
 * - 読み込んだら、前の警告の帯は消す。速度は変えない（起動のときの `#code=` と同じ）
 *
 * 続けて変わったときは、最後の変化の分だけを使う。
 */
export function useHashShare(
  workbench: Workbench,
  setNotice: (notice: ShareNotice | undefined) => void,
  browser: HashBrowser = window,
): HashShare {
  const [pendingSource, setPendingSource] = useState<string>();

  useEffect(() => {
    let generation = 0;
    const onHashChange = (): void => {
      const id = ++generation;
      void planHashChange(browser.location.href, () => workbench.getSnapshot().source, PRESET_PROGRAMS).then(
        (plan) => {
          if (id !== generation) {
            return;
          }
          switch (plan.kind) {
            case 'none':
              setPendingSource(undefined);
              return;
            case 'warning':
              setPendingSource(undefined);
              setNotice({ warnings: [plan.warning], fallbackTitle: undefined, keptCurrent: true });
              return;
            case 'open':
              setPendingSource(undefined);
              setNotice(undefined);
              void workbench.loadSource(plan.source);
              return;
            case 'confirm':
              setNotice(undefined);
              setPendingSource(plan.source);
              return;
          }
        },
      );
    };
    browser.addEventListener('hashchange', onHashChange);
    return () => {
      // 外した後に届いた結果は使わない。
      generation += 1;
      browser.removeEventListener('hashchange', onHashChange);
    };
  }, [workbench, setNotice, browser]);

  return {
    pendingSource,
    openPending: () => {
      if (pendingSource !== undefined) {
        setPendingSource(undefined);
        void workbench.loadSource(pendingSource);
      }
    },
    cancelPending: () => setPendingSource(undefined),
  };
}

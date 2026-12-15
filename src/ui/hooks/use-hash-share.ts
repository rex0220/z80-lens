import { useEffect, useRef, useState } from 'react';
import { PRESET_PROGRAMS } from '../../roms/presets';
import type { Workbench } from '../model/workbench';
import { planHashChange, SOURCE_IN_EDITOR_NOTICE } from '../url-share';
import type { ShareNotice } from '../url-share';

/** `#` の後ろの変化を受け取るのに使う、ブラウザの部分。`window` がこの形に合う。 */
export interface HashBrowser {
  readonly location: { readonly href: string };
  addEventListener(type: 'hashchange', listener: () => void): void;
  removeEventListener(type: 'hashchange', listener: () => void): void;
}

export interface HashShareOptions {
  /**
   * 起動のときに読んだ URL（main.tsx が `openStartup` に渡したもの）。受け取り始めたときに、
   * `#` の後ろがこれと違えば（起動の処理の間に変わった）、変わったときと同じように扱う。
   * 無ければ、受け取り始めたときの URL をもとにする（この確かめはしない）。
   */
  readonly startupHref?: string | undefined;
  /**
   * URL のソースの確かめを出すときと、確かめずにエディタに入れるときに呼ぶ。サンプルの選択の確かめを
   * 閉じるのに使う（読み込む前の確かめは、一度に 1 つだけ出す）。描くたびに変わらない関数を渡す。
   */
  readonly closeOtherConfirm?: (() => void) | undefined;
}

export interface HashShare {
  /** エディタに入れる前に確かめている、URL のソース。無ければ undefined。 */
  readonly pendingSource: string | undefined;
  /** 確かめていたソースを、エディタに入れる（アセンブルはしない）。 */
  readonly openPending: () => void;
  /** 確かめていたソースを入れない（エディタはそのまま）。 */
  readonly cancelPending: () => void;
}

/** 確かめているソースと、それを決めた変化の番号。 */
interface Pending {
  readonly source: string;
  readonly generation: number;
}

/**
 * 開いた後に URL の `#` の後ろが変わったら、`#code=` のソースをエディタに入れる（docs/architecture.md S1-4 (g)）。
 *
 * - アセンブルはしない（起動のときの `#code=` と同じ）。入れたら「Assemble を押すと載る」帯を出す
 * - 読めなければ、警告の帯に理由と「エディタの内容は、そのまま」を出す
 * - 手を加えた内容が失われるときは、入れる前に確かめる（`pendingSource`）
 * - 速度は変えない
 *
 * 続けて変わったときは、最後の変化の分だけを使う。変化が届いた時点で、前の変化の確かめは消す
 * （消す前に押された「開く」も、番号が古ければ何もしない）。最後に扱ったものと同じ `#` の後ろへの
 * 変化は、扱わない。
 */
export function useHashShare(
  workbench: Workbench,
  setNotice: (notice: ShareNotice | undefined) => void,
  { startupHref, closeOtherConfirm }: HashShareOptions = {},
  browser: HashBrowser = window,
): HashShare {
  const [pending, setPending] = useState<Pending>();
  // 届いた変化の番号。確かめの「開く」でも見るので、描き直しをまたいで持つ。
  const generation = useRef(0);

  useEffect(() => {
    // 最後に扱った `#` の後ろ。同じものへの変化は扱わない（ブラウザは送らないが、念のため。
    // 扱った後に出した確かめを、消してしまわないように）。
    let handledHash = new URL(startupHref ?? browser.location.href).hash;
    const onHashChange = (): void => {
      const href = browser.location.href;
      const hash = new URL(href).hash;
      if (hash === handledHash) {
        return;
      }
      handledHash = hash;
      const id = ++generation.current;
      setPending(undefined);
      void planHashChange(href, () => workbench.getSnapshot().source, PRESET_PROGRAMS).then(
        (plan) => {
          if (id !== generation.current) {
            return;
          }
          switch (plan.kind) {
            case 'none':
              return;
            case 'warning':
              setNotice({ kind: 'warning', warnings: [plan.warning], fallbackTitle: undefined, keptCurrent: true });
              return;
            case 'open':
              closeOtherConfirm?.();
              workbench.setSource(plan.source);
              setNotice(SOURCE_IN_EDITOR_NOTICE);
              return;
            case 'confirm':
              closeOtherConfirm?.();
              setNotice(undefined);
              setPending({ source: plan.source, generation: id });
              return;
          }
        },
      );
    };
    browser.addEventListener('hashchange', onHashChange);
    // 起動の処理（ほどく・載せる）の間は、まだ受け取っていない。その間に変わっていれば、ここで扱う。
    onHashChange();
    return () => {
      // 外した後に届いた結果は使わない。
      generation.current += 1;
      browser.removeEventListener('hashchange', onHashChange);
    };
  }, [workbench, setNotice, startupHref, closeOtherConfirm, browser]);

  return {
    pendingSource: pending?.source,
    openPending: () => {
      setPending(undefined);
      // 押した後に `#` の後ろが変わっていれば（描き直す前の古い確かめ）、何もしない。
      // サンプルの選択の確かめは、この確かめを出したときに閉じている（出せば、こちらが閉じる）。
      if (pending !== undefined && pending.generation === generation.current) {
        workbench.setSource(pending.source);
        setNotice(SOURCE_IN_EDITOR_NOTICE);
      }
    },
    cancelPending: () => setPending(undefined),
  };
}

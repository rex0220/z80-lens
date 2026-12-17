import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
   * 起動のときに読んだ URL（main.tsx が `openStartup` に渡したもの）。初めて受け取り始めたときに、
   * `#` の後ろがこれと違えば（起動の処理の間に変わった）、変わったときと同じように扱う。
   * 無ければ、初めて受け取り始めたときの URL をもとにする（この確かめはしない）。受け取り直したとき
   * （effect の再実行）は使わない（それまでに扱ったものを覚えている）。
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
  /** 確かめていたソースを入れない（エディタはそのまま）。確かめの「やめる」。 */
  readonly cancelPending: () => void;
  /**
   * 出している確かめと、出すことにした（まだ描いていない）確かめを、どれも閉じる。サンプルの選択の確かめを
   * 出すときと、サンプルを読み込むときに使う（読み込む前の確かめは、一度に 1 つだけ出す）。
   */
  readonly closePending: () => void;
}

/** 確かめているソースと、それを決めた変化の番号・ボード。 */
interface Pending {
  readonly source: string;
  readonly generation: number;
  readonly workbench: Workbench;
}

/**
 * 開いた後に URL の `#` の後ろが変わったら、`#code=` のソースをエディタに入れる（docs/architecture.md S1-4 (g)）。
 *
 * - アセンブルはしない（起動のときの `#code=` と同じ）。入れたら「Assemble を押すと載る」帯を出す
 * - 読めなければ、警告の帯に理由と「エディタの内容は、そのまま」を出す
 * - 手を加えた内容が失われるときは、入れる前に確かめる（`pendingSource`）
 * - 速度は変えない
 *
 * 続けて変わったときは、最後の変化の分だけを使う。変化が届いた時点で、前の変化の確かめは消す。
 * 最後に扱ったものと同じ `#` の後ろへの変化は、扱わない。
 *
 * 確かめの「開く」「やめる」は、いま出している確かめのものだけが効く。閉じた確かめ・前の変化の確かめの
 * もの（描き直す前の古い関数）は、何もしない（新しい確かめも消さない）。`closePending` は、どの確かめも閉じる。
 * 受け取るのをやめた後（画面を外した後）は、「開く」は何もしない。
 *
 * 受け取り直したとき（渡した関数などが変わって effect が再び走ったとき）は、扱った `#` の後ろを覚えている
 * （やめた確かめを出し直さない・出している確かめを作り直さない）。ほどいている途中だったものは、いまの URL を
 * もう一度ほどく。`workbench` が替わったら、出している確かめを閉じる（前のボードの内容をもとに決めたもの。
 * 替えた後に描いたものから出さず、替える前の関数も効かない。App は替えない）。受け取り直す前の「開く」も、
 * 帯は最後に渡された `setNotice` に出す。
 *
 * ほどく処理が失敗した（ふつうの読めない URL は警告として返るので、内部の誤りだけ）ときは、コンソールに
 * 出して、エディタは変えない。
 */
export function useHashShare(
  workbench: Workbench,
  setNotice: (notice: ShareNotice | undefined) => void,
  { startupHref, closeOtherConfirm }: HashShareOptions = {},
  browser: HashBrowser = window,
): HashShare {
  const [pending, setPending] = useState<Pending>();
  // 届いた変化の番号。ほどき終わった結果が、最後の変化のものかを見る。
  const generation = useRef(0);
  // いま出している確かめの番号（出していなければ undefined）。「開く」「やめる」が古い確かめのものでないかを、
  // 描き直しを待たずに見る。変化が届いたとき・開いたとき・やめたときに、すぐ外す。
  const shownConfirm = useRef<number | undefined>(undefined);
  // 受け取っている間だけ true。外した後に、残った「開く」が呼ばれても、エディタを変えない（「やめる」「閉じる」は、
  // 外した後に呼ばれても、このフックの中しか変えない）。受け取り直したとき（effect の再実行）は、出している
  // 確かめを残し、また効くようにする。
  const listening = useRef(false);
  // 最後に扱った（ほどいている）`#` の後ろ。受け取り直しても持っている。同じものへの変化は扱わない（ブラウザは
  // 送らないが、念のため。扱った後に出した確かめを、消したり出し直したりしないように）。
  // undefined: まだ受け取り始めていない。null: ほどいている途中で受け取るのをやめた（受け取り直したら、いまの
  // URL をもう一度扱う）。
  const handledHash = useRef<string | null | undefined>(undefined);
  // ほどいている途中の変化の番号（無ければ undefined）。
  const decoding = useRef<number | undefined>(undefined);
  // 最後に描いたときの `setNotice`。受け取り直す前の「開く」も、いまの帯に出す。
  const latestNotice = useRef(setNotice);
  // いま出している確かめ（前のボードについて決めたものは、替えた後に描いたものから出さない）。
  const current = pending?.workbench === workbench ? pending : undefined;

  useLayoutEffect(() => {
    latestNotice.current = setNotice;
  }, [setNotice]);

  // ボードが替わったら（外したときも）、出している確かめを閉じる。古い「開く」が前のボードを変えないように。
  // 替えた描画を画面に出すときに閉じる（呼び出し側の layout effect より先。effect を待つ間に「開く」を呼ばれない）。
  useLayoutEffect(
    () => () => {
      shownConfirm.current = undefined;
      setPending(undefined);
    },
    [workbench],
  );

  useEffect(() => {
    listening.current = true;
    if (handledHash.current === undefined) {
      handledHash.current = new URL(startupHref ?? browser.location.href).hash;
    }
    const onHashChange = (): void => {
      const href = browser.location.href;
      const hash = new URL(href).hash;
      if (hash === handledHash.current) {
        return;
      }
      handledHash.current = hash;
      const id = ++generation.current;
      decoding.current = id;
      shownConfirm.current = undefined;
      setPending(undefined);
      void planHashChange(href, () => workbench.getSnapshot().source, PRESET_PROGRAMS).then(
        (plan) => {
          if (id !== generation.current) {
            return;
          }
          decoding.current = undefined;
          switch (plan.kind) {
            case 'none':
              return;
            case 'same':
              // ソースは今のまま。Intel HEX を表示していれば、URL のソース（= エディタのソース）を出す（S2c1-4 (c)）。
              workbench.showEditor();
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
              shownConfirm.current = id;
              setPending({ source: plan.source, generation: id, workbench });
              return;
          }
        },
        (error: unknown) => {
          // ふつうの読めない URL は、警告（`warning`）として返る。ここに来るのは、内部の誤りだけ。エディタは変えない。
          if (id !== generation.current) {
            return;
          }
          decoding.current = undefined;
          console.error(error);
        },
      );
    };
    browser.addEventListener('hashchange', onHashChange);
    // 起動の処理（ほどく・載せる）の間は、まだ受け取っていない。その間に変わっていれば、ここで扱う。
    onHashChange();
    return () => {
      // 外した後に届いた結果は使わない。ほどいている途中なら、受け取り直したときに、いまの URL をもう一度扱う。
      listening.current = false;
      generation.current += 1;
      if (decoding.current !== undefined) {
        decoding.current = undefined;
        handledHash.current = null;
      }
      browser.removeEventListener('hashchange', onHashChange);
    };
  }, [workbench, setNotice, startupHref, closeOtherConfirm, browser]);

  return {
    pendingSource: current?.source,
    openPending: () => {
      // 閉じた確かめ・前の変化の確かめの「開く」なら、何もしない（いま出している確かめも残す）。
      if (!listening.current || current === undefined || current.generation !== shownConfirm.current) {
        return;
      }
      shownConfirm.current = undefined;
      setPending(undefined);
      // サンプルの選択の確かめは、この確かめを出したときに閉じている（出せば、こちらが閉じる）。
      current.workbench.setSource(current.source);
      latestNotice.current(SOURCE_IN_EDITOR_NOTICE);
    },
    cancelPending: () => {
      // 前の変化の確かめの「やめる」は、いま出している確かめを消さない。
      if (current === undefined || current.generation !== shownConfirm.current) {
        return;
      }
      shownConfirm.current = undefined;
      setPending(undefined);
    },
    closePending: () => {
      // どの確かめも閉じる（描き直す前に、次の確かめを出すことにしていても）。ほどいている途中の変化は止めない
      // （ほどき終わって確かめを出すときは、サンプルの選択の確かめを閉じる）。
      shownConfirm.current = undefined;
      setPending(undefined);
    },
  };
}

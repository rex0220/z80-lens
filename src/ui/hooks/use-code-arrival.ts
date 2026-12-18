import { useEffect, useEffectEvent, useRef } from 'react';
import { hasCodeHash } from '../url-mode';
import type { HashBrowser } from './use-hash-share';

/**
 * CP/M モードの間に、URL の `#` の後ろが変わったら、そこにソース（`#code=`）があるかを知らせる
 * （docs/architecture.md S3b-8 (c)）。CP/M モードにはエディタが無いので、ここではほどかない
 * （標準モードへ切り替えた後に、標準モードの画面がほどいて開く）。
 *
 * - `#code=` がある変化: `onChange(true)`（切り替えるかを確かめる）
 * - `#code=` が無い変化: `onChange(false)`（出している確かめは、もう要らない）
 * - 最後に見たものと同じ `#` の後ろへの変化は、知らせない
 *
 * `startupHref` は、起動のときに読んだ URL。受け取り始めたときに、`#` の後ろがこれと違えば（起動の処理の
 * 間に変わった）、変わったときと同じように知らせる。無ければ、受け取り始めたときの URL をもとにする。
 */
export function useCodeArrival(
  onChange: (hasCode: boolean) => void,
  startupHref?: string | undefined,
  browser: HashBrowser = window,
): void {
  // 最後に見た `#` の後ろ。受け取り直しても（effect の再実行）持っている。
  const seenHash = useRef<string | undefined>(undefined);
  const notify = useEffectEvent(onChange);

  useEffect(() => {
    seenHash.current ??= new URL(startupHref ?? browser.location.href).hash;
    const onHashChange = (): void => {
      const href = browser.location.href;
      const hash = new URL(href).hash;
      if (hash === seenHash.current) {
        return;
      }
      seenHash.current = hash;
      notify(hasCodeHash(href));
    };
    browser.addEventListener('hashchange', onHashChange);
    onHashChange();
    return () => browser.removeEventListener('hashchange', onHashChange);
  }, [startupHref, browser]);
}

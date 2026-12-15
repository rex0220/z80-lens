import { useEffect, useRef, useState } from 'react';
import { PRESET_PROGRAMS } from '../../roms/presets';
import { useMessages } from '../hooks/use-lang';
import { buildShareUrl } from '../url-share';

/** 「コピーしました」を出しておく時間（ミリ秒）。 */
export const COPIED_NOTICE_MS = 2000;

/** ここで使う、ブラウザの部分。`window` がこの形に合う（テストでは偽物を渡す）。 */
export interface ShareBrowser {
  readonly location: { readonly origin: string; readonly pathname: string };
  /** 安全でない接続（http の別のマシンなど）では、`clipboard` が無い。 */
  readonly navigator: { readonly clipboard?: Pick<Clipboard, 'writeText'> | undefined };
}

/** 押した結果。どれも、そのときのソースを持つ（ソースに手を加えたら、表示を消す）。 */
type ShareState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'copied' | 'codeTooLarge' | 'shareFailed'; readonly source: string }
  | { readonly kind: 'manual'; readonly source: string; readonly url: string };

const IDLE: ShareState = { kind: 'idle' };

interface ShareButtonProps {
  /** 今のエディタのソース（ボードに反映していない変更も含む）。 */
  readonly source: string;
  readonly browser?: ShareBrowser;
}

/**
 * 共有のボタン（docs/architecture.md S1-4 (e)）。押すと、今のソースを開く URL を作ってコピーする。
 *
 * - コピーできたら、2 秒ほど「コピーしました」を出す
 * - コピーできなければ（権限が無い、`clipboard` が無いなど）、URL を選んだ状態の欄に出す
 * - 上限を越えるソースなどで URL を作れなければ、その理由を出す
 *
 * 続けて押したときは、最後に押した分の結果だけを出す。
 */
export function ShareButton({ source, browser = window }: ShareButtonProps) {
  const t = useMessages();
  const [state, setState] = useState<ShareState>(IDLE);
  const request = useRef(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.kind !== 'copied') {
      return undefined;
    }
    const timer = setTimeout(() => setState(IDLE), COPIED_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    if (state.kind === 'manual') {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [state]);

  const share = async (): Promise<void> => {
    const id = ++request.current;
    // 前の結果は、押した時点で消す（最後に押した分の結果だけを出す）。
    setState(IDLE);
    const shared = source;
    const base = `${browser.location.origin}${browser.location.pathname}`;
    const result = await buildShareUrl(base, shared, PRESET_PROGRAMS);
    if (id !== request.current) {
      return;
    }
    if (!result.ok) {
      setState({ kind: result.reason, source: shared });
      return;
    }
    let copied = false;
    try {
      const clipboard = browser.navigator.clipboard;
      if (clipboard !== undefined) {
        await clipboard.writeText(result.url);
        copied = true;
      }
    } catch {
      // 下で、手でコピーする欄を出す。
    }
    if (id === request.current) {
      setState(copied ? { kind: 'copied', source: shared } : { kind: 'manual', source: shared, url: result.url });
    }
  };

  const close = (): void => {
    setState(IDLE);
    buttonRef.current?.focus();
  };

  // 結果は、押したときと同じソースのあいだだけ出す。
  const shown = state.kind !== 'idle' && state.source === source ? state : undefined;

  return (
    // Escape は、ボタンと結果の枠の、どちらにフォーカスがあっても受け取る（「大きすぎる」「作れない」のときは、
    // フォーカスはボタンに残る）。「コピーしました」は 2 秒で消えるので、閉じない。
    <div
      className="relative"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && shown !== undefined && shown.kind !== 'copied') {
          close();
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        title={t.share.title}
        onClick={() => void share()}
        className="rounded border border-line px-3 py-1 text-sm text-ink hover:bg-raised"
      >
        {t.share.button}
      </button>
      {/*
        結果の文は、読み上げにも伝える（role="status" は実行の状態の表示が使っているので、aria-live で）。
        枠はエディタの上に重ねる（エディタの行番号の欄より上）。
      */}
      <div aria-live="polite" data-share-result="" className="absolute right-0 top-full z-[300] mt-1">
        {shown === undefined ? null : (
          <div
            data-share-state={shown.kind}
            className={`flex flex-col gap-2 rounded border border-line bg-raised px-3 py-2 text-sm shadow-lg ${
              shown.kind === 'manual' ? 'w-[min(28rem,80vw)]' : 'w-max max-w-[min(28rem,80vw)]'
            }`}
          >
            <p className={`m-0 ${shown.kind === 'copied' ? 'text-ok' : shown.kind === 'manual' ? 'text-ink' : 'text-changed'}`}>
              {shown.kind === 'copied' ? t.share.copied : shown.kind === 'manual' ? t.share.manual : t.share[shown.kind]}
            </p>
            {shown.kind === 'manual' ? (
              <input
                ref={inputRef}
                readOnly
                value={shown.url}
                aria-label={t.share.urlLabel}
                onFocus={(event) => event.currentTarget.select()}
                className="w-full rounded border border-line bg-panel px-2 py-1 font-mono text-xs text-ink"
              />
            ) : null}
            {shown.kind === 'copied' ? null : (
              <button
                type="button"
                onClick={close}
                className="self-end rounded border border-line px-2 py-0.5 text-ink hover:bg-panel"
              >
                {t.share.close}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

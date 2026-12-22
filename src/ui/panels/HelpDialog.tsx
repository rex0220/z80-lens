import { useEffect, useId, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import type { Lang } from '../i18n';
import { HELP_TEXTS } from '../i18n/help';
import type { HelpRow, HelpSection, HelpTabId, HelpTexts } from '../i18n/help';
import { HELP_SCREEN_ROWS, HELP_TABS, helpLinks, parseHelpText } from '../model/help';
import { tabKeyTarget } from '../model/layout';
import type { BoardMode } from '../model/layout';

// 使い方の案内のダイアログ（docs/architecture.md HL-3 (c)〜(f)）。
//
// ブラウザの `<dialog>` を `showModal()` で開く。後ろの操作とフォーカスを止めるのと、Escape で閉じるのは、
// ブラウザに任せる。文は src/ui/i18n/help-ja.ts・help-en.ts、文によらない決まりは src/ui/model/help.ts。

/**
 * ダイアログそのもの。大きさは中身によらない（タブを替えても変わらない）。余白と枠は付けず、中の箱が全体を覆う
 * （背景のクリックは、この要素に届くので、中のクリックと間違えないように）。
 */
const DIALOG_CLASS =
  'm-auto h-[min(44rem,calc(100dvh-2rem))] max-h-none w-[min(56rem,calc(100vw-2rem))] max-w-none bg-transparent p-0 text-ink backdrop:bg-canvas/80';
const BOX_CLASS = 'flex h-full flex-col overflow-hidden rounded-lg border border-line bg-panel text-sm leading-relaxed';

const TAB_CLASS = 'rounded px-2.5 py-1 font-semibold whitespace-nowrap';
const TAB_SELECTED_CLASS = 'bg-raised text-ink shadow-[inset_0_-2px_0_var(--color-accent)]';
const TAB_IDLE_CLASS = 'text-muted hover:bg-raised hover:text-ink';

/** 「名前｜説明」の 1 行。幅 40rem より狭ければ、名前の下に説明を置く。 */
const ROW_CLASS = 'grid gap-x-4 border-t border-raised py-1.5 sm:grid-cols-[13rem_minmax(0,1fr)]';

/** 印の付いた文。HTML としては読まない。 */
function HelpText({ text }: { readonly text: string }) {
  return parseHelpText(text).map((part, index) => {
    switch (part.kind) {
      case 'text':
        return part.text;
      case 'name':
        return (
          <strong key={index} className="font-semibold text-accent">
            {part.text}
          </strong>
        );
      case 'code':
        return (
          <code key={index} className="rounded bg-raised px-1 py-px font-mono wrap-anywhere text-ink">
            {part.text}
          </code>
        );
      case 'key':
        return (
          <kbd key={index} className="rounded border border-b-2 border-line px-1 font-mono text-xs">
            {part.text}
          </kbd>
        );
    }
  });
}

function HelpRows({ rows }: { readonly rows: readonly HelpRow[] }) {
  return (
    <dl className="m-0">
      {rows.map((row) => (
        <div key={row.name} className={ROW_CLASS}>
          <dt className="font-semibold">
            <HelpText text={row.name} />
          </dt>
          <dd className="m-0">
            <HelpText text={row.text} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function HelpSections({ sections }: { readonly sections: readonly HelpSection[] }) {
  return sections.map(({ heading, rows, note }) => (
    <section key={heading} className="mt-4 first:mt-0">
      <h3 className="m-0 mb-1.5 font-semibold text-muted">{heading}</h3>
      <HelpRows rows={rows} />
      {note === undefined ? null : (
        <p className="m-0 mt-2 text-muted">
          <HelpText text={note} />
        </p>
      )}
    </section>
  ));
}

/** 「はじめに」: 番号の付いた手順と、補足。 */
function HelpStart({ start, mode }: { readonly start: HelpTexts['start']; readonly mode: BoardMode }) {
  return (
    <>
      <p className="m-0 mb-3">
        <HelpText text={start.intro[mode]} />
      </p>
      {/* 印の無い並びは、並びとして読み上げないブラウザがあるので、`role` を書く。番号は、並びの順で伝わる。 */}
      <ol role="list" className="m-0 list-none p-0">
        {start.steps[mode].map(({ action, result }, index) => (
          <li key={action} className="flex gap-3 border-t border-raised py-1.5">
            <span
              aria-hidden="true"
              className="flex size-6 shrink-0 items-center justify-center rounded-full bg-raised font-semibold"
            >
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className="m-0 font-semibold">
                <HelpText text={action} />
              </p>
              <p className="m-0 text-muted">
                <HelpText text={result} />
              </p>
            </div>
          </li>
        ))}
      </ol>
      <ul className="m-0 mt-3 list-disc border-t border-line pt-3 pl-5 text-muted">
        {start.notes.map((note) => (
          <li key={note}>
            <HelpText text={note} />
          </li>
        ))}
      </ul>
    </>
  );
}

/** 「キー操作」: 3 列の表。幅 40rem より狭ければ、1 行の 3 つの欄を縦に積む。 */
function HelpKeys({ keys }: { readonly keys: HelpTexts['keys'] }) {
  const cell = 'py-1 pr-3 align-top max-sm:block max-sm:p-0';
  return (
    <table className="w-full border-collapse max-sm:block">
      <thead className="text-left text-muted max-sm:hidden">
        <tr>
          <th className="py-1 pr-3 font-semibold">{keys.columns.where}</th>
          <th className="py-1 pr-3 font-semibold">{keys.columns.key}</th>
          <th className="py-1 font-semibold">{keys.columns.action}</th>
        </tr>
      </thead>
      <tbody className="max-sm:block">
        {keys.rows.map(({ where, key, action }) => (
          <tr key={`${where} ${key}`} className="border-t border-raised max-sm:block max-sm:py-1.5">
            <td className={cell}>
              <HelpText text={where} />
            </td>
            <td className={cell}>
              <HelpText text={key} />
            </td>
            <td className={cell}>
              <HelpText text={action} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

interface HelpContentProps {
  readonly texts: HelpTexts;
  readonly mode: BoardMode;
  readonly tab: HelpTabId;
}

/** 選んでいるタブの中身。 */
function HelpContent({ texts, mode, tab }: HelpContentProps) {
  switch (tab) {
    case 'start':
      return <HelpStart start={texts.start} mode={mode} />;
    case 'screen':
      return (
        <>
          <p className="m-0 mb-3">
            <HelpText text={texts.screen.intro} />
          </p>
          <HelpRows rows={HELP_SCREEN_ROWS[mode].map((id) => texts.screen.rows[id])} />
        </>
      );
    case 'time':
      return <HelpSections sections={texts.time.sections} />;
    case 'modes':
      return <HelpSections sections={texts.modes.sections} />;
    case 'keys':
      return <HelpKeys keys={texts.keys} />;
  }
}

interface HelpDialogProps {
  readonly mode: BoardMode;
  readonly lang: Lang;
  readonly tab: HelpTabId;
  /** 開いた時の、中身のスクロールの位置（px）。後から変えても、動かさない。 */
  readonly startTop: number;
  readonly onTabChange: (tab: HelpTabId) => void;
  /** 閉じた後に呼ぶ（×・「閉じる」・背景・Escape のどれでも）。`top` は、閉じた時のスクロールの位置。 */
  readonly onClose: (top: number) => void;
}

/** 使い方の案内のダイアログ。描かれたら開く。閉じたら `onClose` を呼ぶので、親が外す。 */
export function HelpDialog({ mode, lang, tab, startTop, onTabChange, onClose }: HelpDialogProps) {
  const texts = HELP_TEXTS[lang];
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const firstTop = useRef(startTop);
  // 読んでいる所。閉じた後は、隠れて 0 と読めるので、スクロールのたびに覚えておく。
  const top = useRef(startTop);
  // ポインターを押した所も、離した所も、背景だったか。
  const onBackdrop = useRef(false);

  useEffect(() => {
    const element = dialog.current;
    // 開発のときの StrictMode は、この処理を 2 回行う。後始末では閉じない（閉じると `close` が来る）。
    if (element === null || element.open) {
      return;
    }
    element.showModal();
    element.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    if (panel.current !== null) {
      panel.current.scrollTop = firstTop.current;
    }
  }, []);

  const close = (): void => dialog.current?.close();
  const select = (next: HelpTabId): void => {
    if (next !== tab) {
      top.current = 0;
      onTabChange(next);
    }
  };
  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, from: HelpTabId): void => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const target = tabKeyTarget(HELP_TABS, from, event.key);
    if (target === undefined) {
      return;
    }
    event.preventDefault();
    select(target);
    event.currentTarget.parentElement?.querySelector<HTMLElement>(`[data-help-tab="${target}"]`)?.focus();
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}title`}
      className={DIALOG_CLASS}
      onClose={() => onClose(top.current)}
      onPointerDown={(event) => {
        onBackdrop.current = event.target === event.currentTarget;
      }}
      onPointerUp={(event) => {
        onBackdrop.current &&= event.target === event.currentTarget;
      }}
      onClick={(event) => {
        // 中で押して外で離したクリック（文字を選んだときなど）も、この要素に届く。押した所と離した所で見分ける。
        if (event.target === event.currentTarget && onBackdrop.current) {
          close();
        }
      }}
    >
      <div className={BOX_CLASS}>
        <div className="flex items-center justify-between gap-3 py-2 pr-3 pl-4">
          <h2 id={`${id}title`} className="m-0 text-base font-bold">
            {texts.titles[mode]}
          </h2>
          <button
            type="button"
            aria-label={texts.close}
            title={texts.close}
            onClick={close}
            className="size-7.5 shrink-0 rounded text-lg leading-none text-muted hover:bg-raised hover:text-ink"
          >
            ×
          </button>
        </div>
        <div
          role="tablist"
          aria-label={texts.tabList}
          className="flex shrink-0 flex-wrap gap-1 border-b border-line px-3 pb-2"
        >
          {HELP_TABS.map((value) => {
            const selected = value === tab;
            return (
              <button
                key={value}
                type="button"
                role="tab"
                id={`${id}tab-${value}`}
                data-help-tab={value}
                aria-selected={selected}
                aria-controls={`${id}panel`}
                tabIndex={selected ? 0 : -1}
                onClick={() => select(value)}
                onKeyDown={(event) => onTabKeyDown(event, value)}
                className={`${TAB_CLASS} ${selected ? TAB_SELECTED_CLASS : TAB_IDLE_CLASS}`}
              >
                {texts.tabs[value]}
              </button>
            );
          })}
        </div>
        {/* タブを替えたら、新しい箱にする（スクロールを頭に戻す）。キーボードでもスクロールできるように、フォーカスを受ける。 */}
        <div
          key={tab}
          ref={panel}
          role="tabpanel"
          id={`${id}panel`}
          aria-labelledby={`${id}tab-${tab}`}
          tabIndex={0}
          onScroll={(event) => {
            if (dialog.current?.open === true) {
              top.current = event.currentTarget.scrollTop;
            }
          }}
          className="min-h-0 flex-1 overflow-auto overscroll-contain px-4 py-3 focus-visible:-outline-offset-2!"
        >
          <HelpContent texts={texts} mode={mode} tab={tab} />
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line px-4 py-2">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {helpLinks(lang, mode).map(({ label, url }) => (
              <a key={label} href={url} target="_blank" rel="noopener noreferrer" className="text-accent underline">
                {texts.links[label]}
                <span className="sr-only">{` ${texts.links.newTab}`}</span>
              </a>
            ))}
          </div>
          <button type="button" onClick={close} className="ml-auto rounded border border-line px-3 py-1 hover:bg-raised">
            {texts.close}
          </button>
        </div>
      </div>
    </dialog>
  );
}

import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { UartState } from '../../core';
import { useMessages } from '../hooks/use-lang';
import { describeUartDrops, describeUartQueue, inputBlockOf } from '../model/device-view';
import { formatCount } from '../model/format';
import { ENTER_KEY_MODES, NEWLINE_MODES, TERMINAL_LINE_HEIGHT, visibleLineWindow } from '../model/terminal';
import type { EnterKeyMode, NewlineMode, TerminalScreen, TerminalSettings } from '../model/terminal';
import type { InputBlock, Workbench } from '../model/workbench';
import { Panel } from './Panel';
import { useOneScreen } from './Slot';

/** lrexos モードの、ファイルの終わりを送るボタンの表示（キーの名前）。言語によらず同じ。 */
export const END_OF_FILE_LABEL = 'Ctrl+D';

interface TerminalPanelProps {
  readonly workbench: Workbench;
  readonly screen: TerminalScreen;
  readonly settings: TerminalSettings;
  readonly uart: UartState;
  /** 履歴の過去の位置を表示中か（そのあいだは入力できない）。 */
  readonly inPast: boolean;
  /**
   * 入力を受けない理由（写しの `inputBlocked`。lrexos モード。docs/architecture.md S4b-4 (c)）。渡したときは、
   * これで止める（「Reset が要る」の間も止まる）。標準・CP/M モードでは渡さない（`inPast` で止める）。
   */
  readonly inputBlocked?: InputBlock | undefined;
  /**
   * Ctrl+D（入力の終わり。`0x04`）を送れるか（lrexos モード。docs/architecture.md S4b-4 (h)・S4b-5 (b)）。
   * 真なら、Break の隣に「Ctrl+D」のボタンを出し、ターミナルの中の Ctrl+D を送る。標準・CP/M モードでは渡さない
   * （Ctrl+D は、今のとおり何もしない）。
   */
  readonly endOfFile?: boolean | undefined;
}

const ENTER_KEY_LABELS: Readonly<Record<EnterKeyMode, string>> = {
  cr: 'CR',
  lf: 'LF',
  crlf: 'CR+LF',
};

/** 画面のいちばん下から、この高さ（ピクセル）以内までスクロールしていれば、出力を追いかける。 */
const STICK_TO_BOTTOM_MARGIN = 8;

interface LineProps {
  readonly text: string;
}

/** 画面の 1 行。文字が変わった行だけを描き直す。 */
const TerminalLine = memo(function TerminalLine({ text }: LineProps) {
  return (
    <div className="whitespace-pre" style={{ height: TERMINAL_LINE_HEIGHT }} data-terminal-line="true">
      {text}
    </div>
  );
});

interface CursorLineProps {
  readonly text: string;
  readonly column: number;
}

/** カーソルのある行（最後の行）。カーソルの位置の文字を、反転か枠で示す。 */
function CursorLine({ text, column }: CursorLineProps) {
  const padded = text.padEnd(column, ' ');
  return (
    <div
      className="whitespace-pre"
      style={{ height: TERMINAL_LINE_HEIGHT }}
      data-terminal-line="true"
      data-terminal-cursor-line="true"
    >
      {padded.slice(0, column)}
      <span
        data-terminal-cursor={column}
        className="outline-1 -outline-offset-1 outline-muted group-focus-within:bg-ink group-focus-within:text-canvas group-focus-within:outline-none"
      >
        {padded.charAt(column) || ' '}
      </span>
      {padded.slice(column + 1)}
    </div>
  );
}

// 1 画面の並びでは、パネルを区画の高さいっぱいに広げ、行を出す枠が、残りの高さを取る
// （docs/architecture.md SU2-3 (e)）。区画が低くても、枠は数行ぶんの高さ（10rem）を保つ。
const BODY_CLASS = 'flex flex-col gap-2';
const FRAME_BODY_CLASS = 'flex min-h-0 flex-1 flex-col gap-2';
const SCREEN_BOX_CLASS =
  'group relative rounded border border-line bg-canvas focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent';
const FRAME_SCREEN_BOX_CLASS = `flex min-h-40 flex-1 flex-col ${SCREEN_BOX_CLASS}`;
const SCREEN_SIZE_CLASS = 'h-72';
const FRAME_SCREEN_SIZE_CLASS = 'min-h-0 flex-1';

/**
 * UART ターミナル: CPU が UART へ送った文字を表示し、キー入力と貼り付けを UART へ送る。
 * 画面の内容と改行の扱いは `model/terminal.ts`、送受信は Workbench が受け持つ。
 */
export const TerminalPanel = memo(function TerminalPanel({
  workbench,
  screen,
  settings,
  uart,
  inPast,
  inputBlocked,
  endOfFile = false,
}: TerminalPanelProps) {
  const block = inputBlockOf(inPast, inputBlocked);
  const blocked = block !== undefined;
  // 入力できない理由の文を、Break のボタンと入力欄から参照する（読み上げで、一緒に伝わる）。
  const noticeId = useId();
  const t = useMessages();
  const oneScreen = useOneScreen();
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** 日本語入力などで、変換の途中か。 */
  const composingRef = useRef(false);
  /** 画面のいちばん下を見ているか（見ていれば、出力に合わせてスクロールする）。 */
  const [stick, setStick] = useState(true);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [skipped, setSkipped] = useState(0);

  // 枠の高さを測る。枠の大きさが変わったら測り直す。
  useEffect(() => {
    const container = scrollRef.current;
    if (container === null) {
      return;
    }
    const measure = (): void => setViewportHeight(container.clientHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // 新しい出力が来たら、いちばん下を見ているときだけ、下までスクロールする。
  useLayoutEffect(() => {
    const container = scrollRef.current;
    if (container !== null && stick) {
      container.scrollTop = container.scrollHeight;
    }
  }, [screen, stick, viewportHeight]);

  const send = useCallback(
    (text: string) => {
      if (text === '') {
        return;
      }
      const result = workbench.typeText(text);
      if (result.refused) {
        // 過去の位置を表示中。何も送っていないので、知らせも変えない。
        return;
      }
      setSkipped(result.skipped);
      // 打ったら、いちばん下（カーソルのある行）へ戻る。
      setStick(true);
    },
    [workbench],
  );

  /** 入力欄にたまった文字を送って、入力欄を空にする。 */
  const flushInput = (): void => {
    const input = inputRef.current;
    if (input === null || composingRef.current) {
      return;
    }
    const text = input.value;
    input.value = '';
    send(text);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.nativeEvent.isComposing || composingRef.current) {
      return;
    }
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
    const control = event.ctrlKey && !event.metaKey && !event.altKey;
    if (control && event.key.toLowerCase() === 'c') {
      event.preventDefault();
      workbench.sendBreak();
      setStick(true);
    } else if (endOfFile && control && event.key.toLowerCase() === 'd') {
      // ブラウザの Ctrl+D（ブックマーク）より先に受ける。送れたかは、画面の ^D で分かる（Workbench が書く）。
      event.preventDefault();
      workbench.sendEndOfFile();
      setStick(true);
    } else if (plain && event.key === 'Enter') {
      event.preventDefault();
      send('\n');
    } else if (plain && event.key === 'Backspace') {
      event.preventDefault();
      send('\b');
    }
  };

  const focusInput = (): void => {
    // 過去の位置を表示中は、入力欄が無効なので、フォーカスは移らない。
    // 画面の文字を選んでいる（コピーしようとしている）ときは、選択を消さない。
    const selection = typeof window === 'undefined' ? null : window.getSelection();
    if (selection !== null && !selection.isCollapsed) {
      return;
    }
    inputRef.current?.focus({ preventScroll: true });
  };

  const lineCount = screen.lines.length;
  const lastIndex = lineCount - 1;
  const lineWindow = visibleLineWindow(lineCount, scrollTop, viewportHeight, stick);
  const linesAfter = lineCount - lineWindow.first - lineWindow.count;
  const dropWarning = describeUartDrops(uart, t.devices);

  return (
    <Panel title={t.terminal.title} fill={oneScreen}>
      <div className={oneScreen ? FRAME_BODY_CLASS : BODY_CLASS}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
          <label className="flex items-center gap-2">
            {t.terminal.enterKey}
            <select
              value={settings.enterKey}
              onChange={(event) =>
                workbench.setTerminalSettings({ enterKey: event.target.value as EnterKeyMode })
              }
              className="rounded border border-line bg-raised px-2 py-1 font-mono text-sm text-ink"
            >
              {ENTER_KEY_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {ENTER_KEY_LABELS[mode]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            {t.terminal.newline}
            <select
              value={settings.newline}
              onChange={(event) =>
                workbench.setTerminalSettings({ newline: event.target.value as NewlineMode })
              }
              className="rounded border border-line bg-raised px-2 py-1 text-sm text-ink"
            >
              {NEWLINE_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {t.terminal.newlineModes[mode]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.localEcho}
              onChange={(event) => workbench.setTerminalSettings({ localEcho: event.target.checked })}
              className="accent-accent"
            />
            {t.terminal.localEcho}
          </label>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => workbench.sendBreak()}
              disabled={blocked}
              aria-describedby={blocked ? noticeId : undefined}
              title={t.terminal.breakTitle}
              className="rounded border border-line px-3 py-1 text-sm font-semibold text-ink enabled:hover:bg-raised disabled:cursor-not-allowed disabled:text-faint"
            >
              {t.terminal.breakButton}
            </button>
            {endOfFile ? (
              <button
                type="button"
                data-terminal="end-of-file"
                onClick={() => {
                  workbench.sendEndOfFile();
                  setStick(true);
                }}
                disabled={blocked}
                aria-describedby={blocked ? noticeId : undefined}
                title={t.terminal.endOfFileTitle}
                className="rounded border border-line px-3 py-1 text-sm font-semibold text-ink enabled:hover:bg-raised disabled:cursor-not-allowed disabled:text-faint"
              >
                {END_OF_FILE_LABEL}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => workbench.clearTerminal()}
              className="rounded border border-line px-3 py-1 text-sm font-semibold text-ink hover:bg-raised"
            >
              {t.terminal.clear}
            </button>
          </div>
        </div>

        {/* 画面と、キー入力を受ける入力欄。入力欄は見えないが、画面を押すとここにフォーカスが入る。 */}
        <div className={oneScreen ? FRAME_SCREEN_BOX_CLASS : SCREEN_BOX_CLASS}>
          <div
            ref={scrollRef}
            role="log"
            aria-label={t.terminal.output}
            data-terminal="screen"
            onClick={focusInput}
            onScroll={(event) => {
              const target = event.currentTarget;
              setScrollTop(target.scrollTop);
              setStick(
                target.scrollHeight - target.scrollTop - target.clientHeight <= STICK_TO_BOTTOM_MARGIN,
              );
            }}
            className={`${oneScreen ? FRAME_SCREEN_SIZE_CLASS : SCREEN_SIZE_CLASS} overflow-auto px-2 py-1 font-mono text-sm leading-5 text-ink ${
              blocked ? 'cursor-not-allowed' : 'cursor-text'
            }`}
          >
            {/* 描いていない行のぶんの高さ。スクロールバーの長さと位置を、全部の行のぶんに保つ。 */}
            {lineWindow.first > 0 ? (
              <div aria-hidden="true" style={{ height: lineWindow.first * TERMINAL_LINE_HEIGHT }} />
            ) : null}
            {screen.lines.slice(lineWindow.first, lineWindow.first + lineWindow.count).map((text, offset) => {
              const index = lineWindow.first + offset;
              return index === lastIndex ? (
                <CursorLine
                  key={screen.firstLineNumber + index}
                  text={text}
                  column={screen.cursorColumn}
                />
              ) : (
                <TerminalLine key={screen.firstLineNumber + index} text={text} />
              );
            })}
            {linesAfter > 0 ? (
              <div aria-hidden="true" style={{ height: linesAfter * TERMINAL_LINE_HEIGHT }} />
            ) : null}
          </div>
          <textarea
            ref={inputRef}
            aria-label={t.terminal.input}
            rows={1}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            disabled={blocked}
            aria-describedby={blocked ? noticeId : undefined}
            onKeyDown={onKeyDown}
            onChange={flushInput}
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onCompositionEnd={() => {
              composingRef.current = false;
              flushInput();
            }}
            className="absolute bottom-0 left-0 h-px w-px resize-none overflow-hidden border-0 p-0 opacity-0 outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span data-uart="queue" title={t.terminal.queueTitle}>
            {t.terminal.queue} <span className="font-mono text-ink">{describeUartQueue(uart, t.devices)}</span>
          </span>
          <span data-uart="break" data-on={uart.breakDetected ? 'true' : 'false'}>
            {t.terminal.breakFlag}{' '}
            <span className={`font-mono ${uart.breakDetected ? 'font-bold text-changed' : 'text-ink'}`}>
              {uart.breakDetected ? t.terminal.breakSet : '0'}
            </span>
          </span>
          {block === 'reset-required' ? (
            <span id={noticeId} data-terminal="reset-required-notice" className="ml-auto text-changed">
              {t.terminal.resetRequiredNotice}
            </span>
          ) : block === 'past' ? (
            <span id={noticeId} data-terminal="past-notice" className="ml-auto text-changed">
              {t.history.pastInputNotice}
            </span>
          ) : (
            <span className="ml-auto">{t.terminal.clickToType}</span>
          )}
        </div>

        {skipped > 0 ? (
          <p data-terminal="skipped" role="status" className="m-0 text-sm text-changed">
            {t.terminal.skipped(formatCount(skipped))}
          </p>
        ) : null}
        {dropWarning === undefined ? null : (
          <p data-terminal="dropped" role="alert" className="m-0 text-sm text-error">
            {dropWarning}
          </p>
        )}
      </div>
    </Panel>
  );
});

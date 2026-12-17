import { memo, useEffect, useId, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent, PointerEvent } from 'react';
import { SCREEN_HEIGHT, SCREEN_WIDTH } from '../../core';
import { useMessages } from '../hooks/use-lang';
import { formatBinary, hex8 } from '../model/format';
import {
  HeldKeys,
  buttonSource,
  buttonSourcePrefix,
  isKeyboardSource,
  keyboardSource,
  pointerSource,
} from '../model/held-keys';
import {
  countLitPixels,
  fillScreenRgba,
  keyBitOf,
  keysOf,
  readScreenBytes,
  sameScreenBytes,
} from '../model/screen-view';
import type { KeyView } from '../model/screen-view';
import type { Workbench } from '../model/workbench';

interface ScreenPanelProps {
  readonly workbench: Workbench;
  /**
   * 写しの番号（`WorkbenchSnapshot.version`）。変わるたびに、画面（VRAM）を読み直す。
   * 閉じているあいだは読まないので、呼ぶ側は、閉じているときは変わらない値を渡してよい。
   */
  readonly version: number;
  /** 押されているキー（ポート 0x20 の値）。 */
  readonly keys: number;
  /** 履歴の過去の位置を表示中か（そのあいだは、キーを受けない）。 */
  readonly inPast: boolean;
  readonly open: boolean;
  /** 見出しのボタンで開閉したとき。 */
  readonly onOpenChange: (open: boolean) => void;
}

/** ボタンの並び。左が方向（十字）、右が A〜D。値は、キーのビットの番号。 */
const DIRECTION_ROWS: readonly (readonly (number | undefined)[])[] = [
  [undefined, 0, undefined],
  [2, 1, 3],
];
const BUTTON_ROWS: readonly (readonly number[])[] = [
  [4, 5],
  [6, 7],
];

/** 方向のキーの印（見た目だけ。名前は読み上げで伝える）。 */
const DIRECTION_MARKS: Readonly<Record<number, string>> = { 0: '▲', 1: '▼', 2: '◀', 3: '▶' };

/** フォーカスのあるボタンを押すキー（`KeyboardEvent.code`）。ふつうのボタンと同じ、Space と Enter。 */
const BUTTON_PRESS_CODES: ReadonlySet<string> = new Set(['Space', 'Enter', 'NumpadEnter']);

/** ⌘（Windows キー）の `KeyboardEvent.code`。 */
const META_CODES: ReadonlySet<string> = new Set(['MetaLeft', 'MetaRight', 'OSLeft', 'OSRight']);

/**
 * 画面（VRAM）とキー入力のパネル（docs/architecture.md S3a-4）。
 *
 * - 見出しのボタンで開閉する。閉じているあいだは、画面を読まず、描かない
 * - 開いているあいだ、写しが変わるたびに RAM の 0xF000–0xF3FF を読み、中身が変わったときだけ描き直す。
 *   履歴の過去の位置では、その時点の画面になる（メモリが履歴で戻るため）
 * - キーは、ボタンを押している間（ポインター、フォーカスのあるボタンの上の Space・Enter）と、この領域に
 *   フォーカスがあるときのキーボード（矢印・Z X C V）。入力元ごとに覚え、どれかが押している間はビットを
 *   1 にする。フォーカスを失ったとき・ページが見えなくなったとき・閉じたときに、すべて離す
 */
export const ScreenPanel = memo(function ScreenPanel({
  workbench,
  version,
  keys,
  inPast,
  open,
  onOpenChange,
}: ScreenPanelProps) {
  const t = useMessages();
  const bodyId = useId();
  const noticeId = useId();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** 最後に描いた中身（同じなら描き直さない）。 */
  const painted = useRef<Uint8Array>(undefined);
  /** 押している入力元（キーボードのキー・ポインター・ボタンの上のキー）。 */
  const [held] = useState(() => new HeldKeys());

  // 開いているあいだだけ、写しが変わるたび（`version` が合図）に読み、中身が変わったときだけ描き直す。
  // 描くのは React の外（canvas）なので、描き直しのたびに画面全体を組み立て直さない。
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!open || canvas === null) {
      painted.current = undefined;
      return;
    }
    const bytes = readScreenBytes((address) => workbench.board.memory.peek(address));
    if (sameScreenBytes(painted.current, bytes)) {
      return;
    }
    painted.current = bytes;
    // 点いている点の数（確かめと、道具から読むため）。
    canvas.dataset.litPixels = String(countLitPixels(bytes));
    const context = canvas.getContext('2d');
    if (context === null) {
      return;
    }
    const image = context.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT);
    fillScreenRgba(bytes, image.data);
    context.putImageData(image, 0, 0);
  }, [open, version, workbench]);

  // 離し忘れを防ぐ: ページが見えなくなったとき（離す出来事が届かない）と、閉じたとき・画面から外れたときに、
  // 押したままのキーを離す。ウィンドウがフォーカスを失ったときは、領域の onBlur に届く。
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const releaseAll = (): void => {
      held.clear();
      workbench.releaseAllKeys();
    };
    const releaseWhenHidden = (): void => {
      if (document.hidden) {
        releaseAll();
      }
    };
    document.addEventListener('visibilitychange', releaseWhenHidden);
    return () => {
      document.removeEventListener('visibilitychange', releaseWhenHidden);
      releaseAll();
    };
  }, [held, open, workbench]);

  /** キー `bit` を押している入力元が残っていなければ、離す（過去の位置なら、最新へ戻ったときに離れる）。 */
  const releaseUnlessHeld = (bit: number): void => {
    if (!held.isHeld(bit)) {
      workbench.setKey(bit, false);
    }
  };

  /** 入力元 `source` がキー `bit` を押した。過去の位置では受けない（覚えもしない）。 */
  const pressFrom = (source: string, bit: number): void => {
    if (inPast) {
      return;
    }
    const replaced = held.press(source, bit);
    workbench.setKey(bit, true);
    if (replaced !== undefined) {
      // 離した知らせが届かないまま、同じ入力元が別のキーを押した。前のキーは、もう押していない。
      releaseUnlessHeld(replaced);
    }
  };

  /** 入力元 `source` が離した。押したと覚えていない入力元なら、何もしない。 */
  const releaseFrom = (source: string): void => {
    const bit = held.release(source);
    if (bit !== undefined) {
      releaseUnlessHeld(bit);
    }
  };

  /** `matches` に当たる入力元を、すべて離す。 */
  const releaseSources = (matches: (source: string) => boolean): void => {
    for (const bit of held.releaseWhere(matches)) {
      releaseUnlessHeld(bit);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (META_CODES.has(event.code)) {
      // ⌘ を押している間は、ほかのキーを離した知らせが届かないことがある（macOS）。先に離しておく
      // （変換中でも離す。離すだけなので、変換のじゃまはしない）。
      releaseSources(isKeyboardSource);
      return;
    }
    // 日本語入力などの変換中のキーは、変換のためのものなので受けない。
    if (event.nativeEvent.isComposing) {
      return;
    }
    const bit = keyBitOf(event);
    if (bit === undefined) {
      return;
    }
    // ページのスクロールや、ボタンの上での既定の動きを止める。
    event.preventDefault();
    if (!event.repeat) {
      pressFrom(keyboardSource(event.code), bit);
    }
  };

  const onKeyUp = (event: KeyboardEvent<HTMLDivElement>): void => {
    // 押したと覚えたキーは、離すときに Ctrl・⌘・Alt が押されていても離す（押したままにしない）。
    const source = keyboardSource(event.code);
    if (!held.has(source)) {
      return;
    }
    // 押した後に変換が始まっていたら、離すだけにして、既定の動きは止めない（変換中のキーは変換のもの）。
    if (!event.nativeEvent.isComposing) {
      event.preventDefault();
    }
    releaseFrom(source);
  };

  const onBlur = (event: FocusEvent<HTMLDivElement>): void => {
    // 領域の中での移動（画面 → ボタンなど）では離さない。
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) {
      return;
    }
    held.clear();
    workbench.releaseAllKeys();
  };

  const press = (bit: number) => (event: PointerEvent<HTMLButtonElement>) => {
    // 押したまま指やポインターがボタンの外へ出ても、離すまで受け続ける（ポインターを捕まえる）。
    // 捕まえられないとき（そのポインターがもう無い、など）も、押すのは受ける。そのときは、ボタンの外へ
    // 出たところで離す（下の onPointerLeave。捕まえている間は、外へ出た知らせは来ない）。
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // 何もしない。
    }
    pressFrom(pointerSource(event.pointerId), bit);
  };
  // 離すのは、そのポインターが今このボタンのキーを押しているときだけ。同じ番号のポインターが、離した
  // 知らせの無いまま別のボタンを押した後に、前のボタンへ遅れて届いた知らせは、新しいキーを離さない。
  const release = (bit: number) => (event: PointerEvent<HTMLButtonElement>) => {
    const released = held.releaseIfHolding(pointerSource(event.pointerId), bit);
    if (released !== undefined) {
      releaseUnlessHeld(released);
    }
  };

  // フォーカスのあるボタンは、Space・Enter でも押せる（押している間だけ）。
  const pressByKey = (bit: number) => (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!BUTTON_PRESS_CODES.has(event.code) || event.nativeEvent.isComposing) {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    // ボタンの既定の動き（クリック）と、ページのスクロールを止める。
    event.preventDefault();
    if (!event.repeat) {
      pressFrom(buttonSource(bit, event.code), bit);
    }
  };
  const releaseByKey = (bit: number) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const source = buttonSource(bit, event.code);
    if (!held.has(source)) {
      return;
    }
    if (!event.nativeEvent.isComposing) {
      event.preventDefault();
    }
    releaseFrom(source);
  };
  /** ボタンからフォーカスが外れたら、その上で押していたキーを離す（離した知らせは、移った先に届く）。 */
  const releaseButtonKeys = (bit: number) => () => {
    const prefix = buttonSourcePrefix(bit);
    releaseSources((source) => source.startsWith(prefix));
  };

  const views = keysOf(keys);
  const keyButton = (view: KeyView | undefined) => {
    if (view === undefined) {
      return <span aria-hidden="true" className="h-9 w-9" />;
    }
    const name = view.direction === undefined ? (view.letter ?? '') : t.screen.directions[view.direction];
    return (
      <button
        type="button"
        data-key={view.bit}
        aria-pressed={view.pressed}
        aria-label={t.screen.keyLabel(name, String(view.bit))}
        aria-describedby={inPast ? noticeId : undefined}
        disabled={inPast}
        onPointerDown={press(view.bit)}
        onPointerUp={release(view.bit)}
        onPointerCancel={release(view.bit)}
        onLostPointerCapture={release(view.bit)}
        onPointerLeave={release(view.bit)}
        onKeyDown={pressByKey(view.bit)}
        onKeyUp={releaseByKey(view.bit)}
        onBlur={releaseButtonKeys(view.bit)}
        className={`h-9 w-9 touch-none rounded border font-mono text-sm font-bold select-none disabled:cursor-not-allowed disabled:opacity-60 ${
          view.pressed ? 'border-ok bg-ok text-canvas' : 'border-line bg-raised text-ink'
        }`}
      >
        <span aria-hidden="true">{DIRECTION_MARKS[view.bit] ?? name}</span>
      </button>
    );
  };

  return (
    <section aria-label={t.screen.title} className="rounded-lg border border-line bg-panel">
      <header className={`flex items-center justify-between gap-3 px-3 py-2 ${open ? 'border-b border-line' : ''}`}>
        <h2 className="text-sm font-semibold text-muted">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? bodyId : undefined}
            onClick={() => onOpenChange(!open)}
            className="rounded px-1 text-sm font-semibold text-muted hover:bg-raised hover:text-ink"
          >
            <span aria-hidden="true">{open ? '▾ ' : '▸ '}</span>
            {t.screen.title}
          </button>
        </h2>
        <span className="font-mono text-xs text-muted">{t.screen.location}</span>
      </header>
      {open ? (
        <div
          id={bodyId}
          role="group"
          aria-label={t.screen.regionLabel}
          data-screen-region=""
          tabIndex={0}
          onKeyDown={onKeyDown}
          onKeyUp={onKeyUp}
          onBlur={onBlur}
          className="flex flex-wrap items-start gap-x-6 gap-y-3 p-3"
        >
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={t.screen.canvasLabel}
            width={SCREEN_WIDTH}
            height={SCREEN_HEIGHT}
            className="box-content aspect-[2/1] w-64 max-w-full rounded border border-line bg-canvas [image-rendering:pixelated] sm:w-96 xl:w-[32rem]"
          />
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex items-start gap-6">
              <div className="flex flex-col gap-1">
                {DIRECTION_ROWS.map((row, rowIndex) => (
                  <div key={rowIndex} className="flex gap-1">
                    {row.map((bit, index) => (
                      <span key={index}>{keyButton(bit === undefined ? undefined : views[bit])}</span>
                    ))}
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-1">
                {BUTTON_ROWS.map((row, rowIndex) => (
                  <div key={rowIndex} className="flex gap-1">
                    {row.map((bit) => (
                      <span key={bit}>{keyButton(views[bit])}</span>
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <p className="m-0 font-mono text-xs text-muted" title={t.screen.valueTitle}>
              0x20 → {t.ports.hexWithBinary(hex8(keys), formatBinary(keys, 8))}
            </p>
            <p className="m-0 text-xs text-muted">{t.screen.keyboardHint}</p>
            {inPast ? (
              <p id={noticeId} data-screen-notice="past" className="m-0 text-xs text-changed">
                {t.history.pastInputNotice}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
});

import { createContext, memo, useContext } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { TAB_ATTRIBUTE } from '../hooks/use-layout-frame';
import type { LayoutFrame } from '../hooks/use-layout-frame';
import { useMessages } from '../hooks/use-lang';
import type { Messages } from '../i18n';
import { gridLines, tabKeyTarget } from '../model/layout';
import type { LayoutChoice, RegionDef, SlotId } from '../model/layout';

// 画面の並びの枠と、パネルの置き場所（docs/architecture.md SU2-3）。
//
// 画面の部品は 1 組のまま、置き場所ごとに名前を付けて、枠が、どこに置くかを決める。
// - 縦に積む並び（枠が無い）: 置き場所と段の入れ物は、渡された指定のまま（v1.8.0 と同じ）
// - 1 画面の並び: ページの入れ物を画面の高さにし、`<main>` を格子にする。段の入れ物は箱を作らず、
//   置き場所が、`<main>` の格子の、表で決めた区画に入る。区画に置き場所が 2 つ以上あれば、
//   同じ区画に重ねて置き、選ばれた 1 つだけを見せる（切り替えの行を、区画の上に出す）
// どちらの並びでも、部品の木の形は同じ（並びが切り替わっても、パネルは作り直されない）。

/**
 * 並びの枠の文脈。値が無いとき（縦に積む並び）は、すべての置き場所が見えている。
 */
export const SlotFrameContext = createContext<LayoutFrame | undefined>(undefined);

/**
 * 上の細い行の下に伸びる部分（開いた検索の欄と Watchpoint の一覧）の指定。横いっぱいに入り、
 * 高さの上限を越えるぶんは縮んで、その中でスクロールする（docs/architecture.md SU2-3 (c)）。
 */
export const STRIP_ROW_CLASS = 'col-span-full min-h-0 self-stretch overflow-auto';

/** 1 画面の並びか（縦に積む並びなら false）。 */
export function useOneScreen(): boolean {
  return useContext(SlotFrameContext) !== undefined;
}

/** ページの入れ物の指定。縦に積む並び（v1.8.0 と同じ）。 */
const PAGE_CLASS = 'mx-auto flex min-h-screen max-w-[112rem] flex-col p-3 [&>*+*]:mt-3';
/**
 * ページの入れ物の指定。1 画面の並び（画面の高さにして、はみ出しを切る。ページはスクロールしない）。
 * 位置の基準にもする（下の「置き場所の指定」と同じ理由）。
 */
const PAGE_FRAME_CLASS = 'relative mx-auto flex h-dvh max-w-[112rem] flex-col overflow-hidden p-3 [&>*+*]:mt-3';

/** `<main>` の指定。縦に積む並び（v1.8.0 と同じ）。 */
const MAIN_CLASS = 'flex flex-col gap-3';
/** `<main>` の指定。1 画面の並び（残りの高さを取る格子。列と行は、表の値を入れる）。 */
const MAIN_FRAME_CLASS = 'grid min-h-0 flex-1 gap-3';

/** 段の入れ物の指定。1 画面の並び（箱を作らない。中の置き場所が、`<main>` の格子に入る）。 */
const ROW_FRAME_CLASS = 'contents';

/**
 * 置き場所の指定。1 画面の並び（区画に収め、はみ出したら、区画の中でスクロールする）。
 *
 * 中の要素の、位置の基準にする。基準にしないと、パネルの中の、場所を決めて置く要素（読み上げ専用の文など）が、
 * 置き場所のスクロールで切られず、区画の外（画面の下）に置かれて、ページがスクロールできるようになる
 * （docs/architecture.md SU2-7 のステップ 6）。
 */
const SLOT_FRAME_CLASS = 'relative min-h-0 min-w-0 overflow-auto';
/** 切り替えて見る区画の置き場所は、切り替えの行（高さ 2rem）と、すき間（0.5rem）のぶん、上を空ける。 */
const SLOT_TABBED_CLASS = 'mt-10';
/** 選ばれていない置き場所は、場所を持ったまま、見えなくする（スクロールの位置が残る）。 */
const SLOT_HIDDEN_CLASS = 'invisible';

/**
 * 切り替えの行の指定。区画の上の端に置く。入りきらなければ、横にスクロールする（行の高さを保つために、
 * スクロールバーは出さない。フォーカスの移ったボタンは、見える所まで、ブラウザがスクロールする）。
 */
const TABS_CLASS =
  'flex h-8 min-w-0 gap-1 self-start overflow-x-auto rounded-lg border border-line bg-panel p-1 [scrollbar-width:none]';
const TAB_CLASS = 'shrink-0 rounded px-2 text-xs font-semibold whitespace-nowrap';
const TAB_SELECTED_CLASS = 'bg-raised text-ink shadow-[inset_0_-2px_0_var(--color-accent)]';
const TAB_IDLE_CLASS = 'text-muted hover:bg-raised hover:text-ink';

interface BoardPageProps {
  /** 並びの枠（`useLayoutFrame`）。縦に積む並びなら `undefined`。 */
  readonly frame: LayoutFrame | undefined;
  /** 選んだ並び（`useLayoutChoice`）。 */
  readonly choice: LayoutChoice;
  readonly children: ReactNode;
}

/**
 * ページの入れ物。中身のあいだのすき間は、直接の中身（知らせの帯・main）の上の余白で取る。
 * ヘッダーは箱を作らず、中の 3 つの部分（題・残す部分・流れる部分）が、すき間なしで縦につながる
 * （docs/architecture.md SU1-3）。`data-layout` は、今の並び（形の名前。縦に積む並びは `stacked`）。
 * `data-layout-choice` は、選んだ並びの名前（画面に入らなくて、縦に積んでいるときも、選んだもの。SU3-3 (d)）。
 */
export function BoardPage({ frame, choice, children }: BoardPageProps) {
  return (
    <SlotFrameContext value={frame}>
      <div
        data-layout={frame?.shape.id ?? 'stacked'}
        data-layout-choice={choice}
        className={frame === undefined ? PAGE_CLASS : PAGE_FRAME_CLASS}
      >
        {children}
      </div>
    </SlotFrameContext>
  );
}

/** パネルを置く `<main>`。1 画面の並びでは、表の列と行を持つ格子。 */
export function BoardMain({ children }: { readonly children: ReactNode }) {
  const frame = useContext(SlotFrameContext);
  if (frame === undefined) {
    return <main className={MAIN_CLASS}>{children}</main>;
  }
  return (
    <main
      className={MAIN_FRAME_CLASS}
      style={{ gridTemplateColumns: frame.shape.columns, gridTemplateRows: frame.shape.rows }}
    >
      {children}
    </main>
  );
}

interface SlotRowProps {
  /** 縦に積む並びのときの指定。 */
  readonly className: string;
  readonly children: ReactNode;
}

/** 段の入れ物（置き場所を、横に並べる）。1 画面の並びでは、箱を作らない。 */
export function SlotRow({ className, children }: SlotRowProps) {
  const oneScreen = useOneScreen();
  return <div className={oneScreen ? ROW_FRAME_CLASS : className}>{children}</div>;
}

/** 置き場所の名前（切り替えのボタンの文）。パネルの見出しと同じ。 */
function slotLabel(t: Messages, slot: SlotId): string {
  const labels: Readonly<Record<SlotId, string>> = {
    explain: t.explainPanel.title,
    source: t.source.title,
    disassembly: t.disassembly.title,
    cpu: `${t.flagPanel.title} / ${t.registerPanel.title}`,
    terminal: t.terminal.title,
    devices: t.layout.devices,
    screen: t.screen.title,
    disk: t.disk.title,
    files: t.files.title,
    memory: t.memoryPanel.title,
    stack: t.stackPanel.title,
  };
  return labels[slot];
}

function tabId(frame: LayoutFrame, slot: SlotId): string {
  return `${frame.idBase}tab-${slot}`;
}

function panelId(frame: LayoutFrame, slot: SlotId): string {
  return `${frame.idBase}slot-${slot}`;
}

function regionStyle(region: RegionDef): CSSProperties {
  return { gridColumn: gridLines(region.column), gridRow: gridLines(region.row) };
}

interface SlotTabsProps {
  readonly frame: LayoutFrame;
  readonly region: RegionDef;
}

/**
 * 区画の中の切り替えの行。読み上げとキーボードには、タブの並びとして伝える。行の名前は、区画ごとに違う
 * （主なパネル・ほかのパネル。docs/architecture.md SU3-3 (e)）。フォーカスが入るのは、選ばれているボタンだけ。左右の矢印・Home・End で、選ぶものを移す。
 */
function SlotTabs({ frame, region }: SlotTabsProps) {
  const t = useMessages();
  const slots = region.slots[frame.mode];
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, slot: SlotId): void => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const target = tabKeyTarget(slots, slot, event.key);
    if (target === undefined) {
      return;
    }
    event.preventDefault();
    frame.select(target);
    event.currentTarget.parentElement?.querySelector<HTMLElement>(`[${TAB_ATTRIBUTE}="${target}"]`)?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label={region.label === undefined ? undefined : t.layout.tabLists[region.label]}
      data-slot-tabs={region.id}
      className={TABS_CLASS}
      style={regionStyle(region)}
    >
      {slots.map((slot) => {
        const selected = frame.placements.get(slot)?.active === true;
        return (
          <button
            key={slot}
            type="button"
            role="tab"
            id={tabId(frame, slot)}
            {...{ [TAB_ATTRIBUTE]: slot }}
            aria-selected={selected}
            aria-controls={panelId(frame, slot)}
            tabIndex={selected ? 0 : -1}
            onClick={() => frame.select(slot)}
            onKeyDown={(event) => onKeyDown(event, slot)}
            className={`${TAB_CLASS} ${selected ? TAB_SELECTED_CLASS : TAB_IDLE_CLASS}`}
          >
            {slotLabel(t, slot)}
          </button>
        );
      })}
    </div>
  );
}

interface SlotBodyProps {
  /** 置き場所が見えているか。 */
  readonly active: boolean;
  readonly children: ReactNode;
}

/**
 * 置き場所の中身。見えていないあいだは、親が描き直しても、中身を描き直さない（前に描いたままにする）。
 * 見えるようになった時に、その時の中身で描き直す。見えているあいだは、今までどおり、親と一緒に描き直す。
 * 中のパネルが自分で持っている状態と、文脈（言語）の変化は、止めない。
 */
const SlotBody = memo(
  function SlotBody({ children }: SlotBodyProps) {
    return children;
  },
  (_previous, next) => !next.active,
);

interface SlotProps {
  /** 置き場所の名前。 */
  readonly id: SlotId;
  /** 縦に積む並びのときの指定。 */
  readonly className?: string;
  /** 1 画面の並びのときに、置き場所の決まった指定に足す指定（中のパネルの並べ方）。 */
  readonly frameClassName?: string;
  /**
   * 1 画面の並びで、置き場所そのものを、Tab の順に入れるか。中に Tab で入るもの（ボタン・入力）が無い
   * パネルに付ける。過去の位置でボタンが止まるパネルは、そのあいだだけ付ける（区画の中でスクロールする
   * とき、キーボードで動かせるように。タブの中身なら、タブの並びの決まりでも、Tab の順に入れる。
   * docs/architecture.md SU2-8）。
   */
  readonly focusable?: boolean;
  readonly children: ReactNode;
}

/**
 * パネル（またはパネルの組）の置き場所。
 *
 * 1 画面の並びでは、表で決めた区画に入る。切り替えて見る区画では、タブの中身として伝え、
 * 選ばれていなければ、見えない・押せない・フォーカスが入らない・読み上げないようにする。
 * 区画の初めの置き場所は、すぐ前に、切り替えの行を出す。
 *
 * 1 画面の並びの置き場所は、フォーカスを受けられる（Tab の順には入らない。`focusable` なら入る）。
 * 形が変わって、切り替えのボタンが無くなった時や、見えていなかった置き場所の中へ戻す時の、移し先にする。
 */
export function Slot({ id, className, frameClassName, focusable = false, children }: SlotProps) {
  const frame = useContext(SlotFrameContext);
  const placement = frame?.placements.get(id);
  if (frame === undefined || placement === undefined) {
    return (
      <>
        {null}
        <div data-slot={id} className={className}>
          <SlotBody active>{children}</SlotBody>
        </div>
      </>
    );
  }
  const { region, tabbed, active, leading } = placement;
  const classes = [SLOT_FRAME_CLASS, frameClassName, tabbed ? SLOT_TABBED_CLASS : undefined, active ? undefined : SLOT_HIDDEN_CLASS];
  return (
    <>
      {tabbed && leading ? <SlotTabs frame={frame} region={region} /> : null}
      <div
        data-slot={id}
        className={classes.filter((name) => name !== undefined).join(' ')}
        style={regionStyle(region)}
        id={tabbed ? panelId(frame, id) : undefined}
        role={tabbed ? 'tabpanel' : undefined}
        aria-labelledby={tabbed ? tabId(frame, id) : undefined}
        tabIndex={focusable && active ? 0 : -1}
        inert={!active}
      >
        <SlotBody active={active}>{children}</SlotBody>
      </div>
    </>
  );
}

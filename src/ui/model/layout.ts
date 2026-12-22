// 画面の並びの定義の表と、どの並びを使うかの判定（docs/architecture.md SU2-3 (g)・(h)、SU3-3）。
//
// React も DOM も使わない。データと、純粋な関数だけ。
//
// - **置き場所**（slot）: パネル、またはパネルの組を包む、画面の入れ物。モードごとに 9 つ
// - **区画**（region）: 1 画面の並びの、格子のマス。置き場所を 1 つ以上割り当てる。複数を割り当てた区画は、
//   1 つずつ切り替えて見る
// - **形**（shape）: 画面の大きさで決まる、区画の組。どの形にも当てはまらない画面は、縦に積む並び
// - **並び**（layout）: 形の組。デバッグ用・CPU の学習用・OS の操作用の 3 つ。利用者は、これと「縦に積む」から
//   選ぶ（縦に積む並びは、表を持たない）

/** ボードのモード。 */
export type BoardMode = 'standard' | 'cpm' | 'lrexos';

/**
 * 置き場所。
 *
 * - `source`: ソースのパネル（CP/M モードでは、エディタの代わりの案内）
 * - `cpu`: フラグとレジスタ
 * - `devices`: LED・DIP スイッチ・7 セグメント LED
 * - `screen`: 画面とキー（標準モードだけ）
 * - `disk`: ディスク（CP/M モードだけ）
 * - `files`: ファイル（lrexos モードだけ。docs/architecture.md S4b-5 (c)）
 */
export type SlotId =
  | 'explain'
  | 'source'
  | 'disassembly'
  | 'cpu'
  | 'terminal'
  | 'devices'
  | 'screen'
  | 'disk'
  | 'files'
  | 'memory'
  | 'stack';

/** モードごとの、置き場所の一覧（縦に積む並びでの、上からの順）。 */
export const MODE_SLOTS: Readonly<Record<BoardMode, readonly SlotId[]>> = {
  standard: ['explain', 'source', 'disassembly', 'cpu', 'terminal', 'devices', 'screen', 'memory', 'stack'],
  cpm: ['explain', 'source', 'disassembly', 'cpu', 'terminal', 'devices', 'disk', 'memory', 'stack'],
  lrexos: ['explain', 'source', 'disassembly', 'cpu', 'terminal', 'devices', 'files', 'memory', 'stack'],
};

/** 格子の線の番号の組（始まりの線、終わりの線。1 から数える。終わりは含まない）。 */
export type Span = readonly [start: number, end: number];

/**
 * 区画の切り替えの行の、読み上げの名前（文言の鍵。docs/architecture.md SU3-3 (e)）。
 *
 * - `main`: 主なパネルの切り替え（左の列の、切り替えの区画）
 * - `other`: ほかのパネルの切り替え
 */
export type RegionLabel = 'main' | 'other';

/** 区画。 */
export interface RegionDef {
  readonly id: string;
  /** 切り替えの行の、読み上げの名前。置き場所が 2 つ以上ある区画には、必ず付ける（形の中で重ならない）。 */
  readonly label?: RegionLabel;
  /** 格子の列（線の番号）。 */
  readonly column: Span;
  /** 格子の行（線の番号）。 */
  readonly row: Span;
  /** 割り当てる置き場所（モードごと。切り替えの行に出す順）。 */
  readonly slots: Readonly<Record<BoardMode, readonly SlotId[]>>;
}

/** 形の名前。 */
export type ShapeId = 'wide' | 'medium';

/** 形。 */
export interface ShapeDef {
  readonly id: ShapeId;
  /** この形を使う、画面の最小の幅と高さ（rem。ブラウザの既定の文字の大きさ 16 px で、16 倍が px）。 */
  readonly minWidthRem: number;
  readonly minHeightRem: number;
  /** 列の幅（CSS の `grid-template-columns` の値）と、列の数。 */
  readonly columns: string;
  readonly columnCount: number;
  /** 行の高さ（CSS の `grid-template-rows` の値）と、行の数。 */
  readonly rows: string;
  readonly rowCount: number;
  readonly regions: readonly RegionDef[];
}

/** 表を持つ並びの名前（ブラウザに覚える値でもある）。 */
export type LayoutId = 'debug' | 'learn' | 'os';

/** 利用者が選ぶ並び。表を持つ並びと、縦に積む並び（`stacked`）。 */
export type LayoutChoice = LayoutId | 'stacked';

/** 並び。形は、条件のきびしい（広い）ものから並べる。 */
export interface LayoutDef {
  readonly id: LayoutId;
  /** この並びを選べるモード。区画の割り当ては、このモードのものだけを使う。 */
  readonly modes: readonly BoardMode[];
  readonly shapes: readonly ShapeDef[];
}

/** 1 画面の並びを使う、画面の最小の高さ（rem。16 px で 800 px）。 */
const MIN_HEIGHT_REM = 50;
/**
 * 解説の行の高さ: 中身の高さ。ただし、区画全体の高さの 45% まで（越えたら、解説の中でスクロールする。
 * docs/architecture.md SU2-3 (e)）。
 */
const EXPLAIN_ROW = 'fit-content(45%)';

/**
 * デバッグ用の並び（docs/architecture.md SU2-3 (d)）。
 *
 * - `wide`（幅 1536 px 以上）: 3 列。左に解説と、切り替えの区画。中に逆アセンブルと、スタック・デバイス。
 *   右にフラグとレジスタ
 * - `medium`（幅 1280〜1535 px）: 2 列。左に解説と、切り替えの区画。右にフラグとレジスタ
 *
 * 切り替えの区画で、始めに選ばれるのは、区画の初めの置き場所（標準モードはソース、CP/M モードはターミナル）。
 */
export const DEBUG_LAYOUT: LayoutDef = {
  id: 'debug',
  modes: ['standard', 'cpm', 'lrexos'],
  shapes: [
    {
      id: 'wide',
      minWidthRem: 96,
      minHeightRem: MIN_HEIGHT_REM,
      // 列の幅は、縦に積む並びのコードの段と同じ（残り | 22rem | 39rem）。
      columns: 'minmax(0, 1fr) 22rem 39rem',
      columnCount: 3,
      // 1 行目は、解説の中身の高さ。残りを、2 つに分ける。
      rows: `${EXPLAIN_ROW} minmax(0, 1fr) minmax(0, 1fr)`,
      rowCount: 3,
      regions: [
        { id: 'explain', column: [1, 2], row: [1, 2], slots: { standard: ['explain'], cpm: ['explain'], lrexos: ['explain'] } },
        {
          id: 'main',
          label: 'main',
          column: [1, 2],
          row: [2, 4],
          slots: {
            standard: ['source', 'terminal', 'memory', 'screen'],
            cpm: ['terminal', 'memory', 'disk', 'source'],
            lrexos: ['terminal', 'memory', 'files', 'source'],
          },
        },
        { id: 'code', column: [2, 3], row: [1, 3], slots: { standard: ['disassembly'], cpm: ['disassembly'], lrexos: ['disassembly'] } },
        {
          id: 'side',
          label: 'other',
          column: [2, 3],
          row: [3, 4],
          slots: { standard: ['stack', 'devices'], cpm: ['stack', 'devices'], lrexos: ['stack', 'devices'] },
        },
        { id: 'cpu', column: [3, 4], row: [1, 4], slots: { standard: ['cpu'], cpm: ['cpu'], lrexos: ['cpu'] } },
      ],
    },
    {
      id: 'medium',
      minWidthRem: 80,
      minHeightRem: MIN_HEIGHT_REM,
      columns: 'minmax(0, 1fr) 39rem',
      columnCount: 2,
      rows: `${EXPLAIN_ROW} minmax(0, 1fr)`,
      rowCount: 2,
      regions: [
        { id: 'explain', column: [1, 2], row: [1, 2], slots: { standard: ['explain'], cpm: ['explain'], lrexos: ['explain'] } },
        {
          id: 'main',
          label: 'main',
          column: [1, 2],
          row: [2, 3],
          slots: {
            standard: ['source', 'disassembly', 'terminal', 'memory', 'stack', 'devices', 'screen'],
            cpm: ['terminal', 'disassembly', 'memory', 'stack', 'devices', 'disk', 'source'],
            lrexos: ['terminal', 'disassembly', 'memory', 'stack', 'devices', 'files', 'source'],
          },
        },
        { id: 'cpu', column: [2, 3], row: [1, 3], slots: { standard: ['cpu'], cpm: ['cpu'], lrexos: ['cpu'] } },
      ],
    },
  ],
};

/**
 * CPU の学習用の並びの、解説の行の高さ: 中身の高さ。ただし、区画全体の高さの 65% まで（下の区画に、
 * スタックの数行を残す。docs/architecture.md SU3-3 (b)）。
 */
const LEARN_EXPLAIN_ROW = 'fit-content(65%)';

/**
 * CPU の学習用の並び（docs/architecture.md SU3-3 (b)）。3 列の形（幅 1536 px 以上）だけ。
 *
 * 左にコード（標準モードはソース、CP/M モードは逆アセンブルから）、中に解説と、スタックほか、
 * 右にフラグとレジスタ（幅 35rem でも、レジスタは 2 列のまま）。解説とコードを横に並べる。
 */
export const LEARN_LAYOUT: LayoutDef = {
  id: 'learn',
  modes: ['standard', 'cpm', 'lrexos'],
  shapes: [
    {
      id: 'wide',
      minWidthRem: 96,
      minHeightRem: MIN_HEIGHT_REM,
      columns: 'minmax(0, 1fr) 37rem 35rem',
      columnCount: 3,
      rows: `${LEARN_EXPLAIN_ROW} minmax(0, 1fr)`,
      rowCount: 2,
      regions: [
        {
          id: 'code',
          label: 'main',
          column: [1, 2],
          row: [1, 3],
          slots: {
            standard: ['source', 'disassembly', 'memory', 'terminal'],
            cpm: ['disassembly', 'source', 'memory', 'terminal'],
            lrexos: ['disassembly', 'source', 'memory', 'terminal'],
          },
        },
        { id: 'explain', column: [2, 3], row: [1, 2], slots: { standard: ['explain'], cpm: ['explain'], lrexos: ['explain'] } },
        {
          id: 'side',
          label: 'other',
          column: [2, 3],
          row: [2, 3],
          slots: { standard: ['stack', 'devices', 'screen'], cpm: ['stack', 'devices', 'disk'], lrexos: ['stack', 'devices', 'files'] },
        },
        { id: 'cpu', column: [3, 4], row: [1, 3], slots: { standard: ['cpu'], cpm: ['cpu'], lrexos: ['cpu'] } },
      ],
    },
  ],
};

/**
 * OS の操作用の並びの、ディスクの行の高さ: 中身の高さ。ただし、区画全体の高さの 60% まで
 * （docs/architecture.md SU3-3 (c)）。
 */
const OS_DISK_ROW = 'fit-content(60%)';

/**
 * OS の操作用の並び（CP/M・lrexos モード。docs/architecture.md SU3-3 (c)・S4b-5 (c)）。2 列の形（幅 1440 px 以上）だけ。
 *
 * 左にターミナル（80 桁が、横にスクロールせずに入る幅）、右にディスク（lrexos モードはファイル）と、ほかのパネル。
 */
export const OS_LAYOUT: LayoutDef = {
  id: 'os',
  modes: ['cpm', 'lrexos'],
  shapes: [
    {
      id: 'wide',
      minWidthRem: 90,
      minHeightRem: MIN_HEIGHT_REM,
      columns: 'minmax(0, 1fr) 39rem',
      columnCount: 2,
      rows: `${OS_DISK_ROW} minmax(0, 1fr)`,
      rowCount: 2,
      regions: [
        {
          id: 'terminal',
          label: 'main',
          column: [1, 2],
          row: [1, 3],
          slots: { standard: [], cpm: ['terminal', 'explain', 'source'], lrexos: ['terminal', 'explain', 'source'] },
        },
        { id: 'disk', column: [2, 3], row: [1, 2], slots: { standard: [], cpm: ['disk'], lrexos: ['files'] } },
        {
          id: 'side',
          label: 'other',
          column: [2, 3],
          row: [2, 3],
          slots: { standard: [], cpm: ['disassembly', 'cpu', 'memory', 'stack', 'devices'], lrexos: ['disassembly', 'cpu', 'memory', 'stack', 'devices'] },
        },
      ],
    },
  ],
};

/** 表を持つ並び（選ぶ欄に出す順）。 */
export const LAYOUTS: readonly LayoutDef[] = [DEBUG_LAYOUT, LEARN_LAYOUT, OS_LAYOUT];

/** 覚えた値が無いときの並び（v1.9.0 と同じ。docs/architecture.md SU3-6 の 7）。 */
export const DEFAULT_LAYOUT_CHOICE: LayoutChoice = 'debug';

/** そのモードで選べる並び（選ぶ欄に出す順。縦に積む並びは、いつも最後）。 */
export function layoutChoices(mode: BoardMode): readonly LayoutChoice[] {
  return [...LAYOUTS.filter((layout) => layout.modes.includes(mode)).map((layout) => layout.id), 'stacked'];
}

/** 文字列が、そのモードで選べる並びの名前なら、その名前。そうでなければ `undefined`。 */
export function parseLayoutChoice(mode: BoardMode, value: string | null): LayoutChoice | undefined {
  return layoutChoices(mode).find((choice) => choice === value);
}

/** 選んだ並びの表。縦に積む並びは `undefined`（表を持たない）。 */
export function layoutOf(choice: LayoutChoice): LayoutDef | undefined {
  return LAYOUTS.find((layout) => layout.id === choice);
}

/**
 * 画面の大きさから、使う形を選ぶ。どの形にも当てはまらなければ `undefined`（縦に積む並び）。
 *
 * 幅と高さは rem（画面の px を、ブラウザの既定の文字の大きさで割った値）。形は、表に並べた順に見て、
 * 初めに当てはまったものを返す。
 */
export function chooseShape(layout: LayoutDef, widthRem: number, heightRem: number): ShapeDef | undefined {
  return layout.shapes.find((shape) => widthRem >= shape.minWidthRem && heightRem >= shape.minHeightRem);
}

/** 形を使う条件を、CSS の問い合わせ（`matchMedia` に渡す文）にする。 */
export function shapeQuery(shape: ShapeDef): string {
  return `(min-width: ${String(shape.minWidthRem)}rem) and (min-height: ${String(shape.minHeightRem)}rem)`;
}

/** 置き場所が入っている区画。その形・そのモードに無ければ `undefined`。 */
export function regionOf(shape: ShapeDef, mode: BoardMode, slot: SlotId): RegionDef | undefined {
  return shape.regions.find((region) => region.slots[mode].includes(slot));
}

/**
 * 区画で、今選ばれている置き場所。
 *
 * `recent` は、利用者が選んだ置き場所を、新しい順に並べたもの。その中で、この区画に入っている初めのものを返す。
 * 無ければ、区画の初めの置き場所。形が変わっても、同じ並び（`recent`）から決めるので、見ていたものが残る。
 */
export function activeSlot(region: RegionDef, mode: BoardMode, recent: readonly SlotId[]): SlotId {
  const slots = region.slots[mode];
  const chosen = recent.find((slot) => slots.includes(slot));
  const first = slots[0];
  if (chosen !== undefined) {
    return chosen;
  }
  if (first === undefined) {
    throw new Error(`region ${region.id} has no slot in ${mode} mode`);
  }
  return first;
}

/** 置き場所を選んだことを、`recent` に入れる（先頭へ。同じものは 1 つだけ）。 */
export function selectSlot(recent: readonly SlotId[], slot: SlotId): readonly SlotId[] {
  return recent[0] === slot ? recent : [slot, ...recent.filter((other) => other !== slot)];
}

/** その形・そのモードで、見えている置き場所（区画ごとに、選ばれている 1 つ）。 */
export function visibleSlots(shape: ShapeDef, mode: BoardMode, recent: readonly SlotId[]): ReadonlySet<SlotId> {
  return new Set(shape.regions.map((region) => activeSlot(region, mode, recent)));
}

/** 置き場所の、今の置き方。 */
export interface SlotPlacement {
  /** 入っている区画。 */
  readonly region: RegionDef;
  /** 区画の中で切り替えて見るか（区画に、置き場所が 2 つ以上ある）。 */
  readonly tabbed: boolean;
  /** 区画の中で、今選ばれているか（見えているか）。 */
  readonly active: boolean;
  /**
   * 画面の部品の順（`MODE_SLOTS`）で、区画の初めの置き場所か。切り替えの行は、この置き場所のすぐ前に置く
   * （キーボードで進む順が、切り替えの行、区画の中身、の順になるように）。
   */
  readonly leading: boolean;
}

/** その形・そのモードの、置き場所ごとの置き方。 */
export function placeSlots(
  shape: ShapeDef,
  mode: BoardMode,
  recent: readonly SlotId[],
): ReadonlyMap<SlotId, SlotPlacement> {
  const placements = new Map<SlotId, SlotPlacement>();
  for (const region of shape.regions) {
    const slots = region.slots[mode];
    const active = activeSlot(region, mode, recent);
    const leading = MODE_SLOTS[mode].find((slot) => slots.includes(slot));
    for (const slot of slots) {
      placements.set(slot, {
        region,
        tabbed: slots.length > 1,
        active: slot === active,
        leading: slot === leading,
      });
    }
  }
  return placements;
}

/** 範囲（線の番号の組）を、CSS の格子の場所の値にする。 */
export function gridLines(span: Span): string {
  return `${String(span[0])} / ${String(span[1])}`;
}

/**
 * 切り替えの行（タブの並び）で、キーを押したときに選ぶもの。左右の矢印は、隣へ（端では、反対の端へ回る）。
 * `Home` / `End` は、初めと終わり。ほかのキーと、並びに無いものは `undefined`。
 * パネルの置き場所と、使い方の案内のタブ（docs/architecture.md HL-3 (d)）で使う。
 */
export function tabKeyTarget<T extends string>(tabs: readonly T[], current: T, key: string): T | undefined {
  const index = tabs.indexOf(current);
  if (index < 0) {
    return undefined;
  }
  switch (key) {
    case 'ArrowRight':
      return tabs[(index + 1) % tabs.length];
    case 'ArrowLeft':
      return tabs[(index + tabs.length - 1) % tabs.length];
    case 'Home':
      return tabs[0];
    case 'End':
      return tabs[tabs.length - 1];
    default:
      return undefined;
  }
}

/** 2 つの範囲（線の番号の組）が重なるか。 */
function overlaps(a: Span, b: Span): boolean {
  return a[0] < b[1] && b[0] < a[1];
}

/**
 * 並びの表を確かめる。誤りを、文の一覧で返す（空なら、誤りは無い）。
 *
 * - 形は、条件のきびしいものから並んでいる（後ろの形が、前の形に隠れない）
 * - 区画は、格子の中に収まり、重ならない
 * - 並びを選べるモードでは、そのモードの置き場所が、ちょうど 1 回ずつ割り当てられている（ほかのモードの置き場所は
 *   無い）。選べないモード（OS の操作用の標準モード）は見ない
 * - 置き場所が 2 つ以上ある区画（切り替えの行を出す区画）には、読み上げの名前があり、形の中で重ならない
 */
export function layoutProblems(layout: LayoutDef): readonly string[] {
  const problems: string[] = [];
  layout.shapes.forEach((shape, index) => {
    const name = `${layout.id}/${shape.id}`;
    for (const earlier of layout.shapes.slice(0, index)) {
      if (earlier.minWidthRem <= shape.minWidthRem && earlier.minHeightRem <= shape.minHeightRem) {
        problems.push(`${name}: never chosen (${earlier.id} comes first)`);
      }
    }
    shape.regions.forEach((region, regionIndex) => {
      const where = `${name}/${region.id}`;
      const [columnStart, columnEnd] = region.column;
      const [rowStart, rowEnd] = region.row;
      if (columnStart < 1 || columnEnd <= columnStart || columnEnd > shape.columnCount + 1) {
        problems.push(`${where}: column out of the grid`);
      }
      if (rowStart < 1 || rowEnd <= rowStart || rowEnd > shape.rowCount + 1) {
        problems.push(`${where}: row out of the grid`);
      }
      for (const other of shape.regions.slice(0, regionIndex)) {
        if (other.id === region.id) {
          problems.push(`${where}: same id twice`);
        }
        if (overlaps(other.column, region.column) && overlaps(other.row, region.row)) {
          problems.push(`${where}: overlaps ${other.id}`);
        }
      }
    });
    for (const mode of layout.modes) {
      const assigned = shape.regions.flatMap((region) => region.slots[mode]);
      for (const slot of MODE_SLOTS[mode]) {
        const count = assigned.filter((other) => other === slot).length;
        if (count !== 1) {
          problems.push(`${name}: ${slot} is assigned ${String(count)} times in ${mode} mode`);
        }
      }
      for (const slot of assigned) {
        if (!MODE_SLOTS[mode].includes(slot)) {
          problems.push(`${name}: ${slot} does not exist in ${mode} mode`);
        }
      }
      const labels: RegionLabel[] = [];
      for (const region of shape.regions) {
        if (region.slots[mode].length === 0) {
          problems.push(`${name}/${region.id}: empty in ${mode} mode`);
        }
        if (region.slots[mode].length < 2) {
          continue;
        }
        if (region.label === undefined) {
          problems.push(`${name}/${region.id}: no label in ${mode} mode`);
        } else if (labels.includes(region.label)) {
          problems.push(`${name}/${region.id}: label ${region.label} twice in ${mode} mode`);
        } else {
          labels.push(region.label);
        }
      }
    }
  });
  return problems;
}

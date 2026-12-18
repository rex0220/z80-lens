import { useId } from 'react';
import type { ReactNode } from 'react';
import type { BoardMode } from '../../core';
import { useMessages } from '../hooks/use-lang';
import { FLOW_DRAW_CLASS, FLOW_FADE_CLASS, effectClass, effectKey } from '../model/effects';
import {
  ALTERNATE_FRAME,
  CPU_FRAME,
  FLAG_CELLS,
  FLOW_BOXES,
  FLOW_VIEW_BOX,
  REGISTER_SLOTS,
  SLOT_IDS,
  memoryRangesOf,
} from '../model/flow-view';
import type { ArrowTone, FlowArrow, FlowBoxId, FlowState, FlowView, Rect } from '../model/flow-view';

interface FlowDiagramProps {
  readonly view: FlowView;
  /** 図の読み上げ（`role="img"` の名前）。 */
  readonly label: string;
  /** 演出の合図（`snapshot.effect`）。新しい番号のときだけ、矢印を 1 回だけ動かす。 */
  readonly effect: number | undefined;
  /** ボードのモード（ROM・RAM の箱に書く番地の範囲）。 */
  readonly mode: BoardMode;
}

/** 箱・枠の、光らせ方ごとの色（枠の線と塗り、文字）。 */
const BOX_STYLES: Readonly<Record<FlowState, { readonly box: string; readonly text: string }>> = {
  idle: { box: 'fill-panel stroke-line', text: 'fill-faint' },
  used: { box: 'fill-raised stroke-ink', text: 'fill-ink' },
  written: { box: 'fill-changed/15 stroke-changed', text: 'fill-changed' },
};

/** 矢印の色（読み出しと書き込みは、メモリのパネルと同じ色）。 */
const TONE_STYLES: Readonly<Record<ArrowTone, { readonly stroke: string; readonly fill: string; readonly dashed: boolean }>> = {
  read: { stroke: 'stroke-mem-read', fill: 'fill-mem-read', dashed: false },
  write: { stroke: 'stroke-mem-write', fill: 'fill-mem-write', dashed: false },
  internal: { stroke: 'stroke-ink', fill: 'fill-ink', dashed: false },
  jump: { stroke: 'stroke-here', fill: 'fill-here', dashed: false },
  fetch: { stroke: 'stroke-mem-read/70', fill: 'fill-mem-read/70', dashed: true },
  condition: { stroke: 'stroke-ok', fill: 'fill-ok', dashed: true },
};

const TONES = Object.keys(TONE_STYLES) as ArrowTone[];

/**
 * 命令の流れの図（docs/architecture.md S2b-6）。箱を固定の場所に置き、直前のステップで関わった箱を光らせ、
 * 値の動きを矢印と札で示す。読み上げは、図の名前（意味の 1 文）だけ（同じことは帯の文にある）。
 */
export function FlowDiagram({ view, label, effect, mode }: FlowDiagramProps) {
  const t = useMessages();
  const ranges = memoryRangesOf(mode);
  // `useId` の値には、`url(#…)` でそのまま書けない文字が入るので、英数字だけにする。
  const markerId = `flow${useId().replace(/[^A-Za-z0-9]/g, '')}`;
  const marker = (tone: ArrowTone): string => `url(#${markerId}-${tone})`;

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`${FLOW_VIEW_BOX.x} ${FLOW_VIEW_BOX.y} ${FLOW_VIEW_BOX.width} ${FLOW_VIEW_BOX.height}`}
      className="block h-auto w-full max-w-[800px] min-w-[560px]"
      data-flow-diagram=""
    >
      <defs>
        {TONES.map((tone) => (
          <marker
            key={tone}
            id={`${markerId}-${tone}`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" className={TONE_STYLES[tone].fill} />
          </marker>
        ))}
      </defs>

      <rect {...rectProps(CPU_FRAME)} rx={10} className="fill-none stroke-line" strokeDasharray="6 4" />
      <text x={CPU_FRAME.x + 10} y={CPU_FRAME.y + 16} fontSize={11} className="fill-faint">
        CPU
      </text>

      <Box id="sp" state={view.boxes.sp} title="SP">
        <ValueLine rect={FLOW_BOXES.sp} value={view.sp} delta={view.spDelta} />
      </Box>
      <Box id="pc" state={view.boxes.pc} title="PC">
        <ValueLine rect={FLOW_BOXES.pc} value={view.pc} delta={undefined} />
      </Box>
      <Box id="control" state={view.boxes.control} title={t.explainPanel.boxes.control}>
        {view.instruction === undefined ? null : (
          <SubLine rect={FLOW_BOXES.control} text={view.instruction} state={view.boxes.control} mono />
        )}
      </Box>
      <Box id="alu" state={view.boxes.alu} title="ALU" middle />
      <Box id="flags" state={view.boxes.flags} title={t.explainPanel.boxes.flags} titleY={14}>
        {FLAG_CELLS.map(({ flag, rect }) => {
          const cell = view.flags.find((item) => item.flag === flag);
          const state = cell?.state ?? 'idle';
          return (
            <g key={flag} data-flag-cell={flag} data-state={state}>
              <rect {...rectProps(rect)} rx={3} className={BOX_STYLES[state].box} />
              <text x={rect.x + rect.width / 2} y={rect.y + 12} fontSize={9} textAnchor="middle" className={BOX_STYLES[state].text}>
                {cell?.label ?? flag}
              </text>
              <text
                x={rect.x + rect.width / 2}
                y={rect.y + 28}
                fontSize={13}
                textAnchor="middle"
                className={`font-mono font-semibold ${BOX_STYLES[state].text}`}
              >
                {cell?.value ?? 0}
              </text>
            </g>
          );
        })}
      </Box>
      <Box id="registers" state={view.boxes.registers} title={t.explainPanel.boxes.registers} titleY={14} left>
        <rect {...rectProps(ALTERNATE_FRAME)} rx={4} className="fill-none stroke-line" strokeDasharray="3 3" />
        {SLOT_IDS.map((id) => {
          const rect = REGISTER_SLOTS[id];
          const state = view.slots[id];
          return (
            <g key={id} data-slot={id} data-state={state}>
              <rect {...rectProps(rect)} rx={3} className={BOX_STYLES[state].box} />
              <text
                x={rect.x + rect.width / 2}
                y={rect.y + 15}
                fontSize={11}
                textAnchor="middle"
                className={`font-mono ${BOX_STYLES[state].text}`}
              >
                {id}
              </text>
            </g>
          );
        })}
      </Box>
      <Box id="interrupt" state={view.boxes.interrupt} title={view.interrupt ?? 'INT / NMI'} middle />
      <Box id="rom" state={view.boxes.rom} title="ROM" titleClass="fill-rom">
        <SubLine rect={FLOW_BOXES.rom} text={ranges.rom} state="idle" mono />
      </Box>
      <Box id="ram" state={view.boxes.ram} title="RAM">
        <SubLine rect={FLOW_BOXES.ram} text={ranges.ram} state="idle" mono />
      </Box>
      <Box id="io" state={view.boxes.io} title={t.explainPanel.boxes.io}>
        {view.port === undefined ? null : (
          <SubLine
            rect={FLOW_BOXES.io}
            text={`(${view.port.port}) ${t.explain.devices[view.port.device]}`}
            state={view.boxes.io}
          />
        )}
      </Box>

      {view.arrows.map((arrow) => (
        <Arrow key={effectKey(arrow.key, effect, true)} arrow={arrow} effect={effect} marker={marker} />
      ))}
    </svg>
  );
}

interface BoxProps {
  readonly id: FlowBoxId;
  readonly state: FlowState;
  readonly title: string;
  /** 名前の文字の高さ（箱の上の端から）。既定は 18。 */
  readonly titleY?: number;
  /** 名前を、箱の縦の真ん中に置く（中に何も書かない箱）。 */
  readonly middle?: boolean;
  /** 名前を左に寄せる。 */
  readonly left?: boolean;
  /** 名前の色（既定は光らせ方の色）。 */
  readonly titleClass?: string;
  readonly children?: ReactNode;
}

function Box({ id, state, title, titleY = 18, middle = false, left = false, titleClass, children }: BoxProps) {
  const rect = FLOW_BOXES[id];
  const style = BOX_STYLES[state];
  return (
    <g data-box={id} data-state={state}>
      <rect {...rectProps(rect)} rx={6} className={style.box} />
      <text
        x={left ? rect.x + 10 : rect.x + rect.width / 2}
        y={middle ? rect.y + rect.height / 2 + 4 : rect.y + titleY}
        fontSize={12}
        textAnchor={left ? 'start' : 'middle'}
        className={`font-semibold ${state === 'idle' && titleClass !== undefined ? titleClass : style.text}`}
      >
        {title}
      </text>
      {children}
    </g>
  );
}

/** `PC`・`SP` の箱の値（と、矢印なしで動いた `SP` の増減）。 */
function ValueLine({ rect, value, delta }: { rect: Rect; value: string; delta: string | undefined }) {
  return (
    <>
      <text x={rect.x + rect.width / 2} y={rect.y + 37} fontSize={13} textAnchor="middle" className="fill-ink font-mono">
        {value}
      </text>
      {delta === undefined ? null : (
        <text
          x={rect.x + rect.width - 6}
          y={rect.y + 37}
          fontSize={11}
          textAnchor="end"
          className="fill-changed font-mono"
          data-sp-delta=""
        >
          {delta}
        </text>
      )}
    </>
  );
}

/** 箱の 2 行目（制御部の命令、メモリの範囲、I/O のポートと機器）。 */
function SubLine({ rect, text, state, mono = false }: { rect: Rect; text: string; state: FlowState; mono?: boolean }) {
  return (
    <text
      x={rect.x + rect.width / 2}
      y={rect.y + 38}
      fontSize={11}
      textAnchor="middle"
      className={`${mono ? 'font-mono' : ''} ${state === 'idle' ? 'fill-muted' : BOX_STYLES[state].text}`}
    >
      {text}
    </text>
  );
}

interface ArrowProps {
  readonly arrow: FlowArrow;
  readonly effect: number | undefined;
  readonly marker: (tone: ArrowTone) => string;
}

function Arrow({ arrow, effect, marker }: ArrowProps) {
  const style = TONE_STYLES[arrow.tone];
  const dashed = style.dashed || arrow.blocked;
  const { labelBox } = arrow;
  return (
    <g
      data-arrow={arrow.key}
      data-tone={arrow.tone}
      data-blocked={arrow.blocked ? 'true' : undefined}
      className={effectClass(FLOW_FADE_CLASS, effect, true)}
    >
      <path
        d={arrow.path}
        className={`fill-none ${style.stroke} ${dashed ? '' : effectClass(FLOW_DRAW_CLASS, effect, true)}`}
        strokeWidth={1.75}
        strokeDasharray={dashed ? '5 3' : undefined}
        pathLength={dashed ? undefined : 1}
        markerEnd={marker(arrow.tone)}
        markerStart={arrow.both ? marker(arrow.tone) : undefined}
      />
      <rect {...rectProps(labelBox)} rx={3} className={`fill-canvas ${style.stroke}`} strokeWidth={0.75} />
      {arrow.labels.map((line, index) => (
        <text
          key={index}
          x={labelBox.x + labelBox.width / 2}
          y={labelBox.y + 2 + 10 + index * 12}
          fontSize={11}
          textAnchor="middle"
          className={`font-mono ${style.fill}`}
          data-arrow-label=""
        >
          {line}
        </text>
      ))}
    </g>
  );
}

function rectProps(rect: Rect): { x: number; y: number; width: number; height: number } {
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

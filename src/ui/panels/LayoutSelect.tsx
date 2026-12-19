import { useId } from 'react';
import { useMessages } from '../hooks/use-lang';
import { layoutChoices, parseLayoutChoice } from '../model/layout';
import type { BoardMode, LayoutChoice } from '../model/layout';
import { useOneScreen } from './Slot';

interface LayoutSelectProps {
  readonly mode: BoardMode;
  /** 選んだ並び（`useLayoutChoice`）。 */
  readonly choice: LayoutChoice;
  /** 利用者が並びを選んだ時に呼ぶ（選んだ並びを覚える）。 */
  readonly onChoose: (choice: LayoutChoice) => void;
}

/**
 * 並びの選ぶ欄（docs/architecture.md SU3-3 (a)・(g)）。サンプルの選択と同じ形で、見える名前を付ける。
 * 選べるものは、モードごと（OS の操作用は、CP/M モードだけ）。
 *
 * 選んだ並び（縦に積むを除く）が、今の画面の大きさに入らず、縦に積んでいるときは、隣に短い文を出し、
 * 選ぶ欄の説明にする（読み上げにも伝える）。選ぶ欄の値は、選んだ並びのまま。ページの入れ物
 * （`BoardPage`）の中に置く（1 画面の並びかどうかを、枠の文脈から知る）。
 */
export function LayoutSelect({ mode, choice, onChoose }: LayoutSelectProps) {
  const t = useMessages();
  const noteId = useId();
  const oneScreen = useOneScreen();
  const tooSmall = choice !== 'stacked' && !oneScreen;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <label className="flex items-center gap-2 text-sm text-muted">
        {t.layout.choice.label}
        <select
          value={choice}
          onChange={(event) => {
            const next = parseLayoutChoice(mode, event.target.value);
            if (next !== undefined) {
              onChoose(next);
            }
          }}
          aria-describedby={tooSmall ? noteId : undefined}
          className="rounded border border-line bg-raised px-2 py-1.5 text-sm text-ink"
        >
          {layoutChoices(mode).map((option) => (
            <option key={option} value={option}>
              {t.layout.choice.options[option]}
            </option>
          ))}
        </select>
      </label>
      {tooSmall ? (
        <span id={noteId} data-layout-note="" className="text-sm text-muted">
          {t.layout.choice.tooSmall}
        </span>
      ) : null}
    </div>
  );
}

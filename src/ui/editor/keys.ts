// エディタのキー操作。

import { EditorSelection } from '@codemirror/state';
import type { EditorState, Transaction } from '@codemirror/state';

/** タブ位置の間隔（桁）。サンプルは、ラベル 8 桁 + 命令の形でそろえてある。 */
export const TAB_STOP = 8;

/** `column` 桁目から、次のタブ位置までに入れる空白の数（1〜`TAB_STOP`）。 */
export function spacesToNextTabStop(column: number): number {
  return TAB_STOP - (column % TAB_STOP);
}

/**
 * Tab キー: カーソルの位置に、次のタブ位置までの空白を入れる（タブ文字は入れない）。
 * 選択している範囲があれば、空白で置き換える。
 */
export function insertSoftTab(state: EditorState): Transaction {
  return state.update(
    state.changeByRange((range) => {
      const line = state.doc.lineAt(range.from);
      const spaces = ' '.repeat(spacesToNextTabStop(range.from - line.from));
      return {
        changes: { from: range.from, to: range.to, insert: spaces },
        range: EditorSelection.cursor(range.from + spaces.length),
      };
    }),
    { scrollIntoView: true, userEvent: 'input' },
  );
}

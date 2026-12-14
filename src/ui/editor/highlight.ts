// アセンブリのソースの色分け。字句の分け方は model/asm-tokens.ts が決める。

import { RangeSetBuilder } from '@codemirror/state';
import type { Extension, Text } from '@codemirror/state';
import { Decoration, ViewPlugin } from '@codemirror/view';
import type { DecorationSet, EditorView, ViewUpdate } from '@codemirror/view';
import { tokenizeLine } from '../model/asm-tokens';
import type { AsmTokenKind } from '../model/asm-tokens';

export interface TokenRange {
  /** 文書の中の開始位置。 */
  readonly from: number;
  readonly to: number;
  readonly kind: AsmTokenKind;
}

/** `from`〜`to` にかかる行の字句を、文書の中の位置で返す（位置の昇順）。 */
export function tokenRanges(doc: Text, from: number, to: number): TokenRange[] {
  const ranges: TokenRange[] = [];
  const last = doc.lineAt(Math.min(Math.max(to, 0), doc.length)).number;
  for (let number = doc.lineAt(Math.min(Math.max(from, 0), doc.length)).number; number <= last; number++) {
    const line = doc.line(number);
    for (const token of tokenizeLine(line.text)) {
      ranges.push({ from: line.from + token.from, to: line.from + token.to, kind: token.kind });
    }
  }
  return ranges;
}

const TOKEN_DECORATIONS: Readonly<Record<AsmTokenKind, Decoration>> = {
  comment: Decoration.mark({ class: 'cm-z80-comment' }),
  string: Decoration.mark({ class: 'cm-z80-string' }),
  number: Decoration.mark({ class: 'cm-z80-number' }),
  label: Decoration.mark({ class: 'cm-z80-label' }),
  mnemonic: Decoration.mark({ class: 'cm-z80-mnemonic' }),
  directive: Decoration.mark({ class: 'cm-z80-directive' }),
};

/** 見えている範囲だけを色分けする。 */
function buildDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  let covered = -1;
  for (const { from, to } of view.visibleRanges) {
    // 見えている範囲が同じ行で分かれていても、同じ行を 2 回足さない。
    const start = Math.max(from, covered + 1);
    if (start > to) {
      continue;
    }
    for (const range of tokenRanges(view.state.doc, start, to)) {
      builder.add(range.from, range.to, TOKEN_DECORATIONS[range.kind]);
    }
    covered = view.state.doc.lineAt(to).to;
  }
  return builder.finish();
}

/** アセンブリのソースの色分け。 */
export function asmHighlight(): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildDecorations(view);
      }

      update(update: ViewUpdate): void {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = buildDecorations(update.view);
        }
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}

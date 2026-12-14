// エディタの見た目。色は theme.css の CSS 変数を使う（画面のほかの部分と同じ配色）。

import { EditorView } from '@codemirror/view';

const tint = (color: string, percent: number): string =>
  `color-mix(in srgb, var(${color}) ${percent}%, transparent)`;

export const editorTheme = EditorView.theme(
  {
    '&': {
      height: '100%',
      backgroundColor: 'var(--color-panel)',
      color: 'var(--color-ink)',
      fontSize: '0.875rem',
    },
    '&.cm-focused': {
      outline: '2px solid var(--color-accent)',
      outlineOffset: '-2px',
    },
    '.cm-scroller': {
      fontFamily: 'var(--font-mono)',
      lineHeight: '1.5',
      overflow: 'auto',
    },
    '.cm-content': {
      caretColor: 'var(--color-ink)',
      padding: '4px 0',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: 'var(--color-ink)',
    },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':
      {
        backgroundColor: tint('--color-accent', 35),
      },

    // 行番号と、その横の印
    '.cm-gutters': {
      backgroundColor: 'var(--color-panel)',
      color: 'var(--color-faint)',
      border: 'none',
      borderRight: '1px solid var(--color-line)',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      minWidth: '2.5em',
      padding: '0 8px 0 4px',
      cursor: 'pointer',
    },
    '.cm-z80-breakpoint-gutter': {
      width: '1.25em',
    },
    '.cm-z80-breakpoint-gutter .cm-gutterElement': {
      padding: '0',
      textAlign: 'center',
      cursor: 'pointer',
    },
    '.cm-z80-breakpoint': {
      color: 'var(--color-breakpoint)',
    },
    // 置ける行は、マウスを重ねたときだけ薄く見せる。
    '.cm-z80-breakable': {
      color: 'transparent',
    },
    '.cm-z80-breakpoint-gutter .cm-gutterElement:hover .cm-z80-breakable': {
      color: tint('--color-breakpoint', 45),
    },

    // 実行中の行: 背景と、左端の帯（色だけに頼らない）
    '.cm-z80-current-line': {
      backgroundColor: tint('--color-current', 16),
      boxShadow: 'inset 3px 0 0 var(--color-current)',
    },
    '.cm-gutterElement.cm-z80-current-gutter': {
      backgroundColor: tint('--color-current', 16),
      color: 'var(--color-current)',
      fontWeight: '700',
    },

    // エラーの行: 背景と、波線
    '.cm-z80-error-line': {
      backgroundColor: tint('--color-error', 14),
      textDecoration: 'underline wavy var(--color-error)',
      textUnderlineOffset: '3px',
    },
    '.cm-gutterElement.cm-z80-error-gutter': {
      color: 'var(--color-error)',
      fontWeight: '700',
    },

    // 色分け
    '.cm-z80-comment': { color: 'var(--color-syntax-comment)' },
    '.cm-z80-string': { color: 'var(--color-syntax-string)' },
    '.cm-z80-number': { color: 'var(--color-syntax-number)' },
    '.cm-z80-label': { color: 'var(--color-syntax-label)' },
    '.cm-z80-mnemonic': { color: 'var(--color-syntax-mnemonic)', fontWeight: '600' },
    '.cm-z80-directive': { color: 'var(--color-syntax-directive)' },
  },
  { dark: true },
);

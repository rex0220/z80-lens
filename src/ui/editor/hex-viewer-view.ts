// Intel HEX を、読み取り専用で出す（docs/architecture.md S2c1-5 (e)）。
//
// 行番号は、読み込みの誤りの行（「12 行目: …」）と同じ数え方（CodeMirror も LF・CRLF・CR で行を分ける）。
// 文字を選んでコピーでき、キーボードで動ける（書き換えだけを止める）。実行中の行の印は付けない
// （レコードと命令は、一対一でないため）。CodeMirror に触るのは src/ui/editor/ の中だけにする。

import { defaultKeymap } from '@codemirror/commands';
import { Compartment, EditorState } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import { EditorView, drawSelection, keymap, lineNumbers } from '@codemirror/view';
import { stickyBarMargins } from './covered-margins';
import { editorTheme } from './theme';

/** 行番号を押しても何も起きないので、指の形にしない（エディタの見た目は、押すとブレークポイント）。 */
const hexViewerTheme = EditorView.theme({
  '.cm-lineNumbers .cm-gutterElement': {
    cursor: 'default',
  },
});

/** 読み上げ用の名前を入れる場所（言語を切り替えたときに、名前だけを入れ替える）。 */
const labelCompartment = new Compartment();

function contentAttributes(label: string): Extension {
  return EditorView.contentAttributes.of({
    'aria-label': label,
    spellcheck: 'false',
    autocapitalize: 'off',
    autocorrect: 'off',
  });
}

/** 表示の状態を作る（DOM が無くても作れるので、テストから直接使える）。 */
export function createHexViewerState(text: string, label: string): EditorState {
  return EditorState.create({
    doc: text,
    extensions: [
      editorTheme,
      hexViewerTheme,
      lineNumbers(),
      drawSelection(),
      // カーソルや選択の移った先が、画面の上に残る帯の下に入らないようにする。
      stickyBarMargins,
      EditorState.readOnly.of(true),
      keymap.of(defaultKeymap),
      labelCompartment.of(contentAttributes(label)),
    ],
  });
}

/** React から見た HEX の表示。 */
export class HexViewerController {
  constructor(
    readonly view: EditorView,
    /** 最後に渡された文字（CodeMirror は改行を LF にして持つので、文書とではなく、これと比べる）。 */
    private text: string,
    private label: string,
  ) {}

  /** 出す文字を入れ替える（別の HEX を載せたとき）。今と同じなら何もしない。先頭から見せる。 */
  setText(text: string): void {
    if (text === this.text) {
      return;
    }
    this.text = text;
    this.view.setState(createHexViewerState(text, this.label));
    this.view.scrollDOM.scrollTop = 0;
  }

  /** 読み上げ用の名前を入れ替える（言語の切り替え）。今の名前と同じなら何もしない。 */
  setLabel(label: string): void {
    if (label === this.label) {
      return;
    }
    this.label = label;
    this.view.dispatch({ effects: labelCompartment.reconfigure(contentAttributes(label)) });
  }

  destroy(): void {
    this.view.destroy();
  }
}

/** `parent` の中に HEX の表示を作る。 */
export function createHexViewerView(parent: HTMLElement, text: string, label: string): HexViewerController {
  const view = new EditorView({ parent, state: createHexViewerState(text, label) });
  return new HexViewerController(view, text, label);
}

// Intel HEX のファイルについて、ブラウザとの間をつなぐ薄い層（docs/architecture.md S2c1-5 (b)(c)）。
//
// 読む前の確かめ（数・名前・大きさ）と文は src/ui/model/hex-load-text.ts。ここは、ページに落とされた
// ファイルを受けることと、ファイルの形（`File` が合う）だけを持つ。

import type { HexFileCandidate } from './model/hex-load-text';

/** 読み込むファイル。`File` がこの形に合う（テストでは偽物を渡す）。 */
export interface HexFile extends HexFileCandidate {
  /** 中身を文字（UTF-8）として読む。読めなければ、拒否される。 */
  text(): Promise<string>;
}

/** ページに落とされたファイルを受ける相手。 */
export interface FileDropHandlers {
  /** ファイルを運んでいるか（案内の枠を出すか）が変わったとき。 */
  onDraggingChange(dragging: boolean): void;
  /** ファイルが落とされたとき（1 つも無いこともある）。 */
  onDrop(files: readonly HexFile[]): void;
}

/** 運んでいるもの。ドラッグの出来事でなければ（ほかの出来事なら）、読むと例外になれば（合成の出来事）、undefined。 */
function transferOf(event: Event): DataTransfer | undefined {
  try {
    return (event as Partial<DragEvent>).dataTransfer ?? undefined;
  } catch {
    return undefined;
  }
}

/** 並びの長さの上限（合成の出来事の、大きすぎる `length` で長く止まらないように）。 */
const MAX_LIST_LENGTH = 0x10000;

/**
 * 運んでいるものの、並び（`types`・`files`。`read` で読む）の中身。`length` が 0 から上限までの整数のオブジェクトで、
 * どの要素も `accept` に合うときだけ、添え字で読んだ要素を返す。ほかは空: 無い・`null`・文字列（1 文字ずつに分け
 * ない）・`length` の無いもの・要素が合わないもの（一部だけを除くと、複数のファイルを 1 つとして読みうる）・読むと
 * 例外になるもの（並びそのものを読むところも。5 回目の再レビューの Minor-1）。型の上ではいつも並び（配列・
 * `FileList`。古いブラウザの `types` は `DOMStringList`）で、ほかの形は合成の出来事だけ（S2c1-12 の 2 回目〜5 回目の
 * 再レビュー）。
 */
function listOf<T>(read: () => unknown, accept: (value: unknown) => value is T): T[] {
  try {
    const list = read();
    if (list === null || typeof list !== 'object') {
      return [];
    }
    const length: unknown = (list as { readonly length?: unknown }).length;
    if (typeof length !== 'number' || !Number.isInteger(length) || length < 0 || length > MAX_LIST_LENGTH) {
      return [];
    }
    const values: T[] = [];
    for (let index = 0; index < length; index += 1) {
      const value: unknown = (list as Readonly<Record<number, unknown>>)[index];
      if (!accept(value)) {
        return [];
      }
      values.push(value);
    }
    return values;
  } catch {
    return [];
  }
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

/**
 * 読み込むファイルの形（名前・大きさ・`text`）を持つか（`File` は合う）。大きさは、バイトの数（0 以上の安全な整数）
 * だけ（`NaN`・負・小数・無限は、合成のファイルだけ。5 回目の再レビューの Minor-2）。
 */
function isHexFile(value: unknown): value is HexFile {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  const file = value as { readonly name?: unknown; readonly size?: unknown; readonly text?: unknown };
  return (
    typeof file.name === 'string' &&
    typeof file.size === 'number' &&
    Number.isSafeInteger(file.size) &&
    file.size >= 0 &&
    typeof file.text === 'function'
  );
}

/** 運んでいるものの種類。読めなければ空。 */
function typesOf(transfer: DataTransfer | undefined): readonly string[] {
  return listOf(() => (transfer as { readonly types?: unknown } | undefined)?.types, isString);
}

/** 運んでいるものに、ファイルがあるか（`types` に `Files`）。 */
function carriesFiles(transfer: DataTransfer | undefined): transfer is DataTransfer {
  return typesOf(transfer).includes('Files');
}

/** 運んでいるものの種類が読めて、その中にファイルが無いか（文字などだけ）。 */
function carriesOnlyOthers(transfer: DataTransfer | undefined): boolean {
  const types = typesOf(transfer);
  return types.length > 0 && !types.includes('Files');
}

/**
 * `target`（ページでは `window`）に落とされたファイルを受ける。戻り値を呼ぶと、受けるのをやめる。
 *
 * ファイルを運んでいるときだけ、ブラウザの既定の動き（ファイルを開く）を止め、中の部品へは伝えない
 * （`dragenter`・`dragover`・`dragleave`・`drop` のすべて。エディタは、落とされたファイルの中身を文書に入れる。
 * ページのどこに落としても、Intel HEX の読み込みにする）。
 * 中の部品より先に受けるので、捕まえる段階（capture）で受ける。文字などを運んでいるときは何もしない
 * （エディタへの文字のドロップは、今までどおり）。
 */
export function listenForFileDrop(target: EventTarget, handlers: FileDropHandlers): () => void {
  // 中の要素に入るたびに dragenter、出るたびに dragleave が来る。数えて、0 になったら運び終わり
  // （ページの外へ出たか、やめた）。
  let depth = 0;
  const setDepth = (next: number): void => {
    const was = depth > 0;
    depth = next;
    if (was !== depth > 0) {
      handlers.onDraggingChange(depth > 0);
    }
  };

  const enter = (event: Event): void => {
    if (!carriesFiles(transferOf(event))) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    setDepth(depth + 1);
  };
  const over = (event: Event): void => {
    const transfer = transferOf(event);
    if (!carriesFiles(transfer)) {
      return;
    }
    // 既定の動きを止めると、落とせる場所になる。
    event.preventDefault();
    event.stopPropagation();
    try {
      transfer.dropEffect = 'copy';
    } catch {
      // 書けない（凍結した合成の出来事）。既定の動きは止めたので、落とせる場所のまま。
    }
  };
  const leave = (event: Event): void => {
    // 運んでいる途中なら、種類が読めないとき（`types` が空・無い、運んでいるものが無い）も数える（終わりの出来事で種類が
    // 読めなくても、枠を残さない）。種類が読めて、ファイルが無い（文字などの）ものは数えない。
    if (depth === 0 || carriesOnlyOthers(transferOf(event))) {
      return;
    }
    event.stopPropagation();
    setDepth(depth - 1);
  };
  const drop = (event: Event): void => {
    const transfer = transferOf(event);
    if (!carriesFiles(transfer)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    setDepth(0);
    handlers.onDrop(listOf(() => (transfer as { readonly files?: unknown }).files, isHexFile));
  };

  const listeners: readonly (readonly [string, (event: Event) => void])[] = [
    ['dragenter', enter],
    ['dragover', over],
    ['dragleave', leave],
    ['drop', drop],
  ];
  for (const [type, listener] of listeners) {
    target.addEventListener(type, listener, true);
  }
  return () => {
    for (const [type, listener] of listeners) {
      target.removeEventListener(type, listener, true);
    }
  };
}

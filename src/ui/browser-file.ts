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

/** 運んでいるもの。ドラッグの出来事でなければ（ほかの出来事なら）undefined。 */
function transferOf(event: Event): DataTransfer | undefined {
  return (event as Partial<DragEvent>).dataTransfer ?? undefined;
}

/**
 * 運んでいるものの、並び（`types`・`files`）の中身。並び（オブジェクト）でなければ空（型の上ではいつも並びだが、
 * それが無い・`null` の・文字列の合成の出来事もある。文字列を 1 文字ずつに分けない。S2c1-12 の 2 回目と 3 回目の
 * 再レビュー）。
 */
function listOf<T>(list: unknown): T[] {
  return list !== null && typeof list === 'object' ? Array.from(list as ArrayLike<T>) : [];
}

/** 運んでいるものの種類。読めなければ空。 */
function typesOf(transfer: DataTransfer | undefined): readonly string[] {
  return listOf<string>((transfer as { readonly types?: unknown } | undefined)?.types);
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
    transfer.dropEffect = 'copy';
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
    handlers.onDrop(listOf<HexFile>((transfer as { readonly files?: unknown }).files));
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

// ディスクのパネルのファイルについて、ブラウザとの間をつなぐ薄い層（docs/architecture.md S3b-8 (b)）。
//
// 読む前の確かめ（名前・大きさ）は src/ui/model/disk-view.ts。ここは、ファイルの中身をバイト列として読む
// ことと、バイト列をファイルとして保存する（ブラウザのダウンロード）ことだけを持つ。

import type { HostFileCandidate } from './model/disk-view';

/** ディスクのパネルが読むファイル。`File` がこの形に合う（テストでは偽物を渡す）。 */
export interface BinaryFile extends HostFileCandidate {
  /** 中身を読む。読めなければ、拒否される。 */
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** ファイルの中身を、バイト列として読む。読めなければ、拒否される。 */
export async function readBytes(file: BinaryFile): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer());
}

/** 保存に使う、ブラウザの部分。`window` がこの形に合う（テストでは偽物を渡す）。 */
export interface DownloadBrowser {
  readonly document: {
    createElement(tag: 'a'): HTMLAnchorElement;
    readonly body: { append(node: HTMLAnchorElement): void };
  };
  readonly URL: {
    createObjectURL(blob: Blob): string;
    revokeObjectURL(url: string): void;
  };
  setTimeout(handler: () => void, timeout: number): unknown;
}

/** 保存を始めてから、作った URL を捨てるまでの時間（ミリ秒）。すぐに捨てると、保存が始まらないブラウザがある。 */
export const DOWNLOAD_URL_LIFETIME_MS = 10_000;

/**
 * `bytes` を、`name` の名前のファイルとして保存する（ブラウザのダウンロード）。見えないリンクを作って押し、
 * すぐに外す。保存する場所と、同じ名前のファイルがあるときの扱いは、ブラウザが決める。
 *
 * 戻ったときに分かるのは、ブラウザに渡せたことだけ（利用者が保存を取りやめたかは、分からない）。
 *
 * @throws ブラウザに渡せなかった場合（URL を作れない・リンクを押せない）。
 */
export function downloadBytes(name: string, bytes: Uint8Array, browser: DownloadBrowser = window): void {
  // 写しを渡す（`bytes` が、後から書き換えられても、保存する中身は変わらない）。
  const url = browser.URL.createObjectURL(new Blob([bytes.slice()], { type: 'application/octet-stream' }));
  // URL を作った後は、どこで例外になっても（リンクを作れない・付けられない・押せない）、URL を捨てる予約をし、
  // 作ったリンクを外そうとする（予約そのものが例外を投げたときまでは、守らない）。
  let link: HTMLAnchorElement | undefined;
  try {
    link = browser.document.createElement('a');
    link.href = url;
    link.download = name;
    link.hidden = true;
    browser.document.body.append(link);
    link.click();
  } finally {
    // URL を捨てる予約を、先にする（リンクを外すところで例外になっても、URL は残らない）。
    browser.setTimeout(() => browser.URL.revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS);
    link?.remove();
  }
}

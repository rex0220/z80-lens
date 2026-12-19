import { HOST_FS_ERROR, HOST_FS_OPEN_MODE } from '../../src/core';
import type { HostFsBoardLink, HostFsHandleState, HostFsHostChangeKind, HostFsService } from '../../src/core';
import { createHostFs } from '../../src/hostfs';
import type { HostFs, HostFsOptions } from '../../src/hostfs';

// src/hostfs/ のテストの共通の道具（docs/architecture.md S4a-7 (j)）。
//
// 期待する値は、Node.js の TextEncoder・TextDecoder・Buffer で作る（src/hostfs/ の自前の UTF-8・base64 とは
// 別の実装で確かめる）。

export const E = HOST_FS_ERROR;
export const MODE = HOST_FS_OPEN_MODE;

/** 読む。 */
export const R = MODE.READ;
/** 書く（無ければ作る）。 */
export const WC = MODE.WRITE | MODE.CREATE;
/** 書く（無ければ作り、あれば空にする）。 */
export const WCT = MODE.WRITE | MODE.CREATE | MODE.TRUNCATE;

/** 文字列を UTF-8 のバイト列にする。 */
export function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** UTF-8 のバイト列を文字列にする。 */
export function textOf(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}

/** `length` バイトの、位置によって決まる中身（`seed` で変える）。 */
export function pattern(length: number, seed = 0): Uint8Array {
  const bytes = new Uint8Array(length);
  for (let at = 0; at < length; at++) {
    bytes[at] = (at * 31 + (at >> 8) * 7 + seed) & 0xFF;
  }
  return bytes;
}

/** 呼び出しを記録し、断ることもできる、試験用のつなぎ。 */
export interface TestLink extends HostFsBoardLink {
  /** 呼ばれた順の記録（`assertHostChange:upload`・`replaced` など）。 */
  readonly calls: string[];
  /** 入れてある間、`assertHostChange` は、これを投げる。 */
  refuse: Error | undefined;
  /** `assertHostChange` の中で呼ぶ（再入の確認）。 */
  onAssert: ((kind: HostFsHostChangeKind) => void) | undefined;
  /** `replaced` の中で呼ぶ。 */
  onReplaced: (() => void) | undefined;
}

export function createLink(): TestLink {
  const link: TestLink = {
    calls: [],
    refuse: undefined,
    onAssert: undefined,
    onReplaced: undefined,
    assertHostChange(kind) {
      link.calls.push(`assertHostChange:${kind}`);
      link.onAssert?.(kind);
      if (link.refuse !== undefined) {
        throw link.refuse;
      }
    },
    replaced() {
      link.calls.push('replaced');
      link.onReplaced?.();
    },
  };
  return link;
}

/** サービスを作り、試験用のつなぎでつないで、ゲストの操作を受け取る。 */
export function connectedFs(options?: HostFsOptions): { fs: HostFs; guest: HostFsService; link: TestLink } {
  const fs = createHostFs(options);
  const link = createLink();
  return { fs, guest: fs.connect(link), link };
}

type AnyResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: unknown };

/** 成功の値を取り出す。失敗なら、例外（テストの失敗）。 */
export function valueOf<T>(result: AnyResult<T>): T {
  if (!result.ok) {
    throw new Error(`Expected success, got error ${String(result.error)}`);
  }
  return result.value;
}

/** 失敗のエラーを取り出す。成功なら、例外（テストの失敗）。 */
export function errorOf(result: AnyResult<unknown>): unknown {
  if (result.ok) {
    throw new Error('Expected failure, got success');
  }
  return result.error;
}

/** 外から見える状態の全部: FS の中身（正規の形の FS イメージ）と、ハンドルの表。 */
export interface FsSnapshot {
  readonly image: string;
  readonly handles: readonly HostFsHandleState[];
}

export function snapshot(fs: HostFs): FsSnapshot {
  return { image: textOf(fs.exportImage()), handles: fs.handles() };
}

/** ゲストの操作で、ファイルを作って（あれば空にして）、中身を 256 バイトずつ書く。 */
export function putFile(guest: HostFsService, path: string, content: Uint8Array): void {
  const { handle } = valueOf(guest.open(utf8(path), WCT));
  for (let at = 0; at < content.length; at += 256) {
    const part = content.slice(at, at + 256);
    const accepted = valueOf(guest.write(handle, part));
    if (accepted !== part.length) {
      throw new Error(`Short write at ${at}: ${accepted}`);
    }
  }
  valueOf(guest.close(handle));
}

/** ゲストの操作で、ファイルの中身を、256 バイトずつ、終わりまで読む。 */
export function getFile(guest: HostFsService, path: string): Uint8Array {
  const { handle, size } = valueOf(guest.open(utf8(path), R));
  const out = new Uint8Array(size);
  let at = 0;
  for (;;) {
    const bytes = valueOf(guest.read(handle, 256));
    if (bytes.length === 0) {
      break;
    }
    out.set(bytes, at);
    at += bytes.length;
  }
  valueOf(guest.close(handle));
  if (at !== size) {
    throw new Error(`Read ${at} bytes of ${size}`);
  }
  return out;
}

/** ゲストの操作で、ディレクトリを作る。 */
export function makeDirectories(guest: HostFsService, ...paths: string[]): void {
  for (const path of paths) {
    valueOf(guest.mkdir(utf8(path)));
  }
}

/** FS イメージの JSON の中身から、バイト列を作る。 */
export function imageOf(value: unknown): Uint8Array {
  return utf8(JSON.stringify(value));
}

/** バイト列の base64（Node.js の実装）。 */
export function base64Of(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

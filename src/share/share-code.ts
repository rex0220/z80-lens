// 共有 URL の `code`（`#code=`・`?code=` の値）の符号化と復号（docs/architecture.md S1-4・S2c2-4）。
//
// 純粋な共有の層（src/share/）。ほかの層・パッケージ・Node.js の組み込みを import せず、ブラウザだけのもの
// （`window`・`location` など）にも、Node.js だけのもの（`process`・`Buffer` など）にも触れない。
// 使うのは、ブラウザと Node.js の両方にある標準の API（CompressionStream・DecompressionStream・
// TextEncoder・TextDecoder・atob・btoa・Blob・Response）だけ。画面（src/ui/）と MCP のサーバー（src/mcp/）が使う。
//
// `code` の形: `1.` + Base64URL（`=` なし）。中身は、UTF-8 のソースを deflate-raw で圧縮したもの。
// `1` は形の版。

/** 今の形の版。 */
export const SHARE_CODE_VERSION = '1';

/** 版と中身の区切り。 */
const VERSION_SEPARATOR = '.';

/**
 * ソースの大きさの上限（UTF-8 のバイト数）。展開した後の大きさも、これを越えたら読むのをやめる
 * （小さな URL から大きなデータが出てくるのを防ぐ）。
 */
export const MAX_SOURCE_BYTES = 256 * 1024;

/**
 * 圧縮した後の大きさの上限。上限ちょうどのソースでも、deflate は圧縮の効かないデータを
 * そのまま入れるので、増えるのはブロックの見出しの分（数十バイト）だけ。1 KiB の余裕を見る。
 */
const MAX_COMPRESSED_BYTES = MAX_SOURCE_BYTES + 1024;

/**
 * `code` の文字列の長さの上限（版と区切りを含む）。これより長いものは、展開する前に断る。
 * 上限の中のソースから作った `code` は、どれもこの長さに収まる。
 */
export const MAX_CODE_LENGTH =
  SHARE_CODE_VERSION.length + VERSION_SEPARATOR.length + Math.ceil((MAX_COMPRESSED_BYTES * 4) / 3);

/**
 * URL から受け取ったものを開けなかった理由。値は、画面の辞書（`urlNotice`）のキーと同じ。
 *
 * 画面には、URL の中の文字（サンプルの名前や版）をそのまま出さない。他人が作った URL の文字を、
 * このアプリの警告として見せないため。
 */
export type ShareWarning =
  | 'codeUnsupportedVersion'
  | 'codeTooLarge'
  | 'codeInvalid'
  | 'unknownSample';

/** 符号化の結果。 */
export type EncodeResult =
  | { readonly ok: true; readonly code: string }
  | { readonly ok: false; readonly reason: 'codeTooLarge' };

/** 復号の結果。 */
export type DecodeResult =
  | { readonly ok: true; readonly source: string }
  | { readonly ok: false; readonly reason: Exclude<ShareWarning, 'unknownSample'> };

// ---------------------------------------------------------------------------
// 符号化と復号
// ---------------------------------------------------------------------------

/** ソースを `code` の文字列にする。UTF-8 で上限を越えるソースは、作らずに断る。 */
export async function encodeSharedSource(source: string): Promise<EncodeResult> {
  const bytes = new TextEncoder().encode(source);
  if (bytes.length > MAX_SOURCE_BYTES) {
    return { ok: false, reason: 'codeTooLarge' };
  }
  const compressed = new Uint8Array(
    await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer(),
  );
  return { ok: true, code: `${SHARE_CODE_VERSION}${VERSION_SEPARATOR}${toBase64Url(compressed)}` };
}

/**
 * `code` の文字列から、ソースを取り出す。例外は投げない（読めないものは、理由を返す）。
 *
 * 断る順: 版 → 文字列の長さ → Base64URL → 展開（上限を越えたら、そこでやめる）→ UTF-8。
 */
export async function decodeSharedSource(code: string): Promise<DecodeResult> {
  const separator = code.indexOf(VERSION_SEPARATOR);
  if (separator < 0) {
    return { ok: false, reason: 'codeInvalid' };
  }
  const version = code.slice(0, separator);
  if (version !== SHARE_CODE_VERSION) {
    // 数字だけなら、別の版の形（読めない版）。ほかは、壊れたもの。
    return { ok: false, reason: /^[0-9]+$/.test(version) ? 'codeUnsupportedVersion' : 'codeInvalid' };
  }
  if (code.length > MAX_CODE_LENGTH) {
    return { ok: false, reason: 'codeTooLarge' };
  }
  const compressed = fromBase64Url(code.slice(separator + 1));
  if (compressed === undefined) {
    return { ok: false, reason: 'codeInvalid' };
  }

  let inflated: LimitedRead;
  try {
    inflated = await readLimited(
      new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw')),
      MAX_SOURCE_BYTES,
    );
  } catch {
    // deflate でない、途中で切れている、後ろに余分なものがある、など。
    return { ok: false, reason: 'codeInvalid' };
  }
  if (!inflated.ok) {
    return { ok: false, reason: 'codeTooLarge' };
  }

  try {
    // 先頭の BOM も、ソースの一部として残す（往復で変わらないように）。
    const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(inflated.bytes);
    return { ok: true, source };
  } catch {
    return { ok: false, reason: 'codeInvalid' };
  }
}

/** `readLimited` の結果。 */
export type LimitedRead =
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly ok: false };

/**
 * `stream` を、合わせて `limit` バイトまで読む。越えたら、そこで読むのをやめ（`cancel`）、
 * `ok: false` を返す。ちょうど `limit` バイトなら読める。ストリームのエラーは、そのまま投げる。
 * どの場合も、戻る前にストリームの鍵（`getReader`）を外す。
 */
export async function readLimited(
  stream: ReadableStream<Uint8Array>,
  limit: number,
): Promise<LimitedRead> {
  const reader = stream.getReader();
  try {
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      total += value.length;
      if (total > limit) {
        await reader.cancel().catch(() => undefined);
        return { ok: false };
      }
      chunks.push(value);
    }
    return { ok: true, bytes: concat(chunks, total) };
  } finally {
    // 読み終えた・やめた・エラーのどれでも、ストリームの鍵を外す。
    reader.releaseLock();
  }
}

function concat(chunks: readonly Uint8Array[], total: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

/** `btoa` に一度に渡す文字の数（引数の数の上限を越えないように、分けて文字にする）。 */
const BINARY_CHUNK = 0x8000;

/** バイト列を、Base64URL（`=` なし）にする。 */
function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += BINARY_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BINARY_CHUNK));
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Base64URL（`=` なし）を、バイト列にする。Base64URL でなければ undefined。 */
function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | undefined {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) {
    return undefined;
  }
  const padded = text.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(text.length / 4) * 4, '=');
  let binary: string;
  try {
    // 余りが 1 文字になる長さ（どのバイト列からも作られない）は、atob が断る。
    binary = atob(padded);
  } catch {
    return undefined;
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index) & 0xff;
  }
  return bytes;
}

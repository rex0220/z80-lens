// ファイルの名前（8 文字 + 3 文字。docs/architecture.md S3b-5）。

/** 名前の部分の長さ。 */
export const FILE_NAME_LENGTH = 8;

/** 拡張子の部分の長さ。 */
export const FILE_EXTENSION_LENGTH = 3;

/** ディレクトリの件の中の、名前と拡張子のバイト数（空白で埋める）。 */
export const FILE_NAME_FIELD_LENGTH = FILE_NAME_LENGTH + FILE_EXTENSION_LENGTH;

/** 名前に使えない文字（コマンドの行の区切りと、ワイルドカード）。空白・制御文字・ASCII でない文字も使えない。 */
const FORBIDDEN = '<>.,;:=?*[]';

/** ASCII でない文字（1 つでもあれば、名前に使えない）。 */
const NOT_ASCII = /[\u0080-\uFFFF]/;

function isNameCharacter(character: string): boolean {
  const code = character.charCodeAt(0);
  return code > 0x20 && code < 0x7F && !FORBIDDEN.includes(character);
}

/**
 * ファイルの名前（`HELLO.COM`・`readme.txt`・`NOTES` など）を、ディレクトリの件に書く 11 バイト
 * （大文字。名前 8 + 拡張子 3。空白で埋める）にする。
 *
 * 区切りは、最後の `.`。名前は 1〜8 文字、拡張子は 0〜3 文字。小文字は大文字にする。
 *
 * 文字は、大文字にする**前**に確かめる（`ß` → `SS`、`ı` → `I` のように、大文字にすると ASCII の別の名前に
 * なる文字がある。そのまま通すと、別のファイルを置き換える）。
 *
 * @returns 収まらない、使えない文字がある、名前が空の場合は undefined。
 */
export function encodeFileName(name: string): Uint8Array | undefined {
  if (NOT_ASCII.test(name)) {
    return undefined;
  }
  const upper = name.toUpperCase();
  const dot = upper.lastIndexOf('.');
  const base = dot < 0 ? upper : upper.slice(0, dot);
  const extension = dot < 0 ? '' : upper.slice(dot + 1);
  if (base.length < 1 || base.length > FILE_NAME_LENGTH || extension.length > FILE_EXTENSION_LENGTH) {
    return undefined;
  }
  const field = new Uint8Array(FILE_NAME_FIELD_LENGTH).fill(0x20);
  for (const [text, start] of [
    [base, 0],
    [extension, FILE_NAME_LENGTH],
  ] as const) {
    for (let index = 0; index < text.length; index++) {
      const character = text.charAt(index);
      if (!isNameCharacter(character)) {
        return undefined;
      }
      field[start + index] = character.charCodeAt(0);
    }
  }
  return field;
}

/**
 * ホストのファイルの名前を、このディスクで使える名前（`HELLO.COM` の形。大文字）にする。
 *
 * @returns 8 文字 + 3 文字に収まらない、使えない文字がある場合は undefined。
 */
export function toCpmFileName(name: string): string | undefined {
  const field = encodeFileName(name);
  return field === undefined ? undefined : decodeFileName(field);
}

/**
 * ディレクトリの件の 11 バイトを、`NAME.EXT` の形にする（拡張子が空なら、`.` を付けない）。
 * 属性のビット（各バイトの最上位）は落とす。表示できないバイトは `?` にする。
 */
export function decodeFileName(field: ArrayLike<number>): string {
  const part = (start: number, length: number): string => {
    let text = '';
    for (let index = 0; index < length; index++) {
      const code = (field[start + index] ?? 0x20) & 0x7F;
      text += code > 0x20 && code < 0x7F ? String.fromCharCode(code) : code === 0x20 ? ' ' : '?';
    }
    return text.trimEnd();
  };
  const base = part(0, FILE_NAME_LENGTH);
  const extension = part(FILE_NAME_LENGTH, FILE_EXTENSION_LENGTH);
  return extension === '' ? base : `${base}.${extension}`;
}

// アセンブリのソース 1 行を、色分けのための字句に分ける。
//
// エディタの色分けだけに使う簡易なもので、アセンブラの文法を正確には追わない
// （アセンブルは AssemblerAdapter が行う）。分類できないものは字句にしない。

import { isZ80Mnemonic } from '../../assembler';

/**
 * 字句の種類。
 *
 * - `'comment'`: `;` から行末まで
 * - `'string'`: `"…"`、または 1 文字の `'A'`
 * - `'number'`: `0x1F`、`$1F`、`1Fh`、`%1010`、`1010b`、`17q`、`17o`、10 進数
 * - `'label'`: 行頭のラベル（`LOOP:`。コロンを含む）
 * - `'mnemonic'`: Z80 の命令（`LD`、`DJNZ` など）
 * - `'directive'`: アセンブラへの指示（`ORG`、`EQU`、`DB` など）
 */
export type AsmTokenKind = 'comment' | 'string' | 'number' | 'label' | 'mnemonic' | 'directive';

export interface AsmToken {
  /** 行の中の開始位置（0 始まり）。 */
  readonly from: number;
  /** 終了位置（この位置の文字は含まない）。 */
  readonly to: number;
  readonly kind: AsmTokenKind;
}

/** アセンブラへの指示（先頭の `.` は除いた、大文字の名前）。 */
const DIRECTIVES: ReadonlySet<string> = new Set([
  'ORG',
  'EQU',
  'DB',
  'DW',
  'DS',
  'DEFB',
  'DEFW',
  'DEFS',
  'ENT',
  'END',
  'IF',
  'ELSE',
  'ENDIF',
  'MACRO',
  'ENDM',
  'INCLUDE',
  'INCBIN',
]);

const NUMBER = /^(?:0x[0-9a-f]+|[0-9][0-9a-f]*h|[01]+b|[0-7]+[oq]|[0-9]+)$/i;

const isWordStart = (character: string): boolean => /[A-Za-z_.]/.test(character);
const isWordPart = (character: string): boolean => /[A-Za-z0-9_.]/.test(character);
const isDigit = (character: string): boolean => character >= '0' && character <= '9';
const isHexDigit = (character: string): boolean => /[0-9A-Fa-f]/.test(character);

/** `from` から、`accepts` が真のあいだ進んだ位置を返す。 */
function scanWhile(text: string, from: number, accepts: (character: string) => boolean): number {
  let position = from;
  while (position < text.length && accepts(text.charAt(position))) {
    position++;
  }
  return position;
}

/**
 * 1 行を字句に分ける。字句は位置の昇順で、重ならない。
 *
 * URL から受け取った長い 1 行（256 KiB まで）も来るので、行の長さに比例する手間で終える
 * （同じところを何度も読み直さない）。
 */
export function tokenizeLine(text: string): AsmToken[] {
  const tokens: AsmToken[] = [];
  // 行の最初の語の位置（空白でない最初の文字）。ラベルは、ここから始まる語だけ。
  const firstWordStart = text.search(/\S/);
  let position = 0;

  while (position < text.length) {
    const character = text.charAt(position);

    if (character === ';') {
      tokens.push({ from: position, to: text.length, kind: 'comment' });
      break;
    }

    if (character === '"') {
      const close = text.indexOf('"', position + 1);
      const to = close === -1 ? text.length : close + 1;
      tokens.push({ from: position, to, kind: 'string' });
      position = to;
      continue;
    }

    if (character === "'") {
      // 1 文字の文字定数（'A'）だけを文字列とみなす。EX AF,AF' の ' は記号として読み飛ばす。
      if (text.charAt(position + 2) === "'" && position + 2 < text.length) {
        tokens.push({ from: position, to: position + 3, kind: 'string' });
        position += 3;
      } else {
        position++;
      }
      continue;
    }

    if (isDigit(character)) {
      const to = scanWhile(text, position, isWordPart);
      if (NUMBER.test(text.slice(position, to))) {
        tokens.push({ from: position, to, kind: 'number' });
      }
      position = to;
      continue;
    }

    if (character === '$' || character === '%') {
      // $1F（16 進）と %1010（2 進）。単独の $（現在のアドレス）は字句にしない。
      const accepts = character === '$' ? isHexDigit : (digit: string) => digit === '0' || digit === '1';
      const to = scanWhile(text, position + 1, accepts);
      const endsCleanly = to === text.length || !isWordPart(text.charAt(to));
      if (to > position + 1 && endsCleanly) {
        tokens.push({ from: position, to, kind: 'number' });
        position = to;
      } else {
        position = scanWhile(text, position + 1, isWordPart);
      }
      continue;
    }

    if (isWordStart(character)) {
      const to = scanWhile(text, position, isWordPart);
      const word = text.slice(position, to);
      if (position === firstWordStart && text.charAt(to) === ':') {
        tokens.push({ from: position, to: to + 1, kind: 'label' });
        position = to + 1;
        continue;
      }
      const name = (word.startsWith('.') ? word.slice(1) : word).toUpperCase();
      if (DIRECTIVES.has(name)) {
        tokens.push({ from: position, to, kind: 'directive' });
      } else if (!word.startsWith('.') && isZ80Mnemonic(word)) {
        tokens.push({ from: position, to, kind: 'mnemonic' });
      }
      // 語の始まりの文字は必ず語の一部なので to > position だが、止まらなくなる誤りを防ぐために必ず進める。
      position = Math.max(to, position + 1);
      continue;
    }

    position++;
  }

  return tokens;
}

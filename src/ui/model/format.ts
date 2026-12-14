// 数値の表示の書式。React にも DOM にも依存しない。

function assertBits(bits: number): void {
  if (!Number.isInteger(bits) || bits < 1 || bits > 32) {
    throw new RangeError(`Bit width must be an integer in 1-32: ${bits}`);
  }
}

/** `value` の下位 `bits` ビットを、符号なしの整数として取り出す。 */
function maskTo(value: number, bits: number): number {
  assertBits(bits);
  // 32 ビットでも正の値になるよう、ビット演算ではなく剰余で切り出す。
  const size = 2 ** bits;
  return ((Math.trunc(value) % size) + size) % size;
}

/**
 * 16 進数（大文字、`0x` なし、`digits` 桁に 0 で埋める）。桁に収まらない上位は捨てる。
 *
 * @throws `digits` が 1〜8 の整数でない場合。
 */
export function formatHex(value: number, digits: number): string {
  if (!Number.isInteger(digits) || digits < 1 || digits > 8) {
    throw new RangeError(`Hex digits must be an integer in 1-8: ${digits}`);
  }
  return maskTo(value, digits * 4).toString(16).toUpperCase().padStart(digits, '0');
}

/** 8bit の値を 2 桁の 16 進数にする（`0x0A` → `0A`）。 */
export function hex8(value: number): string {
  return formatHex(value, 2);
}

/** 16bit の値を 4 桁の 16 進数にする（`0x12` → `0012`）。 */
export function hex16(value: number): string {
  return formatHex(value, 4);
}

/**
 * 2 進数（`bits` 桁に 0 で埋め、下位から 4 桁ごとに空白で区切る）。
 * 例: `formatBinary(0xA5, 8)` → `1010 0101`
 */
export function formatBinary(value: number, bits: number): string {
  const digits = maskTo(value, bits).toString(2).padStart(bits, '0');
  const groups: string[] = [];
  for (let end = digits.length; end > 0; end -= 4) {
    groups.unshift(digits.slice(Math.max(0, end - 4), end));
  }
  return groups.join(' ');
}

/** 符号なしの 10 進数（下位 `bits` ビット）。 */
export function formatUnsigned(value: number, bits: number): string {
  return String(maskTo(value, bits));
}

/** 2 の補数とみなした、符号つきの 10 進数。例: `formatSigned(0xFF, 8)` → `-1` */
export function formatSigned(value: number, bits: number): string {
  const unsigned = maskTo(value, bits);
  const half = 2 ** (bits - 1);
  return String(unsigned >= half ? unsigned - 2 ** bits : unsigned);
}

/** 命令数などの個数。3 桁ごとにカンマで区切る（`1234567` → `1,234,567`）。 */
export function formatCount(value: number): string {
  if (!Number.isFinite(value)) {
    return '-';
  }
  const digits = String(Math.abs(Math.trunc(value)));
  const grouped = digits.replace(/\B(?=(\d{3})+$)/g, ',');
  return value < 0 && grouped !== '0' ? `-${grouped}` : grouped;
}

/**
 * 1 秒あたりの量を、有効数字 3 桁と接頭辞（k / M）で表す。
 * 例: `formatRate(3_990_000)` → `3.99 M`、`formatRate(100)` → `100`、`formatRate(12_340)` → `12.3 k`
 */
export function formatRate(perSecond: number): string {
  if (!Number.isFinite(perSecond) || perSecond < 0) {
    return '-';
  }
  const scale = (divisor: number, suffix: string): string => {
    const scaled = perSecond / divisor;
    const decimals = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
    return `${scaled.toFixed(decimals)}${suffix}`;
  };
  // 四捨五入で 1000 に届く値（999.6 k など）は、上の単位で表す。
  if (perSecond >= 999_500) {
    return scale(1_000_000, ' M');
  }
  if (perSecond >= 999.5) {
    return scale(1000, ' k');
  }
  return String(Math.round(perSecond));
}

/**
 * バイト列を 16 進 2 桁ずつ、空白で区切って並べる（`D3 10`）。
 * `limit` 個を越えるぶんは省き、省いたことを `…` で示す。
 */
export function formatByteList(bytes: readonly number[], limit = Number.POSITIVE_INFINITY): string {
  const shown = bytes.slice(0, Math.max(limit, 0)).map(hex8);
  return bytes.length > shown.length ? [...shown, '…'].join(' ') : shown.join(' ');
}

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FS_IMAGE_FORMAT, FS_IMAGE_VERSION } from '../../../src/hostfs';
import { parseIntelHex } from '../../../src/loader';
import { LREXOS_PARTS } from '../../../src/roms/lrexos';
import { loadLrexosKit } from '../../../src/ui/lrexos-kit-loader';
import { LREXOS_OS_ENTRY, buildLrexosKit } from '../../../src/ui/model/lrexos-kit';
import type { LrexosKitParts } from '../../../src/ui/model/lrexos-kit';

// lrexos モードの部品の組み立て（src/ui/model/lrexos-kit.ts。docs/architecture.md S4b-3 (c)）と、読み込みの入口
// （src/ui/lrexos-kit-loader.ts）。起動して動くことは、tests/os/lrexos-*.test.ts が見る。
// 要件: Stage 4b の Z-05。

const ROOTFS_BYTES = readFileSync(new URL('../../../os/lrexos/rootfs.json', import.meta.url));

/** いちばん小さい FS イメージ（空の /dev だけ）。 */
const MINIMAL_FS = `{"format":"${FS_IMAGE_FORMAT}","version":${FS_IMAGE_VERSION},"entries":[{"path":"/dev","type":"dir"}]}`;

/** 0x0000 に 1 バイト（0xC9）を置く Intel HEX。 */
const HEX_AT_0000 = ':01000000C936\n:00000001FF\n';
/** 0x0100 に 1 バイト（0xC9）を置く Intel HEX（0x0000 から始まらない）。 */
const HEX_AT_0100 = ':01010000C935\n:00000001FF\n';
/** データの無い Intel HEX（終わりのレコードだけ）。 */
const HEX_EMPTY = ':00000001FF\n';

/** `parts` の一部を替えたもの（もとは、取り込んだ部品）。 */
function partsWith(change: Partial<LrexosKitParts>): LrexosKitParts {
  return { ...LREXOS_PARTS, ...change };
}

function text(bytes: Uint8Array): string {
  return String.fromCharCode(...bytes);
}

describe('取り込んだ部品の組み立て', () => {
  const kit = buildLrexosKit(LREXOS_PARTS);

  it('OS のイメージは、Intel HEX のとおりの区切りで、入口は 0x0000', () => {
    const parsed = parseIntelHex(LREXOS_PARTS.osHex);
    expect(parsed.ok).toBe(true);
    expect(LREXOS_OS_ENTRY).toBe(0x0000);
    expect(kit.os.entry).toBe(0x0000);
    expect(kit.os.segments[0]?.address).toBe(0x0000);
    expect(kit.os.segments).toEqual(parsed.ok ? parsed.program.segments : []);
  });

  it('版は、部品の版', () => {
    expect(kit.version).toBe(LREXOS_PARTS.version);
  });

  it('createInitialImage: 初期 FS のファイルのバイトそのもの。呼ぶたびに、別のバイト列', () => {
    const first = kit.createInitialImage();
    const second = kit.createInitialImage();
    expect(Array.from(first)).toEqual(Array.from(ROOTFS_BYTES));
    expect(second).not.toBe(first);
    first.fill(0);
    expect(Array.from(kit.createInitialImage())).toEqual(Array.from(ROOTFS_BYTES));
    expect(Array.from(second)).toEqual(Array.from(ROOTFS_BYTES));
  });

  it('createHostFs: 初期 FS を読み込んだサービス（/dev・/bin・/home がある）。呼ぶたびに、別のサービス', () => {
    const first = kit.createHostFs();
    const second = kit.createHostFs();
    expect(second).not.toBe(first);
    for (const path of ['/dev', '/bin', '/home']) {
      expect(first.stat(path)).toMatchObject({ ok: true, value: { kind: 'directory' } });
    }
    expect(first.readFile('/home/readme.txt')).toMatchObject({ ok: true });
    // 一方を変えても、もう一方は変わらない
    expect(first.writeFile('/home/x.txt', Uint8Array.of(0x41))).toEqual({ ok: true, value: undefined });
    expect(first.stat('/home/x.txt').ok).toBe(true);
    expect(second.stat('/home/x.txt')).toEqual({ ok: false, error: 'not-found' });
    expect(text(kit.createHostFs().exportImage())).toBe(text(second.exportImage()));
  });

  it('createHostFs のサービスは、/dev を予約している（ホストの側から /dev に置けない）', () => {
    const fs = kit.createHostFs();
    expect(fs.writeFile('/dev/x', Uint8Array.of(0x41)).ok).toBe(false);
  });

  it('createHostFs のサービスに、別のサービスの Export を Import すると、その木になる（4B4-M06）', () => {
    const changed = kit.createHostFs();
    expect(changed.writeFile('/home/added.txt', Uint8Array.of(0x41, 0x0A))).toEqual({ ok: true, value: undefined });
    const fresh = kit.createHostFs();
    expect(text(fresh.exportImage())).not.toBe(text(changed.exportImage()));
    expect(fresh.importImage(changed.exportImage())).toEqual({ ok: true });
    expect(text(fresh.exportImage())).toBe(text(changed.exportImage()));
    expect(fresh.readFile('/home/added.txt')).toEqual({ ok: true, value: Uint8Array.of(0x41, 0x0A) });
  });
});

describe('UTF-8 の初期 FS（LrexOS の初期 FS は、UTF-8 の名前を持てる。4B4-M01）', () => {
  /** /dev と、`name` のファイル（中身は "hi\n"）を持つ初期 FS。 */
  const withFile = (name: string): string =>
    `{"format":"${FS_IMAGE_FORMAT}","version":${FS_IMAGE_VERSION},"entries":[{"path":"/dev","type":"dir"},{"path":"/${name}","type":"file","content":"aGkK"}]}`;

  it.each([
    ['2 バイトの文字', 'caf\u00e9.txt'],
    ['3 バイトの文字（日本語）', '案内.txt'],
    ['4 バイトの文字（サロゲートの対）', '\u{1F600}.txt'],
    ['1 バイトの端（0x7E。0x7F は名前に使えない制御文字）', 'a~.txt'],
    ['2 バイトの端（U+0080・U+07FF）', '\u0080\u07FF'],
    ['3 バイトの端（U+0800・U+FFFF）', '\u0800\uFFFF'],
  ])('%s の名前: バイト列は UTF-8 で、サービスにも同じ名前のファイルがある', (_name, name) => {
    const initialFsText = withFile(name);
    const kit = buildLrexosKit(partsWith({ initialFsText }));
    expect(Array.from(kit.createInitialImage())).toEqual(Array.from(Buffer.from(initialFsText, 'utf8')));
    expect(kit.createHostFs().readFile(`/${name}`)).toEqual({ ok: true, value: Uint8Array.of(0x68, 0x69, 0x0A) });
  });

  it.each([
    ['上だけのサロゲート', '\uD83D.txt'],
    ['下だけのサロゲート', '\uDE00.txt'],
    ['順が逆のサロゲート', '\uDE00\uD83D'],
  ])('%s があると、UTF-8 にできないので投げる', (_name, name) => {
    expect(() => buildLrexosKit(partsWith({ initialFsText: withFile(name) }))).toThrow(
      'initial FS: the text has a lone surrogate (not UTF-8)',
    );
  });
});

describe('組み立ての誤り（部品の作りの誤り。投げる）', () => {
  it.each([
    ['Intel HEX でない', 'not a hex'],
    ['データが無い（終わりのレコードだけ）', HEX_EMPTY],
  ])('Intel HEX を読めない（%s）', (_name, osHex) => {
    expect(() => buildLrexosKit(partsWith({ osHex }))).toThrow(/^OS image: cannot read the Intel HEX \(/);
  });

  it('OS のイメージが 0x0000 から始まらない（0x0100 から）', () => {
    expect(() => buildLrexosKit(partsWith({ osHex: HEX_AT_0100 }))).toThrow('OS image: the image does not start at 0x0000');
  });

  it('いちばん小さい OS のイメージ（0x0000 に 1 バイト）と、いちばん小さい FS イメージは、組み立てられる', () => {
    const kit = buildLrexosKit({ osHex: HEX_AT_0000, initialFsText: MINIMAL_FS, version: '0.0.0' });
    expect(kit.os).toEqual({ segments: [{ address: 0x0000, bytes: Uint8Array.of(0xC9) }], entry: 0x0000 });
    expect(kit.createHostFs().list('/')).toMatchObject({ ok: true, value: [{ name: 'dev', kind: 'directory' }] });
  });

  it.each(['0.0.0', '0.5.0', '10.20.30', '1.0.123456'])('版 %j は受ける', (version) => {
    expect(buildLrexosKit(partsWith({ version })).version).toBe(version);
  });

  it.each(['', '0.5', '0.5.0.1', 'v0.5.0', '01.0.0', '0.05.0', '0.5.0-rc1', ' 0.5.0', '0.5.0\n', 'a.b.c'])(
    '版 %j は数.数.数でない',
    (version) => {
      expect(() => buildLrexosKit(partsWith({ version }))).toThrow(/^version: not a version number/);
    },
  );

  it.each([
    ['JSON でない', '{', /^initial FS: cannot read the FS image \(invalid-json\)$/],
    ['/dev が無い', `{"format":"${FS_IMAGE_FORMAT}","version":${FS_IMAGE_VERSION},"entries":[]}`, /^initial FS: cannot read the FS image \(reserved-missing, \/dev\)$/],
    ['版が違う', MINIMAL_FS.replace(`"version":${FS_IMAGE_VERSION}`, '"version":2'), /^initial FS: cannot read the FS image \(/],
  ])('初期 FS が FS イメージとして読めない（%s）', (_name, initialFsText, message) => {
    expect(() => buildLrexosKit(partsWith({ initialFsText }))).toThrow(message);
  });

  it('複数の誤りがあるときは、OS のイメージ → 版 → 初期 FS の順に、最初の 1 つで投げる', () => {
    expect(() => buildLrexosKit({ osHex: HEX_AT_0100, initialFsText: '{', version: 'x' })).toThrow(/^OS image:/);
    expect(() => buildLrexosKit({ osHex: HEX_AT_0000, initialFsText: '{', version: 'x' })).toThrow(/^version:/);
    expect(() => buildLrexosKit({ osHex: HEX_AT_0000, initialFsText: '{\uD800', version: '0.0.0' })).toThrow(/^initial FS: the text has a lone surrogate/);
  });
});

describe('読み込みの入口（loadLrexosKit）', () => {
  it('部品を読み、組み立てたものを返す（取り込んだ部品の組み立てと同じ）', async () => {
    const kit = await loadLrexosKit();
    const direct = buildLrexosKit(LREXOS_PARTS);
    expect(kit.version).toBe(direct.version);
    expect(kit.os).toEqual(direct.os);
    expect(Array.from(kit.createInitialImage())).toEqual(Array.from(direct.createInitialImage()));
  });
});

// z80_build_share_url（docs/architecture.md S2c2-5 (f)、S2c2-4）: UI と同じ `#code=` の URL。

import { describe, expect, it, vi } from 'vitest';
import { PRESET_PROGRAMS } from '../../src/roms/presets';
import { CODE_PARAM, DEFAULT_SHARE_BASE, MAX_SOURCE_BYTES, decodeSharedSource } from '../../src/share';
import { buildShareUrl as buildUiShareUrl } from '../../src/ui/url-share';
import { buildShareUrl } from '../../src/mcp/tools/build-share-url';
import { errorOf, valueOf } from './helpers';

/** URL の `#code=` の後を復号する。 */
async function decoded(url: string): Promise<string> {
  const code = new URL(url).hash.slice(`#${CODE_PARAM}=`.length);
  const result = await decodeSharedSource(code);
  if (!result.ok) {
    throw new Error(`cannot decode: ${result.reason}`);
  }
  return result.source;
}

describe('z80_build_share_url', () => {
  it('makes a #code= URL on the public site by default', async () => {
    const source = '        ORG  0x0000\n        HALT ; こんにちは\n';
    const result = valueOf(await buildShareUrl({ source }));
    expect(result.url.startsWith(`${DEFAULT_SHARE_BASE}#${CODE_PARAM}=`)).toBe(true);
    expect(result.length).toBe(result.url.length);
    expect(await decoded(result.url)).toBe(source);
  });

  it('makes the same URL as the UI share button for the same base', async () => {
    const source = '        ORG  0x0000\n        NOP\n';
    const base = 'http://localhost:5173/z80-lens/';
    const ui = await buildUiShareUrl(base, source, []);
    expect(ui).toMatchObject({ ok: true, kind: 'code' });
    expect(valueOf(await buildShareUrl({ source, baseUrl: base })).url).toBe(ui.ok ? ui.url : '');
  });

  it('uses #code= even for a sample source', async () => {
    const sample = PRESET_PROGRAMS[0];
    expect(sample).toBeDefined();
    const result = valueOf(await buildShareUrl({ source: sample!.source }));
    expect(result.url).toContain(`#${CODE_PARAM}=`);
    expect(result.url).not.toContain('?sample=');
  });

  it('takes a source up to MAX_SOURCE_BYTES (UTF-8) and refuses a larger one', async () => {
    expect((await buildShareUrl({ source: 'x'.repeat(MAX_SOURCE_BYTES) })).ok).toBe(true);
    expect(errorOf(await buildShareUrl({ source: 'x'.repeat(MAX_SOURCE_BYTES - 1) + 'é' }))).toEqual({
      kind: 'too-large',
      limit: MAX_SOURCE_BYTES,
      actual: MAX_SOURCE_BYTES + 1,
    });
  });

  it('returns share-failed when the encoder throws', async () => {
    const spy = vi.spyOn(globalThis, 'CompressionStream').mockImplementation(() => {
      throw new Error('no compression');
    });
    try {
      expect(errorOf(await buildShareUrl({ source: 'NOP' }))).toEqual({ kind: 'share-failed' });
    } finally {
      spy.mockRestore();
    }
  });
});

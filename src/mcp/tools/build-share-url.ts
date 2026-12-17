// z80_build_share_url: `src/share/` で `#code=` の URL を作る（サンプルと同じソースでも `?sample=` にしない）。
// ボードは変えない。プログラムを載せる前にも使える。

import { DEFAULT_SHARE_BASE, MAX_SOURCE_BYTES, buildCodeShareUrl } from '../../share';
import { fail, succeed } from '../errors';
import type { ToolOutcome } from '../errors';
import type { BuildShareUrlArgs } from '../schemas';
import { checkTextSize, utf8Length } from '../text-size';

export type BuildShareUrlResultJson = {
  readonly url: string;
  /** URL の文字数。 */
  readonly length: number;
};

export async function buildShareUrl(args: BuildShareUrlArgs): Promise<ToolOutcome<BuildShareUrlResultJson>> {
  const tooLarge = checkTextSize(args.source, MAX_SOURCE_BYTES);
  if (tooLarge !== undefined) {
    return fail(tooLarge);
  }
  const built = await buildCodeShareUrl(args.baseUrl ?? DEFAULT_SHARE_BASE, args.source);
  if (!built.ok) {
    return fail(
      built.reason === 'codeTooLarge'
        ? { kind: 'too-large', limit: MAX_SOURCE_BYTES, actual: utf8Length(args.source) }
        : { kind: 'share-failed' },
    );
  }
  return succeed({ url: built.url, length: built.url.length });
}

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';
import { PRESET_PROGRAMS } from '../../src/roms/presets';

// どのプリセット（サンプル 10 本と BASIC）も、組み立てた結果（機械語のバイト列と開始の番地）が
// 書き留めた値のままであることを確かめる（docs/architecture.md S1-3 (f)、requirements.md Stage 1）。
//
// 値は、Stage 1 のステップ 3 でソースのコメントを英語にする前に、そのときのソースを組み立てて取った
// （`star-catch` は、Stage 3a のステップ 3 で足し、Codex の初回レビューへの対応で、左右を一緒に押したときの
// 3 命令を足した（docs/architecture.md S3a-12）。今の値は、遊びの機能（数・点・効果・終わりの画面）を
// 足した後のもの。docs/architecture.md SC-3）。
// コメントや表示名だけを変えたのなら、ここは変わらない。命令やデータを変えたときは、
// 変えた理由を設計書に書き、ここの値を直す。

/** まとまりごとの [先頭の番地, バイト数, バイト列の SHA-256]。 */
type Segment = readonly [address: number, length: number, sha256: string];

const EXPECTED: Readonly<Record<string, { readonly entry: number; readonly segments: readonly Segment[] }>> = {
  'led-counter': { entry: 0x0000, segments: [[0x0000, 17, '095c048e504305d0bfc0d2284fa76b8907084c6d9c4b06d02411c83f1300242e']] },
  'dip-to-led': { entry: 0x0000, segments: [[0x0000, 13, '6ca6349f73fbd1ca980ddb086e61301ee626335ea2b0c58793507da43d53cb85']] },
  'arithmetic-flags': { entry: 0x0000, segments: [[0x0000, 42, '80c1001a0d83bb445aa01b419f20a50e5466753251e6529b64270463634ef238']] },
  'uart-hello': { entry: 0x0000, segments: [[0x0000, 32, 'b77c3a529882857d18a381cad6523b35dc7eea45069a067ed8ae745570b686ba']] },
  'uart-echo': { entry: 0x0000, segments: [[0x0000, 97, '4d4cd6e4201fedb598e09374bdc56b6f270202faa5372d02b045327832a54ac2']] },
  'stack-subroutine': { entry: 0x0000, segments: [[0x0000, 25, '788cb180bb8af8a749facd22d3b20eedebeecff7fae73c0755c30fe7ea2fd0fb']] },
  'seven-segment-counter': { entry: 0x0000, segments: [[0x0000, 46, '33b090126f163eb45065470d068d102616d2fbb11866c655f4fd8f0c583e5755']] },
  'shadow-registers': { entry: 0x0000, segments: [[0x0000, 30, '3258c8e6c49acf79fb24e935813fc451276e25e94286368b04ef67fc9e28653a']] },
  'uart-echo-interrupt': { entry: 0x0000, segments: [[0x0000, 19, '0ffd75f2edfe94287dfb9ad6f82684bfa90cab46b696b745526deaacbc4b3ef1'], [0x0038, 85, 'aa21b3fe3579f24a887efdeb2018456be93aae6ffed8e11a7a609503e0435449']] },
  'star-catch': { entry: 0x0000, segments: [[0x0000, 801, '629c47915d14f17a43cdb5dc590425cac4f50741174d6d4bc45347ee2c596385']] },
  'tiny-basic': { entry: 0x0000, segments: [[0x0000, 1916, '12d5619a7b611a6865d6b26d0d3e0c9d5d82fa9d27cae16b9bbec9cbe135b905']] },
};

const assembler = createAsm80Adapter();

describe('プリセットを組み立てた結果', () => {
  it('書き留めたのは、プリセットの全部（足りない・余計なものが無い）', () => {
    expect(Object.keys(EXPECTED).sort()).toEqual(PRESET_PROGRAMS.map(({ id }) => id).sort());
    expect(PRESET_PROGRAMS).toHaveLength(11);
  });

  it.each(PRESET_PROGRAMS.map((preset) => [preset.id, preset] as const))(
    '%s: 機械語と開始の番地が変わらない',
    async (id, preset) => {
      const result = await assembler.assemble(preset.source);
      if (!result.ok) {
        throw new Error(`${id}: ${JSON.stringify(result.errors)}`);
      }
      const { entry, segments } = result.program;
      expect({
        entry,
        segments: segments.map(({ address, bytes }) => [
          address,
          bytes.length,
          createHash('sha256').update(bytes).digest('hex'),
        ]),
      }).toEqual(EXPECTED[id]);
    },
  );
});

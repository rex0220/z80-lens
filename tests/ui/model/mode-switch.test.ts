import { describe, expect, it } from 'vitest';
import type { FilesSnapshot } from '../../../src/ui/model/files-view';
import { recheckFiles, seeFiles } from '../../../src/ui/model/mode-switch';
import type { SeenFiles } from '../../../src/ui/model/mode-switch';

// モードを切り替える前の確かめで、失うものと、確かめた後の変更を決める（docs/architecture.md S4b-5 (a)「確かめた後の
// 変更」。4B2-C01・4B3-C01）。要件: Stage 4b の UI-01・UI-07（離れる前の確かめ）。

function files(changes: FilesSnapshot['changes'], revision: number | undefined): FilesSnapshot {
  return {
    origin: { kind: 'initial' },
    revision,
    changes,
    uploadRefusal: undefined,
    replaceRefusal: undefined,
  };
}

describe('seeFiles（確かめに書く失うもの）', () => {
  it.each([
    ['none', 5, undefined],
    ['changed', 6, 'files'],
    ['unknown', 7, 'files-unknown'],
    ['unknown', undefined, 'files-unknown'],
  ] as const)('変更 %s・revision %s → %s。revision は、そのまま覚える', (changes, revision, loss) => {
    expect(seeFiles(files(changes, revision))).toEqual({ loss, revision });
  });

  it('ファイルの無いモード（files が undefined）は、失うもの無し', () => {
    expect(seeFiles(undefined)).toEqual({ loss: undefined, revision: undefined });
  });
});

describe('recheckFiles（押した時に、進めてよいか）', () => {
  const seen = (loss: SeenFiles['loss'], revision: number | undefined): SeenFiles => ({ loss, revision });

  it('「分からない」の文で押したなら、今の状態によらず進める（比べられないことを見て押した）', () => {
    for (const now of [files('changed', 1), files('unknown', undefined), files('none', 9), undefined]) {
      expect(recheckFiles(seen('files-unknown', undefined), now)).toBeUndefined();
      expect(recheckFiles(seen('files-unknown', 4), now)).toBeUndefined();
    }
  });

  it.each([['files'], ['files-changed-since'], [undefined]] as const)(
    '%s の文: revision が同じなら進める（0 と、大きな数の境目も）',
    (loss) => {
      expect(recheckFiles(seen(loss, 0), files('changed', 0))).toBeUndefined();
      expect(recheckFiles(seen(loss, 2 ** 31), files('changed', 2 ** 31))).toBeUndefined();
      // 変更が無くなっていても（Export した）、revision が同じなら進める。
      expect(recheckFiles(seen(loss, 3), files('none', 3))).toBeUndefined();
    },
  );

  it.each([['files'], ['files-changed-since'], [undefined]] as const)(
    '%s の文: revision が違えば、files-changed-since と、新しい revision で確かめ直す（1 つ増えた・減った）',
    (loss) => {
      expect(recheckFiles(seen(loss, 3), files('changed', 4))).toEqual({ loss: 'files-changed-since', revision: 4 });
      expect(recheckFiles(seen(loss, 3), files('changed', 2))).toEqual({ loss: 'files-changed-since', revision: 2 });
      // 変更が無くなっていても、revision が違えば確かめ直す（比べるのは revision だけ）。
      expect(recheckFiles(seen(loss, 3), files('none', 5))).toEqual({ loss: 'files-changed-since', revision: 5 });
    },
  );

  it.each([['files'], ['files-changed-since'], [undefined]] as const)(
    '%s の文: 今は revision が読めなければ、files-unknown で確かめ直す（覚える revision は undefined）',
    (loss) => {
      expect(recheckFiles(seen(loss, 3), files('unknown', undefined))).toEqual({
        loss: 'files-unknown',
        revision: undefined,
      });
      expect(recheckFiles(seen(loss, 3), undefined)).toEqual({ loss: 'files-unknown', revision: undefined });
    },
  );
});

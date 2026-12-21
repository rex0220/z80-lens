import { describe, expect, it } from 'vitest';
import type { FilesSnapshot } from '../../../src/ui/model/files-view';
import {
  closesPending,
  isRepeatClick,
  recheckFiles,
  recheckFilesAfterRead,
  seeFiles,
} from '../../../src/ui/model/mode-switch';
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

describe('closesPending（子の画面が確かめを閉じるときに、今の確かめも閉じるか。S4b-5 (a)。4B10-M02・4B11-M01）', () => {
  // 要件: Stage 4b の UI-01・UI-07（離れる前の確かめ）。番号は ModeShell が返したもの（0 も番号）。
  const pending = (ticket: number | undefined, label = 'a') => ({ label, ticket });

  it('押した確かめが、まだ出ていれば閉じる（番号の有無によらない）', () => {
    const shown = pending(3);
    expect(closesPending(shown, shown)).toBe(true);
    const alone = pending(undefined);
    expect(closesPending(alone, alone)).toBe(true);
  });

  it.each([[0], [3]])('押した確かめを確かめ直した確かめ（別のもので、番号 %s が同じ）も閉じる（4B11-M01）', (ticket) => {
    expect(closesPending(pending(ticket, 'again'), pending(ticket))).toBe(true);
  });

  it('後の要求の確かめ（番号が違う）は閉じない（4B10-M02）。1 つ違いでも、0 と 1 でも', () => {
    expect(closesPending(pending(4), pending(3))).toBe(false);
    expect(closesPending(pending(0), pending(1))).toBe(false);
    expect(closesPending(pending(1), pending(0))).toBe(false);
  });

  it('番号の無い単独の利用（どれも undefined）では、押した確かめそのものだけを閉じる', () => {
    expect(closesPending(pending(undefined, 'other'), pending(undefined))).toBe(false);
    // 押した確かめにだけ番号が無い・今の確かめにだけ番号が無い（混ざらないが、どちらも閉じない）。
    expect(closesPending(pending(3), pending(undefined))).toBe(false);
    expect(closesPending(pending(undefined), pending(3))).toBe(false);
  });

  it('確かめが出ていなければ、閉じるものは無い（番号が undefined でも、同じ要求としない）', () => {
    expect(closesPending(undefined, pending(3))).toBe(false);
    expect(closesPending(undefined, pending(undefined))).toBe(false);
  });
});

describe('recheckFilesAfterRead（Import のファイルを読み終えた後に、進めてよいか。S4b-6 (c)。4B13-C01）', () => {
  const unknown: SeenFiles = { loss: 'files-unknown', revision: undefined };

  it('読む前に「分からない」の文で押した: 今の写しで、もう一度確かめる（変更あり・分からない）', () => {
    expect(recheckFilesAfterRead(unknown, files('unknown', undefined))).toEqual(unknown);
    expect(recheckFilesAfterRead(unknown, files('changed', 9))).toEqual({ loss: 'files', revision: 9 });
  });

  it('読む前に「分からない」の文で押した: 今、失うものが無ければ進める（ファイルの無いモードも）', () => {
    expect(recheckFilesAfterRead(unknown, files('none', 9))).toBeUndefined();
    expect(recheckFilesAfterRead(unknown, undefined)).toBeUndefined();
  });

  it.each([
    [{ loss: 'files', revision: 4 }, files('changed', 4)],
    [{ loss: 'files', revision: 4 }, files('changed', 5)],
    [{ loss: 'files', revision: 4 }, files('unknown', undefined)],
    [{ loss: undefined, revision: 4 }, files('none', 4)],
    [{ loss: undefined, revision: 4 }, files('changed', 5)],
    [{ loss: 'files-changed-since', revision: 5 }, files('changed', 5)],
  ] as const)('ほかは recheckFiles と同じ（%o・%o）', (seen, now) => {
    expect(recheckFilesAfterRead(seen, now)).toEqual(recheckFiles(seen, now));
  });

  it('読み終えた後の確かめ（「分からない」）で押したときは recheckFiles で見るので、確かめは 2 回で終わる', () => {
    const afterRead = recheckFilesAfterRead(unknown, files('unknown', undefined));
    expect(afterRead).toEqual(unknown);
    expect(recheckFiles(afterRead!, files('unknown', undefined))).toBeUndefined();
  });
});

describe('isRepeatClick（続けて押したクリック。S4b-6 (c)。4B13-M01）', () => {
  it.each([
    [0, false],
    [1, false],
    [2, true],
    [3, true],
  ] as const)('detail %d → %s（0 はキーボード）', (detail, repeat) => {
    expect(isRepeatClick(detail)).toBe(repeat);
  });
});

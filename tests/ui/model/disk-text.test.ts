import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../../src/ui/i18n';
import { describeDiskMessage, isDiskError } from '../../../src/ui/model/disk-text';
import type { DiskMessage } from '../../../src/ui/model/disk-text';

// ディスクのパネルの、操作の結果の文（docs/architecture.md S3b-8 (b)）。

const ja = MESSAGES.ja.disk.messages;
const en = MESSAGES.en.disk.messages;

const CASES: readonly (readonly [DiskMessage, string, string, boolean])[] = [
  [{ kind: 'opened', name: 'work.img' }, '「work.img」を入れました。', 'Inserted "work.img".', false],
  [
    { kind: 'saved', name: 'z80-lens-a.img' },
    '「z80-lens-a.img」のダウンロードを始めました。',
    'Started downloading "z80-lens-a.img".',
    false,
  ],
  [{ kind: 'added', name: 'HELLO.COM', replaced: false }, 'HELLO.COM を入れました。', 'Added HELLO.COM.', false],
  [{ kind: 'added', name: 'HELLO.COM', replaced: true }, 'HELLO.COM を置き換えました。', 'Replaced HELLO.COM.', false],
  [{ kind: 'reset', to: 'initial' }, '初期ディスクに戻しました。', 'Restored the initial disk.', false],
  [{ kind: 'reset', to: 'blank' }, '空のディスクにしました。', 'Made the disk blank.', false],
  [
    { kind: 'error', error: 'size', name: 'big.img', expected: 256_256, actual: 1_474_560 },
    '「big.img」は、ディスクのイメージとして開けません（1,474,560 バイト。開けるのは 256,256 バイトのイメージだけです）。ディスクはそのままです。',
    '"big.img" cannot be opened as a disk image (1,474,560 bytes; only 256,256-byte images can be opened). The disk is unchanged.',
    true,
  ],
  [
    { kind: 'error', error: 'bad-name', name: 'long-name.html' },
    '「long-name.html」は入れられません。名前は 8 文字まで、拡張子は 3 文字までの半角の英数字と記号で、空白と < > . , ; : = ? * [ ] は使えません。ディスクはそのままです。',
    '"long-name.html" cannot be added. Use up to 8 characters for the name and 3 for the extension, in ASCII letters, digits and symbols, without spaces or < > . , ; : = ? * [ ]. The disk is unchanged.',
    true,
  ],
  [
    { kind: 'error', error: 'disk-full', name: 'big.bin' },
    '「big.bin」は入りません（ディスクの空きが足りません）。ディスクはそのままです。',
    '"big.bin" does not fit (not enough free space on the disk). The disk is unchanged.',
    true,
  ],
  [
    { kind: 'error', error: 'directory-full', name: 'a.txt' },
    '「a.txt」は入りません（ディレクトリがいっぱいです）。ディスクはそのままです。',
    '"a.txt" does not fit (the directory is full). The disk is unchanged.',
    true,
  ],
  [
    { kind: 'error', error: 'read-failed', name: 'a.txt' },
    '「a.txt」を読めませんでした。ディスクはそのままです。',
    'Could not read "a.txt". The disk is unchanged.',
    true,
  ],
  [
    { kind: 'error', error: 'save-failed' },
    'ダウンロードを始められませんでした。ディスクと、保存していない変更は、そのままです。',
    'Could not start the download. The disk and its unsaved changes are unchanged.',
    true,
  ],
  [
    { kind: 'error', error: 'in-past' },
    '履歴の過去の位置では、ディスクの操作はできません。最新の位置へ戻ってから操作してください。',
    'Disk operations are not available at a past history position. Go back to the latest position first.',
    true,
  ],
];

describe('操作の結果の文', () => {
  it.each(CASES)('%j', (message, japanese, english, error) => {
    expect(describeDiskMessage(message, ja)).toBe(japanese);
    expect(describeDiskMessage(message, en)).toBe(english);
    expect(isDiskError(message)).toBe(error);
  });
});

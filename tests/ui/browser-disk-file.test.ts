import { describe, expect, it } from 'vitest';
import { DOWNLOAD_URL_LIFETIME_MS, downloadBytes, readBytes } from '../../src/ui/browser-disk-file';
import type { DownloadBrowser } from '../../src/ui/browser-disk-file';

// ディスクのパネルのファイルと、ブラウザの間（docs/architecture.md S3b-8 (b)）。偽のブラウザで確かめる。

describe('readBytes', () => {
  it('ファイルの中身を、バイト列として返す', async () => {
    const file = { name: 'a.bin', size: 3, arrayBuffer: () => Promise.resolve(Uint8Array.of(0x01, 0xE5, 0xFF).buffer) };
    const bytes = await readBytes(file);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(Array.from(bytes)).toEqual([0x01, 0xE5, 0xFF]);
  });

  it('空のファイルは、空のバイト列', async () => {
    expect(Array.from(await readBytes({ name: 'a.bin', size: 0, arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) }))).toEqual([]);
  });

  it('読めなければ、拒否される', async () => {
    const failure = new Error('unreadable');
    await expect(readBytes({ name: 'a.bin', size: 1, arrayBuffer: () => Promise.reject(failure) })).rejects.toBe(failure);
  });
});

/** 偽のリンク。何をされたかを、順に記録する。 */
interface FakeLink {
  href: string;
  download: string;
  hidden: boolean;
  click(): void;
  remove(): void;
}

/** `failAt` を渡すと、その手順で例外を投げる（ブラウザが、ダウンロードを始めさせないとき）。 */
function fakeBrowser(failAt?: 'create' | 'append' | 'click', failure: unknown = new Error('blocked')) {
  const log: string[] = [];
  const blobs: Blob[] = [];
  const links: FakeLink[] = [];
  const timers: { handler: () => void; timeout: number }[] = [];
  const revoked: string[] = [];
  const browser: DownloadBrowser = {
    document: {
      createElement: (tag) => {
        log.push(`create ${tag}`);
        if (failAt === 'create') {
          throw failure;
        }
        const link: FakeLink = {
          href: '',
          download: '',
          hidden: false,
          click: () => {
            log.push(`click ${link.download} ${link.href} hidden=${String(link.hidden)}`);
            if (failAt === 'click') {
              throw failure;
            }
          },
          remove: () => log.push('remove'),
        };
        links.push(link);
        return link as unknown as HTMLAnchorElement;
      },
      body: {
        append: (node) => {
          expect(node).toBe(links.at(-1));
          log.push('append');
          if (failAt === 'append') {
            throw failure;
          }
        },
      },
    },
    URL: {
      createObjectURL: (blob) => {
        blobs.push(blob);
        return `blob:fake/${blobs.length}`;
      },
      revokeObjectURL: (url) => {
        revoked.push(url);
      },
    },
    setTimeout: (handler, timeout) => {
      timers.push({ handler, timeout });
      return timers.length;
    },
  };
  return { browser, log, blobs, links, timers, revoked };
}

describe('downloadBytes', () => {
  it('見えないリンクを作って、ページに足してから押し、すぐに外す', () => {
    const { browser, log } = fakeBrowser();
    downloadBytes('z80-lens-a.img', Uint8Array.of(1, 2, 3), browser);
    expect(log).toEqual(['create a', 'append', 'click z80-lens-a.img blob:fake/1 hidden=true', 'remove']);
  });

  it('保存する中身は、渡したバイト列（種類は、決まっていないバイト列）', async () => {
    const { browser, blobs } = fakeBrowser();
    downloadBytes('a.img', Uint8Array.of(0x00, 0xE5, 0xFF, 0x1A), browser);
    expect(blobs).toHaveLength(1);
    expect(blobs[0]?.type).toBe('application/octet-stream');
    expect(Array.from(new Uint8Array((await blobs[0]?.arrayBuffer()) ?? new ArrayBuffer(0)))).toEqual([0x00, 0xE5, 0xFF, 0x1A]);
  });

  it('バイト列の一部（subarray）を渡しても、その部分だけを保存する', async () => {
    const { browser, blobs } = fakeBrowser();
    downloadBytes('a.img', Uint8Array.of(9, 1, 2, 3, 9).subarray(1, 4), browser);
    expect(Array.from(new Uint8Array((await blobs[0]?.arrayBuffer()) ?? new ArrayBuffer(0)))).toEqual([1, 2, 3]);
  });

  it('作った URL は、しばらくしてから捨てる（すぐには捨てない）', () => {
    const { browser, revoked, timers } = fakeBrowser();
    downloadBytes('a.img', Uint8Array.of(1), browser);
    expect(revoked).toEqual([]);
    expect(timers.map(({ timeout }) => timeout)).toEqual([DOWNLOAD_URL_LIFETIME_MS]);
    expect(DOWNLOAD_URL_LIFETIME_MS).toBe(10_000);
    timers[0]?.handler();
    expect(revoked).toEqual(['blob:fake/1']);
  });

  it('続けて保存しても、それぞれの URL を捨てる', () => {
    const { browser, links, revoked, timers } = fakeBrowser();
    downloadBytes('a.img', Uint8Array.of(1), browser);
    downloadBytes('b.img', Uint8Array.of(2), browser);
    expect(links.map(({ download, href }) => [download, href])).toEqual([
      ['a.img', 'blob:fake/1'],
      ['b.img', 'blob:fake/2'],
    ]);
    timers[1]?.handler();
    timers[0]?.handler();
    expect(revoked).toEqual(['blob:fake/2', 'blob:fake/1']);
  });

  it.each([
    ['click', ['create a', 'append', 'click a.img blob:fake/1 hidden=true', 'remove']],
    ['append', ['create a', 'append', 'remove']],
    // リンクを作れなかったときは、外すリンクが無い。URL は捨てる。
    ['create', ['create a']],
  ] as const)('ブラウザに渡せなければ（%s で例外）、その例外を投げる。リンクは外し、URL も捨てる', (failAt, steps) => {
    const failure = new Error('blocked');
    const { browser, log, revoked, timers } = fakeBrowser(failAt, failure);
    expect(() => downloadBytes('a.img', Uint8Array.of(1), browser)).toThrow(failure);
    expect(log).toEqual(steps);
    expect(timers.map(({ timeout }) => timeout)).toEqual([DOWNLOAD_URL_LIFETIME_MS]);
    expect(revoked).toEqual([]);
    timers[0]?.handler();
    expect(revoked).toEqual(['blob:fake/1']);
  });

  it('リンクを外せなくても、URL は捨てる', () => {
    const failure = new Error('cannot remove');
    const { browser, links, revoked, timers } = fakeBrowser();
    const broken: typeof browser = {
      ...browser,
      document: {
        ...browser.document,
        createElement: (tag) => {
          const link = browser.document.createElement(tag);
          link.remove = () => {
            throw failure;
          };
          return link;
        },
      },
    };
    expect(() => downloadBytes('a.img', Uint8Array.of(1), broken)).toThrow(failure);
    expect(links).toHaveLength(1);
    expect(timers.map(({ timeout }) => timeout)).toEqual([DOWNLOAD_URL_LIFETIME_MS]);
    timers[0]?.handler();
    expect(revoked).toEqual(['blob:fake/1']);
  });

  it('URL を作れなければ、その例外を投げて、リンクを作らない', () => {
    const failure = new Error('no blob');
    const { browser, log, timers } = fakeBrowser();
    const broken = {
      ...browser,
      URL: {
        ...browser.URL,
        createObjectURL: () => {
          throw failure;
        },
      },
    };
    expect(() => downloadBytes('a.img', Uint8Array.of(1), broken)).toThrow(failure);
    expect(log).toEqual([]);
    expect(timers).toEqual([]);
  });
});

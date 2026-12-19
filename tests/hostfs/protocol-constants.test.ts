import { describe, expect, it } from 'vitest';
import { HOST_FS_ERROR, HOST_FS_NODE_KIND, HOST_FS_OPEN_MODE, HOST_FS_PROTOCOL_LIMITS } from '../../src/core';
import {
  HOST_FS_MAX_DEPTH,
  HOST_FS_MAX_ENTRIES,
  HOST_FS_MAX_FILE_BYTES,
  HOST_FS_MAX_IMAGE_BYTES,
  HOST_FS_MAX_NAME_BYTES,
  HOST_FS_MAX_PATH_BYTES,
  HOST_FS_MAX_TOTAL_BYTES,
  LREXOS_RESERVED_DIRECTORIES,
} from '../../src/hostfs';
import { ERROR, NODE_KIND, OPEN_MODE, OPEN_MODE_MASK, PROTOCOL_LIMITS } from '../../src/hostfs/limits';

// HostFS のプロトコルの定数（docs/architecture.md S4a-7 (c)）。値の正本は、LrexOS のリポジトリの
// docs/hostfs-protocol.md（版 0.12）の 4.4・4.8・5 章・7 章。ここに、その表の値を書いて比べる。

describe('HostFS のプロトコルの定数（core）', () => {
  it('エラーのコードは、正本 5 章の表と同じ', () => {
    expect(HOST_FS_ERROR).toEqual({
      ENOENT: 2,
      EBADF: 9,
      EBUSY: 16,
      EEXIST: 17,
      ENOTDIR: 20,
      EISDIR: 21,
      EINVAL: 22,
      EMFILE: 24,
      ENOSPC: 28,
      ENAMETOOLONG: 36,
      ENOSYS: 38,
      PROTOCOL: 0x80,
      BAD_COMMAND: 0x81,
      INTERNAL: 0x82,
    });
  });

  it('OPEN のモードのビットは、正本 4.4 の表と同じ', () => {
    expect(HOST_FS_OPEN_MODE).toEqual({ READ: 0x01, WRITE: 0x02, CREATE: 0x04, TRUNCATE: 0x08, APPEND: 0x10 });
  });

  it('種類の値は、正本 4.8 の表と同じ', () => {
    expect(HOST_FS_NODE_KIND).toEqual({ FILE: 1, DIRECTORY: 2 });
  });

  it('ハンドルの数と、1 回のデータの上限は、正本 7 章の表と同じ', () => {
    expect(HOST_FS_PROTOCOL_LIMITS).toEqual({ HANDLES: 16, TRANSFER_BYTES: 256 });
  });

  it('src/hostfs の表は、core の表と同じ値（型でも確かめているが、実行でも確かめる）', () => {
    expect(ERROR).toEqual(HOST_FS_ERROR);
    expect(OPEN_MODE).toEqual(HOST_FS_OPEN_MODE);
    expect(NODE_KIND).toEqual(HOST_FS_NODE_KIND);
    expect(PROTOCOL_LIMITS).toEqual(HOST_FS_PROTOCOL_LIMITS);
  });

  it('サービスの上限は、正本 7 章の表と同じ（数をそのまま書いて比べる）', () => {
    expect({
      total: HOST_FS_MAX_TOTAL_BYTES,
      file: HOST_FS_MAX_FILE_BYTES,
      entries: HOST_FS_MAX_ENTRIES,
      depth: HOST_FS_MAX_DEPTH,
      name: HOST_FS_MAX_NAME_BYTES,
      path: HOST_FS_MAX_PATH_BYTES,
      image: HOST_FS_MAX_IMAGE_BYTES,
    }).toEqual({
      total: 4_194_304,
      file: 1_048_576,
      entries: 1024,
      depth: 16,
      name: 63,
      path: 127,
      image: 8_388_608,
    });
  });

  it('LrexOS の予約のディレクトリは、/dev だけ（正本 3.5、HP-14）', () => {
    expect(LREXOS_RESERVED_DIRECTORIES).toEqual(['/dev']);
    expect(Object.isFrozen(LREXOS_RESERVED_DIRECTORIES)).toBe(true);
  });

  it('モードの、意味のあるビットの全部は、5 つのビットの和', () => {
    expect(OPEN_MODE_MASK).toBe(Object.values(HOST_FS_OPEN_MODE).reduce((sum, bit) => sum | bit, 0));
  });
});

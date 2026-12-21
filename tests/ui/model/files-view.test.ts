import { describe, expect, it } from 'vitest';
import { HOST_FS_MAX_FILE_BYTES, HOST_FS_MAX_IMAGE_BYTES } from '../../../src/hostfs';
import {
  DEFAULT_FS_IMAGE_NAME,
  FS_IMAGE_ACCEPT,
  IMPORT_IMAGE_LIMIT_BYTES,
  ROOT_PATH,
  UPLOAD_FILE_LIMIT_BYTES,
  exceedsLimit,
  formatLimit,
  fsImageFileName,
  joinPath,
  lastPathName,
  parentPath,
  resolveDirectoryInput,
} from '../../../src/ui/model/files-view';

// ファイルのパネルの、表示のための組み立て（docs/architecture.md S4b-6 (e)・S4b-12 の「ステップ 5 で選んだ点」）。
// 要件: Stage 4b の UI-03（読む前の大きさ）・UI-04（ダウンロードの名前）・UI-05（Import の大きさ）・UI-06（Export の名前）。

describe('読む前の大きさの上限', () => {
  it('src/hostfs/ の上限と同じ値（画面は、始めに読むファイルに入るので、値を写して持つ）', () => {
    expect(UPLOAD_FILE_LIMIT_BYTES).toBe(HOST_FS_MAX_FILE_BYTES);
    expect(IMPORT_IMAGE_LIMIT_BYTES).toBe(HOST_FS_MAX_IMAGE_BYTES);
  });

  it('上限ちょうどは超えない。1 バイト多いと超える', () => {
    expect(exceedsLimit({ size: UPLOAD_FILE_LIMIT_BYTES }, UPLOAD_FILE_LIMIT_BYTES)).toBe(false);
    expect(exceedsLimit({ size: UPLOAD_FILE_LIMIT_BYTES + 1 }, UPLOAD_FILE_LIMIT_BYTES)).toBe(true);
    expect(exceedsLimit({ size: 0 }, UPLOAD_FILE_LIMIT_BYTES)).toBe(false);
    expect(exceedsLimit({ size: IMPORT_IMAGE_LIMIT_BYTES + 1 }, IMPORT_IMAGE_LIMIT_BYTES)).toBe(true);
  });

  it('上限の文は MiB', () => {
    expect(formatLimit(UPLOAD_FILE_LIMIT_BYTES)).toBe('1 MiB');
    expect(formatLimit(IMPORT_IMAGE_LIMIT_BYTES)).toBe('8 MiB');
  });

  it('Import で選べるのは .json', () => {
    expect(FS_IMAGE_ACCEPT).toBe('.json,application/json');
  });
});

describe('パスの組み立て', () => {
  it('joinPath: ルートの下は `/` を重ねない', () => {
    expect(joinPath(ROOT_PATH, 'a.txt')).toBe('/a.txt');
    expect(joinPath('/home', 'a.txt')).toBe('/home/a.txt');
    expect(joinPath('/home/user', 'b')).toBe('/home/user/b');
  });

  it('parentPath: 1 つ上。ルートと、ルートの下は `/`', () => {
    expect(parentPath('/home/user')).toBe('/home');
    expect(parentPath('/home')).toBe('/');
    expect(parentPath('/')).toBe('/');
  });

  it('resolveDirectoryInput: 絶対のパスはそのまま。相対のパスは今のディレクトリにつなぐ', () => {
    expect(resolveDirectoryInput('/home', '/etc')).toBe('/etc');
    expect(resolveDirectoryInput('/home', 'user')).toBe('/home/user');
    expect(resolveDirectoryInput('/', 'home')).toBe('/home');
  });

  it('resolveDirectoryInput: 終わりの `/` を除く（いくつでも）。ルートは除かない。空なら `/`', () => {
    expect(resolveDirectoryInput('/home', '/etc/')).toBe('/etc');
    expect(resolveDirectoryInput('/home', '/etc///')).toBe('/etc');
    expect(resolveDirectoryInput('/home', 'user/')).toBe('/home/user');
    expect(resolveDirectoryInput('/home', '/')).toBe('/');
    expect(resolveDirectoryInput('/home', '///')).toBe('/');
    expect(resolveDirectoryInput('/home', '')).toBe('/');
  });

  it('resolveDirectoryInput: ほかの形は、そのまま（パスの決まりは、サービスが確かめる）', () => {
    expect(resolveDirectoryInput('/home', '..')).toBe('/home/..');
    expect(resolveDirectoryInput('/home', '/a//b')).toBe('/a//b');
    expect(resolveDirectoryInput('/home', ' x ')).toBe('/home/ x ');
  });

  it('lastPathName と fsImageFileName（ステップ 3 から）', () => {
    expect(lastPathName('/home/a.txt')).toBe('a.txt');
    expect(fsImageFileName({ kind: 'initial' })).toBe(DEFAULT_FS_IMAGE_NAME);
    expect(fsImageFileName({ kind: 'imported', name: 'b.JSON' })).toBe('b.JSON');
    expect(fsImageFileName({ kind: 'imported', name: 'b' })).toBe('b.json');
  });
});

// CP/M のディスクの形と、中のファイルの読み書き（純粋 TypeScript。何も import しない。Stage 3b）。
//
// UI（ディスクのパネル、初期ディスクの組み立て）とテストが使う。core と MCP は使わない
// （docs/architecture.md S3b-5）。仮想ディスクのデバイス（src/core/devices/disk-controller.ts）は、
// ファイルの形を知らない。イメージの大きさが、デバイスのディスクの大きさと同じことは、テストが見る。

export {
  DISK_BLOCKS_PER_EXTENT,
  DISK_BLOCK_COUNT,
  DISK_BLOCK_SIZE,
  DISK_DIRECTORY_BLOCKS,
  DISK_DIRECTORY_ENTRIES,
  DISK_DIRECTORY_ENTRY_SIZE,
  DISK_EMPTY_BYTE,
  DISK_FILE_CAPACITY,
  DISK_IMAGE_SIZE,
  DISK_PADDING_BYTE,
  DISK_RECORDS_PER_BLOCK,
  DISK_RECORDS_PER_EXTENT,
  DISK_RECORD_SIZE,
  DISK_RESERVED_TRACKS,
  DISK_SECTORS_PER_TRACK,
  DISK_SKEW,
  DISK_SKEW_TABLE,
  DISK_TRACKS,
  blockRecordOffset,
  recordOffset,
} from './format';
export { FILE_EXTENSION_LENGTH, FILE_NAME_LENGTH, toCpmFileName } from './file-name';
export {
  buildDisk,
  checkDiskImage,
  createBlankDisk,
  deleteFile,
  diskUsage,
  listFiles,
  readFile,
  readListedFile,
  writeFile,
} from './file-system';
export type { DiskFile, DiskImageProblem, DiskUsage, WriteFileError, WriteFileResult } from './file-system';

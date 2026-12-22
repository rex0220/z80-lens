// CP/M モードの初期ディスク（A:）に入っているファイルの名前。名前の順（`listFiles` と、画面の一覧の並び）。
//
// 部品（src/roms/cpm/）から作らずに、ここに書く（部品が変わったら、テストが気づくように。ディレクトリの順は
// tests/ui/model/cpm-kit.test.ts の DIR が見る）。
export const INITIAL_DISK_NAMES: readonly string[] = [
  'COPY.COM',
  'DIP.ASM',
  'DIP.COM',
  'HELLO.COM',
  'LED.ASM',
  'LED.COM',
  'README.TXT',
  'SEG7.ASM',
  'SEG7.COM',
];

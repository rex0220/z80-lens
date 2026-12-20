// 仮想ワンボードマイコンの固定ポートマップ（docs/requirements.md の 4 節）。

/** UART データ（R / W）。 */
export const PORT_UART_DATA = 0x00;

/** UART ステータス（R）/ 制御（W）。 */
export const PORT_UART_STATUS = 0x01;

/** 8bit LED アレイ（W）。 */
export const PORT_LED = 0x10;

/** 8bit DIP スイッチ（R）。 */
export const PORT_DIP_SWITCH = 0x11;

/** 7 セグメント LED の左端の桁（W）。ここから `SEVEN_SEGMENT_DIGIT_COUNT` ポートが続く。 */
export const PORT_SEVEN_SEGMENT_BASE = 0x12;

/** 7 セグメント LED の桁数。ポートは 0x12（左端）〜 0x15（右端）。 */
export const SEVEN_SEGMENT_DIGIT_COUNT = 4;

/** 8bit のキー入力（R。押されている間、そのキーのビットが 1。Stage 3a）。 */
export const PORT_KEY_INPUT = 0x20;

/** 仮想ディスクの先頭のポート（CP/M モードのボードだけにつなぐ。Stage 3b）。ここから 5 つが続く。 */
export const PORT_DISK_BASE = 0x30;

/** 仮想ディスク: ドライブ（R / W。0 = A:、1 = B:）。 */
export const PORT_DISK_DRIVE = 0x30;

/** 仮想ディスク: トラック（R / W。0〜76）。 */
export const PORT_DISK_TRACK = 0x31;

/** 仮想ディスク: セクタ（R / W。1〜26）。 */
export const PORT_DISK_SECTOR = 0x32;

/** 仮想ディスク: コマンド（W）/ ステータス（R）。 */
export const PORT_DISK_COMMAND = 0x33;

/** 仮想ディスク: データ（R / W。128 バイトのバッファを 1 バイトずつ）。 */
export const PORT_DISK_DATA = 0x34;

/** HostFS の先頭のポート（lrexos モードのボードだけにつなぐ。Stage 4a）。ここから 16 個が続く。 */
export const PORT_HOST_FS_BASE = 0x40;

/** HostFS: ステータス（R）/ コマンド（W）。 */
export const PORT_HOST_FS_COMMAND = 0x40;

/** HostFS: 直前のコマンドのエラーのコード（R）。 */
export const PORT_HOST_FS_ERROR = 0x41;

/** HostFS: データ（R / W。256 バイトまでのバッファを、1 バイトずつ）。 */
export const PORT_HOST_FS_DATA = 0x42;

/** HostFS: ハンドル（R / W）。 */
export const PORT_HOST_FS_HANDLE = 0x43;

/** HostFS: 長さの下位（R / W）。上位は、次のポート。 */
export const PORT_HOST_FS_LENGTH = 0x44;

/** HostFS: 引数のビット 0〜7（R / W）。ビット 8〜31 は、続く 3 つのポート。 */
export const PORT_HOST_FS_ARGUMENT = 0x46;

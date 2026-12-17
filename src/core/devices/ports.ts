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

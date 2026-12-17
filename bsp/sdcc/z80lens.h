/* SPDX-License-Identifier: MIT */
/*
 * Z80 Lens の仮想ボードの定義（SDCC 4.2 以降、-mz80）。
 *
 * メモリ: ROM 0x0000-0x3FFF（コード・定数・初期値）、RAM 0x4000-0xFFFF（大域変数・スタック）。
 * RAM のうち 0xF000-0xF3FF は、128 x 64 ドットの画面（VRAM）としても使う。
 * ポートの名前と値は、Z80 Lens の要件（docs/requirements.md のポートの表）のとおり。
 */
#ifndef Z80LENS_H
#define Z80LENS_H

/* ---- I/O ポート ---- */

/** UART のデータ（書く: 1 文字を送る。読む: 受信 FIFO から 1 文字取り出す。空なら 0x00）。 */
__sfr __at 0x00 UART_DATA;
/** UART のステータス（読む）と制御（書く）。 */
__sfr __at 0x01 UART_STATUS;
/** 8 個の LED（bit0 が LED 0）。 */
__sfr __at 0x10 LED_PORT;
/** 8 個の DIP スイッチ（bit0 がスイッチ 0）。 */
__sfr __at 0x11 DIP_PORT;
/** 7 セグメント LED の桁（SEG0 が左端、SEG3 が右端）。bit0=a ... bit6=g、bit7=DP（1 で点灯）。 */
__sfr __at 0x12 SEG0_PORT;
__sfr __at 0x13 SEG1_PORT;
__sfr __at 0x14 SEG2_PORT;
__sfr __at 0x15 SEG3_PORT;
/** 8 個のキー（読むだけ。押している間、そのキーのビットが 1）。 */
__sfr __at 0x20 KEY_PORT;

/* UART のステータス（UART_STATUS を読んだ値）のビット */
#define UART_RX_READY 0x01 /* 受信データあり */
#define UART_TX_READY 0x02 /* 送信できる（Z80 Lens では、いつも 1） */
#define UART_BREAK 0x04    /* Break（ターミナルの Ctrl+C）を受けた */

/* UART の制御（UART_STATUS に書く値）のビット */
#define UART_CLEAR_RX 0x01    /* 受信 FIFO を空にする */
#define UART_CLEAR_BREAK 0x02 /* Break のビットを消す */
#define UART_RX_INTERRUPT 0x04 /* 受信で割り込む（この BSP は割り込みの入口を持たない） */

/* キー（KEY_PORT を読んだ値）のビット */
#define KEY_UP 0x01
#define KEY_DOWN 0x02
#define KEY_LEFT 0x04
#define KEY_RIGHT 0x08
#define KEY_A 0x10
#define KEY_B 0x20
#define KEY_C 0x40
#define KEY_D 0x80

/* ---- UART（z80lens.c） ---- */

/** 1 文字を送る（unsigned char に直し、'\n' は CR LF にして送る。ほかのバイトはそのまま）。直した値を返す。 */
int putchar(int c);
/** 1 文字を受けるまで待ち、その文字を返す。 */
int getchar(void);
/** 文字列を送る（終わりの 0 は送らない。改行は足さない）。 */
void uart_print(const char *text);

/* ---- LED・DIP スイッチ ---- */

/** LED に書く。 */
#define led_write(value) (LED_PORT = (unsigned char)(value))
/** DIP スイッチを読む。 */
#define dip_read() (DIP_PORT)

/* ---- 7 セグメント LED（z80lens.c） ---- */

/** 16 進の数字 0-F の形（bit0=a ... bit6=g）。 */
extern const unsigned char SEG_HEX[16];
/** 桁（0 が左端、3 が右端）に、セグメントのビットを書く。 */
void seg_write(unsigned char digit, unsigned char segments);
/** 4 桁に、16 ビットの値を 16 進で出す。 */
void seg_hex16(unsigned int value);

/* ---- キー ---- */

/** キーを読む（押しているキーのビットが 1）。 */
#define key_read() (KEY_PORT)

/* ---- 画面（VRAM。z80lens_vram.c。使うプログラムだけにリンクする） ---- */

/* 画面は、ふつうの RAM。1 行が 16 バイトで、1 バイトが横 8 点（bit7 が左）。1 のビットが、点いている点。 */
#define VRAM_START 0xF000
#define VRAM_WIDTH 128
#define VRAM_HEIGHT 64
#define VRAM_BYTES_PER_ROW 16
#define VRAM_SIZE 1024
/** 画面の先頭（点 (x, y) は VRAM[y * VRAM_BYTES_PER_ROW + (x >> 3)] の、0x80 >> (x & 7) のビット）。 */
#define VRAM ((unsigned char *)VRAM_START)

/** 画面を消す（1,024 バイトを 0 にする）。 */
void vram_clear(void);
/** 点 (x, y) を点ける（on が 0 でない）か、消す（on が 0）。画面の外は、何もしない。 */
void vram_plot(unsigned char x, unsigned char y, unsigned char on);

#endif

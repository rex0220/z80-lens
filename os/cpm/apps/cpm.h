/* SPDX-License-Identifier: MIT */
/*
 * .COM のプログラム（C。SDCC）から使う、CP/M の決まり: BDOS の呼び出しと、ページ 0 の場所。
 *
 * SDCC のライブラリは使わない（--nostdlib）。16 ビットの掛け算・割り算と、初めの値を持つ書き換える変数は、
 * 書かない（com_crt0.s を見る）。
 */
#ifndef CPM_H
#define CPM_H

typedef unsigned char u8;
typedef unsigned int u16;

/* BDOS を呼ぶ（com_crt0.s）。戻りは A レジスタの値。 */
u8 bdos(u8 function, u16 argument);

/* ---- BDOS の機能の番号（Z80 Lens DOS が持つもの） ---- */
#define SYSTEM_RESET 0
#define CONSOLE_INPUT 1
#define CONSOLE_OUTPUT 2
#define DIRECT_CONSOLE_IO 6
#define PRINT_STRING 9 /* `$` の前まで出す */
#define READ_CONSOLE_BUFFER 10
#define CONSOLE_STATUS 11
#define RETURN_VERSION 12
#define RESET_DISK_SYSTEM 13
#define SELECT_DISK 14
#define OPEN_FILE 15
#define CLOSE_FILE 16
#define SEARCH_FIRST 17
#define SEARCH_NEXT 18
#define DELETE_FILE 19
#define READ_SEQUENTIAL 20
#define WRITE_SEQUENTIAL 21
#define MAKE_FILE 22
#define RENAME_FILE 23
#define RETURN_CURRENT_DISK 25
#define SET_DMA_ADDRESS 26

/* ファイルの機能が「無い・できない」を返すときの値。 */
#define BDOS_FAILED 0xFF

/* ---- ページ 0 ---- */
#define FCB1 ((u8 *)0x005C)         /* 1 つ目の引数（FCB の形: ドライブ、名前 8、拡張子 3） */
#define FCB2 ((u8 *)0x006C)         /* 2 つ目の引数（16 バイト。1 つ目の FCB を使うと壊れるので、先に写す） */
#define COMMAND_TAIL ((u8 *)0x0080) /* 引数の文字（[0] が長さ、[1] から文字） */
#define DEFAULT_DMA ((u8 *)0x0080)  /* 読み書きの場所の既定（128 バイト） */

/* ---- FCB（36 バイト） ---- */
#define FCB_SIZE 36
#define FCB_DRIVE 0 /* 0 = 今のドライブ、1 = A:、2 = B: */
#define FCB_NAME 1  /* 名前 8 + 拡張子 3（空白で埋める） */
#define FCB_NAME_LENGTH 11
#define RECORD_SIZE 128

#endif

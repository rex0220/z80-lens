/* SPDX-License-Identifier: MIT */
/*
 * Z80 Lens DOS: OS の中で共通に使う型・定数・関数。
 *
 * SDCC のライブラリは使わない（--nostdlib）。16 ビットの掛け算・割り算（ライブラリの関数を呼ぶ）と、
 * 初めの値を持つ書き換える変数（起動のときに写す処理が要る）は、書かない。
 */
#ifndef OS_H
#define OS_H

typedef unsigned char u8;
typedef unsigned int u16;

/* ---- ページ 0 ---- */
#define PAGE0_DRIVE (*(u8 *)0x0004) /* 今のドライブ（下位 4 ビット） */
#define DEFAULT_FCB ((u8 *)0x005C)
#define DEFAULT_FCB2 ((u8 *)0x006C)
#define DEFAULT_DMA ((u8 *)0x0080)
#define TPA_START ((u8 *)0x0100)

/* ---- 文字 ---- */
#define CTRL_C 0x03
#define BS 0x08
#define TAB 0x09
#define LF 0x0A
#define CR 0x0D
#define EOF_MARK 0x1A
#define DEL 0x7F

/* ---- ディスクの形（8 インチ・片面・単密度。src/disk/format.ts と同じ値） ---- */
#define DRIVE_COUNT 2
#define RECORD_SIZE 128
#define SECTORS_PER_TRACK 26
#define RESERVED_TRACKS 2
#define BLOCK_COUNT 243
#define DIRECTORY_BLOCKS 2
#define DIRECTORY_ENTRIES 64
#define ENTRY_SIZE 32
#define RECORDS_PER_EXTENT 128
#define ALLOCATION_BYTES 31 /* 243 ブロックのビット（8 個ずつ） */
#define EMPTY 0xE5

/* ---- FCB（とディレクトリの件）の中の位置 ---- */
#define FCB_DRIVE 0 /* 0 = 今のドライブ、1 = A:、2 = B:（件では、ユーザー番号） */
#define FCB_NAME 1 /* 名前 8 + 拡張子 3 */
#define FCB_EXTENT 12
#define FCB_STAMP 13 /* BDOS が使う: 開いた・作ったときの、ディスクの世代（0 = 付けていない。件には書かない） */
#define FCB_STATE 14 /* BDOS が使う: FCB_UNWRITTEN = 開いてから、まだ書いていない（件には書かない） */
#define FCB_RECORDS 15 /* この件のレコードの数 */
#define FCB_BLOCKS 16 /* ブロックの番号 16 個 */
#define FCB_CURRENT 32 /* 次に読み書きするレコード（件の中の 0〜127） */
#define NAME_LENGTH 11
#define FCB_UNWRITTEN 0x80

/* ---- head.s ---- */
extern const u8 os_base[]; /* OS の先頭（TPA の上の端） */
extern const u8 skew_table[SECTORS_PER_TRACK];
u8 con_status(void);
u8 con_in(void);
void con_out(u8 character);
void disk_select(u8 drive);
void disk_set_track(u8 track);
void disk_set_sector(u8 sector);
u8 disk_read(u8 *address);
u8 disk_write(u8 *address);
u8 disk_changed(void);
void disk_acknowledge(void);
void warm_boot(void);
void run_program(void);

/* ---- bdos.c ---- */
extern u8 current_drive;
extern u8 *dma;
u16 bdos(u8 function, u16 argument);
void print(const char *text);
void new_line(void);
void read_line(u8 *buffer);
void select_error(void);
void os_cold(void);
void os_warm(void);

/* ---- bdos_file.c ---- */
extern u8 dir_buffer[RECORD_SIZE];
extern u8 allocation[DRIVE_COUNT * ALLOCATION_BYTES];
extern u8 generation[DRIVE_COUNT];
void disk_reset(void);
u8 file_open(u8 *fcb);
u8 file_close(u8 *fcb);
u8 file_search_first(u8 *fcb);
u8 file_search_next(void);
u8 file_delete(u8 *fcb);
u8 file_read(u8 *fcb);
u8 file_write(u8 *fcb);
u8 file_make(u8 *fcb);
u8 file_rename(u8 *fcb);

/* ---- ccp.c ---- */
void ccp(void);

#endif

/* SPDX-License-Identifier: MIT */
/*
 * Z80 Lens DOS: BDOS の入口の振り分けと、コンソールの機能（ファイルの機能は bdos_file.c）。
 *
 * プログラムは CALL 0x0005 で呼ぶ（C = 番号、DE = 引数）。head.s の入口が、OS のスタックに切り替えて
 * bdos() を呼ぶ。CCP は、C の関数として、じかに呼ぶ。
 */
#include "os.h"

#define BANNER "\r\nZ80 Lens DOS (CP/M 2.2 compatible subset)  51K TPA\r\n"
/* 挨拶の次の行: 組み込みのコマンドの一覧（CCP の HELP）への道しるべ。 */
#define HINT "Type HELP for a list of commands.\r\n"

/* BDOS が返す版の番号（CP/M 2.2）。 */
#define VERSION 0x0022

/* 番号が一覧に無いときに返す値。 */
#define UNSUPPORTED 0xFFFF

u8 current_drive; /* 今のドライブ（0 = A:、1 = B:） */
u8 *dma;          /* 読み書きの番地 */

void print(const char *text)
{
    while (*text) {
        con_out(*text++);
    }
}

void new_line(void)
{
    con_out(CR);
    con_out(LF);
}

/*
 * 機能 10: 1 行を読む。buffer[0] が入る文字の数、buffer[1] に読んだ数、buffer[2] から文字。
 * BS・DEL は 1 文字消す。行の頭の Ctrl+C はウォームブート。CR・LF で終わり（終わりの文字は入れない）。
 */
void read_line(u8 *buffer)
{
    u8 count = 0;
    u8 character;

    for (;;) {
        character = con_in();
        if (character == CR || character == LF) {
            break;
        }
        if (character == BS || character == DEL) {
            if (count) {
                --count;
                con_out(BS);
                con_out(' ');
                con_out(BS);
            }
            continue;
        }
        if (character == CTRL_C && !count) {
            warm_boot();
        }
        if (character == TAB) {
            character = ' ';
        }
        if (character < ' ' || count == buffer[0]) {
            continue;
        }
        buffer[2 + count] = character;
        ++count;
        con_out(character);
    }
    buffer[1] = count;
    con_out(CR);
}

/*
 * 機能 13: A: を選び（ページ 0 の今のドライブも）、読み書きの番地を既定（0x0080）に戻す。
 * ディスクについて覚えているものを捨てる。
 */
static void reset_system(void)
{
    current_drive = 0;
    PAGE0_DRIVE = 0;
    dma = DEFAULT_DMA;
    disk_reset();
}

/* 無いドライブを選んだ: 文を出してウォームブート（戻らない）。 */
void select_error(void)
{
    print("\r\nBdos Err: Select\r\n");
    warm_boot();
}

/* 機能 14: ドライブを選ぶ。 */
static void select_drive(u8 drive)
{
    if (drive >= DRIVE_COUNT) {
        select_error();
    }
    current_drive = drive;
    PAGE0_DRIVE = drive;
}

u16 bdos(u8 function, u16 argument)
{
    u8 low = (u8)argument;
    u8 *pointer = (u8 *)argument;

    switch (function) {
    case 0: /* System Reset */
        warm_boot();
        return 0;
    case 1: /* Console Input */
        low = con_in();
        con_out(low);
        return low;
    case 2: /* Console Output */
        con_out(low);
        return 0;
    case 6: /* Direct Console I/O */
        if (low == 0xFF) {
            return con_status() ? con_in() : 0;
        }
        con_out(low);
        return 0;
    case 9: /* Print String */
        while (*pointer != '$') {
            con_out(*pointer++);
        }
        return 0;
    case 10: /* Read Console Buffer */
        read_line(pointer);
        return 0;
    case 11: /* Console Status */
        return con_status();
    case 12: /* Return Version */
        return VERSION;
    case 13: /* Reset Disk System */
        reset_system();
        return 0;
    case 14: /* Select Disk */
        select_drive(low);
        return 0;
    case 15: /* Open File */
        return file_open(pointer);
    case 16: /* Close File */
        return file_close(pointer);
    case 17: /* Search for First */
        return file_search_first(pointer);
    case 18: /* Search for Next */
        return file_search_next();
    case 19: /* Delete File */
        return file_delete(pointer);
    case 20: /* Read Sequential */
        return file_read(pointer);
    case 21: /* Write Sequential */
        return file_write(pointer);
    case 22: /* Make File */
        return file_make(pointer);
    case 23: /* Rename File */
        return file_rename(pointer);
    case 25: /* Return Current Disk */
        return current_drive;
    case 26: /* Set DMA Address */
        dma = pointer;
        return 0;
    default:
        return UNSUPPORTED;
    }
}

/* コールドブート（変数は、head.s が 0 にしてある）。 */
void os_cold(void)
{
    print(BANNER);
    print(HINT);
}

/* ウォームブート: ディスクを選び直す。今のドライブは、ページ 0 に残っているものを使う。 */
void os_warm(void)
{
    u8 drive = PAGE0_DRIVE & 0x0F;

    reset_system();
    if (drive < DRIVE_COUNT) {
        select_drive(drive);
    }
}

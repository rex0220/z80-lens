/* SPDX-License-Identifier: MIT */
/*
 * COPY.COM: ファイルを写す（ファイルの読み書きの手本）。
 *
 *   A>COPY README.TXT B:README.TXT
 *
 * 1 つ目の引数のファイルを開き（BDOS 15）、2 つ目の名前のファイルを作り直して（19・22）、128 バイトずつ
 * 読んでは書く（20・21）。終わりに閉じる（16）。書けなくなったら、途中までのファイルを消す。
 */
#include "cpm.h"

/*
 * 写す先の FCB（2 つ目の引数を、ここに写して使う）。初めは、起動コード（com_crt0.s）が 0 にしている
 * （件の番号・読み書きの位置などは、0 のままでよい）。
 */
static u8 destination[FCB_SIZE];

static void say(const char *text)
{
    bdos(PRINT_STRING, (u16)text);
}

/* FCB の名前に `?` があるか。 */
static u8 has_wildcard(const u8 *fcb)
{
    u8 index;

    for (index = FCB_NAME; index <= FCB_NAME_LENGTH; ++index) {
        if (fcb[index] == '?') {
            return 1;
        }
    }
    return 0;
}

/* FCB が指すドライブ（0 = A:）。 */
static u8 drive_of(const u8 *fcb)
{
    return fcb[FCB_DRIVE] ? fcb[FCB_DRIVE] - 1 : bdos(RETURN_CURRENT_DISK, 0);
}

/* 2 つの FCB が、同じファイルを指すか（BDOS と同じに、名前の上の桁は見ない）。 */
static u8 same_file(const u8 *left, const u8 *right)
{
    u8 index;

    if (drive_of(left) != drive_of(right)) {
        return 0;
    }
    for (index = FCB_NAME; index <= FCB_NAME_LENGTH; ++index) {
        if ((left[index] ^ right[index]) & 0x7F) {
            return 0;
        }
    }
    return 1;
}

void main(void)
{
    u8 *source = FCB1;
    u8 index;

    if (source[FCB_NAME] == ' ' || FCB2[FCB_NAME] == ' ') {
        say("Usage: COPY source destination\r\n$");
        return;
    }
    /* 2 つ目の引数（ドライブと名前）は、1 つ目の FCB を開くと壊れるので、先に写す。 */
    for (index = 0; index <= FCB_NAME_LENGTH; ++index) {
        destination[index] = FCB2[index];
    }
    if (has_wildcard(source) || has_wildcard(destination)) {
        say("Wildcards are not supported\r\n$");
        return;
    }
    if (same_file(source, destination)) {
        say("Same file\r\n$");
        return;
    }
    if (bdos(OPEN_FILE, (u16)source) == BDOS_FAILED) {
        say("No file\r\n$");
        return;
    }
    bdos(DELETE_FILE, (u16)destination);
    if (bdos(MAKE_FILE, (u16)destination) == BDOS_FAILED) {
        say("Directory full\r\n$");
        return;
    }
    /* 読み書きの場所は、既定の 0x0080 のまま。 */
    while (!bdos(READ_SEQUENTIAL, (u16)source)) {
        if (bdos(WRITE_SEQUENTIAL, (u16)destination)) {
            bdos(CLOSE_FILE, (u16)destination);
            bdos(DELETE_FILE, (u16)destination);
            say("Disk full\r\n$");
            return;
        }
    }
    if (bdos(CLOSE_FILE, (u16)destination) == BDOS_FAILED) {
        say("Cannot close\r\n$");
        return;
    }
    say("Copied\r\n$");
}

/* SPDX-License-Identifier: MIT */
/*
 * HELLO.COM: 挨拶と、コマンドに続けて打った文字を出す（.COM を C で書くときの手本）。
 *
 *   A>HELLO
 *   A>HELLO some text
 */
#include "cpm.h"

void main(void)
{
    u8 length = COMMAND_TAIL[0];
    u8 index;

    bdos(PRINT_STRING, (u16)"Hello from C on Z80 Lens DOS!\r\n$");
    if (length) {
        bdos(PRINT_STRING, (u16)"Arguments:$");
        for (index = 1; index <= length; ++index) {
            bdos(CONSOLE_OUTPUT, COMMAND_TAIL[index]);
        }
        bdos(PRINT_STRING, (u16)"\r\n$");
    }
}

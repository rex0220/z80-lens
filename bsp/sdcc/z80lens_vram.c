/* SPDX-License-Identifier: MIT */
/* Z80 Lens の画面（VRAM）の関数（z80lens.h）。画面を使うプログラムだけにリンクする。SDCC のライブラリは使わない。 */
#include "z80lens.h"

void vram_clear(void)
{
    unsigned char *p = VRAM;
    unsigned int left = VRAM_SIZE;

    do {
        *p++ = 0;
    } while (--left != 0);
}

void vram_plot(unsigned char x, unsigned char y, unsigned char on)
{
    unsigned char *p;
    unsigned char mask;

    if (x >= VRAM_WIDTH || y >= VRAM_HEIGHT) {
        return;
    }
    p = VRAM + (unsigned int)y * VRAM_BYTES_PER_ROW + (x >> 3);
    mask = (unsigned char)(0x80 >> (x & 7));
    if (on) {
        *p |= mask;
    } else {
        *p &= (unsigned char)~mask;
    }
}

/* SPDX-License-Identifier: MIT */
/* 矢印のキーで点を動かして線を描き、A で消す。点の位置を 7 セグに出す（Z80 Lens の SDCC の例。画面とキー）。 */
#include "z80lens.h"

/* 点の位置（初期値つきの大域変数。画面の中央から始める）。 */
unsigned char x = VRAM_WIDTH / 2;
unsigned char y = VRAM_HEIGHT / 2;

/* 少し待つ（4 MHz で、およそ 1/50 秒。1 回 148 T ステートを 500 回）。 */
static void wait(void)
{
    volatile unsigned int i;
    for (i = 0; i < 500; i++) {
    }
}

void main(void)
{
    unsigned char keys;

    /* Reset ではメモリが残るので、始めに消す。 */
    vram_clear();
    for (;;) {
        vram_plot(x, y, 1);
        /* 左の 2 桁が x、右の 2 桁が y（16 進）。 */
        seg_hex16(((unsigned int)x << 8) | y);
        keys = key_read();
        led_write(keys);
        if (keys & KEY_A) {
            vram_clear();
        }
        if ((keys & KEY_UP) && y > 0) {
            y--;
        }
        if ((keys & KEY_DOWN) && y < VRAM_HEIGHT - 1) {
            y++;
        }
        if ((keys & KEY_LEFT) && x > 0) {
            x--;
        }
        if ((keys & KEY_RIGHT) && x < VRAM_WIDTH - 1) {
            x++;
        }
        wait();
    }
}

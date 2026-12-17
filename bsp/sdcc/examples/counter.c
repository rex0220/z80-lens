/* SPDX-License-Identifier: MIT */
/* DIP スイッチの値から数え、LED と 7 セグ（16 進 4 桁）に出し、決めた回数で終わる（Z80 Lens の SDCC の例）。 */
#include "z80lens.h"

/* 数える回数（初期値つきの大域変数。起動コードが ROM から RAM へ写す）。 */
unsigned char steps = 16;

/* 数えている値（初期値の無い大域変数。起動コードが 0 にする）。 */
unsigned int count;

/* 少し待つ（4 MHz で、およそ 0.2 秒。1 回 148 T ステートを 5,000 回）。 */
static void wait(void)
{
    volatile unsigned int i;
    for (i = 0; i < 5000; i++) {
    }
}

void main(void)
{
    unsigned char i;

    /* count は 0 なので、DIP スイッチの値から数え始める。 */
    count += dip_read();
    for (i = 0; i < steps; i++) {
        led_write(count);
        seg_hex16(count);
        wait();
        count++;
    }
    uart_print("counter: done\n");
}

/* SPDX-License-Identifier: MIT */
/* UART に挨拶を出し、1 文字を受けて返し、終わる（Z80 Lens の SDCC の例）。 */
#include "z80lens.h"

/* 初期値つきの大域変数（起動コードが ROM から RAM へ写す）。 */
char greeting[] = "Hello from SDCC on Z80 Lens!\n";

/* 初期値の無い大域変数（起動コードが 0 にする）。 */
unsigned char presses;

void main(void)
{
    int key;

    uart_print(greeting);
    uart_print("Press any key: ");
    key = getchar();
    presses++;
    uart_print("\nYou pressed: ");
    putchar(key);
    putchar('\n');
    /* presses は 0 から数えたので、ここでは 1。 */
    uart_print(presses == 1 ? "Bye.\n" : "?\n");
}

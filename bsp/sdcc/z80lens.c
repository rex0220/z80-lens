/* SPDX-License-Identifier: MIT */
/* Z80 Lens の仮想ボードの関数（z80lens.h）。SDCC のライブラリは使わない。 */
#include "z80lens.h"

const unsigned char SEG_HEX[16] = {
    0x3F, /* 0: a b c d e f */
    0x06, /* 1: b c */
    0x5B, /* 2: a b d e g */
    0x4F, /* 3: a b c d g */
    0x66, /* 4: b c f g */
    0x6D, /* 5: a c d f g */
    0x7D, /* 6: a c d e f g */
    0x07, /* 7: a b c */
    0x7F, /* 8: a b c d e f g */
    0x6F, /* 9: a b c d f g */
    0x77, /* A: a b c e f g */
    0x7C, /* b: c d e f g */
    0x39, /* C: a d e f */
    0x5E, /* d: b c d e g */
    0x79, /* E: a d e f g */
    0x71, /* F: a e f g */
};

static void uart_send(unsigned char value)
{
    while ((UART_STATUS & UART_TX_READY) == 0) {
    }
    UART_DATA = value;
}

/*
 * '\n' の前に CR を送る（ターミナルは LF で次の行へ進むだけで、桁は戻さない）。
 * C の決まりどおり、unsigned char に直してから比べて送り、直した値を返す（putchar(-1) は 255 を返し、EOF にならない）。
 */
int putchar(int c)
{
    unsigned char value = (unsigned char)c;

    if (value == '\n') {
        uart_send('\r');
    }
    uart_send(value);
    return value;
}

int getchar(void)
{
    while ((UART_STATUS & UART_RX_READY) == 0) {
    }
    return UART_DATA;
}

void uart_print(const char *text)
{
    while (*text != '\0') {
        putchar(*text);
        text++;
    }
}

/* __sfr は番地を変数にできないので、桁ごとに分ける。 */
void seg_write(unsigned char digit, unsigned char segments)
{
    switch (digit & 0x03) {
    case 0:
        SEG0_PORT = segments;
        break;
    case 1:
        SEG1_PORT = segments;
        break;
    case 2:
        SEG2_PORT = segments;
        break;
    default:
        SEG3_PORT = segments;
        break;
    }
}

/* 上の桁から、左端（桁 0）へ順に書く（桁の選び方は seg_write と同じ）。 */
void seg_hex16(unsigned int value)
{
    seg_write(0, SEG_HEX[(value >> 12) & 0x0F]);
    seg_write(1, SEG_HEX[(value >> 8) & 0x0F]);
    seg_write(2, SEG_HEX[(value >> 4) & 0x0F]);
    seg_write(3, SEG_HEX[value & 0x0F]);
}

import type { SampleProgram } from './types';

export const uartHello: SampleProgram = {
  id: 'uart-hello',
  title: { en: 'Print a string to the UART', ja: 'UART へ文字列を出力' },
  description: {
    en: 'Sends a string that ends with 0 to the UART, one character at a time. Shows how OR A and JR Z detect the end.',
    ja: '0 で終わる文字列を、1 文字ずつ UART へ送ります。OR A と JR Z による「終わりの判定」を見られます。',
  },
  source: `; Print a string to the UART
;
; Sends MESSAGE to port 0x00 (UART), one character at a time.
; A 0 byte ends the string. The terminal shows the characters.

UART:   EQU  0x00            ; UART data port

        ORG  0x0000
START:  LD   HL,MESSAGE      ; HL = address of the next character
LOOP:   LD   A,(HL)          ; Fetch one character
        OR   A               ; Is A 0? (OR A sets Z without changing A)
        JR   Z,DONE          ; 0 means the end
        OUT  (UART),A        ; Send one character
        INC  HL              ; Move on to the next character
        JR   LOOP
DONE:   HALT

MESSAGE:
        DB   "Hello, Z80 Lens!",13,10,0     ; 13 = CR, 10 = LF
`,
};

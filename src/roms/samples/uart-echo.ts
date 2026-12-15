import type { SampleProgram } from './types';

export const uartEcho: SampleProgram = {
  id: 'uart-echo',
  title: { en: 'UART echo', ja: 'UART エコー' },
  description: {
    en: 'Sends back whatever you type in the terminal. Shows how to poll the status port and how to stop on Ctrl+C (Break).',
    ja: 'ターミナルで打った文字をそのまま送り返します。状態ポートの見張り方と、Ctrl+C（Break）での終了を見られます。',
  },
  source: `; UART echo
;
; Sends back each character typed in the terminal. Ctrl+C ends it.
; It polls a status port bit (0x01) to see whether a character came.

UARTD:  EQU  0x00            ; UART data (read: receive, write: send)
UARTS:  EQU  0x01            ; UART status (read) and control (write)
RXRDY:  EQU  0x01            ; Status bit0: a received character waits
BRK:    EQU  0x04            ; Status bit2: Ctrl+C (Break) was pressed
CR:     EQU  13
LF:     EQU  10

        ORG  0x0000
START:  LD   SP,0x0000
        LD   HL,HELLO
        CALL PUTS

WAIT:   IN   A,(UARTS)       ; Read the status (reading changes nothing)
        LD   B,A
        AND  BRK             ; Was Ctrl+C pressed?
        JR   NZ,QUIT
        LD   A,B
        AND  RXRDY           ; Has a character arrived?
        JR   Z,WAIT          ; Not yet: look again

        IN   A,(UARTD)       ; Take the character
        OUT  (UARTD),A       ; Send it back as is
        CP   CR              ; If it was Enter (CR),
        JR   NZ,WAIT
        LD   A,LF            ; also send LF to move to the next line
        OUT  (UARTD),A
        JR   WAIT

QUIT:   LD   A,0x03          ; Control bit0 = drop input, bit1 = clear Break
        OUT  (UARTS),A
        LD   HL,BYE
        CALL PUTS
        HALT

; PUTS: send the string at HL, which ends with 0. Destroys A and HL.
PUTS:   LD   A,(HL)
        OR   A
        RET  Z               ; Return at the 0
        OUT  (UARTD),A
        INC  HL
        JR   PUTS

HELLO:  DB   "Type something. Ctrl+C to quit.",CR,LF,0
BYE:    DB   CR,LF,"Bye!",CR,LF,0
`,
};

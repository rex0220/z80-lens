import type { SampleProgram } from './types';

export const uartEchoInterrupt: SampleProgram = {
  id: 'uart-echo-interrupt',
  title: { en: 'UART echo (interrupt)', ja: 'UART エコー（割り込み）' },
  description: {
    en: 'The interrupt version of UART echo. The main loop sleeps in HALT; when a character arrives, the CPU jumps to the handler at 0x0038, which sends it back.',
    ja: '「UART エコー」の割り込み版です。主ループは HALT で眠って待ち、文字が届くと割り込み処理（0x0038）へ飛んで送り返す様子を見られます。',
  },
  source: `; UART echo (interrupt)
;
; Sends back each character typed in the terminal. Ctrl+C ends it.
; UART echo polls the status port; this one takes each character
; with the receive interrupt instead. The main loop only sleeps in HALT.
;
; Flow: char arrives -> UART requests an interrupt -> CPU pushes PC, jumps to 0x0038
;       -> handler sends it back; RETI returns past the HALT -> HALT sleeps again

UARTD:  EQU  0x00            ; UART data (read: receive, write: send)
UARTS:  EQU  0x01            ; UART status (read) and control (write)
BRK:    EQU  0x04            ; Status bit2: Ctrl+C (Break) was pressed
RXIE:   EQU  0x04            ; Control bit2: enable receive interrupt
CR:     EQU  13
LF:     EQU  10

        ORG  0x0000
START:  LD   SP,0x0000
        LD   HL,HELLO
        CALL PUTS
        LD   A,RXIE          ; UART: interrupt when a character arrives
        OUT  (UARTS),A
        IM   1               ; On an interrupt, jump to 0x0038
        EI                   ; Let the CPU accept interrupts
WAIT:   HALT                 ; Sleep until an interrupt comes
        JR   WAIT            ; Back from the handler: sleep again

; Receive interrupt handler (IM 1 jumps here)
        ORG  0x0038
INTR:   PUSH AF              ; Save A and F (the main loop needs them)
        IN   A,(UARTS)
        AND  BRK             ; Was Ctrl+C pressed?
        JR   NZ,QUIT
        IN   A,(UARTD)       ; Take the character (emptying the FIFO drops the request)
        OUT  (UARTD),A       ; Send it back as is
        CP   CR              ; If it was Enter (CR),
        JR   NZ,DONE
        LD   A,LF            ; also send LF to move to the next line
        OUT  (UARTD),A
DONE:   POP  AF
        EI                   ; Accept the next interrupt (after the RETI below)
        RETI                 ; Return to just past the HALT

; Ctrl+C: stop inside the handler (return address and AF stay on the stack)
QUIT:   LD   A,0x03          ; Drop input, clear Break (bit2 = 0 also stops interrupts)
        OUT  (UARTS),A
        LD   HL,BYE
        CALL PUTS
        HALT                 ; Interrupts are off, so it stops here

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

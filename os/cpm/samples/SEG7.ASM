; SPDX-License-Identifier: MIT
; SEG7.COM - shows 0 to F on the 7-segment LED
;
;   A>SEG7
;
; A digit takes one bit for each segment to light
; (bit 0 = a ... bit 6 = g). The shapes are in TABLE.
; Press Enter (or any other key) to stop.
;
; To change this program, save this file from the Disks panel,
; paste it into the editor of Standard mode, and press
; "Send to CP/M...".

BDOS:   EQU  0x0005     ; CALL here: C = function, DE = argument
DIGIT:  EQU  0x15       ; Rightmost digit port (leftmost: 0x12)
DELAY:  EQU  38000      ; About 1/4 second at 4 MHz

        ORG  0x0100     ; A .COM file is loaded and started here
START:  CALL DRAIN      ; If Enter sends CR+LF, an LF is left
        LD   DE,TEXT
        LD   C,9        ; BDOS 9: Print String (up to the $)
        CALL BDOS

LOOP:   LD   A,(COUNT)
        LD   E,A
        LD   D,0        ; DE = number to show (0-15)
        LD   HL,TABLE
        ADD  HL,DE      ; HL = place of its shape in the table
        LD   A,(HL)
        OUT  (DIGIT),A  ; Show the shape
        LD   A,E
        INC  A          ; Next number
        AND  0x0F       ; Back to 0 after 15
        LD   (COUNT),A  ; In memory: BDOS changes the registers

        LD   DE,DELAY
WAIT:   DEC  DE         ; Burn time until DE is 0
        LD   A,D
        OR   E
        JR   NZ,WAIT

        CALL KEY        ; Has anything been typed?
        JR   Z,LOOP

; Take what was typed, so that the prompt does not run it.
; At the end of the program, RET goes back to the prompt.
DRAIN:  CALL KEY
        RET  Z          ; Nothing is left
        LD   E,0xFF     ; 0xFF = take one character
        LD   C,6        ; BDOS 6: Direct Console I/O (no echo)
        CALL BDOS
        JR   DRAIN

; KEY: Z is set when no character is waiting.
KEY:    LD   C,11       ; BDOS 11: Console Status
        CALL BDOS
        OR   A
        RET

TEXT:   DB   "Counting from 0 to F. Press Enter to stop.$"

; Shapes of 0 to F. For example, 1 lights b and c: 0x06.
TABLE:  DB   0x3F,0x06,0x5B,0x4F,0x66,0x6D,0x7D,0x07  ; 0 to 7
        DB   0x7F,0x6F,0x77,0x7C,0x39,0x5E,0x79,0x71  ; 8 to F
COUNT:  DB   0

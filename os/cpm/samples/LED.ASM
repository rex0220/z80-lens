; SPDX-License-Identifier: MIT
; LED.COM - counts up on the eight LEDs
;
;   A>LED
;
; Each LED is one bit, so the pattern is the count in binary.
; Press Enter to stop.
;
; To change this program, save this file from the Disks panel,
; paste it into the editor of Standard mode, and press
; "Send to CP/M...".

BDOS:   EQU  0x0005     ; CALL here: C = function, DE = argument
LEDS:   EQU  0x10       ; LED port
DELAY:  EQU  19000      ; About 1/8 second at 4 MHz

        ORG  0x0100     ; A .COM file is loaded and started here
START:  LD   DE,TEXT
        LD   C,9        ; BDOS 9: Print String (up to the $)
        CALL BDOS

LOOP:   LD   A,(COUNT)
        OUT  (LEDS),A   ; Show the count
        INC  A          ; Next count (0xFF goes back to 0x00)
        LD   (COUNT),A  ; In memory: BDOS changes the registers

        LD   DE,DELAY
WAIT:   DEC  DE         ; Burn time until DE is 0
        LD   A,D
        OR   E
        JR   NZ,WAIT

        CALL KEY        ; Has anything been typed?
        JR   Z,LOOP

; Take what was typed, so that the prompt does not run it.
DRAIN:  LD   E,0xFF     ; 0xFF = take one character
        LD   C,6        ; BDOS 6: Direct Console I/O (no echo)
        CALL BDOS
        CALL KEY
        JR   NZ,DRAIN
        RET             ; Back to the prompt

; KEY: Z is set when no character is waiting.
KEY:    LD   C,11       ; BDOS 11: Console Status
        CALL BDOS
        OR   A
        RET

TEXT:   DB   "Counting on the LEDs. Press Enter to stop.$"
COUNT:  DB   0

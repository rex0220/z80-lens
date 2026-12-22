; SPDX-License-Identifier: MIT
; DIP.COM - copies the DIP switches to the LEDs
;
;   A>DIP
;
; Click the DIP switches on the screen: the LEDs follow them.
; While switch 7 is on, every LED is inverted.
; Press Enter (or any other key) to stop.
;
; To change this program, save this file from the Disks panel,
; paste it into the editor of Standard mode, and press
; "Send to CP/M...".

BDOS:   EQU  0x0005     ; CALL here: C = function, DE = argument
LEDS:   EQU  0x10       ; LED port
SWITCH: EQU  0x11       ; DIP switch port

        ORG  0x0100     ; A .COM file is loaded and started here
START:  CALL DRAIN      ; If Enter sends CR+LF, an LF is left
        LD   DE,TEXT
        LD   C,9        ; BDOS 9: Print String (up to the $)
        CALL BDOS

LOOP:   IN   A,(SWITCH) ; Read the switches (a switch on is 1)
        BIT  7,A        ; Is switch 7 on?
        JR   Z,SHOW
        CPL             ; Yes: invert every bit
SHOW:   OUT  (LEDS),A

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

TEXT:   DB   "Click the DIP switches. Press Enter to stop.$"

import type { SampleProgram } from './types';

export const sevenSegmentCounter: SampleProgram = {
  id: 'seven-segment-counter',
  title: { en: '7-segment counter', ja: '7 セグメントのカウンタ' },
  description: {
    en: 'Shows 0 to F on the rightmost digit of the 7-segment LED. Shows how to look up a table made with DB, using ADD HL,DE.',
    ja: '7 セグメント LED の右端の桁に 0〜F を順に表示します。DB で作った表を ADD HL,DE で引く方法を見られます。',
  },
  source: `; 7-segment counter
;
; Shows 0 to F, over and over, on the rightmost digit (port 0x15).
; A 7-segment digit takes one bit for each segment to light (bit0 = a ... bit6 = g).
; The shapes are in TABLE; the shape of number n is at TABLE + n.

DIGIT:  EQU  0x15            ; Rightmost digit port (leftmost: 0x12)
DELAY:  EQU  20              ; Delay length (DJNZ loop count, 1-255)

        ORG  0x0000
START:  LD   SP,0x0000
        LD   C,0             ; C = number to show (0-15)

LOOP:   LD   HL,TABLE        ; HL = start of the table
        LD   D,0
        LD   E,C             ; DE = number to show
        ADD  HL,DE           ; HL = start of the table + number
        LD   A,(HL)          ; Fetch the shape of that number
        OUT  (DIGIT),A

        CALL WAIT
        INC  C               ; Next number
        LD   A,C
        AND  0x0F            ; Back to 0 after 15 (keep only the low 4 bits)
        LD   C,A
        JR   LOOP

; WAIT: burn time by looping DELAY times. Destroys B.
; DELAY = 20 counts about 3 times a second at 100 inst/s.
WAIT:   LD   B,DELAY
WAIT1:  DJNZ WAIT1
        RET

; Shapes of 0-F. For example, 1 lights segments b and c, so it is 0x06.
TABLE:  DB   0x3F,0x06,0x5B,0x4F,0x66,0x6D,0x7D,0x07     ; 0 1 2 3 4 5 6 7
        DB   0x7F,0x6F,0x77,0x7C,0x39,0x5E,0x79,0x71     ; 8 9 A b C d E F
`,
};

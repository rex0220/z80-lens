import type { SampleProgram } from './types';

export const ledCounter: SampleProgram = {
  id: 'led-counter',
  title: { en: 'LED counter', ja: 'LED カウンタ' },
  description: {
    en: 'Counts up from 0 on the LEDs. Shows OUT, INC and a delay loop made with DJNZ.',
    ja: 'LED に 0 から順に数を出し続けます。OUT と INC、DJNZ を使った待ち時間のループを見られます。',
  },
  source: `; LED counter
;
; Counts up from 0 on the eight LEDs at port 0x10, forever.
; Each LED is one bit, so the lit pattern is the value in binary.

LED:    EQU  0x10            ; LED port
DELAY:  EQU  20              ; Delay length (DJNZ loop count, 1-255)

        ORG  0x0000
START:  LD   SP,0x0000       ; The stack grows down from the top of RAM
        XOR  A               ; A = 0 (XOR with itself is always 0)

LOOP:   OUT  (LED),A         ; Show A on the LEDs
        INC  A               ; Next value (0xFF wraps around to 0x00)
        CALL WAIT            ; Wait a little
        JR   LOOP            ; Repeat forever

; WAIT: burn time by looping DELAY times. Destroys B.
; DELAY = 20 counts about 4 times a second at 100 inst/s.
; At a higher speed make DELAY larger; at a lower speed make it smaller.
WAIT:   LD   B,DELAY
WAIT1:  DJNZ WAIT1           ; B = B - 1; loop to WAIT1 until B is 0
        RET
`,
};

import type { SampleProgram } from './types';

export const stackSubroutine: SampleProgram = {
  id: 'stack-subroutine',
  title: { en: 'Stack and subroutines', ja: 'スタックとサブルーチン' },
  description: {
    en: 'Adds up 1 to 5 with a subroutine that calls itself. Shows the stack growing and shrinking with CALL / RET and PUSH / POP.',
    ja: '自分自身を呼び出すサブルーチンで 1〜5 の合計を求めます。CALL / RET と PUSH / POP でスタックが伸び縮みする様子を見られます。',
  },
  source: `; Stack and subroutines
;
; Adds up 1 to 5 with a subroutine that calls itself (recursion).
; Step through it: return addresses and BC go onto the stack, then come back off.

LED:    EQU  0x10            ; LED port

        ORG  0x0000
START:  LD   SP,0x0000       ; The stack grows down from the top of RAM
                             ; (pushing from SP = 0x0000, the first 2 bytes go to 0xFFFF and 0xFFFE)
        LD   BC,0x1234       ; A value that should survive the call
        LD   A,5
        CALL SUM             ; A = 5 + 4 + 3 + 2 + 1 = 15
        OUT  (LED),A         ; Shows 0x0F
        HALT                 ; BC is still 0x1234; SP is back where it began

; SUM: return in A the sum of 1 to A. Keeps BC.
SUM:    OR   A               ; If A = 0,
        RET  Z               ;   the sum is 0: return as is
        PUSH BC              ; Leave the BC of the caller on the stack
        LD   B,A             ; Remember the current value in B
        DEC  A
        CALL SUM             ; A = sum of 1 to (current value - 1)
        ADD  A,B             ; Add the current value to it
        POP  BC              ; Take back the BC left on the stack
        RET                  ; Pop the return address and return
`,
};

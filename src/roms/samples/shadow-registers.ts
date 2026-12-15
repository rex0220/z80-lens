import type { SampleProgram } from './types';

export const shadowRegisters: SampleProgram = {
  id: 'shadow-registers',
  title: { en: 'Main and shadow registers', ja: '表と裏のレジスタ' },
  description: {
    en: "Swaps values with the shadow registers of the Z80. Shows how values move with EX DE,HL / EXX / EX AF,AF'.",
    ja: "Z80 が持つ「裏レジスタ」との入れ替えを確かめます。EX DE,HL / EXX / EX AF,AF' で値がどう動くかを見られます。",
  },
  source: `; Main and shadow registers
;
; The Z80 has a second set of A F B C D E H L, called the shadow registers.
; You cannot use them directly; you swap a whole set with the main one.
; Step through it and watch the main and shadow sets trade places.

LED:    EQU  0x10            ; LED port

        ORG  0x0000
START:  LD   A,0x11
        LD   BC,0x2222
        LD   DE,0x3333
        LD   HL,0x4444

        EX   DE,HL           ; Swap DE and HL -> DE = 0x4444, HL = 0x3333

        EXX                  ; Swap BC DE HL with the shadow set
        EX   AF,AF'          ; Swap A and F with the shadow pair
                             ; Main set is now all 0 (shadows start at 0)

        LD   A,0xAA          ; Use the main registers for something else
        LD   BC,0xBBBB
        LD   DE,0xCCCC
        LD   HL,0xDDDD

        EXX                  ; Swap again, and the first values come back
        EX   AF,AF'
        OUT  (LED),A         ; A = 0x11
        HALT                 ; BC = 0x2222, DE = 0x4444, HL = 0x3333
`,
};

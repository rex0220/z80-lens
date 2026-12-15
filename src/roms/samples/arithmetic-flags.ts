import type { SampleProgram } from './types';

export const arithmeticFlags: SampleProgram = {
  id: 'arithmetic-flags',
  title: { en: 'Arithmetic and flags', ja: '足し算・引き算とフラグ' },
  description: {
    en: 'Steps through ADD, SUB and CP to check how each result changes the flags. Also shows that writes to ROM are ignored.',
    ja: 'ADD / SUB / CP の結果でフラグがどう変わるかを、1 命令ずつ確かめるサンプルです。ROM への書き込みが無視される様子も見られます。',
  },
  source: `; Arithmetic and flags
;
; Step through it and watch the flags (S Z H P/V N C) change.
; At the end it writes the result to RAM and ROM. The ROM write is ignored.

LED:    EQU  0x10            ; LED port

        ORG  0x0000
START:  LD   A,0x7F
        ADD  A,0x01          ; 0x7F + 1 = 0x80  S=1 H=1 P/V=1 (signed overflow)

        LD   A,0xFF
        ADD  A,0x01          ; 0xFF + 1 = 0x00  Z=1 H=1 C=1 (carry out of 8 bits)

        LD   A,0x10
        SUB  0x01            ; 0x10 - 1 = 0x0F  H=1 N=1 (half borrow)

        LD   A,0x05
        SUB  0x06            ; 5 - 6 = 0xFF     S=1 H=1 N=1 C=1 (borrow out)

        LD   A,0x42
        CP   0x42            ; Subtract, drop the result (A stays). Equal, so Z=1 N=1
        CP   0x50            ; A is smaller, so S=1 N=1 C=1

        LD   A,0x12
        ADD  A,0x34          ; 0x12 + 0x34 = 0x46  no flag is set
        LD   (RESULT),A      ; Write to RAM -> it is written
        LD   (FIXED),A       ; Write to ROM -> ignored (memory unchanged)

        LD   A,(RESULT)      ; Reads back 0x46
        OUT  (LED),A
        LD   A,(FIXED)       ; Still 0xAA
        HALT

FIXED:  DB   0xAA            ; A value inside ROM (0x0000-0x3FFF)

        ORG  0x4000          ; RAM starts here
RESULT: DS   1               ; One byte for the result
`,
};

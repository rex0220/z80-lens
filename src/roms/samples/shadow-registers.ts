import type { SampleProgram } from './types';

export const shadowRegisters: SampleProgram = {
  id: 'shadow-registers',
  title: '表と裏のレジスタ',
  description:
    "Z80 が持つ「裏レジスタ」との入れ替えを確かめます。EX DE,HL / EXX / EX AF,AF' で値がどう動くかを見られます。",
  source: `; 表と裏のレジスタ
;
; Z80 は A F B C D E H L のそれぞれに、もう 1 組の「裏レジスタ」を持っている。
; 裏レジスタは直接は使えず、表と丸ごと入れ替えて使う。
; Step で進めて、レジスタの表示で表と裏が入れ替わる様子を見よう。

LED:    EQU  0x10            ; LED のポート

        ORG  0x0000
START:  LD   A,0x11
        LD   BC,0x2222
        LD   DE,0x3333
        LD   HL,0x4444

        EX   DE,HL           ; DE と HL を入れ替える → DE = 0x4444、HL = 0x3333

        EXX                  ; BC DE HL を、裏と入れ替える
        EX   AF,AF'          ; A と F を、裏と入れ替える
                             ; ここで表は全部 0（裏の最初の値）になっている

        LD   A,0xAA          ; 表のレジスタを、別の用事に使ってみる
        LD   BC,0xBBBB
        LD   DE,0xCCCC
        LD   HL,0xDDDD

        EXX                  ; もう一度入れ替えると、最初の値が戻ってくる
        EX   AF,AF'
        OUT  (LED),A         ; A = 0x11
        HALT                 ; BC = 0x2222、DE = 0x4444、HL = 0x3333
`,
};

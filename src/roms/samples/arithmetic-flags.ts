import type { SampleProgram } from './types';

export const arithmeticFlags: SampleProgram = {
  id: 'arithmetic-flags',
  title: '足し算・引き算とフラグ',
  description:
    'ADD / SUB / CP の結果でフラグがどう変わるかを、1 命令ずつ確かめるサンプルです。ROM への書き込みが無視される様子も見られます。',
  source: `; 足し算・引き算とフラグ
;
; Step で 1 命令ずつ進めて、フラグ（S Z H P/V N C）の変化を見よう。
; 最後に、RAM と ROM の両方へ結果を書いてみる。ROM への書き込みは無視される。

LED:    EQU  0x10            ; LED のポート

        ORG  0x0000
START:  LD   A,0x7F
        ADD  A,0x01          ; 0x7F + 1 = 0x80  S=1 H=1 P/V=1（符号付きではあふれ）

        LD   A,0xFF
        ADD  A,0x01          ; 0xFF + 1 = 0x00  Z=1 H=1 C=1（8bit からはみ出した）

        LD   A,0x10
        SUB  0x01            ; 0x10 - 1 = 0x0F  H=1 N=1（下の桁で借りた）

        LD   A,0x05
        SUB  0x06            ; 5 - 6 = 0xFF     S=1 H=1 N=1 C=1（引ききれず借りた）

        LD   A,0x42
        CP   0x42            ; 引き算をして結果を捨てる（A は変わらない）。等しいので Z=1 N=1
        CP   0x50            ; A のほうが小さいので S=1 N=1 C=1

        LD   A,0x12
        ADD  A,0x34          ; 0x12 + 0x34 = 0x46  立つフラグは無い
        LD   (RESULT),A      ; RAM に書く → 書ける
        LD   (FIXED),A       ; ROM に書く → 無視される（メモリは変わらない）

        LD   A,(RESULT)      ; 0x46 が読める
        OUT  (LED),A
        LD   A,(FIXED)       ; 0xAA のまま
        HALT

FIXED:  DB   0xAA            ; ROM（0x0000〜0x3FFF）の中の値

        ORG  0x4000          ; ここから RAM
RESULT: DS   1               ; 結果を置く 1 バイト
`,
};

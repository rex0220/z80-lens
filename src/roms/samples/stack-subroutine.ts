import type { SampleProgram } from './types';

export const stackSubroutine: SampleProgram = {
  id: 'stack-subroutine',
  title: 'スタックとサブルーチン',
  description:
    '自分自身を呼び出すサブルーチンで 1〜5 の合計を求めます。CALL / RET と PUSH / POP でスタックが伸び縮みする様子を見られます。',
  source: `; スタックとサブルーチン
;
; 1 から 5 までの合計を、自分自身を呼び出すサブルーチン（再帰）で求める。
; Step で進めて、スタックに戻り先と BC が積まれ、戻るときに取り出される様子を見よう。

LED:    EQU  0x10            ; LED のポート

        ORG  0x0000
START:  LD   SP,0x0000       ; スタックは RAM の一番上から下へ伸びる
                             ; （SP = 0x0000 から積むと、最初の 2 バイトは 0xFFFF と 0xFFFE に入る）
        LD   BC,0x1234       ; 呼び出しの後も残っていてほしい値
        LD   A,5
        CALL SUM             ; A = 5 + 4 + 3 + 2 + 1 = 15
        OUT  (LED),A         ; 0x0F を表示
        HALT                 ; ここで BC は 0x1234 のまま、SP も元に戻っている

; SUM: A に、1 から A までの合計を返す。BC を壊さない。
SUM:    OR   A               ; A = 0 なら
        RET  Z               ;   合計は 0。そのまま戻る
        PUSH BC              ; 呼び出し元の BC をスタックに預ける
        LD   B,A             ; 今の値を B に覚えておく
        DEC  A
        CALL SUM             ; A = 1 から (今の値 - 1) までの合計
        ADD  A,B             ; それに今の値を足す
        POP  BC              ; 預けた BC を取り戻す
        RET                  ; スタックから戻り先を取り出して戻る
`,
};

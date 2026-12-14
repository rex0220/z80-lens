import type { SampleProgram } from './types';

export const sevenSegmentCounter: SampleProgram = {
  id: 'seven-segment-counter',
  title: '7 セグメントのカウンタ',
  description:
    '7 セグメント LED の右端の桁に 0〜F を順に表示します。DB で作った表を ADD HL,DE で引く方法を見られます。',
  source: `; 7 セグメントのカウンタ
;
; 右端の桁（ポート 0x15）に、0 から F までを順に表示し続ける。
; 7 セグメント LED は、点灯させるセグメントをビットで指定する（bit0 = a 〜 bit6 = g）。
; 数字の形は TABLE に並べておき、「TABLE の先頭 + 数」の場所から取り出す。

DIGIT:  EQU  0x15            ; 右端の桁のポート（左端は 0x12）
DELAY:  EQU  20              ; 待ち時間（DJNZ でまわる回数。1〜255）

        ORG  0x0000
START:  LD   SP,0x0000
        LD   C,0             ; C = 表示する数（0〜15）

LOOP:   LD   HL,TABLE        ; HL = 表の先頭
        LD   D,0
        LD   E,C             ; DE = 表示する数
        ADD  HL,DE           ; HL = 表の先頭 + 数
        LD   A,(HL)          ; その数の形を取り出す
        OUT  (DIGIT),A

        CALL WAIT
        INC  C               ; 次の数へ
        LD   A,C
        AND  0x0F            ; 16 になったら 0 に戻す（下 4 ビットだけ残す）
        LD   C,A
        JR   LOOP

; WAIT: DELAY 回まわって時間をつぶす。B を壊す。
; DELAY = 20 は、速度 100 inst/s で 1 秒に 3 回ほど数が進む長さ。
WAIT:   LD   B,DELAY
WAIT1:  DJNZ WAIT1
        RET

; 0〜F の形。たとえば 1 は b と c のセグメントなので 0x06。
TABLE:  DB   0x3F,0x06,0x5B,0x4F,0x66,0x6D,0x7D,0x07     ; 0 1 2 3 4 5 6 7
        DB   0x7F,0x6F,0x77,0x7C,0x39,0x5E,0x79,0x71     ; 8 9 A b C d E F
`,
};

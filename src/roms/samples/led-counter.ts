import type { SampleProgram } from './types';

export const ledCounter: SampleProgram = {
  id: 'led-counter',
  title: 'LED カウンタ',
  description:
    'LED に 0 から順に数を出し続けます。OUT と INC、DJNZ を使った待ち時間のループを見られます。',
  source: `; LED カウンタ
;
; ポート 0x10 の LED（8 個）に、0 から順に数を出し続ける。
; LED は 2 進数の各ビットに対応するので、点灯の並びがそのまま値になる。

LED:    EQU  0x10            ; LED のポート
DELAY:  EQU  20              ; 待ち時間（DJNZ でまわる回数。1〜255）

        ORG  0x0000
START:  LD   SP,0x0000       ; スタックは RAM の一番上から下へ伸びる
        XOR  A               ; A = 0（自分自身との XOR は必ず 0）

LOOP:   OUT  (LED),A         ; A の値を LED に出す
        INC  A               ; 次の値へ（0xFF の次は 0x00 に戻る）
        CALL WAIT            ; 少し待つ
        JR   LOOP            ; ずっと繰り返す

; WAIT: DELAY 回まわって時間をつぶす。B を壊す。
; DELAY = 20 は、速度 100 inst/s で 1 秒に 4 回ほど数が進む長さ。
; 実行速度を上げたら DELAY を大きく、下げたら小さくするとよい。
WAIT:   LD   B,DELAY
WAIT1:  DJNZ WAIT1           ; B を 1 減らし、0 でなければ WAIT1 へ
        RET
`,
};

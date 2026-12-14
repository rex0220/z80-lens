import type { SampleProgram } from './types';

export const uartHello: SampleProgram = {
  id: 'uart-hello',
  title: 'UART へ文字列を出力',
  description:
    '0 で終わる文字列を、1 文字ずつ UART へ送ります。OR A と JR Z による「終わりの判定」を見られます。',
  source: `; UART へ文字列を出力
;
; MESSAGE に置いた文字列を、1 文字ずつポート 0x00（UART）へ送る。
; 文字列の終わりは 0 で示す。送った文字はターミナルに表示される。

UART:   EQU  0x00            ; UART のデータのポート

        ORG  0x0000
START:  LD   HL,MESSAGE      ; HL = 次に送る文字のアドレス
LOOP:   LD   A,(HL)          ; 1 文字取り出す
        OR   A               ; A が 0 か調べる（OR A は A を変えずに Z を決める）
        JR   Z,DONE          ; 0 なら終わり
        OUT  (UART),A        ; 1 文字送る
        INC  HL              ; 次の文字へ
        JR   LOOP
DONE:   HALT

MESSAGE:
        DB   "Hello, Z80 Lens!",13,10,0     ; 13 = CR、10 = LF
`,
};

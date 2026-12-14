import type { SampleProgram } from './types';

export const uartEchoInterrupt: SampleProgram = {
  id: 'uart-echo-interrupt',
  title: 'UART エコー（割り込み）',
  description:
    '「UART エコー」の割り込み版です。主ループは HALT で眠って待ち、文字が届くと割り込み処理（0x0038）へ飛んで送り返す様子を見られます。',
  source: `; UART エコー（割り込み）
;
; ターミナルで打った文字を、そのまま送り返す。Ctrl+C で終わる。
; 「UART エコー」は状態ポートを見張り続けるが、こちらは文字が届いたときに起きる
; 受信割り込みで受け取る。主ループは HALT で眠って待つだけ。
;
; 流れ: 文字が届く → UART が割り込みを要求する → CPU が今の PC を積んで 0x0038 へ飛ぶ
;       → 処理が文字を送り返し、RETI で眠っていた場所の次へ戻る → また HALT で眠る

UARTD:  EQU  0x00            ; UART のデータ（読むと受信、書くと送信）
UARTS:  EQU  0x01            ; UART の状態（読み）と制御（書き）
BRK:    EQU  0x04            ; 状態の bit2: Ctrl+C（Break）が押された
RXIE:   EQU  0x04            ; 制御の bit2: 受信割り込みを許可する
CR:     EQU  13
LF:     EQU  10

        ORG  0x0000
START:  LD   SP,0x0000
        LD   HL,HELLO
        CALL PUTS
        LD   A,RXIE          ; UART に、文字が届いたら割り込みを要求させる
        OUT  (UARTS),A
        IM   1               ; 割り込みを受け付けたら 0x0038 へ飛ぶ
        EI                   ; CPU が割り込みを受け付けるようにする
WAIT:   HALT                 ; 割り込みが来るまで眠る
        JR   WAIT            ; 処理から戻ってきたら、また眠る

; 受信割り込みの処理（IM 1 では、ここへ飛んでくる）
        ORG  0x0038
INTR:   PUSH AF              ; 使うレジスタを預ける（主ループの A と F を壊さない）
        IN   A,(UARTS)
        AND  BRK             ; Ctrl+C が押された？
        JR   NZ,QUIT
        IN   A,(UARTD)       ; 届いた 1 文字を受け取る（全部読むと、割り込みの要求も下がる）
        OUT  (UARTD),A       ; そのまま送り返す
        CP   CR              ; Enter（CR）だったら
        JR   NZ,DONE
        LD   A,LF            ; LF も送って、次の行へ進める
        OUT  (UARTD),A
DONE:   POP  AF
        EI                   ; 次の割り込みを受け付ける（効くのは、次の RETI の後から）
        RETI                 ; 眠っていた場所の次へ戻る

; Ctrl+C: 処理から戻らずに終わる（積んだ戻り先と AF は、スタックに残したまま止まる）
QUIT:   LD   A,0x03          ; 受信した文字を捨て、Break を消す（bit2 が 0 なので、割り込みも止まる）
        OUT  (UARTS),A
        LD   HL,BYE
        CALL PUTS
        HALT                 ; 割り込みを受け付けないまま眠るので、ここで止まる

; PUTS: HL が指す、0 で終わる文字列を送る。A と HL を壊す。
PUTS:   LD   A,(HL)
        OR   A
        RET  Z               ; 0 なら戻る
        OUT  (UARTD),A
        INC  HL
        JR   PUTS

HELLO:  DB   "Type something. Ctrl+C to quit.",CR,LF,0
BYE:    DB   CR,LF,"Bye!",CR,LF,0
`,
};

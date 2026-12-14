import type { SampleProgram } from './types';

export const uartEcho: SampleProgram = {
  id: 'uart-echo',
  title: 'UART エコー',
  description:
    'ターミナルで打った文字をそのまま送り返します。状態ポートの見張り方と、Ctrl+C（Break）での終了を見られます。',
  source: `; UART エコー
;
; ターミナルで打った文字を、そのまま送り返す。Ctrl+C で終わる。
; 文字が届いたかどうかは、状態ポート（0x01）のビットを見張って調べる。

UARTD:  EQU  0x00            ; UART のデータ（読むと受信、書くと送信）
UARTS:  EQU  0x01            ; UART の状態（読み）と制御（書き）
RXRDY:  EQU  0x01            ; 状態の bit0: 受信した文字がある
BRK:    EQU  0x04            ; 状態の bit2: Ctrl+C（Break）が押された
CR:     EQU  13
LF:     EQU  10

        ORG  0x0000
START:  LD   SP,0x0000
        LD   HL,HELLO
        CALL PUTS

WAIT:   IN   A,(UARTS)       ; 状態を読む（読んでも状態は変わらない）
        LD   B,A
        AND  BRK             ; Ctrl+C が押された？
        JR   NZ,QUIT
        LD   A,B
        AND  RXRDY           ; 文字が届いている？
        JR   Z,WAIT          ; まだなら、もう一度見に行く

        IN   A,(UARTD)       ; 届いた 1 文字を受け取る
        OUT  (UARTD),A       ; そのまま送り返す
        CP   CR              ; Enter（CR）だったら
        JR   NZ,WAIT
        LD   A,LF            ; LF も送って、次の行へ進める
        OUT  (UARTD),A
        JR   WAIT

QUIT:   LD   A,0x03          ; 制御の bit0 = 受信した文字を捨てる、bit1 = Break を消す
        OUT  (UARTS),A
        LD   HL,BYE
        CALL PUTS
        HALT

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

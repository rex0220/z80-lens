import type { SampleProgram } from './types';

export const starCatch: SampleProgram = {
  id: 'star-catch',
  title: { en: 'Star catch (screen and keys)', ja: '流れ星キャッチ（画面とキー）' },
  description: {
    en: 'A small game: press A (the Z key) to start, then move the dish with Left and Right to catch the falling stars. Shows how to draw on the screen (RAM 0xF000-0xF3FF) and read the keys (port 0x20).',
    ja: '小さなゲームです。A（Z キー）で始め、左右のキーで受け皿を動かして、落ちてくる星を受けます。画面（RAM 0xF000〜0xF3FF）に絵を描く方法と、キー（ポート 0x20）の読み方を見られます。',
  },
  recommendedSpeedId: '4mhz',
  usesScreen: true,
  source: `; Star catch (screen and keys)
;
; Open the "Screen and keys" panel, click it, and press A (the Z key) to start.
; Move the dish with Left and Right and catch the falling stars.
; The 7-segment LED shows the score. The LEDs show how many stars you may still
; miss; the game is over when none is lit. Press A to play again. Run it at 4 MHz.
;
; The screen is plain RAM at 0xF000: 16 bytes for each of the 64 rows, and bit 7 of
; a byte is its leftmost dot. Every picture here is 8 x 8 dots and sits on a byte
; boundary, so drawing is "copy 8 bytes, one for each row", starting at
; 0xF000 + row * 16 + column.

KEYS:   EQU  0x20            ; Key port: bit2 = Left, bit3 = Right, bit4 = A (1 = held)
LEDS:   EQU  0x10            ; LED port
TENS:   EQU  0x14            ; 7-segment digits that show the score
ONES:   EQU  0x15
DISHY:  EQU  56              ; Row of the dish (the bottom 8 rows of the screen)
LANDY:  EQU  49              ; A star that gets down to this row is caught or missed
SLOW:   EQU  40              ; Delay for the first star ...
FAST:   EQU  20              ; ... and for the fastest one
REST:   EQU  2               ; Frames the dish rests after it moves one column

DISHX:  EQU  0x4000          ; Variables (RAM): column of the dish (0-15)
STARX:  EQU  0x4001          ; Column of the star (0-15)
STARY:  EQU  0x4002          ; Row of the star
SCORE:  EQU  0x4003          ; Score, in decimal (BCD: 0x25 means 25)
LIVES:  EQU  0x4004          ; LED pattern: 0x07 -> 0x03 -> 0x01 -> 0x00
SPEED:  EQU  0x4005          ; Delay of one frame (SLOW down to FAST)
COOL:   EQU  0x4006          ; Frames left before the dish may move again
SEED:   EQU  0x4007          ; Random number seed

        ORG  0x0000
START:  LD   SP,0x0000       ; Also empties the stack when a game is over
        LD   B,8
        LD   C,24
        LD   DE,STAR
        CALL DRAW            ; A star in the middle means "press A"

WAITA:  LD   HL,SEED
        INC  (HL)            ; How long you wait decides where the stars will fall
        IN   A,(KEYS)
        BIT  4,A             ; A held?
        JR   Z,WAITA

        LD   HL,0xF000       ; New game. Clear the screen: write one 0, then
        LD   DE,0xF001       ; let LDIR copy it forward over the other 1023 bytes
        LD   BC,1023
        LD   (HL),0
        LDIR
        XOR  A
        LD   (SCORE),A
        LD   (COOL),A
        CALL SHOW
        LD   A,0x07          ; Three LEDs: the third miss ends the game
        LD   (LIVES),A
        OUT  (LEDS),A
        LD   A,SLOW
        LD   (SPEED),A
        LD   A,8
        LD   (DISHX),A
        LD   B,A
        LD   C,DISHY
        LD   DE,DISH
        CALL DRAW
        CALL NEW

FRAME:  CALL MOVE            ; One frame: move the dish, drop the star one dot, wait
        CALL FALL
        CALL WAIT
        JR   FRAME

; MOVE: move the dish one column while Left or Right is held.
MOVE:   LD   HL,COOL
        LD   A,(HL)
        OR   A
        JR   Z,MOVE1
        DEC  (HL)            ; It has just moved: rest, so that a tap is one column
        RET
MOVE1:  IN   A,(KEYS)
        AND  0x0C            ; Keep only Left (bit2) and Right (bit3)
        CP   0x0C
        RET  Z               ; Both held: stay (this also holds at the edges)
        LD   C,A             ; C = keys
        LD   A,(DISHX)       ; A = column now
        LD   B,A             ; B = column to move to
        BIT  2,C             ; Left held?
        JR   Z,MOVE2
        OR   A               ; Already at the left edge?
        JR   Z,MOVE2
        DEC  B
MOVE2:  BIT  3,C             ; Right held?
        JR   Z,MOVE3
        CP   15              ; Already at the right edge?
        JR   Z,MOVE3
        INC  B
MOVE3:  CP   B
        RET  Z               ; Not moving
        PUSH AF              ; Keep the old column
        LD   A,B
        LD   (DISHX),A
        LD   C,DISHY
        LD   DE,DISH
        CALL DRAW            ; Draw the dish at the new place first ...
        POP  AF
        LD   B,A
        LD   C,DISHY
        LD   DE,BLANK
        CALL DRAW            ; ... then wipe the old one, so it never disappears
        LD   A,REST
        LD   (COOL),A
        RET

; FALL: move the star one dot down. The top row of the STAR picture is empty,
; so drawing it one dot lower also wipes the row it leaves behind.
FALL:   LD   A,(STARX)
        LD   B,A
        LD   A,(STARY)
        INC  A
        LD   (STARY),A
        LD   C,A
        CP   LANDY
        JR   Z,LAND
        LD   DE,STAR
        JP   DRAW            ; DRAW returns to the caller of FALL

LAND:   DEC  C               ; The star is still drawn one dot higher: wipe it there
        LD   DE,BLANK
        CALL DRAW
        LD   A,(STARX)
        LD   HL,DISHX
        CP   (HL)            ; Is the dish in the same column?
        JR   NZ,MISS
        LD   A,(SCORE)       ; Caught: one more point
        ADD  A,1             ; (ADD, not INC: INC leaves the carry flag DAA reads)
        DAA                  ; Keep the score in decimal: 0x09 + 1 becomes 0x10
        LD   (SCORE),A
        CALL SHOW
        LD   A,(SPEED)       ; The next star falls a little faster
        CP   FAST
        JR   Z,NEW
        DEC  A
        LD   (SPEED),A
        JR   NEW

MISS:   LD   A,(LIVES)
        SRL  A               ; One LED fewer. Z is set when none is left
        LD   (LIVES),A
        OUT  (LEDS),A        ; (LD and OUT leave the flags alone)
        JP   Z,START         ; Game over: back to "press A", with the score kept

; NEW: put a new star at the top. Its column comes from a small random number
; generator: seed = seed * 5 + 1 (this visits all 256 values); column = high 4 bits.
NEW:    LD   A,(SEED)
        LD   B,A
        ADD  A,A
        ADD  A,A             ; A = seed * 4
        ADD  A,B             ; A = seed * 5
        INC  A
        LD   (SEED),A
        RRCA                 ; Bring the high 4 bits down
        RRCA
        RRCA
        RRCA
        AND  0x0F
        LD   (STARX),A
        XOR  A
        LD   (STARY),A
        RET

; SHOW: show SCORE on the two rightmost 7-segment digits.
SHOW:   LD   A,(SCORE)
        RRCA                 ; Tens: the high 4 bits
        RRCA
        RRCA
        RRCA
        CALL SHAPE
        OUT  (TENS),A
        LD   A,(SCORE)       ; Ones: the low 4 bits
        CALL SHAPE
        OUT  (ONES),A
        RET

; SHAPE: A = the 7-segment shape of the number in the low 4 bits of A (0-9).
SHAPE:  AND  0x0F
        LD   E,A
        LD   D,0
        LD   HL,DIGITS
        ADD  HL,DE
        LD   A,(HL)
        RET

; DRAW: copy the 8 x 8 picture at DE to the screen. B = column (0-15), C = row (0-56).
; Destroys A, B, DE, HL.
DRAW:   LD   H,0
        LD   L,C
        ADD  HL,HL
        ADD  HL,HL
        ADD  HL,HL
        ADD  HL,HL           ; HL = row * 16 (16 bytes for each row)
        LD   A,L
        ADD  A,B             ; + column (the low 4 bits of L are 0: no carry)
        LD   L,A
        LD   A,H
        ADD  A,0xF0          ; + 0xF000, the start of the screen
        LD   H,A
        LD   B,8             ; 8 rows
DRAW1:  LD   A,(DE)
        LD   (HL),A
        INC  DE
        LD   A,L             ; One row down: HL = HL + 16
        ADD  A,16
        LD   L,A
        JR   NC,DRAW2
        INC  H
DRAW2:  DJNZ DRAW1
        RET

; WAIT: burn time. One round of the inner loop is about 3,300 T-states, so
; SPEED = 40 makes a frame about 1/30 second at 4 MHz.
WAIT:   LD   A,(SPEED)
        LD   C,A
WAIT1:  LD   B,0             ; 0 makes DJNZ go round 256 times
WAIT2:  DJNZ WAIT2
        DEC  C
        JR   NZ,WAIT1
        RET

; Pictures: one byte for each row, top row first. A 1 bit is a lit dot.
STAR:   DB   0x00,0x10,0x10,0xFE,0x7C,0x38,0x6C,0xC6     ; 5-point star, top row empty
DISH:   DB   0x00,0x00,0x81,0x81,0xC3,0x7E,0x3C,0x00     ; A shallow bowl
BLANK:  DB   0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00

; 7-segment shapes of 0-9 (bit0 = segment a ... bit6 = segment g).
DIGITS: DB   0x3F,0x06,0x5B,0x4F,0x66,0x6D,0x7D,0x07,0x7F,0x6F
`,
};

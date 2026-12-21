import type { SampleProgram } from './types';

export const starCatch: SampleProgram = {
  id: 'star-catch',
  title: { en: 'Star catch (screen and keys)', ja: '流れ星キャッチ（画面とキー）' },
  description: {
    en: 'A small game: press A (the Z key) to start, then move the dish with Left and Right to catch the falling stars. Each landing shows how many stars you have caught out of those that have landed; catches in a row score more, and a miss flashes the screen. The game ends after 10 stars or 3 misses, whichever comes first, and shows the results. Shows how to draw pictures and numbers on the screen (RAM 0xF000-0xF3FF) and read the keys (port 0x20).',
    ja: '小さなゲームです。A（Z キー）で始め、左右のキーで受け皿を動かして、落ちてくる星を受けます。星が着くたびに「受けた数/星の数」を出します。続けて受けるほど点が増え、のがすと画面が光ります。星が 10 個落ちるか、3 つのがすと終わり、結果を出します。画面（RAM 0xF000〜0xF3FF）に絵や数字を描く方法と、キー（ポート 0x20）の読み方を見られます。',
  },
  recommendedSpeedId: '4mhz',
  usesScreen: true,
  source: `; Star catch (screen and keys)
;
; Open the "Screen and keys" panel, click it, and press A (the Z key) to start.
; Move the dish with Left and Right and catch the falling stars. A game is 10
; stars; it ends sooner if you miss 3 of them. Press A to play again. Run it at
; 4 MHz.
;
; - A catch scores 10 points times the number of stars caught in a row: +10,
;   +20, ... up to +90. A miss starts the row again.
; - The 7-segment LED shows the points. The LEDs show how many stars you may
;   still miss.
; - When a star lands, the game stops for a moment. The top of the screen shows
;   "stars caught / stars so far"; a catch shows a sparkle and its points, and a
;   miss flashes the screen. At the end, the screen shows the results.
;
; The screen is plain RAM at 0xF000: 16 bytes for each of the 64 rows, and bit 7 of
; a byte is its leftmost dot. Every picture here is 8 x 8 dots and sits on a byte
; boundary, so drawing is "copy 8 bytes, one for each row", starting at
; 0xF000 + row * 16 + column. Letters and digits are pictures too (FONT).
;
; Where to read:
;   START, FRAME      wait for A, start a game, and the loop of one frame
;   MOVE              move the dish with the keys
;   FALL, LAND        drop the star; count it when it lands
;   CATCH, MISS       points and the effects
;   NEXT, OVER        after the effect: the next star, or the results
;   NEW               a random column for the next star
;   COUNT, NUM, CHAR  draw numbers and letters from the FONT table
;   SHOW              the points on the 7-segment LED
;   DRAW, WIPE, FLIP  draw a picture, clear or invert the screen
;   WAIT, PAUSE       the speed of a frame, and stopping for a moment

KEYS:   EQU  0x20            ; Key port: bit2 = Left, bit3 = Right, bit4 = A (1 = held)
LEDS:   EQU  0x10            ; LED port
THOUS:  EQU  0x12            ; 7-segment digits that show the points, left to right
HUNDS:  EQU  0x13
TENS:   EQU  0x14
ONES:   EQU  0x15
DISHY:  EQU  56              ; Row of the dish (the bottom 8 rows of the screen)
LANDY:  EQU  49              ; A star that gets down to this row is caught or missed
SLOW:   EQU  40              ; Delay of a frame for the first star (about 1/30 second)
STEP:   EQU  2               ; Each catch makes the delay this much shorter
REST:   EQU  2               ; Frames the dish rests after it moves one column
ROUND:  EQU  0x10            ; Stars in one game (BCD: 0x10 means 10)
HOLD:   EQU  10              ; Frames the game stops after a catch
BLINK:  EQU  4               ; Frames each screen state is held after a miss

DISHX:  EQU  0x4000          ; Variables (RAM): column of the dish (0-15)
STARX:  EQU  0x4001          ; Column of the star (0-15)
STARY:  EQU  0x4002          ; Row of the star
COMBO:  EQU  0x4003          ; Stars caught in a row (0-9; it stays at 9)
LIVES:  EQU  0x4004          ; LED pattern: 0x07 -> 0x03 -> 0x01 -> 0x00
SPEED:  EQU  0x4005          ; Delay of one frame (SLOW, then shorter)
COOL:   EQU  0x4006          ; Frames left before the dish may move again
SEED:   EQU  0x4007          ; Random number seed
CAUGHT: EQU  0x4008          ; Stars caught, in decimal (BCD: 0x07 means 7)
STARS:  EQU  0x4009          ; Stars that have landed, in decimal (BCD)
SCORE:  EQU  0x400A          ; Points, 4 digits in BCD: 0x400A = tens and ones,
                             ; 0x400B = thousands and hundreds

SLASH:  EQU  10              ; Characters of FONT after the digits 0-9
PLUS:   EQU  11
LETP:   EQU  12
LETT:   EQU  13

        ORG  0x0000
START:  LD   SP,0x0000
        LD   B,8
        LD   C,24
        LD   DE,STAR
        CALL DRAW            ; A star in the middle means "press A"

WAITA:  LD   HL,SEED
        INC  (HL)            ; How long you wait decides where the stars will fall
        IN   A,(KEYS)
        BIT  4,A             ; A held?
        JR   Z,WAITA

        LD   BC,1023         ; New game. Clear the whole screen
        CALL WIPE
        XOR  A
        LD   (COMBO),A
        LD   (COOL),A
        LD   (CAUGHT),A
        LD   (STARS),A
        LD   (SCORE),A
        LD   (SCORE+1),A
        CALL SHOW            ; 0000 on the 7-segment LED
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
        LD   HL,STARS        ; One more star has landed
        CALL UP
        LD   A,(STARX)
        LD   HL,DISHX
        CP   (HL)            ; Is the dish in the same column?
        JR   NZ,MISS

; CATCH: count the catch and add its points, then show the effect for a moment.
CATCH:  LD   HL,CAUGHT
        CALL UP
        LD   HL,COMBO        ; One more in a row (it stays at 9)
        LD   A,(HL)
        CP   9
        JR   Z,CATCH1
        INC  (HL)
CATCH1: LD   A,(HL)          ; Points = COMBO * 10: in BCD, that is COMBO in the
        RLCA                 ; tens digit, so move it to the high 4 bits
        RLCA
        RLCA
        RLCA
        LD   HL,SCORE        ; SCORE = SCORE + points, 4 digits in BCD:
        ADD  A,(HL)          ; first the tens and ones ...
        DAA
        LD   (HL),A
        INC  HL
        LD   A,(HL)          ; ... then the thousands and hundreds, with the
        ADC  A,0             ; carry from the tens
        DAA
        LD   (HL),A
        CALL SHOW
        LD   A,(SPEED)       ; The next star falls a little faster
        SUB  STEP
        LD   (SPEED),A
        LD   A,0xFF          ; The effect: all eight LEDs on, ...
        OUT  (LEDS),A
        LD   C,0
        CALL COUNT           ; ... "caught/stars" at the top, ...
        LD   A,(DISHX)
        LD   B,A
        LD   C,LANDY-1
        LD   DE,SPARK
        CALL DRAW            ; ... a sparkle just above the dish, ...
        LD   A,(DISHX)       ; ... and the points above it, from one column left
        OR   A               ; of the dish (moved in at the edges of the screen)
        JR   Z,CATCH2
        DEC  A
        CP   14
        JR   C,CATCH2
        LD   A,13
CATCH2: LD   B,A
        LD   C,LANDY-9
        LD   A,PLUS
        CALL CHAR            ; "+",
        LD   A,(COMBO)
        CALL CHAR            ; the tens digit,
        XOR  A
        CALL CHAR            ; and "0"
        LD   B,HOLD
        CALL PAUSE
        JR   NEXT

; MISS: one LED fewer and the row of catches starts again, then the effect.
MISS:   XOR  A
        LD   (COMBO),A
        LD   A,(LIVES)
        SRL  A               ; One LED fewer
        LD   (LIVES),A
        LD   C,0
        CALL COUNT           ; The effect: "caught/stars" at the top, ...
        LD   A,(STARX)
        LD   B,A
        LD   C,LANDY-1
        LD   DE,BROKEN
        CALL DRAW            ; ... a broken star where it landed, ...
        LD   B,4             ; ... and FLIP four times: the screen goes inverted,
MISS1:  PUSH BC              ; back, inverted, back. The lost LED is off while
                             ; the screen is inverted
        CALL FLIP
        POP  BC
        LD   A,(LIVES)       ; A = the LEDs after the miss
        BIT  0,B             ; B = 4, 3, 2, 1: is the screen back to normal?
        JR   Z,MISS2
        SCF                  ; Yes: show the LEDs before the miss
        RLA                  ; (one more LED: A * 2 + 1)
MISS2:  OUT  (LEDS),A
        PUSH BC
        LD   B,BLINK
        CALL PAUSE
        POP  BC
        DJNZ MISS1

; NEXT: after the effect. Put the LEDs back and clear everything above the dish
; (only the effect is there now), then end the game or drop the next star.
NEXT:   LD   A,(LIVES)
        OUT  (LEDS),A
        LD   BC,DISHY*16-1   ; The bytes of the rows above the dish, less one
        CALL WIPE
        LD   A,(LIVES)
        OR   A               ; No LED left?
        JR   Z,OVER
        LD   A,(STARS)
        CP   ROUND           ; All the stars of the game?
        JR   Z,OVER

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

; OVER: the game is over. Show the results and wait for A.
OVER:   LD   SP,0x0000       ; We came here from inside FALL: empty the stack
        LD   BC,1023
        CALL WIPE
        LD   C,16
        CALL COUNT           ; "caught/stars" in row 16, ...
        LD   B,5
        LD   C,32
        LD   A,LETP
        CALL CHAR
        LD   A,LETT
        CALL CHAR
        LD   A,(SCORE+1)
        CALL NUM
        LD   A,(SCORE)
        CALL NUM             ; ... and "PT" with the points in row 32
        JP   WAITA           ; The 7-segment LED and the LEDs stay as they are

; UP: add 1 to the decimal (BCD) number at HL.
UP:     LD   A,(HL)
        ADD  A,1             ; (ADD, not INC: INC leaves the carry flag DAA reads)
        DAA                  ; Keep it in decimal: 0x09 + 1 becomes 0x10
        LD   (HL),A
        RET

; COUNT: draw "star, CAUGHT, /, STARS" (6 characters) in columns 5-10 of row C.
COUNT:  LD   B,5
        LD   DE,STAR
        CALL PUT
        LD   A,(CAUGHT)
        CALL NUM
        LD   A,SLASH
        CALL CHAR
        LD   A,(STARS)       ; (NUM follows)

; NUM: draw the two-digit BCD number in A at column B, row C.
NUM:    PUSH AF
        RRCA                 ; The tens: the high 4 bits
        RRCA
        RRCA
        RRCA
        AND  0x0F
        CALL CHAR
        POP  AF
        AND  0x0F            ; The ones: the low 4 bits (CHAR follows)

; CHAR: draw character A of FONT at column B, row C. Character n is the 8 bytes
; at FONT + n * 8.
CHAR:   LD   L,A
        LD   H,0
        ADD  HL,HL
        ADD  HL,HL
        ADD  HL,HL           ; HL = A * 8
        LD   DE,FONT
        ADD  HL,DE
        EX   DE,HL           ; DE = the picture of the character (PUT follows)

; PUT: draw the picture at DE at column B, row C, then move B one column right.
; COUNT, NUM, CHAR and PUT keep C, so they can draw a line one after another.
PUT:    PUSH BC
        CALL DRAW
        POP  BC
        INC  B
        RET

; SHOW: show SCORE (4 digits) on the 7-segment digits.
SHOW:   LD   A,(SCORE+1)     ; Thousands: the high 4 bits of the high byte
        CALL UPPER
        OUT  (THOUS),A
        LD   A,(SCORE+1)     ; Hundreds: its low 4 bits
        CALL SHAPE
        OUT  (HUNDS),A
        LD   A,(SCORE)       ; Tens and ones: the same with the low byte
        CALL UPPER
        OUT  (TENS),A
        LD   A,(SCORE)
        CALL SHAPE
        OUT  (ONES),A
        RET

; UPPER: like SHAPE, for the number in the high 4 bits of A.
UPPER:  RRCA
        RRCA
        RRCA
        RRCA                 ; (SHAPE follows)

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

; WIPE: clear BC + 1 bytes from the start of the screen: write one 0, then let
; LDIR copy it forward over the others. Destroys BC, DE, HL.
WIPE:   LD   HL,0xF000
        LD   DE,0xF001
        LD   (HL),0
        LDIR
        RET

; FLIP: invert the whole screen: every lit dot goes dark and every dark dot
; lights. Doing it twice puts the screen back. Destroys A, BC, HL.
FLIP:   LD   HL,0xF000
        LD   BC,1024
FLIP1:  LD   A,(HL)
        CPL
        LD   (HL),A
        INC  HL
        DEC  BC
        LD   A,B
        OR   C
        JR   NZ,FLIP1
        RET

; WAIT: burn one frame's time. One round of the inner loop is about 3,300 T-states,
; so SPEED = 40 makes a frame about 1/30 second at 4 MHz.
WAIT:   LD   A,(SPEED)
        LD   C,A
DELAY:  LD   B,0             ; C rounds. 0 makes DJNZ go round 256 times
WAIT2:  DJNZ WAIT2
        DEC  C
        JR   NZ,DELAY
        RET

; PAUSE: stop for B frames, each as long as a frame of the first star (SLOW),
; however fast the game is now. The keys are not read. Destroys B.
PAUSE:  PUSH BC
        LD   C,SLOW
        CALL DELAY
        POP  BC
        DJNZ PAUSE
        RET

; Pictures: one byte for each row, top row first. A 1 bit is a lit dot.
STAR:   DB   0x00,0x10,0x10,0xFE,0x7C,0x38,0x6C,0xC6     ; 5-point star, top row empty
DISH:   DB   0x00,0x00,0x81,0x81,0xC3,0x7E,0x3C,0x00     ; A shallow bowl
BLANK:  DB   0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00
SPARK:  DB   0x00,0x92,0x54,0x38,0xFE,0x38,0x54,0x92     ; A sparkle (a catch)
BROKEN: DB   0x00,0x00,0x00,0x00,0x44,0x10,0x82,0xEE     ; Pieces of a star (a miss)

; FONT: characters 0-13, 8 bytes each: the digits 0-9, then "/", "+", "P", "T".
FONT:   DB   0x38,0x44,0x44,0x44,0x44,0x44,0x38,0x00     ; 0
        DB   0x10,0x30,0x10,0x10,0x10,0x10,0x38,0x00     ; 1
        DB   0x38,0x44,0x04,0x08,0x10,0x20,0x7C,0x00     ; 2
        DB   0x78,0x04,0x04,0x38,0x04,0x04,0x78,0x00     ; 3
        DB   0x08,0x18,0x28,0x48,0x7C,0x08,0x08,0x00     ; 4
        DB   0x7C,0x40,0x78,0x04,0x04,0x44,0x38,0x00     ; 5
        DB   0x18,0x20,0x40,0x78,0x44,0x44,0x38,0x00     ; 6
        DB   0x7C,0x04,0x08,0x10,0x20,0x20,0x20,0x00     ; 7
        DB   0x38,0x44,0x44,0x38,0x44,0x44,0x38,0x00     ; 8
        DB   0x38,0x44,0x44,0x3C,0x04,0x08,0x30,0x00     ; 9
        DB   0x04,0x08,0x08,0x10,0x20,0x20,0x40,0x00     ; 10 = "/"
        DB   0x00,0x10,0x10,0x7C,0x10,0x10,0x00,0x00     ; 11 = "+"
        DB   0x78,0x44,0x44,0x78,0x40,0x40,0x40,0x00     ; 12 = "P"
        DB   0x7C,0x10,0x10,0x10,0x10,0x10,0x10,0x00     ; 13 = "T"

; 7-segment shapes of 0-9 (bit0 = segment a ... bit6 = segment g).
DIGITS: DB   0x3F,0x06,0x5B,0x4F,0x66,0x6D,0x7D,0x07,0x7F,0x6F
`,
};

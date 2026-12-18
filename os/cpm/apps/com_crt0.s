; SPDX-License-Identifier: MIT
;
; .COM のプログラム（C。SDCC）の起動コード（アセンブラは SDCC の sdasz80）。
;
; この .rel を、リンクの先頭に渡す。_CODE の先頭（--code-loc。0x0100）が、プログラムの入口になる。
; 変数（_DATA）は、コードと定数のすぐ後ろに続く（Makefile の --data-loc 0。.COM のファイルには入らない。
; 起動のときに 0 にする）。
; 初めの値を持つ書き換える変数は、使えない（値を写す処理を、置いていない）。
;
;   1. スタックを、TPA の上の端（0x0006 の値）から下へ取る（CCP が渡すスタックは小さい）
;   2. 変数を 0 にする
;   3. main() を呼ぶ。戻ったら、ウォームブート（JP 0）で終わる

	.module	com_crt0

	.globl	_main
	.globl	s__DATA
	.globl	l__DATA

PAGE0_WBOOT	= 0x0000		; JP ウォームブート
PAGE0_BDOS	= 0x0005		; JP BDOS（0x0006 の値が、TPA の上の端）

	.area	_CODE

start:
	ld	sp, (PAGE0_BDOS + 1)
	ld	hl, #s__DATA
	ld	bc, #l__DATA
clear_data:
	ld	a, b
	or	a, c
	jr	z, data_cleared
	ld	(hl), #0x00
	inc	hl
	dec	bc
	jr	clear_data
data_cleared:
	call	_main
	jp	PAGE0_WBOOT

;; u8 bdos(u8 function, u16 argument) — BDOS を呼ぶ（C = 番号、DE = 引数。戻りは A）。
;; SDCC の決まりでは、function が A、argument が DE に入って来る。IX は、呼ばれた側が守る決まりなので、
;; BDOS が壊しても困らないように、ここで守る。
_bdos::
	push	ix
	ld	c, a
	call	PAGE0_BDOS
	pop	ix
	ret

;; SDCC が、コードを小さくするときに呼ぶ助け（--nostdlib なので、ここに置く）。
___sdcc_enter_ix::
	pop	hl
	push	ix
	ld	ix, #0
	add	ix, sp
	jp	(hl)

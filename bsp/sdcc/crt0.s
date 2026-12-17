; SPDX-License-Identifier: MIT
;
; Z80 Lens の SDCC 用の起動コード（アセンブラは SDCC の sdasz80）。
;
; 0x0000 から始まる: 割り込みを禁じ、スタックを RAM の終わりに置き、大域変数を用意して main を呼ぶ。
; main から戻ったら、割り込みを禁じたまま HALT で止まる。
;
; 領域は、下の「領域の並び」の順に置かれる（リンクのときに、この .rel を先頭に渡す）。
;   ROM: _HEADER（0x0000 の起動）、_CODE（--code-loc 0x0100 から）、_HOME、_INITIALIZER、_GSINIT、_GSFINAL
;   RAM: _DATA（--data-loc 0x4000 から）、_INITIALIZED、_BSEG、_BSS、_HEAP
; 割り込みの入口（0x0038・0x0066）は持たない。0x0100 より前は、後で入口を置けるように空けておく。
; DI が止めるのは、マスクできる割り込みだけ（NMI は止まらない。NMI を使うなら、0x0066 に RETN で戻る処理を置く）。

	.module	crt0
	.globl	_main
	.globl	s__DATA
	.globl	l__DATA
	.globl	s__INITIALIZER
	.globl	l__INITIALIZER
	.globl	s__INITIALIZED

	.area	_HEADER (ABS)
	.org	0x0000
start:
	di
	ld	sp, #0x0000		; 最初に積む 2 バイトは 0xFFFF・0xFFFE（RAM の終わり）
	call	gsinit
	call	_main
	di
stop:
	halt
	jr	stop			; NMI の処理（0x0066 に置いたとき）が RETN で戻っても、止まったままにする

	;; 領域の並び
	.area	_CODE
	.area	_HOME
	.area	_INITIALIZER
	.area	_GSINIT
	.area	_GSFINAL

	.area	_DATA
	.area	_INITIALIZED
	.area	_BSEG
	.area	_BSS
	.area	_HEAP

	.area	_GSINIT
gsinit::
	;; 初期値の無い大域変数（_DATA）を 0 にする
	ld	bc, #l__DATA
	ld	a, b
	or	a, c
	jr	z, copy_initialized
	ld	hl, #s__DATA
	ld	(hl), #0x00
	dec	bc
	ld	a, b
	or	a, c
	jr	z, copy_initialized
	ld	d, h
	ld	e, l
	inc	de
	ldir				; 0 にした 1 バイト目を、後ろへ順に写す
copy_initialized:
	;; 初期値つきの大域変数を、ROM（_INITIALIZER）から RAM（_INITIALIZED）へ写す
	ld	bc, #l__INITIALIZER
	ld	a, b
	or	a, c
	jr	z, gsinit_compiler
	ld	hl, #s__INITIALIZER
	ld	de, #s__INITIALIZED
	ldir
gsinit_compiler:
	;; この後ろに、コンパイラが _GSINIT に置いた初期化が続き、_GSFINAL の ret で戻る

	.area	_GSFINAL
	ret

; SPDX-License-Identifier: MIT
;
; Z80 Lens DOS の入口（アセンブラは SDCC の sdasz80）。
;
; Z80 Lens の CP/M モードのための、CP/M 2.2 互換の小さな OS。このプロジェクトのために新しく書いた。
; 合わせているのは、外から見える決まり（ページ 0 の並び、BDOS の番号と引数、BIOS の入口の並び）だけ。
;
; この .rel を、リンクの先頭に渡す。_CODE の先頭（--code-loc。0xD000）が、次の並びになる:
;   +0x00  JP  BDOS の入口     0x0005 の JP の行き先。0x0006 の値（= ここ）が、TPA の上の端
;   +0x03  JP  …（17 個）      BIOS の入口の並び。先頭がコールドブート（ホストが置く入口）
; 続けて、BIOS・BDOS・CCP のコードと定数。変数（_DATA）は --data-loc から。スタックは 0xFFFF から下へ。
;
; C の関数の呼び方は、SDCC の今の決まり（__sdcccall(1)）:
;   8 ビットの引数 1 つは A、16 ビットの引数 1 つは HL。（8 ビット, 16 ビット）は A と DE。
;   戻り値は、8 ビットが A、16 ビットが DE。IX は呼ばれた側が守る。ほかは壊してよい。

	.module	head

	.globl	_os_cold
	.globl	_os_warm
	.globl	_ccp
	.globl	_bdos
	.globl	s__DATA
	.globl	l__DATA

; ---- ボードのポート ----
UART_DATA	= 0x00
UART_STATUS	= 0x01
UART_RX_READY	= 0x01			; ステータスの bit0: 受信あり
UART_TX_READY	= 0x02			; ステータスの bit1: 送信できる
DISK_DRIVE	= 0x30
DISK_TRACK	= 0x31
DISK_SECTOR	= 0x32
DISK_COMMAND	= 0x33			; 書くとコマンド、読むとステータス
DISK_DATA	= 0x34

DISK_REWIND	= 0x00
DISK_READ	= 0x01
DISK_WRITE	= 0x02
DISK_ACK	= 0x03
DISK_ERROR	= 0x01			; ステータスの bit0: 直前のコマンドが誤り
DISK_CHANGED	= 0x80			; ステータスの bit7: 選んだドライブのディスクを、ホストが入れ替えた

SECTOR_SIZE	= 128

; ---- ページ 0 ----
PAGE0_WBOOT	= 0x0000		; JP ウォームブート
PAGE0_IOBYTE	= 0x0003
PAGE0_DRIVE	= 0x0004		; 今のドライブ
PAGE0_BDOS	= 0x0005		; JP BDOS
TPA_START	= 0x0100

STACK_TOP	= 0x0000		; 最初に積む 2 バイトは 0xFFFF・0xFFFE

	;; 領域の並び（コードと定数、続けて変数）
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

	.area	_CODE

; ---------------------------------------------------------------------------
; 決まった番地の入口
; ---------------------------------------------------------------------------
_os_base::
	jp	bdos_entry		; +0x00

_bios_table::
	jp	boot			; +0x03  コールドブート
bios_wboot:
	jp	wboot			; +0x06  ウォームブート（0x0001 の値が、ここ）
	jp	bios_const		; +0x09  コンソールの状態
	jp	_con_in			; +0x0C  コンソールの入力
	jp	bios_conout		; +0x0F  コンソールの出力
	jp	bios_nothing		; +0x12  リスト（何もしない）
	jp	bios_nothing		; +0x15  パンチ（何もしない）
	jp	bios_reader		; +0x18  リーダー（0x1A を返す）
	jp	bios_home		; +0x1B  トラック 0 へ
	jp	bios_seldsk		; +0x1E  ドライブを選ぶ
	jp	bios_settrk		; +0x21  トラックを選ぶ
	jp	bios_setsec		; +0x24  セクタを選ぶ
	jp	bios_setdma		; +0x27  読み書きの番地
	jp	bios_read		; +0x2A  セクタを読む
	jp	bios_write		; +0x2D  セクタを書く
	jp	bios_listst		; +0x30  リストの状態（0）
	jp	bios_sectran		; +0x33  セクタの入れ替え

; ---------------------------------------------------------------------------
; 起動
; ---------------------------------------------------------------------------

;; コールドブート: 変数を 0 にして、挨拶を出し、ウォームブートへ続く。
boot:
	di
	ld	sp, #STACK_TOP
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
	xor	a, a
	ld	(PAGE0_IOBYTE), a
	ld	(PAGE0_DRIVE), a
	call	_os_cold
	;; ウォームブートへ続く

;; ウォームブート: ページ 0 の入口を作り直し、ディスクを選び直して、CCP へ。
wboot:
	di
	ld	sp, #STACK_TOP
	ld	a, #0xC3		; JP
	ld	(PAGE0_WBOOT), a
	ld	(PAGE0_BDOS), a
	ld	hl, #bios_wboot
	ld	(PAGE0_WBOOT + 1), hl
	ld	hl, #_os_base
	ld	(PAGE0_BDOS + 1), hl
	call	_os_warm
	;; CCP へ続く

;; CCP を、空のスタックから始める（プログラムが RET で戻ったときも、ここ）。CCP は戻らない。
ccp_start:
	ld	sp, #STACK_TOP
	call	_ccp
	jr	ccp_start

;; void warm_boot(void) — C から呼ぶ。戻らない。
_warm_boot::
	jp	wboot

;; void run_program(void) — 0x0100 のプログラムを呼ぶ。戻らない。
;; プログラムには、小さなスタック（戻り先を 1 つ積んである）を渡す。RET で戻ると、CCP を始め直す。
_run_program::
	ld	sp, #program_stack_top
	ld	hl, #ccp_start
	push	hl
	jp	TPA_START

; ---------------------------------------------------------------------------
; BDOS の入口（CALL 0x0005。C = 番号、DE = 引数。戻りは A = L、B = H）
; ---------------------------------------------------------------------------
bdos_entry:
	ld	(caller_sp), sp
	ld	sp, #STACK_TOP
	push	ix
	push	iy
	ld	a, c
	call	_bdos			; u16 bdos(u8 function, u16 argument)
	pop	iy
	pop	ix
	ex	de, hl
	ld	sp, (caller_sp)
	ld	a, l
	ld	b, h
	ret

; ---------------------------------------------------------------------------
; コンソール（UART）
; ---------------------------------------------------------------------------

;; u8 con_status(void) — 入力があれば 0xFF、無ければ 0x00。
_con_status::
bios_const:
	in	a, (UART_STATUS)
	and	a, #UART_RX_READY
	ret	z
	ld	a, #0xFF
	ret

;; u8 con_in(void) — 1 文字を待って読む。
_con_in::
	in	a, (UART_STATUS)
	and	a, #UART_RX_READY
	jr	z, _con_in
_con_in_end::
	in	a, (UART_DATA)
	ret

;; void con_out(u8 character) — 1 文字を出す（送信できるまで待つ）。
bios_conout:
	ld	a, c
_con_out::
	ld	b, a
con_out_wait:
	in	a, (UART_STATUS)
	and	a, #UART_TX_READY
	jr	z, con_out_wait
	ld	a, b
	out	(UART_DATA), a
	ret

bios_reader:
	ld	a, #0x1A
	ret

bios_listst:
	xor	a, a
bios_nothing:
	ret

; ---------------------------------------------------------------------------
; ディスク
; ---------------------------------------------------------------------------

;; void disk_select(u8 drive)
_disk_select::
	out	(DISK_DRIVE), a
	ret

;; void disk_set_track(u8 track)
_disk_set_track::
	out	(DISK_TRACK), a
	ret

;; void disk_set_sector(u8 sector)
_disk_set_sector::
	out	(DISK_SECTOR), a
	ret

;; u8 disk_read(u8 *address) — 選んだセクタを address へ読む。戻りは 0、誤りなら 1。
_disk_read::
	ld	a, #DISK_READ
	out	(DISK_COMMAND), a
	in	a, (DISK_COMMAND)
	and	a, #DISK_ERROR
	ret	nz
	ld	bc, #(SECTOR_SIZE * 256 + DISK_DATA)
	inir				; A は 0 のまま（INIR は A を変えない）
	ret

;; u8 disk_write(u8 *address) — address からの 128 バイトを、選んだセクタへ書く。戻りは 0、誤りなら 1。
_disk_write::
	xor	a, a			; DISK_REWIND
	out	(DISK_COMMAND), a
	ld	bc, #(SECTOR_SIZE * 256 + DISK_DATA)
	otir
	ld	a, #DISK_WRITE
	out	(DISK_COMMAND), a
	in	a, (DISK_COMMAND)
	and	a, #DISK_ERROR
	ret

;; u8 disk_changed(void) — 選んだドライブのディスクを、ホストが入れ替えたか（0 でなければ、入れ替えた）。
_disk_changed::
	in	a, (DISK_COMMAND)
	and	a, #DISK_CHANGED
	ret

;; void disk_acknowledge(void) — 選んだドライブの「入れ替わった」の印を消す。
_disk_acknowledge::
	ld	a, #DISK_ACK
	out	(DISK_COMMAND), a
	ret

; ---- BIOS の入口（CP/M 2.2 のレジスタの決まり）。OS 自身は、上の C 向けの関数を使う ----

bios_home:
	ld	c, #0
bios_settrk:
	ld	a, c
	jr	_disk_set_track

bios_setsec:
	ld	a, c
	jr	_disk_set_sector

;; C = ドライブ。戻りは HL = ディスクの表（DPH）の番地。無いドライブなら 0。
bios_seldsk:
	ld	hl, #0x0000
	ld	a, c
	cp	a, #2
	ret	nc
	out	(DISK_DRIVE), a
	ld	hl, #dph_a
	or	a, a
	ret	z
	ld	hl, #dph_b
	ret

bios_setdma:
	ld	(bios_dma), bc
	ret

bios_read:
	ld	hl, (bios_dma)
	jr	_disk_read

bios_write:
	ld	hl, (bios_dma)
	jr	_disk_write

;; BC = トラックの中の何番目か（0〜25）、DE = 入れ替えの表。戻りは HL = セクタの番号。
bios_sectran:
	ex	de, hl
	add	hl, bc
	ld	l, (hl)
	ld	h, #0
	ret

; ---------------------------------------------------------------------------
; SDCC が、コードを小さくするときに呼ぶ助け（--nostdlib なので、ここに置く）
; ---------------------------------------------------------------------------
___sdcc_enter_ix::
	pop	hl
	push	ix
	ld	ix, #0
	add	ix, sp
	jp	(hl)

; ---------------------------------------------------------------------------
; 定数: ディスクの形（8 インチ・片面・単密度）
; ---------------------------------------------------------------------------

;; セクタの入れ替えの表（スキュー 6）。トラックの中の n 番目のレコードが入る、セクタの番号。
_skew_table::
	.db	1, 7, 13, 19, 25, 5, 11, 17, 23, 3, 9, 15, 21
	.db	2, 8, 14, 20, 26, 6, 12, 18, 24, 4, 10, 16, 22

;; ディスクの形の表（DPB）。CP/M 2.2 の並び。
dpb:
	.dw	26			; 1 トラックのセクタの数
	.db	3			; ブロックのシフト（1 KB）
	.db	7			; ブロックのマスク
	.db	0			; 件のマスク
	.dw	242			; ブロックの数 − 1
	.dw	63			; ディレクトリの件の数 − 1
	.db	0xC0, 0x00		; ディレクトリのブロック（先頭の 2 つ）
	.dw	16			; ディレクトリの検査のバイト数
	.dw	2			; 予約のトラックの数

;; ドライブごとの表（DPH）。CP/M 2.2 の並び。
dph_a:
	.dw	_skew_table, 0, 0, 0
	.dw	dir_buffer, dpb, check_a, allocation
dph_b:
	.dw	_skew_table, 0, 0, 0
	.dw	dir_buffer, dpb, check_b, allocation + 31

; ---------------------------------------------------------------------------
; 変数
; ---------------------------------------------------------------------------
	.area	_DATA

caller_sp:
	.ds	2			; BDOS を呼んだ側のスタック
bios_dma:
	.ds	2			; BIOS の読み書きの番地
check_a:
	.ds	16			; ディレクトリの検査の場所（この OS は使わない。表が指す先として置く）
check_b:
	.ds	16
	.ds	64			; プログラムに渡すスタック
program_stack_top:
dir_buffer:
	.ds	128			; ディレクトリのセクタの置き場（ステップ 4 で、BDOS のファイルの機能が使う）
allocation:
	.ds	62			; ブロックの割り当てのビット（ドライブごとに 31 バイト）

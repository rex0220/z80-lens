# SPDX-License-Identifier: MIT
#
# Z80 Lens DOS（CP/M 2.2 互換の小さな OS）を、SDCC（4.2 以降）で組み立てる。
#
#   make         build/ の下に、OS のイメージ（zlos.ihx）、記号の一覧（zlos.noi）、ソースの検査の値（zlos.cksum）を作る
#   make clean   途中のファイル（obj/）を消す（build/ の下は残す）
#
# メモリ: コードと定数は OS_BASE（0xD000）から、変数は OS_DATA（0xF800）から、スタックは 0xFFFF から下へ。
# 0x0006 の値（TPA の上の端）が OS_BASE になる。OS_BASE を変えたら、src/bdos.c の挨拶の「51K TPA」も直す。
# SDCC のライブラリは使わない（--nostdlib。足りない関数があれば、リンクで誤りになる）。
# src/head.rel を、リンクの先頭に渡す（決まった番地の入口が、コードの先頭に来るように）。

SDCC ?= sdcc
SDAS ?= sdasz80

OS_BASE := 0xD000
OS_DATA := 0xF800

CFLAGS := -mz80 --opt-code-size -Isrc
LDFLAGS := -mz80 --no-std-crt0 --nostdlib --code-loc $(OS_BASE) --data-loc $(OS_DATA)

OS_OBJECTS := obj/head.rel obj/bdos.rel obj/bdos_file.rel obj/ccp.rel

# ビルド済みが、どのソースから作ったものかを残す（build/zlos.cksum。POSIX の cksum の値）。
# ソースを直して make し忘れると、テスト（tests/os/files.test.ts）が、値の違いで見つける。
OS_SOURCES := Makefile src/head.s src/os.h src/bdos.c src/bdos_file.c src/ccp.c

.PHONY: all clean

all: build/zlos.ihx

obj:
	mkdir -p obj

obj/head.rel: src/head.s Makefile | obj
	$(SDAS) -plosgffw $@ $<

obj/%.rel: src/%.c src/os.h Makefile | obj
	$(SDCC) $(CFLAGS) -c $< -o $@

# リンクは obj/ の下で行い、イメージと記号の一覧だけを build/ に写す。
build/zlos.ihx: $(OS_OBJECTS)
	$(SDCC) $(LDFLAGS) -o obj/zlos.ihx $(OS_OBJECTS)
	mkdir -p build
	cp obj/zlos.ihx build/zlos.ihx
	cp obj/zlos.noi build/zlos.noi
	cksum $(OS_SOURCES) > build/zlos.cksum

clean:
	rm -rf ./obj

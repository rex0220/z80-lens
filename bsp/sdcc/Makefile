# SPDX-License-Identifier: MIT
#
# Z80 Lens の SDCC の最小 BSP（SDCC 4.2 以降）。
#
#   make         examples/ のサンプルを .ihx にする
#   make clean   途中のファイルを消す（.ihx は残す）
#
# メモリ: コードは ROM の 0x0100 から（0x0000 は起動コード）、大域変数は RAM の 0x4000 から。
# サンプルは SDCC のライブラリを使わずに作る（--nostdlib。足りない関数があれば、リンクで誤りになる）。

SDCC ?= sdcc
SDAS ?= sdasz80

CFLAGS := -mz80 -I.
LDFLAGS := -mz80 --no-std-crt0 --nostdlib --code-loc 0x0100 --data-loc 0x4000

EXAMPLES := examples/hello.ihx examples/counter.ihx

.PHONY: all clean
.SECONDARY:

all: $(EXAMPLES)

crt0.rel: crt0.s
	$(SDAS) -plosgffw $@ $<

z80lens.rel: z80lens.c z80lens.h
	$(SDCC) $(CFLAGS) -c $< -o $@

examples/%.rel: examples/%.c z80lens.h
	$(SDCC) $(CFLAGS) -c $< -o $@

# 起動コードを先頭に渡す（領域の並びを、起動コードが決める）。
examples/%.ihx: crt0.rel z80lens.rel examples/%.rel
	$(SDCC) $(LDFLAGS) -o $@ crt0.rel z80lens.rel examples/$*.rel

clean:
	rm -f *.rel *.lst *.sym *.asm *.rst \
	      examples/*.rel examples/*.lst examples/*.sym examples/*.asm examples/*.rst \
	      examples/*.map examples/*.noi examples/*.lk examples/*.mem examples/*.cdb examples/*.adb

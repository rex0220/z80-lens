# SPDX-License-Identifier: MIT
#
# Z80 Lens の SDCC の最小 BSP（SDCC 4.2 以降）。
#
#   make         examples/ のサンプルを .ihx にする
#   make clean   途中のファイルを消す（.ihx・サンプルの .noi と、手で書いたアセンブリは残す）
#
# メモリ: コードは ROM の 0x0100 から（0x0000 は起動コード）、大域変数は RAM の 0x4000 から。
# サンプルは SDCC のライブラリを使わずに作る（--nostdlib。足りない関数があれば、リンクで誤りになる）。

SDCC ?= sdcc
SDAS ?= sdasz80

CFLAGS := -mz80 -I.
LDFLAGS := -mz80 --no-std-crt0 --nostdlib --code-loc 0x0100 --data-loc 0x4000

EXAMPLES := examples/hello.ihx examples/counter.ihx examples/sketch.ihx

# 画面（VRAM）の関数を使うサンプル。これらだけに z80lens_vram.rel をリンクする（ほかのサンプルの .ihx を変えない）。
VRAM_EXAMPLES := examples/sketch.ihx

# リンカの記号の一覧（.noi）のうち、残すもの。サンプルのものは .ihx と一緒にリポジトリに入れる（テストが関数の番地を読む）。
KEPT_NOI := $(EXAMPLES:.ihx=.noi)

.PHONY: all clean
.SECONDARY:

all: $(EXAMPLES)

crt0.rel: crt0.s
	$(SDAS) -plosgffw $@ $<

z80lens.rel: z80lens.c z80lens.h
	$(SDCC) $(CFLAGS) -c $< -o $@

z80lens_vram.rel: z80lens_vram.c z80lens.h
	$(SDCC) $(CFLAGS) -c $< -o $@

$(VRAM_EXAMPLES): VRAM_REL := z80lens_vram.rel
$(VRAM_EXAMPLES): z80lens_vram.rel

examples/%.rel: examples/%.c z80lens.h
	$(SDCC) $(CFLAGS) -c $< -o $@

# 起動コードを先頭に渡す（領域の並びを、起動コードが決める）。
# リンカは ROM の終わりを確かめないので、HEX が 0x3FFF までに入っているかを確かめ、越えたら .ihx を消す。
examples/%.ihx: crt0.rel z80lens.rel examples/%.rel
	$(SDCC) $(LDFLAGS) -o $@ crt0.rel z80lens.rel $(VRAM_REL) examples/$*.rel
	@awk -f check-rom.awk $@ || { rm -f $@; exit 1; }

# アセンブリ（.asm）は、SDCC が C から作ったもの（同じ名前の .c があるもの）だけを消す（手で書いた .asm・.s は消さない）。
# .noi は、KEPT_NOI のほかを消す。ファイルの名前は make の単語の並びに直さず、シェルで 1 つずつ扱う
# （名前に空白があっても、分かれて別のファイルを消さない）。
# このフォルダーの名前には ./ を付ける（- で始まる名前を、rm のオプションとして読ませない）。
# 消せないもの（同じ名前のフォルダーなど）があれば、そこで止まる（失敗を隠さない）。
clean:
	rm -f ./*.rel ./*.lst ./*.sym ./*.rst ./z80lens.asm ./z80lens_vram.asm \
	      examples/*.rel examples/*.lst examples/*.sym examples/*.rst \
	      examples/*.map examples/*.lk examples/*.mem examples/*.cdb examples/*.adb
	@for source in examples/*.c; do \
	    [ -f "$$source" ] || continue; \
	    rm -f "$${source%.c}.asm" || exit 1; \
	done
	@for symbols in examples/*.noi; do \
	    case " $(KEPT_NOI) " in \
	        *" $$symbols "*) ;; \
	        *) rm -f "$$symbols" || exit 1 ;; \
	    esac; \
	done

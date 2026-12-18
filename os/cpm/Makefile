# SPDX-License-Identifier: MIT
#
# Z80 Lens DOS（CP/M 2.2 互換の小さな OS）と、サンプルの .COM を、SDCC（4.2 以降）で組み立てる。
#
#   make         build/ の下に、次を作る
#                  zlos.ihx・zlos.noi   OS のイメージと、記号の一覧
#                  hello.ihx・copy.ihx  サンプルのプログラム（0x0100 から。初期ディスクに入れるときに .COM にする）
#                  hello.noi・copy.noi  サンプルの記号の一覧
#                  sources.cksum        ビルド済みの元になった、ソースの検査の値
#   make clean   途中のファイル（obj/）を消す（build/ の下は残す）
#
# メモリ: コードと定数は OS_BASE（0xD000）から、変数は OS_DATA（0xF800）から、スタックは 0xFFFF から下へ。
# 0x0006 の値（TPA の上の端）が OS_BASE になる。OS_BASE を変えたら、src/bdos.c の挨拶の「51K TPA」も直す。
# SDCC のライブラリは使わない（--nostdlib。足りない関数があれば、リンクで誤りになる）。
# src/head.rel を、リンクの先頭に渡す（決まった番地の入口が、コードの先頭に来るように）。
#
# サンプルの .COM（apps/）: コードと定数は 0x0100 から。変数は、そのすぐ後ろに続く（--data-loc 0）。
# apps/com_crt0.rel を、リンクの先頭に渡す（プログラムの入口が 0x0100 に来るように）。

SDCC ?= sdcc
SDAS ?= sdasz80

OS_BASE := 0xD000
OS_DATA := 0xF800

CFLAGS := -mz80 --opt-code-size -Isrc
LDFLAGS := -mz80 --no-std-crt0 --nostdlib --code-loc $(OS_BASE) --data-loc $(OS_DATA)

OS_OBJECTS := obj/head.rel obj/bdos.rel obj/bdos_file.rel obj/ccp.rel

APP_BASE := 0x0100
APP_CFLAGS := -mz80 --opt-code-size -Iapps
APP_LDFLAGS := -mz80 --no-std-crt0 --nostdlib --code-loc $(APP_BASE) --data-loc 0
APPS := build/hello.ihx build/copy.ihx
# build/ に作るもののすべて（イメージと、記号の一覧）。
BUILT := build/zlos.ihx build/zlos.noi $(APPS) $(APPS:.ihx=.noi)

# ビルド済みが、どのソースから作ったものかを残す（build/sources.cksum。POSIX の cksum の値）。
# ソースを直して make し忘れると、テスト（tests/os/files.test.ts）が、値の違いで見つける。
SOURCES := Makefile src/head.s src/os.h src/bdos.c src/bdos_file.c src/ccp.c apps/com_crt0.s apps/cpm.h apps/hello.c apps/copy.c

.PHONY: all clean
# サンプルの .rel は、型の決まり（%）で作る途中のファイル。make が消さないようにする。
.SECONDARY: $(APPS:build/%.ihx=obj/app_%.rel)

# 検査の値は、最後に作る（どれかの組み立てが止まったら、古い値のまま残る）。
all: $(BUILT) build/sources.cksum

obj:
	mkdir -p obj

obj/head.rel: src/head.s Makefile | obj
	$(SDAS) -plosgffw $@ $<

# OS の C の .rel は、名前を挙げた規則にする（型の決まりだけで作ると、下のリンクの規則も型の決まりなので、
# make が途中のファイルとして扱い、リンクの後に消す）。
$(filter-out obj/head.rel,$(OS_OBJECTS)): obj/%.rel: src/%.c src/os.h Makefile | obj
	$(SDCC) $(CFLAGS) -c $< -o $@

# リンクは obj/ の下で行い、イメージと記号の一覧だけを build/ に写す。記号の一覧（.noi）も、作るものとして
# 数える（片方だけが無くなったときも、リンクし直して、両方を写す）。
# 型の決まり（% は、フォルダーの build に合う）にしてある: 型の決まりのターゲットを 2 つ並べると、make は、
# 1 回のレシピで両方ができるものとして扱う（make -j でも、リンクは 1 回）。型の無い書き方で 2 つ並べると、
# 別々の 2 つの規則になり、make -j で、同じリンクが 2 つ同時に走る。GNU make 3.81 でも使える書き方。
%/zlos.ihx %/zlos.noi: $(OS_OBJECTS)
	$(SDCC) $(LDFLAGS) -o obj/zlos.ihx $(OS_OBJECTS)
	mkdir -p build
	cp obj/zlos.ihx build/zlos.ihx
	cp obj/zlos.noi build/zlos.noi

obj/com_crt0.rel: apps/com_crt0.s Makefile | obj
	$(SDAS) -plosgffw $@ $<

obj/app_%.rel: apps/%.c apps/cpm.h Makefile | obj
	$(SDCC) $(APP_CFLAGS) -c $< -o $@

build/%.ihx build/%.noi: obj/com_crt0.rel obj/app_%.rel
	$(SDCC) $(APP_LDFLAGS) -o obj/$*.ihx obj/com_crt0.rel obj/app_$*.rel
	mkdir -p build
	cp obj/$*.ihx build/$*.ihx
	cp obj/$*.noi build/$*.noi

build/sources.cksum: $(SOURCES) $(BUILT)
	cksum $(SOURCES) > $@

clean:
	rm -rf ./obj

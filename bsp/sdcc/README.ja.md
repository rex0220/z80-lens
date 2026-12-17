[English](./README.md) | [日本語](./README.ja.md)

# Z80 Lens の SDCC の BSP

[SDCC](https://sdcc.sourceforge.net/) で、Z80 Lens のプログラムを C で書くための最小のボードの定義です。
プログラムを Intel HEX のファイル（`.ihx`）にして、Z80 Lens に読み込みます。

## 要るもの

- SDCC 4.2 以降（既定の呼び出しの規約 `__sdcccall(1)` を使います）。`examples/` の `.ihx` は、SDCC 4.6.0 で作りました。
- `make`
- POSIX の `awk`（ビルドが `check-rom.awk` で、プログラムが ROM に入るかを確かめます）

## ビルド

```sh
cd bsp/sdcc
make                      # サンプルを作る（examples/hello.ihx・counter.ihx・sketch.ihx）
make examples/mine.ihx    # 自分の examples/mine.c を作る
make clean                # 途中のファイルを消す（.ihx・サンプルの .noi と、手で書いたアセンブリは残す）
```

プログラムが ROM に収まらないときは、`make` が誤りで止まります。リンクの後に、`check-rom.awk` が `.ihx` の番地を確かめます（リンカは確かめません）。

## Z80 Lens への読み込み

1. [Z80 Lens](https://rex0220.github.io/z80-lens/) を開きます。
2. **Intel HEX を開く…** を押して `.ihx` のファイルを選ぶか、ファイルをページに落とします。
3. Step か Run を押します。ソースのパネルには、HEX のファイルを読み取り専用で出します。逆アセンブル・番地のブレークポイント・ウォッチポイント・履歴・解説は、そのまま使えます。

## メモリ

| 番地 | 中身 |
| :--- | :--- |
| `0x0000` | 起動コード（`crt0.s`）。`0x00FF` までは、後で割り込みの入口を置けるように空けてあります |
| `0x0100`–`0x3FFF` | ROM: コード・定数・大域変数の初期値 |
| `0x4000`– | RAM: 大域変数 |
| `0xF000`–`0xF3FF` | RAM: 画面（「画面とキー」の節） |
| –`0xFFFF` | RAM: スタック（RAM の終わりから下へ伸びます） |

HEX のファイルに入るのは ROM だけです。起動コードは、`main` を呼ぶ前に、初期値の無い大域変数を 0 にし、初期値を ROM から RAM へ写します。

`0x0000` に置く起動コード（`_HEADER`）を除き、HEX のファイルに入るもの（コード・定数・初期値・起動コードの `gsinit`）は、ROM の `0x0100` から `0x3FFF` まで（16,128 バイト）に収めます。`.ihx` の横にできる `.map` のファイルに、領域ごとの番地が出ます。大域変数は `0x4000` から上へ、スタックは RAM の終わりから下へ伸びます。両者がぶつからないかは、BSP では確かめません。スタックが `0xF400` より下まで伸びると、画面を書き換えます。

## ポートと関数

| ポート | `z80lens.h` の名前 | 関数とビット |
| :--- | :--- | :--- |
| `0x00` | `UART_DATA` | `putchar`・`getchar`・`uart_print` |
| `0x01` | `UART_STATUS` | ステータス: `UART_RX_READY`・`UART_TX_READY`・`UART_BREAK`。制御: `UART_CLEAR_RX`・`UART_CLEAR_BREAK`・`UART_RX_INTERRUPT` |
| `0x10` | `LED_PORT` | `led_write` |
| `0x11` | `DIP_PORT` | `dip_read` |
| `0x12`–`0x15` | `SEG0_PORT`–`SEG3_PORT`（左から右） | `seg_write`・`seg_hex16`・`SEG_HEX` |
| `0x20` | `KEY_PORT` | `key_read`。ビット: `KEY_UP`・`KEY_DOWN`・`KEY_LEFT`・`KEY_RIGHT`・`KEY_A`・`KEY_B`・`KEY_C`・`KEY_D` |

## 画面とキー

画面は、ふつうの RAM です。`0xF000`–`0xF3FF` の 128 × 64 ドットで、1 行が 16 バイトです。1 バイトの bit 7 が左端の点で、1 のビットが点いている点です。見るには、Z80 Lens の **画面とキー** のパネルを開きます。キーは、そのパネルの 8 つのボタン（パネルにフォーカスがあるときは、矢印キーと Z X C V）で、押している間、`KEY_PORT` のそのキーのビットが 1 になります。

| `z80lens.h` の名前 | 中身 |
| :--- | :--- |
| `VRAM` | 画面の先頭のバイトを指すポインター。点 (x, y) は、`VRAM[y * VRAM_BYTES_PER_ROW + (x >> 3)]` の `0x80 >> (x & 7)` のビット |
| `VRAM_START`・`VRAM_SIZE` | 番地（`0xF000`）と、バイト数（1,024） |
| `VRAM_WIDTH`・`VRAM_HEIGHT`・`VRAM_BYTES_PER_ROW` | 128・64・16 |
| `vram_clear` | 画面を消す |
| `vram_plot` | `vram_plot(x, y, on)` で、1 つの点を点ける（`on` が 0 なら消す）。画面の外は、何もしない |

`vram_clear` と `vram_plot` は `z80lens_vram.c` にあります。`Makefile` は、このファイルを `VRAM_EXAMPLES` に挙げたプログラムだけにリンクします（ほかのサンプルの `.ihx` を変えないためです）。自分のプログラムで使うときは、そこに足してください: `VRAM_EXAMPLES := examples/sketch.ihx examples/mine.ihx`。

## 決まりごと

- `main` は引数を取りません。戻ると、起動コードが割り込みを禁じて `HALT` で止まります。
- マスクできる割り込みは、禁じたまま（`DI`）です。BSP は割り込みの入口を持たず、`getchar` は UART のステータスを読んで待ちます。`IM 1` の割り込みを使うときは、`0x0038` に処理を置き（`crt0.s` に足す）、割り込みのモードを決めてから `EI` で許してください。NMI は `DI` では止まりません。NMI を使うときは、`0x0066` に `RETN` で戻る処理を置いてください。Z80 Lens のボードには、NMI を起こすものはありません。
- `putchar` は、`'\n'` を CR LF にして送り、ほかのバイトはそのまま送ります。そのため、Z80 Lens のターミナルの改行の設定がどちらでも、行は左端から始まります（既定では、LF は 1 行下へ進むだけです）。バイトをそのまま送るとき（LF だけなど）は、`UART_STATUS` の `UART_TX_READY` が立つまで待ってから、`UART_DATA` に書いてください。
- 手で書くアセンブリは、`crt0.s` と同じく `.s` のファイルにしてください。`.asm` のファイルは Git が無視します（SDCC が C のファイルごとに作るため）。`make clean` は、C から作ったものを消します。
- サンプルは SDCC のライブラリを使いません（`--nostdlib`）。そのため、サンプルの `.ihx` には MIT のコードだけが入っています。自分のプログラムでは、SDCC のライブラリ（`putchar` で出力する `printf` など）を使えます。`Makefile` の `LDFLAGS` から `--nostdlib` を外してください。SDCC のライブラリには独自のライセンス（リンクの例外の付いた GPL）があります。作ったものを配る前に確かめてください。

## サンプル

| ファイル | すること |
| :--- | :--- |
| `examples/hello.c` | UART に挨拶を出し、キーを 1 つ待って、そのキーを返し、止まります |
| `examples/counter.c` | DIP スイッチの値から 16 回数え、LED と 7 セグ（16 進 4 桁）に出し、`counter: done` を出して止まります |
| `examples/sketch.c` | 矢印のキーで点を動かして、画面に線を描きます。A のキーで画面を消します。押しているキーを LED に、点の位置を 7 セグに出します。止まりません |

サンプルの `.noi`（リンカが書く記号の一覧）は、`.ihx` と一緒に入れてあります。リポジトリのテストが、関数の番地をここから読みます。

## ライセンス

MIT（リポジトリの [`LICENSE`](../../LICENSE)）。ソースのファイル（`crt0.s`・`z80lens.h`・`z80lens.c`・`z80lens_vram.c`・`Makefile` とサンプル）の頭に、SPDX の行があります。

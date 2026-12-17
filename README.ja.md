[English](./README.md) | [日本語](./README.ja.md)

# Z80 Lens

> See inside every instruction.

Z80 Lens は、ブラウザで動く Z80 CPU のシミュレーター兼「仮想ワンボードマイコン」です。TypeScript で書いています。Z80 のアセンブリを書いてアセンブルし、1 命令ずつ、または 4 MHz で動かしながら、レジスタ・フラグ・メモリ・スタックの変化を見られます。動かした後から、さかのぼることもできます。

すべてブラウザの中で動きます。サーバーは使いません。

**デモ:** <https://rex0220.github.io/z80-lens/>

## 特徴

- **Z80 の CPU コア**
  - マニュアルに載っている全命令（プレフィックス `CB`・`DD`・`ED`・`FD`・`DDCB`・`FDCB` を含む）、裏レジスタ、割り込み（`IM 0/1/2`、NMI）。
  - ZEXDOC（公開されているフラグを確かめる、命令セットの検査）の 67 件すべてに通ります。
  - コアは DOM を使わない TypeScript で、Node.js の上で画面なしに動きます。
- **中を見る**
  - レジスタを 16 進・10 進・2 進で表示し、変わったものを強調します。フラグ `S Z H P/V N C`。
  - メモリのダンプ（メモリへのアクセスを追いかける）、スタック、ソースの行と結び付いた逆アセンブル。
  - ブレークポイント。
  - ウォッチポイント（16 件まで）: メモリの読み書き（番地か範囲）、I/O ポートの入出力、割り込みの受け付けで、その命令の直後に止まります。状態の欄に、何をどの命令がしたかを出します。メモリのダンプの **書き込みを監視** で、すぐ足せます。
  - **命令の解説**: Step のたびに（Step Back・スライダー・検索で移ったときも）、実行した命令を帯で説明します。何をする命令か、実際の値（`A(0xFF) + B(0x01) → A = 0x00`）、それぞれのフラグがそうなった理由、T ステート。
  - **データの流れの図**（帯から開きます）: CPU の中の部品（レジスタ・ALU・フラグ・PC・SP・制御部）と ROM・RAM・I/O ポートを並べ、動いた値を矢印で示します。速い速度で連続実行しているあいだは、止めたときに説明します（毎秒 10 命令以下では、動かしながら説明します）。
- **タイムトラベル**
  - Step Back と、履歴の好きな位置へ移るスライダー（最大 10,000 命令）。
  - 履歴の **検索**: PC が番地（またはソースの行）に来た、メモリを読み書きした、I/O ポートを使った、割り込みを受け付けた、レジスタやフラグが変わった、のどれかに当たるステップを、前へ・次へ探して移ります。
- **仮想のボード**

  | 部品 | アドレス・ポート |
  | :--- | :--- |
  | ROM / RAM | ROM `0x0000`–`0x3FFF`（書き込みから守る）、RAM `0x4000`–`0xFFFF` |
  | UART | ポート `0x00`（データ）と `0x01`（状態・制御）。受信 FIFO、Break、受信割り込み |
  | LED（8 個） | ポート `0x10` |
  | DIP スイッチ | ポート `0x11` |
  | 7 セグメント LED（4 桁） | ポート `0x12`–`0x15`（`0x12` が左端の桁） |
  | キー（8 個） | ポート `0x20`（押している間、そのキーのビットが 1。上・下・左・右・A・B・C・D） |
  | 画面（128 × 64 ドット） | RAM `0xF000`–`0xF3FF`（1 点が 1 ビット。1 バイトの bit 7 が左端の点） |

- **画面とキー**: **画面とキー** のパネルは、RAM の `0xF000`–`0xF3FF` を 128 × 64 ドットの画面として表示し、キーの 8 つのボタンを並べます。プログラムはこの RAM に書いて絵を描くので、履歴をさかのぼると画面も戻ります。パネルは初めは閉じていて、開閉を覚えます。サンプルのゲームを選ぶと開きます。
- **速度**: 毎秒 1〜10,000 命令、4 MHz（毎秒 4,000,000 T ステート）、Max。
- **アセンブラ**: [ASM80](https://github.com/asm80/asm80-core)（`@asm80/core`）。エラーは行番号つきで一覧にします。
- **サンプル**: 小さなプログラム 10 本（LED・フラグ・スタック・裏レジスタ・UART・7 セグメント・割り込み、画面とキーを使う小さなゲーム）と **Palo Alto Tiny BASIC 2.0**。BASIC は、シミュレーターの CPU の上で Z80 の機械語として動きます。ターミナルで `PRINT 1+2` と打ってみてください。
- **リンクで共有**: **URL をコピー** で、今のソースを開くリンクをコピーします。手を加えていないサンプルは、名前で共有します。
- **Intel HEX と C**: Intel HEX のファイル（`.ihx` / `.hex`）を読み込めます。たとえば、SDCC と [`bsp/sdcc/`](./bsp/sdcc/) のボードの定義で作った C のプログラムです。
- **英語と日本語**（ヘッダーの `EN` / `JA` で切り替え）。

## キーボードの操作

| 場所 | キー | 動き |
| :--- | :--- | :--- |
| ソースのエディタ | <kbd>F9</kbd> | カーソルの行のブレークポイントを付ける・外す（行番号のクリックでも同じ） |
| ソースのエディタ | <kbd>Ctrl</kbd>+<kbd>Enter</kbd>（macOS は <kbd>⌘</kbd>+<kbd>Enter</kbd>） | アセンブル |
| ソースのエディタ | <kbd>Tab</kbd> | 次のタブ位置まで空白を入れる |
| UART のターミナル | <kbd>Ctrl</kbd>+<kbd>C</kbd> | Break を送る |
| UART のターミナル | <kbd>Enter</kbd> | CR・LF・CR+LF のどれかを送る（**Enter キー** の設定） |
| UART のターミナル | <kbd>Backspace</kbd> | BS（`0x08`）を送る |
| 画面とキーのパネル | <kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> | ボードの上・下・左・右のキーを押す（パネルにフォーカスがあるあいだだけ） |
| 画面とキーのパネル | <kbd>Z</kbd> <kbd>X</kbd> <kbd>C</kbd> <kbd>V</kbd> | ボードの A・B・C・D のキーを押す |
| 画面とキーのパネル | キーのボタンの上で <kbd>Space</kbd> か <kbd>Enter</kbd> | ボードのそのキーを押す |
| 履歴の検索 | <kbd>Enter</kbd> | 前を探す |
| URL をコピーの結果 | <kbd>Escape</kbd> | 閉じる（「コピーしました」は自然に消える） |

## URL のパラメーター

| パラメーター | 例 | 意味 |
| :--- | :--- | :--- |
| `lang` | `?lang=en` | 言語（`en` か `ja`）。例は英語で開く |
| `sample` | `?sample=tiny-basic` | サンプルを id で開く |
| `code` | `#code=1.…` | 共有されたソースを開く（**URL をコピー** で作る）。`#` の後ろに置くので、サーバーには送られません |

- `code` は `sample` より優先します。`?code=` も読みます。
- 共有されたソースは、エディタに入れるだけで、アセンブルしません。**Assemble** を押すと、ボードに載ります。サンプル（`sample`）は、ボードに載せて開きます。**Run** を押すまで、何も動きません。
- ページを開くときにリンクを読めなければ、理由を知らせて、代わりにサンプルを開きます。
- 共有できるソースは 256 KiB（UTF-8）までです。
- Z80 Lens を開いているタブに、`#` の後ろ（`#code=`）だけが違うリンクを貼ると、読み直さずにソースをエディタへ入れます。手を加えたソースが失われるときは先に確かめ、リンクを読めないときはエディタの内容をそのままにします。`#` より前も違うリンクはページを読み直し、手を加えたソースは失われるので、新しいタブで開いてください。

## アセンブラの注意点

Z80 Lens は、ASM80 が出したバイト列を CPU の命令の表で読み直し、ソースと合わない行をエラーにします。そのため、次の書き方はエラーになります（多くは、ASM80 が警告なしに別のバイト列にしてしまう書き方です）。

| こう書く | こうは書けない |
| :--- | :--- |
| `BIT 7,A`（ビット番号は 10 進の 0〜7） | `BIT 0x07,A`、`BIT 1+1,A`、`BIT 8,A` |
| `DB 3 DUP (1)`、`DW 2 DUP (0x1234)`（`DUP` は `DB`・`DW` の被演算子の全体だけ） | `DB 5,2 DUP (3)`、命令やマクロの引数の中の `DUP` |
| `RST 38h`、`IM 2`（番号は数で書く） | `RST 7*8`、`IM 1+1` |
| `JP 0x1234`（値を括弧で囲まない） | `JP (0x1234)`、`CALL (0x1234)`、`JR (L1)` |
| `IN A,(3)`、`OUT (3),A` | `IN A,3`、`OUT 3,A` |

ほかに、括弧が釣り合わない被演算子（`LD A,(`）、空の変位（`LD A,(IX+)`）、レジスタと同じ名前の定数を空白つきの括弧で囲んだもの（`HL EQU 42` の後の `LD A,( HL )`）もエラーです。エラーの文は英語で、ASM80 が何を出したかを添えます（例: `Operands not understood (the assembler produced SRL A)`）。

## Intel HEX と C（SDCC）

アセンブリのソースのほかに、Intel HEX のファイル（`.ihx`・`.hex`）を読み込めます。ヘッダーの **Intel HEX を開く…** を押してファイルを選ぶか、ファイルをページに落とします。

- バイトは、そのままボードに書きます（ROM を焼くのと同じに、ROM にも書きます）。ファイルに開始番地があればそこから、無ければいちばん小さい番地から始めます。
- ソースのパネルには、ファイルを行番号つきの読み取り専用で出します。出しているあいだは、**Assemble** と **URL をコピー** は使えません。**ソースの編集に戻る** で、取っておいたアセンブリのソースに戻れます。逆アセンブル・番地のブレークポイント・ウォッチポイント・履歴・解説は、そのまま使えます。ソースの行のブレークポイントと、ソースの行での履歴の検索は使えません。
- 読むレコードは `00`（データ）と `01`（ファイルの終わり）、値が 0 のときだけの `02` と `04`、開始番地としての `03` と `05` です。`0xFFFF` を越える番地、同じ番地への 2 回目の書き込み、チェックサムの誤り、終わりのレコードが無いことは誤りです。行番号つきの知らせを出し、ボードはそのままにします。
- ファイルは 1 MiB まで。記号のファイル（`.map`・`.noi`）は読みません。

[`bsp/sdcc/`](./bsp/sdcc/) は、SDCC 4.2 以降で C のプログラムを書くための最小のボードの定義です。起動コード、ポートのヘッダ、UART・LED・DIP スイッチ・7 セグメント・キー・画面の関数、ビルド済みの `.ihx` つきのサンプル 3 本が入っています。

```sh
cd bsp/sdcc
make
```

## ローカルでの開発

Node.js 22 系の 22.12.0 以降、または 24.0.0 以降が要ります。

```sh
npm ci
npm run dev          # 開発用のサーバー
npm run typecheck    # TypeScript（アプリ・UI・テスト）
npm run lint         # oxlint
npm run test         # Vitest
npm run test:zexdoc  # ZEXDOC（数分かかります）
npm run build        # dist/ へビルド
npm run check:dist   # dist/ の確かめ（GPL のテスト用ファイルが無い・要るファイルがある）
```

GitHub Pages のように、サブパスの下に置くときのビルド:

```sh
VITE_BASE_PATH=/z80-lens/ npm run build
node scripts/check-dist.mjs dist --base /z80-lens/
```

## ローカル MCP サーバー

Z80 Lens は、ローカルの MCP サーバーとしても動きます。Claude Code などの AI のクライアントが、同じ仮想ボードでプログラムをアセンブル・読み込み・実行し、状態を読めます。やりとりは標準入出力だけで（ネットワークのポートは開きません）、1 つのプロセスにボードは 1 つ、ファイルは読み書きしません。npm には公開しないので、このリポジトリから組み立てて（Node.js は上と同じ）、`node` で起動します。

```sh
npm ci
npm run build:mcp    # dist-mcp/ へ組み立てる（リポジトリを更新したら、もう一度）
node dist-mcp/z80-lens-mcp.mjs
```

クライアントには、組み立てたファイルを、省かない道筋で登録します。Claude Code では:

```sh
claude mcp add z80-lens -- node /path/to/z80-lens/dist-mcp/z80-lens-mcp.mjs
```

Claude Desktop では、`claude_desktop_config.json` に:

```json
{
  "mcpServers": {
    "z80-lens": {
      "command": "node",
      "args": ["/path/to/z80-lens/dist-mcp/z80-lens-mcp.mjs"]
    }
  }
}
```

`npm run mcp` も同じファイルを起動しますが、`npm run` は初めに見出しの行を標準出力に書くので、JSON-RPC のやりとりが壊れます。npm から起動するときは、リポジトリのフォルダーで `npm run --silent mcp` にしてください。

| ツール | すること |
| :--- | :--- |
| `z80_get_board_spec` | メモリの地図・I/O のポート・UART・キー・画面・上限・誤りの種類・アセンブラの注意点。初めに呼びます |
| `z80_assemble` | ボードに触らずにアセンブルする |
| `z80_load_program` | アセンブリのソースか Intel HEX の文をボードに置き、リセットする |
| `z80_reset` | CPU とデバイスをリセットする（メモリ・DIP スイッチ・キーは残る） |
| `z80_step` | 1〜1,000 ステップ進める。ステップごとの解説つき（1 ステップで 1〜2 KB ほどの JSON） |
| `z80_run` | 10,000,000 ステップまで走らせる。HALT・ブレークポイント・Watchpoint で止まる |
| `z80_get_state` | レジスタ・フラグ・デバイス・履歴の位置・累計・メモリ（画面は RAM の `0xF000`〜`0xF3FF`） |
| `z80_input` | UART に文字か Break を送る。DIP スイッチを置く。押しているキーを置く |
| `z80_history` | 履歴の中を動く（戻る・進む・位置へ・最新へ・検索）。ステップを解説する |
| `z80_build_share_url` | ソースを Web アプリで開く `#code=` の URL を作る |

結果は JSON で、文と `structuredContent` の両方に入ります。ツールが断った呼び出しは `isError` が付き、同じ 2 か所に `{"error": {"kind": ...}}` を返します。種類の一覧は `z80_get_board_spec` にあります。引数がツールの引数の形（型・範囲・必須の引数）に合わないときは、`isError` と英語の文だけが返り、`structuredContent` はありません。

## ライセンス

| 対象 | ライセンス |
| :--- | :--- |
| Z80 Lens 本体 | MIT（[`LICENSE`](./LICENSE)） |
| Palo Alto Tiny BASIC 2.0（`src/roms/basic/`） | 元の表記は「@COPYLEFT ALL WRONGS RESERVED」。もとにしたのは [maly/arduino8080basic](https://github.com/maly/arduino8080basic) の `tiny2.a80` で、このリポジトリは MIT License（Copyright (c) 2017 Martin Malý）。出どころ・変えたところ・ライセンスの全文は、ソースの冒頭のコメントに残してあり、ビルドしたものにも入ります |
| ZEXDOC（`tests/fixtures/zexdoc/`） | GPL v2 以降（Frank D. Cringle）。テストだけで使います。`dist/` には**入りません**（`npm run check:dist` で確かめます） |
| 同梱したライブラリ（React、CodeMirror、`@asm80/core` など） | ライセンスの表記は、`npm run build` が `dist/third-party-licenses.md` に書き出します |
| MCP サーバーに組み込んだライブラリ | 下の一覧のとおり。ライセンスの表記は、`npm run build:mcp` が `dist-mcp/third-party-licenses.md` に書き出します |

MCP サーバー（`dist-mcp/z80-lens-mcp.mjs`）に組み込んだライブラリ:

| 包み | 版 | ライセンス |
| :--- | :--- | :--- |
| `@asm80/core` | 1.3.0 | MIT |
| `@modelcontextprotocol/core` | 2.5.0 | Apache-2.0 |
| `@modelcontextprotocol/server` | 2.5.0 | Apache-2.0 |
| `@opentelemetry/api` | 1.9.1 | Apache-2.0 |
| `zod` | 4.6.7 | MIT |

`@modelcontextprotocol/server` のファイルの中にまとめて入っている包み。その包みにはライセンスの全文が入っていないので、それぞれの出どころを見てください:

| 包み | 版 | ライセンス | 出どころ |
| :--- | :--- | :--- | :--- |
| `ajv` | 8.18.0 | MIT | <https://github.com/ajv-validator/ajv> |
| `ajv-formats` | 3.0.1 | MIT | <https://github.com/ajv-validator/ajv-formats> |
| `content-type` | 1.0.5 | MIT | <https://github.com/jshttp/content-type> |
| `fast-deep-equal` | 3.1.3 | MIT | <https://github.com/epoberezkin/fast-deep-equal> |
| `fast-uri` | 3.1.9 | BSD-3-Clause | <https://github.com/fastify/fast-uri> |
| `json-schema-traverse` | 1.0.0 | MIT | <https://github.com/epoberezkin/json-schema-traverse> |

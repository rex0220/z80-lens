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

- **速度**: 毎秒 1〜10,000 命令、4 MHz（毎秒 4,000,000 T ステート）、Max。
- **アセンブラ**: [ASM80](https://github.com/asm80/asm80-core)（`@asm80/core`）。エラーは行番号つきで一覧にします。
- **サンプル**: 小さなプログラム 9 本（LED・フラグ・スタック・裏レジスタ・UART・7 セグメント・割り込み）と **Palo Alto Tiny BASIC 2.0**。BASIC は、シミュレーターの CPU の上で Z80 の機械語として動きます。ターミナルで `PRINT 1+2` と打ってみてください。
- **リンクで共有**: **URL をコピー** で、今のソースを開くリンクをコピーします。手を加えていないサンプルは、名前で共有します。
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

## ライセンス

| 対象 | ライセンス |
| :--- | :--- |
| Z80 Lens 本体 | MIT（[`LICENSE`](./LICENSE)） |
| Palo Alto Tiny BASIC 2.0（`src/roms/basic/`） | 元の表記は「@COPYLEFT ALL WRONGS RESERVED」。もとにしたのは [maly/arduino8080basic](https://github.com/maly/arduino8080basic) の `tiny2.a80` で、このリポジトリは MIT License（Copyright (c) 2017 Martin Malý）。出どころ・変えたところ・ライセンスの全文は、ソースの冒頭のコメントに残してあり、ビルドしたものにも入ります |
| ZEXDOC（`tests/fixtures/zexdoc/`） | GPL v2 以降（Frank D. Cringle）。テストだけで使います。`dist/` には**入りません**（`npm run check:dist` で確かめます） |
| 同梱したライブラリ（React、CodeMirror、`@asm80/core` など） | ライセンスの表記は、`npm run build` が `dist/third-party-licenses.md` に書き出します |

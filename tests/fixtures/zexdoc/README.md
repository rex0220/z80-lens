# ZEXDOC（Z80 instruction set exerciser）

Z80 の命令セットを検査する、CP/M 用のプログラム。Z80 Lens の CPU コアが、公開されている
フラグの範囲で実機と同じ結果を出すことを確かめるために使う（`docs/architecture.md` の P4-7）。

**このフォルダーのファイルは、テストのためのデータで、Z80 Lens のアプリには含まれない**
（`src/` からは読まない。`vite build` の出力にも入らない）。

## ファイル

| ファイル | 内容 | 大きさ | SHA-256 |
| :--- | :--- | :--- | :--- |
| `zexdoc.com` | CP/M 用のバイナリ（`0x0100` から置く） | 8,704 バイト | `34923a7ed82285d3038b2d54bd64899e12173eebb61f9d07b4fc72e78af2ae8f` |
| `zexdoc.z80` | そのソース | 38,737 バイト | `20312a2bbada7d78b2935715f72247ebb90c2de66424f86f14fd67b930b81880` |
| `LICENSE` | GNU General Public License v2 の全文 | 18,092 バイト | `8177f97513213526df2cf6184d8ff986c675afb514d4e68a404010521b880643` |
| `README.upstream.md` | 入手元の `README.md`（名前だけ変えた） | 1,569 バイト | `509de6f88588f92360f997bb18399e5ada672036e1b3fc5e1a7a234b3d4edb98` |

どのファイルも、入手したままで、内容は変えていない。

## 出どころとライセンス

* 作者: Frank D. Cringle（Copyright (C) 1994）
* ライセンス: GNU General Public License v2（またはそれ以降）。`zexdoc.z80` の先頭と `LICENSE` を参照
* 入手元: <https://github.com/agn453/ZEXALL>（`main` ブランチ、コミット
  `8f71d418bae69a476a5a0e5c6e122c8801b8d9f4`。YAZE-AG 2.51.3 から取り出されたもの）
* 取得した日: 2026-12-14

## 使い方

```
npm run test:zexdoc
```

67 件の検査を、Node.js の上で CPU コアに実行させる（`tests/zexdoc/`）。時間がかかるので、
既定の `npm run test` には入っていない。

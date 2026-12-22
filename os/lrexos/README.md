# LrexOS (built files)

English | [日本語](#日本語)

The built files of **LrexOS**, the small Unix-like OS that runs in the LrexOS mode of Z80 Lens. Its source, its build and its manual are in the LrexOS repository: <https://github.com/rex0220/lrexos>.

| | |
| :--- | :--- |
| LrexOS version | 0.5.0 |
| LrexOS commit | `b7ab6d2600c21e15a10d8595ac529d4c73e629c1` |
| Built with | SDCC 4.6.0 (`make dist` in the LrexOS repository) |

| File | Contents |
| :--- | :--- |
| `lrexos.ihx` | The OS image (Intel HEX) |
| `lrexos.noi` | The symbol list of the image |
| `rootfs.json` | The initial file system (an FS image; **Restore the initial FS** in the Files panel goes back to it) |
| `LICENSE` | The license of LrexOS (MIT). The site serves it as `lrexos-LICENSE.txt` |
| `manifest.json` | The name, version and commit of LrexOS, the SDCC version, and the size and SHA-256 of each file above |

**Do not edit these files by hand.** `npm run test` checks each file against `manifest.json`.

## Updating

1. In the LrexOS repository, check out the commit to import (with no local changes) and run `make dist`. It writes `build/dist/`.
2. In this repository, run:

   ```sh
   npm run import:lrexos -- <path to the LrexOS repository>/build/dist
   ```

   The tool first tidies up after an earlier run that was stopped half way (see below). Then it checks the files against the manifest, and replaces the whole set in `os/lrexos/` at once (this `README.md` is kept). If a check fails, it does not take in the new set, and prints the reason in one line. If replacing the set or tidying up fails, the line says what was left (for example, the new set is in place but `os/lrexos.old/` could not be removed): run the tool again, and it tidies up first.
3. Write the version and commit that the tool prints into **both** the English table and the Japanese list in this file, then run `npm run test` (it checks both against `manifest.json`) and `npm run build`. The SDCC version stays 4.6.0: the tool refuses a manifest made with another version.

- The tool refuses to run when `os/lrexos/` holds anything other than the five files above and this `README.md`, for example a `.DS_Store` made by macOS. Remove it and run the tool again.
- Do not run two imports at the same time: the tool works in the fixed folders `os/lrexos.new/` and `os/lrexos.old/`. Do not put anything in them; the tool removes them. A run that was stopped half way can leave them behind; the next run tidies them up first, and puts the previous set back if it had been moved away.

## 日本語

Z80 Lens の LrexOS モードで動く、小さな Unix ライクな OS **LrexOS** の、ビルド済みのファイルです。ソース・ビルドの方法・操作マニュアルは、LrexOS のリポジトリにあります: <https://github.com/rex0220/lrexos>。

- 版: 0.5.0
- コミット: `b7ab6d2600c21e15a10d8595ac529d4c73e629c1`
- ビルド: SDCC 4.6.0（LrexOS のリポジトリの `make dist`）
- ファイル: OS のイメージ（`lrexos.ihx`）、記号の一覧（`lrexos.noi`）、初期 FS（`rootfs.json`。ファイルのパネルの **初期 FS に戻す** で、これに戻ります）、ライセンス（`LICENSE`。MIT。サイトでは `lrexos-LICENSE.txt`）、マニフェスト（`manifest.json`。名前・版・コミット・SDCC の版と、各ファイルの大きさと SHA-256）。

**手で書き換えないでください。** `npm run test` が、各ファイルをマニフェストと突き合わせます。

### 取り込み直す

1. LrexOS のリポジトリで、取り込むコミットを（変更の無い状態で）取り出し、`make dist` を実行します。`build/dist/` ができます。
2. このリポジトリで、`npm run import:lrexos -- <LrexOS のリポジトリ>/build/dist` を実行します。道具は、初めに、途中で止まった前の実行の残りを片づけます（下）。それから、ファイルをマニフェストで確かめて、`os/lrexos/` の組をまとめて置き換えます（この `README.md` は残します）。確かめで誤りがあれば、新しい組を取り込まずに、理由を 1 行で出します。置き換えや片づけが失敗したときは、何が残ったか（たとえば、新しい組は置いたが、`os/lrexos.old/` を消せなかった）を 1 行で出します。もう一度動かすと、初めに片づけます。
3. 道具が出した版とコミットを、このファイルの英語の表と日本語の欄の**両方**に書き写し、`npm run test`（両方をマニフェストと突き合わせます）と `npm run build` を実行します。SDCC の版は 4.6.0 のままです（道具は、ほかの版で作ったマニフェストを断ります）。

- `os/lrexos/` に、上の 5 つのファイルとこの `README.md` のほかのもの（macOS が作る `.DS_Store` など）があると、道具は取り込みを断ります。取り除いてから、もう一度動かしてください。
- 取り込みを 2 つ同時に動かさないでください（道具は、決まった名前の `os/lrexos.new/`・`os/lrexos.old/` で作業します）。この 2 つには、何も置かないでください（道具が消します）。途中で止まった実行が残したものは、次の実行が初めに片づけます（前の組を退けたまま止まったときは、元に戻します）。

# CLAUDE.md — Z80 Lens

> **See inside every instruction.**
> ブラウザ上で動作する、TypeScript 製 Z80 CPU シミュレーター兼「仮想ワンボードマイコン」。

## 1. Single Source of Truth（参照すべき正本）
* 要件の正本は `docs/requirements.md` である。実装に着手する前に必ず読み込むこと。
* 詳細設計は `docs/architecture.md` に記録し、コードと同期させること。
* 仕様に曖昧さがある場合や要件外の変更が必要になった場合は、独断で拡張せずユーザーに確認すること。

## 2. 厳守事項（Non-Negotiable Constraints）

### アーキテクチャ & レイヤー分離
* **`src/core/` は完全な純粋 TypeScript とする。** React、DOM、`window`、`document`、ブラウザ固有 API を一切 import・参照してはならない。Node.js（Vitest）上でヘッドレス実行できる状態を常に維持すること。
* メモリおよび I/O アクセスは必ず `MemoryBus` / `IOBus` インターフェース経由で行い、CPU コアが具体的なデバイス実装に依存しないこと。
* `MemoryBus` は Phase 1 から **ROM / RAM マッピングおよび ROM 領域の書き込み保護** をサポートすること。

### スコープ外・自作禁止
* **Z80 アセンブラをフルスクラッチ自作しないこと。** 既存の JS 製 Z80 アセンブラライブラリを `src/assembler/` の `AssemblerAdapter` 経由でラップし、ソースマップ（行番号 ↔ アドレス）を取得する設計とすること。
* **TypeScript 側で BASIC インタプリタを自作しないこと。** BASIC は Z80 機械語 ROM を CPU コア上で実行して実現する（Phase 4）。
* 実在レトロ PC（MSX / PC-8801 等）固有の VDP・音源チップは実装しないこと。

### コード品質・Z80 実装規約
* TypeScript は `strict: true`（`noUncheckedIndexedAccess` 推奨）でエラーゼロを維持すること。
* **可読性最優先:** 数千行の巨大な `switch` 文に押し込めず、命令グループ（転送・ALU・分岐・ビット操作・ブロック転送など）やプレフィックス（`CB`, `DD`, `ED`, `FD`）ごとにモジュール分割すること。
* すべての 8bit / 16bit 演算は明示的にビットマスク（`& 0xFF`, `& 0xFFFF`）を行い、JavaScript の数値オーバーフローや負数混入を防ぐこと。
* 16bit データのメモリ読み書きは **リトルエンディアン**（下位バイトが低位アドレス）を徹底すること。
* UI の高速実行時（MHz 相当）は 1 命令ごとに React の再描画を発火させず、`requestAnimationFrame` 単位でスナップショットを反映すること。

## 3. ディレクトリ構成規約

    z80-lens/
    ├── bsp/
    │   └── sdcc/                    # SDCC の最小 BSP（起動コード・ボードのヘッダ・C のサンプル。サイトには入れない。Stage 2c-1）
    ├── docs/
    │   ├── requirements.md          # 要件定義書（正本・Gemini 策定）
    │   ├── architecture.md          # 詳細設計書（Claude Code 作成・更新）
    │   └── codex-review-prompt.md   # Codex レビュー用テンプレート
    ├── os/
    │   ├── cpm/                     # CP/M 2.2 互換の小さな OS「Z80 Lens DOS」（C と薄いアセンブリ・SDCC。ソース・Makefile・ビルド済み。Stage 3b）。`samples/` は、初期ディスクに入れるアセンブリのサンプル（ソースと、テストが作るビルド済み）
    │   └── lrexos/                  # LrexOS のビルド済みの成果物とマニフェスト（OS のイメージ・記号の一覧・初期 FS・LICENSE。scripts/import-lrexos.mjs で取り込む。手で書き換えない。Stage 4b）
    ├── src/
    │   ├── core/                    # 純粋 TS（React/DOM 依存禁止）
    │   │   ├── cpu/                 # Z80 本体・レジスタ・フラグ・デコーダ
    │   │   ├── bus/                 # MemoryBus (ROM/RAM保護), IOBus
    │   │   ├── devices/             # UART (FIFO/Break), LED, DIP, 7-Seg, キー入力 (Stage 3a), 仮想ディスク (Stage 3b), HostFS のデバイスとサービスの型 (Stage 4a)
    │   │   ├── board/               # 仮想ワンボードマイコンの結線・連続実行 (Phase 2)
    │   │   └── history/             # タイムトラベル差分リングバッファ (Phase 3)
    │   ├── assembler/               # AssemblerAdapter + 逆アセンブラ (Phase 2)
    │   ├── disk/                    # CP/M のディスクの形と、中のファイルの読み書き（純粋 TS。何も import しない。Stage 3b）
    │   ├── explain/                 # 命令の解説とデータの流れの解析（純粋 TS。core・assembler の公開 API だけを使う。Stage 2b）
    │   ├── hostfs/                  # lrexos モードのホスト側のファイルシステム（ファイルの木・上限・FS イメージの読み書き。純粋 TS。core の公開 API の型だけを使う。Stage 4a）
    │   ├── loader/                  # Intel HEX の読み込み（純粋 TS。core の公開 API の型だけを使う。Stage 2c-1）
    │   ├── mcp/                     # ローカル MCP サーバー（Node.js・標準入出力だけ。各層の公開 API・MCP SDK・zod・node: だけを import。サイトには入れない。Stage 2c-2）
    │   ├── roms/                    # プリセットサンプル・Z80 BASIC ROM (Phase 4)・CP/M モードの部品 (Stage 3b)・lrexos モードの部品 (Stage 4b)
    │   ├── share/                   # 共有 URL（#code=）の符号化と復号（純粋 TS。何も import しない。UI と MCP が使う。Stage 2c-2）
    │   └── ui/                      # React + Vite + Tailwind CSS (ダークテーマ)
    └── tests/                       # Vitest 単体・統合・境界値テスト

## 4. フェーズ運用と開発ワークフロー
* `docs/requirements.md` の **Phase 1 → Phase 2 → Phase 3 → Phase 4** の順に進める。指定された Phase の範囲外を先回り実装しないこと。
* 各 Phase の着手時に、まず `docs/architecture.md` の該当セクションと実装計画を提示し、合意後に実装へ入ること。
* 各実装タスクの完了時は、必ず以下を実行してパスを確認すること：
  1. `npm run typecheck`（`tsc --noEmit`）
  2. `npm run test`（Vitest）
* **Codex レビューを前提とした粒度:** 変更は機能単位（例：ALU 命令群、MemoryBus、UART デバイス）で論理的に区切り、レビューしやすい状態を保つこと。

## 5. コーディング・UI ガイドライン
* 変数名・レジスタ名・フラグ名（`S, Z, H, P/V, N, C`）は Z80 公式マニュアルの表記に準拠すること。
* UI テーマは Dracula 系など目に優しいダークグレー基調とし、純黒（`#000000`）は避けること。
* 変更があったレジスタ・フラグ・メモリアドレスのハイライトを UI から容易に描画できるよう、ステップ実行結果（`StepResult`）にメタデータを含める設計を意識すること。

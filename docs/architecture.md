# Z80 Lens 詳細設計書

要件の正本は `docs/requirements.md`。この文書はそれを実装へ落とすための設計を Phase・Stage ごとに記録し、コードと同期させる。

| Phase | 状態 |
| :--- | :--- |
| Phase 1: コア基盤（MVP） | **実装完了**（8 節の全ステップが完了。Codex レビュー済み。指摘への対応は P2-13 節） |
| Phase 2: 周辺 I/O・アセンブラ統合・基本 UI | **実装完了**（P2-11 節の全ステップが完了。Codex レビュー済み。指摘への対応は P2-13 節。決定事項と、実装の中で設計から変えた点は P2-12 節） |
| Phase 3: タイムトラベルデバッグ & 可視化強化 | **実装完了**（P3-10 節の全ステップが完了。Codex レビューの指摘への対応は P3-12 節。決定事項と、実装の中で設計から変えた点は P3-11 節） |
| Phase 4: 命令セット完全化・品質検証・Z80 BASIC ROM 搭載 | **実装完了**（P4-11 節の全ステップが完了。命令の表はすべて埋まり、`ZEXDOC` は 67 件すべて通過。割り込みと待ちの表示、割り込みのサンプル、BASIC（Palo Alto Tiny BASIC 2.0）も入った。Codex レビュー済み。指摘への対応は P4-13 節。計画と決定事項は P4-11 節、実装の記録は P4-12 節） |
| Stage 1: v1.0.0 の公開準備 | **実装完了・Codex レビュー済み・公開済み**（S1-8 のステップ 0〜9 が完了。`version` は 1.0.0。指摘への対応は S1-11 節、再レビューへの対応は S1-12・S1-13・S1-14・S1-15・S1-16 節。GitHub の公開リポジトリ・Pages・タグ `v1.0.0` とリリースは S1-17 節。公開の後に足したタブのアイコンは S1-18 節。Stage 1 の節。確認事項への答えは S1-9 節、ステップの一覧は S1-8 節、実装の記録は S1-10 節） |
| Stage 2a: 観察地点の探索強化（履歴の検索・Watchpoint） | **実装完了・Codex レビュー済み・公開済み（v1.1.0）**（2026-12-16。S2a-9 のステップ 0〜6 が完了。Codex のレビューの指摘への対応は S2a-12 (a)〜(g)、再レビュー（1 回目）の指摘への対応は S2a-12 (h)〜(j)、再レビュー（2 回目）の指摘への対応は S2a-12 (k)〜(m)、再レビュー（3 回目）の指摘への対応は S2a-12 (n)、再レビュー（4 回目）の指摘への対応は S2a-12 (o)、再レビュー（5 回目）の指摘への対応は S2a-12 (p)、再レビュー（6 回目）の指摘への対応は S2a-12 (q)、再レビュー（7 回目）の指摘への対応は S2a-12 (r)。Stage 2a の節。範囲は S2a-1 節、実装計画は S2a-9 節、確認事項と答えは S2a-10 節、実装の記録と測った値は S2a-11 節。版は 1.1.0（S2a-14 節）） |
| Stage 2b: CPU データフロー可視化 & 命令解説 | **実装完了・Codex レビュー済み・公開済み（v1.2.1）**（2026-12-17。S2b-9 のステップ 0〜6 が完了。Codex のレビューの指摘への対応は S2b-12 (a)〜(h)、再レビュー（1 回目）の指摘への対応は S2b-12 (i)〜(n)、再レビュー（2 回目）の指摘への対応は S2b-12 (o)〜(r)、再レビュー（3 回目）の指摘への対応は S2b-12 (s)〜(v)。範囲は S2b-1 節、実装計画は S2b-9 節、確認事項と答えは S2b-10 節、実装の記録と測った値は S2b-11 節。版は 1.2.0（S2b-13 節）。公開の後の直しは S2b-14 節で、版は 1.2.1（S2b-15 節）） |
| Stage 2c-1: Intel HEX ローダー & SDCC 最小 BSP | **実装完了・Codex レビュー済み・公開済み（v1.3.0）**（2026-12-17。S2c1-9 のステップ 0〜5 が完了。Codex のレビューの 17 件と、再レビューの 13 件、2 回目の再レビューの 12 件、3 回目の再レビューの 11 件、4 回目の再レビューの 8 件、5 回目の再レビューの 12 件、6 回目の再レビューの 9 件を直した。7 回目の再レビューの 9 件は、影響を評価して、1 件を前の形に戻し、3 件にテストを足し、5 件を既知の限界として記録した。8 回目の再レビューで、3 つの単位とも通過した（文の 2 件を直し、参考の 1 件を既知の限界とした）（S2c1-12）。範囲は S2c1-1 節、実装計画は S2c1-9 節、確認事項と答えは S2c1-10 節、実装の記録は S2c1-11 節。版は 1.3.0（S2c1-13 節）） |
| Stage 2c-2: ローカル MCP サーバー | **実装完了・Codex レビュー済み・公開済み（v1.4.0）**（2026-12-17 に設計の合意。S2c2-10 のステップ 0〜6 が完了。Codex の初回レビューと 2 回の再レビューの指摘に対応し、版を 1.4.0 にした。範囲は S2c2-1 節、実装計画は S2c2-10 節、確認事項と答えは S2c2-11 節、SDK と依存の調べた結果は S2c2-7 節、実装の記録は S2c2-12 節） |
| Stage 3a: 簡易 VRAM & キー入力 | **実装完了・Codex レビュー済み・公開済み（v1.5.0）**（2026-12-17 に設計の合意。S3a-9 のステップ 0〜6 が完了。Codex の初回レビューと 2 回の再レビューの指摘に対応し（S3a-12 節）、版を 1.5.0 にした（S3a-13 節）。範囲は S3a-1 節、実装計画は S3a-9 節、確認事項と答えは S3a-10 節、実装の記録とブラウザで確かめた結果は S3a-11 節） |
| Stage 3b: CP/M モード | **実装完了・Codex レビュー済み・公開済み（v1.6.0）**（2026-12-18 に設計の合意。S3b-11 のステップ 0〜8 が完了。Codex の初回レビューと 3 回の再レビューの指摘に対応し（S3b-14 節）、版を 1.6.0 にした（S3b-15 節）。その後、利用者の依頼で、CCP に `HELP` を足した（S3b-16 節）。要件は Gemini の答え（2026-12-18）で、OS は自作（C・SDCC、MIT）。設計は「Stage 3b」の節、計画は S3b-11、確認事項は S3b-12、実装の記録は S3b-13） |
| Stage 3c: CP/M の開発・観察の仕上げ | **実装完了・Codex レビュー済み・公開済み（v1.7.0）**（2026-12-18。S3c-8 のステップ 0〜6 が完了。初回レビューの 17 件への対応は S3c-12、再レビューの 9 件への対応は S3c-14。版を 1.7.0 にした（S3c-15）。設計の合意は 2026-12-18。要件は Gemini の答え。範囲は S3c-1、計画は S3c-8、確認事項は S3c-9。目標の版は 1.7.0） |
| Stage UI-1: 実行の操作と履歴の行を、上に残す | **実装完了・Codex レビュー済み・公開済み（v1.8.0）**（2026-12-18 に設計の合意。SU1-5 のステップ 0〜3 が完了。Codex の初回レビューの 7 件への対応は SU1-8、3 回の再レビューの 4 件・5 件・2 件への対応は SU1-9・SU1-10・SU1-11。版を 1.8.0 にした（SU1-12）。要件は Gemini の答え（2026-12-18）。範囲は SU1-1、設計は SU1-3、計画は SU1-5、確認事項は SU1-6、実装の記録は SU1-7） |
| Stage UI-2: 1 画面に収める枠と、デバッグ用の並び | **実装完了・Codex レビュー済み・公開済み（v1.9.0）**（2026-12-19 に設計の合意。SU2-5 のステップ 0〜6 が完了。確認事項は、すべて勧める案。Codex の初回レビューの 11 件と、2 回の再レビューの 7 件・5 件への対応は SU2-8。版を 1.9.0 にした（SU2-9）。要件は Gemini の答え（2026-12-19）。範囲は SU2-1、測った値は SU2-2、設計は SU2-3、計画は SU2-5、確認事項は SU2-6、実装の記録は SU2-7） |
| Stage UI-3: 用途別の並びと、選んだ並びを覚えること | **実装完了・Codex レビュー済み・公開済み（v1.10.0）**（2026-12-19 に設計の合意。SU3-5 のステップ 0〜4 が完了。確認事項は、すべて勧める案。Codex の初回レビューの 9 件と、2 回の再レビューの 2 件・1 件への対応は SU3-8。版を 1.10.0 にした（SU3-9）。完了報告への Gemini の答えで、Stage UI を閉じた（SU3-10）。要件は Gemini の答え（2026-12-19）。範囲は SU3-1、測った値は SU3-2、設計は SU3-3、計画は SU3-5、確認事項は SU3-6、実装の記録は SU3-7） |
| Stage 4a: lrexos モードの土台 | **実装中**（2026-12-19 に設計の合意。確認事項は、すべて勧める案。S4a-5 のステップ 0〜3 が完了。Codex のレビューの 1 回目（Z-02）と、3 度の再レビューの指摘に対応した（S4a-10〜S4a-13。4 回目の読みでは、Critical は 0 件）。ステップ 3（`HostFsService` の型と `src/hostfs/`）の設計は S4a-7（確認事項は、すべて勧める案）。ステップ 3 も、Codex のレビューを 3 回受けて、指摘に対応した（S4a-14〜S4a-16。2 回目・3 回目の読みでは、Critical は 0 件）。実装の記録と、設計から変えた点は S4a-9）。要件は、要件書の Stage 4 の節。範囲は S4a-1、今の作りは S4a-2、履歴の分岐の禁止の設計は S4a-3、テストは S4a-4、計画は S4a-5、確認事項は S4a-6、`HostFsService` の型と `src/hostfs/` の設計は S4a-7。HostFS のデバイスの設計（S4a-8）は、ステップ 4 の前に足す |

---

## Phase 1: コア基盤（MVP）

### 1. 範囲

Phase 1 で作るものは次の 4 つ。成果物はすべて `src/core/` と `tests/` に入り、UI・アセンブラ・仮想デバイスは作らない。

1. バス層: `MemoryBus`（ROM / RAM マッピング、ROM 書き込み保護）と `IOBus`
2. CPU コア: レジスタ、Fetch-Decode-Execute ループ、`StepResult`
3. 基本命令セット（1.1 の表）
4. Vitest による単体テスト基盤

#### 1.1 命令スコープ

プレフィックスなしの 256 オペコードのうち、229 を Phase 1 で実装する。記号は Z80 マニュアルに従う（`r` = `B,C,D,E,H,L,A`、`dd` / `ss` = `BC,DE,HL,SP`、`qq` = `BC,DE,HL,AF`、`cc` = `NZ,Z,NC,C,PO,PE,P,M`、`s` = `r` / `(HL)` / `n`）。

**(a) Phase 1 で実装する命令（229 オペコード）**

| グループ | 命令 | オペコード |
| :--- | :--- | :--- |
| 8bit 転送 | `LD r,r'` / `LD r,(HL)` / `LD (HL),r` | `40`–`7F`（`76` を除く） |
| | `LD r,n` / `LD (HL),n` | `06,0E,16,1E,26,2E,3E` / `36` |
| | `LD A,(BC)` / `LD A,(DE)` / `LD (BC),A` / `LD (DE),A` | `0A` / `1A` / `02` / `12` |
| | `LD A,(nn)` / `LD (nn),A` | `3A` / `32` |
| 16bit 転送 | `LD dd,nn` | `01,11,21,31` |
| | `LD HL,(nn)` / `LD (nn),HL` | `2A` / `22` |
| | `LD SP,HL` | `F9` |
| スタック | `PUSH qq` / `POP qq` | `C5,D5,E5,F5` / `C1,D1,E1,F1` |
| 8bit 算術・論理 | `ADD A,s` / `ADC A,s` / `SUB s` / `SBC A,s` / `AND s` / `XOR s` / `OR s` / `CP s` | `80`–`BF`, `C6,CE,D6,DE,E6,EE,F6,FE` |
| | `INC r` / `INC (HL)` / `DEC r` / `DEC (HL)` | `04,0C,…,3C` / `34` / `05,0D,…,3D` / `35` |
| 16bit 演算 | `INC ss` / `DEC ss` | `03,13,23,33` / `0B,1B,2B,3B` |
| | `ADD HL,ss` | `09,19,29,39` |
| 分岐 | `JP nn` / `JP cc,nn` / `JP (HL)` | `C3` / `C2,CA,…,FA` / `E9` |
| | `JR e` / `JR NZ,e` / `JR Z,e` / `JR NC,e` / `JR C,e` | `18` / `20` / `28` / `30` / `38` |
| | `CALL nn` / `CALL cc,nn` | `CD` / `C4,CC,…,FC` |
| | `RET` / `RET cc` | `C9` / `C0,C8,…,F8` |
| I/O | `IN A,(n)` / `OUT (n),A` | `DB` / `D3` |
| 制御 | `NOP` / `HALT` | `00` / `76` |

**(b) Phase 1 では実装しない命令（27 オペコード）**

| 実装する Phase | 命令 | オペコード |
| :--- | :--- | :--- |
| Phase 2 冒頭 | `DJNZ e` | `10` |
| | `RST p` | `C7,CF,D7,DF,E7,EF,F7,FF` |
| | `EX AF,AF'` / `EXX` / `EX DE,HL` / `EX (SP),HL` | `08` / `D9` / `EB` / `E3` |
| | `CPL` / `SCF` / `CCF` | `2F` / `37` / `3F` |
| Phase 4 | `RLCA` / `RRCA` / `RLA` / `RRA` | `07` / `0F` / `17` / `1F` |
| | `DAA` | `27` |
| | `DI` / `EI` | `F3` / `FB` |
| | プレフィックス `CB` / `DD` / `ED` / `FD` | `CB` / `DD` / `ED` / `FD` |

未実装のオペコードに出会った場合の動作は 5.4 に定める。

### 2. 開発環境の最小構成

Phase 1 は UI を持たないので、Vite / React / Tailwind は入れない（Phase 2 で追加する）。

| 項目 | 方針 |
| :--- | :--- |
| Git | `git init`、既定ブランチは `main`。最初のコミットは文書（`CLAUDE.md`、`docs/requirements.md`、`docs/architecture.md`）と下記の設定ファイル。`docs/codex-review-prompt.md` は Gemini 側が用意する（Phase 2 のステップ 2 の後に配置済み） |
| `.gitignore` | `node_modules/`、`dist/`、`coverage/`、`.DS_Store` |
| Node.js | 22.12 以上または 24 系（Vitest 5 の要求。開発機は 24 系）。`package.json` の `engines` に書く |
| `package.json` | `"private": true`、`"type": "module"`。開発依存は `typescript`、`vitest`、`@types/node` の 3 つ（バージョンは `package-lock.json` で固定する） |
| npm scripts | `typecheck` = `tsc --noEmit && tsc --noEmit -p tests`、`test` = `vitest run`、`test:watch` = `vitest` |
| `tsconfig.json` | `src/` 用。`strict`、`noUncheckedIndexedAccess`、`noImplicitOverride`、`noFallthroughCasesInSwitch`、`verbatimModuleSyntax`、`target` / `lib` = `ES2022`、`module` = `ESNext`、`moduleResolution` = `Bundler`、`forceConsistentCasingInFileNames`、`skipLibCheck`、`noEmit`、`types: []` |
| `tests/tsconfig.json` | `tests/` と `vitest.config.ts` 用。上を継承し、`types: ["node"]` だけを変える |
| `vitest.config.ts` | `environment: 'node'`、`include: ['tests/**/*.test.ts']`。グローバル API は使わず、テストは `vitest` から明示的に import する |
| Lint / Formatter | Phase 1 では入れない。Phase 2 で UI と同時に検討する |

型チェックの設定を 2 つに分けるのは、純粋性テストがファイルを読むために Node.js の型（`@types/node`）を必要とするため。1 つの設定に Node.js の型を入れると、`src/core/` で `process` や `Buffer` を書いても型エラーにならなくなる。`src/` 用の設定には DOM の型も Node.js の型も入れない。

**`src/core/` の純粋性を機械的に守る仕組み**を 2 つ入れる。

* `src/` 用の `tsconfig.json` は `lib` に `DOM` を含めず、`types` も空にする。`window`、`document`、`process` などを参照すると型チェックでエラーになる。Phase 2 で UI を追加するときは UI 用の設定を別に足し、core 側はこの状態を保つ。
* `tests/core/purity.test.ts` が `src/core/` 以下の全ファイルの import 先を調べ、`src/core/` の外や npm パッケージを指していたら失敗させる。import 先を取り出す処理は `tests/helpers/import-scan.ts` に置き、それ自体もテストする（検査が何も拾えずに素通りする事故を防ぐ）。

### 3. ディレクトリ構成

```
src/core/
├── index.ts                    # core の公開 API（外部はここからだけ import する）
├── describe-value.ts           # 例外の文に入れる値の書き方（文字列にできないオブジェクト・取り消した Proxy でも落ちない。Stage 2a のレビュー。S2a-12）
├── bus/
│   ├── types.ts                # MemoryBus / IOBus インターフェース
│   ├── mapped-memory.ts        # MappedMemory（ROM / RAM マッピング実装）
│   └── port-io-bus.ts          # PortIOBus（256 ポートへのデバイス割り当て）
└── cpu/
    ├── state.ts                # CpuState 型、初期値、レジスタペアの読み書き、型付き配列への詰め込み（Phase 3）
    ├── flags.ts                # フラグのビット定数、条件 cc の判定、パリティの判定
    ├── alu.ts                  # 8bit / 16bit 演算の純粋関数（結果とフラグを返す）
    ├── step-result.ts          # StepResult 型、状態の差分
    ├── step-trace.ts           # 1 命令ぶんの記録を取る作業領域（StepTrace。Phase 3 で記録係 StepRecorder を置き換えた）
    ├── context.ts              # 命令から使う操作（InstructionContext とその実装）
    ├── opcode-table.ts         # オペコード表（定義の登録と重複検出）
    ├── instruction-info.ts     # 命令 1 つの情報（逆アセンブラ用。Phase 2。Phase 4 でプレフィックスと変位に対応）
    ├── decode.ts               # バイト列から命令を引く（Phase 4。P4-3 (e)）
    ├── z80.ts                  # Z80Cpu 本体（reset / step / advance / lastResult / lastTrace / savePackedState / loadPackedState / getState / setState。Phase 4 で iff1 / interruptPending / requestNmi と割り込みの受け付け）
    └── instructions/           # 命令グループごとに 1 ファイル
        ├── index.ts            # 各グループの登録を呼び、プレフィックスなしの表を組み立てる（Phase 4 で、プレフィックスごとの 7 つの表。P4-3）
        ├── operands.ts         # オペコード中のオペランドのコード（r・dd・qq）と名前の対応（Phase 4 で HL / IX / IY の組）
        ├── load8.ts            # 8bit 転送
        ├── load16.ts           # 16bit 転送、PUSH / POP
        ├── arithmetic8.ts      # 8bit 算術・論理、INC / DEC
        ├── arithmetic16.ts     # INC ss / DEC ss / ADD HL,ss
        ├── jump.ts             # JP / JR / CALL / RET、DJNZ / RST（Phase 2）
        ├── control.ts          # NOP / HALT
        ├── io.ts               # IN A,(n) / OUT (n),A（Phase 4 で ED の入出力）
        ├── exchange.ts         # EX DE,HL / EX AF,AF' / EXX / EX (SP),HL（Phase 2）
        ├── accumulator.ts      # CPL / SCF / CCF（Phase 2）。Phase 4 で RLCA RRCA RLA RRA DAA、NEG
        ├── rotate.ts           # CB のローテート・シフト、RLD / RRD（Phase 4）
        ├── bit.ts              # BIT / RES / SET（Phase 4）
        ├── block.ts            # ブロック転送・比較・入出力（Phase 4）
        └── interrupt.ts        # DI EI IM RETI RETN、LD A,I / LD A,R / LD I,A / LD R,A（Phase 4）
tests/
├── tsconfig.json               # テスト用の型チェック設定（2 節）
├── helpers/
│   ├── import-scan.ts          # import 先の取り出し（純粋性テスト用）
│   ├── machine.ts              # テスト用マシンの組み立て、機械語ロード、実行ヘルパー
│   └── instruction.ts          # 命令 1 つを実行して前後の状態を比べる道具
└── core/                       # src/core/ と同じ階層でテストを置く
    ├── purity.test.ts          # src/core/ の import 先の検査
    ├── bus/                    # MappedMemory / PortIOBus
    └── cpu/
        ├── *.test.ts           # 状態・フラグ・演算・記録・操作・オペコード表・Z80Cpu
        ├── instructions/       # 命令グループごと（load8 / load16 / arithmetic8 / …）
        ├── opcode-coverage.test.ts  # 256 オペコードの網羅（7 節）
        └── programs.test.ts    # 結合テスト（7 節）
```

`devices/` と `board/`（Phase 2。P2-3 / P2-4 節）、`src/assembler/`（Phase 2。P2-5.3 節）、`history/`（Phase 3。P3-4 節）は、その Phase で追加した。

### 4. バス層

CPU はこの 2 つのインターフェースだけを知り、具体的な実装を知らない。

```ts
/** 書き込みの結果。'written' 以外はメモリの内容が変わっていない。 */
export type MemoryWriteStatus = 'written' | 'rom-protected' | 'unmapped';

export interface MemoryBus {
  /** CPU からの読み出し。address は 0x0000–0xFFFF、戻り値は 0x00–0xFF。 */
  read(address: number): number;
  /** CPU からの書き込み。ROM と未割り当て領域では何も書かず、その旨を返す。 */
  write(address: number, value: number): MemoryWriteStatus;
  /** 副作用のない読み出し。デバッガ・逆アセンブラ・メモリダンプ・履歴記録用。 */
  peek(address: number): number;
}

export interface IOBus {
  /** port は 0x00–0xFF、戻り値は 0x00–0xFF。 */
  read(port: number): number;
  write(port: number, value: number): void;
}
```

#### 4.1 `MappedMemory`

* 構成は領域の配列で渡す: `{ start, size, kind: 'rom' | 'ram', name? }`。境界は 1 バイト単位で自由に置ける。
* 内部は 64KB のバイト配列 1 本と、アドレスごとの種別表（未割り当て / RAM / ROM）1 本。読み書きは表を 1 回引くだけで済む。
* 構成の誤り（範囲が `0x0000`–`0xFFFF` を出る、領域が重なる、サイズが 0 以下）はコンストラクタで例外にする。
* ROM への `write` は内容を変えず `'rom-protected'` を返す。要件の「保護イベント通知」は、この戻り値と、それを載せた `StepResult`（6 節）で満たす。専用のリスナーは設けない。
* 未割り当て領域は、`read` / `peek` が `0xFF` を返し、`write` は `'unmapped'` を返す。
* RAM と ROM の初期内容は `0x00`。
* `load(address, data)` は ROM にも書けるホスト側の操作で、ROM イメージやテスト用プログラムの配置に使う。`MemoryBus` には含めないので CPU からは呼べない。
  * CPU 向けの `write` と違って値をマスクせず、誤りは例外にする: アドレスや値が範囲外、`0xFFFF` を越える、未割り当て領域にかかる。プログラムのバイト列の書き間違いを黙って通さないため。
  * 例外を投げた場合、メモリは一切変更しない。
  * `data` の長さと各要素は 1 度だけ読み、検査を通った写しを置く。読むたびに値の変わる入力（getter を持つオブジェクトなど）でも、検査した値がそのまま置かれる。長さが 0 以上の整数でない入力（配列でない `ArrayLike`）は例外にする。
* `clear()` は RAM と ROM の内容をすべて `0x00`（構築直後の状態）に戻すホスト側の操作で、Phase 2 のボードがプログラムを置き直すときに使う。`MemoryBus` には含めない。メモリマップと未割り当て領域（`0xFF`）は変わらない。
* `regions()` で構成を先頭アドレスの昇順で返す（Phase 2 のメモリダンプで ROM / RAM を色分けするため）。構築時にコピーを取るので、渡した配列を後から書き換えても影響しない。
* `read` / `peek` / `write` に渡されたアドレスは `& 0xFFFF`、値は `& 0xFF` でマスクする。

テストや Phase 2 の既定構成は、要件の例に合わせて ROM `0x0000`–`0x3FFF`、RAM `0x4000`–`0xFFFF` とする。

#### 4.2 `PortIOBus`

* `attach(ports, device)` でポート番号（複数可）にデバイスを割り当てる。デバイスは `read?(port)` と `write?(port, value)` を持つオブジェクト。
* 割り当ての誤りは例外にする: 割り当て済みのポートへの二重割り当て、同じ番号の重複指定、`0x00`–`0xFF` の整数でない番号、空の指定。例外を投げた場合、どのポートにも割り当てない。
* デバイスの無いポート、または `read` を持たないデバイスからの読み出しは `0xFF` を返す。書き込みは無視する。
* `read` / `write` に渡されたポート番号は `& 0xFF` でマスクし、デバイスにもマスク後の番号を渡す。Z80 は I/O 時に 16bit のアドレスを出すが、要件が 256 ポートなので下位 8bit だけを使う。
* デバイスへ渡す値と、デバイスが返した値も `& 0xFF` でマスクする。

仮想デバイス本体（UART、LED など）は Phase 2 で作る。Phase 1 のテストは記録用のモックデバイスを使う。

### 5. CPU コア

#### 5.1 状態（`CpuState`）

| フィールド | 幅 | 内容 |
| :--- | :--- | :--- |
| `A F B C D E H L` | 8bit | 主レジスタ |
| `A_ F_ B_ C_ D_ E_ H_ L_` | 8bit | 裏レジスタ（`A'` など。識別子に `'` が使えないため末尾 `_`。表示名への変換表を公開する） |
| `IX IY SP PC` | 16bit | |
| `I R` | 8bit | `R` はオペコードフェッチごとに下位 7bit だけ +1 し、bit7 は保持する |
| `IFF1 IFF2` | 真偽 | 割り込み許可。Phase 1 では保持だけ |
| `IM` | `0 \| 1 \| 2` | 割り込みモード。Phase 1 では保持だけ |
| `halted` | 真偽 | `HALT` による停止状態 |
| `eiDelay` `nmiPending` | 真偽 | Phase 4 で追加（P4-6 (c)）。直前の命令が `EI` だった印と、NMI の控え。リセットで偽 |

状態は素のオブジェクト（`CpuState`）で持つ。`BC` `DE` `HL` `AF` は 8bit の 2 本から組み立てる読み書き関数（`getBC` / `setBC` など）として提供し、状態としては持たない。書き込みはすべて `& 0xFF` または `& 0xFFFF` を通す。

全フィールド名の一覧（`CPU_STATE_KEYS`）と、表示名への変換表（`REGISTER_LABELS`。`A_` → `A'`）を公開する。

**リセット時の値**: `PC = 0x0000`、`SP = 0xFFFF`、`A = F = 0xFF`、`I = R = 0`、`IFF1 = IFF2 = false`、`IM = 0`、`halted = false`。これは実機のリセットに合わせた値。実機で不定の残り（`B`〜`L`、裏レジスタ、`IX`、`IY`）は、再現性のため `0` にする。リセットは CPU の状態だけを初期化し、メモリには触れない。

#### 5.2 `Z80Cpu` の公開 API

```ts
class Z80Cpu {
  constructor(memory: MemoryBus, io: IOBus, options?: Z80CpuOptions); // options.interrupts は INT の線（Phase 4。P4-6 (a)）
  reset(): void;
  step(): StepResult;                       // 1 命令（または停止中の 1 サイクル）を実行
  advance(): number;                        // 同じ実行を、結果を作らずに行う（Phase 3 で追加。P3-3）
  lastResult(): StepResult | undefined;     // 直前の実行の結果（Phase 3 で追加。P3-3）
  getState(): CpuState;                     // コピーを返す
  setState(patch: Partial<CpuState>): void; // テストの初期値設定、Board.reset() の開始アドレスの設定
  get lastTrace(): StepTrace | undefined;   // 直前の実行の記録（履歴用。Phase 3 で追加。P3-4）
  savePackedState(target: Uint16Array, offset: number): void; // 状態を配列へ写す（履歴用。Phase 3 で追加。収まらなければ RangeError）
  loadPackedState(source: Uint16Array, offset: number): void; // 配列から状態を戻す（履歴の巻き戻し用。値を検査しない。Phase 3 で追加）
  get pc(): number;                         // 状態を複製しない読み出し（Phase 2 で追加）
  get halted(): boolean;                    // 同上
  get iff1(): boolean;                      // 同上（Phase 4 で追加。連続実行が「待ち」と「停止」を見分ける）
  get interruptPending(): boolean;          // 次の実行が、割り込みの受け付けになるか（Phase 4 で追加。P4-6）
  requestNmi(): void;                       // NMI を控える（Phase 4 で追加。P4-6）
}
```

`pc` と `halted` は `getState().PC` / `getState().halted` と同じ値を返す。連続実行（P2-4.2）が 1 命令ごとにブレークポイントと停止状態を調べるとき、全レジスタのコピーを作らずに済ませるためのもの。

`setState` は `MappedMemory.load` と同じくホスト側の操作なので、値を黙ってマスクしない。フィールドの幅に収まらない値、型の違う値、存在しないフィールド名は例外にし、その場合は状態を一切変えない。フィールドごとの種類（8bit / 16bit / 真偽値 / `IM`）は `CPU_STATE_FIELD_TYPES` として公開する。

#### 5.3 `step()` の処理順

1. **（Phase 4 で追加）割り込みの受け付け。** NMI / INT を受け付けたら `halted` を解除して割り込み処理に入る。Phase 1 ではこの段は空。
2. **停止中の処理。** `halted` が真なら命令を取り出さず、`R` を +1、4 T ステートを消費して `status: 'halted'` を返す。
3. **未実装の判定。** `PC` のオペコードを副作用のない `peek` で調べ、オペコード表を引く。定義が無ければ状態を何も変えずに `status: 'unimplemented'` を返す（5.4）。
4. **実行。** オペコードをバスの `read` で取り出して `PC` と `R` を進め、命令の処理を呼ぶ。処理は消費した T ステート数を返す。
5. **結果の組み立て。** 記録（`StepTrace`）に残ったアクセスと、実行前後の状態の差分から `StepResult` を作る。

1〜4 が `advance()` で、`step()` はその後に 5 を行う（Phase 3 で分けた。P3-3）。

`HALT` 命令そのものは通常の命令として実行され（`status: 'executed'`）、`PC` は `HALT` の次のアドレスへ進み、`halted` が真になる。以後の `step()` は 2 の経路に入り、`reset()` まで続く。Phase 4 では 1 の段を足すだけで割り込み復帰につながり、復帰時にスタックへ積む `PC` も正しい値（`HALT` の次）になっている。

連続実行のループ（Phase 2）は、`StepResult.halted` が真になったら止める（Phase 4 で、割り込みで起きられる停止（`IFF1` が 1）では止めずに待つようにした。P4-6 (e)）。

**再入についての前提**: バスの処理（デバイスの `read` / `write`）の中から、同じ CPU の `step()` を呼んではならない。呼ぶと、外側の命令と内側の命令の記録（`StepResult`）が混ざる。検出はしていない（このリポジトリのデバイスに、そうするものは無い。P2-13）。

#### 5.4 未実装オペコード

1.1 の (b) に出会うと、`step()` は `status: 'unimplemented'` と該当アドレス・オペコードを返し、状態を一切変えない。`PC` はフェッチ前の値（そのオペコードのアドレス）のままで、`R` も進めない。例外は投げない。UI が「未対応の命令で停止」と表示できるようにするためで、同じ場所で `step()` を呼び直しても同じ結果になる。

判定は `peek` だけで行うので、バスの `read` / `write` も起きない。`StepResult` の `bytes` にはそのオペコード 1 バイトが入り、`memoryReads` は空になる。

Phase 4 で、`bytes` には CPU が命令を決めるために見た並び（1・2・4 バイト）が入るようにした。画面の文も並びの全部を出す（「未実装の命令 0xED 0x00 で停止（0x0014）」。P4-3 (d)）。

#### 5.5 オペコード表と命令モジュール

巨大な `switch` は作らない。256 要素の表に「命令の処理」を登録し、`step()` は表を引いて呼ぶだけにする。

* 命令グループごとのモジュール（`instructions/*.ts`）が、自分の担当オペコードを表に登録する関数を 1 つ公開する（Phase 4 で、プレフィックスの表に登録する関数（`registerLoad8Indexed`、`registerIOEd` など）も公開するようにした）。
* 規則的な命令は、マニュアルと同じビットフィールドでループして登録する。たとえば `LD r,r'` は `01 ddd sss`、`ADD A,r` は `10 000 sss` の形で、`r` の符号は `B=0, C=1, D=2, E=3, H=4, L=5, (HL)=6, A=7`。この対応は `instructions/operands.ts` に置き、命令グループ間で共有する。16bit レジスタの 2bit のコードも同じ場所に置く: `dd` / `ss` は `BC=0, DE=1, HL=2, SP=3`、`qq` は `BC=0, DE=1, HL=2, AF=3`（3 だけが違う）。
* 登録の時点でオペランドを決め、オペコードごとに専用の処理（クロージャ）を作る。実行時にオペコードのビットを解読し直すことはしない。
* 登録時に表示用のニーモニックも持たせる。レジスタと条件は具体的な名前、即値は記号のままにする（`'LD B,C'`、`'JP NZ,nn'` など）。重複登録のエラーメッセージや、表の網羅テストで使う。
* 組み立てた表は `instructions/index.ts` が 1 つだけ持ち（`MAIN_OPCODE_TABLE`）、`Z80Cpu` と、Phase 2 で足した `getInstructionInfo`（逆アセンブラ用の読み出し口。P2-6.1）が共有する。Phase 4 で、表はプレフィックスごとの 7 つの組（`INSTRUCTION_SET`）になった（P4-3）。
* 同じオペコードを二重に登録したら、表の構築時に例外にする（担当の重複を早期に検出する）。
* Phase 4 のプレフィックス命令は、プレフィックスごとに別の表を足して対応する（P4-3）。

命令の処理は `(cpu: InstructionContext) => number` の関数で、消費した T ステート数を返す（Phase 4 の `DD CB d xx` / `FD CB d xx` の命令だけは、計算済みの番地も受け取る `(cpu, address) => number`。P4-3）。`InstructionContext` は CPU の状態（`state`）と次の操作を持ち、命令の処理はこの操作だけを通してメモリと I/O に触れる。マスク、リトルエンディアン、アクセスの記録をこの 1 か所（`context.ts` の `ExecutionContext`）に集めるため。`Z80Cpu` の公開 API にはこれらの操作を出さない。

| 操作 | 内容 |
| :--- | :--- |
| `fetch8()` / `fetch16()` | `PC` の位置から即値を読み、`PC` を進める。16bit は下位バイトが先 |
| `read8(addr)` / `write8(addr, value)` | メモリの 1 バイト読み書き |
| `read16(addr)` / `write16(addr, value)` | 下位バイトを `addr`、上位バイトを `addr + 1` に置く。読み書きとも下位バイトが先 |
| `push16(value)` / `pop16()` | `PUSH` は `SP - 1` に上位、`SP - 2` に下位をこの順に書き、`SP` を 2 減らす。`POP` はその逆 |
| `ioRead(port)` / `ioWrite(port, value)` | I/O ポートの読み書き |

アドレス計算は毎回 `& 0xFFFF` を通すので、`0xFFFF` をまたぐ読み書きや `SP` の一周も定義どおりに動く。

分岐命令（`jump.ts`）の決まりごと:

* `JR` の変位は符号付き 8bit（-128〜+127）として扱い、基準は変位バイトの次のアドレス（次の命令の先頭）。
* 条件付きの命令は、条件によらず即値（飛び先 `nn`・変位 `e`）を必ず読み飛ばす。不成立なら `PC` は次の命令を指す。
* `CALL` が積む戻り先は、`CALL` 命令の次のアドレス。不成立の `CALL cc` と `RET cc` はスタックに触れない。
* `JP (HL)` は `HL` の値そのものへ飛ぶ。表記に括弧があるが、メモリは読まない。
* `JR cc` が使える条件は `NZ`・`Z`・`NC`・`C` の 4 つだけ。

#### 5.6 演算とフラグ

演算は `alu.ts` の純粋関数にまとめ、命令の処理は「オペランドを取り出す → 関数を呼ぶ → 結果を書く」だけにする。関数は結果とフラグを返し、CPU の状態には触れないので、単体で全数テストできる。

| 関数 | 対応する命令 | 戻り値 |
| :--- | :--- | :--- |
| `add8(a, b, carryIn?)` | `ADD A,s`、`ADC A,s`（`carryIn` に現在の C を渡す） | `{ value, flags }` |
| `sub8(a, b, carryIn?)` | `SUB s`、`SBC A,s`（同上） | `{ value, flags }` |
| `cp8(a, b)` | `CP s` | F の値だけ |
| `and8(a, b)` / `or8(a, b)` / `xor8(a, b)` | `AND s` / `OR s` / `XOR s` | `{ value, flags }` |
| `inc8(operand, flags)` / `dec8(operand, flags)` | `INC r` / `DEC r`（`(HL)` を含む）。`flags` は現在の F で、C を引き継ぐ | `{ value, flags }` |
| `add16(a, b, flags)` | `ADD HL,ss` と、`ADD IX,pp` / `ADD IY,rr`（Phase 4）。`flags` は現在の F で、S・Z・P/V を引き継ぐ | `{ value, flags }` |
| `rlca(a, flags)` / `rrca(a, flags)` / `rla(a, flags)` / `rra(a, flags)` | `RLCA` / `RRCA` / `RLA` / `RRA`（Phase 4）。`flags` は現在の F で、S・Z・P/V を引き継ぐ。`RLA` / `RRA` は、C を回す値の一部として使う | `{ value, flags }` |
| `daa(a, flags)` | `DAA`（Phase 4）。`flags` の N・H・C から補正を決める | `{ value, flags }` |
| `rlc8(operand)` / `rrc8(operand)` / `sla8(operand)` / `sra8(operand)` / `sll8(operand)` / `srl8(operand)` | `CB` の `RLC` / `RRC` / `SLA` / `SRA` / `SLL` / `SRL`（Phase 4）。値だけから、結果と F が決まる | `{ value, flags }` |
| `rl8(operand, flags)` / `rr8(operand, flags)` | `CB` の `RL` / `RR`（Phase 4）。`flags` は現在の F で、C を回す値の一部として使う | `{ value, flags }` |
| `bit8(bit, operand, flags)` | `BIT b,r` / `BIT b,(HL)`（Phase 4）。`flags` は現在の F で、C を引き継ぐ | F の値だけ |
| `bit8Indexed(bit, operand, address, flags)` | `BIT b,(IX+d)` / `BIT b,(IY+d)`（Phase 4）。公開されているフラグは `bit8` と同じ。bit5 / bit3 だけを、調べた番地（`IX + d`）の上位バイトから写す | F の値だけ |
| `res8(bit, operand)` / `set8(bit, operand)` | `RES b,m` / `SET b,m`（Phase 4）。フラグを変えないので、値だけを返す | 値だけ |
| `adc16(a, b, carryIn)` / `sbc16(a, b, carryIn)` | `ADC HL,ss` / `SBC HL,ss`（Phase 4）。`ADD HL,ss` と違い、フラグは 6 つとも結果から決まる | `{ value, flags }` |
| `neg8(a)` | `NEG`（Phase 4）。`sub8(0, a)` と同じ | `{ value, flags }` |
| `in8Flags(value, flags)` | `IN r,(C)`（Phase 4）。読んだ値から F を決める。`flags` は現在の F で、C を引き継ぐ | F の値だけ |
| `rld(a, memory, flags)` / `rrd(a, memory, flags)` | `RLD` / `RRD`（Phase 4）。A の下位 4 ビットと `(HL)` の 8 ビットを、4 ビットずつ回す。`flags` は現在の F で、C を引き継ぐ | `{ a, memory, flags }` |
| `blockTransferFlags(a, value, remaining, flags)` | `LDI` `LDD` `LDIR` `LDDR`（Phase 4）。`value` は写したバイト、`remaining` は減らした後の `BC` | F の値だけ |
| `blockCompareFlags(a, value, remaining, flags)` | `CPI` `CPD` `CPIR` `CPDR`（Phase 4）。`value` は `(HL)` の値、`remaining` は減らした後の `BC` | F の値だけ |
| `blockIoFlags(remaining, flags)` | `INI` `IND` `OUTI` `OUTD` とくり返す形（Phase 4）。`remaining` は減らした後の `B` | F の値だけ |
| `loadIRFlags(value, iff2, flags)` | `LD A,I` / `LD A,R`（Phase 4）。S・Z（と bit5 / bit3）は読んだ値から、P/V は `IFF2`、H と N は 0。`flags` は現在の F で、C を引き継ぐ | F の値だけ |

`INC ss` / `DEC ss` はフラグを変えないので、関数を設けず命令の処理の中で `& 0xFFFF` するだけにする。

A レジスタに対する 8 種類の演算は、オペコード中の 3bit のコード（`ADD=0, ADC=1, SUB=2, SBC=3, AND=4, XOR=5, OR=6, CP=7`）の順に並べた一覧として `arithmetic8.ts` に持ち、オペランド（`r` / `(HL)` / `n`）とのループで 72 オペコードを登録する。

`INC (HL)` / `DEC (HL)` が ROM を指している場合、書き込みは無視されるが、フラグは計算結果どおりに更新する（演算そのものは行われるため）。

フラグのビット: `S = 0x80`、`Z = 0x40`、bit5 `= 0x20`、`H = 0x10`、bit3 `= 0x08`、`P/V = 0x04`、`N = 0x02`、`C = 0x01`。

| 演算 | S | Z | H | P/V | N | C |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ADD` / `ADC` | 結果 bit7 | 結果 = 0 | bit3 からの桁上げ | 符号付きオーバーフロー | 0 | bit7 からの桁上げ |
| `SUB` / `SBC` / `CP` | 結果 bit7 | 結果 = 0 | bit4 からの借り | 符号付きオーバーフロー | 1 | 借り |
| `AND` | 結果 bit7 | 結果 = 0 | 1 | パリティ（偶数で 1） | 0 | 0 |
| `OR` / `XOR` | 結果 bit7 | 結果 = 0 | 0 | パリティ（偶数で 1） | 0 | 0 |
| `INC r` | 結果 bit7 | 結果 = 0 | bit3 からの桁上げ | 元の値が `0x7F` | 0 | 不変 |
| `DEC r` | 結果 bit7 | 結果 = 0 | bit4 からの借り | 元の値が `0x80` | 1 | 不変 |
| `ADD HL,ss` | 不変 | 不変 | bit11 からの桁上げ | 不変 | 0 | bit15 からの桁上げ |
| `RLCA` / `RRCA` / `RLA` / `RRA` | 不変 | 不変 | 0 | 不変 | 0 | 押し出されたビット |
| `DAA` | 結果 bit7 | 結果 = 0 | 下の桁の補正で bit4 が変わった | パリティ（偶数で 1） | 不変 | 上の桁を補正したら 1 |
| `RLC` `RRC` `RL` `RR` `SLA` `SRA` `SLL` `SRL` | 結果 bit7 | 結果 = 0 | 0 | パリティ（偶数で 1） | 0 | 押し出されたビット |
| `BIT b,m` | `b` = 7 で、そのビットが 1 | 調べたビットが 0 | 1 | Z と同じ | 0 | 不変 |
| `ADC HL,ss` | 結果 bit15 | 結果（16bit）= 0 | bit11 からの桁上げ | 符号付きオーバーフロー（16bit） | 0 | bit15 からの桁上げ |
| `SBC HL,ss` | 結果 bit15 | 結果（16bit）= 0 | bit12 からの借り | 符号付きオーバーフロー（16bit） | 1 | 借り |
| `NEG` | 結果 bit7 | 結果 = 0 | bit4 からの借り（A の下位 4 ビットが 0 でない） | A が `0x80` だった | 1 | A が 0 でなかった |
| `RLD` / `RRD` | A の bit7 | A = 0 | 0 | A のパリティ（偶数で 1） | 0 | 不変 |
| `IN r,(C)` | 値の bit7 | 値 = 0 | 0 | 値のパリティ（偶数で 1） | 0 | 不変 |
| `LDI` `LDD` `LDIR` `LDDR` | 不変 | 不変 | 0 | 減らした後の `BC` ≠ 0 | 0 | 不変 |
| `CPI` `CPD` `CPIR` `CPDR` | `A − (HL)` の bit7 | `A` = `(HL)` | bit4 からの借り | 減らした後の `BC` ≠ 0 | 1 | 不変 |
| `INI` `IND` `OUTI` `OUTD` とくり返す形 | 不変 | 減らした後の `B` = 0 | 不変 | 不変 | 1 | 不変 |

* `CP` は `SUB` と同じ計算をして結果を捨てる。
* `IX` / `IY` の命令（`DD` / `FD`、Phase 4）は、演算もフラグも、もとの命令と同じ関数を使う: `(IX+d)` や `IXH` / `IXL` との 8bit の演算は `ADD` 〜 `CP`・`INC` / `DEC` の行、`ADD IX,pp` は `ADD HL,ss` の行、`DD CB` / `FD CB` はローテート・シフトと `BIT` の行のとおり。違うのは、`BIT b,(IX+d)` の bit5 / bit3 だけ（下の「未定義ビット 3 と 5」）。
* `RLCA` / `RRCA` は A の 8 ビットだけを回す（押し出されたビットが、反対の端と C の両方に入る）。`RLA` / `RRA` は、C を含めた 9 ビットを回す。`CB` の `RLC A` などと違い、結果が 0 でも Z を立てない。
* `CB` のローテート・シフト: `RLC` / `RRC` は 8 ビットだけを回し、`RL` / `RR` は C を含めた 9 ビットを回す。`SLA` は bit0 に 0 を入れる左シフト（2 倍）、`SRA` は bit7（符号）を残す右シフト（符号付きの 1/2）、`SRL` は bit7 に 0 を入れる右シフト（符号なしの 1/2）。`SLL` は bit0 に 1 を入れる左シフトで、マニュアルに無い命令（実機にあり、`ZEXDOC` が検査する。P4-11 の決定 1）。
* `BIT b,m` は値を変えず、フラグだけを変える。マニュアルで「不定」の S と P/V は、実機と同じ値にする（表のとおり）。`RES` / `SET` はフラグを変えない。
* `ADC HL,ss` / `SBC HL,ss` は、16bit の結果の全体から S・Z・P/V を決める（`ADD HL,ss` は、この 3 つを変えない）。`NEG` は `0 − A` の引き算と同じ。
* `RLD` は、`(HL)` の上位 4 ビット → A の下位 4 ビット → `(HL)` の下位 4 ビット → `(HL)` の上位 4 ビット、と左へ回す。`RRD` は逆向き。どちらも A の上位 4 ビットは変えず、フラグは回した後の A から決める（BCD の桁を 1 つずらす命令）。
* ブロック命令のフラグは、1 回ぶんごとに決まる（くり返す形も、同じ決まりを毎回当てる）。`CPIR` / `CPDR` が一致で止まったときは Z = 1、`BC` を使い切って止まったときは P/V = 0 になるので、後の命令で「見つかったか」を判定できる。入出力のブロック命令は、マニュアルで「不定」の S・H・P/V と、C を変えない（実機の込み入った決まりは再現しない）。
* `DAA` の補正: H が立っているか、下の桁（下位 4 ビット）が 9 を越えていれば `0x06`。C が立っているか、A が `0x99` を越えていれば `0x60`（このとき C を立てる。一度立った C は消えない）。N = 0 なら足し、N = 1 なら引く。H は、N = 0 なら「下の桁が 9 を越えていた」、N = 1 なら「H が立っていて、下の桁が 6 未満だった」ときに立つ（どちらも、補正の前後で bit4 が変わった場合にあたる）。
* `LD`、`PUSH`、`POP`（`POP AF` は `F` を丸ごと読み込む）、`INC ss` / `DEC ss`、分岐、`NOP`、`HALT`、`IN A,(n)`、`OUT (n),A` はフラグを変えない。
* **未定義ビット 3 と 5**: `F` は 8bit すべてを保持し、`PUSH AF` / `POP AF` で失われない。上の表の演算では、実機と同じく結果の bit3 / bit5 を写す（`CP` だけはオペランドから、`ADD HL,ss` / `ADC HL,ss` / `SBC HL,ss` は結果の上位バイトから、`BIT b,m` は調べた値から、`RLD` / `RRD` は回した後の A から、`IN r,(C)` は読んだ値から）。ブロック転送とブロック比較は、実機の決まりに合わせる: 転送は `A + 写したバイト`、比較は `A − (HL) − H`（H は、この比較で決まった値）を作り、その bit1 をフラグの bit5 へ、bit3 をフラグの bit3 へ写す（どちらも、追加の状態が要らない）。入出力のブロック命令は、この 2 ビットを変えない。`BIT b,(HL)` だけは実機と一致しない: 実機は、CPU の中の、外から見えないレジスタの値を写す。その状態を持たないので、`BIT b,r` と同じく、調べた値から写す。`BIT b,(IX+d)` / `BIT b,(IY+d)` は、実機の決まりに合わせて、調べた番地（`IX + d`）の上位バイトから写す（番地は命令の中で決まるので、追加の状態が要らない）。追加の状態を必要としない範囲の再現で、`ZEXDOC` はこの 2 ビットを判定に使わない。

#### 5.7 T ステート

命令ごとの T ステート数（マニュアル記載の値）を数え、`StepResult` に載せる。Phase 2 の速度調整（実機相当 4MHz）で必要になるため。要件が対象外とするサイクル単位のバス動作は再現しない。

条件付きの `JR cc` / `CALL cc` / `RET cc` は、条件の成立・不成立で値が異なる。命令の処理が実際にたどった経路の値を返し、テストは両方の経路を検証する。

| 命令 | T | 命令 | T |
| :--- | :--- | :--- | :--- |
| `LD r,r'` | 4 | `INC r` / `DEC r` | 4 |
| `LD r,n` / `LD r,(HL)` / `LD (HL),r` | 7 | `INC (HL)` / `DEC (HL)` | 11 |
| `LD (HL),n` | 10 | `INC ss` / `DEC ss` | 6 |
| `LD A,(BC)` / `(DE)` とその逆 | 7 | `ADD HL,ss` | 11 |
| `LD A,(nn)` / `LD (nn),A` | 13 | `JP nn` / `JP cc,nn` | 10 |
| `LD dd,nn` | 10 | `JP (HL)` | 4 |
| `LD HL,(nn)` / `LD (nn),HL` | 16 | `JR e` | 12 |
| `LD SP,HL` | 6 | `JR cc,e` | 成立 12 / 不成立 7 |
| `PUSH qq` | 11 | `CALL nn` | 17 |
| `POP qq` | 10 | `CALL cc,nn` | 成立 17 / 不成立 10 |
| 算術・論理 `r` | 4 | `RET` | 10 |
| 算術・論理 `(HL)` / `n` | 7 | `RET cc` | 成立 11 / 不成立 5 |
| `NOP` / `HALT` / 停止中の 1 サイクル | 4 | `IN A,(n)` / `OUT (n),A` | 11 |

### 6. `StepResult`

1 回の `step()` で起きたことをすべて載せる。UI のハイライト（Phase 2）と、巻き戻し用の履歴（Phase 3）の両方がこの 1 つの型から作れるよう、変更はすべて「旧値と新値の組」で持つ（→ Phase 3 の履歴は、`StepResult` ではなく `StepTrace` の中身を記録し、`StepResult` はそこから組み立てる。旧値と新値を持つ点は同じ。P3-4）。

```ts
export interface StepResult {
  /**
   * 'executed': 1 命令を実行 / 'halted': 停止中の 1 サイクル / 'unimplemented': 未実装で何もしていない /
   * 'interrupt': 割り込みを受け付けた（Phase 4 で追加。命令は実行していない。P4-6）
   */
  status: 'executed' | 'halted' | 'interrupt' | 'unimplemented';
  /** 受け付けた割り込みの種類（Phase 4 で追加）。'interrupt' 以外では undefined。 */
  interrupt: 'INT' | 'NMI' | undefined;
  /** この step の開始時の PC（実行した命令の先頭アドレス。'interrupt' では、積んだ戻り先）。 */
  pc: number;
  /** 命令のバイト列（オペコードと即値）。'halted' と 'interrupt' では空、'unimplemented' では命令が決まらなかったバイト列。 */
  bytes: readonly number[];
  /** 消費した T ステート数。'unimplemented' では 0。 */
  tStates: number;
  /** step 後に CPU が停止状態か。連続実行ループの停止判定に使う。 */
  halted: boolean;
  /** 値が変わった状態フィールド（PC・R・halted を含む）。真偽値は 0 / 1 で表す。CPU_STATE_KEYS の順に並ぶ。 */
  stateChanges: readonly { key: keyof CpuState; oldValue: number; newValue: number }[];
  /** F レジスタのうち変化したビット（旧 F XOR 新 F）。フラグバッジの強調用。 */
  changedFlags: number;
  /** kind は 'fetch'（オペコード・即値）か 'data'（それ以外）。 */
  memoryReads: readonly { address: number; value: number; kind: 'fetch' | 'data' }[];
  /** status が 'written' 以外なら oldValue のまま変わっていない。 */
  memoryWrites: readonly {
    address: number; oldValue: number; newValue: number; status: MemoryWriteStatus;
  }[];
  ioEvents: readonly { direction: 'in' | 'out'; port: number; value: number }[];
}
```

* `stateChanges` は、実行前に取った状態の控えと実行後を比べて作る（`diffPackedState`）。命令の処理は記録を意識しなくてよい。
* `memoryWrites` の `newValue` は書き込もうとした値で、`status` が `'written'` 以外ならメモリは `oldValue` のまま。
* 配列は `StepResult` を作るたびに新しく作るので、以前の `StepResult` が後の step で書き換わることはない。
* `memoryWrites` の `oldValue` は、書き込みの直前に `peek` で取る（`read` を使うと、将来のメモリマップド I/O で副作用が出るため）。
* ROM への書き込みは `status: 'rom-protected'` の項目として残るので、UI は保護違反を表示できる。
* Phase 1 では毎回すべてを記録する。高速実行時の記録の間引きは、連続実行ループを作る Phase 2 で実測してから決める（→ Phase 2 のステップ 6 でブラウザで実測し、全記録のままで足りるので入れないと決めた。その後ステップ 10 で、CPU が遅い状態では 4MHz に届かないことが分かり、入れるかどうかの判断を残している。P2-8.3）。記録は 1 か所に閉じているので、命令の処理を変えずに切り替えられる（→ Phase 3 で、記録を間引くのではなく、型付き配列に取る形へ替えた。P3-3、P3-7）。
  * 参考値（Phase 1 完了時点、開発機の Node.js 24、すべて記録したまま）: メモリを埋めるループで約 190 万命令 / 秒、約 1,300 万 T ステート / 秒。実機 4MHz（400 万 T ステート / 秒）の 3 倍ほどで、ブラウザ上での値は Phase 2 で測り直す。
* **巻き戻しとやり直し**: `stateChanges` と、`status` が `'written'` の `memoryWrites` を新しい順に旧値へ戻すと、実行前の状態とメモリに一致する。古い順に新値を当て直すと、実行後に一致する（結合テストで確認している）。`'rom-protected'` と `'unmapped'` の書き込みは、メモリが変わっていないので戻す対象にしない。
* `ioEvents` はポートの読み書きの記録で、デバイス側の内部状態（受信バッファの残りなど）は含まない。デバイスの巻き戻しは、デバイスを作る Phase 2 と履歴を作る Phase 3 で設計する（→ Phase 3 で、デバイスが「戻し方とやり直し方」を届ける形にした。P3-5）。

### 7. テスト方針

アセンブラは Phase 2 なので、プログラムは機械語のバイト列で書く。`tests/helpers/machine.ts` が次を提供する。

* `createTestMachine({ program, origin?, regions?, state? })`: メモリ・I/O・CPU を組み立て、`program` を `origin`（既定 `0x0000`）へロードし、`PC` を `origin` にする。`state` で初期状態を上書きできる。既定のメモリ構成は全域 RAM。
* `stepN(n)`: ちょうど `n` 回実行して結果を返す。
* `runUntilHalt(maxSteps)`: `HALT` 命令を実行するまで繰り返し、回数と T ステートの合計を返す。上限（既定 1 万回）に達したら例外にする（無限ループでテストが固まらないようにする）。
* どちらも、未実装のオペコードに出会ったらアドレスとオペコードを示して例外にする。
* テストの中で CPU を繰り返し実行するときは、必ずこの 2 つか上限つきのループを使う。実装が壊れて戻り先などが狂うと、上限のないループはテストごと固まるため。
* `RecordingIODevice`: 記録用の I/O モックデバイス。全ポートに割り当て済みで、読み出す値をポートごとに設定できる。

命令ごとのテストには `tests/helpers/instruction.ts` を使う。

* `executeOne(options)`: 命令を 1 つだけ実行し、前後の状態と `StepResult` を返す。初期状態は、全レジスタが互いに違う値を持つ `DISTINCT_STATE`（レジスタの取り違えが結果に現れるようにするため）。
* `expectedAfter(before, length, changes)`: 実行前の状態から `PC` と `R` を進め、期待する変化を重ねた状態を作る。実行後の状態と丸ごと比べることで、「指定したもの以外は何も変わっていない」（フラグを含む）ことまで確かめる。

| テスト対象 | 主な観点 |
| :--- | :--- |
| `MappedMemory` | ROM への書き込みが無視され `'rom-protected'` が返る。ROM / RAM 境界（`0x3FFF` と `0x4000`）。未割り当て領域。`load` は ROM に書ける。構成誤りの例外。アドレス・値のマスク |
| `PortIOBus` | 割り当て、二重割り当ての例外、未割り当てポートの `0xFF`、ポートのマスク |
| `alu.ts` | 8bit 演算は全入力（256 × 256 × キャリー入力）を、1 ビットずつ計算する素朴な参照実装と突き合わせる。`ADD HL,ss` は全入力が 2^32 通りあるので、境界値の総当たりと固定の種の疑似乱数 2 万組で突き合わせる。加えて境界値（`0x7F + 1`、`0x80 - 1`、`0xFF + 1`、`0x00 - 1`、`0x0F + 1`、`0x10 - 1`）を期待値つきで明記する |
| 命令グループごと | オペコード 1 つずつ、レジスタ・メモリ・フラグ・`PC`・T ステートを検証。フラグを変えない命令は `F` が不変であることも確認する |
| 分岐 | 各 `cc` の成立 / 不成立、`JR` の前方・後方と `0xFFFF` またぎ、`CALL` / `RET` の入れ子、`SP` の一周 |
| 16bit の読み書き | リトルエンディアンの順序、`0xFFFF` をまたぐ読み書き |
| `HALT` | 実行後の `PC` と `halted`、以後の `step()` が `'halted'` を返し続けること、`reset()` で解除されること |
| `StepResult` | `stateChanges` の旧値・新値、`changedFlags`、読み書きの記録、ROM 書き込みの `'rom-protected'`、未実装オペコードで状態が変わらないこと |
| 結合（`programs.test.ts`） | 標準のメモリマップ（ROM `0x0000`–`0x3FFF` / RAM `0x4000`–`0xFFFF`）で小さなプログラムを `HALT` まで走らせ、最終状態・メモリ・I/O・命令数・T ステートの合計を検証する: ROM の表の合計（ROM への書き込みが無視される）、文字列の出力、UART 風デバイスへのポーリング、サブルーチンによる掛け算、再帰、メモリのコピー、スタックによる逆順、フィボナッチ数列、最大値の探索、16bit カウンタでのメモリ埋め。加えて、`StepResult` の差分だけで巻き戻し・やり直し・途中からの再実行ができること（6 節） |
| 純粋性 | `src/core/` の import 先の検査（2 節） |
| オペコード表（`opcode-coverage.test.ts`） | Z80 のオペコード表を手で書き写した 256 個の期待値と、実際の表を 1 つずつ突き合わせる（1.1 の (a) の 229 個が期待どおりのニーモニックで定義済み、(b) の 27 個が未定義）。定義済みの全命令を 1 回ずつ実行し、ニーモニックの即値の記号（`nn` = 3 バイト、`n` / `e` = 2 バイト）どおりの長さを読むこと、T ステートが 4〜17 であること、`R` が 1 進むこと、どのフィールドも幅からはみ出さないことを確かめる。(b) の 27 個は、すべて `'unimplemented'` を返して状態・メモリ・I/O が変わらないことを確かめる（Phase 4 で、命令は 252 個、命令でないのはプレフィックスの 4 個になり、テストもそれに合わせた。P4-2） |

### 8. 実装計画

各ステップが Codex レビューの 1 単位で、1 コミット（または 1 つの小さなコミット群）にする。ステップごとに `npm run typecheck` と `npm run test` を通し、変更ファイルの一覧と両コマンドの結果を報告してから次へ進む（必要に応じて、間に Codex レビューが入る）。

| # | ステップ | 内容 | 状態 |
| :--- | :--- | :--- | :--- |
| 0 | 土台 | `git init`、`package.json`、`tsconfig.json`、`tests/tsconfig.json`、`vitest.config.ts`、`.gitignore`、純粋性テスト | 完了 |
| 1 | バス層 | `MemoryBus` / `IOBus`、`MappedMemory`、`PortIOBus` とテスト | 完了 |
| 2 | 状態と演算 | `CpuState`、フラグ定数、`alu.ts` と全数テスト | 完了 |
| 3 | CPU の骨格 | `Z80Cpu`、オペコード表、`StepResult` と記録係、`NOP` / `HALT`、未実装オペコード、テストヘルパー | 完了 |
| 4 | 8bit 転送 | `load8.ts`（77 オペコード） | 完了 |
| 5 | 16bit 転送とスタック | `load16.ts`（15 オペコード） | 完了 |
| 6 | 算術・論理 | `arithmetic8.ts`（88 オペコード）、`arithmetic16.ts`（12 オペコード） | 完了 |
| 7 | 分岐 | `jump.ts`（33 オペコード） | 完了 |
| 8 | 仕上げ | `io.ts`（2 オペコード）、結合テスト、オペコード表の網羅テスト、この文書を実装に合わせて更新 | 完了 |

Phase 1 の完了条件: 上記すべてのテストが通り、`npm run typecheck` がエラーゼロで、この文書がコードと一致していること。

**完了時点の状態**: 229 オペコード（制御 2 + 8bit 転送 77 + 16bit 転送とスタック 15 + 算術・論理 100 + 分岐 33 + I/O 2）を登録済み。テストは 21 ファイル・919 件がすべて通り、`npm run typecheck` はエラーゼロ。`docs/codex-review-prompt.md` はまだ配置されていない（9 節）。

### 9. 決定事項

設計の提示後に Gemini が確定した内容。本文の各節には反映済みで、ここは経緯の記録として残す。

| 項目 | 決定 |
| :--- | :--- |
| `ADC A,s` / `SBC A,s` | Phase 1 に含める |
| 16bit の `INC ss` / `DEC ss` / `ADD HL,ss` | Phase 1 に含める |
| `IN A,(n)` / `OUT (n),A` | Phase 1 に含める |
| `DJNZ`、`RST`、`EX` 系、`EXX`、`CPL`、`SCF`、`CCF` | Phase 2 の冒頭で実装する |
| `DI` / `EI` | Phase 4 で割り込みと一緒に実装する |
| `docs/codex-review-prompt.md` | Gemini 側が用意する。Phase 1 完了時点では未配置で、Phase 2 のステップ 2 の後に配置した |
| リセット時の値（5.1） | 承認。実機に合わせて `A = F = 0xFF`、`SP = 0xFFFF` |
| 未定義ビット 3 / 5（5.6） | 承認。演算結果から写す |
| T ステート（5.7） | 承認。Phase 1 から数え、条件付き命令は成立・不成立に応じた値を計上する |
| 未割り当て領域の読み出し（4.1、4.2） | 承認。`0xFF` を返す |
| 未実装オペコード（5.4） | 承認。状態を変えず、`PC` もフェッチ前の値のまま `status: 'unimplemented'` を返す |

---

## Phase 2: 周辺 I/O・既存アセンブラ統合・基本 UI

節番号は Phase 1 と区別するため `P2-` を付ける。Phase 1 の節は「Phase 1 の 5.4 節」のように書く。

### P2-1. 範囲

Phase 2 で作るものは次の 6 つ。ヘッドレスで検証できるもの（1〜5）を先に作り、UI（6）はその上に載せる。

1. 残りの非プレフィックス命令 16 オペコード（`src/core/cpu/`）
2. 仮想デバイス: UART、8bit LED、DIP スイッチ、7 セグメント LED（`src/core/devices/`）
3. ボード（メモリ・I/O・デバイス・CPU の結線）と、ブレークポイントつきの連続実行（`src/core/board/`）
4. アセンブラの組み込みと逆アセンブラ（`src/assembler/`）
5. プリセットのサンプルプログラム（`src/roms/samples/`）
6. ダークテーマのダッシュボード UI（`src/ui/`）

Phase 2 では作らないもの: `Step Back`・履歴スライダー・履歴の記録（Phase 3）、表裏レジスタの入れ替わりやスタック増減の演出（Phase 3）、プレフィックス命令と割り込み（Phase 4）、BASIC ROM（Phase 4）。

### P2-2. 残りの非プレフィックス命令

16 オペコードを足し、定義済みは 245、未定義は Phase 4 の 11（`RLCA` `RRCA` `RLA` `RRA` `DAA` `DI` `EI` とプレフィックス 4 つ）になる。

| 命令 | オペコード | T | 動作とフラグ | 置き場所 |
| :--- | :--- | :--- | :--- | :--- |
| `DJNZ e` | `10` | 成立 13 / 不成立 8 | `B` を 1 減らし、0 でなければ相対ジャンプ。フラグは不変。変位の扱いは `JR` と同じ | `jump.ts` |
| `RST p` | `C7,CF,…,FF` | 11 | 次の命令のアドレスを積み、`PC = p`（`0x00, 0x08, …, 0x38`）。フラグは不変 | `jump.ts` |
| `EX DE,HL` | `EB` | 4 | `DE` と `HL` を入れ替える。フラグは不変 | `exchange.ts`（新規） |
| `EX AF,AF'` | `08` | 4 | `AF` と `AF'` を入れ替える（`F` は `F'` の値になる） | `exchange.ts` |
| `EXX` | `D9` | 4 | `BC` `DE` `HL` を裏レジスタと入れ替える。フラグは不変 | `exchange.ts` |
| `EX (SP),HL` | `E3` | 19 | `L` ↔ `(SP)`、`H` ↔ `(SP+1)`。メモリアクセスは、下位を読む → 上位を読む → 上位を書く → 下位を書く、の順。`SP` とフラグは不変 | `exchange.ts` |
| `CPL` | `2F` | 4 | `A` を反転。`H = 1`、`N = 1`、`S` `Z` `P/V` `C` は不変 | `accumulator.ts`（新規） |
| `SCF` | `37` | 4 | `C = 1`、`H = 0`、`N = 0`、`S` `Z` `P/V` は不変 | `accumulator.ts` |
| `CCF` | `3F` | 4 | `H` = 元の `C`、`C` を反転、`N = 0`、`S` `Z` `P/V` は不変 | `accumulator.ts` |

* `CPL` / `SCF` / `CCF` のフラグ計算は、Phase 1 の演算と同じく `alu.ts` の純粋関数（`cpl8(a, flags)` / `scf(a, flags)` / `ccf(a, flags)`）に置き、`A` と `F` の全組み合わせ（256 × 256）を参照実装と突き合わせる。
* 未定義ビット 3 / 5 は、3 命令とも実行後の `A` から写す。実機の `SCF` / `CCF` は直前の命令に依存する内部状態（Q レジスタ）の影響を受けるが、要件が対象外としているので再現しない。
* `EX AF,AF'` は `F` を `F'` の値に入れ替えるので、`StepResult` の `changedFlags` には入れ替え前後の差が現れる。`EXX` は、値が変わったレジスタ（最大 12 個）が `stateChanges` に現れる。表と裏が同じ値のレジスタは現れないので、Phase 3 の入れ替えの演出は、これではなくオペコード情報のニーモニックで判定する（P3-8 (c)）。
* `EX (SP),HL` でスタックが ROM を指している場合、書き込みは無視されるが `HL` には読んだ値が入る（Phase 1 の `INC (HL)` と同じ考え方）。
* `DJNZ` は `B = 0x00` から始めると `0xFF` になって成立するので、256 回まわる。`B` が 0 になっても Z フラグは立てない。
* `accumulator.ts` は「`A` とフラグだけを操作する命令」の置き場所で、Phase 4 の `RLCA` / `RRCA` / `RLA` / `RRA` / `DAA` もここに入れる。
* `RST` のニーモニックは、逆アセンブル結果をそのままアセンブルできるよう `RST 0x38` の形にする。

### P2-3. 仮想デバイス（`src/core/devices/`）

デバイスはすべて純粋 TypeScript で、Phase 1 の `IODevice`（`read?(port)` / `write?(port, value)`）を広げた `Device<State>` を実装する。どのデバイスも次の 4 つを持つ。

* `ports`: 割り当て先のポート番号の一覧。`PortIOBus.attach(device.ports, device)` にそのまま渡す。
* `reset()`: 電源投入時の状態に戻す。
* `getState()`: UI の描画に使う、素のデータのコピーを返す。
* `changeListener`（Phase 3 で追加）: 状態の変化の届け先。巻き戻しは、状態を書き戻すのではなく、デバイスが届ける「戻し方とやり直し方」で行う（P3-5）。

```
src/core/devices/
├── device.ts                   # Device<State>、DeviceChange / DeviceChangeListener（Phase 3）と、ポート番号・8bit 値の検査
├── ports.ts                    # 固定ポートマップの定数
├── byte-queue.ts               # 固定容量の待ち行列（リングバッファ）。core の外へは公開しない
├── uart.ts                     # Uart と、ステータス・制御のビット定数
├── led-array.ts                # LedArray
├── dip-switch.ts               # DipSwitch
└── seven-segment-display.ts    # SevenSegmentDisplay と、セグメントのビット定数
```

* ポート番号は `devices/ports.ts` に定数として置く。`0x20`（予約）にはデバイスを割り当てないので、読むと `0xFF` が返る。
* ポート番号と容量は構築時のオプションで変えられる（既定値は要件のポートマップ）。テストで別のポートに載せたり、小さな容量で境界を確かめたりするため。
* CPU 側の入口（`read` / `write`）は、Phase 1 のバスと同じく値を黙ってマスクする。**ホスト側の操作（`setValue`、`toggle`、`receive`、構築時のオプション）は、範囲外の値を例外にする**（`MappedMemory.load` や `Z80Cpu.setState` と同じ考え方）。例外を投げた場合、状態は変わらない。
* 入力専用・出力専用のデバイスは、使わない側のメソッドを持たない（`LedArray` と `SevenSegmentDisplay` には `read` が無く、`DipSwitch` には `write` が無い）。読めないポートを読むと `0xFF`、書けないポートへの書き込みは無視、という動作はバスが受け持つ。

#### P2-3.1 UART（ポート `0x00` / `0x01`）

| 操作 | 動作 |
| :--- | :--- |
| `0x00` を読む | 受信 FIFO の先頭を 1 バイト取り出す。空なら `0x00` |
| `0x00` へ書く | 送信バッファの末尾に 1 バイト足す（UI が引き取ってターミナルに表示する） |
| `0x01` を読む | bit0 = 受信 FIFO が空でない、bit1 = 送信可能（常に 1）、bit2 = Break フラグ、bit3–7 = 0。読んでも何も変わらない |
| `0x01` へ書く | bit0 と bit1 は、1 を書いたときだけ作用するワンショット（0 は何もしない）: bit0 = 1 で受信 FIFO を空にし、bit1 = 1 で Break フラグを消す。bit2 は受信割り込みの許可で、書いた値をそのまま保持する（1 で有効・0 で解除。Phase 2 では保持だけ。Phase 4 から、有効のあいだ、受信 FIFO が空でなければ INT を要求する。P4-6 (d)）。bit3–7 は無視する |

ホスト側（UI・テスト）から呼ぶ操作:

* `receive(data)`: 受信 FIFO に入れる（1 バイト、または配列）。入った数を返す。容量は既定 4096 バイト（構築時に変更可）。`0x00`–`0xFF` の整数でない値が含まれていれば例外にし、その場合は 1 バイトも入れない。
* `sendBreak()`: Break フラグを立て、`0x03` を受信 FIFO に入れる。
* `takeOutput()`: 送信バッファの中身をすべて取り出して空にする。

`getState()` が返すもの: `rxCount`（受信 FIFO のバイト数）、`rxCapacity`、`rxDroppedCount`、`breakDetected`、`rxInterruptEnabled`、`txCount`、`txDroppedCount`。FIFO の中身そのものは含めない（1 フレームごとに 4KB を複製しないため）。中身が要るとき（巻き戻しの検証）は、Phase 3 で足した `peekReceived()` で写しを取る。

決めておくこと:

* **受信 FIFO があふれたとき**は、入りきらない分（新しい側）を捨て、捨てた数を `rxDroppedCount` に積む。UI はこの数が増えたら警告を出す。累計なので、FIFO を読み切っても、制御 bit0 で消しても 0 には戻らない（`reset()` で戻る）。
* 受信 FIFO が満杯のときに `sendBreak()` を呼ぶと、`0x03` は捨てられる（`rxDroppedCount` に数える）が、Break フラグは必ず立つ。
* `receive` で `0x03` を入れただけでは Break フラグは立たない。フラグを立てるのは `sendBreak()` だけ。
* **送信バッファ**は上限 64KB で、超えたら古い側を捨て、捨てた数を `txDroppedCount` に積む（ヘッドレス実行で誰も引き取らない場合に際限なく増えないようにするため）。
* 送信は即時に完了するものとし、「送信可能」は常に 1。
* **制御 bit2 は書くたびに上書きされる。** 受信 FIFO を消すつもりで `0x01` を書くと、受信割り込みの許可も解除される。許可を保ったまま消すには `0x05` を書く。
* `reset()` は、受信 FIFO・送信バッファ・Break フラグ・受信割り込みの許可・捨てた数の累計を、すべて初期化する。
* 出力を「コールバックで通知する」形にしないのは、4MHz 相当の実行中に 1 バイトごとに UI 側のコードを呼ばないため。UI は 1 フレームに 1 回 `takeOutput()` を呼ぶ。

改行の変換とローカルエコーは UART ではなくターミナル（UI 側、P2-8.5）の役目とする。UART は 8bit の値をそのまま運ぶ。

#### P2-3.2 LED・DIP スイッチ・7 セグメント LED

| デバイス | ポート | 動作 |
| :--- | :--- | :--- |
| `LedArray` | `0x10`（W） | 書いた値を保持する。bit0 が LED 0。初期値 `0x00`。読むと `0xFF`（`read` を持たない） |
| `DipSwitch` | `0x11`（R） | ホスト側の `setValue(value)` / `toggle(bit)` で決めた値を返す。初期値 `0x00`（構築時に変更可）。書き込みは無視する（`write` を持たない） |
| `SevenSegmentDisplay` | `0x12`–`0x15`（W） | ポートごとに 1 桁のセグメントビットを保持する（`bit0=a … bit6=g, bit7=DP`、1 で点灯）。初期値はすべて `0x00`。**`0x12` が左端の桁**、`0x15` が右端。`getState().digits` は添字 0 が左端 |

* 7 セグは書かれた値をそのまま保持し、数字への変換はしない。数字の形（`0x3F` = 0、`0x06` = 1 …）はプログラム側が表として持つ。
* `DipSwitch.reset()` は構築時の値に戻す操作として用意するが、ボードの Reset はこれを呼ばない（P2-4.1。物理スイッチは人が動かすまで変わらないため）。

### P2-4. ボードと実行制御（`src/core/board/`）

CPU・バス・デバイスを組み合わせた「仮想ワンボードマイコン」そのものを置く場所。UI にもテストにも同じ組み立てを使わせるために設ける（`CLAUDE.md` の構成図にも追記済み）。

```
src/core/board/
├── board.ts                    # Board、BoardOptions（Phase 3）、STANDARD_MEMORY_MAP、ProgramImage / ProgramSegment
├── run.ts                      # runBatch と、RunLimits / RunSummary / StopReason
└── watch.ts                    # Watchpoint の照合: WatchSet、WatchTarget / WatchHit / StepAccesses（Stage 2a。S2a-3）
```

#### P2-4.1 `Board`

```ts
class Board {
  readonly memory: MappedMemory;   // STANDARD_MEMORY_MAP: ROM 0x0000–0x3FFF / RAM 0x4000–0xFFFF
  readonly io: PortIOBus;
  readonly cpu: Z80Cpu;
  readonly uart: Uart;
  readonly leds: LedArray;
  readonly dip: DipSwitch;
  readonly sevenSegment: SevenSegmentDisplay;

  constructor(options?: BoardOptions); // 構成は固定（要件「メモリ構成とプログラムの配置」）。変えられるのは履歴の容量だけ
  /** 実行を始めるアドレス。プログラムを置いていなければ 0x0000。 */
  get entry(): number;
  /** メモリを消してからプログラムを置き、reset() する。 */
  loadProgram(image: ProgramImage): void;
  /** CPU とデバイスを初期化し、PC を開始アドレスにする。メモリは変えない。 */
  reset(): void;
  /** 1 命令（停止中なら 1 サイクル）を実行する。 */
  step(): StepResult;
  // Phase 3 で足したもの（history、advance()、lastStep、totalSteps / totalTStates）は P3-6
}

interface ProgramSegment {
  readonly address: number;            // 0x0000–0xFFFF
  readonly bytes: ArrayLike<number>;   // 0x00–0xFF の整数の並び
}

interface ProgramImage {
  readonly segments: readonly ProgramSegment[];
  /** 実行を始めるアドレス。 */
  readonly entry: number;
}
```

* デバイスは、各デバイスが公開する `ports` をそのまま使って `PortIOBus` に割り当てる（番号の正本は `devices/ports.ts`）。予約のポート `0x20` を含め、ほかのポートにはデバイスが無い（読むと `0xFF`、書き込みは無視）。
* `loadProgram` は ROM 領域にも書く（ROM を焼くのと同じ扱い）。`ORG 0x0000` で始まるプログラムは ROM に入るので、自分自身を書き換える命令は無視され、変数は RAM（`0x4000` 以降）に置く必要がある。ROM 保護を体験できる既定の構成になる。
* メモリを消すために、`MappedMemory` にホスト側の操作 `clear()` を足した（4.1 節）。
* **`loadProgram` の検査**: メモリに触れる前にプログラム全体を調べ、誤りがあれば `RangeError` を投げる。その場合、メモリ・CPU・デバイス・開始アドレスは一切変わらない。
  * 開始アドレス、セグメントのアドレスが `0x0000`–`0xFFFF` の整数でない
  * セグメントが `0xFFFF` を越える
  * 値が `0x00`–`0xFF` の整数でない
  * セグメントの長さが 0 以上の整数でない（配列でない `ArrayLike` を渡した場合）
  * セグメントどうしが重なる（後から置いたほうが黙って勝つ、という動きにしない。アセンブラが `ORG` の重なりを検出しないため、ここが最後の砦になる）
* 開始アドレスと、各セグメントのアドレス・長さ・値は 1 度だけ読み、検査を通った写しをメモリに置く。読むたびに値の変わる入力でも、検査の後で読み直した値のために、メモリを消した後で失敗することは無い。
* セグメントの並び順は問わない。隣り合う（重ならない）セグメント、長さ 0 のセグメント、セグメントが 1 つも無いプログラム（メモリを消して開始アドレスだけ決める）は受け付ける。長さ 0 のセグメントも、アドレスの範囲は検査する。
* **`reset()` が初期化するもの**: CPU の全レジスタ、UART（受信 FIFO・送信バッファ・Break・制御ビット）、LED、7 セグ。**初期化しないもの**: メモリ（RAM の内容も残る）、DIP スイッチ（物理スイッチなので人が動かすまで変わらない）、開始アドレス。Phase 3 で、履歴（記録）と、命令数・T ステート数の累計も初期化するようにした。記録するかどうかの設定は変えない（P3-6）。
* **開始アドレス**: リセット後の `PC` は `ProgramImage.entry`。アセンブラ側では、ソースに `.ENT` 指定があればその値、無ければ最初に命令を出力した行のアドレスにする（P2-5.2）。プログラムを置いていないボードでは `0x0000`。
* **`step()`**: UI の Step も連続実行も、CPU を直接ではなくボードを通して進める。Phase 4 で、デバイスからの割り込み要求を 1 命令ごとに CPU へ渡す場所になる（→ Phase 4 では、渡すのではなく、CPU が命令の前に線を読む形にした。線は `Board` のコンストラクターでつなぐ。P4-6 (a)）。Phase 2 では `cpu.step()` を呼ぶだけだった。Phase 3 で、履歴を通して進める形（`advance()`）に替えた（P3-6）。

#### P2-4.2 連続実行

```ts
interface RunLimits {
  readonly maxSteps?: number;                  // 命令数の上限（0 以上の整数）
  readonly maxTStates?: number;                // T ステートの上限（0 以上の有限の数。整数でなくてよい）
  readonly breakpoints?: ReadonlySet<number>;  // これから実行する命令の PC と照合する
  readonly ignoreBreakpointAtStart?: boolean;  // ブレークポイント上から再開するとき用
  readonly watchpoints?: WatchSet;             // Stage 2a（S2a-3 (c)）。当たったステップの後で止まる
}

// 'waiting' は Phase 4（P4-6 (e)）、'watchpoint' は Stage 2a（S2a-3 (c)）
type StopReason = 'limit' | 'breakpoint' | 'watchpoint' | 'halted' | 'waiting' | 'unimplemented';

interface RunSummary {
  readonly steps: number;                // 実行した命令数
  readonly tStates: number;              // 消費した T ステートの合計
  readonly stopReason: StopReason;
  readonly last: StepResult | undefined; // 最後に進めた命令の結果（ハイライト用）。1 命令も進めなければ undefined
  readonly watch: WatchHit | undefined;  // 'watchpoint' のときの当たったもの。ほかでは undefined（Stage 2a）
}

function runBatch(board: Board, limits: RunLimits): RunSummary;
```

* 上限を必ず 1 つは渡す（どちらも無ければ `RangeError`）。無限ループで戻ってこない呼び出しを作らないため。上限の値が不正（負、`NaN`、無限大、整数でない `maxSteps`）な場合も `RangeError` で、何も実行しない。
* `maxSteps` と `maxTStates` は 1 度だけ読み、検査した値で進める。読むたびに値の変わる入力でも、検査していない値では進めない（Phase 2 までは 2 回読んでいて、普通の値で渡すことを前提にしていた。P2-13、P3-12）。
* **上限の値についての前提**（検査していない。P2-13）: 2^53 を越える上限は渡さない（命令数と T ステートの合計を正確に数えられなくなり、上限に届かなくなる）。UI が渡すのは、1 回に 2,000 命令まで、T ステートは 400,000 まで。
* **1 命令ごとの確認の順序**:
  1. ブレークポイント（次に実行する命令のアドレス）→ `'breakpoint'`。その命令はまだ実行していない
  2. 上限（`steps >= maxSteps` または `tStates >= maxTStates`）→ `'limit'`
  3. 命令を実行し、未実装なら `'unimplemented'`、`HALT` を実行したら `'halted'`
  （Stage 2a で、3 の実行の直後・`HALT` の確認の前に、Watchpoint の照合を足した → `'watchpoint'`。S2a-3 (c)）
* ブレークポイントを上限より先に見るので、上限ちょうどでブレークポイントに着いた場合は `'breakpoint'` を返す（UI が「止まった」ことを 1 フレーム遅れずに知るため）。
* **`maxTStates`**: 合計が上限に達するまで実行するので、最後の命令の分だけ越えることがある（命令の途中では止められない）。越えた分を次の呼び出しの上限から引けば、長い目で見た速度は一定になる（UI の実行ループ P2-8.3 がそうする）。
* 上限が `0` の呼び出しは正当で、何も実行せず `'limit'` を返す（ただしブレークポイント上なら `'breakpoint'`）。
* **`ignoreBreakpointAtStart`**: その呼び出しで最初に実行する命令に限ってブレークポイントを無視する。2 つ目以降の命令には効かないので、`JR $` のように自分へ戻る命令の上では 1 命令だけ実行してまた止まる。
* ブレークポイントは命令の先頭アドレスとだけ照合する。即値など命令の途中のアドレスに置いても止まらない。
* **Phase 4 で足した例外が 2 つある**（P4-6 (g)）: 次のステップが割り込みの受け付けなら止まらない（処理から戻って、その番地の命令を実行する直前に止まる）。くり返す命令（`LDIR` など）は、くり返しの途中では止まらない（最初の 1 回の前だけ止まる）。
* Phase 3 で、命令ごとに `StepResult` を作るのをやめ、履歴の過去の位置からも進められるようにした（P3-6）。上の決まりは変わらない。
* **`'halted'`**: `HALT` 命令を実行した時点で返す（`HALT` も命令数に数える）。最初から停止している CPU に対しては、何も実行せず（`R` も進めず）`'halted'` を返す。Phase 2 には割り込みが無いので、停止した CPU は `reset()` まで動かない。Phase 4 で割り込みを入れるときに、ここは「割り込みを待って 4 T ずつ進める」動きに変える（→ Phase 4 では、進めずに `'waiting'` で戻る形にした。割り込みで起きられない停止は、今までどおり `'halted'`。P4-6 (e)。また、「停止しているので進めない」と判断するのは、履歴の最新の位置にいるときだけにした。過去の位置では、停止していても先の記録をなぞって進む。P4-6 (g)）。
* **`'unimplemented'`**: 未実装のオペコードの手前まで実行して返す。その命令は `steps` に数えず、`last` には未実装を示す `StepResult`（`status: 'unimplemented'`）を入れる。状態は変わらないので、もう一度呼んでも同じ結果になる。
* `last` は、1 命令も実行しなかった場合（最初からブレークポイント・上限 0・停止中）は `undefined`。
* 時刻や `requestAnimationFrame` はここでは扱わない。「1 フレームに何命令ぶん進めるか」は UI 側（P2-8.3）が決め、この関数は言われた分だけ進める。

### P2-5. アセンブラの組み込み（`src/assembler/`）

#### P2-5.1 ライブラリの選定

2026-12-13 に npm で候補を調べ、一時フォルダーで動かして確かめた。**`@asm80/core` を採用する**（Gemini 承認済み）。

| 候補 | ライセンス | 確認した内容 | 判定 |
| :--- | :--- | :--- | :--- |
| `@asm80/core` 1.3.0 | MIT | `"type": "module"`、外部への import なし（Node.js の `fs` なども使わない）、最終更新 2026-10。Vite 8.4.2 の本番ビルドが警告なしで通り、129KB（gzip 33KB） | **採用** |
| `z80-asm` 2.3.0 | MIT | ESM だが `fs` / `path` を import している。npm が「公開を終了した」と警告する | 不採用 |
| `maz` 0.6.1 | MIT | CommonJS で、CLI 用の依存（`chalk` など）を持つ。動作は試していない | 不採用 |
| `@andrivet/z80-assembler` 2.0.0 | GPLv3 | — | ライセンス条件を満たさない |
| `@jhlagado/azm` 0.4.0 | GPL-3.0-only | — | ライセンス条件を満たさない |

`@asm80/core` で確かめたこと:

* `compile(source, fileSystem, { assembler: 'z80' })` が Promise を返し、結果の `dump` に行ごとの `numline`（1 始まりの行番号）、`addr`（アドレス）、`lens`（バイト列）が入る。**ソースマップはこの 3 つから作れる。**
* ラベル、前方参照、`ORG`、`EQU`、`DB`（文字列を含む）、`DW`、`DS`、`.ENT` が使える。数値は `0x1F`、`$1F`、`1Fh`、`%1010`、`1010B`、8 進の `17Q` / `17O`、10 進が通り（`BIT` / `SET` / `RES` のビット番号だけは 10 進。下の表）、ニーモニックは大文字・小文字を問わない。
* Phase 2 で足す 16 命令も、Phase 4 のプレフィックス命令（`LD A,(IX+5)`、`LDIR` など）もアセンブルできる。
* エラーは例外で届き、行番号を含む。エラーの後にもう一度呼んでも正常に動く。

弱点と、アダプタでの扱い（ステップ 3 の実装で確かめた内容に更新済み）:

| 弱点 | 扱い |
| :--- | :--- |
| TypeScript の型定義が無い | 使う範囲（`compile` と、`DUP` を見るために包む Z80 の CPU を取り出す `asm.cpus`（どちらもパッケージの入口から。P2-5.3））の型宣言を `src/assembler/asm80-core.d.ts` に置く。戻り値と例外は `unknown` として受け取り、アダプタが実行時に形を確かめてから使う |
| エラーが `Error` ではないオブジェクトで届き、行番号の入り方が場合によって違う | アダプタが 1 つの形（行番号とメッセージ）にそろえる。誤りのあった行そのもの（`s`）を優先し、無ければ 1 パス目の現在行（`wline`）を使う。2 パス目の誤りでは `wline` が無関係な行を指すため。行番号が取れなければ「行不明」として返す |
| 一部のエラー（届かない相対ジャンプ、範囲外のインデックス変位）は、本当の理由と行番号を失い、汎用のメッセージと最後の行の番号になる。理由はライブラリがコンソールに出すだけ | **アダプタが取り直す。** この場合に限り、誤りを集めるモード（`relaxed: true`）でもう一度アセンブルすると理由と行番号が残っているので、それを返す（CPU は、通常のモードと同じ Z80 の CPU を、`DUP` を見る包み無しで渡す。S2a-12 (q)）。取り直せなかった場合は、届いた行番号をそのまま返す。どちらの場合も、UI はエラーを表示するときに `1〜総行数` の範囲に収める（Gemini の決定どおり、安全策として残す） |
| `relaxed` はライブラリの文書に無く、ラベルの二重定義を見逃す | 成功・失敗の判定には使わない。上の取り直しにだけ使う |
| 範囲外のアドレス（`ORG 0x10000`、`ORG -1`、`0xFFFF` を越えて続く出力）、重なる `ORG`、範囲外の `.ENT` を検出しない | アダプタ（`program-builder.ts`）が検査し、その行のエラーにする。範囲外の `ORG` は、後ろの `ORG` で範囲内へ戻していても、`ORG` の行のエラーにする（ライブラリが `ORG` の行に残すアドレスを見る。`.IF` で飛ばした側の `ORG` は見ない） |
| 16bit に収まらない値（`LD HL,0x12345`、`DW 65536`）を、上位バイトが 255 を越えたまま返す。負の値は負のまま返すことがある（`DW -1` → `-1, -1`） | -128〜255 の整数だけを受け付け、負の値は 2 の補数の 1 バイトにする（`DB -1` → `0xFF`）。それ以外は「Value out of range」のエラーにする。ASCII でない文字の `DB "あ"` もこれで止まる。**`DW` の負の値**は、下位バイトが -255 まで下がって返る（`DW -129` → `-129, -1`。下位 = 値 % 256、上位 = floor(値 / 256)）ので、アダプタが先に下位 8bit のバイトへ直す（`0x7F, 0xFF`）。16bit に収まるかどうかは上位バイトで決まるので、`DW -32769`（`-1, -129`）はエラーのまま。命令の 16bit の即値（`LD HL,-129`）は、ライブラリが下位を 0〜255 にして返すので、直すのは `DW` だけ |
| 条件付きアセンブル（`.IF`）で飛ばした行にも、バイト列が付いて返る | `ifskip` の付いた行を読み飛ばす |
| `.INCLUDE` / `.INCBIN` はファイルシステムを要求する | Phase 2 では対応しない。ファイルの読み出しを必ず失敗させ、「File inclusion is not supported」のエラーにする。ライブラリが行番号を返さない場合は、ソースから取り込みの行を探す（コメントの中は見ない。見つからなければ行不明） |
| 最初のエラーで止まる | エラーは 1 回に 1 件（`errors` は配列だが、要素は常に 1 つ） |
| 被演算子の括弧が釣り合わない命令を、誤りにせずに違うバイト列にする（`LD A,(IX+1` → `DD 7E`、`BIT 0,(HL` と `BIT 0,(HL))` → `CB 3F`（`SRL A`））か、場所だけ取ってバイトを出力しない（`LD A,(0x8000`、`LD A,(HL`、`LD A,(HL)(`）。閉じていない括弧でも、多くの命令（`ADD A,(HL`、`JP (HL`、`LD HL,(0x8000` など）は誤りにする | アダプタが、命令の行の被演算子（ライブラリが分けた `params`。コメントは除かれ、文字・文字列の定数は `"…"` に書き直してある。定数の中に `"` は書けない）の括弧を、被演算子ごとに数える。定数の中の括弧は数えない（`LD A,'('` は通る。`AF'` の `'` は定数の始まりではない）。釣り合わなければ「Unmatched parentheses in the operands」のエラーにする。そのうえで、命令の行にバイト列が無ければ「Unexpected assembler output: an instruction emitted no bytes」にする（黙って消えた命令。括弧が釣り合っていても起きる: `LD A,()`、`LD A,(1)+2`）。命令の行に `params`（文字列の配列。穴も文字列でないものとみなす）が無いか、被演算子があるのに分ける前の被演算子（`paramstring`）が無ければ、前提と違う出力。どちらのエラーも、`program-builder.ts` がほかの誤りとソースの順で比べる（S2a-12 (j)・(k)） |
| 被演算子を読み違えて、誤りにせずに違う命令か、1 つの命令にならないバイト列にする（`BIT 0,(BC)` → `CB 3F`（`SRL A`）、`LD (HL),(HL)` → `76`（`HALT`）、`JP (IX+1)` → `DD E9`（`JP (IX)`）、`LD A,(IX)+1` → `DD 7E 00`、`LD A,(IX+)` → `DD 7E`（変位が抜け、続くバイトを変位として読む）、`JP ()` → `JP 0x0000`、`CALL (0x1234)` → `CALL 0x1234`） | **命令の照合**（`instruction-check.ts`。P2-5.3）。アダプタが、命令の行のバイト列を CPU の命令の表（core の `decodeInstruction`。逆アセンブラと同じ情報源）で読み直し、1 命令ちょうどか、名前・被演算子の数・それぞれの形がソースと合うかを確かめる。合わなければ「Operands not understood (the assembler produced SRL A)」のように、ライブラリが出した命令を逆アセンブルの書式で添えたエラーにする（1 命令にならなければ、バイト列を添える）。バイト列は作らない（アセンブラの自作にあたらない）。即値・番地・変位の値は比べない（式の値はライブラリを信じる）。表で数の被演算子（ビット番号・`IM` のモード・`RST` の番地）は、数として値を比べる。CPU が実装していない並びは、決めた 2 つ（`IN F,(C)` → `ED 70`、`OUT (C),F` → `ED 71`。P4 で実装しないと決めた並び）だけを受け付け、ほかは「Operands not understood (the assembler produced 0xDD 0x76, which the CPU does not implement)」にする（`LD (HL),(IX+)` → `DD 76`）（S2a-12 (k)・(n)） |
| レジスタと同じ名前の定数があると、括弧の中に空白を入れたレジスタの間接の指定を、番地・ポートの指定にする（`HL EQU 0x4000` の `LD A,( HL )` → `LD A,(0x4000)`、`C EQU 5` の `IN A,( C )` → `IN A,(0x05)`。空白が無ければレジスタ） | 命令の照合で、値を書く被演算子に、同じ命令の別の形の被演算子そのもの（`(HL)`・`(C)` など）を書いていれば、合わないことにする（ソースの読み方が 2 通りある）。表に無い形（`LD A,(R)`、`JP M`）は、ラベルとして読むほかないので、値として通す（S2a-12 (n)） |
| `BIT` / `SET` / `RES` のビット番号を、式として計算せずに 10 進の数字として読み（`parseInt`）、0〜7 かも確かめない（`BIT 0x07,A` → `BIT 0,A`、`BIT 1+1,A` → `BIT 1,A`、`BIT 8,A` → `RES 0,A`、`BIT B3,A` → `NOP`） | 10 進の 0〜7（前後の空白・先頭の 0 は可）だけを受け付け、それ以外は「Bit number must be a decimal number 0-7」のエラーにする。ほかの書き方を正しいバイト列にするには、ビット番号を計算してバイト列を作り直すことになり、アセンブラの自作にあたるので、しない。命令の照合もビット番号を数として比べるので違いに気づくが、理由の分かる文にするため、照合の前に断る（S2a-12 (k)・(n)） |
| `n DUP (…)` を、被演算子の全体の置き換えとして展開し、ほかの値を黙って消す（`DB 5,2 DUP (3)` → `03 03`、`DB 2 DUP (3),9` → `03 03`、`DB 2 DUP (1)+(2)` → `03 03`、`DB X1 DUP (2)` → `02`、`LD A,1 DUP (A,2)(` → `LD A,2`）。行を読むところの処理なので、`.MACRO`・`.REPT` の見出しを除いて、どの行でも同じ（`ORG`・`.IF`・`=`・`DS` も。`DEFM` は `DS` にそろえる）で、マクロの呼び出しの引数も本体に渡す前に置き換える（`M1 7,1 DUP (2,A)` → 引数は `2,A`）。`"…"`・`'…'`・`{…}` は記号に置き換えてから見るので、`{005}` の記号の末尾の数字が回数になる（`M1 7,{005} DUP (2,A)` → 引数は `2,A`）。コロンの無いラベルの行は、置き換えた後で読み直す（`L 7,1 DUP (M1 2,A),9` → `L: M1 2,A`）。展開した本体の行と、読み直した行の被演算子の文（`paramstring`）には、置き換えた `DUP` が残らない。置き換える前の被演算子の文は、命令の行・マクロの呼び出し・コロンの無いラベルの行では、CPU の `parseOpcode` に渡る（マクロの表を探す前、読み直す前。入れ子の呼び出しと `.IF` で飛ばす行も。命令の行は、読んだ後も、1 パス目（`pass1`）の繰り返しで、同じ行番号と文で何度も渡る（今の版では 1 行につき 5 回。`.IF` で飛ばす行は、`pass1` が飛ばすので、最初に読む 1 回だけ。S2a-12 (r)））。出力の各行の `paramstring` も、その行を読んだときの置き換える前の文（`.ERROR` の行だけは、記号を元の文字列に戻す）。データの行（`DB` など）は `parseOpcode` に渡らない。`.MACRO` の本体は、呼び出すまで読まない。`.REPT` の見出しは、プリプロセッサが回数の式として読む（`.REPT 5,1 DUP (2)` → 5 回、`.REPT 1 DUP (2)` → ライブラリのエラー） | **受け付けるのは、`DB`・`DW`（別名も）の被演算子の全体が `n DUP (…)` で、最初の `(` が最後に閉じるものだけ**（`DB 2 DUP (1,2)`、`DB 2 DUP ((1)+(2))`）。ほかは「DUP is supported only as the entire operand list of DB or DW」のエラー（マクロの引数の `DUP` は、本体がデータだけでも断る）。探すのは、ライブラリが行を読むその場（`asm.cpus` の Z80 の CPU の `parseOpcode` を包んで `compile` に渡す）と、出力の各行の `paramstring`（データの行・`ORG` の行・飛ばす行も。`.ERROR` の行は除く）で、見つけた行のうち行番号のいちばん小さい行を指す。使わないマクロの本体と、`.MACRO`・`.REPT` の見出しの行は、ライブラリが行として読まないので見ない（P2-5.3。S2a-12 (k)・(n)・(o)・(p)） |
| マクロを展開するとき、呼び出しの前に印の行（`remark` が `*Macro unroll: ` と呼び出しの文。行番号・行の文・名前が無い）を置き、本体から出力する最初の行に `macro`（マクロの名前）と呼び出しのコメントを入れる（ほかの行の `macro` は `null`。本体の最初の行が入れ子の呼び出しなら、外側のマクロの名前は、外側の本体から直接出力する最初の行に入る）。呼び出しの文は、行頭の空白をまとめ、行末の空白を除いたもの。続けて書いた 2 つの呼び出しと、入れ子の呼び出しは、同じ並び（印・展開・印・展開）になることがある（入れ子では印の行が続くこともある）。`.IF 0` の中の呼び出しは、印の行が飛ばされても、本体の `.ELSE` から先が有効になる | アダプタは、印の行も、展開した行の `macro` も使わない（`DUP` は、ライブラリが行を読むその場と出力の行で見る。上）。マクロの引数の数や、使わない引数は検査しない（S2a-12 (o)・(p)） |
| 被演算子に何千桁もの数字を書くと、行を読む時間が桁数の 2 乗で伸びる（`DUP` を探す正規表現が、数字の `[0-9]+` を、数字の途中から何度も試す。先頭に 0 を 16,000 個付けた `BIT 0…01,A` で 0.4 秒ほど。バイト列は正しい） | 許容する（そう書かないと起きない）。アダプタは、同じ文に当たる、時間の伸びない式（数字 1 桁）で `DUP` を見るので、ライブラリの時間に足さない（P2-5.3。S2a-12 (r)） |
| `.REPT` の本体の行は、`.ENDM` の行の番号で返る（どの繰り返しも） | 許容する。ライブラリのエラーも、アダプタが見つけた誤り（命令の照合など）も、`.ENDM` の行を指す（S2a-12 (n)） |
| 8bit に収まらない `DB`（`DB 256` → `0x00`）と 0 除算（`1/0` → 0）を黙って通す | 検出できない（ライブラリの出力からは元の値が分からない）。許容する |
| `END` の後の行もアセンブルする | 許容する |
| `0xFFFF` をまたいで回り込む相対ジャンプ（`ORG 0xFFFE` の `JR 0x0000`、`ORG 0` の `DJNZ 0xFFFF`）を、届かない扱いにする | 許容する。CPU と逆アセンブラは 16bit で回り込むので、逆アセンブルの表示（`JR 0x0000`）を、元の番地でそのままアセンブルし直すことはできない。届く範囲の計算を直すのはアセンブルそのものの実装にあたるので、アダプタでは補わない |

`dump` のフィールドと `relaxed` は公開の文書に無い部分を含むので、バージョンは `package.json` で 1 つに固定（`"@asm80/core": "1.3.0"`）し、`tests/assembler/asm80-library.test.ts` がアダプタの前提（上の表の各行）を本物のライブラリで確かめる（Z80 の CPU の `parseOpcode` に渡る行と文、出力の行の `paramstring` も）。版を上げてこのテストが落ちたら、アダプタの前提を見直す。

**確かめた書き方**（アダプタのテストにある範囲）: ラベル（コロンあり・なし、ラベルだけの行）、前方参照、`ORG`、`EQU` / `=`、`DB`（数値・文字列・式）/ `DW` / `DS`（埋める値つきも）と `DEFB` / `DEFW` / `DEFS`、`.ENT`、`$`、`.IF` / `.ELSE` / `.ENDIF`、`.MACRO` / `.ENDM`、数値の `0x1F` / `$1F` / `1Fh` / `%1010` / 10 進 / `'A'`、大文字・小文字の混在、タブ、CRLF。これ以外の疑似命令（`.PHASE`、区画の `.CSEG` / `.DSEG`、`.PRAGMA` など）は、例外にならないことだけを確かめてあり、結果は保証しない。`DEFM` は使えない（ライブラリがエラーにする）。

#### P2-5.2 `AssemblerAdapter`

```ts
export interface AssemblerAdapter {
  /** 表示用の名前（例: 'asm80'）。 */
  readonly name: string;
  /** ソースの誤りは { ok: false } で返す。Promise は reject しない。 */
  assemble(source: string): Promise<AssembleResult>;
}

export type AssembleResult =
  | { readonly ok: true; readonly program: AssembledProgram }
  | { readonly ok: false; readonly errors: readonly AssembleError[] };

export interface AssembledSegment {
  readonly address: number;
  readonly bytes: Uint8Array;
}

export interface AssembledProgram {
  /** 連続したバイト列ごとのまとまり。アドレスの昇順で、重ならず、隣り合わない。 */
  readonly segments: readonly AssembledSegment[];
  /** 実行を始めるアドレス（`.ENT` の値。無ければ最初に命令を出力した行のアドレス、それも無ければ 0）。 */
  readonly entry: number;
  readonly sourceMap: SourceMap;
  /** ラベル・定数の名前（大文字）→ 値。ライブラリの内部用の項目は除く。 */
  readonly symbols: ReadonlyMap<string, number>;
}

export interface SourceMapEntry {
  /** ソースの行番号（1 始まり）。 */
  readonly line: number;
  readonly address: number;
  /** この行が出力したバイト数（1 以上）。 */
  readonly length: number;
  /** 'code': Z80 の命令 / 'data': DB・DW などのデータ定義。 */
  readonly kind: 'code' | 'data';
}

export interface SourceMap {
  /** アドレスの昇順。範囲は互いに重ならない。 */
  readonly entries: readonly SourceMapEntry[];
  /** その行が出力した先頭アドレス。バイトを出力しない行は undefined。 */
  addressOfLine(line: number): number | undefined;
  /** そのアドレスを含む行。どの行の出力でもなければ undefined。 */
  entryAt(address: number): SourceMapEntry | undefined;
}

export interface AssembleError {
  /** 1 始まり。分からなければ undefined。 */
  readonly line: number | undefined;
  readonly message: string;
}

export function createAsm80Adapter(): AssemblerAdapter;
export function createSourceMap(entries: readonly SourceMapEntry[]): SourceMap;
```

* UI と `Board` はこのインターフェースだけを使う。`@asm80/core` を import してよいのは `src/assembler/asm80-adapter.ts` の 1 ファイルだけ（パッケージの入口だけ。中のファイルは import しない）とし、境界のテストで守る（P2-9）。
* `src/assembler/` も DOM に依存しない純粋 TypeScript とし、Vitest でヘッドレスに動かす。
* `DS`（領域の確保）はバイトを出力しないので、`segments` にもソースマップにも入らない。その範囲のメモリは `0x00` のまま。埋める値を付けた `DS 3,0xAA` は、その値のバイト列をデータとして出力する。
* `AssembledProgram` の `segments` と `entry` は、そのまま `Board.loadProgram` に渡せる形にしてある（型の上でも `ProgramImage` に代入できる）。
* エラーのメッセージは、ライブラリのもの（英語）をそのまま返す。アダプタが自分で見つけた誤りのメッセージも英語にそろえる。

#### P2-5.3 アダプタの構成

```
src/assembler/
├── index.ts                    # 公開 API（UI はここからだけ import する）
├── types.ts                    # AssemblerAdapter、AssembleResult、SourceMap など
├── source-map.ts               # createSourceMap（行 → アドレスの表、アドレス → 行の二分探索）
├── z80-mnemonics.ts            # Z80 の命令のニーモニック 68 個（命令とデータの区別に使う）
├── program-builder.ts          # 出力した行の並び → AssembledProgram。ライブラリが検査しない誤りの検出
├── asm80-adapter.ts            # @asm80/core の呼び出し、出力の形の確認、エラーの整形
├── instruction-check.ts        # 命令の行のバイト列を CPU の命令の表で読み直し、ソースの命令と見比べる（バイト列は作らない）
├── asm80-core.d.ts             # @asm80/core の、使う部分だけの型宣言
└── disassembler.ts             # disassemble / disassembleRange（P2-6。core の getInstructionInfo を使う）
```

`asm80-adapter.ts` はライブラリの出力を「バイトを出力した行（行番号・アドレス・値・名前）と、`ORG` の行（行番号・指定したアドレス）と、受け付けなかった命令の行（行番号・エラーの文。P2-5.1）の並び」に直すだけで、プログラムの組み立てと検査は、ライブラリを知らない `program-builder.ts` が受け持つ。アセンブラを差し替えるときに書き直すのは前者だけで済む。

* **改行**: `\r\n` と `\r` を `\n` にそろえてからライブラリに渡す（行番号は変わらない）。
* **命令とデータの区別（`kind`）**: 行の名前が Z80 の命令のニーモニックなら `'code'`、それ以外でバイトを出力した行は `'data'`。表はアダプタ側に持ち、ライブラリの命令表と一致することをテストで確かめる。
* **`DUP`**（S2a-12 (o)・(p)）: ライブラリは `n DUP (…)` を被演算子の全体の置き換えとして展開し、ほかの値を黙って消す（P2-5.1）。受け付けるのは、`DB`・`DW`（`DEFB`・`.BYTE`・`.DB`・`DEFW`・`.DW`・`.WORD` も）の被演算子の全体が `n DUP (…)` で、最初の `(` が最後に閉じるものだけ。ほかは「DUP is supported only as the entire operand list of DB or DW」のエラー。見るのは、ライブラリが書いた被演算子の文 `paramstring`（`"…"`・`'…'`・`{…}` を記号に置き換え、コメントを除いた、`DUP` を置き換える前の文）で、ライブラリの正規表現と同じ文に当たる式（ライブラリの式の数字 `[0-9]+` を 1 桁の `[0-9]` にしたもの。当たるかどうかだけを見るので同じで、何千桁もの数字があっても時間が伸びない。S2a-12 (r)）が当たれば、ライブラリが置き換える行。読み方を写さないので、定数・`{…}`・コメント・ラベル・`&lt;` の扱いがライブラリと食い違わない。見る所は 2 つ。(1) ライブラリが行を読むその場: パッケージの入口の `asm.cpus` から Z80 の CPU（名前が大文字・小文字を問わず `Z80` で、`parseOpcode` のある最初のもの。S2a-12 (q)）を取り出し、`parseOpcode` だけを差し替えたもの（`Object.create`。`DUP` を見てから、元の `parseOpcode` に同じ引数で任せる）を、`compile` の `assembler` に渡す（呼ぶたびに作る）。ライブラリは、命令の行・マクロの呼び出し・コロンの無いラベルの行を、マクロの表を探す前、読み直す前に `parseOpcode` に渡すので、マクロの引数（入れ子の呼び出しや、`{…}` を本体に入れてはじめて現れる呼び出しの引数も）、コロンの無いラベルの行（展開した本体の行も）、`.IF` で飛ばす行の `DUP` を、ここで見つける。行は、その文を読んだ行（展開した本体の行は、ライブラリが付けた行番号。`.REPT` の本体は `.ENDM` の行）。命令の行は 1 パス目の繰り返しで何度も渡り（`.IF` で飛ばす行は、最初に読む 1 回だけ。S2a-12 (r)）、同じ誤りを何度も見るので、行番号は貯めず、見つけたかと、いちばん小さい行番号だけを覚える（`.REPT 30000` の本体の誤りでも、覚えるものは増えない。S2a-12 (q)）。(2) 出力の各行の `paramstring`: データの行は `parseOpcode` に渡らないので、ここで見る（`M1 {5,2 DUP (3)}` の本体 `DB %%1` のように、マクロの引数を本体に入れてはじめて現れるものも）。命令でない行、`ORG` の行、飛ばす行も見る。`.ERROR` の行は見ない（ライブラリが記号を元の文字列に戻すので、置き換えない `.ERROR "1 DUP (2)"` にも当たってしまう。`.ERROR` は、飛ばさなければライブラリのエラーになり、飛ばせば何も出力しない）。使わないマクロの本体と、`.MACRO`・`.REPT` の見出しの行は、ライブラリが行として読まないので見ない（使わない本体は出力を変えない。`.REPT` の見出しの `DUP` は、ライブラリが回数の式として読み、`.REPT 5,1 DUP (2)` は 5 回になる。S2a-12 (p)）。CPU の一覧は、形（配列でない、名前が文字列でない、`parseOpcode` が関数でない）を確かめるが、読むと例外を投げるもの（ゲッター・`Proxy`）は守らない（ライブラリの CPU は、そのまま読める普通のオブジェクトという前提。`assemble()` が reject しない約束はソースの誤りについてのもの。S2a-12 (r)）。`asm.cpus` に Z80 の CPU が無ければ、前提と違う出力（「the library has no Z80 CPU」。`compile` を呼ばない）。バイト列を出すデータの行に、被演算子があるのに `paramstring` が無ければ、前提と違う出力（`DUP` を見られないため）。
* **命令の照合**（`instruction-check.ts`。S2a-12 (k)）: 命令の行は、ライブラリが誤りにしなかった書き方でも、次の順に調べて、当たればその行のエラーにする。(1) 被演算子の括弧が釣り合わない。(2) ビット番号が 10 進の 0〜7 でない。(3) バイト列が無い。(4) バイト列を CPU の命令の表で読み直すと、1 命令ちょうどにならないか、名前・被演算子の数・形がソースと合わない。(4) は、値が 1 バイトに収まらない行では行わない（`program-builder.ts` が「Value out of range」にする）。`DUP` は、この前に、命令でない行と合わせて断る（上）。被演算子のある命令の行に `paramstring` が無ければ、前提と違う出力（`DUP` を見られないため）。被演算子の形の決まり:
  * 空白と大文字・小文字は問わない。レジスタ・条件・`(HL)`・`(C)`・`AF'` などは、同じ文字であること。
  * 表で数の被演算子（ビット番号・`IM` のモード・`RST` の番地）は、値が同じなら書き方を問わない（`RST 38h`、`RST $38`、`RST %111000`、`RST 111000B`、`RST 70Q`、`RST 56`）。名前や式は合わない。ライブラリが別の値に読む書き方（`0b111000` → 0、`12B` → 1、`78Q` → 7）も合わない。
  * `(IX+d)` / `(IY+d)` は、`(IX)`、または `(IX+式)` / `(IX-式)`（閉じ括弧で終わる）。
  * `(nn)` / `(n)` は、括弧で始まり括弧で終わる式（`(1)+(2)` も。ライブラリがそう読む）。
  * 即値と相対ジャンプの飛び先（`n` / `nn` / `e`）は、全体を 1 組の括弧で囲んでいない式（`JP (0x1234)` は番地の指定に見えるので合わない。`(1+2)*3` は合う）。
  * 式は、空でなく、括弧が釣り合い、空の括弧 `()` を含まないもの。定数（`"…"`）の中の括弧は見ない。レジスタや条件と同じ名前（`M`、`R`）も、ラベルとして定義していればライブラリが値にする（`M EQU 0x4000` の `JP M` → `JP 0x4000`）ので、式として通す。
  * 値を書く被演算子（`n`・`nn`・`e`・`(n)`・`(nn)`・`(IX+d)`・`(IY+d)`）に、表にある同じ命令の別の形の被演算子そのもの（`LD A,(HL)` の `(HL)`、`IN A,(C)` の `(C)`）を書いたのに、ライブラリが値の形にした（同じ名前のラベルとして読んだ）場合は、合わない。`n`・`nn`・`e`・`(n)`・`(nn)` の位置に、`(IX+d)` / `(IY+d)` の形（上の決まり）を書いていて、その位置を `(IX+d)` / `(IY+d)` にした形が表にある場合も合わない（`LD A,(IX+5)` と `3A 05 00`。S2a-12 (o)。`(IX*2)`・`(IXA)` は値として通す）。表の形は、初めて照合するときに、CPU の命令の表（`decodeInstruction`）を 1,792 通りの並びで読んで 1 度だけ集める。
  * CPU が実装していない並び（P2-6、P4）は、決めた 2 つの書き方とバイト列（`IN F,(C)` → `ED 70`、`OUT (C),F` → `ED 71`。書き方はライブラリのもの）だけを受け付ける。名前・被演算子（数と 1 つずつ）・バイト列を別々に比べる（つないだ文字列で比べると、被演算子 1 つの `F,(C)` も合う。S2a-12 (o)）。
* **開始アドレス**: `.ENT` があればその値（複数あれば最後のもの。`.IF` で飛ばした側のものは無視）。無ければ、**ソースの順で**最初に命令を出力した行のアドレス。命令が無ければ `0x0000`。
* **誤りの検査の順序**: ライブラリが投げた誤りが最初。次に、上の `DUP`（(1) と (2) で見つけた行のうち、行番号のいちばん小さい行。どれにも行番号が無ければ行不明。`DUP` の行では、ライブラリの出力そのもの（どの値が消えたか、どのマクロの引数か）が信用できないので、出力を 1 行ずつ調べる前に断る。S2a-12 (o)・(p)）。その後は（`program-builder.ts`）出力の順（マクロは展開した順）に 1 行ずつ、値 → アドレス → 先に出力した行との重なり、を調べ、最初の 1 件を返す。`ORG` の行は、指定したアドレスの範囲だけを調べる。アダプタが受け付けなかった行（括弧・命令の照合など。上）は、その行のエラーの文を返す。その後で開始アドレスを調べる。重なりは、同じ値を重ねて書いた場合もエラーにする。
* **マクロ**: 展開した命令は、マクロの**本体の行**に対応する（呼び出しの行ではない。ライブラリがそう返す）。本体の行は展開のたびにソースマップの項目が 1 つ増え、`addressOfLine` は最も小さいアドレスを返す。呼び出しの行は、バイトを出力した行として記録されない。Phase 2 のサンプルではマクロを使わない。
* **シンボル**: 名前は大文字（ライブラリが大文字・小文字を区別しない）。`EQU` の定数も入るので、値がアドレスの範囲に収まるとは限らない。ライブラリが自分のために表へ入れる名前（`_PC`、`__PRAGMAS`、`__AX`、`__MX`、`$` を含む名前）は除く。それ以外は、`_` や `__` で始まるラベルも入る。
* **前提と違う出力**: ライブラリの出力が前提と違う形だった場合（バイト列に数値でないものが残っている、行番号が無い、など）は、黙って誤った結果を返さず、「Unexpected assembler output」のエラーにする。ライブラリが `Error` を投げた場合は「Assembler failed」のエラーにする。
* **コンソールへの出力**: 上の「取り直す」場合に限り、1 回目の呼び出しでライブラリが理由を `console.error` に出す。`src/assembler/` は `console` を参照できない（DOM / Node.js の型を入れていない）ので、抑えない。
* **同時の呼び出し**: ライブラリはモジュールの外に状態を持たないので、同時に呼んでも結果は変わらない（テストで確かめてある）。アダプタは呼び出しを直列にしない。

### P2-6. 逆アセンブラ（`src/assembler/disassembler.ts`）

逆アセンブラは自作する（自作を禁じているのはアセンブラだけ）。ただし命令の表を二重に持たず、**CPU のオペコード表を唯一の情報源にする**。

#### P2-6.1 core 側: `getInstructionInfo`

> **Phase 4 での変更**: 下は Phase 2 の時点の形。Phase 4 でプレフィックスの命令に広げ、入り口は `decodeInstruction(peek, address)`、情報は `prefix` と `operands`（即値と変位の位置の一覧）を持つ形になった。未実装の並びの `DB` は 1・2・4 バイトになる。今の形は P4-3 (d)(e) を参照。

```ts
type InstructionOperand = 'none' | 'n' | 'nn' | 'e';

interface InstructionInfo {
  readonly opcode: number;
  readonly mnemonic: string;        // 'LD B,n' / 'JP NZ,nn' / 'JR e'（即値は記号のまま）
  readonly length: number;          // オペコードを含むバイト数（1〜3）
  readonly operand: InstructionOperand;
}

function getInstructionInfo(opcode: number): InstructionInfo | undefined;   // 未実装なら undefined
```

* `src/core/cpu/instruction-info.ts` に置き、core の公開 API に足した。
* CPU が実行に使う表そのもの（`MAIN_OPCODE_TABLE`。`instructions/index.ts` が 1 つだけ作り、`Z80Cpu` と共有する）から、起動時に 256 要素の表を作る。命令を足せば、ここにも自動的に現れる。
* 即値の種類は、ニーモニックの中の記号（単語として現れる `n` / `nn` / `e`）から決める。長さは `none`: 1、`n` / `e`: 2、`nn`: 3。記号が 2 つ以上あるニーモニックは起動時に例外にする（プレフィックスなしの命令には無い）。
* 長さが CPU の実際に読むバイト数と一致することを、全オペコードの実行で確かめている。
* 対象はプレフィックスなしの 1 バイト目だけ。Phase 4 でプレフィックス命令を足すときに、引数（または関数）を広げる。

#### P2-6.2 1 命令の逆アセンブル

```ts
type DisassembledLineKind = 'instruction' | 'unimplemented' | 'data';

interface DisassembledLine {
  readonly address: number;
  readonly bytes: readonly number[];
  readonly text: string;            // 'LD B,0x12' / 'JR NZ,0x0009' / 'DB 0xCB'
  readonly kind: DisassembledLineKind;
}

type PeekFunction = (address: number) => number;   // MemoryBus.peek を渡す

function disassemble(peek: PeekFunction, address: number): DisassembledLine;
```

* 記号を実際の値に置き換える: `LD B,0x12`、`JP NZ,0x1234`、`LD (0x4000),A`、`OUT (0x10),A`。
* `JR` / `DJNZ` は、飛び先の絶対アドレスで表示する: `JR 0x0009`。基準は次の命令のアドレスで、16bit で回り込む（CPU の動きと同じ）。アセンブラのライブラリは、回り込むジャンプを受け付けない（P2-5.1）。
* 数値は `0x` と大文字の 16 進（8bit は 2 桁、16bit は 4 桁）で、`@asm80/core` がそのまま読める書式にそろえる。
* **未実装のオペコードは `DB 0xNN`（1 バイト、`kind: 'unimplemented'`）にする。** CPU がその場所で止まる動作と表示が一致し、Phase 4 で命令を足せば逆アセンブラも自動的に対応する。
* その命令のバイトだけを読む（先読みしない）。`0xFFFF` をまたぐ命令は、続きを `0x0000` から読む（CPU と同じ）。
* 範囲外のアドレスは例外にする（ホスト側の操作なので、黙ってマスクしない）。

設計時の `implemented: boolean` は、`kind` に置き換えた。範囲の逆アセンブル（次節）で「データとして表示した行」が加わり、真偽値では「命令」「未実装」「データ」を区別できないため。

#### P2-6.3 範囲の逆アセンブルと、行の切れ目

```ts
function disassembleRange(
  peek: PeekFunction,
  start: number,                    // 0x0000–0xFFFF
  end: number,                      // start より大きく、0x10000 以下
  options?: { sourceMap?: SourceMap; pc?: number },
): DisassembledLine[];
```

`start` 以上 `end` 未満のアドレスから始まる行を返す。最後の行は `end` を越えて続くことがある（行を途中で切らない）。

先頭から順に解読するだけでは、データを命令として読んで切れ目がずれる。切れ目は次の順で決める。

1. **`pc` は必ず行の先頭にし、命令として解読する。** そこが対応表のデータの行や、命令の行の途中であっても同じ（切れ目をまたいでも切らない）。CPU が次に実行するものを、必ず正しく見せるため。`pc` の並びが未実装なら、CPU が命令を決めるために見た並び（1・2・4 バイト。P4-3 (d)）を 1 行の `DB`（`'unimplemented'`）にする。対応表の命令の行と長さが違っても（アセンブルの後に書き換えた場合）、こちらを優先する。停止の文と同じバイトを見せるため（Phase 4 の Codex レビューで直した。P4-13）。
2. **対応表（ソースマップ）にあるアドレスは、対応表の行の切れ目に従う。**
   * 命令の行（`'code'`）: メモリの内容を命令として表示する。未実装のオペコードなら（`pc` の行は 1 のとおり）、行全体を 1 行の `DB`（`'unimplemented'`）にする（Phase 2 の時点では `LD A,(IX+5)` → `DB 0xDD,0x7E,0x05`。Phase 4 で全命令を実装した後は、`IN F,(C)`（`ED 70`）→ `DB 0xED,0x70` のような、実装しない並びだけ。ソースの 1 行と逆アセンブルの 1 行の対応を保つ）。
   * データの行（`'data'`）: `DB` にする。1 行に最大 8 バイト（`MAX_DATA_BYTES_PER_LINE`）で、長いデータは複数行に分ける。
   * 行の途中から始まった場合（`start` や `pc` が行の途中にある場合の、その前後）: 残りを `DB`（`'data'`）にする。
3. **対応表に無いアドレスは、手前から順に命令として解読する。** 次の切れ目（対応表の行の先頭、`pc`、アドレス空間の終わり）をまたぐ命令は命令とみなさず、切れ目までの半端なバイト（1〜2 個。Phase 4 で 4 バイトの命令が加わり 1〜3 個）を `DB`（`'data'`）にする。

補足:

* 対応表の命令の行と、メモリの内容の長さが合わない場合（アセンブルの後でプログラムが自分を書き換えた場合）は、今のメモリの内容を優先し、3 と同じに扱う。対応表は「アセンブルした時点」のもので、メモリが正。
* 対応表も `pc` も無い状態で命令の途中から始めると、ずれた解読になる。これは防げない（起点の決め方は UI の役目で、P2-8.5 で決める）。
* どの場合も、返した行のバイト列をつなぐと、メモリの内容と抜けも重なりもなく一致する。

**検証**: 実装済みの 245 オペコードについて、即値の値を変えた 573 命令を 4 か所のアドレスに並べ、「逆アセンブル → `@asm80/core` でアセンブル → 元のバイト列に戻る」ことを確かめた。オペコード表のニーモニックを、第三者のアセンブラで裏付けるテストにもなっている。

### P2-7. サンプルプログラム（`src/roms/samples/`）

アセンブリのソースを文字列として持つ。UI の一覧から 1 クリックで、エディタへ読み込み → アセンブル → ボードへ配置、まで行う（画面側は P2-8.5 の「サンプルの選択」）。

```ts
interface SampleProgram {
  readonly id: string;          // 英小文字・数字・ハイフン。一意
  readonly title: string;       // 一覧に表示する名前
  readonly description: string; // 何を見せるサンプルかの、1〜2 文の説明
  readonly source: string;      // Z80 アセンブリのソース
  readonly recommendedSpeedId?: string; // 勧める速度（速度の選択肢の id）。Phase 4 で追加（BASIC だけが持つ）
}

const SAMPLE_PROGRAMS: readonly SampleProgram[]; // 表示する順（やさしいものから）。凍結済み
```

| ファイル | 役割 |
| :--- | :--- |
| `types.ts` | `SampleProgram` |
| `led-counter.ts` などサンプルごとに 1 ファイル | サンプル 1 本（ファイル名は `id` と同じ） |
| `index.ts` | `SAMPLE_PROGRAMS` と `SampleProgram` の公開 |

`src/roms/` はデータだけを置き、`src/roms/` の外を import しない（P2-9）。

画面の一覧は、このサンプル 9 本の後に BASIC（`src/roms/basic/`。P4-8）を足したもの（`src/roms/presets.ts` の `PRESET_PROGRAMS`。Phase 4 で追加）。BASIC は `SAMPLE_PROGRAMS` に入れず、サンプルに共通の検査の対象にもしない（BASIC の検査は `tests/roms/tiny-basic.test.ts`）。

| # | `id` | 表示名 | 見せるもの | 終わり方 |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `led-counter` | LED カウンタ | `OUT`、`INC`、`DJNZ` による待ち時間 | まわり続ける |
| 2 | `dip-to-led` | DIP スイッチ → LED | `IN`、`CPL`、ポーリングのループ。スイッチ 7 が ON のあいだは反転して表示する | まわり続ける |
| 3 | `arithmetic-flags` | 足し算・引き算とフラグ | `ADD` / `SUB` / `CP` とフラグの変化、ROM への書き込みが無視される様子 | `HALT` |
| 4 | `uart-hello` | UART へ文字列を出力 | 0 終端の文字列、`OR A` と `JR Z` | `HALT` |
| 5 | `uart-echo` | UART エコー | 状態ポートの見張り、`Ctrl+C`（Break）で終了 | Break で `HALT` |
| 6 | `stack-subroutine` | スタックとサブルーチン | `PUSH` / `POP` / `CALL` / `RET` の入れ子（再帰で 1〜5 の合計を求める） | `HALT` |
| 7 | `seven-segment-counter` | 7 セグメントのカウンタ | 表引き（`DB` の表と `ADD HL,DE`）。右端の桁に 0〜F を順に出す | まわり続ける |
| 8 | `shadow-registers` | 表と裏のレジスタ | `EX DE,HL` / `EXX` / `EX AF,AF'` | `HALT` |
| 9 | `uart-echo-interrupt` | UART エコー（割り込み） | 受信割り込み（`IM 1`、`EI` / `HALT` で待つ主ループ、`0x0038` の処理、`EI` / `RETI`）。Phase 4 で追加（P4-9） | Break で `HALT`（`IFF1` = 0 なので起きない） |

**書き方の決まり**（最後の 1 つの前半を除き、テストが確かめる）:

* CPU が実装している命令だけで書く（1〜8 は Phase 2 までの命令だけ。9 は Phase 4 の `IM 1` / `EI` / `RETI` を使う）。命令の行はどれも、逆アセンブラが実装済みの 1 命令として読める（到達しない場所に書いた命令も対象）。
* `ORG 0x0000` から始め、出力するバイトはすべて ROM（`0x0000`〜`0x3FFF`）に置く。RAM に置くのは `DS` で確保した領域だけ（`arithmetic-flags` の `RESULT`）。`.ENT`、マクロ、`INCLUDE` は使わない。
* ソースの 1 行目は `; <英語の表示名>`。改行は LF、タブは使わない、行末に空白を置かない、末尾は改行 1 つ。ソースは ASCII の文字だけで書く（コメントは英語。Stage 1 で、表示名と説明を日英の 2 つにし、コメントを英語にした。S1-3 (f)、S1-10 のステップ 3）。
* ポート番号は `EQU` で名前を付け、`IN` / `OUT` に数値を直接は書かない。
* スタックを使うサンプル（`CALL` / `PUSH` などを含むもの）は、最初の命令で `LD SP,0x0000` を実行する（最初の 2 バイトが `0xFFFF` と `0xFFFE` に入り、RAM の一番上から使う）。使わないサンプルは `SP` に触らない。
* コメントは学習者向けに、その行で何が起きるかを書く。`arithmetic-flags` のコメントの `X=1` は、その命令の後に立つフラグ（`S Z H P/V N C`）と過不足なく一致させる。

**サンプルごとの補足**:

* **待ち時間**（`led-counter`、`seven-segment-counter`）: `DELAY` 回の `DJNZ` 1 重ループで、`DELAY = 20`。数が 1 つ進むのに LED は 26 命令、7 セグは 34 命令かかるので、既定の速度（100 inst/s）で 1 秒に 4 回・3 回ほど進む。速度を変えたら `DELAY`（1〜255）を変えるよう、コメントで案内している。**4MHz と最高速では 1 重ループでは速すぎる**（LED は 1 カウント 316 T ステートで、1 秒に約 12,700 回）。**速度ごとの調整はしない**（ステップ 10 でブラウザを見て決めた）。サンプルは、既定の速度の前後で 1 命令ずつの動きを追うためのもので、1,000 inst/s までは `DELAY` を大きくすれば数が読める（`DELAY = 255` で 1 秒に 4 回ほど）。10,000 inst/s より上では、`DELAY` を最大にしても 7 セグは読めず（10,000 inst/s で 1 秒に 37 回、4MHz では毎フレーム別の数字になる）、LED は上位のビットの点滅が見える程度になる。実機相当の速度で人が読める待ち時間には 2 重のループが要り、それを入れると低い速度では 1 つ進むのに何分もかかるうえ、サンプルが長くなる。高い速度は、UART の出力のように「速く終わってほしい処理」のために使うもの、と割り切る。
* **`uart-echo`**: 1 周ごとに、先に Break を確かめ、次に受信を確かめる。Break のときは、制御ポートへ `0x03` を書いて受信 FIFO と Break の印を片付け（まだ読んでいない文字と `0x03` は送り返さない）、あいさつを送って止まる。`CR` には `CR` `LF` を返す。エコーはプログラムが行うので、ターミナルのローカルエコーは OFF（既定）のままでよい（P2-8.5）。
* **`uart-echo-interrupt`**: `uart-echo` と同じ入出力を、受信割り込みで行う。処理は、先に Break を確かめ、Break なら処理から戻らずに `uart-echo` と同じ片付けをして止まる（積んだ戻り先と AF はスタックに残る）。そうでなければ 1 文字を読んで返し（`CR` には `CR` `LF`）、`EI` / `RETI` で戻る。まとめて届いた文字は、`RETI` の直後に次を受け付けて続けて返す（主ループへは、最後に 1 回だけ戻る）。
* **`shadow-registers`**: 入れ替えた直後の表は全部 0、というコメント（`Now the main registers are all 0`）は、リセット時に裏レジスタが 0 であること（Phase 1 の 5.1 節）を前提にしている。

**テスト**（`tests/roms/`）: 全サンプルに共通の検査（書式、アセンブルが通る、配置、命令の行が実装済みの命令であること、`runBatch` で 20,000 命令まで進めて未実装で止まらないこと、実行中の PC がいつも命令の行の先頭にあること、リセット後に同じ動きをすること）と、サンプルごとの動作（デバイスの出力、レジスタ、スタックの深さ、メモリ）を確かめる。サンプルのソースを 1 か所ずつ変えた 98 通りのうち、動きか決まりが変わる 97 通りをすべて検出することを確かめた（残る 1 通りは `EXX` を 2 回足すもので、動きが変わらない）。

### P2-8. UI（`src/ui/`）

#### P2-8.1 依存と構成

| 用途 | パッケージ（導入した版） | 導入 |
| :--- | :--- | :--- |
| 画面 | `react` / `react-dom` 19.3、`vite` 8.4、`@vitejs/plugin-react` 6.3 | ステップ 6 |
| スタイル | `tailwindcss` / `@tailwindcss/vite` 4.3 | ステップ 6 |
| テスト | `happy-dom` 21、`@testing-library/react` 16（コンポーネントの煙テストだけに使う） | ステップ 6 |
| 静的検査 | `oxlint` 1.97（React のフックの規則を検査する。ESLint から変えた理由は P2-12 (c)） | ステップ 6 |
| コードエディタ | CodeMirror 6（`@codemirror/state` 6.7 / `@codemirror/view` 6.44 / `@codemirror/commands` 6.11、MIT）。部品を 3 つだけ入れ、まとめのパッケージ（`codemirror`）と言語のパッケージは入れない | ステップ 7 |

状態管理のライブラリは入れない。React 標準の `useSyncExternalStore` で足りる。

```
src/ui/
├── main.tsx                 # エントリーポイント（Workbench を 1 つ作り、最初のサンプルを載せる）
├── App.tsx                  # 画面全体のレイアウト
├── browser-clock.ts         # ブラウザの時計と requestAnimationFrame（FrameClock の実装）
├── theme.css                # 配色（CSS 変数）と Tailwind の読み込み。Phase 3 で、演出の動き（`effect-*`）
├── tsconfig.json            # DOM の型と JSX を足した設定
├── model/                   # React にも DOM にも依存しない UI のロジック（Vitest で直接テストする）
│   ├── workbench.ts         # ボード・アセンブル結果・ブレークポイント・実行状態を束ねる
│   ├── run-scheduler.ts     # 速度の選択肢、フレームごとの実行量の計算、実測の速度
│   ├── register-view.ts     # レジスタとフラグの表示内容（並び順、値、どれを強調するか）。Phase 3 で、前の値と表裏の入れ替え
│   ├── code-view.ts         # ソースに出す印（実行中の行・ブレークポイント・エラー）と、逆アセンブルの表示内容
│   ├── asm-tokens.ts        # アセンブリの 1 行を、色分けのための字句に分ける
│   ├── sample-choice.ts     # いまのソースがどのサンプルか、読み込むと編集が失われるか
│   ├── scroll.ts            # 枠の中のスクロール量の計算
│   ├── memory-access.ts     # 直前の命令が読み書きしたアドレスと、その種類（メモリダンプとスタックの強調に使う）。Phase 3 で、書き込みの前後の値
│   ├── memory-view.ts       # メモリダンプの行の組み立て、描く行の範囲、スクロール位置、番地の入力の読み取り。Phase 3 で、短く縁取る対象の判定。Stage 2a で、スクロール位置から表示の先頭の番地
│   ├── watchpoints.ts       # Watchpoint の一覧の型、入力の読み取り、照合に渡す形、一覧の 1 行の文（Stage 2a。S2a-5 (a)）
│   ├── stack-view.ts        # スタックの行の組み立てと、表示する番地の範囲の決め方。Phase 3 で、積んだ・取り出したの判定
│   ├── device-view.ts       # デバイスの状態の写し、ビットの並び、7 セグの読み上げ用の言葉、UART の受信待ちと警告の文
│   ├── messages.ts          # 画面に出す文（止まった理由、累計、実測の速度）
│   ├── history-view.ts      # 履歴の操作の部品に出すもの（押せるかどうか、スライダーの範囲、位置の文）。Phase 3
│   ├── history-search.ts    # 履歴の検索の欄: 入力から探す条件、押せない理由（Stage 2a。S2a-5 (d)）
│   ├── effects.ts           # 演出の動きを付けるための key とクラス、終わった演出の扱い。Phase 3
│   ├── format.ts            # 16 進・10 進・2 進・バイト列などの表示
│   └── terminal.ts          # ターミナルの画面バッファ、受信した制御文字の解釈、キー入力のバイト列への変換、描く行の範囲
├── editor/                  # CodeMirror に触るのは、このフォルダーの中だけ
│   ├── SourceEditor.tsx     # React から使うエディタ（値と印を渡すと、変わったところだけを反映する）
│   ├── source-editor-view.ts # エディタの生成、キー操作、外から渡された値の反映
│   ├── marks.ts             # 実行中の行・ブレークポイント・エラーの行の印（エディタの状態として持つ）
│   ├── highlight.ts         # 色分け（字句の分け方は model/asm-tokens.ts）
│   ├── keys.ts              # Tab キー（次のタブ位置までの空白）
│   └── theme.ts             # エディタの見た目（theme.css の CSS 変数を使う）
├── hooks/
│   └── use-workbench.ts     # スナップショットの購読（useSyncExternalStore）
└── panels/                  # パネルごとのコンポーネント
    ├── Panel.tsx            # パネルの枠
    ├── ControlPanel.tsx     # 実行コントロール
    ├── HistorySearchBar.tsx # 履歴の検索の欄（ControlPanel の中。Stage 2a。S2a-6 (a)）
    ├── WatchpointList.tsx   # Watchpoint の一覧と、足すための欄（ControlPanel の中。Stage 2a。S2a-6 (b)）
    ├── SampleSelect.tsx     # サンプルの選択
    ├── SourcePanel.tsx      # ソース（エディタ、Assemble、エラーの一覧）
    ├── DisassemblyPanel.tsx # 逆アセンブル
    ├── RegisterPanel.tsx    # レジスタ
    ├── FlagPanel.tsx        # フラグ
    ├── MemoryPanel.tsx      # メモリダンプ
    ├── StackPanel.tsx       # スタック
    ├── TerminalPanel.tsx    # UART ターミナル
    ├── LedPanel.tsx         # LED 8 個
    ├── DipSwitchPanel.tsx   # DIP スイッチ 8 個
    ├── SevenSegmentPanel.tsx # 7 セグメント LED 4 桁
    └── access-style.ts      # 読み書きしたバイトの見た目（メモリダンプとスタックで共通）
```

`model/` は、DOM の型を含めない `tsconfig.json`（プロジェクト直下）でも型チェックする。`window` や `requestAnimationFrame` を直接使うと、そこで型エラーになる。

#### P2-8.2 状態の持ち方と描画の間引き

* ボード（CPU・メモリ・デバイス）は React の外にある `Workbench` が持つ。変更可能なオブジェクトで、React の state には入れない。`main.tsx` が 1 つだけ作り、`App` に渡す。
* `Workbench` は「スナップショット」を作り、`subscribe` / `getSnapshot` で React に渡す。スナップショットは凍結した写しで、作り直すまでは `getSnapshot` が同じオブジェクトを返す（`useSyncExternalStore` の前提）。
* **連続実行中の CPU の実行は、1 フレームに 1 回だけスナップショットにする。** 1 命令ごとに React を再描画しない。停止中は操作（Step、Reset、速度の選択、ブレークポイントの切り替えなど）のたびに 1 回作る。
* **人の入力（DIP スイッチ、ターミナルの文字、Break）と設定の変更は、連続実行中でも、次のフレームを待たずに、操作のたびに 1 回作る。** 入力は人の速さでしか起きず、貼り付けは 1 回の操作にまとまるので、1 命令ごとの再描画にはならない。次のフレームまで待つと、スイッチの見た目やエコーの反応が 1 フレーム遅れる（P3-12）。
* 遅い速度では 1 命令も実行しないフレームが続く。そのフレームでは何も変わっていないので、スナップショットを作り直さない（実測の速度が新しく出たフレームを除く）。
* 64KB のメモリはスナップショットに複製しない。メモリダンプは表示中の行だけを `workbench.board.memory.peek` で読む。
* ハイライトは、スナップショットが持つ直前の `StepResult` から作る: `stateChanges`（変化したレジスタ）、`changedFlags`、`memoryReads` / `memoryWrites`（読み書きしたアドレス）。
* デバイスの状態（LED・DIP スイッチ・7 セグ・UART の数バイト）は、スナップショットに写しを入れる（`model/device-view.ts` の `readDevices`）。変わっていない部分は前の写しと同じオブジェクトのままにして、変わったパネルだけを描き直す。
* **ターミナルの画面と設定は `Workbench` が持つ**（React の state にはしない）。スナップショットを作り直すたびに、CPU が UART へ送った文字を `uart.takeOutput()` で引き取って画面バッファに書く。連続実行中は、1 フレームに 1 回と、人の入力を反映するときになる（P2-12 (b) の「デバイスの出力の受け渡し」）。画面は、内容が変わるまで同じオブジェクトを返す。

```ts
interface WorkbenchSnapshot {
  readonly version: number;                    // 作り直すたびに 1 増える
  readonly cpu: Readonly<CpuState>;
  readonly lastStep: StepResult | undefined;   // 直前に実行した命令。Reset・配置の直後は undefined
  readonly running: boolean;
  readonly stop: StopNotice | undefined;       // 止まっている理由（cause / address / bytes。Phase 4 で opcode を、CPU が見た並び bytes に替えた）
  readonly totalSteps: number;                 // Reset・配置の後に実行した命令数
  readonly totalTStates: number;
  readonly speedId: string;                    // SPEED_OPTIONS の id
  readonly measuredSpeed: MeasuredSpeed | undefined;
  readonly breakpoints: ReadonlySet<number>;   // 変えるたびに新しい集合になる
  readonly program: LoadedProgram | undefined; // { source, assembled }。ボードに載っているプログラム
  readonly source: string;                     // エディタに表示しているソース
  readonly dirty: boolean;                     // 未反映の変更がある（source が program.source と違う）
  readonly assembleErrors: readonly AssembleError[]; // 最後のアセンブルのエラー（成功したら空）
  readonly devices: DeviceSnapshot;            // { leds, dip, sevenSegment, uart }。変わっていない部分は前と同じオブジェクト
  readonly terminal: TerminalScreen;           // { lines, firstLineNumber, cursorColumn }。ターミナルの画面
  readonly terminalSettings: TerminalSettings; // { enterKey, newline, localEcho }
  // Phase 3 で足したもの（effect、history）と、lastStep・累計の過去の位置での値は P3-8 (a)
  // Phase 4 で足したもの（interruptRequested。INT の線）は P4-9
  // Stage 2a で足したもの（watchpoints。stop.watch）は S2a-5
}
```

**エディタのソースと、ボードのプログラムは別に持つ。** `source` はキー入力のたびに変わり、`program` は Assemble が成功したときだけ変わる。2 つが食い違っているあいだが `dirty` で、まだ何も載せていないときは、エディタが空でなければ `dirty` とする。

`Workbench` の操作:

| 操作 | 動き |
| :--- | :--- |
| `setSource(source)` | エディタのソースを書き換える（キー入力のたびに呼ばれる）。ボードは変えない。同じ内容なら何もしない |
| `assemble()` | エディタのソースをアセンブルしてボードに載せる。`loadSource(今のソース)` と同じ |
| `loadSource(source)` | `source` をエディタに入れ（アセンブルを待たずに表示を切り替える）、アセンブルしてボードに載せる。サンプルの読み込みに使う。成功したら連続実行を止め、実行の記録（直前の命令・止まった理由・累計・実測の速度）を消し、ブレークポイントをすべて外し、エラーを空にし、ターミナルの画面を消す。エラーなら、ボードも実行の記録もブレークポイントも変えず、エラーを `assembleErrors` に残す（行番号は `1〜総行数` に収める）。結果は `'loaded'` / `'failed'` / `'superseded'`（アセンブルの間に次の `loadSource` が呼ばれた。古い結果は載せず、エラーも残さない） |
| `step()` | 1 命令を実行する。連続実行中は何もしない。停止した CPU（`HALT`）では実行せず、理由だけ知らせる（Phase 4: 断るのは、割り込みでも起きない停止だけ。割り込みを待つ停止では、停止中の 1 サイクルを進めるか、来ている割り込みを受け付ける。P4-9）。未実装の命令では実行せず、オペコード（Phase 4 で、CPU が見た並び）とアドレスを知らせる。ブレークポイントの上でも実行する |
| `run()` / `pause()` | 連続実行の開始と停止。`run()` はその場では実行せず、次のフレームから進める。停止した CPU では始めない（Phase 4: 割り込みを待つ停止からは始め、届くまで待つ。P4-9） |
| `reset()` | 連続実行を止め、ボードを Reset し、実行の記録を消す。メモリ・DIP スイッチ・ブレークポイント・速度は変えない。ターミナルの画面も残す（ボードの外にある端末なので） |
| `setSpeed(id)` | 速度を選ぶ。実行中でも変えられる |
| `toggleBreakpoint(address)` / `clearBreakpoints()` | アドレス単位のブレークポイントの設定・解除。命令の途中やデータのアドレスにも置ける |
| `toggleBreakpointAtLine(line)` | ソースの行のブレークポイントの設定・解除。置けるのは命令を出力した行だけで、その行の最初のアドレスに置く。マクロの本体のように 1 行が複数のアドレスに対応するときは、外すときにその行のものを全部外す。`dirty` のあいだは何もしない。置いた・外したなら `true` を返す |
| `toggleDipSwitch(bit)` | DIP スイッチを切り替える。連続実行中でも切り替えられる。`bit` が 0〜7 でなければ例外（履歴の過去の位置では、検査せずに何もしない） |
| `typeText(text)` | ターミナルで打った（貼り付けた）文字列を、ASCII のバイト列にして UART へ送る。改行は Enter キーの設定に従う。ローカルエコーが ON なら、受信バッファに入った文字を画面にも書く。結果は `{ sent, dropped, skipped, refused }`（受信バッファに入った数、いっぱいで入らなかった数、ASCII でないので送らなかった文字の数、履歴の過去の位置なので送らなかったか。`refused` は Phase 3 で追加）。送るバイトが無ければ何もしない |
| `sendBreak()` | UART へ Break を送る（`0x03` と Break フラグ）。ローカルエコーが ON なら画面に `^C` を書く。送ったなら `true` を返す（履歴の過去の位置では送らず、`false`。Phase 3 で追加） |
| `setTerminalSettings(patch)` | ターミナルの設定を、渡した項目だけ変える。すでに画面に出ている文字は変わらない。選べない値なら例外。同じ設定なら何もしない |
| `clearTerminal()` | ターミナルの画面を消す。UART の受信バッファなど、ボードの側は変えない |
| `dispose()` | 連続実行を止め、購読をすべて解除する。この後は使わない |

Phase 3 で、履歴の操作（`stepBack` / `seekHistory` / `goToLatest` / `setHistoryRecording`）を足し、上の操作のうち `step` / `run` / `reset` / `loadSource` / `toggleDipSwitch` / `typeText` / `sendBreak` に、履歴の過去の位置での動きを決めた（P3-8 (a)）。

止まった理由（`StopNotice.cause`）は `'paused'` / `'breakpoint'` / `'halted'` / `'unimplemented'` の 4 つ。Step の後と Reset の後は、知らせる理由が無いので `undefined` になる（Stage 2a で `'watchpoint'` を足して 5 つになった。Watchpoint の操作と `loadPreset` も足した。S2a-5）。

#### P2-8.3 実行ループと速度

`run-scheduler.ts` の `RunScheduler` が、フレームごとに経過時間から「今回進める量」を計算し、`Workbench` を通して `runBatch`（P2-4.2）を呼ぶ。時計と `requestAnimationFrame` は `FrameClock` として外から渡すので、テストでは偽の時計で動かせる。

| 速度 | 単位 | 1 フレームの上限 |
| :--- | :--- | :--- |
| 1 / 10 / 100 / 1k / 10k | **命令 / 秒** | 経過時間 × 速度（1 命令に満たない端数は次のフレームへ繰り越す） |
| 4MHz（実機相当） | **T ステート / 秒** | 経過時間 × 4,000,000 T ステート（最後の命令で越えた分は、次のフレームの上限から引く）。2,000 命令ずつ実行し、上限に届く前に 8 ミリ秒を越えたら、そこでやめる |
| 最高速 | — | 2,000 命令ずつ実行し、1 フレームの処理時間が 8 ミリ秒を越えたらやめる |

* 既定の速度は 100 inst/s。
* 単位が 2 種類あることが画面で分かるよう、速度の選択肢と実測の値には単位を付けて表示する（`100 inst/s`、`4 MHz (T-states/s)`、実測は `329 k inst/s・4.00 M T-states/s` のように両方）。
* **開始した最初のフレームでは、待たずに少なくとも 1 命令を実行する**（命令 / 秒と 4MHz の設定ではちょうど 1 命令、最高速では通常の 1 フレームぶん）。1 inst/s で `Run` を押してから 1 秒間何も起きない、ということが無いようにするため。最初に実行する 1 命令に限り、ブレークポイントを無視する（ブレークポイントで止まった位置から再開できるようにするため。`runBatch` の `ignoreBreakpointAtStart`）。
* タブが裏に回って長く止まった後に一気に進まないよう、1 フレームの経過時間は 100 ミリ秒までとして計算する。
* 速度を変えたときと、止めてから始め直したときは、繰り越していた端数を捨てる。開始してから最初のフレームまでの間に速度を変えても、最初のフレームの 1 命令は実行する（繰り越しの量とは別に持つ）。
* 連続実行は、ブレークポイント、`HALT`、未実装の命令、`Pause` のいずれかで止まる。止まった理由を画面に出す（Phase 4: `HALT` で止まるのは、割り込みでも起きない停止だけ。割り込みを待つ停止では、走ったまま待つ。P4-6 (e)、P4-9）。
* 最高速では、時計が進まない環境でもフレームが終わるよう、1 フレームのまとまりを 1,000 回までにしている。
* **どの速度でも、1 フレームの実行に使う時間は 8 ミリ秒まで**（命令 / 秒の速度は、1 フレームに多くても 1,000 命令なので、分けずに実行する）。4MHz の設定で、CPU が遅くて 1 フレームぶんを 8 ミリ秒で終えられないときは、そこで打ち切り、実行しなかった分は次のフレームへ持ち越さずに捨てる。エミュレーションは設定より遅くなるが、画面は止まらない。実際に出た速度は、実測の値として表示される。打ち切らない場合、遅れたフレームのぶんだけ次のフレームの実行量が増え、フレームがさらに長くなる（経過時間の上限の 100 ミリ秒ぶんに張り付き、画面の更新が 1 秒に 8 回ほどまで落ちる）。
* **実測の速度**: `SpeedMeter` が、500 ミリ秒ぶんのフレームがたまるごとに、その間の平均（命令 / 秒と T ステート / 秒）を出す。

**ブラウザでの実測**（2026-12-14、Chrome、LED カウンタのサンプル、全記録のまま。開発サーバーと本番ビルドで同じ値）:

| 速度の設定 | 実測 | フレームレート |
| :--- | :--- | :--- |
| 100 inst/s | 99〜101 inst/s | 60 fps |
| 10,000 inst/s | 10.0 k inst/s | 60 fps |
| 4 MHz | 4.00 M T-states/s（329 k inst/s） | 60 fps |
| 最高速 | 12.6 M T-states/s（1.04 M inst/s）。実機 4MHz の約 3.2 倍 | 60 fps |

**記録の間引きは入れていない**（Phase 1 の 6 節で保留した件）。全記録（1 命令ごとの `StepResult`）のままで、4MHz が設定どおりに出て、最高速でも 60 fps を保てている（CPU が遅い状態を除く。下の「CPU が遅い状態」）。最高速は 1 フレームのうち 8 ミリ秒しか使っていないので、実行そのものの速さは約 26 M T-states/s に相当する。この表はレジスタとフラグのパネルだけを表示した状態（ステップ 6）の値。ソースと逆アセンブルのパネルを足した後（ステップ 7、開発サーバー）も、100 inst/s・10,000 inst/s・4 MHz は設定どおりで、最高速は 11.8 M T-states/s（968 k inst/s）、どれも 60 fps だった。メモリとスタックのパネルを足した後（ステップ 8、開発サーバー、LED カウンタ）も、1 inst/s から 4 MHz までの 6 つの設定はどれも設定どおりで、最高速は 12.5 M T-states/s（1.03 M inst/s）、どれも 60 fps だった。デバイスのパネルを足した後（ステップ 9、開発サーバー、LED カウンタ）も、100 inst/s・10,000 inst/s・4 MHz は設定どおりで、最高速は 11.7 M T-states/s（964 k inst/s）、どれも 60 fps だった。UART へ文字を出し続けるプログラム（ターミナルの画面が毎フレーム全部入れ替わる）でも、4 MHz は設定どおり（471 k inst/s）、最高速は 8.16 M T-states/s（960 k inst/s）で、どちらも 60 fps だった。最高速の値が下がるのは、1 命令あたりの T ステートが少ないプログラムだからで、命令の数では変わらない。

**仕上げ（ステップ 10）での実測**（2026-12-14、Chrome、本番ビルド、全パネルを表示、LED カウンタ、Apple M6）:

| 速度の設定 | 実測 | フレームレート |
| :--- | :--- | :--- |
| 10 inst/s | 10 inst/s | 60 fps |
| 100 inst/s | 101 inst/s | 60 fps |
| 1,000 inst/s | 1.00 k inst/s | 60 fps |
| 10,000 inst/s | 10.00 k inst/s | 60 fps |
| 4 MHz | 4.00 M T-states/s（329 k inst/s） | 60 fps |
| 最高速 | 12.0〜12.2 M T-states/s（約 1.0 M inst/s） | 60 fps |

1 inst/s は、実測の値が 500 ミリ秒ごとの平均なので、`0` と `2` を行き来して見える（実行そのものは 1 秒に 1 命令）。

**CPU が遅い状態**: 同じマシンで、上の値が出ないことがあった（4MHz の設定で約 1〜3 M T-states/s、最高速で約 1.5 M T-states/s）。調べると、このアプリと関係のない計算だけのループでも、「8 ミリ秒動いて 16 ミリ秒休む」形にすると 1 回あたりの処理量が 4 分の 1 ほどに落ち（Node.js でもブラウザでも同じ）、連続して動かせば落ちなかった。断続的な負荷のスレッドが、OS によって省電力のコアや低い周波数に回されるためとみられる。フレームごとに少しずつ実行するこのアプリの形は、その影響を受ける。速い状態と遅い状態は、同じページの中でも数秒から十数秒の単位で入れ替わり、アプリの側からは選べない。

* 遅い状態では 1 命令に約 4 マイクロ秒かかり（速い状態は約 0.5 マイクロ秒）、4MHz（329 k inst/s）には届かない。10,000 inst/s までの設定は、遅い状態でも設定どおりに出る。
* 上の「1 フレームの実行は 8 ミリ秒まで」は、このときのための歯止めとして入れた。入れる前は、遅い状態で 4MHz を選ぶと画面の更新が 8 fps まで落ちた。入れた後は、約 33 fps・約 1.1 M T-states/s で動き続ける（描画も遅いコアで動くので、60 fps にはならない）。
* 遅い状態でも 4MHz を出すには、1 命令あたりの処理を軽くする（連続実行中は `StepResult` を作らない「記録の間引き」）か、実行を Web Worker へ移して連続した負荷にする、という手がある。どちらも設計の変更になるので、Phase 2 では入れていない（P2-12 (c)）。→ Phase 3 で、1 命令あたりの処理を約 9 分の 1 にして、遅い状態でも 4MHz が出るようになった（P3-7）。

#### P2-8.4 画面構成

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Z80 Lens   [▶ Run] [⏸ Pause] [Step Back] [Step] [Reset]   速度 [100/s ▼]   サンプル ▼ │
├──────────────────────────┬──────────────────────┬────────────────────────┤
│ ソース（エディタ）         │ 逆アセンブル           │ レジスタ                │
│  ● 12  LOOP: LD A,(HL)   │ ▶ 0006  7E  LD A,(HL)│  A F B C D E H L       │
│    13        OR A        │   0007  B7  OR A     │  A' … L'  IX IY SP PC  │
│  [Assemble]  エラー表示    │                      │ フラグ  S Z H P/V N C   │
├──────────────────────────┴──────────────────────┼────────────────────────┤
│ UART ターミナル                                   │ LED ●●○○●○●○            │
│  Hello, Z80 Lens!                               │ DIP スイッチ             │
│  █                                              │ 7 セグ 8.8.8.8.          │
├─────────────────────────────────────────────────┼────────────────────────┤
│ メモリダンプ（16 進 + ASCII、ROM / RAM の色分け）    │ スタック（SP の周辺）     │
└─────────────────────────────────────────────────┴────────────────────────┘
```

コードとレジスタがなるべく 1 画面に収まるよう、幅に応じて並べ方を変える:

| 画面の幅 | 並べ方 |
| :--- | :--- |
| 1536px 以上 | ソース \| 逆アセンブル \| フラグとレジスタ（上の図） |
| 1280px 以上 | ソース \| フラグとレジスタ。逆アセンブルはソースの下 |
| 1024px 以上 | ソース \| 逆アセンブル。フラグとレジスタはその下 |
| それより狭い | 縦に積む |

サンプルの選択は、見出しの行の右端に置く。ソースと逆アセンブルは、中身の行数でパネルが伸びないよう、枠の高さを決めてその中でスクロールする。

デバイスは、コードのすぐ下の段に置く（プログラムの出力なので、コードの近くで見られるように。メモリとスタックより上）。1024px 以上では「UART ターミナル \| LED・DIP スイッチ・7 セグ（縦に並べる。幅は固定）」と横に並べる。それより狭ければ、ターミナルの下に LED などを 2 列で並べ、640px より狭ければ 1 列にする。ターミナルの画面は、高さを決めてその中でスクロールする。

メモリとスタックは、さらにその下の段に置く。1024px 以上では「メモリ \| スタック」と横に並べ（スタックの幅は固定）、それより狭ければ縦に積む。メモリダンプの表は約 640px の幅が要るので、枠がそれより狭いときは、枠の中で横にスクロールする（ページ全体は横に動かさない）。

#### P2-8.5 各パネル

| パネル | Phase 2 で作る内容 |
| :--- | :--- |
| 実行コントロール | `Run` / `Pause` / `Step` / `Reset`、速度の選択、停止理由・実行した命令数・T ステート・実測の速度の表示。Phase 3 で、`Step Back` と履歴の行（スライダー・位置の文・「最新へ」・記録の切り替え）を足した（P3-8 (b)） |
| サンプルの選択 | 一覧から選ぶと、エディタへ読み込み → アセンブル → ボードへ配置、まで行う。いまのソースが手を加えていないサンプルなら、その名前を選択中として表示する。Phase 4 で、一覧の最後に BASIC を足し、勧める速度があれば（BASIC だけ）読み込む前にその速度にするようにした（P4-8 (d)） |
| レジスタ | 主レジスタ・裏レジスタ・`IX` `IY` `SP` `PC` `I` `R` を 16 進・10 進・2 進で表示。8bit を組にした `BC` `DE` `HL` も 16bit の値として並べる。直前の命令で変化したものを強調（`B` か `C` が変われば `BC` も）。`IFF1` / `IFF2` / `IM` / `HALT` も表示（Phase 4 で `INT` / `EI delay` / `NMI pending` を足した。P4-9）。10 進は符号なしで、符号つきの値はツールチップに出す |
| フラグ | `S` `Z` `H` `P/V` `N` `C` を独立したバッジで表示し、変化したものを強調。未定義のビット 5・3 はバッジにしない（`F` の 16 進の値には含まれる） |
| ソース | 編集（色分けつき）、`Assemble` ボタン、エラーの一覧と行の印（行番号は `1〜総行数` に収める）、実行中の行の強調、行番号の横をクリックしてブレークポイントを設定・解除 |
| 逆アセンブル | プログラムを置いた範囲を、番地・バイト列・命令・ソースの行番号で表示し、実行中の行を強調。行の左端を押してアドレス単位のブレークポイントを設定・解除。ソースの行と連動する |
| メモリダンプ | 64KB を 16 バイト × 4096 行で表示（見えている行だけを描画する）。アドレスを入力して移動（`PC`・`SP`・領域の先頭へのボタンも置く）。ROM / RAM / 未割り当てを色と文字で区別。直前の命令が読んだバイト・書いたバイト・書けなかったバイト・取り出した命令のバイトを、それぞれ別の見た目で強調し、読み書きした場所へ自動で移動する |
| スタック | `SP` の周辺の 12 行を 16bit 単位で表示し、`SP` の位置を示す。直前の命令が積んだ値・取り出した値を強調する |
| UART ターミナル | CPU が UART へ送った文字の表示（80 桁、直近 1,000 行）、キー入力と貼り付けの送信、`Ctrl+C`（Break）、Enter キー・受信した改行・ローカルエコーの設定、画面の消去、受信待ちのバイト数と Break フラグの表示、捨てたデータの警告 |
| LED | 8 個の点灯状態（左が bit7、右が bit0）と、ポートに書かれた値（16 進と 2 進） |
| DIP スイッチ | 8 個のスイッチ（左が bit7、右が bit0）。押すと切り替わる。ポートから読める値（16 進と 2 進）も出す |
| 7 セグメント LED | 4 桁（`0x12` が左端）。書かれた値をセグメントのビットとしてそのまま表示し、桁の下にポートと値（16 進）を出す |

ソースを編集してからアセンブルし直すまでは、メモリの内容とソースが食い違う。その間は「未反映の変更あり」と表示し、ソース側の実行行の強調とブレークポイントは古いソースマップのまま使わず、無効として扱う。

**ソース**（`model/code-view.ts` の `buildSourceMarks`、`editor/`）:

* エディタに出す印は 3 種類: 実行中の行（背景と左端の帯）、ブレークポイント（行番号の横の `●`）、エラーの行（背景と波線）。どの行に出すかは `buildSourceMarks` がスナップショットから決め、エディタは受け取った行番号を表示するだけにする。
* 実行中の行は、`PC` を含むソースの行（命令の途中やデータの中を指していても、その行）。`PC` がプログラムの外にあれば、どの行も強調しない。
* `dirty` のあいだは、実行中の行とブレークポイントの印を出さず、行番号の横を押しても何もしない。編集を取り消してソースが元に戻れば、また出る。逆アセンブルの側は、メモリの内容のままなので出し続ける（アドレス単位のブレークポイントも使える）。
* **ブレークポイントはアドレスで持つ。** ソースの行の印は、そのアドレスが「命令の行の先頭」にあたるときだけ出す。アセンブルし直すとアドレスの意味が変わるので、成功するたびに全部外す（行番号で持って付け替えることはしない）。
* エラーは、最後のアセンブルのものを、次にアセンブルするまで出し続ける（編集しただけでは消さない）。一覧には行番号とメッセージを出し、行番号の分からないエラーは「行不明」とする。行番号を押すと、エディタのカーソルがその行へ移る。
* エディタの中のエラーの印は、行番号ではなく文書の中の位置で持ち、編集に合わせて動かす（エラーの行より上に行を足しても、同じ文に付いたままになる）。付け直すのは、アセンブルし直したときだけ。一覧の行番号は、アセンブルした時点のもの。
* サンプルの読み込みなどでソースが外から入れ替わったときは、エディタの文書ごと入れ替える。「元に戻す」の履歴は消える（前のプログラムへは戻らない）。
* 実行中の行がエディタの枠の外に出たら、枠の中だけをスクロールして見えるようにする。ページ全体は動かさない（ほかのパネルを見ているあいだに画面が飛ばないように）。逆アセンブルも同じ。エディタのスクロールは、実行中の行の印を付け替えるのと同じときに行う（連続実行中に、印だけが先に画面に出ないように）。動かした先の行は、まだ描かれていないことがあるので、余白の行（動かした後に枠の端に来る行）をスクロールの目標として CodeMirror に渡し、その場で描かせる。CodeMirror が後でその目標を処理するときは、`EditorView.scrollHandler` で引き受け、枠の中だけを確かめる（CodeMirror の既定の処理は、ページ全体も動かすため）。渡した目標は、目標に付けた印（横の余白の値）で見分ける（目標を処理する前に文書が変わると、CodeMirror は目標を写し直して別のオブジェクトにするが、余白の値は引き継ぐ）。ほかの目標（カーソルの移動など）は CodeMirror に任せる（Phase 4 で直した。P4-14、P4-15、P4-16）。
* 行を見せるときは、行の外側に 1 行分の余白を取る。枠が低くて入りきらないときは、余白を、行が入る分までに抑える。行が枠より高ければ、行の上の端を枠の上に合わせる。どの場合も、動かした後にもう一度確かめると動かない（P4-16。`model/scroll.ts` の `scrollDeltaToReveal`。エディタと逆アセンブルで使う）。
* キー操作: `Ctrl+Enter`（macOS は `⌘+Enter`）で Assemble、`F9` でカーソルの行のブレークポイント、`Tab` で次のタブ位置（8 桁ごと）までの空白。タブ文字は入れない（サンプルの書式と合わせる）。
* 色分けは、`model/asm-tokens.ts` の簡易な字句分け（コメント・文字列・数値・ラベル・命令・アセンブラへの指示）による。命令かどうかは、アセンブラ層の `isZ80Mnemonic` に聞く。アセンブラの文法を正確には追わず、分類できないもの（レジスタ名、シンボル）は色を付けない。見えている範囲だけを処理する。

**逆アセンブル**（`model/code-view.ts` の `buildDisassemblyView`）:

* 表示するのは、プログラムを置いた範囲（アセンブル結果のセグメント）の全体。行の切れ目は、ソースの対応表に従う（P2-6.3）。離れた場所に置いたプログラムは、まとまりを分けて `⋮` で区切る。
* `PC` がその外にあるときは、`PC` から 32 バイトぶんを別のまとまりとして足す（次のセグメントやメモリの終わりは越えない）。プログラムを載せていないときも同じ。
* 合計が 1024 バイトを越えるプログラムでは、`PC` を含む範囲の、`PC` の 256 バイト手前から 1024 バイトぶんだけを表示し、そのことをパネルに出す。始まりは、命令の途中にならないよう、対応表の行の先頭にそろえる。ただし、1 行で数百バイトあるデータの行（`DS 2048,0` など）の途中にあたり、行の先頭にそろえると `PC` が範囲の前半（512 バイト）に入らなくなる場合は、そろえずに行の途中から始める（その分は `DB` として表示される）。`PC` の行は、いつも範囲に入る。
* メモリは実行で書き換わることがあるので、スナップショットごとに読み直す。対応表は、ボードに載っているプログラムのものを使う（エディタで編集中でも、メモリとは一致している）。
* 行は値が変わったものだけを描き直す（連続実行中は、毎フレーム全体が届くため）。
* **描くのは、見えている行と、その前後の 8 行ずつだけ**（Phase 4 のステップ 8 で足した。`visibleDisassemblyWindow`）。描かない行は、高さだけを持つ行で埋めて、スクロールバーの長さと位置を全部の行のぶんに保つ（メモリダンプ・ターミナルと同じ形）。行の高さは 24 ピクセルに決めて、どの行にも付ける。枠の高さが測れないとき（表示前、テスト環境）は、40 行が見えているとみなす。まとまりの間の `⋮` も 1 行として数える。表には全体の行数（`aria-rowcount`）を付ける。BASIC のように表が数百行（`PC` の位置によって 150〜640 行）になると、実行中の行が動くたびに表全体のレイアウトがやり直しになり、CPU が遅い状態で 4MHz に届かなかったため（P4-12 のステップ 8）。
  * 描く行には、表の中での位置（`aria-rowindex`）を付ける。見出しの行が 1、行は 2 から数える。まとまりの間の `⋮` と、高さだけを持つ行には付けない（`aria-rowcount` は、見出しと行の数の和）。
  * スクロール位置は、表の高さで決まる上限（行数 × 24 − 枠の高さ）に丸めてから、描く範囲を決める。大きなプログラムの末尾までスクロールしたまま、小さなプログラムに替えた直後も、見えている部分に行が足りる。
  * 表の組み立て（メモリの読み直し）は、スナップショットが変わったときだけ行う。スクロールだけで描き直すときは、作り直さない。
  * 次に実行する行を見せる処理（画面に出す前に行う）は、動かさなかったときも、描く範囲を決めるスクロール位置（React の state）を、枠の今の位置に合わせる。スクロールのイベントは急がない更新として後から反映されるので、連続実行のスナップショットが先に描かれると、state だけが古いまま残り、見えている行を描かないことがあるため（P4-16）。
  * この 3 つは、Phase 4 の Codex レビューで直した（P4-13）。
* 次に実行する行を枠の中に見せるスクロールは、その行を描いているとは限らないので、DOM の行ではなく行の位置（何行目か × 行の高さ）から計算する。画面に出す前（`useLayoutEffect`）に行う。描いた後に行うと、プログラムを替えた直後の 1 フレームを、古いスクロール位置で選んだ範囲のまま描き、枠の上が空になる（P4-13）。
* バイト列は 4 バイトまで表示する（命令は最長 4 バイトなので、省かれるのはデータの行だけ。全部はツールチップに出す）。
* ラベルは表示しない（アセンブル結果のシンボルには `EQU` の定数も含まれ、アドレスと区別できないため）。飛び先はアドレスで読む。

**メモリダンプ**（`model/memory-view.ts`、`model/memory-access.ts`）:

* 1 行は「番地・領域（`ROM` / `RAM` / `—`）・16 バイト・ASCII」。ASCII の欄は、表示できる文字（`0x20`〜`0x7E`）以外を `.` にする。
* 行の高さを 22px に固定し、スクロール位置から「見えている行と、その前後 4 行ずつ」だけを描く。描いていない行のぶんは、高さだけを持つ行で埋め、スクロールバーの長さと位置を 4096 行ぶんに保つ。枠の高さは実際に測る（測れないあいだは 16 行とみなす）。
* メモリは実行で書き換わるので、スナップショットごとに、描く行だけを `peek` で読み直す。行は、内容（値・領域・強調）が変わったものだけを描き直す（連続実行中は、毎フレーム全体が届くため）。
* **移動**: 番地は 16 進数で入力する（`4000`、`0x4000`、`$4000`、`4000h` のどれでもよい。10 進数は受け付けない）。読めない入力は、移動せずにエラーの文を出す。`PC`・`SP`・各領域の先頭へは、ボタンで移動できる。移動すると、その番地の行が枠のいちばん上に来て、そのバイトに縁取りが付く。
* **直前の命令の読み書き**は、`StepResult` の `memoryReads` と `memoryWrites` から、アドレスごとに 4 種類に分ける: 命令の取り出し（`kind: 'fetch'`）、読み出し（`kind: 'data'`）、書き込み（`status: 'written'`）、書けなかった書き込み（ROM や未割り当ての領域への書き込み）。同じアドレスに複数あれば、「取り出し < 読み出し < 書けなかった書き込み < 書き込み」の順で強いものを 1 つ残す（`INC (HL)` は書き込みとして見える）。
* 見えていない場所の読み書きに気づけるよう、表の下に「直前の命令: 命令の取り出し 0006、書き込み 7FFE–7FFF」の形で、種類ごとの番地の範囲を文字でも出す。範囲を押すと、そこへ移動する。
* **読み書きした場所へ移動**（既定はオン、チェックボックスで切り替え）: 直前の命令が書いた（書こうとした）最初の番地、無ければデータを読んだ最初の番地が見えていなければ、その行の 2 行上がいちばん上に来るようにスクロールする。見えていれば動かさない。命令の取り出しは追わない（毎命令 `PC` の場所へ動いてしまうため）。連続実行中は、フレームの最後の命令について同じことをする。
* 連続実行中に強調されるのは、フレームの最後の 1 命令の読み書きだけ（レジスタの強調と同じ）。
* Phase 3 で、書き込みの前後の値の文と、読み書きしたバイトを短く縁取る動きを足した（P3-8 (c)）。

**スタック**（`model/stack-view.ts`）:

* 上の行ほど大きい番地で、12 行（24 バイト）を並べる。1 行は「`SP` からの位置（`SP+2`、`SP`、`SP-2`）・番地・リトルエンディアンで読んだ 16bit の値」。`SP` の行には `▶` と背景、読み上げ用の「（スタックの一番上）」を付け、`SP` より下（次に積む場所）は薄い色にする。
* **表示する番地の範囲は、`SP` が動いても動かさない。** `PUSH` / `CALL` では `SP` の印が下へ、`POP` / `RET` では上へ動いて見える。`SP` の行が範囲の端（いちばん上か、いちばん下の行）に来るか、範囲の外へ出たときだけ、`SP` が上から 4 行目に来るように取り直す。`SP` の偶奇が行とずれたときも取り直す。
* 番地は 16bit で一周する。サンプルは `LD SP,0x0000` から積み始めるので、`0x0000` の行と `0xFFFE` の行が隣り合う。そのあいだには「番地の端」の区切りを入れ、番地がつながっていないことを示す。この区切りは、サンプルでは「何も積んでいないときの `SP`」の位置にもなる。
* **スタックの底（どこから積み始めたか）は追わない。** `SP` より上の行は「積まれている値」とは限らず、スタックの外のメモリであることもある。底を知るには `LD SP,nn` などの実行を 1 命令ごとに見張る必要があり、スタックの増減の演出（Phase 3）と合わせて考えることにしていた。
* 直前の命令の読み書きは、メモリダンプと同じ見た目で、値の欄に付ける（2 バイトのうち強いほう。書けなかった書き込みがいちばん強い。P3-8 (c)）。
* Phase 3 で、積んだ・取り出したの印（値の右の列）と、見出しの `SP` の向きと量を足した（P3-8 (c)）。底は、Phase 3 でも追わない（P3-11 の 7）。

**サンプルの選択**（`model/sample-choice.ts`）: 選ぶとすぐ読み込む。ただし、利用者が書いた内容が失われるとき（エディタが空でも、手を加えていないサンプルでもないとき）だけ、読み込む前にその場で確かめる（ブラウザの確認ダイアログは使わない）。

**ターミナル**（`model/terminal.ts`。DOM に依存しないロジックとしてテストする。画面と設定は `Workbench` が持つ）:

* Phase 3 で、履歴の過去の位置では、入力欄と `Break` のボタンを押せなくした（設定と「画面を消去」は使える）。画面は、位置を戻しても巻き戻さない（P3-2、P3-8 (b)）。
* **入力**: 画面を押すと、見えない入力欄にフォーカスが入り、そこでキー入力と貼り付けを受ける。入った文字列を ASCII のバイト列にして `uart.receive()` へ渡す（`encodeInput`）。ASCII（`0x00`–`0x7F`）以外の文字は送らず、「ASCII でない N 文字は送りませんでした」と知らせる。日本語入力の変換中は送らず、確定したときにまとめて扱う。
* 改行は、`CR+LF`・`LF`・`CR` のどれで入ってきても 1 回の Enter として扱い、Enter キーの設定に従って送る（貼り付けた複数行のプログラムも同じ）。`Backspace` キーは `BS`（`0x08`）を送る。
* `Ctrl+C` は `uart.sendBreak()` を呼ぶ（`0x03` を受信バッファへ入れ、Break フラグを立てる）。キーボードが使えない環境のために、同じことをするボタンも置く。`⌘+C` はコピーのままにする。画面の文字を選んでいるあいだは、画面を押してもフォーカスを移さない（コピーのじゃまをしないように）。
* **設定**: Enter キーが送るもの（`CR` / `LF` / `CR+LF`、既定は `CR`）、受信した `CR` と `LF` の扱い（既定は「`LF` で次の行へ、`CR` で行頭へ」。`CR` だけで改行し、`LF` を無視する設定も選べる）、ローカルエコー（既定は OFF）。設定を変えても、すでに画面に出ている文字は変わらない。
* **ローカルエコー**が ON のときは、受信バッファに入った文字を画面にも書く（いっぱいで捨てられた文字は書かない。`CR+LF` を送る設定で `CR` だけが入った場合は、改行する）。Enter は、送る内容の設定によらず、画面では改行する。Break は `^C` と書く。
* **表示**: `CR`、`LF`、`BS`（1 桁戻る。文字は消さない）、`TAB`（8 桁ごとの位置へ進む）を解釈し、ほかの制御文字と `0x80` 以上は `·` で表示する。1 行は 80 桁で、右端まで書いた次の文字は次の行の先頭に書く。保持するのは直近 1,000 行で、越えたら古い行から捨てる。カーソルはいつも最後の行にあり、その位置を枠（入力できる状態のときは反転）で示す。
* **画面を消すとき**: プログラムを載せ直したとき（前のプログラムの出力を残さない）と、「画面を消去」のボタン。ボードの Reset では消さない（ボードの外にある端末なので、Reset して動かし直した出力を続けて読める）。
* **描画**: 行の高さを 20px に固定し、見えている行と、その前後 8 行ずつだけを描く（`visibleLineWindow`。メモリダンプと同じ方法）。出力の速いプログラムでは 1 フレームで全部の行が入れ替わるので、1,000 行を全部描くとフレームレートが落ちるため。枠の高さは実際に測る（測れないあいだは 16 行とみなす）。
* 新しい出力が来たら、いちばん下（カーソルの行）を見ているときだけ、下までスクロールする。上へスクロールして前の出力を読んでいるあいだは動かさない。キーを打つと、いちばん下へ戻る。
* 画面の下に、受信待ちのバイト数（CPU がまだ読み出していない入力。`12 / 4,096 バイト`）と Break フラグを出す。受信バッファがいっぱいで捨てた入力（`rxDroppedCount`）と、表示しきれなかった出力（`txDroppedCount`）があれば、警告を出す。数は Reset するまでの累計。

**LED・DIP スイッチ・7 セグメント LED**（`model/device-view.ts`）:

* LED と DIP スイッチは、左から bit7 … bit0 の順に並べる（2 進数の書き方と同じ。見出しの横に出す 2 進の値と、そのまま見比べられる）。それぞれの下にビット番号を出す。
* LED は、ポート `0x10` に最後に書かれた値のビットを点灯として出す。見出しの横に `0x10 ← A5（1010 0101）` の形で値を出す。
* DIP スイッチは、押すと切り替わるボタン（`role="switch"`）。連続実行中でも切り替えられ、次にプログラムがポート `0x11` を読んだときに反映される。見出しの横に `0x11 → 05（0000 0101）` の形で値を出す。Reset では変わらない。Phase 3 で、履歴の過去の位置では押せなくした（P3-8 (b)）。
* 7 セグは、書かれた値のビットをそのままセグメント（`a`〜`g` と小数点）の点灯にする。桁の下に `12: 3F` の形でポートと値を出す（どのポートに何を書くとどう光るかを、見比べられるように）。読み上げ用には、`0`〜`9`・`A` `b` `C` `d` `E` `F`・`-` の形ならその文字（小数点つきなら `1.`）、何も点いていなければ「消灯」、それ以外は点いているセグメントの名前を出す。

#### P2-8.6 テーマ

Dracula 系の配色を `theme.css` の `@theme static`（Tailwind 4 の CSS 変数）に置き、コンポーネントからは `bg-panel`、`text-changed` のような名前で使う。純黒は使わない。`static` を付けるのは、エディタ（CodeMirror）のテーマが CSS 変数を直接読むためで、Tailwind のクラスとして使っていない色も出力させる。

| 名前 | 色 | 用途 |
| :--- | :--- | :--- |
| `canvas` / `panel` / `raised` / `line` | `#21222C` / `#282A36` / `#343746` / `#44475A` | ページの背景 / パネルの背景 / ボタンと入力欄 / 罫線 |
| `ink` / `muted` / `faint` | `#F8F8F2` / `#A4AFD6` / `#8B96C6` | 本文 / 補足とラベル / 立っていないフラグと無効な操作 |
| `changed` | `#FFB86C` | 直前の命令で変化したレジスタ・フラグ |
| `mem-read` / `mem-write` | `#8BE9FD` / `#FF79C6` | メモリの読み出し / 書き込み |
| `here` / `breakpoint` | `#F1FA8C` / `#FF5555` | 実行中の行（逆アセンブル・エディタ）とスタックの `SP` の行、Stage 2b の図の飛び先の矢印 / ブレークポイント |
| `rom` / `error` | `#BD93F9` / `#FF5555` | ROM 領域 / エラー |
| `ok` / `accent` | `#50FA7B` / `#BD93F9` | 実行中・立っているフラグ / フォーカスの縁取り |
| `led` / `segment` | `#50FA7B` / `#FF5555` | 点灯している LED / 点灯している 7 セグメント LED |
| `syntax-comment` / `syntax-string` / `syntax-number` | `#8B96C6` / `#F1FA8C` / `#BD93F9` | エディタの色分け: コメント / 文字列 / 数値 |
| `syntax-label` / `syntax-mnemonic` / `syntax-directive` | `#50FA7B` / `#FF79C6` / `#8BE9FD` | エディタの色分け: ラベル / 命令 / アセンブラへの指示 |

* 補足の文字色は、Dracula の `#6272A4`（パネルの背景に対するコントラスト比 3.0）では読みにくいので、明るくした `#A4AFD6`（同 6.6）と `#8B96C6`（同 4.9）を使う。
* 変化の強調は色だけに頼らない: レジスタの行には `•` の印を、フラグのバッジには外側の縁取りを付け、どちらにも読み上げ用の「（変化）」を入れる。
* キーボードで操作するときのフォーカスは、`accent` の縁取りで示す。
* 実行位置の色の名前は `here`（Stage 2b の Codex のレビューで `current` から替えた。S2b-12）。Tailwind 4 では `current` が組み込みの `currentColor` の名前なので、その名前の文字・背景・線・塗りの色のクラスは組み込みの方になる。そのため Phase 2・3 から、逆アセンブルの実行中の行の `▶` とラベル、スタックの `SP` の行の文字が黄色にならず（まわりの文字の色）、2 つの行の背景も、黄色ではなく文字の色を薄めたものだった（左端の帯とエディタの実行中の行は CSS 変数を直接使うので、黄色だった）。テーマの色の名前に Tailwind の組み込みの言葉を使わないことを、テストで確かめる（`tests/ui/theme.test.ts`）。Tailwind はコメントの中の言葉もクラスとして拾うので、コメントにもクラスの形で書かない。
* エディタの色分けは Dracula の色をそのまま使うので、上の強調の色と同じ色が出てくる。色分けは「エディタの中の文字の色」だけに使い、強調は背景・縁取り・印で示すので、役割は重ならない。
* メモリの読み書きも、色だけに頼らない（`panels/access-style.ts`）: 書き込みは `mem-write` の塗りと太字、読み出しは `mem-read` の塗り、命令の取り出しは `mem-read` の点線の下線、書けなかった書き込みは `mem-write` の破線の枠。どれにもツールチップで種類を出し、表の下の文でも示す。ROM と RAM は、文字の色（ROM は `rom`）に加えて「領域」の列の文字で区別する。
* デバイスも、色だけに頼らない: LED は点灯を塗りつぶし・消灯を枠だけで示し、読み上げ用に「LED 3: 点灯」を入れる。DIP スイッチは、つまみの位置（上が ON）と、つまみの中の `1` / `0` で示す。7 セグは、読み上げ用の言葉と、桁の下の 16 進の値を出す。ターミナルの警告は、色に加えて文で示す。
* 実行中の行とエラーの行も、色だけに頼らない: 実行中の行は左端の帯（逆アセンブルは `▶` と読み上げ用の「（次に実行する命令）」）、エラーの行は波線と、下の一覧の文で示す。

### P2-9. 開発環境の変更

| 項目 | 変更 |
| :--- | :--- |
| 依存 | 実行時: `react`、`react-dom`、`@asm80/core`（版を固定）、CodeMirror（`@codemirror/state`、`@codemirror/view`、`@codemirror/commands`）。開発時: `vite`、`@vitejs/plugin-react`、`tailwindcss`、`@tailwindcss/vite`、`@types/react`、`@types/react-dom`、`happy-dom`、`@testing-library/react`、`@testing-library/dom`、`oxlint` |
| `tsconfig.json` | 対象を `src/core`、`src/assembler`、`src/roms`、`src/ui/model` に絞る。DOM の型も Node.js の型も入れない状態を保つ |
| `src/ui/tsconfig.json`（新規） | 上を継承し、`lib` に `DOM` を足し、`jsx` を `react-jsx` にし、`vite/client` の型（スタイルシートの import 用）を入れる。対象は `src/ui` 全体 |
| `tests/tsconfig.json` | UI のテスト用に `DOM` と `jsx` を足す |
| npm scripts | `dev`（Vite）、`build`、`preview`、`lint`（oxlint）を足す。`typecheck` は 3 つの設定（直下、`src/ui`、`tests`）を順に検査する |
| `vitest.config.ts` | 2 つのプロジェクトに分ける。`node`: `tests/**/*.test.ts`（今までどおり）。`dom`: `tests/ui/panels/**/*.test.tsx` と `tests/ui/editor/**/*.test.tsx` だけを `happy-dom` 環境で動かす |
| `vite.config.ts`（新規） | React と Tailwind のプラグイン |
| `.oxlintrc.json`（新規） | `correctness` の規則と、React のフックの規則（`rules-of-hooks`、`exhaustive-deps`）をエラーにする。書き方の好みにあたる 4 規則（`new Array(n)` の禁止など）は無効にしている |
| `index.html` | プロジェクト直下に置く（Vite の慣例） |

ステップ 3 で `@asm80/core` を追加し（`dependencies` に `1.3.0` を固定）、残りは UI の土台（ステップ 6）で済ませた。CodeMirror は、エディタを作ったステップ 7 で入れた。

**import の境界**を純粋性テストで守る（Phase 1 の検査を広げる）。`src/core/` は `tests/core/purity.test.ts`、`src/assembler/` は `tests/assembler/boundaries.test.ts`、`src/roms/` は `tests/roms/boundaries.test.ts`、`src/ui/` は `tests/ui/boundaries.test.ts` が検査する:

| 置き場所 | import してよいもの |
| :--- | :--- |
| `src/core/` | `src/core/` の中だけ（今までどおり） |
| `src/assembler/` | `src/core/index.ts`、`src/assembler/` の中。`@asm80/core` は `asm80-adapter.ts` だけ（パッケージの入口だけ。`@asm80/core/parseLine.js` などの中のファイルは違反。P2-5.3） |
| `src/roms/` | `src/roms/` の中だけ（データだけを置く。core・assembler・npm パッケージは import しない）。逆に、core と assembler は `src/roms/` を import しない |
| `src/ui/` | `src/ui/` の中、`src/core/index.ts`、`src/assembler/index.ts`、`src/roms/`、UI 用のパッケージ（`react`、`react-dom`）。core と assembler の内部ファイルは直接 import しない |
| `src/ui/editor/` | 上に加えて、CodeMirror（`@codemirror/state`、`@codemirror/view`、`@codemirror/commands`）。CodeMirror を import してよいのは、このフォルダーの中だけ |
| `src/ui/model/` | `src/ui/model/` の中、`src/core/index.ts`、`src/assembler/index.ts` だけ。React もほかのパッケージも import しない |

### P2-10. テスト方針

| テスト対象 | 主な観点 |
| :--- | :--- |
| 追加の 16 命令 | Phase 1 と同じ方法（オペコード 1 つずつ、状態を丸ごと比較）。`DJNZ` の成立 / 不成立と `B = 0x01` / `0x00`（256 回まわる）、`RST` の 8 つの飛び先、`EX (SP),HL` のアクセス順と ROM 上のスタック、`EXX` が `AF` と `IX` `IY` に触れないこと。網羅テストの期待値を 245 / 11 に更新 |
| 待ち行列（`ByteQueue`） | 容量 1、ちょうど満杯、満杯での `push`（入らない）と `pushOverwriting`（古い側を捨てる）、配列の端を何周しても順序が保たれること。Phase 3 で足した `unshift` / `pop` の観点は P3-9 |
| UART | FIFO の境界（空のときの読み出し、ちょうど満杯、あふれ、クリア後、既定の 4096 バイト）、状態の読み出しが非破壊であること、Break が制御ビット 1 でだけ消えること、制御ビットの組み合わせ、送信バッファの上限、範囲外の値の拒否 |
| LED・DIP・7 セグ | 値の保持、マスク、`reset()`、桁の並び、範囲外の値・番号の拒否、使わない側のメソッドを持たないこと |
| デバイスと CPU の結合 | 手で結線したバスと CPU で機械語のプログラムを動かす: UART のエコー（見張りのループ、4096 バイトの一括受信、Break での終了）、DIP スイッチ → LED、7 セグの表引き、読めない / 書けないポート |
| ボード | メモリマップと ROM / RAM の境界、ポートの結線（要件の表のとおり。割り当ての無いポートを含む）、`loadProgram`（ROM / RAM への配置、前のプログラムの消去、不正なプログラム 16 通りで何も変わらないこと）、`reset` が初期化するものとしないもの、ROM 上のプログラムが自分を書き換えられないこと |
| 連続実行 | 上限の検査、`maxSteps` / `maxTStates` の境界（0、ちょうど、1 命令ぶんの超過）、4 つの停止理由、ブレークポイント（実行前に止まる、再開、上限との優先順位、命令の途中のアドレス）、分けて呼んでも 1 命令ずつ進めても結果が同じこと、フレームに分けた実行での UART の送受信 |
| ソースマップ | 行 → アドレス、アドレス → 行（先頭・途中・末尾・すき間・両端。2000 項目で総当たりと一致）、不正な項目 15 通りの拒否、渡した配列と独立していること |
| プログラムの組み立て | セグメントの結合と分割（1 バイトのすき間、後から埋まるすき間、64KB の全域）、値の範囲（-128〜255）、アドレスの範囲、重なり、開始アドレスの決め方、誤りの順序 |
| アセンブラのアダプタ（本物のライブラリ） | バイト列・ソースマップ・シンボルが 1 つのプログラムで期待どおりであること、数値と書式、負の値と上限、複数の `ORG`、`DS`、`.ENT`、68 個のニーモニックの種別、`.IF`、マクロ、CRLF、エラー 36 通りの行番号とメッセージ、繰り返し・同時の呼び出し、`Board` に載せて実行（PC がいつも「命令」の行を指す、行番号から引いたアドレスのブレークポイント） |
| アセンブラのアダプタ（ライブラリを差し替え） | 前提と違う出力・例外のときにエラーにすること、汎用のメッセージの取り直しとその失敗、取り込みの行番号の探し方、ライブラリの呼び出し方 |
| ライブラリの前提 | 版の固定、`dump` / `vars` / `opts.ENT` の形、ライブラリが検査しないこと（範囲外のアドレス・重なり・収まらない値）、エラーの形、`relaxed` の動きと弱点 |
| オペコードの情報（core） | 245 / 11 の範囲、即値の種類ごとのオペコードの一覧、長さが CPU の読むバイト数と一致すること、CPU の表と同じニーモニックであること、記号が 2 つあるニーモニックの拒否 |
| 逆アセンブラ | 書式（8bit / 16bit / 相対ジャンプの飛び先と回り込み）、未実装オペコードの `DB` 表示と CPU の停止との一致、先読みしないこと、`0xFFFF` をまたぐ命令、切れ目の決め方（対応表なし / あり / `pc` との組み合わせ、メモリが書き換わった場合）、行をつなぐとメモリと一致すること |
| 逆アセンブラの往復 | 全オペコード（573 命令 × 4 アドレス）の「逆アセンブル → アセンブル → 一致」、未実装とデータの `DB`、プログラム全体をアセンブルし直しても同じ動きをすること |
| サンプル | 全 8 本に共通の検査（書式、アセンブル、ROM への配置、命令の行が実装済みの命令であること、未実装で止まらないこと、PC がいつも命令の行の先頭にあること、リセット後の再現）、サンプルごとの動作（LED の 300 回分の出力、DIP スイッチの 256 通り、7 つの演算の結果とフラグ・コメントとの一致、ROM への書き込みの無視、UART の文字列、エコーの 255 通りのバイトと Break、再帰の深さとスタックに残る値、7 セグの 0〜F の形、表と裏の入れ替え）、`src/roms/` の import の境界 |
| UI のロジック（`model/`） | **スケジューラ**（偽の時計）: 速度ごとの 1 フレームの実行量、端数の繰り越し、T ステートの越えた分の扱い、経過時間の上限、最高速の打ち切り、T ステートの速度での 1 フレームの時間の上限（打ち切り、実行しなかった分を持ち越さないこと、フレームが長くなり続けないこと）、止まる理由、開始・停止・再開、速度の変更、実測の速度。**Workbench**: スナップショットが変わらないこと・1 フレーム 1 回であること、`loadSource` の 3 つの結果と競合、Step / Run / Pause / Reset、4 つの止まる理由、ブレークポイント、全サンプルを載せて動かすこと。ソースの編集と未反映の変更、エラーの保持と行番号の範囲、ソースの行のブレークポイント（命令の無い行、マクロ、未反映の変更があるあいだ）。**表示**: 数値の書式、レジスタとフラグの並び・値・強調、画面に出す文。**コードの表示**: ソースに出す印（実行中の行・ブレークポイント・エラー、未反映の変更があるあいだ）、逆アセンブルの範囲（プログラムの外の `PC`、命令の途中の `PC`、離れたセグメント、1024 バイトの上限と始まりのそろえ方）、字句分け（数値の書式、`EX AF,AF'` の `'`、全サンプルの全行）、サンプルの選択、スクロール量。**メモリとスタックの表示**: 直前の命令の読み書きの分類と優先順位（実際の `PUSH`・`INC (HL)`・ROM への書き込みを含む）、番地の範囲へのまとめ、追いかける番地。メモリダンプの行（値・領域・強調・ASCII、描き直しの判定に使う文字列）、描く行の範囲（先頭・末尾・途中までのスクロール・測れない高さ・範囲外の値）、見せるためのスクロール位置、番地の入力（書式 14 通りと、読めない入力 14 通り）。スタックの範囲を動かす条件（端の行、範囲の外、偶奇、`0x0000` をまたぐ場合）、行の値（リトルエンディアン）と位置、番地の端の区切り。**ターミナル**: 制御文字の解釈（`CR`・`LF`・`BS`・`TAB`、2 つの改行の設定）、80 桁での折り返しと右端の桁、行数の上限と通し番号、表示できないバイト、画面が変わるまで同じオブジェクトであること、消去、描く行の範囲（追いかけているとき・スクロール中・測れない高さ・範囲外の値）、入力の変換（3 種類の改行、Enter の 3 つの設定、ASCII でない文字と絵文字、エコー用のバイト列）。**デバイスの表示**: 写しの使い回し（どの部分が変わったか）、凍結、ビットの並び、セグメントの名前、7 セグの読み上げ用の言葉（サンプルの表の `0`〜`F` の形、`-`、小数点つき、消灯、文字でない形）、UART の受信待ちと警告の文。**Workbench のデバイス操作**: DIP スイッチの切り替え、文字列の送信と結果（あふれ、ASCII でない文字）、Break、ローカルエコー、設定の変更と不正な値、UART の出力の引き取り（Step と連続実行、1 フレームに 1 回）、Reset と配置での画面の扱い、実際のサンプル（UART の出力、エコー）での表示 |
| エディタ（`editor/`） | **状態**（DOM なし）: 印の入れ替え、文書に無い行の無視、エラーの印が編集に合わせて動くこと、Tab キーの空白の数、字句の位置。**画面側**（happy-dom）: 編集が `onChange` に届くこと、外から入れ替えたときに届かないこと・履歴が消えること・印の引き継ぎ、同じ印では何もしないこと、キー操作、行番号の横のクリック、色分けのクラス。スクロールとクリックした行の判定は、実際のブラウザで確かめる |
| UI のコンポーネント | 主要な操作の煙テスト（起動直後の表示、Step でレジスタとフラグの表示・強調が変わる、Run / Pause / Reset で押せる操作が入れ替わる、速度の選択、描き直しが 1 フレームに 1 回であること。コードのパネル: エディタでの編集と Assemble、エラーの表示と解消、ソースと逆アセンブルの実行行の連動、両方からのブレークポイントと Run での停止、サンプルの読み込みと確認。メモリとスタックのパネル: 描く行と埋める高さ、スクロール、番地の入力と移動のボタン、入力の誤り、ROM / RAM の区別、4 種類の読み書きの強調と下の文、読み書きした場所への移動とその切り替え、連続実行中の表示の更新、`SP` の印が `PUSH` / `POP` で動くこと、範囲の取り直し、番地の端の区切り。デバイスのパネル: LED の並びと点灯、DIP スイッチのクリックとプログラムからの読み出し、7 セグのセグメントと読み上げ用の言葉、ターミナルの出力とカーソル、入力欄からの送信、Enter・Backspace・`Ctrl+C` と送らないキーの組み合わせ、日本語入力の変換中の扱い、設定の欄、Break と消去のボタン、ASCII でない文字の知らせ、あふれの警告、描く行と埋める高さ、スクロール中に動かないことと追いかけの再開、枠の高さの測り直し）。見た目、メモリダンプとターミナルのスクロールの位置合わせ（行の高さが 22px・20px であること）、実際のキー入力と貼り付けは、実際のブラウザで確かめる |
| UI の import の境界 | `src/ui/`、`src/ui/model/`、`src/ui/editor/` が import してよいもの（CodeMirror は `editor/` だけ）、ほかの層が `src/ui/` を import していないこと |
| import の境界 | P2-9 の表のとおりであること |

### P2-11. 実装計画

Phase 1 と同じく、各ステップが Codex レビューの 1 単位・1 コミットで、ステップごとに `npm run typecheck` と `npm run test` を通して報告する（ステップ 6 からは `npm run lint` と `npm run build` も通す）。0〜5 はヘッドレスで完結し、6 以降が UI。

| # | ステップ | 内容 | 状態 |
| :--- | :--- | :--- | :--- |
| 0 | 残りの命令 | `exchange.ts`、`accumulator.ts`、`jump.ts` への追加（16 オペコード）。網羅テストの更新 | 完了 |
| 1 | 仮想デバイス | `Uart`、`LedArray`、`DipSwitch`、`SevenSegmentDisplay` とテスト | 完了 |
| 2 | ボードと連続実行 | `Board`、`MappedMemory.clear()`、`Z80Cpu` の `pc` / `halted`、`runBatch`。機械語のプログラムでデバイスを動かす結合テスト | 完了 |
| 3 | アセンブラの組み込み | `@asm80/core` の追加、`AssemblerAdapter`、ソースマップ、import の境界の検査 | 完了 |
| 4 | 逆アセンブラ | `getInstructionInfo`、`disassemble`、`disassembleRange`、全オペコードの往復テスト | 完了 |
| 5 | サンプル | 8 本のサンプルと、そのヘッドレス実行テスト | 完了 |
| 6 | UI の土台 | Vite / React / Tailwind / oxlint の導入、設定の分割、テーマ、`Workbench`、実行ループ、実行コントロール、レジスタとフラグのパネル。ブラウザでの速度の実測 | 完了 |
| 7 | コードのパネル | エディタ、アセンブルとエラー表示、逆アセンブル、実行行の連動、ブレークポイント、サンプルの読み込み | 完了 |
| 8 | メモリとスタック | メモリダンプ（移動、色分け、読み書きの強調）、スタック | 完了 |
| 9 | デバイス | UART ターミナル、LED、DIP スイッチ、7 セグ | 完了 |
| 10 | 仕上げ | 全サンプルを実際のブラウザで通して確認、この文書を実装に合わせて更新。確認の中で見つかった、CPU が遅いときに 4MHz の設定で画面が止まる問題への歯止め（1 フレームの時間の上限） | 完了 |

Phase 2 の完了条件: 上記のテストがすべて通り、`npm run typecheck` と `npm run build` がエラーゼロで、全サンプルがブラウザ上で動き、この文書がコードと一致していること。

### P2-12. 決定事項

設計の提示後に Gemini が確定した内容。本文の各節と `docs/requirements.md` には反映済みで、ここは経緯の記録として残す。

**(a) 確認事項への回答**

| # | 論点 | 決定 |
| :--- | :--- | :--- |
| 1 | アセンブラのライブラリ | `@asm80/core`（MIT）で確定。行番号がずれる弱点は、UI のエラー表示で `1〜総行数` に収める前提で許容する（P2-5.1、P2-8.5） |
| 2 | 逆アセンブラの対象範囲 | 実装済みの命令だけを解読し、未実装は `DB` 表示で確定（P2-6） |
| 3 | 速度の単位 | 1Hz〜10kHz は「命令 / 秒」、4MHz は「T ステート / 秒」で確定。UI 上で単位の違い（inst/s と T-states/s）が見えるようにする（P2-8.3） |
| 4 | プログラムの置き場所と開始アドレス | 案どおり確定。ROM `0x0000`–`0x3FFF` / RAM `0x4000`–`0xFFFF` で固定、ローダー経由で ROM にも置ける、開始は `.ENT` 優先・無ければ最初の命令の位置（P2-4.1） |
| 5 | Reset が初期化する範囲 | 案どおり確定。CPU・UART・LED・7 セグを初期化し、メモリと DIP スイッチは保持する。Reset 後の `PC` はロード済みプログラムの開始アドレス（未ロード時は `0x0000`）（P2-4.1） |
| 6 | UART の細部 | 案どおり確定。FIFO があふれたら新しい側を捨てて警告、送信可能は常に 1。制御レジスタは「bit0 / bit1 は 1 を書いたときだけ作用するワンショット、bit2 は書いた値を保持（1 で有効・0 で解除）」（P2-3.1） |
| 7 | 7 セグの桁の並び | `0x12` が左端、`0x15` が右端で確定（P2-3.2） |
| 8 | コードエディタ | CodeMirror 6（MIT）で確定（P2-8.1） |
| 9 | `src/core/board/` の追加 | 承認。`CLAUDE.md` の構成図にも追記した（P2-4） |

**(b) 設計側で決め、承認されたこと**

| 項目 | 内容 |
| :--- | :--- |
| デバイスの出力の受け渡し | コールバックではなく、UI が 1 フレームに 1 回引き取る（P2-3.1） |
| 改行の変換とローカルエコー | UART ではなくターミナル（UI 側）の役目とする（P2-8.5） |
| `SCF` / `CCF` の未定義ビット | `A` から写す。Q レジスタは再現しない（P2-2） |
| 状態管理 | ライブラリを入れず、`useSyncExternalStore` を使う（P2-8.2） |
| 記録の間引き | まず全記録のままブラウザで実測し、足りない場合だけ入れる（P2-8.3） |
| UI のテスト | ロジックは `model/` に寄せて Node.js 上でテストし、コンポーネントは煙テストと実ブラウザでの確認にとどめる（P2-10） |
| ESLint | UI の土台と同時に入れる（React のフックの規則を検査するため）。整形ツールは入れない。**実装では oxlint に変えた（(c) を参照）** |
| `INCLUDE` | Phase 2 では対応しない（P2-5.1） |

**(c) 実装の中で、合意した内容から変えたこと**

| 項目 | 内容 |
| :--- | :--- |
| アセンブラのエラーの行番号（ステップ 3） | 設計では「ずれる場合があるが許容し、UI が `1〜総行数` に収める」としていた。実装中に、ライブラリの文書に無いオプション（`relaxed`）を使うと、ずれる場合（届かない相対ジャンプ、範囲外のインデックス変位）でも本当の理由と行番号が取れることが分かったので、アダプタがその場合に限って取り直すようにした（P2-5.1）。`JR` が届かないのは学習者がよく出会う誤りで、汎用のメッセージと無関係な行番号では原因が分からないため。UI が範囲に収める決定は、安全策としてそのまま残す |
| 静的検査のツール（ステップ 6） | 設計では ESLint（`typescript-eslint`、`eslint-plugin-react-hooks`）としていた。`typescript-eslint` 8.75 が対応する TypeScript は 6.0 までで、このプロジェクトの TypeScript 7（コンパイラの JavaScript API を持たない）では動かせない。TypeScript に依存せずに同じフックの規則（`rules-of-hooks`、`exhaustive-deps`）を検査できる **oxlint** に変えた。「フックの規則を検査する」「整形ツールは入れない」という目的は変わらない。既存のコードには書き方の好みの指摘が 23 件（4 規則）出たが、誤りではないので、その 4 規則は無効にしてコードは変えていない（P2-9） |
| `model/` の型チェック（ステップ 6） | 設計では、直下の `tsconfig.json` の対象を core・assembler・roms としていた。`src/ui/model` も対象に足し、「React にも DOM にも依存しない」ことを型チェックでも守るようにした（P2-8.1） |
| 開始直後の 1 命令（ステップ 6） | 設計では決めていなかった。`Run` を押した最初のフレームで、待たずに 1 命令を実行する（1 inst/s で 1 秒待たされないように）（P2-8.3） |
| 起動時のプログラム（ステップ 6・7） | 設計では決めていなかった。起動時に最初のサンプル（LED カウンタ）を載せる（開いてすぐ Step や Run を試せるように）。ステップ 6 で、エディタができるまでのつなぎとして入れ、ステップ 7 でそのまま残すと決めた。同じくつなぎで入れた実行コントロールの「次の命令」の 1 行は、逆アセンブルのパネルが同じものを示すので、ステップ 7 で外した |
| エディタの色分け（ステップ 7） | 要件にも設計にも無かった。アセンブリのソースを色分けする（コメント・文字列・数値・ラベル・命令・アセンブラへの指示）。ラベルの桁と命令の桁が見分けやすくなり、学習用のエディタとして読みやすさに効くため。簡易な字句分けを自前で持ち、CodeMirror の言語のパッケージは入れていない。アセンブラの自作（禁止事項）にはあたらない: アセンブルは今までどおり `AssemblerAdapter` が行い、命令の一覧もアセンブラ層に聞く（P2-8.5） |
| ブレークポイントの持ち方（ステップ 7） | 設計では、ソースの行のブレークポイントをどう持つかを決めていなかった。アドレスだけで持ち、アセンブルが成功するたびに全部外す。ソースの行で持って付け替える方法は、行が動いたり消えたりしたときの対応が決められないので採らなかった（P2-8.5） |
| 逆アセンブルの表示範囲（ステップ 7） | 設計では「`PC` の周辺を表示」としていた。サンプルはどれも 100 バイトに満たないので、プログラムを置いた範囲の全体を表示し、1024 バイトを越えるときだけ `PC` の周辺に絞る形にした。全体が見えるほうが、ソースと見比べやすい（P2-8.5） |
| 画面の並べ方（ステップ 7） | 設計の図は 3 列（ソース・逆アセンブル・レジスタ）だけだった。3 列が収まらない幅では、コードの横にフラグとレジスタを残すことを優先し、逆アセンブルをソースの下へ回す（P2-8.4） |
| サンプルの読み込みの確認（ステップ 7） | 設計では「1 クリックで読み込む」としていた。利用者が書いた内容が失われるときだけ、読み込む前に確かめる。手を加えていないサンプルどうしの切り替えは、1 クリックのまま（P2-8.5） |
| メモリの強調の種類（ステップ 8） | 設計では「読んだバイトと書いたバイトを別の色で強調」の 2 種類だった。`StepResult` が区別している 2 つを足して 4 種類にした: 命令の取り出し（弱い見た目。どのバイトが命令として読まれたかが分かる）と、書けなかった書き込み（ROM への書き込みが無視されたことが、その場で分かる）（P2-8.5） |
| 読み書きした場所への移動（ステップ 8） | 設計には無かった。64KB のうち見えているのは 16 行ほどなので、強調だけでは、見えていない場所の読み書き（スタックへの `PUSH` など）に気づけない。直前の命令が読み書きした場所へ自動でスクロールし（既定はオン、切り替えられる）、表の下に番地の範囲を文字でも出す（P2-8.5） |
| メモリの移動のボタン（ステップ 8） | 設計では「アドレスを入力して移動」だけだった。よく見る場所（`PC`、`SP`、ROM と RAM の先頭）へは、ボタンでも移動できるようにした。番地の入力は 16 進数だけを受け付ける（P2-8.5） |
| スタックの表示のしかた（ステップ 8） | 設計では「`SP` の周辺を 16bit 単位で表示」とだけ決めていた。`SP` をいつも同じ行に置くのではなく、番地の範囲を止めて `SP` の印のほうを動かす（積む・取り出すの向きが見えるように）。番地が `0x0000` と `0xFFFF` のあいだで一周する場所には、区切りを入れる。スタックの底は追わない（Phase 3 の演出と合わせて考える → Phase 3 でも追わない。P3-11 の 7）（P2-8.5） |
| デバイスの段の位置（ステップ 9） | 設計の図では、デバイスをいちばん下（メモリとスタックの下）に置いていた。コードのすぐ下（メモリとスタックの上）に置いた。ターミナルと LED はプログラムの出力で、コードを Step しながら見るものなので、スクロールしないと見えない場所では使いにくいため。LED・DIP スイッチ・7 セグは横 1 列ではなく、ターミナルの右に縦に並べる（P2-8.4） |
| ターミナルの画面を消すとき（ステップ 9） | 設計では決めていなかった。プログラムを載せ直したときに消し、ボードの Reset では消さない（Reset して動かし直した出力を続けて読める。端末はボードの外にあるもの、という見立て）。手で消すための「画面を消去」のボタンを置く（P2-8.5） |
| ターミナルの桁数と描画（ステップ 9） | 設計では「直近 1,000 行を保持」とだけ決めていた。1 行を 80 桁とし、越えたら次の行へ折り返す（改行を出さないプログラムで、1 行が際限なく伸びないように）。描くのは見えている行とその前後だけにした（文字を出し続けるプログラムを最高速で動かすと、1,000 行を全部描く方法では 56 fps に落ちたため。直した後は 60 fps）（P2-8.5） |
| ターミナルの入力の細部（ステップ 9） | 設計では「キー入力と貼り付けを ASCII のバイト列にする」「`Ctrl+C` は Break」とだけ決めていた。足したもの: `Backspace` キーは `BS`（`0x08`）を送る。受信した `BS` は 1 桁戻るだけで、文字は消さない（消すかどうかは、プログラムが空白を送って決める）。`CR` だけで改行する設定では `LF` を無視する（`CR+LF` を送るプログラムで 1 行おきにならないように）。ローカルエコーでは、Enter を改行として、Break を `^C` として画面に出す。ASCII でない文字を送らなかったときは、その数を知らせる。Break を送るボタンを置く（P2-8.5） |
| ターミナルの状態の置き場所（ステップ 9） | 設計では、画面バッファと設定をどこが持つかを決めていなかった。React のコンポーネントではなく `Workbench` が持ち、スナップショットに入れる（UART の出力の引き取りを 1 フレームに 1 回にまとめられ、偽の時計でテストできるため）（P2-8.2） |
| デバイスの値の表示（ステップ 9） | 設計では「LED 8 個、DIP スイッチ 8 個、7 セグ 4 桁」とだけ決めていた。LED と DIP スイッチは左を bit7 として並べ、見出しの横にポートの値（16 進と 2 進）を出す。7 セグは桁の下にポートと値を出す。どれも、`OUT` / `IN` で扱う値と見た目の対応が読めるようにするため。配色に `led` と `segment` を足した（P2-8.5、P2-8.6） |
| 4MHz の設定での時間の上限（ステップ 10） | 設計では、4MHz は「経過時間 × 4,000,000 T ステート」を必ず実行するとしていた。仕上げの確認で、CPU が遅い状態（断続的な負荷が省電力のコアへ回されたとき）に 1 フレームぶんを実行しきれず、フレームが長くなり続けて画面の更新が 8 fps まで落ちることが分かった。最高速と同じ「1 フレームの実行は 8 ミリ秒まで」を 4MHz にも入れ、終わらなかった分は捨てる。設定の速度に届かないことより、画面が止まらないことを優先する（P2-8.3） |
| 記録の間引き（ステップ 10 で再確認） | 「まず全記録のまま実測し、足りない場合だけ入れる」としていた（(b)）。ステップ 6〜9 の実測では足りていたが、ステップ 10 で、CPU が遅い状態では 4MHz に届かないことが分かった。間引き（連続実行中は `StepResult` を作らない）や Web Worker への移行は、core や UI の構成に関わる設計の変更なので、Phase 2 では入れず、判断を残す（P2-8.3） |
| `src/roms/` の import（ステップ 5） | 設計では「何も import しない」としていた。型（`SampleProgram`）と一覧への集約のために、`src/roms/` の中に限って import する形に改めた。外（core・assembler・npm パッケージ）を import しない点は変わらない（P2-9） |
| サンプルの待ち時間（ステップ 5・10） | 設計では待ち時間の長さを決めていなかった。既定の速度（100 inst/s）で見やすい `DELAY = 20` の 1 重ループとした。4MHz と最高速では速すぎて数が読めないが、ステップ 10 でブラウザを見たうえで、サンプルは変えないと決めた（読めるようにするには 2 重のループが要り、低い速度で使えなくなるため）（P2-7） |
| アセンブラの出力の検査（ステップ 3） | 設計では「重なる `ORG` と `0xFFFF` 越え」だけを挙げていた。ライブラリを調べると、16bit に収まらない値、負のアドレス、範囲外の `.ENT`、`.IF` で飛ばした行のバイト列もそのまま返ることが分かったので、これらもアダプタで受け止める（P2-5.1） |

**進め方**: ステップ 0〜5 のヘッドレス層（特にステップ 0 の残りの命令と、ステップ 1〜2 のデバイス・ボード層）の区切りで Codex レビューが入る。各ステップの完了時に、変更ファイルとテスト結果を報告する。

### P2-13. Codex レビューへの対応

Phase 1 と Phase 2 の実装が終わった時点（コミット `10fe470`）で、Codex のレビューを 4 つの単位で受けた: CPU コアとバス層、仮想デバイス・ボード・連続実行、アセンブラ・逆アセンブラ・サンプル、UI。CPU の命令の実行（フラグ、T ステート、ROM 保護）、デバイス、サンプルには指摘が無かった。指摘は 17 件で、どれも再現を確かめたうえで、次のように扱った。

**(a) 直したもの**

| 指摘 | 対応 | 節 |
| :--- | :--- | :--- |
| `DW -129` のような、有効な負の 16bit の値が「Value out of range」になる | アダプタが、`DW` の行の下位バイトを下位 8bit のバイトへ直してから検査に回す | P2-5.1 |
| 範囲外の `ORG` が、後ろの `ORG` で範囲内へ戻すとエラーにならない | `ORG` の行が指定したアドレスも検査する（その行のエラー）。`ORG 0x10000` の後に何も出力しないソースも、エラーになる | P2-5.1、P2-5.3 |
| `.INCLUDE` のエラーが、同じ書き方を含むコメントの行を指す | 取り込みの行を探すときに、コメントを見ない | P2-5.1 |
| `__` で始まる利用者のラベルが、シンボルの表に入らない | 除くのを、ライブラリの内部用と決まっている名前だけにした | P2-5.3 |
| `SourceMap.entryAt` が、小数のアドレスに行を返す | 整数でないアドレスは `undefined` | — |
| 1 行で数百バイトあるデータの行の直後へ飛ぶと、逆アセンブルに現在の行が出ない | 表示の始まりを行の先頭にそろえるのは、`PC` が範囲の前半に入る場合だけにした | P2-8.5 |
| ローカルエコーが、受信バッファに入らなかった文字も画面に出す | 入った文字だけを書く | P2-8.2、P2-8.5 |
| `Run` の直後、最初のフレームの前に速度を変えると、最初の 1 命令が実行されない | 最初の 1 命令を、繰り越しの量とは別に持つ | P2-8.3 |
| H フラグの説明が、`ADD HL,rr`（bit 11 からの桁上がり）に合わない | 説明に「16bit の加算では下位 12 ビットから」を足した | — |
| 読むたびに値の変わる入力で、`MappedMemory.load` と `Board.loadProgram` が、例外を出した後もメモリを変えている（2 件） | 入力を 1 度だけ読み、検査を通った写しを置く | 4.1、P2-4.1 |
| 長さが負・`NaN`・小数の入力を、`load` と `loadProgram` が受け付ける（2 件） | 長さが 0 以上の整数でなければ例外にする | 4.1、P2-4.1 |

**(b) 直さず、前提として記録したもの**

どれも、UI とアセンブラが渡す値（`Uint8Array` と普通の数値）では起きない。

| 指摘 | 扱い | 節 |
| :--- | :--- | :--- |
| `runBatch` が上限を 2 回読む（読むたびに値の変わる入力で、検査した値と違う上限で動く） | 上限は普通の値で渡す、という前提を書いた（Phase 3 のレビューで同じ指摘があり、1 度だけ読む形に直した。P3-12） | P2-4.2 |
| 2^53 を越える上限では、数が増えなくなり、上限に届かない | 2^53 を越える上限は渡さない、という前提を書いた | P2-4.2 |
| デバイスの処理の中から同じ CPU の `step()` を呼ぶと、2 つの命令の記録が混ざる | 呼んではならない、という前提を書いた。Phase 4 で割り込みを入れるときに、検出するかどうかをもう一度考える（→ Phase 4: 割り込みは、CPU が線を読む形にしたので、デバイスから CPU を呼ぶ場面は生じなかった。検出は足していない。前提のまま） | 5.3 |
| `0xFFFF` をまたいで回り込む相対ジャンプを、逆アセンブルの表示からアセンブルし直せない | ライブラリの制限として記録した。アセンブラの自作にあたるので、アダプタでは補わない | P2-5.1、P2-6.2 |

**(c) 指摘のうち、採らなかった部分**

「最高速でも、最初のフレームで実行するのは 1 命令にすべき」という指摘は採らなかった。最初の 1 命令の目的は、遅い速度で `Run` を押してから待たされないことなので、設計の文を「少なくとも 1 命令」に改めた（P2-8.3）。

**テスト**: Codex が出したテスト 50 件のうち、直した項目に対応する 20 件は、同じ観点のテストを既存のテストファイルへ足した（全体で 3,072 件から 3,200 件になった）。直さなかった項目に対応する 6 件は入れていない。残りの 24 件（現在の正しい動きを確かめるもの）は、既存のテストと観点が重なるので入れていない。

---

## Phase 3: タイムトラベルデバッグ & 可視化強化

節番号には `P3-` を付ける。設計は合意済みで（P3-11）、P3-10 の計画に沿って実装した。各節は実装後の内容で、設計から変えた点は P3-11 (c) にまとめている。

### P3-1. 範囲

Phase 3 で作るものは次の 4 つ。ヘッドレスで検証できるもの（1〜2）を先に作り、UI（3〜4）はその上に載せる。

1. 記録を軽くする: 1 命令ごとにオブジェクトを作らない実行（`src/core/cpu/`、`src/core/board/`）。履歴の土台であり、ステップ 10 から持ち越した「CPU が遅い状態で 4MHz に届かない」件への対応でもある（P3-7）
2. 履歴エンジン: 差分を記録するリングバッファと、巻き戻し・やり直し（`src/core/history/`）。デバイスの巻き戻しを含む（`src/core/devices/`）
3. `Step Back`、履歴スライダー、記録の切り替え（`src/ui/`）
4. 演出: 変化したレジスタ、メモリの読み書き、表裏レジスタの入れ替わり、スタックの増減（`src/ui/`）

Phase 3 では作らないもの: プレフィックス命令と割り込み、BASIC ROM（Phase 4）。Web Worker への移行（P3-7）。

### P3-2. 時間の進み方

履歴は 1 本のテープで、画面はその上の 1 つの**位置**を見ている。

* 履歴は直近 `length` 命令ぶんの記録を持つ（最大 10,000）。位置は `0`〜`length` の整数で、`length` が**最新**、それより小さければ**過去**。
* 位置 `p` の状態は「`p` 番目の記録の命令を実行した直後」。位置 `0` は、持っているいちばん古い記録の実行前。
* 過去の位置では、CPU・メモリ・デバイスの状態がその時点のものに戻っている（画面の各パネルは今までどおりボードを読むだけで、過去の状態を表示する）。

| 操作 | 最新にいるとき | 過去にいるとき |
| :--- | :--- | :--- |
| `Step` | 1 命令を実行し、記録する | 記録を 1 つ先へ進める（実行し直さない） |
| `Run` | 実行し、記録する | 選んだ速度で記録を先へ進め、最新に着いたらそのまま実行を続ける。ブレークポイントは同じに効く |
| `Step Back` | 位置を 1 つ戻す | 同じ |
| 履歴スライダー | 任意の位置へ移る | 同じ |
| 「最新へ」 | — | 最新の位置へ移る |
| 入力（ターミナルの文字、Break、DIP スイッチ） | 受け付ける | 受け付けない（P3-11 (a) の 1） |
| `Reset`、アセンブル、サンプルの読み込み | 履歴を消す | 同じ |

* **過去から先へ進むときに実行し直さない理由**: 同じ状態から同じ入力で実行すれば同じ結果になるので、記録をなぞっても実行し直しても、ボードの状態は同じになる。なぞる方法なら、UART の出力がターミナルに 2 度出ない。人が途中で入れた入力（文字、DIP スイッチ）も、入れた時点のまま再現される。
* 位置を動かせるのは、止まっているあいだだけ。連続実行中は `Step Back` とスライダーを押せない。
* 履歴がいっぱいになったら、古い記録から捨てる（捨てた分より前へは戻れない）。
* `Reset` をまたいでは戻れない（`Reset` は履歴を消す）。

### P3-3. 記録を軽くする（`src/core/cpu/`）

Phase 2 までの `step()` は、1 命令ごとに状態の控えの複製、26 フィールドの比較、配列 4 本とその要素のオブジェクトを作っていた。開発機の Node.js で測ると 1 命令に約 500 ナノ秒かかり、そのうち命令の実行そのものは約 18 ナノ秒だった（P3-7）。履歴に 10,000 命令ぶんを持つにも、連続実行を速くするにも、ここを変える必要があった。

**(a) 1 命令ぶんの作業領域（`step-trace.ts`）**

記録係（`StepRecorder`）を、決まった大きさの型付き配列に書く `StepTrace` に替えた。実行中にオブジェクトを作らない。

```ts
/** 1 命令が行うメモリ・I/O アクセスの上限。越えたら例外（黙って捨てない）。 */
export const MAX_STEP_ACCESSES = 8;

export class StepTrace {
  /** 実行前の状態。CPU_STATE_KEYS の順に 26 個（Phase 4 のステップ 5 から 28 個）。真偽値は 0 / 1。 */
  readonly before: Uint16Array;
  /** アクセスの種類: 取り出し / 読み出し / 書き込み（書けた・ROM 保護・未割り当て）/ I/O 入力 / I/O 出力。 */
  readonly accessKind: Uint8Array;
  /** メモリのアドレス、または I/O のポート。 */
  readonly accessAddress: Uint16Array;
  /** 読んだ値、書き込み直前の値、または I/O の値。 */
  readonly accessValue: Uint8Array;
  /** 書こうとした値（書き込みのときだけ）。 */
  readonly accessNewValue: Uint8Array;
  accessCount: number;
  status: StepStatus;
  tStates: number;

  /** 新しい命令の記録を始める: 実行前の状態を控え、アクセスを空にする。 */
  begin(state: Readonly<CpuState>): void;
  recordFetch(address: number, value: number): void;
  recordRead(address: number, value: number): void;
  recordWrite(address: number, oldValue: number, newValue: number, status: MemoryWriteStatus): void;
  recordIO(direction: 'in' | 'out', port: number, value: number): void;

  /** StepResult の部品。呼ぶたびに新しい配列を作る。 */
  readonly bytes: number[];
  readonly memoryReads: MemoryRead[];
  readonly memoryWrites: MemoryWrite[];
  readonly ioEvents: IOEvent[];
}
```

* 状態を型付き配列へ書く関数は `state.ts` の `packState(state, target, offset)`。並びは `CPU_STATE_KEYS` と同じで、真偽値は 0 / 1。1 命令ごとに呼ぶので、一覧を回さずに 1 フィールドずつ書いている（並びが一致することはテストで確かめる）。詰めた状態どうしの差分は `diffPackedState`（`step-result.ts`）で、履歴のリングの中の 2 件を比べられるよう、配列と位置の組を 2 つ受け取る。

* アクセスは発生した順に 1 本の列へ並べる（Phase 2 までの `StepRecorder` は、読み出し・書き込み・I/O が別の配列だった）。`StepResult` を作るときに種類で振り分けるので、それぞれの中の順序は Phase 2 までと同じになる。
* 1 命令のアクセスは、今の 245 命令で最大 5 回（`CALL nn`、`EX (SP),HL`、`LD (nn),HL` など）。Phase 4 で足す命令でも 6 回（`LD (nn),IX`、`EX (SP),IX`、`RLC (IX+d)` など）なので、上限を 8 にする。全命令が上限に収まることと、最大が 5 回であることは、オペコード表の網羅テストで確かめている（条件つきの命令は、成立する場合としない場合の両方）。Phase 4 の後は、命令で最大 6 回（`ED` の網羅テストで確かめている）、割り込みの受け付けで 4 回。
* 上限を越えた記録は例外にする。黙って捨てると、巻き戻しでメモリが元に戻らなくなるため。

**(b) `Z80Cpu` の操作**

```ts
class Z80Cpu {
  /** 1 命令（停止中なら 1 サイクル）進める。StepResult を作らない。
   *  返り値は消費した T ステート数。未実装のオペコードなら 0（何も変えていない）。 */
  advance(): number;
  /** 直前の advance() / step() の結果。まだ実行していない、または reset() / setState() の後は undefined。 */
  lastResult(): StepResult | undefined;
  /** advance() の後に lastResult() を返す。Phase 2 までと同じ結果を返す（契約は変えない）。 */
  step(): StepResult;
}
```

* `StepResult` の型と中身は変えない。作る場所が「毎命令」から「求められたとき」に変わるだけ。
* `step()` は新しい道（`advance()` → 結果の組み立て）を通るので、`step()` の結果を確かめている既存のテスト（命令ごとのテスト、結合テスト）が、そのまま新しい記録の検証になる。
* `advance()` の返り値が 0 になるのは未実装のときだけ（実行した命令と停止中の 1 サイクルは、必ず 4 以上）。連続実行のループは、これで未実装を見分ける。
* `lastResult()` が undefined を返すのは、記録が「現在の状態へ着いた命令」のものでないとき: まだ実行していない、実行の後に `reset()` / `setState()` を呼んだ（何も変えない `setState({})` を含む）、`loadPackedState()` で状態を入れ替えた（履歴が位置を動かした。そのときの「直前の命令」は履歴の `resultAt` から得る。P3-6）、命令の途中でバスが例外を投げた。`setState` が例外を投げたときは、状態が変わっていないので結果も残る。
* 結果は呼ぶたびに新しく作るので、返した結果が後の実行で書き換わることはない。

**(c) 実装後の実測**（開発機の Node.js 24。P3-7 と同じループを 200 万命令）

| 操作 | 1 命令あたり | 命令 / 秒 |
| :--- | :--- | :--- |
| Phase 2 までの `step()` | 約 500 ns | 約 200 万 |
| `step()`（毎命令 `StepResult` を作る） | 約 256 ns | 約 390 万 |
| `advance()`（作らない） | 約 28 ns | 約 3,580 万 |

`runBatch` を `advance()` に替えたのはステップ 3 で、ステップ 0 の時点の連続実行は `step()` の速さ（Phase 2 の約 2 倍）だった。替えた後の値は P3-7。

### P3-4. 履歴エンジン（`src/core/history/`）

```
src/core/history/
├── history.ts                  # History、HistoryOptions、DEFAULT_HISTORY_CAPACITY（10,000）
└── search.ts                   # 履歴の検索の条件: HistoryQuery / RegisterTarget と検査（Stage 2a。S2a-4）
```

**(a) 記録の中身**

1 命令ぶんの記録は、`StepTrace` の中身をそのまま写したもの。要件の 3 項目との対応は次のとおり。

| 要件の項目 | 記録 |
| :--- | :--- |
| 変更前レジスタ状態 | 実行前の状態 26 フィールド（Phase 4 のステップ 5 から 28。差分ではなく全部。位置を移すときに、途中の記録を順にたどらずに済む） |
| メモリ書き込み差分 | 書き込みのアクセス（アドレス・旧値・新値・書けたかどうか） |
| I/O イベント | I/O のアクセス（向き・ポート・値） |
| （追加）メモリの読み出し | 取り出しと読み出しのアクセス。過去の位置でも、読んだバイトの強調と逆アセンブルの表示を、最新の位置と同じに出すため |
| （追加）種類と T ステート数 | `'executed'` / `'halted'`、消費した T ステート数（Phase 4 で、割り込みの受け付けの 2 種類（INT・NMI）を足した。P4-6） |
| （追加）デバイスの変化 | その命令と、その後の人の入力がデバイスに起こした変化（P3-5） |

* 記録は、記録 1 件ぶんの幅で区切った型付き配列のリングに置く（オブジェクトの配列にしない）。10,000 件で約 1MB。
* 容量の既定は 10,000 件（要件の「5,000〜10,000 ステップ」の上限）。コンストラクタの引数で変えられる（テストで小さい容量を使うため）。UI からは変えない。

**(b) 操作**

```ts
class History {
  constructor(cpu: Z80Cpu, memory: MemoryBus, devices: readonly Device<unknown>[], options?: { capacity?: number });
  readonly capacity: number;
  /** 記録しているか。切ると、持っている履歴を消し、デバイスの届け先を外す。 */
  readonly recording: boolean;
  setRecording(recording: boolean): void;
  /** 持っている記録の数。 */
  readonly length: number;
  /** 今の位置（0〜length）。 */
  readonly position: number;
  readonly isAtLatest: boolean;
  /**
   * 1 命令先へ進む。最新の位置では CPU に実行させて記録を足し、過去の位置では次の記録を当てる。
   * 返り値は T ステート数。未実装なら 0（記録しない）。
   */
  advance(): number;
  /** 位置を 1 つ戻す / 進める（進めるのは記録を当てるだけ）。動けなければ false。 */
  stepBack(): boolean;
  stepForward(): boolean;
  /** 任意の位置へ移る。0〜length の整数でなければ RangeError。 */
  seek(position: number): void;
  /** その位置へ着いた命令の結果（position 番目の記録から組み立てる）。位置 0 と範囲の外では undefined。 */
  resultAt(position: number): StepResult | undefined;
  /** その位置へ着いたステップの記録を、使い回しの StepTrace に写して返す（Stage 2a。S2a-3 (d)）。 */
  traceAt(position: number): StepTrace | undefined;
  /** 条件に当たるステップを、今の位置から前か後ろへ探し、その位置を返す。位置は動かさない（Stage 2a。S2a-4）。 */
  find(query: HistoryQuery, direction: 'backward' | 'forward'): number | undefined;
  /** 記録をすべて捨てる。ボードは変えない（今の状態が新しい出発点になる）。累計は変えない。 */
  clear(): void;
  /** 今の位置までに実行した命令数と T ステート数（reset() からの累計）。 */
  readonly totalSteps: number;
  readonly totalTStates: number;
  /** 記録をすべて捨て、累計を 0 に戻す。記録するかどうかは変えない。ボードの Reset と配置で呼ぶ。 */
  reset(): void;
}
```

* **実行と記録を 1 つの操作にした**（`advance()`）。命令の実行中に届いたデバイスの変化はその命令の記録に、実行の外で届いた変化（人の入力）はいちばん新しい記録の後ろに付ける。この区別には「今、命令の実行中か」が要るので、履歴が CPU の実行を包む形にした（設計では、ボードが実行の後に `capture()` を呼ぶ形だった。P3-11 (c)）。記録を切っているときの `advance()` は、CPU に実行させるだけ。
* **戻す**（位置 `p` → `p - 1`）: デバイスの変化を新しい順に戻す → 書けた書き込みを新しい順に旧値へ戻す → CPU の状態を記録の「実行前の状態」にする。
* **やり直す**（位置 `p` → `p + 1`）: 書けた書き込みを古い順に新値にする → デバイスの変化を古い順にやり直す → CPU の状態を、次の記録の「実行前の状態」（最後の記録なら、最新の位置を離れるときに控えた状態）にする。メモリのバスの `read` も、デバイスの `read` / `write`（I/O）も呼ばない（メモリへは、`MemoryBus.write` で新値を書く）。
* `seek` は、あいだの記録のメモリとデバイスを順に動かし、CPU の状態は行き先で 1 度だけ入れる。開発機の Node.js で、10,000 件を端から端まで動かして約 0.16 ミリ秒で、スライダーのドラッグに追従できる。
* メモリは `MemoryBus.write` で戻す（書けた書き込みの番地は RAM なので、書ける）。結果が `'written'` でなければ、履歴の外でメモリマップが変わったことになるので例外にする。検出するのは、この「書けなくなった」場合だけ。履歴の外でメモリの中身だけを書き換えた場合（`memory.load` を直接呼ぶなど）は、気づかずに、記録の値で上書きする（中身を変える入口の `Board.loadProgram` は、履歴を消す）。
* `resultAt` が返す `StepResult` は、実行したときに `step()` が返すものと同じ中身になる（テストで突き合わせている）。組み立ては CPU と同じ関数（`buildStepResult`）を使う。パネルは、過去の位置でも、最新の位置と同じコードで強調を出せる。
* 未実装のオペコードで止まったときは、何も変わっていないので記録しない。停止中の 1 サイクルは記録する。
* **命令数と T ステート数の累計**は、履歴が数える。実行したら足し、位置を戻したらその記録の分を引き、進めたら足す。記録ごとの T ステート数を使うので、位置を何件動かしても、記録を当てる処理のついでに求まる。記録を切っているあいだも数える。古い記録を捨てても、`clear()` しても減らない。未実装で止まった分は数えない。
* いっぱいのときに 1 命令を足すと、いちばん古い 1 件を捨てる。位置の番号は、残っている中でいちばん古い記録の実行前が 0 になるよう、付け直される。
* **例外が出たとき**: 命令の実行中にバスが例外を投げた場合と、記録を当てている途中で例外が出た場合（上のメモリの食い違い、デバイスの変化の順序の誤り）は、ボードが記録と食い違ったままになるので、履歴を消してから投げ直す。記録を当てている途中の例外では、CPU の状態は移る前の位置のまま（CPU の状態は、当て終えてから入れる）で、累計も移る前の値に戻す。メモリとデバイスは、途中まで当たっていることがある。続けて使うなら、ボードを Reset する。
* 過去の位置から進むとき（連続実行が記録をなぞるとき）は、1 命令ごとに通るので、関数を作って渡す形にしない（P3-3 の「命令ごとに確保しない」と同じ理由）。
* CPU には、履歴のための出入り口を 3 つ足した: 直前の命令の記録を見せる `lastTrace`、状態を型付き配列へ書く `savePackedState`、そこから戻す `loadPackedState`（値を検査しない。フィールドの幅だけは守る）。`savePackedState` と `loadPackedState` は、渡された位置から 1 つぶんの状態が配列に収まらなければ `RangeError` にする（収まらない分を 0 として読み込まない）。
* 1 命令ごとに通る場所（記録を足す処理、`StepTrace` への記録）では、配列と定数をループの外で 1 度だけ取り出す。ほかのモジュールの定数をループの中で読むと、モジュールの束ね方によっては毎回プロパティの参照になり、記録が 3 倍遅くなった（Vitest の上での実測）。

**(c) 実装後の実測**（開発機の Node.js 24。P3-7 と同じループ）

| 操作 | 1 命令あたり | 命令 / 秒 |
| :--- | :--- | :--- |
| `advance()`（記録オン、10,000 件。LED への出力の変化を含む） | 約 55 ns | 約 1,810 万 |
| `advance()`（記録を切る） | 約 29 ns | 約 3,490 万 |
| 過去の位置からの `advance()`（記録をなぞる） | 約 62 ns | 約 1,620 万 |

**(d) 前提**

履歴を持っているあいだ、ボードの状態を変えてよいのは、`advance()` による実行・デバイスへの入力・履歴の操作だけ。それ以外（CPU の `reset` / `setState`、`memory.load` / `clear`、デバイスの `reset`）で状態を変えるときは、履歴を消す。`Board` の `reset()` と `loadProgram()` は自分で消す（P3-6）。

記録しているあいだ、渡したデバイスの `changeListener` は履歴が使う（ほかの届け先を付けると、巻き戻しができなくなる）。

### P3-5. デバイスの巻き戻し（`src/core/devices/`）

`StepResult` の `ioEvents` は「どのポートに何を読み書きしたか」だけで、デバイスの中の状態（受信 FIFO の残りなど）は戻せない（Phase 1 の 6 節で残した課題）。デバイスが、自分の状態を変えるたびに「戻し方とやり直し方」を届ける形にする。

```ts
/** デバイスの状態の変化 1 つ。 */
export interface DeviceChange {
  /** 変化の直前の状態に戻す。変化の直後の状態で呼ぶ。 */
  undo(): void;
  /** 変化の直後の状態にする。変化の直前の状態で呼ぶ。 */
  redo(): void;
}

export type DeviceChangeListener = (change: DeviceChange) => void;

export interface Device<State> extends IODevice {
  // …今までの ports / reset() / getState() に加えて
  /** 変化の届け先。undefined のあいだは、変化を作らない（履歴を記録しないときの負担を無くす）。 */
  changeListener: DeviceChangeListener | undefined;
}
```

| デバイス | 操作 | 戻す | やり直す |
| :--- | :--- | :--- | :--- |
| LED | CPU が値を書く | 前の値にする | 書いた値にする |
| 7 セグ | CPU が桁に書く | その桁を前の値にする | 書いた値にする |
| DIP スイッチ | 人が動かす | 前の値にする | 動かした後の値にする |
| UART | CPU がデータを読む（FIFO が空でないとき） | 読んだバイトを FIFO の先頭へ戻す | 先頭を取り出す |
| UART | CPU が制御を書く（FIFO・Break・割り込みの許可のどれかが変わるとき） | 消した FIFO の中身を同じ並びで入れ直し、Break と割り込みの許可を前の値にする | FIFO を消し（消した書き込みなら）、Break と割り込みの許可を書いた後の値にする |
| UART | 人が文字を送る（`receive`。1 バイト以上） | 入ったバイトを FIFO の末尾から除き、捨てた数の累計を戻す | 入ったバイトを入れ直し、捨てた数の累計を足す |
| UART | 人が Break を送る | 変化を 2 つ届ける: Break フラグ（立っていなかったときだけ）と、`0x03` の送信（上の行と同じ） | 同じ |
| UART | CPU がデータを書く（送信） | **記録しない**（下の「送信とターミナル」） | — |

* 値が変わらない操作（同じ値の書き込み、空の FIFO の読み出し、空の FIFO を消す書き込み、ステータスの読み出し）は、変化を届けない。満杯で 1 バイトも入らなかった送信は、捨てた数の累計が変わるので届ける。
* 戻す・やり直すは、デバイスの中の値を直接書き換える。届け先は呼ばない（戻している最中に、新しい変化が届くことはない）。
* そのために `ByteQueue` に、先頭へ戻す `unshift`（`shift` の逆）と、末尾から除く `pop`（`push` の逆）を足した。
* **順序の前提**: 変化は、届いた順の逆に戻し、届いた順にやり直す。UART の変化は、順序を守らずに当てて FIFO の操作が成り立たなくなったら（戻す先が満杯、除くものが無い）例外にする。黙って続けると、FIFO の中身がずれたままになるため。複数のバイトを動かす変化（受信、FIFO の消去）は、動かす前に、全部を動かせることを確かめる（空きの数、入っている数、捨てた数の累計、消した直後は空であること）。成り立たなければ、1 バイトも動かさずに例外にする。LED・7 セグ・DIP スイッチは値を入れるだけなので、検査しない。
* 受信の変化が持つのは、FIFO に入った分のバイトだけ（入りきらずに捨てた分は、数だけを持つ）。
* 変化を届けるのは、どの操作でも、状態を変えた後（届いた側が見るデバイスは、変化の後のもの）。
* 巻き戻しが元どおりになったことを確かめられるよう、UART に、受信 FIFO の中身の写しを返す `peekReceived()` を足した（`getState()` は数だけを返す。P2-3.1）。
* **命令が起こした変化**は、その命令の記録に付く。**人の入力**は、その時点でいちばん新しい記録の後ろに付く（その命令を戻すときに一緒に戻り、やり直すときに一緒に入る）。履歴が空のときの入力は、記録しない（それより前へは戻れないので、要らない）。
* 過去の位置でデバイスに入力が入った場合、core は、その位置より先の記録を捨てる（先の記録は、その入力が無かった場合のものなので、つながらなくなる）。入力は、その位置の記録の後ろに付く。位置 0 で入った場合は、履歴が空になる。Phase 3 の UI は過去の位置で入力を受け付けないので、これは core を単独で使うときの決まり。
* **送信とターミナル**: UART の送信バッファと、ターミナルの画面は巻き戻さない。過去の位置を見ているあいだも、ターミナルには最新までの出力が出たままになる。Phase 2 で「端末はボードの外にあるもの」と見立てたのと同じ扱い（P2-12 (c)）。先へ進むときは記録をなぞるので、同じ出力が 2 度出ることはない。
* `reset()` は変化を届けない（`Board` が履歴ごと消すため）。

### P3-6. ボードと連続実行（`src/core/board/`）

`Board` が履歴を持ち、命令を進める入口を 1 つにする。

```ts
interface BoardOptions {
  /** 履歴に持つ命令数の上限。既定は 10,000。1 以上の整数でなければ RangeError。 */
  historyCapacity?: number;
}

class Board {
  constructor(options?: BoardOptions);
  /** 位置を動かす操作（stepBack / stepForward / seek）と、記録の切り替えは、ここを直接呼ぶ。 */
  readonly history: History;
  /** 1 命令先へ進み、結果を返す。最新の位置では実行して記録し、過去の位置では次の記録を当てる。 */
  step(): StepResult;
  /** step() と同じだけ進む。StepResult を作らない（history.advance() を呼ぶ）。T ステート数を返す。未実装なら 0。 */
  advance(): number;
  /** 今の状態へ着いた命令の結果。呼ぶたびに作る。 */
  readonly lastStep: StepResult | undefined;
  /** 今の状態へ着いたステップの記録（作らない。Stage 2a で足した。S2a-3 (d)）。 */
  readonly lastTrace: StepTrace | undefined;
  /** Reset・配置の後に実行した命令数と T ステート数。過去の位置では、その時点の値。 */
  readonly totalSteps: number;
  readonly totalTStates: number;
}
```

* 履歴には、CPU・メモリと、4 つのデバイス（UART、LED、DIP スイッチ、7 セグ）を渡す。
* **`lastStep`** は、次の順で決まる。
  1. CPU が直前に命令を実行していれば、その結果。未実装で止まった直後は、そのオペコードを示す結果（Phase 2 と同じ）。記録を切っているあいだも、ここから作れる
  2. そうでなければ（位置を動かした後、記録を当てて進んだ後）、今の位置へ着いた命令の結果を履歴から作る（`history.resultAt`）
  3. どちらでもなければ undefined: `reset()` / `loadProgram()` の直後と、位置を動かして位置 0 に着いたとき。位置 0 でも、1 が当てはまるあいだは 1 の結果になる（記録を切って実行した直後、実行の後で記録を切って履歴が消えた直後、最初の命令が未実装で止まった直後）
* **`step()`** は `advance()` の後に `lastStep` を返す。過去の位置では、実行したときと同じ中身の結果になる。
* **`runBatch`** は `advance()` で進める。`RunSummary.last` は、戻るときに 1 度だけ作る（その呼び出しで 1 命令も進めていなければ undefined。未実装で止まったときだけは、進めていなくても、そのオペコードを示す結果を入れる）。ブレークポイント・上限・停止の判定は Phase 2 のまま（Phase 4 で変えた点は P4-6 (g)。停止の判定は、最新の位置にいるときだけ行う）。判定に使う `cpu.pc` と `cpu.halted` は、過去の位置でもその時点の値なので、記録をなぞっているあいだも同じ判定で止まり、最新の位置に着いたら同じ呼び出しのなかで実行を続ける。
* **命令数と T ステート数の累計**は、`Workbench` からコアへ移した。数えるのは履歴（P3-4 (b)）で、`Board` はその値を見せる。過去の位置での値を、記録ごとの T ステート数から求めるため。
* **`reset()` と `loadProgram()`** は、履歴を消し、累計を 0 にする（`history.reset()`）。記録するかどうかの設定は変えない。過去の位置で `reset()` を呼ぶと、メモリはその位置の内容のままになる（Reset はメモリを変えない、という決まりのとおり）。`loadProgram()` が入力の誤りで失敗したときは、履歴も累計も変わらない。
* 記録を切っているとき、`advance()` は履歴に何も足さない（累計は数える）。
* **前提**（P3-4 (d)）: 命令を進めるのは `step()` / `advance()` / `runBatch` だけにする。`board.cpu.step()` を直接呼ぶと、履歴に残らない実行になる。`cpu.setState` や `memory.load` でボードを直接書き換えたときは、`history.clear()` を呼ぶ。

### P3-7. 実行速度（ステップ 10 からの持ち越し）

**持ち越した件**: CPU が遅い状態（断続的な負荷が省電力のコアへ回されたとき）で、4MHz の設定が約 110 万 T ステート / 秒、最高速が 120〜170 万 T ステート / 秒にとどまる。対応として「記録の間引き」と「Web Worker への移行」を挙げ、判断を Phase 3 へ送った（P2-12 (c)）。

**測ったこと**（開発機の Node.js 24。サブルーチン呼び出し・メモリの読み書き・`OUT` を含むループを 200 万命令。試作での値で、ブレークポイントの照合などは含まない）

| 方式 | 1 命令あたり | 命令 / 秒 |
| :--- | :--- | :--- |
| Phase 2 までの実行（命令ごとに `StepResult` を作る） | 約 500 ns | 約 200 万 |
| Phase 2 までの `StepResult` をそのまま 10,000 件の履歴に積む | 約 540 ns | 約 190 万 |
| 作業領域へ書き、履歴へ写す（P3-3、P3-4。記録オン） | 約 57 ns | 約 1,770 万 |
| 作業領域へ書くだけ（記録を切った状態） | 約 30 ns | 約 3,350 万 |
| 何も記録しない（参考。この方式は採らない） | 約 18 ns | 約 5,500 万 |

**決めたこと**

* **記録の間引きは入れない。記録そのものを軽くする。** 時間の大半は命令の実行ではなく、記録のためのオブジェクト作りに使われている。P3-3 の形にすると、履歴を記録したままで Phase 2 までの約 9 倍になる。記録を何命令かに 1 回へ減らす方法は、巻き戻せない位置ができるので採らない。
* **Web Worker へは移さない。** 上の速度が出れば、遅い状態で 8 ミリ秒しか使えないフレームでも 4MHz（1 フレームあたり約 6.7 万 T ステート、約 8,000 命令）に足りる（下の実測）ので、移す理由が無い。移す場合の負担は大きい: `Workbench` の操作がすべて非同期になり、メモリ 64KB とスナップショットを毎フレーム受け渡すことになり、偽の時計で書いている UI のテストを組み直すことになる。`src/core/` は純粋な TypeScript のままなので、将来必要になれば移せる。
* **確かめ方**: 実装計画のステップ 3 で、ブラウザで 4MHz と最高速を測り直した（CPU が速い状態と遅い状態の両方）。遅い状態でも 4MHz の設定で 400 万 T ステート / 秒が出ることを、この件の完了の条件にした（届かなければ、実測を示して改めて相談し、Worker を再検討する決まりだった）。→ **条件を満たした**（下の「ステップ 3 での実測」。UI を足した後の値は「ステップ 6 での実測」）。
* スケジューラの決まり（1 フレームの実行は 8 ミリ秒まで、など。P2-8.3）は変えない。
* **記録の切り替え**（要件 5.1）: 既定はオンで、どの速度でもオンのままにする（4MHz に必要な速度は、オンのままで足りる）。切ると最高速がさらに 2 倍近くになるので、最高速で長く走らせたいときのために切り替えを置く。切ったときは、持っている履歴を消す（記録していない命令をはさむと、前後がつながらなくなるため）。要件の「自動一時停止オプション」は作らない。

**ステップ 3 での実測**（2026-12-14。`runBatch` を `advance()` に替えた後）

Node.js 24（上と同じループ。記録オンは 10,000 件の履歴つき）:

| 動かし方 | 1 命令あたり | 命令 / 秒 |
| :--- | :--- | :--- |
| `runBatch`（記録オン。UI と同じく 2,000 命令ずつ、ブレークポイントの照合つき） | 約 58 ns | 約 1,720 万 |
| `runBatch`（記録を切る） | 約 31 ns | 約 3,180 万 |
| `Board.step()`（毎命令 `StepResult` を作る。UI の Step が使う） | 約 290 ns | 約 350 万 |
| `runBatch` を「8 ミリ秒動いて 16 ミリ秒休む」形で 12 秒（記録オン）。遅い状態になる | 中央値 約 440 ns、最悪 約 570 ns | 8 ミリ秒あたり 14,000〜18,000 命令 |
| 同じ形で、記録を切る | 中央値 約 290 ns、最悪 約 360 ns | 8 ミリ秒あたり 22,000〜28,000 命令 |

ブラウザ（Chrome、`vite build` したもの。500 ミリ秒ごとに累計の差から求めた値。フレームの処理時間は、`requestAnimationFrame` の呼び出し 1 回にかかった時間で、実行とスナップショットの作成を含み、描画は含まない）:

| CPU の状態 | サンプル | 設定 | 実測 | 画面の更新 | フレームの処理時間 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 速い | LED カウンタ | 4 MHz | 4.00 M T-states/s（3.97〜4.04。80 秒） | 60 fps | 平均 0.7 ms |
| 速い | LED カウンタ | 最高速 | 約 140 M T-states/s（11.5 M inst/s。1 命令あたり約 42 ns） | 60 fps | 8.0 ms（上限どおり） |
| 遅い | LED カウンタ | 4 MHz | 4.00 M T-states/s（3.93〜4.06。40 秒） | 約 60 fps（57〜61） | 平均 1.9 ms、最大 6.4 ms |
| 遅い | 7 セグメントのカウンタ | 4 MHz | 4.00 M T-states/s（3.94〜4.06） | 約 60 fps（56〜62） | 平均 2.1 ms、最大 7.2 ms |
| 遅い | UART エコー（入力待ち） | 4 MHz | 3.99 M T-states/s（3.94〜4.06。538 k inst/s） | 約 60 fps（58〜61） | 平均 3.2 ms、最大 10.4 ms |
| 遅い | LED カウンタ | 最高速 | 15〜24 M T-states/s（1.65 M inst/s。1 命令あたり約 330 ns） | 53〜60 fps | 8.4 ms |
| 遅い | UART エコー | 最高速 | 9〜12 M T-states/s（1.39 M inst/s） | 51〜58 fps | 8.5 ms |

* **遅い状態の作り方**: この日は、ブラウザでは遅い状態が自然には現れなかった（最高速を合わせて約 100 秒測り、135〜145 M T-states/s のまま）。そこで、ページを動かしているプロセスだけを OS の指定で省電力のコアへ寄せて測った（macOS の `taskpolicy -b`。測った後に戻した）。この状態の 1 命令あたりの時間は速い状態の約 8 倍で、Phase 2 で見た遅い状態の比（約 0.5 → 約 4 マイクロ秒）と、Node.js で断続的な負荷にしたときの比（約 58 → 約 440 ns）と同じ。自然に起きる遅い状態そのものではないが、同じ遅さの状態として扱う。
* **持ち越した件は、これで閉じる。** 遅い状態でも、4MHz は設定どおりに出て、画面の更新も約 60 fps を保つ。Phase 2 の同じ状態では約 1.1 M T-states/s・約 33 fps だった。フレームの処理時間は、平均で上限（8 ミリ秒）の 4 分の 1 から 4 割で、余裕がある（いちばん長かったフレームは 6〜10 ミリ秒）。Web Worker への移行と、記録の間引きは行わない。
* 最高速は、速い状態で Phase 2（約 12 M T-states/s）の約 12 倍、遅い状態でも Phase 2 の速い状態と同じくらいになった。どちらも履歴を記録したままの値。
* **残る限界**: 1 命令あたりの T ステート数が少ないプログラムほど、4MHz に要る命令数が増える。遅い状態で 8 ミリ秒に実行できるのは 14,000〜24,000 命令なので、60 fps なら、平均 4 T ステートの命令だけが並ぶプログラム（1 フレームに約 16,700 命令）で上限に近づく。サンプルはどれも 1 命令あたり 7〜12 T ステートで、当てはまらない。Phase 4 の BASIC では、実行ではなく画面の側の重さで届かない場合があった（P4-12 のステップ 8）。
* この日の速い状態でも、4MHz のように負荷が軽い設定では、1 命令あたりの時間が最高速のときの約 3 倍になっていた（フレームの処理時間と、ページの中で回した決まった量の計算の時間から）。負荷が断続的だと遅くなる、という Phase 2 で見た性質は残っているが、設定の速度には影響しない大きさになった。

**ステップ 6 での実測**（2026-12-14。履歴の操作と演出を足した後。Chrome、`vite build` したもの。測り方はステップ 3 と同じ）

| CPU の状態 | サンプル | 設定 | 実測 | 画面の更新 | フレームの処理時間 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 速い | LED カウンタ | 4 MHz | 4.00 M T-states/s（3.97〜4.10） | 60 fps | 平均 0.7 ms、最大 1.2 ms |
| 速い | UART エコー（入力待ち） | 4 MHz | 3.99 M T-states/s（3.96〜4.09） | 60 fps | 平均 1.0 ms、最大 1.9 ms |
| 遅い | LED カウンタ | 4 MHz | 3.99 M T-states/s（3.81〜4.08） | 約 60 fps | 平均 2.0 ms、最大 13.2 ms |
| 遅い | 7 セグメントのカウンタ | 4 MHz | 4.00 M T-states/s（3.93〜4.05） | 約 57 fps | 平均 2.3 ms、最大 7.4 ms |
| 遅い | UART エコー（入力待ち） | 4 MHz | 3.98 M T-states/s（3.85〜4.02） | 約 59 fps | 平均 2.9 ms、最大 10.0 ms |

最高速は、同じ日に、ステップ 3 の時点のコードを別に組み立てたものと並べて、同じ測り方（累計の差を 4〜5 秒。フレームの処理時間は測らない）で比べた。どちらも速い状態で、60 fps。

| サンプル | ステップ 3 の時点 | ステップ 6 の時点 |
| :--- | :--- | :--- |
| LED カウンタ | 141 M T-states/s（11.6 M inst/s） | 134 M T-states/s（11.0 M inst/s） |
| UART エコー | 81 M T-states/s（10.9 M inst/s） | 78 M T-states/s（10.6 M inst/s） |
| 7 セグメントのカウンタ | 118 M T-states/s（10.9 M inst/s） | 115 M T-states/s（10.6 M inst/s） |

* **4MHz の条件は、UI を足した後も満たしている**（速い状態でも遅い状態でも、設定どおり）。遅い状態は、ステップ 3 と同じ方法（`taskpolicy -b`）で作り、測った後に戻した。
* 最高速は、ステップ 3 の時点より 3〜5% 低い。core と実行ループは変えていないので、1 フレームごとの画面の更新（履歴の行、変化の一覧、書き込みの前後の値、スタックの印）が増えたぶん、実行に使える時間が減ったためと見ている（どの部品のぶんかまでは、切り分けていない。変化の一覧・書き込みの行・履歴の行を非表示にしても、値は変わらなかった）。設定の速度には影響しない。
* 遅い状態の最高速は、LED カウンタで 12〜17 M T-states/s、UART エコーで 7〜8 M T-states/s だった。ただし、この値はフレームの処理時間を測る仕掛けを入れたままのもので、その仕掛けだけで最高速が約 1 割下がる（速い状態で 134 → 120 M T-states/s）。ステップ 3 の値（15〜24、9〜12）とは、そのぶんを割り引いて比べる。
* **遅い状態が自然に起きる場面を 1 つ見た。** 作ったばかりで、まだ一度もクリックしていないタブ（窓にフォーカスが無い）では、最高速が 16 M T-states/s（LED カウンタ。ステップ 3 の時点のコード）で、`taskpolicy -b` で作った遅い状態と同じ速さだった。そのタブをクリックした後は、141 M T-states/s になった。その遅い状態でも、4MHz は 4.00 M T-states/s・60 fps で出ていた。原因（OS とブラウザが、前面でない窓の処理を省電力のコアへ回す、と見ている）までは確かめていない。

### P3-8. UI（`src/ui/`）

**(a) `Workbench`**

スナップショットに足したもの:

```ts
interface WorkbenchSnapshot {
  // ...（P2-8.2）
  /** 今の状態へ着いた命令の結果。過去の位置では、その位置へ着いた命令の結果。 */
  readonly lastStep: StepResult | undefined;
  /** 演出を出す合図。1 命令ぶんの動きで lastStep の命令に着くたびに、新しい番号になる。 */
  readonly effect: number | undefined;
  /** 履歴の状態。変わっていなければ、前のスナップショットと同じオブジェクト。 */
  readonly history: HistorySnapshot; // { recording, capacity, length, position }
}
```

| 追加・変更 | 内容 |
| :--- | :--- |
| `stepBack()` | 位置を 1 つ戻す。連続実行中と、戻れる記録が無いとき（位置 0、記録を切っているとき）は何もしない |
| `seekHistory(position)` | 任意の位置へ移る。連続実行中と、今の位置を指したときは何もしない。0〜`length` の整数でなければ `RangeError` |
| `goToLatest()` | 最新の位置へ移る。連続実行中と、すでに最新にいるときは何もしない |
| `setHistoryRecording(on)` | 記録の切り替え。連続実行中は何もしない。切ると履歴を消す。**過去の位置で切ると、最新へ戻してから消す** |
| `step()` | 過去の位置では、記録を 1 つ先へ進める（`Board.step()` がそう動く） |
| `run()` | 過去の位置からは、選んだ速度で記録をなぞり、最新に着いたらそのまま実行を続ける（`runBatch` がそう動く） |
| `reset()` / `loadSource()` | 履歴が消える。**過去の位置では、最新へ戻してから** Reset・配置する。`loadSource` がエラーで終わったときは、位置も履歴も変えない |
| `toggleDipSwitch` / `sendBreak` / `typeText` | 過去の位置では何もせず、スナップショットも出さない。`sendBreak` は送ったかどうかを返し、`typeText` は結果の `refused` で知らせる |
| スナップショットの `lastStep` | 位置を動かしたときは `board.lastStep`（その位置へ着いた命令の結果）を入れる。位置 0 に着いたときは undefined。位置が変わらない操作では、同じオブジェクトのまま。記録を切ると履歴が消えて「0 / 0」になるが、位置を動かしたのではないので、`lastStep` は直前の命令の結果のまま残る |
| スナップショットの `totalSteps` / `totalTStates` | `Board` の値を入れる（過去の位置では、その時点の値） |

* 位置を動かす操作も、今までと同じく 1 回の操作でスナップショットを 1 つ出す。何もしなかった操作は、スナップショットを出さない。
* **「過去」とは、位置が最新でないこと**（`position < length`）。過去の位置から `Run` して記録をなぞっているあいだも、最新に着くまでは過去として扱い、入力を受け付けない。
* **位置を動かした後の「止まった理由」**: 着いた位置で CPU が停止（`HALT`）していれば `'halted'`、そうでなければ undefined にする（Phase 4: `'halted'` にするのは、割り込みでも起きない停止のときだけ。割り込みを待つ停止は undefined。P4-9）。`Pause` やブレークポイントで止まった、という知らせは、動かす前の位置のものなので消す。
* **過去の位置での `Reset`・配置・記録を切る操作が、先に最新へ戻す理由**: 過去は「見ているだけ」で、ボードの今の状態は最新の位置のもの、という扱いにそろえるため。戻さずに Reset すると、Reset で変わらないはずのメモリと DIP スイッチが、過去の位置の内容になる（人が動かした DIP スイッチが、動かす前に戻ってしまう）。`Board.reset()` そのものは、呼ばれた位置の状態のまま初期化する（P3-6）ので、戻すのは `Workbench` の役目にした。
* **`effect`**: `Step`（進めたとき）、`Step Back`、位置の移動、「最新へ」で着いたときに、新しい番号（1 から増える通し番号。Reset をまたいでも重ならない）を入れる。次の場合は undefined にする: 連続実行を始めたとき（止めた後も、次に 1 命令ぶん動くまで undefined のまま）、Reset・配置の後、位置 0 に着いたとき（`lastStep` が無い）、未実装の命令で進めなかった `Step`。停止した CPU での `Step`（何も進まない）と、位置に関係のない操作では変えない。演出（P3-8 (c)）が、動きを出すかどうかと、動きをやり直すための key に使う。

**(b) 操作の部品**

* 実行コントロールに `Step Back` のボタンを足す（`Step` の左）。
* その下に履歴の行を置く: スライダー（左端が位置 0、右端が最新）、位置の文、「最新へ」のボタン、記録の切り替え（チェックボックス「履歴を記録」）。
* 位置の文は「履歴 9,950 / 10,000（最新の 50 命令前）」の形。左の数が今の位置、右の数が持っている記録の数。最新の位置では「（最新）」、記録が無ければ「履歴 0 / 0（まだ記録がありません）」、記録を切っていれば「記録していません（戻れません）」。
* スライダーはブラウザ標準の範囲入力を使う（キーボードの矢印キーで 1 命令ずつ動かせる）。読み上げ用の値（`aria-valuetext`）には、位置の文を入れる。位置の文には幅を決めておく（文の長さでスライダーの幅が変わると、ドラッグ中につまみがずれるため）。
* 過去の位置にいるあいだは、実行コントロールに「過去を表示中」の印を出し（過去の位置から `Run` して記録をなぞっているあいだは「過去の記録を再生中」）、ターミナルの入力欄・`Break` のボタン・DIP スイッチを押せなくして、理由（「過去を表示中です。最新へ戻ると入力できます。」）を添える。理由の文は、押せなくした部品から `aria-describedby` で参照する（読み上げで、部品と一緒に伝わる）。ターミナルの設定と「画面を消去」は、ボードを変えないので、過去の位置でも使える。
* 連続実行中は、`Step Back`・スライダー・「最新へ」を押せない。記録の切り替えは、止まっているあいだだけ変えられる。
* 押せるかどうか、スライダーの範囲、位置の文は `model/history-view.ts`（`buildHistoryControls`）で決め、Node.js 上でテストする。

**(c) 演出**

Phase 2 の強調（変化したレジスタとフラグ、読み書きしたバイト、`SP` の印）は「今どこが変わっているか」を色で示している。Phase 3 では、「何から何へ変わったか」と「どちら向きに動いたか」を足す。

| 対象 | 足すもの | 判定を置く場所 |
| :--- | :--- | :--- |
| 変化したレジスタ | 表の下に「直前の命令での変化」を並べる（例: `A 12 → 13`、`PC 0005 → 0006`）。行には前の値を添える（ツールチップと読み上げ用の文）。変わった瞬間に短く光らせる（フラグと、割り込み・停止の印も同じ） | `register-view.ts` の `buildRegisterChanges`、`RegisterRow.previous` |
| メモリの読み書き | 書いたバイトの前の値と書いた値を、表の下の文に出す（例: `7FFF: 00 → 12`。書けなかった書き込みは `0020: 00 のまま（FF は書けなかった）`）。読み書きしたバイトを短く縁取る | `memory-access.ts` の `buildWriteDetails`、`memory-view.ts` の `isDataAccess` |
| 表裏レジスタの入れ替わり | `EX AF,AF'` では `A` `F` と `A'` `F'` の行、`EXX` では `B`〜`L` と裏の行、および `BC` `DE` `HL` の行に、入れ替えの印（⇄）を出し、互いの表の側から入ってくる動きを見せる | `register-view.ts` の `swapKindOf`、`RegisterRow.swapped` |
| スタックの増減 | 積んだ行に「積んだ」、取り出した行に「取り出した」の印を出して短く光らせ、パネルの見出しに `SP` の向きと量を出す（`SP −2（積んだ）`、`SP +2（取り出した）`） | `stack-view.ts` の `buildStackMotion` / `formatStackMotion` / `formatStackMark`、`StackRow.mark` / `partial` |

判定の決まり:

* **前の値**: `StepResult.stateChanges` の `oldValue` を使う。`BC` `DE` `HL` の行（2 つのレジスタの組）は、変わった側は前の値、変わっていない側は今の値で組み立てる。「直前の命令での変化」の並びは `stateChanges` の順（core の決まった順）で、`PC` と `R` も含める。8bit は 16 進 2 桁、16bit は 4 桁、真偽値と割り込みモードは 10 進で書く。
* **入れ替え**: core のオペコード情報（`getInstructionInfo` のニーモニック）で判定する（UI にオペコードの番号を書かない）。実行できた命令だけが対象で、未実装で進めなかった命令と、停止中の 1 サイクルは入れ替えではない。入れ替えた 2 つの値が同じで変化が無い行にも、印を付けて動かす（入れ替えたことは事実なので）。`EX DE,HL` と `EX (SP),HL` は、表と裏の入れ替えではない。
* **積んだ**: `SP` が減り、新しい `SP` から古い `SP` の手前までのすべてのバイトに書こうとして、1 バイト以上が書けた場合。印は、書けたバイトがある行に付ける。1 バイトも書けなかった場合（スタックが ROM にある）は、積んだことにしない（メモリとスタックの表では「書けなかった書き込み」として見える）。
* **一部のバイトだけが書けなかった PUSH**（ROM と RAM の境目に積んだ場合。`SP` = `0x4001` からの `PUSH` など）: 書けた PUSH と同じに見せない。見出しの文に書けなかった番地を足し（`SP −2（積んだ。3FFF は書けなかった）`）、行の印を「積んだ（一部は書けず）」にする。行の色は「書けなかった書き込み」にする（1 行の 2 バイトで読み書きの種類が違えば、強いほうを出す。強さの順は、命令の取り出し < 読み出し < 書き込み < 書けなかった書き込み）。行の値の半分は、積もうとした値ではなく、もとの中身のまま。
* **取り出した**: `SP` が増え、古い `SP` から新しい `SP` の手前までのすべてのバイトを読んだ場合（命令の取り出しは数えない）。
* **それ以外の `SP` の変化**（`LD SP,nn`、`INC SP` など）: 行に印は付けず、見出しに前後の値を出す（`SP FFFF → 8000`）。`SP` が変わらない命令（`EX (SP),HL` など）では、何も出さない。範囲は 16bit で一周して数える（`SP` = `0x0000` からの `PUSH` も 2 バイト下がったと数える）。
* **短く縁取るバイト**: データの読み出し・書き込み・書けなかった書き込み。命令の取り出しは毎命令起きるので、縁取らない（下線の印は今までどおり付く）。

動き:

* 動き（光る・縁取る・入れ替わる）を出すのは、スナップショットの `effect` に番号があるとき（P3-8 (a)。`Step`、`Step Back`、スライダー、「最新へ」で着いた直後）だけ。連続実行中は毎フレーム出ることになり、読めないので出さない（色の強調、印、文は出る）。
* `Step Back` とスライダーで着いた位置では、「その位置へ着いた命令」の演出を出す（`Step` で着いたときと同じ見た目になる）。
* 動きは CSS のアニメーション（`theme.css` の `effect-flash` / `effect-ring` / `effect-swap-from-right` / `effect-swap-from-left`）で作る。対象の要素には、`effect` の番号を入れた React の key を付ける（`model/effects.ts` の `effectKey`）。番号が変わると要素が作り直され、同じ場所が続けて変わったときも、動きが最初から始まる。対象でない要素の key は変えない（作り直さない）。
* 入れ替えの動きは、行の幅を相手の表の側の端から伸ばして見せる。行そのものを横へ動かすと、表の枠（横スクロールできる）からはみ出して、スクロールバーが一瞬出るため。画面が狭くて表が縦に並ぶときも、向きは変えない（表の行は右の端から、裏の行は左の端から伸びる）。
* メモリの表は見えている行だけを描くので、スクロールで外へ出た行は、戻ってきたときに作り直される。縁取りの動きが終わったら（`animationend`）、その `effect` の番号を「終わった」と覚え、動きのクラスを外す（`model/effects.ts` の `pendingEffect`）。外さないと、終わった動きが、スクロールで戻るたびにもう一度始まる。
* OS の「視差効果を減らす」設定（`prefers-reduced-motion`）では、動きを出さない（印と文は出す）。
* 連続実行中に、文の長さでパネルの高さが揺れないようにする。「直前の命令での変化」は 2 行ぶん、書き込みの前後の値は 1 行ぶんの高さを、いつも取っておく。メモリの表の下の 2 つの文（直前の命令の読み書き、書き込みの前後の値）は、止まっているあいだは、幅に入りきらなければ折り返す。連続実行中は 1 行に固定し、入りきらない分は、止めるまで隠れる（折り返すと、命令ごとに行数が変わって、パネルの高さが揺れる。P3-12）。変化が 2 行を越えるのは `EXX`（最大 14 個）くらいで、止まっているときは全部が見えるように伸ばし、連続実行中は 2 行のままにして枠の中で送って読む。
* 判定は `model/` に置き、Node.js 上でテストする。動きそのものは、実際のブラウザで確かめる。

### P3-9. テスト方針

| テスト対象 | 主な観点 |
| :--- | :--- |
| 作業領域と `advance()` | 既存の `step()` のテストがすべてそのまま通ること。`advance()` で進めても `step()` と同じ状態・メモリ・I/O・T ステート数になること、`lastResult()` が `step()` の結果と一致すること。`lastResult()` が undefined になる場合（実行前、`reset` / `setState` の後、命令の途中の例外）。`StepTrace` の記録と取り出し（種類ごとの順序、型付き配列の中身、`begin` で前の命令が残らないこと）。全命令のアクセスが上限に収まること、上限を越えたら例外になること。`packState` の並びが `CPU_STATE_KEYS` と一致すること、`diffPackedState` が配列の途中の状態を比べられること |
| デバイスの変化 | 操作ごとの「戻す → 元の状態」「やり直す → 操作の後の状態」と、それを繰り返しても変わらないこと。値が変わらない操作・`reset`・送信で変化を届けないこと。届け先が無いときに今までどおり動くこと。満杯・空の FIFO、あふれた入力、1 バイトも入らなかった入力、FIFO を消す制御の書き込み、Break（フラグが立っているとき・FIFO が満杯のとき）。順序を守らない当て方が例外になること。複数バイトの変化が、当てられないときに 1 バイトも動かさないこと（ちょうど当てられる境目を含む）。変化を届ける時点で、状態が変わっていること。UART へのでたらめな操作の列（3 通りの容量で各 600 回）を丸ごと戻してやり直し、どの時点の状態とも一致すること。`ByteQueue` の追加の操作（端をまたぐ場合、空・満杯、容量 1、4 つの操作を混ぜた 20,000 回を普通の配列と突き合わせ） |
| 履歴エンジン | **どの位置へ移っても、その時点のボードと丸ごと一致すること**（CPU の 26 フィールド、メモリ 64KB、全デバイスの状態、UART の受信 FIFO の中身）。4 つのデバイスすべてを読み書きし、途中で人の入力が入る 81 命令のプログラムで、1 つずつ戻す・進める、でたらめな順に 300 回移る、両端を行き来する。容量 1、ちょうど満杯、1 つ越えた場合、あふれて古い記録を捨てた後、リングを何周もした後。`resultAt` が実行時の `StepResult` と一致すること（過去の位置から見た場合、古い記録を捨てた後を含む）。過去の位置からの `advance()` が記録をなぞること（同じ T ステート数、メモリの読み出しもデバイスも呼ばない、最新に着いたら実行を続ける）。ROM への書き込み、未実装、停止中の 1 サイクル。人の入力（いちばん新しい記録と一緒に戻る、空の履歴、過去の位置で入ると先の記録を捨てる）。記録の切り替えと消去。メモリが外から書けなくされた場合・実行中にバスが例外を出した場合に、履歴を消して例外にすること。記録を当てられなかったときに、CPU の状態と累計が移る前のままであること。**実装済みの命令をでたらめに並べたメモリの実行**（人の入力をはさみながら 600 命令以上）で、残っている 300 件のどの位置とも一致すること。CPU の出入り口（`lastTrace`、`savePackedState` / `loadPackedState`、`unpackState`） |
| ボードと連続実行 | 履歴の結線（4 つのデバイスすべてが戻ること、容量の指定）。過去の位置からの `step()` / `advance()` / `runBatch` が、記録をなぞって最新へ着き、同じ呼び出しのなかで続きを実行すること。そのときのブレークポイント・上限・停止の判定、命令数と T ステート数、`last`。なぞっているあいだに UART の出力が増えないこと。`lastStep` の決まり方（実行の直後、位置を動かした後、位置 0、未実装、記録を切っているとき）。累計（位置を動かしたときの値、容量からあふれた後、記録を切っているとき、未実装、過去の位置での入力の後）。`reset` と `loadProgram` で履歴と累計が消えること、失敗した `loadProgram` では消えないこと。**全 8 サンプルを 3,000 命令ずつ動かし**（途中で DIP スイッチ・文字・Break を入れる）、でたらめな位置へ移る・1 命令ずつ戻して進める・最初から連続実行でなぞる・途中へ戻して入力する・小さい容量で動かす・記録を切る、のどれでも、実行したときのボード（メモリ 64KB を含む）と一致すること |
| UI のロジック（`model/`） | **Workbench の履歴の操作**: `stepBack` / `seekHistory` / `goToLatest` で着いた状態（CPU・デバイス・累計・`lastStep`）が、`Step` で着いたときと同じであること。1 回の操作でスナップショットが 1 つであること、何もしない場合（連続実行中、位置 0、今の位置、記録が無い）に出さないこと、範囲の外の位置が例外になること。位置を動かした後の止まった理由。過去の位置からの `Step` と `Run`（記録をなぞる、最新に着いたら実行を続ける、途中のブレークポイント、UART の出力がターミナルに 2 度出ない）。`history` の写し（変わらなければ同じオブジェクト、容量いっぱいで走り続けているあいだ）。`effect`（新しい番号になる操作、undefined になる場合、変わらない操作）。過去の位置での入力（3 つの入力がどれも何もしないこと、先の記録が残ること、最新へ戻れば入力できること、なぞっている連続実行中）。記録の切り替え（履歴が消える、累計は数える、入れ直し、連続実行中、過去の位置で切った場合）。過去の位置での `Reset`・配置（メモリと DIP スイッチが最新のものであること、失敗した配置で位置が変わらないこと）。**履歴の表示**（`history-view.ts`）: 押せるかどうかの組み合わせ、スライダーの範囲、位置の文、過去の印の文。**演出の判定**: 前の値（変わっていない行に付かないこと、前の値が 0 の場合、`BC` `DE` `HL` の行で片方だけが変わった場合）、入れ替えの種類と対象の行（値が同じで変化が無い場合、`EX DE,HL`、未実装、停止中の 1 サイクル）、「直前の命令での変化」の順と書き方、書き込みの前後の値（2 バイトの順、ROM・未割り当て、同じ値）、スタックの動き（本物の `PUSH` / `POP` / `CALL` / `RET` / `LD SP,nn` / `INC SP` / `DEC SP`、番地の端をまたぐ場合、ROM のスタック、ROM と RAM の境目、範囲の外・範囲の一部だけの読み書き、命令の取り出し、`SP` が変わらない場合）、行の印（片方のバイトだけ、行の並びとずれた 2 バイト、端をまたぐ行）、縁取る対象、`effectKey` / `effectClass` |
| UI のコンポーネント | 煙テスト: 起動直後の部品の状態、`Step Back` で表示（レジスタ・LED・累計・強調）が戻る、スライダーの範囲と値・動かすと移る、「最新へ」、過去の位置での印と押せない部品（DIP スイッチ、ターミナルの入力、`Break`）と理由の文、連続実行中に動かせないこと、過去の位置からの `Run` の印、記録の切り替え、Reset。演出: 前の値のツールチップと読み上げ用の文、「直前の命令での変化」、入れ替えの印と動きの向き、書き込みの前後の値、積んだ・取り出したの印と `SP` の文、動きのクラスが付く要素（変化したものだけ）と付くとき（`Step`・`Step Back` の直後。連続実行中、止めた直後、位置 0、`Reset` の後は付かない）、続けて変化した要素だけが作り直されること、連続実行中の一覧の高さ。スライダーのドラッグ、動きの見た目、4MHz の実測、全サンプルを通した確認は、実際のブラウザで行う（P3-7、P3-10 の「ステップ 6 での確認」） |

テストの確かさは、今までと同じく、わざと壊した実装（変異）がテストで見つかるかどうかで確かめる。

### P3-10. 実装計画

今までと同じく、各ステップが Codex レビューの 1 単位・1 コミットで、ステップごとに `npm run typecheck`・`npm run test`・`npm run lint`・`npm run build` を通して報告する。0〜3 はヘッドレスで完結し、4 以降が UI。

| # | ステップ | 内容 | 状態 |
| :--- | :--- | :--- | :--- |
| 0 | 記録を軽くする | `StepTrace`、`Z80Cpu.advance()` / `lastResult()`、`step()` の載せ替え。アクセスの上限のテスト | 完了 |
| 1 | デバイスの変化 | `DeviceChange` と届け先、4 つのデバイスと `ByteQueue` の変更 | 完了 |
| 2 | 履歴エンジン | `History`（リング、記録、戻す・進める・移る、`resultAt`）。手で結線した CPU・メモリ・デバイスでのテスト | 完了 |
| 3 | ボードと連続実行 | `Board.history`、`advance()`、累計の移動、`runBatch` の変更、全サンプルでの一致の確認。**ブラウザで 4MHz と最高速を測り直す**（P3-7。遅い状態でも 4MHz が出ることを確かめた） | 完了 |
| 4 | 操作の UI | `Workbench` の操作とスナップショット、`Step Back`、スライダー、「最新へ」、記録の切り替え、過去の位置での表示。実際のブラウザで、ドラッグ・矢印キー・過去の位置からの `Run` を確かめた | 完了 |
| 5 | 演出 | レジスタの旧値と入れ替え、メモリの旧値と新値、スタックの増減。実際のブラウザで、光る・縁取る・入れ替わる動きと、連続実行中に動きが出ないことを確かめた | 完了 |
| 6 | 仕上げ | 全サンプルを実際のブラウザで通して確認、この文書を実装に合わせて更新（下の「ステップ 6 での確認」） | 完了 |

Codex レビューは、ヘッドレス層が終わるステップ 3 の後と、ステップ 6 の後を想定していた。ステップ 3 の後には行わず、ステップ 6 の後に、ステップ 0〜6 をまとめて受けた（P3-12）。

Phase 3 の完了条件: 上記のテストがすべて通り、`npm run typecheck` と `npm run build` がエラーゼロで、ブラウザ上で `Step Back` とスライダーが全サンプルで動き、P3-7 の速度の条件を満たし、この文書がコードと一致していること。

**ステップ 6 での確認**（2026-12-14。Chrome、`vite build` したもの）

完了条件は、すべて満たした。

* **全 8 サンプルを通した。** サンプルごとに、次のことをページの中のスクリプトで行い、表示（フラグ、レジスタと変化の一覧、LED、7 セグ、DIP スイッチ、スタックの `SP` の行と印、メモリの読み書きの文、累計）を、進めたときに取った写しと突き合わせた。食い違いは 0 件。
  * 1 命令ずつ進める（最大 150〜200 命令。停止するサンプルは停止まで: 足し算・引き算とフラグ 19、表と裏のレジスタ 15、スタックとサブルーチン 53、UART へ文字列を出力 113）→ 同じ数だけ `Step Back` で戻す → スライダーで、でたらめな 40 か所へ移る → 「最新へ」
  * 最高速で走らせて止める（止まらないサンプルは、履歴が 10,000 件でいっぱいになる）→ 真ん中・位置 0・真ん中・最新へ移って、同じ表示に戻ること → 最新の 300 命令前（履歴が短いサンプルは位置 0）から 1,000 inst/s で `Run`（履歴が長いサンプルでは「過去の記録を再生中」が出て、最新に着いたら消える）→ `Reset` で履歴が空になる
  * 途中の入力: DIP スイッチ → LED では DIP スイッチを 4 回、UART エコーでは `Break` を 2 回、進めている途中に入れた（DIP スイッチの状態も、位置を戻すと一緒に戻る）
* 過去の位置では、どのサンプルでも「過去を表示中」が出て、DIP スイッチとターミナルの入力欄が押せず、最新へ戻ると押せる。
* **ターミナル**: UART へ文字列を出力では、位置 0 まで戻しても画面の文字は残り、過去の位置から `Run` でなぞっても、文字が 2 度出ない。UART エコーでは、実際のキー入力で、打った文字が返ること、過去の位置では打っても送られないこと、最新へ戻ると打てることを確かめた。
* **演出**: 位置を動かした直後に動きが出ること、連続実行中は出ないこと。スタックとサブルーチンでは、`PUSH` / `CALL` の行の「積んだ」と、書いた 2 バイトの縁取りと、書き込みの前後の値。表と裏のレジスタでは、`EXX` の入れ替えの動きと、14 個の変化の一覧（3 行に伸びる）。画面が狭いとき（幅 556px、表が縦に並ぶ配置）にも、入れ替えの動きで横スクロールバーが出ないこと。
* 速度は P3-7 の「ステップ 6 での実測」。
* この文書とコードの突き合わせを、Phase 3 の節と、Phase 1・2 の節のうち Phase 3 で変わったところについて行い、食い違いを直した（やり直しでのメモリの書き込み、`EXX` の入れ替えの判定に使うもの、CPU の公開 API、`typeText` の結果と `sendBreak` の戻り値、`Board.reset()` が初期化するもの、ファイルの一覧、設計の時点の言い回し）。
* 確かめていないこと: OS の「視差効果を減らす」設定を実際に切り替えた表示（動きを止める CSS の規則が入っていることは確かめた）。Chrome 以外のブラウザ。

### P3-11. 決定事項

設計の提示後に、8 つの確認事項はすべて設計側の案のとおりに決まった（2026-12-14）。本文の各節には反映済みで、ここは経緯の記録として残す。

**(a) 確認事項への回答**

| # | 論点 | 決定 | 採らなかった選択肢 |
| :--- | :--- | :--- | :--- |
| 1 | 過去の位置での入力（ターミナル、Break、DIP スイッチ） | 受け付けない。過去は見るだけで、入力は最新へ戻ってから（P3-2） | 受け付けて、その位置より先の記録を捨てる。core はこの動きに対応する形にしておく（P3-5）ので、後から UI だけで切り替えられる |
| 2 | ターミナルの画面 | 巻き戻さない。過去の位置でも最新までの出力を表示する（P3-5） | 位置に合わせて画面も戻す |
| 3 | 過去の位置での `Run` | 選んだ速度で記録をなぞって進み、最新に着いたら実行を続ける。あいだのブレークポイントでも止まる（P3-2） | 最新の位置へ飛んでから実行する |
| 4 | 記録の切り替え | 既定はオン、どの速度でもオンのまま。切ると履歴を消す。自動一時停止オプションは作らない（P3-7） | 最高速のときだけ自動で切る |
| 5 | 履歴の容量 | 10,000 命令で固定。UI からは変えない（P3-4） | UI で選べるようにする |
| 6 | Web Worker | 移さない。記録を軽くして測り直し、遅い状態でも 4MHz が出ることを条件にする。届かなければ実測を示して相談する（P3-7） | Phase 3 で移す |
| 7 | スタックの底 | 追わない（Phase 2 のまま）。積んだ・取り出したの印と `SP` の向きで増減を見せる（P3-8 (c)） | `LD SP,nn` を見張って底を決め、深さを表示する |
| 8 | 要件に無い追加 | 変化したレジスタとメモリに、前の値を添える（P3-8 (c)） | 足さない |

**(b) 設計側で決め、承認されたこと**

| 項目 | 内容 |
| :--- | :--- |
| `StepResult` | 型と中身は変えない。毎命令は作らず、求められたときに作る（P3-3） |
| 命令数と T ステート数の累計 | `Workbench` から `Board` へ移す（P3-6） |
| デバイスの巻き戻し | デバイスが「戻し方とやり直し方」を届ける形にし、`Device` に届け先を足す（P3-5） |
| `Reset` と履歴 | `Reset`・アセンブル・サンプルの読み込みは履歴を消す（P3-2） |
| 演出の動き | 1 命令ぶんの動きのときだけ出し、連続実行中は出さない（P3-8 (c)） |

**(c) 実装の中で、合意した内容から変えたこと**

| 項目 | 内容 |
| :--- | :--- |
| 実行と記録の入口（ステップ 2） | 設計では、ボードが命令の実行の後に `History.capture()` を呼ぶ形だった。これだと、実行中に届いたデバイスの変化と、実行の外で届いた変化（人の入力）を履歴が区別できない。履歴が CPU の実行を包む `History.advance()` にまとめ、過去の位置では記録を当てる動きも同じ入口に入れた（設計では `Board` の役目としていた）。`Board.advance()` は、これを呼ぶだけになる（P3-4、P3-6） |
| 例外が出たときの履歴（ステップ 2） | 設計では、メモリが食い違っていたら例外にする、とだけ決めていた。実行中にバスが例外を出した場合と、記録を当てている途中の例外では、ボードが記録と食い違ったままになるので、履歴を消してから投げ直す（P3-4） |
| 累計を数える場所（ステップ 3） | 設計では「`Workbench` から `Board` へ移す」としていた。位置を動かしたときの値は、記録ごとの T ステート数から求めるので、記録を当てる処理を持つ `History` が数える形にした。`Board` は `totalSteps` / `totalTStates` として見せるだけ（P3-4 (b)、P3-6） |
| `lastStep` と未実装のオペコード（ステップ 3） | 設計では、未実装で止まった直後の `lastStep` を undefined としていた。Phase 2 の画面は、未実装で止まった命令の位置とオペコードを `lastStep` から出しているので、そのオペコードを示す結果を返す形にした（Phase 2 と同じ。P3-6） |
| `runBatch` の `last`（ステップ 3） | 設計では「終わるときに 1 度だけ作る」とだけ決めていた。過去の位置で 1 命令も進めずに戻る呼び出し（上限 0、ブレークポイントの上）では、ボードの `lastStep` は「その位置へ着いた命令」になるが、`last` はその呼び出しで進めた命令の結果なので undefined を返す（Phase 2 と同じ。P3-6） |
| 過去の位置での `Reset`・配置・記録を切る操作（ステップ 4） | 設計では「履歴を消す」とだけ決めていた。過去の位置のまま行うと、残るメモリと DIP スイッチが過去の位置の内容になるので、`Workbench` が先に最新へ戻してから行う（P3-8 (a)） |
| 位置を動かした後の止まった理由（ステップ 4） | 設計では決めていなかった。着いた位置で CPU が停止していれば `'halted'`、そうでなければ消す（P3-8 (a)） |
| `effect` が undefined になる場合（ステップ 4） | 設計では「連続実行中と `Reset` の後」としていた。演出する命令が無い場合（位置 0 に着いたとき、未実装の命令で進めなかった `Step`）と、連続実行を止めた後も undefined にする。「最新へ」も、スライダーと同じく演出を出す動きに数える（P3-8 (a)） |
| 過去の位置での入力の知らせ方（ステップ 4） | 設計では「`typeText` は、送らなかったことを結果で返す」としていた。結果に `refused` を足し、`sendBreak` も送ったかどうかを返す形にした。なぞっている連続実行中も、最新に着くまでは受け付けない（P3-8 (a)） |
| レジスタの前の値の出し方（ステップ 5） | 設計では「前の値を添える」とだけ決めていた。行の中に列を足すと 16bit の表が枠に収まらないので、表の下に「直前の命令での変化」としてまとめて並べ、行にはツールチップと読み上げ用の文で添える（P3-8 (c)） |
| 入れ替えの印を付ける行（ステップ 5） | 設計では「`AF` と `AF'` の行のあいだ」「`BC` `DE` `HL` と裏の行のあいだ」に印を出すとしていた。表が左右に分かれているので、あいだではなく、入れ替わった行のそれぞれに印を付ける。値が同じで変化が無い行にも付ける（P3-8 (c)） |
| 「積んだ」「取り出した」の判定（ステップ 5） | 設計では「範囲に書いた・読んだ場合」としていた。範囲のすべてのバイトを書こうとした・読んだ場合に限る（`SP` に別の値を入れる命令が、たまたま範囲の中を読んだときに「取り出した」と出さないため）。1 バイトも書けなかった場合は「積んだ」にしない（P3-8 (c)） |
| 積んでも取り出してもいない `SP` の変化の文（ステップ 5） | 設計では「`SP` の動いた向きと量」を出すとしていた。積んだ・取り出した場合は量（`SP −2`）を出し、それ以外は前後の値（`SP FFFF → 8000`）を出す。値を入れ直す命令では量に意味が無く、16bit で一周する差はどちら向きにも読めるため（P3-8 (c)） |
| 短く縁取るメモリのバイト（ステップ 5） | 設計では「読み書きしたバイト」としていた。データの読み書きだけを対象にし、命令の取り出しは縁取らない（毎命令、命令のバイトが光ることになるため）（P3-8 (c)） |
| 過去の印の文（ステップ 4） | 設計では「過去を表示中」だけだった。過去の位置から `Run` して記録をなぞっているあいだは「過去の記録を再生中」と出す（実行はしていないことを伝えるため。P3-8 (b)） |
| 未実装のオペコードの控え（ステップ 0） | 設計では決めていなかった。未実装で止まったときのオペコードは、バスから取り出していないので `StepTrace` のアクセスには入らない。`Z80Cpu` が別に控え、`StepResult` の `bytes` に入れる（Phase 2 までと同じ結果になる） |

### P3-12. Codex レビューへの対応

Phase 3 の実装が終わった時点（コミット `326598f`）で、Codex のレビューを 3 つの単位で受けた: CPU の記録とデバイスの巻き戻し（ステップ 0〜1）、履歴・ボード・連続実行（ステップ 2〜3）、UI（ステップ 4〜6）。Critical は 0 件。指摘は 18 件（Major 6、Minor 12）と、設計についての注記が 2 件。どれも再現を確かめたうえで（コードの読み合わせ、Codex が出したテストの実行、Codex が「ブラウザでは未確認」とした 2 件は Chrome での実測）、次のように扱った。CPU の命令の実行には指摘が無かった（Codex の確認では、256 オペコード × 8 通りの初期状態の 2,048 条件で、Phase 2 の時点と同じ結果）。

**(a) 直したもの**

| 指摘 | 対応 | 節 |
| :--- | :--- | :--- |
| UART の複数バイトの変化（受信、FIFO の消去）が、順序どおりでない当て方をされると、FIFO を途中まで変えてから例外にする | 動かす前に、全部を動かせることを確かめる。成り立たなければ、1 バイトも動かさない | P3-5 |
| 1 バイトも入らなかった受信を 2 度戻すと、捨てた数の累計が負になる | 戻す前に、累計が足りることを確かめる | P3-5 |
| 受信の変化が、入りきらなかった分も含む入力の全体を持ち続ける | 持つのは、FIFO に入った分だけ | P3-5 |
| `sendBreak()` が、Break フラグを立てる前に変化を届ける（ほかの操作は、変えてから届ける） | フラグを立ててから届ける | P3-5 |
| `loadPackedState` が、短い配列を渡されると、例外にせずに状態を 0 にする | `savePackedState` と `loadPackedState` は、収まらない場所を `RangeError` にする | P3-4 |
| 記録を当てられなかったとき、累計（命令数・T ステート数）だけが動いたまま残り、CPU の状態と食い違う | 累計を、移る前の値に戻す。失敗した後のボードの状態（CPU と累計は移る前、メモリとデバイスは途中まで）を書いた | P3-4 |
| `runBatch` が上限を 2 回読む。`Board` が `historyCapacity` を 2 回読む | 1 度だけ読み、検査した値を使う。`runBatch` のほうは、Phase 1・2 のレビューでは前提として記録するだけにしていた（P2-13 (b)）が、同じ指摘が続いたので直した | P2-4.2 |
| 過去の位置から進むとき、1 命令ごとに関数を 1 つ作る | 作らない形にした | P3-4 |
| テストの 2 か所の `while` が、1 命令も進まない回があると終わらない | 回数に上限を付け、進まない回があれば失敗させる | — |
| ROM と RAM の境目への PUSH（片方のバイトだけ書けなかった）が、スタックの表で、書けた PUSH と同じに見える | 見出しの文に書けなかった番地を足し、行の印を「積んだ（一部は書けず）」に、行の色を「書けなかった書き込み」にする | P3-8 (c) |
| `StackMotion.bytes` の説明が、実際（`SP` が動いた量）と違う | 説明を直した | — |
| 連続実行中に、メモリの表の下の文が折り返して、パネルの高さが揺れる（実測: 幅 700px で 533↔557px、406px で 595↔667px。1000px では揺れない） | 連続実行中は、2 つの文を 1 行に固定する。直した後は、3 つの幅のどれでも高さが変わらない | P3-8 (c) |
| 縁取りの動きが終わった後、メモリの表をスクロールして戻すと、もう一度動く | 動きが終わったら、クラスを外す | P3-8 (c) |
| 過去の位置で押せなくした部品と、その理由の文が、結び付いていない | 部品から `aria-describedby` で参照する | P3-8 (b) |

**(b) 動作は変えず、設計の文を直したもの**

| 指摘 | 扱い | 節 |
| :--- | :--- | :--- |
| 連続実行中の人の入力（DIP スイッチ、文字、Break）が、そのたびにスナップショットを作る。「連続実行中は 1 フレームに 1 回だけ」と合わない | 人の入力は、連続実行中でも、その場で反映する。フレームにまとめるのは CPU の実行だけ、と書き直した。入力は人の速さでしか起きず（貼り付けは 1 回の操作）、次のフレームまで待つと、スイッチやエコーの反応が遅れるため | P2-8.2 |
| 「位置 0 では `lastStep` が undefined」に、当てはまらない場合がある（記録を切って実行した直後、実行の後で記録を切った直後、最初の命令が未実装で止まった直後）。2 つの単位から、同じ箇所への指摘が 1 件ずつ | undefined になるのは「位置を動かして位置 0 に着いたとき」と書き直した | P3-6、P3-8 (a) |
| （注記）履歴が検出する「メモリが外から変えられた」は、書けなくなった場合だけ。中身だけを書き換えられた場合は、気づかずに上書きする | そのとおりに書き直した | P3-4、P3-9 |

**(c) 注記のうち、何も変えなかったもの**

UART の送信側（送信バッファと、あふれて捨てた数）を巻き戻さないことへの注記は、決めたとおりの動き（P3-11 (a)）で、Codex も指摘にはしていない。

**テスト**: Codex が出したテスト 52 件（4 ファイル）は、すべて入れた（`tests/core/cpu/phase3-trace-boundaries.test.ts`、`tests/core/devices/phase3-change-boundaries.test.ts`、`tests/core/board/time-travel-boundaries.test.ts`、`tests/ui/model/workbench-phase3-boundaries.test.ts`）。直す前のコードでは、このうち 12 件が指摘のとおりに失敗した。連続実行中の入力についての 1 件は、(b) で決めた動き（その場で反映する）を確かめる形に書き換えた。ほかに、直した項目ごとに、境目の値のテストを既存のテストファイルへ足した（全体で 3,713 件から 3,815 件になった）。直した箇所を 1 か所ずつわざと壊す確認は 83 通りで、テストがすべて気づく。テストで確かめられないものが 1 つある: 受信の変化が「入った分だけを持つ」ことは、外から見える動きが変わらない。

---

## Phase 4: 命令セット完全化・品質検証・Z80 BASIC ROM 搭載

**状況: 実装完了・Codex レビュー済み。** 設計と、提示した 7 つの確認事項（P4-11 の決定事項）は、2026-12-14 に案のとおり合意した。ステップの一覧は P4-11 の表、実装の中で設計から変えた点は P4-12、Codex レビューの指摘への対応は P4-13 に記録する。

### P4-1. 範囲

要件（`requirements.md` 6 章の Phase 4）のとおり、次の 4 つを作る。

| # | 作るもの | 完了の条件 |
| :--- | :--- | :--- |
| 1 | 残りの命令: プレフィックスなしの残り 7 つ（`RLCA` `RRCA` `RLA` `RRA` `DAA` `DI` `EI`）と、`CB` / `ED` / `DD` / `FD` / `DDCB` / `FDCB` の命令 | 公開されている Z80 の命令がすべて実行でき、逆アセンブルできる |
| 2 | 割り込み: `IM 0/1/2`、`EI` / `DI`、`RETI` / `RETN`、INT と NMI の受け付け、`HALT` からの復帰 | UART の受信割り込みで、`HALT` で待つプログラムが動く |
| 3 | `ZEXDOC` のヘッドレス実行 | 全件が通る |
| 4 | Z80 BASIC ROM のプリセット | ターミナルで `PRINT` / `FOR` / `INPUT` / `LIST` / `RUN` と `Ctrl+C` での中断が動き、止めてタイムトラベルで中を見られる |

Phase 4 でも作らないもの: 非公開の動きの厳密な再現（`ZEXALL`、非公開のフラグ 2 ビットの完全な一致、Q・MEMPTR）、サイクル単位のバスの動き、16 進キーパッド（ポート `0x20`）、メモリマップド I/O の画面、Web Worker への移行（P3-7）、履歴の容量の変更（10,000 件のまま）。

### P4-2. 命令の範囲

**(a) 足す命令**

| 表 | 命令 | 数 |
| :--- | :--- | :--- |
| プレフィックスなし | `RLCA` `RRCA` `RLA` `RRA` `DAA` `DI` `EI` | 7（これで 252。残る 4 つはプレフィックス） |
| `CB` | `RLC` `RRC` `RL` `RR` `SLA` `SRA` `SRL`（`r` と `(HL)`）、`BIT b,r` / `RES b,r` / `SET b,r`（`r` と `(HL)`） | 248 |
| `ED` | `ADC HL,ss` / `SBC HL,ss`、`LD (nn),dd` / `LD dd,(nn)`、`NEG`、`RLD` / `RRD`、`LD A,I` / `LD A,R` / `LD I,A` / `LD R,A`、`IN r,(C)` / `OUT (C),r`、`IM 0/1/2`、`RETI` / `RETN`、ブロック転送（`LDI` `LDIR` `LDD` `LDDR`）、ブロック比較（`CPI` `CPIR` `CPD` `CPDR`）、ブロック入出力（`INI` `INIR` `IND` `INDR` `OUTI` `OTIR` `OUTD` `OTDR`） | 公開されているもの全部 |
| `DD` / `FD` | `HL` を `IX` / `IY` に、`(HL)` を `(IX+d)` / `(IY+d)` に読み替える命令（`LD`、算術・論理、`INC` / `DEC`、`ADD IX,pp`、`PUSH` / `POP`、`EX (SP),IX`、`JP (IX)`、`LD SP,IX`） | 公開されているもの全部 |
| `DDCB` / `FDCB` | `(IX+d)` / `(IY+d)` へのローテート・シフト、`BIT` / `RES` / `SET` | 公開されているもの全部 |

**(b) 非公開の命令**

`ZEXDOC` は「公開されているフラグだけを見る」検査だが、検査する命令には、マニュアルに無いものが含まれている。「全件が通る」ためには、これらを実装する必要がある。

**決定: 公開されている命令のすべてと、`ZEXDOC` が検査する非公開の命令だけを実装する。**

ステップ 0 で、実物のソース（`zexdoc.z80`）の 67 件の検査の記述から、検査される非公開の命令を確かめた:

| 検査 | 命令のバイト列 | 非公開の命令 |
| :--- | :--- | :--- |
| `aluop a,<ixh,ixl,iyh,iyl>` | `DD` / `FD` + `84`〜`BD` のうち、下位 3bit が 4・5 のもの | `ADD A,IXH` など 32 個 |
| `<inc,dec> ixh` / `ixl` / `iyh` / `iyl` | `DD` / `FD` + `24` `25` `2C` `2D` | `INC IXH` など 8 個 |
| `ld <ixh,ixl,iyh,iyl>,nn` | `DD` / `FD` + `26` `2E` | `LD IXH,n` など 4 個 |
| `ld <bcdexya>,<bcdexya>` | `DD` / `FD` + `40`〜`7F` の全部（`76` を除く） | `LD B,IXH` などに加えて、**`H`・`L`・`(HL)` を使わない `LD r,r'`（`DD 41` = `LD B,C` など。実機ではプレフィックスが無視される）** |
| `shf/rot <b,c,d,e,h,l,(hl),a>` | `CB 00`〜`3F` | `SLL r` / `SLL (HL)`（`CB 30`〜`37`） |
| `shf/rot (<ix,iy>+1)` | `DD` / `FD` + `CB d` + `06` `0E` … `3E` | `SLL (IX+d)`（`36`） |

| 非公開の命令 | 扱い |
| :--- | :--- |
| `IXH` `IXL` `IYH` `IYL` を使う命令（`LD IXH,n`、`ADD A,IXL`、`INC IYH` など） | 実装する（`ZEXDOC` が検査する） |
| `SLL r` / `SLL (HL)` / `SLL (IX+d)` | 実装する（同上） |
| `DDCB` / `FDCB` の、結果をレジスタにも入れる形（`RLC (IX+d),B` など） | 実装しない（未実装で止まる） |
| `ED` の空いている場所（実機では何もしない 2 バイト命令）、`ED` の重複（`NEG` や `RETN` の写し）、`IN (C)`（`ED 70`）、`OUT (C),0`（`ED 71`） | 実装しない |
| `DD` / `FD` の後に、`H`・`L`・`(HL)` を使わない `LD r,r'`（`40`〜`7F` の中の 25 個。`B`・`C`・`D`・`E`・`A` どうしの 5 × 5。実機では、プレフィックスが無視されて、もとの命令として動く） | **実装する**（`ZEXDOC` が検査する。設計の時点では「実装しない」としていたが、決定した範囲に入ることがステップ 0 で分かった。T ステートは、もとの命令 + 4。ステップ 4 で数え直して、「24 個」としていた数を直した: 24 は、同じ範囲で `IXH` / `IXL` を使う `LD` の数） |
| `DD` / `FD` の後に、上のほかの「`HL` を使わない命令」が来る並び（`DD 00` など） | 実装しない |

`DD` / `FD` の表に入る命令は、表 1 つにつき 110 個（ステップ 4 で登録した数）: 公開されている命令が 39 個、非公開が 71 個（`IXH` / `IXL` を使う `LD` 24・`LD IXH,n` / `LD IXL,n` 2・算術と論理 16・`INC` / `DEC` 4、プレフィックスが働かない `LD r,r'` 25）。`DD CB` / `FD CB` の表は 32 個ずつ（公開 31 個と `SLL (IX+d)`）。

実装しない並びに出会ったら、今までと同じく、何も変えずに「未実装」で止まる（P4-3 (d)）。実機の動きに合わせて黙って進めるより、学習用の道具としては、止めて知らせるほうがよいと考える。アセンブラ（`@asm80/core`）が出すのは公開されている命令なので、ソースから作ったプログラムは、これで困らない（アセンブラは `IXH` / `IXL` / `IYH` / `IYL` の表記も受け付ける。ただし、半分のレジスタどうしの `LD IXH,IXL` などの 4 通りは、エラーにする。CPU と逆アセンブラは扱える）。

### P4-3. 命令の表とデコード（`src/core/cpu/`）

**(a) 表は 7 つ**

```ts
// src/core/cpu/instructions/index.ts
interface InstructionSet {
  readonly main: OpcodeTable;                       // xx           プレフィックスなし（今の表）
  readonly cb: OpcodeTable;                         // CB xx
  readonly ed: OpcodeTable;                         // ED xx
  readonly dd: OpcodeTable;                         // DD xx        （IX）
  readonly fd: OpcodeTable;                         // FD xx        （IY）
  readonly ddcb: OpcodeTable<IndexedBitHandler>;    // DD CB d xx   （IX）
  readonly fdcb: OpcodeTable<IndexedBitHandler>;    // FD CB d xx   （IY）
}

const INSTRUCTION_SET: InstructionSet;              // CPU と逆アセンブラが共有する、既定の 1 組
const MAIN_OPCODE_TABLE = INSTRUCTION_SET.main;
```

* `main` には、プレフィックスの 4 つ（`0xCB` / `0xDD` / `0xED` / `0xFD`）を登録しない。`dd` / `fd` には `0xCB` を登録しない（`DD CB` / `FD CB` は `ddcb` / `fdcb` へ進むため）。この前提は `assertValidInstructionSet` が確かめ、表の組を作るとき・CPU に渡すときに、破っていれば例外にする。

* どの表も、今の `OpcodeTable`（256 要素、二重登録は例外）をそのまま使う。巨大な `switch` は作らない。
* **`DD` と `FD` の表は、同じ登録の関数を、レジスタを替えて 2 回呼んで作る。** `instructions/operands.ts` に、インデックスレジスタ 1 つぶんの読み書き（`IndexRegister`: 全体 `IX`、上位 `IXH`、下位 `IXL`）を置き、`INDEX_IX` と `INDEX_IY` の 2 つを用意する。命令のモジュール（`load8.ts`、`arithmetic8.ts` など）は、プレフィックスなしの登録（`registerLoad8` など。変えない）の隣に、`IndexRegister` を引数に取る登録（`registerLoad8Indexed` など）を持つ。`(IX+d)` の番地は、`fetchIndexedAddress` が変位を取り出して作る。
  * 設計の時点では「プレフィックスなしの登録の関数に `HL` の組を渡し、同じ関数で 3 つの表を作る」形を考えていた。そうせずに、登録の関数を分けた（ステップ 4）: `DD` / `FD` の表に入るのは読み替えが起きるオペコードだけで、長さ・T ステート・`H` / `L` を読み替えるかどうかが命令ごとに違うので、1 つの関数にすると場合分けが増える。プレフィックスなしの登録に手を入れないので、今の 252 命令の動きと速さも変わらない。演算の一覧（`ADD` 〜 `CP`、`INC` / `DEC`、ローテート・シフト、`RES` / `SET`）は、両方の登録が同じものを使う。
* 読み替えの決まりはマニュアルのとおり: `(HL)` を使う命令は `(IX+d)` になり、そのときの `H` / `L` は読み替えない（`LD H,(IX+d)` の `H` は `H` のまま）。`(HL)` を使わない命令の `H` / `L` は `IXH` / `IXL` になる（非公開）。`EX DE,HL` と `ED` の命令は読み替えない。`DD` / `FD` の表に登録するのは、読み替えが起きるオペコードと、`ZEXDOC` が検査する、プレフィックスが働かない `LD r,r'` 25 個（P4-2 (b)）。
* 登録の時点でオペランドを決め、オペコードごとに専用の処理を作る、という今の方針（5.5）は変えない。

**(b) 命令の処理の形**

* `MAIN` / `CB` / `ED` / `DD` / `FD` の処理は、今と同じ `(cpu) => T ステート数`。`(IX+d)` を使う命令は、処理の中で変位 `d` を `fetch8()` で読み、番地を作る（`d` は符号つき 8bit。番地は 16bit で一周する）。
* `DDCB` / `FDCB` は、変位が最後のオペコードの前にある（`DD CB d xx`）。取り出す側（`Z80Cpu`）が `d` と最後のオペコードを読んで番地を作り、処理へ渡す: `(cpu, address) => T ステート数`。
* 返す T ステート数は、プレフィックスの分も含めた、マニュアルの値（P4-5）。

**(c) 取り出しの流れ（`advance()` の 3 と 4）**

1. `PC` から `peek` で 1〜4 バイトを見て、命令を決める（副作用なし）。`0xCB` / `0xED` / `0xDD` / `0xFD` なら次の表へ進む。`DD CB` / `FD CB` は、`PC + 3` のバイトで決める。
2. 決まらなければ「未実装」（(d)）。
3. 決まったら、プレフィックスとオペコードをバスの `read` で取り出し（1 バイトずつ、取り出しとして記録する）、`R` を進めて、処理を呼ぶ。`R` は、オペコードの取り出し（M1）ごとに +1 なので、プレフィックスつきの命令では +2（`DDCB` / `FDCB` も +2）。

1 命令ごとに通る場所なので、プレフィックスなしの命令の経路には何も足さない: `main` を引いて、見つからなかったとき（プレフィックスか、未実装）にだけ、別のメソッド（`advancePrefixed`）へ進む。ステップ 0 の前後で、プレフィックスなしの命令の速度は変わっていない（P4-12）。

`Z80Cpu` は、表の組を受け取れる（`new Z80Cpu(memory, io, { instructionSet })`。省くと `INSTRUCTION_SET`）。取り出しの流れを、命令の実装より先に、仮の命令の表で確かめるためのもの（`tests/helpers/fake-instruction-set.ts`）。

**(d) 未実装の並び**

* 今までと同じく、何も変えず（`PC` も `R` も進めず、バスの `read` も起こさず）、`status: 'unimplemented'` を返す。
* `StepResult.bytes` には、CPU が命令を決めるために見た並びを入れる: プレフィックスなしは 1 バイト、`CB xx` / `ED xx` / `DD xx` / `FD xx` は 2 バイト、`DD CB d xx` / `FD CB d xx` は 4 バイト。プレフィックスが続く並び（`DD DD`、`DD FD`、`FD ED` など）も、2 バイトの未実装にする。
* 逆アセンブラは、その並びを 1 行の `DB` にする（`DB 0xED,0x00`、`kind: 'unimplemented'`）。画面の停止の文も、並びの全部を出す（「未実装の命令 0xED 0x00 で停止」）。

**(e) 命令の情報（逆アセンブラへの読み出し口）**

バイト列から命令を引く `decodeInstruction` を足した。`getInstructionInfo(opcode)` は、プレフィックスなしの 1 バイト用に残す。

```ts
// src/core/cpu/decode.ts
function decodeInstruction(peek: (address: number) => number, address: number): DecodedInstruction;
function getInstructionInfo(opcode: number): InstructionInfo | undefined;   // プレフィックスなしの命令だけ

interface DecodedInstruction {
  readonly info: InstructionInfo | undefined;   // 未実装の並びなら undefined
  readonly length: number;                      // 命令の長さ（1〜4）。未実装なら、CPU が見たバイト数（1・2・4）
}

// src/core/cpu/instruction-info.ts
type OperandSymbol = 'n' | 'nn' | 'e' | 'd';

interface InstructionInfo {
  readonly prefix: readonly number[];           // [] / [0xCB] / [0xED] / [0xDD] / [0xFD] / [0xDD, 0xCB] / [0xFD, 0xCB]
  readonly opcode: number;                      // プレフィックスを除いた、最後のオペコード
  readonly mnemonic: string;                    // 'LD (IX+d),n'（即値と変位は記号のまま）
  readonly length: number;                      // プレフィックスを含む、命令全体のバイト数（1〜4）
  readonly operands: readonly { symbol: OperandSymbol; offset: number }[];   // 0〜2 個。offset は命令の先頭から
}
```

* 表をたどる順は CPU と同じ（(c)）。CPU の側は、1 命令ごとにオブジェクトを作らないよう、同じたどり方を自分で持っている。2 つが食い違わないことは、テストで突き合わせる（1 バイト目 × 2 バイト目のすべてと、`DD CB` / `FD CB` の 4 バイト目のすべて。P4-10）。
* 記号の並びとしてあり得るのは、無し・`n`・`nn`・`e`・`d`・`d,n` だけ。それ以外のニーモニックが表にあれば、起動時に例外にする。
* 即値と変位は、ニーモニックに現れる順にバイト列に並ぶ。`DD CB d xx` の形だけは、変位が最後のオペコードの前（先頭から 3 バイト目。`offset` は 2）にある。
* 引くたびにオブジェクトを作らない（同じ命令には、同じ変更できないオブジェクトを返す）。

* ニーモニックの中の記号に、変位 `d` を足す: `'LD A,(IX+d)'`、`'LD (IY+d),n'`（記号が 2 つある命令ができる）、`'BIT 3,(IX+d)'`、`'JP (IX)'`、`'LD IXH,n'`。
* 逆アセンブラの表示は、アセンブラがそのまま読める書式のまま: `LD A,(IX+0x05)`、`LD (IY-0x03),0x12`（負の変位は `-` で出す）。
* 命令の表を二重に持たない、という決まり（P2-6）は変えない。命令を足せば、逆アセンブラにも現れる。
* UI の「表と裏の入れ替え」の判定（`swapKindOf`）は、命令のバイト列から引く形にする（`EX AF,AF'` と `EXX` はプレフィックスなしなので、結果は変わらない）。

**(f) ファイル**

```
src/core/cpu/
├── decode.ts                 # 新規: バイト列から命令を引く（表をたどる）。逆アセンブラへの読み出し口
├── instruction-info.ts       # 変更: 命令 1 つの情報の型と、表からの組み立て（プレフィックスと変位に対応）
├── z80.ts                    # 足す: 割り込みの受け付け（P4-6）。設計では interrupts.ts に分けるとしていたが、
│                             #       advance() の中で状態と記録を直接扱う 60 行ほどなので、Z80Cpu の非公開メソッドにした
├── alu.ts                    # 足す: ローテート・シフト、DAA、NEG、16bit の ADC / SBC、BIT、RLD / RRD、ブロック命令のフラグ
├── state.ts                  # 足す: 状態のフィールド 2 つ（P4-6 (c)）
└── instructions/
    ├── index.ts              # 7 つの表を組み立てる
    ├── operands.ts           # 足す: HL / IX / IY の組
    ├── accumulator.ts        # 足す: RLCA RRCA RLA RRA DAA、NEG（ED）
    ├── rotate.ts             # 新規: CB のローテート・シフト、RLD / RRD
    ├── bit.ts                # 新規: BIT / RES / SET
    ├── block.ts              # 新規: ブロック転送・比較・入出力
    ├── interrupt.ts          # 新規: DI EI IM RETI RETN、LD A,I / LD A,R / LD I,A / LD R,A
    └── load8.ts ほか既存     # ED の命令と、IX / IY の分を足す
```

### P4-4. 演算とフラグ

演算は、今までと同じく `alu.ts` の純粋関数にまとめ、単体で全数テストする（5.6）。公開されているフラグの決まりは、マニュアルのとおり。要点だけを書く（表の全体は、実装のときに 5.6 の表へ足す）。

| 命令 | フラグ |
| :--- | :--- |
| `RLCA` `RRCA` `RLA` `RRA` | C は押し出されたビット、H = 0、N = 0。S・Z・P/V は変えない |
| `CB` のローテート・シフト、`RLD` / `RRD` | S・Z は結果から、P/V はパリティ、H = 0、N = 0。C は押し出されたビット（`RLD` / `RRD` は C を変えない） |
| `DAA` | 直前が加算か減算か（N）と H・C から補正する。S・Z は結果から、P/V はパリティ |
| `NEG` | `0 - A` の減算と同じ |
| `ADC HL,ss` / `SBC HL,ss` | 16bit の結果から S・Z、bit11 / bit15 の桁上がり・借りで H・C、符号つきのあふれで P/V |
| `BIT b,r` | Z は調べたビットの反転、H = 1、N = 0、C は変えない。マニュアルで「不定」の S と P/V は、実機と同じ値にする（P/V = Z、S は bit7 を調べて立っていたとき） |
| `LD A,I` / `LD A,R` | S・Z は値から、H = 0、N = 0、P/V = `IFF2` |
| `IN r,(C)` | S・Z は値から、P/V はパリティ、H = 0、N = 0 |
| `LDI` `LDD` とくり返す形 | H = 0、N = 0、P/V = `BC` が 0 でない |
| `CPI` `CPD` とくり返す形 | 比較（`A - (HL)`）の S・Z・H、N = 1、P/V = `BC` が 0 でない。C は変えない |
| `INI` `IND` `OUTI` `OUTD` とくり返す形 | Z = `B` が 0 になった、N = 1。マニュアルで「不定」の S・H・P/V と、C は変えない（実機の込み入った決まりは再現しない。`ZEXDOC` は入出力の命令を検査しない） |

* **くり返す命令（`LDIR` など）は、1 回のステップで 1 回ぶんだけ進める。** `BC`（または `B`）が残っていれば `PC` を命令の先頭へ戻し、次のステップでもう 1 回ぶんを実行する（実機と同じ進み方で、あいだに割り込みも入る）。Step で 1 バイトずつ動くのが見え、1 命令のアクセスの数も上限（`MAX_STEP_ACCESSES` = 8。P3-3）に収まる。
* **非公開のフラグ 2 ビット（bit3 / bit5）**は、今までの方針のまま: 追加の状態が要らない範囲で、結果の値を写す。`ZEXDOC` はこの 2 ビットを見ない。
* I/O のポートは 8bit（要件の 256 ポート）。`IN r,(C)` / `OUT (C),r` とブロック入出力は、`C` の値をポート番号にする（実機が上位に出す `B` は使わない）。

### P4-5. T ステート

マニュアルの値を数える（5.7 と同じ）。プレフィックスの分を含む。

| 命令 | T | 命令 | T |
| :--- | :--- | :--- | :--- |
| `RLCA` `RRCA` `RLA` `RRA` `DAA` `DI` `EI` | 4 | `CB`: `r` | 8 |
| `CB`: `(HL)`（`BIT` 以外） | 15 | `BIT b,(HL)` | 12 |
| `DDCB` / `FDCB`（`BIT` 以外） | 23 | `BIT b,(IX+d)` | 20 |
| `ADC HL,ss` / `SBC HL,ss` | 15 | `LD (nn),dd` / `LD dd,(nn)`（`ED`、`IX` / `IY`） | 20 |
| `NEG` / `IM n` | 8 | `LD A,I` `LD A,R` `LD I,A` `LD R,A` | 9 |
| `RLD` / `RRD` | 18 | `IN r,(C)` / `OUT (C),r` | 12 |
| `RETI` / `RETN` | 14 | ブロック命令 | 16（くり返して戻るときは 21） |
| `ADD IX,pp` | 15 | `LD IX,nn` | 14 |
| `INC IX` / `DEC IX` / `LD SP,IX` | 10 | `INC (IX+d)` / `DEC (IX+d)` | 23 |
| `LD r,(IX+d)` / `LD (IX+d),r` / `LD (IX+d),n` / 算術・論理 `(IX+d)` | 19 | `PUSH IX` | 15 |
| `POP IX` | 14 | `EX (SP),IX` | 23 |
| `JP (IX)` | 8 | `IXH` / `IXL` を使う命令 | もとの命令 + 4 |
| NMI の受け付け | 11 | INT の受け付け（`IM 0` / `IM 1`） | 13 |
| INT の受け付け（`IM 2`） | 19 | | |

### P4-6. 割り込み

**(a) CPU への入り口**

CPU は、具体的なデバイスを知らない（CLAUDE.md）。メモリと I/O のバスと同じく、割り込みの線も、インターフェースで受ける。

```ts
// src/core/bus/types.ts
interface InterruptSource {
  /** INT の線が有効か（レベル）。読んでも何も変わらないこと。 */
  readonly intRequested: boolean;
  /** INT を受け付けたときに、データバスに載っている値（IM 0 の命令、IM 2 の表の下位バイト）。 */
  readonly busValue: number;
}

class Z80Cpu {
  constructor(memory: MemoryBus, io: IOBus, options?: { interrupts?: InterruptSource }); // 省くと、INT は来ない
  requestNmi(): void;                 // NMI（立ち下がりの 1 回ぶん）を控える
  get interruptPending(): boolean;    // 次の advance() が、割り込みの受け付けになるか
}
```

* INT は**レベル**で、CPU が命令の前に線を読む（デバイスから CPU へ知らせる形にしない）。線の状態はデバイスの状態から決まるので、履歴に覚えるものが増えず、巻き戻しても食い違わない。
* 線を読むのは `IFF1` が立っているときだけ。割り込みを使わないプログラム（今のサンプルと、ポーリングで動く BASIC）では、1 命令あたりの仕事は「`IFF1` と NMI の控えを見る」だけになる。

**(b) 受け付け（`advance()` の 1 の段）**

| 条件 | 動き |
| :--- | :--- |
| NMI の控えがある | `halted` を解除、`IFF1` = 0（`IFF2` はそのまま）、`PC` を積んで `0x0066` へ。11 T |
| `IFF1` = 1 で、INT の線が有効で、直前の命令が `EI` でない | `halted` を解除、`IFF1` = `IFF2` = 0。`IM 0`: データバスの命令を実行する（`RST p` だけに対応する。それ以外の値は `RST 38H` として扱う）。`IM 1`: `RST 38H`。どちらも 13 T。`IM 2`: `PC` を積み、`I` × 256 + データバスの値、の番地から飛び先を読む。19 T |

* NMI が INT より先。どちらも `R` を +1 する。
* **`EI` の直後の 1 命令のあいだは、INT を受け付けない**（マニュアルのとおり。`EI` / `RETI` と並べた割り込み処理の終わりで、戻る前にもう一度割り込まれないようにするため）。
* **受け付けは、それだけで 1 つのステップにする。**受け付けたステップでは命令を実行せず、次のステップが割り込み処理の最初の命令になる。Step で「割り込まれた → `PC` を積んだ → 処理へ飛んだ」が見え、Step Back で受け付ける前へ戻れる。命令数にも 1 つと数える。
* `RETN` は `IFF2` を `IFF1` へ戻す。`RETI` は、マニュアルのとおり `RET` と同じ（`IFF` は変えない）。`DI` は `IFF1` = `IFF2` = 0、`EI` は両方を 1 にする。

**(c) 状態と `StepResult`**

* `CpuState` にフィールドを 2 つ足す（26 → 28）: `eiDelay`（直前の命令が `EI` だった）と `nmiPending`（NMI の控え）。どちらもステップをまたいで残るので、状態に入れる（巻き戻し・`setState`・テストの対象になる）。リセットで偽。
* `StepStatus` に `'interrupt'` を足し、`StepResult` に、受け付けた割り込みの種類（`interrupt: 'INT' | 'NMI'`。それ以外のステップでは undefined）を足す。受け付けたステップの `bytes` は空（命令を取り出していない）、`pc` は積んだ戻り先。スタックへの書き込みと `IM 2` の表の読み出しは、ほかの命令と同じ形で記録される。
* 履歴は、受け付けたステップを、命令と同じ 1 件の記録として持つ（記録の種類に 2 つ足すだけ）。

**(d) ボードの配線**

* **INT の発生元は、UART の受信割り込みだけ。** 線が有効なのは「制御レジスタの bit2（受信割り込みの許可）が 1」かつ「受信 FIFO が空でない」あいだ（Phase 2 から、bit2 は値を保持している）。`Ctrl+C`（Break）は `0x03` を FIFO に入れるので、受信割り込みとして届く。
* **データバスの値は `0xFF` 固定。** `IM 0` では `RST 38H` になり（`IM 1` と同じ場所）、`IM 2` では `I` × 256 + `0xFF` から飛び先を読む。ポートマップは要件で固定されていて、ベクタを設定するポートは足せないため。
* **NMI は CPU に実装し、ボードには発生元を置かない。** 要件は Break を「必要に応じて INT / NMI にも接続可能」としている。INT へは上のとおり届く。NMI につなぐ UI（ボタンなど）は要件に無いので、作らない。CPU の NMI はヘッドレスのテストで確かめる。

**(e) `HALT` と連続実行**

Phase 2 の設計では、割り込みを入れたら「停止中は 4 T ずつ進めて待つ」としていた（P2-4.2）。これを、次のように変える:

| 停止（`HALT`）した CPU の状態 | `runBatch` の動き |
| :--- | :--- |
| 受け付けられる割り込みが来ている | 受け付けて、実行を続ける |
| `IFF1` = 1（割り込みで起きられる）が、まだ来ていない | **何も進めずに** `stopReason: 'waiting'` で戻る。UI は連続実行を続け（次のフレームでまた見る）、「割り込み待ち」と出す |
| `IFF1` = 0（割り込みでは起きない） | 今までどおり `'halted'` で止まる（INT では起きない。NMI なら起きるが、このボードには発生元が無いので、画面からは Reset まで動かない） |

* 待っているあいだ、命令数も T ステートも進めず、履歴にも記録しない。**実機は待っているあいだも 4 T ずつ進む（`R` も進む）が、それを再現しない。** 再現すると、4MHz では 0.01 秒で履歴の 10,000 件が「停止中の 1 サイクル」で埋まり、`HALT` の前へ巻き戻せなくなる。
* `Step` は今までどおり、停止中の 1 サイクル（4 T、`R` +1）を進める。
* 上限の判定は、変えない。ブレークポイントの判定には、ステップ 6 で例外を 2 つ足した（(g)）。

**(f) 実装で決めたこと（ステップ 5）**

設計（(a)〜(e)）のとおりに実装した。設計に書いていなかった細部を、ここに記録する。

| 項目 | 決めたこと |
| :--- | :--- |
| `eiDelay` を消す時 | `EI` が立て、**次の `advance()` が、命令が決まってから、処理を呼ぶ前に消す**（その命令が `EI` なら、命令の処理が立て直す）。停止中の 1 サイクルと、NMI の受け付けでも消える。**未実装で止まった場合は消さない**（「未実装なら何も変えない」決まり。`EI` の次が未実装の並びなら、`eiDelay` は立ったまま）。はじめは、命令を決める前に消し、未実装なら戻していた。命令を決めるあいだの `peek` から、消えた状態が見えるので、Codex レビューで改めた（P4-13） |
| INT の線を読む回数 | `IFF1` が立っていて `eiDelay` が偽のとき、1 命令につき 1 回。`IFF1` が 0 のあいだと、`EI` の直後の 1 命令では読まない。`InterruptSource` は「読んでも何も変わらない」ことを約束する（`interruptPending` と `runBatch` も読むので） |
| `IM 0` の判定 | データバスの値が `11 ppp 111`（`(値 & 0xC7) == 0xC7`）なら `RST p`（番地は `値 & 0x38`）。それ以外は `RST 38H`。値は下位 8bit だけを使う |
| `IM 2` の表 | 戻り先を積んでから、表を読む（積んだ場所と表が重なれば、積んだ後の値を読む）。読み出しは `'data'` として記録に残る。データバスの値の bit0 は丸めない（`I` × 256 + 値、の番地と、その次の番地。`0xFFFF` の次は `0x0000`） |
| 受け付けのステップで変わる状態 | `SP`・`PC`・`R`・`IFF1`（INT は `IFF2` も）。停止していれば `halted`、NMI は `nmiPending`（`EI` の直後の NMI は `eiDelay` も）。フラグとほかのレジスタは変えない |
| `requestNmi()` | 控えは状態（`nmiPending`）に入り、次の `advance()` で受け付ける。命令の実行の外で状態を変えるので、`setState` と同じく、直前の命令の記録（`lastResult()`）は無効になる。**最新の位置で呼べば、履歴とつじつまが合う**（受け付けの記録の「実行前の状態」に控えが入るので、戻れば控えも戻る）。**過去の位置では呼ばないこと**（次に当てる記録が、控えを上書きして消す）。ボードに発生元は無いので、UI からは起きない。呼んでも、直前の記録の表示（`resultAt`）は変わらない（記録の後の状態の控えを 0 として作る。下の「履歴の記録の種類」） |
| `interruptPending` / `iff1` | 状態を複製しない読み出し（`pc` / `halted` と同じ扱い）。`interruptPending` は「次の `advance()` が受け付けになる」ことと、状態の全部の組み合わせで一致する（テストで確かめた） |
| 「停止していて、`eiDelay` が立っている」状態 | 実行では作れない（`EI` の次の命令が `HALT` なら、その実行で `eiDelay` は消える）。`setState` で作った場合、`interruptPending` は偽なので、`runBatch` は進めずに `'waiting'` を返し続ける。Step（停止中の 1 サイクル）を 1 回進めると消える |
| 履歴の記録の種類 | 4 つ（命令・停止中の 1 サイクル・INT の受け付け・NMI の受け付け）。受け付けの記録は、命令と同じ形（実行前の状態 28 個と、アクセスの列）。`resultAt` は、実行したときの `StepResult` と同じ中身を返す。記録のあいだに `requestNmi()` を呼んでも変わらない: 最新の記録の「実行した後の状態」は今の CPU から作るので、控えを 0 として作る（どの記録の後でも、控えは 0。控えがあれば、そのステップは NMI の受け付けで、受け付けが消す。命令は控えを立てない）。巻き戻しに使う「実行前の状態」の控えは変えない（受け付けの前へ戻れば、控えも戻る）。直す前は、最新の位置で呼ぶと、直前のステップの変化に `NMI pending` が出た（P4-13） |
| UART | `Uart.interruptRequested`（許可 かつ 受信 FIFO が空でない）。状態から決まる値で、読んでも何も変わらず、変化も届けない |
| `runBatch` の `last` | 待ちに入った呼び出しでは、最後に実行した命令（`HALT`）の結果。1 命令も進めなかった呼び出しでは undefined |
| スケジューラ（`RunScheduler`） | `'waiting'` を `'limit'` と同じく「続ける」として扱う。待っているフレームでは、実行役を 1 回呼ぶだけで、空回りしない。待っていた時間のぶんを、起きた後でまとめて実行することも無い。**画面に「待ち」を知らせる口（`FrameReport`）は、まだ足していない**（ステップ 6 でも足さなかった。画面は、スナップショットの `running` と `cpu.halted` から「待ち」を出す。P4-9） |

**ブレークポイントについて、実装して気づいたこと（→ ステップ 6 で決めた。(g)）**: (e) のとおり、ブレークポイントの判定は変えていない（これから実行する番地 = `PC` だけを見る）。その結果、**割り込みが来ているときに、`PC`（受け付けで積む戻り先）にブレークポイントがあると、受け付ける前に止まり、再開すると、処理から戻ってきたところでもう一度同じ場所で止まる**。`HALT` で待つ主ループの、`HALT` の次の行にブレークポイントを置くと起きる。次のステップは受け付けであって、その番地の命令ではないので、正確には 1 回目は止まらないほうがよい。直すなら、`runBatch` の判定に「次のステップが受け付けなら、ブレークポイントを見ない」を足す（ブレークポイントに当たったときだけ見るので、速度には響かない）。合意した設計を変えることになるので、今の動きをテストに書いたうえで、ステップ 6 で決める。→ ステップ 6 で「受け付けの前には止まらない」と決め、この方法で直した。

**UI は、ステップ 6 まで次の状態だった**（ステップ 5 では、型を合わせる以外、UI を変えていない。ステップ 6 で、どれも P4-9 のとおりにした）:

* 割り込みで動くプログラムは、連続実行なら今の UI でも動く（`HALT` で待っているあいだも連続実行が続き、ターミナルに打った文字で起きる）。
* 停止して待っている CPU に対して、Step と Run のボタンは今までどおり「`HALT` で停止」と断る（Pause した後、続きを Run できない）。「割り込み待ち」の表示も無い。
* `eiDelay` と `nmiPending` は、レジスタと状態の表には出ない。「直前の命令での変化」には、`EI delay` / `NMI pending` の名前で出る。
* 割り込みを受け付けたステップは、履歴に 1 件として入り、Step Back で戻れる。逆アセンブルの「直前の命令」の表示など、受け付けに合わせた見せ方は、まだ無い。

**速度**（開発機の Node.js。`runBatch` で 2,000 命令ずつ。変更の前後を、同じ日に同じプログラムで測った）

| 条件 | 変更前 | 変更後 |
| :--- | :--- | :--- |
| 記録オン、`IFF1` = 0 | 約 61 ns / 命令 | 約 65 ns / 命令 |
| 記録オン、`IFF1` = 1（INT の線を毎命令読む） | 約 60 ns | 約 64 ns |
| 記録を切る、`IFF1` = 0 | 約 37 ns | 約 33 ns |
| 記録を切る、`IFF1` = 1 | 約 38 ns | 約 41 ns |

記録オンで 6〜7% 遅くなった（状態の控えが 26 → 28 個になったぶんと、命令ごとの `eiDelay` の書き込み）。割り込みを使うプログラム（`IFF1` = 1）では、線を読むぶんが加わる。4MHz に要る速さ（1 命令あたり約 1,000 ns）には、十分な余裕がある。

**(g) ブレークポイントと停止の決まり（ステップ 6 で決めた）**

決定（2026-12-14 に、案のとおり合意。P4-11 の 8・9）:

| 場合 | 動き |
| :--- | :--- |
| 次のステップが割り込みの受け付け（`interruptPending`） | `PC`（受け付けで積む戻り先）にブレークポイントがあっても止まらない。処理から戻って、その番地の命令を実行する直前に 1 回だけ止まる |
| くり返す命令（`LDIR` `LDDR` `CPIR` `CPDR` `INIR` `INDR` `OTIR` `OTDR`）の行 | 最初の 1 回の前だけ止まる。くり返しの途中では止まらない。途中で割り込まれて、処理から戻ってきたときは、もう一度止まる |
| 停止（`HALT`）していて、次のステップが停止中の 1 サイクル（過去の位置から、Step で作った記録をなぞるとき） | `PC`（`HALT` の次の番地）にブレークポイントがあっても止まらない。割り込みで起きて処理から戻ったとき（起きた後、その番地の命令を実行する直前）に止まる（Codex レビューで直した。P4-13） |

実装（`runBatch`。`src/core/board/run.ts`）:

* ブレークポイントに当たったときだけ、`passesBreakpoint` で「止まらずに進むか」を調べる。命令ごとには呼ばないので、速度に響かない。
* CPU が停止しているときと、受け付けが来ているときは、調べずに進む（どちらも、次のステップは `PC` の命令ではない）。最新の位置で停止していて進めないときは、その前に `isStuckInHalt` で待ちに入るので、ここで進むのは、過去の位置で停止中の記録をなぞる場合と、受け付けの場合。
* **くり返しの途中かどうか**は、ボードの `lastStep`（直前のステップ）で見分ける: 直前のステップが、今の `PC` と同じ番地で実行した（`status: 'executed'`）くり返す命令で、そのバイト列が、今のメモリの中身と同じ。`lastStep` は過去の位置でも記録から作られるので、Step で 1 回ぶん進めた後の Run、過去の位置からの Run でも同じに判定する。
  * 割り込みから `RETI` で戻ってきたときは、直前のステップが `RETI` なので止まる。Reset と配置の後は、直前のステップが無いので止まる。
  * 同じバイト列の命令が別の番地で続く（`LDIR` / `LDIR`）とき、2 つ目では止まる（番地が違う）。くり返しの途中で命令そのものを書き換えた（自己書き換え）ときは、バイト列が違うので止まる。
  * `JR $` のように、くり返す命令でなく「自分へ戻る」命令では、今までどおり毎回止まる。
* 判定の材料は、どれもボードとメモリにあるものなので、`runBatch` の呼び出しをまたいでも、分けて呼んでも同じに決まる（何かを覚えておく必要が無い）。

停止（`HALT`）と履歴の過去の位置（ステップ 6 で見つけて直した）:

* `runBatch` が「停止していて、受け付けられる割り込みも無いので進めない」と判断するのは、**履歴の最新の位置にいるときだけ**にした（`isStuckInHalt`）。過去の位置では、その先に記録（Step で作った停止中の 1 サイクル、割り込みの受け付け）があるので、なぞって進む。直す前は、Step で停止中のサイクルを進めた後で過去へ戻って Run すると、`'waiting'` のまま先へ進めなかった（新しいサンプルを全サンプルの履歴のテストに入れて、見つかった）。
* 割り込みでも起きない停止（`IFF1` = 0）も同じ扱いになる: 過去の位置からは、最新の位置までなぞって、そこで `'halted'` を返す。Phase 2・3 では、過去の位置でも、停止していればその場で `'halted'` を返していた（その先に記録があるのは、Step で停止中のサイクルを進めた場合だけで、Phase 3 の画面は停止した CPU の Step を断っていたので、画面からは起きなかった）。
* 停止中のサイクルも、なぞるあいだは 1 ステップとして上限に数える。

### P4-7. `ZEXDOC`

**(a) 何を、どこから**

* `ZEXDOC` は、CP/M 用のプログラム（`0x0100` から始まる 8,704 バイトのバイナリ）。作者は Frank D. Cringle（1994）で、**ライセンスは GPL v2（以降）**。
* **決定: バイナリとソースを、リポジトリの `tests/fixtures/zexdoc/` に置く。** 2026-12-14 に、<https://github.com/agn453/ZEXALL>（`main`、コミット `8f71d41`）から取得した。内容は変えていない。

  | ファイル | 内容 |
  | :--- | :--- |
  | `zexdoc.com` | バイナリ（8,704 バイト） |
  | `zexdoc.z80` | そのソース（38,737 バイト） |
  | `LICENSE` | GPL v2 の全文 |
  | `README.upstream.md` | 入手元の `README.md`（名前だけ変えた） |
  | `README.md` | 出どころ・ライセンス・SHA-256・使い方（このプロジェクトで書いたもの） |

* GPL のファイルはテスト用のデータとして分けて置く。`src/` からは読まず、配布するアプリ（`dist/`）にも入らない。

**(b) ハーネス（`tests/zexdoc/harness.ts`）**

**テストの側だけで動かす**（`src/` は `ZEXDOC` のことを何も知らない）。

```ts
function loadZexdocBinary(): Uint8Array;
function listZexTests(binary: Uint8Array): ZexTest[];          // { index, name, descriptor }
function runCpmProgram(binary: Uint8Array, options?: { only?: number; maxInstructions?: number; maxOutput?: number }): CpmRunResult;
// CpmRunResult: { output, stop: 'completed' | 'unimplemented' | 'halted' | 'limit' | 'output-limit', pc, instructions, tStates, unimplemented? }
```

* メモリは 64KB をすべて RAM にし（`MappedMemory` の構成を変えるだけ）、CPU を直接動かす（ボードも履歴も使わない）。
* CP/M の代わり: `0x0005`（BDOS の入り口）に `RET` を置き、`PC` がそこへ来たときに、ハーネスが `C` = 2（`E` の 1 文字）と `C` = 9（`DE` から `$` の手前まで）の出力を受け取る。`0x0006` には `0xF000` を置く（`ZEXDOC` はこれを `SP` の初期値にする）。`PC` が `0x0000` に来たら終わり。
* BDOS の出力は 1 文字ずつ配列にため、終わったときに 4,096 文字ずつ文字列にする（一度に `String.fromCharCode` へ広げると、出力が大きいとき（192KB など）に `RangeError` になる。P4-13）。
* `maxOutput` を渡すと、出力がその文字数を越えたところで `'output-limit'` で止め、上限までの出力を返す（P4-16）。`$` の無い文字列の出力は 1 回で 65,536 文字になるので、CPU を壊して出力を続けるようになると、命令数の上限に届く前にメモリを使い切りうるため。
* **検査は 67 件**（ソースの一覧と、バイナリから読んだ一覧が一致することをテストで確かめている）。`only` を渡すと、メモリの上の「検査の一覧」を、その 1 件だけに書き換えて実行する（どれが落ちたかが分かる）。一覧の場所は、プログラムの先頭のコード（`ld hl,tests`）から読み取る。

**(c) 走らせ方**

| コマンド | 動くもの |
| :--- | :--- |
| `npm run test`（既定） | ハーネスの確認（BDOS の代わり、止まる理由）と、`ZEXDOC` のファイルの確認（大きさ、SHA-256、検査の一覧、始めのあいさつ）。`tests/zexdoc/harness.test.ts` |
| `npm run test:zexdoc` | 67 件の検査の本体。1 件ずつ別のテストにしてある（`tests/zexdoc/zexdoc.run.ts`、設定は `vitest.zexdoc.config.ts`） |

* **検査の本体は、既定の `npm run test` に入れない。** ソースに書かれた回数を足すと、67 件で約 166 万通りの条件を実行する（1 通りごとに、準備・命令・16 バイトの CRC の計算があり、全体で数十億命令になる見込み）。命令を足すステップの終わりと、仕上げで走らせる。
* **ステップ 4 の後は、67 件がすべて通る**（`npm run test:zexdoc`。P4-12 のステップ 4）。**所要時間は 220〜230 秒（4 分弱）**（開発機の Node.js、1 プロセス。67 件を順に走らせる。2 回測って 222 秒と 232 秒）。いちばん長い検査は `aluop a,<b,c,d,e,h,l,(hl),a>` の約 103 秒で、全体の半分近くを占める。次が `aluop a,<ixh,ixl,iyh,iyl>` の約 50 秒、`aluop a,(<ix,iy>+1)` の約 25 秒。
* **動き始めたのは、`DD` / `FD` の命令を足したステップ 4 から。** 検査の枠組みそのものが、どの検査でも `LDIR`、`DI` / `EI`（1 回の条件ごとに、割り込みを止めてから命令を実行する）、`PUSH` / `POP IX`・`IY`（命令の前後で、レジスタをすべて読み書きする）を使う。ステップ 3 の後は、67 件とも `FD E1`（`POP IY`）で止まっていた（設計の時点では「ステップ 3 から動き始める」としていたが、枠組みが使う命令を見落としていた。P4-12 のステップ 3）。ステップ 1〜3 は、個別のテストと、手元の確認（`PUSH` / `POP IX`・`IY` だけを仮に足した表で 41 件が通ること）で確かめた。
* この後のステップ（割り込み、UI、BASIC）でも、CPU の命令の実行に手を入れたら走らせ直す。
* **検査の本体には、1 件あたり 50 億命令の上限を付ける**（`MAX_INSTRUCTIONS`）。CPU を壊して無限ループになっても、`'limit'` で失敗して終わる。いちばん長い検査（`aluop a,<b,c,d,e,h,l,(hl),a>`）は 2,461,064,641 命令なので、2 倍の余裕がある（67 件で合わせて 5,764,172,052 命令。P4-13 で数えた）。
* **出力にも、1 件あたり 65,536 文字の上限を付ける**（`MAX_OUTPUT`。P4-16）。正しい出力は 1 件あたり 100 文字ほど。

### P4-8. BASIC ROM

**(a) 選ぶ条件**

1. ライセンスが明確で、アプリに同梱して配れる（要件 2.2）。GPL のように、同梱するとアプリ全体の配り方に条件が付くものは避ける。
2. ROM（`0x0000`〜`0x3FFF` の 16KB）に収まり、RAM（`0x4000`〜）で動く。
3. 入出力を、UART のポート（`0x00` / `0x01`）へ向け直すだけで動く（薄いスタブ）。
4. `PRINT` / `FOR` / `INPUT` / `LIST` / `RUN` があり、`Ctrl+C` で実行を止められる。
5. ソースがあり、アセンブラ（`@asm80/core`）で組み立てられる形にできる。ソースの行と実行中の番地が対応するので、BASIC の中身を、ソースの行で追える。

**(b) 候補**

| 候補 | ライセンス | 大きさ | 見立て |
| :--- | :--- | :--- | :--- |
| **Palo Alto Tiny BASIC**（Li-Chen Wang、1976。Rauskolb による v2.0 を含む） | ソースに「@COPYLEFT ALL WRONGS RESERVED」とあり、広くパブリックドメインとして扱われている（Wikipedia もそう記載）。正式なライセンスの文は無い | 約 2KB | **第 1 候補。** 条件 2〜4 を満たす。8080 の命令だけで書かれているので、Z80 でそのまま動く。ソースは 8080 のニーモニックなので、Z80 のニーモニックへ機械的に書き換える（出てくる機械語は同じ。もとのソースを組み立てたものとバイト単位で一致することを確かめる） |
| BBC BASIC (Z80)（R.T. Russell） | zlib（明確） | 十数 KB | 第 2 候補。ライセンスはいちばん明確。大きく、CP/M 向けの入出力の層を置き換える量が多い。16KB に収まるかは未確認 |
| Tasty Basic（Palo Alto Tiny BASIC の Z80 向けの派生） | GPL v3 | 約 2KB | 条件 1 に合わない |
| Nascom（Microsoft）BASIC | Microsoft の著作物 | 8KB | 権利が明確でないので、使わない |

* 第 1 候補は 8080 の命令で書かれた BASIC で、要件の「Z80 Tiny BASIC」を「Z80 の上で動く Tiny BASIC」と読んでいる。プレフィックスの命令は使わないので、BASIC を動かしても、Phase 4 で足す命令は通らない（それらは `ZEXDOC` と個別のテストで確かめる）。
* **実物のファイルを見てから確定する**（ステップ 7 の最初）。ファイルにあるライセンスの表記、アセンブラで組み立てられること、大きさ、4 つの文と `Ctrl+C` が動くことを確かめ、結果を示して決める。第 1 候補が条件に合わなければ、第 2 候補で同じことを行う。

**(c) 組み込み**

* 置き場所は `src/roms/basic/`。サンプルと同じく、アセンブリのソースを文字列で持ち、読み込むときに組み立てて ROM に置く（TypeScript で BASIC を書くことはしない。動くのは Z80 の機械語）。
* 変えるのは、入出力のルーチン（1 文字の出力、1 文字の入力、入力があるかの確認）と、RAM の置き場所（`0x4000` 以降）だけ。もとのソースとの違いは、ファイルの頭に書く。出どころとライセンスの表記も残す。
* `Ctrl+C` は、ターミナルが `0x03` を FIFO に入れ、Break フラグを立てる（Phase 2）。BASIC は Break フラグを見て止まり（受信 FIFO が満杯で `0x03` が入らなかったときも止まる）、Break フラグと残りの入力を消す。`0x03` だけが届いた場合も、元の BASIC のとおり止まる。はじめは `0x03` だけを見ていた（Codex レビューで直した。P4-8 (d) の 7、P4-13）。
* サンプルの一覧に「BASIC」を足す。サンプルの情報に「勧める速度」を足し、BASIC は 4MHz にする（既定の 100 命令 / 秒では、起動のあいさつが出るまでに数十秒かかるため）。ターミナルの既定の設定（Enter は `CR`、ローカルエコーは OFF）は、BASIC が自分でエコーする動きに合っている見込み（ステップ 7 で確かめる）。
* BASIC は入力を待つあいだ、UART の状態を読むループを回り続ける。履歴の 10,000 件はこのループで埋まるので、巻き戻せるのは、止めた時点から 10,000 命令ぶん（要件の「止めて、タイムトラベルで見る」は満たす。ブレークポイントで止めれば、その手前の 10,000 命令が見られる）。

**(d) 実装（ステップ 7）**

**確定: Palo Alto Tiny BASIC 2.0**（Li-Chen Wang の BASIC を、Roger Rauskolb が 8080 のニーモニックへ書き換えた版。Martin Malý のリポジトリ `maly/arduino8080basic` の `src/tiny2.a80`。合意は P4-11 の 10・11）。同じリポジトリの 1.0（`tinybasic.a80`）は使わない（作業用の変数の初期値を、ソースの `DW` で RAM の場所に置く作りで、ROM から始めると初期値が入らない。今のアセンブラでは組み立ても通らない）。

* **ライセンス**: 入手元のリポジトリ（`maly/arduino8080basic`）は MIT ライセンス（Copyright (c) 2017 Martin Malý）。ソースの見出しは「@COPYLEFT ALL WRONGS RESERVED」。ソースの先頭のコメントに、出どころ（URL、大きさ、SHA-256）と、MIT ライセンスの全文を入れた。
* **置き方**:

| ファイル | 中身 |
| :--- | :--- |
| `src/roms/basic/tiny-basic.ts` | BASIC のソース（`SampleProgram` の形。`id` は `tiny-basic`、勧める速度は `4mhz`） |
| `src/roms/basic/index.ts` | `TINY_BASIC` の公開 |
| `src/roms/presets.ts` | `PRESET_PROGRAMS`（サンプル 9 本と BASIC。画面の一覧） |
| `src/roms/samples/types.ts` | `recommendedSpeedId`（勧める速度）を足した |
| `src/ui/panels/SampleSelect.tsx` | 一覧を `PRESET_PROGRAMS` にした。勧める速度があれば、読み込む前に `setSpeed` する（確かめて「やめる」なら変えない。勧める速度の無いサンプルを選んでも、速度は変えない） |

* **元のソースから変えたところ**（変えた行に `[Z80 Lens: …]` と書いた）:

| # | 変えたところ | 内容 |
| :--- | :--- | :--- |
| 1 | ニーモニック | 8080 のニーモニックを、Z80 のニーモニックへ機械的に書き換えた（`MOV` → `LD`、`JMP` → `JP`、`RST 2` → `RST 10H` など）。元のソースを 8080 として組み立てたものと、1,897 バイトすべて一致する。今のアセンブラが読めない `DB '"'` を、同じ値の `DB 22H` にした。タブを空白にし、行末の空白を消した |
| 2 | 入出力 | 起動時の ACIA（ポート 16）の初期化 4 命令を、UART の片付け 2 命令（`LD A,RXCLR` / `OUT (UARTS),A`。受信した文字と Break の印を消す）に替えた。1 文字の出力（`OC3`）と入力の確認（`CHKIO`）の、ポートと状態のビットを、このボードのもの（`UARTD` = 0x00、`UARTS` = 0x01、`RXRDY` = bit0、`TXRDY` = bit1）にした |
| 3 | Backspace | 入力の確認（`CHKIO`）で、BS（0x08）を DEL（0x7F）として渡す 3 命令を足した。ターミナルの Backspace は BS を送り、元の BASIC は DEL で 1 文字消す（消すと `\` を送り返す） |
| 4 | Ctrl+C | 再始動（`JP RSTART`）の前に、Break の印と、残りの入力を消す 2 命令（`LD A,RXCLR` / `OUT (UARTS),A`）を足した |
| 5 | RAM | `ORG 4000H`（作業用の変数。プログラムの場所 `TXTBGN` は `0x4017` から）、`ORG 7F00H`（変数 `VARBGN`、入力の場所 `BUFFER` `0x7F37`〜`0x7F76`、`BUFEND`、`STKLMT`）、`ORG 8000H`（`STACK`。`0x7FFF` から下へ使う）。元のソースのコメントに残る、大きい RAM 向けの配置（`1F00H` / `2000H`）と同じ並び。プログラムに使えるのは 16,105 バイト（`PRINT SIZE`） |
| 6 | 括弧の入れ子 | 括弧の中の式を読む `PARN` に、スタックの残りを確かめる 3 命令（`LD HL,0-STKLMT-STKMRG` / `ADD HL,SP` / `JP NC,QSORRY`）を足した。`SP` が `STKLMT` + `STKMRG`（32 バイト）より下なら `SORRY`。元の BASIC はスタックの残りを `GOSUB` / `FOR`（`PUSHA`）でしか確かめず、括弧を深く（16 組から）入れ子にすると、式の評価の再帰でスタックが入力の場所を越え、変数（`Z` から）を壊した（Codex レビューで直した。P4-13）。保存した行を `RUN` しているときは、`SORRY` の後でエラーの行を表示する処理が、使い終わった入力の場所まで使う（変数には届かない。P4-16） |
| 7 | Ctrl+C（Break フラグ） | 入力の確認（`CHKIO`）で、受信した文字と一緒に Break フラグも見て（`AND RXRDY+RXBRK`）、立っていれば 4 の片付けと再始動へ進む 2 命令（`AND RXBRK` / `JP NZ,CI2`）を足した。受信 FIFO が満杯のときの `Ctrl+C` は `0x03` が入らず、フラグだけが立つので、`0x03` だけを見る元の BASIC では、その 1 回は止まらなかった（Codex レビューで直した。P4-13） |

  機械語は 1,916 バイト（元より 19 バイト多い。3 は +7、4 は +4、6 は +7、7 は +5、2 の起動は −4。6 と 7 を足す前は 1,904 バイト）。このほか、元のままの行のうち `DB 3EH` の 2 行に、読み方の注記を書き足した（下の「PC の決まりの例外」）。
* **PC の決まりの例外**: 元のソースは、`DB 3EH` を 2 か所で使う。`3EH` は `LD A,n` の 1 バイト目で、次の 1 バイトの命令（`ADD HL,BC` と `RST 18H`）を n として読ませて、実行せずに飛ばす（8080 の頃の書き方）。この 2 行はデータの行だが、命令として実行するので、PC がデータの行に来る。サンプルの「PC はいつも命令の行の先頭」の決まり（P2-7）は、BASIC では、この 2 行を除いて成り立つ（テストが確かめる）。PC がこの番地にあるあいだ、ソースではこの `DB` の行が実行中の行になり、逆アセンブルは PC から読んで `LD A,0x09` / `LD A,0xDF`（2 バイト）と出す。PC がほかにあるときの逆アセンブルは、ソースとの対応どおり `DB 0x3E` と次の命令。
* **ターミナル**: 既定の設定（Enter は `CR`、ローカルエコーは OFF、`LF` で次の行）のまま使える（BASIC が打った文字を送り返し、行の終わりに `CR` `LF` を送る）。Enter を `CRLF` にしても答えるが、BASIC は `LF` を行の終わりに使わずに送り返すので、プロンプトの後で 1 行下がって見える。`LF` だけにすると、行が終わらない。
* **元の BASIC のままにしたこと**: 命令は大文字だけ（小文字は `WHAT?`）。起動すると、25 回改行してから「TINY BASIC」を出す。消す文字が無いときの Backspace は、改行して `^` の後ろから打ち直す（元の BASIC の「行の打ち直し」）。`}`（0x7D）は行を消す。1 行は 63 文字まで。値は 16bit の符号つき整数で、あふれると `HOW?`。`RUN` と `LIST` の実行中に打った文字は、`Ctrl+C` を調べるとき（文の始まりごと、`LIST` の行ごと）に 1 文字ずつ読んで捨てる。続けて打つのは `>` が出てから（ソースの [How to use] にも書いた。Stage 1 の前は [使い方]）。

### P4-9. UI

| 場所 | 変わること |
| :--- | :--- |
| 逆アセンブル | プレフィックスの命令が読める（core の情報から自動で）。未実装の並びは 1 行の `DB` |
| 実行コントロール（停止の文） | 未実装で止まったとき、CPU が見た並びの全部を出す（「未実装の命令 0xED 0x00 で停止（0x0001）」）。`StopNotice` の `opcode`（1 バイト）は、`bytes`（バイト列）に変えた |
| レジスタ | 状態の表示に、INT の要求（線が有効か）と、足した 2 つの状態（`EI` の直後、NMI の控え）を足す |
| 実行コントロール | 連続実行中の「割り込み待ち（HALT）」の表示。割り込みを受け付けたステップで止まっているときは「割り込みを受け付けた（INT、`IM 1`）」のように出す |
| スタック・メモリ | 割り込みの受け付けで積んだ戻り先に、今の「積んだ」の印と強調が付く（`StepResult` が同じ形なので、変更は要らない見込み） |
| サンプル | BASIC の項目。割り込みのサンプル |

* **サンプルの追加**: 要件が求めるのは BASIC だけだが、BASIC はポーリングで動くので、割り込みを画面で見る手段が無い。**決定: 割り込みのサンプルを 1 本足す。** `IM 1` で受信割り込みを許可し、`EI` / `HALT` で待ち、割り込み処理で受けた文字を返す（`uart-echo` の割り込み版）。ブロック転送や `IX` のサンプルは、足さない（逆アセンブルと Step で見られる）。
* 今のサンプル 8 本は変えない。

**実装（ステップ 6）**

| 場所 | 実装 |
| :--- | :--- |
| レジスタ（状態の表示） | 7 つ並べる: `IFF1` `IFF2` `IM` `HALT` `INT` `EI delay` `NMI pending`。`INT` は INT の線（UART が受信割り込みを要求しているか。`WorkbenchSnapshot.interruptRequested`）で、CPU の状態ではないので、変化の強調は付けない。過去の位置では、その位置の UART から決まる。項目ごとの説明を、マウスを載せたときの文（`title`）に出す（例: `EI delay` は「EI の直後の 1 命令のあいだ 1。そのあいだは INT を受け付けない」） |
| 実行コントロール（状態の文） | 連続実行中で停止していれば「実行中・割り込み待ち（HALT）」。止まっていて、直前のステップが受け付けなら「割り込みを受け付けた（INT、IM 1）」（NMI なら「割り込みを受け付けた（NMI）」）。割り込みを待つ停止なら「割り込み待ち（HALT。Run で待ち続け、届いたら処理へ進みます）」。待っているあいだに Pause したら「Pause で停止（PC = 0x000B。HALT で割り込み待ち）」。割り込みでも起きない停止は、今までどおり「HALT で停止（Reset で最初から実行できます）」 |
| 「直前の命令」の見出し | 直前のステップが受け付けなら、レジスタの「直前の命令での変化」とメモリの「直前の命令」を、「直前の割り込みの受け付け」に替える（`describeLastStepNoun`。Stage 1 のステップ 1 で、2 つの言い方を辞書から受け取る `describeLastStep` に替えた）。受け付けたステップは命令ではないため |
| Step / Run（`Workbench`） | 断るのは、割り込みでも起きない停止（`HALT` で停止していて、`IFF1` = 0 で、受け付けられる割り込みも無い）だけ。割り込みを待つ停止では、Step は停止中の 1 サイクル（4 T、`R` +1。履歴に 1 件）を進め、割り込みが来ていれば受け付ける。Run は始めて、届くまで何も進めずに待つ（Pause した後も、続きを Run できる）。止まった理由（`stop`）は、Step の後と位置を動かした後に、起きない停止のときだけ `'halted'` にする |
| スタック・メモリ | スタックの判定と強調、メモリのアクセスの判定は変えていない。受け付けで積んだ戻り先に、「積んだ」の印と強調が付く。メモリの「直前の命令」の見出しは、上の行のとおり替わる |
| サンプル | 9 本目「UART エコー（割り込み）」（`uart-echo-interrupt`）を、一覧の最後に足した。主ループは `IM 1` / `EI` の後 `HALT` / `JR` で待つだけ。`0x0038` の処理は `PUSH AF` → Break の確認 → 1 文字を読んで返す（CR なら LF も）→ `POP AF` / `EI` / `RETI`。Ctrl+C では、処理から戻らずに「Bye!」を送って `HALT` で止まる（`IFF1` = 0 なので起きない。積んだ戻り先と AF はスタックに残る） |

* 「待ち」は、スナップショットの `running` と `cpu.halted` から決める。スケジューラから画面へ知らせる口（`FrameReport`）は足さなかった（要らなかった）。

**実装（ステップ 7）**: サンプルの選択の最後に「Palo Alto Tiny BASIC」を足した。選ぶと、速度を 4 MHz にしてから読み込む（P4-8 (d)）。ほかの表示は変えていない。

**仕上げ（ステップ 8）**: 逆アセンブルは、見えている行と、その前後の 8 行ずつだけを描くようにした（P2-8.5）。BASIC では表が数百行（`PC` の位置によって 150〜640 行）になり、CPU が遅い状態で 4MHz に届かなかったため（P4-12 のステップ 8）。表示する範囲と見た目は変えていない。

### P4-10. テスト方針

| 対象 | 確かめること |
| :--- | :--- |
| 演算（`alu.ts`） | 足した関数の全数テスト（8bit は全入力、16bit の `ADC` / `SBC` は境界と無作為）。今までと同じく、実装とは別の書き方の式と突き合わせる |
| 命令の表 | 7 つの表の網羅（公開されている命令がすべて登録されている、登録した数、二重登録が無い）。**全命令を、逆アセンブルした文字列からアセンブラで組み立て直すと、同じバイト列になること**（表を、アセンブラという別の実装と突き合わせる。例外は 3 組で、それぞれを別のテストで確かめる: `HL` の長い形 `ED 63` / `ED 6B` は短い形 `22` / `2A` になる。`H` も `L` も使わない `DD` / `FD` の `LD r,r'`（表 1 つにつき 25 個）は 1 バイトの形になる。半分のレジスタどうしの `LD`（表 1 つにつき 4 個）は、アセンブラが受け付けない。P4-12 のステップ 3・4）。T ステートを、テストに書いたマニュアルの表と突き合わせる。1 命令のアクセスが上限に収まること |
| 取り出しの流れ | 仮の命令の表（`tests/helpers/fake-instruction-set.ts`）で、バイト列の形ごとに: 呼ばれる表、取り出すバイト、`PC`、`R`（+2）、`DD CB d xx` の番地（符号つきの変位、16bit の一周、`IX` と `IY` の区別）、未実装の並びのバイト数、`0xFFFF` をまたぐ並び、バスの `read` と `peek` の使い分け。**CPU と `decodeInstruction` の突き合わせ**（1 バイト目 × 2 バイト目のすべてと、`DD CB` / `FD CB` の 4 バイト目のすべてで、実行できるか・長さが一致すること。仮の表と既定の表の両方） |
| 命令の動き | グループごとの単体テスト（境界値、ROM への書き込み、番地の一周、くり返す命令の 1 回ぶんと終わり）。`IX` / `IY` の読み替えの決まり（`(IX+d)` を使う命令の `H` / `L` が読み替わらないこと） |
| `ZEXDOC` | 全件が通ること（別コマンド）。既定のテストでは、ハーネス（BDOS の代わり、止まる理由）と、ファイルが入手したままであること（SHA-256）、検査の一覧（67 件）を確かめる |
| 割り込み | 受け付けの条件（`IFF1`、`EI` の直後、NMI の優先）、3 つのモード、`HALT` からの復帰、`RETN`、入れ子、T ステート、`R`。受け付けたステップをまたいで巻き戻す・進める。UART の受信割り込みで線が上がり、読み出すと下がること。`runBatch` の `'waiting'` |
| 履歴・ボード | 状態のフィールドが増えた後も、どの位置へ移ってもボードと丸ごと一致すること（今のテストを、割り込みとプレフィックスの命令を含むプログラムにも広げる） |
| 逆アセンブラ | プレフィックスの命令、負の変位、未実装の並び、対応表との切れ目 |
| BASIC | Node.js の上で: 起動してプロンプトが出る、プログラムを打ち込んで `LIST` と `RUN`、`PRINT` / `FOR` / `INPUT` の結果、止まらないプログラムを `Ctrl+C` で止める、走らせた後に巻き戻して進め直すと同じ状態になる |
| UI | 割り込みの表示、待ちの表示、BASIC の読み込みと速度の切り替え。実際のブラウザで、BASIC を打って動かすこと、止めて巻き戻すこと、4MHz の実測（遅い状態を含む）、今のサンプル 8 本が変わらず動くこと |

変異チェック（直した箇所をわざと壊して、テストが気づくかを見る）と、Codex のレビューは、これまでと同じに行う。

### P4-11. 実装計画と決定事項

**実装計画**（1 ステップ = 1 コミット。ステップごとに、型検査・テスト・lint・ビルドを通して報告する）

| # | ステップ | 内容 | 状況 |
| :--- | :--- | :--- | :--- |
| 0 | 土台 | 表を 7 つにする枠組み（中身はまだ空）、取り出しの流れ、命令の情報と逆アセンブラの拡張、未実装の並びの扱い。`ZEXDOC` を取り込み、ハーネスを作る | 完了 |
| 1 | プレフィックスなしの残り | `RLCA` `RRCA` `RLA` `RRA` `DAA`（`DI` / `EI` はステップ 3 で足した） | 完了 |
| 2 | `CB` | ローテート・シフト、`BIT` / `RES` / `SET` | 完了 |
| 3 | `ED` | 16bit の `ADC` / `SBC`、`LD (nn),dd` / `LD dd,(nn)`、`NEG`、`RLD` / `RRD`、`IN r,(C)` / `OUT (C),r`、ブロック命令。`DI` / `EI`（`IFF1` / `IFF2` を書き換えるだけ。ステップ 5 から前倒し）。`ZEXDOC` は、まだ動かない（枠組みが `IX` / `IY` の `PUSH` / `POP` を使う。P4-7 (c)） | 完了 |
| 4 | `DD` / `FD` と `DDCB` / `FDCB` | `IX` / `IY` の命令。**`ZEXDOC` が動き始め、67 件がすべて通った**（220〜230 秒。P4-7 (c)） | 完了 |
| 5 | 割り込み | `IM` `RETI` `RETN`、`LD A,I` など、受け付け（`EI` の直後の 1 命令の扱いを含む）、状態のフィールド、履歴、`runBatch` の待ち、UART からの配線。命令の表は、これですべて埋まった（`ED` は 58 個） | 完了 |
| 6 | UI | 割り込みと待ちの表示（`eiDelay` / `nmiPending` をどこに出すかを含む）、停止して待っている CPU の Step / Run、割り込みのサンプル。ステップ 5 で気づいた、割り込みが来ているときのブレークポイントの判定（P4-6 (f)）も、ここで決める（決定 8・9。P4-6 (g)） | 完了 |
| 7 | BASIC ROM | 候補の確認（結果を示して確定）、組み込み、テスト。Palo Alto Tiny BASIC 2.0 で確定した（決定 10・11。P4-8 (d)） | 完了 |
| 8 | 仕上げ | ブラウザでの確認（BASIC の対話、タイムトラベル、速度）、この文書とコードの突き合わせ。確認の中で見つかった、CPU が遅い状態で BASIC が 4MHz に届かない件への対応（逆アセンブルは見えている行だけを描く） | 完了 |

Codex のレビューは、ステップ 8 の後に、Phase 4 の全体を対象に受けた（指摘への対応は P4-13）。

**外から取り込むファイル**: ステップ 0 で `ZEXDOC` の 4 ファイルを取得した（確認を取ってから。P4-7 (a)）。ステップ 7 で BASIC のソースを取得するときも、取得の前に、ファイル名・入手元・大きさを示して確認を取る（ステップ 7 で、4 ファイルを確認を取ってから取得した。P4-12）。

**決定事項**（2026-12-14 に、案のとおり合意）

| # | 項目 | 決定 |
| :--- | :--- | :--- |
| 1 | 非公開の命令の範囲 | 公開されている命令のすべてと、`ZEXDOC` が検査する非公開の命令だけを実装する。それ以外の並びは、未実装で止まる。検査される命令は、ステップ 0 で実物から確かめた（`IXH` / `IXL` / `IYH` / `IYL` を使う命令、`SLL`、`DD` / `FD` つきの `LD r,r'`。P4-2 (b)） |
| 2 | `ZEXDOC` の置き方と走らせ方 | GPL v2 のバイナリとソースを `tests/fixtures/zexdoc/` に置く。検査の本体は既定の `npm run test` には入れず、`npm run test:zexdoc` で走らせる（P4-7） |
| 3 | BASIC ROM | 第 1 候補は Palo Alto Tiny BASIC（Z80 のニーモニックへ書き換えて載せる）。実物を確かめてから確定する。合わなければ BBC BASIC (Z80)（P4-8） |
| 4 | 割り込みの受け付けの見せ方 | 受け付けを 1 つのステップにする。`StepResult` に `'interrupt'` と割り込みの種類を足し、`CpuState` に 2 つのフィールドを足す（P4-6 (b)(c)） |
| 5 | `HALT` で待つあいだの連続実行 | 何も進めずに待つ（命令数・T ステート・`R`・履歴を動かさない）。Phase 2 の設計の「4 T ずつ進める」から変える（P4-6 (e)） |
| 6 | 割り込みの配線 | INT は UART の受信割り込みだけ。データバスは `0xFF` 固定。NMI は CPU に実装するが、ボードと UI には発生元を置かない（P4-6 (d)） |
| 7 | サンプルの追加 | 割り込みのサンプルを 1 本足す。ほかは足さない（P4-9） |
| 8 | 割り込みとブレークポイント | 次のステップが割り込みの受け付けなら、ブレークポイントで止まらない。処理から戻って、その番地の命令を実行する直前に 1 回だけ止まる（ステップ 6 で決めた。P4-6 (g)） |
| 9 | くり返す命令とブレークポイント | `LDIR` など 8 つの命令の行では、最初の 1 回の前だけ止まり、くり返しの途中では止まらない。途中で割り込まれたら、戻ってきたときにもう一度止まる（ステップ 6 で決めた。P4-6 (g)） |
| 10 | BASIC の版 | Palo Alto Tiny BASIC 2.0（Rauskolb の版。`tiny2.a80`）を載せる。1.0 は使わない（ステップ 7 で、実物を確かめた結果を示して決めた。2026-12-15。P4-8 (d)） |
| 11 | BASIC の RAM | 16KB（`0x4000`〜`0x7FFF`）を使う。作業用の変数とプログラムは `0x4000` から、変数と入力の場所は `0x7F00` から、スタックは `0x8000` から下（ステップ 7 で決めた。2026-12-15。P4-8 (d)） |

### P4-12. 実装の記録

ステップごとに、設計から変えた点と、確かめたことを書く。

#### ステップ 0: 土台

**作ったもの**

| ファイル | 内容 |
| :--- | :--- |
| `src/core/cpu/opcode-table.ts` | 表を、処理の型ごとに使えるようにした（`OpcodeTable<Handler>`。`DD CB d xx` の処理は `(cpu, address) => T ステート数`） |
| `src/core/cpu/instructions/index.ts` | `InstructionSet`（7 つの表の組）、`INSTRUCTION_SET`、`assertValidInstructionSet`。プレフィックスの 6 つの表は、まだ空 |
| `src/core/cpu/z80.ts` | 取り出しの流れ（`advancePrefixed`）、未実装の並びのバイト列、表の組を受け取る `options` |
| `src/core/cpu/instruction-info.ts` / `decode.ts` | 命令の情報（プレフィックスと変位に対応）と、バイト列から引く `decodeInstruction` |
| `src/assembler/disassembler.ts` | `decodeInstruction` を使う形にした。変位の表記（`(IX+0x05)` / `(IX-0x03)`）、未実装の並びの `DB` |
| `src/ui/model/` | 停止の文に、未実装の並びの全部を出す。入れ替えの判定を、バイト列から引く形にした |
| `tests/fixtures/zexdoc/`、`tests/zexdoc/`、`vitest.zexdoc.config.ts` | `ZEXDOC` のファイル、ハーネス、`npm run test:zexdoc` |

**設計から変えた点・設計に無かった点**

| 項目 | 内容 |
| :--- | :--- |
| プレフィックスなしの表の「印」 | 設計では、`main` の表の 4 つの場所に「次の表へ進む印」を置くとしていた。置かない形にした: `main` を引いて見つからなかったときにだけ、プレフィックスかどうかを調べる。プレフィックスなしの命令の経路に、判定が 1 つも増えない |
| 表の組を CPU に渡せる | 設計に無かった。命令を実装する前のステップ 0 で、取り出しの流れ（`R`、番地の計算、未実装のバイト数）を確かめるために、仮の命令の表を渡せるようにした。画面とボードは、既定の組だけを使う |
| `DD` / `FD` つきの `LD r,r'` | 設計では「実装しない」としていた並びの一部を、`ZEXDOC` が検査することが分かった。決定した範囲（`ZEXDOC` が検査する非公開の命令）に入るので、ステップ 4 で実装する（P4-2 (b)） |
| `StopNotice.opcode` → `bytes` | 画面の停止の知らせが持つ「未実装のオペコード」（1 バイト）を、バイト列に変えた。プレフィックスつきの並びを、文にそのまま出すため |
| `getInstructionInfo` の `operand` | 情報の形を変えた（`operand: 'none' \| 'n' \| 'nn' \| 'e'` → `operands: { symbol, offset }[]`）。記号が 2 つある命令（`LD (IX+d),n`）と、位置がプレフィックスの分だけずれる命令を表すため |
| `ZEXDOC` の所要時間 | ステップ 0 で測る予定だったが、測れなかった。検査の枠組みが `LDIR` を使うので、今は 67 件とも 50 命令で止まる。ステップ 3 で測る（P4-7 (c)） |

**確かめたこと**

* 型検査・lint・ビルド: 問題なし。テスト: 86 ファイル・3,963 件が通る（ステップ 0 の前は 82 ファイル・3,815 件）。
* `npm run test:zexdoc`: **67 件とも失敗する（今の時点では、そうなるのが正しい）。** どれも、あいさつを出力した後、`LDIR`（`ED B0`）で「未実装」として止まる。
* 速度: プレフィックスなしの命令だけのループで、ステップ 0 の前後を比べた（Node.js 24、2,000 万命令 × 5 回の中央値、2 回ずつ）。CPU だけ: 28.0〜28.3 ns → 28.1〜28.5 ns / 命令。ボードと履歴つき: 52.7〜53.1 ns → 53.0〜53.7 ns / 命令。差は、測るたびのばらつきの中。
* 変異チェック: 直した箇所をわざと壊した 76 通りを、テストがすべて検出する。はじめは 4 通りを見逃した。3 つは「バスに渡すアドレスを 16bit に収める」処理を外したもの（`MappedMemory` が自分で下位 16bit を取るので、気づけなかった）で、範囲の外のアドレスを例外にするバスでのテストを足した。1 つは、逆アセンブラの書式の中の、無くても結果が変わらない `continue` で、要らない形に書き直した。
* アセンブラ（`@asm80/core`）が、逆アセンブラの出す書式（`(IX+0x05)`、`(IX-0x80)`）と、非公開の命令（`LD IXH,n`、`ADD A,IXL`、`SLL B`）を受け付けることを、試して確かめた（ステップ 4 の往復テストの前提）。
* 実際のブラウザ（Chrome）: `DB 0xED,0xB0` を置いたプログラムで、逆アセンブルの行が `DB 0xED,0xB0`（未実装）、停止の文が「未実装の命令 0xED 0xB0 で停止（0x4001）」になる。今までのプログラム（`EXX` を含むループ）の Step・Run・Pause が変わらず動く。

**まだ確かめられていないこと**

* 取り出しの流れは、仮の命令でだけ確かめている（本物のプレフィックスの命令は、まだ 1 つも無い）。
* `(IX+d)` の表記は、手で作った命令の情報でだけ確かめている（アセンブラとの往復は、命令を足すステップ 4 で行う）。

#### ステップ 1: プレフィックスなしの残り（`RLCA` `RRCA` `RLA` `RRA` `DAA`）

**作ったもの**

| ファイル | 内容 |
| :--- | :--- |
| `src/core/cpu/alu.ts` | `rlca` / `rrca` / `rla` / `rra` / `daa`（フラグの決まりは 5.6） |
| `src/core/cpu/instructions/accumulator.ts` | 5 命令の登録（どれも 1 バイト、4 T ステート）。`A` と `F` を書き換える命令（`CPL` を含む 6 つ）を、一覧からまとめて登録する形にした |

プレフィックスなしの表は 250 命令になった。残る 6 つは、`DI` / `EI`（ステップ 5）と、プレフィックスの 4 つ（この表には登録しない）。

**設計から変えた点**: なし。

**確かめたこと**

* 型検査・lint・ビルド: 問題なし。テスト: 86 ファイル・4,013 件が通る（ステップ 0 の後は 3,963 件）。
* 演算: 5 つの関数を、全入力（A 256 通り × F 256 通り）で、別の書き方の参照実装と突き合わせた。回す 4 命令の参照実装は、8 つのビットを 1 つずつ置き直すもの。`DAA` の参照実装は、Z80 の動きをまとめた表（C・上の桁・H・下の桁の組み合わせから、足す値・補正後の C・補正後の H を引く）で、本体（条件から補正の値を組み立て、H は bit4 の変化から求める）とは別の書き方。
* `DAA` の意味: 0〜99 の 2 数のすべての組（と桁上がり・借り）について、`ADD` / `ADC` / `SUB` / `SBC` の後の `DAA` が、10 進の和・差と桁上がり・借りになること。`INC` / `DEC` の後でも 10 進の値になること。
* 命令: 状態の丸ごとの比較（変えるのは `A`・`F`・`PC`・`R` だけ）、T ステート、メモリと I/O に触れないこと。小さなプログラム（BCD の 2 桁・4 桁の足し算、引き算、`RLA` での 16bit の左シフト、`RRCA` 4 回での上位・下位の入れ替え）。
* 逆アセンブルとアセンブラの往復: 5 命令の表記（`RLCA` など）を、アセンブラが同じバイトに組み立てる（往復テストの対象が 245 → 250 オペコードに増えた）。
* 変異チェック: わざと壊した 60 通りを、テストがすべて検出する。
* 実際のブラウザ（Chrome）: `LD A,0x27` / `ADD A,0x15` / `DAA` で A が `3C` → `42` になり、続く `RLCA` / `RRCA` / `RLA` / `RRA` で `84` → `42` → `84` → `42` になる。逆アセンブルに 5 命令のニーモニックが出る。
* `npm run test:zexdoc`: まだ 67 件とも `LDIR` で止まる（ステップ 3 まで変わらない）。`<daa,cpl,scf,ccf>` と `<rlca,rrca,rla,rra>` の検査が通るかは、ステップ 3 以降で分かる。

#### ステップ 2: `CB`（ローテート・シフト、`BIT` / `RES` / `SET`）

**作ったもの**

| ファイル | 内容 |
| :--- | :--- |
| `src/core/cpu/alu.ts` | `rlc8` / `rrc8` / `rl8` / `rr8` / `sla8` / `sra8` / `sll8` / `srl8`、`bit8`、`res8` / `set8`（フラグの決まりは 5.6） |
| `src/core/cpu/instructions/rotate.ts`（新規） | `CB 00`–`CB 3F`: ローテート・シフト 8 種類 × オペランド 8 つ（`r` と `(HL)`） |
| `src/core/cpu/instructions/bit.ts`（新規） | `CB 40`–`CB FF`: `BIT` / `RES` / `SET` × ビット 8 つ × オペランド 8 つ |
| `src/core/cpu/instructions/index.ts` | `createCbOpcodeTable()`。表の組の `cb` に、256 命令が入る |

`CB` の表は 256 個すべてが埋まり、`CB xx` で止まる並びは無くなった。取り出しの流れ（`Z80Cpu`）・命令の情報・逆アセンブラ・UI は、ステップ 0 の枠組みのままで、変えていない（表に命令を足しただけで、実行も逆アセンブルもできる）。

**設計から変えた点**

* **`BIT b,(HL)` の非公開のフラグ 2 ビット（bit5 / bit3）は、実機と一致しない。** 実機は、CPU の中の、外から見えないレジスタの値を写す。その状態は持たない方針（P4-1 の「作らないもの」の MEMPTR）なので、`BIT b,r` と同じく、調べた値から写す。公開されているフラグと、`ZEXDOC` の判定には関係しない。
* T ステート・公開されているフラグ・オペコードの割り当ては、設計（P4-4・P4-5）のとおり。

**確かめたこと**

* 型検査・lint・ビルド: 問題なし。テスト: 89 ファイル・4,193 件が通る（ステップ 1 の後は 86 ファイル・4,013 件）。
* 演算: ローテート・シフトの 8 つの関数を、全入力（値 256 通り × F 256 通り）で、別の書き方の参照実装（8 つのビットを 1 つずつ置き直し、フラグを 1 つずつ真偽値で決める）と突き合わせた。`bit8` は、ビット 8 通り × 値 256 通り × F 256 通りのすべて。`res8` / `set8` は、ビット 8 通り × 値 256 通りのすべて。ほかに、シフトが 2 倍・1/2 の計算になること（`SRA` は負の数でも小さい側へ丸める）、`RLC` と `RRC`・`RL` と `RR` が互いの逆であること、`RLC A` と `RLCA` は値と C が同じで S・Z・P/V の決め方だけが違うこと。
* 命令: 256 個のニーモニックを、式を使わずに並べて書いた表と突き合わせた。256 個のそれぞれについて、長さ（2 バイト）、T ステート（`r` は 8、`(HL)` は 15、`BIT b,(HL)` だけ 12）、`R` が 2 進むこと（bit7 は変えない）、変わる状態がニーモニックのとおりのものだけであること、メモリを読む・書く命令がニーモニックのとおりであること、アクセスの数（2〜4 回で、記録の上限 8 回に収まる）、状態が幅からはみ出さないこと（`CB` と次のバイトのあいだで `0xFFFF` をまたぐ場合を含む）。
* 配線: ローテート・シフトは 8 種類 × 7 レジスタと `(HL)`、`BIT` / `RES` / `SET` は 8 ビット × 7 レジスタと `(HL)` を、状態の丸ごとの比較で確かめた。`(HL)` が ROM を指すときは、メモリは変わらず `rom-protected` が記録され、フラグは計算結果どおりになる。
* 逆アセンブルとアセンブラの往復: 256 命令のすべて（非公開の `SLL` を含む）を、アセンブラが同じバイトに組み立てる。表記は、プレフィックスなしの命令のどれとも重ならない。
* 変異チェック: わざと壊した 114 通りを、テストがすべて検出する。最初は 4 通りを見逃した（左へ回す・ずらす 4 つの関数で、入力の `& 0xFF` を外したもの）。「下位 8bit だけを使う」テストの入力が bit7 の立った値だけだったためで、bit7 が 0 で上位にごみのある値（`0x100`、`0x17F`）を足して、検出するようにした。
* 実際のブラウザ（Chrome）: `LD B,0x81` / `RLC B` / `SLA B` / `SET 7,B` で B が `81` → `03` → `06` → `86` になる。`(HL)` の形（`SRL (HL)` / `RES 0,(HL)` / `SLL (HL)` / `BIT 0,(HL)`）のあとの F が `18`、12 命令で 120 T ステート、`R` が 20（`CB` の命令は 2 ずつ）。逆アセンブルに `CB` の命令のニーモニックが出る。Step Back で、フラグが 1 命令ずつ前の値（`18` → `08` → `01`）へ戻る。
* `npm run test:zexdoc`: まだ 67 件とも `LDIR` で止まる（ステップ 3 まで変わらない）。このステップの命令の検査（`shf/rot <b,c,d,e,h,l,(hl),a>`、`bit n,<b,c,d,e,h,l,(hl),a>`、`<set,res> n,<bcdehl(hl)a>`）が通るかは、ステップ 3 以降で分かる。

**既存のテストで変えたもの**: 「`CB xx` は未実装で止まる」ことを前提にしていた 8 件。止まる並びの例を、`CB 00` から `ED 00`（`ED` の表に、最後まで命令が入らない場所）へ変えた。

#### ステップ 3: `ED`（16bit の演算と転送、`NEG`、`RLD` / `RRD`、入出力、ブロック命令）と `DI` / `EI`

**作ったもの**

| ファイル | 内容 |
| :--- | :--- |
| `src/core/cpu/alu.ts` | `adc16` / `sbc16`、`neg8`、`in8Flags`、`rld` / `rrd`、`blockTransferFlags` / `blockCompareFlags` / `blockIoFlags`（フラグの決まりは 5.6） |
| `src/core/cpu/instructions/block.ts`（新規） | ブロック命令 16 個（`ED A0`–`A3`、`A8`–`AB`、`B0`–`B3`、`B8`–`BB`）。転送・比較・入力・出力の「1 回ぶん」を 4 つの関数にし、向き（増やす・減らす）とくり返しは、登録のループで組み合わせる |
| `src/core/cpu/instructions/arithmetic16.ts` | `ADC HL,ss` / `SBC HL,ss`（8 個） |
| `src/core/cpu/instructions/load16.ts` | `LD (nn),dd` / `LD dd,(nn)`（8 個。`HL` の長い形 `ED 63` / `ED 6B` を含む） |
| `src/core/cpu/instructions/io.ts` | `IN r,(C)` / `OUT (C),r`（14 個） |
| `src/core/cpu/instructions/accumulator.ts` | `NEG` |
| `src/core/cpu/instructions/rotate.ts` | `RLD` / `RRD` |
| `src/core/cpu/instructions/interrupt.ts`（新規） | `DI` / `EI`（`IFF1` / `IFF2` を書き換えるだけ） |
| `src/core/cpu/instructions/index.ts` | `createEdOpcodeTable()`。表の組の `ed` に 49 命令が入る。プレフィックスなしの表は 252 命令になり、残りはプレフィックスの 4 つだけ |

`ED` の表で空いているのは、ステップ 5 で入る 9 個（`IM 0/1/2`、`RETI`、`RETN`、`LD A,I` / `LD A,R` / `LD I,A` / `LD R,A`）と、実装しない並び（P4-2 (b)）。取り出しの流れ（`Z80Cpu`）・命令の情報・逆アセンブラ・UI は、今回も変えていない。

**設計から変えた点**

* **`DI` / `EI` を、ステップ 5 から前倒しした。** `ZEXDOC` の枠組みが、1 回の条件ごとに `DI` … `EI` で命令を囲むので、これが無いとどの検査も始まらない。入れたのは「`IFF1` / `IFF2` を書き換える」だけで、割り込みの受け付けと「`EI` の直後の 1 命令は受け付けない」決まりは、予定どおりステップ 5 で入れる（受け付けが無いあいだは、`IFF` の値は表示が変わるだけで、動きには影響しない）。
* **`ZEXDOC` は、このステップでは動かない。** 設計（P4-7・P4-11）では「`ED` を足せば動き始める」としていたが、枠組みは `PUSH` / `POP IX`・`IY` も使う（`zexdoc.z80` の検査の本体で、命令の前後にレジスタを全部積み下ろしする）。`npm run test:zexdoc` は、67 件とも `FD E1`（`POP IY`）で止まる。動き始めるのはステップ 4 から（P4-7 (c)、P4-11 の表を直した）。
* **代わりに、手元で確かめた**（コミットには入れていない）: 既定の表に、`PUSH` / `POP IX`・`IY` の 4 命令だけを仮に足した表で、67 件を 1 件ずつ走らせた。**41 件が通り、誤りの報告は 0 件、残りの 26 件は `DD` / `FD` / `DDCB` / `FDCB` の命令を検査するもの**（その命令に出会って「未実装」で止まる。ステップ 4 の対象）。通った 41 件には、ステップ 1（`<daa,cpl,scf,ccf>`、`<rlca,rrca,rla,rra>`）、ステップ 2（`shf/rot <b,c,d,e,h,l,(hl),a>`、`bit n,<…>`、`<set,res> n,<…>`）、ステップ 3（`<adc,sbc> hl,<bc,de,hl,sp>`、`ld <bc,de>,(nnnn)` ほか 16bit の転送、`neg`、`<rrd,rld>`、`ldi<r>` / `ldd<r>`、`cpi<r>` / `cpd<r>`）の検査がすべて入っている。所要時間は 41 件で約 145 秒（約 35 億命令）。
* **`HL` の長い形（`ED 63` = `LD (nn),HL`、`ED 6B` = `LD HL,(nn)`）を実装した。** マニュアルの `LD (nn),dd` / `LD dd,(nn)` の表に `HL` が載っている、公開されている命令。動きは短い形（`22` / `2A`）と同じで、長さ（4 バイト）と T ステート（20）だけが違う。ニーモニックが短い形と同じになるので、逆アセンブルした結果をアセンブルし直すと、短い形になる（バイト列は戻らないが、動きは同じ。命令の表の中で、ニーモニックが重なるのはこの 2 組だけ）。
* **ブロック転送・比較の非公開のフラグ 2 ビット（bit5 / bit3）は、実機の決まりに合わせた**（5.6）。追加の状態が要らないので、方針（P4-4）の範囲に入る。`ZEXDOC` はこの 2 ビットを見ないので、決まりは一般に知られている内容を実装したもので、第三者の検査では確かめられていない。
* **プレフィックスなしの 1 バイトで「未実装」になるものが無くなった。** テストの「未実装で止まるバイト列」の例は、2 バイトの `ED 00` にそろえた（`tests/helpers/machine.ts` の `UNIMPLEMENTED_BYTES`）。取り出しの流れのテストで使う仮の命令の表（`tests/helpers/fake-instruction-set.ts`）は、「表に無い 1 バイト」を確かめ続けるために、`F3` / `FB` を抜いた表にした。
* T ステート・公開されているフラグ・オペコードの割り当ては、設計（P4-4・P4-5）のとおり。

**くり返す命令とブレークポイント**（設計どおりの動きだが、気づいた点）

くり返す形（`LDIR` など）は、1 回のステップで 1 回ぶんだけ進み、続けるあいだは `PC` が命令の先頭へ戻る（P4-4）。そのため、**`LDIR` の行に置いたブレークポイントは、くり返しのたびに止まる**（Run で再開すると、1 バイト写して、また同じ行で止まる）。今のブレークポイントの決まり（「これから実行する命令の `PC` と照合する」）のままで、テストにもこの動きを書いた。「1 回止まったら、その命令が終わるまで止まらない」ほうが使いやすいかどうかは、UI を触るステップ 6 で決めたい。→ ステップ 6 で「最初の 1 回の前だけ止まる」と決めた（P4-6 (g)）。テストも書き換えた。

**確かめたこと**

* 型検査・lint・ビルド: 問題なし。テスト: 94 ファイル・4,401 件が通る（ステップ 2 の後は 89 ファイル・4,193 件）。
* 演算: `adc16` / `sbc16` は、境界の値どうしの全部の組と、無作為の 20,000 組を、別の書き方の参照実装（1 ビットずつの桁上げ・借りの計算）と突き合わせた。足して引くと元に戻ること。`neg8` は全入力。`rld` / `rrd` は、A 256 通り × `(HL)` 256 通り（F は 2 通り）のすべてと、互いが逆であること、マニュアルの例。`in8Flags` と、ブロック命令の 3 つのフラグの関数は、手で計算した値と、別の書き方の式。
* 命令: `ED` の 256 個を、式を使わずに並べて書いた表（49 個と、空き）と突き合わせた。49 個のそれぞれについて、長さ（2 または 4 バイト）、T ステート、`R` が 2 進むこと、変わる状態が表に書いたものだけであること（逆に、書いたものが実際に変わること）、I/O を使う命令とポート番号（`C`）、アクセスの数（2〜6 回）、状態・番地・書く値が幅からはみ出さないこと（命令が `0xFFFF` をまたぐ場合を含む）。空いている 207 個は、どれも何も変えずに「未実装」で止まる。
* 命令の動き: 16bit の演算は、手で計算した値と、4 つのレジスタ × キャリーの配線、32bit の加算と 16bit の比較のプログラム。16bit の転送は、4 つのレジスタ、リトルエンディアン、`nn` = `0xFFFF` の一周、ROM と RAM の境界。入出力は、7 つのレジスタ、ポート番号が `C` だけで決まること、`IN A,(n)` と違って Z が立つこと。ブロック命令は、16 個のそれぞれをマニュアルの例で確かめ、くり返す形は 1 回ぶんごとの状態・T ステート（21、最後だけ 16）・`PC`、`BC` = 0 から始めたときの 65,536 回、一致で止まる・使い切って止まる、重なる領域、ROM への転送、命令が `0xFFFF` をまたぐ場合、自分自身を書き換える場合。
* ボードの上で: `LDIR` の途中で Step Back すると、1 バイトぶんだけ戻り、進め直すと同じところへ着く。
* 逆アセンブルとアセンブラの往復: 49 個のうち、`HL` の長い形の 2 個を除く 47 個（`nn` の値を変えて 95 命令）を、アセンブラが同じバイトに組み立てる。長い形の 2 個は、短い形になることを確かめた。
* 変異チェック: わざと壊した 232 通りのうち、227 通りをテストが検出した。見逃した 5 通りのうち 3 通りは、テストの入力が足りなかった（`sbc16` の引く数、`blockTransferFlags` の `BC`、`blockIoFlags` の F に、幅を越えた値を渡す場合）ので、テストを足した。残りの 2 通りは、`rld` / `rrd` で A を先に `& 0xFF` していた行を外すもので、結果が変わらない（その後で必ず `& 0xF0` / `& 0x0F` を取っている）。余分な行だったので、コードから取り除いた。直した後は 230 通りで、見逃しは無い（直した箇所に関わる 17 通りを走らせ直した。ほかの 213 通りは、最初の実行で検出済み）。
* 実際のブラウザ（Chrome）: `DI`、`LDIR`（4 バイト）、`SBC HL,DE`、`LD (nn),HL` / `LD BC,(nn)`、`NEG`、`OUT (C),A`、`IN B,(C)`、`EI` を並べたプログラムを Step で進めた。`LDIR` は 1 回の Step で 1 バイトずつ進み（`BC` が `0004` → `0000`、実行位置は同じ行のまま、最後の 1 回で次の行へ）、`SBC HL,DE` で HL が `1000`・F が `02`、`NEG` で A が `FF`・F が `BB`、`OUT (C),A` で LED が全部点き、`IN B,(C)` で F が `45`、`EI` で `IFF1` / `IFF2` の表示が 1 になる。22 命令で 249 T ステート、`R` は `1F`。Step Back を 16 回押すと `LDIR` の途中（2 バイト写したところ）へ戻る。逆アセンブルに、どの命令のニーモニックも出る。
* `npm run test:zexdoc`: 67 件とも `FD E1`（`POP IY`）で止まる（上の「設計から変えた点」）。

**既存のテストで変えたもの**

* 「`ED B0`（`LDIR`）は未実装で止まる」ことを前提にしていた 8 件。止まる例を `ED 00` へ、ソースから作る例を `IN F,(C)`（アセンブラは `ED 70` を出すが、実装しない命令）へ変えた。
* 「`F3`（`DI`）は未実装で止まる」ことを前提にしていた 36 件。止まる例を `ED 00` へ変えた（1 バイトから 2 バイトになるので、番地やバイト数の期待値も直した）。
* 命令の数を数えているテスト（プレフィックスなしの表が 250 → 252、未実装が 6 → 4、往復の対象が 580 命令）。

#### ステップ 4: `DD` / `FD`（`IX` / `IY` の命令）と `DD CB` / `FD CB`

**作ったもの**

| ファイル | 内容 |
| :--- | :--- |
| `src/core/cpu/instructions/operands.ts` | `IndexRegister`（`IX` / `IY` の全体・上位・下位の読み書き）と `INDEX_IX` / `INDEX_IY`、`indexedRegister8`（`H` → `IXH`、`L` → `IXL` の読み替え）、`operands16Of`（`ADD IX,pp` の `pp`）、`fetchIndexedAddress`（変位を取り出して `IX + d` を作る） |
| `src/core/cpu/alu.ts` | `bit8Indexed`（`BIT b,(IX+d)` のフラグ。5.6） |
| `src/core/cpu/instructions/load8.ts` | `registerLoad8Indexed`: `LD r,(IX+d)` / `LD (IX+d),r` / `LD (IX+d),n`、`IXH` / `IXL` を使う `LD`、プレフィックスが働かない `LD r,r'`（表 1 つにつき 66 個） |
| `src/core/cpu/instructions/arithmetic8.ts` | `registerArithmetic8Indexed`: A と `(IX+d)` / `IXH` / `IXL` の演算、`INC` / `DEC`（30 個） |
| `src/core/cpu/instructions/arithmetic16.ts` | `registerArithmetic16Indexed`: `ADD IX,pp`、`INC IX` / `DEC IX`（6 個） |
| `src/core/cpu/instructions/load16.ts` | `registerLoad16Indexed`: `LD IX,nn` / `LD IX,(nn)` / `LD (nn),IX` / `LD SP,IX`、`PUSH IX` / `POP IX`（6 個） |
| `src/core/cpu/instructions/exchange.ts`、`jump.ts` | `EX (SP),IX`、`JP (IX)` |
| `src/core/cpu/instructions/rotate.ts`、`bit.ts` | `registerRotateShiftIndexed`（8 個。`SLL` を含む）、`registerBitIndexed`（24 個） |
| `src/core/cpu/instructions/index.ts` | `createIndexOpcodeTable(index)`（110 個）と `createIndexBitOpcodeTable(index)`（32 個）。`IX` と `IY` で 1 回ずつ呼び、表の組の `dd` / `fd` / `ddcb` / `fdcb` に入れる |

これで、命令の表に残っているのは、`ED` の割り込みまわりの 9 個（ステップ 5）だけになった。取り出しの流れ（`Z80Cpu`）・命令の情報・逆アセンブラ・UI は、今回も変えていない（ステップ 0 で作った枠組みに、命令を入れただけ）。

**設計から変えた点**

* **登録の関数を、プレフィックスなしのものと分けた。** 設計（P4-3 (a)）では「`HL` の組を引数に取る 1 つの関数で、3 つの表を作る」としていた。`DD` / `FD` の表に入るのは読み替えが起きるオペコードだけで、長さ・T ステート・`H` / `L` を読み替えるかどうかが命令ごとに違うので、関数を分け、プレフィックスなしの登録には手を入れなかった（P4-3 (a) を直した）。`DD` と `FD` の表を、同じ関数をレジスタを替えて 2 回呼んで作る点は、設計のとおり。
* **`BIT b,(IX+d)` の非公開のフラグ 2 ビット（bit5 / bit3）は、実機の決まりに合わせた**（調べた番地の上位バイトから写す。5.6）。追加の状態が要らないので、方針（P4-4）の範囲に入る。`BIT b,(HL)` は、今までどおり一致しない（外から見えないレジスタの値が要る）。`ZEXDOC` はこの 2 ビットを見ないので、第三者の検査では確かめられていない。
* **プレフィックスが働かない `LD r,r'` は 25 個**（設計の「24 個」は数え違い。P4-2 (b) を直した）。逆アセンブルの表記がプレフィックスなしの命令と同じになる（`DD 41` も `41` も `LD B,C`）ので、アセンブルし直すと 1 バイトの形になる。
* **半分のレジスタどうしの `LD`（`LD IXH,IXL` など、表 1 つにつき 4 個）は、アセンブラ（`@asm80/core`）がエラーにする。** `ZEXDOC` が検査する命令なので、CPU には実装した。逆アセンブルはできるが、その表記をアセンブルし直すことはできない（往復テストでは、この 4 個を「アセンブラが受け付けない」ことのテストに分けた）。
* T ステート・公開されているフラグ・オペコードの割り当ては、設計（P4-2・P4-5）のとおり。`DD` / `FD` の後に `HL` を使わない命令が来る並び（`DD 00` など）、プレフィックスが続く並び（`DD DD`、`DD ED` など）、`DD 76`、`DD CB` / `FD CB` の、結果をレジスタにも入れる形は、設計のとおり未実装で止まる。

**確かめたこと**

* 型検査・lint・ビルド: 問題なし。テスト: 98 ファイル・4,603 件が通る（ステップ 3 の後は 94 ファイル・4,401 件）。
* **`npm run test:zexdoc`: 67 件がすべて通る**（2 回走らせて、222 秒と 232 秒）。`IX` / `IY` の検査 26 件（`aluop a,(<ix,iy>+1)`、`aluop a,<ixh,ixl,iyh,iyl>`、`ld <bcdexya>,<bcdexya>`、`shf/rot (<ix,iy>+1)`、`bit n,(<ix,iy>+1)` など）と、ステップ 1〜3 の命令の検査 41 件。
* 演算: `bit8Indexed` は、公開されているフラグが `bit8` と同じこと（ビット 8 通り × 値 256 通り × F 3 通り × 番地 3 通り）と、bit5 / bit3 が番地の上位バイトと一致すること（ビット 8 通り × 値 256 通り × 上位バイト 256 通りのすべて）。`operands.ts` の読み書きは、単体で: 上位・下位の半分だけが変わること、幅を越えた値を捨てること、`fetchIndexedAddress` の符号と 16bit の一周。
* 命令の表: `DD` の 256 個を、式を使わずに並べて書いた表（110 個と、空き）と突き合わせた（`FD` は、同じ表の `IX` を `IY` に読み替えたもの）。110 個のそれぞれについて、長さ（2〜4 バイト）、T ステート、`R` が 2 進むこと、変わる状態が表に書いたものだけであること、メモリのアクセスが `IX + d` だけであること、アクセスの数（最大 6 回）、状態・番地・書く値が幅からはみ出さないこと。空いている並び（145 個）とプレフィックスが続く並びは、何も変えずに「未実装」で止まる。`DD CB` / `FD CB` も同じに、32 個と、空いている 224 個（4 バイトの未実装）を確かめた。変位は `00` `05` `7F` `80` `FF`、番地の一周、命令が `0xFFFF` をまたぐ場合を含む。
* **プレフィックスなしの命令との突き合わせ**: `DD` / `FD` の命令は、もとの命令の `HL` を `IX` に読み替えたものなので、すでに確かめてあるプレフィックスなしの命令を「正解」にして比べた。メモリを使わない 85 個は、`IX` に入れた値が `HL` の役をすること・本物の `HL` が変わらないこと・T ステートが 4 多いこと。メモリを使う 25 個は、変位 0 と、`01` `7F` `80` `FF` で、結果と書き込みが一致すること。`DD CB` / `FD CB` の 32 個は、`CB` の `(HL)` の命令と、値 256 通り × F 2 通り × 変位 3 通りで一致すること（T ステートは 8 多い）。
* 命令の動き: マニュアルの例（`LD B,(IX+19h)`、`ADD IX,BC`、`RLC (IX+2)`、`BIT 6,(IX+4)` など）と、手で計算した値。変位の符号（`7F` は +127、`80` は −128）、番地の一周、`(IX+d)` を使う命令の `H` / `L` が読み替わらないこと、`LD (IX+d),n` の取り出しの順（変位が先）、`INC IXL` の桁上がりが `IXH` へ伝わらないこと（`INC IX` との違い）、`PUSH` / `POP` と `EX (SP),IX` のバイトの順とアクセスの順、ROM への書き込み、`IX` と `IY` が互いに影響しないこと。小さなプログラム（配列の合計、構造体のフィールドの読み書き、`JP (IX)` での飛び先の表）。
* ボードの上で: `IX` の命令（`LD IX,nn`、`LD (IX+5),n`、`RLC (IX+5)`、`INC IX`）をまたいで Step Back すると、`IX` とメモリが元に戻り、進め直すと同じところへ着く。
* 逆アセンブルとアセンブラの往復: `DD` / `FD` の 110 個のうち 81 個（変位と即値を変えて 300 命令）と、`DD CB` / `FD CB` の 32 個の全部（変位を変えて 224 命令）を、アセンブラが同じバイトに組み立てる（非公開の `IXH` / `IXL` の命令と `SLL (IX+d)` を含む）。残りの 29 個は、上の「設計から変えた点」の 25 個（1 バイトの形になる）と 4 個（アセンブラが受け付けない）で、それぞれ、そうなることを確かめた。逆アセンブラの書式（`LD A,(IX+0x05)`、`LD (IY-0x03),0x12`、`BIT 7,(IY-0x01)`）は、個別にも確かめた。
* 変異チェック: わざと壊した 134 通り（このステップで足したコードと、ステップ 0 で作った `DD CB` / `FD CB` の取り出しの流れ）のうち、133 通りをテストが検出した。見逃した 1 通りは、`IXH` を読む式（`(IX >> 8) & 0xFF`）の `& 0xFF` を外すもので、結果が変わらない（`IX` は、状態の決まりで常に 16bit に収まっている）。上位バイトを取り出す決まった書き方なので、コードはそのままにした。
* 実際のブラウザ（Chrome）: `LD IX,nn`、`LD A,(IX+1)`、`ADD A,(IX+2)`、`LD (IX-1),A`、`INC (IX+0)`、`ADD IX,BC`、`PUSH IX` / `POP IY`、`BIT 7,(IY+1)`、`SET 0,(IX+1)`、`JP (IX)`、`LD A,IYL` を並べたプログラムを Step で進めた。1 命令ごとに、レジスタ・フラグ・累計が手で計算した値と合う（`ADD A,(IX+2)` で A が `55`、`ADD IX,BC` で IX が `4036`、`POP IY` で IY が `4036`、`BIT` で F が `90`、`SET` の後の値を LED に出して `81`、`JP (IX)` で `HALT` を飛び越え、`LD A,IYL` で A が `36`）。18 命令で 265 T ステート、`R` は `20`。`LD (IX-1),A` で書いた `55` がメモリに入っている。Step Back を 8 回押すと `BIT` の手前へ戻り、「最新へ」で元の位置に戻る。逆アセンブルに、どの命令も変位つきの表記（`LD (IX-0x01),A`、`BIT 7,(IY+0x01)`）で出る。エラーの表示も、横のはみ出しも無い。

**既存のテストで変えたもの**

* 「`DD` / `FD` の先は、どれも未実装で止まる」ことを前提にしていたテスト。止まる例を、`DD 7E 05` / `DD 21` から `DD 00`（読み替えの起きない並び）へ、`DD CB 05 06` から `DD CB 05 00`（結果をレジスタにも入れる形）へ変えた（逆アセンブラ、CPU、往復、UI の止まった理由の文のテスト）。
* `CB` の表のテストのうち、「ほかの表に同じ命令が無い」ことを見ていたもの。`DD CB` / `FD CB` に `(IX+d)` の形が入ったので、`CB` のニーモニックそのもの（`RLC B`、`BIT 0,(HL)` など）が、ほかの 6 つの表に無いことを見る形にした。


#### ステップ 5: 割り込み（`IM` / `RETI` / `RETN` / `LD A,I` など、INT と NMI の受け付け、UART からの配線）

**作ったもの**

| ファイル | 内容 |
| :--- | :--- |
| `src/core/bus/types.ts` | `InterruptSource`（INT の線と、データバスの値。P4-6 (a)） |
| `src/core/cpu/state.ts` | `CpuState` に `eiDelay` / `nmiPending`（26 → 28 フィールド。詰めた状態も 28 個）。表示名は `EI delay` / `NMI pending` |
| `src/core/cpu/step-result.ts`、`step-trace.ts` | `StepStatus` に `'interrupt'`、`StepResult.interrupt`（`'INT'` / `'NMI'` / undefined）、`InterruptKind` |
| `src/core/cpu/alu.ts` | `loadIRFlags`（`LD A,I` / `LD A,R` のフラグ。5.6） |
| `src/core/cpu/instructions/interrupt.ts` | `EI` が `eiDelay` を立てる。`registerInterruptEd`: `IM 0/1/2`（8 T）、`RETN`（14 T。`IFF2` を `IFF1` へ戻す）、`RETI`（14 T。`RET` と同じ）、`LD I,A` / `LD R,A`（9 T。フラグは変えない。`R` は 8 ビットすべてを書く）、`LD A,I` / `LD A,R`（9 T） |
| `src/core/cpu/instructions/index.ts` | `ED` の表に 9 個を足して 58 個。**これで、命令の表はすべて埋まった**（`main` 252、`cb` 256、`ed` 58、`dd` / `fd` 110、`ddcb` / `fdcb` 32） |
| `src/core/cpu/z80.ts` | `advance()` の 1 の段（NMI → INT の順に受け付ける）、`acceptNmi` / `acceptInt`、`requestNmi()`、`interruptPending`、`iff1`、`Z80CpuOptions.interrupts` |
| `src/core/history/history.ts` | 記録の種類に、INT の受け付けと NMI の受け付けを足した（4 種類）。`resultAt` が `'interrupt'` と種類を組み立てる |
| `src/core/devices/uart.ts` | `interruptRequested`（許可 かつ 受信 FIFO が空でない） |
| `src/core/board/board.ts` | CPU に INT の線（UART の受信割り込み）をつなぐ。`INTERRUPT_BUS_VALUE`（`0xFF`） |
| `src/core/board/run.ts` | `StopReason` に `'waiting'`。停止していて、受け付けられる割り込みが来ていれば、受け付けて続ける。来ていなければ、進めずに `'waiting'`（`IFF1` = 1）か `'halted'`（`IFF1` = 0）で戻る |
| `src/ui/model/run-scheduler.ts` | `'waiting'` を「続ける」として扱う（型を合わせるための最小の変更。表示はステップ 6） |

**設計から変えた点**

* 設計（P4-6 (a)〜(e)）から変えた点は無い。設計に書いていなかった細部（`eiDelay` を消す時、未実装で止まったときに元へ戻すこと、`requestNmi()` と履歴、`IM 0` / `IM 2` の細部、スケジューラの扱い）と、UI がステップ 6 までどういう状態か、変更の前後の速度は、P4-6 (f) に書いた。
* **ブレークポイントについて、決めていなかった場合が 1 つ見つかった**（割り込みが来ているときに、戻り先の番地にブレークポイントがあると、同じ場所で 2 回止まる。P4-6 (f)）。合意した「判定は変えない」のままにして、今の動きをテストに書いた。ステップ 6 で決める。→ ステップ 6 で決めた（P4-6 (g)）。
* 計画（P4-11）に無かった読み出し口を 1 つ足した: `Z80Cpu.iff1`（`runBatch` が、状態を複製せずに「待ち」と「停止」を見分けるため）。
* **受け付けの処理は、`interrupts.ts` に分けず、`Z80Cpu`（`z80.ts`）の非公開メソッドにした**（設計のファイルの一覧（P4-3 (f)）では、新しいファイルに分けるとしていた）。`advance()` の中で、状態・記録（`StepTrace`）・`R` の進め方を直接扱う 60 行ほどで、分けると、それらを外へ見せる口が要るため。P4-3 (f) を直した。

**確かめたこと**

* 型検査・lint・ビルド: 問題なし。テスト: 100 ファイル・4,741 件が通る（ステップ 4 の後は 98 ファイル・4,603 件）。
* **`npm run test:zexdoc`: 67 件がすべて通る**（244 秒）。`ZEXDOC` のハーネスには INT の線をつないでいないので、割り込みの受け付けは起きない（`DI` / `EI` と `eiDelay` の書き込みは通る）。
* 命令（`tests/core/cpu/instructions/interrupt.test.ts`、`ed-coverage.test.ts`）: 9 個のそれぞれについて、長さ・T ステート・`R` が 2 進むこと・変わる状態が表に書いたものだけであること。`IM n` は 3 つのモードの間の全部の移り変わり、`RETN` は `IFF1` / `IFF2` の 4 通り（`IFF2` は変わらない）、`RETI` は `IFF` を変えないこと、`LD R,A` は bit7 を含めて書くこと（直後の命令で下位 7 ビットだけが進む）、`LD A,R` は、この命令の 2 回の取り出しで進んだ後の値を読むこと。`loadIRFlags` は、値 256 通り × `IFF2` 2 通り × F 256 通りを、定義どおりに書いた参照と突き合わせた。`ED` の 256 個のうち、命令は 58 個、残り 198 個は未実装で止まる（マニュアルに無い写し 18 個を、名前を挙げて確かめた）。
* 受け付け（`tests/core/cpu/interrupts.test.ts`。テストから上げ下げできる線を CPU につないだ）:
  * `IM 1`: `StepResult` の全部（`status`・種類・`pc`・空の `bytes`・13 T・状態の変化 5 つ・スタックへの 2 回の書き込みと順序）。`IM 0`: `RST p` の 8 通りと、`RST` でない値 12 通り（1 ビット違いを含む）、下位 8bit だけを使うこと。`IM 2`: 表の番地と読む順、`0xFFFF` をまたぐ表、bit0 を丸めないこと、積んだ場所と表が重なる場合、19 T。
  * 受け付けない場合: `IFF1` = 0（線を読まないことも）、線が無効、線をつないでいない CPU、受け付ける前に線が下がった場合、受け付けた後（`IFF1` が 0 なので 1 回だけ）。
  * `EI` の直後: 次の 1 命令の後で受け付ける（そのあいだ線を読まない）。`EI` / `RETI` で戻り先の命令より先に受け付けないこと（スタックが深くならない）、`EI` が続く場合、`EI` / `DI`、`EI` / `HALT`、`EI` の次が未実装の並び（1・2・4 バイト。`eiDelay` を含めて何も変わらない）、プレフィックスつきの命令でも `eiDelay` が消えること。
  * `HALT`: 停止中に受け付けると解除され、積む戻り先は `HALT` の次の命令。`IFF1` = 0 なら起きない。
  * NMI: `requestNmi()` は控えるだけ（直前の命令の記録は無効になる）。`StepResult` の全部（11 T、`IFF2` は変わらない）。`IFF1` / `IFF2` の 4 通り、3 つの割り込みモード（表は読まない）、何度呼んでも 1 回、`EI` の直後でも受け付けること、停止中（`IFF1` = 0）からも起きること、INT と同時なら NMI が先で INT は `RETN` の後、`reset()` で控えが消えること。
  * 境界: `R` の bit7 が変わらないこと、戻り先の上位・下位、`SP` が `0x0000` をまたぐ場合、スタックが ROM の場合（書けないが、受け付けはする）、フラグとほかのレジスタが変わらないこと。`interruptPending` は、状態 6 つ（`IFF1`・`eiDelay`・`nmiPending`・`halted`・線・線の有無）の 64 通りすべてで、「次のステップが受け付けになる」ことと一致し、読んでも何も変わらない。
  * 小さなプログラム: 主ループがカウンタを進め、割り込みが別のカウンタを進める（400 ステップで 8 回。命令数の内訳まで一致）。`IM 2` で表から引いた処理が動く。
* UART（`uart.test.ts`）: `interruptRequested` の真偽の全部の場合（許可と FIFO）、Break（`0x03` が入れば要求になる。フラグだけでは、ならない）、読んでも状態が変わらず変化も届けないこと、`reset`、変化の undo / redo に合わせて上がり下がりすること。
* ボード（`tests/core/board/interrupts.test.ts`。割り込みで動くエコーのプログラム）: `IM 0` / `IM 1` / `IM 2` での受信割り込み（`StepResult` の全部、バスの値 `0xFF`）、許可していなければ割り込まないこと、Reset。`runBatch`: 待ちに入ること、待っているあいだ何も進まないこと（命令数・T ステート・`R`・履歴。上限 0 でも）、Step は停止中の 1 サイクルを進めること、文字が届くと起きて 12 命令・115 T ステートでまた待つこと、まとめて届いた 5 文字（1 文字ずつ割り込み、スタックは 4 バイトまで）、Ctrl+C（処理が `EI` せずに戻ると `'halted'`）、`DI` のままの `HALT`、実行中の受け付け、上限（受け付けは 1 命令・13 T）とブレークポイント。
* 履歴: 受け付けは 1 件の記録で、`resultAt` は実行したときの結果と同じ。1 つずつ戻る・でたらめな順に移る・過去の位置から Step と連続実行で進める（記録を当てるので、UART の出力は 2 度出ない）、のどれでも、その位置の状態（CPU・スタック・UART・LED・割り込みが来ているか・累計）に一致する。待っているあいだに入った文字は直前の記録に付く。過去の位置で文字が入ると、先の記録を捨てて新しい入力で進む。記録を切っている場合、履歴がいっぱいで古い記録が捨てられた場合。NMI（最新の位置で控えた場合に、戻ると控えも戻ること）。
* スケジューラと `Workbench`（偽の時計）: `'waiting'` のフレームでは止まらず、実行役を 1 回だけ呼ぶ（3 つの速度の種類で）。待っていた時間のぶんを後でまとめて実行しない。割り込みで動くエコーを本物のアセンブラで組み立て、待ち → 文字を打つ → 送り返す、が連続実行のまま動く。
* 逆アセンブルとアセンブラの往復: `ED` の 58 個のうち、`HL` の長い形の 2 個を除く 56 個（104 命令）を、アセンブラが同じバイトに組み立てる。
* 変異チェック: わざと壊した 135 通り（`loadIRFlags`、割り込みまわりの 9 命令と `EI`、受け付けの流れ、`interruptPending` / `requestNmi` / `iff1`、状態の詰め方、履歴の記録の種類、UART の要求、ボードの配線、`runBatch` の待ち、スケジューラ）のうち、133 通りをテストが検出した。見逃した 2 通りは、テストの不足だった: `IM 2` で、データバスの値を 8bit に切らない（確かめていたのは `IM 0` だけで、そこでは結果が変わらない）ものと、`iff1` が `IFF2` を返す（`IFF1` と `IFF2` が食い違ったまま停止する場合を見ていなかった）もの。テストを 4 件足し（`IM 2` で 8bit を越える値、`iff1` の 4 通りと追従、NMI の処理の中の `HALT` は `'halted'`）、2 通りとも検出することを確かめた。
* 実際のブラウザ（Chrome）: 割り込みで動くエコー（`IM 1`。`HALT` で待つ主ループと、`0x0038` の処理）を組み立てた。Step で 6 命令進めると、`IM 1` で `IM` が 1 に（`R` は 2 進む）、`EI` で `IFF1` / `IFF2` が 1 になり「直前の命令での変化」に `EI delay 0 → 1` が出て、`HALT` で `EI delay 1 → 0`。Reset して Run すると、6 命令・44 T ステートのまま「実行中」で待つ。ターミナルに `Hi` と打つと、`Hi` が表示され、LED が `69` になり、24 命令・230 T ステートで、また待つ（2 文字目は、1 文字目の処理から戻った直後に受け付けるので、手で計算した 6 + 8 + 8 + 2 命令と合う）。Pause して Step Back を 9 回押すと、2 回目の受け付けの直後（`SP F000 → EFFE`、`PC 000B → 0038`、`IFF1 1 → 0`、`IFF2 1 → 0`、スタックに `000B` を「積んだ」）、もう 1 回で受け付ける前へ戻る。「最新へ」で元の位置に戻る。既存のサンプル 8 本は、どれも今までどおり動く。エラーの表示も、横のはみ出しも無い。**待っている CPU を Pause した後は、Run も Step も「`HALT` で停止」と断られる**（P4-6 (f) に書いた、ステップ 6 までの状態）。

**既存のテストで変えたもの**

* CPU の状態を全部書いているテスト（`state.test.ts`、`step-result.test.ts`）: フィールドが 28 個になったぶん。
* `StepResult` を手で組み立てているテスト（`z80.test.ts` と、UI のモデルのテスト 5 本）: `interrupt: undefined` を足した。
* `ED` の表のテストと往復テスト: 49 個 → 58 個。「未実装で止まる」例にしていた `ED 4D`（`RETI`）を、`ED 55`（`RETN` の写し。実装しない）へ変えた。
* `DI` / `EI` のテスト（`interrupt.test.ts`）: `EI` が `eiDelay` を立てることを足して、書き直した。
* UI の「CPU の状態が、レジスタか状態表示のどちらかに 1 回ずつ出ている」テスト: `eiDelay` / `nmiPending` の 2 つを除く形にした（どこに出すかは、ステップ 6 で決める）。
* UART の「割り込みの許可は保持するだけ」という題のテスト: 題から「Phase 2 では保持するだけ」を外した（中身は同じ。ステータスには現れない）。

#### ステップ 6: UI（割り込みと待ちの表示、割り込みのサンプル、ブレークポイントの決まり）

**作ったもの**

| ファイル | 内容 |
| :--- | :--- |
| `src/core/board/run.ts` | ブレークポイントの 2 つの例外（`passesBreakpoint`。ブレークポイントに当たったときだけ呼ぶ）。くり返す命令 8 つの名前の表（`REPEATING_MNEMONICS`）。停止して進めないかの判定を、最新の位置に限った（`isStuckInHalt`）。P4-6 (g) |
| `src/ui/model/messages.ts` | `describeRunState` が、スナップショットの `cpu`（`halted` / `IM`）と `lastStep` も見て、待ち・受け付け・待っているときの Pause の文を出す（引数を `RunStateSource` にまとめた）。`describeLastStepNoun`（「直前の命令」か「直前の割り込みの受け付け」か） |
| `src/ui/model/register-view.ts` | `buildStatusItems` が 7 項目（`INT` の線、`EI delay`、`NMI pending` を足した）と、項目ごとの説明（`description`）を返す。`INT_LINE_LABEL` |
| `src/ui/model/workbench.ts` | `WorkbenchSnapshot.interruptRequested`。Step / Run / 位置を動かした後の扱いを、「割り込みでも起きない停止」（`isHaltedForGood`）で決める（P4-9） |
| `src/ui/panels/RegisterPanel.tsx`、`MemoryPanel.tsx`、`ControlPanel.tsx` | 状態の 7 項目と説明（`title`）、見出しの言葉、状態の文 |
| `src/roms/samples/uart-echo-interrupt.ts`（新規）、`index.ts`、`types.ts` | 9 本目のサンプル「UART エコー（割り込み）」。一覧の最後に足した |

**設計から変えた点**

* **ブレークポイントの決まり**: P4-6 (e) の「判定は変えない」を、合意（P4-11 の 8・9）のとおりに変えた（P4-6 (g)）。
* **停止と履歴の過去の位置**: 設計では決めていなかった。過去の位置で停止していても、先の記録をなぞって進むようにした（P4-6 (g)）。割り込みでも起きない停止も、過去の位置からは最新までなぞってから `'halted'` を返す（Phase 2・3 の決まりからの変更。画面からは、Phase 3 までは起きなかった場合）。
* スケジューラから画面へ「待ち」を知らせる口（`FrameReport`）は、ステップ 5 で「ステップ 6 で足す」としていたが、足さなかった（スナップショットの `running` と `cpu.halted` で足りた。P4-6 (f)）。
* サンプルの Ctrl+C は、処理の中から戻らずに止まる形にした（「UART エコー」の終わり方にそろえた。スタックには戻り先と AF の 4 バイトが残る。ソースの注釈に書いた）。

**確かめたこと**

* 型検査・lint・ビルド: 問題なし。テスト: 100 ファイル・4,817 件が通る（ステップ 5 の後は 100 ファイル・4,741 件）。
* `npm run test:zexdoc`: 67 件がすべて通る（289 秒。変異チェックと同時に走らせたので、ステップ 5 より遅い）。
* ブレークポイント（`tests/core/cpu/instructions/block.test.ts`、`tests/core/board/interrupts.test.ts`）: くり返す命令 8 つのどれでも、最初の 1 回の前だけ止まり、再開すると最後までくり返す。Step で 1 回進めてからの Run、過去の位置からの Run、Reset の後、くり返す命令の次の行のブレークポイント。`JR $` は毎回止まる。自己書き換え（`LDIR` → `LDDR`）と、同じバイト列の命令が別の番地で続く場合（`LDIR` / `LDIR`）は止まる。割り込み: 受け付けの前には止まらず、`RETI` で戻ったところで止まり、再開すると待ちに戻る。割り込みが来ていなければ今までどおり止まる。NMI の控えがあるとき、過去の位置で文字が届いているとき。`LDIR` の途中で割り込まれると、戻ったときにもう一度止まる（くり返しの回数と `RETI` の後であることまで確かめた）。
* 停止と過去の位置: Step で作った停止中のサイクル 3 つと、その後のエコーを、過去の位置から最新までなぞって、最新の状態（スナップショットの全部）と一致する。UART の出力は 2 度出ない。停止中のサイクルも上限に数える。`IFF1` = 0 の停止は、過去の位置から最新までなぞってから `'halted'`。最新の位置では 0 命令。
* `Workbench`（偽の時計と本物のアセンブラ）: 待っている CPU の Step は停止中の 1 サイクル（+1 命令・+4 T・`R` +1・履歴に 1 件・止まった扱いにしない）。文字が届いていれば、Step が受け付け（13 T、`PC` = `0x0038`）で、状態の文は「割り込みを受け付けた（INT、IM 1）」、`interruptRequested` は文字を読むまで真。`IFF1` = 0 の停止は Step も Run も断る。ただし NMI の控えがあれば、Step で受け付ける。待っている CPU から Run でき、Pause の後の Run でも、届いた文字で起きる。位置を動かした先が、待つ停止なら止まった扱いにせず、起きない停止なら `'halted'`。`interruptRequested` は過去の位置ではその位置のもの。ブレークポイントを置いた連続実行で、受け付けの前に止まらず、戻ったところで止まり、再開できる。
* 表示のロジック: 状態の文（実行中・待ち・受け付け（INT は `IM` の値、NMI）・待っているときの Pause・今までの文）、`describeLastStepNoun`、状態の 7 項目の並びと値、`INT` の線は強調しないこと、ほかの 6 項目の強調、説明が 7 つとも違うこと。
* サンプル（`tests/roms/samples.test.ts`）: 一覧を回すテスト（`samples.test.ts` の共通のテスト: 全行が命令の行を指す、未実装に当たらない、2 万命令。`samples-history.test.ts`: 履歴のどの操作でも、実行したときのボードと一致）に、そのまま入った（P4-6 (g) で直した点は、この履歴のテストで見つかった）。専用のテスト 12 件: あいさつの後、`IM 1` / `EI` で待つこと、待っているあいだ `runBatch` は 0 命令で `'waiting'`、Step は停止中のサイクル、受け付け（13 T、積んだ戻り先）から処理の 11 命令と `JR` / `HALT` でまた待つこと、CR に CR LF、まとめて届いた文字は `RETI` の直後に次を受け付けること、CR 以外の 255 通りのバイト、1 文字ずつ、Ctrl+C（「Bye!」、`IFF1` = 0 で、その後は文字が届いても起きない）、Break より前の文字を捨てること、フレームごとの `runBatch`（待つあいだは 0 命令）、スタック（処理中は 4 バイト、待つときは 0、Ctrl+C の後は 4 バイト残る）、主ループの A と F を変えないこと。
* 画面（`tests/ui/panels/app.test.tsx`）: 7 項目と説明、待っているときの文と Step（+4 T）、文字が届くと `INT` が 1、受け付けた Step の文・見出し（レジスタとメモリ）・状態の値と強調、次の命令で見出しが戻ること、連続実行中の待ちの文と Pause の文。
* 変異チェック: わざと壊した 53 通り（`passesBreakpoint` の各条件とくり返す命令の名前、`isStuckInHalt` と 2 か所の呼び出し、`Workbench` の Step / Run / 位置を動かした後の判定とスナップショット、状態の文の各分岐、`describeLastStepNoun`、状態の項目、パネルの 4 か所、サンプルの 11 か所）のうち 49 通りを検出した。見逃した 4 通りのうち 2 通りはテストの不足で、テストを足して検出するようにした: 直前のステップの番地を比べない（同じ命令が別の番地で続く場合を見ていなかった）ものと、「起きない停止」の判定から「受け付けられる割り込みが来ていない」を外す（`IFF1` = 0 の停止で NMI が控えられた場合を見ていなかった）もの。残る 2 通りは、結果の変わらない書き換えだった: 直前のステップが `'executed'` かを見ない（受け付けと停止中のサイクルは `bytes` が空なので、バイト列の比べ方で同じに決まる）ものと、バイト列の長さを比べない（`ED` で始まる命令は 2 バイト以上なので、メモリと 1 バイトずつ一致すれば、同じ命令で長さも同じ）もの。どちらも、読む人のための確認として残した。また、サンプルを壊した 2 通りでテストが終わらなくなった（スタックのテストのループに上限が無かった）ので、上限を付けて、すぐ失敗するようにした。
* 速度: `runBatch` のループで、停止の判定を関数（`isStuckInHalt`）にしたが、ステップ 5 と同じ程度（記録オンで約 59〜65 ns / 命令、記録を切ると約 37〜44 ns。ステップ 5 の表と同じ測り方）。ブレークポイントの例外は、当たったときだけ調べる。
* 実際のブラウザ（Chrome）: サンプルの一覧に 9 本目が出て、読み込める。状態の 7 項目が出て、マウスを載せると説明が出る。Run すると、あいさつの後「実行中・割り込み待ち（HALT）」で 209 命令のまま待ち、ターミナルに `Hi` と Enter を打つと `Hi` と改行が返って、また待つ。Pause すると「Pause で停止（PC = 0x0011。HALT で割り込み待ち）」、続きを Run できる。止めたまま Step すると、+1 命令・+4 T（`R` 7F → 00）。止めたまま `A` を打つと `INT` が 1 になり、Step で「割り込みを受け付けた（INT、IM 1）」、レジスタの見出しが「直前の割り込みの受け付けでの変化」（`SP` `PC` `R` `IFF1` `IFF2` `HALT`）、メモリが「直前の割り込みの受け付け: 書き込み FFFE–FFFF」、スタックの `FFFE` に「積んだ」の印。26 行目（`HALT` の次の `JR WAIT`）にブレークポイントを置くと、待っているあいだは止まらず、`B` を打つと、処理の `RETI` の後に「ブレークポイントで停止（0x0011）」、Run で再開すると、止まらずに待ちへ戻る。`LDIR` の行のブレークポイントは、最初の 1 回の前（3 命令）だけ止まり、再開すると `HALT` まで（9 命令）。`IFF1` = 0 の `HALT` では Step を断る。Ctrl+C で「Bye!」を出して止まり（`IFF1` = 0）、3 つ戻してから Run すると、最新までなぞって同じ停止に戻る（「Bye!」は 2 度出ない）。既存のサンプル 8 本は、どれも今までどおり動く。横のはみ出しも無い。

**既存のテストで変えたもの**

* `LDIR` に置いたブレークポイントが「くり返しのたびに止まる」テスト（ステップ 3）: 決めたとおり「最初の 1 回の前だけ止まる」に書き換えた。
* 割り込みが来ているときのブレークポイントが「受け付ける前に止まる」テスト（ステップ 5）: 「受け付けの前には止まらない」に書き換えた。
* `describeRunState` のテスト: 引数が `RunStateSource`（`running`・`stop`・`cpu`・`lastStep`）になったぶん。
* 状態の項目のテスト（`register-view.test.ts`）: 4 → 7 項目。「CPU の状態が、レジスタか状態表示のどちらかに 1 回ずつ出ている」テストは、除いていた `eiDelay` / `nmiPending` を戻した（除くのは、CPU の状態でない `INT` だけ）。画面のテストの項目の数も 4 → 7。
* `Workbench` の最初のスナップショットのテスト: `interruptRequested: false` を足した。
* サンプルの一覧のテスト: 8 → 9 本。割り込みを待って止まるサンプル（`WAITING_IDS`）を足し、2 万命令・3,000 命令の実行で `'waiting'` と `IFF1` を見るようにした。
* ステップ 5 で足した `Workbench` の割り込みのテストの題（「表示は、まだ変えていない」を外した）。

#### ステップ 7: BASIC ROM（Palo Alto Tiny BASIC 2.0）

**取得したファイル**（2026-12-15。ファイル名・入手元・大きさを示して確認を取ってから、`https://github.com/maly/arduino8080basic` の 4 ファイルを `raw.githubusercontent.com` から取得した。取得したファイルそのものは、リポジトリに入れていない。使った `tiny2.a80` の大きさと SHA-256 は、BASIC のソースの先頭にも書いた）

| ファイル | 大きさ（バイト） | SHA-256 |
| :--- | ---: | :--- |
| `LICENSE` | 1,069 | `9333fd5e0c74b5596b86a829c212858a6c18a6d87c2b8ddf3489f316e69ef0eb` |
| `README.md` | 67 | `45c0edfb58474c300285610493acf5c96623664725ed5babc7cd9caddd4e856e` |
| `src/tiny2.a80`（2.0） | 63,972 | `1f9da51da0860ebe5db3199d1a5f2aafaf5eb53a2ace72138e7c2c27d9e28f15` |
| `src/tinybasic.a80`（1.0） | 64,962 | `7f4a73b821c9b418ce454705297491f627320eb00981291e3cc30a99f993ec7a` |

**候補の確認の結果**（示して、決定 10・11 を決めた）

* ライセンス: `LICENSE` は MIT（Copyright (c) 2017 Martin Malý）。2 つのソースの見出しは、どちらも「@COPYLEFT ALL WRONGS RESERVED」。
* 1.0（`tinybasic.a80`、1976 年 6 月 10 日）: 作業用の変数の初期値を、ソースの `DW` で RAM の場所に置く作りで、ROM から始めると初期値が入らない。今のアセンブラでは、`CPI BUFEND` が「Param out of bound」で組み立てが通らない。
* 2.0（`tiny2.a80`、1976 年 10 月 10 日）: `DB '"'` の 1 か所（今のアセンブラが読めない）を `DB 22H` にすると、アセンブラの 8080 のモードで組み立てが通る（1,897 バイト）。
* 試作: Z80 のニーモニックへ書き換え（作業用の変換の道具で。道具はリポジトリに入れていない）、8080 のモードで組み立てた元のソースと 1,897 バイトすべて一致することを確かめてから、入出力と RAM を合わせて、ボードの上で動かした（起動は 2,000 命令未満、`LIST` / `RUN` / `INPUT` / `Ctrl+C` / `SIZE` / `HOW?`）。

**作ったもの**

| ファイル | 内容 |
| :--- | :--- |
| `src/roms/basic/tiny-basic.ts`（新規） | BASIC のソース（`SampleProgram` の形）。先頭のコメントに、使い方・出どころ・変えたところ・ライセンス（MIT の全文と COPYLEFT の表記）。変えたところは P4-8 (d) |
| `src/roms/basic/index.ts`（新規） | `TINY_BASIC` の公開 |
| `src/roms/presets.ts`（新規） | `PRESET_PROGRAMS`（サンプル 9 本と BASIC。画面の一覧） |
| `src/roms/samples/types.ts` | `recommendedSpeedId`（勧める速度） |
| `src/ui/panels/SampleSelect.tsx` | 一覧を `PRESET_PROGRAMS` にした。勧める速度があれば、読み込む前にその速度にする |

**設計から変えた点・設計に無かった点**

| 項目 | 内容 |
| :--- | :--- |
| Backspace | 設計（P4-8 (c)）では「変えるのは入出力のルーチンと RAM の置き場所だけ」としていた。入力のルーチン（`CHKIO`）の中で、BS を DEL に替える 3 命令を足した。ターミナルの Backspace（Phase 2）は BS を送り、元の BASIC は DEL で 1 文字消すため（ターミナルの側は変えない） |
| `Ctrl+C` の片付け | 設計では「スタブが Break フラグを消す」としていた。Break の印に加えて、受信した残りの文字も消す（制御の `0x03`）。止める前に打ってあった文字が、次の行に混ざらないように。起動時も、元の ACIA の初期化の代わりに同じ片付けをする（起動の前に届いていた文字は捨てる） |
| PC の決まり | サンプルの「PC はいつも命令の行の先頭」（P2-7）は、BASIC では `DB 3EH` の 2 行を除いて成り立つ（元のソースの書き方。P4-8 (d)）。元のままにして、読み方の注記を書き足した |
| 一覧の作り | サンプルの一覧（`SAMPLE_PROGRAMS`）に BASIC を入れず、画面の一覧（`PRESET_PROGRAMS`）を別に足した。サンプルに共通の検査（2 万命令、全行が命令の行など）と、BASIC の検査を分けるため。境界のテストの例にある `src/roms/index.ts` は、作らなかった |
| 勧める速度の後 | 決めていなかった。勧める速度の無いサンプルを選んでも、速度は変えない（BASIC の後にサンプルを選ぶと 4 MHz のまま。速度の選択で戻す） |
| ターミナル | 設計の見込みどおり、既定の設定のまま使える。Enter を `CRLF` にしたときの見え方は P4-8 (d) |

**確かめたこと**

* 型検査・lint・ビルド: 問題なし（ビルドの JS は 850.66 kB、gzip 259.40 kB。BASIC のソースの文字列のぶん、約 71 kB 増えた）。テスト: 103 ファイル・4,870 件が通る（ステップ 6 の後は 100 ファイル・4,817 件）。
* `npm run test:zexdoc`: 67 件がすべて通る（243 秒）（このステップでは core を変えていない）。
* BASIC（`tests/roms/tiny-basic.test.ts`、32 件）: 実行は 1 命令ずつ、PC が命令の行の先頭にあること（例外は `DB 3EH` の 2 行）、未実装に当たらないこと、メモリへ書くのは `0x4000`〜`0x7FFF` だけで ROM へは書かないこと、入出力は UART のポートだけであることを、毎回確かめながら進める。ソース（タブと行末の空白、出どころとライセンスの表記、入出力の 6 行がポートを名前で使い印があること、`DB 3EH` が 2 行で注記があること、勧める速度）。組み立て（ROM の先頭から 1,904 バイト、8080 にある命令だけ、RAM の記号の番地、入力の場所が同じ 256 バイトの中、ポートとビットの値がボードと同じ）。起動（あいさつの全文、2,000 命令未満、起動の前に届いた文字と Break の印を捨てる、待つあいだは状態のポートを読み、スタックにしか書かない）。文（式の優先順位・かっこ・負の数・`ABS`、比べる 6 つ、`PRINT` の `#n`・文字列・最後の `,`、`LET` を省く・`;` で区切る、変数と配列の番地とリトルエンディアン、小文字は `WHAT?`）。プログラム（覚える・`LIST`・差し替え・消す・`NEW`、`TXTUNF` と `SIZE` の増減、`FOR`〜`NEXT`（負の `STEP` を含む）・`IF`・`GOSUB` / `RETURN`・2 つの `INPUT`、`RND` が 1〜6、`REM` と `DB 3EH` の 2 か所が `LD A,n` として実行されること、実行中に届いた文字を捨てること、1 行 63 文字）。エラー（`WHAT?`、`HOW?` の 3 通り、プログラムの中の誤りの `?`、`SORRY` の後も使えること）。`Ctrl+C`（走り続けるプログラム、`INPUT` の待ち、打ちかけの行。Break の印と残りの入力が消え、次の行に混ざらない）。Backspace（BS と DEL、消す文字が無いとき）。履歴（打ち込みの途中の 20 か所余りへ移って、その時点の RAM・CPU・UART と一致する。最新までなぞって同じ状態に着き、出力は 2 度出ない。打つ前へ戻って別の行を打つと、新しい実行になる）。
* `Workbench`（`tests/ui/model/workbench-basic.test.ts`、6 件。偽の時計と本物のアセンブラ）: 4 MHz で Run すると、実行の最初のフレームのうちにあいさつを出す。ターミナルの既定の設定で打った行に答える。Enter を CR LF にしたときの見え方。Backspace の `\`。Break で走り続けるプログラムを止める。入力を待つあいだに履歴が埋まり、Pause して戻り（過去を見ているあいだは打っても送らない）、最新へ戻って Run すると続きから動く。
* 画面（`tests/ui/panels/code-panels.test.tsx`）: 一覧の最後に BASIC。勧める速度が速度の選択肢にあること。BASIC を選ぶと速度が 4 MHz になって読み込まれる。勧める速度の無いサンプルでは速度を変えない。確かめて「やめる」なら速度も変えない。
* 一覧（`tests/roms/presets.test.ts`）と境界: 一覧の並び・凍結・`id` と表示名、勧める速度は BASIC だけ。`src/roms/` と `src/ui/` の import の境界（`presets.ts`・`basic/` の import を規則の例に足し、実際の import を拾えていることも確かめる）。
* 変異チェック: わざと壊した 30 通り（Backspace の 3 命令、`Ctrl+C` の 2 命令と制御の値、起動の片付け、出力と入力のポート・ビット、名前の値、RAM の 3 つの `ORG`、勧める速度、一覧の並びと凍結、選択の速度の扱いと選択中の表示）を、すべて検出した。はじめは、BASIC を壊した 1 通りでテストが終わらなくなった（履歴のテストの、答えを待つループに上限が無かった）ので、上限を付けて、すぐ失敗するようにした。
* 実際のブラウザ（Chrome）: サンプルの一覧の最後に「Palo Alto Tiny BASIC」が出て、選ぶと速度が 4 MHz になる（説明は選択の `title` に入る）。Run すると、すぐに「TINY BASIC」「OK」「>」が出て、実測 400 k 命令 / 秒・4.00 M T ステート / 秒で入力を待つ（履歴は 10,000 件で埋まっている）。ターミナルで 5 行のプログラムを打って `LIST`・`RUN`（`FOR` の 1〜5 と 2 乗、`INPUT` に 14 で `N*3=    42`）、`PRINTX` + Backspace + ` 7` で `PRINTX\ 7` と `7`。`10 GOTO 10` を `RUN` して Ctrl+C で「OK」に戻り、Break フラグと受信待ちは 0。ソースの 568 行（`ADD HL,SP`）にブレークポイントを置いて `FOR` を打つと 0x022F で止まり、Step で PC が 0x0230（569 行の `DB 3EH` が実行中の行、逆アセンブルは `LD A,0x09`）、もう 1 回で 571 行（`A` = 09）。Step Back を 2 回で 568 行に戻り「過去を表示中」、ブレークポイントを外して Run すると、最新までなぞって続きを実行し、「OK」が 1 回だけ出る。BASIC から「UART へ文字列を出力」へ切り替えると、速度は 4 MHz のまま、サンプルは動く。確かめる中で、`LIST` の直後に続けて打った `RUN` が読まれずに消えることに気づいた（元の BASIC の動き。P4-8 (d) とソースの [使い方] に書き、テストを足した）。

**既存のテストで変えたもの**

* サンプルの選択の一覧のテスト（`code-panels.test.tsx`）: 並ぶのが `PRESET_PROGRAMS`（最後に BASIC）になったぶん。
* `src/roms/` と `src/ui/` の境界のテスト: 規則の例に、`presets.ts` と `basic/` の import を足した。

#### ステップ 8: 仕上げ（ブラウザでの確認、文書とコードの突き合わせ）

実際のブラウザ（Chrome、本番用のビルドを `vite preview` で配ったもの）で、BASIC・タイムトラベル・速度・全サンプル・Phase 4 の表示を確かめた。CPU が遅い状態で BASIC が 4MHz に届かないことが分かったので、原因を調べて直した。この文書は、コードと突き合わせて直した。

**直したもの**

| ファイル | 内容 |
| :--- | :--- |
| `src/ui/model/code-view.ts` | 逆アセンブルの表の行の並び（`disassemblyTableLines`。まとまりの間に区切りの行をはさむ）と、描く行の範囲（`visibleDisassemblyWindow`）。行の高さ 24 ピクセル、高さが測れないときに見えているとみなす行数 40、前後の余分 8 行 |
| `src/ui/panels/DisassemblyPanel.tsx` | 見えている行と前後 8 行ずつだけを描き、描かない行は高さだけを持つ行で埋める（メモリダンプ・ターミナルと同じ形）。枠の高さを測り（`ResizeObserver`）、スクロールに合わせて描く範囲を変える。次に実行する行を見せるスクロールは、行の位置から計算する。区切りの行は、まとまりごとの `tbody` から、1 つの `tbody` の中の行（`data-gap`、読み上げない）にした。表に全体の行数（`aria-rowcount`）を付けた |
| `docs/architecture.md` | 突き合わせで見つかった食い違い（下の表）、P2-8.5 の逆アセンブル、P4-9、P4-11 |

**設計から変えた点・設計に無かった点**

| 項目 | 内容 |
| :--- | :--- |
| 逆アセンブルの描き方 | 設計（P2-8.5）では、表示する範囲（最大 1024 バイト）の行をすべて描き、値が変わった行だけを描き直すとしていた。BASIC では表が 150〜640 行（`PC` の位置による。平均 535 行）になり、CPU が遅い状態では、実行中の行が動くたびの表全体のレイアウトで 4MHz に届かなかった（下の「速度」）。表示する範囲と見た目は変えず、描く行だけを絞った |

**速度**（本番用のビルド。遅い状態は、作ったばかりで一度もクリックしていないタブで起きるもの（P3-7）。そのタブの最高速は、LED カウンタで 12〜13 M T-states/s と、速い状態の約 10 分の 1）

| 状態 | プログラム | 速度の設定 | 直す前（ステップ 7 のコード） | 直した後 |
| :--- | :--- | :--- | :--- | :--- |
| 速い | BASIC（入力待ち） | 4 MHz | 4.00 M T-states/s（400 k inst/s）・60 fps | 4.00 M |
| 速い | BASIC（プログラムの実行中） | 4 MHz | 4.00 M（499〜530 k inst/s）・60 fps | 4.00 M（490〜500 k inst/s） |
| 速い | BASIC（入力待ち） | 最高速 | 88.3 M（8.83 M inst/s）・58 fps | 90.9 M（9.09 M inst/s） |
| 速い | BASIC（プログラムの実行中） | 最高速 | 58.7 M（7.44 M inst/s）・50 fps | （測っていない） |
| 速い | BASIC（入力待ち） | 10,000 / 1,000 / 100 inst/s | 10.00 k / 1.00 k / 101 inst/s・60 fps | （測っていない） |
| 速い | LED カウンタ | 4 MHz / 最高速 | 4.00 M・60 fps / 129〜130 M・60 fps | （測っていない） |
| 遅い | BASIC（入力待ち） | 4 MHz | **1.9〜3.4 M・15〜21 fps** | **4.00 M（新しいタブ 3 つで、どの測定も）・39〜48 fps** |
| 遅い | BASIC（プログラムの実行中） | 4 MHz | （測っていない） | 3.0〜3.9 M・25〜28 fps |
| 遅い | BASIC（入力待ち） | 最高速 | 7.33 M（733 k inst/s）・50 fps | （測っていない） |
| 遅い | LED カウンタ | 4 MHz | 4.00 M・60 fps | 4.00 M・60 fps |
| 遅い | LED カウンタ | 最高速 | 13.1 M（1.08 M inst/s）・53 fps | 12.3〜13.2 M・56〜58 fps |

* 「プログラムの実行中」は、`FOR I=1 TO 30000` の中で割り算を足し込むプログラム。Tiny BASIC の割り算は商が大きいほど時間がかかるので、終わるまで数分かかる。
* **調べ方と分かったこと**（遅い状態、直す前）:
  * 1 フレームのうち、実行（スケジューラのコールバック）は平均 7 ミリ秒ほどで、その直後の画面の更新（React）が平均 36 ミリ秒（最大 113 ミリ秒）かかっていた。
  * 圧縮しないビルドを `Document-Policy: js-profiling` を付けて配り、ページの中でプロファイラ（JS Self-Profiling API）を回した。このブラウザには React の開発者ツール（拡張機能）が入っていて、その仕掛けが更新のたびに部品の木をたどる分が、処理の 4 割を占めていた。仕掛けをページの中で止めると、半分あまりが React の書き換えの段で、その多くは、書き換えた直後にエディタが選択範囲を読むときに、ページのレイアウトをその場で済ませる分だった。
  * ページの中で 1 つずつ隠して測った: 逆アセンブルの表を隠すと 4.00 M・33 fps、エディタを隠しても変わらない、表を 130 行までにすると 3.2〜3.9 M・26 fps、`table-layout: fixed` と、実行中の行を太字にしないのは変わらない。表の行の数に比例する重さだった。
* **残る限界**: 遅い状態で BASIC のプログラムを走らせているあいだは、3.1〜3.8 M T-states/s・約 26 fps にとどまる（入力待ちは 4.00 M）。実行中の行が BASIC の全体を動き回るので、毎フレーム、ソース・逆アセンブル・メモリ・スタックの表示が入れ替わり、その更新とレイアウトの重さが残る。React の開発者ツールの有無ではほとんど変わらなかった（入れたまま 3.0〜3.9 M、止めて 3.1〜3.8 M）。これ以上は、エディタの追いかけ方や各パネルの更新の仕方を変える話になるので、ここでは入れない。→ P4-15 で、エディタが実行中の行に同じフレームで追いつくようにした後は、この状態で約 3.1 M（約 22 fps）に下がった（P4-15 の「残ること」）。サンプルについての Phase 3 の条件（遅い状態でも 4MHz）は、LED カウンタで測り直して、今も満たしている。
* 遅い状態は、同じタブの中でも速い状態と入れ替わる（測っている途中で入れ替わった回は、数に入れていない）。上の値は、それぞれ数秒〜数十秒の測定の範囲。

**ブラウザで確かめたこと**

* **BASIC の対話**: プログラムを打って `LIST`・`RUN`（`FOR` のループ）、Backspace（`PRINTX\ 7` で `7`）、続けて打った行の扱い（ステップ 7 の記録のとおり）。走り続けるプログラムを `Ctrl+C` で止めると「OK」が 1 回だけ出て、受信待ちは 0（4 MHz と最高速）。
* **タイムトラベル**: 4 MHz で BASIC のプログラムを走らせて Pause し（履歴 10,000 / 10,000）、Step Back を 5 回 → Step を 5 回で、最新へ戻り、レジスタの表示がもとと同じ。最新で Step すると次の命令を実行する。スライダーを 5,000 へ動かすと、その位置の行がソースと逆アセンブルで強調され、ターミナルの入力欄は使えなくなる。「最新へ」→ Run で続きから動き、`Ctrl+C` で「OK」が 1 回だけ増える（過去からなぞっても出力が重ならない）。
* **全サンプル**（9 本、4 MHz で Run → Pause）: LED カウンタ（LED が進む）、DIP スイッチ → LED（スイッチがすべてオフで、LED もオフ）、足し算・引き算とフラグ（HALT で停止）、UART へ文字列を出力（「Hello, Z80 Lens!」）、UART エコー（打った「Hi!」が返る）、スタックとサブルーチン（HALT）、7 セグメントのカウンタ（7 セグに表示が出る）、表と裏のレジスタ（HALT）、UART エコー（割り込み）（「実行中・割り込み待ち（HALT）」、打った文字が返る、Pause で「Pause で停止（PC = 0x0011。HALT で割り込み待ち）」）。
* **Phase 4 の表示**: プレフィックスの命令の逆アセンブル（`LD (IX+0x05),0x12`、`BIT 3,(IX+0x05)`、`SET 7,(IX-0x02)`、`LD A,I`、`IM 2`）。`DB 0xED,0x00` の行を Step すると「未実装の命令 0xED 0x00 で停止（0x0014）」で止まり、Run しても同じ。`IM 2` の後の表示（`IM 2`）。
* **逆アセンブルの描き方**（直した後）: BASIC で描く行は 28〜43 行。連続実行中も、次に実行する行が枠の中に見え続ける。手でスクロールすると、その位置の行が描かれる。まとまりの間の `⋮`。
* **見つけたが、このステップでは直していないこと**: エディタにフォーカスがある状態で BASIC を読み込み、プログラムを走らせているあいだに、ソースのパネルが空白のまま 2 秒以上続いたことが 1 回あった（エディタのスクロールの位置は約 16,000 ピクセルで、描かれていたのは先頭付近の行だけ。手でスクロールすると直った）。同じ手順をくり返しても、一瞬空白になることはあったが、続く空白は再現しなかった。連続実行中は、実行中の行を見せるためにエディタが毎フレーム BASIC の全体をスクロールし、エディタの描く範囲がそれに追いつかない瞬間がある。直すには、実行中にエディタを追いかける決まり（P2-8.5）を変える必要があるので、相談する。→ 原因は別のところにあり、決まりは変えずに直した（P4-14）。

**文書とコードの突き合わせ**

Phase 4 の節（P4-1〜P4-11）と、Phase 4 で変わった Phase 1〜3 の記述を、コードと突き合わせた（P4-12 は、その時点の記録なので対象外）。

| 箇所 | 直したこと |
| :--- | :--- |
| 3 節（ディレクトリ構成） | Phase 4 のファイル（`decode.ts`・`instruction-info.ts`・`rotate.ts`・`bit.ts`・`block.ts`・`interrupt.ts`）、7 つの表、`Z80Cpu` に足した操作 |
| 5.3・5.4・5.5 | `HALT` で止まる連続実行（割り込みを待つ停止）、未実装の並びのバイト数と画面の文、登録する関数と命令の処理の形（`DD CB d xx`）、プレフィックスの表の設計の参照 |
| 7 節 | オペコード表のテストの数（252 個と 4 個） |
| P2-6.3 | 未実装の例（`LD A,(IX+5)` は今は命令）、切れ目までの半端なバイトの数（1〜3 個） |
| P2-8.2・P2-8.3 | 止まった理由の `bytes`、`interruptRequested`、Step の知らせ、`HALT` で止まる条件 |
| P2-8.5 | レジスタの表示の項目、逆アセンブルの描き方（このステップの変更） |
| P3-3・P3-4・P3-7 | 1 命令のアクセスの最大（命令で 6 回、受け付けで 4 回）、記録の種類（INT・NMI）、BASIC での実測への参照 |
| P4-3 (e) | `getInstructionInfo` は広げず、`decodeInstruction` を足した。`DD CB d xx` の変位は 3 バイト目 |
| P4-10 | 往復のテストの例外 3 組 |

* 変えなかったもの: P2-10 と P3-9 のテスト方針の表（245 / 11、573 命令、全 8 本、26 フィールドなど）は、その Phase のテストの記録として残す。P4-10 の「今のサンプル 8 本」は計画の言葉のまま（確かめたのは、割り込みのサンプルを含む 9 本）。サンプルの選択が、アセンブルの前に勧める速度へ変えること（アセンブルに失敗しても速度は変わる）は、BASIC が必ずアセンブルできる（テストで確かめている）ので、そのままにした。

**確かめたこと**

* 型検査・lint・ビルド: 問題なし（ビルドの JS は 851.64 kB、gzip 259.72 kB）。テスト: 103 ファイル・4,883 件が通る（ステップ 7 の後は 4,870 件）。
* `npm run test:zexdoc`: 67 件がすべて通る（245 秒）（このステップでは core を変えていない）。
* 足したテスト: 表の行の並び（まとまりが 1 つ・2 つ・無い）と、描く行の範囲（先頭・途中・末尾、行が減った直後、高さが測れない、スクロール位置が読めない値、行が無い）を `tests/ui/model/code-view.test.ts` に 10 件。画面（`tests/ui/panels/code-panels.test.tsx`）に 3 件: 描かない行のぶんの高さと、描いた行の高さ。スクロールした位置の行を描くこと。次に実行する行が枠の外に出たら、下へも上へもスクロールして描くこと（見えているあいだは動かさない）。
* 変異チェック: わざと壊した 24 通りのうち、はじめは 2 通りが残った。1 つは、行数が負にならないように付けた `Math.max` を外すもので、計算の上で負にならず、結果が変わらない（余分な `Math.max` を外した）。もう 1 つは「上へのスクロール」を消すもので、テストが無かったので、Step Back で上へ戻るテストを足して検出した。残る 23 通りは、すべて検出した。
* 遅い状態での速度（上の表）、ブラウザでの確認（上）。

**既存のテストで変えたもの**

* 逆アセンブルの「大きなプログラムでは、PC の周辺だけを表示していることを示す」（`code-panels.test.tsx`）: 512 行がすべて描かれることを確かめていたのを、表に全体の行数（513。見出しの行を含む）が付くことに変えた。描く行の数は、足したテストで確かめる。
* 「PC がプログラムの外へ出たら…」に、区切りの行の高さと、読み上げないことを足した。

### P4-13. Codex レビューへの対応

Phase 4 の実装が終わった時点（コミット `683b292`）で、Codex のレビューを 4 つの単位で受けた。

1. 命令の表と取り出しの流れ・逆アセンブラ（P4-2・P4-3）
2. 足した命令の実装と演算、`ZEXDOC` のハーネス（P4-4・P4-5・P4-7）
3. 割り込みと、ボード・履歴・UART の配線（P4-6）
4. BASIC ROM と UI（P4-8・P4-9）

指摘は 16 件（Critical 1、Major 8、Minor 7）。同じ箇所（P4-3 の文）への指摘が 2 つの単位から 1 件ずつあったので、まとめると 15 件。ほかに、こちらで 1 件見つけた（Phase 4 の「状況: 実装中」が残っていた）。どれも再現を確かめたうえで、次のように扱った。確かめ方は 4 つ。

* コードの読み合わせ
* Codex が出したテストの実行
* BASIC では、スタックへ書く番地を、式の形ごとに調べた
* 3 件は Chrome で確かめた

足した命令の実行には、指摘が無かった。Codex は、`DAA` の 2,048 条件、くり返す命令の最後までの動き、ハーネスが検査を甘くしていないことを確かめている。

**(a) 直したもの**

| 指摘 | 対応 | 節 |
| :--- | :--- | :--- |
| BASIC で括弧を深く（16 組から）入れ子にすると、式の評価の再帰でスタックが `STKLMT` と入力の場所を越えて下がり、変数（`Z` から）を壊す。元の BASIC の作りで、スタックの残りを確かめるのは `GOSUB` / `FOR` だけ（Critical） | 決定 A（(c)）: `PARN` で、スタックの残りが `STKLMT` + 32 バイトを切っていたら `SORRY` にする。括弧だけなら 13 組まで使え、14 組から `SORRY` | P4-8 (d) の 6 |
| 受信 FIFO が満杯のときの `Ctrl+C` は、`0x03` が入らず、Break フラグだけが立つ。BASIC は `0x03` だけを見るので、その 1 回は止まらず、フラグも残る（次の `Ctrl+C` は効く）（Major） | 決定 B（(c)）: `CHKIO` が Break フラグも見て、立っていれば止まる | P4-8 (c)、(d) の 7 |
| 過去の位置から Run すると、停止中のサイクル（Step で作った記録）をなぞる途中で、`PC`（`HALT` の次の番地）のブレークポイントに止まる。次のステップは、その番地の命令ではない（Major） | CPU が停止していれば、ブレークポイントを調べずに進む。起きて処理から戻ったところで 1 回止まる | P4-6 (g) |
| 最新の位置で `requestNmi()` を呼ぶと、直前のステップの表示（`resultAt` の変化）に `NMI pending` が混ざる。NMI の受け付けの直後に呼ぶと、その受け付けの変化から `NMI pending` が消える（Major） | 記録の後の状態の控えを 0 として作る（どの記録の後でも 0 になるため）。巻き戻しに使う「実行前の状態」は変えない | P4-6 (f) |
| `PC` の行が未実装の並びで、ソースの対応表の行と長さが違う（アセンブルの後に書き換えた）と、逆アセンブルが対応表の長さで `DB` を切り、停止の文（CPU が見た並び）と食い違う（Major） | `PC` の行では、CPU が見た並び（1・2・4 バイト）を 1 行の `DB` にし、行の残りはデータにする。今までのテスト（「PC がその行にあっても、表示は変わらない」）は、この決まりに合わせて書き換えた | P2-6.3 |
| 描く行を絞った逆アセンブルの表で、行に `aria-rowindex` が無く、読み上げで何行目かが分からない（Major） | 見出しを 1、行を 2 から数えて付ける。区切りの行と、高さだけを持つ行には付けない | P2-8.5 |
| `ZEXDOC` の本体に命令数の上限が無く、CPU を壊して無限ループになると終わらない（Major） | 1 件あたり 50 億命令の上限を付けた。検査ごとの命令数を数えて決めた（いちばん長い検査の約 2 倍）。Codex の案は検査ごとの値だったが、無限ループで終わることが目的なので、1 つの値にした | P4-7 (c) |
| ハーネスが BDOS の出力を `String.fromCharCode(...出力)` で一度に文字列にするので、出力が大きい（192KB など）と `RangeError` になる（Major） | 4,096 文字ずつ文字列にする | P4-7 (b) |
| 表が短くなった直後（大きなプログラムの末尾までスクロールしたまま、小さなプログラムに替えた）は、古いスクロール位置で描く範囲を決めるので、見えている部分に描いた行が足りない（Minor） | スクロール位置を、表の高さで決まる上限に丸めてから範囲を決める。ブラウザで確かめる中で、もう 1 つ見つけて直した: 次に実行する行を見せるスクロールが描いた後に動くので、替えた直後の 1 フレームは、枠の上が空になる（3 回中 2 回）。このスクロールを、画面に出す前（`useLayoutEffect`）に行うようにした（直した後は 5 回中 0 回） | P2-8.5 |
| スクロールのたびに、逆アセンブルの表を作り直す（メモリを読み直す）（Minor） | スナップショットが変わったときだけ作る（`useMemo`） | P2-8.5 |
| `eiDelay` を、命令を決める前に消し、未実装なら戻している。決めるあいだの `peek` から、消えた状態が見える。`peek` が例外を投げると戻らない（今のボードでは起きない）（Minor） | 命令が決まってから消す。未実装なら、はじめから触らない | P4-6 (f) |

**(b) 動作は変えず、コメントと設計の文を直したもの**

| 指摘 | 扱い | 節 |
| :--- | :--- | :--- |
| P4-3 (a) の「`DD` / `FD` の表に登録するのは、読み替えが起きるオペコードだけ」が、実装と合わない。実装は、プレフィックスが働かない `LD r,r'` 25 個も登録している（P4-2 (b) と P4-12 には書いてあった）。2 つの単位から 1 件ずつ（Major と Minor） | 25 個を足して書き直した | P4-3 (a) |
| `instruction-info.ts` のコメント「変位は先頭から 2 バイト目」が 1 バイトずれている（Minor） | 「3 バイト目（offset 2）」にした。テストの名前も直した | — |
| `run.ts` の `'halted'` の説明「割り込みでは起きない。`reset()` まで動かない」が、NMI で起きることと合わない（Minor） | 書き直した: INT では起きない。このボードには NMI の発生元が無いので Reset まで動かない（`requestNmi()` を呼べば起きる） | P4-6 (e) |
| P4-9 の「スタック・メモリ: 変えていない」が、メモリの見出しが替わることと合わない（Minor） | 書き直した: 変えていないのは判定と強調で、見出しは替わる | P4-9 |
| （こちらで見つけたもの）Phase 4 の冒頭の「状況: 実装中」と、文書の冒頭の表の「Codex レビューはまだ」が残っていた | 直した | 冒頭、Phase 4 |

**(c) BASIC の 2 件の決定**（2026-12-15 に、案のとおり合意）

どちらも元の BASIC の作りによるもので、元のソースをさらに変えることになるので、直し方を示して決めた。

| # | 決定 | 理由と確かめたこと |
| :--- | :--- | :--- |
| A | `PARN` にスタックの検査を足し、足りなければ `SORRY` にする（3 命令、+7 バイト）。余裕（`STKMRG`）は 32 バイト | 検査の後、次の `PARN` までのあいだにも積むので、`STKLMT` ちょうどでは足りない。式の形ごとに、限界まで入れ子にして、スタックへ書く番地のいちばん低いところを調べた。どの形も 0x7F86〜0x7F8A までで、`STKLMT`（0x7F78）より上（→ これは直接打った式の場合。保存した行を `RUN` したときは、エラーの行を表示する処理が `STKLMT` より下（入力の場所の中）まで使うことが、2 回目のレビューで分かった。P4-16）。変数 `Z`（0x7F34〜0x7F35）は、どの形でも壊れない。余裕を 0 や 16 バイトにすると、テストが気づく（変異チェック）。Codex は、`GOSUB` / `FOR` と式の検査を 1 つにまとめる案も出したが、`GOSUB` / `FOR` は元のまま（下の「残る限界」） |
| B | `CHKIO` が Break フラグも見る（2 命令、+5 バイト。`AND` の値を 1 つ変えた） | フラグが立っていれば、FIFO に残っている文字より先に `Ctrl+C` として扱い、4 の片付け（FIFO と Break フラグを消す）と再始動へ進む。ふつうの `Ctrl+C`（`0x03` とフラグの両方が届く）も、こちらの道で止まる。どちらの道でも、残っている文字は 4 の片付けで消えるので、文字を先に読んでも結果は同じ。Codex は「FIFO が空になってからフラグを見る」案も出した。そうすると、満杯の FIFO を読み終えるまで止まらないので、選ばなかった |

決定 A で、限界まで入れ子にできた深さ（式の形ごと）:

| 式の形 | 深さ |
| :--- | :--- |
| 括弧だけ | 13 |
| `IF` | 13 |
| `LET` | 12 |
| 足し算・掛け算・負の数・`ABS` | 10 |
| 比較 | 8 |
| 配列 | 8 |

**テスト**

* Codex が出したテストは 90 件（6 ファイル）。直す前のコードでは、このうち 18 件が指摘のとおりに失敗した。ほかの 72 件は、指摘の無かったところの境目を確かめるもの。
* 89 件を、そのまま入れた。
  * `tests/core/cpu/phase4-fetch-boundaries.test.ts`
  * `tests/core/cpu/instructions/phase4-boundaries.test.ts`
  * `tests/core/board/interrupt-boundaries.test.ts`
  * `tests/roms/tiny-basic-boundaries.test.ts`
  * `tests/ui/model/disassembly-boundaries.test.ts`
  * `tests/ui/model/register-history-boundaries.test.ts`
* 残る 1 件（BDOS の大きな出力）は、`tests/zexdoc/harness.test.ts` へ書き直して移した。`tests/core` のテストからハーネスを読まないようにするため。
* 直した項目ごとのテストを、既存のファイルへ 6 件足した。
  * 逆アセンブラの `PC` の行: 1 件を 3 件に置き換えた
  * 描く範囲: 高さが測れないとき（丸めは、今までのテストを書き換えた）
  * 画面: 行の番号と、スクロールだけでは作り直さないこと
  * BDOS の大きな出力
* 全体で 4,883 件から 4,978 件（109 ファイル）になった。

**変異チェック**: 直した箇所を 1 か所ずつわざと壊す確認は 27 通りで、テストがすべて気づく。

| 対象 | 通り |
| :--- | :--- |
| 停止中のブレークポイント | 1 |
| `resultAt` | 4 |
| `eiDelay` | 4 |
| 逆アセンブラ | 1 |
| 表の行の番号と範囲 | 5 |
| パネル | 4 |
| BASIC | 6 |
| ハーネス | 2 |

テストで確かめられないものが 2 つある。

* `ZEXDOC` の上限: 本体は既定のテストに入っていない。値は、数えた命令数から決めた。
* スクロールを画面に出す前に行うこと: テストの環境には描画のフレームが無い。ブラウザで確かめた。

**`ZEXDOC`**: CPU の取り出し（`eiDelay` を消す場所）を変えたので、走らせ直した。67 件がすべて通る（`npm run test:zexdoc`、上限つきで 242 秒）。上限を決めるため、検査ごとの命令数を数えた。

| 検査 | 命令数 |
| :--- | :--- |
| いちばん長い検査（`aluop a,<b,c,d,e,h,l,(hl),a>`） | 2,461,064,641 |
| 67 件の合計 | 5,764,172,052 |

**ブラウザで確かめたこと**（Chrome。本番用のビルドを `vite preview` で配ったもの）

* **割り込みのサンプル（UART エコー（割り込み））**:
  * 最高速で Run → Pause（`HALT` の次の `0x0011`）。Step 5 回、Step Back 5 回で、過去の位置（209 / 214）にした。
  * `0x0011` にブレークポイントを置いて Run すると、停止中のサイクルをなぞって最新（214 / 214）まで進み、割り込み待ちになる（直す前は、なぞる途中で止まった）。
  * 文字を打つと、受け付け → 処理 → 戻ったところで、「ブレークポイントで停止（0x0011）」が 1 回出る。
* **逆アセンブルの行の番号**: BASIC で、描いた行の番号が、上の高さだけの行のぶん（137 行）から続く（先頭は 139）。末尾までスクロールすると、最後の行の番号が `aria-rowcount` と同じ。
* **表が短くなった直後**: BASIC を末尾（スクロール位置 13,068）までスクロールして、割り込みのサンプルに替えた。新しい表が入った時点で、先頭の行（2）から描かれている（5 回とも）。スクロールを画面に出す前に行うようにする前は、3 回中 2 回、最初のフレームが 9 行目からで、枠の上の 7 行が空だった。
* **BASIC**:
  * 括弧 13 組は `1`。16 組と 60 組あまりは `SORRY`。どれの後も `Z` は 5 のまま。
  * 走り続けるプログラムを `Ctrl+C` で止めると `OK`。
  * Pause して受信 FIFO を満杯にした（4,096 バイト。あふれた 104 バイトは、捨てたと表示）。`Ctrl+C` を押して Run すると、止まって `OK`。続けて打った `PRINT 7` に、残っていた文字は混ざらない。

**確かめたこと**: 型検査・lint・ビルド: 問題なし（ビルドの JS は 853.53 kB、gzip 260.53 kB）。テスト: 109 ファイル・4,978 件が通る。

**残る限界**

* **`GOSUB` / `FOR` の検査**: 元の BASIC の検査（`PUSHA`）のまま。限界まで深くすると、スタックは入力の場所の中（0x7F5A まで）へ下がる。変数には届かない（調べた）。→ 0x7F5A は行番号が 2 桁の場合。5 桁なら 0x7F54、`FOR` を重ねると 0x7F4C まで下がる。これも変数には届かない（P4-16）。入力の場所は、直接打った行を実行するときにも使うので、そのときは行の残りと重なりうる（元の BASIC の作りのまま。この場合は試していない）。
* **エディタが空白になる件**: ステップ 8 で見つけたもので、このレビュー対応では直していない。→ P4-14 で直した。

### P4-14. エディタが空白になる件への対応

ステップ 8 で見つけて直さずにいた件（P4-12 のステップ 8、P4-13 の「残る限界」）を直した（2026-12-15）。

**原因**: 実行中の行を見せるスクロールが、描く行の範囲が決まった後に、スクロール位置を動かしていた。

* エディタ（CodeMirror）は、文書のうち、見えている部分とその前後だけを描く。描く範囲は、測り直し（`requestMeasure` で頼んだ測りを、次のフレームでまとめて行うもの）の始めに、そのときのスクロール位置から決める。
* 実行中の行を見せるスクロールは、この測り直しの書き込みの段で、枠のスクロール位置を直接変えていた。範囲はもう決まっているので、そのフレームは、動かした先が描かれないまま画面に出る。描き直すのは、スクロールのイベントが届いた後の、次の測り直し。
* 連続実行中は、実行中の行が毎フレーム BASIC の全体を動き回るので、たびたび起きる。ステップ 8 では「エディタの描く範囲が追いつかない」「追いかける決まり（P2-8.5）を変える必要がある」と見ていたが、決まりは変えずに直せた。

**直したこと**（`src/ui/editor/source-editor-view.ts`）: スクロール位置を動かしたら、何もしない測り（`REMEASURE`）を頼む。CodeMirror は、書き込みの段で頼まれた測りがあると、同じ測り直しをもう一度回し、そのときのスクロール位置で描く範囲を決め直す。動かした先を描いてから画面に出る。→ この仕組みは P4-15 で置き換えた（スクロールを印の付け替えと同じときに行い、`REMEASURE` は無くした）。以下は、P4-14 の時点の記録。

* 考えたが選ばなかった方法: CodeMirror の `scrollIntoView` に、枠の中だけを動かす `scrollHandler` を組み合わせる。こちらは、命令を出した時点で描く範囲を目標の周りへ移し、スクロールは次の測り直しで行う。実行中の印は、フレームの処理（`requestAnimationFrame`）の中で届くので、測り直しが次のフレームになり、そのあいだの 1 フレームが空白になりうる（試してはいない）。→ P4-15 では、スクロールをその場で行い、目標は描く範囲を決めさせるためだけに渡す形で、この方法を使った。

**ブラウザで確かめたこと**（Chrome。本番用のビルドを `vite preview` で配ったもの。直す前のビルドを別のポートで配って、同じ手順で比べた）

* 手順: BASIC に `10 A=A+1` / `20 GOTO 10` を打って `RUN`（4 MHz）。フレームごとに、画面に出た直後（`requestAnimationFrame` の後の `setTimeout`）の状態を調べた。
  * 枠の見えている部分のうち、描いた行が覆っている割合。0 なら空白、1 未満なら一部が空白。
  * 強調した行が、枠の中に見えているか。
* タブは、作ったばかりでクリックしていないもの（遅い状態。`requestAnimationFrame` は 1 秒に 26〜37 回）。

| ビルド | 条件 | フレーム | スクロールしたフレーム | 空白 | 一部が空白 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 直す前 | エディタにフォーカス無し | 300 | 131 | 56 | 40 |
| 直す前 | エディタにフォーカス | 300 | 117 | 11 | 16 |
| 直す前 | フォーカス無し（長め） | 1,200 | 465 | 137 | 64 |
| 直した後 | エディタにフォーカス無し | 300 | 128 | **0** | **0** |
| 直した後 | エディタにフォーカス | 300 | 121 | **0** | **0** |
| 直した後 | フォーカス無し（長め） | 1,200 | 513 | **0** | **0** |

* 直した後は、覆っている割合がいちばん低いフレームでも 0.99（枠の下の端で、行が途中で切れる分）。
* 直す前も、調べたフレームのうち、空白が続けて現れたことは無い（調べるのは、だいたい 1 フレームおき）。ステップ 8 の「2 秒以上続いた空白」は、今回も再現しなかった。
* Pause の後の Step 60 回: 毎回、画面に出た直後に、強調した行が枠の中に見えている（19 回はスクロールした）。空白は無い。

**残ること**: 連続実行中、画面に出たフレームで強調した行が枠の中に見えているのは、直す前と同じく 2 割ほど（直す前 280 / 1,200、直した後 247 / 1,200）。

* 印はフレームの処理の中で付け替わり、それを見せるスクロールは次のフレームの測り直しで行うので、1 フレーム遅れて追いかける。
* 実行中の行は毎フレーム動くので、画面に出るのは、1 つ前のフレームの行の周りになることが多い。
* Step など、クリックから進めた場合は、同じフレームの中で追いつく（上の確認）。
* 直すなら、スクロールを、印を付け替えたその場で行う形にする（今回の件とは別の変更）。→ P4-15 で直した。

**テスト**: `tests/ui/editor/source-editor-view.test.tsx` に 3 件足した（P4-15 で 6 件に置き換えた）。happy-dom には配置が無いので、枠の高さと文書の先頭の位置を決め、頼まれた測りをテストが順に呼ぶ。

* 下へ外れたとき: 行と余白（1 行分）を見せる量だけ動かし、もう一度測らせる。
* 上へ外れたとき: 同じ量だけ戻す。
* 見えているとき: 動かさず、測り直しも頼まない。

変異チェックは 6 通りで、テストがすべて気づく（測り直しを頼まない、頼み方を変える、動かさない、0 でも動かす、余白、枠の高さ）。CodeMirror が、頼まれた測りで同じ測り直しをもう一度回すことは、テストでは確かめられない（happy-dom では測り直しが動かない）。ブラウザで確かめた。

**確かめたこと**: 型検査・lint・ビルド: 問題なし（ビルドの JS は 853.57 kB、gzip 260.55 kB）。テスト: 109 ファイル・4,981 件が通る。core は変えていないので、`ZEXDOC` は走らせ直していない。

### P4-15. 実行中の行を追うスクロールの 1 フレームの遅れへの対応

P4-14 の「残ること」を直した（2026-12-15）。連続実行中、エディタは実行中の行を 1 フレーム遅れて追いかけていた。

**原因**は 2 つあった。

* **スクロールが次のフレームになる**: 実行中の印は、連続実行のフレームの処理（`requestAnimationFrame`）の中で届く。React は、`useSyncExternalStore` の更新を同じ処理の中で画面に反映し、エディタへ印を渡す `useEffect` も、そのまま続けて走らせる。印の付け替えはその場で描かれるが、行を見せるスクロールは CodeMirror の測り直しに頼んでいたので、次のフレームで行われていた。その間のフレームは、印だけが先に画面に出る。
* **2 回動かすことがある**: 連続実行は、印を渡す前に次のフレームを頼む。そのため、次のフレームでは、連続実行の処理（新しい印を渡し、もう一度スクロールを頼む）が CodeMirror の測り直しより先に走り、頼んだスクロールが 2 つ積まれる。2 つは、同じ測り直しの中で同じ配置を読み、それぞれ同じ量を足していた。直す前のビルドにスクロールを数える仕掛けを入れて 4 秒調べると、98 フレームのうち、スクロールしたフレームは 40。40 フレームとも 2 回動かしており、うち 19 フレームは同じ量を 2 回足して、行を通り越していた（例: 0 → 4,295 → 8,590 ピクセル）。

**直したこと**（`src/ui/editor/source-editor-view.ts`）

* `setExecutionMarks`: 実行中の行が変わったら、印を付け替える前に配置を読み、行が枠の外にあれば、行と 1 行分の余白が見えるように、印の付け替えと同じときに枠のスクロール位置を動かす。測り直しは待たない。
* 動かした先の行は、まだ描かれていないことがある。そこで、余白の行（下へ動かすなら次の行、上へ動かすなら前の行。動かした後に枠の端に来る行）を、スクロールの目標（`EditorView.scrollIntoView`）として印と同じ更新で CodeMirror に渡す。CodeMirror は、目標を渡されると、その行が入るように描く範囲をその場で決め直して描くので、動かした先を描いてから画面に出る。
* CodeMirror は、渡された目標を次の測り直しで処理する。既定の処理はページ全体もスクロールするので、`EditorView.scrollHandler`（`followScrollHandler`）で引き受ける。渡した目標と同じもの（`SelectionRange` が同じオブジェクト。→ P4-16 で、目標に付けた印で見分ける形に替えた）なら、そのときの配置で実行中の行が見えているかを確かめ、外れていれば枠の中だけを動かす。もう動かしてあるので、ふつうは何もしない。ほかの目標（カーソルの移動、エラーの行へ移るときなど）は、これまでどおり CodeMirror に任せる。
* P4-14 の `REMEASURE` は無くした。スクロールを頼む形をやめたので、2 回動かすこともなくなった。
* 実行中の行が変わらないとき、見えているときは、これまでどおり動かさず、目標も渡さない。

**ブラウザで確かめたこと**（Chrome。P4-14 と同じく、本番用のビルドを `vite preview` で配り、直す前のビルド（`3002445`）を別のポートで配って、同じ手順で比べた）

* 手順は P4-14 と同じ（BASIC で `10 A=A+1` / `20 GOTO 10` を `RUN`、4 MHz。フレームごとに、画面に出た直後の状態を調べる）。「遅い状態」は P4-14 と同じく、作ったばかりでクリックしていないタブ。「速い状態」は、ページをクリックした後のタブ。速度は、調べているあいだ、画面の速度の表示を 0.5 秒ごとに読んだ値。

| 状態 | ビルド | エディタのフォーカス | 調べたフレーム | スクロールしたフレーム | 空白・一部が空白 | 強調した行が枠の中に見えている | 速度（M T-states/s、平均と範囲） |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 遅い | 直す前 | 無し | 300 | 122 | 0・0 | 68 | 3.65（3.19〜3.94） |
| 遅い | 直す前 | あり | 300 | 127 | 0・0 | 78 | 3.67（3.05〜3.97） |
| 遅い | 直した後 | 無し | 300 | 197 | 0・0 | **300** | 3.04（2.19〜3.56） |
| 遅い | 直した後 | あり | 300 | 233 | 0・0 | **300** | 3.13（2.57〜3.59） |
| 速い | 直す前 | 無し | 300 | 141 | 0・0 | 42 | 4.00（変わらず） |
| 速い | 直した後 | 無し | 300 | 237 | 0・0 | **300** | 4.00（変わらず） |

* 直した後は、どのフレームでも、強調した行が枠の中に見えている。覆っている割合がいちばん低いフレームでも 1.00。ページ全体がスクロールしたことは無い。
* スクロールを数える仕掛けを入れて 4 秒調べると（遅い状態）、直した後は 90 フレームのうち 68 フレームでスクロールし、どれも 1 回だけだった。直す前は 109 フレームのうち 51 フレームで、うち 49 フレームが 2 回。
* 速い状態で、Pause の後の Step 60 回: 毎回、画面に出た直後に強調した行が枠の中に見えている（22 回はスクロールした。空白は無い）。Step Back 20 回も、毎回見えている。
* エディタにカーソルを置いて cmd+↓ を押すと、エディタは文書の末尾までスクロールし、ページ全体は動かない（ほかの目標は CodeMirror の既定の処理のまま）。

**残ること**: 遅い状態で BASIC のプログラムを走らせているあいだの速度が、約 3.66 → 約 3.08 M T-states/s に下がった（フレームは 4 秒で 109 → 90）。

* 直す前は、行を通り越したり、前のフレームの行の周りに留まったりして、スクロールしないフレームが多かった。直した後は、実行中の行に毎フレーム追いつくので、エディタが描く範囲を入れ替えるフレームが増え（スクロールしたフレームは 300 のうち 122〜127 → 197〜233）、その分だけ画面の側が重くなったとみられる。
* 速い状態では 4.00 M のままで、下がっていない。遅い状態の BASIC の実行中は、ステップ 8 でも 4MHz に届いていなかった（3.0〜3.9 M。P4-12 のステップ 8 の「残る限界」）。
* 戻すには、連続実行中にエディタを追いかける回数を減らす（例えば、数フレームに 1 回だけ追いかける）ことになる。追いかける決まり（P2-8.5）を変えることになるので相談し、**このまま受け入れる**と決めた（2026-12-15）。速い状態では速度が変わらず、どちらの状態でも実行中の行が毎フレーム見えているため。追いかける決まりは変えない。

**テスト**: `tests/ui/editor/source-editor-view.test.tsx` の P4-14 の 3 件を、6 件に置き換えた。happy-dom には配置が無いので、枠の高さと文書の先頭の位置を決めて調べる。

* 下へ外れたとき: その場で（測り直しを待たずに）、行と余白（1 行分）を見せる量だけ動かし、次の行を目標として渡す。
* 上へ外れたとき: 同じように戻し、前の行を目標として渡す。
* 見えているとき、実行中の行が変わらないとき: 動かさず、目標も渡さない（行が枠の外にあっても）。
* 400 行の文書で、枠から遠い行へ移ったとき: 印を付け替えたその場で、行と余白の行が描かれている（下へ移るときと上へ戻るとき）。
* 渡した目標を受け取ったとき: 1 度だけ引き受け、そのときの配置で行が外れていれば見せ直す。同じ目標が 2 度目に来たら、CodeMirror に任せる。
* ほかの目標: 渡した目標が残っているあいだでも CodeMirror に任せ、動かさない。

変異チェックは 12 通りで、テストがすべて気づく（その場で動かさない、目標を渡さない、目標を実行中の行にする、余白の行を逆の向きにする、行が変わらなくても動かす、余白を取らない、`scrollHandler` を登録しない、どの目標も引き受ける、引き受けた目標を忘れない、受け取ったときに確かめ直さない、目標を覚えない、枠の高さの読み違え）。CodeMirror が、目標を渡されるとその場で描く範囲を決め直すことは、テストでも確かめている（上の 400 行の件）。同じフレームで画面に出ることは、ブラウザで確かめた。

**確かめたこと**: 型検査・lint・ビルド: 問題なし（ビルドの JS は 853.77 kB、gzip 260.64 kB）。テスト: 109 ファイル・4,984 件が通る。core は変えていないので、`ZEXDOC` は走らせ直していない。

### P4-16. Codex レビュー（2 回目）への対応

前回のレビュー（P4-13）の後の 4 コミット（`683b292..7552645`。P4-13〜P4-15）を、Codex にレビューしてもらった（2026-12-15）。単位は 2 つ。

1. core・BASIC ROM・逆アセンブラ・`ZEXDOC` のハーネス
2. UI（逆アセンブルの表と、エディタのスクロール）

指摘は 6 件（Critical 1、Major 2、Minor 3）。どれも、Codex のテストを走らせ、BASIC はスタックへ書く番地を調べて、事実であることを確かめた。重さは、確かめた結果で付け直した。前回直したほかの箇所（`eiDelay`、停止中のブレークポイント、`resultAt`、`CHKIO`、表の行の番号、`useMemo` の依存）には指摘が無かった。P4-15 が頼っている CodeMirror の 3 つの動き（目標を渡すとその場で描く範囲を決め直す、`scrollHandler` が `true` を返すと既定の処理をしない、渡した `SelectionRange` をそのまま渡す。ただし文書が変われば写し直す）は、Codex が CodeMirror のソースで確かめた。

**(a) 直したもの**

| 指摘（Codex → 確かめた後の重さ） | 対応 | 節 |
| :--- | :--- | :--- |
| エディタ: 実行中に、自分ではスクロールを頼まない編集（`Mod-]` の字下げなど）をすると、CodeMirror が、まだ処理していない追いかけの目標を写し直して別のオブジェクトにする。`followScrollHandler` は同じオブジェクトかどうかで見分けていたので引き受けず、既定の処理（ページ全体もスクロールする）へ回る（Major → Major） | 目標に付けた印で見分ける。目標を渡すときに横の余白（`xMargin`）を、ほかでは使わない値（−1）にし、`followScrollHandler` はその値の目標だけを引き受ける。CodeMirror は写し直しても余白の値を引き継ぐ。目標は 1 つしか持たないので、ほかの目標が来れば置き換わる（取り違えない）。`followTargets` は無くした。引き受けた後で印が消えていれば（編集で未反映の変更になった）、何もしない | P2-8.5 |
| `ZEXDOC` のハーネス: 出力をためる配列に上限が無く、CPU を壊して出力を続けるようになると、命令数の上限に届く前にメモリを使い切りうる（Major → Minor。テストの道具の中だけ） | `runCpmProgram` に出力の上限（`maxOutput`）を足し、越えたら `'output-limit'` で止める。文字列の出力の途中でも、越えたところで読むのをやめる。`ZEXDOC` の本体は 1 件あたり 65,536 文字 | P4-7 (b)(c) |
| 逆アセンブルの表: 次に実行する行を見せる処理が、スクロール位置の state を、動かしたときだけ枠に合わせていた。スクロールのイベントより先に連続実行のスナップショットが描かれると、state が古いまま残り、見えている行（実行中の行も）を描かないことがある（Minor） | 動かさなかったときも合わせる | P2-8.5 |
| 枠が 2 行分より低いと、余白（1 行分）のせいで行が反対側へはみ出し、エディタでは届いた目標を確かめるときに逆へ動く（Minor） | `scrollDeltaToReveal` で、余白を、行が入る分までに抑える。行が枠より高いときは、上の端を合わせる。どちらも、動かした後にもう一度呼ぶと 0 になる | P2-8.5 |
| `disassembleRange` の説明に、`PC` の行の例外（CPU が見た並びだけを `DB` にする）が書いていない（Minor） | 書き足した | — |
| P4-15 の「行（と前後 1 行分の余白）が枠の外にあれば」が、実装より広く読める（Codex の補足） | 「行が枠の外にあれば、行と 1 行分の余白が見えるように」にした | P4-15 |

**(b) BASIC の `SORRY` の後のスタック（記録を直した）**

指摘（Critical）: 保存した行を `RUN` しているときに括弧が深すぎて `SORRY` になると、エラーの行を表示する処理（`PRTLN` → `PRTNUM` → `DIVIDE`）が、`PARN` の検査の後でさらにスタックを使い、`STKLMT` より下（入力の場所）へ書く。

* **事実**: 式の形 13 通り × 行番号（直接打つ・1 桁・5 桁）で、入れ子を限界まで深くして、スタックへ書く番地のいちばん低いところを調べた。
  * 直接打った式は、どの形も `STKLMT`（0x7F78）より上（いちばん低くて 0x7F7A）。式の評価のあいだは、決定 A の検査が守っている。直接打った行の誤りは、行を表示せずに再始動する。
  * 保存した行では、`STKLMT` より下へ書くのは、エラーの行を表示する処理だけ。行番号の桁が多いほど深い。いちばん低いのは、5 桁の行番号で、比較・負・足し算・掛け算・配列を重ねた式の 0x7F68（16 バイト下）。
  * `GOSUB` / `FOR` を限界まで深くした場合（P4-13 の「残る限界」）も、測り直した。5 桁の行番号で 0x7F54、`FOR` を重ねると 0x7F4C。
* **壊れるもの**: 無い。どの場合も、変数（`VARBGN` 0x7F00〜0x7F35）とプログラムの領域は変わらなかった（`LET` の代入と `RND` の種を除く）。下がった先は入力の場所（0x7F37〜0x7F76）の中で、そのとき入力の場所は、使い終わった `RUN` の行を持っているだけ（次の入力で上書きされる）。`INPUT` の誤りは、行を表示する処理を通らない。
* **決めたこと**（2026-12-15。案 1 で合意）: コードは変えず、記録を直す。P4-13 (c) の「どの形も `STKLMT` より上」は直接打った式の測定だったので、その旨と、ここへの案内を書いた。「残る限界」の数値も直した。ほかの案は 2 つ。
  * 余裕（`STKMRG`）を 48 バイト以上に増やす: 括弧で入れ子にできる深さが 2 段ほど減る。`GOSUB` / `FOR` のエラーの表示は、これでも入力の場所へ下がる。
  * エラーを出す処理で、行を表示する前にスタックを戻す: 元のソースを大きめに変え、`INPUT` の誤りから戻る道にも気を配ることになる。

**テスト**

* Codex が出したテストは 48 件（6 ファイル）。直す前のコードでは、10 件が指摘のとおりに失敗した（BASIC 4、エディタ 4、逆アセンブルの表 2）。
* そのまま入れたもの（4 ファイル・27 件）:
  * `tests/core/board/phase4-review-regressions.test.ts`: 命令が決まる前の `peek` から `eiDelay` が消えて見えないこと、履歴が一周した後の `HALT`・NMI・`RETN` と `resultAt`
  * `tests/assembler/phase4-review-regressions.test.ts`: `PC` の 4 バイトの `DB` が、対応表の複数の行やメモリの末尾をまたぐとき
  * `tests/ui/model/disassembly-window-extremes.test.ts`: 描く範囲の、端数のある高さとスクロール位置
  * `tests/ui/panels/disassembly-scroll-boundaries.test.tsx`: スクロール位置の state と枠の食い違い（直す前は 2 件が失敗）
* 書き直して入れたもの:
  * `tests/roms/tiny-basic-review-regressions.test.ts`（20 件）: Codex のテストは「`STKLMT` より下へ書かない」を確かめていたので、決めたこと（(b)）に合わせて、「直接打った式は `STKLMT` より下へ書かない」「保存した行のエラーの表示は入力の場所の先頭より下へ書かず、変数とプログラムは変わらない」「いちばん深い例は 0x7F68」「`GOSUB` / `FOR` を限界まで深くしても入力の場所の中」にした。`SORRY` のくり返し、`INPUT` の深い式、Break の優先順位の 3 件はそのまま。
  * エディタ: Codex のファイルは入れず、再現の条件を `tests/ui/editor/source-editor-view.test.tsx` へ書き直して入れた。写し直された目標（字下げ）、編集で印が消えた後、同じ位置へのカーソルの移動、低い枠（上と下）、文書の先頭と末尾、高さ 0。写し直しを確かめる 3 件は、CodeMirror の内部（`viewState.scrollTarget`）を読む（形が変わったら失敗する）。P4-15 の「同じ目標が 2 度目に来たら CodeMirror に任せる」は、印で見分ける形では当てはまらない（CodeMirror は最新の目標しか持たない）ので、「2 度目も引き受け、見えていれば動かさない」に替えた。Codex のファイルの「古い目標が届いたら任せる」も同じ理由で入れていない。
  * `tests/ui/model/scroll.test.ts`（2 件）、`tests/zexdoc/harness.test.ts`（2 件）。
* 全体で 4,984 件から 5,041 件（114 ファイル）になった。

**変異チェック**: 直した箇所を 1 か所ずつわざと壊す確認は 13 通りで、テストがすべて気づく（エディタ 5: どの目標も引き受ける、印を付けない、印が消えていたら任せる、届いたときに確かめ直さない、余白の行を文書の中に収めない。スクロール量 4: 余白を抑えない、高い行の扱いを外す、余白を枠の高さで抑える、高い行は下の端を合わせる。逆アセンブルの表 1。ハーネス 3: 上限で止めない、上限ちょうどで止める、越えた分を返す）。テストで確かめられないものが 2 つある。文字列の出力の途中で読むのをやめること（返す出力は同じで、違うのはためる量だけ）と、`ZEXDOC` の本体が上限を渡していること（本体は既定のテストに入っていない）。

**`ZEXDOC`**: ハーネスを変えたので、走らせ直した。67 件がすべて通る（`npm run test:zexdoc`、242 秒。前回までと同じくらい）。

**ブラウザで確かめたこと**: エディタの指摘（写し直された目標）を、直す前のビルド（`7552645`）と直した後のビルドで比べた（Chrome、4MHz）。

* 手順: BASIC で `10 A=A+1` / `20 GOTO 10` を `RUN` し、ページを下へ 500 px スクロールしてエディタの上の端を画面の外に出す。カーソルを文書の先頭に置いて `Mod-]`（字下げ）を押し、300 ms 待ってページの位置を見て、`Mod-z` で戻す。これをくり返す。
* 直す前: 12 回のうち 4 回、ページが 500 → 264 px へ跳んだ（エディタの上の端が画面の上に来る位置。既定の処理がページもスクロールした）。カーソルを追いかけの目標より後ろに置いたときは、写し直しが起きないので跳ばない。
* 直した後: 8 回とも跳ばない。`Mod-z` の後は、エディタが元の文書に戻り、実行中の行を追いかけ直す。
* 直した後のビルドで、編集しないで実行しているあいだは、エディタと逆アセンブルの表のどちらも、120 フレームすべてで実行中の行が枠の中に見えている（P4-15 の動きは変わらない）。

**確かめたこと**: 型検査・lint・ビルド: 問題なし（ビルドの JS は 853.81 kB、gzip 260.64 kB）。テスト: 114 ファイル・5,041 件が通る。

---

## Stage 1: v1.0.0 の公開準備

**状況: 実装完了（2026-12-15）。Codex レビュー済み（指摘への対応は S1-11、再レビューへの対応は S1-12・S1-13・S1-14・S1-15・S1-16）。** 仕様は Gemini のロードマップ（2026-12-15。利用者から受け取った）と、S1-9 の確認事項への Gemini の答え（同日）。要件は、Gemini が `requirements.md` に「Stage 1」の節として書き足した（同日。ステップ 0 のコミットに入れた）。S1-8 のステップ 0 から実装し、記録は S1-10 に書く。1 ステップを 1 コミットにし、Stage の最後に Codex のレビューを受ける。

### S1-1. 範囲

| # | 作るもの | 完了の条件 |
| :--- | :--- | :--- |
| 1 | 日英の切り替え（`src/ui/i18n/`） | 画面の文（S1-3 (e) の「切り替える」もの）が、日本語と英語で切り替わる。辞書のキーの抜けは `npm run typecheck` で見つかる |
| 2 | URL での受け渡しと、共有のボタン | `lang`・`sample`・`code` で、開く画面が決まる。壊れた URL でも落ちず、警告を出して既定のサンプルを開く。共有のボタンで、今のソースの URL をコピーできる |
| 3 | README・LICENSE・ビルドの整理 | README が日英の 2 つ。`LICENSE`（MIT）。第三者のもののライセンスを書き分ける。ビルドの 500 kB の警告が消える |
| 4 | GitHub Pages への自動の公開 | `main` への push で検査とビルドが走り、`/z80-lens/` に公開される。`ZEXDOC` は手動のワークフロー |

Stage 1 で作らないもの:

* ロードマップの Stage 2a〜3 のもの。
* `autorun`（無限ループの共有を避ける）。
* `src/core/` の変更（要らない）。
* BASIC の遅延読み込み（S1-5 (d)）。
* 日英のほかの言語（辞書は、増やせる形にしておく）。

### S1-2. 設計の前の状態（2026-12-15 に調べたこと。数は、その時点のもの）

* **画面の文**: 日本語の文は、`src/ui/model/` の 7 ファイル（約 50 行）と、`src/ui/panels/` の 14 ファイル（約 120 行）にある。
  * model: 状態の文、停止の理由、履歴の位置、レジスタとフラグの説明、デバイスの表示、メモリとスタックの説明、速度の「最高速」。
  * panels: 見出し、ラベル、`aria-label`、`title`、案内。
  * `src/core/` と `src/assembler/` には、画面に出る日本語は無い（アセンブルのエラーは ASM80 の英語の文）。
* **サンプルと BASIC**: 表示名と説明は、`src/roms/` の `SampleProgram`（`title`・`description`）に、日本語で 1 つずつある。
  * ソースのコメントは、サンプル 9 本で約 170 行、BASIC で約 80 行（冒頭の説明と、`[Z80 Lens: ...]` の 27 行）が日本語。BASIC の元のソース（tiny2.a80）のコメントは英語のまま。
  * テストが確かめていること: ソースの 1 行目が `; <表示名>` であること。`arithmetic-flags` のコメントの `S=1` などが、実際に立つフラグと一致すること。BASIC の `[Z80 Lens: ...]` の文の一部。
* **ソースの大きさ**:
  * BASIC: 72,769 バイト（UTF-8）。deflate-raw で 19,993 バイト、Base64URL で 26,658 文字。
  * サンプル: 766〜3,011 バイト。Base64URL で 596〜1,712 文字。
* **ビルド**: JS が 1 ファイル 853.81 kB（gzip 260.64 kB）で、Vite の 500 kB の警告が出る。
  * グループに分けて試しにビルドすると、codemirror 284.94 kB、react 218.19 kB、アプリ 148.80 kB、asm80 128.09 kB、tiny-basic 73.09 kB になり、警告は消える（合計は変わらない）。
  * `dist/` に `ZEXDOC` のものは入っていない。
* **Vite 8**: `build.rollupOptions` は `build.rolldownOptions` の古い名前。`output.manualChunks` は非推奨で、代わりは `output.codeSplitting.groups`。同梱したライブラリのライセンスをまとめたファイルを出す `build.license` がある。
* **Node.js 24**: `CompressionStream` / `DecompressionStream`（`deflate-raw`）はある。`Uint8Array.prototype.toBase64` は無い。
* **リポジトリ**: リモートは無い。`README`・`LICENSE`・`.github/` も無い。同梱するライブラリ（React、CodeMirror とその依存、`@asm80/core`）は、すべて MIT。

### S1-3. 日英の切り替え（`src/ui/i18n/`）

**(a) 置き場所と境界**

| 置き場所 | 中身 | 依存してよいもの |
| :--- | :--- | :--- |
| `src/ui/i18n/en.ts` | 英語の辞書。型の基準（`Messages = typeof en`） | なし（純粋なデータと、文を組み立てる関数） |
| `src/ui/i18n/ja.ts` | 日本語の辞書（`const ja: Messages`） | `en.ts` の型 |
| `src/ui/i18n/index.ts` | `Lang`（`'en' \| 'ja'`）、`LANGS`、`isLang`、`LANG_LABELS`（`JA` / `EN`）、`LANG_NAMES`、`MESSAGES`、`resolveLang`（言語を決める純粋な関数） | `src/ui/i18n/` の中 |
| `src/ui/hooks/use-lang.ts` | React の文脈（`LangContext`、`useLang`、`useMessages`） | React、`src/ui/i18n/` |
| `src/ui/browser-lang.ts` | ブラウザとの間の薄い層: URL・`localStorage`・`navigator` から最初の言語を決める、選んだ言語を覚える（`browser-clock.ts` と同じ置き方） | `src/ui/i18n/` |

* `src/ui/i18n/` は、DOM も React も使わない。ルートの `tsconfig.json` の `include` に足し、`src/ui/model/` と同じく DOM の型なしで検査する。
* `src/ui/model/` から `src/ui/i18n/` を import することを許す（境界のテストに規則を足す）。`src/ui/i18n/` は、自分の中だけを import する。

**(b) 辞書の形**

```ts
// en.ts（`as const` を付けない。値の型が string になり、ja に違う文を入れられる）
export const en = {
  runState: {
    running: 'Running',
    breakpoint: (address: string) => `Stopped at a breakpoint (${address})`,
  },
  // ...
};
export type Messages = typeof en;

// ja.ts（キーの抜けや余り、関数の引数の型の違いは、型の誤りになる。引数の数は、型では揃わないことがある
// ので、messages.test.ts が実行時に比べる）
export const ja: Messages = {
  runState: {
    running: '実行中',
    breakpoint: (address) => `ブレークポイントで停止（${address}）`,
  },
  // ...
};
```

* 文の中に値を入れるものは、関数にする（語順が言語で違うため）。数の書式（`formatCount`）は、言語で変えない。
* `src/ui/model/` の、文を返す関数は、辞書（またはその一部）を引数で受け取る。例: `describeRunState(snapshot, t.runState)`（`src/ui/model/messages.ts`）。model のテストは `ja` を渡し、今の期待値をそのまま使う。

**(c) 言語の決め方**

1. URL の `lang`（`en` / `ja`）
2. `localStorage` の `z80-lens.lang`
3. `navigator.language`（`ja` で始まれば日本語、ほかは英語。言語の主な部分で比べる: `ja`・`ja-JP` は日本語、`jam` などは英語）

* `resolveLang(queryLang, storedLang, navigatorLanguage)` は純粋な関数。どれも無いか、読めないときは英語。URL と `localStorage` の値は、小文字の `en` / `ja` だけを使う（`JA` や `ja-JP` は、使えない値として次へ進む）。`localStorage` が使えない（例外を出す）ときは、値が無いものとして扱う。
* 切り替えのボタンを押したら、`localStorage` に書く。URL に `lang` があれば、`history.replaceState` で書き換える（再読み込みで元の言語に戻らないように）。
* `navigator` が無い環境では、ブラウザの言語が無いものとして決める。`history.replaceState` が例外を出すときは、URL を書き換えずに切り替える（再読み込みで URL の言語に戻るだけ）。どちらも、起動と切り替えを止めない（S1-11）。
* `<html lang>` を、今の言語に合わせる。`index.html` の初期値は `en` にする。

**(d) 画面**

* ヘッダーの右に、`JA / EN` の切り替えを置く（2 つのボタン。今の言語のほうに `aria-pressed`）。表示は、言語によらず `JA` / `EN`。
* 切り替えても、ボードと実行の状態は変わらない（変わるのは文だけ）。

**(e) 訳す範囲**

| 英語のまま | 切り替える |
| :--- | :--- |
| レジスタ名、フラグ名、ニーモニック、16 進の値 | パネルの見出しとその補足、ラベル、`title`（ツールチップ）、`aria-label` |
| デバイスの略称（`UART`、`LED`、`DIP`。見出しの中でも英語のまま。7 セグメントのパネルは略称を使わず、見出しを訳す） | 状態の文、停止の理由、警告、確かめるダイアログ |
| 主な実行のボタン（`Run`、`Pause`、`Step`、`Step Back`、`Reset`、`Assemble`） | サンプルと BASIC の表示名と説明 |
| アプリ名と標語（`Z80 Lens`、`See inside every instruction.`）、速度の値（`4 MHz` など） | 操作の案内（ソースのパネルの下にある、ブレークポイントと Assemble のキーの案内など、今ある案内の文） |
| アセンブルのエラーの本文（ASM80 の英語） | 速度の「最高速」（`Max`）、エラーの見出し（「アセンブルエラー: n 件」） |

* `aria-label` も切り替える（読み上げも、画面の言語に合わせる）。
* 「操作ガイド」は、今ある案内の文のこととした。新しい操作ガイドの画面は作らない。
* TypeScript のコードのコメントは、今のとおり日本語（開発の文書と揃える）。変えるのは、画面に出る文と、Z80 のソース（データ）だけ。

**(f) サンプルと BASIC**

* `SampleProgram` の `title` と `description` を、`LocalizedText`（`{ readonly en: string; readonly ja: string }`。`src/roms/samples/types.ts`）にする。
  * サンプルの文は、サンプルのファイルに置いたままにする（サンプルを 1 本足すときに、1 つのファイルで済む）。片方の言語が無ければ、型の誤りになる。
* ソースは 1 つのままにし、コメントを英語（ASCII）にする。例外は、BASIC の著作権者の名前（Malý）の `ý` で、出どころの説明とライセンスの表記の 2 行にある（名前は変えない。テストもこの 2 行だけを許す）。
  * 1 行目は `; <英語の表示名>`。テストは `title.en` と比べる。BASIC だけは `; <表示名> 2.0`（版を添える）。
  * フラグのコメント（`S=1 H=1` など）の書き方は変えない（テストがそのまま効く）。
  * BASIC は、冒頭の説明（使い方・出どころ・変えたところ・ライセンス）と `[Z80 Lens: ...]` を英語にする。MIT の表記と、元のソースの行とコメントは変えない。
  * コメントを変えても、どのプリセット（サンプル 9 本と BASIC）も、組み立てた結果（機械語のバイト列と開始の番地）が変わらないことを、テストで確かめる（`requirements.md` Stage 1 の 1）。変える前の結果をテストに書き留めてから、コメントを変える。
  * 行の数は、なるべく変えない（設計書やテストが行で指しているところが動かないように）。変わるときは、テストと設計書を合わせて直す。
* 設計書の中で、サンプルの日本語のコメントを引いているところは、英語に合わせて直す。

**(g) テスト**

* `App` は、最初の言語を props（`initialLang`）で受け取る。`main.tsx` が (c) の順で決めて渡す。今の画面のテストは `initialLang="ja"` で描く（期待値の日本語は、そのまま）。
* パネルを単独で描くテストは、言語の文脈で包む（テストの道具 `tests/helpers/lang-wrapper.tsx` の `langWrapper(lang)` を、Testing Library の `render` の `wrapper` に渡す）。`useMessages` は、文脈が無ければ例外を出す（黙ってどちらかの言語にならないように）。
* 足すテストは S1-7。

### S1-4. URL での受け渡しと共有

**(a) 受け取るもの**

| 名前 | 値 | 意味 |
| :--- | :--- | :--- |
| `lang` | `en` / `ja` | 言語（S1-3 (c) の 1 番目） |
| `sample` | サンプルの `id`（`led-counter`、`tiny-basic` など） | そのサンプルを開く。勧める速度があれば、その速度にする（一覧から選んだときと同じ） |
| `code` | `1.<Base64URL>` | そのソースをエディタに入れる（アセンブルはしない。(b)）。`sample` より優先する。共有のボタンは `#code=`（URL の `#` の後ろ）に置く。読むときは `?code=` も受け付け、両方あれば `#` のほうを使う（S1-9 の 2） |

* `autorun` は作らない。ほかの名前は無視する（警告も出さない）。
* 開いた後に、URL は書き換えない（`lang` の切り替えを除く）。再読み込みすると、同じ画面に戻る。

**(b) 開く順序と、うまくいかないとき**

1. `code` があれば、ほどいてエディタに入れる。アセンブルはしない（ボードは空のまま、速度も変えない）。ほどけなければ警告を出し、2 へ。
2. `sample` があれば、その `id` のサンプルを開く（アセンブルして、ボードに載せる）。無い `id` なら警告を出し、3 へ。
3. 既定のサンプル（一覧の最初）を開く（今の起動と同じ）。

* `code` のソースをアセンブルしないのは、他人が作ったソースを、利用者が見る前にアセンブルしないため（S1-11 の決定）。アセンブラ（ASM80）の `.REPT` やマクロ、`DS` は、上限なく展開するので、小さなソースでも、アセンブルに大きなメモリと時間を使わせられる。サンプル（`sample` と既定）は、このアプリのものなので、今までどおり載せる。
* `code` のソースを入れたときは、ヘッダーの下に「URL のソースをエディタに入れました。Assemble を押すと、ボードに載ります。」の帯を出す（`role="note"`、`aria-live="polite"`。警告ではないので `alert` にしない。言語で切り替わる）。
  * プログラムが載ったら（Assemble・サンプルの読み込み）消える。アセンブルのエラー、エディタの書き換え、Step では消えない。「閉じる」でも消える。
  * ソースのパネルは「未反映の変更あり」になり、Assemble のボタンが目立つ（今までの、手を加えたときの表示と同じ）。これは、エディタのソースがボードに載せたソースと違うときの表示なので、ボードもソースも空のとき（空のソースの `code`）と、載っているのと同じソースを入れたときは出ない（帯は出る。S1-12）。

* 警告は、ヘッダーの下に、閉じられる帯で出す（言語で切り替わる）。例外は投げない。
  * 帯には、開けなかった理由（読めない版・大きすぎる・読めない・無いサンプル）と、代わりに開いたプログラムの表示名を出す。URL の中の文字（サンプルの名前や版）は、文に入れない（他人が作った URL の文字を、このアプリの警告として見せないため）。
* `lang` の値が違うときは、警告を出さずに、次の優先順位へ進む。
* アセンブルのエラーは、利用者が Assemble を押したときに出る（ソースはエディタに入っている）。エラーの行は、エディタとアセンブラと同じ数え方（LF・CRLF・CR だけの改行）で、ソースの行の数に収める。URL のソースは、CR だけの改行のこともある（S1-12）。

**(c) `code` の形**

* `1.` + Base64URL（`=` なし）。中身は、UTF-8 のソースを deflate-raw で圧縮したもの。`1` は形の版で、版が `1` 以外の数字なら「この版の URL は読めない」の警告を出す。`.` が無い、版が空・数字でない（`v1` など）ものは「読めない」。
* 圧縮は `CompressionStream('deflate-raw')`、展開は `DecompressionStream('deflate-raw')`。Base64URL は、`btoa` / `atob` と文字の置き換えで書く（Node.js 24 に `Uint8Array.toBase64` が無いため）。外部のライブラリは使わない。

**(d) 上限と安全**

* 展開した後の大きさの上限は、256 KiB（262,144 バイト。S1-9 の 3）。展開は少しずつ読み、上限を越えたら、そこでやめる（小さな URL から大きなデータが出てくるのを防ぐ）。
* 符号化した文字列の長さにも上限を置き、展開の前に断る。UTF-8 として読めないもの（`TextDecoder` の `fatal: true`）も断る。
  * 長さの上限（`MAX_CODE_LENGTH`）は 350,893 文字。版と区切りの 2 文字と、「256 KiB + 1 KiB」の Base64 の長さ。deflate は、圧縮の効かないデータをそのまま入れる（増えるのはブロックの見出しの数十バイト）ので、上限の中のソースから作った `code` は、どれもこれに収まる（テストで確かめる）。
  * 断る順: 版 → 長さ → Base64URL → 展開 → UTF-8。版を先に見るので、別の版（数字）の長い `code` は「読めない版」になる。
* 入れたソースは、エディタが色分けする（`src/ui/model/asm-tokens.ts`）。長い 1 行（上限いっぱいの 256 KiB）でも、行の長さに比例する手間で終える（同じところを読み直さない。S1-12）。

**(e) 共有のボタン**

* ソースのパネルの見出しの右に置く（「URL をコピー」/「Copy URL」）。押すと、今のエディタのソースから URL を作り、`navigator.clipboard.writeText` でコピーする。2 秒ほど「コピーしました」/「Copied」を出す。
* 手を加えていないサンプル（BASIC を含む）なら `?sample=<id>`、ほかは `#code=`。`lang` は付けない（受け取った人の言語で開く）。
* 上限を越えるソースでは、URL を作らずに、その旨を出す。コピーに失敗したら（権限が無いなど）、URL を選んだ状態の入力欄で出し、手でコピーできるようにする。
* URL は `location.origin + location.pathname` から作る（`/z80-lens/` の下でも、そのまま動く）。
* 結果（コピーした・大きすぎる・作れない・手でコピーする欄）は、ボタンの下に、エディタに重ねた小さな枠で出す。見出しの並びの幅が変わらないように。
  * 「コピーしました」は 2 秒で消える（続けて押すと数え直す）。ほかは「閉じる」か Escape で閉じ、ボタンにフォーカスを戻す。Escape は、フォーカスがボタンにあっても、枠の中にあっても受け取る（「大きすぎる」「作れない」のときは、フォーカスはボタンに残る）。
  * 結果は、押したときのソースのあいだだけ出す（ソースが押したときと違うあいだは出さない。手を加えた後に元へ戻すと、また出る。中の URL は、そのソースのもの）。また出るときは、フォーカスを動かさず、手でコピーする欄の文字も選び直さない（取り消しの最中に、エディタからフォーカスを奪わないため。S1-12）。続けて押したときは、最後に押した分の結果だけを出す。
  * 読み上げには `aria-live="polite"` で伝える（`role="status"` は、実行の状態の表示が使っている）。

**(f) 置き場所**

* `src/ui/url-share.ts`: 符号化と復号（`encodeSharedSource`・`decodeSharedSource`、上限つきで読む `readLimited`）、URL から受け取るものの読み取り（`readShareParams`）、開くものを決める関数（`planStartup`、(g) の `planHashChange`）、決めたものを Workbench に入れる `openStartup`（`code` はエディタだけ、サンプルは載せ始める）、帯に出すもの（`ShareNotice`。警告と、エディタに入れた知らせ）、共有の URL を作る `buildShareUrl`。`location` と `clipboard` には触れない（呼ぶ側が URL などを渡す）。テストは Node.js の環境で走らせる。
* 起動のときは、`main.tsx` が `openStartup` に `location.href` を渡し、結果の帯を `App` に渡してから描く。同じ `href` を `App` にも渡す（(g) の、起動の処理の間の変化）。帯は `src/ui/panels/UrlNotice.tsx`（警告と知らせ）、共有のボタンは `src/ui/panels/ShareButton.tsx`。
* 開いた後の `#` の後ろの変化（(g)）は、`src/ui/hooks/use-hash-share.ts` が受け取り、エディタに入れる前の確かめは `src/ui/panels/UrlConfirm.tsx`。

**(g) 開いた後に `#` の後ろが変わったとき**（ステップ 5 の後に足した。利用者が案 A を選んだ）

* 開いているページと `#` の後ろだけが違う URL を、同じタブのアドレス欄に貼って開くと、ブラウザはページを読み直さず、`hashchange` だけを送る（戻る・進むも同じ）。これを受け取り、`#code=` のソースをエディタに入れる（アセンブルはしない。(b) と同じ。S1-11 で変えた）。
* 見るのは `#code=` だけ。`?` の部分が変われば、ブラウザがページを読み直すので、起動のときの読み取り（(b)）になる。
* することは `planHashChange` が決める:
  * `#code=` が無い、または今のソースと同じ → 何もしない（前の確かめは、変化が届いた時点で消している）。
  * 読めない → 警告の帯に、理由と「エディタの内容は、そのままです。」を出す。エディタとボードは変えない（前の確かめは消えていて、確かめていたソースは開かない）。
  * 今のソースが、失われても困らないもの（空・手を加えていないサンプル）→ そのままエディタに入れる。
  * ほかのソース → 入れる前に確かめる（ヘッダーの下に「開く」「やめる」。サンプルの選択の確かめと同じ形）。URL から入れたソースも、サンプルでなければ「ほかのソース」として扱う（失われる前に確かめる）。
* エディタに入れたら、前の警告の帯を「Assemble を押すと載る」帯（(b)）に替える。ボードは前のプログラムのまま（実行中なら、そのまま動く）。入れる前の確かめを出すときも、前の帯を消す（帯は前の URL についてのものなので。「やめる」を選んでも戻さない）。速度は変えない（起動のときの `#code=` と同じ）。
* 続けて変わったときは、最後の変化の分だけを使う（先の分のほどきが後から終わっても使わない）。
  * 変化が届いた時点で、前の確かめを消す（ほどき終わるのを待たない。新しい URL をほどいている間に、古い URL の「開く」を押せないように）。
  * 確かめには、それを出した変化の番号を持たせ、いま出している確かめの番号と比べる。「開く」「やめる」は、いま出している確かめのものだけが効く。閉じた確かめ・前の変化の確かめの（描き直す前の古い）「開く」「やめる」は、何もしない（いま出している確かめも消さない）。変化が届いたとき・開いたとき・やめたときに、いま出している確かめの番号をすぐに外す（描き直しを待たない。S1-12）。
  * 受け取るのをやめた後（画面を外した後）は、残った「開く」「やめる」は何もしない。受け取り直したとき（effect の再実行）は、出している確かめを残し、また効くようにする（S1-13）。
  * 受け取り直したときは、扱った `#` の後ろも覚えている（effect の外に持つ。やめた確かめを出し直さず、出している確かめを作り直さない）。ほどいている途中で受け取るのをやめたときは、受け取り直したときに、いまの URL をもう一度ほどく（前の結果は使わない。S1-14）。
  * `workbench` が替わったら、出している確かめを閉じる（前のボードの内容をもとに決めたもの。替える前の古い「開く」が、前のボードを変えないように）。ほどいている途中なら、新しいボードについてほどき直す。App は替えない（S1-14）。
    * 閉じるのは、替えた描画を画面に出すとき（layout effect の後片付け。同じコンポーネントで後に書いた layout effect より先に走る）。確かめには、それを決めたボードを持たせ、いまのボードのものでなければ描かない。「開く」「やめる」も効かない（替えた描画の後に、古い関数・新しい関数のどちらを呼ばれても。S1-15）。
  * 「開く」の帯は、最後に描いたときの `setNotice` に出す（`setNotice` が替わる前に描いた「開く」も。S1-15）。
  * 「開く」「やめる」は、描き終えた後の操作（クリックなど）から呼ぶもの（App は、ボタンの `onClick` だけで呼ぶ）。React は、子のコンポーネントの layout effect を親のものより先に走らせるので、このフックを呼ぶコンポーネントの子が layout effect から呼ぶときは、次の 2 つを保証しない（S1-16 (b)）: ボードを替えたコミットの後片付けから、替える前の「開く」を呼ぶ（前のボードに入れることがある）。`setNotice` を替えたコミットの準備から「開く」を呼ぶ（帯を前の `setNotice` に出すことがある）。
  * ほどく処理が失敗したとき（ふつうの読めない URL は警告として返るので、内部の誤りだけ）は、コンソールに出し、エディタと帯は変えない。ほどいている途中の印も外す（受け取り直しても、ほどき直さない）。前の変化の失敗は、ほかの結果と同じく使わない（S1-15）。
  * 最後に扱った `#` の後ろと同じものへの変化は扱わない。ブラウザは送らないが、念のため（扱った後に出した確かめを、消してしまわないように）。テストの環境（happy-dom）は、`history.replaceState` でも少し後に `hashchange` を送るので、この決まりが要る（起動の処理の間の変化のテストは、この `hashchange` を、画面より先に付けた受け取り手で止める。届いても届かなくても同じに試せる。S1-13）。
* 起動の処理（ほどく・載せる）の間は、まだ受け取っていない。初めて受け取り始めたときに、起動のときの URL（`main.tsx` が渡す）と `#` の後ろが違えば、変わったときと同じように扱う。`?` の部分は比べない（`lang` の書き換えと取り違えないように）。受け取り直したときは、起動のときの URL を使わない（S1-14）。
* URL のソースを入れる前の確かめは、サンプルの選択の確かめと合わせて、一度に 1 つだけ出す。どちらかを出すとき、または確かめずに入れる・読み込むときに、もう一方を閉じる。サンプルの選択の確かめ（選んだ `id`）は `App` が持ち、`SampleSelect` に渡す。一覧の表示も、閉じた確かめのサンプルの名前を残さない。
  * サンプルの選択から URL の確かめを閉じるのは、「やめる」（`cancelPending`）ではなく、どの確かめも閉じる `closePending`。ほどき終わって次の確かめを出すことにした後、描き直す前に選んでも、その確かめも閉じる（「やめる」は、前に描いた確かめのものなので、次の確かめを閉じない。S1-13）。

### S1-5. リポジトリとビルド

**(a) README**

* `README.md`（英語）と `README.ja.md`（日本語）。冒頭に `[English](./README.md) | [日本語](./README.ja.md)` を置く。
* 見出しは、日英で同じ並びにする: 概要とデモの URL、特徴、キーボードの操作（F9、Ctrl / ⌘ + Enter、ターミナルの Ctrl+C など）、URL のパラメーター（`lang`・`sample`・`code`。S1-4）、ローカルでの開発（`npm ci`・`dev`・`typecheck`・`lint`・`test`・`test:zexdoc`・`build`・`check:dist` と、`/z80-lens/` の下に置くときのビルド）、ライセンス。
* デモの URL は `https://rex0220.github.io/z80-lens/`（S1-9 の 4）。
* 日英が離れないように、テスト（`tests/scripts/repository-files.test.ts`）で、次を確かめる。文の中身は比べない。
  * 1 行目が相互のリンク。見出しの数と、節ごとの表の行の数が同じ。
  * コードのブロック（行の終わりの `# ...` の説明を除く）、`...` で囲んだもの（ポート・番地・名前）、キー（`<kbd>`）、リンク先が同じ。
  * 書いた `npm run ...` が `package.json` にある。`?sample=` の id がプリセットにある。サンプルの数が今の一覧の数。デモの URL が `homepage` と同じ。ライセンスの節に 3 つの区分と `dist/third-party-licenses.md`。

**(b) LICENSE と、ライセンスの書き分け**

* ルートに `LICENSE`（MIT）を置く。著作権の表記は `Copyright (c) 2026 rex0220`（S1-9 の 4）。
* README のライセンスの節で、次の 3 つを書き分ける。
  * アプリ本体: MIT（`LICENSE`）。
  * 同梱の Palo Alto Tiny BASIC 2.0（`src/roms/basic/`）: 元のソースの表記は「@COPYLEFT ALL WRONGS RESERVED」。もとにした tiny2.a80 を含むリポジトリ（maly/arduino8080basic）は MIT（Copyright (c) 2017 Martin Malý）。この表記はソースの冒頭に残してあり、ビルドしたものにも入る。
  * テストだけで使う `tests/fixtures/zexdoc/`: GPL v2 以降（「version 2 … or any later version」）。`dist/` には入らない（S1-6 (c) で確かめる）。
* 同梱したライブラリ（React、CodeMirror、`@asm80/core` など。すべて MIT）の表記は、`build.license` で、`dist/` にライセンスのファイル（`third-party-licenses.md`）として出す（S1-9 の 5）。

**(c) `package.json`**

* `version` を `1.0.0`（ステップ 9）、`license` を `MIT` にし、`description` を英語にする。`private: true` は残す（npm には出さない）。
* `homepage` はデモの URL、`repository` は `{ "type": "git", "url": "git+https://github.com/rex0220/z80-lens.git" }`（S1-9 の 4）。
* `package-lock.json` のルートにも `license` が入る（`npm install --package-lock-only` で揃える）。

**(d) チャンクの分け方**

* `build.rolldownOptions.output.codeSplitting.groups` で、次の 4 つに分ける（Vite 8 では `manualChunks` が非推奨のため）。
  * `react`（react・react-dom・scheduler）
  * `codemirror`（`@codemirror/*`・`@lezer/*` と、その依存の `@marijn/*`・`style-mod`・`w3c-keyname`・`crelt`）
  * `asm80`
  * `tiny-basic`（`src/roms/basic/`）
* どれも最初に読み込むので、最初に読む量は変わらない。変わるのは、500 kB の警告が消えることと、ライブラリを変えないかぎりブラウザのキャッシュが効くこと。
* BASIC を選ぶまで読み込まない（動的な import）ようにすれば、最初に読む量は 73 kB ほど減る。ただ、一覧と「手を加えていないサンプルか」の判定がソースを使うので、`src/roms/` の形を変えることになる。Stage 1 ではしない。

### S1-6. GitHub Pages への公開と v1.0.0

**(a) `base`**

* `vite.config.ts` の `base` を `process.env.VITE_BASE_PATH || '/'` にする（空のときも `/`）。手元の `dev`・`preview` は `/`、GitHub Actions のビルドだけ `/z80-lens/`。`/z80-lens/` でビルドしたものを手元で見るときは、`preview` にも同じ値を渡す。
* アプリは、絶対パスで資源を読んでいない（エントリは Vite が書き換える）。共有の URL は、S1-4 (e) のとおり、ページの場所から作る。

**(b) `.github/workflows/deploy.yml`**

* きっかけ: `main` への push と、手動（`workflow_dispatch`）。pull request では走らせない。
* ビルドのジョブ（`timeout-minutes: 20`。権限は上の既定の `contents: read` だけ）:
  1. `actions/checkout`（`persist-credentials: false`。後の手順で git に書かないので、認証の情報を残さない）
  2. `actions/setup-node`（Node.js 24、npm のキャッシュ）
  3. `npm ci`
  4. `npm run typecheck` → `npm run lint` → `npm run test`
  5. `VITE_BASE_PATH=/z80-lens/ npm run build`
  6. (c) の確かめ（`node scripts/check-dist.mjs dist --base /z80-lens/`）
  7. `actions/upload-pages-artifact`（`path: dist`。確かめた `dist/` を、作り直さずにそのまま出す）
* 公開のジョブ（`timeout-minutes: 15`）: ビルドの後（`needs: build`）に `actions/deploy-pages`。環境は `github-pages`。権限は `pages: write`・`id-token: write`・`contents: read`。
* 同時には走らせない（`concurrency` の `group: pages`）。走っている公開は止めない（`cancel-in-progress: false`。公式の手本と同じ）。
* アクションの版は、実装のときに公式の最新の版を確かめて、メジャーの版で固定する。2026-12-15 に確かめた最新: `actions/checkout` v7.0.1、`actions/setup-node` v7.2.0、`actions/upload-pages-artifact` v5.0.0、`actions/deploy-pages` v5.0.1 → `@v7`・`@v7`・`@v5`・`@v5`。`actions/configure-pages` は使わない（`base` は `VITE_BASE_PATH` で決めていて、Pages の設定から読むものが無い）。
* テストの制限時間: node のテストは 1 件 30 秒（`vitest.config.ts` の `testTimeout`。既定は 5 秒）。重いテスト（`indexed-equivalence`・履歴のでたらめな移動）は、単独では 1〜2.5 秒でも、ほかと並んで走ると手元で 3.5 秒かかり、GitHub Actions の実行環境は手元より遅いため。dom のテストは長くて 0.4 秒なので、既定のまま。
* リポジトリの設定（Settings → Pages の Source を「GitHub Actions」にする）は、利用者が行う。（利用者が決めて、2026-12-15 に設定した。S1-17）

**(c) `dist/` に GPL のものが入らないことの確かめ**

* ビルドの後に、`dist/` に `ZEXDOC` に関連する目印が無いことを、小さなスクリプト（`scripts/check-dist.mjs`）で確かめる。あれば、ワークフローを失敗させる（終わりの値が 1）。見つけたら、人が中身を確かめる（コメントで名前に触れただけ、のこともある。例: 自作の CPU のコードのコメント。今はビルドで消え、ソースマップも出さない）。
  * 文字（大文字と小文字を区別しない。ファイルの名前と中身）: `zexdoc`・`zexall`・`instruction set exerciser`（元のソースの題名）・`instruction exerciser`（実行ファイルの中の題名）・`cringle`（著作権者）。
  * バイト列: `zexdoc.com`（実行ファイル）の 16 バイト目からの 45 バイト（先頭は `JP` と 0 が多いので避ける）と、`zexdoc.z80`（ソース）の真ん中の 45 バイト（試験の値の行。ソースを Base64 にすると、文字の目印には当たらないので。S1-12）の、そのままのバイト列・16 進の文字（大文字と小文字）・Base64・Base64URL。Base64 は 3 バイトずつ区切るので、区切りの位置が違う 3 通りを探す。16 進と Base64 は、空白と改行を除いた中身でも探す（折り返したもの）。
  * 探さないもの（S1-11）: JS の数の配列（`0x12, 0x34` など）、文字列のつなぎ合わせ（`"…" + "…"`）、手で書いた別の形の `data:` URL（大文字の `DATA:`・`;BASE64,`、`%` で書いた Base64 など。S1-16 (a)）、圧縮したファイル、整形した（タブを空白にした など）ソースの Base64（`zexdoc.z80` の目印は改行とタブを含む。S1-13）。これらの道は、下のビルドのプラグインで塞ぐ。
* ビルドの時点でも塞ぐ: `vite.config.ts` のプラグイン（`forbidTestFiles`。2 つのプラグインを返す）が、次のどれかで `tests/` の下のファイルを見つけたら、ビルドを止める。`src/` から `tests/` を import しないことは、今の境界のテストも確かめている。
  * 1 つ目（`z80-lens:forbid-test-files`。`load` などは、ほかより先に走る。`generateBundle` は、ほかの後。S1-16）:
    * `load`: モジュールとして読み込む（`?raw`・`?url`・`?inline` を付けたもの、`import.meta.glob` も）。
    * `config` の `build.assetsInlineLimit`: 埋め込むかを決めるときに、`tests/` の下のファイルなら止める（CSS の `url()` など、ほかの書き方で埋め込まれるもの。決めるのは Vite の既定のまま）。`new URL` で埋め込むものは、Vite がこの例外を握りつぶす（ビルドが止まらず、元の URL が JS に残る）ので、2 つ目で止める（S1-13）。
    * `generateBundle`: できあがったものの元のファイル（チャンクのモジュール、アセットの元のファイル）。
    * `generateBundle`: できあがったもの（チャンクの JS と、文字のアセット。CSS・Worker の JS など）の中の、Base64 の `data:` URL の中身が、`tests/` の下の普通のファイル（空でないもの。シンボリックリンクはたどらない）のどれかと同じもの（S1-15）。埋め込んだもの（`?inline` など）は元のファイルの名前が残らないので、中身で比べる。Vite がどの手順で読むファイルを決めても（拡張子・`index` を足した先のシンボリックリンク、フォルダーの `package.json`、CSS の `url()` に `?inline`）、埋め込めば当たる。比べるのは大きさと SHA-256。`tests/` を読むのは、できあがったものに Base64 の `data:` URL があるときだけ（今のアプリには無い。全部を読んでも 145 ファイル・2.3 MB、4 ms ほど）。Base64 でない `data:` URL（Vite は SVG をそのまま埋め込むことがある）は見ない。
      * ほかの `generateBundle` の後で見る（`order: 'post'`。Vite は、`index.html` と、CSS を 1 つにまとめるとき（`cssCodeSplit: false`）の CSS を、普通の順の `generateBundle` で足す。`index.html` の `<img>`・`<style>`・`style` 属性に埋め込んだものも当たる。S1-16）。
      * 見るのは、Vite が埋め込むときの形（小文字の `data:` と `;base64,`、Base64 の文字だけ。`;charset=…` などの引数はあってよい）。手で書いた別の形（大文字、`%`、空白、エスケープ）は探さない（S1-16 (a)）。MIME と引数には `:` が無いので、`:` の前までで探す（`data:` が続く文字でも、長さに比例する手間で済む。S1-16）。
      * `tests/` の下に読めないフォルダー・ファイルがあれば、比べずに通さず、ビルドを止める（S1-16）。
  * 2 つ目（`z80-lens:forbid-test-urls`。普通の順。Vite が TypeScript を JavaScript にした後で、`new URL` のアセットを扱う前に走る。S1-13）:
    * `transform`: `new URL('…', import.meta.url)` が `tests/` の下を指す（`new Worker(new URL(…))` も）。Vite はこのファイルを `load` を通さずに読み、`?inline` を付けたものと小さいファイル（4 KiB 未満）は JS に埋め込むので、元のファイルの名前が残らない（S1-12）。Vite と同じく JavaScript にした後のコードを見るので、`as string`・括弧・コメント・`\x73` のような書き方は消えている。構文を読んで（Vite の `parseAst`）、`new URL(<文字列かテンプレート文字列>, import.meta.url)` を探す（コメントと文字の中は当たらない。構文を読めなければ、Vite と同じ正規表現で探す）。読むファイルは、Vite（`vite:asset-import-meta-url`）と同じ手順で決める（S1-14）:
      * 1 つ目の引数は、書いたままの文字（エスケープもそのまま）で読む。テンプレート文字列に `${}` があれば、Vite と同じく、`{}` の外の最初の `?` で分ける。`?` より前に `${}` があれば、Vite が `import.meta.glob` にするので、`load` で止まる。`?` より後ろにだけあれば、パスは決まっている（`${…}` も、そのまま URL の文字になる）ので確かめる。`?` より前を読めなければ、決まったパスとして確かめる（止める側）。
      * `data:` と空の URL は、Vite がアセットにしないので見ない。
      * `.` で始まるものは、Vite と同じく、読み込み元の id（`?` から後ろも含む）のフォルダーから `path.resolve` し、`\` を `/` に替えたもの（Windows でなくても）を確かめる。
      * Worker（`new Worker(new URL(…))`・`new SharedWorker(new URL(…))`）は、Vite（`vite:worker-import-meta-url`）と同じく、先に URL の `?`・`#` から後ろを外してから `path.resolve` する（S1-15。外さないと、`./worker.ts?x=/../../tests/a` を `tests/` の下と見誤って止める）。`${}` のあるテンプレート文字列は、Vite がビルドを誤りにするので見ない。
      * それ以外の書き方（`/`・`/@fs/`・ファイルシステムの絶対パス・`tests/…` のような `./` の無い相対・パッケージの名前・`https:` など）は、Vite が別名・`public`・`/@fs/`・`node_modules` まで使って読む場所を決めるので、同じに決められない。使わないことにして、`tests/` の外を指していても止める（S1-14 (a)）。止めるときの文は「`./` か `../` で始める」（使う書き方として）。決まりは「`.` で始まる」で、`.foo/…` のような名前も、Vite と同じく読み込み元から読み、書き方では止めない（S1-15。Codex の注記）。
  * Worker は別にビルドされ、`plugins` が効かないので、`worker.plugins` にも入れる（S1-12）。Worker のできあがったものは本体のアセットになるので、本体の `generateBundle` の中身の確かめも、Worker に埋め込んだものに当たる（S1-15）。
  * `tests/` の下かは、本当のパス（`realpathSync.native`。シンボリックリンクをたどり、名前の大文字と小文字・Windows のドライブ文字をファイルシステムのものにそろえる）で、`tests/` の本当のパスの下かを見る（大文字と小文字を区別しないファイルシステムの `TESTS/`、根の外へのシンボリックリンクの `tests/` も。S1-13）。無いパスは、いちばん近くにある上のフォルダーの本当のパスで見る（Vite は、無いパスに拡張子や `index` を足して読むことがある。S1-14）。足した先がシンボリックリンクなら、ここでは分からないので、上の中身の確かめで止める（S1-15）。本当のパスが無いもの（仮のモジュールなど）は、根からのパスの文字で比べる。根のフォルダーは、書いたままのパスと本当のパスの両方で比べる（Vite は本当のパスで読む）。大文字と小文字を区別するファイルシステムでは、別のフォルダーの `TESTS/` は止めない。
* 同じスクリプトで、次のことも確かめる:
  * `dist/` の中は、普通のファイルとフォルダーだけ（シンボリックリンクなどは置かない。中は読まない）。
  * `index.html` と `third-party-licenses.md` が、普通のファイルとしてある。ライセンスの表記は空でなく、主なライブラリ（`@asm80/core`・`@codemirror/view`・`react`・`react-dom`）の見出し（`## 名前 - 版`。版も空でない。S1-12）がある（Vite の出し方が変わったときに気づく）。
  * `index.html` が読むファイル（`script` の `src` と、`link` の `rel` が `stylesheet`・`modulepreload`・`preload`・`icon`・`manifest` の `href`）:
    * 少なくとも 1 つ、モジュールのスクリプト（`<script type="module" src>`）がある（CSS と `modulepreload` だけでは、アプリが始まらない）。
    * ほかのサイトなど（`https:`・`//`・`data:` など）のものを読まない。URL は、違う 2 つの仮の起点で読み、どちらでも仮の起点のままのものだけを、`dist/` の中を指すとみなす（仮の起点そのものを書いた URL も断る。S1-12）。
    * どれも、公開する場所（`--base`）の下にあり、`dist/` の中の普通のファイルを指す（`base` の付け忘れで、公開したページが空になるのを防ぐ）。URL は、ブラウザと同じに整えてから比べる（`..`・`%2e%2e` で外へ出るもの、フォルダー、空の区切りは断る）。ファイルは、`dist/` の中の普通のファイルの名前の一覧と、そのまま比べる（大文字と小文字を区別しないファイルシステムでも、公開する先と同じに。S1-12）。
    * HTML を読む部品は入れず、`index.html` を頭から終わりまで、小さな正規表現で読み切る（S1-13）。どの部分も、文字・タグにならない `<`（後ろが英字・`!`・`/`・`?` でない）・コメント・`<!doctype html>`・開始タグ・終わりのタグのどれかとして読む。読み飛ばすところは無い（属性の値の中の `<!--` や `<script>` は、値として読む）。
    * 区切りはブラウザに合わせる: 空白は HTML の空白（タブ・改行・FF・CR・空白）だけ（NBSP・垂直タブ・全角の空白などは、名前や値の一部。S1-13）。タグの名前は、空白・`/`・`>` の前まで。コメントは `-->` か `--!>` まで、`<!-->`・`<!--->` はそこで終わる（終わりが無ければ最後まで）。`script`・`style`・`title`・`textarea` の中身は文字として読み、名前の後ろに空白・`/`・`>` が続く終わりのタグの前まで飛ばす（大文字と小文字は区別しない。終わりのタグが無ければ最後まで。`script` なら断る。ブラウザは、終わりのタグが無いまま終わった `script` を動かさない。S1-14）。名前と `type`・`rel` は、英字だけを小文字にして比べる。
    * 属性は、引用符（`"`・`'`・なし）、大文字と小文字、`=` の前後の空白によらず読む。`data-src` などのほかの属性は読まない。URL は、前後を除かずに `new URL` に渡す（前後の制御文字と空白は、ブラウザと同じに除かれる。NBSP は除かれない。S1-13）。`type` は、前後の HTML の空白だけを除く（長さに比例する手間で。S1-14）。
    * ブラウザと読み方が違いうるものは、確かめの外にせず、断る（Vite は出さない。S1-12・S1-13・S1-14）: NUL（ブラウザは、属性の値などの NUL を別の文字に置き換えて読む。あれば何も読まない）、読めないタグ（属性の前に空白が無い、名前の後ろが `/`、名前や引用符の無い値に引用符・`<`・`=` がある、`<!x>`・`<?xml …?>`・`</>`、古い形の DOCTYPE など）、`script`・`link` の属性の文字参照（`&`）、`script` の中の `<!--`（`<script>` を重ねると、ブラウザは中身の終わりを別のところで見る）、`<base>`（読む起点が変わる）、`<template>`（中のものは読み込まれない）、中の読み方が変わる要素（`<svg>`・`<math>`・`<xmp>`・`<iframe>`・`<noembed>`・`<noframes>`・`<noscript>`・`<plaintext>`・`<frameset>`（中の `script` などの普通の要素を、ブラウザは無視する））、終わりのタグが無い `script`。読めないタグ・`script` の中の `<!--`・中の読み方が変わる要素・終わりのタグが無い `script` があれば、そこから後ろは読まない（ブラウザがどう読むかを決められないので、問題に「ここから後ろは確かめていない」と添える）。
  * `dist/` の中のファイルの名前は、パスの区切り（Windows の `\`）だけを `/` にする（POSIX では、`\` は名前の一部。S1-13）。
  * `--base` は `/` で始まり `/` で終わるパスで、区切りは空でなく、`.`・`..` でなく、英数字と `-._~` だけ。確かめるフォルダーは 1 つだけ（2 つ渡すと断る）。知らない引数も断る。
* 手元では `npm run check:dist`（公開する場所は `/`）。

**(d) `.github/workflows/zexdoc.yml`**

* 手動（`workflow_dispatch`）だけ。`npm ci` → `npm run test:zexdoc`。手元では 242 秒なので、`timeout-minutes` は 30 にする。取り出しと Node.js の準備は `deploy.yml` と同じ。

**(e) v1.0.0**

* ステップ 9 で、`version` を `1.0.0` にする。
* リモートへの push、Pages の設定、タグ（`v1.0.0`）は、Codex のレビューの後に、利用者が決めてから行う。（2026-12-15 に行った。S1-17）

### S1-7. テスト方針

* 今のテスト（5,041 件。ロードマップの 4,984 件の後、P4-16 で 57 件増えた）と、`ZEXDOC`（67 件）が通ること。
* 足すテスト:
  * 辞書: 日英のキーと、関数の引数の数が同じ（型に加えて、実行時にも比べる）。`ja` のキーが欠けると型の誤りになる（`@ts-expect-error`）。`resolveLang` の優先順位と、壊れた値。
  * 画面: 切り替えで、文・`<html lang>`・`localStorage` が変わる。英語で、主な文が英語になる。切り替えても、実行の状態は変わらない。
  * URL:
    * 符号化と復号の往復（日本語、空、BASIC の大きさ、上限ちょうどと 1 バイト越え）
    * 壊れた入力（Base64URL でない、版が違う、deflate でない、UTF-8 でない、長すぎる、展開すると上限を越える）
    * 優先順位（`code` > `sample` > 既定）と、警告の表示
  * 共有のボタン: 作る URL（サンプルなら `sample`、編集したら `code`）、コピーの成功と失敗、上限を越えるソース。
  * サンプル: 英語のコメントで、今の検査（1 行目、フラグのコメント、未実装の命令に当たらない）が通る。どのプリセットも、組み立てた結果（機械語と開始の番地）がコメントを変える前と同じ。
  * ビルド: `check-dist.mjs` が、`ZEXDOC` の文字を入れた偽の `dist` で失敗する（確かめのスクリプトが空振りしないことの確認）。
  * ワークフロー: YAML を読む部品は入れず、決まった書き方を前提に行を読んで、S1-6 (b)(d) の手順の順、公開する場所の一致、権限、アクションと版、時間の上限を確かめる（`tests/scripts/workflows.test.ts`）。GitHub の上で動くかは、push した後に確かめる。
* 各ステップで、変異チェック（直した箇所をわざと壊し、テストが気づくか）を行う。

### S1-8. 実装計画

| ステップ | 内容 | 主なファイル |
| :--- | :--- | :--- |
| 0 | 切り替えの土台: 辞書の型、`resolveLang`、文脈、ヘッダーの `JA / EN`、`<html lang>`、境界の規則（文の移し替えは 1・2） | `src/ui/i18n/`、`src/ui/hooks/`、`App.tsx`、`main.tsx`、`tsconfig.json`、境界のテスト |
| 1 | model の文を辞書へ（状態・停止の理由・履歴・レジスタとフラグ・デバイス・メモリ・スタック・速度） | `src/ui/model/` の 7 ファイルと、そのテスト |
| 2 | パネルの文を辞書へ（見出し・ラベル・`title`・`aria-label`・案内） | `src/ui/panels/`、画面のテスト |
| 3 | サンプルと BASIC: 表示名と説明を日英に、ソースのコメントを英語に | `src/roms/`、`tests/roms/`、設計書 |
| 4 | URL の読み取りと警告（`lang`・`sample`・`code`） | `src/ui/url-share.ts`、`main.tsx`、警告の帯 |
| 5 | 共有のボタン | `ShareButton.tsx`、`SourcePanel.tsx` |
| 6 | ビルド: `base`、チャンク、ライセンスのファイル、`check-dist.mjs` | `vite.config.ts`、`scripts/` |
| 7 | README（日英）、`LICENSE`、`package.json` | ルート |
| 8 | GitHub Actions（`deploy.yml`・`zexdoc.yml`） | `.github/workflows/` |
| 9 | 仕上げ: ブラウザでの確かめ（日英・URL・共有・4MHz の速度）、設計書とコードの突き合わせ、`version` を `1.0.0` に | — |

* 各ステップで `npm run typecheck`・`npm run lint`・`npm run test` を走らせる。core を変えないので、`ZEXDOC` は最後に 1 回だけ走らせる。
* 4MHz の速度は、ステップ 2 と 9 でブラウザで測り、今（P4-15 の測定）と比べる。
* Stage の最後に、Codex のレビューを受ける。

### S1-9. 確認事項と答え

設計を提示したときの確認事項。答えは、2026-12-15 に Gemini から受け取った（**答え** の行）。

1. **要件の正本**: Stage 1〜3 は、`requirements.md` に書かれていない。CLAUDE.md は、`requirements.md` を正本としている。
   * 案: Gemini に、`requirements.md` へ Stage 1 の節を書き足してもらう。それまでは、このロードマップを正とする。Stage 2c のローカルの MCP サーバーは、`requirements.md` 2.2 の「外部バックエンドサーバー（対象外）」との関係を、Stage 2c の前に決めておく必要がある。
   * **答え**: Stage 1 は、この設計の合意を正とする。`requirements.md` への反映は Gemini が別に行う。
   * **反映済み**: Gemini が `requirements.md` に「Stage 1」の節を書き足した（2026-12-15。ステップ 0 のコミットに入れた）。文の細かなところで、設計（実装）と違うところがある（S1-10 のステップ 9 に一覧）。Stage 2 以降の要件（MCP と 2.2、SDCC の CI での検査、VRAM・ポート `0x20`・CP/M）は、各 Stage の前に Gemini が整理する。
2. **`code` を URL のどこに置くか**:
   * 案: `#code=...`（URL の `#` の後ろ）。`lang` と `sample` は `?` のまま。読むときは、`?code=` も受け付ける。
   * 理由 1: BASIC に少し手を加えて共有すると、26,658 文字になる。サーバーや途中の中継は、URL の長さに上限を置いていることが多い（8 KB 前後が多い。GitHub Pages の上限は確かめていない）。`#` の後ろはサーバーへ送られないので、ブラウザの上限だけになる。
   * 理由 2: 共有したソースが、サーバーのアクセスの記録に残らない。
   * ほかの案: 仕様どおり `?code=` だけにする。サンプルほどの大きさなら問題ないが、大きなソースは開けないことがある。
   * **答え**: 案のとおり `#code=`。読むときは `?code=` も受け付ける。
3. **展開の上限**:
   * 案: 256 KiB。仕様の例の 64KB では、BASIC のソース（今は 72,769 バイト。英語にすると少し減るが、64 KiB の近く）に手を加えたものを共有できない。
   * **答え**: 256 KiB。展開を読んでいる途中で、越えたら打ち切る。
4. **公開に使う名前**: 推し量らずに、教えてもらう。
   * `LICENSE` の著作権者（名前か、GitHub のアカウント名か）と年（2026 か）。
   * デモの URL（`https://<アカウント>.github.io/z80-lens/`）のアカウント名。
   * GitHub のリポジトリを public にするか（private のリポジトリから Pages を出すには、有料のプランが要る。公開したページは、誰でも見られる）。
   * **答え**: ステップ 7 までに Gemini が決めて伝える。それまでは仮の表記で進める。
   * **決まったこと**（2026-12-15、ステップ 7 の前）: 利用者が、同じアカウントの公開しているリポジトリ（rex0220/kintone-sql-tools）に倣うよう指示した。そのリポジトリは public で、`LICENSE` は MIT・`Copyright (c) 2026 rex0220`、`package.json` に `license`・`repository`・`homepage` がある。これに合わせて、著作権の表記は `Copyright (c) 2026 rex0220`、デモの URL は `https://rex0220.github.io/z80-lens/`、リポジトリは `https://github.com/rex0220/z80-lens`（public）とした。
5. **同梱したライブラリのライセンスのファイル**:
   * 案: `build.license` で `dist/third-party-licenses.md` を出す。MIT は、コピーに著作権とライセンスの表記を含めることを求めるため。ロードマップに無いので確かめる。
   * **答え**: 案のとおり、`dist/` に同梱ライブラリのライセンスの表記を出す。

ほかに、次の 4 つも案のとおり承認を受けた: サンプルの表示名と説明を `{ en, ja }` にする（1 行目のコメントは英語の表示名と比べる）、`src/ui/model/` へ辞書を引数で渡す、Vite 8 の `codeSplitting.groups` で分ける、`dist/` に GPL のものが入らないことの確かめを足す。

### S1-10. 実装の記録

**ステップ 0: 切り替えの土台**（2026-12-15）

作ったもの:

| ファイル | 中身 |
| :--- | :--- |
| `src/ui/i18n/en.ts`・`ja.ts`・`index.ts` | 辞書（今は切り替えのボタンの組の名前だけ）、`Lang`、`LANGS`（`JA`・`EN` の順）、`MESSAGES`、`isLang`、`resolveLang`。ボタンの表示（`JA` / `EN`）とツールチップ（`日本語` / `English`）は、言語によらない定数 |
| `src/ui/hooks/use-lang.ts` | `LangContext`（既定の値は無い）、`useLang`、`useMessages`。文脈の外で呼ぶと例外を出す |
| `src/ui/browser-lang.ts` | `detectInitialLang`（URL の `?` の部分の `lang` → `localStorage` → `navigator.language`）、`rememberLang`（`localStorage` に書き、URL に `lang` があれば `history.replaceState` で書き換える。ほかの部分と `#` の後ろは残す）。`localStorage` の例外は、値が無いものとして扱う。ブラウザの部分は引数で受け取る（既定は `window`。テストでは偽物を渡す） |
| `src/ui/panels/LangToggle.tsx` | ヘッダーの右（サンプルの選択の隣）の `JA / EN`。今の言語のボタンに `aria-pressed`。今の言語のボタンを押しても何もしない |
| `src/ui/App.tsx`・`main.tsx` | `App` は最初の言語を `initialLang` で受け取り、言語を state で持つ。切り替えると `<html lang>` を合わせる。`main.tsx` が `detectInitialLang()` で決めて渡す |
| `index.html`・`tsconfig.json` | `<html lang>` の初期値を `en` に。ルートの `tsconfig.json` に `src/ui/i18n` を足した（DOM の型なしで検査する） |

設計から変えた点・細かく決めた点:

* ブラウザとの間の層を、`use-lang.ts` から `src/ui/browser-lang.ts` へ分けた（`browser-clock.ts` と同じ置き方。React なしで、Node.js の環境でテストできる）。S1-3 (a) の表を直した。
* React 19 では、文脈をそのまま `<LangContext value={...}>` として置ける。`LangProvider` という部品は作っていない。
* 境界の規則: `src/ui/model/` から `src/ui/i18n/` へは、フォルダーそのもの（`../i18n`）と、その中のファイルを許す。`src/ui/i18n/` からは、自分の中だけ。
* `requirements.md` の Stage 1 の節は、Gemini が書いたものをそのまま入れた。

テスト（117 ファイル・5,102 件。ステップの前から 3 ファイル・61 件増えた）:

* `tests/ui/i18n/messages.test.ts`（node）:
  * 日英の辞書の形（キーと、関数の引数の数）が同じ。比べ方が違いに気づくこと。
  * 文が空でない。日英で同じ文のままの葉が無い。
  * キーが欠けた辞書と余分なキーのある辞書が、型の誤りになる（`@ts-expect-error`。`npm run typecheck` が確かめる）。
  * ボタンの並びと表示。`resolveLang` の 16 通り。
* `tests/ui/browser-lang.test.ts`（node。偽のブラウザ）: 読む順序、`#` の後ろは読まないこと、`localStorage` の例外、URL の書き換え（する・しない・使えない値の上書き）。
* `tests/ui/panels/lang-toggle.test.tsx`（dom）:
  * 最初の言語で描く。押すと、文・押されたボタン・`<html lang>`・`localStorage` が変わる。
  * 切り替えても、ボードのスナップショットは同じもののまま。
  * URL の `lang` の書き換え。文脈の外では例外。
* 境界のテストに、`src/ui/i18n/` の規則と、その例（許可 9・違反 11）を足した。
* 今の画面のテスト（6 ファイル）は、`initialLang="ja"` で描くようにした。期待値は変えていない。

変異チェック: 18 通りすべてにテストが気づく。

* 言語の決め方: 順序の入れ替え、`ja` で始まるかだけで比べる、既定を日本語にする。
* 覚える処理: URL を常に書き換える、`localStorage` に書かない、`localStorage` の例外を受け止めない（書く・読む）、同じ言語でも書き換える。
* 画面: 覚えない、`<html lang>` を合わせない、`aria-pressed` の逆、今の言語のボタンでも書く、文脈が無いと英語にする。
* 境界と辞書: model からブラウザの層を import、辞書から model を import、日本語の訳し忘れ、ボタンの順序、`as` で型をごまかした余分なキー。

ブラウザで確かめたこと（Chrome、ビルドしたもの）:

* `?lang=ja` で開くと日本語になり、`EN` を押すと URL が `?lang=en` に変わる。
* `lang` の無い URL で開き直すと、覚えた `en` が、ブラウザの言語（`ja`）より先に使われる。
* 覚えた言語を消すと、ブラウザの言語（`ja`）になる。
* `JA / EN` は、ヘッダーの右（サンプルの選択の隣）に並ぶ。

確かめたこと: 型検査・lint・ビルド: 問題なし（JS は 855.56 kB で、まだ分けていない。分けるのはステップ 6）。テスト: 117 ファイル・5,102 件が通る。core は変えていないので、`ZEXDOC` は走らせ直していない。

**ステップ 1: model の文を辞書へ**（2026-12-15）

`src/ui/model/` の 7 ファイルにあった日本語の文を、辞書（`en.ts`・`ja.ts`）へ移した。model の関数は、辞書のうち使う部分を最後の引数で受け取る。

| ファイル | 変えたこと | 辞書の部分 |
| :--- | :--- | :--- |
| `messages.ts` | `describeRunState`、`describeMeasuredSpeed`、`describeTotals`。`describeLastStepNoun` は、2 つの言い方を受け取る `describeLastStep` に替えた（メモリの見出しは `lastStep`、レジスタの見出しは `registerChanges`。英語では「〜での変化」の語順が変わるため、句ごと辞書に置く） | `runState`、`runInfo`、`lastStep`、`registerChanges` |
| `history-view.ts` | `buildHistoryControls`、`describeHistoryPosition`。定数 `PAST_INPUT_NOTICE` は辞書へ移した | `history` |
| `device-view.ts` | `describeSegments`、`describeUartQueue`、`describeUartDrops`（2 つの警告をつなぐ方法も辞書: 英語は空白、日本語はそのまま） | `devices` |
| `memory-access.ts` | `buildWriteDetails`。定数 `MEMORY_ACCESS_LABELS` は辞書へ移した（キーはアクセスの種類と同じ） | `writeDetail`、`memoryAccess` |
| `register-view.ts` | `buildRegisterGroups`、`buildStatusItems`、`buildFlagBadges`。フラグの表は、説明の代わりに辞書のキーを持つ（`P/V` のキーは `PV`） | `registerGroups`、`statusItems`、`flags` |
| `stack-view.ts` | `formatStackMark`、`formatStackMotion`。定数 `STACK_MARK_LABELS` は辞書へ移した | `stack` |
| `run-scheduler.ts` | 最高速の `label` を持たない（`undefined`）ようにし、`speedLabel` が辞書から引く。単位つきの名前（`4 MHz (T-states/s)` など）は言語で変わらないので、そのまま | `speed` |

* パネル（8 つ）は `useMessages()` で辞書を受け取り、model へ渡す。パネルそのものの文（見出し・ラベルなど）は、ステップ 2 で移す。
* 数は、書式を整えた文字列で辞書に渡す。英語の単数・複数は、その文字列が `1` かで選ぶ（`1 instruction`・`2 instructions`、`1 byte was`・`3 bytes were`）。スタックの書けなかったアドレスは、1 つなら `was`、2 つ以上なら `were`。
* 日本語の文は、ステップの前と同じ（今のテストの期待値は変えていない）。`src/ui/model/` のコードに、日本語の文は残っていない（コメントを除く）。

テスト（118 ファイル・5,134 件。ステップの前から 1 ファイル・32 件増えた）:

* model のテスト 11 ファイルは、日本語の辞書を渡すようにした。期待値は変えていない。
* `tests/ui/model/english-text.test.ts`（新規）: 文を返す関数を英語の辞書で呼ぶ。単数・複数の選び分け、2 つの警告のつなぎ方、フラグと状態の項目が辞書のどの文を使うか（日英とも）、速度の名前（最高速だけが辞書から引く。日英とも重複が無い）。
* `tests/ui/panels/lang-toggle.test.tsx`: `EN` を押すと、model が作る文（状態・累計・履歴・速度の名前・フラグの説明）が英語になり、`JA` で戻る。

変異チェック: 20 通りすべてに気づく（19 通りはテスト、1 通りは lint）。

* model: 状態の文の取り違え、未実装の命令のバイトの有無、最新の位置の判定、7 セグの消灯、書き込みの前後の値の入れ替え、フラグの `P/V` のキー、状態の項目の説明の取り違え、組の見出しの取り違え、スタックの「一部は書けず」、速度の名前を辞書から引かない。
* 辞書: 英語の単数・複数（累計・履歴・受信の警告・スタック）、警告のつなぎ方、日本語の「最新の n 命令前」。
* パネル: レジスタの見出しにメモリの言い方を使う、操作のパネルとフラグのパネルを日本語に固定する。
* lint だけが気づいたもの: メモリの書き込みの一覧の `useMemo` の依存に辞書が無い（言語を切り替えても、次の命令まで古い言語のまま残る）。`react/exhaustive-deps` が見つける。

ブラウザで確かめたこと（Chrome、ビルドしたもの、`?lang=en`）: 4 命令 Step した後、状態（`Stopped`）、累計（`4 instructions · 29 T-states`）、履歴（`History 4 / 4 (latest)`）、レジスタの組の見出し、`Changes by the last instruction`、速度の `Max` が英語で出る。パネルの見出しとラベルは、まだ日本語（ステップ 2）。

確かめたこと: 型検査・lint・ビルド: 問題なし。テスト: 118 ファイル・5,134 件が通る。core は変えていないので、`ZEXDOC` は走らせ直していない。

**ステップ 2: パネルの文を辞書へ**（2026-12-15）

`src/ui/panels/` の 12 ファイルにあった日本語の文（見出し・ラベル・列の見出し・`title`・`aria-label`・読み上げ用の文・案内・確かめるダイアログ・エラーの見出し）を、辞書へ移した。パネルごとに辞書の部分を分けた。

| 辞書の部分 | パネル |
| :--- | :--- |
| `controls` | 実行コントロール（速度・履歴の位置・最新へ・履歴を記録・状態・累計・実測の速度） |
| `sampleSelect` | サンプルの選択と、読み込む前の確かめ |
| `source` | ソース（状態・エディタの名前・エラーの見出しと行・案内） |
| `disassembly` | 逆アセンブル（列の見出し・ブレークポイントの名前・未実装・次に実行する命令） |
| `flagPanel`、`registerPanel` | フラグ、レジスタ（列の見出し・前の値・符号つき・変化と入れ替えの読み上げ・変化の一覧） |
| `memoryPanel`、`stackPanel` | メモリ（番地の入力と誤り・移動・追いかけ・列の見出し・書き込みの一覧）、スタック（列の見出し・番地の端・案内） |
| `terminal` | UART ターミナル（設定・Break・消去・画面と入力欄の名前・受信待ち・Break フラグ・案内・送れなかった文字） |
| `ports`、`led`、`dip`、`sevenSegment` | LED・DIP スイッチ・7 セグ（ポートの値の 16 進と 2 進の書き方は `ports.hexWithBinary` にまとめた。日本語は全角の括弧、英語は空白と半角の括弧） |

* 英語のままにしたもの（S1-3 (e)）: `Run` などのボタン、`Assemble`、`LED`（見出し）、`Enter` キーの選択肢（`CR` など）、ジャンプのボタン（`PC`・`SP`・`ROM 0000` など）、`ASCII` の列。
* 読み上げ用の文（`sr-only`）の前には、どちらの言語でも空白を 1 つ置く（`A•` の後の ` （変化。前の値 FF）`、`SP` の後の ` （スタックの一番上）` など）。英語で単語がつながらないようにするため。日本語の読み上げには影響しないが、今のテストのうち、文字をそのまま比べていた 5 か所の期待値を直した。レジスタの変化の一覧は、`FF →` と、読み上げ用の ` から`（英語は ` to`）の後に空白を置き、画面の見た目（`FF → 12`）は変えていない。
* **エディタの名前**: 今までは、`SourceEditor` が名前（`label`）を変えるとエディタを作り直していた（言語を切り替えると、元に戻す操作の履歴・カーソル・スクロールの位置が消える）。名前を CodeMirror の `Compartment` に入れ、`SourceEditorController.setLabel` で、その場で入れ替えるようにした（`source-editor-view.ts`）。エディタを作るのは最初の 1 回だけ（作るときの名前は ref から読む）。`setSource` で文書を入れ替えるときも、今の名前を使う。
* **履歴の位置の英語の文を短くした**: ステップ 1 の `History 1,000 / 10,000 (9,000 instructions before the latest)` は、等幅で 61 文字（514 ピクセル）あり、文の幅を決めた枠（`min-w-[23rem]`、368 ピクセル。ドラッグ中にスライダーの幅が変わらないようにするため）を越えていた（ブラウザで見つけた）。枠を広げると、狭い画面ではみ出すので、文を `(9,000 steps back)` にした（41 文字。`Step Back` のボタンと同じ言い方。1 のときは `1 step back`）。日本語は変えていない（いちばん長いときで、日本語の文字を 2 文字ぶんと数えて 42 文字）。
* `src/ui/panels/`・`src/ui/editor/`・`App.tsx` のコードに、日本語の文は残っていない（コメントを除く）。残っているのは、サンプルの表示名と説明、サンプルと BASIC のソースのコメント（ステップ 3）。

テスト（118 ファイル・5,144 件。ステップの前から 10 件増えた）:

* `tests/helpers/lang-wrapper.tsx`（新規）: パネルを単独で描くテストを、言語の文脈で包む。逆アセンブルのスクロールのテストが使う。
* `tests/ui/editor/source-editor-view.test.tsx`: `setLabel` が、同じ入力欄のまま名前だけを入れ替える（文書・カーソル・元に戻す履歴・印は残る）。同じ名前なら何もしない。入れ替えた後の `setSource` でも新しい名前のまま。
* `tests/ui/panels/lang-toggle.test.tsx`:
  * `EN` で、10 個のパネルの見出しと、各パネルのラベル・ツールチップ・読み上げの文が英語になり、`JA` で戻る。
  * 切り替えても、エディタの入力欄（`.cm-content`）は同じ要素のまま、名前だけが変わる。
  * 英語の画面（1 命令実行した後、読み込みの確かめとアセンブルエラーを出した状態）に、日本語の文字が残らない（文字と、`title`・`aria-label`・`aria-valuetext`・`placeholder`・`alt` の値を調べる）。除くのは、言語の切り替えのボタン（ツールチップは各言語で書いた名前）と、サンプルの表示名（ステップ 3 で除外を外す）。除き方が広すぎないことも確かめる。
  * アセンブルエラーの件数と行（行の分からないものも）を、今の言語で出す。実際のアセンブラは最初の誤りで止まるので、2 件を返す偽のアセンブラで確かめる。
* `tests/ui/i18n/messages.test.ts`: 送れなかった文字の英語の単数・複数、値を入れる文の値の位置。
* `tests/ui/model/english-text.test.ts`: 履歴の位置の文が、どちらの言語でも、いちばん長いときに枠（等幅で約 43 文字）に収まる。

変異チェック: 23 通りすべてにテストが気づく。

* エディタ: 名前が変わると作り直す、`setLabel` が入れ替えない、`setLabel` が名前を覚えない（`setSource` で戻る）、名前を渡す効果が無い。
* パネル: 逆アセンブルの行を日本語に固定、LED の点灯と消灯の取り違え、7 セグの桁を 0 から数える、改行の選択肢の名前の取り違え、読み上げの前の空白の抜け（レジスタの変化の一覧・フラグ・スタック）、エラーの件数を固定、状態の見出しの取り違え、確かめるダイアログの名前、ジャンプのボタンの番地、Break フラグの文、DIP スイッチの番号。
* 辞書: 日本語の 16 進と 2 進の括弧、英語の単数・複数、列の見出しの取り違え、日本語のままの英語の文、履歴の位置の文が長すぎる（日英とも）。
* エラーの件数を固定する変異は、最初は lint（使わなくなった import）だけが気づいた。実際のアセンブラでは件数が 1 にしかならないためで、2 件を返すアセンブラのテストを足した。

ブラウザで確かめたこと（Chrome、ビルドしたもの、`?lang=en`）:

* 10 個のパネルの見出し、エディタの名前、`<html lang>` が英語になる。日本語の文字が残るのは、サンプルの表示名と説明、ソースのコメントだけ（ステップ 3）。横にはみ出さない。
* 履歴の位置の文は、どの位置でも枠の幅（368 ピクセル）に収まり、スライダーの幅は変わらない（999 ピクセル）。
* 4 MHz の速度（画面の実測の値を 0.5 秒ごとに 10 秒読んだ平均。同じタブで英語 → 日本語 → 英語）:

| 状態 | プログラム | 英語 | 日本語 | 英語（2 回目） | 日本語（2 回目） |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 速い | LED カウンタ | 4.00（60 fps） | 4.00（60 fps） | 4.00（60 fps） | — |
| 速い | BASIC（`10 A=A+1` / `20 GOTO 10`） | 4.00（60 fps） | 4.00（60 fps） | 4.00（60 fps） | — |
| 遅い | BASIC（同じ） | 3.85（3.45〜4.00、30 fps） | 3.41（2.38〜4.00、28 fps） | 3.30（2.63〜3.89、27 fps） | 3.35（2.73〜3.86、28 fps） |

  * 単位は M T-states/s。「遅い状態」は、作ったばかりでクリックしていないタブ（P4-15 と同じ）。遅い状態の値は、言語によらず同じ幅でばらつき、P4-15 の直した後（3.04・3.13）より下がっていない。速い状態は変わらず 4.00。
  * 実行中に言語を切り替えても、エディタは作り直されない（同じ入力欄のまま、名前だけが変わる）。

確かめたこと: 型検査・lint・ビルド: 問題なし（JS は 867.27 kB）。テスト: 118 ファイル・5,144 件が通る。core は変えていないので、`ZEXDOC` は走らせ直していない。

**ステップ 3: サンプルと BASIC**（2026-12-15）

順序: 先に、どのプリセットも組み立てた結果（機械語と開始の番地）を書き留めるテストを足し、それが今のソースで通ることを確かめてから、コメントを変えた。

| ファイル | 変えたこと |
| :--- | :--- |
| `tests/roms/presets-assembled.test.ts`（新規） | 10 本のプリセットごとに、開始の番地と、まとまりごとの [先頭の番地, バイト数, バイト列の SHA-256] を書き留めた。書き留めた一覧が、プリセットの全部と一致することも確かめる |
| `src/roms/samples/types.ts`・`index.ts` | `LocalizedText`（`{ en, ja }`）を足し、`title` と `description` をその型にした。キーは画面の言語と同じ（`src/roms/` は UI を import しないので、型を共有せず同じキーを書く。UI の側は `text[lang]` で引く） |
| サンプル 9 本 | 英語の表示名と説明を足した（日本語はそのまま）。ソースのコメントを英語（ASCII）にした。命令の行は変えていない（変えたのはコメントの部分だけ。行の数も同じ） |
| `src/roms/basic/tiny-basic.ts` | 英語の説明を足した（表示名は日英とも `Palo Alto Tiny BASIC`）。冒頭の説明（[How to use]・[Origin]・[Changes from tiny2.a80]・[License]）と `[Z80 Lens: ...]` の注記（77 行）を英語にした。MIT の全文と、元のソースの行とコメントは変えていない。行の数は同じ（1,676 行。設計書やテストが行で指すところは動かない） |
| `src/ui/panels/SampleSelect.tsx` | 一覧の表示名と、選択のツールチップ（説明）を、画面の言語で出す |

英語の表示名: `LED counter`、`DIP switches to LEDs`、`Arithmetic and flags`、`Print a string to the UART`、`UART echo`、`Stack and subroutines`、`7-segment counter`、`Main and shadow registers`、`UART echo (interrupt)`、`Palo Alto Tiny BASIC`。

細かく決めた点:

* 表示名はソースの 1 行目（`; <英語の表示名>`）になるので、ASCII で書いた（`DIP スイッチ → LED` の英語は、矢印を使わず `DIP switches to LEDs`）。
* BASIC のソースの ASCII でない文字は、著作権者の名前 `Malý` の `ý` だけ（[Origin] と MIT の表記の 2 行）。名前は書き換えない。
* `arithmetic-flags` のコメントのフラグの書き方（`S=1 H=1 P/V=1` など）は変えていない（コメントと実際のフラグを比べるテストがそのまま効く）。
* **コメントの幅**: そのまま訳すと、40 行ほどが日本語のときより横に長くなった（等幅で、日本語の文字を 2 文字ぶんと数えて比べた）。エディタは行を折り返さないので、言い方を短くして、どの行も、日本語のときの幅か 72 文字の、どちらか長いほうに収めた。サンプルのテストに「1 行は 100 文字まで」を足した。ブラウザ（幅 1,680 ピクセル、3 列の並び）では、エディタに見えるのは 65 文字で、コメントは 30 文字目から始まるので、いくつかの行は数文字が枠の外に出る（横に送れば読める。日本語のときも、65 文字ぶんを越える行はあった。これは文字数から見積もったもので、ブラウザでは測っていない）。行を折り返すかどうかは、エディタの決まり（P2-9）を変えることになるので、ここでは変えない。
* 設計書のうち、サンプルのコメントを引いていた決まりの文（P2-7 の 1 行目の書き方と `shadow-registers` の補足、P4-8 (d) の [How to use]）を直した。過去の確認の記録（P4-12 などの、そのときのコメントや行番号）は、そのままにした。

テスト（119 ファイル・5,177 件。ステップの前から 1 ファイル・33 件増えた）:

* `tests/roms/presets-assembled.test.ts`（新規、11 件）: 上の表のとおり。コメントを変える前に足し、変えた後も通る。
* `tests/roms/samples.test.ts`: 表示名と説明が日英ともにあること（日本語の説明は「。」、英語は「.」で終わる。英語は ASCII。日英で同じ表示名にしない）。1 行目は `title.en`。ソースは ASCII だけで、1 行は 100 文字まで。
* `tests/roms/presets.test.ts`: 表示名は言語ごとに重ならない。
* `tests/roms/tiny-basic.test.ts`: `DB 3EH` の注記は `[Z80 Lens: 3EH is LD A,n.`。ASCII でない文字は `ý` だけ（どの行かも確かめる）。表示名と説明。
* `tests/ui/panels/lang-toggle.test.tsx`: 英語の画面に日本語が残らないかの検査から、サンプルの表示名の除外を外した（除くのは言語の切り替えのボタンだけ）。プリセット 10 本のそれぞれを読み込んだ英語の画面（エディタの中のソースも）に、日本語が残らない。一覧の表示名とツールチップが、言語を切り替えると変わる（選んでいるサンプルは変わらない）。
* `tests/ui/panels/code-panels.test.tsx`: 一覧の表示名は `title.ja`（日本語の画面で描くため）。

変異チェック: 15 通りすべてにテストが気づく。

* 組み立てた結果: サンプルの 1 バイト（`DELAY`）、まとまりの位置（`ORG 0x0038`）、BASIC の 1 バイト（`STKMRG`）。
* 表示名と説明: 1 行目と `title.en` の食い違い、英語の説明の終わりの「.」、英語の表示名の重なり、日英で同じ表示名。
* コメント: サンプルと BASIC に日本語を残す、フラグのコメントから `P/V=1` を落とす、`DB 3EH` の注記の言い換え、著作権者の名前の `ý`、MIT の著作権の行。
* 画面: 一覧の表示名を日本語に固定、ツールチップを英語に固定。

ブラウザで確かめたこと（Chrome、ビルドしたもの）:

* `?lang=en`: 一覧の表示名（10 本）・ツールチップ・エディタのソースが英語で、画面に日本語の文字が無い（言語の切り替えのボタンを除く）。10 本を順に読み込むと、どれも 1 行目が英語の表示名。
* `?lang=ja`: 一覧の表示名とツールチップは日本語で、ソースは同じ英語のもの。

確かめたこと: 型検査・lint・ビルド: 問題なし（JS は 865.90 kB）。テスト: 119 ファイル・5,177 件が通る。core は変えていないので、`ZEXDOC` は走らせ直していない。

**ステップ 4: URL の読み取りと警告**（2026-12-15）

| ファイル | 中身 |
| :--- | :--- |
| `src/ui/url-share.ts`（新規） | `encodeSharedSource`・`decodeSharedSource`（`1.` + Base64URL。上限は S1-4 (d)）、`readLimited`（上限を越えたら読むのをやめて取り消す）、`readShareParams`（`#code=` → `?code=`、`?sample=`）、`planStartup`（開くものと警告を決める）、`startupNoticeOf`（帯に出すもの）、`openStartup`（決めたものを Workbench に載せ始める） |
| `src/ui/panels/UrlNotice.tsx`（新規） | 警告の帯（`role="alert"`）。警告を受け取った順に並べ、最後に「代わりに〜を開きました」。閉じるボタン |
| `src/ui/App.tsx`・`main.tsx` | `App` は警告を `startupNotice` で受け取り、ヘッダーと `main` の間に帯を出す（閉じたら消える）。`main.tsx` は `openStartup` の後に描く |
| `src/ui/model/sample-choice.ts`・`SampleSelect.tsx` | サンプルを読み込む処理（勧める速度にしてから載せる）を `loadSample` にまとめ、一覧から選んだときと URL の `sample` で使う |
| `src/ui/i18n/en.ts`・`ja.ts` | `urlNotice`（帯の名前・4 つの理由・代わりに開いたもの・閉じる）。キーは `ShareWarning` と同じ |

細かく決めた点:

* 起動のときは、URL を読んで、開くものを Workbench に載せ始めてから、画面を描く。`code` をほどくのは非同期なので、先に描くと、一瞬だけ空のソースと「（編集した内容）」が出るため。ソースはアセンブルを待たずにエディタに入るので、描くのは BASIC のアセンブルを待たない。
* `code` で開いたときは、速度を変えない（勧める速度はサンプルのもの）。`sample` で開いたときは、一覧から選んだときと同じく、勧める速度にする（BASIC は 4MHz）。
* 空の値（`?sample=`・`#code=`）は「ある」ものとして扱い、警告を出す。`sample` の `id` は、大文字と小文字や前後の空白を含めて、そのまま比べる。
* 帯の文に、URL の中の文字を入れない（S1-4 (b)）。
* Base64URL の文字だけかは正規表現で確かめ、長さの余りが 1 文字になるもの（どのバイト列からも作られない）は `atob` が断る。

テスト（122 ファイル・5,283 件。ステップの前から 3 ファイル・106 件増えた）:

* `tests/ui/url-share.test.ts`（新規、node、86 件）:
  * 往復: 空、ASCII、日本語と絵文字、CRLF、先頭の BOM、NUL、プリセット 10 本。上限ちょうど（ASCII・3 バイトの文字を含むもの・圧縮の効きにくいもの）は往復でき、1 バイト越えは作らない。上限は文字の数でなく UTF-8 のバイト数で数える。
  * 長さの上限が、上限ちょうどの圧縮の効かないバイト列（疑似乱数）から作った `code` より長いこと。帯の文の「256 KiB」が実際の上限と同じこと。
  * 壊れた入力: 区切りが無い・版が空や数字でない・Base64 の `+` `/` `=` や空白・余りが 1 文字・deflate でない・途中で切れている・後ろに余分なバイト・UTF-8 でない（4 通り）→ `codeInvalid`。版 0・2・10 → `codeUnsupportedVersion`。展開すると上限を 1 バイト越えるもの、16 MiB が出てくる小さな `code`、長さの上限を越える `code` → `codeTooLarge`。長さの上限ちょうどは展開まで進む。版の確かめが長さより先。
  * `readLimited`: 上限ちょうどは読める。越えたら、そこでやめて取り消す（終わりの無いストリームでも返る。読んだ回数も確かめる）。ストリームのエラーは投げる。
  * `readShareParams` の 11 通り、`planStartup` の優先順位と警告の 14 件、`startupNoticeOf` の 3 件。
* `tests/ui/url-startup.test.ts`（新規、node、10 件）: 本物の Workbench とアセンブラで、既定・`sample`（BASIC は 4MHz）・`#code=`（`sample` より優先し、速度は変えない）・`?code=`・アセンブルできないソース（エディタに入り、エラーを出す）・読めない `code` と `sample`・ほかの名前。戻った時点でソースがエディタに入っていること。
* `tests/ui/panels/url-notice.test.tsx`（新規、dom、8 件）: 警告が無ければ帯を出さない。日英の文と並び（英語に日本語の文字が無い）。言語の切り替えで文が変わる。閉じると消え、ボードは変わらない。ヘッダーのすぐ下に置く。
* `tests/ui/model/sample-choice.test.ts`: `loadSample` が速度を先に変える、勧める速度が無ければ変えない。
* 境界のテスト: `main.tsx` が `../roms/presets` を import することを確かめる（`../roms/samples` から替えた）。

変異チェック: 26 通りすべてにテストが気づく。

* 復号と符号化: 長さを版より先に確かめる、上限を 256,000 に、文字の数で数える、上限ちょうどで断る、取り消さない、展開の上限を 64 倍に、`fatal` を外す、BOM を落とす、`=` を受け付ける、空の版を「読めない版」にする、`=` を残す、deflate の余裕を無くす。
* 読み取りと決め方: `?code=` を `#code=` より優先、`#sample=` も読む、`code` の警告を残さない、`code` がだめなら `sample` を見ない、帯に代わりの表示名を出さない、起動で勧める速度を使わない。
* サンプル: `loadSample` が読み込みの後に速度を変える、一覧から選んでも速度を変えない。
* 画面: 代わりの表示名を日本語に固定、どの理由も同じ文、閉じても消えない、帯をヘッダーの中に置く、英語の上限の文を 64 KiB に、`startupNotice` を使わない。

ブラウザで確かめたこと（Chrome、ビルドしたもの、`vite preview`）:

* `?lang=ja`: 帯なしで、LED カウンタ（今までの起動と同じ）。`?lang=en&sample=tiny-basic`: BASIC が 4 MHz で開く。
* `?lang=ja&sample=tiny-basic#code=...`（小さなプログラム）: `code` のソースが開き、アセンブルされ、速度は 100 inst/s のまま。`?code=` でも同じ。URL は書き換わらない。
* 手を加えた BASIC の `#code=`（25,702 文字）: 開いて、ボードに載る。
* 16 MiB が出てくる `#code=`（21,749 文字）と無い `sample`: すぐに帯が出て（2 つの理由と「代わりに『LED カウンタ』を開きました。」）、LED カウンタが開く。`EN` を押すと帯の文が英語になり（URL の `lang` だけが書き換わり、`#` の後ろは残る）、`Dismiss` で消える。
* 版 2 の `code` と正しい `sample`、壊れた `code`、空の `sample` も、それぞれの理由で帯が出る。
* コンソールにエラーは出ない。
* 同じ BASIC のコードを `?code=` に置いた URL（25,709 文字）は、手元の `vite preview`（Node.js のサーバー）が 431（要求の見出しが大きすぎる）で断った。`#code=` にした理由（S1-9 の 2）のとおり。GitHub Pages での上限は確かめていない。

確かめたこと: 型検査・lint・ビルド: 問題なし（JS は 869.92 kB）。テスト: 122 ファイル・5,283 件が通る。core は変えていないので、`ZEXDOC` は走らせ直していない。

**ステップ 5: 共有のボタン**（2026-12-15）

| ファイル | 中身 |
| :--- | :--- |
| `src/ui/url-share.ts` | `buildShareUrl`（手を加えていないプログラムなら `?sample=<id>`、ほかは `#code=`。上限を越えれば `codeTooLarge`、符号化が例外を出せば `shareFailed`） |
| `src/ui/panels/ShareButton.tsx`（新規） | 共有のボタンと、結果の枠（S1-4 (e)）。ブラウザの部分（`location`・`navigator.clipboard`）は引数で受け取る（既定は `window`。テストでは偽物を渡す） |
| `src/ui/panels/SourcePanel.tsx` | 見出しの右に、状態の文、`URL をコピー`、`Assemble` の順に並べる。狭いときは折り返す。共有するのはエディタの今のソース（ボードに反映していない変更も含む） |
| `src/ui/i18n/en.ts`・`ja.ts` | `share`（ボタン・ツールチップ・結果の文・手でコピーする欄の名前・閉じる） |

細かく決めた点:

* 圧縮の機能（`CompressionStream`）が無いブラウザーでは、符号化が例外を出すので、「このブラウザーでは URL を作れませんでした」を出す（手を加えていないサンプルは、符号化を使わないので共有できる）。
* `clipboard` が無い（http の別のマシンから開いたときなど）ときと、書き込みが断られたときは、手でコピーする欄を出す。
* Safari は、クリックから時間が空いたクリップボードへの書き込みを断ることがある。手を加えたソースは、圧縮を待ってから書き込むので、Safari では手でコピーする欄になるかもしれない（Safari では確かめていない）。

テスト（123 ファイル・5,329 件。ステップの前から 1 ファイル・46 件増えた）:

* `tests/ui/url-share.test.ts`（19 件を足した）: プリセット 10 本は `?sample=`。手を加えたもの・自分で書いたもの・空・日本語は `#code=` で、ほどくと同じソース。`lang` を付けず、ページの場所はそのまま。一覧が空なら `#code=`。上限を越えると作らない。符号化の例外は `shareFailed`。サンプルなら符号化を呼ばない。
* `tests/ui/url-startup.test.ts`（11 件を足した）: 作った URL で開き直すと、プリセット 10 本は同じプログラムが勧める速度で開き、手を加えた BASIC は同じソースがボードに載る。
* `tests/ui/panels/share-button.test.tsx`（新規、dom、16 件）: 表示とツールチップ（日英）。`?sample=` と `#code=` のコピー。「コピーしました」が 2 秒で消え、続けて押すと数え直す。結果は `aria-live` の中。コピーできない・`clipboard` が無い → URL を選んだ欄（フォーカスと選択）。閉じる・Escape でボタンにフォーカスが戻る。上限を越える・上限ちょうど・圧縮の機能が無い。ソースに手を加えたら消える。続けて押すと最後の分だけ（同じ瞬間の 2 回は、コピーも 1 回）。英語の文。ソースのパネルの中の位置と、反映していない変更を共有すること。

変異チェック: 21 通りすべてに気づく（テスト。うち 2 通りは lint か型検査も）。

* URL: サンプルを見ない、`lang` を付ける、`code` を `?` に置く、符号化の例外を受け止めない。
* ボタン: 「コピーしました」を 10 倍の時間出す、タイマーを止めない、欄にフォーカスしない、閉じてもボタンに戻らない、Escape で閉じない、作れなかったのに「コピーしました」、古い結果を捨てない（コピーの後・URL を作った後）、手を加えても結果を残す、`aria-live` が無い、「コピーしました」に閉じるボタン、欄を書き換えられる、欄に URL を出さない、`clipboard` が無いのに「コピーしました」。
* パネルと辞書: ボードのソースを共有する、ボタンを `Assemble` の後に置く、英語の文が日本語。

ブラウザで確かめたこと（Chrome、ビルドしたもの、`vite preview`）。利用者のクリップボードを上書きしないように、ページの中で `navigator.clipboard.writeText` を、渡された URL を覚えるだけの関数に差し替えて確かめた（本物のクリップボードへの書き込みは確かめていない）:

* LED カウンタで押すと `http://localhost:4173/?sample=led-counter` を渡し、「コピーしました」が 2 秒出て消える。BASIC（`?lang=en`）では `?sample=tiny-basic` と `Copied`。
* エディタで 1 行目に書き足して押すと `#code=` の URL（697 文字）。その URL を開くと、書き足したソースがボードに載る。
* 書き込みが断られるようにすると、URL を選んだ状態の欄がエディタの上（行番号の欄より上）に出る。Escape で閉じ、ボタンにフォーカスが戻る。
* 上限の近く: 262,135 バイト（21,844 行）のソースの `#code=`（732 文字）を開くと、ボードに載るまでの間で、いちばん長く止まったのは 57 ms（`long-animation-frame` で測った）。押すと 33 ms で `#code=` の URL を作る。21,000 行を貼り付ける（`paste` のイベント）のは 62 ms。そこへさらに貼り付けて上限を越えると、「ソースが大きすぎるため、URL にできません（上限は UTF-8 で 256 KiB）。」を出し、コピーしない。
* アセンブラの速さ（Node.js）: `NOP` が 65,536 行（786 KB）で 88 ms、コメントが 4,000 行（260 KB）で 12 ms。ステップ 4 で「測っていない」とした、上限の近くのソースを開いたときに自動でアセンブルする時間は、問題にならない。
* 試し方の注意: エディタへ `document.execCommand('insertText')` で 65,537 行を一度に入れると、タブが 90 秒以上応答しなくなった。ブラウザが編集できる領域へ直接打ち込む処理が遅いためで、貼り付け（CodeMirror が文書へ直接入れる）と `#code=` の読み込みでは起きない。

見つけたこと: 開いているページの URL と `#` の後ろだけが違う共有の URL を、同じタブのアドレス欄に貼って開くと、ブラウザはページを読み直さない（`#` の後ろだけの移動として扱う）。このときは `hashchange` を受け取らないので、共有のソースは開かない（新しいタブで開けば開く）。→ 利用者が案 A（`hashchange` を受け取って開く）を選び、S1-4 (g) として足した（下の記録）。

確かめたこと: 型検査・lint・ビルド: 問題なし（JS は 873.71 kB）。テスト: 123 ファイル・5,329 件が通る。core は変えていないので、`ZEXDOC` は走らせ直していない。

**ステップ 6: ビルド**（2026-12-15）

| ファイル | 中身 |
| :--- | :--- |
| `vite.config.ts` | `base`（S1-6 (a)）、`build.license`（`dist/third-party-licenses.md`）、`codeSplitting.groups`（S1-5 (d)）。グループは、`node_modules` の下のパッケージの名前をそのまま比べる（`react-router` のように名前の前が同じだけのものは取り込まない。区切りは `/` と `\` の両方） |
| `scripts/check-dist.mjs`（新規） | S1-6 (c) の確かめ。`node scripts/check-dist.mjs [dist] [--base /z80-lens/]` |
| `package.json` | `check:dist`（`node scripts/check-dist.mjs dist`） |
| `tests/tsconfig.json` | `scripts/*.mjs` も型を検査する（`allowJs`・`checkJs`。スクリプトは JSDoc で型を書く） |

ビルドの結果（`/` のとき）:

| ファイル | 大きさ（gzip） |
| :--- | :--- |
| `codemirror-*.js` | 284.94 kB（91.98 kB） |
| `react-*.js` | 218.19 kB（68.11 kB） |
| `index-*.js`（アプリ） | 169.39 kB（53.91 kB） |
| `asm80-*.js` | 128.09 kB（32.32 kB） |
| `tiny-basic-*.js` | 72.40 kB（19.62 kB） |
| `index-*.css` | 24.34 kB（5.61 kB） |
| `third-party-licenses.md` | 14.85 kB |

* JS は合わせて 873.01 kB で、1 つのときとほぼ同じ。500 kB の警告は出なくなった。`index.html` は、アプリの JS を読み、ほかの 4 つを `modulepreload` で先に読む（最初に読む量は変わらない）。
* `third-party-licenses.md` には、同梱した 13 のパッケージ（`@asm80/core`、`@codemirror/*` 4 つ、`@lezer/*` 2 つ、`@marijn/find-cluster-break`、`react`、`react-dom`、`scheduler`、`style-mod`、`w3c-keyname`）が並ぶ。どれも MIT。`crelt` は使われていない（取り除かれた）。
* 今の `dist/` は、`check-dist.mjs` の確かめを通る（`/` でも `/z80-lens/` でも）。ソースのコメントにある `ZEXDOC` の文字は、ビルドで消える。

テスト（125 ファイル・5,381 件。ステップの前から 2 ファイル・52 件増えた）:

* `tests/scripts/check-dist.test.ts`（新規、23 件）: 偽の `dist` を作ってスクリプトを走らせる。問題が無ければ 0（`/` と `/z80-lens/`）。目印の文字 6 通り（大文字と小文字の違いも）、ファイルの名前、フォルダーの中、`zexdoc.com` のバイト列、Base64 と Base64URL（区切りのずれ 3 通り）で 1。`index.html`・`third-party-licenses.md` が無い、`--base` と違う場所を読む、読むファイルが無い、何も読んでいない、フォルダーが無い、`--base` の形が違う（3 通り）で 1。見つけたものをすべて出す。
* `tests/scripts/vite-config.test.ts`（新規、29 件）: `VITE_BASE_PATH` が無い・空・`/z80-lens/` のときの `base`。ライセンスのファイルの名前。4 つのグループと、それぞれが取り込むもの（15 通り、Windows の区切りも）と、取り込まないもの（9 通り）。

変異チェック: 20 通りすべてにテストが気づく（1 通りは lint も）。

* 設定: 空の `VITE_BASE_PATH` をそのまま使う、`base` を `/` に固定、ライセンスのファイルを出さない、`scheduler` を外す、名前の前が同じだけのパッケージも取り込む、区切りを `/` だけにする、`tiny-basic` のグループを `src/roms/` 全体にする。
* 確かめのスクリプト: `cringle` を探さない、Base64 の区切りを 1 通りだけにする、Base64URL を探さない、大文字と小文字を区別する、フォルダーの中を見ない、ライセンスのファイルを求めない、読むファイルがあるかを見ない、何も読んでいなくても通す、問題があっても 0 で終わる、ファイルの名前を見ない、`--base` の形を確かめない、バイト列そのものを探さない、公開する場所の下かを見ない。

ブラウザで確かめたこと（Chrome、`VITE_BASE_PATH=/z80-lens/` でビルドして、同じ値で `vite preview`）:

* `http://localhost:4173/z80-lens/?lang=en&sample=tiny-basic` で開くと、6 つのファイル（JS 5 つと CSS）がどれも `/z80-lens/assets/` から読まれ（200）、BASIC が 4 MHz で開く。
* 共有のボタンは `http://localhost:4173/z80-lens/?sample=tiny-basic` を作る（パスがそのまま入る）。
* Run して `PRINT 1+2` を打つと `3` と `OK` が出る。実測の速度は 4.00 M T-states/s。コンソールにエラーは出ない。

確かめたこと: 型検査・lint・ビルド: 問題なし（500 kB の警告は出ない）。`npm run check:dist`: 問題なし。テスト: 125 ファイル・5,381 件が通る。core は変えていないので、`ZEXDOC` は走らせ直していない。

気づいたこと: ビルドの直後に全体のテストを走らせたとき、1 度だけ `tests/core/cpu/indexed-equivalence.test.ts` の「IX のビット操作 … T ステートは +8」が失敗した（失敗の文は残せていない）。続けて 3 回走らせても再現しない。このテストは単独で 1.1〜1.2 秒かかるので、ほかのテストと並んで遅くなり、既定の制限時間（5 秒）を越えた可能性がある。GitHub Actions の実行環境は手元より遅いことが多いので、ステップ 8 で時間を見て、制限時間を決める。→ ステップ 8 で、node のテストの制限時間を 30 秒にした（S1-6 (b)）。

**追加: `#` の後ろの変化で開く**（2026-12-15。S1-4 (g)。ステップ 5 で見つけたことへの対応で、ステップ 6 の後に入れた）

| ファイル | 中身 |
| :--- | :--- |
| `src/ui/url-share.ts` | `planHashChange`（S1-4 (g) の決め方）。警告の帯に出すものの型を `StartupNotice` から `ShareNotice` に改め、`keptCurrent`（エディタの内容はそのまま）を足した |
| `src/ui/hooks/use-hash-share.ts`（新規） | `hashchange` を受け取り、`planHashChange` の結果で、読み込む・確かめる・警告を出す。画面を外すと受け取らない |
| `src/ui/panels/UrlConfirm.tsx`（新規） | 読み込む前の確かめ（`role="alertdialog"`）。ヘッダーの下、警告の帯の下に置く |
| `src/ui/panels/UrlNotice.tsx`・`App.tsx` | 「エディタの内容は、そのままです。」の行。`App` がフックを使い、確かめを出す |
| `src/ui/i18n/en.ts`・`ja.ts` | `urlNotice` に `keptCurrent`・`confirmLabel`・`willLose`・`open`・`cancel` |

テスト（126 ファイル・5,403 件。1 ファイル・22 件増えた）:

* `tests/ui/url-share.test.ts`（12 件を足した）: `#` が無い・ほかの名前だけ・`?code=` だけなら何もしない。今と同じソースなら何もしない。今のソースが空・サンプル・空白だけなら開き、手を加えたものなら確かめる。読めない `code` は警告。今のソースは、ほどいた後に読む。
* `tests/ui/panels/hash-share.test.tsx`（新規、dom、10 件）: URL を変えて `hashchange` を送る。確かめずに開く（速度は変えない）、開いたら起動のときの帯を消す、確かめて「やめる」「開く」、確かめている間に `code` の無い `#` に変わったら消す、読めない `code` の帯、英語、何もしない場合、続けて変わったとき（先の分のほどきが後から終わっても使わない）、画面を外した後。

変異チェック: 14 通りすべてに気づく（テスト。うち 2 通りは lint も）。`?code=` も読む、同じソースでも開く、確かめると開くの取り違え、ほどく前に今のソースを読む、帯に「そのまま」を出さない、開いても前の帯を残す、`code` の無い `#` で確かめを消さない、受け取りを外さない、「開く」で読み込まない、「やめる」でも読み込む、開くと速度を変える、古い結果を捨てない、「そのまま」の行を描かない、確かめを描かない。

ブラウザで確かめたこと（Chrome、ビルドしたもの、`vite preview`。ページの中に印を置き、読み直されていないことも確かめた）:

* LED カウンタを開いたタブで、アドレス欄の移動と同じ方法で `#code=`（ソース A）に移ると、ページは読み直されず、A が開いてボードに載る。
* 続けて `#code=`（ソース B）に移ると、A はサンプルではないので「URL のソースを開くと、エディタの内容は失われます。」と「開く」「やめる」が出る。「開く」で B が載る。
* 戻るで A の `#` に戻ると、また確かめが出る。「やめる」で B のまま。
* 壊れた `#code=` に変えると、帯に理由と「エディタの内容は、そのままです。」が出て、B のまま。コンソールにエラーは出ない。

確かめたこと: 型検査・lint・ビルド: 問題なし。テスト: 126 ファイル・5,403 件が通る。

**ステップ 7: README・LICENSE・`package.json`**（2026-12-15）

| ファイル | 中身 |
| :--- | :--- |
| `README.md`（新規） | 英語。概要とデモの URL、特徴（CPU コア・中を見る・タイムトラベル・ボードの番地とポート・速度・アセンブラ・サンプル・共有・日英）、キーボードの操作、URL のパラメーター、ローカルでの開発、ライセンス（S1-5 (a)(b)） |
| `README.ja.md`（新規） | 日本語。見出しと表、コード、キー、リンクは英語と同じ並び |
| `LICENSE`（新規） | MIT、`Copyright (c) 2026 rex0220`。手本のリポジトリの `LICENSE` と一字一句同じ |
| `package.json`・`package-lock.json` | `description` を英語に。`license`・`homepage`・`repository` を足した。`private: true` はそのまま |
| `tests/scripts/repository-files.test.ts`（新規） | S1-5 (a) の日英の揃い、書いた名前の実在、`LICENSE` と `package.json` |

* README に書いた数と名前は、コードから拾った: サンプル 9 本（`SAMPLE_PROGRAMS`）、ROM `0x0000`–`0x3FFF`・RAM `0x4000`–`0xFFFF`（`STANDARD_MEMORY_MAP`）、ポート（P2-3）、速度（`SPEED_OPTIONS`）、履歴 10,000 命令（`Board` の既定）、`ZEXDOC` 67 件（P4-7）、キー（エディタの `keymap`、ターミナルの `onKeyDown`）、画面の言葉（「URL をコピー」「Enter キー」は辞書のとおり）。
* テストを書いたとき、日本語の README だけが `id` を `...` で囲んでいたのを見つけ、揃えた。

テスト（127 ファイル・5,423 件。1 ファイル・20 件増えた）:

* `tests/scripts/repository-files.test.ts`（新規、node、20 件）: 相互のリンク（2）、見出しと表の行、コードのブロック、`...` で囲んだもの、キー、リンク先、デモの URL（2）、`npm run`（2）、`?sample=`（2）、サンプルの数、ライセンスの節（2）、`LICENSE`、`package.json`、`package-lock.json`、デモの URL のパスと `VITE_BASE_PATH`。

変異チェック: 18 通りすべてに気づく。日本語だけで、相互のリンクを外す、見出しを 1 つ減らす、表の行を 1 つ減らす、コードを変える、ポートを変える、キーを外す、リンク先を変える。両方で、無い `npm run`、無いサンプル、ライセンスのファイルを書かない、デモの URL をリンクにしない。英語だけでサンプルの数を変える。`LICENSE` の年、`package.json` の `homepage`・`license`・`description`（日本語）・`repository`、`package-lock.json` の `license`。

確かめたこと: 型検査・lint・ビルド: 問題なし。`npm run check:dist`: 問題なし。テスト: 127 ファイル・5,423 件が通る。core とアプリのコードは変えていないので、ブラウザでの確かめと `ZEXDOC` はしていない（README の見え方は、GitHub に置いた後に確かめる）。

**ステップ 8: GitHub Actions**（2026-12-15）

| ファイル | 中身 |
| :--- | :--- |
| `.github/workflows/deploy.yml`（新規） | S1-6 (b)。`main` への push と手動。ビルドのジョブ（入れる → 型検査 → lint → テスト → `/z80-lens/` の下へのビルド → `dist` の確かめ → 出す）と、公開のジョブ |
| `.github/workflows/zexdoc.yml`（新規） | S1-6 (d)。手動だけ。`npm run test:zexdoc`、上限 30 分 |
| `vitest.config.ts` | node のテストの制限時間を 30 秒に（S1-6 (b)） |
| `tests/scripts/workflows.test.ts`（新規） | 2 つのワークフローと制限時間 |

* アクションの版は、公式のリポジトリの最新のリリースを確かめて決めた（S1-6 (b)）。使い方（入力の名前、公開のジョブの権限と環境）は、それぞれの `action.yml` と README、公式の手本（`starter-workflows` の `pages/static.yml`）に合わせた。
* 制限時間を決めるため、全体のテストを走らせて、1 件ごとの時間を測った。長いものは `indexed-equivalence` の 2 件（3.5 秒・2.3 秒）、履歴のでたらめな移動（2.5 秒）、ボードの全位置の一致（1.0 秒）。ほかは 0.4 秒以下。

テスト（128 ファイル・5,443 件。1 ファイル・20 件増えた）:

* `tests/scripts/workflows.test.ts`（新規、node、20 件）: `deploy.yml` 7 件（きっかけ、手順の順、公開する場所が `--base`・デモの URL と同じ、確かめた `dist` をそのまま出す、公開のジョブの `needs` と権限と環境、ビルドのジョブは書く権限を持たない、`concurrency`）。`zexdoc.yml` 2 件（手動だけ、手順と上限）。両方に 5 件ずつ（決めたアクションと版だけ、`persist-credentials: false`、Node.js 24 と npm のキャッシュ、`npm run` が実在する、どのジョブにも時間の上限）。制限時間 1 件。

変異チェック: 27 通りすべてに気づく。

* `deploy.yml`: pull request でも走る、lint とテストの順を入れ替える、テストを外す、`dist` の確かめを外す、`--base` を外す、`VITE_BASE_PATH` を外す・値を変える、確かめの後にビルドし直す、出すものを `.` にする、`needs` を外す、`pages: write`・`id-token: write` を外す、上の既定に `pages: write` を足す、走っている公開を止める、環境の名前を変える、`checkout` を `@main` にする、知らないアクションを足す、Node.js 22 にする、公開のジョブの時間の上限を外す。
* `zexdoc.yml`: `setup-node` を古い版に、`persist-credentials` を外す、キャッシュを外す、push でも走る、上限を 10 分に、ZEXDOC を走らせない、無い `npm run`。
* `vitest.config.ts`: 制限時間を外す。

手元での通し（GitHub の上では、まだ動かしていない）:

* Ruby の YAML の読み取り（`YAML.load_file`）で、2 つのワークフローが読めて、思ったとおりの形になることを確かめた（`on` が `true` になるのは YAML 1.1 の読み方で、GitHub は `on` として読む）。
* git に入るファイルだけを別のフォルダーに写し、`CI=true` で `deploy.yml` のビルドのジョブと同じ順に走らせた（`npm ci` は手元の npm のキャッシュから）。型検査・lint: 問題なし。テスト: 128 ファイル・5,443 件が通る（8.4 秒）。`VITE_BASE_PATH=/z80-lens/` のビルドと `check-dist.mjs dist --base /z80-lens/`: 問題なし（8 ファイル）。git に入っていないファイルに頼っていないことの確かめにもなる。

確かめたこと: 型検査・lint: 問題なし。テスト: 128 ファイル・5,443 件が通る。core とアプリのコードは変えていないので、ブラウザでの確かめと `ZEXDOC` はしていない。

GitHub の上で確かめること（push の後。利用者が決めてから）: Settings → Pages の Source を「GitHub Actions」にする、`deploy.yml` が通って `https://rex0220.github.io/z80-lens/` が開く、`zexdoc.yml` を手で走らせて 67 件が通る（かかる時間も見る）、テストの時間（制限時間の 30 秒に余裕があるか）。（`zexdoc.yml` のほかは、S1-17 で確かめた）

**ステップ 9: 仕上げ**（2026-12-15）

| ファイル | 中身 |
| :--- | :--- |
| `package.json`・`package-lock.json` | `version` を `1.0.0` にした（S1-6 (e)） |
| `src/ui/panels/ControlPanel.tsx` | 履歴の位置の文の枠を `min-w-[min(23rem,100%)]` にした（並びの幅を越えない）。下の「狭い画面」で見つけた |
| `src/ui/panels/ShareButton.tsx` | Escape を、ボタンと結果の枠を包む要素で受け取るようにした。下の「設計書とコードの突き合わせ」で見つけた |
| `docs/architecture.md` | 突き合わせで見つけた違いを直した。Stage 1 の状況を「実装完了・Codex レビュー前」にした |
| `README.md`・`README.ja.md` | Escape の行に、「コピーしました」は自然に消えることを添えた |
| テスト | 枠の幅、版、Escape、確かめと帯の関係（下） |

設計書とコードの突き合わせ: S1-1〜S1-9 を、コードと照らして読み直した（書いた本人の思い込みが入らないように、読むだけの別のエージェントに頼んだ。見つかったものは、コードを読んで確かめてから直した）。

* コードを直したもの: 共有の結果の「大きすぎる」「作れない」は、フォーカスがボタンに残るので、Escape で閉じなかった（Escape を受け取っていたのは結果の枠だけ。S1-4 (e) と README は「Escape で閉じる」）。
* 設計書に書き足し、テストで押さえたもの（S1-4 (g)）: 読み込む前の確かめを出すときにも前の警告の帯を消す（「やめる」でも戻さない）。確かめている間に読めない `code` が届いたら、確かめを消す。
* 設計書の書き違い・古い書き方を直したもの:
  * S1-3 (a): `index.ts` が出すもの。
  * S1-3 (b): 辞書の例の名前（`runState`・`describeRunState`）。
  * S1-3 (e): `7-SEG` という略称は画面に無い。パネルの見出しも訳している。
  * S1-3 (f): BASIC の 1 行目は `; <表示名> 2.0`。ASCII の例外として、著作権者の名前（Malý）の `ý` が 2 行ある。
  * S1-4 (c)(d): 「読めない版」になるのは、版が `1` 以外の数字のときだけ。
  * S1-4 (e): 結果は、ソースに手を加えると消えるのではなく、出さなくなるだけ（元に戻すと、また出る）。
  * S1-4 (f): `url-share.ts` の中身。
  * S1-5 (b): ZEXDOC は GPL v2 以降。
  * S1-2: 見出しで「設計の時点の数」と分かるようにした。
  * S1-9 の 1: `requirements.md` への反映が済んだこと。
* `requirements.md` の文と、設計（実装）の違い。`requirements.md` は Gemini が書くものなので変えていない。Gemini に伝える（2026-12-16 に、`requirements.md` へ反映した。S2a-10 の 1）:
  * 2 の「警告を表示したうえで既定サンプルを読み込む」: `code` が読めなくても、正しい `sample` があれば、そのサンプルを開く（S1-4 (b)）。開いた後の `#` の後ろの変化で読めないときは、何も読み込まず、エディタはそのまま（S1-4 (g)、案 A）。
  * 2 の「共有リンク生成時は … `#code=` へ出力する」: 手を加えていないサンプルは `?sample=<id>` で共有する（S1-4 (e)）。
  * 4 の `VITE_BASE_PATH ?? '/'`: コードは `||`。空の値も `/` にする（S1-6 (a)）。
  * 1 のコメントの「英語（ASCII）へ統一」: BASIC の著作権者の名前の `ý`（2 行）が残る。
  * 1 の英語のままの略称 `7-SEG`: 画面にこの略称は無い（7 セグメントのパネルの見出しは訳している）。
  * 3 の ZEXDOC「GPL v2」: 元の表記は「version 2 … or any later version」。

ブラウザで確かめたこと（Chrome、`VITE_BASE_PATH=/z80-lens/` でビルドして、同じ値で `vite preview`。Chrome の窓の大きさは変えていない）:

* 日英:
  * `?lang=ja` で、10 個のパネルの見出しが日本語。
  * ヘッダーの `EN` を押すと、`<html lang>` が `en` になり、URL は `?lang=en` に書き換わり、`localStorage` に `en` を覚える。
  * `lang` の無い URL では、覚えた `en` が、ブラウザの言語（`ja`）より先に効く。覚えた値を消すと、ブラウザの言語（`ja`）になる。
* URL:
  * `?sample=tiny-basic` で、BASIC が 4 MHz で開く。
  * `?sample=no-such-sample` で、帯に理由と「代わりに『LED カウンタ』を開きました。」が出る。URL の中の文字は出ない。
* 共有（`navigator.clipboard.writeText` を、ページの中で、渡された URL を覚えるだけの関数に差し替えた）:
  * 手を加えていない LED カウンタでは、`http://localhost:4173/z80-lens/?sample=led-counter`。
  * 1 行目に書き足すと、`#code=` の URL（721 文字）。その URL を読み直して開くと、ソースは一字一句同じで、ボードに載る。帯は出ず、速度は変わらない。
* 4 MHz の速度。BASIC で `10 A=A+1` / `20 GOTO 10` を RUN した。クリックしたタブ（速い状態）で、画面の実測の値を 0.5 秒ごとに 10 秒読んだ:
  * 日本語で 4.00 M T-states/s（20 回とも 4.00、60.1 fps）。
  * 実行中に英語へ切り替えても 4.00（60.1 fps）。エディタは作り直されない。
  * ステップ 2 の速い状態と同じ。遅い状態（作ったばかりでクリックしていないタブ）は、今回は測っていない。
* 狭い画面: 幅 360 と 390 ピクセルの `iframe` にアプリを入れて測った。
  * 直す前: 履歴の位置の文の枠（`min-w-[23rem]`、368 ピクセル）が並びの外へ出て、ページ全体が横にはみ出した（文書の幅 397 ピクセル。表示の幅は、枠の線を除いて 358 と 388）。ほかに、はみ出すものは無かった。
  * 直した後: どちらの幅でも、はみ出すものは無い（文書の幅が表示の幅と同じ）。幅 360 では、履歴の文が 2 行に折り返す。
  * 警告の帯、手でコピーする欄（`clipboard` が断るようにした）、URL のソースを開く前の確かめも、幅に収まる。
  * 広い画面（1,680 ピクセル）では、枠は 368 ピクセル、スライダーは 999 ピクセルのまま（ステップ 2 と同じ）。
* Escape:
  * 283 KB のソースを貼り付けて「URL をコピー」を押すと、「大きすぎる」が出て、フォーカスはボタンに残る。Escape で閉じ、フォーカスはボタンのまま。
  * 手でコピーする欄も、欄にフォーカスがある状態から Escape で閉じ、ボタンにフォーカスが戻る。
* コンソールにエラーは出ない。試しに入れた `localStorage`・`sessionStorage` の値は消した。

テスト（128 ファイル・5,449 件。6 件増えた）:

* `history-controls.test.tsx`: 位置の文の枠が、並びの幅を越えない幅の決め方で、並びが折り返す（happy-dom はレイアウトを計算しないので、クラスで確かめる）。
* `share-button.test.tsx`: フォーカスがボタンに残る結果（大きすぎる）も Escape で閉じる。「コピーしました」は Escape で閉じない。
* `hash-share.test.tsx`: 確かめを出すときも前の帯を消し、「やめる」でも戻らない。確かめている間に読めない `code` が届いたら、確かめを消して帯を出す。
* `repository-files.test.ts`: 版は 1.0.0 で、`package-lock.json` も同じ。

変異チェック: 8 通りすべてに気づく。枠を `23rem` に戻す、並びを折り返さない、版を戻す、lock の版がずれる、Escape は手でコピーする欄だけ、Escape で「コピーしました」も閉じる、確かめるときに帯を残す、読めないときに確かめを残す。

`ZEXDOC`: Stage 1 の最後に 1 回走らせた（S1-8）。67 件がすべて通る（`npm run test:zexdoc`、245 秒）。

確かめたこと: 型検査・lint・ビルド: 問題なし。`check-dist.mjs dist --base /z80-lens/`: 問題なし。テスト: 128 ファイル・5,449 件が通る。

残っていること:

* Safari では、ボタンをマウスで押してもフォーカスが移らないので、「大きすぎる」「作れない」は Escape では閉じず、「閉じる」で閉じる（確かめていない）。
* Safari で、時間のかかる処理の後にクリップボードへ書けるかは確かめていない。本物のクリップボードへの書き込みも確かめていない。
* 遅い状態の 4 MHz は、今回は測っていない。
* GitHub の上でのこと（push の後）: ステップ 8 の最後に書いたもの。

### S1-11. Codex レビューへの対応

Stage 1 の実装が終わった時点（コミット `44c2bc9`）で、Codex のレビューを 3 つの単位で受けた（2026-12-15）。

1. 日英の切り替え（S1-3）
2. URL での受け渡しと共有（S1-4）
3. リポジトリ・ビルド・公開（S1-5・S1-6）

指摘は 22 件（Critical 1、Major 9、Minor 12）と、要追加検証 1 件。どれも再現を確かめてから扱った。確かめ方は 4 つ。

* コードの読み合わせ
* Codex が出したテストの実行。リポジトリの写しで走らせ、79 件のうち 53 件が今のコードで失敗した（確かめた指摘は、すべて再現した）
* ASM80 の展開の測定（下の (d)）
* Chrome での確かめ（(e)）

重要度は、こちらの見立てで付け直した（表の「重要度」は Codex → 見立て）。

**(a) 決定: URL のソースは、自動でアセンブルしない**（2026-12-15。利用者が案 A を選んだ）

Codex の Critical（URL のソースを開くと、利用者が見る前にアセンブルするので、短いソースでアセンブラに大きなメモリと時間を使わせられる）への対応。利用者に 3 つの案を示した。

* 案 A（勧めた。選ばれた）: URL のソース（起動のときの `code`、開いた後の `#code=`）は、エディタに入れるだけにする。利用者が Assemble を押してから載る。受け取った人の操作は 1 回増える。
* 案 B: 自動のアセンブルは残し、ソースに展開の命令（`.REPT`・マクロ・`DS` など）があるときだけ案 A にする。ASM80 は同じ命令に別名が多く、漏れが出やすい。
* 案 C: アセンブルを Web Worker に移し、時間で打ち切る。打ち切る前にメモリが膨らむ（`DS` は 0.24 秒で 668 MiB）ので、これだけでは足りない。変更も大きく、Stage 1 の範囲を越える。

案 A は、他人が作ったソースのアセンブルを、利用者が見てからの操作にする。自分で書いたソースを Assemble するのと同じ扱いになる。サンプル（`sample` と既定）は、このアプリのものなので、今までどおり載せる。重要度は Major とみた（リンクを開いた人のタブが重くなるだけで、データは壊れない。手を加えたソースは、開く前の確かめで守られる）。設計は S1-4 (b)(g)。

**(b) 直したもの**

| 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| URL のソースを、開いただけでアセンブルする（単位 2） | Critical → Major | (a) の決定 A。起動のときは `setSource` で入れ、「Assemble を押すと載る」帯を出す。プログラムが載ったら消える。開いた後の `#code=` も同じ | S1-4 (b)(g) |
| 新しい URL をほどいている間も、前の URL の確かめが残り、「開く」で前のソースを読み込める（単位 2） | Major → Minor | 変化が届いた時点で確かめを消す。確かめに変化の番号を持たせ、「開く」で今の番号と比べる。同じ `#` の後ろへの変化は扱わない | S1-4 (g) |
| サンプルの選択の確かめと URL の確かめが別々で、片方を確定しても、もう片方と一覧の表示が残る（単位 2） | Major → Minor | 一度に 1 つだけ出す。サンプルの選択の確かめを `App` が持ち、どちらかを出す・確かめずに読み込むときに、もう一方を閉じる | S1-4 (g) |
| 起動の処理の間に `#` の後ろが変わると、取りこぼす（アドレス欄は B、エディタは A）（単位 2） | Major → Minor | `main.tsx` が起動のときの URL を `App` に渡し、受け取り始めたときに `#` の後ろを比べる | S1-4 (f)(g) |
| `navigator` が無いと、URL に言語があっても起動できない（単位 1） | Major → Minor | `navigator?.language`（型も省ける形に） | S1-3 (c) |
| `history.replaceState` の例外が、言語の切り替えの外へ漏れる（単位 1） | Major → Minor | `try` で囲み、書き換えずに切り替える | S1-3 (c) |
| `check-dist.mjs`: `..` で `dist/` の外を指すもの、フォルダー、`//` で始まる `--base` を通す（単位 3） | Major → Minor | URL をブラウザと同じに整えてから比べ、普通のファイルだけを認める。`dist/` の中のシンボリックリンクも断る。`--base` の形を厳しくした | S1-6 (c) |
| `check-dist.mjs`: 一重の引用符・大文字・`=` の前後の空白・引用符なしの属性を読まず、コメントや `data-src` を読む。ほかのサイトのスクリプトを通す（単位 3） | Major → Minor | 開始タグと属性を読む小さな正規表現にし、読むのは `script[src]` と決まった `rel` の `link[href]` だけ。モジュールのスクリプトを 1 つは求める。ほかのサイトのものは断る | S1-6 (c) |
| `check-dist.mjs`: 16 進の文字や、折り返した Base64 の ZEXDOC を通す（単位 3） | Major → Minor | 16 進の文字（大文字と小文字）を足し、16 進と Base64 は空白と改行を除いた中身でも探す。ビルドのプラグインで、`tests/` の下を読み込む道も塞いだ | S1-6 (c) |
| `third-party-licenses.md` が空でも、同じ名前のフォルダーでも通る（単位 3） | Minor | 普通のファイルで、空でなく、主なライブラリの見出しがあることを求める | S1-6 (c) |
| 余分なフォルダーの引数を黙って無視する（単位 3） | Minor | 2 つ以上なら断る。知らない引数も、理由を出して断る | S1-6 (c) |
| スタックの表の列の見出し（読み上げ）が、割り込みの受け付けの後も「直前の命令」のまま（単位 1） | Minor | レジスタとメモリと同じ `describeLastStep` を使う。使わなくなった辞書のキー（`stackPanel.columns.lastStep`）は消した | — |
| `readLimited` が、ストリームの鍵（`getReader`）を外さない（単位 2） | Minor | `finally` で `releaseLock` | S1-4 (f) |
| 共有のボタンを続けて押すと、2 回目の結果が出るまで、前の結果が操作できる（単位 2） | Minor | 押した時点で前の結果を消す | S1-4 (e) |

**(c) 動作は変えず、文を直したもの**

| 指摘 | 扱い |
| :--- | :--- |
| BASIC の案内の `Ctrl+O`: ROM は `0FH` で出力を切り替えるが、ターミナルに送るキーが無い（単位 1、Minor） | 案内を「`0FH`（Ctrl+O）で切り替えるが、ターミナルには送るキーが無い」にした。行の数と機械語は変わらない（プリセットの組み立て結果のテストが通る） |
| H フラグの説明が、16bit の引き算（`SBC HL,ss`）を含まない（単位 1、Minor） | 「16bit の加減算では下位 12 ビットから」にした（日英） |
| IFF1 の説明が、`EI` の直後の 1 命令を考えていない（単位 1、Minor） | 「ただし `EI` の直後の 1 命令のあいだは受け付けない」を足した（日英） |
| 辞書の型が「関数の引数の違いは型の誤りになる」と言いすぎ（少ない引数の関数も代入できる）（単位 1、Minor） | `en.ts` のコメントと S1-3 (b) を、「引数の型の違いは型の誤り。引数の数は `messages.test.ts` が実行時に比べる」にした |
| README の URL の説明: 起動のときと開いた後を分けていない。`#` より前も違うリンクは読み直すので、確かめで守れない（単位 2 と 3、Minor と Major → Minor） | README（日英）を書き直した: URL のソースはエディタに入るだけ（Assemble で載る）、起動のときに読めなければサンプルを開く、開いた後に `#` の後ろだけが違うリンクは読み直さずに入れて、読めなければエディタはそのまま、`#` より前も違うリンクはページを読み直すので新しいタブで開く |
| README の Node.js の版が、`engines`（`^22.12.0 \|\| >=24.0.0`）と合わない（23 も含むように読める）（単位 3、Minor） | 「22 系の 22.12.0 以降、または 24.0.0 以降」にした。テストで `engines` と比べる |
| `check-dist.mjs` が、ZEXDOC に触れただけのコメント（ソースマップの中身など）も「GPL のものがある」と言い切る（単位 3、Minor） | 「ZEXDOC に関連する目印。GPL v2 の ZEXDOC が入っていないか確かめる」にした。目印の探し方は変えない（保守的なまま） |

**(d) 測ったもの**

* 決定 A の前に、ASM80（`@asm80/core`）の展開を、Node.js で測った（`process.memoryUsage().rss` の増え方。ソースの大きさは UTF-8）:
  * `.REPT 100000` と `NOP`（66 バイト）: 158 ms、+164 MiB
  * `DS 10000000,0xAA`（44 バイト）: 236 ms、+668 MiB
  * 5 段に入れ子にしたマクロ（10 万行に展開。725 バイト）: 203 ms、+177 MiB
  * 自分を呼ぶマクロ: すぐにエラーになる
  * 数を増やせば、どれもタブを止められる。決定 A の後は、利用者が Assemble を押したときだけ走る（自分で書いたソースと同じ）。
* 要追加検証（展開の途中のメモリ。単位 2）: 上限いっぱいの圧縮爆弾（展開すると 268 MB。`code` は 347,353 文字）を、Node.js で 5 ms で断り、最大の RSS の増えは 3 MiB だった。Node.js では再現しない。Chrome の中のピークは測っていない（下の「残っていること」）。コードは変えていない。

**(e) 確かめたこと**

ビルドのプラグイン（リポジトリの写しで、`src/ui/main.tsx` に読み込みを足してビルドした）:

* `import … from '…/tests/fixtures/zexdoc/zexdoc.com?url'` と `?raw`: `load` でビルドが止まる（終わりの値 1）。
* `new URL('…/tests/fixtures/zexdoc/zexdoc.com', import.meta.url)`: `load` を通らない。プラグインを `load` だけにしていたときは、ビルドが通り、`check-dist.mjs` が 4 件見つけた（ファイルの名前、題名の文字、バイト列）。`generateBundle` を足した後は、ビルドが止まる。
* 足さないとき: ビルドが通り、`check-dist.mjs` も問題なし（`/` と `/z80-lens/`、8 ファイル）。

ブラウザ（Chrome、`VITE_BASE_PATH=/z80-lens/` でビルドして `vite preview`。Chrome の窓の大きさは変えていない）:

* `?lang=ja#code=…` で開くと、ソースはエディタに入り、ボードは空（逆アセンブルはすべて `NOP`）。ソースのパネルは「● 未反映の変更あり」、Assemble が目立つ。ヘッダーのすぐ下に帯（`role="note"`、`aria-live="polite"`、名前は「URL のソース」）。警告（`alert`）は無い。
* Assemble を押すと載り（`LD A,0x2A` から）、帯が消え、「ボードに反映済み」になる。
* 確かめの排他: 手を加えたソースでサンプルの一覧から Tiny BASIC を選ぶ（サンプルの確かめが出る）→ `location.hash` を別の `#code=` にする → URL の確かめに替わり、一覧の表示は「（編集した内容）」に戻る。「開く」で、エディタは新しいソース、ボードは前のプログラムのまま、帯が出る。
* 逆の順: URL の確かめを出してから Tiny BASIC を選ぶと、サンプルの確かめに替わる。「読み込む」で BASIC が 4 MHz で載り、帯は出ない。
* 読めない `#code=` を受け取ると、警告の帯に理由と「エディタの内容は、そのままです。」。エディタは変わらない。
* 狭い画面: 幅 360（英語）・390（日本語）・768（英語）ピクセルの `iframe` で、帯を出した状態で、はみ出すものは無い（文書の幅が表示の幅と同じ）。帯は 360 と 390 で、文が 2 行に折り返し、その下に「閉じる」（高さ 96 ピクセル）。
* コンソールにエラーは出ない。`localStorage` の `z80-lens.lang` は書かれていない（言語の切り替えは押していない）。

テスト（128 ファイル・5,550 件。101 件増えた）:

* `check-dist.test.ts`（23 → 80 件）: Codex のテストのうち、使えるものを取り込んだ。dist の外（`..`・途中を戻る・`?` と `#` 付き・`%2e%2e`）、ファイルを指さない（フォルダー・公開する場所そのもの・空の区切り・`%2F`）、`?` と `#` 付きの普通のファイルと相対の URL はよい、シンボリックリンク（dist の中・読むファイル）、属性の書き方 8 通り、一重の引用符だけの HTML、読まない書き方 6 通り（コメント・`data-src`・`data-href`・`a[href]`・`canonical`・`script` の中身）、ほかのサイトのもの 7 通り、URL として読めない・`%` が壊れた、モジュールのスクリプトが無い、壊れた HTML でもすぐに終わる、16 進（大文字・小文字）、折り返した Base64（64 文字と CRLF・76 文字）、折り返した Base64URL と空白で区切った 16 進、ソースマップの中身、関係の無い長い Base64 と 16 進は目印にしない、ライセンスの表記（空 3 通り・見出しが無い・同じ名前のフォルダー）、`--base` の形 10 通り、フォルダーを 2 つ渡す、知らない引数。偽の dist は、テストだけの一時フォルダーの中の `dist` に作る（`../outside.js` を、その一時フォルダーに置けるように）。
* `vite-config.test.ts`（29 → 45 件）: プラグインが最初にあり `enforce: 'pre'`、止める読み込み 4 通り（`?raw`・`?url` を含む）、そのままにするもの 7 通り、`new URL` のアセット、チャンクのモジュール、アプリのものだけならそのまま、Windows の区切り。
* `hash-share.test.tsx`（12 → 23 件）: エディタに入れるだけ（アセンブルしない。アセンブルが走れば終わるくらい待ってから確かめる）、Assemble で載って帯が消える、「開く」もエディタだけ、次の変化で前の確かめをすぐ消す、描き直す前の古い「開く」（`renderHook` で古い関数を呼ぶ）、起動の処理の間の変化 3 件（happy-dom の遅れて届く `hashchange` が過ぎてから描く）、確かめの排他 5 件。
* `url-notice.test.tsx`（8 → 17 件）: 「Assemble を押すと載る」帯の日英、`note` と `aria-live`、ボードは空で「未反映」、Assemble で消える、エラー・書き換え・Step では消えない、閉じる、置き場所。警告の帯は、載せ直しても残る。
* `url-startup.test.ts`（21 → 23 件）: `code` はアセンブラを呼ばない（呼んだ回数を数える）、`?code=` も同じ、アセンブルできないソースもエディタに入る、サンプルは今までどおり 1 回アセンブルする、往復の BASIC は Assemble で載る。
* `browser-lang.test.ts`（9 → 11 件）、`share-button.test.tsx`（18 → 19 件）、`url-share.test.ts`（117 → 118 件。`readLimited` の 3 つの道で鍵が外れる）、`repository-files.test.ts`（21 → 23 件。README の Node.js の版）、`app.test.tsx`（スタックの列の見出しを、今のテストに足した）、`register-view.test.ts`（H の説明）。

変異チェック: 50 通りに気づく。

* 決定 A: 起動・開いた後・「開く」のどれかでアセンブルする、`code` の帯を出さない、帯を消さない、警告の帯まで消す、帯を `alert` にする。
* 確かめ: すぐに消さない、番号を比べない、同じ `#` の後ろも扱う、排他の 4 か所のどれかを外す、起動の間の確かめを外す・起動のときの URL を使わない・`App` が渡さない。
* 言語・スタック・`readLimited`・共有のボタン: 直した 5 か所をそれぞれ戻す。
* `check-dist.mjs`: 直した 23 か所をそれぞれ戻す。
* プラグイン: `load`・`generateBundle` のどちらかを外す、設定から外す。
* README: Node.js の版を戻す、日英の `` ` `` がずれる。

はじめに気づかなかった 5 通りの扱い:

* 「開く」でアセンブルする: テストが、クリックの直後にボードを見ていた（アセンブルは後で終わる）。待ってから見るようにした。
* 起動の間の確かめを外す: happy-dom が `replaceState` の後に送る `hashchange` を、受け取り始めた後に受け取って、通ってしまっていた。それが過ぎるのを待ってから描くようにした。
* `check-dist.mjs` の、`https:`・`//` を正規表現で断るところ: その後の起点の比べで、すべて断っていた（重なり）。正規表現を消した。（再レビューで、仮の起点そのものを書いた URL が、どちらでも通る反例が見つかった。S1-12 で、違う 2 つの仮の起点で読むようにした）
* プラグインの、`?` から後ろを除くところ: 前の部分を比べるので、要らなかった。消した。
* `check-dist.mjs` の、整えたパスが dist の中かをもう一度確かめるところ: 上の区切りの確かめを通れば、外になることは無い。dist の外を読まないことの、念のための 2 重の確かめとして残した（コメントに書いた）。（S1-12 で、dist の中のファイルの名前の一覧と比べるようにしたので、消した。一覧に無いものは、dist の外も含めて断る）

確かめたこと: 型検査・lint・ビルド（`/` と `/z80-lens/`）: 問題なし。`check-dist.mjs`: 問題なし（どちらも 8 ファイル）。テスト: 128 ファイル・5,550 件が通る。core は変えていない（BASIC は案内のコメントだけで、機械語は同じ）ので、`ZEXDOC` は走らせていない。

指摘の無かった観点（Codex が確かめたもの）: 符号化と復号の順と上限、`MAX_CODE_LENGTH` の計算、UTF-8 のバイト数での判定、BOM、`#code=` と `?code=` の優先、URL の文字を画面に出さないこと、プリセットの機械語が同じこと（10 本すべてをアセンブルして確かめた）、GitHub Actions の構成。

`requirements.md` の文と、設計（実装）の違い（Gemini に伝える。S1-10 のステップ 9 の 6 件に足す。2026-12-16 に、`requirements.md` へ反映した。S2a-10 の 1）:

* Stage 1 の 2: `code` のソースは、開くとエディタに入るだけで、アセンブルしない（利用者が Assemble を押してボードに載せる）。要件は、`code` で何を開くかを細かく書いていないが、`sample` と同じく、ボードに載るところまでと読める。アセンブラが展開に上限を持たないので、他人が作ったソースを、利用者が見る前にアセンブルしないことにした（(a)）。

残っていること:

* Chrome の中で、圧縮爆弾を展開するときのメモリのピークは測っていない（要追加検証。Node.js では再現しない）。
* 起動の処理の間の `#` の後ろの変化は、テスト（happy-dom）だけで確かめた。本物のブラウザで、その間にアドレス欄を変える操作はしていない。
* `check-dist.mjs` が探さない形（JS の数の配列、文字列のつなぎ合わせ、圧縮したファイル）は、ビルドのプラグインに任せる。プラグインを通らない道（`public/` に置くなど）では、ファイルの名前・題名の文字・バイト列の目印で見つける。
* S1-10 のステップ 9 の「残っていること」（Safari、遅い状態の 4 MHz、GitHub の上でのこと）は、そのまま。

### S1-12. Codex 再レビューへの対応

S1-11 の対応を入れた時点（コミット `a72b8a8`）で、Codex の再レビューを 2 つの単位で受けた（2026-12-15）。

1. URL のソース・確かめ・画面（前回の単位 1 と 2 の指摘への対応）
2. ビルドと公開の確かめ・README（前回の単位 3 の指摘への対応）

指摘は 15 件（単位 1: Major 2・Minor 5、単位 2: Critical 1・Major 3・Minor 4）。Codex が出したテスト 39 件のうち 31 件が `a72b8a8` で失敗し、確かめた指摘はすべて再現した。前回の Critical（URL のソースを開いただけでアセンブルする）は、直っていると判定された。README と Node.js の版の直しは、指摘なし。

前回の指摘の判定（Codex）:

* 単位 1: 9 件のうち 7 件は直っている。2 件（確かめの排他）は、閉じた確かめの関数を後から呼ぶ場合だけ崩れる（下の (b) の 2 行目）。
* 単位 2: `tests/` の下がビルドに入る道が残っていた（埋め込みと Worker。(b)）。ほかのサイトのものを読む道、`<template>` の中だけのモジュール、ライセンスの版が空、が一部残っていた。

重要度は、こちらの見立てで付け直した（表の「重要度」は Codex → 見立て）。

**(a) 決定: index.html は、読み方の違いうるものを断る（HTML を読む部品は入れない）**（2026-12-15。利用者が選んだ）

Codex は、HTML を読む部品（`parse5` など）に任せることを勧めた。読む相手は Vite が出す決まった形の `index.html` なので、部品を足さずに、ブラウザと読み方が違いうるもの（読めない開始タグ、文字参照、`<base>`、`<template>`、`<svg>`・`<math>`）を断ることにした（S1-6 (c)）。ずれは、どれもブラウザより多く読む側に倒す。そのため、Codex のテスト 1 件（使わない参照だけが入った `<template>` は通す）とは、わざと違う（`<template>` は中身によらず断る）。（2 回目の再レビューで、開始タグだけを探すやり方では、属性の値の中の `<!--` などで後ろを読み飛ばすことが分かった。S1-13 で、部品は入れないまま、頭から終わりまで読み切る形にした）

**(b) 直したもの**

| 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| `?inline` を付けた `new URL('../tests/…', import.meta.url)` で、ZEXDOC のソースがビルドにも `check-dist.mjs` にも見つからずに入る（4 KiB 未満のファイルは、何も付けなくても埋め込まれる）（単位 2） | Critical → Major | プラグインに `transform`（`new URL` の行き先）と、埋め込む前の確かめ（`build.assetsInlineLimit`）を足した。`check-dist.mjs` は `zexdoc.z80`（ソース）の目印も探す（2 回目の再レビューで、TypeScript の書き方や大文字の `TESTS/` で通る道が見つかった。S1-13） | S1-6 (c) |
| エディタの色分けが、長い 1 行で長さの 2 乗の手間になる（単位 1） | Major → Major | 行の最初の語の位置を一度だけ求める（語ごとに行頭から読み直さない） | S1-4 (d) |
| 閉じた確かめ・前の変化の確かめの「開く」を後から呼ぶと、古いソースが入る、または今の確かめが消える（単位 1。Major と Minor の 2 件） | Major → Minor | いま出している確かめの番号を持ち、「開く」「やめる」はそれと同じときだけ効く。変化が届いたとき・開いたとき・やめたときに、すぐ外す。画面では、押したボタンはクリックの処理の中で消えるので、後から押せない（フックの単体では再現した） | S1-4 (g) |
| Worker のビルドに、`tests/` の下を止めるプラグインが効かない（単位 2） | Major → Minor | `worker.plugins` にも入れる。このアプリは Worker を使っていない | S1-6 (c) |
| `<base href>` で読む先が変わるのを見逃す（単位 2） | Major → Minor | `<base>` があれば断る | S1-6 (c) |
| 属性の前に空白の無いタグ、文字参照の `rel`、`<template>` の中だけのモジュール、`</scripture>` を終わりのタグと取り違える（単位 2） | Major → Minor | (a)。終わりのタグは、名前の後ろに空白・`/`・`>` が続くものだけにし、コメントの終わり方（`<!-->`・`<!--->`・`--!>`）もブラウザに合わせた | S1-6 (c) |
| 確かめに使う仮の起点（`pages.invalid`）を書いた URL を通す（単位 2） | Minor | 違う 2 つの仮の起点で読み、どちらでも仮の起点のままのものだけを、dist の中とみなす。S1-11 の記録（起点の比べで、すべて断っていた）にも、反例として書き足した | S1-6 (c) |
| 大文字と小文字を区別しないファイルシステム（macOS）で、名前の大文字と小文字だけ違うファイルを通す（単位 2） | Minor | dist の中の普通のファイルの名前の一覧と、そのまま比べる。前の「念のため、dist の中かをもう一度確かめる」は、これに含まれるので消した | S1-6 (c) |
| `script`・`style` が多いと、終わりのタグを探すたびに HTML 全体を小文字にする（2 乗の手間）（単位 2） | Minor | 大文字と小文字を区別しない正規表現で、続きから探す | S1-6 (c) |
| ライセンスの見出しの版が空でも通る（単位 2） | Minor | 版が空でないことも求める | S1-6 (c) |
| 改行が CR だけのソースで、アセンブルのエラーが前の行を指す（単位 1） | Minor | 行の数を、エディタとアセンブラと同じに数える（LF・CRLF・CR だけ） | S1-4 (b) |
| テストが、決まった時間（100 ms など）待ってから「アセンブルしない」「何も変わらない」を見ている（単位 1） | Minor | アセンブラの呼び出しを数える（呼べば、エディタに入れるのと同じときに数えられる）。ほどくのは、`planHashChange` の結果を待つ。起動の処理の間の変化は、happy-dom がその URL の `hashchange` を送るのを待つ（S1-13 で、待たずに止める形に変えた） | — |

**(c) 動作は変えず、文で決めたもの**

| 指摘 | 扱い |
| :--- | :--- |
| 空のソースの `code` では「未反映の変更あり」が出ない（単位 1、Minor） | 今の動き（ボードに載せたソースと違うときの表示）のままにし、S1-4 (b) に書いた（帯は出る） |
| 共有の結果の、手でコピーする欄が出直したとき、フォーカスと選んだ状態が戻らない（単位 1、Minor） | 取り消しの最中にエディタからフォーカスを奪わないよう、今の動きのままにし、S1-4 (e) に書いた |
| `check-dist.test.ts` の「5 秒以内に終わる」が、走らせる環境の重さに左右される（単位 2） | 時間を測るのをやめ、`run` の制限時間（10 秒。止まれば失敗）と、結果（読めない `link` を問題にする）で確かめる |

**(d) 指摘のほかに直したもの**

* プラグインの根のフォルダーを、本当のパス（シンボリックリンクをたどったもの）とも比べる。Worker のテストを、シンボリックリンクを通る一時フォルダー（macOS の `/var` → `/private/var`）で作ったときに、プラグインが黙って効かないことに気づいた（Vite は本当のパスで読む）。（S1-13 で、`tests/` そのものの本当のパスと比べるようにした）
* `check-dist.mjs` で、`<svg>`・`<math>` も断る（中の読み方が HTML と違う。`<svg><script href>` など）。

**(e) 測ったもの**

* 色分け（Node.js。空白 131,072 個の後に `a ` を 65,536 個並べた 262,144 文字の 1 行）: 1,814 ms → 5 ms。この行は、369 文字の `code` になる。
* 埋め込み: `new URL('../tests/fixtures/zexdoc/zexdoc.z80?inline', import.meta.url)` で、ソース全文（38,737 バイト）が Base64 で JS に入り、ビルドも `check-dist.mjs` も通った（直す前）。直した後は、ビルドが止まる。

**(f) 確かめたこと**

* Codex のテスト（リポジトリの写しで走らせた）: 39 件のうち 38 件が通る。残る 1 件は (a) の `<template>`（わざと違う）。
* テスト（128 ファイル・5,615 件。65 件増えた）:
  * `check-dist.test.ts`（80 → 115 件）: 名前の大文字と小文字、仮の起点を書いた URL 4 通り、読めない開始タグ 4 通り、文字参照 3 通り、読み方が変わる要素 5 通り、`<template>` の中だけのモジュール、コメントの終わり方 3 通り、終わりのタグ（名前の切れ目 3 通り、大文字）、`rel` が複数で引用符の中に `>`、`script` と `style` が 4 万組、`zexdoc.z80` の Base64（3 通りのずれ）・Base64URL・16 進、ライセンスの版が空 3 通り・CRLF。
  * `vite-config.test.ts`（45 → 65 件）: 本物の Vite のビルド（書き出さない）で、`new URL` の `?inline`・小さいファイル・テストの道具・別のアセット・`#` 付き・`${}` を含むもの・`/` で始まるもの、Worker、CSS の `url()`、`import.meta.glob`、`?raw` を止める。アプリのものだけ・`tests/` の外を指す `new URL` は通る。Worker が `tests/` の下を読み込む小さなプロジェクトで、`worker.plugins` に入れれば止まり、入れなければ止まらない（要る理由）。設定の `worker.plugins`。根がシンボリックリンクを通る場所。読み込み元の `?` の後ろに `/` があるとき。
  * `hash-share.test.tsx`（23 → 26 件）: 閉じた確かめの「開く」、前の変化の確かめの「開く」「やめる」、一度開いた確かめの「開く」。決まった時間の待ちを、すべて置き換えた。5 回続けて走らせて、すべて通る。
  * `asm-tokens.test.ts`（43 → 44 件。長い 1 行。比例する手間なら数ミリ秒、2 乗なら数秒なので、1 秒で区切る）、`code-view.test.ts`（67 → 72 件。CR・CRLF）、`url-startup.test.ts`（23 → 24 件。CR だけの改行のソースのエラーの行）。
* 変異チェック: 36 通りのうち 35 通りに気づく（UI 13、`check-dist.mjs` 16、プラグイン 7）。気づかなかった 1 通り（プラグインが、`\0` で始まる仮のモジュールを飛ばすところを外す）は、Vite 自身が仮のモジュールの `new URL` も同じに解くので、飛ばす理由が無かった。飛ばすのをやめた。ほかに、変異を作るときに要らないと分かった処理（`new URL` の `?` から後ろを除く、`${` を含むものを飛ばす、ライセンスの行を CRLF で区切る）も消した（どれも、無くても止める結果が変わらない）。
* ビルド（`/` と `/z80-lens/`）と `check-dist.mjs`: 問題なし（どちらも 8 ファイル）。型検査・lint: 問題なし。
* ブラウザ（Chrome、`/z80-lens/` でビルドして `vite preview`）:
  * 手を加えていないサンプルのときに、上の 262,144 文字の 1 行の `#code=`（369 文字）を送ると、エディタに入り、帯が出る。50 ms を越える処理（long task）は無い。その行の末尾で `LD` と打っても無い（`LD` は命令の色になる）。
  * 手を加えたソースのときの確かめ: 「やめる」でエディタはそのまま、次の変化の確かめの「開く」で入る（帯と「未反映の変更あり」）。
  * CR だけの改行のソース（`NOP` と `BADOP 1`）: エディタは 2 行、Assemble のエラーは「行 2」で、2 行目に印。
  * コンソールにエラーは無い。`localStorage` と `sessionStorage` は空のまま。

残っていること:

* CSS の `url()` に `?inline` を付けて `tests/` の下を埋め込む道は、確かめていない（`url()` で埋め込まれる小さいファイルは止まる）。（S1-15 で確かめた。埋め込まれていたので、できあがったものの中身で止めるようにした）
* `check-dist.mjs` が読むのは、`script` の `src` と、決まった `rel` の `link` の `href` だけ（`img`・`iframe`・`srcset`・CSS の `@import` などは見ない。Vite は `index.html` に出さない）。
* S1-11 の「残っていること」（Chrome の中の展開のメモリのピーク、起動の処理の間の変化を本物のブラウザで確かめていないこと、`check-dist.mjs` が探さない形、`public/` に置く道、Safari など）は、そのまま。

### S1-13. Codex 第 2 回再レビューへの対応

S1-12 の対応を入れた時点（コミット `0eb55c1`）で、Codex の 2 回目の再レビューを、S1-12 と同じ 2 つの単位で受けた（2026-12-15）。

指摘は 12 件（単位 1: Major 1・Minor 3、単位 2: Major 4・Minor 4）。Critical は無い。Codex が出したテストは 60 件（単位 1: 22 件、単位 2: 38 件）で、`0eb55c1` では 37 件が失敗し、1 件は飛ばされた（大文字と小文字を区別しないかの判定が、macOS に合わない。同じことを別に確かめて再現した）。確かめた指摘は、すべて再現した。

前回の指摘の判定（Codex）:

* 単位 1: 長い 1 行の色分け、閉じた確かめ・前の変化の確かめの「開く」、CR だけの改行は、直っている。S1-12 (c) の 2 件は、指摘なし。
* 単位 2: `zexdoc.z80` の Base64、Worker、2 つの仮の起点、名前の一覧との比べ、2 乗の手間、ライセンスの版、5 秒の判定は、直っている。`new URL` の `?inline` は直っていない（下の (b) の 1 行目）。`<base>` と、属性・`<template>`・終わりのタグは、一部だけ直っている（(b) の 3・4 行目）。

ビルドの時点の確かめをすり抜けたもの（下の (e)）は、どれも `check-dist.mjs`（二段目の確かめ）が見つけた。ワークフローはビルドの後にこれを走らせるので、公開するものに入る道は閉じていた。

重要度は、こちらの見立てで付け直した（表の「重要度」は Codex → 見立て）。

**(a) 決定: index.html は、頭から終わりまで読み切る（HTML を読む部品は、引き続き入れない）**（2026-12-15。直し方の案を利用者が承認した）

S1-12 (a) の、開始タグだけを探すやり方では、属性の値の中の `<!--` や、`<title>` の中の `<script>` で、後ろを読み飛ばしていた。Codex は、部品を入れない判断は保てるとし、受け入れる HTML を狭めることを勧めた。どの部分も、文字・タグにならない `<`・コメント・`<!doctype html>`・開始タグ・終わりのタグのどれかとして読み、読めない部分があれば問題にして、そこから後ろは読まない（S1-6 (c)）。中の読み方が変わる要素は、扱わずに断る。

**(b) 直したもの**

| 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| `new URL` の 1 つ目の引数に `as string`、後ろにコメント、`import.meta.url` に括弧、`\x73` のエスケープを書くと、`?inline` で ZEXDOC のソースが JS に埋め込まれる（単位 2） | Major → Major | `new URL` を見るプラグインを分け、普通の順（Vite が TypeScript を JavaScript にした後で、`new URL` のアセットを扱う前）で走らせる。そこでは、これらの書き方は消えている（Vite が見るのと同じコード）。構文を読んで探す（Vite の `parseAst`。部品は足さない） | S1-6 (c) |
| パスを文字で比べるので、大文字と小文字を区別しないファイルシステム（macOS）で `../TESTS/…` が通る。`tests/` そのものが根の外へのシンボリックリンクのときも通る（単位 2） | Major → Major | 本当のパス（`realpathSync.native`）で、`tests/` の本当のパスの下かを見る。本当のパスが無いもの（仮のモジュールなど）は、今までどおり文字で比べる。Codex の報告より広く、`?raw` の読み込み（`load`）と `?url`（`generateBundle`）も通っていた | S1-6 (c) |
| 属性の値の中の `<!--`、`<title>` の中の `<script>` などで、後ろの外部のスクリプトや `<base>` を読み飛ばす。`textarea`・`noscript` などの中の、読み込まれないモジュールを数える（単位 2） | Major → Major | (a)。`title`・`textarea` の中は文字として読む。中の読み方が変わる要素（`xmp`・`iframe`・`noembed`・`noframes`・`noscript`・`plaintext`）は断る。`script` の中に `<!--` があれば断る（`<script>` を重ねると、ブラウザは中身の終わりを別のところで見る）。`index.html` は自前のもので Vite が出すので、起きる見込みは低い | S1-6 (c) |
| NBSP・垂直タブ・全角の空白を、属性やタグの名前の区切りにする。URL の前後の NBSP を除く（単位 2） | Major → Major | 区切りは HTML の空白（タブ・改行・FF・CR・空白）だけ。タグの名前は、ブラウザと同じく空白・`/`・`>` の前まで。URL は除かずに `new URL` に渡す。`type` は HTML の空白だけを除く。名前と `type`・`rel` は、英字だけを小文字にする | S1-6 (c) |
| サンプルの選択が URL の確かめを閉じるのに「やめる」（`cancelPending`）を使うので、次の確かめを出すことにした後・描き直す前に選ぶと、確かめが 2 つ出る（単位 1） | Major → Minor | サンプルの選択には、どの確かめも閉じる `closePending` を渡す。「やめる」は今のまま（いま出している確かめのものだけが効く。確かめを出していないときの古い「やめる」も、何もしない）。起きるのは、ほどき終わってから描き直すまでの間（数ミリ秒）に選んだときだけで、どちらかを押すまで何も変わらない | S1-4 (g) |
| 画面を外した後も、残った「開く」が効く（単位 1） | Minor | 受け取っている間だけ効くようにする。受け取り直したとき（effect の再実行）は、出している確かめを残し、また効く。「やめる」「閉じる」は、外した後に呼ばれても、フックの中しか変えない。画面では、外した後に押すボタンは無い | S1-4 (g) |
| 起動の処理の間の変化のテストが、happy-dom が `replaceState` で `hashchange` を送ることに頼る（送らなくなると止まる）（単位 1） | Minor | 待たずに、画面より先に付けた受け取り手で、その後の `hashchange` を止める（届いても届かなくても同じに試せる）。フックだけを、手で送るブラウザで試すテストも足した | — |
| POSIX で、名前に `\` のある配布ファイルを、フォルダーの中のファイルとみなす（単位 2） | Minor | パスの区切り（`path.sep`）だけを `/` にする | S1-6 (c) |
| Windows で、テストのシンボリックリンクを作れないことがある。消せないと、次の後片付けが走らない（単位 2） | Minor | Windows は junction で作る。後片付けを入れ子の `finally` にする | — |
| 色分けの時間のテストが、上限の 2 倍の長さで、時間だけを見る（単位 1） | Minor | 意図（2 乗の手間との差をはっきりさせる。手間の大きさを保証するものではない）をコメントに書き、上限（256 KiB）の長さの 1 行を、時間を見ずに正しく分けるテストを足した | — |
| コメントや文字の中の `new URL` で、ビルドが止まる（単位 2） | Minor | 1 行目の直しで、構文を読んで探すので、当たらない（構文を読めないときだけ、Vite と同じ正規表現で探す） | S1-6 (c) |
| 前の確かめで使っていた仮の起点（`https://pages.invalid`）を書いた URL のテストが無い（単位 2。提案） | — | 足した | — |

**(c) 動作は変えず、文で決めたもの**

| 指摘 | 扱い |
| :--- | :--- |
| `zexdoc.z80` の目印（真ん中の 45 バイト）は改行とタブを含むので、整形した（タブを空白にした など）ソースの Base64 には当たらない（単位 2、Minor） | 二段目の確かめが探すのは、元のファイルのままの形。整形したものは、S1-11 の「探さないもの」と同じに扱い、S1-6 (c) に書いた（入る道は、ビルドのプラグインで塞ぐ） |

**(d) 指摘のほかに直したもの**

* `new URL` で埋め込むものは、`build.assetsInlineLimit` の例外を Vite が握りつぶす（ビルドが止まらず、元の URL が JS に残る。Codex が見つけた）。止めるのは `transform` だと、プラグインの説明と S1-6 (c) に書いた。
* 変異チェックで、要らないと分かった処理を消した: 括弧と `as` などを外す処理（JavaScript にした後のコードと、Vite の `parseAst` の既定では現れない）、構文の木の `parent` を飛ばす処理、外した後の「やめる」「閉じる」の確かめ（フックの中しか変えない）。

**(e) 測ったもの**

* 直す前（macOS）: `as string`・コメント・括弧・`\x73` の 4 通りと `../TESTS/` の `new URL(…?inline)` で、`zexdoc.z80` を Base64 で埋め込んだ JS（51,733 バイト）ができ、ビルドが通った。`import … from "../TESTS/…?raw"` でソース全文（38,753 バイト）が JS に入り、`?url` で `zexdoc.com`（8,704 バイト）がアセットとして置かれた。3 つとも `check-dist.mjs` が見つけた（Base64 の目印、文字の目印）。直した後は、どれもビルドが止まる。
* Vite が TypeScript を JavaScript にした後のコード（普通の順のプラグインで見た）では、上の 4 通りとも `new URL("../tests/…", import.meta.url)` の形になっている。

**(f) 確かめたこと**

* Codex のテスト（リポジトリの写しで走らせた）: 60 件のうち 59 件が通り、1 件は飛ばされる（上の判定）。単位 1 の M-1 の 1 件は、Codex のテストに書かれたとおり、`cancelPending` を `closePending` に変えて走らせた。
* テスト（128 ファイル・5,706 件。91 件増えた。macOS では 1 件を飛ばす）:
  * `check-dist.test.ts`（115 → 165 件）: 属性の値の中の `<!--`・`<script>`・`<style>`・`-->`（6 通り）、その後ろの `<base>`、`title`・`textarea` の中（3 通り）と、その中だけのモジュール、中の読み方が変わる要素（7 通り）と、その後ろを読まないこと、属性の値の中だけのモジュール、`script` の中の `<!--`、読めないもの（終わりのタグ、引用符の無い値の `<`、`<!x>`、`<?xml …?>`、`</>`、古い形の DOCTYPE）、ふつうの書き方（`<` の文字、`<3`、大文字の DOCTYPE、`<br/>` など 6 通り）、NBSP・垂直タブ・全角の空白（属性の区切り・タグの名前の区切り。各 3 通り）、引用符の後ろの NBSP、URL の前後の NBSP と HTML の空白、`type` の NBSP、`rel` の NBSP、K（ケルビン）の入ったタグの名前、FF・タブ・改行の区切り、前の仮の起点、名前に `\` のあるファイル。読めないタグの例（壊れた HTML）は、最初に読めない `<a>` を問題にするように変えた。
  * `vite-config.test.ts`（65 → 97 件）: 本物の Vite のビルドで、TypeScript の書き方 8 通り（`as string` 2 通り、`satisfies`、コメント、括弧、16 進と Unicode のエスケープ、小さいファイルと `as string`）を止め、コメントと文字の中の `new URL`（4 通り）では止めない。大文字と小文字を区別しないファイルシステムで、`TESTS/` の `new URL`・`?raw`・`?url` を止める（3 通り）。プラグインの単体で、構文で探す 5 通り、止めない 6 通り、構文を読めないとき、`tests/` が根の外へのシンボリックリンク、`TESTS/`、区別するファイルシステムの別の `TESTS/`（macOS では飛ばす。GitHub Actions の Linux で走る）、2 つのプラグインの順。Worker の中の `new URL(…?inline)` も、`worker.plugins` に入れれば止まり、入れなければ止まらない。
  * `hash-share.test.tsx`（26 → 34 件）: サンプルの選択から閉じる（フックと画面。描き直す前に次の確かめを出すことにしたとき）、前の確かめ・確かめを出していないときの「やめる」、外した後の「開く」「やめる」「閉じる」、受け取り直した後の「開く」、手で送るブラウザでの起動の処理の間の変化 2 通り。5 回続けて走らせて、すべて通る。
  * `asm-tokens.test.ts`（44 → 45 件）: 上限の長さの 1 行。
* 変異チェック: 32 通りのうち、初めは 25 通りに気づいた（プラグイン 7/11、`check-dist.mjs` 12/14、確かめのフック 6/7）。気づかなかった 7 通りのうち 5 通りは、(d) のとおり要らない処理だったので消した。残る 2 通り（区切りの空白を JavaScript の `\s` にする、中の読み方が変わる要素の後ろも読む）は、テストを足して気づくようにした（引用符の後ろの NBSP、その要素の後ろを読まないこと）。
* ビルド（`/` と `/z80-lens/`）と `check-dist.mjs`: 問題なし（どちらも 8 ファイル）。型検査・lint: 問題なし。
* ブラウザ（Chrome、`/z80-lens/` でビルドして `vite preview`）: URL のソース（サンプルでない）を開いた後に `#` の後ろを変えると、URL の確かめが出る。そこでサンプルを選ぶと、URL の確かめが閉じて、サンプルの確かめだけが出る。サンプルの確かめの「やめる」で、エディタはそのまま、どちらの確かめも出ない。コンソールにエラーは無い。`localStorage` は空のまま。

残っていること:

* 仮のモジュールの、相対の行き先の解き方は、作業フォルダーによるかもしれない（Codex。実際に誤って止めた例は無い）。
* Windows では、実機で確かめていない（junction、ドライブ文字の大文字と小文字）。
* S1-12 の「残っていること」は、そのまま。

### S1-14. Codex 第 3 回再レビューへの対応

S1-13 の対応を入れた時点（コミット `1f8b803`）で、Codex の 3 回目の再レビューを、同じ 2 つの単位で受けた（2026-12-15）。

指摘は 9 件（単位 1: Minor 3、単位 2: Major 4・Minor 2）。Critical は無い。Codex が出したテストは 22 件（単位 1: 10 件、単位 2: 12 件）で、`1f8b803` では 14 件が失敗した（単位 1: 4 件、単位 2: 10 件）。確かめた指摘は、すべて再現した。

前回の指摘の判定（Codex）:

* 単位 1: 前回の 4 件は、どれも直っている。
* 単位 2: 前回の 12 件のうち 11 件は直っている。Windows のシンボリックリンク（junction と入れ子の `finally`）は、コードの上では直っている（実機では確かめていない）。`noscript` などは、言われた要素は直っていて、同じ種類の残りが下の (b) の M-3・M-4。

ビルドの時点の確かめをすり抜けたもの（M-1・M-2）は、どれも `check-dist.mjs`（二段目の確かめ）が見つけた（Codex が、できた JS をメモリの上で渡して確かめた）。

重要度は、こちらの見立てで付け直した（表の「重要度」は Codex → 見立て）。

**(a) 決定: `new URL(…, import.meta.url)` の 1 つ目の引数は、`./`・`../` で始めるものだけを使う**（2026-12-15。直し方の案を利用者が承認した）

S1-13 では、`/` で始まるものを根から読み、ほかは読み込み元から読んでいた。Vite は、`.` で始まらないものを、別名・`public`・`/@fs/`・`node_modules` まで使う解決の仕組みで読むので、`/@fs/`・ファイルシステムの絶対パス・`./` の無い相対で、プラグインと Vite の読む場所がずれた（M-2）。Codex は、考えられる行き先をいくつも確かめ、`this.resolve()` の結果も見ることを勧めたが、Vite のアセットの解決の設定とは完全には合わない。`.` で始まるものは、Vite と同じ計算で読む場所を決め、それ以外は使わないことにして、ビルドを止める（`tests/` の外を指していても）。いまは `src/` も、ビルドに入るライブラリ（`react`・`react-dom`・`scheduler`・`@codemirror/*`・`@lezer/*` など・`@asm80/core`）も、`import.meta.url` を使っていない（開発サーバーで配る Vite の `client` の `new URL` は、`?` より前に `${}` があるので当たらない）。この書き方を使うライブラリを足すときは、ビルドが止まって分かる。

**(b) 直したもの**

| 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| M-1: `?` より後ろにだけ `${}` があるテンプレート文字列（`` `../tests/…?inline&v=${1}` ``）で、ZEXDOC のソースが JS に埋め込まれる。S1-13 の直しで入った（`${}` を含むものは、どれも Vite が `import.meta.glob` にすると見ていた）（単位 2） | Major → Major | Vite と同じく、書いたままの文字を、`{}` の外の最初の `?` で分ける。`?` より前に `${}` が無ければ、決まったパスとして確かめる | S1-6 (c) |
| M-2: `/@fs/`・ファイルシステムの絶対パス・`./` の無い相対・`\` の区切りで、プラグインと Vite の読む場所がずれ、ZEXDOC のソースが埋め込まれる（単位 2） | Major → Major | (a)。`.` で始まるものは、Vite と同じく、読み込み元の id のフォルダーから `path.resolve` して、`\` を `/` に替える（Windows でなくても）。無いパスは、いちばん近くにある上のフォルダーの本当のパスで見る（Vite が拡張子や `index` を足して読むとき） | S1-6 (c) |
| M-3: 終わりのタグが無いまま終わる `<script type="module">` を、動くモジュールとして数える（単位 2） | Major → Minor | 終わりのタグが無い `script` は断る（そこから後ろは読まない）。`title`・`textarea`・`style` は、今までどおり最後まで中身として読む（後ろのモジュールは数えない）。Vite の出力では起きない | S1-6 (c) |
| M-4: `<frameset>` の中の、ブラウザが無視するモジュールを数える（単位 2） | Major → Minor | 中の読み方が変わる要素に `frameset` を足した。Vite の出力では起きない | S1-6 (c) |
| `startupHref` を渡したとき、effect が再び走ると、扱った `#` の後ろが起動のときのものに戻り、やめた確かめがまた出る・出している確かめを作り直す（単位 1 の m-1） | Minor → Minor | 扱った `#` の後ろを、effect の外（`useRef`）に持つ。起動のときの URL で決めるのは、初めて受け取り始めるときだけ | S1-4 (g) |
| `startupHref` が無いとき、ほどいている途中で effect が再び走ると、その変化を失う（単位 1 の m-2） | Minor → Minor | ほどいている途中で受け取るのをやめたら、受け取り直したときに、いまの URL をもう一度ほどく（前の結果は使わない） | S1-4 (g) |
| `workbench` を替えた後も、替える前の「開く」が前のボードを変える（単位 1 の m-3） | Minor → Minor | ボードが替わったら、出している確かめを閉じる（前のボードの内容をもとに決めたもの）。ほどいている途中なら、新しいボードについてほどき直す | S1-4 (g) |
| `type` の前後の空白を除く正規表現が、空白の続く長い値で、長さの 2 乗の手間になる（単位 2 の m-1） | Minor → Minor | 前と後ろから数える形にした（長さに比例） | S1-6 (c) |
| 属性の値の NUL を、ブラウザ（別の文字に置き換える）と違う値として確かめる（単位 2 の m-2） | Minor → Minor | NUL があれば、何も読まずに断る | S1-6 (c) |

App は、フックに描くたびに変わらない関数を渡し、`workbench` も替えないので、単位 1 の 3 件は画面では起きない（effect が再び走るのは StrictMode のつけ外しだけで、こちらは前から正しい）。

**(c) 指摘のほかに直したもの**

* Vite と同じ手順にするために調べて、同じ種類のずれを 3 つ見つけた（どれも ZEXDOC のソースが JS に埋め込まれるのを確かめた）: `/@fs` の後ろの `/` が 1 つの形、`.\..\tests\…`、読み込み元の id の `?` の後ろに `/../` があるもの（S1-13 は、読み込み元の `?` から後ろを除いてから場所を見ていた。Vite は除かない）。どれも (a) と M-2 の直しで止まる。S1-13 のテスト（読み込み元の `?` の後ろに `/` があっても、除いた場所から見る）は、Vite と同じに見る形に書き直した。
* 変異チェックで、無いパスの「残りの名前」を上のフォルダーの本当のパスにつなぐ処理は、`tests/` の下かの答えを変えないと分かったので消した（いちばん近くにあるものの本当のパスだけで決まる）。

**(d) 測ったもの**

* 直す前（macOS、`1f8b803`）: `?inline` を付けた次の 7 通りで、`zexdoc.z80` を Base64 で埋め込んだ JS（51,733 バイト）ができ、ビルドが通った: クエリにだけ `${}`、`/@fs//…`、`/@fs/…`、ファイルシステムの絶対パス、`tests/…`、`..\tests\…`、`.\..\tests\…`。読み込み元の id の `?` の後ろに `/../` があるものも同じ。`?inline` が無いもの（`tests/…`・クエリにだけ `${}`）・`%74ests`・`#${}` は、埋め込まれなかった（Vite が `import.meta.glob` にするか、`build.assetsInlineLimit` の例外で、元の URL が残る）。
* 直した後: どれもビルドが止まる。

**(e) 確かめたこと**

* Codex のテスト（リポジトリの写しで走らせた）: 22 件のうち 19 件が通る。残る 3 件（`/@fs/`・ファイルシステムの絶対パス・`./` の無い相対）は、ビルドは止まるが、理由が (a) の「`./` か `../` で始める」なので、Codex が期待した文（`tests/ の下のファイルは、ビルドに入れない`）と違う。
* テスト（129 ファイル・5,759 件。53 件増えた。macOS では 1 件を飛ばす）:
  * `vite-config.test.ts`（97 → 123 件）: 本物の Vite のビルドで、クエリにだけ `${}`・`..\` と `.\..\` の区切り・URL の `?` の後ろの `/../`・読み込み元の id の `?` の後ろの `/../` を止め、`./`・`../` で始まらない 6 通り（`/`・`/@fs/` 2 通り・絶対パス・`tests/…`・`tests/` の外の `/src/…`）を、(a) の理由で止める。`tests/` の外の、クエリにだけ `${}` があるものと `data:` は止めない。大文字と小文字を区別しないファイルシステムで、拡張子の無い `../TESTS/…?inline` も止める。プラグインの単体で、Vite と同じに読み込み元の id から見ること、`\` の区切り、テンプレート文字列の分け方（`{}` の中の `?` は区切りでない）、`?` より前を読めないテンプレート文字列、止める 7 通り、止めない 4 通り（`data:`・空・`tests/` の外・名前が `tests` で始まるだけ）、無いパスを上のフォルダーの本当のパスで見ること。
  * `check-dist.test.ts`（165 → 179 件）: 終わりのタグが無い `script`（4 通り）と、終わりのタグの直後で終わる `index.html`（よい）、終わりのタグが無い `title`・`textarea`・`style` の後ろのモジュールは数えないこと、`frameset`（2 件）、NUL（2 通り）、`type` の中のとても長い空白（2 乗の手間なら、制限時間の 10 秒を超える）、`type` の前後の HTML の空白 5 種類。
  * `hash-share-lifecycle.test.tsx`（新しく 13 件）: Codex の 10 件（起動のときの URL があるときの、やめた確かめ・出している確かめ、起動のときの URL が無いときの展開中の受け取り直し、ボードを替える前の「開く」、外した後の結果、StrictMode の後から届く結果、A → B → A、展開中の `closePending`、同じ描画の「閉じる」と「開く」2 通り）と、起動のときの URL があるときの展開中の受け取り直し、ボードを替えたら確かめを閉じること、展開中にボードを替えたら新しいボードについてほどき直すこと。`hash-share`・`hash-share-lifecycle`・`url-notice` を 5 回続けて走らせて、すべて通る。
* 変異チェック: 21 通りのすべてに気づいた（プラグイン 9、`check-dist.mjs` 7、確かめのフック 5）。その前に、要らない処理を 1 つ消した（(c)）。
* ビルド（`/` と `/z80-lens/`）と `check-dist.mjs`: 問題なし（どちらも 8 ファイル。できた JS は `import.meta.url` を使っていない）。型検査・lint: 問題なし。
* ブラウザ（Chrome、開発サーバー。StrictMode で effect が 2 度走る）: 起動のときの `#code=`（A）の後に `#` の後ろを B に変えると、URL の確かめが出る。「やめる」で閉じ、出直さない。A に戻すと（エディタと同じ）何も出ず、また B にすると確かめが出て、「開く」で B が入り、「Assemble を押すと載る」帯が出る。読み直した後も、コンソールにエラー・警告は無く、Vite のエラーの表示も出ない。`localStorage` は空のまま。

残っていること:

* フォルダーを指す `new URL('./…?inline', …)` は、Vite がそのフォルダーの `package.json` で読むファイルを決めることがある（Vite のコードを読んだ見立て。確かめていない）。`src/` の中に、`tests/` の下を指す `package.json` をわざと置かないと起きない。そのときは、二段目の `check-dist.mjs` が頼り。（S1-15 で確かめた。埋め込まれていたので、できあがったものの中身で止めるようにした）
* S1-13 の「残っていること」は、そのまま。

### S1-15. Codex 第 4 回再レビューへの対応

S1-14 の対応を入れた時点（コミット `2b76253`）で、Codex の 4 回目の再レビューを、同じ 2 つの単位で受けた（2026-12-15）。

指摘は 7 件（単位 1: Minor 3、単位 2: Major 1・Minor 3）。Critical は無い。Codex が出したテストは 31 件（単位 1: 9 件、単位 2: 22 件）で、`2b76253` では 10 件が失敗した（単位 1: 3 件、単位 2: 7 件）。確かめた指摘は、すべて再現した。

前回の指摘の判定（Codex）:

* 単位 1: 前回の 3 件のうち 2 件は直っている。ボードを替える前の「開く」は、描き直しが終わった後は直っているが、替えた描画から後片付けまでの間に残る（下の (c) の単位 1 の m-1）。
* 単位 2: 前回の 6 件は、どれも直っている。S1-14 (c) の 3 つも直っている。無いパスを上のフォルダーだけで見ることは足りない（下の (c) の M-1）。

重要度は、こちらの見立てで付け直した（表の「重要度」は Codex → 見立て）。

**(a) 決定: 埋め込んだものは、できあがったものの中身で比べる**（2026-12-15。直し方の案を利用者が承認した）

Vite が読むファイルを決める手順（拡張子・`.js` → `.ts`・`index` を足す、`package.json`、シンボリックリンク）を、プラグインの中で同じに作り直すのはやめる。埋め込まれたものは、できあがったもの（JS・CSS・Worker の JS）の中の Base64 の `data:` URL として残るので、その中身を、`tests/` の下のファイルと比べる（S1-6 (c)）。どの手順で読んでも、埋め込めば当たる。`transform` の書いてあるところでの確かめ（S1-14）は、分かりやすい理由で早く止めるために残す。

**(b) 決定: ほどく処理の失敗は、コンソールに出すだけ**（2026-12-15。利用者が承認した）

`planHashChange` は、読めない URL を警告として返す。失敗するのは内部の誤りだけなので、画面には出さず、`console.error` に出す。エディタと帯は変えない（S1-4 (g)）。

**(c) 直したもの**

| 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| M-1: Vite が足した先（拡張子を省いた `.ts`、`.js` を `.ts`・`.tsx` に読み替えたもの、フォルダーの `index.ts`）が `tests/` の下へのシンボリックリンクだと、上のフォルダーの本当のパスでは分からず、ZEXDOC のソースが JS に埋め込まれる（単位 2） | Major → Minor | (a)。`src/` の中に `tests/` の下へのリンクをわざと置かないと起きず、できた JS は `check-dist.mjs` が探す Base64 の目印を含む（二段目で止まる）。それでも、ビルドの時点で止めることにした | S1-6 (c) |
| Worker の `new URL` を、ほかのアセットと同じ手順（`?`・`#` を付けたまま `path.resolve`）で見て、`./worker.ts?x=/../../tests/a` を `tests/` の下と見誤って止める（単位 2 の m-1） | Minor → Minor | `new Worker(…)`・`new SharedWorker(…)` の 1 つ目の引数を見分け、Vite と同じく、先に `?`・`#` から後ろを外す。`${}` のあるテンプレート文字列は、Vite がビルドを誤りにするので見ない | S1-6 (c) |
| `/@fs/` とファイルシステムの絶対パスの単体テストが、Windows では `JSON.stringify` が `\` を 2 つにして、期待する文と合わない（単位 2 の m-2） | Minor → Minor | テストの根のパスの `\` を `/` に替えて書く（Vite は、どちらも `/` として読む） | — |
| `?` より前を読めないテンプレート文字列のテストが、コード全体も読めない入力で、正規表現の道を通っていた（`?` で分ける道を通らない）（単位 2 の m-3） | Minor → Minor | 全体は読めて、`?` より前だけ読めない入力（`` `../tests/x\?inline${1}` ``）のテストを足した（Codex のもの） | — |
| ボードを替えた描画から、確かめを閉じる後片付け（effect）までの間に、古い・新しい「開く」が、前の確かめのソースをどちらかのボードに入れる（単位 1 の m-1） | Minor → Minor | 確かめに、それを決めたボードを持たせ、いまのボードのものでなければ描かず、「開く」「やめる」も効かない。閉じる後片付けを layout effect に移した（呼び出し側の layout effect より先に走る） | S1-4 (g) |
| 確かめを出したまま `setNotice` が替わると、前に描いた「開く」が古い `setNotice` を呼ぶ（単位 1 の m-2） | Minor → Minor | 最後に描いたときの `setNotice` を ref に持ち、「開く」はそれを呼ぶ | S1-4 (g) |
| `planHashChange` が失敗すると、扱われない失敗（unhandled rejection）になり、ほどいている途中の印が残る（受け取り直したときに、同じ URL をまたほどく）（単位 1 の m-3） | Minor → Minor | (b)。失敗を受けて、印を外し、コンソールに出す。前の変化の失敗は使わない | S1-4 (g) |

App は、フックに描くたびに変わらない `setNotice` を渡し、`workbench` も替えない。`planHashChange` が失敗するのは内部の誤りだけ。なので、単位 1 の 3 件は、画面では起きない。

**(d) 指摘のほかに直したもの**

* S1-12 の残りの CSS の `url()` に `?inline`、S1-14 の残りのフォルダーの `package.json` を確かめた。どちらも ZEXDOC のソースが埋め込まれ、ビルドが通っていた。(a) で止まる。
* Worker のビルドで `worker.plugins` が要ることのテストのうち、Worker の中で `new URL('../tests/…?inline')` を埋め込むものは、`plugins` だけでも、本体の中身の確かめで止まるようになった（Worker のできあがったものは本体のアセット）。テストを、読み込み（`worker.plugins` が要る）と埋め込み（本体でも止まる）に分けた。
* 変異チェックで、Worker の URL を書いたままの文字から取る分かれ道は、ほかのアセットと同じ取り方と答えが変わらない（`${}` のあるものは前で飛ばしている）と分かったので、1 つにした。

**(e) 測ったもの**

* 直す前（macOS、`2b76253`）: 次の 6 通りで、`zexdoc.z80` を Base64 で埋め込んだもの（JS か CSS）ができ、ビルドが通った: 拡張子を省いた `.ts`、`.js` → `.ts`、`.js` → `.tsx`、フォルダーの `index.ts`（どれも `tests/` の下へのシンボリックリンク）、フォルダーの `package.json` の `main`、CSS の `url(../tests/…/zexdoc.z80?inline)`。Worker・SharedWorker の `?`・`#` の後ろに `/../../tests/a` を書いたもの 3 通りは、Vite は組み立てられるのに、ビルドを止めた。
* 直した後: 埋め込む 6 通りは、どれも「`tests/… の中身（data: URL）`」で止まる。Worker の 3 通りは組み立てられる。
* 今のアプリの `dist/` には、Base64 の `data:` URL が無い（`tests/` は読まない）。`tests/` の普通のファイル（145、2.3 MB）を全部読んでハッシュを取っても、4 ms ほど。

**(f) 確かめたこと**

* Codex のテスト（リポジトリの写しで走らせた）: 31 件すべてが通る。
* テスト（131 ファイル・5,804 件。45 件増えた。macOS では 1 件を飛ばす）:
  * `vite-config-resolution.test.ts`（新しく 24 件）: Codex の 22 件（足した先のシンボリックリンク 4 通りを止め、`src/` へのリンクと、名前どおりのファイルがあるときの選ばれない候補は止めない。Worker・SharedWorker の `?`・`#` の後ろ、Worker の `?` の後ろで `tests/` の下を隠せないこと、Worker でないものの `#` の後ろ。BOM・CRLF・BMP の外の文字・U+2028・U+2029 の後の位置、`?` より前だけ読めないテンプレート文字列、`\${`、Windows の絶対パス、`?` だけ・`#` だけ）と、フォルダーの `package.json`、Worker の `${}` のあるテンプレート文字列（ここでは見ず、Vite が誤りにする）。足した先のシンボリックリンクのテストは、組み立てた JS に ZEXDOC が入ることも確かめる（前提）。Windows では、ファイルへのシンボリックリンクのテスト 6 件を飛ばす。
  * `vite-config.test.ts`（123 → 132 件）: 中身の確かめの単体（JS のチャンク・CSS の `url()`・`url("…")`・mime の無いものは止める。ほかの中身・大きさが同じで 1 バイト違う・途中まで同じものは止めない。`tests/` が無い根）、本物の Vite のビルドで CSS の `url()` に `?inline`、Worker のテストを 2 つに分けたもの。
  * `hash-share-rebind.test.tsx`（新しく 12 件）: Codex の 9 件（替えた描画の layout effect での古い・新しい「開く」、通知先を替えた後の「開く」、展開中に受け取り先を替えたとき 3 件、扱い終えた `#` の後ろを 3 通りで覚えていること）と、失敗のとき（コンソールに出してエディタを変えず、受け取り直してもほどき直さない）、前の変化の失敗が後から届くとき（何もしない）、前の変化の失敗が新しい変化の展開中の印を消さないこと。`hash-share`・`hash-share-lifecycle`・`hash-share-rebind`・`url-notice` を 5 回続けて走らせて、すべて通る（76 件）。
* 変異チェック: 20 通りのうち 19 通りに気づいた（プラグイン 10 のうち 9、確かめのフック 9）。残る 1 つは答えを変えない分かれ道だったので、消した（(d)）。
* ビルド（`/` と `/z80-lens/`）と `check-dist.mjs`: 問題なし（どちらも 8 ファイル。できた JS は `import.meta.url` を使っていない）。型検査・lint: 問題なし。
* ブラウザ（Chrome、開発サーバー）: 手を加えていないサンプルの後に `#code=`（A）にすると、確かめずに入り、「Assemble を押すと載る」帯が出る。B にすると確かめが出て、「やめる」で閉じ、エディタは A のまま。C にして「開く」で C が入り、帯が出る。A にして「やめる」で、エディタは C のまま。コンソールにエラー・警告は無い（Vite のつながりの記録だけ）。`localStorage` の `z80-lens.lang` は無いまま。

残っていること:

* 中身の確かめが見るのは、Base64 の `data:` URL だけ。Base64 でない `data:` URL（SVG など）、バイト列のアセットの中、中身を変えて埋め込むものは見ない（`tests/` の下に、今は SVG は無い。`?raw` などの読み込みは `load` で止まる）。
* `src/` のアセットと同じ中身のファイルを `tests/` の下に置くと、ビルドが止まる（そのときは、テストの方の中身を変える）。
* Windows では、実機で確かめていない（ファイルへのシンボリックリンクのテストは飛ばす）。
* S1-14 の「残っていること」のうち、フォルダーの `package.json` は (d) で確かめた。ほかは、そのまま。

### S1-16. Codex 第 5 回再レビューへの対応

S1-15 の対応を入れた時点（コミット `1584e12`）で、Codex の 5 回目の再レビューを、同じ 2 つの単位で受けた（2026-12-15）。

指摘は 7 件（単位 1: Minor 2、単位 2: Critical 1・Major 1・Minor 3）。Codex が出したテストは 24 件（単位 1: 8 件、単位 2: 16 件）で、`1584e12` では 14 件が失敗した（単位 1: 3 件、単位 2: 11 件）。確かめた指摘は、すべて再現した。

前回の指摘の判定（Codex）:

* 単位 1: 失敗の扱いは直っている。ボードを替えたときと、通知先を替えたときの「開く」は、ふつうの呼び方では直っているが、子のコンポーネントの layout effect から呼ぶ道が残る（下の (c) の単位 1 の 2 件）。
* 単位 2: 前回の 4 件と、S1-15 (d) は、どれも直っている。

重要度は、こちらの見立てで付け直した（表の「重要度」は Codex → 見立て）。

**(a) 決定: 中身の確かめは、Vite が埋め込むときの形だけを見る**（2026-12-15。利用者が承認した）

手で書いた別の形の `data:` URL（大文字の `DATA:`・`;BASE64,`、`%` で書いた Base64）は、同じバイト列を表していても探さない。Vite はこの形を出さない。ZEXDOC をわざと別の形に書き写さないと起きず、JS の数の配列・文字列のつなぎ合わせ（S1-11）と同じ種類（空白を入れた Base64・JS のエスケープなど、書き方は限りなくある）。`check-dist.mjs` も探さない。

**(b) 決定: 「開く」「やめる」は、描き終えた後の操作から呼ぶもの**（2026-12-15。利用者が承認した）

S1-15 の設計書は「替えた描画から閉じるまでの間に、古い関数・新しい関数のどちらを呼ばれても」効かないとしていたが、React は子の layout effect を親のものより先に走らせるので、子の後片付け・準備から呼ぶ道は守れていなかった。コードは変えず、保証を、描き終えた後の操作（クリックなど）と、同じコンポーネント・子の layout effect の準備（ボードを替えたとき）から呼ぶ場合に狭めた（S1-4 (g)）。App は、ボタンの `onClick` だけで呼ぶ。子の後片付けからの呼び出しも守るには、ソースを入れるのをコミットの後に送って確かめ直す必要があり、今の同期の動き（押したらすぐ入る）を変えることになる。通知先は `useInsertionEffect` で早めに替えれば守れるが、CSS-in-JS 向けの特殊な API なので使わない。

**(c) 直したもの**

| 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| C-1: 大文字の `DATA:`・`;BASE64,` や、`%` で書いた Base64 の `data:` URL は、同じバイト列でも、中身の確かめも `check-dist.mjs` も通る（単位 2） | Critical → Minor | (a)。探さないことを、設計書に書いた | S1-6 (c) |
| M-1: 1 つ目のプラグインは `enforce: 'pre'` なので、`generateBundle` が、Vite が `index.html` と、CSS を 1 つにまとめるときの CSS を足す前に走る。`index.html` の `<img src="/tests/…?inline">`・`<style>`・`style` 属性と、`cssCodeSplit: false` の CSS に埋め込んだものを見ない（単位 2） | Major → Minor | `generateBundle` を `{ order: 'post', handler }` にした（`load` などは、ほかより先のまま）。`index.html` に `tests/` を書かないと起きず、`check-dist.mjs` は見つける | S1-6 (c) |
| `data:` が続いて `;base64,` が来ない文字で、`data:` を探す正規表現の手間が長さの 2 乗になる（単位 2 の m-1） | Minor → Minor | MIME と引数の部分から `:` を除いた（`:` の前までで探す） | S1-6 (c) |
| `tests/` の下の読めないフォルダーは黙って飛ばし、読めないファイルはそのまま落ちる（単位 2 の m-2） | Minor → Minor | どちらも、「`tests/ の下を読めないので、中身を比べられない`」と、場所と理由を付けてビルドを止める | S1-6 (c) |
| テストの道具が、関数の形のフックしか呼べない（M-1 を直すと落ちる）（単位 2 の m-3） | Minor → Minor | 関数でも `{ order, handler }` でも呼ぶ | — |
| ボードを替えたコミットで、子の layout effect の後片付けから、替える前の「開く」を呼ぶと、前のボードに入れる（単位 1 の m-1） | Minor → Minor | (b)。保証の外として、設計書に書いた | S1-4 (g) |
| `setNotice` を替えたコミットで、子の layout effect の準備から「開く」を呼ぶと、帯を前の `setNotice` に出す（単位 1 の m-2） | Minor → Minor | (b)。保証の外として、設計書に書いた | S1-4 (g) |

**(d) 測ったもの**

* 直す前（macOS、`1584e12`）: `index.html` の `<img src="/tests/fixtures/zexdoc/zexdoc.z80?inline">`・`<style>` の `url()`・`style` 属性の `url()`、`cssCodeSplit: false` の CSS の `url(../tests/…?inline)` で、`zexdoc.z80` の Base64 が `index.html`・CSS に入ったまま、ビルドが通った。
* 直した後: どれも「`tests/… の中身（data: URL）`」で止まる（`index.html` のものは「（index.html）」）。
* `data:` を探す正規表現（`data:` を続けた文字）: 2,000 回で 13 ms → 0.05 ms、16,000 回で 540 ms → 0.14 ms。ふつうの形（`;charset=…` 付きも）は、今までどおり当たる。
* (a) の形（大文字 4 通り・`%` 2 通り・後ろの大文字 1 通り）は、直した後もビルドが通る（探さない）。

**(e) 確かめたこと**

* Codex のテスト（リポジトリの写しで走らせた）: 24 件のうち、(a)・(b) で保証の外にした 10 件（単位 1: 3 件、単位 2: 7 件）のほかは通る。
* テスト（133 ファイル・5,818 件。14 件増えた。macOS では 1 件を飛ばす）:
  * `vite-config-final-output.test.ts`（新しく 7 件）: 今の `index.html` と `src/ui/main.tsx` を入り口にして、中身だけをメモリの上で差し替え、本番と同じく圧縮して組み立てる。`index.html` の `<img>`・`<style>`・`style` 属性と、`cssCodeSplit: false` の CSS に埋め込んだものを止める（どれも、プラグインなしでは本当に埋め込まれることも確かめる）。`index.html` のほかの中身の `data:` URL は止めない。`;charset=utf-8` 付きの形と、前にほかの `data:` URL があるときの後ろのものを止める（Codex のテストから、(a) の形を除いて取り込んだ）。
  * `vite-config.test.ts`（132 → 134 件）: `generateBundle` が `order: 'post'` であること（プラグインの順のテストに足した）、`data:` を 10 万回続けた文字を 5 秒より短く調べ終えること（2 乗の手間なら 20 秒ほどかかる）、`tests/` の下の読めないフォルダー（POSIX で、root でないとき。`data:` URL が無ければ読まない）。
  * `hash-share-commit-boundary.test.tsx`（新しく 5 件）: Codex のテストのうち保証の中のもの（親がフックを呼び、子が関数を持つ形で、ボードを替えたコミットの子の layout effect の準備から替える前の「開く」を呼んでも効かない、親ごと外すときの子の後片付けから呼んでも効かない、ボードを A → B → A と替えても前の確かめが出直さない、受け取り直した後は最後の失敗だけをコンソールに出す、外した後の失敗は何もしない）。`hash-share` 系の 5 つを 5 回続けて走らせて、すべて通る（81 件）。
* 変異チェック: 6 通りのすべてに気づいた（後ろで見ないもの 2、`:` を戻すもの、読めないフォルダーを飛ばすもの、読めないときの文を出さないもの・通すもの）。`:` を戻すと、遅さのテストは 21 秒ほどかかって落ちた。
* ビルド（`/` と `/z80-lens/`）と `check-dist.mjs`: 問題なし（どちらも 8 ファイル）。型検査・lint: 問題なし。
* ブラウザ（Chrome、`/` でビルドして `vite preview`）: 手を加えていないサンプルの後に `#code=`（A）にすると、確かめずに入り、「Assemble を押すと載る」帯が出る。B にすると確かめが出て、「開く」で B が入り、帯が出る。読み直した時からのコンソールに、何も出ない。`localStorage` の `z80-lens.lang` は無いまま。

残っていること:

* (a) の形と、Base64 でない `data:` URL は、中身の確かめも `check-dist.mjs` も見ない。
* (b) の 2 つの呼び方は、保証しない（フックを、ほかのコンポーネントから使うときに気をつける）。
* Windows では、実機で確かめていない（読めないフォルダーのテストも飛ばす）。
* S1-15 の「残っていること」は、そのまま。

### S1-17. 公開

S1-16 の対応を入れた時点（コミット `3ba9871`）を、利用者が決めて公開した（2026-12-15）。

**(a) 決定**（2026-12-15。利用者が決めた）

* リポジトリは公開（Public）で作る。名前は `z80-lens`。説明は `package.json` の `description`、ホームページは `homepage` と同じ。
* コミットの作者の名前とメールアドレスは、書き換えずにそのまま push する（利用者のほかの公開リポジトリと同じ）。
* v1.0.0 は、注釈付きのタグと GitHub のリリースにする。リリースの文は README の特徴をもとに日本語と英語で書き、利用者が読んでから作った。

**(b) 行ったこと**

1. GitHub に公開のリポジトリを作り、`origin` にした。
2. Pages を、GitHub Actions から公開する形にした（Settings → Pages の Source を「GitHub Actions」にするのと同じ。API の `build_type: workflow`。HTTPS を強制する）。
3. `main` を push した。`deploy.yml` が走り、通った（ビルドのジョブ 1 分 3 秒、公開のジョブ 10 秒）。
4. `3ba9871` に注釈付きのタグ `v1.0.0` を付けて push し、リリース「v1.0.0 — 最初の公開版」を作った。

**(c) GitHub の上で確かめたこと**（S1-10 のステップ 8 の最後に挙げたもの）

* テスト（GitHub Actions の Ubuntu）: 133 ファイル・5,813 件が通り、5 件を飛ばす（合わせて 5,818 件）。飛ばすのは、大文字と小文字を区別しないファイルシステムでだけ走るテスト（`vite-config.test.ts` の 1 件と 4 通り）。macOS で飛ばす、区別するファイルシステムのテストと、`tests/` の下の読めないフォルダーのテストは、ここで走って通った。
* テストの時間: テストの手順は 50 秒。1 件でいちばん長いのは、node が 5.2 秒（`indexed-equivalence` の IX / IY のビット操作の突き合わせ。制限時間の 30 秒に 5 倍以上の余裕がある）、dom が 0.7 秒（既定の 5 秒のままで足りる）。
* `/z80-lens/` の下へのビルドと `check-dist.mjs dist --base /z80-lens/`: 問題なし。
* ブラウザ（Chrome、`https://rex0220.github.io/z80-lens/`）:
  * 読み込むファイル（JS 5 つ・CSS 1 つ）は、どれも `/z80-lens/assets/` の下から読める。`third-party-licenses.md` も読める。
  * `#code=` のリンクで開くと、ソースがエディタに入り、アセンブルはしない（「Assemble を押すと載る」帯が出る）。Assemble → Run で `HALT` まで動き、LED（`0x10`）に書いた値が出る。
  * エディタを書き換えた後に別の `#code=` にすると、確かめが出て、「開く」で入る。
  * `?sample=tiny-basic` は 4 MHz で載り、Run の後に `PRINT 1+2` で `3` が返る。
  * 読み込みから操作の終わりまで、コンソールに何も出ない。`localStorage` に `z80-lens` のものは残らない。

残っていること:

* `zexdoc.yml` は、まだ GitHub の上で走らせていない（手動。67 件が通ることと、かかる時間を見る）。
* `index.html` にアイコンの指定が無いので、ブラウザが自動で取りに行く、ドメインの直下の `/favicon.ico` が 404 になる（画面とコンソールには出ない。アイコンは要件に無いので足していない）。（利用者の依頼で、S1-18 でアイコンを足した）
* S1-16 の「残っていること」は、そのまま。

### S1-18. タブのアイコン

利用者の依頼で、ブラウザのタブのアイコンを足した（2026-12-16）。S1-17 の「残っていること」の、ドメインの直下の `/favicon.ico` が 404 になることへの対応。要件（`docs/requirements.md`）には無い追加なので、Gemini に伝える（2026-12-16 に、`requirements.md` へ反映した。S2a-10 の 1）。

**(a) 形**

* `public/favicon.svg`（SVG。`viewBox` は 32×32、424 バイト）。Vite は `public/` の中身を `dist/` の直下へそのまま写し、`index.html` の `href="/favicon.svg"` を、公開する場所に合わせて書き換える（`/z80-lens/favicon.svg`）。
* `index.html` に `<link rel="icon" type="image/svg+xml" href="/favicon.svg" />` を足した。指定が無いときにだけ、ブラウザはドメインの直下の `/favicon.ico` を代わりに取りに行く。
* 絵: パネルの色（`--color-panel` の `#282a36`）の、角の丸い四角に虫眼鏡。輪は `--color-accent`（`#bd93f9`）、レンズの中は `--color-canvas`（`#21222c`）、柄は `--color-mem-write`（`#ff79c6`）。レンズの中に、Z80 の「Z」を `--color-ok`（`#50fa7b`）で描く。名前の「Lens」と、命令の中を見ることを表す。
* 文字はフォントに頼らず、線（`path`）で描く（環境によって形が変わらない）。色はテーマ（`theme.css`）の色だけを使い、純黒は使わない。
* 16 px でも「Z」が読めるように、レンズと「Z」を大きめにした（最初の案は、16 px で「Z」がつぶれた）。
* `favicon.ico` と PNG（`apple-touch-icon` など）は作らない。
* `public/` に置くのは、このアイコンだけ。`public/` はビルドのプラグインを通らないので、ZEXDOC の目印は、今までどおり `check-dist.mjs` が見る（S1-11）。

**(b) テスト**

* `tests/scripts/favicon.test.ts`（新しく 3 件）:
  * `index.html` が、この SVG をアイコンとして読む。
  * SVG だけで描き、ほかのものを読まない（`href`・`url(`・`@import`・`<script>`・`<image>`・`<text>`・`<style>`・`<foreignObject>` を使わない）。
  * 色は `theme.css` の色だけ（純黒・`style` 属性・`color` 属性を使わない）。
* `dist/` の中にあることは、`check-dist.mjs` が確かめる（`icon` は、前から読む `rel`）。

**(c) 確かめたこと**

* 型検査・lint: 問題なし。テスト: 134 ファイル・5,821 件（3 件増えた。macOS では 1 件を飛ばす）。
* 変異チェック: 6 通りのすべてに気づいた（指定を消す、下地を純黒にする、テーマに無い色、`<text>` の文字、`style` 属性の色、`dist/` からアイコンを消す（`check-dist.mjs` が 1 で終わる））。
* ビルド（`/` と `/z80-lens/`）と `check-dist.mjs`: 問題なし（どちらも 9 ファイル。アイコンの分 1 つ増えた）。`href` は `/favicon.svg`・`/z80-lens/favicon.svg` になる。
* 見え方: 手元で 256・32・16 px の画像にして見た。
* ブラウザ（Chrome、`/z80-lens/` でビルドして `vite preview`）: アイコンの URL から `image/svg+xml` で読める（200）。読み込みの時からコンソールに何も出ない。

残っていること:

* タブの列に出た絵は、スクリーンショットに写らないので、目では確かめていない（公開した後に見る）。
* SVG のアイコンを使わないブラウザ（古い Safari など）は、今までどおりドメインの直下の `/favicon.ico` を取りに行き、404 になる（画面には出ない）。

---

## Stage 2a: 観察地点の探索強化（履歴の検索・Watchpoint）

**状況: 実装完了（2026-12-16。設計の合意も同日）。Codex レビュー済み（指摘への対応は S2a-12 (a)〜(g)、再レビュー（1 回目）の指摘への対応は S2a-12 (h)〜(j)、再レビュー（2 回目）の指摘への対応は S2a-12 (k)〜(m)、再レビュー（3 回目）の指摘への対応は S2a-12 (n)、再レビュー（4 回目）の指摘への対応は S2a-12 (o)、再レビュー（5 回目）の指摘への対応は S2a-12 (p)、再レビュー（6 回目）の指摘への対応は S2a-12 (q)、再レビュー（7 回目）の指摘への対応は S2a-12 (r)）。** 要件は、Gemini が `requirements.md` に「Stage 2a」の節として書き足したもの（2026-12-16。引き継ぎ `docs/gemini-handoff-stage2a.md` への答え）。S2a-9 のステップ 0 から実装し、1 ステップを 1 コミットにする。記録は S2a-11 に書く。Stage の最後に Codex のレビューを受ける。

### S2a-1. 範囲

| # | 作るもの | 完了の条件 |
| :--- | :--- | :--- |
| 1 | 履歴の検索（「前を探す」「次を探す」） | 5 種類の条件（S2a-4）で、持っている履歴の中から当たる位置へ移る。今の位置は飛ばす。当たらなければ位置を動かさず、検索の欄の近くに知らせる。記録を切っている・履歴が空のときは使えない |
| 2 | Watchpoint（データブレークポイント） | メモリの読み書き（1 番地・範囲）、I/O の入出力（1 ポート）、割り込みの受け付けで、連続実行が、当たった命令（受け付け）の後に止まる。過去の位置からの Run でも効く。16 件まで。一覧で足す・消す・有効と無効を切り替える。止まった理由に、条件・番地・命令の番地を出す |
| 3 | 性能と境界 | Watchpoint を 16 件置いても、4 MHz の設定で 4.00 M T-states/s が出る。`src/core/cpu/` と `src/assembler/` は変えない。import の境界と純粋性はそのまま |

変える場所: `src/core/board/`（Watchpoint の照合、連続実行の止まる理由、`Board.lastTrace`）、`src/core/history/`（検索、記録の読み出し）、`src/ui/`。

### S2a-2. 今の作りとのつながり

* 1 ステップのアクセスの記録（P3-3 (a)）は、種類（取り出し・読み出し・書き込み 3 種・I/O の入力と出力）、番地（I/O はポートの下位 8 ビット）、値を、起きた順に持つ。取り出しは、オペコードと即値の両方。割り込みの受け付けも 1 ステップで、戻り先を積む書き込みを持つ。
* その記録は、最新の位置で実行した直後なら CPU の `lastTrace` にあり、過去の位置で記録をなぞった直後なら履歴の記録にある。`lastTrace` は、履歴が CPU の状態を入れ替えると undefined になる（P3-3 (b)）。
* 連続実行（`runBatch`、P2-4.2）は、ブレークポイントを命令の**前**に見る。Watchpoint は、どこを読み書きしたかが実行して初めて分かるので、命令の**後**に見る（要件の「アクセスが発生した命令の実行後」）。
* 止まった理由は、`Workbench` の `StopNotice` が持つ（P2-8.2）。
* Assemble とサンプルの読み込みは、どちらも `Workbench.loadSource` を通る。要件は「Reset と再アセンブルでは残し、プリセットの切り替えでだけ消す」なので、入口を分ける（S2a-5 (b)）。

### S2a-3. Watchpoint の照合（`src/core/board/watch.ts`）

**(a) 形**

```ts
/** Watchpoint の条件 1 つ。 */
export type WatchTarget =
  | { readonly kind: 'memory'; readonly access: 'read' | 'write' | 'readwrite'; readonly start: number; readonly end: number }
  | { readonly kind: 'io'; readonly direction: 'in' | 'out' | 'both'; readonly port: number }
  | { readonly kind: 'interrupt'; readonly interrupt: 'INT' | 'NMI' | 'both' };

/** 当たったもの。 */
export interface WatchHit {
  /** 当たった条件の、渡した並びの中の場所。 */
  readonly index: number;
  /** 当たったアクセス。 */
  readonly access: 'read' | 'write' | 'in' | 'out' | 'INT' | 'NMI';
  /** メモリの番地か、I/O のポート。割り込みでは undefined。 */
  readonly address: number | undefined;
  /** 読んだ値・書こうとした値・I/O の値。割り込みでは undefined。 */
  readonly value: number | undefined;
  /** 書き込みのとき、書けたか（`'written'` / `'rom-protected'` / `'unmapped'`）。 */
  readonly writeStatus: MemoryWriteStatus | undefined;
}

/** 照合に使う、1 ステップのアクセスの記録（`StepTrace` がこの形を持つ）。 */
export interface StepAccesses {
  readonly accessKind: ArrayLike<number>;
  readonly accessAddress: ArrayLike<number>;
  readonly accessValue: ArrayLike<number>;
  readonly accessNewValue: ArrayLike<number>;
  readonly accessCount: number;
  readonly status: StepStatus;
  readonly interrupt: InterruptKind;
}

/** 条件を、1 ステップごとに素早く照合できる形にしたもの。作った後は変わらない。 */
export class WatchSet {
  /** @throws 番地・ポートが範囲外、`start > end`、種類が不正な場合（RangeError）。 */
  constructor(targets: readonly WatchTarget[]);
  readonly size: number;
  /** 1 ステップの記録が当たるか。当たれば最初のもの。 */
  match(step: StepAccesses): WatchHit | undefined;
}
```

**(b) 照合の決まり**

* 表を引く形にする: メモリの読み出し用と書き込み用に 64KB ずつ、I/O の入力用と出力用に 256 ずつの `Uint8Array` を作り、当てはまる条件の「並びの場所 + 1」を入れておく（0 は無し）。いくつもの条件が重なる番地には、並びの早いものを入れる。割り込みは INT・NMI の 2 つの値。表は `WatchSet` を作るときに 1 度だけ埋める（範囲が 64KB でも、作るのは条件を変えたときだけ）。
* 1 ステップの照合: 割り込みの受け付けなら、まず割り込みの条件を見る。次に、アクセスを起きた順に見て、最初に当たったものを返す。1 ステップのアクセスは多くて 6 回（割り込みの受け付けは 4 回）なので、照合の手間は表を数回引くだけ。
* 取り出し（オペコードと即値）は、読み出しに数えない（要件）。命令の位置で止めるのは、今のブレークポイントの役目。
* 書き込みは、書けたもの・ROM なので書けなかったもの・割り当ての無い番地のものを、どれも書き込みとして数える（要件の「ROM 保護による書き込み失敗は含む」。今のボードは 64KB すべてが ROM か RAM なので、3 つ目は起きない）。
* I/O のポートは、記録の下位 8 ビットと比べる（記録がもともと下位 8 ビット）。
* 割り込みの受け付けで積む戻り先の書き込みも、書き込みとして当たる（スタックの番地に書き込みの Watchpoint を置いた場合）。
* 1 つの命令が同じ番地を読んでから書く（`INC (HL)` など）とき、「読み書き」の条件では、先に起きた読み出しで当たる。
* `WatchSet` は、条件を 1 度だけ読んで検査し、すべて通ってから表を作って埋める（不正な条件では表を作らない）。作った後は変わらない（渡した並びや条件を後で書き換えても、照合は変わらない。並びそのものは持たない）。条件の上限（16 件）は UI が決め、core は数を制限しない（表の値は 255 件まで入る。それより多い並びは、256 件目を読んだところで RangeError にし、その先は読まない）。

**(c) 連続実行（`runBatch`）**

```ts
interface RunLimits {
  // …今までのものに加えて
  /** Watchpoint。当たったステップの後で止まる。 */
  readonly watchpoints?: WatchSet;
}
type StopReason = 'limit' | 'breakpoint' | 'watchpoint' | 'halted' | 'waiting' | 'unimplemented';
interface RunSummary {
  // …今までのものに加えて
  /** `stopReason` が `'watchpoint'` のときの、当たったもの。ほかでは undefined。 */
  readonly watch: WatchHit | undefined;
}
```

* 1 命令ごとの確認の順は、今の 1〜3（ブレークポイント → 上限 → 実行して未実装・停止を確認）のうち、実行の直後に「4. Watchpoint の照合」を足す。当たったら `'watchpoint'` で返す。その命令は実行済みで、命令数と T ステート数に数え、`last` はその命令の結果。停止（`HALT`）の確認より先に見る（`HALT` はアクセスをしないので、ぶつからない）。
* 過去の位置から記録をなぞって進むときも、同じに照合する（要件）。なぞったステップの記録は履歴から読む（(d)）。なぞって当たった位置は、実際に実行したときに当たる位置と同じになる（同じ記録なので）。
* Watchpoint が無い（`size` が 0、または渡さない）ときは、1 ステップごとの手間は増えない（照合の前に 1 度確かめるだけ）。
* `watchpoints` は、`breakpoints`・上限と同じに、呼ばれたときに 1 度だけ読む（読むたびに値の変わるオブジェクトを渡されても、確かめた値で進める。S2a-12）。
* Watchpoint で止まった後の Run は、次の命令から始まる。今の UI は、Run の最初の 1 命令ではブレークポイントを見ない（P2-8.3）。そのため、止まった後の `PC` にブレークポイントがあっても、そこでは止まらずに実行する（今のブレークポイントの「Run を押すと、まずその命令を実行する」と同じ。変えない）。
* `Step`（1 命令）では Watchpoint を見ない。1 命令だけ進むので止める意味が無く、今のブレークポイントも Step では見ない。そのステップのアクセスは、今までどおりメモリのダンプの色分けで見える。

**(d) ステップの記録を読む入口**

* `History.traceAt(position)`: `position` へ着いたステップ（`position` 番目の記録）を、履歴の中の使い回しの `StepTrace` に写して返す（オブジェクトを作らない）。位置 0 と範囲の外は undefined。今の `resultAt` が `StepResult` を組み立てる前にしている写しと同じ処理なので、そこを共通にする。
* `Board.lastTrace`: 今の状態へ着いたステップの記録。`cpu.lastTrace ?? history.traceAt(history.position)`（`lastStep` と同じ考え方）。連続実行の照合は、ここから読む。最新の位置で実行した直後は、CPU の記録をそのまま見るので写さない。
* 返す `StepTrace` は、次に `traceAt` を呼ぶか、次のステップまでのあいだだけ使える（使い回すため）。照合はその場で済ませる。

### S2a-4. 履歴の検索（`src/core/history/`）

**(a) 形**

```ts
/** 探す条件（1 つだけ。組み合わせない）。 */
export type HistoryQuery =
  | { readonly kind: 'pc'; readonly address: number }
  | { readonly kind: 'memory'; readonly access: 'read' | 'write'; readonly start: number; readonly end: number }
  | { readonly kind: 'io'; readonly direction: 'in' | 'out'; readonly port: number }
  | { readonly kind: 'interrupt'; readonly interrupt: 'INT' | 'NMI' | 'both' }
  | { readonly kind: 'register'; readonly target: RegisterTarget };

/** 変化を探すレジスタとフラグ。 */
export type RegisterTarget =
  | 'A' | 'B' | 'C' | 'D' | 'E' | 'H' | 'L' | 'BC' | 'DE' | 'HL' | 'IX' | 'IY' | 'SP'
  | 'flag-S' | 'flag-Z' | 'flag-H' | 'flag-PV' | 'flag-N' | 'flag-C';

class History {
  // …今までのものに加えて
  /**
   * 今の位置から `direction` の向きに、`query` に当たるステップを探し、そのステップを実行した直後の
   * 位置を返す（位置は動かさない）。今の位置そのものは見ない。無ければ undefined。
   * @throws `query` の番地・ポートが範囲外、`start > end` など（RangeError）。
   */
  find(query: HistoryQuery, direction: 'backward' | 'forward'): number | undefined;
}
```

**(b) 当たりの決まり**（位置 `q` のステップ = `q` 番目の記録）

| 条件 | 当たるステップ |
| :--- | :--- |
| `pc` | 命令を実行したステップ（停止中の 1 サイクルと、割り込みの受け付けは除く）で、実行前の `PC` が `address`。`LDIR` などは、くり返しの 1 回ごとに当たる（どの回も、その番地の命令を実行している） |
| `memory` | 取り出しを除く読み出し（`read`）、または書き込み（`write`。書けなかったものも含む）のアクセスで、番地が `start`〜`end` |
| `io` | I/O の入力（`in`）か出力（`out`）のアクセスで、ポートが `port` |
| `interrupt` | 割り込みの受け付けのステップ（INT・NMI・両方） |
| `register` | ステップの前と後で、値が変わった。後の値は、次の記録の「実行前の状態」（最後の記録なら、最新の位置の状態）。16 ビットの組（`BC` など）は 2 つのどちらかが変われば当たる。フラグは `F` のそのビット |

* レジスタの一覧に `PC` と `R` は入れない（ほぼ毎ステップ変わる。`PC` は `pc` の条件で探す）。`F` そのもの・裏レジスタ・`I`・`IFF`・`IM` も入れない（要件の例はメインのレジスタとフラグ。足すのは易しい）。
* 要件の「特定値との一致条件は設けない」のとおり、値では探さない。

**(c) 探す範囲と向き**

* `backward`（前を探す）: 位置 `p - 1` から `1` へ。`forward`（次を探す）: 位置 `p + 1` から最新（`length`）へ。今の位置 `p` は見ないので、続けて押すと、当たる位置を順にたどれる（要件）。
* 記録を切っている・履歴が空なら、何もせず undefined（UI は押せなくする）。
* 位置 0 にはステップが無いので、当たらない。
* 当たった位置へ移すのは UI（`Workbench`）。移った後は、スライダー・各パネル・強調が、今の「位置を動かした」ときと同じに出る（P3-8）。

**(d) 手間**

* 多くて 10,000 件 × アクセス 6 回ほどを見るだけで、型付き配列を順に読む。1 ミリ秒より十分短い見込み（実装の後に測る）。オブジェクトは作らない。→ 10,000 件をすべて見て、多くて約 0.2 ミリ秒だった（S2a-11 のステップ 6）。

### S2a-5. UI の model（`src/ui/model/`）

**(a) Watchpoint の一覧（`watchpoints.ts`、新規）**

```ts
export const MAX_WATCHPOINTS = 16;

export interface Watchpoint {
  /** 一覧の中で変わらない番号（足すたびに増える。消しても使い直さない）。 */
  readonly id: number;
  readonly target: WatchTarget;
  readonly enabled: boolean;
}
```

* 入力の読み取り: 番地は今のメモリのダンプと同じ書き方（`4000`・`0x4000`・`$4000`・`4000h`。`parseAddressInput`）。範囲は「始め」と「終わり」の 2 つの欄で、終わりが空なら 1 番地。ポートは 2 桁までの 16 進。読めない・`始め > 終わり`・ポートが `0xFF` を越える、は足さずに理由を出す。
* 同じ条件がすでにあれば足さない（理由を出す）。16 件（有効と無効の合計）あれば足さない。
* 照合に渡すのは、有効なものだけを並べた `WatchSet` と、その並びの `id` の表（当たった `index` から `id` を引く）。一覧を変えるたびに作り直す（実行中のフレームが持っている `WatchSet` は書き換えない。今のブレークポイントの集合と同じ扱い）。

**(b) `Workbench` に足す操作**

| 操作 | 動き |
| :--- | :--- |
| `addWatchpoint(target)` | 足す。`'added'` / `'full'`（16 件）/ `'duplicate'` を返す。実行中も足せる（次のフレームから効く） |
| `removeWatchpoint(id)` / `setWatchpointEnabled(id, enabled)` | 消す・有効と無効を切り替える。実行中もできる |
| `loadPreset(source)` | サンプル（BASIC を含む）を開く。`loadSource` と同じに載せ、載せられたら Watchpoint をすべて消す（要件の「プリセット切替時にすべて解除」）。`sample-choice.ts` と、URL の `?sample=` で開くところ（`url-share.ts`）は、これを使う |
| `loadSource` / `assemble` / `reset` | Watchpoint は変えない（要件の「Reset および再アセンブルでは保持」）。アドレスのブレークポイントは、今までどおりアセンブルで外れる |
| `searchHistory(query, direction)` | 止まっているときだけ。`History.find` で探し、当たれば `seek` して、位置を動かしたときの始末（`afterMove`）をする。`'moved'` / `'notFound'` / `'unavailable'`（実行中・記録を切っている・履歴が空）を返す。条件と向きは、探せないときも検査する（不正なら RangeError） |

* `#code=` のソースを開く（エディタに入れるだけ）は、プリセットではないので、Watchpoint を変えない。
* スナップショットに `watchpoints`（一覧）を足す。止まった理由（`StopNotice`）に、`cause: 'watchpoint'` と、当たったもの（条件・`WatchHit`・命令の番地とバイト列）を足す。命令の番地とバイト列は、`RunSummary.last` から取る。
* フレームの報告（`FrameReport`）に `watch` を足し、`runBatch` の結果をそのまま渡す。

**(c) 止まった理由の文**（`messages.ts`、辞書は `runState`）

* メモリ: 「ウォッチポイントで停止: 0x8000 に 0x2A を書き込み（0x0123 の LD (HL),A）」。読み出しは「0x8000 から 0x2A を読み出し」。ROM なので書けなかったときは「0x0100 に 0x2A を書き込み（ROM なので書けなかった）」のように添える。
* I/O: 「ウォッチポイントで停止: ポート 0x10 へ 0x5A を出力（0x0005 の OUT (0x10),A）」。
* 割り込み: 「ウォッチポイントで停止: INT を受け付け（戻り先 0x0123）」。
* 命令の文は、逆アセンブラ（`disassemble`。assembler の公開 API）で、記録したバイト列から作る（メモリは書き換わっていることがあるので、メモリからは読まない）。
* 英語の辞書にも同じものを足す。文の幅は、今の「状態」の欄に入る長さにする（長いときは折り返す）。

**(d) 検索の条件の組み立て（`history-search.ts`、新規）**

* 画面の入力（条件の種類と、番地・範囲・ポート・読み書き・入出力・割り込みの種類・レジスタ）から `HistoryQuery` を作る。読めないときは、理由を返す。
* `pc` の条件は、番地のほかに、ソースの行でも指定できる。行から番地へは、ブレークポイントと同じ決まり（その行の最初の番地。`breakpointAddressOfLine`）。命令の無い行、ソースを書き換えてアセンブルしていない（`dirty`）あいだは、行では指定できない（理由を出す）。
* 押せるかどうか（実行中・記録を切っている・履歴が空）と、その理由の文も、ここで決める（今の `history-view.ts` と同じ形）。
* 実装（ステップ 5）: 欄の条件の種類は、`HistoryQuery` の 5 つに、PC をソースの行で指定する `'line'` を足した 6 つ（`SearchKind`。行は探すときに `'pc'` になる）。`parseSearchDraft(draft, { sourceMap, dirty })` が条件か理由（`'address'` / `'line'` / `'lineDirty'` / `'lineNoCode'`、範囲とポートは Watchpoint と同じ `'start'` / `'end'` / `'order'` / `'port'`）を返す。行の番号は 1 以上の 10 進（7 桁まで）。番号を先に見て、次に `dirty`（何も載っていないときも同じ理由）、最後に命令の有無。範囲の読み取りは `watchpoints.ts` の `parseAddressRange` を共に使う。
* 押せない理由は、ボタンごと（`buildSearchControls` が `{ backward, forward }` の文か undefined を返す）。実行中・記録を切っている・空の 3 つ（この順に選ぶ）に加えて、前へは位置 2 以上でないと「これより前に、探せる記録がありません」（位置 1 の前は位置 0 で、ステップが無い）、次へは最新にいると「最新の位置なので、これより後に探せる記録がありません」。

### S2a-6. 画面（`src/ui/panels/`）

**(a) 履歴の検索の欄**（`ControlPanel` の履歴の行）

* 履歴の行に「検索」のボタン（`aria-expanded`）を足し、押すと、その下に 1 行の検索の欄が開く。専用のパネルは足さない（要件）。
* 欄: 条件の種類（PC・メモリ・I/O・割り込み・レジスタとフラグ）→ 種類ごとの入力 → 「◀ 前を探す」「次を探す ▶」。番地の欄で Enter を押すと「前を探す」（逆向きに探すのが主な使い方のため）。
* 当たれば位置が移り、スライダーと位置の文が動く。当たらなければ、欄の右に「見つかりませんでした（位置は変えていません）」を出す（`aria-live="polite"`。`role="status"` は実行の状態の表示だけが使う決まり（`ShareButton` と同じ）。枠はいつも置き、中身だけを変える）。押せないときは、ボタンを押せなくして、理由（「履歴を記録していません」など）を欄の下に出し、`aria-describedby` で添える（2 つのボタンの理由が同じなら、1 つだけ出して両方から指す）。
* 知らせは、次に探すか、履歴の位置・長さ・記録の切り替え・ここまでの命令の数が変わったら消す（当たらなかったときの履歴のスナップショットと命令の数（`totalSteps`）を控え、今のものが両方とも同じあいだだけ出す。履歴がいっぱいのまま走ると、履歴のスナップショットは同じオブジェクトのままで中身だけが入れ替わるため。S2a-12）。欄の入力を変えたときも消す。
* 部品は `HistorySearchBar.tsx`。開閉のボタン（▸ / ▾ は読み上げない。開いているときだけ `aria-controls`）は `ControlPanel` の履歴の行の右端。閉じているあいだも、入力は残す（描かないだけ）。ボタンの矢印（◀ / ▶）も読み上げない。読めない入力は、理由を `role="alert"` で出し、誤りのある欄（範囲の前後が逆なら始めと終わりの両方）に `aria-invalid` と `aria-describedby` を付ける。理由は入力を変えるまで出す。ただし、行で探すときの理由（書き換えた後・命令の無い行）は入力だけでは決まらないので、そのときのプログラムか書き換えの有無が変わったら捨てる（後で同じ値に戻っても、もう出さない。欄を閉じているあいだも。S2a-12 (d)・(i)）。

**(b) Watchpoint の一覧**（`ControlPanel` の、状態の表示の上）

* 開閉のボタン「ウォッチポイント（2 / 16）」（`aria-expanded`）。閉じていても数は見える。
* 開くと、1 件 1 行の一覧（有効と無効のチェックボックス、条件の文、「消す」のボタン）と、足すための 1 行（種類 → 読み書き・入出力・割り込みの種類 → 番地（始め・終わり）かポート → 「追加」）。足せないときは、理由をその行に出す（`role="alert"`）。理由は種類として持ち、文は描くときに今の言語で作る。読めない入力なら、誤りのある欄（始め・終わり・前後が逆なら両方・ポート）にだけ `aria-invalid` と `aria-describedby` を付ける。同じもの・上限は欄の誤りではないので付けず、一覧が変わったら消す（読めない入力の理由は、入力を変えるまで出す。S2a-12）。
* 当たって止まったときは、一覧の中のその行に印を付ける（今の位置を動かすまで）。

**(c) メモリのダンプからの登録**

* メモリのパネルの番地の欄の横に「書き込みを監視」のボタンを足す。押すと、欄の番地（空なら、今の表示の先頭の番地）に、メモリの書き込みの Watchpoint（1 番地）を足し、結果（足した・16 件ある・同じものがある・同じものがあるが無効）を短く出す。同じものが無効なら、「もう監視しています」とは言わず、無効になっていると伝える（その書き込みでは止まらないため。有効にするのは一覧で。自動では有効にしない）。知らせは、番地の欄を変えたときと、一覧が変わったとき（消す・切り替える・ほかから足す・プリセットで空になる）に消す（S2a-12）。読み出しや範囲は、(b) の一覧から足す（S2a-10 の 2）。

**(d) 言葉**

* 日本語の画面では「ウォッチポイント」、英語では「Watchpoint」。英語のままにする語（Stage 1 の 1）には足さない（「ブレークポイント」を訳しているのと同じ扱い）。
* 新しい文・`aria-*` は、すべて日英の辞書に足す（キーの抜けは型検査で見つかる）。

### S2a-7. 性能

* Watchpoint が無いとき: 1 ステップごとの手間は、照合の前の 1 度の確かめだけ。
* あるとき: 1 ステップごとに、`Board.lastTrace` を読み、アクセスを数回、表で引く。Node.js で 1 命令あたり 10〜20 ナノ秒ほど増える見込み（今は記録オンで約 58 ナノ秒）。CPU が遅い状態（1 命令あたり約 8 倍）でも、4 MHz に要る 1 秒あたり約 33〜54 万命令に余裕がある見込み（P3-7 の遅い状態の最高速は、記録オンで約 165 万命令）。
* 測った結果は S2a-11 のステップ 6。Node.js で 1 命令あたり約 3 ns（記録オン）の増え、ブラウザでは、速い状態でも遅い状態でも 4 MHz の設定どおりに出た。
* 確かめ方（ステップ 6）:
  * Node.js: 同じループで、Watchpoint なし・16 件（当たらない）・16 件（範囲が 64KB）を比べる。
  * ブラウザ（本番ビルド、Chrome）: Watchpoint を 16 件置き、LED カウンタと BASIC を 4 MHz で走らせて、実測の値（4.00 M T-states/s）と画面の更新（60 fps）を見る。CPU が遅い状態でも測る（P3-7 と同じく、ページのプロセスを省電力のコアへ寄せる。macOS の `taskpolicy -b`。測った後に戻す。S2a-10 の 3）。

### S2a-8. テスト方針

| 対象 | 観点 |
| :--- | :--- |
| `WatchSet` | 種類ごと（読み出し・書き込み・読み書き、入力・出力・両方、INT・NMI・両方）、範囲の端（始め・終わり・外）、取り出し（オペコード・即値）は当たらない、ROM なので書けなかった書き込みは当たる、ポートは下位 8 ビット、1 つの命令の中の最初の当たり、重なる条件では並びの早いもの、条件の検査（範囲外・`start > end`・数） |
| 連続実行 | 当たった命令の後で止まる（`PC` は次の命令、命令数と `last`）、割り込みは受け付けの直後（`HALT` で待っていて INT が来る場合も）、くり返す命令の各回、記録を切っていても効く、過去の位置からなぞって当たる位置が実際に実行したときと同じ、ブレークポイント・上限との順序、Watchpoint が空のときは今までと同じ結果 |
| 履歴の検索 | 条件ごと・向きごと、今の位置を飛ばすこと、位置 0 と最新、当たらない、記録を切っている・空、容量を越えて古いものを捨てた後の位置、最後の記録のレジスタの変化（最新の位置にいるときと、過去にいるとき）、でたらめなプログラムで `resultAt` から 1 件ずつ調べた答えと一致すること |
| model | 16 件の上限、同じものを断る、入力の読み取りと理由、有効と無効、プリセットでは消え、Assemble・Reset では残る、止まった理由の文（日英）、検索の結果と押せない理由 |
| 画面 | 検索の欄の開閉と `aria-expanded`、押せないときと理由、Enter、当たらないときの知らせ、当たってスライダーが動く、一覧の追加・消す・切り替え、上限の知らせ、メモリのパネルからの登録、止まった理由の表示 |

### S2a-9. 実装計画

| ステップ | 内容 | 主なファイル |
| :--- | :--- | :--- |
| 0 | 要件（Gemini の Stage 2a の節）と、この設計を入れる | `docs/` |
| 1 | core: `History.traceAt`・`Board.lastTrace`、`WatchSet`、`runBatch` の `'watchpoint'` | `src/core/board/`、`src/core/history/`、`src/core/index.ts`、`tests/core/` |
| 2 | core: 履歴の検索（`History.find`） | `src/core/history/`、`tests/core/history/` |
| 3 | model: Watchpoint の一覧、`loadPreset`、止まった理由の文、フレームの報告、辞書 | `src/ui/model/`、`src/ui/i18n/`、`src/ui/url-share.ts`、`tests/ui/` |
| 4 | 画面: Watchpoint の一覧と、メモリのダンプからの登録 | `ControlPanel.tsx`、`MemoryPanel.tsx`、画面のテスト |
| 5 | model と画面: 履歴の検索の欄 | `src/ui/model/history-search.ts`、`ControlPanel.tsx`、テスト |
| 6 | 仕上げ: 速さの測定（Node.js・ブラウザ）、ブラウザでの確かめ（日英）、README（日英）の特徴、設計書とコードの突き合わせ | — |

### S2a-10. 確認事項

1. **`requirements.md` の Stage 1 の 8 件**: Gemini の答えでは「全件 `requirements.md` 側へ反映」とあったが、届いたファイルの変更は Stage 2a の節の追加だけで、Stage 1 の節の文は変わっていなかった。
   * **答え**（2026-12-16）: 利用者の指示で、Claude Code が Stage 1 の節に 8 件を書き入れた（`requirements.md` は本来 Gemini が書くもの。中身は、Gemini が「実装に合わせる」と答えたとおり）。1 の翻訳の線引き（`7-SEG` を除き、7 セグメントの見出しは訳す）・プリセットのコメント（`Malý`）、2 の共有（改変していないプリセットは `?sample=`）・`code` のソースの扱い（自動でアセンブルしない、開いた後の `#` の変化と確認）・フォールバック（`code` → `sample` → 既定、開いた後に読めなければ何も読み込まない）、3 の ZEXDOC（GPL v2 以降）・タブのアイコン、4 のベースパス（`||`）。
2. **メモリのダンプからの登録の形**: 案 A（勧める）は、番地の欄の横の「書き込みを監視」のボタンで、その番地の書き込みの Watchpoint をすぐ足す（いちばん多い「誰がここに書いたか」に 1 回で届く）。案 B は、一覧を開いて番地を入れた状態にし、種類を選んでから足す（読み出し・範囲も選べるが、操作が 1 回増える）。
   * **答え**（2026-12-16）: 案 A（利用者が、この前提の設計に「Go」と答えた）。
3. **CPU が遅い状態での測定**: ステップ 6 で、Phase 3 と同じく、Chrome のページのプロセスだけを `taskpolicy -b` で省電力のコアへ寄せて測り、測った後に戻す。そのときに、改めて了解をもらう。
   * **答え**: ステップ 6 で聞く。

設計の中で決めたこと（変えたければ言ってください）:

* 検索のメモリと I/O の条件は、要件の文のとおり、読み出しか書き込み、入力か出力の 2 択にする（Watchpoint の「両方」は入れない）。
* 検索の `pc` の条件では、`LDIR` などのくり返しの 1 回ごとに当たる。
* `Step` では Watchpoint を見ない（ブレークポイントと同じ）。
* Watchpoint で止まった後の Run は、次の命令にブレークポイントがあっても、そこでは止まらない（今の Run の決まりのまま）。
* 検索できるレジスタは、メインの 8 ビット（`A B C D E H L`）・組（`BC DE HL`）・`IX IY SP` と、フラグ 6 つ。
* 日本語の画面では「ウォッチポイント」と訳す。

### S2a-11. 実装の記録

**ステップ 0: 要件と設計**（2026-12-16）

* `requirements.md`: 2 つのコミットに分けた。1 つ目は、Stage 1 の節の 8 件（S2a-10 の 1）。2 つ目は、Gemini が書き足した Stage 2a の節（そのまま）。
* `architecture.md`: この Stage 2a の節（S2a-1〜S2a-10）と、状態の表。

**ステップ 1: core の照合と連続実行**（2026-12-16）

* `src/core/board/watch.ts`（新規）: `WatchSet`・`WatchTarget`・`WatchHit`・`StepAccesses`（S2a-3 (a)(b)）。
* `src/core/board/run.ts`: `RunLimits.watchpoints`、`StopReason` の `'watchpoint'`、`RunSummary.watch`。照合は、実行して未実装でないことを確かめた直後、`HALT` の確認の前（S2a-3 (c)）。
* `src/core/history/history.ts`: `traceAt`。`resultAt` は、記録の写しを `traceAt` に任せる形にした。`src/core/board/board.ts`: `lastTrace`（S2a-3 (d)）。`src/core/index.ts`: 新しい型と `WatchSet` を公開した。
* 設計から変えたこと・足したこと:
  1. `RunSummary.watch` を足したので、`RunSummary` を作る UI の `run-scheduler.ts`（何回かに分けた実行の合計、何も実行しないフレーム）と、そのテストの偽物にも `watch` を足した。止まった理由の型（`Workbench` の `StopCause`）にも `'watchpoint'` が要ったので、ステップ 1 では最小の文だけを足した（辞書の `runState.watchpoint`。「ウォッチポイントで停止（PC = 0x0124）」／「Stopped at a watchpoint (PC = 0x0124)」）。当たったものを書く文（S2a-5 (c)）と `FrameReport.watch` は、ステップ 3 で作る。`Workbench` はまだ Watchpoint を渡さないので、この文は画面に出ない。
  2. `WatchSet` は、条件の並びの写しを持たない（表を作るときに埋めれば足りる）。S2a-3 (b) の文を直した。
* テスト: 70 件を足した（5,820 件 → 5,890 件。ほかに 1 件を飛ばす）。
  * `tests/core/board/watch.test.ts`（41 件）: 種類ごと、範囲の端、取り出し、書けなかった書き込み、I/O の向き、割り込みの種類、受け付けで積む書き込み、割り込みを先に見ること、1 命令の中の最初のアクセス、重なる条件、条件の検査、255 件、作った後に条件を書き換えた場合。
  * `tests/core/board/run-watch.test.ts`（21 件）: 当たった命令の後で止まる（命令数・T ステート・`last`・`PC`）、続きの Run、読み出し・出力・`IN A,(C)` のポート・ROM への書き込み、記録を切った場合、上限とブレークポイントとの順序、当たらない・空の Watchpoint は結果を変えないこと、`LDIR` の各回、`HALT` で待っていて INT・NMI が来た場合、受け付けで積む書き込み、割り込み処理の中の I/O、過去の位置からなぞって当たる位置が実行したときと同じこと（途中の位置から、なぞって最新の位置に着いてから実行を続ける場合も）。
  * `tests/core/history/trace-at.test.ts`（7 件）: 記録が実行したときの CPU の記録と同じこと（命令・停止中の 1 サイクル・INT・NMI）、範囲の外、容量を越えた後、`resultAt` と交互に呼んだ場合、`Board.lastTrace` の 3 つの場合。
  * `tests/ui/model/messages.test.ts`: 止まった理由の文（日英）。
* 変異（コードを 1 か所ずつわざと壊す）: 28 通りのうち 27 通りで、テストが気づいた。残る 1 通りは「`HALT` で止まったステップでは照合しない」で、結果が変わらない（`HALT` と停止中のサイクルのアクセスは、取り出しだけ）。I/O のポートの下位 8 ビットの切り出しを外す変異は、記録がもともと下位 8 ビットなので試していない。

**ステップ 2: 履歴の検索**（2026-12-16）

* `src/core/history/search.ts`（新規）: `HistoryQuery`・`RegisterTarget`、条件の検査（`checkHistoryQuery`。1 度だけ読み、写しを返す）、レジスタから詰めた状態の場所とビットへの表。`src/core/history/history.ts`: `find`。条件ごとの照合の関数を検索 1 回に 1 つ作り、記録の型付き配列を直接読む（オブジェクトを作らない）。`src/core/index.ts`: `HistoryQuery`・`RegisterTarget` を公開した。
* 条件は、記録を切っていても検査する（不正なら RangeError）。向きが `'backward'` / `'forward'` でなければ RangeError。
* 設計から変えたこと: 最新の位置にいるあいだは、最後の記録を見ない（後ろ向きは今の位置を飛ばし、前向きは見るものが無い）。最後の記録の「後」を読むのは過去の位置にいるときだけで、そのときは最新の位置を離れるときに控えた状態がある。そのため、`resultAt` のように最新の位置で CPU から控え直す処理は要らない（書いていない）。S2a-8 の「最後の記録のレジスタの変化（最新の位置にいるときと、過去にいるとき）」は、過去の位置から前向きに探す場合と、最新の位置から後ろ向きに探すと最後の記録を飛ばす場合で確かめた。
* テスト: `tests/core/history/find.test.ts`（58 件。5,890 件 → 5,948 件）。条件ごと（PC は命令の途中の番地・停止中のサイクル・割り込みの受け付けに当たらない、`LDIR` の各回、書けなかった書き込み、取り出しを除くこと、範囲の端、I/O の向き、INT・NMI・両方、受け付けで積む書き込み、レジスタ 19 種）・向きごと、今の位置を飛ばすこと、位置 0 と最新、記録を切っている・空、容量を越えた後、最後の記録、記録のあいだの NMI の控え、位置とボードを動かさないこと、条件の検査 16 通りと向き。でたらめなプログラム（400 件の記録、INT・NMI を含む）で、25 の位置 × 70 ほどの条件 × 両向きを、`resultAt` の結果から 1 件ずつ調べた答えと比べる。
* 変異: 26 通りすべてで、テストが気づいた。
* 速さ（S2a-4 (d)）はステップ 6 で測る。

**ステップ 3: model**（2026-12-16）

* `src/ui/model/watchpoints.ts`（新規）: `MAX_WATCHPOINTS`（16）・`Watchpoint`・`AddWatchpointResult`。入力の読み取りは `parseWatchDraft`（画面の欄のそのままの文字列と選択 `WatchDraft` から、条件か、読めない理由 `'start'` / `'end'` / `'order'` / `'port'`）と `parsePortInput`（2 桁までの 16 進。番地と同じ前置き・後置き）。`sameWatchTarget`、`compileWatchpoints`（有効なものだけの `WatchSet` と、並びの場所から `id` と条件を引く表。有効なものが無ければ undefined）、`describeWatchTarget`（一覧の 1 行の文）。
* `Workbench`: `addWatchpoint` / `removeWatchpoint` / `setWatchpointEnabled`、`loadPreset`、スナップショットの `watchpoints`。`addWatchpoint` は、条件の写しを作ってから検査する（不正なら RangeError）。同じ条件は、無効のものと同じでも `'duplicate'`。いっぱいでも同じ条件なら `'duplicate'` を返す（先に見る）。`loadSource` と `loadPreset` は、中で同じ処理（`load`）を通り、`loadPreset` だけが、載せられたときに一覧を空にする（番号は続きから）。
* 止まった理由: `StopNotice` に `watch`（`WatchStop`: 当たった Watchpoint の `id`・条件・`WatchHit`・当たったステップの実行前の `PC` とバイト列・割り込みの受け付けならその種類）を足した。`id` と条件は、そのフレームが `runBatch` に渡した表から引く（フレームの合間に一覧が変わっても、当たったものを取り違えない）。止まった後の位置を動かす・Step・Run で、今までの止まった理由と同じに消える（一覧の行の印は、ステップ 4 でこれを見る）。
* 文（`messages.ts` の `describeWatchStop`、辞書は `runState`）: 何をしたか（番地・ポートと値）と、それをしたもの（「0x0005 の LD (HL),A」か「INT の受け付け」）。書けなかった書き込みは理由を添える。割り込みの条件は「INT を受け付け（戻り先 0x000B）」。命令の文は、記録したバイト列を逆アセンブルして作る。
* `FrameReport.watch`: `stopReason` が `'watchpoint'` のときだけ、`RunSummary.watch` を渡す。
* `sample-choice.ts` の `loadSample`（一覧から選ぶときと、URL の `?sample=` で開くとき）は `loadPreset` を使う。`url-share.ts` の `openStartup` が受け取る `Workbench` の操作も、それに合わせた。
* 設計から変えたこと・足したこと:
  1. 辞書に「INT」「NMI」は置かない（日英で同じ文になり、訳し忘れを見つけるテストに当たる。名前はそのまま出す）。両方を指す「INT・NMI」／「INT/NMI」だけを辞書に置いた。
  2. 一覧の見出し・ボタン・足した結果の知らせなど、画面の文は、画面と同じステップ 4 で足す。`searchHistory` はステップ 5（計画のとおり）。
* テスト: 65 件を足した（5,948 件 → 6,013 件）。`tests/ui/model/watchpoints.test.ts`（入力の読み取り・同じ条件・照合に渡す形・条件の文の日英）、`tests/ui/model/workbench-watchpoints.test.ts`（足す・断る・消す・切り替え、写しを持つこと、本物のボードで止まる場所と文の日英（書き込み・読み出し・出力・ROM・INT・受け付けで積む書き込み）、無効なもの、`id` の引き方、実行中に足す・消す、Step では止まらない、知らせが消えること、過去の位置からの Run、Assemble・Reset・`loadSource` では残り、プリセット・`loadSample` では消え、失敗・追い越しでは消えない）、`messages.test.ts`（読み出し・入力・割り当ての無い番地・NMI・受け付けで積む書き込み・相対ジャンプの文）、`run-scheduler.test.ts`（報告の `watch`）。
* 変異: 27 通りすべてで、テストが気づいた。

**ステップ 4: 画面（Watchpoint の一覧と、メモリのダンプからの登録）**（2026-12-16）

* `src/ui/panels/WatchpointList.tsx`（新規）: `ControlPanel` の状態の表示の上。開閉のボタン「ウォッチポイント（n / 16）」（`aria-expanded`。開いているときだけ `aria-controls`。▸ / ▾ は読み上げない）。一覧は `ul`（`aria-label`）の 1 件 1 行で、有効と無効のチェックボックス（`aria-label` に条件の文）、条件の文、当たった印、「消す」のボタン（`aria-label` に条件の文）。当たって止まった行は、スナップショットの `stop.watch.id` と同じ `id` の行（`data-hit`。止まった理由が消えると印も消える）。足すための欄は、種類（メモリ・I/O ポート・割り込み）→ 種類ごとの選択と欄 → 「追加」。読めない入力の理由と、足せなかった理由（16 件ある・同じものがある）は `role="alert"`。読めない欄には `aria-invalid` と `aria-describedby`。足せたら番地とポートの欄を空に戻す。欄を変えると理由は消える。
* `src/ui/panels/MemoryPanel.tsx`: 番地の欄の「Go」の隣に「書き込みを監視」のボタン。番地は欄の番地、空なら今の表示の先頭の番地（`memory-view.ts` の `topAddressOfScroll`。スクロール位置から、いちばん上に見えている行の先頭の番地）。読めない番地なら足さず、Go と同じ番地の誤りを出す。結果（足した・同じものがある・16 件ある）は、欄の下に短く出す（番地の欄を変えると消える。ステップ 4 では `role="status"` で、知らせるときに置いていた。ステップ 6 で、いつも置く `aria-live="polite"` の枠に直した）。
* 辞書（日英）: `watchpointList`（一覧の見出し・ボタン・欄・足せなかった理由）と、`memoryPanel` の「書き込みを監視」のボタン・説明・結果の文。
* 設計から変えたこと・足したこと:
  1. メモリのパネルからの登録の結果は、一覧の欄（`role="alert"`）と違い、足せた場合もあるので `role="status"` にした（→ ステップ 6 で `aria-live="polite"` に直した）。
  2. 設計のツリー（UI の節）に、ステップ 3 の `watchpoints.ts` と、この `WatchpointList.tsx` を足した。
* テスト: 15 件を足した（6,013 件 → 6,028 件）。`tests/ui/panels/watchpoints.test.tsx`（新規。13 件）: 開閉と `aria-expanded` / `aria-controls`、メモリ・I/O・割り込みを足す（足すと欄が空に戻る）、読めない入力の理由（欄を直すと消える）、同じもの・16 件、切り替えと消す、当たって止まった行の印と状態の欄の文（位置を動かすと消える）、英語の画面。メモリのパネルの「書き込みを監視」: 足して知らせる・同じものを断る、欄が空なら表示の先頭の番地、読めない番地（`Workbench` を呼ばない）、16 件、足した Watchpoint で Run が止まる。`tests/ui/model/memory-view.test.ts`: `topAddressOfScroll`（2 件）。
* 変異: 16 通りすべてで、テストが気づいた（はじめは「読めない番地でも足そうとする」に気づかなかった。足そうとすると `addWatchpoint` が RangeError を投げ、一覧も知らせも変わらないため。`addWatchpoint` が呼ばれないことを確かめる形にした）。

**ステップ 5: 履歴の検索の欄**（2026-12-16）

* `src/ui/model/history-search.ts`（新規）: `SearchDirection`・`HistorySearchResult`・`SearchKind`（6 つ）・`SearchDraft`・`SearchDraftError`、`parseSearchDraft`、`describeSearchDraftError`、`buildSearchControls`、選択肢の並び（`SEARCH_KINDS`・`SEARCH_REGISTERS`・`SEARCH_FLAGS`）と名前（`registerTargetLabel`。`flag-PV` は `P/V`）（S2a-5 (d)）。`src/ui/model/watchpoints.ts`: 範囲の読み取りを `parseAddressRange` に分け、検索の欄と共に使う。
* `Workbench.searchHistory`（S2a-5 (b)）。
* `src/ui/panels/HistorySearchBar.tsx`（新規）と、`ControlPanel.tsx` の開閉のボタン（S2a-6 (a)）。レジスタの選択肢は「レジスタ」と「フラグ」のまとまり（`optgroup`）。
* 辞書（日英）: `historySearch`（開閉のボタン・欄の名前・条件の種類・ボタン・当たらない知らせ・押せない理由 5 つ・読めない理由 4 つ）。欄の見出しのうち、読み書き・向き・割り込み・始め・終わり・ポートは `watchpointList` の文を使う。
* 設計から変えたこと・足したこと:
  1. 押せない理由に「これより前に、探せる記録がありません」「最新の位置なので、これより後に探せる記録がありません」を足し、理由をボタンごとにした（前へは位置 2 以上、次へは最新でないとき。押しても必ず当たらない場面で押せなくする。設計の「押せるかどうか」は実行中・記録・空の 3 つだった）。
  2. 当たらない知らせは、欄の入力を変えたときも消す（前の条件の結果なので）。メモリのパネルの「書き込みを監視」の知らせと同じ。
  3. `searchHistory` は、探せないとき（実行中も）も条件と向きを検査する（`History.find` と同じ。`addWatchpoint` が先に検査するのとも同じ）。
* テスト: 42 件を足した（6,028 件 → 6,070 件）。`tests/ui/model/history-search.test.ts`（20 件）: 種類ごとの読み取り（番地の書き方、行の番号・命令の無い行・`dirty`・何も載っていない・理由の順、範囲とポートの理由）、選択肢と名前、理由の文（日英）、押せるかどうか（3 つの理由の順、位置 0・1・2・最新、記録が 1 件）。`tests/ui/model/workbench-history-search.test.ts`（8 件）: 前・次へ順にたどる、移った後がスライダーで移ったときと同じ、メモリ・I/O・レジスタの条件、知らせの回数、ブレークポイントの知らせが消える、探せない 3 つ、不正な条件・向き。`tests/ui/panels/history-search.test.tsx`（14 件。新規）: 開閉と `aria-expanded` / `aria-controls`・閉じても入力が残る、前を探す・Enter・次を探す、当たらない知らせと消えるとき、行・メモリ・I/O・レジスタ、レジスタの選択肢、読めない入力（番地・命令の無い行・書き換えた後の行・範囲の前後）、押せないとき（空・最新・位置 1・実行中・記録を切る）、英語の画面（どの種類の欄にも日本語が残らない）。
* 変異: 25 通りすべてで、テストが気づいた。

**ステップ 6: 仕上げ**（2026-12-16）

速さ（Node.js 24。サブルーチンを呼ばない短いループ: `INC A`・`LD (0x4100),A`・`LD A,(HL)`・`OUT (0x10),A`・`IN A,(0x11)`・`DJNZ` を 256 回、`JP` で戻る。`runBatch` を UI と同じく 2,000 命令ずつ、空のブレークポイントの集合つき。1,000 万命令を 7 回の中央値）:

| 記録 | Watchpoint なし | 16 件（当たらない） | 16 件（触れる 2 番地を除いて 64KB を覆う） |
| :--- | :--- | :--- | :--- |
| オン（10,000 件の履歴） | 51.7 ns | 54.5 ns | 54.4 ns |
| オフ | 21.0 ns | 26.8 ns | 26.8 ns |

* **core は、本番と同じく 1 つにまとめたもの（`vite build` の SSR の出力）で測った。** はじめ、P3-7 と同じく Vite の開発用の読み込み（`ssrLoadModule`）で測ると、16 件で 1 命令あたり約 63 ns も増えた。切り分けると、増えたのは `WatchSet.match` の中だけで、その読み込みでは、ほかのモジュールから import した定数（`ACCESS_READ` など）を読むたびに getter を通るためだった（`match` は `switch` で定数を何度も読む）。まとめたものでは、照合の増えは約 3 ns（記録オフでは約 6 ns）。設計の見込み（10〜20 ns）より小さい。範囲の広さでは変わらない（表を引くだけ）。
* `WatchSet` を作る時間（一覧を変えるたびに作り直す）: 16 件で約 4 µs（64KB を覆う場合も約 4 µs）。
* `History.find`（10,000 件の履歴で、最新から後ろへ、当たらない＝全部を見る。200 回の中央値・最大）: PC 24 µs・27 µs、メモリの読み出しと書き込み・I/O 約 59 µs・75 µs、割り込み 40 µs・57 µs、レジスタとフラグ約 115 µs・186 µs。どれも 1 ミリ秒より十分短い（S2a-4 (d)）。

速さ（ブラウザ。Chrome、`vite build` したものを `vite preview` で配った。測り方は P3-7 と同じ: 0.5 秒ごとに累計の差から求めた値、`requestAnimationFrame` の数、その呼び出し 1 回の処理時間。Watchpoint は、画面の欄から足した 16 件（ROM への書き込みの範囲 9 件、使っていないポート 0x20〜0x25 の入出力 6 件、NMI）で、どれも当たらない）:

| CPU の状態 | サンプル | 設定 | 実測 | 画面の更新 | フレームの処理時間 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 速い | LED カウンタ | 4 MHz | 3.99 M T-states/s（3.96〜4.09。15 秒） | 60 fps | 平均 0.96 ms、最大 1.8 ms |
| 速い | BASIC（`10 A=A+1` / `20 GOTO 10` を `RUN`） | 4 MHz | 3.99 M T-states/s（3.94〜4.10。478 k inst/s） | 60 fps | 平均 0.44 ms、最大 0.9 ms |
| 遅い | LED カウンタ | 4 MHz | 3.99 M T-states/s（16 件を無効にすると 4.00 M） | 約 60 fps（どちらも） | 平均 2.1 ms（無効にすると 2.0 ms） |
| 遅い | BASIC（同じ） | 4 MHz | 3.98〜4.00 M T-states/s（16 件を無効にしても 4.00〜4.01 M） | 35〜37 fps（無効にすると 34〜35 fps。1 回だけ 49 fps の回があり、その回はフレームの処理時間も平均 2.2 ms と半分だったので、CPU の状態が変わったと見て除いた） | 平均 4.2〜4.4 ms（どちらも） |
| 速い | LED カウンタ | 最高速 | 121〜126 M T-states/s（16 件を無効にすると 135 M） | 60 fps | 8 ms（上限どおり） |
| 遅い | LED カウンタ | 最高速 | 12.3 M T-states/s | 約 51 fps | 平均 7.0 ms |

* **要件の「Watchpoint を設定した状態でも 4 MHz」を満たした**（速い状態でも遅い状態でも、LED カウンタでも BASIC でも、設定どおり）。遅い状態は、P3-7 と同じく、ページの描画のプロセスだけを `taskpolicy -b` で省電力のコアへ寄せて作り、測った後に `-B` で戻した（利用者の了解を得て。S2a-10 の 3）。
* 遅い状態で BASIC のプログラムを走らせると約 35 fps になるのは、Watchpoint とは関係が無い（同じ状態で、16 件を有効と無効に交互に切り替えて比べ、差はばらつきの範囲だった）。P4-12 のステップ 8 からの既知の限界（当時は 3.1〜3.9 M・22〜30 fps）で、今回はそれより良い値だった。
* 最高速は、速い状態で 16 件を置くと 7〜10% 下がる（Node.js の約 5% と同じ向き）。設定の速度には影響しない。遅い状態の最高速の値は、フレームの処理時間を測る仕掛けを入れたまま（P3-7 のとおり、それだけで約 1 割下がる）。
* 測り方の注意: ツールの呼び出しが終わってしばらくすると、Chrome の窓が隠れた扱い（`visibilityState` が `hidden`）になり、画面の更新が止まることがあった。1 回の呼び出しの中（45 秒以内）で測り、`hidden` になった回は捨てた。

ブラウザで確かめたこと（同じビルド。日本語と英語）:

* 一覧: 画面の欄から 16 件を足せて、17 件目は「ウォッチポイントは 16 件までです。消してから足してください。」で断る。BASIC（プリセット）を開くと、一覧は空（0 / 16）になる。
* LED カウンタで「出力 ポート 0x10」を足して Run すると、最初の `OUT` の後で止まり、状態の欄に「ウォッチポイントで停止: ポート 0x10 へ 0x00 を出力（0x0004 の OUT (0x10),A）」、一覧のその行に「当たった」の印が出る。
* 履歴の検索: 最新の位置では「次を探す ▶」が押せず、理由が欄の下に出る。番地 `0004` で Enter を押すと 55 → 29、「◀ 前を探す」で 3 へ移り（今の位置は飛ばす）、もう一度押すと「見つかりませんでした（位置は変えていません）。」が出て位置は 3 のまま。「次を探す ▶」で 29 へ移ると、知らせは消える。移った後は、スライダー・位置の文・「過去を表示中」・ソースの行・逆アセンブル・レジスタの強調が、スライダーで移ったときと同じに出る。移ると止まった理由が消えるので、一覧の印も消える。
* メモリのパネル: 番地 `FFFE` で「書き込みを監視」を押すと「0xFFFE への書き込みを監視します。」、もう一度押すと「0xFFFE への書き込みは、もう監視しています。」。Run すると「ウォッチポイントで停止: 0xFFFE に 0x0A を書き込み（0x0007 の CALL 0x000C）」で止まる（`CALL` が積む戻り先の下位バイト）。
* 英語の画面に切り替えると、状態の欄（"Stopped at a watchpoint: wrote 0x0A to 0xFFFE (CALL 0x000C at 0x0007)"）・一覧・検索の欄・メモリのパネルの知らせ（"Already watching writes to 0xFFFE."）が英語になり、実行コントロールの文と `aria-label`・`title` に日本語は残らない。
* コンソールにエラーは無い。後片付け: 作ったタブを閉じ、`localStorage` の `z80-lens.lang` を消し、`vite preview` を止めた。

ほかに直したこと:

* メモリのパネルの「書き込みを監視」の知らせを、知らせるときに初めて置く形から、いつも置いておき中身だけを変える形にした（後から置いた枠は、読み上げソフトによっては読まれないため）。空のあいだは `sr-only` で、場所を取らない。
* その知らせと、検索の欄の「見つかりませんでした」を、`role="status"` から `aria-live="polite"` に替えた。この画面では、`role="status"` は実行の状態の表示だけが使う決まりだった（`ShareButton` のコメント。ほかの知らせは `aria-live`）。メモリの知らせをいつも置いたところで、画面全体の `role="status"` を 1 つとして状態の欄を探す既存のテスト（`app.test.tsx`・`code-panels.test.tsx` の 10 件）が失敗して、決まりから外れていたことに気づいた。ステップ 4 と 5 では、メモリの知らせは知らせるまで無く、検索の欄は閉じているので、既存のテストには当たっていなかった。
* 画面のテストに、知らせる前から枠があり、同じ要素のまま中身が変わること、`role="status"` を使わないことを足した（件数は変わらない。6,070 件）。変異 4 通り（知らせるときだけ置く、いつも見えない、メモリと検索の欄の知らせを `role="status"` に戻す）のどれにも、テストが気づいた。直した後に組み立て直したものをブラウザで開き、空の枠が場所を取らないこと（`sr-only`）、押すと知らせが見えること、画面の `role="status"` が状態の欄の 1 つだけであることを確かめた。
* README（日英）の「特徴」に、Watchpoint と履歴の検索を足した。「キーボードの操作」に、検索の欄の Enter（前を探す）を足した。
* 設計書とコードの突き合わせ: S2a-2〜S2a-6 を読み直し、ステップ 1〜5 で直したところ（S2a-11 の各ステップ）のほかに、違いは無かった。要件（`requirements.md` の Stage 2a の節）との違いも無い（Gemini に伝えることは無い）。

### S2a-12. Codex レビューへの対応

Stage 2a の実装が終わった時点（コミット `5454228`）で、Codex のレビューを 2 つの単位で受けた（2026-12-16）。

1. core（Watchpoint の照合、連続実行、履歴の検索）
2. UI（Watchpoint の一覧と止まった理由、メモリのパネルからの登録、履歴の検索の欄）

指摘は 10 件（単位 1: Major 1・Minor 3、単位 2: Major 3・Minor 3）。Critical は無い。Codex が出したテストは 23 件（単位 1: 12 件、単位 2: 11 件）で、`5454228` では 11 件が失敗した（単位 1: 2 件、単位 2: 9 件）。テストにしにくい 2 件（単位 1 の m-2・m-3）は、コードを読んで確かめた。確かめた指摘は、すべて再現した。

Codex が「指摘なし」とした主なもの: 1,792 通りのオペコード（プレフィックスなし・`CB`・`ED`・`DD`・`FD`・`DDCB`・`FDCB`）で、実行したときと記録をなぞったときの `RunSummary` が同じ（IM 0/1/2 の受け付けも）。取り出しを読み出しに数えないこと、ROM への書き込み、`lastTrace` の切り替え、`find` のリングの添え字、止まった Watchpoint の `id` の引き方、プリセットでだけ一覧を消すこと、`role="status"` の決まり、1 フレーム 1 回の再描画。

重要度は、こちらの見立てで付け直した（表の「重要度」は Codex → 見立て）。

**(a) core で直したもの**

| 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| M-1: `runBatch` が `limits.watchpoints` を 3 回まで読む。読むたびに値の変わるオブジェクト（getter）を渡すと、TypeError になるか、Watchpoint が効かない（単位 1） | Major → Minor | 1 度だけ読む。`breakpoints` も Phase 2 から同じ読み方だったので、合わせて直した（上限の `maxSteps`・`maxTStates` は、もとから 1 度だけ）。画面の `Workbench` はふつうのオブジェクトを渡すので、画面からは起きない | S2a-3 (c) |
| m-1: 例外の文を作る `String(value)` が、文字列にできないオブジェクト（`{ toString: 0 }` など）で TypeError を投げ、約束の RangeError にならない（単位 1） | Minor → Minor | `describeValue`（`src/core/describe-value.ts`。新規）を足した。オブジェクト・配列・関数は `<object>`・`<array>`・`<function>` と種類だけを書き、`toString` などを呼ばない。型で数と決まっていない値を文に入れていた 19 か所（Stage 2a の `watch.ts` 7・`search.ts` 9・`history.ts` 1 と、前からの `board.ts` の `loadProgram`・`mapped-memory.ts` の `load` のバイト）で使う。型で数と決まっている値（`${port}` など）と、もともと TypeError を投げる所（`cpu/state.ts`・`mapped-memory.ts` の領域の種類）は変えない（`src/core/cpu/` は変えないまま） | 3 節 |
| m-2: テストの補助関数（`find.test.ts` の `trail`、`run-watch.test.ts` の `runToHalt`）が `for (;;)`。「今の位置を飛ばす」や「止まった後の Run が先へ進む」が壊れると、テストが終わらない（単位 1） | Minor → Minor | `trail` は、たどる回数を記録の数までにし、当たった位置が向きどおりに今の位置より先であることを確かめる。`runToHalt` は 16 回で打ち切って失敗にする。`find` が今の位置を見る変異（前・次の 2 通り）で、テストが止まらずに失敗することを確かめた | — |
| m-3: `WatchSet` が、条件を検査する前に表（約 128 KB）を作る。コメントの「表は作らない」と食い違う。255 件の上限も、全件を写して検査した後で見ている（単位 1） | Minor → Minor | 検査がすべて通ってから表を作る。上限は写しながら見て、256 件目で RangeError にし、その先は読まない。作った後の形は同じで、速さも変わらない（下の (c)） | S2a-3 (b) |

**(b) テスト**（core）

* `tests/core/board/stage2a-boundaries.test.ts`（新規。19 件）: Codex のテスト 12 件を、名前と書き方をこのリポジトリに合わせて入れた。`DD CB d 06`・`FD CB d 06`（変位 -128。取り出し 4 バイトを読み出しに数えない）、`EX (SP),HL`（`SP` = 0xFFFF。ROM への書き込みが先）、`INI`・`OUTI`（メモリと I/O の起きた順）、IM 2 のベクタが 0xFFFF と 0x0000 にまたがる場合、`requestNmi` の後の `lastTrace` となぞりから実行への切り替え、容量 1 の履歴、過去の位置での入力で切り捨てた記録、`watchpoints` と検索の条件を 1 度だけ読むこと、文字列にできない値。足したもの: `breakpoints` を 1 度だけ読むこと、256 件目で止めてその先を読まないこと、文字列にできない値の残りの場所（番地・向き・`loadProgram`・`load`）。
* `tests/core/describe-value.test.ts`（新規。10 件）: 数・文字列・`null`・`undefined`・BigInt・Symbol はそのまま、オブジェクト・配列・関数は種類だけで `toString`・`Symbol.toPrimitive` を呼ばないこと。
* `stage2a-boundaries.test.ts` のうち 9 件は `5454228` で失敗し、直した後に通る（残りの 10 件は、もとから正しい動きを押さえるもの）。テスト: 146 ファイル・6,099 件が通る（29 件増えた。macOS では 1 件を飛ばす）。型検査・lint: 問題なし。
* 変異: 15 通り（`watchpoints`・`breakpoints` を何度も読む、`describeValue` の 4 通り、上限の 1 ずれ・全件を写してから見る、5 つのファイルで `String()` に戻す、`find` が今の位置を見る 2 通り）のすべてに、テストが気づいた。

**(c) 速さ**（S2a-11 のステップ 6 と同じ、まとめた core の測定）: Watchpoint なしで 1 命令あたり 51.7 ns（記録オン）・21.0 ns（記録オフ）、16 件で 54.9 ns・27.1 ns。`WatchSet` を作るのは 3.5〜4.5 µs。直す前と変わらない。

**(d) UI で直したもの**

| 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| M-1: 一覧で無効にした番地に、メモリのパネルから「書き込みを監視」を押すと「もう監視しています」と出る。その書き込みでは止まらない（単位 2） | Major → Major | 同じ条件が無効なら「0x8000 への書き込みのウォッチポイントは一覧にありますが、無効になっています。」（英語は "A watchpoint for writes to 0x8000 is already in the list, but it is disabled."）を出す。`Workbench.addWatchpoint` の結果（`'duplicate'`）は変えず、パネルが足した後の一覧から、同じ条件が無効かを見る。自動で有効にするのは仕様を広げるので、しない | S2a-6 (c) |
| M-2: 履歴が 10,000 件でいっぱいのとき、Step・Run の後も「見つかりませんでした」が残る。履歴のスナップショットは、位置・長さ・記録の切り替えが同じなら同じオブジェクトのままなので、中身が入れ替わっても知らせを消さない（単位 2） | Major → Major | 当たらなかったときの履歴のスナップショットに加えて、ここまでの命令の数（`totalSteps`）も控え、両方が今のものと同じあいだだけ出す。履歴のスナップショットを使い回す決まり（容量いっぱいで走り続けているあいだも同じオブジェクト。P3）は変えない | S2a-6 (a) |
| M-3: Watchpoint の一覧の理由を訳した文で持つので、言語を替えても前の言語のまま（単位 2） | Major → Minor | 理由の種類を持ち、文は描くときに今の言語で作る（履歴の検索の欄と同じ）。前の言語の文が残るだけで、次の入力で消えるので下げた | S2a-6 (b) |
| m-1: 一覧の欄の `aria-invalid` が、どの理由でも始めの番地に付く。終わりの番地には付かない（単位 2） | Minor → Minor | 誤りのある欄だけに付ける（始め・終わり・前後が逆なら両方・ポート）。同じもの・上限では付けない | S2a-6 (b) |
| m-2: 一覧から消しても、同じもの・上限の理由と、メモリのパネルの「監視します」が残る（単位 2） | Minor → Minor | 同じもの・上限の理由と、メモリのパネルの知らせは、そのときの一覧（`snapshot.watchpoints` の配列。一覧が変わるときだけ作り直す）を控え、今の一覧が同じあいだだけ出す。読めない入力の理由は、入力を変えるまで出す | S2a-6 (b)(c) |
| m-3: 行で探すときの理由（書き換えた後）が、ソースを元に戻しても残る（単位 2） | Minor → Minor | `lineDirty`・`lineNoCode` は、そのときのプログラム（`snapshot.program`）と書き換えの有無を控え、どちらかが変わったら出さない。ほかの理由は、入力を変えるまで出す | S2a-6 (a) |

**(e) テスト**（UI）

* `tests/ui/panels/stage2a-review-regressions.test.tsx`（新規。15 件）: Codex のテスト 11 件を、名前と書き方をこのリポジトリに合わせて入れた。足したもの: 無効なときの文の英語、一覧で有効にすると知らせが消えて、もう一度押すと「もう監視しています」、同じものの理由を訳し直すこと、ポートの欄の印、16 件の理由に欄の印を付けず一覧が変わると消えること、読めない入力の理由は一覧が変わっても残ること、命令の無い行の理由が別のプログラムを載せると消えて番地の読めない理由は残ること。
* 11 件は `3a194bf`（UI はステップ 6 のまま）で失敗し、直した後に通る。残りの 4 件（ポートの欄の印、読めない入力の理由が残ること、Codex の「指摘なし」を押さえる 2 件）は、もとから通る。テスト: 147 ファイル・6,114 件が通る（15 件増えた。macOS では 1 件を飛ばす）。型検査・lint・ビルド・`check:dist`: 問題なし。
* 変異: 17 通り（メモリのパネル 5: 無効を見ない・有効かを見ない・一覧と結び付けない・足す前の一覧を控える・無効の文を同じものの文にする。一覧 8: 理由を一覧と結び付けない・読めない入力も一覧と結び付ける・印の欄の 5 通り・同じものの文を日本語に固める。検索の欄 4: 命令の数を見ない・プログラムを見ない・書き換えの有無を見ない・どの理由もプログラムと結び付ける）のすべてに、テストが気づいた。

**(f) ブラウザでの確かめ**（Chrome、組み立てたもの（`vite preview`）。LED カウンタ）

* 一覧: 始め `8000`・終わり `GGGG` で「追加」を押すと、終わりの欄だけが `aria-invalid="true"` で理由を指し、始めの欄は `false`。EN に替えると、理由が英語になる。
* メモリのパネル: 一覧で `0x8000` の書き込みを無効にして「書き込みを監視」を押すと、「0x8000 への書き込みのウォッチポイントは一覧にありますが、無効になっています。」（`data-memory-watch="disabled"`）。一覧で有効にすると知らせが消え、もう一度押すと「もう監視しています」。一覧から消すと知らせが消える。英語の画面では "A watchpoint for writes to 0x8000 is already in the list, but it is disabled."。
* 履歴の検索: 最高速で走らせて止め、履歴が「10,000 / 10,000（最新）」のときに、番地 `1234` で Enter を押すと「見つかりませんでした」。Step すると（履歴の表示は 10,000 / 10,000 のまま）知らせが消える。
* 行で探す: エディタに 1 文字足してから行 22 で探すと「ソースを書き換えた後は、行では探せません。…」。編集を取り消して元のソースに戻すと、理由が消え、欄の `aria-invalid` が `false` に戻る。
* コンソールにエラーは無い。後片付け: 作ったタブを閉じ、`localStorage` の `z80-lens.lang` を消し、`vite preview` を止めた。

**(g) 要件との関係**: 直したものは、どれも要件（`requirements.md` の Stage 2a の節）の範囲の中の表示の誤りで、要件の文を変える必要は無い（Gemini に伝えることは無い）。

**(h) 再レビュー（1 回目）: core で直したもの**

`004a79d`（(a)〜(g) の対応を入れた時点）で、Codex の再レビューを同じ 2 つの単位で受けた（2026-12-16）。Codex の判定では、前回の 10 件のうち 8 件は直っている。残りの 2 件（単位 1 の m-1、単位 2 の m-3）は直し方に穴があり、新しい指摘と合わせて Minor 4 件（単位 1: 3 件、単位 2: 2 件。うち 1 件は両方の単位が挙げた同じもの）。Critical・Major は無い。Codex が出したテストは 25 件（単位 1: 14 件、単位 2: 11 件）で、`004a79d` では 9 件が失敗した。内訳は core 6 件（取り消した Proxy）、UI 2 件（行で探すときの理由が戻る）、Codex の入力の誤り 1 件（失敗するはずのソース `LD A,(` がアセンブルできた。調べると、前からのアセンブラの不具合だった。(j)）。

| 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| 単位 1 の m-1・単位 2 の m-2: 取り消した Proxy を渡すと、`describeValue` の `Array.isArray` が TypeError を投げ、約束の RangeError にならない（前回の m-1 の漏れ） | Minor → Minor | `Array.isArray` を try で包み、判定できなければ `<object>` とする。関数の Proxy は、取り消しても `typeof` が `'function'` なので `<function>`。Proxy のプロパティは読まない（`get` の罠は呼ばれない） | 3 節 |
| 単位 1 の m-2: 「256 件目で止める」のテストが、257〜300 件目を余分に読む形や、256 件目の中身を読む形に壊れても気づかない | Minor → Minor | 256 件目を 1 度だけ受け取り、その `kind` も 257 件目も読まないことを確かめる形にした。配列のようなもの（`length` を 1 度、要素を 256 件）・ジェネレーター（256 件で打ち切り、`finally` が走る）・255 件目が不正なら上限より先にその誤りで断ることも足した | S2a-3 (b) |
| 単位 1 の m-3: 新しいテストのコメントが、記録の場所を S2a-11 としている | Minor → ごく軽い | S2a-12 に直した | — |

テスト（core）:

* `tests/core/board/stage2a-rereview.test.ts`（新規。11 件）: Codex のテストを、名前と書き方をこのリポジトリに合わせて入れた。取り消した Proxy を公開 API（`WatchSet` の読み書き・ポート、検索の範囲の終わり・向き、メモリへの `load`）に渡しても RangeError、`loadProgram` が後ろのセグメントで断ってもボードと履歴を変えないこと、配列のようなもの・ジェネレーター・255 件目が不正な場合、記録をなぞっているあいだも `RunLimits` の 5 つを 1 度ずつ読むこと、I/O の検索の条件を 1 度ずつ読むこと。
* `tests/core/describe-value.test.ts`（2 件足して 12 件）: 取り消した Proxy（配列・オブジェクト・関数）、Proxy のプロパティを読まないこと。`tests/core/board/stage2a-boundaries.test.ts` の上限のテストを、上の形にした（件数は同じ）。
* 新しいテストのうち 7 件は `004a79d` で失敗し、直した後に通る。変異 4 通り（try を外す、判定できないときに `<array>` とする、条件を検査してから上限を見る、上限を 1 つ遅く見る）のすべてに、テストが気づいた。

**(i) 再レビュー（1 回目）: UI で直したもの**

| 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| 単位 2 の m-1: 行で探すときの理由（`lineDirty`・`lineNoCode`）が、一度消えた後、探し直さなくても戻る。書き換えの有無は真偽値なので、編集して元に戻し、また編集すると（または、その逆）、控えた値と同じになる。欄を閉じているあいだに往復しても同じ（前回の m-3 の直し方の穴） | Minor → Minor | 控えたプログラムか書き換えの有無が今と違う描画で、理由を捨てる（`setFailure(undefined)`）。React の「前の描画の情報から state を直す」書き方で、効果は使わない。欄を閉じているあいだも、部品は描かれる（`null` を返す前に見る）ので捨てる。捨てる前のその描画でも出さない。React が描かなかった途中の状態（1 回の描画のあいだに往復した場合）には気づかないが、エディタの編集は 1 回ごとに描かれる | S2a-6 (a) |

テスト（UI）:

* `tests/ui/panels/stage2a-rereview.test.tsx`（新規。13 件）: Codex のテスト 11 件を、名前をこのリポジトリに合わせて入れた（失敗するはずのソースは `LD A,(` から `BOGUS` に替えた。(j)）。書き換えの有無の往復で 2 つの理由が戻らないこと、16 件でも同じ条件が無効なら「無効」の知らせ（日英の文を固定の文で）、同じ番地の「読み書き」と「書き込み」は別の条件、一覧を変えない操作・Step・Reset・アセンブルし直しでは知らせが残りプリセットで消えること、失敗・追い越しのプリセットでは残ること、`seek` の往復・Reset・記録の切り替えで同じ位置・長さ・命令の数に戻っても「見つかりませんでした」が戻らないこと、一覧・エディタ・言語の変化では残ること、過去の位置で断られた入力。足したもの: 欄を閉じているあいだの往復、同じソースをアセンブルし直したとき（書き換えは無いままプログラムだけ替わる）。
* 3 件は `75b155d`（UI は `004a79d` のまま）で失敗し、直した後に通る。変異 5 通り（捨てない、書き換えの有無を見ない、プログラムを見ない、開いているときだけ捨てる、どの理由も捨てる）のすべてに、テストが気づいた（はじめは「プログラムを見ない」に気づかなかった。別のソースを載せると、途中で書き換えの有無が変わるため。同じソースをアセンブルし直すテストを足した）。

**(j) 再レビュー（1 回目）で見つかった、アセンブラの誤り**

Codex が UI のテストに「アセンブルに失敗するソース」として書いた `LD A,(` が、エラーにならずに載った。Phase 2 からあった誤りで、Stage 2a の変更によるものではない（Codex の指摘には無い。テストを入れるときに見つけた）。

| 誤り | 重要度（Claude Code） | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| 被演算子の括弧が釣り合わない命令を、ライブラリが誤りにせずに違うバイト列にするか、バイトを出力しない。アダプタはバイト列の無い行を `DS` と同じく読み飛ばすので、命令が黙って消え（3 バイトのすき間が残る）、または別の命令になって載る（`BIT 0,(HL` → `SRL A`、`LD A,(IX+1` → 変位の抜けた `DD 7E`。続くバイトを変位として読む） | Major（黙って違うプログラムになる） | アダプタが、命令の行の被演算子の括弧を数えて釣り合わなければその行のエラーにし、そのうえでバイト列の無い命令の行もエラーにする。ほかの誤りとソースの順で比べるため、`program-builder.ts` に「受け付けなかった行」（`RejectedLine`）を足した | P2-5.1、P2-5.3 |

* **合意した案との違い**: 合意した案は「命令の行がバイトを出力しなかったら、その行のエラーにする」だった。調べると、同じ括弧の誤りで、バイトを出力したうえで違う命令になる書き方（`BIT` / `RES` / `(IX+d)` / `(IY+d)`、余分な閉じ括弧）もあり、バイト列の有無では止められないので、括弧を数える検査を主にした。バイト列の無い命令の行のエラーは、残した（理由の分からない消えた命令の受け止め）。（ここには「今の版のライブラリでは、括弧の検査が先に止める」と書いていたが、誤りだった。再レビュー（2 回目）で、括弧が釣り合っていてもバイト列を出力しない書き方（`LD A,()`、`LD A,(1)+2`）が見つかり、止めているのはこの検査だった。(k)）
* 括弧が釣り合っていれば、全サンプル・プリセット・BASIC の ROM の結果は変わらない（テストが通る）。（ここには「どの書き方も結果は変わらない」と書いていたが、誤りだった。釣り合っていても、上のバイト列の無い書き方はエラーになる。(k)）余分な閉じ括弧でたまたま正しいバイト列になっていた `LD A,(IX))` と `JP (IX))` は、エラーになる。`.IF` で飛ばした側の行は見ない（ライブラリも組み立てない）。

テスト（アセンブラ）:

* `tests/assembler/asm80-adapter.test.ts`: エラーの表に 15 件（閉じていない括弧・余分な括弧の各書き方、小文字、マクロの本体の行、前後の行のほかの誤りとの順序。表の CRLF と行番号の範囲のテストも通る）。「被演算子の括弧」の節（新規）: 定数の中の括弧・入れ子・`AF'`・コメントの中の括弧は通ること、閉じれば正しいバイト列、`.IF` で飛ばした側は見ないこと。
* `tests/assembler/asm80-adapter-defensive.test.ts`: 「命令の行の検査」の節（新規。ライブラリを差し替える）: バイト列の無い命令の行、`params` の形が違う命令の行、データの行は `params` もバイト列も無くてよいこと、被演算子ごとに数えること、閉じ括弧が先なら数が合っていても釣り合わないこと、定数の中の括弧、ソースの順。差し替えた行の作り方（`row`）に、本物のライブラリと同じく `params` を足した。
* `tests/assembler/program-builder.test.ts`: 受け付けなかった行（新規。行番号の有無、ほかの誤り・開始アドレスの誤りとの順）。
* `tests/assembler/asm80-library.test.ts`: 前提として、`params` の形（コメントを除く、定数を `"…"` に書き直す）、定数の中に `"` を書けないこと、括弧が釣り合わない命令のライブラリの出力。
* 変異 19 通りのうち 18 通りに、テストが気づいた。気づかなかった 1 通り（最後の `depth !== 0` を `depth > 0` にする）は、途中で負になればその場で返すので、結果の変わらない変異。

**(k) 再レビュー（2 回目）: アセンブラで直したもの**

`4b8f9f3`（(h)〜(j) の対応を入れた時点）で、Codex の再レビューを同じ 2 つの単位で受けた（2026-12-16）。Codex の判定では、(h)・(i) の 4 件は直っていて、core の指摘は無い。(j) の括弧の誤りも、挙げた書き方は直っている。ただし、同じ根（ライブラリが被演算子を読み違えても誤りにしない）の別の書き方が残っていた。指摘はアセンブラの 7 件（Major 5・Minor 2）と、UI の 1 件（Minor。(l)）。Critical は無い。アセンブラの誤りは、どれも Phase 2 からあったライブラリ由来のもので、(j) の変更で新しく起きたものは無い（全 10 本のプリセットのバイト列は `004a79d` と同じ）。Codex が出したテストは 51 件（単位 1: 43 件、単位 2: 8 件）で、`4b8f9f3` では単位 1 の 29 件が失敗した（単位 2 は、すべて通る）。

| 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| M-1: 空のインデックス変位（`LD A,(IX+)` → `DD 7E`、`LD (IY+),5` → `FD 36 05`）。変位が抜け、続くバイトを変位として読むので、後ろの命令が消える。`LD A,(IX+())` → `DD 7E 00` も通る | Major → Major | 命令の照合（下）。1 命令にならないバイト列はエラー。空の括弧 `()` は式として認めない | P2-5.1、P2-5.3 |
| M-2: `BIT` / `RES` / `SET` の対象を読めないと、A レジスタの命令になる（`BIT 0,(BC)` → `SRL A`、`RES 1,(DE)` → `RES 0,A`、`BIT 2,( HL )` → `BIT 1,A`） | Major → Major | 命令の照合。名前・ビット番号・対象をソースと見比べる | P2-5.1、P2-5.3 |
| M-3: ビット番号を 10 進の数字としてしか読まず、0〜7 かも確かめない（`BIT 0x07,A` → `BIT 0,A`、`BIT 1+1,A` → `BIT 1,A`、`BIT 8,A` → `RES 0,A`） | Major → Major | 10 進の 0〜7 だけを受け付け、それ以外はエラーにする（下の「決めたこと」） | P2-5.1 |
| M-4: 間接指定の誤った組み合わせと余分な式が通る（`LD (HL),(HL)` → `HALT`、`LD (HL),(IX+1)` → `DD 76 01`、`JP (IX+1)` → `JP (IX)`、`LD A,(IX)+1`・`LD A,(IX)xxx` → `LD A,(IX+0)`、`JP ()`・`LD HL,()` → 値 0） | Major → Major | 命令の照合。あわせて、全体を括弧で囲んだ即値（`JP (0x1234)`、`CALL (0x1234)`、`JR (L1)`）もエラーにした（番地の指定に見えるが、ライブラリは即値にする） | P2-5.1、P2-5.3 |
| M-5: 命令の被演算子の `DUP` を、被演算子の全体の置き換えとして展開する（`LD A,1 DUP (A,2)(` → `LD A,2`）。閉じていない括弧も `params` から消え、(j) の検査をすり抜ける | Major → Minor | 置き換える前の被演算子（`paramstring`）に、ライブラリと同じ正規表現で当たればエラーにする。データの行は変えない。命令の被演算子に `DUP` を書かないと起きないので下げた | P2-5.1 |
| m-1: (j) に、成り立たない文がある（「今の版のライブラリでは、括弧の検査が先に止める」「括弧が釣り合っていれば、どの書き方も結果は変わらない」。`LD A,()`・`LD A,(1)+2` は、括弧が釣り合っていてもバイト列が無い） | Minor → Minor | (j) の文を直し、本物のライブラリで `LD A,()`・`LD A,(1)+2` がエラーになるテストを足した | — |
| m-2: `params` が文字列の配列かを `every` で確かめていて、配列の穴を見ない | Minor → Minor | `Array.from` で穴を `undefined` にしてから確かめる。`lens` も同じにした。今のライブラリは穴を出さない（守りのため） | — |

**直し方: 命令の照合**（利用者と合意した案。Codex の案は、書き方ごとに断る検査を足すもの。それでは同じ根の別の書き方が残り続けるので、出力したバイト列の側を確かめる形にした）

* アダプタが、命令の行のバイト列を CPU の命令の表（core の `decodeInstruction`。逆アセンブラと同じ情報源）で読み直し、1 命令ちょうどか、名前・被演算子の数・形がソースと合うかを見る（`src/assembler/instruction-check.ts`。新規）。バイト列は作らないので、アセンブラの自作にはあたらない。値（即値・番地・変位）は比べず、ライブラリを信じる。形の決まりは P2-5.3。
* エラーの文は「Operands not understood (the assembler produced SRL A)」の形で、ライブラリが出した命令を逆アセンブルの書式で添える（何に化けたかが分かるように）。1 命令にならなければ「Operands not understood (the assembler produced 0xDD 0x7E, which is not exactly one instruction)」。
* ビット番号（M-3）と `DUP`（M-5）は、照合の前にアダプタが断る。`DUP` は、置き換えた後の被演算子が正しい形になりうる。（ここには「照合は値を比べないので、`BIT 0x07,A` → `BIT 0,A` は形が合ってしまう」とも書いていたが、誤りだった。照合は、表で数の被演算子（ビット番号・`IM`・`RST`）を数として比べるので、照合でも合わない。照合の前に断るのは、理由の分かる文にするため。(n)）
* 1 行の中の順序: `DUP` → 括弧 → ビット番号 → バイト列の有無 → 照合。値が 1 バイトに収まらない行は照合せず、今までどおり「Value out of range」。行どうしは、今までどおりソースの順で最初の 1 件（ライブラリが例外を投げた誤りは、それより先）。

**合意した案との違い・決めたこと**

* `IN F,(C)`（`ED 70`）は、照合の後も通る。合意した案では「CPU の表に無い命令はエラーになる」としていた。しかし、この命令は P2-6・P4 で「アセンブルでき、CPU が実装していない並びとして止まる」と決めてあり、テスト 8 件がそれを確かめている。そこで、CPU が実装していない並びは、長さが合えば受け付ける（長さの合わない `DD 76 01` などは断る）。（長さだけでは、空の変位とメモリどうしの転送を重ねた `LD (HL),(IX+)` → `DD 76` が通った。(n) で、決めた 2 つの書き方だけにした）
* レジスタや条件と同じ名前（`M`、`R` など）は、式から除かない。ライブラリは `M EQU 0x4000` の `JP M` を `JP 0x4000` にし、`R EQU …` の `LD A,(R)` を番地の指定にする。除くと、正しいソースを断ってしまう（試作の段階で見つけて、やめた）。
* ビット番号は、Codex の案（`0x07` のような数は正しく扱う）と違い、10 進以外をエラーにする。正しいバイト列にするには、アダプタがビット番号を計算してバイト列を作り直すことになり、アセンブラの自作にあたるため。先頭の 0 と前後の空白（`BIT 07,A`）は 10 進として通る。Codex のテストのうち、16 進・式のビット番号の 3 件は、正しいバイト列の期待からエラーの期待に替えた。

**変わる動き**（今まで通っていて、エラーになるもの）: `BIT 0x07,A`・`BIT 1+1,A`・`BIT 8,A`・`BIT B3,A`、`BIT 0,(BC)` など読めない対象、`LD A,(IX+)`、`LD (HL),(HL)`、`JP (IX+1)`、`LD A,(IX)+1`、`JP ()`、`JP (0x1234)`・`CALL (0x1234)`・`JR (L1)`、命令の被演算子の `DUP`。全サンプル・プリセット・BASIC の ROM のバイト列は変わらない（テストが通る）。CPU の命令の表の全命令（ニーモニックの形ごとに 1 つ。798 個）を、大文字・小文字の両方で本物のライブラリにアセンブルさせ、照合で断られるものが無いことも確かめた（ライブラリ自身がエラーにする、`IXH`・`IXL`・`IYH`・`IYL` どうしの転送 8 つ（大文字・小文字で 16 通り）を除く）。

テスト（アセンブラ）:

* `tests/assembler/instruction-check.test.ts`（新規。59 件）: 表の全命令が、大文字・小文字の両方で合うこと。合わない書き方（空の変位、余分なバイト、`DD 76 01`、`BIT` → `SRL`、`LD` → `HALT`、名前だけ・数だけ・ビット番号・`RST` の番地が違う、括弧の形のさまざま）と、合う書き方（`(IX)`、`(IY-1)`、入れ子、定数の中の括弧、`(1)+(2)`、`(1+2)*3`、`RST` の番地の 5 通りの書き方、`BIT 07`、`IN F,(C)` など）を、エラーの文まで確かめる。
* `tests/helpers/instruction-table.ts`（新規）: CPU の命令の表から、ニーモニックの形ごとに 1 つのバイト列と、それをアセンブルするソースを作る。
* `tests/assembler/asm80-adapter.test.ts`（51 件増えた）: エラーの表に 21 件（指摘の各書き方と、前の行のほかの誤りとの順序）。「命令の照合」の節（新規）: 本物のライブラリで表の全命令が照合を通ること、今までどおり通る書き方（`IN F,(C)`、`BIT 07,A`、`RST 38h`、`LD A,(IX)`、`JP (IX)`、`LD A,(1)+(2)`、`LD HL,(1+2)*3`、`JR $`、`DB 3 DUP (1)`）、レジスタと同じ名前のラベル。
* `tests/assembler/asm80-adapter-defensive.test.ts`（25 件増えた）: ライブラリを差し替えて、`params`・`lens` の穴、`paramstring` の `DUP`（データの行と、`DUP` を含むが展開されない書き方は通る）、照合で合わない出力、値が 1 バイトに収まらない行は照合しないこと、負の値は下位 8bit で照合すること、ビット番号の書き方。前からある括弧のテストは、差し替えた行の名前・被演算子・バイト列を互いに合う形にした。
* `tests/assembler/asm80-library.test.ts`（3 件増えた）: 前提として、ビット番号の読み方、`DUP` が被演算子を置き換えること（`paramstring` には残る）、読み違えた被演算子のライブラリの出力（10 通り）。
* `tests/assembler/stage2a-rereview2.test.ts`（新規。44 件）: Codex のテスト 43 件を、名前と書き方をこのリポジトリに合わせて入れた（ビット番号の 3 件は上のとおり）。足したもの: 10 進のビット番号は正しいバイト列になること。
* 変異 46 通り（照合 7、被演算子をそろえる 2、括弧を調べる 4、式 2、数の書き方 5、形の決まり 9、アダプタ 17）のすべてに、テストが気づいた。はじめは 4 通りに気づかなかった。名前だけ・被演算子の数だけが違う場合と、負の値を照合に回す下限の 3 通りは、テストを足した。残りの 1 通り（エラーの文の番地を 16bit に収める）は、逆アセンブルの書式がもとから収めていて要らない処理だったので、処理を消した。
* テスト: 151 ファイル・6,397 件が通る（182 件増えた。macOS では 1 件を飛ばす）。型検査・lint・ビルド・`check:dist`: 問題なし。

**ブラウザでの確かめ**（Chrome、組み立てたもの（`vite preview`））: URL で渡したソースの 3 行目を書き換えてアセンブルすると、`BIT 0,(BC)` は「行 3 Operands not understood (the assembler produced SRL A)」、`BIT 0x07,A` は「Bit number must be a decimal number 0-7」、`LD A,(IX+)` は「Operands not understood (the assembler produced 0xDD 0x7E, which is not exactly one instruction)」、`JP (0x1234)` は「Operands not understood (the assembler produced JP 0x1234)」。どれも、その行に印が付き、ボードのプログラムは変わらない。`IN F,(C)` は今までどおり載り、逆アセンブルは `DB 0xED,0x70`（未実装）。`RST 38h` は `FF`（`RST 0x38`）。コンソールにエラーは無い。後片付け: 作ったタブを閉じ、`vite preview` を止めた（`localStorage` は空のまま）。

**(l) 再レビュー（2 回目）: UI のテスト**

Codex の判定では、(i) の m-1 は直っていて、UI に Critical・Major は無い。指摘は Minor 1 件で、コードは変えない。

| 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| 単位 2 の m-1: (i) のテストのうち「記録の切り替えで同じ位置・長さ・命令の数に戻っても『見つかりませんでした』が戻らない」は、途中で Reset を挟む。Reset でも知らせは消えるので、記録の切り替えで消えなくなっても気づかない | Minor → Minor | Reset を挟まずに、記録を切った時点で知らせが消え、入れ直しても戻らないことを確かめるテストを足した | — |

テスト（UI）:

* `tests/ui/panels/stage2a-rereview2.test.tsx`（新規。8 件）: Codex のテスト 8 件を、名前をこのリポジトリに合わせて入れた。書き換えたまま失敗・追い越しが起きても書き換えの理由が残ること、行番号 0 の理由が書き換えの往復とプリセットで残ること、StrictMode で閉じた欄の理由をプリセットで捨てること（React の警告が出ないこと）、Step・Step Back・Watchpoint・Reset・言語の変化で残ること、Run の各フレームで残り再描画が 1 フレーム 1 回のこと、条件の種類の往復で前の理由が戻らないこと、記録の切り替え（上）。
* 8 件とも `4b8f9f3` で通る（(i) の直し方を押さえるもの）。`004a79d`（(i) の前）では 1 件が失敗する。知らせが履歴のスナップショットを見なくなる変異に、新しいテストが気づいた。テスト: 152 ファイル・6,405 件が通る（8 件増えた）。

**(m) 要件との関係**: アセンブラが受け付ける書き方が狭まった（ビット番号は 10 進だけ、命令の被演算子の `DUP` は使えない、全体を括弧で囲んだ即値は使えない）。`requirements.md` は、既存のライブラリをアダプタで包むことだけを決めていて、書き方は決めていないので、要件の文を変える必要は無い（Gemini に伝えることは無い）。

**(n) 再レビュー（3 回目）: アセンブラで直したもの**

`f3876ec`（(k)・(l) の対応を入れた時点）で、Codex の再レビューを 2 つの単位で受けた（2026-12-16）。単位は、命令の照合（`instruction-check.ts`）と、アダプタ・設計書・UI のテスト。Codex の判定では、前回の 8 件（アセンブラの M-1〜M-5・m-1・m-2 と UI の m-1）はすべて直っている。プリセット 10 本のバイト列は前と同じで、表の全命令（798 × 大文字・小文字）の結果も前と変わらない。UI のテストにも指摘は無い。新しい指摘はアセンブラだけで、単位 1 が Major 2・Minor 3、単位 2 が Major 3・Minor 3（同じものをまとめると 9 件）。Critical は無い。Codex が出したテストは 65 件（単位 1: 33 件、単位 2: 32 件）で、`f3876ec` では 29 件（単位 1: 18 件、単位 2: 11 件）が失敗した。

| 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| 単位 1 の M-2・単位 2 の M-2: レジスタと同じ名前の定数があると、括弧の中の空白で、レジスタの間接の指定が番地・ポートの指定になる（`HL EQU 42` の `LD A,( HL )` → `LD A,(0x002A)`、`C EQU 1` の `OUT ( C ),A` → `OUT (0x01),A`）。照合は空白を除くので `(nn)`・`(n)` と合ってしまう | Major → Major（黙って違うプログラムになる） | 値を書く被演算子に、表にある同じ命令の別の形の被演算子そのもの（`(HL)`・`(C)` など）を書いていれば、合わないことにする（下） | P2-5.1、P2-5.3 |
| 単位 1 の M-1: 空の変位とメモリどうしの転送を重ねると（`LD (HL),(IX+)` → `DD 76`）、CPU が実装していない並びの長さとたまたま合い、照合を通る | Major → Minor（実行するとその番地で止まり、逆アセンブルにも未実装と出る。1 行に 2 つの誤りを重ねないと起きない） | CPU が実装していない並びは、決めた 2 つの書き方だけを受け付ける（下） | P2-5.1、P2-5.3 |
| 単位 2 の M-1: マクロの呼び出しの引数の `DUP` は、本体に渡す前に展開されるので、展開した命令の行に残らず、検査をすり抜ける（`M1 7,1 DUP (2,A)` で `BIT %%1,%%2` → `BIT 2,A`） | Major → Minor（(k) の M-5 と同じ見立て。マクロの引数に `DUP` を書かないと起きない） | 展開の前に置かれる行（`*Macro unroll:`）の、呼び出しの行を見る（下） | P2-5.1、P2-5.3 |
| 単位 1 の m-1・単位 2 の M-3: 正しい 2 進・8 進の書き方（`RST 111000B`、`RST 70Q`、`RST 70O`、`IM 10B`）が、照合でエラーになる（(k) で入った後退） | Minor・Major → Minor（エラーになるので気づける。`38h` などでも書ける） | 数の読み方に、`[01]+B` と `[0-7]+O` / `[0-7]+Q` を足した。ライブラリが別の値に読む書き方（`0b111000` → 0、`12B` → 1、`18Q` → 1）は、今までどおり合わない | P2-5.3 |
| 単位 1 の m-2: (k) と P2-5.1 が「照合はビット番号の値を比べない」としているが、照合は表で数の被演算子を数として比べる | Minor → Minor | (k)・P2-5.1 の文を直した。照合の前にビット番号を断るのは、理由の分かる文にするため | P2-5.1 |
| 単位 1 の m-3: 表の全命令のテストが「700 個より多い」しか見ず、本物のライブラリを通すテストは成功したかしか見ない | Minor → Minor | 798 個ちょうどにした。本物のライブラリを通すテストで、出力をもう一度読んで、書いた命令そのもの（名前と長さ）かも確かめる | — |
| 単位 2 の m-1: `.REPT` の本体の誤りは、`.ENDM` の行を指す | Minor → Minor | ライブラリの行番号の決まりとして許容し、P2-5.1 の表に足した（前提のテストも足した） | P2-5.1 |
| 単位 2 の m-2: 被演算子のある命令の行に `paramstring` が無いと、`DUP` の検査を黙って飛ばす | Minor → Minor | 前提と違う出力（「an instruction has no operand text」）にする。被演算子の無い命令（`NOP`）には、本物のライブラリも付けないので求めない | P2-5.1、P2-5.3 |
| 単位 2 の m-3: (k) の「変わる動き」に、括弧の無いポート（`IN A,3`、`OUT 3,A`）と式の `RST`・`IM`（`RST 7*8`、`IM 1+1`）が漏れている。「16 通り」が命令の数に読める | Minor → Minor | 下の「変わる動き」に足し、(k) の書き方を「8 つ（大文字・小文字で 16 通り）」に直した | — |

**直し方**

* **別の形のレジスタ**: 値を書く被演算子（`n`・`nn`・`e`・`(n)`・`(nn)`・`(IX+d)`・`(IY+d)`）に書いたものを、そのまま当てはめた形（`LD A,(HL)`）が CPU の命令の表にあれば、ライブラリはそれを値として読んだ（同じ名前のラベルとして読んだ）ということなので、合わないことにする。エラーの文は今までどおり、ライブラリが出した命令（「Operands not understood (the assembler produced LD A,(0x002A))」）。表の形は、初めて照合するときに、CPU の命令の表（`decodeInstruction`）を 1,792 通りの並び（プレフィックスなし・`CB`・`ED`・`DD`・`FD`・`DDCB`・`FDCB`）で読んで集める。表に無い形（`LD A,(R)`・`LD A,(C)`・`JP M`・`JP C`）はラベルとして読むほかないので、値として通す（レジスタと同じ名前のラベルを除かない (k) の決定は、そのまま）。
* **CPU が実装していない並び**: 決めた 2 つの書き方とバイト列（`IN F,(C)` → `ED 70`、`OUT (C),F` → `ED 71`）だけを受け付ける。P4 の表で「実装しない」と決めた `IN (C)`・`OUT (C),0` を、ライブラリはこの書き方で受け付ける（`IN (C)`・`OUT (C),0` は、ライブラリ自身がエラーにする）。ほかは「Operands not understood (the assembler produced 0xDD 0x76, which the CPU does not implement)」。今のライブラリで、ほかに CPU が実装していない並びになる正しい書き方は見つかっていない（`DDCB` の 3 つの被演算子の形は、ライブラリ自身がエラーにする）。
* **マクロの引数の `DUP`**: ライブラリはマクロを展開するとき、展開した行の前に、`remark` が「`*Macro unroll: `」と呼び出しの行そのもの（コメントも含む）の行を置き、展開した行の `macro` にマクロの名前を入れる。アダプタは、この呼び出しの行に、ライブラリと同じ読み方（`"…"`・`'…'` の定数の中と `;` から後ろを見ない）で `DUP` があれば、それに続く展開した行のうち、命令の行を「DUP is not supported in instruction operands (passed as a macro argument)」のエラーにする。行番号は、マクロの誤りの決まり（P2-5.3）どおり、本体の行。データの行は今までどおり（データだけのマクロ `M1 2 DUP (3)` → `03 03` は通る）。`macro` の無い行が来たら、展開は終わったとみなす。入れ子のマクロで `DUP` を渡す書き方は、確かめていない。（S2a-12 (o) で直した。ライブラリは本体の最初の行にしか `macro` を入れず（2 行目からは `null`）、本体の 2 行目から・`.IF` の中・入れ子のマクロを見逃していた。呼び出しの行の読み方も、`{…}` と名前の末尾の数字でライブラリと違っていた。今は、ソースの呼び出しの行で断る）
* 1 行の中の順序: マクロの引数の `DUP` → 被演算子の `DUP` → 括弧 → ビット番号 → バイト列の有無 → 照合。（S2a-12 (o) で、`DUP` は、出力を読む前にソースの行で断るようにした）

**変わる動き**: 今まで通っていて、エラーになるもの: レジスタと同じ名前の定数を定義して、括弧の中に空白を入れた `LD A,( HL )`・`LD ( BC ),A`・`IN A,( C )`・`OUT ( C ),A`、CPU が実装していない並びになる書き方（`LD (HL),(IX+)`）、引数の `DUP` が命令に渡るマクロの呼び出し。(k) からエラーだったのに、(k) の「変わる動き」に漏れていたもの: 括弧の無いポート（`IN A,3`、`OUT 3,A`。ライブラリはそれぞれ `IN A,(3)`（`DB 03`）・`OUT (3),A`（`D3 03`）にする。S2a-12 (o) で直した）、式の `RST`・`IM`（`RST 7*8`、`IM 1+1`。照合は式を計算しない）。(k) でエラーになり、今回また通るもの: `RST 111000B`・`RST 70Q`・`RST 70O`・`IM 10B`。全サンプル・プリセット・BASIC の ROM のバイト列は変わらない（テストが通る）。

テスト（アセンブラ）:

* `tests/assembler/stage2a-rereview3-check.test.ts`（新規。33 件）・`tests/assembler/stage2a-rereview3-adapter.test.ts`（新規。32 件）: Codex のテスト 65 件を、名前をこのリポジトリに合わせて入れた。どちらの直し方でも通るように書かれていたところ（レジスタと同じ名前の定数で、正しいバイト列とエラーのどちらでもよい、マクロの `DUP` の行は本体と呼び出しのどちらでもよい、エラーの文は何でもよい）は、選んだ直し方のエラーの行と文に合わせて厳しくした。
* `tests/assembler/instruction-check.test.ts`（22 件増えた）: 表の命令を 798 個ちょうどにした。別の形のレジスタ（`(HL)`・`( hl )`・`(BC)`・`IN` と `OUT` の `(C)`・即値の `B`）、実装しない並び（決めた書き方でない、決めた書き方でも違う並び、決めた並びでも違う書き方、`DDCB` の結果をレジスタにも入れる形）、桁に使えない数字（`12B`・`78Q`・`18Q`）。合うもの: `B`・`b`・`Q`・`o` の数、決めた 2 つの書き方（小文字と空白も）、表に無い形のラベル（`LD A,(C)`・`JP C`）、レジスタの名前を含む式（`(HL+1)`）。
* `tests/assembler/asm80-adapter.test.ts`（1 件増えた）: 表の全命令を本物のライブラリでアセンブルするテストで、出力をもう一度読み、書いた命令そのもの（名前と長さ）かも確かめる。今までどおり通る書き方に `OUT (C),F`。
* `tests/assembler/asm80-adapter-defensive.test.ts`（13 件増えた）: 差し替えた行の作り方 `row` に、本物のライブラリと同じく、被演算子のある行は `paramstring` を付けた。`paramstring` の無い命令の行（3 通り）、マクロの引数の `DUP`（呼び出しの 3 通り、データの行と `DUP` の無い呼び出しは通す、コメントと定数の中の 4 通り、展開が終われば引き継がない、括弧の誤りより先）。
* `tests/assembler/asm80-library.test.ts`（6 件増えた）: 前提として、括弧の中の空白とレジスタと同じ名前の定数、`ED 70`・`ED 71`・`DD 76` になる書き方、`B`・`Q`・`O` の数とライブラリが別の値に読む書き方、マクロの引数の `DUP` と `*Macro unroll:` の行、被演算子のある命令の行の `paramstring`（マクロ・`.REPT`・`.IF`・`.PHASE` の中も）、`.REPT` の行番号。
* テスト: 154 ファイル・6,512 件が通る（107 件増えた。macOS では 1 件を飛ばす）。型検査・lint・ビルド・`check:dist`: 問題なし。
* 変異 27 通り（数の書き方 5、実装しない並び 6、別の形のレジスタ 7、形の書き方 1、マクロの引数の `DUP` 6、`paramstring` 2）のうち 26 通りに、テストが気づいた。はじめは「8 進の桁に 8・9 も使う」に気づかなかったので、ライブラリが `18Q` を 1 と読む場合のテストを足した。気づかなかった 1 通り（被演算子の無い形を `NOP ` のように書く）は、被演算子の無い形をどこでも比べないので、結果の変わらない変異。

**ブラウザでの確かめ**（Chrome、組み立てたもの（`vite preview`））: 2 行目の本体が `BIT %%1,%%2` のマクロを `M1 7,1 DUP (2,A)` と呼ぶと、「行 2 DUP is not supported in instruction operands (passed as a macro argument)」になり、ボードのプログラムは変わらない。呼び出しを `M1 7,A` に直すと `CB 7F` が載る。URL で渡した `HL EQU 0x4000` のソースの 3 行目を書き換えてアセンブルすると、`LD A,( HL )` は「行 3 Operands not understood (the assembler produced LD A,(0x4000))」、`LD (HL),(IX+)` は「Operands not understood (the assembler produced 0xDD 0x76, which the CPU does not implement)」。どちらも、その行に印が付き、ボードのプログラムは変わらない。`RST 111000B` は `FF`（`RST 0x38`）で載る。コンソールにエラーは無い。後片付け: 作ったタブを閉じ、`vite preview` を止めた（`localStorage` は空のまま）。

**要件との関係**: (m) と同じく、受け付ける書き方の範囲が変わっただけで、要件の文を変える必要は無い（Gemini に伝えることは無い）。

**(o) 再レビュー（4 回目）: アセンブラで直したもの**

`7f09d83`（(n) の対応を入れた時点）で、Codex の再レビューを 2 つの単位で受けた（2026-12-16）。単位は、命令の照合（`instruction-check.ts`）と、アダプタ・設計書。Codex の判定では、前回の 11 件のうち 10 件は直っている。残る 1 件（マクロの引数の `DUP`）は、本体が 1 行のマクロでは直ったが、直し方が前提にしたライブラリの出力の読み方が崩れていた。プリセット 10 本・BASIC の ROM・表の全命令（798 × 大文字・小文字）の結果は前と同じ。新しい指摘は、単位 1 が Major 1・Minor 2、単位 2 が Major 3・Minor 2 で、Critical は無い。Codex が出したテストは 41 件（単位 1: 23 件、単位 2: 18 件）で、`7f09d83` では 18 件（単位 1: 8 件、単位 2: 10 件）が失敗した。直し方を考える中で、データの行でも同じことが起きるのを見つけた（下の表の 8）。

直し方の案（出力の印の行で呼び出しを断る、データの行は `DB`・`DW` の全体の `DUP` だけを受け付ける、照合の守り）を、同じ日に Codex に評価してもらった。方針には賛成だが、出力だけを見る案では穴が残るという答えで、さらに 5 つ（下の表の 9〜13）を本物のライブラリで示し、呼び出しの読み方をライブラリの `parseLine` に任せることを勧められた。確かめの入力 30 件も出た。案をそれに合わせて変えた（下の「直し方」）。

| # | 指摘 | 重要度 | 対応 | 節 |
| :- | :--- | :--- | :--- | :--- |
| 1 | 単位 1 の M-1・単位 2 の M-1: マクロの引数の `DUP` を、本体の 2 行目から・`.IF` の中・入れ子のマクロで見逃す（本体が `DB 0` / `BIT %%1,%%2` のマクロを `M1 7,1 DUP (2,A)` と呼ぶと、`00 CB 57`（`BIT 2,A`）が通る）。ライブラリは本体の最初の行にしか `macro` を入れないので、アダプタは 2 行目で展開が終わったとみなしていた | Major → Minor（(n) と同じ見立て。マクロの引数に `DUP` を書かないと起きない） | ソースの全行を `parseLine` で読み直し、呼び出しの行で断る（下） | P2-5.1、P2-5.3 |
| 2 | 単位 2 の M-2: 利用者のコメント `;*Macro unroll: …` を、ライブラリが展開の前に置く行（印の行）と取り違える（`NOP ;*Macro unroll: M1 1 DUP (2,A)` がエラーになる。呼び出しの行の後ろに書くと、1 の検査が消える） | Major → Minor（そう書かないと起きない） | 印の行は、行番号・行の文・名前の無い行に限る | P2-5.1、P2-5.3 |
| 3 | 単位 2 の M-3: 呼び出しの行の読み方がライブラリと違う。`{…}` の中の `;` の後ろの `DUP` を見逃し（`M1 7,A,{;},1 DUP (2,A)` → `CB 57`）、`{…}` の中の `DUP`（`M1 7,A,{1 DUP (2,A)}`）を誤ってエラーにする | Major → Minor（同じ） | 読み方を写さず、ライブラリの `parseLine` で読む | P2-5.3 |
| 4 | 単位 2 の m-1: 名前が「数字＋`DUP`」で終わるマクロ（`M1DUP (3)` → `3A 03 00`）を、誤ってエラーにする | Minor → Minor | 同じ（`parseLine` が返す被演算子の文だけを見る） | P2-5.3 |
| 5 | 単位 1 の m-1: 照合だけで試すと、`LD A,(IX+5)` と `3A 05 00`（`LD A,(0x0005)`）、`LD (IX),A` と `32 00 00` が合う（本物のライブラリは、こう出力しない） | Minor → Minor | 値を書く位置に `(IX+d)` / `(IY+d)` の形を書いていて、その位置を `(IX+d)` / `(IY+d)` にした形が表にあれば、合わないことにする | P2-5.3 |
| 6 | 単位 1 の m-2: 照合だけで試すと、決めた 2 つの書き方で、被演算子 1 つの `['F,(C)']` も合う（つないだ文字列で比べていた） | Minor → Minor | 名前・被演算子（数と 1 つずつ）・バイト列を別々に比べる | P2-5.3 |
| 7 | 単位 2 の m-2: 設計書の誤り（展開した行の `macro`、「ライブラリと同じ読み方」、(n) の `IN A,3`・`OUT 3,A` の説明が `IN` の分しか無い） | Minor → Minor | P2-5.1・P2-5.3・(n) を直した | P2-5.1、P2-5.3 |
| 8 | 見つけたもの: データの行でも、`DUP` は被演算子の全体を置き換え、ほかの値を黙って消す（`DB 5,2 DUP (3)` → `03 03`、`DB 2 DUP (3),9` → `03 03`、`DW 2 DUP (0x1234),7` → `34 12 34 12`、`X1 EQU 4` の `DB X1 DUP (2)` → `02`、`DS 2 DUP (3)` → `03 03 03`） | Major（よくある書き方で、黙って違うデータになる） | `DB`・`DW` の被演算子の全体が `n DUP (…)` のときだけ受け付ける | P2-5.1、P2-5.3 |
| 9 | 案の評価: `.IF 0` で飛ばす呼び出しでも、本体の `.ELSE` から先が有効になる（飛ばす印の行を見ない案では、`CB 57` が通る） | Major → Minor（1 と同じ） | ソースの行で断るので、飛ばす行も断る | P2-5.1、P2-5.3 |
| 10 | 案の評価: コロンの無いラベルの行は、ライブラリが置き換えた後で読み直すので、出力から `DUP` が消える（`L 7,1 DUP (M1 2,A),9` → `L: M1 2,A` → `CB 57`、`J 1 DUP (DB 3),9` → `03`） | Major → Minor（そう書かないと起きない） | 同じ（ソースの行で断る） | P2-5.1、P2-5.3 |
| 11 | 案の評価: 全体の `DUP` を正規表現だけで見ると、最初の括弧の外の式まで受け付ける（`DB 2 DUP (1)+(2)` → `03 03`） | Major → Minor（そう書かないと起きない） | 最初の `(` が最後に閉じることも確かめる | P2-5.3 |
| 12 | 案の評価: `{…}` を記号に置き換えると、記号の末尾の数字が回数になる（`M1 7,{005} DUP (2,A)` → `CB 57`） | Minor → Minor | `parseLine` で読むので、ライブラリと同じに見える | P2-5.1 |
| 13 | 案の評価: 印の文をソースの行と比べると、ライブラリが行頭の空白をまとめるので、行番号を失う | Minor → Minor | 印の文はソースの行と比べない（入れ子の呼び出しの行番号は、続く本体の行から取る） | P2-5.3 |

**直し方**

* **`DUP` をソースの行で探す**: アセンブルできたら、ソースの全行を、ライブラリの `parseLine`（`@asm80/core/parseLine.js`）で読み直す。渡すのは、命令を 1 つも知らない CPU と、どの名前もマクロとして答える表で、`parseLine` は名前を読んだところで返る（被演算子の文 `paramstring` は、その前に書かれる）。`paramstring` にライブラリと同じ正規表現が当たる行は、ライブラリが置き換える行なので、`DB`・`DW` の全体の `DUP` でなければ、その行のエラーにする（行の順で最初の 1 件）。読み方を写さないので、`"…"`・`'…'`・`{…}`・コメント・ラベル・名前の扱いが、ライブラリと食い違わない。マクロの呼び出し、コロンの無いラベルの行、飛ばす行、使わないマクロの本体も、ソースの行そのものを見るので、展開の範囲は追わない。（S2a-12 (p) で変えた。`parseLine` は名前を読んだところで返らず、`DUP` の置き換えまで進む。ソースの行を読み直すだけでは、展開した後のコロンの無いラベルの行と入れ子の呼び出しの `DUP` を見失い、`&lt;` の扱いもライブラリと違った。今は、ライブラリが行を読むその場（Z80 の CPU の `parseOpcode`）と出力の行で見る。使わないマクロの本体は見ない）
* **全体の `DUP`**: 名前が `DB`・`DW`（`parseLine` が別名をそろえる）で、被演算子の文が `n DUP (` で始まり、その `(` が最後に閉じる（後ろは空白だけ）。
* **展開した後に現れる `DUP`**: `{…}` で包んだ引数を本体に入れて、はじめて `DUP` になるもの（`M1 {5,2 DUP (3)}` の本体 `DB %%1`、`M1 {1 DUP (2,A)}` の本体 `M2 %%1`）。出力の各行の `paramstring` に同じ決まりを当てる（命令でない行・`ORG` の行・飛ばす行も。その行を指す）。入れ子の呼び出しは、印の行の呼び出しの文を `parseLine` で読む。行番号は、印の行の後ろで最初に行番号のある行が、展開した行（`macro` を持つ。値は `null` でもよい）ならその行の番号、そうでなければ無し（「行不明」。本体が空のとき）。（S2a-12 (p) で変えた。出力の行は今も見る（`.ERROR` の行を除く）。入れ子の呼び出しは、印の行ではなく、ライブラリが呼び出しを読むその場で見るので、本体が空でも、呼び出しを読んだ行を指す）
* **印の行**: `remark` が `*Macro unroll: ` で始まり、行番号・行の文・名前の無い行に限る（利用者のコメントの行には、行番号と行の文がある）。（S2a-12 (p) で、印の行は使わなくなった）
* **データの行の `paramstring`**: バイトを出すデータの行で、被演算子があるのに `paramstring` が無ければ、「Unexpected assembler output: a data line has no operand text」にする（`DUP` を見られないため）。
* **照合の守り**: 5・6 の対応のとおり。`(IX*2)`・`(IXA)` は、`(IX+d)` の形ではないので、今までどおり値として通す。
* **境界**: `@asm80/core/parseLine.js` を import してよいのは `asm80-adapter.ts` だけ。パッケージの中のほかのファイルは、今までどおり import しない（境界のテストで守る）。（S2a-12 (p) で、`parseLine.js` も import しなくなった。パッケージの入口だけを使う）

**決めたこと**（案から変えた点も含む）

* エラーの文は 1 つ（「DUP is supported only as the entire operand list of DB or DW」）にまとめた。(k) の「DUP is not supported in instruction operands」と、(n) の「… (passed as a macro argument)」を置き換える。
* `DUP` のエラーは、ライブラリの例外の次で、アダプタのほかのエラーより先。`DUP` の行では、ライブラリの出力そのもの（どの値が消えたか、どの引数が渡ったか）が信用できないので、出力を読む前に断る。そのため、Codex の確かめの入力 30 件のうち 28 番（`BIT 8,A` の次の行に `DB 5,2 DUP (3)`）は、Codex の期待（行 1 のビット番号）と違い、行 2 の `DUP` のエラーになる。（S2a-12 (p) で、出力の行で見つけた `DUP` も、ほかのエラーより先にした。見つけた行のうち、行番号のいちばん小さい行を指す）
* データだけのマクロの引数の `DUP` も断る（`M1 5,2 DUP (3)` → `03 03` で、`5` が黙って消える）。(n) では通していた。
* `.IF` で飛ばす行と、使わないマクロの本体の `DUP` も断る（9 のとおり、飛ばす呼び出しでも本体が有効になることがあるので、飛ばすかどうかで分けない）。（S2a-12 (p) で、使わないマクロの本体は見なくなった。ライブラリが読まない行で、出力を変えない。飛ばす行は今も断る）
* パッケージの中のファイル `parseLine.js` を使う（パッケージに `exports` の決まりが無いので読める）。読み方を正規表現でアダプタに写すより、食い違いが出にくい（Codex もこちらを勧めた）。版を上げて読み方が変わったら、前提のテスト（`parseLine` の 14 通り）が落ちる。（S2a-12 (p) で変えた。上の「`DUP` をソースの行で探す」の注）
* マクロの引数の数と、本体で使わない引数の中身は検査しない。

**変わる動き**: 今まで通っていて、エラーになるもの: ほかの値と並べたデータの行の `DUP`（`DB 5,2 DUP (3)`、`DB 2 DUP (3),9`、`DW 2 DUP (0x1234),7`）、全体を囲まない `DUP`（`DB 2 DUP (1)+(2)`）、`DB`・`DW` でない行の `DUP`（`DS 2 DUP (3)`、`ORG`・`EQU`・`.IF`・`.REPT` の行）、データだけのマクロの引数の `DUP`、飛ばす行と使わないマクロの本体の `DUP`、(n) が見逃していたマクロの引数の `DUP`（本体の 2 行目から・`.IF` の中・入れ子・コロンの無いラベルの行）。文が変わるもの: 命令の被演算子の `DUP` と、マクロの引数の `DUP`（行も、本体の行から呼び出しの行になる）。(n) で誤ってエラーになり、今回また通るもの: `M1DUP (3)`、`M1 7,A,{1 DUP (2,A)}`（`{…}` の中の `DUP` は、本体で使わなければ置き換わらない）、`NOP ;*Macro unroll: M1 1 DUP (2,A)`。`DB 2 DUP (1,2)` と `DB 2 DUP ((1)+(2))` は今までどおり通る。全サンプル・プリセット・BASIC の ROM のバイト列は変わらない（テストが通る）。（S2a-12 (p) で、`.REPT` の見出しの行と、使わないマクロの本体の `DUP` は、また通るようにした）

テスト（アセンブラ）:

* `tests/assembler/stage2a-rereview4-check.test.ts`（新規。23 件）・`tests/assembler/stage2a-rereview4-adapter.test.ts`（新規。18 件）: Codex のテスト 41 件を、名前をこのリポジトリに合わせて入れた。エラーの行と文は、選んだ直し方に合わせた（マクロの引数の `DUP` は呼び出しの行。データだけのマクロ・空のマクロ・本体を飛ばすマクロもエラー）。展開した行の `macro`（2 行目からは `null`）と、入れ子の印の行の並びも、ここで本物のライブラリで確かめる。
* `tests/assembler/stage2a-rereview4-dup.test.ts`（新規。32 件）: Codex の確かめの入力 30 件を表にして、本物のライブラリのバイト列と、アダプタの結果（行と文、またはバイト列）の両方を確かめる。28 番は上のとおり。表の件数と、エラーの順序のテスト。
* `tests/assembler/asm80-library.test.ts`（17 件増えた）: 前提として、印の行の形（行番号・行の文・名前が無い、`.IF 0` の中では `ifskip`）、コロンの無いラベルの行の読み直し、`parseLine` の 14 通り（ラベル付き・コロンの無いラベル・`{005}`・`{;}` の後ろ・`{…}` の中・`"x" DUP`・`M1DUP`・コメント・印に似たコメント・別名（`DEFM` は `DS`））、名前を読めずに投げても `paramstring` は先に書かれていること。
* `tests/assembler/instruction-check.test.ts`（8 件増えた）: 合わないもの: 値の位置に読んだ `(IX+1)`・`( iy - 1 )`、`LD (IX+1),A` と `32 01 00`、決めた書き方の `['F,(C)']` と `['(C)','F','']`。合うもの: `(IXA)`・`(IX*2)`（ラベルと式）、`LD (IX-2),5` → `DD 36 FE 05`。
* `tests/assembler/asm80-adapter-defensive.test.ts`（20 件増えた）: ライブラリを差し替えて、入れ子の印の行（呼び出しの書き方 4 通り（ラベル付き・小文字・定数の中の括弧・`{005}`）、続く行の `macro` が `null`、空の本体は行番号無し、データの本体、飛ばす印）、ほかの誤りとの順序（2 通り）、置き換わらない `DUP` は通す（6 通り）、印に似た利用者のコメント（行番号・行の文・名前のある行）、出力の行の `paramstring`（`DB`・`DB 2 DUP (1)+(2)`・`DS`・`LD`・`ORG`・飛ばす行）、全体の `DUP` は通す（3 通り）、データの行の `paramstring` の要求（3 通り）、ソースの行の検査とライブラリの例外の順序。(n) のマクロのテストは、この直し方に合わせて置き換えた。
* `tests/assembler/boundaries.test.ts`（4 件増えた）: `asm80-adapter.ts` からの `@asm80/core/parseLine.js` は許し、パッケージの中のほかのファイル（`preprocessor.js`、`.js` の無い `parseLine`）と、ほかのファイルからの `parseLine.js` は違反にする。
* `tests/assembler/asm80-adapter.test.ts`・`tests/assembler/stage2a-rereview3-adapter.test.ts`: エラーの文を新しい文に、マクロの引数の `DUP` の行を呼び出しの行に、データだけのマクロをエラーに直した（件数は同じ）。
* テスト: 157 ファイル・6,634 件が通る（122 件増えた。macOS では 1 件を飛ばす）。型検査・lint・ビルド・`check:dist`: 問題なし。
* 変異 22 通り（印の行の見分け方 3、全体の `DUP` 4、出力の行の `DUP` 3、入れ子の呼び出し 3、ソースの行の検査 3、データの行の `paramstring` 1、`(IX+d)` の形 3、決めた書き方 2）のうち 21 通りに、テストが気づいた。気づかなかった 1 通り（どの名前もマクロとして答える表を、空の表にする）は、結果の変わらない変異。空の表でも、`parseLine` はコロンの無いラベルとして行の写しを読み直すだけで、渡した行の `paramstring` は 1 度目に読んだまま残る。表は、その読み直しと、そこで例外を投げる道を通らないためのもの。

**ブラウザでの確かめ**（Chrome、組み立てたもの（`vite preview`））: 本体が `BIT %%1,%%2` のマクロを、URL で渡したソースの 5 行目で `M1 7,1 DUP (2,A)` と呼ぶと、「行 5 DUP is supported only as the entire operand list of DB or DW」になり（呼び出しの行に印が付く）、ボードのプログラムは変わらない。5 行目を `DB 5,2 DUP (3)` にしても、同じ行の同じエラー。`DB 2 DUP (1,2)` にすると `01 02 01 02` が載る。`M1 7,A` にすると `CB 7F`（`BIT 7,A`。行 2）が載り、そこで `M1 7,1 DUP (2,A)` に戻すと、エラーになってボードのプログラム（`CB 7F`）は変わらない。コンソールは、読み取りを始めた後の最後のアセンブル（エラーになる場合）で、エラーが無い（それより前の分は見ていない）。後片付け: 作ったタブを閉じ、`vite preview` を止めた（`localStorage` は空のまま）。

**要件との関係**: (m) と同じく、受け付ける書き方の範囲が変わっただけで、要件の文を変える必要は無い（Gemini に伝えることは無い）。

**(p) 再レビュー（5 回目）: アセンブラで直したもの**

`c27f72d`（(o) の対応を入れた時点）で、Codex の再レビューを 2 つの単位で受けた（2026-12-16）。単位は (o) と同じで、命令の照合（`instruction-check.ts`）と、アダプタ・設計書。Codex の判定では、前回の 13 件の再現の入力は、どれも直っている。ただし、直し方（ソースの行を `parseLine` で読み直す）が、ライブラリの読み方の一部（展開した後の読み直し、`&lt;` の変換）を写せていなかった。命令の照合には指摘が無い。プリセット 10 本・BASIC の ROM のバイト列と開始アドレスは前と同じ。新しい指摘は、単位 1 が Major 3・Minor 5、単位 2 が Major 2・Minor 4 で、Critical は無い。2 つの単位の指摘は重なるので、まとめて 8 件にした。Codex が出したテストは 34 件（単位 1: 18 件、単位 2: 16 件）で、`c27f72d` では 22 件（単位 1: 14 件、単位 2: 8 件）が失敗した（Codex が書いたままの期待で。下の「決めたこと」の 3 か所の期待を変えた後は、24 件（単位 2 が 10 件）。S2a-12 (q) の再レビューで Codex が数えた）。

| # | 指摘 | 重要度 | 対応 | 節 |
| :- | :--- | :--- | :--- | :--- |
| 1 | 単位 1 の M-1・単位 2 の M-1: 引数を入れた本体の行がコロンの無いラベルの行になると、ライブラリは置き換えた後で読み直すので、`DUP` が出力の行から消え、ソースの行にも無い（本体 `L %%1` のマクロを `M1 {1 DUP (DB 3),9}` と呼ぶと `03` が通る。本体 `L %%1` が入れ子の呼び出しになる `M1 {1 DUP (M2 2,A),9}` では、印の行からも消える） | Major → Minor（`{…}` で包んだ引数を、コロンの無いラベルの行に入れないと起きない） | ライブラリが行を読むその場（Z80 の CPU の `parseOpcode`）で見る（下） | P2-5.1、P2-5.3 |
| 2 | 単位 1 の M-2: `compile` は、行を読む前に `&lt;`・`&gt;` を `<`・`>` に変える（行の最初の 1 つ）。ソースの行の読み直しはそれをしないので、`&lt;` の `;` をコメントの始まりと読み、マクロを使わない行でも `DUP` を見逃す（`L 5&lt;1,1 DUP (DB 3),9` → `03`） | Major → Minor（`&lt;` と書かないと起きない） | 同じ（ライブラリが読んだ文そのものを見る） | P2-5.3 |
| 3 | 単位 1 の M-3・単位 2 の M-2: ソースの行の読み直しが、使わないマクロの本体の `DUP` まで実際に展開する（`DB 5,100000 DUP (3)` で 10 万個の値を作る） | Major → Minor（そう書かないと起きない。測った時間は 10 ms ほど） | 読み直しをやめた。使わないマクロの本体は、ライブラリが行として読まないので、見ない | P2-5.1、P2-5.3 |
| 4 | 単位 1 の m-1・単位 2 の m-1: `.ERROR "1 DUP (2)"` を誤ってエラーにする（ライブラリは `.ERROR` の `paramstring` だけ、記号を元の文字列に戻す） | Minor → Minor | 出力の行の検査で、`.ERROR` の行を見ない | P2-5.3 |
| 5 | 単位 1 の m-2・単位 2 の m-2: 本体 `DB %%1 DUP (3)` のマクロを `M1 2` と呼ぶと、ライブラリは `03 03` と正しく展開するのに、ソースの本体の行を誤ってエラーにする | Minor → Minor | 使わない（引数を入れる前の）本体の行は見ない。引数を入れた後の行は、出力の行で見る | P2-5.3 |
| 6 | 単位 1 の m-3・単位 2 の m-3: 本体が空の内側のマクロに `DUP` を渡すと、エラーが外側の本体の次の行を指す | Minor → Minor | 呼び出しを読むその場で見るので、外側の本体の呼び出しの行を指す（下の「決めたこと」） | P2-5.3 |
| 7 | 単位 1 の m-4: 使わないマクロの本体にとても長い定数があると、`parseLine` が `paramstring` を書く前に例外（`RangeError`）を投げ、`DUP` を見逃す | Minor → Minor | 読み直しをやめた（ライブラリ自身が読む行だけを見る。ライブラリが投げれば、そのエラー） | P2-5.3 |
| 8 | 単位 1 の m-5・単位 2 の m-4: 設計書・型宣言・コメントの誤り（`parseLine` は名前を読んだところで返らず、`DUP` の置き換えまで進む。`macro` は、本体の最初の行が入れ子の呼び出しなら外側の本体の行まで残る。続けた呼び出しと入れ子は、同じ並びになるとは限らない。`.REPT` の見出しは、プリプロセッサが式として読む。出力の行で見つけた `DUP` は、出力の順で、ほかのエラーと並ぶ） | Minor → Minor | P2-5.1・P2-5.3・P2-9・(o) を直した。型宣言から `parseLine.js` を除いた | P2-5.1、P2-5.3、P2-9 |

**直し方**

* **ライブラリが行を読むその場で見る**: パッケージの入口の `asm.cpus` から Z80 の CPU（名前の大文字・小文字は問わない。S2a-12 (q) で、`parseOpcode` のあるものに限った）を取り出し、`parseOpcode` だけを差し替えたもの（`Object.create`。プロトタイプは元の CPU なので、`endian` などはそのまま読める）を、名前の代わりに `compile` の `assembler` に渡す。差し替えた `parseOpcode` は、渡された行の `opcode` と `paramstring` に、今までと同じ決まり（ライブラリと同じ正規表現が当たり、`DB`・`DW` の全体の `DUP` でない）を当て、当たればその行の行番号を記録してから、元の `parseOpcode` に同じ `this` と引数で任せる（答えも例外もそのまま）。ライブラリは、命令の行・マクロの呼び出し・コロンの無いラベルの行を、マクロの表を探す前、読み直す前に `parseOpcode` に渡すので、1・2・6 も、ライブラリが展開した後の行で見つかる。包んだものは、アセンブルのたびに作る（見つけた行を持ち越さない）。`asm.cpus` に Z80 の CPU が無ければ、`compile` を呼ばずに「Unexpected assembler output: the library has no Z80 CPU」。
* **出力の行で見る**: データの行は `parseOpcode` に渡らないので、今までどおり出力の各行の `paramstring` を見る（命令でない行、`ORG` の行、飛ばす行も）。`.ERROR` の行は見ない（4）。
* **順序**: ライブラリの例外 → `DUP`（その場と出力の行で見つけた行のうち、行番号のいちばん小さい行。どれにも行番号が無ければ行不明）→ ほかのエラー（出力の順）。
* **やめたもの**: ソースの行の読み直し（`parseLine`）、命令を知らない CPU とどの名前もマクロとして答える表、印の行の見分け方と入れ子の呼び出しの行番号の決め方。パッケージの中のファイル `parseLine.js` は import しなくなったので、境界は (n) までの決まり（パッケージの入口だけ）に戻した。型宣言は、`parseLine.js` を除き、入口の `asm` を足した（`cpus` だけを使う。形はアダプタが実行時に確かめる）。

**決めたこと**（Codex の期待と違うものを含む）

* 使わないマクロの本体と、`.MACRO`・`.REPT` の見出しの行の `DUP` は見ない。ライブラリが行として読まない行で、使わない本体は出力を変えない。`.REPT` の見出しの `DUP` は、ライブラリが回数の式として読み、黙って値を消すことがある（`.REPT 5,1 DUP (2)` → 5 回。`.REPT 1 DUP (2)` はライブラリのエラー）が、見出しを読むのはプリプロセッサで、`parseOpcode` にも出力の行にも現れないので、受け付ける範囲の外とした（P2-5.3）。
* `DUP` のエラーは、出力の行で見つけたものも含めて、ほかのエラーより先にし、行番号のいちばん小さい行を指す。そのため、Codex のテストのうち、展開した後の `DUP` と命令の照合のエラーの順序のテストは、期待を `DUP` のエラー（行 3）に変えた。
* 本体が空の内側のマクロに `DUP` を渡したとき（6）は、外側の本体の、内側を呼ぶ行（行 4）を指す。Codex の期待は行不明だったが、ライブラリがその呼び出しを読んだ行なので、その行にした（テストの期待を変えた）。
* `.ERROR` の行は、出力の行の検査から除く（4）。`.ERROR 1 DUP (3)`（引用符の外）を `.IF 0` で飛ばす場合も通す（Codex の期待はエラーだったが、`.ERROR` は飛ばさなければライブラリのエラーになり、飛ばせば何も出力しないので、テストの期待を `00` に変えた）。
* (o) の確かめの入力 30 件のうち 5 番（`.REPT` の本体の `DUP`）は、行 6（`.ENDM` の行）を指す（ライブラリが本体の行に付ける行番号。(o) はソースの本体の行を指していた）。
* パッケージの中のファイルは import しない（`asm.cpus` はパッケージの入口が出している）。版を上げて `parseOpcode` の呼ばれ方が変わったら、前提のテスト（下）が落ちる。

**変わる動き**: 今までエラーで、通るもの: 使わないマクロの本体の `DUP`、本体 `DB %%1 DUP (3)` のマクロを回数の引数で呼ぶもの（`M1 2` → `03 03`）、`.ERROR "1 DUP (2)"`（`.IF 0` で飛ばすもの）、`.REPT` の見出しの `DUP`（`.REPT 5,1 DUP (2)`）。今まで通っていて、エラーになるもの: 引数を入れた本体の行がコロンの無いラベルの行になって消える `DUP`（`M1 {1 DUP (DB 3),9}` など）、`&lt;`・`&gt;` を含む行の `DUP`。行が変わるもの: `.REPT` の本体の `DUP`（`.ENDM` の行）、本体が空の内側のマクロに渡した `DUP`（外側の本体の呼び出しの行）、出力の行で見つけた `DUP` とほかのエラーが両方あるとき（`DUP` の行）。全サンプル・プリセット・BASIC の ROM のバイト列は変わらない（テストが通る）。

テスト（アセンブラ）:

* `tests/assembler/stage2a-rereview5-adapter.test.ts`（新規。18 件）・`tests/assembler/stage2a-rereview5-check.test.ts`（新規。16 件）: Codex のテスト 34 件を、名前をこのリポジトリに合わせて入れた。上の「決めたこと」の 3 か所（順序、空の内側のマクロ、`.ERROR 1 DUP (3)`）は、期待を変えた。
* `tests/assembler/asm80-adapter-defensive.test.ts`（3 件増えた）: ライブラリの差し替えに `asm.cpus`（Z80 の CPU のほかの CPU も）を足し、差し替えた `compile` が、渡された CPU の `parseOpcode` に行を渡せるようにした。Z80 の CPU を包んだものを渡す（プロトタイプ、呼ぶたびに作る）、Z80 の CPU が無い 4 通り（`compile` を呼ばない）、小文字の `z80`、その場で見る `DUP`（エラーになる、元の `parseOpcode` に同じ `this`・引数で任せて答えと例外をそのまま返す、ライブラリの例外が先、置き換わらない 5 通りは通す、オブジェクトでない行と名前の無い行、`DB`・`DW` の全体の `DUP` は通す、その場と出力の行で行番号のいちばん小さい行、行番号の無い行、ほかのエラーより先（3 通り）、前のアセンブルの行を持ち越さない）、出力の行（`.ERROR` は見ない、オブジェクトでない行があっても `DUP` が先）。(o) の、ソースの行の読み直しと印の行のテストは除いた。
* `tests/assembler/asm80-library.test.ts`（2 件減った）: (o) の `parseLine` のテストと印の行の形のテストを、CPU の `parseOpcode` の前提のテストに置き換えた。入口の `asm.cpus` の Z80 を包んで渡しても、名前で渡したときと同じバイト列になる。`parseOpcode` に最初に渡る `DUP` の行と文（マクロの呼び出し、コロンの無いラベルの行、展開した後のコロンの無いラベルの行、入れ子の読み直し、本体が空の入れ子、`.IF 0` の中の呼び出し、`.REPT`、`&lt;` の 8 通り）。データの行は `parseOpcode` に渡らない。2 パス目に読み直す命令の行にも、行番号と置き換える前の `paramstring` がある（S2a-12 (q) で直した。2 パス目ではなく、1 パス目（`pass1`）の繰り返し）。出力の行の `paramstring`（`.ERROR` だけは元の文字列）。使わないマクロの本体は読まない。`{…}`・定数・コメント・`M1DUP` は、渡る `paramstring` でも式に当たらない。
* `tests/assembler/boundaries.test.ts`（1 件減った）: `asm80-adapter.ts` からも、パッケージの中のファイル（`parseLine.js`・`preprocessor.js`・`cpu/z80.js`）は違反にした。
* `tests/assembler/stage2a-rereview4-dup.test.ts`: 5 番の行を 6 にした（件数は同じ）。`tests/assembler/stage2a-rereview4-check.test.ts`・`tests/assembler/stage2a-rereview4-adapter.test.ts`: 見つけ方が変わったことをファイルの頭の注に書いた（期待は同じ）。
* テスト: 159 ファイル・6,669 件が通る（34 件増えた。macOS では 1 件を飛ばす）。型検査・lint・ビルド・`check:dist`: 問題なし。
* 変異 18 通り（その場で見る 7、`compile` への渡し方 2、行番号の選び方 3、出力の行 3、Z80 の CPU の探し方 3）のすべてに、テストが気づいた。その場で見る 7 通りは、記録しない、`DUP` の式だけを見る、行番号を捨てる、元の `parseOpcode` に任せない、引数の 2 つ目から先を渡さない、プロトタイプを付けない、名前を見ない。`compile` への渡し方は、名前を渡す、見つけた行を呼ぶたびに作らない。行番号の選び方は、いちばん大きい行、最初に見つけた行、行番号の無い行が 1 つでもあれば行不明。出力の行は、`.ERROR` を除かない、出力の行を見ない、その場で見つけた行を無視する。Z80 の CPU の探し方は、大文字・小文字を区別する、`parseOpcode` を確かめない、最初の CPU を使う。

**ブラウザでの確かめ**（Chrome、組み立てたもの（`vite preview`））: 本体が `L %%1` のマクロを、URL で渡したソースの 5 行目で `M1 {1 DUP (DB 3),9}` と呼ぶと、「行 2 DUP is supported only as the entire operand list of DB or DW」になり（本体の行に印が付く）、ボードのプログラムは変わらない（`c27f72d` では `03` が通った）。本体が `DB %%1 DUP (3)` のマクロを `M1 2` と呼ぶと、`00`（`NOP`。行 4）と `03 03`（`DB 0x03,0x03`。行 2）が載る（`c27f72d` では本体の行のエラー）。コンソールは、読み取りを始めた後のアセンブル（2 回）で、エラーが無い。後片付け: 作ったタブを閉じ、`vite preview` を止めた（`localStorage` は空のまま）。

**要件との関係**: (m) と同じく、受け付ける書き方の範囲が変わっただけで、要件の文を変える必要は無い（Gemini に伝えることは無い）。

**(q) 再レビュー（6 回目）: アセンブラで直したもの**

`5094175`（(p) の対応を入れた時点）で、Codex の再レビューを 2 つの単位で受けた（2026-12-16）。単位は、アダプタの `DUP` の検査（`asm80-adapter.ts`・`asm80-core.d.ts`）と、外から見た動き・設計書。Codex の判定では、(p) の 8 件はどれも直っている（前回の再現の入力を、本物のライブラリと新旧のアダプタで確かめた）。新しいすり抜けと、誤って拒む書き方は見つからなかった（組み合わせた入力を 30 通りほど）。プリセット 10 本・BASIC の ROM のバイト列と開始アドレスは前と同じ。(p) のテストの件数（34 件増えて 6,669 件）と変異の内訳（18 通り）も、リポジトリと合っていた。新しい指摘は、単位 1 が Major 1・Minor 2、単位 2 が Major 1・Minor 1 で、Critical は無い。重なるものをまとめて 3 件にした。Codex が出したテストは 16 件（単位 1: 6 件、単位 2: 10 件）で、`5094175` では 4 件（単位 1: 3 件、単位 2: 1 件）が失敗した。

| # | 指摘 | 重要度 | 対応 | 節 |
| :- | :--- | :--- | :--- | :--- |
| 1 | 単位 1 の M-1・単位 2 の M-1: 同じ `DUP` の誤りを大量に見つけると、`assemble()` が例外（`RangeError: Maximum call stack size exceeded`）で終わる（`.REPT 30000` の本体の `BIT 1 DUP (2,A)`、`.REPT 32768` の本体の `INC 1 DUP (A)`。ライブラリは `CB 57` を 3 万回、`3C` を 32,768 回出力する）。見つけた行番号を全部配列に貯め、`Math.min(...lines)` に渡していた。命令の行は 1 行につき 5 回 `parseOpcode` に渡るので、18 万件ほどになり、引数の数の上限を超える。`c27f72d` では正しく `DUP` のエラーを返していた（(p) で入った回帰）。`assemble()` は reject しない約束（`types.ts`）なので、UI には何も表示されない | Major → Major（入力はまれだが、(p) で入った回帰で、アダプタの約束を破る） | 行番号を貯めず、見つけたかと、いちばん小さい行番号だけを、その都度覚える | P2-5.3 |
| 2 | 単位 1 の m-1: Z80 の CPU を、名前だけで最初の 1 つに決めてから `parseOpcode` を確かめるので、名前が Z80 で `parseOpcode` の無いものが先にあると、後ろの使える Z80 を使わずに「the library has no Z80 CPU」になる（今のライブラリでは Z80 は 1 つだけで、起きない）。誤りを集めるモードで取り直す処理は CPU の名前を渡すので、ライブラリが別の CPU を選びうる | Minor → Minor | 探す条件に `parseOpcode` があることを入れた。取り直しにも、同じ Z80 の CPU（包まない）を渡す | P2-5.1、P2-5.3 |
| 3 | 単位 1 の m-2・単位 2 の m-1: 設計書（P2-5.1、(p) のテストの項）とテストの名前が、命令の行をもう一度読むのを「2 パス目」と書いている。実際は、読んだ後の 1 パス目（`pass1`）の繰り返しで、命令の行は計 5 回渡る（`pass2` では渡らない。S2a-12 (r) で足した: `.IF` で飛ばす行は、最初に読む 1 回だけ） | Minor → Minor | 設計書とテストの名前を直し、同じ誤りを何度も見ることと、1 の覚え方をつなげて書いた | P2-5.1、P2-5.3 |

**直し方**

* **覚え方**: `DupFinding`（`found` と `line`）を、アセンブルのたびに作る。`parseOpcode` を包んだもの（`watchDup`）と、出力の行の検査（`readCompileResult`。受け取ったものを写してから足す）が、`recordDup` で覚える。`recordDup` は `found` を立て、行番号があって、今まで覚えた行番号が無いか、それより小さければ置き換える。行番号の無いものは、覚えた行番号を消さない。決まり（行番号のいちばん小さい行。どれにも行番号が無ければ行不明。ライブラリの例外が先。前のアセンブルから持ち越さない）は (p) のまま。覚えるものは、見つけた数によらず 2 つだけ。
* **Z80 の CPU の選び方**: `findZ80` は、名前が大文字・小文字を問わず `Z80` で、`parseOpcode` が関数の、最初のもの（ライブラリが名前で引くときと同じく、最初のもの）。
* **取り直し**: `diagnoseRelaxed` は、CPU の名前の代わりに、通常のモードで使った Z80 の CPU（包まない。`DUP` は見ない）を受け取って渡す。CPU の名前の定数（`CPU_NAME`）は使わなくなったので消した。

**決めたこと**

* アダプタの全体を `try`/`catch` で包み、思わぬ例外をエラーの結果に変える守りは足さない。原因（引数の数）を直し、ほかに引数を広げて渡す所（`Math.min(...)`・`push(...)` など）が `src/assembler/` と `src/core/` に無いことを確かめた。Codex のテストも、例外をエラーに変えるだけでは通らない（いちばん小さい行番号を求める）。
* 使える Z80 が 2 つ以上あれば、最初のもの。
* Codex のテストは、期待を変えずに入れた。大量の `.REPT` のテストは、本物のライブラリで 1 本 0.2 秒ほど（3 万命令）なので、そのまま残した。

**変わる動き**: 同じ `DUP` の誤りを大量に見つける入力（`.REPT 30000` の本体の誤り など）が、例外で終わらずに、`DUP` のエラー（`.ENDM` の行）を返す（`c27f72d` と同じ）。ほかの入力の結果は変わらない（全サンプル・プリセット・BASIC の ROM のバイト列も。テストが通る）。

テスト（アセンブラ）:

* `tests/assembler/stage2a-rereview6-adapter.test.ts`（新規。6 件）・`tests/assembler/stage2a-rereview6-check.test.ts`（新規。10 件）: Codex のテスト 16 件を、名前をこのリポジトリに合わせて入れた（期待は変えていない）。大量の `DUP`（本物のライブラリの `.REPT 30000`・`.REPT 32768`、差し替えた `compile` で 20 万回渡す。`Math.min` に大きな数の引数を渡さないことも確かめる）、不完全な Z80 の後ろの使える Z80、プロトタイプにある `parseOpcode`、出力の順と行番号の順が逆になるマクロ、名前付きの引数・`%%M`・`.word`・大文字小文字、飛ばす `.ERROR` と `.ELSE`、同じ本体を正しい引数と誤った引数で呼ぶ、定数の名前・文字列・コメント、検査の順序（ライブラリの例外、開始アドレス）。
* `tests/assembler/asm80-adapter-defensive.test.ts`（2 件増えた）: 取り直しに同じ Z80 の CPU（包まない）を渡す（今までのテストの期待を、CPU の名前から変えた）、Z80 の名前の CPU が 2 つ以上のとき（`parseOpcode` の無いもの・関数でないものを飛ばし、取り直しにも同じものを使う。使えるものが 2 つなら最初のもの）、行番号のある行の後に行番号の無い行を見ても、覚えた行番号が消えない。
* `tests/assembler/asm80-library.test.ts`: 「2 パス目」としていたテストの名前とコメントを、1 パス目の繰り返しに直した（件数は同じ）。
* `5094175` のアダプタでは、新しいテストのうち 6 件（Codex の 4 件と、取り直しの 2 件）が失敗する。（S2a-12 (r) で直した。正しくは、新しく足したテストの 6 件（Codex の 4 件と、Z80 の名前の CPU が 2 つ以上のときの 2 件）と、期待を変えた取り直しのテスト 1 件の、計 7 件。数えたのが、使える Z80 が 2 つのときのテストを足す前だった）
* テスト: 161 ファイル・6,687 件が通る（18 件増えた。macOS では 1 件を飛ばす）。型検査・lint・ビルド・`check:dist`: 問題なし。
* 変異 19 通り（覚え方 5、その場で見る 4、出力の行 3、エラーの行 1、`assemble` 1、Z80 の CPU の探し方 3、取り直し 2）のすべてに、テストが気づいた。はじめは 2 通り（行番号の無いものが覚えた行番号を消す、使える Z80 のうち最後のものを使う）に気づかなかったので、上の defensive のテストを足した。

**ブラウザでの確かめ**（Chrome、組み立てたもの（`vite preview`））: URL で渡した `.REPT 30000`・`BIT 1 DUP (2,A)`・`.ENDM` をアセンブルすると、「行 3 DUP is supported only as the entire operand list of DB or DW」になり（`.ENDM` の行に印が付く）、ボードのプログラムは変わらない。コンソールにエラーは無い（`5094175` では、アダプタが例外で終わる。Codex の確かめ）。取り直し: `JR L`・`DS 200`・`L: NOP` は「行 1 Target is out of relative jump reach」（誤りを集めるモードで取り直した理由と行番号）。このときコンソールに出るエラー 1 件は、ライブラリ自身が汎用のメッセージにする前に出すもの（`asm.js` の `console.error`。P2-5.1 の「理由はライブラリがコンソールに出すだけ」）。後片付け: 作ったタブを閉じ、`vite preview` を止めた（`localStorage` は空のまま）。

**要件との関係**: (m) と同じく、要件の文を変える必要は無い（Gemini に伝えることは無い）。

**(r) 再レビュー（7 回目）: アセンブラで直したもの**

`0158aab`（(q) の対応を入れた時点）で、Codex の再レビューを 2 つの単位で受けた（2026-12-16）。単位は (q) と同じ。Codex の判定では、(q) の 3 件はどれも直っていて、(q) の変更による回帰は無い。前回の再現の入力（大量の `.REPT`、不完全な Z80 が先にある CPU の一覧）を、本物のライブラリと新旧のアダプタで確かめた。変形した大きな入力（`.REPT` の入れ子、行番号の大小が混ざる、64KB の前後、正しい `DUP` と誤った `DUP` の混在）でも、`assemble()` は reject せず、P2-5.3 の順序どおりの 1 件を返す。取り直し（届かない相対ジャンプ、範囲外のインデックス変位）の結果は、CPU を名前で渡しても、オブジェクトで渡しても同じ。新しいすり抜けと、誤って拒む書き方は見つからなかった。(q) のテストの件数（18 件増えて 6,687 件）と変異の内訳（19 通り）も、リポジトリと合っていた。新しい指摘は、単位 1 が Major 1・Minor 2、単位 2 が Minor 3 で、Critical は無い。どれも (q) で入ったものではない。重なるものをまとめて 4 件にした。Codex が出したテストは 13 件（単位 1: 7 件、単位 2: 6 件）。

| # | 指摘 | 重要度 | 対応 | 節 |
| :- | :--- | :--- | :--- | :--- |
| 1 | 単位 1 の M-1・単位 2 の m-3: 被演算子に何千桁もの数字を書くと、`DUP` を探す正規表現（ライブラリと同じ `[0-9]+\s*DUP\s*\(.*\)`）が数字の途中から何度も試すので、時間が桁数の 2 乗で伸びる（先頭に 0 を 16,000 個付けた `BIT 0…01,A` で、アダプタ 0.9 秒、ライブラリだけで 0.4 秒。`LD A,0…01` でも同じ）。アダプタは同じ判定を 1 行につき何度も（`parseOpcode` の 5 回と出力の行で）行うので、ライブラリの 2 倍以上になる。(k) からあったもの | Major（単位 1）・Minor（単位 2）→ Minor（そう書かないと起きない。ライブラリ自身も同じだけかかる） | 判定の式の数字を 1 桁（`[0-9]`）にした。ライブラリの時間は残るので、P2-5.1 の表に「許容する」として足した | P2-5.1、P2-5.3 |
| 2 | 単位 1 の m-2・単位 2 の m-2: 「命令の行は 1 行につき 5 回渡る」は、`.IF` で飛ばす行には当てはまらない（`pass1` が `ifskip` の行を飛ばすので、最初に読む 1 回だけ）。最初の 1 回で見つけるので、動きは正しい | Minor → Minor | P2-5.1・P2-5.3・(q)・コードのコメントに書き足した | P2-5.1、P2-5.3 |
| 3 | 単位 2 の m-1: (q) の「`5094175` では新しいテストのうち 6 件（Codex の 4 件と、取り直しの 2 件）が失敗する」の内訳が違う。正しくは、新しく足したテストの 6 件（Codex の 4 件と、Z80 の名前の CPU が 2 つ以上のときの 2 件）と、期待を変えた取り直しのテスト 1 件の、計 7 件 | Minor → Minor | (q) に注を足した（数えたのが、使える Z80 が 2 つのときのテストを足す前だった） | — |
| 4 | 単位 1 の m-1: CPU の一覧に、`parseOpcode` を読むと例外を投げるもの（ゲッター・`Proxy`）があると、`findZ80` が `compile` の `try` の外で投げ、`assemble()` が reject する（今のライブラリでは起きない） | Minor → Minor | 直さない（下の「決めたこと」）。P2-5.3 に書いた | P2-5.3 |

**直し方**

* **`DUP` の式**: `DUP_PATTERN` を `/[0-9]\s*DUP\s*\(.*\)/i` にした。ライブラリの式（`parseLine.js` の `/([0-9]+)\s*DUP\s*\((.*)\)/i`）は、回数を取り出すために数字を `[0-9]+` と書く。アダプタは当たるかどうかだけを見るので、数字は 1 桁で足りる。当たる文は同じ（`[0-9]+` で当たる文は、その最後の数字から `[0-9]` でも当たり、逆も同じ）で、数字の途中から何度も試すことが無い。`isWholeDup` の先頭の式（`^\s*[0-9]+\s*DUP\s*\(`）は、行の先頭だけを試すので、そのままにした。
* **測った時間**（Node.js。先頭に 0 を付けた数字のビット番号の `BIT` の 1 行。アダプタの時間は、アダプタの中のライブラリの時間を含む）:

| 0 の数 | ライブラリだけ（前） | アダプタ（前、`[0-9]+`） | ライブラリだけ（今） | アダプタ（今、`[0-9]`） |
| ---: | ---: | ---: | ---: | ---: |
| 4,000 | 18 ms | 61 ms | 23 ms | 26 ms |
| 8,000 | 86 ms | 228 ms | 98 ms | 97 ms |
| 16,000 | 377 ms | 879 ms | 389 ms | 374 ms |

* **コメントと設計書**: 2 と 3 のとおり。

**決めたこと**

* 読むと例外を投げる CPU（ゲッター・`Proxy`）は守らない。`assemble()` が reject しない約束（`types.ts`）は、ソースの誤りについてのもの。ライブラリの CPU は、そのまま読める普通のオブジェクトという前提で、形（配列でない、名前が文字列でない、`parseOpcode` が関数でない）は今までどおり確かめる。Codex も「見送るのも妥当」としていた。そのため、Codex のテストのうち、この 2 件は入れなかった。
* `DUP` の文字が無いときに正規表現を飛ばす案（Codex の案）は採らなかった。同じ行のどこかに `DUP` があると（`DB 0…05,1 DUP (3)`）、遅いままになる。
* ライブラリ自身の遅さは直せない（ライブラリを変えない）ので、P2-5.1 の表の「許容する」に足した。
* 速さのテストは足さない（CI の速さで結果が変わるため。Codex も時間の制限を付けなかった）。式を前の `[0-9]+` に戻す変異は、結果が変わらないので、テストは気づかない（上の表で測った）。

**変わる動き**: 何千桁もの数字を書いた行のアセンブルが速くなる（アダプタの時間が、ライブラリの時間とほぼ同じになる）。結果（バイト列・エラーの行と文）は変わらない（全サンプル・プリセット・BASIC の ROM のバイト列も。テストが通る）。

テスト（アセンブラ）:

* `tests/assembler/stage2a-rereview7-adapter.test.ts`（新規。21 件）: Codex のテスト（単位 1）のうち 4 件（何千桁もの数字のビット番号、行番号にならない `numline`（12 通り）が前後と出力の行にあっても有効な行を残す、どれも行番号にならなくても `DUP` を見失わない、`relaxed` に CPU の名前とオブジェクトを渡して複数の誤りの順序と行が同じ）。読むと投げる CPU の 2 件は、上のとおり入れなかった。飛ばす命令の 1 件は、単位 2 のテストと重なるので入れなかった。足したもの: `DUP` の式が、ライブラリの式と同じ文に当たること（17 通り。何千桁もの数字の後に `DUP` がある・無い、`0x10 DUP`、小文字、タブ、閉じ括弧の無いもの など。マクロの呼び出しの引数に書き、ライブラリの式が当たるときだけ `DUP` のエラーになる）。
* `tests/assembler/stage2a-rereview7-check.test.ts`（新規。6 件）: Codex のテスト（単位 2）の 6 件（`.IF` で飛ばす命令は `parseOpcode` に 1 回だけ渡り、それでも `DUP` を見つける、`DUP` と取り直しの順序 2 通り、`DB 65536 DUP (1)` で 64KB を使い切る、64KB を超えても `DUP` が先、同じアダプタで同時にアセンブルしても行番号を共有しない）。期待は変えていない。
* `tests/assembler/asm80-library.test.ts`（1 件増えた）: ライブラリの `parseLine.js` に、`DUP` を展開する式 `/([0-9]+)\s*DUP\s*\((.*)\)/i` が 1 つだけあること（版を上げて式が変わったら、アダプタの式を見直す）。
* `0158aab` のアダプタでも、新しいテストはすべて通る（直したのは速さとコメント・設計書で、結果は変わらない）。
* テスト: 163 ファイル・6,715 件が通る（28 件増えた。macOS では 1 件を飛ばす）。型検査・lint・ビルド・`check:dist`: 問題なし。
* 変異 7 通り（`DUP` の式: 数字を `[1-9]` にする、`DUP` の前の空白を許さない、括弧を求めない、閉じ括弧を求めない、大文字・小文字を区別する、数字を求めない、ライブラリと同じ `[0-9]+` に戻す）のうち 6 通りに、テストが気づいた。気づかなかった 1 通り（`[0-9]+` に戻す）は、結果の変わらない変異（速さだけが変わる。上の表）。

**ブラウザでの確かめ**（Chrome、組み立てたもの（`vite preview`））: URL で渡した、先頭に 0 を 16,000 個付けた `BIT 0…01,A` をアセンブルすると、0.3 秒ほど（Assemble を押してから逆アセンブルの表に出るまで）で `CB 4F`（`BIT 1,A`。行 1）が載る。`.IF 0`・`INC 1 DUP (A)`・`.ENDIF`・`NOP` は、「行 2 DUP is supported only as the entire operand list of DB or DW」になり（飛ばす行に印が付く）、ボードのプログラムは変わらない。コンソールにエラーは無い。後片付け: 作ったタブを閉じ、`vite preview` を止めた（`localStorage` は空のまま）。

**要件との関係**: (m) と同じく、要件の文を変える必要は無い（Gemini に伝えることは無い）。

### S2a-13. 要件書への反映（Gemini の答え）

引き継ぎ（`docs/gemini-handoff-stage2b.md`）への Gemini の答え（2026-12-16）を受けて、次のことをした。

* **要件書の文と実装の違い（引き継ぎの 2 節、2 件）**: Gemini の答えの文のまま、`requirements.md` に入れた（Gemini が「反映した」とした文が、届いたファイルには入っていなかったため。S2a-10 の 1 と同じ）。
  * 3.1 の `src/assembler/`: アダプタが出力のバイト列を CPU の命令の表で読み直してソースと照合し、黙って違うバイト列になる誤った書き方をエラーにすること（受け付けない書き方の一覧は、この設計書の P2-5.1・P2-5.3 と S2a-12）。
  * Stage 2a の前文: 変えない範囲は `src/core/cpu/` だけとし、`src/core/describe-value.ts` などの例外の文の守りと、`src/assembler/` の照合の強化を含める。
* **設計で決めた細部（引き継ぎの 3 節、11 件）**: Gemini がすべて承認した。要件書には書かず、この節（S2a-10・S2a-11）を正とする。
* **README（日英）の「アセンブラの注意点」**（Gemini の依頼）: 照合でエラーになる書き方のうち、利用者が書きそうなものを、正しい書き方と並べた表（ビット番号、`DUP` の位置、式の `RST`・`IM`、括弧で囲んだ即値、括弧の無いポート）と、括弧・空の変位・レジスタと同じ名前の定数の 1 文。表の 8 通りが通り、書けないとした 17 通り（マクロの引数の `DUP` と `HL EQU 42` の `LD A,( HL )` を含む）がエラーになることを、本物のライブラリとアダプタで確かめた（一時的なテストで。残していない。同じことは S2a-12 のテストが押さえている）。

### S2a-14. v1.1.0

Gemini の勧め（Stage 2b の前に、Stage 2a までを版として区切る）を、利用者が決めた（2026-12-16）。

* `package.json`・`package-lock.json` の `version` を `1.1.0` にした（版を確かめるテストも）。
* 注釈付きのタグ `v1.1.0` と、GitHub のリリース「v1.1.0 — 履歴の検索とウォッチポイント」を作る。リリースの文は、v1.0.0 と同じく日本語と英語で書き、利用者が読んでから作る。
* **公開**（2026-12-16）: `main` を push し（`c6b4b43..c302041`）、`c302041` に注釈付きのタグ `v1.1.0` を付けて push し、リリース「v1.1.0 — 履歴の検索とウォッチポイント」を作った（日本語と英語。利用者が読んでから）。push で走った `deploy.yml`（型検査・lint・テスト・ビルド・`dist` の確かめ）は通り、公開したサイト（`https://rex0220.github.io/z80-lens/`）は応答する。
* 公開の前に手元で確かめたこと: 型検査・lint・ビルド・`check:dist` は問題なし。テストは 163 ファイルで、6,714 件が通り、1 件を飛ばす（合わせて 6,715 件）。
* **件数の訂正**: S2a-12 の (p)・(q)・(r) の件数（6,669 件・6,687 件・6,715 件）は、飛ばす 1 件を含む合計（vitest の表示の括弧の中の数）だった。通る件数は 6,668 件・6,686 件・6,714 件（(o) までは、通る件数で数えていた。(p) の「34 件増えた」は正しい）。引き継ぎ（`docs/gemini-handoff-stage2b.md` の 1 節）の「6,715 件が通る（ほかに 1 件を飛ばす）」も同じ誤りで、正しくは「6,714 件が通り、1 件を飛ばす」。Stage 2a の前の 5,820 件（ほかに 1 件を飛ばす。要件書の 5,821 件は合計）は正しい。

---

## Stage 2b: CPU データフロー可視化 & 命令解説

**状況: 実装完了・Codex レビュー済み（2026-12-17。設計の合意は 2026-12-16。指摘への対応は S2b-12）。** 要件は、`requirements.md` の「Stage 2b」の節（引き継ぎ `docs/gemini-handoff-stage2b.md` への Gemini の答え。Gemini が「追記した」とした節が届いたファイルに無かったので、答えの文のまま入れた。S2a-13 と同じ）。合意の後、S2b-9 のステップ 0 から実装し、1 ステップを 1 コミットにする。記録は S2b-11 に書く。Stage の最後に Codex のレビューを受けた（S2b-12）。

### S2b-1. 範囲

| # | 作るもの | 完了の条件 |
| :--- | :--- | :--- |
| 1 | 解析層 `src/explain/` | 今の状態へ着いたステップ（`lastStep`）と今の CPU の状態から、言語によらない構造化データ（`StepExplanation`）を作る。命令の表のすべての並びで、解析の答えと実際の実行の記録が食い違わないことを、テストで確かめる（S2b-3 (e)） |
| 2 | 命令解説バー | 実行コントロールの下に、命令の意味・実際の値の式・フラグの理由・T ステートを出す。割り込みの受け付け・停止中の 1 サイクル・未実装の並びも説明する。既定で開き、折りたためる |
| 3 | Instruction Flow 図 | 自作の SVG。固定の箱と、関わった箱・値の動きの矢印（値・番地つき）。既定で閉じ、開閉を `localStorage` に覚える。単発の移動のときだけ控えめに動く（`prefers-reduced-motion` で止める） |
| 4 | 性能と境界 | 連続実行中は解説も図も作らない（毎秒 10 命令以下の速度を除く。S2b-10 の 1）。解説と図を開いたままでも、4 MHz の設定で 4.00 M T-states/s。`src/core/`・`src/assembler/` は変えない |

変える場所: `src/explain/`（新規）、`src/ui/`、`tsconfig.json`（`include` に `src/explain` を足す）、境界のテスト。

### S2b-2. 今の作りとのつながり

* `StepResult`（P3-3）は、値の変わった状態のフィールドすべて（`CPU_STATE_KEYS` の全フィールドが対象）の旧値と新値（`stateChanges`）と、メモリの読み書き・I/O を起きた順に持つ。実行前の状態そのものは持たないが、実行後の状態の各フィールドを `stateChanges` の旧値に戻せば、ちょうど実行前の状態になる。
* 画面のスナップショットは、今の CPU の状態（`cpu`）と、そこへ着いたステップ（`lastStep`）を、同じ時点で持つ。履歴の過去の位置でも同じ（履歴から組み立て直す）。Reset・配置の直後と位置 0 では、`lastStep` が無い。
* 命令の情報（core の `decodeInstruction`・`getInstructionInfo`）は、表のニーモニック（`ADD A,(IX+d)` など）・長さ・即値と変位の位置だけで、意味は持たない。逆アセンブルの文は、記録したバイト列から `disassemble`（assembler の公開 API）で作れる（止まった理由の文と同じ。`messages.ts` の `instructionText`）。
* 演出の合図 `snapshot.effect`（P3-8）は、Step・Step Back・履歴の位置の移動（検索を含む）で 1 命令ぶん動いたときだけ新しい番号になり、連続実行中とその後は undefined。図の動きは、これに乗る。
* 画面の言葉の辞書（`src/ui/i18n/`）は、ほかの層を import しない決まり（S1-3 (a)。境界のテストが守る）。数や名前から文を組み立てるのは `src/ui/model/`（止まった理由の文の `messages.ts` と同じ形）。

### S2b-3. 解析層（`src/explain/`）

**(a) 入口と境界**

```ts
/** 今の状態へ着いたステップを説明する。言語によらないデータを返す。 */
export function explainStep(step: StepResult, after: Readonly<CpuState>): StepExplanation;
```

* `after` は、`step` の直後の状態（スナップショットの `cpu`）。実行前の状態は、`after` と `step.stateChanges` から作る（S2b-2）。
* import してよいのは、`src/core/index.ts` と `src/assembler/index.ts` だけ（要件）。React・DOM・辞書・パッケージは使わない。`tsconfig.json` の `include` に入れ、DOM の型の無い設定で型を検査する（core・assembler と同じ）。
* 公開の入口は `src/explain/index.ts`。UI（と将来の `src/mcp/`）は、ここからだけ import する。
* 純粋な関数で、呼ぶたびに新しいオブジェクトを返す（呼ぶのは、止まっているときと、毎秒 10 命令以下の連続実行中だけなので、使い回さない。S2b-7）。矢印の端の箱（制御部・ALU・フラグ・割り込みの発生元）も、呼ぶたびに新しく作る（返した説明を書き換えられても、次の説明に響かないように。S2b-12）。

**(b) 返す形**（`src/explain/types.ts`。名前はステップ 1 で整えた。S2b-11）

```ts
export interface StepExplanation {
  readonly kind: 'instruction' | 'interrupt' | 'halted' | 'unimplemented';
  /** `step.pc`。命令なら先頭の番地、割り込みの受け付けなら積んだ戻り先。 */
  readonly address: number;
  readonly bytes: readonly number[];
  readonly tStates: number;
  /** `kind` が `'instruction'` のとき: 逆アセンブルの文、表のニーモニック、グループ、命令の名前、分岐。 */
  readonly instruction: InstructionExplanation | undefined;
  /** `kind` が `'interrupt'` のとき: 種類、モード、戻り先、飛び先、データバスの値、停止中だったか。 */
  readonly interrupt: InterruptExplanation | undefined;
  /** 演算・転送の元（場所と値）。 */
  readonly inputs: readonly ValueRead[];
  /** 書き先（場所と、旧値・新値。メモリへの書き込みは、書けたか）。 */
  readonly outputs: readonly ValueWrite[];
  /** 図の矢印。起きた順。 */
  readonly flows: readonly DataFlow[];
  /** S Z H P/V N C のうち、命令が決めたものと、判定・演算に使ったもの。 */
  readonly flags: readonly FlagExplanation[];
}

/** 値のある場所。 */
export type Place =
  | { kind: 'register'; name: RegisterName } // 'A'・'BC'・'IXH'・'SP'・'PC'・'I'・'R'・"AF'" など
  | { kind: 'cpu-state'; name: 'IFF1' | 'IFF2' | 'IM' | 'halted' }
  | { kind: 'memory'; address: number; area: 'rom' | 'ram' | 'unmapped'; source: AddressSource }
  | { kind: 'io'; port: number; device: PortDevice; source: 'immediate' | 'C' }
  | { kind: 'immediate' }; // 命令の中の即値

/** 番地の決め方: レジスタの値（`(IX+d)` は変位も）、命令の中の番地（`(nn)`）、IM 2 の表（`I` とデータバスの値）。 */
export type AddressSource =
  | { kind: 'register'; register: 'BC' | 'DE' | 'HL' | 'SP' | 'IX' | 'IY'; base: number; displacement: number | undefined }
  | { kind: 'immediate' }
  | { kind: 'interrupt-table'; i: number; busValue: number };

export interface DataFlow {
  /** 図の箱: レジスタ、メモリ（番地と領域）、I/O（ポートと機器）、ALU、フラグ、制御部、割り込みの発生元。 */
  readonly from: FlowNode;
  readonly to: FlowNode;
  readonly value: number;
  readonly width: 8 | 16;
  readonly role: 'fetch' | 'transfer' | 'operand' | 'result' | 'condition' | 'jump' | 'stack' | 'vector' | 'exchange';
}

export interface FlagExplanation {
  readonly flag: 'S' | 'Z' | 'H' | 'PV' | 'N' | 'C';
  /** `'set'` は実行後の値（意味から求めた値）、`'used'` は実行前の値。 */
  readonly value: 0 | 1;
  readonly changed: boolean;
  /** `'set'`: 命令が決めた。`'used'`: 判定・演算に使った。 */
  readonly role: 'set' | 'used';
  readonly reason: FlagReason;
}
```

* 分岐（`BranchOutcome`）: `JP`・`JR`・`CALL`・`RET`・`RST` は、条件・成立したか・飛び先（条件つきの `RET` の不成立では undefined。戻り先を読んでいないため）。`DJNZ` は、1 減らした後の `B`・成立したか・飛び先。ブロック命令は、1 減らした後の `BC`（入出力は `B`）・見つかったか（比較）・くり返す形か・まだ続けるか。くり返す形が続けるときは `PC` を命令の先頭へ戻すが、値が実行の前と同じなので、書き先には挙げない（制御部 → `PC` の矢印と「まだ続けるか」で表す）。
* 読んだ値: `R` は、その命令の取り出しで進んだ後の値（`LD A,R` が読む値）。`CALL`・`RST` が積む `PC` は、次の命令の番地。
* 書いた値: I/O のポートへの出力は、旧値が無い（`oldValue` は undefined）。16bit のメモリへの書き込みの `writeStatus` は、2 バイトとも書けたときだけ `'written'` で、そうでなければ、書けなかった最初のバイト（下位から）の理由（`0x3FFF`・`0x4000` にまたがる場合や、`0xFFFF` の次の `0x0000` が ROM の場合）。メモリへの書き込みは、バイトごとの書き込み（`bytes: ByteWrite[]`。番地・領域・旧値・新値・書けたか。下位のバイトから）も持つ。16bit の値が ROM と RAM の境目をまたぐと片方のバイトだけが書けるので、`writeStatus` だけでは、どのバイトが書けたか分からないため（S2b-12）。レジスタ・CPU の状態・I/O への書き込みでは undefined。
* 割り込みのデータバスの値（`busValue`）: IM 2 は、表の番地の下位バイト（読み出しの記録から）。IM 0 は、実行した `RST` の命令のバイト（この CPU は `RST` だけを受け付け、ほかの値は `RST 38H` として扱う。ボードは常に `0xFF`）。IM 1 と NMI は undefined。
* 番地の領域の `'unmapped'` は、`STANDARD_MEMORY_MAP` の外（今のボードでは起きない）。
* `explainStep` は、`step` と `after` が組でないとき（意味の表が求めた読み書きが記録に無いとき、命令が決めたフラグの値が実行後の `F` と合わないとき。後のほうは S2b-12 で足した）に例外を出す。画面の model（`buildExplainBand`。S2b-5 (a)）で受け止める。
* 値は数のまま持ち、自然言語の文は持たない（要件）。
* 番地の領域（ROM か RAM）は core の `STANDARD_MEMORY_MAP` から、ポートの機器（UART のデータ、UART のステータス（ポート 0x01 から読む）と制御（ポート 0x01 へ書く）、LED、DIP スイッチ、7 セグメント LED の何桁目か、つながっていない）は core のポートの定数と読み書きの向きから決める（`portDevice(port, direction)`。要件のポートの表。ポート 0x01 を向きで分けるのは S2b-12 で足した）。

**(c) 命令の意味の表**

* 表のニーモニックを、名前と被演算子に分け、被演算子を種類に分ける（8bit のレジスタ、16bit の組、即値 `n` / `nn`、変位 `e`、`(HL)` などの間接、`(IX+d)` / `(IY+d)`、`(nn)`、ポート `(n)` / `(C)`、条件、ビット番号、`RST` の番地、`IM` のモード）。どのグループかは、名前と被演算子の種類の組で決まる。意味は、グループごとに 1 つ定義する（ニーモニックの形ごとには持たない）。
* グループ（解説の文の型の単位）:

| グループ | 命令 |
| :--- | :--- |
| 8bit の転送 | `LD r,r'`・`LD r,n`・`LD r,(HL)`・`LD (IX+d),n`・`LD A,(BC)`・`LD (nn),A` など |
| 16bit の転送 | `LD dd,nn`・`LD HL,(nn)`・`LD (nn),dd`・`LD SP,HL`・`LD SP,IX` など |
| 特別なレジスタの転送 | `LD A,I`・`LD A,R`・`LD I,A`・`LD R,A` |
| スタック | `PUSH`・`POP` |
| 交換 | `EX DE,HL`・`EX AF,AF'`・`EXX`・`EX (SP),HL`・`EX (SP),IX`・`EX (SP),IY` |
| 8bit の算術・論理 | `ADD`・`ADC`・`SUB`・`SBC`・`AND`・`XOR`・`OR`・`CP`（`A` と、`r`・`n`・`(HL)`・`(IX+d)`） |
| 8bit の増減 | `INC`・`DEC`（`r`・`(HL)`・`(IX+d)`） |
| 16bit の算術 | `ADD HL,ss`・`ADC HL,ss`・`SBC HL,ss`・`ADD IX,pp`・`ADD IY,rr` |
| 16bit の増減 | `INC ss`・`DEC ss`（`IX`・`IY` を含む） |
| A の操作 | `DAA`・`CPL`・`NEG`・`SCF`・`CCF` |
| A のローテート | `RLCA`・`RRCA`・`RLA`・`RRA` |
| ローテート・シフト | `RLC`・`RRC`・`RL`・`RR`・`SLA`・`SRA`・`SLL`・`SRL` |
| 4 ビットのローテート | `RLD`・`RRD` |
| ビットの検査 | `BIT` |
| ビットのセット・リセット | `SET`・`RES` |
| ジャンプ | `JP nn`・`JP cc,nn`・`JP (HL)`・`JP (IX)`・`JP (IY)`・`JR e`・`JR cc,e` |
| `DJNZ` | `DJNZ e` |
| コール・リターン | `CALL`・`CALL cc`・`RET`・`RET cc`・`RETI`・`RETN`・`RST` |
| 入出力 | `IN A,(n)`・`IN r,(C)`・`OUT (n),A`・`OUT (C),r` |
| ブロック | `LDI`〜`LDDR`（転送）・`CPI`〜`CPDR`（比較）・`INI`〜`OTDR`（入出力） |
| 制御 | `NOP`・`HALT`・`DI`・`EI`・`IM 0/1/2` |

* 値の取り方: 元（`inputs`）は、実行前の状態・データの読み出しの記録・命令の中の即値から取る。書き先（`outputs`）は、実行後の状態・書き込みの記録から取る。「何が起きたか」は記録をそのまま使い、意味の表が受け持つのは「どこからどこへ」「何の演算か」「フラグがなぜその値か」（(d)）。
* 分岐: 条件は、実行前の `F` を `testCondition`（core の公開 API）で調べる。`DJNZ` は実行後の `B`、ブロックのくり返しは実行後の `BC`（`CPIR` などは見つかったかも、`INIR` などは `B`）で決める。成立したか・飛び先・くり返すかを返す。
* 取り出し: 記録の取り出し（`'fetch'` の読み出し）1 回ごとに、その番地（ROM か RAM）から制御部への矢印（`'fetch'`）にする。図では、同じ 2 つの箱のあいだの矢印として 1 本にまとまる（S2b-5 (b)）。
* 16bit の値は 1 本の矢印（`width: 16`）にする。ただし、メモリの 2 バイトが ROM と RAM の境目（`0x3FFF`→`0x4000`、`0xFFFF`→`0x0000`）をまたぐときは、バイトごとの 8bit の 2 本（下位のバイトから。読み出しも書き込みも）にする。2 バイトの箱が違い、書き込みでは片方だけが書けるため（S2b-12）。

**(d) フラグの理由**

* 対象は `S Z H P/V N C` の 6 つ。ビット 3・5 は扱わない（要件）。
* 命令が決めるフラグ（`role: 'set'`）は、値が変わらなかったものも含めて返す（`changed` で分ける。解説バーは、変わったものを先に出す）。判定・演算に使ったフラグ（`JR Z` の `Z`、`ADC` の `C`、`RL` の `C`、`CCF` の `C`）は `role: 'used'` で返す。決めもせず使いもしないフラグは返さない。
* 理由の符号（`FlagReason`。ステップ 1 で名前を整えた）:

| 符号 | 意味 | 例 |
| :--- | :--- | :--- |
| `sign` | 結果の最上位ビット | 8bit の演算の `S` |
| `zero` | 結果が 0 か | `Z` |
| `half-carry` / `half-borrow` | ビット 3 からの桁上がり・桁借り（16bit はビット 11 から） | `ADD`・`SUB`・`ADD HL,ss` の `H` |
| `overflow` | 符号つきで範囲を越えたか | `ADD`・`SUB`・`INC`・`NEG` の `P/V` |
| `parity` | 結果の 1 のビットが偶数個か | `AND`・`OR`・`XOR`・ローテート・`IN r,(C)` の `P/V` |
| `carry` / `borrow` | 最上位ビットからの桁上がり・桁借り | `ADD`・`SUB`・`CP` の `C` |
| `shifted-out` | 押し出されたビット | ローテート・シフトの `C` |
| `fixed-set` / `fixed-reset` | 命令が決まった値にする | `AND` の `H` = 1、`OR` の `C` = 0、`SCF` の `C` = 1、`N`（引き算の命令は 1、それ以外は 0） |
| `complemented` | 前の値を反転した | `CCF` の `C` |
| `copied-carry` | 前の `C` を写した | `CCF` の `H` |
| `copied-iff2` | `IFF2` を写した | `LD A,I`・`LD A,R` の `P/V` |
| `counter-not-zero` | `BC` がまだ 0 でないか | ブロックの転送と比較の `P/V` |
| `counter-zero` | `B` が 0 になったか | ブロックの入出力の `Z` |
| `bit-zero` | 調べたビットが 0 か | `BIT` の `Z` |
| `daa-adjust` | `DAA` の補正のしかた | `DAA` の `H`・`C` |
| `unspecified` | マニュアルが値を決めていない（この CPU は実機と同じ値にする） | `BIT` の `S`・`P/V` |
| `loaded` / `exchanged` | スタックから読み込んだ・裏の `F'` と入れ替えた | `POP AF`・`EX AF,AF'` の 6 つ |
| `condition` / `operand` | 判定・演算に使った（`role: 'used'`） | `JR Z` の `Z`、`ADC` の `C` |

* 理由と値は、意味の表の側で、実行前の値から求める（例: `ADD` の `H` は `(a & 0x0F) + (b & 0x0F) > 0x0F`）。core の ALU は公開していないので使わない。求めた値が実行後の `F` と合わなければ例外にする（S2b-12）。すべての並びで合うことと、理由が Z80 のマニュアルから別に書いた表と同じことを、(e) のテストで確かめる。
* ブロック入出力の `S`・`H`・`P/V` は、マニュアルでは不定で、この CPU は変えない。`C` もマニュアルどおり変えない（P4-4）。これらは、命令が決めたフラグに入れない（S2b-12 (k)）。

**(e) 表と実際の動きの突き合わせ（テスト）**

* 命令の表のすべての並びで確かめる: プレフィックスなし 252、`CB` 256、`ED` 58、`DD` 110、`FD` 110、`DD CB` 32、`FD CB` 32 の、計 850。ニーモニックの形で数えると 798（要件の数）で、`DD 41`（プレフィックスの働かない `LD B,C`）のように、同じ形の別の並びも含む。
* 並びごとに、でたらめな状態（レジスタ・フラグ・メモリ・即値・変位・置く番地）で 1 命令を実行し、`explainStep` の答えと実際の記録を比べる。条件つきの命令は、成立と不成立の両方を必ず含める。ブロック命令は、くり返す場合と終わる場合の両方。
* 確かめること:
  1. 変わったレジスタ（`PC`・`R` と、`IFF1`・`halted` などの状態を除く）は、どれも `outputs` にある。`outputs` の旧値と新値は、実行前と実行後の値と同じ。
  2. `role: 'set'` のフラグの値は、実行後の `F` と同じで、理由から求めた値とも同じ。返さなかったフラグは変わっていない（ビット 3・5 を除く）。
  3. メモリのデータの読み書きと I/O の矢印は、記録と、番地・値・順序が同じ。ただしメモリは、1 命令の中の順を問わない（16bit の値を 1 本の矢印にするので。`PUSH` は上位バイトを先に書くが、矢印は下位バイトの番地で表す。S2b-11 のステップ 1。ROM と RAM の境目をまたいで 2 本にしたときも、記録とは順を問わずに比べる。2 本どうしの順は 6. で見る）。
  4. 分岐の「成立した」と飛び先は、実行後の `PC` と合う。T ステートは記録と同じ。
  5. 書き先が広すぎないこと: 形ごとに、`outputs` に挙げたレジスタが、でたらめな状態のどれかで実際に変わる（`LD B,B` のように同じ値を書き戻す形と、`AND A`・`OR A` は除く）。
  6. 返す値の細部（S2b-12 で足した）: 判定・演算に使ったフラグの `changed`。`fixed-set`・`fixed-reset` の値。フラグの役目と理由の組が、命令ごとに Z80 のマニュアルから別に書いた表（テストの中の `expectedFlags`）と同じ。元の値の幅と、CPU の状態の元の値。即値の元が、ニーモニックの `n`・`nn`・`e` と同じ数で、値が命令の後ろのバイト。レジスタを端とする矢印の値（元なら `inputs`、書き先なら `outputs` の値）と幅（16bit のレジスタの 8bit の矢印は、メモリとのあいだだけ）。役目ごとの両端の箱の種類（`jump`・`vector` がレジスタへ向かうなら `PC`）。バイトごとの書き込み（`bytes`）が記録と同じで、メモリ以外では無い。矢印のメモリの箱の領域が番地と合い、16bit の矢印が ROM と RAM の境目をまたがない。分岐の成立が、実行前の状態から別に求めた値（条件のフラグと `DJNZ` の `B`）と同じ。再レビューで足したもの: 矢印の元にならない元（レジスタと CPU の状態）は、命令ごとに決めた表（`RETN` の `IFF2`、ブロック命令の減らす前のカウンタ）のものだけで、表のものは決めた幅で必ず挙げる（判定の矢印は、書いた後の値なので元に数えない）。CPU の状態の元は 8bit。分けた矢印は、メモリの端が境目の隣の番地で、値はその番地のバイト（同じ領域の中では分けない）。16bit のレジスタとメモリのあいだの矢印の役目が、番地の決め方（`(nn)` は転送、`SP` はスタック、`EX (SP)` は入れ替え、IM 2 の表は割り込み）と合い、分けた 2 本は下位・上位の番地の順に続けて並び、向き・役目・レジスタが同じ（S2b-12 (i)・(o)）。3 回目の再レビューで足したもの: 判定の矢印が運ぶレジスタ（`DJNZ` の `B`、くり返すブロック命令のカウンタ）は、書く前の値も元に挙げる。16bit のメモリの値の番地の決め方が、命令から別に求めたもの（`(nn)` の形は命令の中の番地、割り込みの受け付けで読むのは実行前の `I` の IM 2 の表、ほかは `SP`。読むのと `EX (SP)` は実行前の `SP`、積むのは 2 つ下）と同じ（S2b-12 (s)）。
* 割り込みの受け付け（INT の IM 0・1・2 と NMI）、停止中の 1 サイクル、未実装の並びも、同じ形で確かめる。
* でたらめな値ではめったに当たらない境目は、総当たりで確かめる（ステップ 2）: `INC`・`DEC` の 256 の値、`DAA` の A と `N`・`H`・`C` のすべての組、8bit の算術（`ADD`・`ADC`・`SUB`・`SBC`・`CP`）と 16bit の算術（`ADD`・`ADC`・`SBC HL,ss`）の境目の値（`0x7F`・`0x80`・`0xFF`・`0xFFFF` など）の組と、`C` の両方。
* 置く番地の境目（S2b-12）: 850 の並びを、命令の先頭が `0xFFFF`・`0xFFFE` の配置（命令のバイトや読み書きする番地が `0x0000` へまたがる）でも、でたらめな状態で 2 回ずつ確かめる（またいだ場合が 1,500 を超えることも確かめる）。飛び先が次の命令の番地と同じ分岐（`JR`・`JR cc` の +0、次の番地への `JP cc`・`CALL cc`、戻り先が次の番地の `RET cc`、`B` = 1・2 での `DJNZ` の +0）は、実行後の `PC` からは成立が分からないので、`F` = 0x00・0xFF で、成立を実行前のフラグと `B` から求めた値と比べる。

### S2b-4. 命令以外のステップ

| ステップ | 説明に使うもの |
| :--- | :--- |
| 割り込みの受け付け（INT） | モード（実行前の `IM`）。戻り先（`step.pc`）をスタックへ積んだこと（書き込みの記録）。飛び先: IM 0 はデータバスの値（core の `INTERRUPT_BUS_VALUE`、`0xFF` = `RST 38H`）、IM 1 は `0x0038`、IM 2 は `I` × 256 + データバスの値の番地から読んだ飛び先（読み出しの記録）。`IFF1`・`IFF2` を 0 にしたこと。T ステート（13・13・19） |
| 割り込みの受け付け（NMI） | 戻り先を積んで `0x0066` へ。`IFF1` を 0 にする（`IFF2` は控えとして残る）。11 T |
| 停止中の 1 サイクル | `HALT` で止まっていて、割り込みか Reset を待っている。`R` が 1 進み、4 T |
| 未実装の並び | CPU が実行できない並び（記録したバイト列）なので、何も変えずに止まった |

### S2b-5. UI の model（`src/ui/model/`）

**(a) 解説の文（`explain-text.ts`、新規）**

* `describeExplanation(explanation, t.explain)` が、`StepExplanation` と辞書から、帯の行（`ExplainLines`）を作る: 見出し（`title`。「0x8000  ADD A,B」。番地を先に置き、後ろと空白 2 つで分ける。逆アセンブルの行と同じ形で、日英で同じ。停止中は「0x8000  HALT で割り込み待ち」、割り込みは「割り込みの受け付け（INT、IM 2）」。S2b-14 で「0x8000 の ADD A,B」から変えた）と、次の 4 つ。
  1. 意味（`meaning`）: 命令の名前ごとの型に、逆アセンブルした文の被演算子をそのまま埋める（例: 「A に B を足し、結果を A に入れる」「(IX+0x05) の bit 7 が 0 か調べる（フラグだけを決める）」「NZ（Z = 0）なら 0x0123 へ飛ぶ」）。条件は、名前と成り立つときのフラグを書く。`JP (HL)` は「HL の値の番地へ飛ぶ」、`IN r,(C)` などは「C が示すポート」。
  2. 実際の値（`values`。0 行以上）:
     * 転送は「書き先 = 値 ← 元」（`(0x8000) = 0x2A ← A`、`A = 0x41 ← ポート 0x00（UART のデータ）`）。即値の転送は元を書かない（`A = 0x2A`）。
     * 演算は式と結果（`A(0xFF) + B(0x01) → A = 0x00`）。式の中の値は「名前(値)」で、メモリは番地を名前にする（`(0x9000)(0x05)`）。演算に使ったフラグも式に入れる（`+ C(1)`、`RL` は `B(0x81), C(0)`）。`CP`・`CPI` などは結果に「比べるだけ（A は変えない）」を添える。ローテート・シフトと `SET`・`RES` は、2 進の行も足す（`1000 0001 → 0000 0010`）。`BIT` は調べたビットの値、`DAA` は使ったフラグと補正の値と式。
     * 入れ替えは、入れ替えた後の値（`DE ⇄ HL: DE = 0x2222, HL = 0x1111`）。
     * 残りの書き先は「名前: 前 → 後」（`SP: 0x8000 → 0x7FFE`、`HL: 0x9000 → 0x9001`。CPU の状態は 10 進で `IFF1: 1 → 0`、`HALT: 1 → 0`）。条件なしの `JP`・`CALL` などの飛び先も、この形の `PC` の行で示す。
     * 分岐: 条件つきは、判定を先に書く（「Z = 1 なので NZ は不成立 → 次の 0x0103 へ」）。`DJNZ` とくり返すブロック命令は、最後に続けるか終わるかを書く（「B = 0x00 になったので終わり → 次の 0x0105 へ」「BC = 0x0001 で 0 でないので、くり返す（PC を 0x8000 に戻す）」「A と (HL) が一致したので終わり（BC = 0x0004）」）。これらの文が示すので、`PC` の行は足さない。
     * 書けなかった書き込みは、その行に添える（「（書けなかった: ROM は書き換えられない）」）。16bit の値の片方のバイトだけが書けたとき（ROM と RAM の境目をまたぐ書き込み）は、書けたバイトと、書けなかったバイトの番地と理由を添える（「(0x3FFF) = 0x1234 ← HL（一部だけ書けた: (0x4000) = 0x12。(0x3FFF) は書けなかった: ROM は書き換えられない）」。S2b-12）。
  3. フラグの理由（`flags`。`{ text, changed }`）: 命令が決めたフラグ（`role: 'set'`）だけを、変わったものを先に（それぞれの中は `S Z H P/V N C` の順）、1 つにつき 1 行（「ゼロ Z = 1: 結果が 0」「ハーフキャリー H = 1: 下の 4 ビットから桁上がりした」。英語は「Z (zero) = 1: the result is 0」）。判定・演算に使ったフラグは、2. の中で示す。`P/V` の呼び名は、理由がオーバーフローかパリティならその名前、ほかは「パリティ/オーバーフロー」。16bit の `ADC HL`・`SBC HL`・`ADD HL` は、サイン・キャリーが bit 15、ハーフキャリーが下の 12 ビット、オーバーフローの範囲が -32768〜32767。
  4. T ステート（`tStates`）: 条件つきの分岐と `DJNZ` は成立したか、くり返す形は続けるかを添える（「12 T（成立）」「21 T（くり返す）」）。未実装の並び（何も実行していない）では undefined。
* 命令以外のステップ: 割り込みの受け付けは、種類とモード、戻り先、飛び先（IM 0 はデータバスの値、IM 2 は表の番地と `I`・データバスの値）を意味に書き、積んだ戻り先・表から読んだ値・残りの書き先を 2. に書く。停止中の 1 サイクルは「R だけが進む」と `R` の変化。未実装の並びは、CPU が見たバイトと「何も変えずに止まった」。
* 辞書（`src/ui/i18n/` の `explain`）は、型の文を、数や名前を受け取る関数として持つ（今の `runState` と同じ）。辞書は `src/explain/` の型を import できないので、文のキーは辞書の側の名前にする（意味は `rotateLeft` のように、`RLCA` と `RLC` が同じ文を使う。理由は値ごとに `zeroSet`・`zeroClear`）。model が `Record<Operation, …>`（68）と `Record<SetReason, …>`（理由から、判定・演算に使った `condition`・`operand` を除いた 21）の表に当て、抜けが無いことを型検査で確かめる。命令が決めたフラグに `condition`・`operand` の理由が来たら例外。
* 数は、今の画面と同じ書き方（`0x` と大文字の 16 進。8bit は 2 桁、16bit は 4 桁）。CPU の状態（`IFF1`・`IM` など）とビットの番号は 10 進。
* 日本語の辞書では、全角の括弧で終わる条件の文の後に空白を入れない（「NZ（Z = 0）なら」）。
* 帯に出すもの（`buildExplainBand(source, t.explain)`）: スナップショットの `running`・`speedId`・`lastStep`・`cpu` から、次の 4 つのどれかを決める（`ExplainBand`）。
  * `running`（`explain.running` の案内）: 連続実行中で、速度が毎秒 10 命令より速いとき（`explainsWhileRunning(speedId)` が偽。S2b-7）。毎秒 10 命令以下でも、着いたステップ（`lastStep`）が無いとき（Reset・配置の直後に Run したとき）。Step などの後に毎秒 10 命令以下で Run したときは、CPU が次のステップを実行するまで今の位置の説明のまま（`explained`。CPU はまだ動いていないので、今の状態の説明として正しい。ふつうは最初のフレームで 1 ステップ進む。履歴の最新の位置で `HALT` で止まっていて、受け付けられる割り込みが来ていないときは進まず（`runBatch` が 0 ステップで返る）、そのあいだも止まった位置の説明のまま。履歴の過去の位置では、止まっていても次の記録（停止中の 1 サイクルなど）を再生して進み、そのステップの説明になる。案内に替えると、帯の高さが縮み、下の画面が跳ねる。S2b-12 (c)・(k)）。
  * `guide`（`explain.guide` の案内）: `lastStep` が無いとき（Reset・配置の直後、履歴の位置 0）。
  * `explained`: `explainStep(lastStep, cpu)` と `describeExplanation` の結果。説明（`explanation`）も持つ（図がステップ 5 で使う）。
  * `failed`（`explain.failed`。「このステップは説明できませんでした」）: `explainStep` などが例外を出したとき（S2b-3 (d)）。画面を止めない。
* 連続実行中も解説を作る速さは、`explainsWhileRunning`: 速度の選択肢（`findSpeedOption`）が命令の数の設定で、毎秒の命令数が `EXPLAIN_WHILE_RUNNING_MAX_RATE`（10）以下（選択肢の `1` と `10`）。

**(b) 図の組み立て（`flow-view.ts`、新規）**

* 箱の固定の配置（座標）と `StepExplanation` から、光らせる箱、矢印の道筋、矢印の札（値・番地）を作る（`buildFlowView(explanation, after)` が `FlowView` を返す。`after` は実行後の CPU の状態）。React も DOM も使わない（テストで、箱と矢印と札を確かめる）。
* 箱: CPU の中に、レジスタ（`A F B C D E H L`、`IX IY`、`I R` の枠を持つ 1 つの箱。裏レジスタは 1 つの枠）、`ALU`、フラグ、`PC`、`SP`、制御部。CPU の外に、`ROM`、`RAM`、I/O ポート（つながっている機器の名前つき）。割り込みの受け付けでは、割り込みの発生元の印。
  * 座標は `viewBox` の 800 × 336 に固定する（`FLOW_BOXES`）。CPU の枠の中に、上の段に `SP`・`PC`・制御部、中の段にフラグ・`ALU`、下の段にレジスタ（横いっぱい）。CPU の外の右の列に、上から割り込みの発生元（`INT / NMI`）・`ROM`・`RAM`・I/O ポート。
  * 箱の中に書くもの: `PC`・`SP` は実行後の値（`SP` が矢印なしで動いたとき、つまり `PUSH`・`POP`・`CALL`・`RET`・`INC SP` などは増減の `−2`・`+2` を添える）。制御部は命令の文（逆アセンブル。割り込みの受け付けなどでは無し）。`ROM`・`RAM` は番地の範囲（ボードのメモリの割り当て `STANDARD_MEMORY_MAP` から）。I/O ポートは使ったポートと機器。割り込みの印は受け付けた種類（`INT` / `NMI`）。レジスタの箱は 16 の枠（`A F B C D E H L IX IY I R` と、1 つの枠で囲んだ裏レジスタの `AF' BC' DE' HL'`）に名前だけを書き、読んだ・書いたは光らせ方で示す（値は書かない。枠が小さく、名前と値が入らないため。値は矢印の札・帯の文・レジスタのパネルにある。S2b-12 (d)）。フラグの箱は 6 つの枠（`S Z H P/V N C`）に実行後のビット。
* 光らせ方（`FlowState`）: `idle`、`used`（読んだ・矢印が通る）、`written`（書き先。値が同じでも）。番地・ポートの番号を出したレジスタ（`(HL)` の `HL`、`(IX+d)` の `IX`、スタックの `SP`、IM 2 の表の番地を作った `I`、`(C)` のポートの `C`。`I`・`C` は S2b-12 で足した）も `used`（`IN C,(C)` の `C` は書き先なので `written` のまま）。メモリの書き先は、バイトごとに、書けたバイトの箱（`ROM`・`RAM`）を `written`、書けなかったバイトの箱を `used` にする（16bit の値が境目をまたいで片方だけが書けたときは、2 つの箱が別の状態になる。S2b-12）。割り込みの発生元の印は、割り込みの受け付け（INT の IM 0・1・2 と NMI）でいつも `used`（データバスの矢印が無い NMI・IM 1 でも。S2b-12）。レジスタとフラグの箱そのものは `used` までにする（`written` は中の枠で示す。箱全体が書き込みの色になると、どれが変わったか読めないため）。フラグの枠は、命令が決めたフラグ（`role: 'set'`。`POP AF`・`EX AF,AF'` も）が `written`、判定・演算に使ったフラグが `used`。
* 矢印: `flows` を、両端の箱（レジスタどうしは枠）の組でまとめて 1 本にする。入れ替え（`exchange`）は、向きを問わずに 1 本の両向きの矢印。
  * 色分け（`ArrowTone`）: 取り出し（`fetch`）・条件（`condition`）・飛び先（`jump`）は役目で決める。ほかは、書き先が CPU の外（`ROM`・`RAM`・I/O・割り込み）なら書き込み（`write`。外との入れ替えも）、元が外なら読み出し（`read`）、CPU の中どうしは `internal`。
  * 道筋: 箱から箱は、ほかの箱をまたがない 2 次のベジェの線。制御点を 16 の格子から選び、「またいだ箱の数 × 10,000 + 線の長さ」の小さいものにする（箱の組ごとに覚えておく）。逆向きの矢印が同じ図にあるときは、2 本を左右に分ける（制御点を、2 つの箱の真ん中を結ぶ線から 28 以上離す）。片側がほかの箱でふさがれていて、左右に分けるとどちらかがほかの箱をまたぐときは（IM 2 の `PC` と `ROM`・`RAM` のあいだは、上の側を制御部がふさぐ）、2 本の制御点の、その線からの距離（符号つき）の差が 56 以上という決まりだけを残し、同じ側も含めて、2 本の重さの和がいちばん小さい組を選ぶ（左右に分けて通るときは、今までの図のまま。S2b-12 (j)）。CPU の外どうし（メモリから I/O へのブロック出力など）は、箱の左に膨らむ線。同じ箱の中（`LDIR` のメモリからメモリ）は、箱の左の輪。レジスタどうしは、枠の下から枠の下への弧（短いものほど浅い）。
  * 札: 言語によらない短い文にする（訳さない）。場所の名前と値（`A 0x2A`、`(0x8000) 0x2A`、ポートは `(0x10) 0x41`。`ALU`・制御部・`PC`・`SP`・割り込みは箱が示すので名前を書かない）。フラグの矢印はフラグの名前とビット（`C 1`）。取り出しは番地とバイト（`(0x8000) 3A 00 90`）。入れ替えは `DE 0x1111 ⇄ HL 0x2222`。まとめた札は、16 文字までなら `, ` でつないで 1 行、越えたら 1 本につき 1 行。書けなかった書き込みは、最後の行に ` ✕` を付け、線を破線にする。16bit の値の片方のバイトだけが書けたときは、解析層が分けた 2 本のうち、書けなかったバイトの矢印だけ（`LD (0x3FFF),HL` では、`ROM` への `HL → (0x3FFF) 0x34 ✕` が破線、`RAM` への `HL → (0x4000) 0x12` が実線。S2b-12）。
  * 札の場所: 線の長さの真ん中のまわりの候補から、図に収まり、箱（レジスタの箱は名前と枠の行）と先に置いた札に重ならず、自分の矢印の両端から 10 まで（矢じりと、線の出どころ）を隠さない最初の場所（両端と、長さの真ん中は、ステップ 6 で足した。S2b-11）。そこに置けないときは（矢印が多く、狭いところを通るとき。IM 2 で、戻り先の積み込みと表の読み出しが `ROM` と `RAM` への 2 本ずつになるときなど）、線を 20 等分した点（真ん中に近い順）のまわりの細かい格子（横 6・縦 5 おきに、それぞれの向きに 4 つまで）から、同じ決まりで選ぶ（S2b-12 (j)）。それも無ければ最初の候補（全並びと、境目・割り込みの決めた入力のテストで、起きないことを確かめる）。レジスタどうしの弧の札は、レジスタの箱の枠より下に収め、まず弧のいちばん下の下に置く（短い弧を札が隠さないように）。
* 箱の名前: `ALU`・`PC`・`SP`・`ROM`・`RAM`・レジスタ名は英語のまま（Stage 1 の 1 の略称と名前の決まり）。「レジスタ」「フラグ」「制御部」「I/O ポート」は訳す（英語の画面では Registers・Flags・Control Unit・I/O Ports）。

**(c) 開閉の状態**

* 解説の帯: 既定で開く。開閉は覚えない（要件が覚えるとしたのは図だけ）。
* 図: 既定で閉じる。開閉を `localStorage` のキー `z80-lens.flow`（値は `open` / `closed`）に覚える。ブラウザから読み書きするところは、言語の選択の `browser-lang.ts` と同じく分け、テストでは偽物を渡す（`src/ui/browser-flow.ts` の `readFlowOpen`・`rememberFlowOpen`）。
  * 読み出しで例外が出たら、閉じているもの（既定）として扱う。
  * 書き込みで例外が出たら、覚えない。その画面のあいだは、押したボタンのとおりに開閉する。次に開いたときは、前に覚えた値か、無ければ閉じている。要件の「失敗時は既定オフへフォールバック」は、覚えた値を読めないときのことと読んだ（S2b-12 (d)）。この読み方は、Gemini の答えで要件の文になった（2026-12-17。S2c1-11 のステップ 0）。

### S2b-6. 画面（`src/ui/panels/`）

* `ExplainPanel.tsx`（新規）: `<main>` の先頭（実行コントロールの下、ソースと逆アセンブルの上）に、横いっぱいの帯（`<section>`。名前は「命令の解説」）。見出しの行に、帯の開閉のボタンと、図の開閉のボタン（「データの流れの図」。帯が開いているときだけ出す。どちらも `aria-expanded`。開いているときだけ `aria-controls`）。閉じているあいだは、帯に出すものを作らない（図も、図が閉じているあいだは組み立てない）。
  * 説明（`explained`）: 1 行目に見出し（等幅・太字。番地と命令のあいだの空白 2 つを残す）、区切りの「:」（淡い色。見出しと離して折り返さない。読み上げない）と意味（S2b-14）。2 行目に実際の値の並び（等幅。名前「実際の値」の `<ul>`）、3 行目にフラグの並び（名前「フラグ」の `<ul>`。変わったものは `--color-changed` の色と、読み上げだけの「（変化）」。変わらないものは淡い色）、4 行目に T ステート。値・フラグ・T ステートが無ければ、その行を出さない。どの行も、幅の狭い画面では折り返す。
  * 案内（`guide`・`running`）は淡い色、説明できない（`failed`）は `--color-error` の色の 1 行。
* `FlowDiagram.tsx`（新規）: 図を開くと、帯の中の文の下に SVG を描く（帯が説明（`explained`）のときだけ。案内・高速の連続実行中・説明できないときは描かない。毎秒 10 命令以下の連続実行中は、帯が説明なら描く。S2b-7）。`viewBox` を決めておき、幅に合わせて縮める（幅は 800 まで。560 より狭い画面では横にスクロールする）。`role="img"` と、名前「データの流れの図: 」+ 意味の 1 文の `aria-label`（同じことは帯の文にあるので、図は補いとする）。色は `theme.css` の変数を、今の色分けと同じ意味で使う（読み出しは `--color-mem-read`、書き込みは `--color-mem-write`、変わった値（`written` の箱と枠）は `--color-changed`、ROM は `--color-rom`）。ほかの矢印は、飛び先が `--color-here`（実行位置の色。S2b-12 で名前を替えた。P2-8.6）、条件が `--color-ok` の破線、取り出しが読み出しの色の淡い破線、CPU の中どうしが文字の色。
* 動き: `snapshot.effect` が新しい番号になったときだけ、矢印に 1 回だけの CSS の動き（0.4 秒）: 線と札を浮かび上がらせ（`flow-fade`）、実線は線を引く（`flow-draw`。破線は引かない）。`theme.css` の `prefers-reduced-motion` の決まりに足して止める（印と文はそのまま出る）。連続実行から止まったとき（`effect` が undefined）は動かさない。図・帯を開いたとき（開き直したとき、閉じたまま Step してから開いたときも）は、そのときの番号の動きを出さない（開いたときの `effect` を控え、`pendingEffect` で同じ番号を動きなしにする。要件の「単発移動時のみ」。S2b-12）。
* 読み上げ: 帯は `aria-live` にしない（Step のたびに読み上げると、ほかの知らせとぶつかるため。レジスタのパネルと同じ扱い）。

### S2b-7. 性能と連続実行中

* 連続実行中（`snapshot.running`）は、次の毎秒 10 命令以下の速度を除き、`explainStep` を呼ばず、図も描かない。帯は固定の案内の文（例: 「連続実行中。止めると、最後に実行した命令を説明します」）だけにする（フレームごとに文が変わらないので、描き直しはほぼ無い）。
* ただし、速度が毎秒 10 命令以下（選択肢の `1` と `10`）のときは、連続実行中も、フレームごとに、そのフレームの `lastStep` で解説と図を作る（1 秒に多くて 10 回。図の動きは付けない。`effect` が undefined のため）。動きを見るための速度なので（S2b-10 の 1）。CPU が次のステップを実行するまでは、今の位置の説明のまま。着いたステップが無いとき（Reset・配置の直後に Run したとき）は案内（S2b-5 (a)）。
* 止まったとき（Pause・ブレークポイント・Watchpoint・`HALT` で止まった・未実装）と、Step・Step Back・スライダー・検索で位置を動かしたときに作る。1 回の `explainStep` は、1 命令ぶんの小さな計算で、1 ミリ秒よりずっと短い見込み（ステップ 2 の後に Node で測って、850 の並びの平均で約 0.5 マイクロ秒。S2b-11）。
* 確かめ方（ステップ 6）: Chrome（本番ビルド）で、解説の帯と図を開いたまま、LED カウンタと BASIC を 4 MHz で走らせ、4.00 M T-states/s と 60 fps を見る（Stage 2a と同じ測り方）。CPU が遅い状態でも測る場合は、そのときに改めて了解をもらう（S2a-10 の 3 と同じ）。測った値は S2b-11 のステップ 6。

### S2b-8. テスト方針

| 対象 | 観点 |
| :--- | :--- |
| explain の表 | S2b-3 (e) の突き合わせ（850 の並び × でたらめな状態、成立と不成立、くり返しと終わり、割り込み・停止中・未実装）。798 の形が、どれもちょうど 1 つのグループに入ること。番地の領域とポートの機器。実行前の状態の組み立て。置く番地の境目（`0xFFFF`・`0xFFFE`）と、飛び先が次の命令の番地と同じ分岐。返す値の細部（フラグの理由を、マニュアルから別に書いた表と比べるなど。S2b-12）。矢印の元にならない元（`RETN` の `IFF2`、ブロック命令のカウンタ）。16bit の値をメモリと読み書きする命令と割り込みの受け付けを、ROM と RAM の境目をまたぐ番地・またがない番地で実行し、またぐときだけバイトごとの矢印に分けること（S2b-12 (l)）。16bit のメモリの矢印の役目と、分けた 2 本の順（S2b-12 (o)）。16bit のメモリの値の番地の決め方と、判定の矢印のレジスタの元（S2b-12 (s)） |
| explain の値 | 代表の命令を、決めた値で確かめる（`ADD A,B` のハーフキャリーとオーバーフロー、`SBC HL,DE`、`DAA`、`BIT 7,(IX+d)`、`LDIR` のくり返しと終わり、`CPIR` で見つかった場合、`DJNZ`、`RET NZ` の不成立、`EX (SP),IX`、`IN r,(C)` のフラグ、`LD A,I` の `P/V`、IM 2 の受け付け）。ROM と RAM の境目をまたぐ 16bit の読み書き、返した説明を書き換えても次の説明に響かないこと、フラグが実行後の `F` と合わないときの例外、ポート 0x01 の向き（S2b-12）。境目からの `RETN`・`RETI`、IM 2 の表と戻り先を積んだ番地が重なるとき、履歴を戻した位置の一部だけ書けた書き込み（S2b-12 (l)） |
| model | 文の日英（英語の文に日本語が残らない）、グループ・演算・理由の文に抜けが無い（型と実行の両方）、数の書き方、案内の文、図の箱と矢印と札、同じ箱のあいだの矢印のまとめ。全並びで、矢印がほかの箱をまたがず、逆向きの 2 本が重ならず、札が図に収まり、箱と札どうしが重ならず、札が自分の矢印の両端を隠さずにそのそば（40 以内）にあること。境目をまたぐ書き込みの文と矢印、`(C)` の `C`・IM 2 の `I`・割り込みの印（S2b-12）。全並びの見方に、境目と割り込みの決めた入力を足し、メモリの箱は書けたバイトの有無で決まること（S2b-12 (l)）。低速の Run の始めの帯（履歴の最新の位置の `HALT` では止まった位置の説明のまま、過去の位置では再生したステップの説明。S2b-12 (o)） |
| 画面 | 帯の場所と開閉（`aria-expanded`）、連続実行中の案内、過去の位置（Step Back・スライダー・検索）での解説と図、図の開閉と `localStorage`（読み出しの例外で閉じる。書き込みの例外では覚えない）、`effect` での動きの class と、`prefers-reduced-motion` の CSS、英語の画面。低速の Run の最初のフレームまでの帯、開き直しで動きを出し直さないこと（S2b-12） |
| テーマ | 色の名前が Tailwind の組み込みの言葉（`current` など）とぶつからない。画面のクラスが currentColor の色を使わない（S2b-12）。CSS の変数で使う色の名前が `theme.css` にあり、前の名前が残っていない。色のクラスを文字列をつないで組み立てない（S2b-12 (l)。テンプレートの `${…}` と、色のユーティリティと `-` で終わる文字列を見る。名前を `-` の前で分けて書く形は見ない。S2b-12 (s)）。検査の正規表現そのものを、見つけるべき形と別の名前の一部の対で確かめる（S2b-12 (o)・(s)） |
| 境界 | `src/explain/` は core と assembler の公開の入口だけを import する。UI は `src/explain/index.ts` だけを import する。`src/ui/model/` は explain の公開の入口を import してよい。`src/ui/i18n/` は今までどおり自分の中だけ |

### S2b-9. 実装計画

| ステップ | 内容 | 主なファイル |
| :--- | :--- | :--- |
| 0 | 要件（Gemini の Stage 2b の節）と、この設計を入れる | `docs/` |
| 1 | explain の土台: 型、ニーモニックの分け方とグループ、実行前の状態、番地の領域とポートの機器、転送・交換・スタック・分岐・入出力・制御のグループ、命令以外のステップ。境界のテストと `tsconfig.json` | `src/explain/`、`tests/explain/`、`tests/ui/boundaries.test.ts`、`tsconfig.json` |
| 2 | explain の演算: 8bit・16bit の算術と論理、増減、A の操作、ローテート・シフト、ビット、ブロック、フラグの理由。全並びの突き合わせのテスト | `src/explain/`、`tests/explain/` |
| 3 | model と辞書: 解説の文（日英）、フラグの用語 | `src/ui/model/explain-text.ts`、`src/ui/i18n/` |
| 4 | 画面: 命令解説バー（場所・開閉・連続実行中・案内） | `src/ui/panels/ExplainPanel.tsx`、`src/ui/App.tsx` |
| 5 | model と画面: Instruction Flow 図（組み立て・SVG・開閉と `localStorage`・動き） | `src/ui/model/flow-view.ts`、`src/ui/panels/FlowDiagram.tsx`、`src/ui/theme.css` |
| 6 | 仕上げ: 速さの測定、ブラウザでの確かめ（日英）、README（日英）の特徴、設計書とコードの突き合わせ | — |

### S2b-10. 確認事項

1. **遅い速度での連続実行**: 要件では、連続実行中は解説を作らない。しかし、毎秒 1 命令・10 命令の速度は動きを見るためのもので、そのあいだ帯が「連続実行中」のままになる。
   * 案 A（勧める）: 毎秒 10 命令以下の速度では、連続実行中も、そのフレームの最後の命令で解説と図を作る（1 秒に多くて 10 回。図の動きは付けない）。4 MHz などの速い設定では、要件どおり作らない。
   * 案 B: 要件どおり、どの速度でも連続実行中は作らない。
   * **答え**（2026-12-16）: 案 A（利用者が「Go」と答えた）。要件の文（「連続実行中は解説と図の生成・描画をスキップ」）と違うので、Stage 2b の完了の報告で Gemini に伝える。Gemini が要件の直しとして認め、要件の文になった（2026-12-17。S2c1-11 のステップ 0）。
2. **フラグの日本語の用語**: 要件はカタカナ（サイン・ゼロ・ハーフキャリー・パリティ・オーバーフロー・キャリー）。今のフラグのパネルのツールチップは「符号（Sign）」で、`N` は「減算（Add / Subtract）」。
   * 案（勧める）: ツールチップの「符号」を「サイン」に揃える。`N` は要件の一覧に無いので、「減算」のままにする。
   * **答え**（2026-12-16）: 勧めた案（ステップ 3 で直した）。
3. **CLAUDE.md のディレクトリの図**: `src/explain/` が無い。足すか（CLAUDE.md は利用者のファイルなので、聞く）。
   * **答え**（2026-12-16）: 足す（ステップ 0 で足した）。

設計の中で決めたこと（変えたければ言ってください）:

* 突き合わせのテストは、ニーモニックの形 798 ではなく、表のすべての並び 850 で行う（798 の形をすべて含む）。
* 文を組み立てるのは `src/ui/model/`。辞書は型の文だけを持つ（辞書は、ほかの層を import しない決まりのため）。
* 解説の帯の開閉は覚えない（図の開閉だけを `localStorage` に覚える）。
* 図の箱の名前は、`ALU`・`PC`・`SP`・`ROM`・`RAM` を英語のまま、「レジスタ」「フラグ」「制御部」「I/O ポート」を訳す。
* フラグは、命令が決めたものを、値が変わらなくても出し、変わったものを先にする。マニュアルが不定とするフラグのうち、この CPU が変えるもの（`BIT` の `S`・`P/V`）は、不定であることを添えて出す。
* 帯は `aria-live` にしない。

### S2b-11. 実装の記録

**ステップ 0: 要件と設計**（2026-12-16）

* `requirements.md`: Gemini の Stage 2b の節（答えの文のまま）。
* `architecture.md`: この Stage 2b の節（S2b-1〜S2b-10）と、状態の表。確認事項の答え（S2b-10）を入れた。
* `CLAUDE.md`: ディレクトリの図に `src/explain/` を足した（S2b-10 の 3）。
* その前に、Gemini の勧めで、Stage 2a までを `v1.1.0` として公開した（S2a-14）。

**ステップ 1: explain の土台**（2026-12-16）

* `src/explain/`（新規。`tsconfig.json` の `include` に入れ、DOM の型の無い設定で型を検査する）:

| ファイル | 中身 |
| :--- | :--- |
| `types.ts` | 返す形（S2b-3 (b)）。言語によらない数と名前だけ |
| `state.ts` | 実行前の状態の組み立て（`stateBefore`）、レジスタの値と幅、CPU の状態の値、番地の領域（`STANDARD_MEMORY_MAP`）、ポートの機器（core のポートの定数） |
| `mnemonic.ts` | 表のニーモニックを、命令の名前と被演算子の種類に分け、グループを決める（S2b-3 (c)） |
| `explainer.ts` | 1 命令の解説を組み立てる道具: 被演算子の場所（番地とポートは実行前の状態と即値から）、記録からの値の取り方、図の矢印、フラグ |
| `bits.ts` | フラグの値を求めるビットの計算（最上位ビット・0 か・パリティ） |
| `transfer.ts` | 8bit・16bit・特別なレジスタの転送、スタック、交換 |
| `branch.ts` | ジャンプ、`DJNZ`、コールとリターン |
| `io-control.ts` | 入出力、制御 |
| `other-steps.ts` | 割り込みの受け付け（INT の IM 0・1・2 と NMI）、停止中の 1 サイクル |
| `explain.ts` | 入口 `explainStep`。グループごとの解説の表 |
| `index.ts` | 公開の入口（`explainStep` と型） |

* 演算のグループ（8bit・16bit の算術と論理、増減、A の操作、ローテート・シフト、ビット、ブロック）は、ステップ 2 で入れる。それまでは、取り出しの矢印だけを返す（`explain.ts` の `pending`）。
* 実装で決めたこと（S2b-3 (b)・(d) に反映した）:
  * 名前を整えた: `inputs`・`outputs` は `StepExplanation` の直下。メモリの場所は、領域（`'unmapped'` を含む）と番地の決め方（`AddressSource`）を持つ。矢印は番地を箱（`FlowNode`）に持たせ、役目は `fetch`・`transfer`・`operand`・`result`・`condition`・`jump`・`stack`・`vector`・`exchange`。フラグの理由は、`N` を `fixed-set` / `fixed-reset` で表し、`iff2` を `copied-iff2` にし、`copied-carry`・`counter-zero`・`loaded`・`exchanged`・`condition`・`operand` を足した。
  * `ValueWrite.oldValue` を `number | undefined` にした（I/O のポートへの出力には旧値が無い）。
  * CPU の状態（`IFF1`・`IFF2`・`IM`・`halted`）の変化も、書き先（`cpu-state`）に挙げる（`DI`・`EI`・`IM`・`HALT`・`RETN`・割り込みの受け付け）。`PC` は、分岐が成立したときだけ書き先に挙げる。`R` は、停止中の 1 サイクルと `LD R,A` のときだけ。
  * 条件の判定は、フラグ → 制御部の矢印（`condition`）と、判定に使ったフラグ（`role: 'used'`、理由 `condition`）で表す。`DJNZ` は、`B` → ALU → `B` と、`B` → 制御部の矢印。
  * 割り込みの受け付けでは、IM 0・IM 2 のデータバスの値を、発生元 → 制御部の矢印（`vector`）にする。IM 2 は、表 → `PC` の矢印（`vector`）。
* 命令の名前は 68（表の 798 の形が使う名前のすべて）。グループの形の数: 8bit の転送 159、16bit の転送 21、特別なレジスタの転送 4、スタック 12、交換 6、8bit の算術・論理 120、8bit の増減 28、16bit の算術 20、16bit の増減 12、A の操作 5、A のローテート 4、ローテート・シフト 80、4 ビットのローテート 2、ビットの検査 80、ビットのセット・リセット 160、ジャンプ 17、`DJNZ` 1、コール・リターン 28、入出力 16、ブロック 16、制御 7（計 798）。
* テスト（`tests/explain/`、新規）:
  * `consistency.test.ts`: S2b-3 (e) の突き合わせ。850 の並び（プレフィックスごとの数も確かめる）を、ROM と RAM のボードのメモリの割り当てで、でたらめなメモリ・ポートの入力・状態・即値・変位・置く番地で 6 回ずつ実行する。0 回目と 1 回目は、条件の 4 つのフラグをすべて 0 / 1 にし、`B` = 1 / `BC` = 1 にする（条件つきの命令と `DJNZ` は、成立と不成立の両方を必ず通る。テストで確かめる）。すべての並びで例外を出さないこと。意味を入れたグループでは: 元のレジスタの値が実行前の値と同じ。書き先の旧値・新値が実行の前後の値と同じで、実行前の状態に書き先と決めたフラグを当てると実行後の状態になる（`PC`・取り出しで進む `R`・ビット 3・5 を除く）。メモリの読み書き（元・書き先・矢印）と取り出しの矢印と I/O が記録と同じ。書けたか（`writeStatus`）が記録と同じ。分岐の成立・飛び先・`DJNZ` の `B`、判定に使ったフラグが条件の調べるフラグ。形ごとに、書き先のレジスタ・状態が、どれかの回で実際に変わる（同じレジスタへの転送 11 形を除く）。割り込みの受け付け（IM 0・1・2 と NMI、停止中からを含む）・停止中の 1 サイクル・未実装の並びも確かめる。
  * `values.test.ts`: 代表の命令を、決めた値で（`LD (IX+d),n` の負の変位、ROM への書き込み、`0xFFFF` の次の `0x0000` が ROM の 16bit の書き込み、`LD HL,(nn)`、`LD A,I` の `P/V`、`LD A,R`、`PUSH`・`POP AF`・`EX (SP),IX`・`EX AF,AF'`、`JR` の後ろへの変位、`JP Z` の不成立、`DJNZ` の両方、`CALL`、`RET NZ` の不成立、`RETN`、`RST`、`IN B,(C)` のフラグ、`OUT (n),A`、`DI`、`HALT`、IM 2 と IM 1 の受け付け）。
  * `mnemonic.test.ts`（798 の形がどれも 1 つのグループに入る。グループごとの数。被演算子の種類）、`state.test.ts`（実行前の状態。`IM` が 2 から変わる場合を含む）、`boundaries.test.ts`（explain は core と assembler の公開 API だけを import し、core・assembler・roms は explain を import しない）。
  * `tests/ui/boundaries.test.ts`: UI と model は、explain の公開の入口だけを import してよい。explain は UI を import しない。
  * `tests/helpers/instruction-table.ts`: 表のすべての並びを書き出す `tableSequences` を足した。
* 突き合わせの違い（S2b-3 (e) の 3）: メモリの読み書きは、1 命令の中の順を問わずに比べる。16bit の値を 1 本の矢印・1 つの書き先にするので、バイトの順（`PUSH` は上位バイトを先に書く）は持たない。I/O は順も比べる。
* 結果: 型の検査・lint が通る。テストは 168 ファイル、6,851 件が通る（ほかに 1 件を飛ばす。ステップ 0 の 6,714 件に、explain の 129 件と UI の境界の 8 件を足した）。
* 変異チェック: わざと壊した 34 通り（転送の元と書き先の入れ替え、`PUSH` の番地、`POP` の `SP`、`LD A,I` の `P/V`・`S`、`EX AF,AF'` のフラグ、`EXX`・`EX (SP),HL` の片側、条件のフラグ、`DJNZ` の判定、戻り先、`RETN` の `IFF1`、不成立の `CALL`、条件の判定、`IN r,(C)` のパリティ、`DI` の `IFF2`、`IM`、取り出しの矢印、変位の向きと符号、16bit の書けたか、`R` と `PC` の読む値、フラグの `changed`、ポート `(C)`、IM 0 のデータバスの値、割り込みの `IFF2`・`halted`、停止中の `R`、`stateBefore` の `IM`、ポートの機器、条件の読み分け、グループの表）のうち、はじめは 32 通りを検出した。見逃した 2 通りのうち 1 つはテストの不足で（実行前の `IM` が 2 の場合が無かった）、CPU の状態の書き先の旧値を実際の実行前の値と比べる見方と、`IM 2` から `IM 1` へ移るテストを足して検出するようにした。もう 1 つは結果の変わらない書き換えだった（1 つだけの被演算子が条件の名前になるのは `RET cc` だけ）ので、条件の読み分けを簡単な形に書き直し、その形を壊すと検出することを確かめた。境界のテストは、explain から core の内部への import を 1 行足すと検出した。

**ステップ 2: explain の演算**（2026-12-16）

* `src/explain/`:

| ファイル | 中身 |
| :--- | :--- |
| `arithmetic.ts`（新規） | 8bit の算術・論理、8bit の増減、16bit の算術、16bit の増減、A の操作（`DAA`・`CPL`・`NEG`・`SCF`・`CCF`） |
| `rotate-bit.ts`（新規） | A のローテート、ローテート・シフト、4 ビットのローテート（`RLD`・`RRD`）、ビットの検査、ビットのセット・リセット |
| `block.ts`（新規） | ブロックの転送・比較・入出力（1 回ぶんと、くり返す形） |
| `bits.ts` | 桁上がり・桁借り（ビット 3 / 11 から）とオーバーフローの計算を足した |
| `explainer.ts` | 演算の矢印（元 → ALU、ALU → 書き先、ALU → フラグ）、演算に使ったフラグ（フラグ → ALU の矢印つき）、求めた結果と記録を比べる `expectResult` を足した |
| `explain.ts` | 21 のグループのすべてに、意味を入れた（ステップ 1 の仮の `pending` を外した） |

* 決めたこと:
  * フラグの値は、実行前の値から意味のとおりに求める（core の ALU は使わない。桁上がりは下の桁の足し算、オーバーフローは符号の比べ方で、core とは別の式にした）。求めた結果（書き先の新しい値）も、記録と比べる（`expectResult`。合わなければ例外。意味の表の誤りなので、突き合わせのテストが見つける）。
  * 演算の矢印: 元 → ALU（`operand`）、演算に使ったフラグ → ALU（`operand`。値はそのフラグの 0 / 1）、ALU → 書き先（`result`）、フラグを決めたときは ALU → フラグ（`result`。値は実行後の `F`）。`CP`・`BIT`・`SCF`・`CCF` は、ALU → フラグだけ。
  * 演算に使ったフラグ（`role: 'used'`、理由 `operand`）: `ADC`・`SBC` の `C`、`RL`・`RR`・`RLA`・`RRA` の `C`、`CCF` の `C`、`DAA` の `N`・`H`・`C`。
  * `DAA` の `H`・`C` の理由は `daa-adjust`、`N` は変えない（決めたフラグに入れない）。`ADD HL,ss`・`ADD IX,pp`・`ADD IY,rr` は `H`・`N`・`C` だけ。`BIT` の `S`・`P/V` は `unspecified`（この CPU の値: `S` は bit 7 を調べて 1 のとき、`P/V` は `Z` と同じ）。ブロックの入出力は `Z`（`counter-zero`）と `N` だけ。
  * ブロック命令: 書き先は、転送先（メモリ・ポート）、ポインタ（`HL`・`DE`）、カウンタ（`BC`・`B`）の順。くり返す形では、カウンタ → 制御部の矢印（`condition`）と、続けるときの制御部 → `PC` の矢印（値は命令の先頭の番地）。`PC` は書き先に挙げない（S2b-3 (b)）。
* テスト:
  * `consistency.test.ts`: 突き合わせを、850 の並びすべてに広げた（ステップ 1 の、意味を入れたグループだけの限りを外した）。試す回数を 16 にした（6 回では、`SET`・`RES` のレジスタの形で、そのビットが 6 回とも初めから同じ値になることがあった）。2 回目は A を `(HL)` の値にして、`CPIR`・`CPDR` が見つかる場合を必ず通る。ブロック命令の見方（続けるなら `PC` が命令の先頭、カウンタ、見つかったか、くり返す形か、`PC` を書き先に挙げない、戻す矢印）と、判定・演算に使ったフラグとフラグの箱から出る矢印の値が同じ、を足した。境目の値の総当たり（S2b-3 (e)）を足した。
  * `values.test.ts`: S2b-8 の代表（`ADD A,B` のハーフキャリーとオーバーフロー、`SBC HL,DE`、`DAA`、`BIT 7,(IX+d)`、`LDIR` のくり返しと終わり、`CPIR` で見つかった場合）に加えて、`CP n`、`ADD HL,BC`、ROM への `INC (HL)`、`CCF`、`NEG`、`RL C`、`RLCA`、`RLD`、`SET`、`OTIR`。
* 速さ: Node で、850 の並びの説明を 20 回くり返して測り、1 回の `explainStep` は平均約 0.5 マイクロ秒（S2b-7 の見込みどおり。ブラウザでの速さはステップ 6 で測る）。
* 結果: 型の検査・lint が通る。テストは 168 ファイル、6,872 件が通る（ほかに 1 件を飛ばす。explain のテストが 129 件から 150 件になった）。
* 変異チェック: ステップ 2 のコードをわざと壊した 34 通り（`SBC` の被演算子、`ADC` のハーフキャリー、借り、`AND` の `H`、`INC` の `P/V`、`DEC` の `H`、`ADD HL,ss` の `C` と `S`・`Z`・`P/V` を変えないこと、`DAA` の補正の境目と `H`、`CCF` の `H`、`NEG`、`CPL` の `H`、`SRA`、`RRA` の `C`、パリティ、`RLCA` の `C`、`RRD`、`BIT` の `S`・`P/V`、`SET`、`CPIR` の見つかったら終わる、`P/V`、`H`、ブロック入出力の `Z`、`LDI` の `DE`、戻す矢印、ALU → フラグの値、フラグ → ALU の値、ALU へのメモリの矢印、グループの表、オーバーフローと桁上がりの式）のうち、はじめは 30 通りを検出した。見逃した 4 通りはどれもテストの不足で（`INC` の `0x7F`、和がちょうど `0xFFFF` の `ADD HL,ss`、下の桁が 9 の `DAA`、演算に使ったフラグの矢印の値）、境目の値の総当たりと、使ったフラグと矢印の値を比べる見方を足して、検出するようにした。ステップ 1 の 34 通りも、テストを変えた後に、すべて検出することを確かめた。

**ステップ 3: model と辞書**（2026-12-16）

| ファイル | 中身 |
| :--- | :--- |
| `src/ui/model/explain-text.ts`（新規） | `describeExplanation`: 説明から帯の行（見出し・意味・実際の値・フラグの理由・T ステート）を作る。命令の名前ごとの意味の表（`Record<Operation, …>`）、フラグの理由の表（`Record<SetReason, …>`） |
| `src/ui/i18n/en.ts`・`ja.ts` | `explain` の節: 案内の文、見出し、意味、条件、割り込みの受け付け、値の文（ポートと機器、書けなかった理由、比べるだけ、`BIT`、`DAA`、分岐とくり返し）、フラグの呼び名と理由、T ステート。日本語のフラグの呼び名はカタカナ（`N` は「減算」のまま）。フラグのパネルのツールチップの「符号（Sign）」を「サイン（Sign）」にした（S2b-10 の 2） |

* 決めたこと（S2b-5 (a) に書いた）:
  * 行の形（`ExplainLines`）: 見出し、意味、値の行（0 行以上）、フラグの行（`{ text, changed }`。画面が変わったものを強調できる）、T ステート（未実装では undefined）。
  * 判定・演算に使ったフラグは、2. の中で示す（式の `+ C(1)`、`DAA` の「N = 0, H = 1, C = 0 と A から」、判定の「Z = 1 なので」）。3. は命令が決めたフラグだけ。そのため、理由の表から `condition`・`operand` を外した（来たら例外）。
  * 書き先は、どれかの行に必ず出す: 主な行（転送・式・入れ替え）に入らなかった書き先は「名前: 前 → 後」で足す。ただし、分岐の文が示す `PC` は足さない。
  * 意味の被演算子は、逆アセンブルした文をそのまま使う（`(IX+0x05)`、相対ジャンプは飛び先の番地）。
  * 英語の `BIT` の不定のフラグは “unspecified in the manual” とした（文に `undefined` が紛れていないかを調べるテストと、ぶつからないように）。
* テスト（`tests/ui/model/explain-text.test.ts`、新規。116 件）:
  * 代表の命令を決めた値で実行し、日本語の行を丸ごと確かめる（`ADD A,B`、`ADC`、`CP (HL)`、`SUB n` のオーバーフロー、`ADD HL,DE`、`SBC HL,DE`、`DEC`、ROM への `INC (HL)`、`DAA` の足し算と引き算、`CPL`・`NEG`・`SCF`・`CCF`、`RL B`・`SRL`・`RRCA`・`RLD`・`BIT 7,(IX+d)`・`SET`、`LD (nn),A`・`LD A,n`・`LD HL,nn`・ROM への書き込み・`LD A,I`、`PUSH`・`POP AF`、`EX` の 3 つの形と `EXX`、`OUT (n),A`・`IN r,(C)`・`OUT (C),r`、`EI`・`IM`・`HALT`・`NOP`、`JP Z` の成立・`JR NZ` の不成立・`JP nn`・`JR`・`JP (HL)`、`DJNZ` の両方、`CALL`・`RET`・`RET NZ` の不成立・`CALL C` の成立・`RST`・`RETN`、`LDIR` のくり返しと終わり・`LDI`・`CPIR` で見つかる・`OTIR`、IM 2・IM 1（停止中から）・IM 0・NMI の受け付け、停止中の 1 サイクル、未実装の並び、割り当ての無い番地への書き込み）。68 の命令の名前ごとに、代表の形の意味（日本語）。英語の代表と単数・複数。案内の文、カタカナの用語、ツールチップ。
  * 全並び（850 × 16 回。でたらめな状態の作り方はステップ 2 の突き合わせと同じ）: 日英とも例外を出さない。空・前後の空白・`undefined` の文が無い。英語の文に日本語が無い。数は 2 桁か 4 桁の大文字の 16 進。書き先がどれも値の行に出る（分岐の文が示す `PC` を除く）。フラグの行の数が決めたフラグの数と同じで、変わったものが先。条件の文（成り立つときのフラグ）と判定の文（実行前のフラグ）と成立したかが食い違わない。「押し出された bit n」が、元の値の bit n と、実行後の `C` で合う。68 の名前と 21 の理由をすべて通る。
  * 辞書の使い残し: 英語の辞書の `explain` を、読んだ葉を記録する `Proxy` で包み、全並びと、全並びでは通らない場合（割り込みの受け付けの 4 種類、停止中、未実装、割り当ての無い番地、ポートの機器 7 つ）を文にして、読まれない葉が案内の 2 つ（画面が使う）だけであることを確かめる。日本語の辞書が同じ形であることは、`tests/ui/i18n/messages.test.ts` が確かめる。
* 速さ: 全並びのテストで、850 × 16 の説明を日英の文にして調べるのに約 70 ミリ秒（1 回あたり数マイクロ秒。作るのは止まったときと遅い速度のときだけ。S2b-7）。
* 結果: 型の検査・lint が通る。テストは 169 ファイル、6,988 件が通る（ほかに 1 件を飛ばす。ステップ 2 の 6,872 件に、model の 116 件を足した）。
* 変異チェック: model と辞書をわざと壊した 39 通り（`SUB` の書き先、`JP (IX)` の読み分け、`IN` のポートの読み分け、条件の文、`ADC` の演算子、`CP` の結果、`INC`・`DEC` の演算子、`RL` の `C`、`BIT` のビット、`JP (HL)` の転送、`DAA` の補正、`CALL` の積む先、`RETN` の `IFF1`、不成立の次の番地、見つかったら終わる、くり返しで戻す番地、T ステートの成立と不成立・くり返しと終わり、IM 2 の `I` とデータバスの値、`PC` の行を除く条件、残りの書き先の書き方、書けなかった理由、10 進と 16 進、変わったフラグを先に、`P/V` の呼び名、bit 15、下の 12 ビット、16bit の範囲、押し出すビット、`SLL` の向き、16bit の幅、`BIT` の不定の `S`・`P/V`、`DAA` の `H`・`C`、日本語の意味、英語の単数・複数、日本語の停止中の文、被演算子の分け方、`EXX` の組、カウンタの桁）のうち、はじめは 34 通りを検出した。見逃した 5 通り（`JP (IX)`、`PO` の条件の文、`DEC` の演算子、`SLL` の押し出すビット、日本語の `INC` の意味）はどれもテストの不足で、命令の名前ごとの意味の表、条件の文と判定の食い違いの見方、押し出されたビットと元の値を比べる見方、`DEC` の式を足して、すべて検出するようにした。

**ステップ 4: 命令解説バー**（2026-12-16）

| ファイル | 中身 |
| :--- | :--- |
| `src/ui/model/explain-text.ts` | `buildExplainBand`（帯に出すもの: 案内・連続実行中・説明・説明できない）と `explainsWhileRunning`（毎秒 10 命令以下か）を足した（S2b-5 (a)） |
| `src/ui/panels/ExplainPanel.tsx`（新規） | 解説の帯（S2b-6）。既定で開き、見出しのボタンで開閉する（覚えない）。`aria-live` にしない |
| `src/ui/App.tsx` | 帯を `<main>` の先頭に置いた |
| `src/ui/i18n/en.ts`・`ja.ts` | `explainPanel` の節（帯の名前・値とフラグの並びの名前・「（変化）」）と、`explain.failed` を足した |

* 決めたこと:
  * 説明できないとき（`explainStep` の例外。ステップと状態が組でないとき）は、帯に「このステップは説明できませんでした」を出し、画面を止めない（S2b-3 (d)）。ふつうは起きない。
  * 毎秒 10 命令以下の速度でも、連続実行を始めてまだ 1 つも実行していないあいだは、連続実行中の案内にする（前の位置の解説を出し続けない）。（S2b-12 (c) の注: この文はコードと食い違っていた。コードは、着いたステップ（`lastStep`）が無いときだけ案内にし、Step などの後に始めたときは、CPU が次のステップを実行するまで今の位置の説明のまま（S2b-12 (k)）。帯の高さが変わらないので、コードのほうを残し、S2b-5 (a) の文を直した。）
  * 見出しと意味のあいだに空白の文字を入れた（見た目の間は余白で空けるが、読み上げとコピーで 2 つがつながらないように）。
* テスト:
  * `tests/ui/panels/explain-panel.test.tsx`（新規。15 件）: 帯の場所（`<main>` の先頭、ソースと逆アセンブルの前）と開閉（`aria-expanded`、開いているときだけの `aria-controls`、`localStorage` に書かないこと、閉じたあいだに Step しても開けば今の解説）、`aria-live` が無いこと、案内と Step の後の行、フラグの並び（変わったものが先、色、読み上げの「（変化）」、並びの名前）、未実装の並び、連続実行中（速度 100 では案内で、止めると説明。速度 10 ではフレームごとに説明。連続実行中に速度を変えたとき）、過去の位置（Step Back・スライダーの位置 0 と 1・検索）、英語の画面と言語の切り替え、説明できないとき。
  * `tests/ui/model/explain-text.test.ts`（116 件 → 119 件）: `buildExplainBand` の案内と説明、速度ごとの連続実行中（`1`・`10` だけが説明する。実行前は案内）、説明できないとき（記録のバイトが 1 命令でない、書き込みの記録が無い）。辞書の使い残しの見方に `buildExplainBand` も通し、読まれない葉が無いことを確かめるようにした（ステップ 3 では、案内の 2 つを除いていた）。
  * `tests/ui/panels/lang-toggle.test.tsx`: 画面の区画の名前の一覧の先頭に、帯を足した。
* ブラウザ（Chrome、開発サーバー）で確かめたこと: 帯が実行コントロールの下・ソースの上にあること、Step での行（`LD SP`、`XOR A` のフラグの並び、`OUT (0x10),A`）、速度 100 の連続実行中の案内、速度 10 の連続実行中の説明（`RET`・`DJNZ`）、Pause の後の説明、英語の画面、開閉、`aria-live` が無いこと、エラーの出力が無いこと。確かめた後、言語の選択（`localStorage` の `z80-lens.lang`）を消した。
* 結果: 型の検査・lint が通る。テストは 170 ファイル、7,006 件が通る（ほかに 1 件を飛ばす。ステップ 3 の 6,988 件に、model の 3 件と画面の 15 件を足した）。
* 変異チェック: model・画面・App をわざと壊した 17 通り（連続実行中に説明する速さの境目と設定の種類、実行前の案内、連続実行中の扱い、説明できないときの案内、既定の開閉、`aria-controls`、閉じたときに作らないこと、`useMemo` の依存の `lastStep` と `speedId`、読み上げの「（変化）」、変わったフラグの色、`data-changed`、値の並びの名前、説明できないときの色、`aria-live`、帯を置かない）のうち、15 通りを検出した。見逃した 2 通り（`useMemo` の依存から `lastStep` または `speedId` を外す）は結果の変わらない書き換えだった（スナップショットは出すたびに `cpu` を新しく作るので、`lastStep` や速度が変わるときは `cpu` も必ず変わる）。

**ステップ 5: Instruction Flow 図**（2026-12-17）

| ファイル | 中身 |
| :--- | :--- |
| `src/ui/model/flow-view.ts`（新規） | `buildFlowView`: 箱の固定の配置、光らせ方、矢印のまとめと色分け、道筋、札の文と場所（S2b-5 (b)） |
| `src/ui/panels/FlowDiagram.tsx`（新規） | 図の SVG（S2b-6）。CPU の枠、箱と枠、色ごとの矢じり、矢印と札、動きの class |
| `src/ui/panels/ExplainPanel.tsx` | 図の開閉のボタンと、文の下の図。受け取るスナップショットに `effect` を足した |
| `src/ui/browser-flow.ts`（新規） | 図の開閉を `localStorage` に読み書きする（S2b-5 (c)） |
| `src/ui/model/effects.ts`・`src/ui/theme.css` | 図の動きの class（`flow-draw`・`flow-fade`）と、`prefers-reduced-motion` で止める決まり |
| `src/ui/i18n/en.ts`・`ja.ts` | `explainPanel` に、図のボタンの名前（「データの流れの図」）、図の名前、訳す 4 つの箱の名前を足した |

* 決めたこと（S2b-5 (b)・S2b-6 に書いた）:
  * 箱の座標は固定にし、矢印の道筋だけを探す（箱を自動で並べると、ステップごとに箱が動いて読みにくいため）。道筋は格子から探し、箱の組ごとに覚えておく（2 回目からは探さない）。逆向きの 2 本は左右に分ける。CPU の外どうしは左に膨らむ線、同じ箱の中は輪、レジスタどうしは枠の下の弧。
  * 札は、言語によらない短い文にした（場所の名前と値だけ。訳さないので、日英で図が変わらない）。番地は `(0x8000)` の形（逆アセンブルの書き方と同じ）。
  * レジスタとフラグの箱は `written` にせず、`used` までにした（中の枠で示す）。ブラウザで、`A` を書いたときにレジスタの箱全体が書き込みの色になり、どれが変わったか読めなかったため。
  * 番地を出したレジスタ（`HL`・`IX` など）も光らせる（矢印は番地を運ばないので、そのままでは光らない）。スタックの命令では `SP` への矢印が無いので、`SP` の箱に増減を添える。
  * 図のボタンは、帯が開いているときだけ出す（図は帯の中にあるため）。
  * 動きは、設計の「線を引く・札を光らせる」を、「線と札を浮かび上がらせ、実線は線を引く」にした（破線に線を引く動きを付けると、破線の模様が崩れる。札だけを光らせるより、矢印ごと出るほうが、どこが動いたか分かる）。
* テスト:
  * `tests/ui/model/flow-view.test.ts`（新規。31 件）: 代表の命令の箱・枠・矢印・札（`LD A,B`、`HL` が光る `LD (HL),A`、`LD A,n`、`LD SP,nn`、`ADD A,B`、`ADC`・`DAA` のフラグの札、`RLD`・`ADD IX,BC` の札の行の分け方、`EX DE,HL`・`EXX`・`EX AF,AF'`、`EX (SP),HL` の書き込みの色、`PUSH`・`POP`、`INC SP`、`JP Z`、`JR NZ` の不成立、`DJNZ`・`JP (HL)`、`CALL`・`RET`・`RST`、`OUT`・`IN`、`LDIR` の輪、`OTIR` の左に膨らむ線、ROM への書き込みの ✕、割り当ての無い番地、番地の範囲、IM 2・NMI・停止中・未実装の並び、`LD A,A` の輪）、枠と箱の座標、同じ入力で同じ図。全並び（850 × 16 回）: 矢印がほかの箱をまたがず図に収まる、札が図に収まり、箱・枠・ほかの札に重ならない（レジスタどうしの札は、レジスタの箱の枠より下）、札の文の形、フラグの矢印の名前、どの `flows` もどれかの矢印に入る、書き先の枠と箱が光る、`SP` の増減の決まり、矢印の数が `flows` の数以下。
  * `tests/helpers/explain-sweep.ts`（新規）: 全並びの試し方（でたらめな状態とバイト）を `explain-text.test.ts` から移し、`flow-view.test.ts` と共に使う。
  * `tests/ui/panels/explain-panel.test.tsx`（15 件 → 22 件）: 図の開閉（既定で閉じる、`aria-expanded`・`aria-controls`、`localStorage` に覚える、覚えた値で始まる、読み出しの例外で閉じる）、帯を閉じるとボタンも図も無い、図の名前と箱の名前（日英）と矢印、図が帯の文の後、動きの class（Step のたびに付け直す。破線には線を引く動きが無い）、連続実行中（速度 100 では描かない、Pause の後は動かない、速度 10 では動きなしで描く）、過去の位置（Step Back・スライダーの位置 0）。
  * `tests/ui/browser-flow.test.ts`（新規。4 件）: 読み書きと値の形、`localStorage` の取り出しと読み書きの例外。
  * `tests/ui/model/effects.test.ts`（10 件 → 11 件）: 図の動きの class の名前と、`theme.css` のすべての動きの class が `prefers-reduced-motion` で止まること。
* ブラウザ（Chrome、開発サーバー）で確かめたこと: 図の大きさ（幅 800）、`LD SP`・`XOR A`・`OUT`・`CALL`（`SP −2`、`PC` → `RAM`、制御部 → `PC`）・`DJNZ`、打ち込んだ試しのプログラム（`LDIR` の輪、`LD A,B` の弧、`EX DE,HL`、`EXX`、`PUSH BC`、ROM への書き込みの ✕）、英語の画面、エラーの出力が無いこと。確かめた後、`localStorage` の `z80-lens.flow`・`z80-lens.lang` を消した。その後に、札が避けるものをレジスタの箱の上の部分にまとめた（全並びのテストで確かめた。ブラウザではステップ 6 で見る）。
* 速さ: 全並びのテスト（850 × 16 の図の組み立てと調べ）で約 0.4 秒。道筋の探索は箱の組ごとに 1 回で、あとは覚えた線を使う。
* 結果: 型の検査・lint が通る。テストは 172 ファイル、7,049 件が通る（ほかに 1 件を飛ばす。ステップ 4 の 7,006 件に、図の model の 31 件、画面の 7 件、開閉の読み書きの 4 件、動きの 1 件を足した）。
* 変異チェック: 図の model・画面・開閉の読み書き・CSS をわざと壊した 47 通り（箱の決め方、16bit の組と `IXH` の枠、箱を `used` までにすること、番地のレジスタ、書けなかった書き先、フラグの枠の 2 つの状態とビット、`SP` の増減の符号と出す条件、フラグの矢印の名前、札に書かない名前、番地の括弧、入れ替えのまとめと札、取り出しの札、1 行にまとめる長さ、条件・外との入れ替え・I/O の色、逆向きの 2 本の分け方、箱をまたぐ重さ、道筋の調べ方の細かさ、弧の深さ、外どうしの線、輪の札の向き、札どうしの重なり、弧の札の範囲と弧の下の候補、ポートの機器、割り込みの印、札が避けるもの、✕、既定の開閉、覚えること、`aria-controls`、帯を閉じたときのボタン、2 つの動きの class と付け直し、破線の線を引く動き、日本語の箱の名前、図の名前、開閉の読み出しの 2 つ、`prefers-reduced-motion`、`pathLength`）のうち、はじめは 41 通りを検出した。見逃した 6 通りのうち 2 通り（フラグの枠の `loaded` の判定、道筋が図の外に出る判定）は結果の変わらない書き換えだったので、コードから外した（`POP AF`・`EX AF,AF'` のフラグも `role: 'set'` を持つ。道筋は両端と制御点の三角の中にあり、どれも図の中なので外に出ない）。代わりの 2 通り（決めたフラグの枠、道筋の調べ方の細かさ）を入れた。1 通り（札が避ける枠）は、避けるものをレジスタの箱の上の部分にまとめて書き直し、その形を壊すと検出する。残る 3 通り（弧の札を収める範囲、弧の下の候補、日本語の箱の名前）はテストの不足で、見方を足して、47 通りすべてを検出するようにした。

**ステップ 6: 仕上げ**（2026-12-17）

速さ（ブラウザ。Chrome、`vite build` したものを `vite preview` で配った。測り方は S2a-11 のステップ 6 と同じ: 0.5 秒ごとに累計の差から求めた値、`requestAnimationFrame` の数、その呼び出し 1 回の処理時間。解説の帯と図を開き、Step で図を 1 度描いてから走らせた）:

| CPU の状態 | サンプル | 設定 | 実測 | 画面の更新 | フレームの処理時間 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 速い | LED カウンタ | 4 MHz | 3.99 M T-states/s（3.98〜4.10。15 秒。328 k inst/s） | 60 fps（59.6〜61.6） | 平均 0.70 ms、最大 1.1 ms |
| 速い | BASIC（`10 A=A+1` / `20 GOTO 10` を `RUN`） | 4 MHz | 3.99 M T-states/s（3.98〜4.09。478 k inst/s） | 60 fps（59.7〜61.3） | 平均 0.46 ms、最大 0.8 ms |
| 速い | LED カウンタ | 10 inst/s（連続実行中も、フレームごとに解説と図を作る） | 10 inst/s（108 T-states/s） | 60 fps（59.7〜61.8） | 平均 0.06 ms、最大 0.8 ms |
| 速い | LED カウンタ | 最高速 | 118〜137 M T-states/s（9.7〜11.2 M inst/s） | 60 fps | 平均 6.5 ms、最大 8.1 ms |

* **要件の「解説バーと図を開いたままでも 4 MHz」を満たした**（LED カウンタでも BASIC でも、Stage 2a の同じ測り方の値と同じ）。4 MHz の連続実行中は、帯が案内の文で、図は描かない（`data-explain-state` が `running`、図の要素が無い）。止めると、最後の命令の解説と図が出て、図は動かない（S2b-6）。
* 最高速で、帯を開いたときと閉じたときを、7 秒ずつ交互に 2 回比べた: 開く 136.6・136.0 M、閉じる 136.2・135.3 M。差はばらつきの範囲（連続実行中の帯は、案内の文を出すだけ）。表の最初の 1 回（118 M）は、CPU の状態の揺れとみる（P3-7）。
* CPU が遅い状態（`taskpolicy -b`）では測っていない（S2b-7。了解が要る）。

ブラウザで確かめたこと（同じビルド。日本語と英語）:

* 図: 打ち込んだ試しのプログラム（`LD SP`・`LD HL`・`LD DE`・`LD BC`、`LDIR` のくり返しと終わり、`LD A,B`、`EX DE,HL`、`EXX`、`PUSH BC`、ROM への `LD (nn),A`、`OUT (0x10),A`、`LD IX`、`LD (IX+5),A`、`ADD A,(IX+5)`、`IN A,(0x00)`、`LD (nn),HL`、ROM への `LD (HL),n`、`LD A,L`、`POP DE`）を Step で進め、箱・枠・矢印・札を見た。
* 見つけて直したこと（`flow-view.ts`）:
  1. **短い矢印の札が、矢じりを隠した。** `PUSH BC` のレジスタ → `RAM` の矢印（長さ約 50）で、札が線の真ん中から矢じりまでを覆い、`RAM` への矢印と読めなかった。札は、自分の矢印の両端から 10 まで（矢じりと、線の出どころ）を隠さない場所に置くようにした（`Route.keepClear`）。
  2. **札が線から離れた。** `ADD A,(IX+5)` の ALU → フラグの札 `F 0x40` が、線から 36 離れた所（フラグの箱の上）に置かれた。札の候補の真ん中を `t = 0.5` の点にしていたので、曲げる点が片側に寄ったまっすぐな線では、候補が線の真ん中から 10 ずれ、近くに置ける候補が無かった。候補の真ん中を、線の長さの真ん中の点にした（`middleOf`）。
  * 全並び（850 × 16）で、札と自分の矢印とのあいだを数えた。直す前は、ALU → フラグの札の 4,496 件が 36 離れていた。直した後は、ALU → フラグはどれも線のそば。いちばん遠いのは、ROM へ即値を書く命令（取り出しと書き込みの 2 本が、制御部と ROM のあいだの狭いところに並ぶ）の札の 36（14 件）。ALU とレジスタのあいだの短い 2 本の札は、両端を避けるので、線から 17 までの所に置くことが増えた（752 件）。
  * テストを足した（`flow-view.test.ts`。件数は変わらない）: 全並びで、札が自分の矢印の両端のあたり（端から 8 まで）を隠さない、札と自分の矢印のあいだが 40 以内、逆向きの 2 本が重ならない（線の真ん中どうしが 20 以上離れる）。代表の命令で、`ADD A,B` の ALU → フラグの札が線から 8 以内、長い弧（`LD A,L`）の札も弧の下。
  * 変異チェック: ステップ 5 の 47 通りに 7 通り（両端を避ける判定、両端から避ける長さ、始まりの側を避けること、矢印の道筋の札の候補を長さの真ん中にすること、長さの真ん中の求め方、道筋の両端を避けないこと、探した道筋を使わないこと）を足した 54 通りを、すべて検出した。逆向きの 2 本を同じ側に曲げる変異（ステップ 5 の 1 つ）は、この修正の後にいったん見逃された（それまでは、札の重なりの見方が、たまたま見つけていた）ので、逆向きの 2 本の見方を足した。弧の下の候補を外す変異も、両端を避けることで `LD A,B` では結果が変わらなくなったので、長い弧の見方を足した。
* 位置の移動: Step のあと、スライダーで位置 2（`XOR A`）・5（`CALL`。`SP −2`）・0（案内。図は無し）へ移り、Step Back・「最新へ」・過去の位置からの Step で、帯と図がその位置へ着いた命令になり、矢印が 1 回動くこと。
* 英語の画面: 図の箱の名前と `aria-label`（`Data flow diagram: Pop the top of the stack into DE`）が英語で、図に日本語が残らない。図のボタンは「Data flow diagram」。
* 図を閉じて読み直すと閉じたまま（`localStorage` の `z80-lens.flow` が `closed`）。コンソールにエラーは無い。
* 確かめていないこと: 狭い画面での横のスクロール（窓の大きさを変えないため）。`prefers-reduced-motion` で止まること（OS の設定を変えないため。CSS の決まりはテストで確かめている）。
* 後片付け: 作ったタブを閉じ、`localStorage` の `z80-lens.flow`・`z80-lens.lang` を消し、`vite preview` を止めた。

ほかに:

* README（日英）の「特徴」の「中を見る」に、命令の解説と、データの流れの図を足した。
* 設計書とコードの突き合わせ: S2b-1〜S2b-8 を読み直した。直したのは、S2b-3 (a) の「呼ぶのは止まっているときだけ」（毎秒 10 命令以下の連続実行中も呼ぶ。S2b-10 の 1）と、S2b-5 (b)・S2b-8 の札の決まり（上の 2 つの修正）。型（`Place`・`AddressSource`・`FlowNode`）、突き合わせのテストで除く形（同じ値を書き戻す形）、core の名前（`INTERRUPT_BUS_VALUE`）は、コードと同じだった。
* 要件（`requirements.md` の Stage 2b の節）との違いは、S2b-10 の 1（毎秒 10 命令以下の速度では、連続実行中も解説と図を作る）だけ。Stage 2b の完了の報告で Gemini に伝える。図の矢印の札は、名前（ニーモニック・レジスタ名・フラグ名は英語のまま。要件）と値と記号（`→`・`⇄`・`✕`）だけで、訳す言葉を持たない。訳す箱の名前と読み上げは日英。
* 結果: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 172 ファイル、7,049 件が通る（ほかに 1 件を飛ばす）。

### S2b-12. Codex レビューへの対応

Stage 2b の実装が終わった時点（コミット `bc40cfa`）で、Codex のレビューを 2 つの単位で受けた（2026-12-17）。

1. 解析層（`src/explain/`。ステップ 1・2: 命令の意味の表、フラグの理由、矢印、突き合わせのテスト）
2. UI（ステップ 3〜6: 解説の文、図の model と画面、開閉の保存）

指摘は 17 件（単位 1: Major 3・Minor 4、単位 2: Major 6・Minor 4）。Critical は無い。2 つの単位で重なるものが 2 組ある（ROM と RAM の境目をまたぐ 16bit の書き込み: 単位 1 の M-2 と単位 2 の M-01。NMI の文: 単位 1 の m-4 と単位 2 の M-02）。確かめた指摘は、どれも再現した。ただし M-05 は、コードの読みは正しいが、起きるのは 1 フレームだけで、直すと画面が跳ねたので、設計の文のほうを直した（下の (c)）。

Codex が「指摘なし」とした主なもの: 命令の演算とフラグの値（8bit・16bit の算術、`DAA`、ローテート・シフト、`BIT`、ブロック命令、`LD A,I`・`LD A,R`、`IN r,(C)`。Codex が 850 の並び × 16 回で、フラグの値と `changed` を実行の前後の `F` と照らし、食い違いは 0 件）。`IX`・`IY` の負の変位、`CALL`・`RST` の戻り先、条件つきの `RET` の不成立、IM 0・1・2 の受け付け。UI では、`src/core/`・`src/assembler/` を変えていないこと、import の境目、辞書の抜け、数の書き方、位置の移動（Step Back・スライダー・検索）、ブレークポイント・Watchpoint、道筋の覚え方、矢印のまとめ、SVG の ID と矢じり、読み上げ、`prefers-reduced-motion`、閉じたあいだに作らないこと、4 MHz の連続実行中に解説と図を作らないこと。

重要度は、こちらの見立てで付け直した（表の「重要度」は Codex → 見立て）。

**(a) 解析層で直したもの**（単位 1）

| 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| M-1: 矢印の端の制御部・ALU・フラグの箱（と割り込みの発生元）が、呼び出しのあいだで同じオブジェクト。返した説明の箱を書き換えると、次の説明の矢印が変わる（制御部の箱の `kind` を書き換えると、次の説明の矢印の先が `alu` になった） | Major → Minor | 端は、いつも新しいオブジェクトにする（`nodeOf`）。`CONTROL`・`ALU`・`FLAGS` は印として残し、`Object.freeze` する。画面は説明を書き換えないので、画面からは起きない（将来の `src/mcp/` などに渡すときのため） | S2b-3 (a) |
| M-2: 16bit の値をメモリに書き、2 バイトが ROM と RAM の境目をまたぐとき（`LD (0x3FFF),HL` は `0x4000` だけ、`LD (0xFFFF),HL` は `0xFFFF` だけが書ける）、書けたバイトが説明から消える。帯は「書けなかった」だけで、図でも書けたバイトの箱が書き先（`written`）にならない（単位 2 の M-01 と同じ） | Major → Major | 書き先に、バイトごとの書き込み（`ValueWrite.bytes`。新しい型 `ByteWrite`）を足した。矢印は、境目をまたぐときだけ、バイトごとの 8bit の 2 本にする（読み出しも）。帯は「（一部だけ書けた: (0x4000) = 0x12。(0x3FFF) は書けなかった: ROM は書き換えられない）」、図は書けたバイトの箱が `written`、書けなかったバイトの矢印だけが破線と ✕ | S2b-3 (b)(c)、S2b-5 (a)(b) |
| M-3: 突き合わせのテストが、フラグの理由（`FlagReason`）を別に確かめていない（値は確かめるが、`half-borrow` を `half-carry` にしても通る） | Major → Minor | テストの中に、命令ごとのフラグの役目と理由の表（`expectedFlags`。Z80 のマニュアルから書いた）を作り、全並びで比べる。今の理由は、どれも表と合った（コードは変えない）。テストの不足なので下げた | S2b-3 (e) の 6 |
| m-1: 命令が決めたフラグが、実行後の `F` と合わなくても例外にならない（`F` を変えた `after` を渡しても、`SCF` が説明を返した） | Minor → Minor | `setFlag` で、実行後の `F` と合わなければ例外にする。画面は `failed` で受け止める（S2b-5 (a)） | S2b-3 (b)(d) |
| m-2: 突き合わせのテストが、元の値の欠け・即値・レジスタを端とする矢印の値と幅・矢印の役目と端の組を見ていない | Minor → Minor | 見方を足した | S2b-3 (e) の 6 |
| m-3: でたらめな配置では、命令が `0xFFFF` から `0x0000` へまたがる場合を通らない | Minor → Minor | 850 の並びを、`0xFFFF`・`0xFFFE` に置いて 2 回ずつ確かめる。飛び先が次の番地と同じ分岐の成立も、実行前の状態から求めた値と比べる | S2b-3 (e) |
| m-4: NMI の文「前の IFF1 を IFF2 に残す」が正しくない。NMI は `IFF2` を変えない（NMI の処理中の NMI で `IFF1` = 0・`IFF2` = 1 のとき、`IFF2` は 1 のまま）（単位 2 の M-02 と同じ） | Minor → Minor | 「（IFF1 を 0 にする。IFF2 はそのまま残し、RETN で IFF1 に戻す）」（英語は “(IFF1 to 0; IFF2 stays as it was, so RETN can restore IFF1)”）にした。ふつうは `IFF1` と `IFF2` が同じ値なので、前の文でも結果の値は合い、違うのは NMI の処理中の NMI だけ。そのため Minor とした | S2b-4 |

**(b) UI で直したもの**（単位 2）

| 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- |
| M-01: 境目をまたぐ 16bit の書き込み | Major → Major | (a) の M-2 | — |
| M-02: NMI の文 | Major → Minor | (a) の m-4 | — |
| M-03: ポート 0x01 への書き込みを「UART の状態」と書く。要件のポートの表では、0x01 は読むとステータス、書くと制御レジスタ | Major → Major | 機器に `uart-control` を足し、ポート 0x01 は読み書きの向きで分ける（`portDevice(port, direction)`）。`OUT (n),A`・`OUT (C),r`・ブロックの出力は「ポート 0x01（UART の制御）」（英語は “UART control”） | S2b-3 (b) |
| M-04: `(C)` のポートの番号を出した `C` と、IM 2 の表の番地を作った `I` が、図で光らない（`(HL)` の `HL` は光る） | Major → Minor | 番地を出したレジスタと同じく `used` にする（`IN C,(C)` の `C` は書き先なので `written` のまま）。ポートと番地は札と帯の文にあるので下げた | S2b-5 (b) |
| M-05: 低速の Run の始めに、前の位置の説明が残る | Major → Minor | 動きは変えず、設計の文を直した（下の (c)） | S2b-5 (a) |
| M-06: 図の飛び先の矢印の色のクラスが、Tailwind の組み込みの `current`（currentColor）になり、実行位置の黄色にならない | Major → Minor | 色の名前を `here` にした（下の (e)）。同じ原因で、Phase 2・3 からの逆アセンブルの実行中の行とスタックの `SP` の行も、文字と背景が黄色になっていなかった（v1.0.0・v1.1.0 も同じ）ので、合わせて直った。実行中の行は左端の黄色の帯と `▶` で分かり、飛び先の矢印は札と `PC` への向きで分かるので下げた | P2-8.6、S2b-6 |
| m-01: NMI と IM 1 の受け付けで、割り込みの発生元の印が光らない（データバスの矢印が無いため） | Minor → Minor | 割り込みの受け付けでは、いつも `used` にする | S2b-5 (b) |
| m-02: レジスタの枠に、実行後の値が出ない（S2b-5 (b) は値を書くとしていた） | Minor → Minor | 設計を変えた: 枠は名前だけ（下の (d)） | S2b-5 (b) |
| m-03: 図・帯を閉じて開き直すと、前の Step の動きがもう一度出る | Minor → Minor | 開いたときの `effect` を控え（`shownEffect`）、同じ番号は動かさない（`pendingEffect`。Stage 1 の演出と同じ関数）。閉じたまま Step してから開いたときも動かさない。要件の「単発移動時のみ」 | S2b-6 |
| m-04: `localStorage` に書けないときも、その画面では開閉が効く。要件の「失敗時は既定オフへフォールバック」と違う | Minor → Minor | 動きは変えず、要件の読み方を設計に書いた（下の (d)） | S2b-5 (c) |

**(c) M-05: 低速の Run の始めに、前の位置の説明が残る**

* Codex の指摘: Step の後に毎秒 10 命令以下で Run すると、最初のフレームまで、Run の前の位置の説明が出る。S2b-5 (a) と S2b-11 のステップ 4 には、「まだ 1 つも実行していないあいだは、連続実行中の案内にする」とある。
* 確かめたこと: コードは、着いたステップ（`lastStep`）が無いときだけ案内にする（Codex の読みのとおりで、設計の文がコードと食い違っていた）。ただし、Run を押してから最初のフレームまで CPU は動いていないので、出ている説明は、今の状態へ着いたステップの説明として正しい。最初のフレームで、毎秒 10 命令以下の速度でも 1 命令進むので、続くのは 1 フレームだけ（再レビュー（1 回目）・（2 回目）の注: 履歴の最新の位置で `HALT` で止まっていて、受け付けられる割り込みが来ていないときは、最初のフレームでも進まない。そのあいだも止まった位置の説明で、正しい。履歴の過去の位置では、止まっていても記録を再生して進む。(k)・(p)）。
* 一度、Run を始めたときに案内にするように直して（Workbench が、低速の Run の最初のステップの前かを持つ）、ブラウザ（本番ビルド）で見た。案内が約 9 ミリ秒だけ出て、帯の高さが 468 → 83 → 468 px と変わり、下の画面が 1 フレームだけ跳ねた。
* そのため、その直しを戻して今の動きを残し、設計の文を直した（S2b-5 (a)。S2b-11 のステップ 4 には注を足した）。画面のテストで、Step の後に速度 1 で Run したとき、最初のフレームまでは今の位置の説明と図のままで、最初のフレームの後はそのフレームの命令の説明になることを確かめる。戻した後のブラウザでは、案内は出ず、帯の高さは 468 px のまま。

**(d) 設計を変えたもの、要件の読み方**

* m-02（レジスタの枠の値）: 枠には名前だけを書き、値は書かない。枠は小さく（多くは 26 × 22。レジスタの箱の横幅に 16 の枠を並べるため）、名前と値（`0x` と 2〜4 桁）を並べる幅が無い。値は、矢印の札（`A 0x2A`）・帯の文（実際の値の行）・レジスタのパネルにあり、図の枠は、どのレジスタを読んだ・書いたかを光らせ方で示す。ステップ 5 で描いたときから名前だけで、設計の文だけが残っていた。S2b-5 (b) を直した。
* m-04（`localStorage` に書けないとき）: 要件は「開閉状態を `localStorage` に保存する（失敗時は既定オフへフォールバック）」。読み出しの失敗は、閉じている（既定）として扱う。書き込みの失敗では、押したボタンのとおりにその画面で開閉し、覚えない（次に開いたときは、前に覚えた値か、無ければ閉じている）。押したボタンが効かないと、壊れたように見えるため。要件の「フォールバック」は、覚えた値を読めないときのことと読んだ。S2b-5 (c) と `browser-flow.ts` のコメントに書いた。
* 要件との違い・読み方として Gemini に伝えるもの: S2b-10 の 1（毎秒 10 命令以下の速度では、連続実行中も解説と図を作る。S2b-11 のステップ 6）に、m-04 の読み方と、m-02（図のレジスタの枠に値を書かない）を足す。

**(e) 色の名前（M-06）**

* `theme.css` の `--color-current` を `--color-here` にし、使う所（逆アセンブルの実行中の行、スタックの `SP` の行、図の飛び先の矢印、エディタの実行中の行）を替えた。
* 直す前のビルドの CSS では、`current` の名前の文字・線・塗りの色のクラスが `currentColor` になっていた（Tailwind 4 の組み込み）。左端の帯の影（`var(...)` で CSS 変数を直接使う）とエディタの実行中の行（CodeMirror のテーマが CSS 変数を直接読む）は、もとから黄色。
* Tailwind は、ソースのコメントとテストの文字列の中の言葉もクラスとして拾う。はじめは `theme.css` とテストのコメントにクラスの形で書いていたので、ビルドの CSS に古い名前のクラスが残った。コメントにはクラスの形で書かないようにし、ビルドの CSS に `here` のクラス（文字・背景・背景の 15%・線・塗り）だけがあることを確かめた。

**(f) テスト**

* `tests/explain/values.test.ts`（40 件 → 47 件）: `LD (nn),HL` の境目（`0xFFFF`・`0x3FFF`。バイトごとの書き込みと、バイトごとの 2 本の矢印）、`LD HL,(0x3FFF)` の読み出しの 2 本、2 バイトとも RAM なら 16bit の 1 本。返した説明の箱を書き換えても次の説明に響かないこと（制御部・ALU・フラグ、割り込みの発生元）、`F` を変えた `after` で `SCF` が例外を出すこと、ポート 0x01 の機器（`IN A,(n)`・`OUT (n),A`・`IN r,(C)`・`OUT (C),r`・`INI`・`OUTI`）。期待する形に `bytes` を足した。
* `tests/explain/state.test.ts`（39 件のまま）: `portDevice` を読み書きの両方で確かめ、ポート 0x01 を分けた。
* `tests/explain/consistency.test.ts`（13 件 → 15 件）: S2b-3 (e) の 6 の見方。置く番地の境目（850 の並び × `0xFFFF`・`0xFFFE` × 2 回）と、飛び先が次の命令の番地と同じ分岐（`F` = 0x00・0xFF）。
* `tests/ui/model/explain-text.test.ts`（119 件 → 121 件）: 一部だけ書けた書き込みの文（日本語の `0x3FFF`・`0xFFFF`、英語、`SP` = 0x0001 の `PUSH`、2 バイトとも ROM なら今までの文）、ポート 0x01 の読み書きの文（日英）、NMI の文と、NMI の処理中の NMI（`IFF1` = 0・`IFF2` = 1）。辞書の使い残しの見方に、一部だけ書けた書き込みの文を足した。
* `tests/ui/model/flow-view.test.ts`（31 件 → 35 件）: ポート 0x01 の機器、`(C)` の `C`（`OUT (C),A`・`IN B,(C)`・`INI`・`OTIR` で光り、`IN C,(C)` は書き先、`OUT (n),A` では光らない）、境目をまたぐ書き込みの 2 本の矢印と札と箱（`0x3FFF`・`0xFFFF`・`PUSH`）、割り込みの印（NMI・IM 1）と IM 2 の `I`（`NOP` では割り込みの印は光らない）。全並びの見方で、書き先の箱をバイトごとに確かめ、`(C)` のポートでは `C` の枠が光ることも確かめるようにした。
* `tests/ui/panels/explain-panel.test.tsx`（22 件 → 25 件）: (c) の低速の Run の始め、図・帯を開き直しても動きを出し直さず、次の Step では動かすこと、閉じたまま Step してから開いても動かさないこと。
* `tests/ui/theme.test.ts`（新規。3 件）: `theme.css` の色の名前が Tailwind の組み込みの言葉（`inherit`・`current`・`transparent`・`black`・`white`）でないこと、実行位置の色（`here`）があること、`src/ui` のクラスが currentColor の色（文字・背景・線・塗りなどの `current`）を使わないこと。
* `tests/ui/panels/memory-panels.test.tsx`: 実行中の行のクラスの名前を合わせた（件数は変わらない）。
* Codex が出したテスト（単位ごとに 1 ファイル）は、そのままは入れず、同じ見方を上のファイルに書いた。
* 結果: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 173 ファイル、7,070 件が通る（ほかに 1 件を飛ばす。ステップ 6 の 7,049 件に 21 件を足した）。

**(g) 変異チェック**

* 指摘への対応をわざと壊した 42 通り（箱の使い回し 2、実行後の `F` との照合 1、ポートの向き 4、一部だけ書けた書き込み 12（矢印を分けない・上位のバイトの番地と値・バイトの領域・`bytes` の欠け・帯の文の 2 つ・図の箱と ✕）、NMI の文 2、`C`・`I`・割り込みの印 3、低速の Run の始めに `lastStep` を消す 1、開き直したときの動き 3、色の名前 3、突き合わせのテストの新しい見方を試す src の書き換え 11（理由の取り違え 3、`used` の `changed`、矢印の役目、矢印の幅、即値の幅と値 2、CPU の状態の値、飛び先が次の番地の分岐の成立、矢印の向き））を、すべて検出した。
* 途中で、1 通り（割り込みの発生元の箱を使い回す）は結果の変わらない書き換えだった（割り込みの場所は、呼ぶたびに作られる）ので外した（`nodeOf` は、どの箱もいつも新しく作る形のまま）。1 通り（帯を開いたときに `effect` を控えない）は、はじめ見逃したので、新しい Step の後に帯を開き直すテストにして、検出するようにした。
* ステップ 6 の 54 通り（図の model など）も、すべて検出する（書けなかった書き先の変異は、バイトごとの書き方に合わせて書き直した）。

**(h) ブラウザで確かめたこと**（Chrome。`vite build` したものを `vite preview` で配った）

* 逆アセンブルの実行中の行とスタックの `SP` の行: 文字が黄色（`rgb(241, 250, 140)`）、背景が黄色の 15%。
* `LD (0x3FFF),HL`: 帯は「(0x3FFF) = 0x1234 ← HL（一部だけ書けた: (0x4000) = 0x12。(0x3FFF) は書けなかった: ROM は書き換えられない）」。図は、`ROM` への破線と ✕、`RAM` への実線で、`RAM` の箱が書き先。`LD (0xFFFF),HL` は、その逆。
* `OUT (0x01),A` は「ポート 0x01（UART の制御）」、`IN A,(0x01)` は「UART の状態」。`OUT (C),A` で `C` の枠が光る。
* `JP` の飛び先の矢印: 線と札が黄色（`rgb(241, 250, 140)`。CPU の中どうしの矢印の文字の色は `rgb(248, 248, 242)`）。
* Step の後の低速の Run: (c) のとおり。
* 図を閉じて開き直すと、動きの class は 0 個（Step の直後は 4 個）。
* コンソールにエラーは無い。後片付け: 作ったタブを閉じ、`localStorage` の `z80-lens.flow`・`z80-lens.lang` を消し、`vite preview` を止めた。

**(i) 再レビュー（1 回目）**

指摘への対応（コミット `2f37a45`）を、同じ 2 つの単位で Codex に見てもらった（2026-12-17）。前回の 17 件は、どれも「直った」か「記録した設計の変更と合う」と判定された（単位 1 の m-2 だけは「一部直った」で、残りが今回の Minor-01・02）。新しい指摘は 8 件（単位 1: Minor 3、単位 2: Major 1・Minor 4）。Critical は無い。どれも再現した（テストの不足は、指摘のとおりにコードを書き換えても今のテストが通ることで確かめた）。

Codex が確かめて指摘なしとしたもの: 境目をまたぐ `LD (nn),rr`・`LD rr,(nn)`・`PUSH`・`POP`・`CALL`・`RST`・`RET`・`EX (SP),HL` の帯・値・箱・札、NMI と IM 0・1 の値と印、`(C)` の `C` と IM 2 の `I` の光らせ方、開き直したときの動き、`localStorage` の扱い、ビルドの CSS の色、`src/core/`・`src/assembler/` を変えていないこと。

| # | 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- | :--- |
| 1 | 単位 1 の Minor-01: `RETN` の `IFF2`、ブロック命令のカウンタ（`LDI` などの `BC`、`INI` などの `B`）を元から消しても、突き合わせのテストが通る（矢印の元にならない元を見ていない）。CPU の状態の元の幅も見ていない | Minor → Minor | テストに、矢印の元にならない元の表（`ARROWLESS_INPUTS`）を作った。表のものは決めた幅で必ず挙げ、表に無い元は、どれかの矢印の元になることを確かめる。CPU の状態の元は 8bit。コードは変えない | S2b-3 (e)、S2b-8 |
| 2 | 単位 1 の Minor-02: 突き合わせのテストに、16bit の値が境目をまたぐ読み書きがほとんど無い（入れ替えと IM 2 の表で分けるのをやめても通る）。逆に、同じ領域の中で分けても通る | Minor → Minor | 境目と割り込みの決めた入力（(l)）を突き合わせ、またぐときだけバイトごとの矢印に分けることを確かめる。分けた矢印は、メモリの端が境目の隣の番地で、値はその番地のバイト | S2b-3 (e)、S2b-8 |
| 3 | 単位 1 の Minor-03: S2b-3 (d) が、ブロック入出力の `C` も「マニュアルでは不定」としている（マニュアルでは変えない） | Minor → Minor | 文を直した（(k)） | S2b-3 (d) |
| 4 | 単位 2 の R-01: IM 2 で、戻り先の積み込みか表の読み出しが境目をまたぐと（`SP` = 0x4001・`I` = 0x90 など）、札がほかの札や制御部の箱と重なる（置ける候補が無いと、最初の候補に置くため） | Major → Minor | 札の控えの候補を足した（(j)）。起きるのは、割り込みの受け付けで、`SP` か表の番地を ROM と RAM の境目に置いたときだけ（ふつうのプログラムでは起きない）。値は帯の文にあるので下げた | S2b-5 (b) |
| 5 | 単位 2 の R-02: IM 2 の、表から `PC` への矢印が、制御部の箱をまたぐ（境目をまたがないふつうの IM 2 でも。ステップ 5 から） | Minor → Minor | 逆向きの 2 本の道筋を、片側がふさがれているときは 2 本いっしょに選ぶ（(j)） | S2b-5 (b) |
| 6 | 単位 2 の R-03: 図の全並びの見方に、境目をまたぐ 16bit の読み書きと割り込みが無い。メモリの箱の見方が、書けなかったバイトの箱を `written` にする誤りを見逃す | Minor → Minor | 全並びの見方に、境目と割り込みの決めた入力を足した。メモリの箱は、書けたバイトがあれば `written`、書けなかったバイトだけなら `used` と、箱ごとにちょうど確かめる。メモリの書き先の `bytes` が、幅のバイト数だけあること | S2b-8 |
| 7 | 単位 2 の R-04: 色の名前のテストが、CSS の変数の前の名前（エディタの `tint` など）、文字列をつないで作るクラス、辺ごとの枠線などの色を見ない | Minor → Minor | テストを広げた（(l)） | S2b-8 |
| 8 | 単位 2 の R-05: `ExplainBand` の `running` のコメントと、S2b-6・S2b-7 の文が、低速の連続実行中の例外を書いていない。「最初のフレームで 1 命令進む」は、`HALT` で止まったまま割り込みが来ないとき正しくない | Minor → Minor | コメントと設計の文を直した（(k)） | S2b-5 (a)、S2b-6、S2b-7 |

**(j) 図の道筋と札（R-01・R-02）**

* 原因（R-02）: 逆向きの 2 本（IM 2 の、`PC` → `RAM` の積み込みと、`RAM` → `PC` の表の読み出し）は、2 本が重ならないように、制御点を線の左右に分けていた。`PC` と `RAM`（`ROM` も）の真ん中を結ぶ線の上の側は、制御部の箱がふさぐので、上の側に回された 1 本が、どの制御点でも制御部をまたいでいた。全並びの見方には割り込みが無かったので、見逃していた。
* 直し方: `routePair` で 2 本をいっしょに決める。まず今までどおり左右に分け、2 本ともほかの箱をまたがなければ、それを使う（今までの図は変わらない）。どちらかがまたぐときは、「2 本の制御点の、線からの距離（符号つき）の差が 56（左右に 28 ずつ）以上」という決まりだけを残し、同じ側も含めて、2 本の重さの和がいちばん小さい組を選ぶ。候補は 16 の格子の点（約 1,100）で、距離の順に並べ、軽い順の前からの最小を持つので、組を全部は試さない。
* 原因（R-01）: 札は、線の長さの真ん中のまわりの格子から、空いている場所を選ぶ。境目をまたぐ IM 2 では、積み込みと表の読み出しが `ROM` と `RAM` への 2 本ずつ（と割り込みの発生元からの 1 本）になり、`PC` のまわりの狭いところに 5 本の札が集まる。真ん中のまわりがふさがると、最初の候補（真ん中）に置いていた。
* 直し方: 箱から箱の線には、控えの候補（`fallbackCandidates`）を持たせる。線を 20 等分した点（真ん中に近い順）のまわりの細かい格子（横 6・縦 5 おきに、それぞれの向きに 4 つまで）で、決まり（図に収まる、箱・枠・先に置いた札に重ならない、自分の矢印の両端を隠さない）は同じ。札は、線のそばのまま。
* 確かめ方: 全並びに、境目と割り込みの決めた入力を足した（(l)）。どちらの直しも、戻すと全並びの見方が落ちる（(m)）。

**(k) 文の直し（R-05・Minor-03）**

* `ExplainBand` の `running` のコメント: 「高速の連続実行中（毎秒 10 命令を越える速度）、または低速の連続実行中で着いたステップが無いとき（Reset・配置の直後に Run したとき）の案内」。
* 「最初のフレームで 1 命令進む」: `runBatch` は、履歴の最新の位置で `HALT` で止まっていて、受け付けられる割り込みが来ていないとき（`isStuckInHalt`）、0 ステップで返る（「最新の位置」の条件は、再レビュー（2 回目）で足した。(p)）。そのあいだも、帯は止まった位置の説明のままで、今の状態の説明として正しい。`buildExplainBand` のコメント、S2b-5 (a)、S2b-11 のステップ 4 の注、(c) を、「CPU が次のステップを実行するまで、今の位置の説明のまま」に直した。
* S2b-6（図を描かないとき）と S2b-7（連続実行中）に、毎秒 10 命令以下の速度の例外を書いた。
* S2b-3 (d): 「ブロック入出力の `S`・`H`・`P/V` は、マニュアルでは不定で、この CPU は変えない。`C` もマニュアルどおり変えない（P4-4）」。

**(l) テスト**

* `tests/helpers/explain-boundaries.ts`（新規）: 境目と割り込みの決めた入力（580 通り。うち 212 通りが境目をまたぐ）。16bit の値をメモリと読み書きする命令（`(nn)` の 14 形・積む 16 形・読む 10 形と `EX (SP)` の 3 形）を、境目をまたぐ番地（`0x3FFF`・`0xFFFF`）とそのそばの 4 つで、RAM（`0x8000`）と ROM（`0x1000`）に置いて実行する。割り込みの受け付け（IM 0 の 2 つのデータバスの値、IM 1、IM 2 の 4 つの `I`、NMI）を、4 つの `SP` で、止まっていないときと `HALT` で止まっているときに。メモリとポートの入力は、決まった種のでたらめな値。
* `tests/explain/consistency.test.ts`（15 件 → 16 件）: 矢印の元にならない元の表と、CPU の状態の元の幅（#1）。分けた矢印のメモリの端が境目の隣で、値がその番地のバイト（#2）。決めた入力のすべてで突き合わせ、境目をまたぐときだけ分ける（#2）。
* `tests/explain/values.test.ts`（47 件 → 50 件）: 境目からの `RETN`・`RETI`（スタックの矢印がバイトごと。`IFF2` は `RETN` だけの元）、IM 2 の表と戻り先を積んだ番地が重なるとき（`I` = 0x3F・`SP` = 0x4001 で飛び先 0x8234、`I` = 0xFF・`SP` = 0x0001 で 0x1210。書けた RAM のバイトは積んだ値、書けなかった ROM のバイトは元の値）、履歴を戻した位置の、一部だけ書けた `EX (SP),IX` の説明が、実行した直後と同じこと。
* `tests/ui/model/flow-view.test.ts`（35 件 → 38 件）: 全並びの見方に決めた入力を足した（道筋が箱をまたがない・逆向きの 2 本が重ならない・札が重ならない、などが、そのまま割り込みと境目にも効く）。決めた入力が、境目をまたぐ読み書きと 4 種類の割り込みを通ること。メモリの箱を箱ごとにちょうど確かめ、`bytes` の数を確かめる（#6）。IM 2 の積み込みと表が同じ境目をまたぐときの矢印・札・✕・箱・`PC`、境目をまたぐ `EX (SP),HL` の両向きの 2 本（Codex が出したテストの見方）。
* `tests/ui/model/explain-text.test.ts`（121 件 → 122 件）: 全並びの見方に決めた入力を足した。IM 2 の積み込みと表が境目をまたぐときの文（日本語と英語）。
* `tests/ui/theme.test.ts`（3 件 → 5 件）: 見るファイルに `.css` を足し、色のユーティリティに辺ごとの枠線・`ring-offset`・`inset-ring`・`inset-shadow`・`text-shadow`・`drop-shadow`・`placeholder`・グラデーションの `from`・`via`・`to` を足した。CSS の変数で使う色（`var(--color-…)` とエディタの `tint`）の名前が、どれも `theme.css` にあること、前の名前が無いこと（テストの中でも、前の名前は組み立てて書く）。色のクラスを、文字列をつないで組み立てないこと（Tailwind もテストもクラスの名前を見つけられないため。今は 1 つも無い）。
* Codex が出したテスト（単位ごとに 1 ファイル）は、そのままは入れず、同じ見方を上のファイルに書いた（単位 2 の道筋と札の見方は、全並びの見方が決めた入力で同じことを確かめる）。
* 結果: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 173 ファイル、7,080 件が通る（ほかに 1 件を飛ばす。前回の 7,070 件に 10 件を足した）。ビルドの CSS に、`here` のクラスだけがあり、前の名前は無い。

**(m) 変異チェック**

* 今回の対応をわざと壊した 17 通りを、すべて検出した: 逆向きの 2 本の道筋 3（2. を使わない、2 本の距離の決まりを外す、2 本に同じ制御点）、札の控えの候補 2（外す、線の真ん中の点だけにする）、全並びの箱の見方 2（書けなかったバイトの箱も `written` にする、`bytes` を下位の 1 つにする。全並びの見方だけを流して確かめた）、矢印の元にならない元 4（`RETN` の `IFF2`、ブロック命令の `BC`・`B` を元から消す、CPU の状態の元を 16bit にする）、境目の矢印 2（入れ替えと IM 2 の表で分けない、同じ領域の中でも分ける）、色の名前 4（エディタの `tint` とパネルの `var(...)` を前の名前に戻す、辺ごとの枠線に組み込みの言葉、文字列をつないで作る色のクラス）。
* 単位 1 の Minor-01・02 で Codex が示した書き換え（4 通り）は、直す前のテストでは、突き合わせと値のテストがすべて通っていた。
* S2b-12 (g) の 42 通りと、ステップ 6 の 54 通りも、すべて検出する。54 通りのうち 6 通りは、道筋と札のコードを書き直したので、同じ意味の書き換えにした（逆向きの 2 本を同じ側から選ぶ、など）。

**(n) ブラウザで確かめたこと**（Chrome。`vite build` したものを `vite preview` で配った）

* UART の受信割り込みを IM 2 で受けるプログラム（`I` = 0x90、表は 0x90FF）を URL の `#code=` で渡し、Assemble して `HALT` まで Step し、ターミナルで 1 文字打ってから Step した。
* `SP` = 0x4001（R-01 で Codex が挙げた並び）: 帯は「(0x3FFF) = 0x0015 ← PC（一部だけ書けた: (0x4000) = 0x00。(0x3FFF) は書けなかった: ROM は書き換えられない）」と「PC = 0x0100 ← (0x90FF)」。図は、`ROM` への破線と ✕、`RAM` への実線、`RAM` から `PC` への線。札どうし・札と箱は重ならず、どの線も制御部をまたがない。
* `SP` = 0xA000（境目をまたがない IM 2。R-02）: 積み込みと表の読み出しの 2 本が、どちらも制御部の下を通り、離れている。
* 札は、ほかの矢印の線とは重なることがある（`SP` = 0x4001 では、`(0x3FFF) 0x15 ✕` の札の下を、表から `PC` への線が通る）。札がよけるのは、箱・枠・先に置いた札・自分の矢印の両端で、ほかの線はよけない（今までの決まりのまま。札は背景で塗るので、文字は読める）。
* 確かめの終わりに、コンソールのエラーを読んだ（0 件。読み取りはその時点から始まるので、それより前のエラーは見ていない）。後片付け: 作ったタブを閉じ、`localStorage` の `z80-lens.flow` を消し（`z80-lens.lang` は無かった）、`vite preview` を止めた。

**(o) 再レビュー（2 回目）**

1 回目の再レビューへの対応（コミット `e689621`）を、同じ 2 つの単位で Codex に見てもらった（2026-12-17）。前回の 8 件のうち 6 件は「直った」、単位 2 の R-04・R-05 は「一部直っていない」とされた（下の表の #3・#4）。新しい指摘は 4 件（単位 1: Minor 2、単位 2: Minor 2）で、Critical・Major は無い。どれも再現した（直す前のテストでは、指摘のとおりの書き換え 8 通りが、すべて通った）。

Codex が確かめて指摘なしとしたもの: 決めた入力の網羅（580 通り。`crossing` は、CPU の読み書きの記録から別に求めた値と 580 通りすべてで合った）、矢印の元にならない元の表の中身（マニュアルと照らして）、履歴を戻した位置の説明、S2b-3 (d) の文。`routePair` の探し方（2. に進んだ `PC` と `ROM`・`RAM` の 2 組で、総当たりの答えと同じ）、同じ重さのときの選び方、覚え方のキー。今までの図（全並びの 13,600 と決めた入力の 580 で、道筋が変わった矢印は `pc>rom`・`rom>pc`・`pc>ram`・`ram>pc` だけ）。札の控えの候補（全並びでは 0 回、決めた入力では 22 回で、どれも IM 2 の表から `PC` への札。最後の手は 0 回）。速さ（IM 2 の図の組み立ては 1 回あたり約 0.43 ミリ秒）。`src/core/`・`src/explain/` の境界。

| # | 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- | :--- |
| 1 | 単位 1 の Minor-01: 矢印の元にならない元の見方が、判定の矢印（`DJNZ` の、減らした後の `B` を運ぶ）も元の矢印に数える。`DJNZ` の減らす前の `B` の矢印が消えても通る | Minor → Minor | 判定の矢印は、元の矢印に数えない | S2b-3 (e) の 6 |
| 2 | 単位 1 の Minor-02: 全並びの突き合わせが、分けた 2 本の順と、16bit のメモリの矢印の役目を見ていない（`EX (SP),HL` の 2 本を逆にしても、入れ替えを転送にしても通る。IM 2 で積み込みと表が別の境目をまたぐとき、スタックを転送にしても通る） | Minor → Minor | 16bit のレジスタとメモリのあいだの矢印の役目を、メモリの番地の決め方から求めて比べる。分けた 2 本は、下位・上位の番地の順に続けて並び、向き・役目・レジスタが同じことを確かめる。分けた矢印の値を見るときの 16bit の値の場所を、矢印の向きで書き先か元に絞った | S2b-3 (e) の 3・6 |
| 3 | 単位 2 の Minor-01（R-04 の残り）: 文字列をつないだ色のクラスの検査が、クラスの名前の前に引用符を求めるので、ほかのクラスの後ろ（`'font-mono text-' + tone`）や変種つき（`'hover:bg-' + tone`）を見逃す。前の名前の検査は、`-` でつながった別の名前にも当たる | Minor → Minor | 名前の前と後ろの区切りを「英数字と `-` 以外」にした。検査の正規表現そのものを、見つけるべき形と、別の名前の一部の対で確かめるテストを足した | S2b-8 |
| 4 | 単位 2 の Minor-02（R-05 の残り）: 「`HALT` で止まったまま割り込みが来ないときは進まない」のは、履歴の最新の位置だけ。過去の位置では、止まっていても記録を再生して進む（`isStuckInHalt`） | Minor → Minor | コメントと設計の文に、最新の位置という条件と、過去の位置での動きを足した。帯のテストを足した | S2b-5 (a)、S2b-12 (c)・(k) |

**(p) 直したことの細部と、変えなかったもの**

* #2 の役目: `(nn)`（`LD (nn),rr`・`LD rr,(nn)`）は転送、`SP`（積む・読む）はスタック、`EX (SP),rr` は入れ替え、IM 2 の表は割り込み（`vector`）。分けない 16bit の矢印の役目も見るので、役目の取り違えは、境目をまたがない場合（全並び）でも見つかる。
* #3 を直すとき、テストの見本の文字列に辺の枠線のクラスをそのまま書いたら、Tailwind がそれを拾い、画面で使っていないクラスがビルドの CSS に入った（27,133 → 27,204 バイト）。見本も組み立てて書くようにし、ビルドの CSS が前と同じファイル（同じハッシュ）に戻ったことを確かめた。
* 変えなかったもの（Codex も、直す根拠は無いとした）: 札の控えの候補は、ふつうの図でも先に作る（1 本あたり 1,539 点）。図の組み立ては 1 回あたり約 0.43 ミリ秒で、毎秒 10 回でも約 4 ミリ秒なので、遅く作る形にはしない。`routePair` の最後の手（決まりを満たす組が無いとき）は、今の箱の配置では起きない。

**(q) テスト**

* `tests/explain/consistency.test.ts`（16 件のまま）: #1・#2 の見方。
* `tests/ui/model/explain-text.test.ts`（122 件 → 123 件）: 低速の Run の始めの帯（`EI`・`HALT` の後、履歴の最新の位置では 0 ステップで、止まった位置の説明のまま。`HALT` を実行した直後の過去の位置へ戻ると、割り込みが無くても停止中の 1 サイクルの記録を再生して進み、その説明になる）。
* `tests/ui/theme.test.ts`（5 件 → 6 件）: #3 の正規表現の対のテスト。
* Codex が出したテスト（単位ごとに 1 ファイル）は、そのままは入れず、同じ見方を上のファイルに書いた。
* 結果: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 173 ファイル、7,082 件が通る（ほかに 1 件を飛ばす。前回の 7,080 件に 2 件を足した）。ビルドの CSS は、前回と同じファイル。

**(r) 変異チェック**

* 今回の対応をわざと壊した 8 通りを、すべて検出した: `DJNZ` の減らす前の `B` の矢印を消す（#1）、分けた 2 本の順を逆にする、分けた矢印の役目を転送にする 3（入れ替え・スタック・IM 2 の表）、分けない入れ替えの矢印を転送にする（#2）、流れ図の色のクラスを文字列をつないで作る 2（ほかのクラスの後ろ、`hover:` の変種つき。#3）。
* この 8 通りは、直す前のテストでは、すべて通っていた。
* #4 はコメントと設計の文の直しなので、変異は作っていない。足した帯のテストは、今の動き（最新の位置では進まず、過去の位置では記録を再生して進む）をそのまま確かめる。
* S2b-12 (m) の 17 通り（テーマの検査を書き直した後も）、(g) の 42 通り、ステップ 6 の 54 通りも、すべて検出する。

**(s) 再レビュー（3 回目）**

2 回目の再レビューへの対応（コミット `1692205`）を、同じ 2 つの単位で Codex に見てもらった（2026-12-17）。前回の 4 件は、どれも「直った」とされた（Codex が前回示した書き換えで、`e689621` のテストでは通り、`1692205` のテストでは失敗することを確かめた）。新しい指摘は 4 件（単位 1: Minor 2、単位 2: Minor 2）で、Critical・Major は無い。どれも、テストが 2 か所を同時に壊した場合や別の書き方を見逃すというもので、今のコードの誤りではない。どれも再現した（直す前のテストでは、下の (v) の書き換え 6 通りが通った）。

Codex が確かめて指摘なしとしたもの: 判定の矢印を元の矢印に数えないこと（`DJNZ`・条件つきの分岐・くり返すブロック命令で、元の矢印が正しく求まる）。`wordRole` の対応（16bit のメモリとのあいだの矢印を出すすべての形で、設計と合う）。16bit の値の場所の探し方（IM 2 の表と積み込みの番地が重なる・隣り合う 15 通りを足して確かめた）。分けた 2 本の順の見方（別の組を取り違えない）。区切りの正規表現（変種・`!`・`/50`・任意の値・引用符・括弧の後を見つけ、別の名前の一部には当たらない）。「受け付けられる割り込みが来ていない」の言い方（`interruptPending` の意味と合う）。帯のテスト（`isStuckInHalt` から最新の位置の条件を外すと失敗する）。テストの見本が Tailwind に拾われて CSS に入るもの（無い）。設計の文、`src/` の差分（コメントだけ）、import の境界、再現性と速さ。

| # | 指摘 | 重要度 | 対応 | 節 |
| :--- | :--- | :--- | :--- | :--- |
| 1 | 単位 1 の Minor-01: `DJNZ` の減らす前の `B` の元と、その矢印（→ ALU）をいっしょに消すと、突き合わせが通る（元に挙げた値ごとに矢印を見るので、元が消えると見るものも消える） | Minor → Minor | 判定の矢印が運ぶレジスタは、書く前の値も元に挙げることを確かめる（`DJNZ` だけでなく、くり返すブロック命令にも当てはまる決まりとして） | S2b-3 (e) の 6 |
| 2 | 単位 1 の Minor-02: 16bit のメモリの値の番地の決め方（`source`）と矢印の役目をいっしょに誤ると、役目の見方が通る（役目を、説明が返した決め方から求めるので） | Minor → Minor | 番地の決め方を、命令から別に求めて比べる（`(nn)` の形は命令の中の番地、割り込みの受け付けで読むのは実行前の `I` の IM 2 の表、ほかは `SP`。`SP` の値は、読むのと `EX (SP)` は実行前、積むのは 2 つ下） | S2b-3 (e) の 6 |
| 3 | 単位 2 の Minor-01: 文字列をつないだ色のクラスの検査が、引用符と `+` の間のコメント、`concat`、配列の `join` を見逃す | Minor → Minor | 色のユーティリティと `-` で終わる文字列を見るようにした（後ろに何でつないでも見つかる）。名前を `-` の前で分けて書く形（`join('-')` など）は見ないと決め、テストのコメントと設計に書いた | S2b-8 |
| 4 | 単位 2 の Minor-02: 検査の正規表現の自己テストが、1 つの正規表現だけの退行（前の名前の検査の前の区切りから `-` を外す）と、空白の許し方を狭める退行を見逃す | Minor → Minor | 自己テストの見本を足した（色のユーティリティの前に `-` がつながった名前、空白なし・改行・コメント・`concat`・`join('')` でつなぐ形と、当たってはいけない `'cm-text-' + …`・`'context-'.concat(…)`）。空白の許し方は、#3 で `+` を見なくなったので、正規表現から無くなった | S2b-8 |

**(t) 直したことの細部と、変えなかったもの**

* #1・#2 の書き換えは、テスト全体では個別のテストが見つける（`DJNZ` は 2 件、`EX (SP)` は 4 件が失敗する）。すり抜けるのは、全並びの突き合わせだけで見たとき。全並びの突き合わせは、すべての命令を同じ見方で確かめる中心のテストなので、そこだけで見つかるようにした。
* #2 の `SP` の番地の決め方の `base` は、その場所の番地と同じ（積むときは 2 つ下の値。`stackPlace` の作りのまま）。
* #3 の見方は、前回（S2b-12 (o)）の見方（引用符の後の空白と `+` を見る形）を含む（前に見つかったものは、今も見つかる）。今の画面のソースに、誤って当たるものは無い。
* Codex が出したテスト（単位ごとに 1 ファイル）は、そのままは入れず、同じ見方を今のテストに書いた。
* 変えなかったもの: 前の名前の CSS の変数の検査（`OLD_VARIABLE`）に、前の区切りは置かない。Codex も、変数の名前を集める見方が同じ位置から拾うので、そこだけ直しても良くならず、指摘にはしないとした（`--color-` を名前の中に含む変数は無い）。

**(u) テスト**

* `tests/explain/consistency.test.ts`（16 件のまま）: #1・#2 の見方を、突き合わせ（`mismatches`）に足した。
* `tests/ui/theme.test.ts`（6 件のまま）: #3 の正規表現と、#4 の自己テストの見本。区切りのコメントを、`\w` に合わせて「英数字・`_`・`-` 以外」に直した（Codex の注）。
* 結果: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 173 ファイル、7,082 件が通る（ほかに 1 件を飛ばす。件数は前回と同じ）。ビルドの CSS は、前回と同じファイル（同じハッシュ、27,133 バイト）。

**(v) 変異チェック**

* 今回の対応をわざと壊した 9 通りを、すべて検出した: `DJNZ` の減らす前の `B` の元と矢印をいっしょに消す（#1）、`EX (SP),rr` の読みの番地の決め方を `(nn)` にして役目を転送にする、IM 2 の表の番地の決め方を `(nn)` にして役目を転送にする（#2）、流れ図の色のクラスを `concat`・コメントを挟んだ `+`・空白なしの `+` でつないで作る（#3）、前の名前の検査の前の区切りから `-` を外す、文字列をつないだクラスの検査の前の区切りを外す、`+` を見る形に戻す（#4）。
* 直す前のテストでは、このうち 6 通り（#1、#2 の 2 通り、#3 の `concat` とコメント、#4 の前の名前の区切り）が通った。空白なしの `+` は、前の見方でも見つかっていた。正規表現を壊す 2 通りは、今回の形に対するもの。
* S2b-12 (r) の 8 通りと (m) の 17 通りも、すべて検出する。(g) の 42 通りとステップ 6 の 54 通りは、流し直していない（今回は見方を足しただけで、外した見方は無い。#3 の正規表現は、前の正規表現が見つけるものをすべて見つける）。

### S2b-13. v1.2.0

Codex のレビューと 3 回の再レビューへの対応の後、利用者が、Stage 2b までを版として出すことを決めた（2026-12-17）。

* `package.json`・`package-lock.json` の `version` を `1.2.0` にした（版を確かめるテストも）。機能を足した版なので、2 つ目の数を上げた。
* 注釈付きのタグ `v1.2.0` と、GitHub のリリースを作る。リリースの文は、v1.1.0 と同じく日本語と英語で書き、利用者が読んでから作る。
* **公開**（2026-12-17）: Stage 2b の実装とレビューへの対応は、先に `main` を push した（`c302041..dcdc878`。push で走った `deploy.yml` は通った。公開したサイトで、帯と図を Chrome で確かめた: `LD SP`・`XOR A`・`OUT (0x10),A`・`CALL 0x000C`。コンソールのエラーは 0 件）。その後、版を上げたコミットを push し（`dcdc878..33dc71e`）、`33dc71e` に注釈付きのタグ `v1.2.0` を付けて push し、リリース「v1.2.0 — 命令の解説とデータの流れの図」を作った（日本語と英語。利用者が読んでから）。push で走った `deploy.yml`（型検査・lint・テスト・ビルド・`dist` の確かめ）は通り、公開したサイトは応答する。
* 公開の前に手元で確かめたこと: 型検査・lint・ビルド・`check:dist` は問題なし。テストは 173 ファイルで、7,082 件が通り、1 件を飛ばす（合わせて 7,083 件）。

### S2b-14. 公開の後の直し: 帯の 1 行目の区切り

利用者の指摘（2026-12-17）: 帯の 1 行目の、番地と命令が文になっていて（「0x001B の DJNZ 0x001B」）、見出しと意味（「B を 1 減らし、0 でなければ 0x001B へ飛ぶ」）の区切りが分かりにくい。利用者が示した形「0x001B  DJNZ 0x001B : B を 1 減らし、…」にした。

* 見出し（辞書の `titles`）: 番地を先に置き、後ろと空白 2 つで分ける（逆アセンブルの行と同じ形）。英語も同じ形にした（前は「DJNZ 0x001B at 0x001B」。日英で見出しがそろい、図の札と同じく言語によらない）。停止中と未実装の並びの見出しも同じ形にした（「0x8000  HALT で割り込み待ち」「0x0000  未実装の命令 0xED 0x00」、英語は「0x8000  Waiting in HALT」「0x0000  Unimplemented instruction 0xED 0x00」）。割り込みの受け付けの見出しは番地を持たないので、変えない。
* 帯（`ExplainPanel.tsx`）: 見出しの後ろに、区切りの「:」を淡い色で置く。見出しと区切りを 1 つのまとまりにして、間で折り返さない（幅の狭い画面では、意味だけが次の行へ折り返す）。見出しは空白を詰めない（番地と命令のあいだの 2 つを残す）。見出しと意味の間は、余白を少し狭くした（区切りが入るので）。
* 読み上げとコピー: 区切りは読み上げない（`aria-hidden`。見出しと意味は、今までどおり間の空白で分かれる）。コピーした文には入る（「0x001B  DJNZ 0x001B : B を 1 減らし、…」）。
* 要件（`requirements.md` の命令解説バー）は 1 行目の形を決めていないので、要件は変わらない。版は上げていない（次の版に入る）。
* テスト: `tests/ui/model/explain-text.test.ts`（123 件のまま。見出しの期待値を新しい形に）、`tests/ui/panels/explain-panel.test.tsx`（25 件 → 26 件。見出しと意味の期待値を新しい形に。1 行目の区切りの作り: 見出しのすぐ後ろで同じまとまり、`aria-hidden`、意味はまとまりの外）。
* 確かめ: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 173 ファイル、7,083 件が通る（ほかに 1 件を飛ばす。前の 7,082 件に 1 件を足した）。ビルドの CSS は 45 バイト増えた（帯で新しく使う余白のクラス 1 つ。テストの文字列は入っていない）。
* 変異チェック: わざと壊した 6 通りを、すべて検出した（区切りを読み上げる、区切りを見出しのまとまりの外に出す、区切りを消す、日本語・英語の見出しを前の形に戻す、停止中の見出しを前の形に戻す）。
* ブラウザ（Chrome。`vite build` したものを `vite preview` で配った）: LED カウンタを `DJNZ` まで Step し、「0x000E  DJNZ 0x000E : B を 1 減らし、0 でなければ 0x000E へ飛ぶ」と出ること、英語の画面（「0x000E  DJNZ 0x000E : Subtract 1 from B, and jump to 0x000E if B is not 0」）、帯の幅を一時的に狭めたとき（ページの中のスタイルだけを変えた。ウィンドウは変えていない）に「:」が見出しの側に残り、意味だけが次の行へ折り返すことを確かめた。コンソールのエラーは 0 件（読み込み直した後も）。後片付け: `localStorage` の `z80-lens.lang` を消し、タブを閉じ、`vite preview` を止めた。

### S2b-15. v1.2.1

利用者が、S2b-14（帯の 1 行目の区切り）を版として出すことを決めた（2026-12-17）。S2b-14 は、`main` への push で公開したサイトには出ているが、リリース v1.2.0（タグは `33dc71e`）には入っていない。

* `package.json`・`package-lock.json` の `version` を `1.2.1` にした（版を確かめるテストも）。直しだけの版なので、3 つ目の数を上げた。
* 注釈付きのタグ `v1.2.1` と、GitHub のリリースを作る。リリースの文は、v1.2.0 と同じく日本語と英語で書き、利用者が読んでから作る。
* **公開**（2026-12-17）: S2b-14 の直しは、先に `main` を push した（`33dc71e..93ffc4c`。v1.2.0 の公開の記録といっしょ。push で走った `deploy.yml` は通った）。その後、版を上げたコミットを push し（`93ffc4c..6617cb8`）、`6617cb8` に注釈付きのタグ `v1.2.1` を付けて push し、リリース「v1.2.1 — 命令の解説の見出しの区切り」を作った（日本語と英語。前と後の 1 行目の例を添えた。利用者が読んでから）。push で走った `deploy.yml`（型検査・lint・テスト・ビルド・`dist` の確かめ）は通り、公開したサイトは応答する。
* 公開の前に手元で確かめたこと: 型検査・lint・ビルド・`check:dist` は問題なし。テストは 173 ファイルで、7,083 件が通り、1 件を飛ばす（合わせて 7,084 件）。

---

## Stage 2c-1: Intel HEX ローダー & SDCC 最小 BSP

**状況: 実装完了（S2c1-9 のステップ 0〜5。Codex のレビューの 17 件と、再レビューの 13 件、2 回目の再レビューの 12 件、3 回目の再レビューの 11 件、4 回目の再レビューの 8 件、5 回目の再レビューの 12 件、6 回目の再レビューの 9 件を直した。7 回目の再レビューの 9 件は、影響を評価して、1 件を前の形に戻し、3 件にテストを足し、5 件を既知の限界として記録した。8 回目の再レビューで、3 つの単位とも通過した（文の 2 件を直し、参考の 1 件を既知の限界とした）（S2c1-12））。設計の合意は 2026-12-17（利用者が「Go」と答えた）。** 要件は、`requirements.md` の「Stage 2c」の節（引き継ぎ `docs/gemini-handoff-stage2c.md` への Gemini の答え。Gemini が「追記した」とした節が届いたファイルに無かったので、ステップ 0 で答えの文のまま入れた。S2a-13・Stage 2b と同じ）。答えにある Stage 2b の節の 2 か所の直し（図の開閉の保存、毎秒 10 命令以下での連続実行）も、ステップ 0 で入れた。S2c1-9 のステップ 0 から実装し、1 ステップを 1 コミットにする。記録は S2c1-11 に書く。Stage の最後に Codex のレビューを受け、版を 1.3.0 にする（要件）。Stage 2c-2（ローカルの MCP サーバー）は、v1.3.0 の後に設計する。

### S2c1-1. 範囲

| # | 作るもの | 完了の条件 |
| :--- | :--- | :--- |
| 1 | Intel HEX の読み込み `src/loader/` | 文字列から、`Board.loadProgram` へそのまま渡せる形（`ProgramImage`）を作る。要件の誤りを、行番号つきで返す。`src/core/index.ts` の型だけを使う |
| 2 | 画面: 開く・落とす | 「Intel HEX を開く」のボタン（`.ihx`・`.hex`）と、画面へのドラッグ＆ドロップで、ボードに載せる。読めないときは、理由と行番号を出し、ボードは変えない |
| 3 | 画面: 載せているあいだ | ソースのパネルに、HEX を読み取り専用で出す。Assemble・行のブレークポイント・履歴の検索の「ソースの行」・共有を使えなくし、理由を出す。逆アセンブル・番地のブレークポイント・Watchpoint・履歴・解説・図は、今までどおり使える |
| 4 | SDCC の最小 BSP `bsp/sdcc/` | 起動コード・ボードのヘッダ・`Makefile`・`README.md`・C のサンプル 2 本とビルド済みの `.ihx`。ビルド済みの `.ihx` を、Vitest で `src/loader/` → `Board` と動かし、UART の出力・LED と 7 セグの変化・`HALT` で止まることを確かめる |
| 5 | 案内 | ルートの README（日英）に、HEX の読み込みと BSP の使い方を短く足す |

変える場所: `src/loader/`（新規）、`src/ui/`、`bsp/sdcc/`（新規）、`tsconfig.json`（`include` に `src/loader` を足す）、境界のテスト、README。`src/core/`・`src/assembler/`・`src/explain/` は変えない。

### S2c1-2. 今の作りとのつながり

* `Board.loadProgram(image)`（core の公開 API）は、`ProgramImage`（`segments` と `entry`）を検査してから、メモリを消し、セグメントを置き（ROM にも）、Reset して `PC` を `entry` にする。範囲の外・重なるセグメントは例外で、そのときボードは変わらない。
* Workbench の読み込み（`loadSource`・`loadPreset`）は、載せたら、連続実行を止め、履歴の過去の位置なら最新へ戻してから置き、ブレークポイントを外し、ターミナルの画面を消し、実行の記録（直前の命令・止まった理由・実測の速度）を消す。Watchpoint は、再アセンブルでは残し、プリセットでは消す（S2a-5 (b)）。アセンブルを待つあいだに次の読み込みが来たら、前の結果は捨てる（`loadGeneration`）。
* スナップショットの `program`（`LoadedProgram`）は、アセンブルの結果（`source` と `assembled`。`assembled` は `segments`・`entry`・`sourceMap`・`symbols`）だけの形。使っているのは、ソースの印（`buildSourceMarks`）、逆アセンブルの範囲と行番号（`buildDisassemblyView`）、行のブレークポイント（`toggleBreakpointAtLine`）、履歴の検索の「ソースの行」（`parseSearchDraft`）、起動の帯を消す合図（`App`）。
* `dirty`（エディタのソースが、載っているプログラムのソースと違う）のあいだは、行と番地が対応しないので、行の印・行のブレークポイント・行での検索を止めている。
* エディタ（CodeMirror）は一度だけ作り、ソースは外から入れ替える。入れ替えると、元に戻す操作の履歴が消える。CodeMirror を import してよいのは `src/ui/editor/` だけ。
* 共有のボタンは、エディタのソースから `#code=` の URL を作る。開いた後に URL の `#` の後ろが変わったら、そのソースをエディタに入れる（アセンブルはしない。手を加えたソースが失われるときは確かめる。S1-4 (g)）。サンプルの選択は、エディタのソースがどのサンプルかを、ソースの文で決める。
* 画面の文は、すべて日英の辞書（`src/ui/i18n/`）に置く。辞書は、ほかの層を import しない（S1-3 (a)）。

### S2c1-3. Intel HEX の読み込み（`src/loader/`）

**(a) 入口と境界**

```ts
/** Intel HEX の文字列を読み、ボードに載せる形にする。最初の誤りで止める。 */
export function parseIntelHex(text: string): IntelHexResult;

export type IntelHexResult =
  | { readonly ok: true; readonly program: IntelHexProgram }
  | { readonly ok: false; readonly error: IntelHexError };

/** `Board.loadProgram` へそのまま渡せる。 */
export interface IntelHexProgram extends ProgramImage {
  /** 番地の昇順で、重ならず、隣り合わない（続いている番地は 1 つにまとめる）。 */
  readonly segments: readonly { readonly address: number; readonly bytes: Uint8Array }[];
  readonly entry: number;
  /** 開始番地の決め方: 開始番地のレコード（`03`・`05`）か、いちばん小さい番地か。 */
  readonly entrySource: 'start-record' | 'lowest-address';
  /** データのバイト数の合計。 */
  readonly byteCount: number;
}
```

* import してよいのは、`src/core/index.ts` の型だけ（`import type`。要件）。React・DOM・Node の API・パッケージは使わない。`tsconfig.json` の `include` に入れ、DOM の型の無い設定で検査する（core・assembler・explain と同じ）。
* 公開の入口は `src/loader/index.ts`。UI（と 2c-2 の `src/mcp/`）は、ここからだけ import する。core・assembler・explain は、loader を import しない。
* 純粋な関数。返すものは凍らせ、バイト列は新しく作る（返したものを書き換えられても、次の結果に響かない）。
* 誤りは、言語によらない形（種類・行・数）で返す。文は画面の辞書が作る（解説と同じ考え方。S2b-3 (b)）。

**(b) 読み方**

* 行: 改行は LF・CRLF・CR（エディタ・アセンブラと同じ数え方）。行番号は 1 始まり。空の行と、空白（空白・タブ）だけの行は、どこにあっても読み飛ばす。行の前後の空白（空白とタブだけ。BOM・NBSP・全角の空白などは取らない）は取る。両端から数えて取り、行の途中に長い空白があっても、行の長さに比例した手間で済ませる（S2c1-12）。行は 1 行ずつ取り出す（全部の行の配列を作らない）。文字の先頭の BOM（U+FEFF。Windows の編集の道具が付けることがある）も読み飛ばす（ステップ 1 で足した。文字の先頭の 1 つだけ）。
* レコード: `:` の後ろに、長さ（1 バイト）・番地（2 バイト。上位が先）・種類（1 バイト）・データ（長さのバイト数）・チェックサム（1 バイト）を 16 進で（大文字・小文字のどちらでも）。全部のバイトの和の下位 8 ビットが 0 であること。
* 種類ごとの扱い:

| 種類 | 扱い |
| :--- | :--- |
| `00` データ | i バイト目の番地 = 起点 + レコードの番地 + i（起点は、前の `02`・`04` が決める。無ければ 0）。`0xFFFF` を越えたら誤り。前のレコードが書いた番地なら誤り（値が同じでも）。長さ 0 のレコードは、何も置かない |
| `01` 終わり | 長さは 0（番地の欄は見ない）。これより後ろにレコードがあれば誤り（データ以外のレコードも） |
| `02` 拡張セグメント | 長さは 2。値は 0 だけを受け付ける（S2c1-10 の 2） |
| `04` 拡張リニア | 長さは 2。値は 0 だけを受け付ける（0 でなければ、番地が 64 KB を越える） |
| `03` 開始セグメント | 長さは 4。CS × 16 + IP を開始番地にする。`0xFFFF` を越えたら誤り |
| `05` 開始リニア | 長さは 4。値を開始番地にする。`0xFFFF` を越えたら誤り |
| ほか | 誤り（知らない種類） |

* 開始番地のレコードが 2 つ以上あれば誤り（値が同じでも）。無ければ、いちばん小さい番地を開始番地にする（要件）。
* データのバイトが 1 つも無ければ誤り（載せるものが無い）。
* セグメント: 書いた番地を昇順に並べ、続いているものを 1 つにまとめる（レコードの順は問わない）。

**(c) 誤り**（`IntelHexError`。`kind` と `line`（1 始まり）と、種類ごとの数）

| `kind` | 要件の分け方 | 持つ数 | どの行か |
| :--- | :--- | :--- | :--- |
| `not-record` | 書式 | — | `:` で始まらない行 |
| `syntax` | 書式 | — | 16 進でない文字がある、桁の数が奇数、5 バイトに足りない |
| `length` | 書式 | `declared`・`actual` | 長さの欄と、データのバイト数が違う |
| `checksum` | チェックサム | `written`・`expected` | 和が合わない（書かれた値と、合うための値） |
| `after-eof` | EOF の後のデータ | — | `01` より後ろのレコード |
| `record-type` | 書式 | `type` | 知らない種類 |
| `record-length` | 書式 | `type`・`length` | 種類に合わない長さ（`01` は 0、`02`・`04` は 2、`03`・`05` は 4） |
| `extended-address` | `0xFFFF` 超過 | `type`・`value` | 値が 0 でない `02`・`04` |
| `beyond-64k` | `0xFFFF` 超過 | `target`（`'data'`・`'start'`）・`first`・`last` | `0xFFFF` を越える番地のデータ（`first`・`last` は、レコードの最初と最後のバイトの番地）、`0xFFFF` を越える開始番地（`first`・`last` は、どちらも開始番地） |
| `overlap` | 重複 | `address`・`previousLine` | 前のレコードが書いた番地に書くデータ（`address` は最初に重なった番地、`previousLine` はその番地を書いた行） |
| `start-twice` | 書式 | — | 2 つ目の開始番地のレコード |
| `no-eof` | EOF 欠如 | — | 最後の空でない行（空なら 1） |
| `empty` | — | — | データが無い（`01` の行） |

* 1 行の中では、上の表の順に調べる（書式とチェックサムを先に見るので、壊れた行の中身で誤りの種類を決めない）。長さの欄は、データをバイトに直す前に、桁の数と比べる（とても長い行でも、大きな配列を作らない）。開始番地のレコードでは、範囲（`beyond-64k`）を 2 つ目（`start-twice`）より先に見る（レコードの中身の誤りを、前のレコードとの関係の誤りより先に。S2c1-12）。
* 誤りは最初の 1 つで止める（S2c1-10 の後ろの「設計の中で決めたこと」）。

### S2c1-4. Workbench（`src/ui/model/`）

**(a) 載っているプログラムの形**

```ts
export type LoadedProgram = AssembledLoadedProgram | HexLoadedProgram;
export interface AssembledLoadedProgram {
  readonly kind: 'assembly'; readonly source: string; readonly assembled: AssembledProgram;
}
export interface HexLoadedProgram {
  readonly kind: 'hex'; readonly fileName: string; readonly text: string; readonly hex: IntelHexProgram;
}
```

* `loadSource`・`loadPreset` の `LoadOutcome` の `'loaded'` は `AssembledLoadedProgram` を返す（アセンブルで載るのは、いつもアセンブルしたもの）。
* 使っているところは `kind` で分ける。ソースの対応表（`sourceMap`）は `'assembly'` だけが持つ。逆アセンブルの範囲は、どちらもセグメント（`'hex'` では、行番号の欄が空になる）。取り出しの小さな関数（`programSegments`・`programSourceMap`）を `code-view.ts` に置く。

**(b) `loadHex(fileName, text)`**

```ts
/** Intel HEX の文字列を読み、ボードに載せる。読めなければ、何も変えない。 */
loadHex(fileName: string, text: string): HexLoadOutcome;
export type HexLoadOutcome =
  | { readonly status: 'loaded'; readonly program: HexLoadedProgram }
  | { readonly status: 'failed'; readonly error: IntelHexError };
```

* 待つものが無いので、すぐに返す。アセンブルを待っているあいだに呼ばれたら、そのアセンブルの結果は捨てる（`loadGeneration` を進める。後から来たほうを使う。今の `'superseded'` と同じ）。
* 載せたら、`loadSource` と同じ始末をする: 連続実行を止める、履歴の最新へ戻してから置く、ブレークポイントを外す、ターミナルの画面を消す、実行の記録を消す、アセンブルの誤り（`assembleErrors`）を消す。Watchpoint は残す（S2c1-10 の 3）。速度と DIP スイッチは変えない。
* エディタのソース（`source`）は変えない（取っておく。HEX を載せても、書いたソースは失われない）。
* 読めなければ、ボード・表示・ソースを変えず（知らせもせず）、誤りを返す（画面が帯に出す。スナップショットには入れない）。アセンブルを待っているなら、そのまま待つ（読めなかった HEX で、待っているものを捨てない）。
* 載せた後の始末のうち、`loadSource` と同じところ（プログラム・アセンブルの誤り・ブレークポイント・ターミナルの画面・実行の記録）は、1 つの内部の関数（`afterLoad`）にまとめる。

**(c) ソースのパネルに出すもの（`sourceView`）**

* スナップショットに `sourceView: 'editor' | 'hex'` を足す。`'hex'` になるのは、HEX を載せたときだけ。
* `showEditor()`: `'editor'` にする（HEX はボードに載ったまま）。`showHex()`: HEX が載っていれば `'hex'` にする（載っていなければ何もしない）。
* エディタのソースを外から変えたとき（`setSource`。URL の `#code=` など。今と同じ文でも、HEX を出していればエディタを出す）と、アセンブル・サンプルで載せたときは `'editor'`。アセンブル・サンプルでは、アセンブルを待たずに先にエディタを出し（エラーなら、エディタを出したまま HEX は載ったまま）、載せたときにもう一度 `'editor'` にする（待つあいだに `showHex()` が呼ばれても、アセンブルしたものと HEX の表示が並ばないように）。アセンブルが失敗したときも、もう一度 `'editor'` にする（誤りはエディタのソースのもの。待つあいだに `showHex()` が呼ばれても、HEX の表示に誤りを並べない。S2c1-12）。
* URL の `#code=` のソースが、今のエディタのソースと同じとき: ソースは変えず、確かめも出さない。HEX を出していれば、エディタを出す（`planHashChange` の `'same'` → `showEditor()`。S2c1-12）。
* `dirty`: HEX が載っているときは、出しているのが HEX なら false（見えているものが、ボードに載っているもの）、エディタなら true（エディタのソースはボードに無い。行の印・行のブレークポイント・行の検索は、今までどおり止まる）。

**(d) 使えない操作と理由**

| 操作 | 使えないとき | 理由の文（日本語） |
| :--- | :--- | :--- |
| Assemble・共有 | HEX を出しているあいだ（`sourceView` が `'hex'`） | 「Intel HEX を表示しています。Assemble と共有は、アセンブリのソースのときだけ使えます（「ソースの編集に戻る」で戻れます）」 |
| 行のブレークポイント | HEX が載っているあいだ | HEX の表示には、ブレークポイントの欄が無い。エディタに戻っても、`dirty` なので置けない（今の作り） |
| 履歴の検索の「ソースの行」 | HEX が載っているあいだ（出しているものによらない） | 「Intel HEX を載せているので、ソースの行では探せません（PC の番地で探せます）」 |

* 履歴の検索: 条件の種類が「ソースの行」で HEX が載っていれば、行の欄と 2 つのボタンを押せなくし、理由を出す（今の「探せない理由」と同じ出し方。S2a-6 (a)）。`parseSearchDraft` も、HEX が載っていれば新しい誤り `lineHex` を返す（ボタンを経ない呼び出しの守り）。HEX が載っているときは、`lineDirty`（「アセンブルしていない」）でなく、こちらを出す。

**(e) そのほかの表示**

* 逆アセンブル: セグメントの範囲を出す（1,024 バイトを越えれば、今までどおり `PC` のまわりだけ）。行番号の欄は空。セグメントの範囲の並びは、載せたプログラムごとに 1 回だけ作って覚える（`WeakMap`。離れたセグメントの多い HEX でも、フレームごとに作り直さない。S2c1-12）。
* サンプルの選択: HEX が載っているあいだは、どのサンプルも選んでいない表示（「（Intel HEX を載せています）」。辞書の `sampleSelect.hex`）にする（取っておいたソースがサンプルと同じでも、ボードに載っているのはそのサンプルでないため。選ぶ `id` は `sample-choice.ts` の `shownSampleId`）。サンプルを選べば、今までどおり載せる（手を加えたソースが失われるときは確かめる）。
* 起動の帯（「Assemble を押すと載る」）は、プログラムが替わると消える（今の作りのまま、HEX でも）。

### S2c1-5. 画面（`src/ui/`）

**(a) 開く**

* ヘッダーの、サンプルの選択の横に「Intel HEX を開く…」のボタン。押すと、見えないファイルの欄（`accept=".ihx,.hex"`）を開く。読んだ後は欄の値を空にする（同じファイルを続けて選べるように）。

**(b) 落とす**

* ページ全体で受ける。ファイルを運んでいるあいだ（`dataTransfer.types` に `Files` があるとき）だけ、画面の上に案内の枠（「ここに落とすと Intel HEX（.ihx / .hex）を読み込みます」）を出し、ブラウザの既定の動き（ファイルを開く）を止める。文字などを運んでいるときは何もしない（エディタへの文字のドロップは今までどおり）。
* 案内の枠は見た目だけのもの（読み上げない）。キーボードと読み上げの道は、(a) のボタン。
* `window` で、捕まえる段階（capture）で受け、ファイルを運んでいるときは、中の部品へ伝えない（CodeMirror の既定の動きは、落とされたファイルの中身をエディタの文書に入れる。ページのどこに落としても、HEX の読み込みにする）。中の要素の出入り（`dragenter`・`dragleave`）を数え、0 になったら（ページの外へ出たか、やめた）枠を消す。4 つの出来事（`dragenter`・`dragover`・`dragleave`・`drop`）とも、ファイルを運んでいるときは中へ伝えない。`dragleave` は、数が 0 でなければ、運んでいるものの種類が読めないとき（`types` が空・無い・並びでない（文字列など、`length` と添え字で読めないもの、要素が文字でないもの、読むと例外になるもの）、運んでいるものが無い・読むと例外になる）も数える（終わりの出来事で種類が読めないブラウザでも、枠を残さない）。種類が読めて、ファイルが無い（文字などの）ものは数えない（S2c1-12）。ファイルを運ぶ印があって、落とされたファイル（`files`）が無い・並びでない・読むと例外になる・要素がファイルの形（名前、大きさ（0 以上の安全な整数）、`text`）でないときは、0 個のファイルとして渡す（一部だけを除くと、複数のファイルを 1 つとして読みうる）。渡すのは、名前・大きさ・`text` を 1 回ずつ読んで確かめた値を持つ新しいオブジェクト（読み込みの側が読み直さない。`text` は元のファイルを `this` にして呼ぶ。S2c1-12）。並びの長さは 65,536 までしか読まない（合成の出来事の大きな `length` で止まらないように。S2c1-12）。`dropEffect` に書けない（凍結した）合成の出来事も、例外にしない（S2c1-12）。ページで受け始めるのは 1 回だけで、落とされたファイルは、いつも今の読み込み（`useHexLoad` の `load`）に渡す（`useEffectEvent`。Workbench が替わっても受け直さず、ドラッグの数をなくさない。S2c1-12）。

**(c) 読む前の確かめ**（確かめは、名前と大きさだけを受け取る `src/ui/model/hex-load-text.ts` の `checkHexFiles`。ブラウザに触るところ（ページに落とされたファイルを受ける `listenForFileDrop` と、ファイルの形 `HexFile`。`File` が合う）を `src/ui/browser-file.ts` に分け、テストでは偽物を渡す。言語の選択の `browser-lang.ts` と同じ。確かめる → 読む → 載せるの流れと帯の状態は `src/ui/hooks/use-hex-load.ts`）

* 1 つだけ（2 つ以上なら「ファイルは 1 つだけ落としてください」。名前の終わりや大きさより先に見る）。
* 名前の終わりが `.ihx`・`.hex`（大文字・小文字を問わない）。
* 大きさは 1 MiB まで（64 KB をすべて埋めた HEX でも、約 180 KB）。
* 文字として読む（UTF-8）。読めなければ（例外）、理由を出す。`text()` がその場で例外を投げても、文字でないものを返しても（合成のファイル）、読めないものとする（S2c1-12）。
* 読んでいるあいだに次のファイルが来たら、後のほうだけを使う（後のほうが読む前の確かめで断られても、前のほうは捨てる。読めなかった前のほうの帯も出さない）。
* 読んでいるあいだに画面を外したとき・Workbench が替わったときも、読めたものを載せない（帯も出さない）。寿命の印を Workbench が替わるたびに作り（`useMemo`）、`load` は作ったときの印を持つ。付けているあいだだけ、その印を今の寿命にし（`useLayoutEffect`。外したら無し）、`load` の入口と読み終わりで、今の寿命と同じ印かを見る。別の Workbench を経て同じ Workbench に戻っても、前の印とは別のものなので、戻る前に読み始めたものは載せず、替わる前の `load` を後から呼んでも何もしない（今の読み込みも捨てない。S2c1-12）。

**(d) 読めないとき**

* URL の警告の帯と同じ場所・形の帯（`role="alert"`）: 「hello.ihx を読み込めませんでした。12 行目: チェックサムが合いません（書かれた値 0x3A、正しい値 0x3B）。ボードはそのままです」。2 つ以上のファイルのときは、名前を出さない（「ファイルを読み込めませんでした。ファイルは 1 つだけ落としてください。ボードはそのままです」。辞書の `failedFiles`）。閉じるボタン。次の読み込み（HEX・サンプル・アセンブル）が載ったら消す。

**(e) ソースのパネル**

* HEX を出しているあいだ（`'hex'`）: エディタの代わりに、HEX を読み取り専用で出す（CodeMirror の読み取り専用の表示 `HexViewer`。行番号つき。`src/ui/editor/` に置く。文字を選んでコピーできる）。エディタは、隠すだけで消さない（元に戻す操作の履歴・カーソルを残す）。
  * パネルの見出しの横: ファイル名とバイト数（「hello.ihx · 1,234 バイト」）、「ソースの編集に戻る」のボタン、押せない Assemble と共有（理由の文を `aria-describedby` で結ぶ）。
  * パネルの下の案内の行: S2c1-4 (d) の理由の文と、使えるもの（逆アセンブル・番地のブレークポイント・Watchpoint・履歴・解説）。
* エディタに戻ったとき（HEX はボードに載ったまま）: 状態の表示を「ボードには hello.ihx（Intel HEX）」にし、「Intel HEX を表示」のボタンを出す。Assemble を押せば、エディタのソースを載せる（HEX は外れる）。共有は、エディタのソースのものを作る。案内の行は、行のブレークポイントがこのソースを Assemble すると使えることを伝える（辞書の `source.hexOnBoardHint`。S2c1-12）。
* アセンブルの誤りの一覧は、HEX を出しているあいだは出さない（誤りはエディタのソースのもの。エディタに戻れば出る。S2c1-12）。
* HEX の表示には、実行中の行の印を付けない（レコードと命令は一対一でないため。実行中の位置は逆アセンブルで見る）。
* 2 つの表示を行き来するボタンは 1 つ（押した後もフォーカスがボタンに残るように、同じボタンの文を替える）。状態の表示の印（`data-source-state`）は `clean`・`dirty`・`hex`・`hexOnBoard`。
* 共有のボタンは、押せなくなったら、出していた結果（手でコピーする欄など）と、待っている結果を捨てる（エディタに戻ったときに、古い結果を出さない）。

**(f) 文**: 新しい文は、すべて日英の辞書に置く（`hexLoad` の組。誤りの種類ごとの文は、数を受け取る関数）。誤りの文を組み立てるのは `src/ui/model/`（`hex-load-text.ts`。止まった理由の文の `messages.ts` と同じ形）。

### S2c1-6. SDCC の最小 BSP（`bsp/sdcc/`）

| ファイル | 中身 |
| :--- | :--- |
| `crt0.s` | 起動コード（SDCC のアセンブラ `sdasz80` の書き方。SDCC の起動コードは写さずに書いた）。`0x0000` から: `DI`、`LD SP,0x0000`（最初に積むのは `0xFFFE`・`0xFFFF`。RAM の終わり）、`gsinit` を呼ぶ（初期値の無い大域変数（`_DATA`）を 0 にし、初期値つきの大域変数を ROM（`_INITIALIZER`）から RAM（`_INITIALIZED`）へ `LDIR` で写し、コンパイラが `_GSINIT` に置いた初期化を通って `_GSFINAL` の `RET` で戻る）、`main` を呼ぶ、戻ったら `DI` と `HALT`（NMI の処理（`0x0066` に置いたとき）が `RETN` で戻っても止まったままにする `JR`。`DI` が止めるのはマスクできる割り込みだけで、NMI は止まらない）。リンカのための領域の並びも決める |
| `z80lens.h` | ポート（`__sfr __at 0x00` など。要件のポートの表の名前）、UART のステータスと制御のビット、`putchar`・`getchar`・`uart_print`、LED・DIP スイッチのマクロ（`led_write`・`dip_read`）、7 セグの関数と、16 進の数字の 7 セグの形 |
| `z80lens.c` | `putchar`（ステータスのビット 1 で待つ。C の決まりどおり、`unsigned char` に直してから `'\n'` と比べて送り、直した値を返す。`'\n'` の前に CR を送る）・`getchar`（ビット 0 で待つ。0〜255 を返す）・`uart_print`、7 セグの桁を番号で選ぶ関数（`__sfr` は番地を変数にできないので、桁ごとに分ける）と 4 桁に 16 進で出す関数（桁を選ぶ関数を通して、上の桁から書く）、16 進の数字の形の表 |
| `Makefile` | `sdcc -mz80`。リンクは `--no-std-crt0 --nostdlib --code-loc 0x0100 --data-loc 0x4000`（`crt0.rel` を先頭に）。サンプルごとに `.ihx` を作る（`make examples/名前.ihx` で自分のものも）。リンクの後に `check-rom.awk` で ROM に入るかを確かめ、越えたら `.ihx` を消して止まる（SDCC のリンカは ROM の終わりを確かめず、何も言わずに RAM へはみ出す）。`make clean`（`.ihx`・サンプルの `.noi`・手で書いたアセンブリは残す。消す `.asm` は、同じ名前の `.c` があるものだけ。ファイルの名前は make の単語の並びに直さず、シェルのループで 1 つずつ扱う。名前に空白があっても、分かれて別のファイルを消さない。このフォルダーの名前には `./` を付け、`-` で始まる名前を `rm` のオプションとして読ませない。消せないもの（同じ名前のフォルダーなど）があれば、そこで止まる） |
| `check-rom.awk` | データのレコード（種類 `00`、長さが 0 でないもの）の最後の番地が `0x3FFF` を越えれば、その番地を出して 1 で終わる（POSIX の awk の関数だけ。S2c1-12） |
| `README.md`・`README.ja.md` | 英・日（ルートの README と同じ分け方）。要るもの（SDCC 4.2 以降、`make`、POSIX の `awk`）、ビルド、Z80 Lens への読み込み、メモリの使い方、ポートと関数、決まりごと（下）、サンプル、ライセンス |
| `examples/hello.c`・`hello.ihx` | UART に挨拶を出し、1 文字を受けて返し、終わる（`putchar`・`getchar` の両方を使う。挨拶は初期値つきの大域変数、押した数は初期値の無い大域変数で、起動コードの 2 つの仕事を通る） |
| `examples/counter.c`・`counter.ihx` | DIP スイッチの値から 16 回数え、LED と 7 セグ（16 進 4 桁）に出し、`counter: done` を出して終わる（回数は初期値つき、数えている値は初期値の無い大域変数。4 MHz で 1 回およそ 0.2 秒待つ） |
| `.gitignore` | ビルドの途中のもの（`.rel`・`.lst`・`.sym`・`.map`・`.noi`・`.lk`・`.asm`・`.rst`・`.mem`）を入れない。`.ihx` と、サンプルの `.noi`（記号の一覧。テストが、関数の番地を名前で読む）は入れる |

* メモリ: コード・定数・初期値は ROM（`0x0100`–`0x3FFF`。`0x0000` は起動コード）。大域変数は RAM の `0x4000` から。スタックは RAM の終わりから下へ。HEX に入るのは ROM の中だけになる（RAM の変数には、HEX のデータが無い）。HEX の読み込みは ROM にも置く（要件の「ROM を焼くのと同じ扱い」）ので、ROM のコードがそのまま動く。ROM（16,128 バイト）に入らなければ、`make` が止まる（`check-rom.awk`）。大域変数とスタックがぶつからないかは確かめない（README に書く）。
* 呼び出しの規約: SDCC 4.2 以降の既定（`__sdcccall(1)`）。BSP の関数は C で書き、アセンブリから呼ぶのは `main`（引数なし）だけなので、規約によらない。
* 割り込み: 入口を持たない（マスクできる割り込みは `DI` のまま。UART の受信は `getchar` が待つ）。README に、使うときの足し方の手がかりだけを書く（`IM 1` なら、`crt0.s` の `0x0038` に処理を置き、割り込みのモードを決めて `EI`）。NMI は `DI` で止まらない（使うなら、`0x0066` に `RETN` で戻る処理を置く。ボードには NMI を出すものが無い）。
* 手で書くアセンブリは、`crt0.s` と同じに `.s` にする（`.asm` は Git で外し、`make clean` が C から作った `.asm` を消す。README）。
* 改行: `putchar` は `'\n'` の前に CR を送り（CR LF にする）、ほかのバイトはそのまま送る。ターミナルの改行の設定は、既定（LF で次の行へ進み、桁はそのまま。CR で行頭）でも「CR で改行（LF は無視）」でも、行が左端から始まる。バイトをそのまま送りたいときは、`UART_DATA` に書く（README）。ステップ 5 で直した（S2c1-11）。
* ライセンス: `bsp/sdcc/` は MIT（リポジトリの LICENSE。各ファイルの頭に SPDX の行）。ビルド済みの `.ihx` は、SDCC のライブラリを使わずに作る（`--nostdlib` で、ライブラリが入らないことを確かめる。S2c1-10 の 4）。
* README に、ビルドした SDCC の版を書く。
* サイト（`dist/`）には入れない: `src/` から `bsp/` を読まない（境界のテストで確かめる）。Vite は import したものだけをまとめるので、`dist/` に入らない。Tailwind は、リポジトリの文のファイルからクラスの名前を探すので、`src/ui/theme.css` の `@source not` で `bsp/` を外す（C の `static`・README の英語の語などが、サイトの CSS に入らないように）。`check:dist`（`scripts/check-dist.mjs`）は、できあがったものに BSP の中身が無いことを確かめる（道筋の書き方によらず。ZEXDOC の目印と同じ形。S2c1-12）。目印は、BSP にだけある語（UART のポートの定め、関数の名前、起動コードのラベル、サンプルの挨拶、README の見出し。どの SDCC のプログラムにもある書き方・リンカの記号は使わない。ポートの定めと起動コードのラベルは、識別子の語としてだけ当てる（`UART_DATA_READY`・`gsinit_compiler2` は別の名前。`?raw` の JSON の文字列の `\n`・`\r`・`\t` の後ろも語の始まり。前のバックスラッシュが奇数個のときだけ））と、git が持つ BSP のファイルすべての一部（45 バイト）の、そのままのバイト列・16 進の文字・Base64。一部は、JavaScript の文字列（`?raw`）にしても変わらない文字が続くところの、違う文字が 12 種類以上ある最初の窓（無ければ、ファイルの終わりの窓。今は `crt0.s`・サンプルの C 2 個・`.noi` 2 個で、終わりはどれも BSP に固有の行。`.noi` の頭は、どの SDCC のプログラムにもある行なので選ばない。そのファイルが文字として入ったものは、語の目印で見つける）。テストは、git が持つ BSP のファイルのそれぞれが、そのファイル自身の目印で見つかることを確かめる（git が持つファイルの登録が漏れていれば落ちる。S2c1-12）。
* ビルドの道具は CI に入れない（要件の「SDCC のビルドは手元か任意の手動ワークフロー」。このステージでは手動のワークフローも作らない）。

### S2c1-7. 性能

* 読み込みは 1 回だけの小さな計算（64 KB を埋めた HEX で約 4,000 行）。連続実行には関わらない。
* HEX の表示は、読み込んだときだけ文を入れる（フレームごとに描き直さない。実行中の行の印も無い）。連続実行中の重さは、今までと同じ（ステップ 5 で、HEX のサンプルを 4 MHz で走らせ、4.00 M T-states/s を見る）。

### S2c1-8. テスト方針

| 対象 | 観点 |
| :--- | :--- |
| loader | 正しい HEX（SDCC の形、値 0 の `02`・`04`、`03`・`05`、小文字、CRLF・CR、空の行、長さ 0 のデータ、レコードの順の入れ替え、続く番地のまとめ）。誤りのすべての種類と行番号と数。境目（`0xFFFF` で終わるデータは通り、1 つ越えると誤り。開始番地の `0xFFFF` と `0x10000`）。でたらめなプログラムを HEX に書き、読み戻すと同じになる（往復）。返したものを書き換えても、次の結果に響かない。読んだものを `Board.loadProgram` に渡せる。BOM・NBSP・全角の空白などの位置ごとの誤り、途中に長い空白のある行の時間、とても長い行の長さの誤り、開始番地のレコードの範囲と 2 つ目の順（S2c1-12） |
| model | `loadHex` の始末（Watchpoint を残す。ブレークポイント・ターミナル・履歴・実行の記録・アセンブルの誤りを消す。連続実行中・履歴の過去の位置・アセンブルを待つあいだに呼んだとき）。読めないときに何も変えない。`sourceView` と `dirty` の移り変わり（アセンブルを待つあいだに HEX を出して失敗したとき）。逆アセンブルの範囲と行番号、セグメントの範囲をプログラムごとに 1 回だけ作ること、ソースの印、履歴の検索の「ソースの行」の理由（`lineHex`）。誤りの文（日英、すべての種類） |
| 画面 | 開くボタン（`accept`、同じファイルの選び直し）、ドロップの案内とドロップ（4 つの出来事とも中へ伝えない、種類の読めない `dragleave`）、文字のドラッグでは何もしない、読んでいるあいだに画面を外す・Workbench が替わる、URL の同じソースでエディタに戻る、HEX の表示中は誤りの一覧を出さない、HEX を載せたままエディタに戻ったときの案内、読む前の確かめ（数・名前・大きさ・読めない）、誤りの帯、HEX の読み取り専用の表示、Assemble と共有の `disabled` と理由、エディタに戻る・HEX を表示、サンプルの選択の表示、英語の画面 |
| BSP | ビルド済みの `.ihx` を `node:fs` で読み、`parseIntelHex` → `Board.loadProgram` → `runBatch`（上限つき）。`hello`: UART に決めた文が出て（改行は CR LF）、受信に 1 文字入れると返す文が出て（CR・LF・ほかの文字の返し方）、`HALT` で止まる（`IFF1` が 0）。`counter`: DIP スイッチの値を変えて 2 回。LED と 7 セグに書いた値の並びが、決めた並び。`HALT` で止まる。どちらも、開始番地が `0x0000`（開始番地のレコードが無い）で、HEX の番地がすべて ROM の中。出力の文が C のソースにある（C と `.ihx` の組の手がかり）。7 セグの書き込みは 4 の倍数。BSP の関数を直接呼ぶ（`hello.noi` の記号の番地で。戻り先は RAM の `HALT` だけの番地にし（戻り先とスタックの 2 組で呼ぶ。戻り先の 1 バイト前にも `HALT` を置き、手前へ戻ると `PC` で分かる）、そこで止まることと `SP` を確かめる。引数でないレジスタ（IX・IY も）は、決めたでたらめな値で埋める。`putchar` の `int` の上位バイトと戻り値、`getchar` の `0xFF` と上位バイトと受信の数、`uart_print`、`seg_write` の桁と DP、`seg_hex16` の 4 回）。2 つのサンプルの `.noi`（`LOAD` の行、起動コードの `CALL` の行き先、BSP の関数の記号が 1 つずつ ROM のデータの中）。`check-rom.awk`（サンプル、`0x3FFF` と `0x4000`、長さ 0 とほかの種類）。`make clean` を一時のフォルダーで走らせる（空白・glob の文字・引用符・改行を含む名前、`-` で始まる名前も。消せないものがあれば失敗で終わる）。`Makefile` のリンクの行、`.gitignore` の `.noi`（S2c1-12） |
| 境界 | `src/loader/` は `src/core/index.ts` の型だけ（`import type`）。UI は `src/loader/index.ts` だけ。core・assembler・explain は loader を import しない。`src/` は `bsp/` を読まない（import に加えて、`src/` のどのファイルにも、道筋の 1 区切りとしての `bsp`（`bsp/`・`/bsp`。`bsp-docs`・`my-bsp` のような名前の一部と、http(s) の URL の中は当たらない（TypeScript・TSX は構文木（`parseSync`）で、値が http(s):// で始まる文字列と、頭の文字の部分が http(s):// のテンプレート文字列の文字の部分を除き、`${…}` の式・コメント・正規表現の中は見る。CSS・JSON は、`/* … */` のコメントと、エスケープを読んだ文字列だけを読む。ファイルごとに読むので、行をまたぐテンプレート文字列も読める）。`\` の区切りも `/` として読む。import の行き先も同じ見分け方）が無いこと。`new URL`・`import.meta.glob` も。CSS の `@source not` の行だけ。書き方によらず中身が入らないことは `check:dist`）。import の走査は、語の間のコメント（行のコメントは JavaScript のどの改行でも終わる。CRLF は 1 通りに読む）を飛ばす。1 か所から読む手間は、長いコメントの並びでも長さに比例する（コメントの中に `import`・`from` などの語が何千も並ぶと、読み始める場所ごとに読むので 2 乗になる。読むのはこのリポジトリのソースだけなので、許容する）。動的 import の引数は、文字列と後ろのコメント（と `,` 1 つ）だけなら中身を取る。`require` と `(` の間の `)`・`!`・`?.`（`(require)(…)`・`require!(…)`）も拾う（`obj.require(…)` も拾う）。当たったところが重なっても、語ごとに探し直してすべて拾う（コメントの中から読み始めた偽の一致が、本物の import を隠さない）。正規表現で拾う検査の既知の限界（多めに拾う側）: 前が `.` の包んだ形（`if (obj.require) (run)()`）から無い行き先を作る、コメントの中の語から同じ文字列リテラルに届くと同じ参照を 2 回返す。見逃す側: 行き先の文字列のエスケープ（`'./\x2e./\x6Coader'`）を元に戻さないので、エスケープで書いた行き先を見逃す（作為的な書き方。型の検査・`check:dist` は止めない。文法で読む形に作り直すと解ける。8 回目の再レビュー）。bsp/ の道筋の見分けの既知の限界: 引用符の無い URL は空白・引用符・`)` まで除くので、CSS のコメントの終わり `*/`・JSX の `<` を越えて後ろの道筋を消すことがある（見逃す側。中身がサイトに入ることは `check:dist` が見る）、型の位置のテンプレート文字列と、CSS の引用符の無い `url(…)` の中の `/*` は読み違える（多めに当たる側）。S2c1-12 の 7 回目の再レビュー。loader から core への値の参照は、構文木（Vite の `parseSync`。oxc）で数える（型だけは、文の全体が型だけのもの（`import type`・`export type`・`import type X = require`）。名前ごとの `type` は値の参照。包んだ `require` の呼び出し（括弧・`!`・`as`・`satisfies`・`,` の並び）も数える。コメントと文字列の中は数えない。読めないソースは失敗にする。S2c1-12）。**Stage 2c-2 のステップ 1 で、import の走査を構文木で読む形に替えた**（上の「import の走査は、語の間のコメント…」から「…8 回目の再レビュー）」までの、正規表現の走査の作りと既知の限界は、そのときまでのもの。loader の値の参照の数え方も、共通の走査に移した。今の作りは S2c2-3） |
| README | 日英の見出し・表の行・コードのブロックが同じ（今のテスト） |

### S2c1-9. 実装計画

| ステップ | 内容 | 主なファイル |
| :--- | :--- | :--- |
| 0 | 要件（Gemini の Stage 2c の節と、Stage 2b の節の 2 か所）と、この設計を入れる。CLAUDE.md の構成図（S2c1-10 の 5） | `docs/`、`CLAUDE.md` |
| 1 | loader: 読み方・誤り・セグメントのまとめと、テスト。`tsconfig.json`、境界のテスト | `src/loader/`、`tests/loader/`、`tests/ui/boundaries.test.ts`、`tsconfig.json` |
| 2 | model と辞書: `LoadedProgram` の形、`loadHex`、`sourceView`、逆アセンブル・ソースの印・履歴の検索・サンプルの選択の対応、誤りの文（日英） | `src/ui/model/`、`src/ui/i18n/` |
| 3 | 画面: 開くボタン、ドロップ、読めないときの帯、HEX の表示、使えない操作と理由 | `src/ui/panels/`、`src/ui/editor/`、`src/ui/browser-file.ts`、`src/ui/App.tsx` |
| 4 | BSP: 起動コード・ヘッダ・関数・`Makefile`・README・サンプル 2 本とビルド済みの `.ihx`、実行のテスト | `bsp/sdcc/`、`tests/bsp/` |
| 5 | 仕上げ: ルートの README（日英）の案内、ブラウザでの確かめ（日英、ボタンとドロップ、サンプルの `.ihx` を Step・Run、4 MHz）、設計書とコードの突き合わせ | — |

### S2c1-10. 確認事項

1. **SDCC を手元に入れるか**（ステップ 4 のビルド済みの `.ihx` に要る。手元には無い）
   * 案 A（勧める）: Homebrew で `sdcc` 4.6.0 を入れる（Homebrew のビルド済みのパッケージ。約 21.5 MB。依存の `gputils` 1.5.2 も入る。約 14.7 MB。PIC 用の道具で、Z80 では使わない。`readline`・`zstd` はもう入っている）。ライセンスは、SDCC が GPL-2.0-or-later と GPL-3.0-or-later など、`gputils` が GPL-2.0-or-later。使うのは手元のビルドだけで、リポジトリとサイトには入れない。
   * 案 B: 利用者が SDCC を入れて `make` する（ステップ 4 の `.ihx` を利用者が作る）。
   * **答え**（2026-12-17）: 案 A（利用者が「Go」と答えた。入れるものと大きさを示したうえで）。
2. **`02`（拡張セグメント）の受け付け方**: 要件は「上位アドレスが 0（64 KB 以内）の場合のみ受理し、64 KB を超える番地はエラー」。`04` は、値が 0 でなければ必ず 64 KB を越えるので、どう読んでも同じ。`02` は、値 × 16 が起点なので、値が 0 でなくても 64 KB に収まることがある（値 `0x0100` なら起点 `0x1000`）。
   * 案 A（勧める）: `02` も、値が 0 のときだけ受け付ける（文のとおり。誤りは、そのレコードの行で出せる。SDCC は 0 しか出さない）。
   * 案 B: `02` は値 × 16 を起点にして読み、データの番地が 64 KB を越えたときだけ誤りにする。
   * **答え**（2026-12-17）: 案 A。
3. **HEX を読み込んだときの Watchpoint**: 要件（Stage 2a）は「再アセンブルでは保持、プリセット切替時にすべて解除」で、HEX は決めていない。
   * 案 A（勧める）: 残す。C を直して `make` し、HEX を落とし直すのは、アセンブリの再アセンブルにあたるため。
   * 案 B: 消す（プリセットと同じ）。
   * **答え**（2026-12-17）: 案 A。
4. **ビルド済みのサンプルと SDCC のライブラリ**: SDCC のライブラリ（`printf` など）は GPL に例外の条項が付いたもので、リンクしたプログラムは自由に配れるが、`.ihx` の中に MIT でないコードが入る。
   * 案 A（勧める）: サンプルはライブラリを使わずに書き、`--nostdlib` でビルドする（`.ihx` は MIT のコードだけになる）。BSP そのものはライブラリとリンクしてもよく、README にライセンスのことを書く。
   * 案 B: サンプルで `printf` を使う（README にライセンスのことを書く）。
   * **答え**（2026-12-17）: 案 A。
5. **CLAUDE.md の構成図**: `src/loader/` と `bsp/` が無い。足すか（CLAUDE.md は利用者のファイルなので、聞く。Stage 2b の `src/explain/` と同じ）。
   * **答え**（2026-12-17）: 足す（ステップ 0 で足した）。

設計の中で決めたこと（変えたければ言ってください）:

* 誤りは最初の 1 つで止める（HEX は道具が書くもので、1 行が壊れると、後ろの番地の読み方もずれることが多いため）。
* 開始番地のレコードの 2 つ目と、`01` の後ろのデータ以外のレコードも誤りにする。データの無い HEX も誤り。空の行・空白だけの行は読み飛ばす。
* HEX を載せても、エディタのソースは消さない（確かめは要らない）。HEX の表示とエディタは、ボタンで行き来できる。
* 読み込むファイルは 1 MiB まで。
* HEX の表示に、実行中の行の印は付けない。記号（`.map`・`.noi`）も読まない（要件）。
* BSP に `z80lens.c` を足す（`putchar` は、ライブラリの `printf` からも呼ばれる大域の関数なので、ヘッダの中には置けない）。BSP は割り込みの入口を持たない。
* コードは `0x0100` から置く（`0x0000` の起動コードの後ろ。`0x0038`・`0x0066` の割り込みの入口の番地を、後で使えるように空けておく）。

### S2c1-11. 実装の記録

**ステップ 0: 要件と設計**（2026-12-17）

* `requirements.md`: Gemini の Stage 2c の節（答えの文のまま。2c-1 と 2c-2 の両方）を、「今後のロードマップ」の前に入れた。Stage 2b の節の 2 か所（3 の「開閉と保存」と、4 の「連続実行時の挙動と性能」）を、答えの文に替えた（S2b-10 の 1 と、S2b-5 (c) の読み方が、要件の文になった）。
* `architecture.md`: この Stage 2c-1 の節（S2c1-1〜S2c1-10）と、状態の表。確認事項の答え（S2c1-10）を入れた。
* `CLAUDE.md`: ディレクトリの図に `bsp/sdcc/` と `src/loader/` を足した（S2c1-10 の 5）。

**ステップ 1: loader**（2026-12-17）

* `src/loader/`（新規。`tsconfig.json` の `include` に入れ、DOM の型の無い設定で型を検査する）:

| ファイル | 中身 |
| :--- | :--- |
| `types.ts` | 返す形（`IntelHexProgram`・`IntelHexSegment`・`IntelHexError`・`IntelHexResult`）。core から使うのは `ProgramImage` の型だけ |
| `intel-hex.ts` | `parseIntelHex`。行に分け（LF・CRLF・CR）、空の行を飛ばし、1 行ずつ、書式・長さ・チェックサム・終わりの後ろ・種類・種類の長さ・種類ごとの中身の順に確かめる。番地ごとに、書いた行を覚え（重なりの誤りで、前に書いた行を返すため）、終わりに、続く番地を 1 つのセグメントにまとめる |
| `index.ts` | 公開の入口 |

* 設計から変えた・決めたこと: 文字の先頭の BOM を読み飛ばす。誤りの持つ数を決めた（S2c1-3 (c) の表。`beyond-64k` はレコードの最初と最後のバイトの番地、`overlap` は前に書いた行も持つ）。結果・プログラム・セグメントの並びと各セグメント・誤りは凍らせる（バイト列は `Uint8Array` で、凍らせられないので、読むたびに新しく作る）。
* テスト:
  * `tests/loader/intel-hex.test.ts`（57 件）: 正しい HEX（手で確かめたチェックサム、SDCC の形、値 0 の `02`・`04`、小文字、LF・CRLF・CR、空の行・空白・タブ・BOM、長さ 0、順の入れ替えとまとめ、`03`・`05`、境目の `0xFFFF`、`Board.loadProgram` に渡して実行）。誤りのすべての種類を、行と数まで（36 通り）。1 行の中の順、最初の誤りで止まること、改行の数え方。でたらめなプログラム 300 個の往復（レコードの大きさ・順・小文字・改行・値 0 の `04`・開始番地を変えて）。凍っていることと、返したバイト列を書き換えても次の結果に響かないこと。
  * `tests/loader/boundaries.test.ts`（新規）: loader は、loader の中と core の公開の入口だけを import し、core からは型だけの文（`import type`・`export type`）だけ。core・assembler・explain・roms は loader を import しない。型だけの文の見分け方そのものも確かめる（`import { type A }` は、実行のときにも残るので型だけでない）。
  * `tests/ui/boundaries.test.ts`: UI は loader の公開の入口だけを import してよい（内部のファイルは違反）。loader は UI を import しない。
  * `tests/helpers/intel-hex.ts`（新規）: テストで使う HEX の書き出し（読み込みとは別に書いた）。
* 確かめ: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 175 ファイル、7,170 件が通る（ほかに 1 件を飛ばす。前の 7,083 件に 87 件を足した）。ビルドの CSS は変わらない。
* 変異チェック: わざと壊した 24 通りを、すべて検出した（チェックサムの計算、終わりの後ろ、`02` の値、範囲、重なり、2 つ目の開始番地、終わりが無いときの行、データが無いとき、CR・CRLF の改行、タブ、BOM、続く番地のまとめ、開始番地が無いとき、1 行の中の順、凍らせること、種類の長さ、`03` の読み方、長さの欄、知らない種類、奇数の桁、core の型を値として import する、範囲の誤りの最後の番地、重なりの前の行）。最初は、重なりの前の行を「すぐ前の行」にしても通った（テストの重なりが、いつもすぐ前の行だった）。離れた行で重なる場合をテストに足した。

**ステップ 2: model と辞書**（2026-12-17）

| ファイル | 変えたこと |
| :--- | :--- |
| `src/ui/model/workbench.ts` | `LoadedProgram` を `kind` で分ける形にした（S2c1-4 (a)）。`loadHex`・`showEditor`・`showHex`、スナップショットの `sourceView`。`setSource`・アセンブルでの `sourceView` の移り変わりと、`dirty` の決め方（S2c1-4 (c)）。載せた後の始末を `afterLoad` にまとめた。行のブレークポイントは、アセンブルしたものの対応表だけを使う |
| `src/ui/model/code-view.ts` | `programSourceMap`・`programSegments`。ソースの印と逆アセンブルは、これを通して読む（HEX では対応表が無く、印が無い。逆アセンブルの行番号の欄は空） |
| `src/ui/model/history-search.ts` | 誤り `lineHex`、`SearchSource` の `hex`、`searchKindBlocked`、`buildSearchControls` の `blocked`（種類そのもので探せない理由を、ほかの理由より先に出す） |
| `src/ui/model/hex-load-text.ts`（新規） | 読む前の確かめ（`checkHexFiles`。数・名前の終わり・大きさの順）と、帯の文（`describeHexError`・`describeHexLoadFailure`） |
| `src/ui/model/sample-choice.ts` | `shownSampleId`（HEX が載っていれば、どのサンプルも選ばない） |
| `src/ui/i18n/`（日英） | `hexLoad` の組（ボタン・案内・帯・ファイルの理由・誤りの種類ごとの文）、`source` の HEX の文、`sampleSelect.hex`、`historySearch.draftErrors.lineHex` |
| `src/ui/panels/HistorySearchBar.tsx` | 型が変わったところだけ（対応表は `programSourceMap` から、`lineHex` の欄）。押せなくするのは、ステップ 3 |

* 設計から変えた・決めたこと:
  * 読む前の確かめは、`browser-file.ts` でなく、名前と大きさだけを受け取る `hex-load-text.ts` に置いた（ブラウザに触らずにテストできる。`browser-file.ts` は読むことだけ。S2c1-5 (c) を直した）。
  * 2 つ以上のファイルの帯は、名前を出さない文（`failedFiles`）にした（S2c1-5 (d) に足した）。
  * 読めなかった HEX では、待っているアセンブルを捨てない（読めたときだけ `loadGeneration` を進める）。
  * アセンブルで載せたときにも、もう一度エディタを出す（待つあいだに HEX を出されても、アセンブルしたものに HEX の表示が残らない）。
  * サンプルの選択の、HEX のときの表示の文は「（Intel HEX を載せています）」にした（S2c1-4 (e) を直した）。
* テスト:
  * `tests/ui/model/workbench-hex.test.ts`（新規。19 件）: 載せたときのバイト・`PC`・凍っていること・取っておくソース。消すもの（ブレークポイント・ターミナル・アセンブルの誤り・履歴・実行の記録）と残すもの（Watchpoint・速度・DIP）。連続実行中・履歴の過去の位置・アセンブルを待つあいだ。読めないときに何も変えず、知らせず、待っているアセンブルも捨てないこと。開始番地のレコードが無いときと Reset。`sourceView` と `dirty` の移り変わり（`showEditor`・`showHex`・`setSource`・アセンブルの成功と失敗・待つあいだの `showHex`）。行と番地のブレークポイント、走らせて UART と `HALT`、ソースの印・逆アセンブル・サンプルの選択。
  * `tests/ui/model/hex-load-text.test.ts`（新規。37 件）: 確かめの順と境目（上限ちょうど、大文字の名前、`.ihx.txt`）。誤りの種類のすべてを日英の文まで（英語の単数・複数、番地の 0 埋めと `0xFFFF` を越える値）。帯の文（名前あり・なし、ファイルの理由）。英語の文に日本語が無いこと。
  * `code-view`・`history-search`・`sample-choice` のテストに、HEX の場合を足した。前からのテストは、`LoadedProgram` の形に合わせた（取り出しは `tests/helpers/loaded-program.ts` の `assembledProgram`）。
* 確かめ: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 177 ファイル、7,238 件が通る（ほかに 1 件を飛ばす。前の 7,170 件に 68 件を足した）。ビルドの CSS は変わらない。
* 変異チェック: わざと壊した 44 通りを、すべて検出した（Workbench: HEX で待っているアセンブルを捨てない・最新へ戻さない・連続実行を止めない・HEX を出さない・凍らせない・読めないのに知らせる、載せた後の始末の 4 つ、`setSource` の 2 つ、アセンブルの前と後でエディタを出さない、`showEditor`・`showHex` の 3 つ、`dirty` の 2 つ、スナップショットの `sourceView`。code-view: HEX の範囲。history-search: 行の検索の 3 つ、`searchKindBlocked`、`blocked` を実行中に出さない、`lineHex` の文。hex-load-text: 確かめの順・名前の終わり・大文字・上限ちょうど、番地の 0 埋めと切り捨て、種類の長さ 2 つ、開始番地の文、チェックサム・長さ・重なりの数、名前の無い帯、上限の書き方。sample-choice: HEX でサンプルを選ぶ。辞書: バイト数の単数・複数）。変異を考えるうちに、テストの抜けを 1 つ見つけて足した（アセンブルを待つあいだに HEX を出しても、載せたらエディタを出すこと）。

**ステップ 3: 画面**（2026-12-17）

| ファイル | 中身 |
| :--- | :--- |
| `src/ui/browser-file.ts`（新規） | ファイルの形（`HexFile`）と、ページに落とされたファイルを受ける `listenForFileDrop`（S2c1-5 (b)） |
| `src/ui/hooks/use-hex-load.ts`（新規） | 確かめる → 読む → 載せるの流れ、後から来たファイルだけを使うこと、帯の状態（次の読み込みで消す） |
| `src/ui/panels/HexOpenButton.tsx`（新規） | 「Intel HEX を開く…」のボタンと、見えないファイルの欄 |
| `src/ui/panels/HexLoadNotice.tsx`（新規） | 読めなかったときの帯 |
| `src/ui/editor/hex-viewer-view.ts`・`HexViewer.tsx`（新規） | HEX の読み取り専用の表示（行番号つき。キーボードで動けて、選んでコピーできる。言語を切り替えても作り直さない） |
| `src/ui/panels/SourcePanel.tsx` | HEX の表示とエディタの行き来、ファイルの名前とバイト数・ボードに載っているものの表示、Assemble と共有を押せなくして理由を指す、案内の文の入れ替え |
| `src/ui/panels/ShareButton.tsx` | `disabled`・`describedBy`。押せなくなったら、結果を捨てる |
| `src/ui/panels/SampleSelect.tsx` | `shownSampleId` と、HEX のときの文 |
| `src/ui/panels/HistorySearchBar.tsx` | 「ソースの行」のとき、HEX なら行の欄と 2 つのボタンを押せなくし、理由を 1 つ出して、3 つから指す |
| `src/ui/App.tsx` | ボタン・帯・案内の枠を置き、ページへのドロップを受ける |

* 設計から変えた・決めたこと（S2c1-5 を直した）:
  * ページへのドロップは、捕まえる段階で受け、中の部品へ伝えない。今まで、エディタに `.asm` などのファイルを落とすと、CodeMirror の既定の動きで中身が文書に入っていたが、これからは HEX の読み込みになる（`.ihx`・`.hex` でなければ、帯に理由が出る）。ページのどこに落としても同じ動きにし、案内の枠の文とも合わせるため。
  * 後から来たファイルが読む前の確かめで断られても、前のほうは捨てる（利用者の最後の操作に合わせる）。
  * エディタと HEX の表示を行き来するボタンは 1 つ（文を替える）にした（押した後もフォーカスが残るように）。
  * 共有のボタンは、押せなくなったら、出していた結果と待っている結果を捨てる（エディタに戻ったときに、古い結果を出さない）。
* テスト:
  * `tests/ui/panels/file-drop.test.tsx`（新規。6 件）: 外の要素で受け、中の要素に向けた出来事で、案内の出し入れ（中の要素の出入りを数える）、既定の動きと中への伝わりを止めること、文字のドラッグでは何もしないこと、やめたら受けないこと。
  * `tests/ui/panels/hex-load.test.tsx`（新規。24 件）: 開くボタン（`accept`、見えない欄を開く、欄を空にして同じファイルを選び直せる、選ばずに閉じる）。ドロップ（案内の枠、エディタの上に落としてもエディタに入れない、文字のドラッグ）。読めないときの 5 通りの帯とボードがそのままであること、閉じる、次の読み込みで消える（エラーのアセンブルでは消えない）、後から来たファイルだけを使う。ソースのパネル（読み取り専用の表示・行番号・名前とバイト数、Assemble と共有を押せず理由を指す、1 つのボタンで行き来してフォーカスが残る、エディタの中身はそのまま、Assemble で HEX が外れる、言語の切り替え、別の HEX、逆アセンブル）。サンプルの選択。履歴の検索の「ソースの行」。英語の画面。
  * `tests/ui/panels/share-button.test.tsx`: 押せないとき（3 件）。
* 確かめ: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 179 ファイル、7,271 件が通る（ほかに 1 件を飛ばす。前の 7,238 件に 33 件を足した）。ビルドの CSS は `index-rqMcn_Tp.css`（27.63 kB。前の 27.17 kB から、今回の部品が使うクラスだけが増えた。テストや設計書の文から入ったものは無い）。
* 変異チェック: わざと壊した 43 通りを、すべて検出した（ドロップの層: 中への伝わり 2 つ・`dragover` の既定の動き・文字のドラッグ・出入りの数え方・落とした後の数え直し・捕まえる段階・やめること。読み込みの流れ: 前のファイルを載せる・前の読めない帯・確かめで断ったときに前を捨てない・次の読み込みで帯を消さない・HEX の誤りを出さない。開くボタン: 欄を空にしない・空にした後に一覧を写す・`accept`・欄を開かない。帯の `alert`。HEX の表示: 書き換えられる・行番号・文字の入れ替え・名前の入れ替え。ソースのパネル: 隠し方 2 つ・Assemble を押せる・理由を指さない・共有を押せる・切り替えの向き・状態の文・案内の文・表示の名前。共有のボタン: 結果を残す・待っている結果を捨てない・押せなくしない。サンプルの選択 2 つ。履歴の検索 3 つ。App: ドロップを受けない・案内の枠を読み上げる・帯を出さない・ボタンを置かない）。最初は「欄を空にしない」が通った（happy-dom のファイルの欄は値がいつも空で、テストが何も確かめていなかった）。テストの欄を、ブラウザと同じに振る舞わせた（値に名前が入り、空にすると一覧も空になる）。これで、一覧を写す前に空にする変異も検出できる。

**ステップ 4: BSP**（2026-12-17）

* `bsp/sdcc/`（新規）: `crt0.s`・`z80lens.h`・`z80lens.c`・`Makefile`・`README.md`・`README.ja.md`・`.gitignore`・`examples/hello.c`・`hello.ihx`・`examples/counter.c`・`counter.ihx`（中身は S2c1-6 の表）。SDCC 4.6.0（Homebrew）で、ライブラリを使わずに作った。`make clean` の後に作り直しても、`.ihx` は同じバイトになる。
* 作った `.ihx` の形: 開始番地のレコードは無く（開始番地は、いちばん小さい番地の `0x0000`）、レコードは番地の順に並ばない（起動コード → `_GSINIT` → `_CODE` …）。読み込みは順によらないので、そのまま読める。番地はすべて ROM の中（`hello` は `0x0000`–`0x000D` と `0x0100`–`0x0237`）。
* `src/ui/theme.css`: `@source not '../../bsp'`（S2c1-6）。`bsp/` に置いた試しのクラスの名前が CSS に入らず、同じものを `docs/` に置くと入ることを確かめた（試しのファイルは消した）。CSS は変わらない。
* 設計から変えた・決めたこと（S2c1-6 を直した）:
  * LED と DIP スイッチは、関数でなくマクロ（`led_write`・`dip_read`）にした（ポートに 1 回書く・読むだけなので）。UART に文字列を出す `uart_print` を足した（ライブラリの `puts` は改行を足し、`--nostdlib` では使えない）。
  * README は、ルートと同じに英（`README.md`）と日（`README.ja.md`）の 2 つに分けた（日英の並びのテストを、同じ形で当てられる）。
  * 起動コードの `HALT` の後に、自分へ戻る `JR` を置いた（NMI から戻っても、止まったままにする）。
* テスト:
  * `tests/bsp/examples.test.ts`（新規。8 件）: 2 つの `.ihx` の形（開始番地・ROM の中）。RAM をでたらめな値で埋めてから走らせる（起動コードの 2 つの仕事を確かめる）。`hello`: 挨拶とプロンプト、受けるまで待つ（出力が増えず止まらない）、1 文字を受けて返し、`HALT` で止まる（`IFF1` が 0）。`counter`: DIP スイッチ 3 通りで、LED と 7 セグ（読み戻した 16 進の値）の並び、終わりの文、`HALT`。出力の文が C のソースにある。
  * `tests/bsp/files.test.ts`（新規。17 件）: ヘッダのポートと UART のビットが core の値と同じ、7 セグの形が a〜g の決まりどおり、`Makefile` のリンクの設定、起動コードの命令の並び、`.ihx` を `.gitignore` で外さない、SPDX の行、README の日英（見出し・表の行・コード・`...`・リンク）と、README に書いた名前がヘッダにあること、`src/` が `bsp/` を import しないことと、その見分け方。
  * `tests/helpers/markdown.ts`（新規）: README の日英を比べる取り出しを、ルートの README のテストから移した（両方で使う）。
* 確かめ: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 181 ファイル、7,296 件が通る（ほかに 1 件を飛ばす。前の 7,271 件に 25 件を足した）。ビルドの CSS は変わらない（`index-rqMcn_Tp.css`）。`dist/` に BSP のファイルは無い。
* 変異チェック: ソースを壊して `make` で作り直し、BSP のテストを走らせた。14 通りを、すべて検出した（起動コード: `_DATA` を 0 にしない・初期値を写さない・スタックの番地・`HALT` しない。関数: `putchar` が受信を待つ・`getchar` が待たない・7 セグの形・桁の順。ヘッダ: LED のポート・ステータスのビット。`Makefile`: ライブラリを使う・コードの番地。サンプル: 数える回数。サイトから `bsp/` を読む）。終わりに作り直した `.ihx` は、元と同じバイト。

**ステップ 5: 仕上げ**（2026-12-17）

* ルートの README（日英）: 機能の一覧に 1 行と、「Intel HEX と C（SDCC）」の節（開く・落とす、ROM にもそのまま書くことと開始番地、読み取り専用の表示と使えない操作、読むレコードと誤り、1 MiB と記号のファイル、`bsp/sdcc/` の案内と `make`）。
* ブラウザでの確かめ（Chrome。ビルドしたものを `vite preview` で。日英）:
  * 落とす: ファイルを運ぶと案内の枠が出て、出ていくと消える。エディタの上に落としても HEX の読み込みになり、エディタの文は変わらない。
  * 開く: ファイルの欄に `change` を送って確かめた（OS のファイルを選ぶ画面は操作しない）。載せた後、欄の値と一覧は空になる。
  * 表示: 読み取り専用（`aria-readonly`）・行番号つきの HEX、「hello.ihx · 347 バイト」、Assemble と「URL をコピー」は押せず、案内の行に理由が出る。サンプルの選択は「（Intel HEX を載せています）」。逆アセンブルはセグメントの範囲だけ（間は `⋮`）で、行番号の欄は空。1 つのボタンでエディタと行き来でき、エディタでは「ボードには counter.ihx（Intel HEX）」と出て、Assemble と共有を押せる。HEX のままサンプルを選ぶと、確かめなしにサンプルが載り、HEX の表示は消える。
  * `hello.ihx` を 4 MHz で: 挨拶とプロンプトが出て、`getchar` で待つあいだの実測は 4.00 M T-states/s。ターミナルで `z` を打つと「You pressed: z」「Bye.」と出て、`HALT` で止まる。Step Back で 1 命令戻り、最新へ戻れる。
  * `counter.ihx` を 4 MHz で: DIP スイッチを `0x2A` にして Run。LED と 7 セグが `0x2A` から `0x39` まで数え（途中で `0x2F` を見た）、「counter: done」を出して `HALT` で止まる。実測は 4.00 M T-states/s（S2c1-7）。
  * 読めないとき: `.txt`、チェックサムの誤り（「1 行目: チェックサムが合いません（書かれた値 0x00、正しい値 0xFD）」）、2 つのファイルの帯が `role="alert"` で出て、ボードはそのまま。閉じるで消え、サンプルを載せても消える。英語の画面の文（ボタン・その `title`・状態・案内・帯・案内の枠）。
  * コンソールの誤りは無い（見始めてから終わりまで）。`localStorage` の `z80-lens.*` は、始めは無く、確かめで入った `z80-lens.lang` を消した。
* ブラウザで見つけて直したこと（S2c1-6 を直した）:
  * 改行: ステップ 4 の `putchar` は、受けたバイトをそのまま送っていた。ターミナルの改行の設定の既定は、LF で次の行へ進み、桁はそのまま（CR で行頭）なので、C の `"\n"` の後ろの行が、前の行の終わりの桁から始まった（設計の「既定のままで読める」は、既定の読み違い）。`putchar` は `'\n'` の前に CR を送るようにした（ライブラリの `printf` も `putchar` を通るので、同じになる）。ヘッダの説明、BSP の README（日英。そのまま送るときは `UART_DATA` に書く）、`.ihx` の作り直し（`hello` は 326 → 347 バイト、`counter` は 305 → 326 バイト）。ブラウザで、行が左端から始まることを確かめ直した。
  * `counter.c` の待ちの説明: 1 回の待ちは 148 T ステート × 5,000 回 = 740,000 T ステート（4 MHz で約 0.19 秒。ブラウザでも 16 回で約 3 秒）なので、「およそ 0.1 秒」を「およそ 0.2 秒」に直した（コードは変えない。`.ihx` は同じバイト）。
* テスト: `tests/bsp/examples.test.ts` の出力を CR LF にし、受けた文字の返し方を 3 件足した（CR はそのまま、LF は CR LF、`0x0B` はそのまま）。
* 確かめ: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 181 ファイル、7,299 件が通る（ほかに 1 件を飛ばす。前の 7,296 件に 3 件を足した）。ビルドの CSS は変わらない（`index-rqMcn_Tp.css`）。`dist/` に BSP のファイルは無い。
* 変異チェック: `putchar` を壊して `make` で作り直し、BSP のテストを走らせた。6 通りを、すべて検出した（CR を送らない・CR を LF の後に送る・CR の前にも CR を足す・いつも CR を足す・LF の代わりに CR を送る・受信を待つ）。終わりに作り直した `.ihx` は、元と同じバイト。

### S2c1-12. Codex のレビューと直し

**レビュー**（2026-12-17）: Codex に 3 つの単位（1: loader と境界のテスト、2: Workbench と画面、3: BSP と案内）で読んでもらった。Critical 0 件、Major 7 件、Minor 10 件。17 件すべてを直した（利用者が「Go」と答えた）。

| 単位 | 指摘 | 直し | 足したテスト |
| :--- | :--- | :--- | :--- |
| 1 | M-01: 行の前後の空白を取る正規表現（`[ \t]+$`）が、行の途中に長い空白があると 2 乗の手間になる | 両端から数えて取る（`trimEdgeBlanks`。取るのは空白とタブだけ。S2c1-3 (b)） | 途中に 10 万個の空白のある行を 500 ms 未満で読む。長い空白を両端から取る。BOM（2 つ目・空白の後ろ・2 行目）・NBSP・全角の空白・垂直タブ・U+2028 の誤り |
| 1 | M-02: 2 つ目の開始番地のレコードが範囲の外のとき、`start-twice` を返していた（S2c1-3 (c) の表の順は `beyond-64k` が先） | 範囲を先に見る（S2c1-3 (c)） | `03`・`05` の 2 つ目が範囲の外なら `beyond-64k`、中なら `start-twice`（前のテストが逆の順を決めていたので、直した） |
| 1 | m-01: import の走査が、語の間のコメント（`from /* … */ '../core'` など）を挟んだ import を見逃す | 語の間に、コメントを飛ばす形（`tests/helpers/import-scan.ts` の `GAP`。ブロックコメントは最初の `*/` で終わる）を入れる。loader の境界のテストの見分け方も同じ形にした | 走査の関数と、loader の境界の見分け方そのものに、コメントを挟んだ形 |
| 1 | m-02: とても大きな壊れた入力でも、全部の行の配列と、行の全部のバイトを作る | 行を 1 つずつ取り出す（ジェネレーター）。長さの欄を、バイトに直す前に桁の数と比べる（S2c1-3 (c)） | 10 万バイトのデータの行が `length`（`actual` 100000）。壊れた文字があれば `syntax` が先、終わりの後ろでは `length` が先 |
| 2 | M-1: 読んでいるあいだに画面を外しても・Workbench が替わっても、読めた HEX をボードに載せる | `useHexLoad` の後始末で、読み込みの番号を進める（S2c1-5 (c)） | 読んでいるあいだに外す。Workbench を替える（`renderHook`） |
| 2 | M-2: 同じソースの `#code=` を開いても、HEX の表示からエディタに戻らない（`planHashChange` が `'none'`） | `'same'` を足し、`showEditor()` を呼ぶ（S2c1-4 (c)） | `planHashChange` が `'same'`。HEX の表示中に同じソースの URL を開くとエディタが出て、確かめは出ない |
| 2 | M-3: アセンブルを待つあいだに HEX を出してから失敗すると、HEX の表示に誤りの一覧が並ぶ | `failLoad` でエディタを出す。ソースのパネルは、HEX の表示中は誤りの一覧を出さない（S2c1-4 (c)・S2c1-5 (e)） | 待つあいだに `showHex` → 失敗でエディタ・誤りあり・プログラムはそのまま。HEX の表示で隠れ、エディタで出る |
| 2 | m-1: HEX を載せたままエディタに戻ると、案内の行が、今は使えない行のブレークポイントを勧める | 案内の文を `source.hexOnBoardHint`（日英）に替える（S2c1-5 (e)） | 切り替えのテストで、文が替わること |
| 2 | m-2: ファイルを運んでいるときの `dragenter`・`dragleave` が、中の部品へ伝わる | 4 つの出来事とも止める（S2c1-5 (b)） | 中の要素に届かない（数を越えた `dragleave` は届く） |
| 2 | m-3: `dragleave` で運んでいるものの種類が読めないと、数が減らず、案内の枠が残る | 数が 0 でなければ、種類を見ずに数える（S2c1-5 (b)） | `types` が空の `dragleave`、`dataTransfer` の無い `dragleave` |
| 2 | m-4: 離れたセグメントの多い HEX で、フレームごとに範囲の並びを作り直す | プログラムごとに 1 回だけ作り、`WeakMap` で覚える（S2c1-4 (e)） | 1 バイトのセグメント 4,096 個で、セグメントを読む回数を数える（フレームでは増えず、別のプログラムで増える） |
| 3 | M-1: `putchar` が `int` のまま `'\n'` と比べ、直さない値を返す（`putchar(0x010A)` は CR を足さず、`putchar(-1)` は EOF を返す） | `unsigned char` に直してから比べて送り、直した値を返す（S2c1-6） | BSP の関数を直接呼ぶ（`tests/bsp/functions.test.ts`。下） |
| 3 | M-2: README と起動コードの説明が、NMI も `DI` で止まり `EI` で許すように読める | マスクできる割り込みと NMI を分けて書く（S2c1-6） | —（文） |
| 3 | m-1: `make clean` が `*.asm` を消し、手で書いたアセンブリを消しうる | 消すのは C から作った `.asm` だけ。手で書くものは `.s` にする（README。S2c1-6） | `Makefile` の `clean` の行 |
| 3 | m-2: 自分のプログラムが ROM に入らなくても、知らされない | README に ROM の大きさとメモリの使い方を書く。加えて、リンクの後に `check-rom.awk` で確かめ、越えたら `.ihx` を消して止める（S2c1-6） | `check-rom.awk` を走らせる（サンプル、`0x3FFF` と `0x4000`、長さ 0 とほかの種類）。`Makefile` のリンクの行 |
| 3 | m-3: `src/` が `bsp/` を読まないことの確かめが import だけ（`new URL`・`import.meta.glob`・CSS の `@source` を見ない） | `src/` のどのファイルにも `bsp/` の道筋が無いこと（CSS の `@source not` の行だけ）を確かめる | 同じ |
| 3 | m-4: 7 セグの読み戻しが、4 つに満たない後ろの書き込みを見逃す。`seg_write` そのものは走らない | 書き込みの数を 4 の倍数にする。`seg_hex16` を `seg_write` を通す形にし、関数を直接呼ぶテストを足す | `seg_write`（桁 0〜4、DP）、`seg_hex16` |

* 指摘のほかに決めたこと:
  * ROM の確かめ（m-2）: Codex の案は README だけだったが、試しに 16 KB の定数の表を置くと、SDCC のリンカは何も言わずにコードを RAM（`0x4000` から）へ置いた。RAM へはみ出したコードは、大域変数とスタックの場所と重なるので、`make` で止める。
  * 関数を直接呼ぶテストの番地は、Codex の案（番地を数で書く）でなく、サンプルの `.noi`（リンカの記号の一覧）から名前で読む。`.noi` をリポジトリに入れる（`.gitignore` で戻す）。`.ihx` と一緒に作り直され、手元の道筋を含まず、同じソースからは同じ中身になる。起動コードの 2 つの `CALL` の行き先が `.noi` の `gsinit`・`_main` と同じことも確かめる（`.ihx` と組であることの手がかり）。
  * 作り直した `.ihx`: `hello` は 347 → 370 バイト、`counter` は 326 → 349 バイト（`putchar` の直しと、`seg_hex16` が `seg_write` を通すため）。
  * Codex が書いたテストのうち、境目の値（チェックサムの正しい値が `0x00`、開始番地 0、`03` の `0xFFFF:0xFFFF`、`05` の `0x80000000`、前の何行とも重なるとき、`0xFFFF` で終わる 255 バイトのレコード）は、今のテストの形で足した。
* 直さなかったこと（Codex が「不具合とは断定しない」とした 2 つ。今の作りのままにする）:
  * HEX を読んでいるあいだにサンプルを載せると、後から読めた HEX が載る: 読むのは 1 MiB までのファイルを文字にするだけで、ミリ秒で終わる。その間にサンプルを選ぶことは、まず無い。起きても、ボードに載ったもの（HEX）とソースのパネル・サンプルの選択の表示は合っている。
  * 確かめの画面（サンプル・URL）が出ているあいだのドロップ: HEX はエディタのソースを変えないので、確かめていること（手を加えたソースが失われるか）は変わらない。確かめは、そのまま答えられる。
* ブラウザでの確かめ（Chrome。ビルドしたものを `vite preview` で）: 合成のドロップで `hello.ihx` を載せる（「hello.ihx · 370 バイト」、エディタの文は変わらない）。ファイルを運ぶと案内の枠が出て、`dataTransfer` の無い `dragleave` で消える。エディタに戻ると、案内の行が `hexOnBoardHint`（日英）。`#code=` で壊れたソースを入れて Assemble すると、HEX は載ったまま誤りの一覧が出て、「Intel HEX を表示」で隠れる。HEX の表示中に同じソースの `#code=` を開き直すと、確かめなしにエディタが出て、誤りの一覧も戻る。コンソールの誤りは無い。`localStorage` の `z80-lens.*` は、始めは無く、確かめで入った `z80-lens.lang` を消した。
* 確かめ: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 182 ファイル、7,345 件が通る（ほかに 1 件を飛ばす。前の 7,299 件に 46 件を足した）。ビルドの CSS は変わらない（`index-rqMcn_Tp.css`）。
* 変異チェック: わざと壊した 29 通りを、すべて検出した（loader: 正規表現の空白の取り方・取る空白を広げる・長い行で長さを見ない・開始番地の 2 つの順。import の走査: コメントを飛ばさない・ブロックコメントを最短一致に戻す。画面: 外したときに読み込みを捨てない・URL の `'same'` を `'none'` に戻す・`'same'` でエディタを出さない・`failLoad` でエディタを出さない・HEX の表示中も誤りを出す・元の案内の文・`dragenter` と `dragleave` を止めない・`dragleave` で種類を見る・セグメントの範囲を覚えない。BSP: ROM の確かめを外す・`clean` で `.asm` とサンプルの `.noi` を消す・`.gitignore` で `.noi` を戻さない・`@source not` の行を消す・`check-rom.awk` の境目と長さ 0 と種類・`putchar` を直さない・`getchar` を符号付きで返す・`seg_write` の桁の丸めと DP・`seg_hex16` の桁）。C を壊したものは `make` で作り直して確かめ、終わりに `.ihx`・`.noi` が元と同じバイトであることを確かめた。最初は、`check-rom.awk` の長さ 0 のレコードを `0x4000` に置いていて、長さ 0 も数える変異が通るはずだった（最後の番地が `0x3FFF` になる）。番地を `0x4800` にし、ほかの種類のレコードも番地の欄を ROM の外にした。

**再レビュー**（2026-12-17。コミット `39cc29e` を、同じ 3 つの単位で）: 前の 17 件のうち 16 件は「直っている」、単位 1 の m-01（import の走査のコメント）は「一部が残る」。新しい指摘は Critical 0 件、Major 1 件、Minor 12 件。13 件すべてを直した（利用者が「Go」と答えた）。単位 1 の 4 件は、手元でも再現した。単位 3 の Minor は、Codex の番号の頭の `m` を `Minor` と書く（そのままの形は Tailwind の余白のクラスの名前と同じで、この文からビルドの CSS に入るため）。

| 単位 | 指摘 | 直し | 足したテスト |
| :--- | :--- | :--- | :--- |
| 1 | m-01: `GAP` の行のコメントが LF でしか終わらない。CR・U+2028・U+2029 の改行で、後ろの文と閉じ括弧まで飲み込み、後ろの import を見逃す（前の作りより悪くなった） | 行のコメントは、JavaScript の改行（LF・CR・CRLF・U+2028・U+2029）で終わる | 4 つの改行のそれぞれで、`export * from`・副作用の import・続く 2 つの動的 import |
| 1 | m-02: `import /* x */ type { … }` を、型だけの文と見分けない | `import`・`export` と `type` の間にも `GAP` を入れる。`{ … }` の中のコメントに引用符か `;` があると拾えない限界は、そのままにして書いた（値の import に数えられ、多めに数える側に倒れる） | コメントを挟んだ `import type`・`export type`、コメントの中の `type` は印でないこと |
| 1 | m-03: 動的 import の括弧の中を、引数と後ろの `GAP` が取り合い、長いコメントの並びで 2 乗の手間になる（テストの道具だけ） | 頭の空白とコメントは、読み直さない形（先読みと後方参照）で飛ばし、閉じ括弧までを引数にする。引数が文字列リテラルと後ろの空白・コメントだけなら、中身を返す | 4 万個のコメントの並び（閉じ括弧のあるもの・無いもの、行き先の無い `from`）を 500 ms 未満で。頭のコメントの中の閉じ括弧 |
| 1 | m-04: 巨大な入力のテストは、行の配列を先に作る形・長さを後で比べる形に戻っても通る | 公開の入口からは見えない（手間とメモリは返す値に出ない）。テストでなく、コードを読んで確かめる範囲とする（Codex も、それでよいとした） | — |
| 2 | Minor-1: ファイルを運んでいる途中の、文字の `dragleave` も数を減らす | 種類が読めて、ファイルが無いものは数えない。種類が読めないもの（空・無い）は、今までどおり数える（S2c1-5 (b)） | 文字だけの `dragleave` は数えず中へ伝え、文字とファイルの両方のものは数える |
| 2 | Minor-2: Workbench が替わる前の `load` を後から呼ぶと、前の Workbench に載る | 画面の寿命の印（Workbench ごと・付けるたびに新しく作る）を持ち、`load` の入口と読み終わりで比べる（S2c1-5 (c)） | 前の `load` を後から呼んでも前に載らず、新しいほうの読み込みも捨てない。別の Workbench を経て同じ Workbench に戻っても、戻る前に読み始めたものは載せない |
| 2 | Minor-3: Workbench が替わるテストが壊れた HEX を使い、確かめる前に載せる誤りを見逃す | 読める HEX・読めない HEX・文字として読めないファイルの 3 通りで、どちらの Workbench の `loadHex` も呼ばれないことを数える | 同じ |
| 3 | M-3: `make clean` が、空白を含むファイルの名前を make の単語の並びで分け、手で書いた別のファイル（`examples/hand.s copy.c` から `examples/hand.s`）を消しうる | 名前は make の単語の並びに直さず、シェルのループで 1 つずつ扱う（S2c1-6） | 一時のフォルダーで `make clean` を走らせ、残るもの・消えるもの（空白を含む名前も）を確かめる |
| 3 | Minor-5: 直接呼ぶテストが、`RET` で正しく戻ったかを見ない（`POP BC`・`JP 0x000B` でも通る） | 戻り先を RAM の `HALT` だけの番地にし、止まった `PC` と `SP`（回り込まない位置）を確かめる | 同じ（すべての直接呼ぶテスト） |
| 3 | Minor-6: `getchar` の上位バイトを 0 にしない変異が通る（呼ぶ前の `D` が 0） | 引数でないレジスタを、決めたでたらめな値で埋めてから呼ぶ。受信の数も見る | 同じ。`uart_print` を直接呼ぶテストも足した（`'\n'` の CR LF、`0x80` からのバイト、0 で終わる） |
| 3 | Minor-7: `counter.noi` の中身を確かめない | 2 つのサンプルとも、`LOAD` の行・起動コードの `CALL` の行き先・BSP の関数の記号が 1 つずつ ROM のデータの中にあることを見る | 同じ |
| 3 | Minor-8: `src/` の検査が「bsp」の語の有無だけで、語を含まない広い glob を見逃し、コメントの「bsp」で落ちる | `src/` の検査は道筋の形（`bsp/`・`/bsp`）だけにする。書き方によらない確かめとして、`check:dist` に BSP の目印（語と、`.ihx` の 1 行の一部のそのままの文字・Base64）を足した（S2c1-6） | 道筋の形の見分け方そのもの。`check:dist` の 5 つの語、`.ihx` を `?raw`・別のファイル・`data:` URL（3 通りのずれ）で入れたもの |
| 3 | Minor-9: README の要るものに awk が無い。awk を起動できないと、テストの終わりの値が null になるだけ | README（日英）に POSIX の `awk` を足す。テストは、起動の誤りをそのまま出す | — |

* 決めたこと:
  * 画面の寿命: 前の直し（後始末で読み込みの番号を進める）は、後始末の中で `ref` の値を読むので lint（`react-hooks/exhaustive-deps`）が止めた。後始末では寿命の印を外すだけにし、読み終わりで、読み始めの印と同じかを見る形にした。印は付けるたびに新しく作るので、同じ Workbench に戻った場合も見分けられる（Codex が「厳密にするなら」とした形）。描いた直後に入れ替える（`useLayoutEffect`）。
  * BSP をビルドに入れない確かめ: Codex の案のうち、Vite の設定で `bsp/` を断る形（tests/ と同じ）でなく、`check:dist` の目印にした（できあがったものを見るので、Vite がどの道で読んでも当たる。ZEXDOC の確かめと同じ形で、足すものが小さい）。
  * import の走査は、構文の解析に替えず正規表現のまま（Codex の案の 1 つ）。限界（コメントの中の引用符・`;`）は、違反を見逃さない側に倒れることを確かめて、コメントに書いた。
  * `dragleave` の文字だけのもの: 実のブラウザでは、ファイルを運ぶあいだの出来事の `types` に `Files` があり、別のドラッグと重ならないので、変わるのは合成の出来事の場合だけ。種類の読めないものは数え続ける（前の m-3 を戻さない）。
* 確かめ: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 182 ファイル、7,370 件が通る（ほかに 1 件を飛ばす。前の 7,345 件に 25 件を足した）。ビルドの CSS は変わらない（`index-rqMcn_Tp.css`）。
* 変異チェック: わざと壊した 23 通りを、すべて検出した（import の走査: 行のコメントを LF だけで終える・動的 import を前の形に戻す（テストが 300 秒で終わらなかった）・頭のコメントを読み直せる形・`type` の前のコメント。画面: 文字だけの `dragleave` を数える・`types` が空のものを文字だけとみなす・前の `load` を断らない・読めたとき／読めないときに寿命を見ない・外したときに寿命を消さない・寿命を Workbench ごとに使い回す・確かめる前に載せる。BSP: `Makefile` を前の版に戻す・`clean` でサンプルの `.noi` を消す・C から作った `.asm` を消さない・`counter.noi` を `hello.noi` と取り違える・`getchar` の上位バイトを 0 にしない・`seg_write` で `RET` の代わりに `POP BC`・`JP 0x000B`・`uart_print` が CR を足さない・`src/` の検査を語に戻す。`check:dist`: 語の目印・`.ihx` の目印を探さない・`.ihx` の目印を改行をまたいで取る）。C を壊したものは、SDCC のインラインのアセンブリなどで作り、`make` で作り直して確かめた。終わりに `.ihx`・`.noi` が元と同じバイトであることを確かめた。

**2 回目の再レビュー**（2026-12-17。コミット `6722815` を、同じ 3 つの単位で）: 前の 13 件は、Codex が前に示した再現の形では、13 件とも直っている。ただし単位 2 の Minor-2（替わる前の `load`）は、別の Workbench を経て同じ Workbench に戻った場合が残っていた（下の単位 2 の Minor-1）。新しい指摘は Critical 0 件、Major 3 件、Minor 9 件。12 件すべてを直した（利用者が「Go」と答えた）。12 件とも手元で確かめた（単位 2 の 3 件はコードを読んで、ほかは動かして）。番号は、Codex が単位ごとに付けたもの（単位 1 は `Major-01` の形）。

| 単位 | 指摘 | 直し | 足したテスト |
| :--- | :--- | :--- | :--- |
| 1 | Major-01: `GAP` の行のコメントの終わりで、CRLF を「CRLF」とも「CR と、空白としての LF」とも読める。CRLF の行のコメントが続き、後ろが合わないと、指数の手間になる（2 行ごとに約 4 倍。20 行で 11 ms、30 行で 10 秒ほど。前回の直しで入った） | CR だけの終わりは、後ろが LF でないときだけ（`\r(?!\n)`）。CRLF は 1 通りにしか読めない | CRLF の行のコメント 26 行を挟んだ、副作用の import・行き先の無い `from`・文字列の後ろに式が続く動的 import と、loader の境界の見分け方を、500 ms 未満で。5 つの改行のそれぞれで、続くコメントを挟んだ 4 つの形 |
| 1 | Major-02: 型だけの文の印が `type` の後ろを見ないので、`export /* API */ type T = number` の次の行の `export { Board } from '../core'` を型だけと数え、値の参照を見逃す（前回、コメントを挟めるようにして入った）。前からある誤り: `import type from './x'`（`type` という名前の値）も型だけと数える | 型だけと数えるのは、`import type { … }`・`import type * as X`・`import type X`・`export type { … }`・`export type *`（`* as X` も）に `from` が続くものだけ。ほかの形は値として数える（見逃さない側） | 型の別名の後ろの値の文（3 通り）、`type` という名前の値（2 通り）、型だけのほかの形（5 通り） |
| 1 | Minor-01: 動的 import の文字列の後ろのコメントに `)` があると、引数をそこで切り、正しい import を違反にする（`import('../loader' // )` と改行と `)` は `'../loader' // ` になり、逆向きの検査は loader を見逃す。前回の直しで入った） | 引数が「文字列 1 つと、後ろの空白とコメント」で閉じ括弧まで行けばその中身を取り、行けなければ閉じ括弧までの式を取る。後ろの空白とコメントも、読み直さない形（先読みと後方参照）で飛ばす | 後ろのコメントに `)` のある 11 通り（5 つの改行、`require`）、続く import、文字列の中の `)`。文字列でない引数 9 通りが、中の相対パスとして通らないこと |
| 1 | Minor-02: 1 つのコメントの中に `from /*`・`import` などが数千回並ぶと、読み始める場所ごとに読むので 2 乗の手間になる（8,000 回で 0.6 秒。前からある性質） | 直さずに、限界として書いた（読むのはこのリポジトリのソースだけ。`GAP` のコメントと、S2c1-8 の表の「境界」の行） | — |
| 2 | Minor-1: 別の Workbench を経て同じ Workbench に戻った後に、最初の `load` を呼ぶと、入口が Workbench だけを比べるので通り、載る。今の読み込みを捨てさせもする | 寿命の印を、Workbench が替わるたびに作り（`useMemo`）、`load` は作ったときの印を持つ。入口と読み終わりで、今の寿命と同じ印かを見る（S2c1-5 (c)） | A → B → A の後の前の `load`（そのまま・StrictMode）は読みもせず、帯も出さず、今の `load` は使える。今の読み込みを捨てさせない。StrictMode で付けた後の読み込みを捨てない |
| 2 | Minor-2: ドラッグの途中で Workbench が替わると、ページへのドロップを受け直してドラッグの数がなくなり、案内の枠が消えない（前からある。今のアプリは Workbench を替えない） | ページで受け始めるのは 1 回だけにし、落とされたファイルは、いつも今の `load` に渡す（`useEffectEvent`。S2c1-5 (b)） | `App` の Workbench を替えた後の `dragleave`・`drop` で枠が消え、落としたものは新しい Workbench に載る |
| 2 | Minor-3: 運んでいるものに `types` が無い合成の出来事で、`dragleave` が例外になる（前回の直しで入った。実のブラウザでは起きない） | `types` が無い・`null` なら、種類の読めないものとする（今までどおり数える。S2c1-5 (b)） | `types` の無いもの・`null` のもの（4 つの出来事） |
| 3 | M-1: `check:dist` のバイト列の目印が、サンプルの `.ihx` だけ。C・ヘッダを Base64 で入れると通り、`Makefile`・`check-rom.awk` は、そのままの文字でも通る（語の目印に当たらない） | 目印を、git が持つ BSP のファイルすべて（13 個）から取る。窓は、JavaScript の文字列にしても変わらない文字が続くところの、違う文字が 12 種類以上ある最初のところ（無ければ 2 行目の頭から。S2c1-6） | git が持つ BSP のファイルのそれぞれを、文字（`?raw`）・別のファイル・`data:` URL（3 通りのずれ）で 1 つの偽の dist に入れ、すべて見つける |
| 3 | Minor-1: `make clean` の `; true` が、`rm` の失敗も隠す（`.asm` の名前のフォルダーがあっても、成功で終わる）。`.noi` のループも、途中の失敗を後の成功で隠す | 消せなければ、そこで止まる（`\|\| exit 1`。当たらない glob は飛ばす。S2c1-6） | `.asm`・`.noi` の名前のフォルダーで失敗で終わる。消すものが無くても成功で終わる。名前の中の glob の文字・引用符・改行も、名前の一部として扱う（Codex のテストから） |
| 3 | Minor-2: `src/` の検査（`BSP_PATH`）が、`https://example.com/bsp-docs`・`../bsp-utils/`・`../my-bsp/` にも当たる | `bsp` を道筋の 1 区切りとして読む（前が区切りの `bsp/`、後ろが区切りの `/bsp`） | 当たる形 9 通り、当たらない形 7 通り |
| 3 | Minor-3: このフォルダーの `-` で始まる名前（`-broken.rel`）を `rm` がオプションとして読み、`make clean` が失敗する（前からある） | このフォルダーの glob に `./` を付ける（S2c1-6） | `-` で始まる名前を消し、`-hand.s`・`examples/-mine.c` は残す |
| 3 | Minor-4: 直接呼ぶテストが、決まった戻り先へ跳ぶ変更（`JP 0x8000`）と、IX の上位バイトを 0 として使う変更（`LD D,IXH`）を見逃す | 戻り先とスタックを 2 組（`0x8123`・`0x9FFE` と、`0xA57B`・`0xBFFE`）にし、どの関数も両方で呼ぶ。IX・IY も、決めたでたらめな値で埋める | 同じ（すべての直接呼ぶテスト） |

* 決めたこと:
  * import の走査は、引き続き正規表現のまま。コメントの中に語が何千も並ぶ形の 2 乗の手間（単位 1 の Minor-02）は、前からあるもので、読むのはこのリポジトリのソースだけなので許容し、限界として書いた。
  * 型だけの文は、決まった形だけで見分ける（Codex の案）。`import type from './x'` が当たらないのは、名前の後ろに `from` が要るため（`from` を名前から除く先読みは要らない）。
  * 寿命の印は `useMemo`（Workbench ごと）で作る。React が覚えた値を捨てて作り直すことがあっても、印と `load` が一緒に替わるので、読み途中のものを捨てるだけで、別の Workbench には載せない。StrictMode の付け外しでは、同じ印を付け直す。
  * ページへのドロップ: `useEffectEvent`（React 19.2 から）で、受け始めは 1 回だけにした（Codex の案の後のほう）。lint（`react-hooks/exhaustive-deps`）も通る。
  * `check:dist` の BSP の目印: ファイルの一覧は手で書く（ビルドの途中のファイルを入れないため）。git が持つものと食い違えば、テストが落ちる。窓の決まり（違う文字 12 種類以上）は、どこにでもある並び（`-----` など）で誤検知しないためで、今のビルドで `check:dist` が通ることで確かめる（テストは無い）。
  * `BSP_PATH`: Codex の案（前後が空白でも当たる）は、` bsp ` の文にも当たり、前回の誤検知が戻るので使わず、`/` の付く側だけにした。
* 確かめ: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 182 ファイル、7,436 件が通る（ほかに 1 件を飛ばす。前の 7,370 件に 66 件を足した）。ビルドの CSS は変わらない（`index-rqMcn_Tp.css`）。
* 変異チェック: わざと壊した 18 通りを、すべて検出した（import の走査: CRLF を 2 通りに読む形に戻す・動的 import を前の形に戻す・型だけの文を前の形に戻す・`* as X` を認めない。画面: 入口で Workbench だけを比べる・寿命の印を作り直さない・読めたときに寿命を見ない・外したときに寿命を消さない・ページへのドロップを受け直す・`types` の無いものを確かめずに読む。BSP: `.asm` のループの失敗を `true` で隠す・`.noi` のループで止めない・`./` を付けない・`src/` の検査を前の形に戻す・`seg_write` で 1 つ目の組の戻り先へ決め打ちで跳ぶ・`getchar` の上位バイトに IX の上位バイトを入れる。`check:dist`: 目印を `.ihx` だけから取る・そのままの文字が続くところを探さない）。C を壊したものは、インラインのアセンブリで作り、`make` で作り直して確かめた。終わりに `.ihx`・`.noi` と直したファイルが、元と同じバイトであることを確かめた。CRLF の変異は、初めは境界のテストが 2 か所に CRLF の行を挟んでいて、300 秒で終わらなかった。前の作りに戻ったときに失敗せずに止まらないよう、行の数を減らした（前の作りでは 2 秒ほどで失敗する。上限の 500 ms の 3 倍ほど）。
* ブラウザ（Chrome。ビルドしたものを `vite preview` で）: 合成のドラッグで、ファイルを運び込むと案内の枠が出て、文字だけの `dragleave` では残り、`types` の無い `dragleave` では例外にならずに消え、落とすと HEX が載る（逆アセンブルに `LD A,0x41`・`OUT`・`HALT`）。コンソールに誤りは無い。

**3 回目の再レビュー**（2026-12-17。コミット `2d050a2` を、同じ 3 つの単位で）: 前の 12 件は、Codex が前に示した再現の形では、12 件とも直っている。新しい指摘は Critical 0 件、Major 2 件、Minor 9 件（単位 1: Major 1・Minor 2、単位 2: Minor 3、単位 3: Major 1・Minor 4）。11 件すべてを直した（利用者が「Go」と答えた）。手元では、単位 2 の 3 件はコードを読んで、ほかは動かして確かめた。単位 3 の Minor-4 は、`seg_write` を直接呼ぶテストでは通り、`seg_hex16` と counter のテストで落ちた（ほかの関数から呼ばれない関数では、同じずれを見逃す）。

| 単位 | 指摘 | 直し | 足したテスト |
| :--- | :--- | :--- | :--- |
| 1 | Major-01: 型だけの文の `{ … }` が、コメントの中の `import type {` から、後ろの文の `}` まで伸びる。`export { Board } from '../core'` を型だけと数え、値の参照を見逃す（前からある） | `{ … }` の中は `{` を含まない | コメントの中の `import type {`・`export type {` の後ろの値の文（3 通り）。core の値の参照の数を、取り出しから数えるまで通して確かめる（9 通り） |
| 1 | Minor-01: 値の文の受け皿（`[^'";]*?`）が、`export type T = number` と次の行の `export type { … } from '../core'` を 1 つの文につなぎ、型だけの文を値の違反に数える（2 回目の直しで入った） | 型だけの文だけを拾う形にし、値の文の受け皿を外す（`listTypeOnlyStatements`）。core への参照の全体（`extractModuleSpecifiers`）から、型だけの文の数を引く（`valueReferencesToCore`。ソースの文字列から数える） | 型の別名の後ろの型だけの文（3 通り）。上の数の確かめ |
| 1 | Minor-02: `import('../loader',)` の最後の `,` で、`'../loader',` を式として取り、逆向きの検査が loader を見逃す（前からある） | 文字列の後ろに、`,` 1 つ（とその後ろの空白・コメント）を許す。2 つ目の引数（`{ with: … }`）があるものは、今までどおり式として取る（違反の側） | `,` のある 5 通りと、続く import。2 つ目の引数のある 3 通りが、中の相対パスとして通らない |
| 2 | Minor-1: ファイルを運ぶ印（`types` に `Files`）があって、`files` が無い・`null` の合成の `drop` で、例外になる（前からある。実のブラウザでは起きない） | 並びでなければ、0 個のファイルとして渡す（S2c1-5 (b)） | `files` が無い・`null`・文字列の `drop` |
| 2 | Minor-2: `types` が文字列（`'Files'`）だと、1 文字ずつに分けて文字だけを運ぶものと見て、案内の枠が消えない（前からある） | 並び（オブジェクト）でなければ、種類の読めないものとする（S2c1-5 (b)） | `types` が文字列の `Files`・`text/plain` のもの（4 つの出来事） |
| 2 | Minor-3: テストの補強（StrictMode の `App` で、ページへのドロップを 1 つだけ受けること。外した後と付け直した後。同じ Workbench で載っているものが替わっても、読み途中のものを捨てないこと） | コードは変えない | StrictMode の `App` で、ファイルを 1 回だけ読み、外すと受けず（既定の動きを止めない）、付け直すとまた受ける。読み途中に `loadSource` で載っているものが替わっても、読めた HEX が載る |
| 3 | Major-1: `hello.noi` と `counter.noi` の目印の窓が同じ並びなので、目印の一覧から `counter.noi` を外しても、一括のテストが通る（git が持つものとの食い違いが分からない） | テストで、別のファイルと Base64 の偽のファイルのそれぞれが、そのファイル自身の目印で見つかることを確かめる。git が失敗したら、その誤りの文を添える | 同じテスト（見つけた目印の名前を見る） |
| 3 | Minor-1: `.noi` には、そのままの文字が続くところが無く、窓が 2 行目の頭（`DEF l__BSEG 0x0` など、どの SDCC のプログラムにもある行）になる。BSP と関係のない記号の一覧にも当たる | 窓の受け皿を、ファイルの終わり（大域変数と `LOAD examples/hello.ihx` の行。ファイルごとに違う）にする（S2c1-6） | どのプログラムにもある行だけのファイル（そのまま・Base64・16 進の文字）は通る。`hello.noi` と `counter.noi` を取り違えない |
| 3 | Minor-2: `src/` の import の検査に `specifier.includes('bsp/')` が残っていて、`../my-bsp/example` に当たる | 行の検査と import の検査を、1 つの見分け方（`mentionsBsp`）にする | import の取り出しから判定までを通す（名前の一部の `bsp` と外の URL は許し、相対パス・`bsp/` で始まるもの・`\` の区切りのものは見つける） |
| 3 | Minor-3: `https://example.com/bsp?x` に当たり、`\` の区切り（ソースの文字列では `..\\bsp\\`）を見逃す | http(s) の URL を除き、`\` を `/` にしてから見る（1 行に URL と道筋の両方があっても、URL だけを除く） | 当たる形 4 通り、当たらない形 5 通りを足した |
| 3 | Minor-4: 戻り先より手前へ戻っても、RAM の空き（`NOP`）を進んで戻り先の `HALT` に着き、直接呼ぶテストが通る | 戻り先の 1 バイト前にも `HALT` を置く | 同じ（すべての直接呼ぶテスト） |

* 決めたこと:
  * 型だけの文: 値の文は拾わず、型だけの文だけを拾って、参照の全体から引く。受け皿を持たないので、前の文が後ろの文を飲み込む形が無くなる（Codex の最小の案（`{` を含まない）に加えた）。
  * 動的 import の 2 つ目の引数は読まず、違反の側に倒す（今のソースには無い）。
  * `check:dist` の目印の一覧: Codex の案（一覧を副作用の無いモジュールに分け、git と完全に一致するかを見る）は取らず、それぞれのファイルが自身の目印で見つかることを、テストで見る。一覧の漏れも、同じ中身のファイルの追加も、目印で見つけられないことも、同じテストで落ちる。git の無いところ（ソースの tar など）では、このテストは通らない（今の要件に無いので、誤りの文を添えるだけにした）。
  * 窓の受け皿（ファイルの終わり）を使うのは、今は 5 個（`crt0.s`・サンプルの C 2 個・`.noi` 2 個。ほかの 8 個は、そのままの文字が続くところから取る）。（ここは初め「`.noi` の 2 つだけ」と書いていた。4 回目の再レビューで正した）
  * 見送り: IX を保存するかの確かめ（Codex も件数に入れなかった。SDCC の決まりを確かめていない）。ROM から RAM へ移った最初の `PC` を見る案（1 バイト前の `HALT` で足りる）。
* 確かめ: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 182 ファイル、7,472 件が通る（ほかに 1 件を飛ばす。前の 7,436 件に 36 件を足した）。ビルドの CSS は変わらない（`index-rqMcn_Tp.css`）。
* 変異チェック: わざと壊した 13 通りを、すべて検出した（import の走査: `{ … }` に `{` を許す・値の文の受け皿を戻す・`,` を認めない。画面: `files` を確かめずに読む・文字列を 1 文字ずつの並びとして読む・ページへのドロップの後始末を返さない・寿命の印を `program` ごとに作り直す。BSP: 目印の一覧から `counter.noi` を外す・窓の受け皿を 2 行目の頭に戻す・import の検査を `bsp/` を含むかに戻す・URL を除かない・`\` を `/` にしない・`seg_write` で戻り先の 1 バイト前へ跳ぶ（`seg_write` を直接呼ぶテストだけで））。直す前のテストでは、目印の一覧から `counter.noi` を外す変更が通り（189 件すべて成功）、`seg_write` で 1 バイト前へ跳ぶ変更は、直接呼ぶテストが通った（どちらも、直した後は落ちる）。C を壊したものは、インラインのアセンブリで作り、`make` で作り直して確かめた。終わりに `.ihx`・`.noi` が元と同じバイトであることを確かめた。
* ブラウザ（Chrome。ビルドしたものを `vite preview` で）: 合成のドラッグで、ファイルを運び込むと案内の枠が出て、`types` が文字列の `Files` の `dragleave` で消える。`files` の無い・`null` の `drop` は、既定の動きを止め、例外にならずに枠を消す（0 個なので何も読まない）。ファイルを落とすと HEX が載る（逆アセンブルに `LD A,0x41`）。コンソールに誤りは無い。

**4 回目の再レビュー**（2026-12-17。コミット `90476ef` を、同じ 3 つの単位で）: 前の 11 件は、Codex が前に示した再現の形では、11 件とも直っている。新しい指摘は Critical 0 件、Major 2 件、Minor 6 件（単位 1: Major 2・Minor 1、単位 2: Minor 2、単位 3: Minor 3）。8 件すべてを直した（利用者が「Go」と答えた。単位 1 は、正規表現をやめて構文木で数える案を選んだ）。手元では、単位 1 の Major 2 件と単位 3 の 3 件は動かして、単位 1 の Minor-01 と単位 2 の 2 件はコードを読んで確かめた。

| 単位 | 指摘 | 直し | 足したテスト |
| :--- | :--- | :--- | :--- |
| 1 | Major-01: 型だけの文の正規表現の `from` の前に語の切れ目が無く、`// import type Xfrom '../core'` のような、どこにも無い型だけの参照を数え、本物の値の参照を打ち消す（値の参照が -1・0 になる。前回の直しで入った）。前からある形: `from /* import type { … } from '../core' */ './types'` | loader から core への値の参照を、構文木で数える（Vite の `parseSync`。oxc）。型だけは `import type`・`export type`・`import type X = require`。コメントと文字列の中は参照でない。2 つの正規表現の数の引き算をやめた（S2c1-8） | コメント・文字列の中の型だけの文と、本物の値の参照（7 通り）。`require`・テンプレート文字列の動的 import・型の中の `import('…')`。読めないソースは例外 |
| 1 | Major-02: 値の文の `{` の内側のコメント（`export { /* import type { */ Board } from '../core'`）から、型だけの文が組み立てられ、値の参照が 0 になる（前回、受け皿を外して入った） | 同じ（構文木では、コメントは文の一部にならない） | 値の文の中の、ブロック・行・CRLF のコメント（3 通り） |
| 1 | Minor-01: 2 つ目の引数のある動的 import のテストが、何かが返ることだけを見ていて、式を空にする壊し方でも通る | コードは変えない | 閉じ括弧までの式をそのまま返す（3 通り） |
| 2 | Minor-1: `length` の読み取り・反復子が例外を投げる並びや、`length` が 2^32 の並びで、`Array.from` が例外になり、案内の枠が残る（前からある。合成の出来事だけ） | `length` が 0 から 65,536 までの整数のときだけ、添え字で読む。読む途中の例外は空とする（S2c1-5 (b)） | 読めない並び 7 通り（`types` と `files` の両方で）、上限を 1 つ越える並び。上限ちょうどは読む |
| 2 | Minor-2: `{ length: 1 }` を `[undefined]` にして、文字だけを運ぶものと見て枠が残る。`files: [null]` も通す（前からある） | 要素も確かめる（`types` は文字、`files` は名前・大きさ・`text` を持つもの）。1 つでも合わなければ全体を空にする（S2c1-5 (b)） | 要素が文字でない・`null`・一部が形の合わないもの・`text` の無いもの。`length` と添え字の並び（`FileList`・`DOMStringList` の形）は読む |
| 3 | Minor-1: 末尾の窓を使うのは、設計書の記録（`.noi` の 2 個）と違い、5 個（`crt0.s`・サンプルの C 2 個・`.noi` 2 個） | 記録とコメントを正した。5 個の窓は、どれも BSP に固有の行（日本語のコメント、`uart_print(…)` の行、大域変数と `LOAD` の行）。「git の持つものと食い違えば落ちる」は「git が持つファイルの登録が漏れていれば落ちる」と言い直した（S2c1-6） | — |
| 3 | Minor-2: 語の目印 `s__initializer` が、SDCC が作るどの `.noi` にもある記号（`DEF s__INITIALIZER`）に当たる | 起動コードの目印を、`crt0.s` だけにあるラベル `gsinit_compiler` にした。同じ種類のもの（SDCC の書き方 `__sfr __at` だけ）も、このボードの UART のポートの定め（`__sfr __at 0x00 uart_data`）に狭めた（指摘に無いもの。S2c1-6） | どの SDCC のプログラムにもある書き方と記号だけ（ほかのポートの `__sfr __at`、`s__INITIALIZER` の `.globl`・`ld`・`DEF` など）なら通る（そのまま・`?raw`・CRLF） |
| 3 | Minor-3: 外の URL の除き方が `)` で止まり、`'https://example.com/a(b)/bsp/x'` と `` `https://${host()}/bsp/x` `` に当たる | 引用符で囲んだ http(s) の URL は、閉じる引用符まで丸ごと除く。引用符の無いもの（CSS の `url(…)`・コメント）は、今までどおり空白・引用符・`)` まで | 括弧・`${…}`・大文字の URL、コメントの中の URL は当たらない。URL とつないだ道筋、`url(…)` の URL の後ろの道筋は当たる |

* 決めたこと:
  * loader から core への値の参照は、構文木で数える（利用者が選んだ。前回までの「import の走査は正規表現のまま」を、この 1 か所だけ変えた）。正規表現の引き算では、コメント・文字列の扱いが 2 つの式で食い違うたびに、値の参照を見逃す形が出ていた。Vite 8 が公開している `parseSync`（`parseAst` の後を継ぐもの）を使い、パッケージは足さない。行き先の規則の検査と、ほかの層の境界の検査（`extractModuleSpecifiers`）は、今までどおり正規表現で、コメントの中も多めに拾う。
  * 型だけの参照は、文の全体が型だけのものだけ（`import type`・`export type`・`import type X = require`）。`import { type A }`・`export { type A } from` は、値の参照とする（今までと同じ）。理由に書いた「verbatimModuleSyntax では `import {} from` の形で残る」は、`export { type A } from` については誤り（Vite 8 の oxc では消える）で、5 回目の再レビューで「変換によって残るものも消えるものもあるので、厳しい側に倒す」と正した。
  * 並びの読み方: 実のブラウザの `types`（配列。古いものは `DOMStringList`）と `files`（`FileList`）は、どれも `length` と添え字で読める。反復子だけのもの（`Set` など）は、合成の出来事だけなので読まない。要素の一部だけを除かず、全体を空にする（複数のファイルを 1 つとして読まないように）。
  * 見送り: 引用符の無い URL の中の `(`・`)`（CSS の `url(https://…(…)…)`・コメント）と、`//` で始まる URL（`//cdn…`）。今の `src/` には無く、多めに当たる側。
* 確かめ: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 182 ファイル、7,519 件が通る（ほかに 1 件を飛ばす。前の 7,472 件から差し引き 47 件増えた。境界の CRLF の時間のテストは、正規表現の型だけの文をやめたので外した）。ビルドの CSS は変わらない（`index-rqMcn_Tp.css`）。
* 変異チェック: わざと壊した 14 通りを、すべて検出した（構文木: `import type`・`export type *`・`import type X = require` を値と数える・`require` を数えない・テンプレート文字列の行き先を読まない・読めないソースを例外にしない。動的 import: 2 つ目の引数のある式を空にする。画面: 読むときの例外を投げ直す・`types` の要素を確かめない・長さの上限を外す・`files` の要素の形を確かめない。BSP: 語の目印を `s__initializer`・`__sfr __at` に戻す（どの SDCC にもある行のテストで落ちる）・引用符で囲んだ URL を丸ごと除かない）。`import type` を値と数える変異では、`src/loader/` の実際のファイルの境界のテストも落ちる。終わりに `.ihx`・`.noi` が元と同じバイトであることを確かめた。
* ブラウザ（Chrome。ビルドしたものを `vite preview` で）: 合成のドラッグで、`types` が `{ length: 1 }` のものと `length` の読み取りが例外を投げるものの `dragleave` で案内の枠が消え、`files` が `[null]` の `drop` は、既定の動きを止め、例外にならずに枠を消す。ファイルを落とすと HEX が載る（逆アセンブルに `LD A,0x41`）。コンソールに誤りは無い。

**5 回目の再レビュー**（2026-12-17。コミット `c9de23b` を、同じ 3 つの単位で）: 前の 8 件は、Codex が前に示した再現の形では、8 件とも直っている。新しい指摘は Critical 0 件、Major 2 件、Minor 10 件（単位 1: Major 1・Minor 3、単位 2: Minor 4、単位 3: Major 1・Minor 3）。12 件すべてを直した（利用者が「Go」と答えた）。手元では、単位 1 の Major-01・Minor-01 と、単位 3 の Major-1・Minor-1・Minor-2 は動かして、ほかはコードを読んで確かめた（単位 2 の Minor-4 は、Codex の変異の結果による）。

| 単位 | 指摘 | 直し | 足したテスト |
| :--- | :--- | :--- | :--- |
| 1 | Major-01: `(require)('../core')`・`require!('../core')` を、構文木の数え方も正規表現の走査も見逃す（呼び出し先が括弧・`!` の節。Vite の変換の後は `require("../core")` が残る。前からある） | 構文木: 呼び出し先を包む節（括弧・`!`・`as`・`satisfies`・`<T>` の型の注釈・型の引数）を外し、`,` の並び（`(0, require)`）は最後の式を見る。正規表現: `require` と `(` の間の `)`・`!`・`?.` も拾う（S2c1-8） | 構文木: 包んだ `require` の 9 通りは数え、`require` でない呼び出しの 3 通りは数えない。正規表現: 包んだ `require` の 7 通りは拾い、呼び出しでない 5 通りは拾わない。`)` が 20,000 並ぶ行も、長さに比例する手間で終わる |
| 1 | Minor-01: 「`export { type A } from` は verbatimModuleSyntax で行き先の import が残る」は誤り（Vite 8 の oxc では `export {}` になって消える。`import { type A }` は `import '../core'` が残る） | 型だけは、文の全体が型だけのもの。名前ごとの `type` は、変換によって残るものも消えるものもあるので、厳しい側に倒して値の参照とする、と理由を言い直した（判断は同じ。コメントと、4 回目の再レビューの「決めたこと」も正した） | — |
| 1 | Minor-02: 2 つ目の引数のある動的 import のテストが正規表現の側だけで、構文木の側で `options` のあるものを数えない壊し方では落ちない | コードは変えない | 構文木の数え方の表に 3 通り（`{ with: … }`・変数は数え、`options` の中の `'../core'` は数えない） |
| 1 | Minor-03: 「core の型を実際に import している」の確かめが正規表現で、コメントに残った import の文でも通る | 構文木で、型だけの参照で、行き先が core の公開 API のものがあることを見る | （その確かめ自身） |
| 2 | Minor-1: 運んでいるもの（`dataTransfer`）・並びそのもの（`types`・`files`）を読むと例外になる合成の出来事で、`try` の外で例外になり、案内の枠が残る（前からある） | 並びを読む関数が読み方（関数）を受け、並びを読むところも `try` の中にする。`dataTransfer` が読めなければ、運んでいるものの無い出来事とする。`dropEffect` に書けない（凍結した）合成の出来事も、例外にしない（指摘に無い、同じ種類のもの。S2c1-5 (b)） | `types`・`files`・`dataTransfer` の読み取りが例外を投げるもの、`dropEffect` に書けないもの |
| 2 | Minor-2: 大きさが `NaN`・負・小数でも、読む前の確かめを通る（前からある。合成のファイルだけ） | ファイルの形の大きさを、0 以上の安全な整数に限る（合わなければ、ほかの形の合わないものと同じに、0 個のファイルとして渡す。S2c1-5 (b)） | `NaN`・負・小数・無限・安全な整数を越えるもの。0 と安全な整数の最大は受ける |
| 2 | Minor-3: `text()` がその場で例外を投げる・Promise でないものを返すと、「読めない」の帯が出ずに例外になる（前からある。合成のファイルだけ） | `text()` を `async` の関数で読み、文字でなければ拒否する（「読めない」の帯を出す。S2c1-5 (c)） | その場で例外・Promise でないもの・文字でないものに解決するもの（帯が出て、ボードはそのまま） |
| 2 | Minor-4: 足したテストで、`name`・`size` の型の確かめや `length` の整数の確かめを外しても落ちない。`['Files', 1]` は、要素を確かめなくても枠が消える。`filled` が `Symbol.iterator` にも値を返す | テストだけ | 種類の要素は `text/plain`、ファイルの要素は形の合うもの（読めてしまったら結果が変わる）。`name`・`size`・`text` をそれぞれ壊したもの。`length` が整数でない・数の文字・上限を越えるときは、要素を 1 つも読まない。`filled` は数の添え字だけに値を返す |
| 3 | Major-1: URL のテンプレート文字列を丸ごと除くので、`${…}` の式の中の道筋（`` `https://x/${new URL('../../bsp/x', …)}` ``）も消える（前回の直しで入った） | 引用符の文字列を、エスケープとテンプレート文字列の `${…}`（入れ子も）を読んで、1 行の中で順に読む。頭が http(s):// の文字列は、文字の部分だけを空白にし、`${…}` の式はコードとして残す（S2c1-8） | 式の中の `new URL`・`import.meta.glob`・条件・`\` の区切り・URL の後ろの道筋、URL と並ぶ道筋、コメントの `'` の後ろの道筋の 10 通りは当たる |
| 3 | Minor-1: エスケープした引用符（`'https://…/a\'/bsp/x'`）と、入れ子のテンプレート文字列（`` `https://${`example.com`}/bsp/x` ``）の URL に当たる | 同じ | エスケープした `'`・`"`、入れ子のテンプレート文字列 2 通り、添え字、ほかの引用符、コメントの `'` の後ろの URL の 7 通りは当たらない |
| 3 | Minor-2: 語の目印が名前の一部に当たる（`UART_DATA_READY`・`gsinit_compiler2`。後者は前回の直しで入った） | `__sfr __at 0x00 uart_data` と `gsinit_compiler` は、識別子の語としてだけ当てる（前後が英数字と `_` でない。`?raw` の JSON の文字列の `\n`・`\r`・`\t` の後ろも語の始まり）。`uart_print` は、`.noi` の `_uart_print` を拾うので今までどおり（S2c1-6） | 名前の一部だけが同じ 5 通りは通る（そのまま・`?raw`・CRLF の `?raw`）。`\n`・`\t`・`\r\n` の後ろ、大文字、ファイルの終わりでは見つける |
| 3 | Minor-3: `check-dist.mjs` の頭のコメントが「C・アセンブリ・README にだけある語」のまま（`.noi` も `uart_print` で見つける） | 「ヘッダ・C・起動コード・README・`.noi` にだけある語」と直した | — |

* 決めたこと:
  * 包んだ `require` は、構文木では包む節を外して数え、正規表現では `)`・`!`・`?.` だけを追う（括弧の中の `as`・`satisfies`・`<T>` は追わない。`src/` には `require` の型が無いので、そう書いたものは型の検査が通さない）。`obj.require(…)` は数えない（今までと同じ）。
  * 合成のファイルと出来事への備えは、例外を外へ出さず、読めないもの・形の合わないものとして扱うところまで（`text()` の中身と大きさが食い違うことまでは見ない。大きさの上限は、正しい `File` のためのもの）。
  * URL を除くのは、ソースの 1 行の文字列を順に読む、小さな読み手にした（構文木にしないのは、CSS など TypeScript でないファイルも同じに見るため）。閉じない文字列はそのまま残す（多めに当たる側）。6 回目の再レビューで、TypeScript・TSX は構文木に変えた（正規表現・コメントの中の `}`・引用符を読み違えたため）。
  * 見送り: 引用符の無い URL の中の `(`・`)` と、`//` で始まる URL（前回と同じ）。行をまたぐテンプレート文字列の URL（行ごとに読むので、閉じない文字列として残し、引用符の無い URL として空白まで除く。6 回目の再レビューで、ファイルごとに読むようにしたので読める）。
* 確かめ: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 182 ファイル、7,578 件が通る（ほかに 1 件を飛ばす。前の 7,519 件から 59 件増えた）。ビルドの CSS は変わらない（`index-rqMcn_Tp.css`）。
* 変異チェック: わざと壊した 26 通りを、すべて検出した（構文木: 呼び出し先の包みを外さない・`,` の並びの最後の式を見ない・`!` の節を外さない・`options` のある動的 import を数えない。正規表現: 包んだ `require` を拾わない・`require?.(` を拾わない。`src/loader/types.ts` の core の型の import をコメントにする（存在の確かめで落ちる）。画面: 並びを読むところを `try` の外に戻す・`dataTransfer` と `dropEffect` の例外を受けない・大きさの安全な整数と 0 以上、負を確かめない・`name` の型を確かめない・`size` を数に直して受ける・`length` の整数を確かめない・数の文字を数に直して受ける・上限ちょうどを読まない・`readText` をやめる・文字でないものを拒否しない。bsp/ の道筋: `${…}` の式も URL として消す・`${…}` を読まない・文字列のエスケープを読まない。語の目印: 語の終わり・語の始まりを見ない、JSON の `\n` などの後ろを語の始まりとしない、`gsinit_compiler` を名前の一部でも当てる）。終わりに `.ihx`・`.noi` が元と同じバイトであることを確かめた。
* ブラウザ（Chrome。ビルドしたものを `vite preview` で）: 合成のドラッグで、`types` と `dataTransfer` の読み取りが例外を投げる `dragleave` で案内の枠が消え、凍結した `dragover` は既定の動きを止める。`files` の読み取りが例外を投げる `drop` は、既定の動きを止め、枠を消し、帯は出ない。大きさが `NaN` のファイルは何もしない。`text()` がその場で例外を投げるファイルは「読めない」の帯を出す。本物の `File` を落とすと HEX が載る（逆アセンブルに `LD A,0x41`）。リスナーの例外とコンソールの誤りは無い。

**6 回目の再レビュー**（2026-12-17。コミット `e889098` を、同じ 3 つの単位で）: 前の 12 件は、Codex が前に示した再現の形では、12 件とも直っている。新しい指摘は Critical 0 件、Major 2 件、Minor 7 件（単位 1: Major 1・Minor 1、単位 2: Minor 2、単位 3: Major 1・Minor 4）。9 件すべてを直した（利用者が「Go」と答えた。単位 3 は、TypeScript・TSX を構文木で読む案を選んだ）。手元では、単位 1 の 2 件と単位 3 の Major-1・Minor-1・Minor-2 は動かして、ほかはコードを読んで確かめた。単位 1 の Major-01 と同じ種類のもの（コメントの中の `import( /*`・`from /*`・`require( /*` から読み始めた一致が、本物の import を飲み込む。前からある）も、`c9de23b` で動かして確かめた。

| 単位 | 指摘 | 直し | 足したテスト |
| :--- | :--- | :--- | :--- |
| 1 | Major-01: 包んだ `require` の形（`require)`）が、コメントの中から読み始めて `/* … */` を飲み込み、後ろの本物の `import('react')`・`(import('../loader'))` を隠す（5 回目の直しで入った。同じ種類の `import(`・`from`・`require(` は前からある） | import の走査で、当たるたびに、当たったところの次の文字から探し直す（重なりも拾う。偽の一致が本物を隠さない。コメントの中の偽の行き先は増えるが、多めに拾う側。S2c1-8） | コメントの中の 8 通りの語の次の行の本物の参照（5 通りの改行で）、括弧で包んだ動的 import を逆向きの検査の形で、前後の参照、同じ参照を 2 回拾わない |
| 1 | Minor-01: `if (obj.require) (run)();` から、無い行き先 `run` を作る | 包んだ `require` の形は、前が `.` のもの（空白を挟んでも）を拾わない。包まない `obj.require(…)` は今までどおり拾う（`module.require(…)` も読み込み）。**7 回目の再レビューで戻した**（前の `.` で外す形が、本物の `require!(…)` を見逃したため。既知の限界にした） | 前が `.` の 6 通りは拾わない。`module.require(…)` は拾う（7 回目で、前者は既知の限界のテストに替えた） |
| 2 | Minor-1: 確かめたファイルのオブジェクトをそのまま渡すので、読み込みの側が `name`・`size` を読み直し、2 回目に例外を投げる合成のファイルで、例外が外へ出る（前からある） | 名前・大きさ・`text` を 1 回ずつ読み、その値を持つ新しいオブジェクトを渡す。`text` は元のファイルを `this` にして呼ぶ（S2c1-5 (b)） | 名前と大きさを 1 回だけ読む。`this` が要る `text`（private のフィールド）と、本物の `File` の名前・大きさ・中身 |
| 2 | Minor-2: 読めない並びの `new Set(['Files'])` は、`Set` を誤って読む壊し方でも結果が同じ | テストだけ | `new Set([element])`（種類は `text/plain`、ファイルは形の合うもの） |
| 3 | Major-1: 1 行の文字を読む関数が、正規表現・コメントの中の `}` を式の終わりと読み、後ろの道筋（`import.meta.glob('../../bsp/*.c')` など）を URL の文字として空白にする（前からある） | TypeScript・TSX は構文木（`parseSync`）で読み、値が http(s):// で始まる文字列と、頭の文字の部分が http(s):// のテンプレート文字列の文字の部分だけを空白にする。CSS・JSON は、`/* … */` のコメントと文字列だけを読む小さな読み手。行でなくファイルごとに読む（S2c1-8） | 正規表現・コメントの中の `}` の後ろの道筋 3 通り、入れ子の URL のテンプレート文字列の式 3 通り、正規表現の後ろの道筋、TSX の属性の式、CSS のコメントの `'` の後ろの道筋 2 通り、行をまたぐテンプレート文字列、読めない TypeScript は例外 |
| 3 | Minor-1: 正規表現・コメントの中の引用符（`/['"]/`・`/* don't */`）を文字列の始まりと読み、外の URL に当たる（5 回目の直しで入った） | 同じ | 正規表現・コメントの中の引用符の後ろの URL 3 通り、入れ子の URL の文字の部分、`String.raw` の URL、TSX の属性の URL、CSS のコメントの `'` の後ろとエスケープした引用符の URL |
| 3 | Minor-2: JSON の文字の `\\n`（文字の `\` と `n`）の後ろを、改行の後ろの語の始まりと読む | `n`・`r`・`t` の前のバックスラッシュが奇数個のときだけ、語の始まりとする（S2c1-6） | 文字の `\` と `n`・`r`・`t`、`\` が 2 つ、ファイルの頭のものは目印にしない。文字の `\` の後ろの本物の改行、ファイルの頭の `\n` の後ろでは見つける |
| 3 | Minor-3: 入れ子のテンプレート文字列の式を読まない壊し方で、どのテストも落ちない | （構文木に変えた） | 入れ子の URL のテンプレート文字列の式の中の道筋（上と同じ） |
| 3 | Minor-4: `\r` だけの後ろを語の始まりとするテストが無い | テストだけ | CR だけの行の頭のラベル |

* 決めたこと:
  * import の走査（正規表現）は、当たるたびに語の次の文字から探し直す（`matchAll` は当たった範囲を探さない）。手間は、語の数だけ探し直す分が増えるが、前からの「語が何千も並ぶと 2 乗」の範囲の中。
  * bsp/ への道筋の見分けは、TypeScript・TSX は構文木で読む（利用者が選んだ。5 回目の「構文木にしない」を変えた）。CSS・JSON（`src/` のほかのファイル）は、コメントと文字列だけを読む。コメントの中の文は読まない（中の引用符は区切りでない。URL は引用符の無いものとして除く）。
  * 落とされたファイルは、確かめた値を持つ新しいオブジェクトにする（`File` そのものは渡さない）。`File` の `text` は `Blob` の上でだけ動くので、元のファイルを `this` にして呼ぶ。
* 確かめ: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 182 ファイル、7,675 件が通る（ほかに 1 件を飛ばす。前の 7,578 件から 97 件増えた。bsp/ の道筋の見分けの行を、1 行ずつのテストにした）。ビルドの CSS は変わらない（`index-rqMcn_Tp.css`）。
* 変異チェック: わざと壊した 15 通りを、すべて検出した（import の走査: 重なりを探し直さない・包んだ `require` の前の `.` を見ない・包まない `obj.require` を拾わない。画面: 確かめた値でなく元のファイルを渡す・`text` の `this` を元のファイルにしない・`Set` を読む。bsp/ の道筋: TypeScript も文字の読み手で読む・テンプレート文字列の文字の部分を空白にしない・URL のテンプレート文字列を式ごと空白にする・CSS などのコメントを飛ばさない・文字列のエスケープを読まない・読めない TypeScript を例外にしない。語の目印: 偶数個のバックスラッシュの後ろも語の始まりとする・`\r` の後ろを語の始まりとしない・ファイルの頭の `\n` を語の始まりとしない）。終わりに `.ihx`・`.noi` が元と同じバイトであることを確かめた。
* ブラウザ（Chrome。ビルドしたものを `vite preview` で）: 合成のドラッグで、`types` が `Set` の `dragleave` で案内の枠が消える。2 回目の読み取りで例外を投げる名前のファイルは、名前を 1 回だけ読んで載る。`text()` がその場で例外を投げるファイルは「読めない」の帯を出す。本物の `File` を落とすと HEX が載る（逆アセンブルに `LD A,0x42`。`text` を元のファイルの上で呼ぶ）。リスナーの例外・捕まえられない拒否・コンソールの誤りは無い。

**7 回目の再レビュー**（2026-12-17。コミット `de1a294` を、同じ 3 つの単位で）: 前の 9 件は、Codex が前に示した再現の形では、9 件とも直っている。新しい指摘は Critical 0 件、Major 2 件、Minor 7 件（単位 1: Major 1・Minor 3、単位 2: Minor 1、単位 3: Major 1・Minor 3）。9 件はいずれもテストの側の指摘（import の走査の正規表現、bsp/ の道筋の見分けの読み手、ファイルを落とす処理のテストの不足）で、製品のコード（`src/`）の誤りは無い（8 回目の再レビューの単位 2 の Minor-1 で、この文を正した）。手元では、単位 1 の 4 件と単位 3 の Major-1・Minor-1・Minor-2 を動かして、ほかはコードを読んで確かめた。

直すたびに別の穴が開く繰り返しになっていたので、影響を評価してから扱いを決めた（利用者が「OK」と答えた）。

* 影響の評価:
  * 今の `src/` と `dist/` の判定は正しい（参照の一覧は前と同じ。bsp/ の道筋は `ui/theme.css` の 1 行だけ）。`src/` には `require` が無く、http(s) の URL は 1 か所（`tiny-basic.ts` のコメント）だけ。CSS に `url(` は無い。
  * 見逃す側の 2 件には、ほかの網がある。`require` は、`src/` のどちらの型の設定でも型の検査で落ちる（`require!(…)`・`(require)(…)` で TS2591 を確かめた）。BSP の中身がサイトに入ることは、デプロイの CI の `check:dist` が、BSP のファイルすべてのバイト列と語の目印で止める。
  * ほかは、正しいコードでテストが落ちる側（目に見える）か、テストの不足。

| 単位 | 指摘 | 扱い | 足したテスト |
| :--- | :--- | :--- | :--- |
| 1 | Major-01: 包んだ `require` を前の `.` で外す形（6 回目の直し）が、`// Load.` の後ろ・スプレッド `...`・数の `1.` の後ろの本物の `require!(…)` を見逃す | 前の `.` で外すのをやめ、`e889098` の形に戻した（多めに拾う側） | 文の終わりの `.` のコメント・数の次の行の包んだ `require`（4 通り × 5 通りの改行）、スプレッドの後ろ 3 通り |
| 1 | Minor-01: `.` と `require` の間のコメントで、無い行き先 `run` を作る | 既知の限界（多めに拾う側。上の戻しで、前が `.` の包んだ形はどれも同じ） | 既知の限界として、今の動き（`['run']`）を書いた |
| 1 | Minor-02: コメントの中の語から同じ文字列リテラルに届き、同じ参照を 2 回返す | 既知の限界（多めに拾う側。今の `src/` には無い）。「2 回は拾わない」としていたテストの名前を、確かめている中身（重ならない参照は 1 回ずつ）に合わせた | 既知の限界として、今の動き（2 回）を書いた。別の場所の同じ行き先は、それぞれ拾う |
| 1 | Minor-03: 副作用だけの `import` の走査だけを探し直さない形に戻しても、テストが落ちない | テストだけ | 副作用だけの `import` の偽の一致の後ろの本物（5 通りの改行） |
| 2 | Minor-1: `text` を 1 回だけ読むことのテストが無い（呼ぶときに読み直す形でも通る） | テストだけ（製品のコードは正しい） | `text` の getter を 1 回だけ読み、その関数を元のファイルの上で呼ぶ。落とした後で差し替えても、確かめたときの関数を呼ぶ |
| 3 | Major-1: 引用符の無い URL を除くのが、CSS のコメントの終わり `*/`・JSX の `<` を越えて、後ろの道筋を消す（前からある） | 既知の限界（見逃す側。中身が入ることは `check:dist` が見る） | — |
| 3 | Minor-1: 型の位置のテンプレート文字列（`TSTemplateLiteralType`）の URL に当たる（6 回目の直しで入った） | 既知の限界（多めに当たる側） | — |
| 3 | Minor-2: CSS の引用符の無い `url(https://x/*)` の `/*` をコメントの始まりと読み、後ろの文字列を読まない（6 回目の直しで入った） | 既知の限界（多めに当たる側） | — |
| 3 | Minor-3: 構文木の位置が UTF-16 の位置であることと、区切りを含む範囲であることのテストが無い | テストだけ | 前に日本語・絵文字のあるソースで、文字列と、テンプレート文字列の文字の部分の範囲を、そのままの文字で確かめる |

* 決めたこと:
  * テストの道具の、作為的な入力での誤りは、影響（今の `src/` で起きるか、見逃す側か、ほかの網があるか）を見てから扱いを決める。正規表現と小さな読み手での継ぎ当ては、別の穴を開けやすいので、新しい仕組みを足さない（6 回目の単位 1 の Minor-01 の直しは、多めに拾う誤りを消そうとして、見逃しを作った）。
  * この先のレビューで取り込むのは、製品のコードの誤りと、今の `src/` で起きる見逃し。テストの道具の、作為的な入力での誤りは、既知の限界として記録する。
  * 道具を文法で読む形（TypeScript・TSX は構文木、JSON は `JSON.parse`、CSS は構文解析器）に作り直すのは、v1.3.0 には要らないので、やるなら別の作業にする。
* 確かめ: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 182 ファイル、7,682 件が通る（ほかに 1 件を飛ばす。前の 7,675 件から 7 件増えた）。ビルドの CSS は変わらない（`index-rqMcn_Tp.css`）。製品のコードは変えていないので、ブラウザでは見ていない。
* 変異チェック: わざと壊した 7 通りを、すべて検出した（import の走査: 包んだ `require` を前の `.` で外す 6 回目の形・副作用だけの `import` だけ探し直さない・すべて探し直さない。画面: `text` を呼ぶときに読み直す・`text` の `this` を元のファイルにしない。bsp/ の道筋: 構文木の位置を UTF-8 のバイトの位置として読む・TypeScript も文字の読み手で読む）。終わりに `.ihx`・`.noi` が元と同じバイトであることを確かめた。

**8 回目の再レビュー**（2026-12-17。コミット `4dc7c03` を、同じ 3 つの単位で。7 回目の「決めたこと」の基準を伝えて頼んだ）: 3 つの単位とも通過（Critical 0 件、Major 0 件、Minor 2 件。どちらも文。ほかに参考 1 件）。7 回目の扱いは、記録どおりにコードとテストに入っていて、影響の評価も正しいと確かめられた。

* Codex が確かめたこと:
  * import の走査を戻した形は、今の `src/` の 149 ファイルで、参照 621 件の一覧が `e889098`・`de1a294` と順まで同じ。構文木で照らしても過不足が無い。6 回目の Major-01（偽の一致が本物を隠す）ほか、前に直した指摘を開き直していない。
  * `require!(…)`・`(require)(…)` は、`src/` のどちらの型の設定でも TS2591 になる。
  * 足したテストは、6 回目の形・副作用だけの `import` だけ探し直さない形・`text` を呼ぶときに読み直す形・`this` を元のファイルにしない形・位置を UTF-8 のバイトとして読む形で落ちる（位置のテストは、`bspLines` の結果だけでは検出できず、範囲そのものを比べるので検出する）。
  * `check:dist` の網: BSP の 13 ファイルを、`?raw`・`?url` の import、`new URL`、`import.meta.glob`（`?raw`・eager）、動的 `import()`（`?raw`）で入れた 65 通りのビルドを、すべて見つけた（プロジェクトの設定を読まない、別の Vite のビルドで）。
  * 製品のコード（Intel HEX の各レコードの扱い、画面の読み込みの競合と寿命、帯、BSP の起動コード・ヘッダ・C のサンプル・Makefile・`check-rom.awk`）にも指摘は無い。

| 単位 | 指摘 | 扱い |
| :--- | :--- | :--- |
| 3 | Minor-1: BSP の README（日英）の「HEX のファイルに入るものは `0x0100` から `0x3FFF` に収める」が、`0x0000` の起動コード（`_HEADER`。`hello.ihx` の 1 行目は `0x0000` から 14 バイト）と食い違う。同じ README の番地の表とも合わない（前からある） | 「`0x0000` に置く起動コード（`_HEADER`）を除き」と直した。Codex が案として出した README の文を調べるテストは、言い回しに縛られるので足さない |
| 2 | Minor-1: 7 回目の総括が「9 件はすべて import の走査と bsp/ の読み手の中」としていて、単位 2 の 1 件（ファイルを落とす処理のテストの不足）と合わない | 総括の文を正した |
| 1 | 参考: 行き先の文字列のエスケープ（`'./\x2e./\x6Coader'`）を正規表現が元に戻さないので、core から loader への参照を見逃す。型の検査も `check:dist` も止めない（今の `src/` に無い、作為的な書き方） | 既知の限界（見逃す側）として、S2c1-8 の表の「境界」の行に書いた。文法で読む形に作り直すと解ける |

* 決めたこと: Stage 2c-1 のレビューは、ここで終える（次は v1.3.0 の版）。
* 確かめ: 型の検査・lint・ビルド（`check:dist`）が通る。テストは 182 ファイル、7,682 件が通る（ほかに 1 件を飛ばす。数は変わらない）。ビルドの CSS は変わらない（`index-rqMcn_Tp.css`）。文だけの直しなので、変異チェックとブラウザでの確かめはしていない。

### S2c1-13. v1.3.0

Codex のレビューと 8 回の再レビューへの対応の後、利用者が、Stage 2c-1 までを版として出すことを決めた（2026-12-17。要件の目標版）。

* `package.json`・`package-lock.json` の `version` を `1.3.0` にした（版を確かめるテストも）。機能を足した版なので、2 つ目の数を上げた。
* 注釈付きのタグ `v1.3.0` と、GitHub のリリースを作る。リリースの文は、v1.2.0 と同じく日本語と英語で書き、利用者が読んでから作る。
* **公開**（2026-12-17）: Stage 2c-1 の実装とレビューへの対応は、先に `main` を push した（`e3f1fef..7759aa3`。push で走った `deploy.yml` は通った）。その後、版を上げたコミットを push し（`7759aa3..5340af1`）、`5340af1` に注釈付きのタグ `v1.3.0` を付けて push し、リリース「v1.3.0 — Intel HEX の読み込みと SDCC の最小 BSP」を作った（日本語と英語。利用者が読んでから）。push で走った `deploy.yml`（型検査・lint・テスト・ビルド・`dist` の確かめ）は通り、公開したサイトは応答する。公開したサイトのスクリプトに「Intel HEX を開く…」「Open Intel HEX…」「ソースの編集に戻る」があり、BSP の語（`gsinit_compiler`・`uart_data`）が無いことを確かめた。
* 公開の前に手元で確かめたこと: 型検査・lint・ビルド・`check:dist` は問題なし。テストは 182 ファイルで、7,682 件が通り、1 件を飛ばす（合わせて 7,683 件）。CI（Linux）では 7,678 件が通り、5 件を飛ばす（大文字と小文字を区別しないファイルシステムだけで走るもの。前の版と同じ）。

## Stage 2c-2: ローカル MCP サーバー

**状況: 実装完了（S2c2-10 のステップ 0〜6。Codex の初回レビューと 2 回の再レビューの指摘に対応した（S2c2-12）。版は 1.4.0（S2c2-13））。設計の合意は 2026-12-17（利用者が「Go」と答え、確認事項はすべて勧める案にした）。** 要件は、`requirements.md` の「Stage 2c-2: ローカル MCP サーバー」の節と、引き継ぎ `docs/gemini-handoff-stage2c2.md` への Gemini の答え（2026-12-17）。答えは要件書に「反映した」としているが、届いたファイルには入っていないので、ステップ 0 で答えの文のまま入れる（Stage 2c-1 と同じ）。答えにある Stage 2c-1 の節の 3 か所の直し（「エラー検出」「UI 連携」「構成」）も、ステップ 0 で入れる。S2c2-10 のステップ 0 から実装し、1 ステップを 1 コミットにする。記録は S2c2-12 に書く。Stage の最後に Codex のレビューを受け、版を 1.4.0 にする（要件の目標版）。

### S2c2-1. 範囲

| # | 作るもの | 完了の条件 |
| :--- | :--- | :--- |
| 1 | import の走査を構文木で読む形に替える | `tests/helpers/import-scan.ts` が、Vite の `parseSync`（oxc）で参照を取る。すべての層の境界のテストが、これを使う。今の `src/` の判定は変わらない。S2c1-8 に書いた正規表現の既知の限界の書き方も、正しく読める |
| 2 | 共有の層 `src/share/` | 共有 URL（`#code=`）の符号化と復号を、UI の外の純粋な層に移す。UI の動きは変わらない（今のテストが通る）。`src/share/` は、ほかの層・パッケージ・Node.js の組み込みを import せず、ブラウザだけのもの（`window` など）にも Node.js だけのもの（`process` など）にも触らない |
| 3 | MCP のツール `src/mcp/` | 要件の 10 のツールを、ボード 1 つを持つセッションの上の関数として作る。ツールごとの Vitest の単体テスト |
| 4 | MCP のサーバーと組み立て | 標準入出力（stdio）だけで話すサーバー。Vite で `dist-mcp/` に組み立てる（`npm run build:mcp`）、起動する（`npm run mcp`）。型の検査、`check:dist`（サイトに MCP が入らない）、Tailwind の走査から外す |
| 5 | 標準入出力の結合テスト | 組み立てたサーバーを Node.js で起動し、初期化 → ツールの一覧 → ツールの呼び出しを 1 往復する |
| 6 | 案内 | ルートの README（英・日）に、組み立てと起動、クライアントへの登録の例、MCP の依存のライセンス |

変える場所: `tests/helpers/`（走査）と境界のテスト、`src/share/`（新規）、`src/ui/url-share.ts` とそれを使うところ、`src/mcp/`（新規）、`vite.mcp.config.ts`（新規）、`vite.config.ts`（テストのファイルを入れない守りを、MCP の組み立てでも使えるように出す）、`package.json`・`package-lock.json`（依存・スクリプト）、`.gitignore`、`src/ui/theme.css`（`@source not`）、`scripts/check-dist.mjs`、`tests/tsconfig.json`、README。`src/core/`・`src/assembler/`・`src/explain/`・`src/loader/` は変えない（要件）。

### S2c2-2. 今の作りとのつながり

* `Board.loadProgram(image)` は、メモリを消し、セグメントを置き（ROM にも）、Reset する。DIP スイッチは変えない。`Board.reset()` は、CPU・UART・LED・7 セグ・履歴を初期化し、メモリと DIP スイッチを残す。
* `Board.step()` は、最新の位置では実行して履歴に足し、過去の位置では次の記録を当てる（実行し直さない）。`runBatch` は、上限（命令数・T ステート数）・ブレークポイント・Watchpoint で止まる。過去の位置から始めると記録をなぞり、最新に着いたら同じ呼び出しの中で実行を続ける（P3-8）。止まった理由は `'limit'`・`'breakpoint'`・`'watchpoint'`・`'halted'`・`'waiting'`・`'unimplemented'`。
* 履歴は 10,000 件（`DEFAULT_HISTORY_CAPACITY`）。戻る・進む・位置へ動く・検索（`HistoryQuery`）・位置の結果（`resultAt`）。UART の送信のバッファは履歴に入らず、記録をなぞっても出力は 2 度出ない。
* UART: 受信の FIFO は 4,096 バイト（`UART_DEFAULT_RX_CAPACITY`）。`receive` は受け取った数を返し、あふれた分は捨てて数える。送信のバッファは 65,536 バイト（`UART_DEFAULT_TX_CAPACITY`）で、いっぱいになると古いものから上書きして数える。送信できるかのビットはいつも 1（プログラムは送信で待たない）。
* UI（Workbench）の決まりで、MCP もそろえるもの: 読み込みと Reset は、過去の位置なら最新へ戻してから行う。過去の位置では、DIP スイッチ・文字の入力・Break を受け付けない（P3-8 (a)）。Run は、始めの番地のブレークポイントでは止まらない。Watchpoint は 16 件まで（`MAX_WATCHPOINTS`）。
* UI のターミナルの入力は、0x7F までの文字だけを送り（ほかは読み飛ばす）、改行を設定のバイト列に替える。出力は、表示できる文字だけを出す。MCP には端末の設定が無い（S2c2-5 (e)）。
* アセンブラのアダプタ（`createAsm80Adapter`）の `assemble(source)` は、`segments`・`entry`・`sourceMap`・`symbols` か、誤りの並び（`line`・`message`）を返す。loader の `parseIntelHex(text)` は、`Board.loadProgram` に渡せる形か、`IntelHexError` を返す。`explainStep(step, after)` は、言語によらない構造化データを返す。どれも Node.js で動く（テストで使っている）。
* `src/ui/url-share.ts` は、符号化と復号（ブラウザと Node.js の両方にある標準の API だけを使う）と、起動・`#` の変化・サンプルの照合（UI のモデルを import する）が 1 つのファイルにある。
* import の走査（`tests/helpers/import-scan.ts`）は正規表現で、既知の限界がある（S2c1-8）。loader の境界のテストだけは、値の参照を構文木（`parseSync`）で数えている。
* 型の検査: ルートの `tsconfig.json` は core・assembler・explain・loader・roms と UI のモデル・辞書を、DOM と Node.js の型の無い設定で見る。`src/ui/tsconfig.json` は DOM と `vite/client`、`tests/tsconfig.json` は DOM と Node.js の型。`src/` の import は Vite の書き方（拡張子を付けない、フォルダーの `index.ts`）なので、Node.js は `src/` の TypeScript をそのまま動かせない。
* サイトのライセンスの表（`dist/third-party-licenses.md`）は、Vite の `build.license` が、サイトに入ったものだけから作る。MCP の依存を `package.json` に足しても、サイトに入らなければ表は変わらない。
* Tailwind は、リポジトリの文のファイル（`.gitignore` で外したものと `@source not` のものを除く）から、クラスの名前を探す。

### S2c2-3. import の走査を構文木で読む（ステップ 1）

**(a) 読み方**

```ts
export interface ModuleReference {
  /** 行き先。文字列で書いていなければ、その式のソースの文字そのまま（相対パスの形にならない）。 */
  readonly specifier: string;
  /** 行き先が文字列か（`'…'`・`"…"`・`${…}` の無いテンプレート文字列）。 */
  readonly literal: boolean;
  readonly kind:
    | 'import' | 'export' | 'dynamic-import' | 'require'
    | 'import-equals' | 'import-type' | 'url' | 'glob';
  /** 型だけの参照（`import type`・`export type`・`import type X = require`・型の位置の `import()`）。 */
  readonly typeOnly: boolean;
  /** ソースの中の位置（UTF-16。並べる順に使う）。 */
  readonly start: number;
}
/** `file` の拡張子で言語を決めて読み、書かれた順に返す。読めないソースは例外（ファイルの名前つき）。 */
export function moduleReferences(file: string, source: string): ModuleReference[];
```

* 拾うもの: import 文（副作用だけのもの、名前ごとの `type` を含む）、`export … from`・`export * from`、動的 `import(…)`（文字列か、`${…}` の無いテンプレート文字列なら値。ほかは、式のソースの文字そのままで `literal` を偽にする。S2c2-12 のステップ 1）、`require(…)`（括弧・`!`・`as`・`satisfies`・`,` の並びで包んだ呼び出し先も。loader の境界のテストの `calleeOf` を移す）、`import X = require('…')`、型の位置の `import('…')`、`new URL('…', import.meta.url)`、`import.meta.glob('…')`（文字列と、文字列の並び）。
* 行き先の値は構文木の値（エスケープを戻した文字）。コメントと文字列の中は拾わない。
* `obj.require(…)` は拾わない（ほかのオブジェクトの関数で、モジュールの読み込みではない。今の走査は多めに拾う側で拾っている）。
* 読むファイルの種類は、今と同じ（TypeScript・TSX）。CSS・JSON の中の `bsp/` の見分け（S2c1-8）は、import の走査ではないので変えない（既知の限界も残る）。

**(b) 使うところ**

* `listImports`・`findOutsideImports` などの今の関数は、形を変えずに中を `moduleReferences` に替える（`listImports` の参照は、`ModuleReference` にファイルの道筋を足したもの）。`extractModuleSpecifiers(source, file)` は行き先だけを返す（`file` は言語を決める名前。既定は `module.ts`）。loader の境界のテストの読み手は、ここへまとめた。
* 文字列でない行き先は、式のソースの文字を行き先として返す（`./`・`../` で始まらないので、中だけを読む検査では違反になる）。そのうえで、`src/` のすべての参照の行き先が文字列であることを、1 つのテストで確かめる（式の行き先は、逆向きの検査（その層を import しない）では確かめられないため）。
* 正規表現（`GAP` など）は消す。`import-scan.test.ts` は書き直す。今のテストの書き方（コメント・文字列・テンプレート・包んだ `require`・改行の種類）は同じ意味で残し、S2c1-8 の既知の限界の書き方（`if (obj.require) (run)()`、コメントの中の語から届く同じ参照、エスケープで書いた行き先）は、正しく読めることを確かめるテストに替える。
* ステップ 1 の中で一度だけ、今の `src/` のすべてのファイルで、前の走査と新しい走査の行き先の並びを突き合わせる（違いがあれば、どちらが正しいかを記録する）。

**(c) 境界（ステップ 4 の後）**

| 層 | import してよいもの | 確かめるテスト |
| :--- | :--- | :--- |
| `src/core/`・`src/assembler/`・`src/explain/`・`src/loader/`・`src/roms/` | 今の規則のまま。どれも `src/share/` と `src/mcp/` を import しない | 今のテスト（走査だけ替える） |
| `src/share/`（新規） | 何も import しない | `tests/share/boundaries.test.ts`（新規） |
| `src/mcp/`（新規） | `src/core/index.ts`・`src/assembler/index.ts`・`src/loader/index.ts`・`src/explain/index.ts`・`src/share/index.ts`、MCP の SDK、`zod`、`node:` の付く組み込み（要件） | `tests/mcp/boundaries.test.ts`（新規） |
| `src/ui/` | 今の規則に、`src/share/index.ts` を足す。`src/mcp/` は import しない | `tests/ui/boundaries.test.ts` |

* どの層も、`src/mcp/` を import しない。`src/share/` を import してよいのは、UI と MCP だけ（公開の入口 `index.ts` から）。
* `src/share/` と `src/mcp/` の中身（ブラウザだけのものと Node.js だけのものに触らないこと）は、構文木で、決めた名前への参照が無いことを確かめる（`tests/helpers/name-scan.ts` の `nameReferences`。プロパティの名前・オブジェクトのキーは参照でない。同じ名前の局所の変数も数える厳しい側）。`src/share/` は `window`・`document`・`location`・`navigator`・`localStorage`・`sessionStorage`・`process`・`Buffer`・`require`・`global`・`globalThis`。`src/mcp/` はブラウザだけのもの（`window`・`document`・`location`・`navigator`・`localStorage`・`sessionStorage`）と `require`・`global`・`globalThis`（`process` は `node:process` から、`Buffer` は `node:buffer` から import したものだけを使う。import しないで触れば、参照として数える）。

### S2c2-4. 共有の層 `src/share/`（ステップ 2）

* `src/ui/url-share.ts` から移すもの: `SHARE_CODE_VERSION`・`MAX_SOURCE_BYTES`・`MAX_CODE_LENGTH`・`CODE_PARAM`・`SAMPLE_PARAM`、理由の型（`ShareWarning`・`EncodeResult`・`DecodeResult`）、`encodeSharedSource`・`decodeSharedSource`・`readLimited`・Base64URL の小さな関数、`readShareParams`。
* 足すもの: `DEFAULT_SHARE_BASE`（`https://rex0220.github.io/z80-lens/`。要件）と、`#code=` の URL を作る関数（`buildCodeShareUrl(base, source, encode?)`。結果は `url` か、理由 `codeTooLarge`・`shareFailed`。UI の `buildShareUrl` の `#code=` の側も、これを使う）。
* ファイル: `share-code.ts`（`code` の形・符号化と復号・`readLimited`）、`share-url.ts`（URL の名前・`readShareParams`・`DEFAULT_SHARE_BASE`・`buildCodeShareUrl`）、`index.ts`（公開の入口）。
* UI に残すもの: 起動（`planStartup`・`openStartup`）、`#` の変化（`planHashChange`）、知らせ、`buildShareUrl`（サンプルと同じソースなら `?sample=`）。`src/share/index.ts` から import する。画面のページの場所を基にする今の作りは変えない（`DEFAULT_SHARE_BASE` は MCP の既定）。
* 公開の入口は `src/share/index.ts`。移した関数のテストは `tests/share/` へ移す。
* 型の検査: 符号化は `CompressionStream` などを使う（DOM の型と、Node.js の型（`@types/node` 24 の大域の宣言）の両方にある）。ルートの設定はどちらの型も持たないので、`src/share/` はルートの `include` に入れず、UI の設定（DOM）と MCP の設定（Node.js）の両方で見る（どちらも import する）。両方で通る書き方にする。
* Node.js（`^22.12.0 || >=24.0.0`）の `CompressionStream` は `deflate-raw` を扱える（テストは Node.js で走る）。UI で作った URL と、MCP で作った URL が、同じソースで同じ文字列になることをテストで確かめる。

### S2c2-5. MCP のサーバー（`src/mcp/`。ステップ 3・4）

**(a) ファイル**

| ファイル | 中身 |
| :--- | :--- |
| `main.ts` | 入口。セッションとサーバーを作り、標準入出力につなぐ。標準出力には JSON-RPC の行だけを書く（知らせは標準エラーへ） |
| `server.ts` | SDK のサーバーに、`tools/index.ts` の一覧の 10 のツールを登録する。ツールの関数の結果を、MCP のツールの結果の形に直す。呼び出しを 1 つずつ順に処理する |
| `schemas.ts` | ツールの引数の形（`zod`）。ツールの関数は、ここから引数の型を取る（`z.infer`） |
| `session.ts` | ボード 1 つと、載せたプログラムの情報（形式・開始番地・セグメント・バイト数）。アセンブラのアダプタ |
| `tools/` | ツールごとの関数（セッションと引数を受け、成功か誤りを返す）。SDK に依らない（単体テストは、ここを直接呼ぶ）。`tools/index.ts` は、ツールの一覧（名前・題・説明・引数の形・注記と、関数） |
| `json.ts` | `StepResult`・CPU の状態・デバイス・解説を JSON の値に直す（`undefined` は `null`、バイト列は数の並び。中の作りの名前を、そのまま外に出さない） |
| `errors.ts` | 誤りの種類（(c)） |
| `limits.ts` | ツールの上限（(f)。引数の形・ツールの関数・ボードの仕様が使う） |
| `uart-text.ts` | UART へ送る文字の検査と、出た文字の集め方（(e)） |
| `text-size.ts` | 文字の引数の大きさ（UTF-8 のバイト数）の上限 |
| `spec.ts` | `z80_get_board_spec` の中身（core の定数から作る） |
| `tsconfig.json` | Node.js の型（`types: ["node"]`）。DOM の型は無い |

**(b) 結果の形**

* 成功: ツールの結果の `content` に JSON の文字列 1 つ（`text`）、同じ値を `structuredContent` に。数は整数（番地も値も数。メモリの中身だけは、1 バイト 2 文字の 16 進の文字列）。
* 誤り: `isError: true` で、`content` に `{ "error": { "kind": …, …詳細 } }` の JSON、同じ値を `structuredContent` に（ステップ 4 で決めた。成功と同じ形で読めるように）。日英の文は返さない（UI の辞書に依らない。要件）。アセンブラの誤りの文は、ASM80 の英語の文のまま。
* 引数の形の誤り（型・範囲・必須）は、引数の形（`zod`）で SDK が返す（`isError: true` で、`content` に `Input validation error: …` の英語の文 1 つ。`structuredContent` は無い。ツールの関数は呼ばない）。知らないツールの名前は、JSON-RPC の誤り（SDK）。
* 初期化の答えの `instructions`（英語。`server.ts` の `SERVER_INSTRUCTIONS`）: ボードの要約、初めに `z80_get_board_spec` を呼ぶこと、ツールの使う順、2 つの誤りの形。

**(c) 誤りの種類**

| `kind` | いつ | 詳細 |
| :--- | :--- | :--- |
| `no-program` | プログラムを載せる前に、載せたものが要るツールを呼んだ | — |
| `assemble-failed` | アセンブルの誤り | `errors`（`line`・`message`） |
| `intel-hex-invalid` | HEX の誤り | `error`（loader の `IntelHexError` のまま） |
| `too-large` | ソースか HEX が上限を越えた | `limit`・`actual`（UTF-8 のバイト数） |
| `past-position` | 履歴の過去の位置で、UART の入力・Break・DIP スイッチ | `position`・`length` |
| `uart-input-not-ascii` | 送る文字に、0x7F を越えるものがある | `index`（最初のものの、文字の位置） |
| `uart-input-overflow` | 送る文字が、受信の FIFO の空きより多い | `free`・`requested` |
| `memory-range` | 読むメモリの範囲が `0xFFFF` を越える | `start`・`length` |
| `history-range` | 動く先の位置が、履歴の外 | `position`・`length` |
| `missing-argument` | `z80_history`・`z80_input` で、動作に要る引数が無い | `argument` |
| `share-failed` | 共有の URL を作れなかった | — |

* 誤りを返すときは、ボードを何も変えない（検査をすべて通ってから変える）。

**(d) ボードと履歴**

* 1 プロセスにボード 1 つ（要件）。履歴はいつも記録する（10,000 件。切り替えるツールは無い）。
* 呼び出しは、1 つずつ順に処理する（前の呼び出しが終わってから、次を始める。`z80_run` が区切りで手を離しても、ほかの呼び出しが割り込まない）。順番を待つ間に取り消された呼び出しは、始めない（ボードを変えない。取り消された呼び出しの答えは SDK が送らないので、始めると、クライアントの知らないうちにボードが変わる）。
* 過去の位置: Step・Run は記録をなぞって進み、最新に着いたら同じ呼び出しの中で実行を続ける（UI と同じ。過去から分岐しない）。UART の入力・Break・DIP スイッチは `past-position`。読み込みと Reset は、最新へ戻してから行う（UI と同じ）。
* プログラムを載せる前に使えるのは、`z80_get_board_spec`・`z80_assemble`・`z80_load_program`・`z80_get_state`・`z80_build_share_url`。ほかは `no-program`。
* ファイルの道筋は受け取らず、ファイルを読み書きしない。ネットワークのポートを開かない（要件）。

**(e) UART の文字**

* 送る文字（`z80_input` の `uartText`、`z80_run` の `uartInput`）: 0x00〜0x7F の文字を、そのまま 1 バイトずつ送る（改行も替えない。CR を送るなら `\r` と書く）。0x7F を越える文字があれば `uart-input-not-ascii`、受信の FIFO の空きを越えれば `uart-input-overflow`（UI は読み飛ばす・捨てるが、MCP では、送ったつもりの文字が黙って消えないように誤りにする）。
* 出力（`z80_step`・`z80_run`）: その呼び出しの中で CPU が送ったバイトを、1 バイトを 1 文字（U+0000〜U+00FF）にした文字列 `text` で返す。`byteCount` は出た数の全部、`truncated` は 64 KiB を越えた分を切ったか（初めの 64 KiB を返す。要件）。

**(f) ツール**

| ツール | 引数 | 動き | 返すもの |
| :--- | :--- | :--- | :--- |
| `z80_get_board_spec` | なし | 決まった中身を返す | メモリの地図（`STANDARD_MEMORY_MAP`）、I/O のポート（番号・名前・向き・ビット）、UART（FIFO の容量、ステータスと制御のビット、Break の文字、受信の割り込み）、7 セグ（ポート・桁の数・セグメントのビット）、割り込み（INT は UART の受信だけ、受け付けるときのデータバスの値、NMI の発生元は無い）、履歴の容量、ツールの上限、アセンブラ（名前と、注意点の一覧。README の「アセンブラの注意点」と同じ中身を、規則・書ける例・誤りになる例で）。値は core の定数から作る |
| `z80_assemble` | `source` | アセンブルだけ（ボードは変えない） | `entry`・`segments`（`address`・`length`）・`byteCount`・`symbols`（名前と値）・`lines`（ソースの対応表: `line`・`address`・`length`・`kind`） |
| `z80_load_program` | `format`（`'assembly'`・`'intel-hex'`。要件）・`text` | アセンブルするか HEX を読み、検査に通ったら最新へ戻し、`Board.loadProgram`（メモリを消し、置き、Reset）。検査の誤りのときは、履歴の位置もボードも変えない。DIP スイッチは変えない | `format`・`entry`・`segments`・`byteCount`、アセンブリなら `symbols`、HEX なら `entrySource` |
| `z80_reset` | なし | 最新へ戻し、`Board.reset()`（メモリと DIP スイッチは残り、履歴は消える） | ボードの要約（`PC`・停止・履歴の位置・累計） |
| `z80_step` | `count`（1〜1,000。既定 1） | 1 ステップずつ進める。最新の位置で、HALT で止まっていて受け付けられる割り込みが無ければ、進めずに止める（`runBatch` と同じ判定）。未実装の命令でも止まる | `steps`（ステップごとの `StepResult` と、その後の CPU の状態での `explainStep`）、`stopReason`（`'count'`・`'halted'`・`'waiting'`・`'unimplemented'`）、UART の出力、ボードの要約 |
| `z80_run` | `maxSteps`（必須。1〜10,000,000）・`breakpoints`（番地の並び。256 まで）・`watchpoints`（`WatchTarget` の並び。16 まで）・`uartInput`・`dipSwitch`（0〜255） | DIP スイッチを置き、UART に送ってから、`runBatch` で走らせる。始めの番地のブレークポイントでは止まらない（UI の Run と同じ）。65,536 ステップごとに区切り、区切りごとに UART の出力を引き取り（送信のバッファが上書きされないように）、呼び出しの取り消しを見る（取り消されたら、区切りで止める。始める前に取り消されていたら、ボードを変えずに 0 ステップで返す）。ブレークポイントと Watchpoint は覚えない（要件） | `steps`・`tStates`・`stopReason`（`runBatch` の 6 つ）、`last`（最後のステップの `StepResult`）、`watch`（当たった Watchpoint）、UART の出力、ボードの要約 |
| `z80_get_state` | `memory`（`start`・`length`（1〜4,096）。省いてよい） | 読むだけ | レジスタ（`CpuState` のすべて）、フラグ（S・Z・H・P/V・N・C を真偽で）、停止と割り込みの状態、デバイス（LED・DIP スイッチ・7 セグの 4 桁・UART の状態）、履歴（`position`・`length`・`atLatest`・`capacity`）、累計（命令数・T ステート数）、載せたプログラム（形式・開始番地・セグメント）、メモリ（`start`・`length`・`hex`） |
| `z80_input` | `uartText`・`sendBreak`・`dipSwitch`（1 つ以上） | DIP スイッチ → UART の文字 → Break の順に入れる。最新の位置だけ | 入れたもの、受信の FIFO のバイト数 |
| `z80_history` | `action`（`'back'`・`'forward'`・`'seek'`・`'latest'`・`'find'`・`'explain'`）と、動作ごとに `count`（1〜10,000）・`position`・`query`（`HistoryQuery`）・`direction` | 戻る・進む（記録の中だけ）・位置へ動く・最新へ・検索して動く（当たらなければ動かない）・解説（`position` の位置へ着いたステップの `StepResult` と解説。位置は動かさない: 中で、その位置へ動いて読み、元の位置へ戻る） | 履歴の位置、今の位置へ着いたステップの `StepResult`（履歴の記録から読む。位置 0 は `null`。最新の位置で未実装の命令に出会った後でも、未実装の結果でなく記録のステップ。`find` は `found`、`explain` は解説も） |
| `z80_build_share_url` | `source`（対になっていないサロゲートのあるものは、引数の形の誤り。URL の符号化が置き換え文字にして、別のソースになるため）・`baseUrl`（省くと `DEFAULT_SHARE_BASE`。http・https で `#` を含まないもの） | `src/share/` で `#code=` の URL を作る（サンプルと同じソースでも `?sample=` にしない）。ボードは変えない | `url`・`length` |

* 文字の引数の上限: アセンブリのソースは 256 KiB（`MAX_SOURCE_BYTES`。共有の上限と同じ）、HEX は 1 MiB（UI の読み込みと同じ）。越えれば `too-large`。
* ツールの名前・説明・引数の説明の言語は、S2c2-11 の 3。

### S2c2-6. 組み立てと起動（ステップ 4）

* `vite.mcp.config.ts`: `build.ssr` で `src/mcp/main.ts` を、`dist-mcp/z80-lens-mcp.mjs` の 1 つのファイルに組み立てる（Node.js 向け）。依存も中に入れ（`ssr.noExternal: true`）、外に残るのは `node:` の組み込みだけ（起動に `node_modules` の並びが要らない。結合テストで確かめる）。React と Tailwind の部品は使わない。テストのファイルを入れない守りは、サイトの組み立てと同じもの（`vite.config.ts` の `forbidTestFiles`）。`bsp/` は、`src/` のどこからも読まないことをテストが見る（`tests/bsp/files.test.ts`。`src/mcp/` も入る。ステップ 6 の突き合わせで、前の「`bsp/` も同じ守り」という書き方を直した）。`build.license` で `dist-mcp/third-party-licenses.md`（中に入れた依存のライセンス）を作る（SSR の組み立てでも作れることを、ステップ 4 で確かめる）。
* `package.json` のスクリプト: `build:mcp`（`vite build --config vite.mcp.config.ts`）、`mcp`（`node dist-mcp/z80-lens-mcp.mjs`）。`typecheck` に `tsc --noEmit -p src/mcp` を足す。`vite.mcp.config.ts` は `tests/tsconfig.json` で見る（今の `vite.config.ts` と同じ）。
* サーバーの名前は `z80-lens`、版は `package.json` の `version`（組み立てのときに入れる）。
* クライアントへの登録: `npm run` は、スクリプトの前に見出しの行を標準出力に書くので、標準入出力の JSON-RPC を壊す。README では、`node <リポジトリ>/dist-mcp/z80-lens-mcp.mjs` を直接登録する形を勧める（`npm run --silent mcp` なら見出しが出ないことも書く）。例は Claude Code（`claude mcp add`）と Claude Desktop（設定の JSON）。
* `.gitignore` に `dist-mcp/`（要件）。Tailwind は `.gitignore` で外したものを読まないので、`dist-mcp/` は走査に入らない。`src/mcp/` は、`src/ui/theme.css` の `@source not '../mcp'` で外す（英語の説明の語が、サイトの CSS に入らないように）。
* `check:dist`: サイト（`dist/`）に MCP の目印（10 のツールの名前、SDK の包みの名前、`dist-mcp`）が無いことを確かめる（BSP の語の目印と同じ形。ただし語の区切りを求めず、語の一部でも当てる: クライアントが付ける `mcp__z80-lens__z80_step` のような名前も見つける）。MCP を入れた偽の `dist/` で見つかることを、テストで確かめる。
* SDK の配布物の中にまとめて入っている包み（`ajv` など。S2c2-12 のステップ 4）: Vite のライセンスの表記（`build.license`）は `package.json` のある包みだけを拾うので、これらは出ない。`vite.mcp.config.ts` のプラグインが、組み立てたものに入った依存のファイルの、元のファイルの印（`//#region …/node_modules/.pnpm/<名前>@<版>/node_modules/<名前>/…`）から包みと版を拾い、ライセンスの種類と出どころ（`BUNDLED_INSIDE_LICENSES`。npm の登録の情報で確かめたもの）の表を、ライセンスの表記の終わりに足す。表に無い包み（`constructor` のような、オブジェクトが受け継ぐ名前も、表に無いものとする）と、`node_modules` の下を指すが読めない印（版の全体が SemVer 2.0.0 の形でないものも。版の 3 つの数字と、前の版の印の数字だけの部分は、余分な先頭の 0 を認めない。組み立ての情報（`+` の後）は、先頭の 0 を認める。空の部分は、どこでも認めない。semver.org の正規表現で確かめる）があれば、組み立てを止める。
* `vite.mcp.config.ts` は `./vite.config.ts` を拡張子つきで import する（Vite の設定の読み込みが、拡張子の無い import に警告を出すため）。そのため `tests/tsconfig.json` に `allowImportingTsExtensions` を足した。oxlint は `dist-mcp/` を見ない（`.oxlintrc.json` の `ignorePatterns`）。
* `deploy.yml` は変えない（CI のテストが、結合テストの中で MCP を組み立てる。サイトの組み立てと `dist/` の確かめは今のまま）。

### S2c2-7. SDK と依存（調べた結果）

調べ方: npm の登録の情報と、作業用のフォルダーでの依存の解決（`package-lock.json` だけを作り、何も入れていない）。2026-12-17。

| | 案 A: `@modelcontextprotocol/server` 2.5.0 | 案 B: `@modelcontextprotocol/sdk` 1.32.2 |
| :--- | :--- | :--- |
| 出どころ | 公式（`modelcontextprotocol/typescript-sdk`）の 2 系。サーバーの部分だけの包み（入口は `.` と `./stdio`）。2.0.0 は 2026-07-27、2.5.0 は 2026-12-08 | 公式の 1 系（要件が名を挙げたもの）。登録の更新は 2026-10-23 |
| ライセンス | Apache-2.0 | MIT |
| Node.js | 20 以上 | 18 以上 |
| 直接の依存 | `@modelcontextprotocol/core` 2.5.0、`zod` ^4.2.0、`@opentelemetry/api` ~1.9.0 | `ajv`・`ajv-formats`・`zod`（^3.25 か ^4。peer でもある）・`zod-to-json-schema`・`express` ^5・`express-rate-limit`・`hono`・`@hono/node-server`・`cors`・`jose`・`raw-body`・`content-type`・`cross-spawn`・`eventsource`・`eventsource-parser`・`pkce-challenge`・`json-schema-typed` |
| 入る包みの数（推移的。`zod` 4 を含む） | 4 | 95 |
| ライセンスの内訳 | Apache-2.0 が 3（server・core・`@opentelemetry/api` 1.9.1）、MIT が 1（`zod` 4.6.7） | MIT が 85、ISC が 7、BSD-3-Clause が 2、BSD-2-Clause が 1 |
| 展開した大きさ | 約 15.8 MB（server 7.3、`zod` 6.1、core 1.4、`@opentelemetry/api` 1.0） | 17.5 MB 以上（9 つは大きさが登録に無い。大きいもの: `zod` 6.1、sdk 4.5、`hono` 1.3、`ajv` 1.0） |
| 今の依存との重なり | 無し | 無し |

* 1 系の HTTP の部品（`express`・`hono` など）は、標準入出力だけのサーバーでは使わないが、入れると `node_modules` に入る（サイトの開発と CI の `npm ci` でも）。組み立てた `dist-mcp/` に入るのは、import したものだけ。
* どちらでも、`src/mcp/` が import するのは、サーバーと標準入出力の入口と `zod`。`zod` は直接の依存に足す（引数の形を書くため。要件の「`zod` 等」）。
* 置き場所は `dependencies`（MCP のサーバーの実行に要るもの）。サイトの `dist/` には入らず、サイトのライセンスの表も変わらない（S2c2-2）。

### S2c2-8. 性能

* MCP のサーバーは、実時間に合わせず、できるだけ速く走らせる（速度の選択は無い。時間は T ステートで数える）。
* `z80_run` の 10,000,000 ステップは、Node.js で数秒の見込み（ステップ 3 で測って記録する）。65,536 ステップごとの区切りの手間は小さい。
* `z80_step` の 1,000 ステップは、結果の JSON が大きい（ステップ 3 で、1 ステップあたりの大きさを測って記録する）。
* サイトの速度には関わらない（共有の符号化を移すだけ）。

### S2c2-9. テスト方針

| 対象 | 観点 |
| :--- | :--- |
| import の走査 | 拾う書き方のすべて（S2c2-3 (a)）、型だけの見分け、コメントと文字列の中は拾わない、エスケープを戻す、`obj.require(…)` は拾わない、読めないソースは失敗（ファイルの名前つき）。S2c1-8 の既知の限界の書き方が、正しく読める。今の `src/` で、前の走査との突き合わせ（ステップ 1 で一度） |
| share | 移した関数の今のテスト。UI の共有の URL と、MCP の URL が同じ。境界（何も import しない、決めた名前に触らない） |
| ツール | ツールごとの、正しい呼び出しと結果の形。誤りのすべての種類と、そのときボードが変わらないこと。上限の境目（1,000・10,000,000・4,096・64 KiB・FIFO の空き・16・256・256 KiB・1 MiB）。プログラムを載せる前。過去の位置（Step・Run は記録をなぞってから続ける、入力は誤り、読み込みと Reset は最新へ戻す）。UART の出力（65,536 バイトを越える出力を区切りで失わない、64 KiB で切る）。ブレークポイントと Watchpoint を覚えない。`z80_history` の解説で位置が動かない。結果が JSON で往復しても変わらない（全命令の `StepResult` と解説）。`z80_get_board_spec` の値が、core の定数と、README の「アセンブラの注意点」の表と同じ。呼び出しを 1 つずつ処理する |
| 標準入出力 | 組み立てたもの（テストの中で、一時のフォルダーへ組み立てる）を `node` で起動し、`initialize` → `notifications/initialized` → `tools/list`（10 のツール）→ `tools/call`（`z80_load_program` → `z80_run` で UART の出力）。標準出力は JSON-RPC の行だけ。入力を閉じると終わる。組み立てたものが import するのは `node:` の組み込みだけ |
| 境界 | 全層の import の規則（S2c2-3 (c)） |
| `check:dist` | サイトに MCP の目印が無い。MCP を入れた偽の `dist/` で見つかる |
| README | 日英の見出し・表の行・コードのブロックが同じ（今のテスト）。MCP の依存のライセンスの表が、組み立てたものの一覧と同じ（S2c2-11 の 2） |

### S2c2-10. 実装計画

| ステップ | 内容 | 主なファイル |
| :--- | :--- | :--- |
| 0 | 要件（Gemini の答えの、Stage 2c-1 の 3 か所と Stage 2c-2 の追記）と、この設計を入れる。CLAUDE.md の構成図（S2c2-11 の 4） | `docs/`、`CLAUDE.md` |
| 1 | import の走査を構文木で読む形に替え、すべての境界のテストをそれに載せる | `tests/helpers/import-scan.ts`・`import-scan.test.ts`、`tests/*/boundaries.test.ts`、`tests/bsp/files.test.ts` |
| 2 | `src/share/` を作り、UI の共有の符号化を移す（動きは変えない） | `src/share/`、`src/ui/url-share.ts` とそれを使うところ、`tests/share/`、`tests/ui/` |
| 3 | SDK と `zod` を入れる（ダウンロード。S2c2-11 の 1 の答え）。セッション・10 のツールの関数・引数の形と、単体テスト。速度と結果の大きさを測る | `package.json`、`src/mcp/`、`tests/mcp/` |
| 4 | サーバー（SDK への登録・標準入出力）、組み立て、スクリプト、型の検査、`.gitignore`、Tailwind の除外、`check:dist`、境界のテスト | `src/mcp/main.ts`・`server.ts`、`vite.mcp.config.ts`、`vite.config.ts`、`package.json`、`src/ui/theme.css`、`scripts/check-dist.mjs`、`tests/` |
| 5 | 標準入出力の結合テスト | `tests/mcp/` |
| 6 | 仕上げ: README（日英）の組み立て・起動・登録・依存のライセンス。実際のクライアントでの確かめ（勧め。完了の条件ではない。利用者の了解を得てから、手元の Claude Code に登録して数個のツールを呼ぶ）。設計書とコードの突き合わせ | `README.md`・`README.ja.md` |

### S2c2-11. 確認事項

1. **SDK をどちらにするか**（ステップ 3 で入れる。S2c2-7）
   * 案 A（勧める）: `@modelcontextprotocol/server` 2.5.0 と `zod` 4.6.7（入るのは 4 つ、約 15.8 MB。Apache-2.0 が 3 つと MIT が 1 つ）。使わない HTTP の部品が入らず、依存の数が少ない。今の公式の系。要件の文（「公式の `@modelcontextprotocol/sdk`（MIT）を採用する」）を変えることになるので、Gemini の了解が要る。Apache-2.0 は MIT のリポジトリと並べて使える許可の形で、`dist-mcp/` は配らない（手元で組み立てる）。
   * 案 B: 要件の文のとおり `@modelcontextprotocol/sdk` 1.32.2 と `zod` 4.6.7（入るのは 95、17.5 MB 以上。MIT・ISC・BSD）。
   * 答えると、ステップ 3 で、その包みを `npm install` で入れる（ダウンロード）。
   * **答え**（2026-12-17）: 案 A（利用者が「Go」と答えた。入れるものと大きさを示したうえで）。要件の文（`@modelcontextprotocol/sdk`（MIT））との違いになる。要件書は Gemini が書くものなので変えず、次の Gemini への引き継ぎで伝える。
2. **MCP の依存のライセンスを書く場所**（要件は「`third-party-licenses.md` とは分けて記載」）
   * 案 A（勧める）: 組み立てが `dist-mcp/third-party-licenses.md`（中に入れた依存の、ライセンスの全文つき）を作る。ルートの README（英・日）に、包みの名前とライセンスの短い表を置き、組み立てたものの一覧と同じことをテストで確かめる。
   * 案 B: リポジトリに別のファイル（例 `mcp-third-party-licenses.md`）を置き、組み立てたものの一覧と同じことをテストで確かめる。
   * **答え**（2026-12-17）: 案 A。
3. **ツールの名前・説明・引数の説明の言語**（要件は、誤りに日英の文を返さないことだけを決めている）
   * 案 A（勧める）: 英語。読むのは AI のモデルとクライアントの画面で、1 つの言語にそろえる。誤りは種類の名前と数で返す（文は返さない）。
   * 案 B: 日本語。
   * **答え**（2026-12-17）: 案 A。
4. **CLAUDE.md の構成図**: `src/share/` と `src/mcp/` が無い。足すか（CLAUDE.md は利用者のファイルなので、聞く。Stage 2c-1 の `src/loader/` と同じ）。
   * **答え**（2026-12-17）: 足す（ステップ 0 で足した）。

設計の中で決めたこと（変えたければ言ってください）:

* 過去の位置からの Step・Run は、記録をなぞり、最新に着いたら実行を続ける（UI と同じ。要件の「記録再生のみ」を、過去から分岐しない、と読んだ。引き継ぎの 6.2 の 4 に「UI と同じく」と書き、Gemini が「提案どおり」と答えた）。
* 載せたものが要るツールは、プログラムを載せる前は `no-program`。
* UART に送る文字は 0x7F までをそのまま送り、越える文字と FIFO の空きを越える量は誤り（UI は読み飛ばす・捨てる）。出力は、初めの 64 KiB を 1 バイト 1 文字で返す。
* メモリの中身は 16 進の文字列で返す（4,096 バイトの数の並びより小さい）。
* `z80_run` のブレークポイントは 256 個まで、Watchpoint は 16 個まで（UI と同じ）。
* 呼び出しは 1 つずつ順に処理する。`z80_run` は 65,536 ステップごとに区切り、取り消しを見る。
* 履歴はいつも記録する（10,000 件）。読み込みと Reset は最新へ戻してから。DIP スイッチは読み込みと Reset で変えない（UI と同じ）。
* `z80_build_share_url` は、いつも `#code=` にする。`baseUrl` は省いてよい。
* 依存も 1 つのファイルに組み立てる（外に残るのは `node:` の組み込みだけ）。クライアントには `node` で直接登録する（`npm run` の見出しの行のため）。
* import の走査は、`obj.require(…)` を拾わなくなる（モジュールの読み込みではない）。

### S2c2-12. 実装の記録

**ステップ 0: 要件と設計**（2026-12-17）

* `requirements.md`: Gemini の答えの文のまま、Stage 2c-1 の節の 3 か所（1 の「エラー検出」、1 の「UI 連携」のファイルの読み込みの項、2 の「構成」）を替え、Stage 2c-2 の節の終わりに 5 つの項（「起動とビルド」「依存と境界の補足」「ツールの動作細部」「ドキュメント」）を足した。SDK の名前（`@modelcontextprotocol/sdk`）は要件の文のまま（S2c2-11 の 1 の答えとの違いは、次の引き継ぎで伝える）。
* `architecture.md`: この Stage 2c-2 の節（S2c2-1〜S2c2-11）と、状態の表の行。確認事項の答え（S2c2-11）を入れた。
* `CLAUDE.md`: ディレクトリの図に `src/mcp/` と `src/share/` を足した（S2c2-11 の 4）。

**ステップ 1: import の走査を構文木で読む**（2026-12-17）

* `tests/helpers/import-scan.ts`: 正規表現の走査（`GAP`・`allMatches` など）を消し、`moduleReferences(file, source)` を足した（S2c2-3 (a)）。loader の境界のテストが持っていた構文木の読み手（`calleeOf` など）を、ここへまとめた。`listImports`・`findOutsideImports`・`extractModuleSpecifiers` などの形は保った（`extractModuleSpecifiers` は、言語を決めるファイルの名前を 2 つ目の引数で受ける）。
* 設計から変えた点: 文字列でない行き先を undefined にせず、式のソースの文字を行き先にして `literal: false` で見分ける形にした（使うところは、どれも行き先を文字列として読むため。中だけを読む検査では、今までどおり違反になる）。`src/` のすべての参照の行き先が文字列であることは、`import-scan.test.ts` の 1 つのテストで確かめる。
* 突き合わせ: 今の `src/` の 149 ファイルで、前の走査と新しい走査の行き先の並び（621 件。`import` が 573、`export` が 48）が一致した。文字列でない行き先は 0 件。
* テスト: `import-scan.test.ts` を書き直した（拾う書き方のすべて、型だけの見分け、コメント・文字列・正規表現の中、エスケープ、`obj.require(…)` を拾わないこと、Stage 2c-1 の既知の限界と、直すたびに見つかった誤りの書き方、行のコメントの改行の種類、書かれた順、言語、読めないソース）。loader の境界のテストは、共通の走査を使う。BSP のテストの 1 か所の期待を、エスケープを戻した値に替えた（`'..\\..\\bsp\\…'` の行き先は `..\..\bsp\…`）。
* 確かめ: 変異チェック 11 件（`src/` に違反の参照を足す 6 件: loader が core の値を import、core が `export * from 'react'`、explain が包んだ `require` で UI を読む、UI の式の動的 import、UI がエスケープで書いた道筋で `bsp/` を読む、roms が型の位置の `import()` で loader を読む。走査を壊す 5 件: 型の位置の `import()`・包んだ `require`・テンプレート文字列・型だけの印・`import.meta.glob`）を、すべてテストが見つけた。型の検査・lint・ビルド（CSS は変わらない）・`check:dist` が通る。テストは 182 ファイル、7,646 件が通る（ほかに 1 件を飛ばす。正規表現に固有の書き方のテストをまとめたので、7,682 件から減った）。

**ステップ 2: 共有の層 `src/share/`**（2026-12-17）

* `src/share/`（新規）: `share-code.ts`・`share-url.ts`・`index.ts`（S2c2-4）。`src/ui/url-share.ts` から、`code` の形・符号化と復号・`readLimited`・Base64URL・`readShareParams`・URL の名前を移し、`DEFAULT_SHARE_BASE` と `buildCodeShareUrl` を足した。中身の処理は変えていない（移しただけ）。
* `src/ui/url-share.ts`: 起動・`#` の変化・知らせ・`buildShareUrl` を残し、`src/share/index.ts` から import する。`buildShareUrl` の `#code=` の側は `buildCodeShareUrl` を呼ぶ（結果は前と同じ）。
* テスト: 移した関数のテストを `tests/ui/url-share.test.ts` から `tests/share/share.test.ts` へ移した（辞書の上限の文のテストは UI に残した）。`buildCodeShareUrl` のテストと、UI の `#code=` の URL が共有の層のものと同じ文字列になるテストを足した。テストの import を `src/share` に替えた（6 ファイル）。
* 境界: `tests/ui/boundaries.test.ts` に、`src/share/index.ts` を公開の入口として足した（中のファイルの直接の import、辞書からの import、`src/mcp/` の import は違反）。`tests/share/boundaries.test.ts`（新規）: `src/share/` の中だけを import する、決めた名前に触れない、core・assembler・explain・loader・roms は `src/share/` を import しない、画面は公開の入口から使っている。名前の参照を構文木で探す `tests/helpers/name-scan.ts`（新規。テストつき）。
* 型の検査: `src/share/` は、UI の設定（DOM の型）で見る（UI が import する。ルートの設定には入れない）。MCP の設定（Node.js の型）では、ステップ 4 から見る。
* 確かめ: 変異チェック 9 件（share が core を import、`location` に触る、`globalThis.process` に触る、core が share を import、UI が share の中のファイルを直接 import、UI の `#code=` の URL を違う形で作る、既定の頭を変える、符号化の例外を `shareFailed` にしない、名前の走査がメンバーの名前を参照とする）を、すべてテストが見つけた。型の検査・lint・ビルド（CSS は変わらない）・`check:dist` が通る。テストは 185 ファイル、7,681 件が通る（ほかに 1 件を飛ばす）。画面での共有のボタンの確かめは、ステップ 6 のブラウザでの確かめで行う。

**ステップ 3: MCP のツールの関数**（2026-12-17）

* 依存: `@modelcontextprotocol/server` 2.5.0 と `zod` 4.6.7 を `dependencies` に入れた（S2c2-11 の 1 の答え）。入ったのは 4 つ（ほかに `@modelcontextprotocol/core` 2.5.0・`@opentelemetry/api` 1.9.1）で、ライセンスは S2c2-7 のとおり（Apache-2.0 が 3、MIT が 1）。npm の監査の知らせは 0 件。SDK はステップ 4 で使う（このステップのコードが import する外の包みは `zod` だけ）。
* `src/mcp/`（新規）: `errors.ts`・`json.ts`・`limits.ts`・`schemas.ts`・`session.ts`・`spec.ts`・`text-size.ts`・`uart-text.ts`・`tools/`（10 のツールの関数と、ツールの一覧 `tools/index.ts`）・`tsconfig.json`（S2c2-5 (a)）。
* 設計から変えた点と、決めた細部:
  * 型の設定 `src/mcp/tsconfig.json` と、`typecheck` の `tsc --noEmit -p src/mcp` は、ステップ 4 でなく、このステップで足した（作ったコードを、作ったときから Node.js の型だけで見るため）。
  * ツールの名前・題・説明・引数の形・注記は、`server.ts` でなく `tools/index.ts` の一覧に置いた（SDK に依らずにテストできる。`server.ts` は登録するだけ）。注記（MCP の `annotations`）は、読むだけ（`readOnlyHint`）が `z80_get_board_spec`・`z80_assemble`・`z80_get_state`・`z80_build_share_url`。ボードを置き換える（`destructiveHint`）のが `z80_load_program`・`z80_reset`。どれも `openWorldHint` は偽。
  * 上限・UART の文字・文字の大きさを、`limits.ts`・`uart-text.ts`・`text-size.ts` に分けた（(a) の表に足した）。
  * Watchpoint と履歴の検索のメモリの範囲は、`end` を省いてよい（始めの 1 番地）。終わりが始めより前なら、引数の形の誤り。
  * `z80_step`: 未実装の命令は、その結果も `steps` に入れる（`status` は `'unimplemented'`、解説の `kind` も同じ）。説明の文に、1 ステップあたり 1〜2 KB の JSON になることと、遠くへは `z80_run` とブレークポイントを使うことを書いた（下の測った値）。
  * `z80_run`: 過去の位置で `uartInput` か `dipSwitch` を渡したら `past-position`（空の文字でも）。取り消されたら、区切りで止めて `stopReason` を `'limit'` にする（取り消した呼び出しの結果は、クライアントに届かない）。
  * `z80_input`: どれも渡さない（`sendBreak` が偽だけのときも）と `missing-argument`（`argument` は `uartText, sendBreak or dipSwitch`）。Break の 0x03 も、受信の FIFO の空きに数える（Break のフラグだけ立って 0x03 が捨てられることを、誤りで防ぐ）。
  * `z80_history`: `back`・`forward` は端で止まり、動いた数を `moved` で返す（誤りにしない。`count` の既定は 1）。`seek` は `position`、`find` は `query` が要る（`missing-argument`）。`find` の `direction` の既定は `'backward'`。`explain` の `position` の既定は今の位置で、位置 0 と履歴の外は `history-range`。`explain` のステップは、その位置の記録から読む（最新の位置で未実装の命令に出会った後でも、その位置へ着いた記録のステップ）。実行後の状態は、今の位置と違えばそこへ動いて読み、元へ戻る（このとき、最新の位置で未実装の命令に出会った後なら、今の位置へ着いたステップの結果は、未実装の結果から記録のステップに替わる。UI で位置を動かしたときと同じ。Codex の初回レビューの後、`z80_history` が返す `step` は、いつも記録から読む形にした（下の記録））。
  * `z80_get_state`: 停止と割り込みの状態は、レジスタ（`halted`・`IFF1`・`IFF2`・`IM`・`eiDelay`・`nmiPending`）と `interrupts`（UART が INT を求めているか・次のステップで割り込みを受け付けるか）。
  * 誤りの種類の一覧（ボードの仕様の `errorKinds`）は、誤りの型から作り、足りなさと多さを型の検査で見る。
* 測った値（Node.js 24、Vitest の中、開発機）:
  * `z80_run` の 10,000,000 ステップ（3 回ずつ）: LED に数えて出すループで 563〜571 ms、UART に送り続けるループで 518〜524 ms（出たのは 500 万バイトで、返すのは初めの 64 KiB）。同じプログラムを `runBatch` で直接 1 回に走らせると 566 ms で、区切り（153 回。区切りごとに手を離す）の手間は見えない。設計の見込み（数秒）より速い。
  * `z80_step` の結果の大きさ（空白の無い JSON の文字数）: サンプル 10 本の初めの 1,000 ステップ（止まるものは止まるまで）で、1 ステップあたり 1,199〜1,568 文字。1,000 ステップで 1.2〜1.6 MB（かかる時間は 4〜8 ms）。サーバーは同じ値を `content` の文と `structuredContent` の 2 か所に入れる（(b)）ので、送る量はその 2 倍になる。AI のモデルの文脈には大きいので、ツールの説明に書いた（利用者の答え（2026-12-17）: 今のまま。上限は変えない。下の「利用者の答えと、実際のクライアントでの確かめ」）。
* テスト: `tests/mcp/`（新規。10 ファイル、192 件）。ツールごとの正しい呼び出しと結果の形、誤りのすべての種類とそのときボードが変わらないこと（CPU・メモリのすべて・デバイス・受信の FIFO の中身・履歴・累計・今の位置へ着いたステップ・載せたプログラムを比べる）、上限の境目（1,000・10,000,000・4,096・64 KiB・FIFO の空き・16・256・256 KiB・1 MiB・10,000）、プログラムを載せる前、過去の位置（Step・Run は記録をなぞってから続ける、画面の Step と同じく記録した停止中のサイクルもなぞる、入力は誤り、読み込みと Reset は最新へ戻す）、UART の出力（65,536 バイトを越える出力を区切りで失わない、64 KiB ちょうどは切らない）、区切りの境目のブレークポイント、取り消し、ブレークポイントと Watchpoint を覚えない、`z80_history` の解説で位置が動かない、全命令の `StepResult` と解説が JSON で往復しても変わらない（`StepResult` の項目を落とさない）、`z80_get_board_spec` の値が core の定数と同じ、README の「アセンブラの注意点」（日英）の例と誤りの文の例が仕様と同じ、書ける例はアセンブルでき誤りの例は最後の行で誤りになる、上限が UI の定数（`MAX_WATCHPOINTS`・`MAX_HEX_FILE_BYTES`）と同じ、UI の共有のボタンと同じ URL、10 のツールの名前の並び・英語の説明・読むだけの印。呼び出しを 1 つずつ処理することは、サーバーの側（ステップ 4）で確かめる。
* 確かめ: 変異チェック 39 件（Run の区切りごとの出力の引き取り・区切り・始めの番地のブレークポイント・取り消し・過去の位置の入力・検査の前の DIP スイッチ、Step の HALT（最新の位置・過去の位置）・未実装・解説の状態、入力の順・Break の数え方・過去の位置、UART の文字の上限・切ったかの印・切り方、履歴の解説の位置・記録のステップ・端・検索の向き・位置 0・範囲の終わり、メモリの範囲、読み込みの最新への戻し方・戻す時・HEX の上限、Reset の最新への戻し方、大きさの上限ちょうど、アセンブラの注意点の例 2 件、`StepResult` の項目、`undefined` の直し方、Step の上限、引数の形 3 件、共有の既定の頭、読むだけの印、載せる前の誤り）を、すべてテストが見つけた（初めは 36 件。残った 3 件は、テストを強めて見つけた。うち 1 件（過去の位置でも HALT で止まる）は、MCP だけで作った記録では同じ動きになる（過去の停止の位置には、必ず受け付ける割り込みが来ている）。画面の Step と同じく停止中のサイクルを記録した場合をなぞるテストで見つけた）。型の検査・lint・ビルド（CSS は変わらない）・`check:dist` が通る。テストは 195 ファイル、7,873 件が通る（ほかに 1 件を飛ばす）。

**ステップ 4: サーバー・組み立て・境界**（2026-12-17）

* `src/mcp/server.ts`（新規）: `tools/index.ts` の一覧の 10 のツールを、SDK の `McpServer.registerTool` に登録する（題・説明・引数の形・注記。注記の `title` にも題を入れる）。結果は `toCallToolResult` で MCP の形に直す（S2c2-5 (b)）。呼び出しは `CallQueue` で 1 つずつ順に処理する（前が失敗しても次を始める）。取り消しの合図（`ctx.mcpReq.signal`）をツールの関数に渡す。`src/mcp/main.ts`（新規）: サーバーを作り、標準入出力（`StdioServerTransport`）につなぐ。始められなければ、標準エラーに 1 行書いて終わりの値を 1 にする。`process` は `node:process` から import する。
* 組み立て: `vite.mcp.config.ts`（新規。S2c2-6）。`dist-mcp/z80-lens-mcp.mjs` は 1,496 kB（gzip で 344 kB）、外に残る import は `node:process` と `node:timers/promises` だけ。`dist-mcp/third-party-licenses.md` は 39 kB で、中に入れた依存 5 つ（`@asm80/core` 1.3.0 MIT、`@modelcontextprotocol/core` 2.5.0 と `@modelcontextprotocol/server` 2.5.0 と `@opentelemetry/api` 1.9.1 Apache-2.0、`zod` 4.6.7 MIT）のライセンスの文と、SDK の配布物の中にまとめて入っている 6 つ（`ajv` 8.18.0・`ajv-formats` 3.0.1・`content-type` 1.0.5・`fast-deep-equal` 3.1.3・`json-schema-traverse` 1.0.0 が MIT、`fast-uri` 3.1.9 が BSD-3-Clause）の表。
* 設計から変えた点と、決めた細部:
  * SDK の配布物は、`ajv` などをまとめて中に入れていて、それらのライセンスの文を含まない（調べて分かった）。組み立てのプラグインで、包み・版・ライセンスの種類・出どころの表を足す（S2c2-6）。ライセンスの文そのものは入れていない（入れるには、それぞれの出どころから取ってくる必要があるので、利用者に相談する）。`@cfworker/json-schema` 4.1.1（MIT）は、SDK の Cloudflare Workers 向けの部品にだけ入っていて、組み立てたものには入らない（表には調べた値として置く）。型だけの `json-schema-typed` も入らない。
  * 誤りの結果にも `structuredContent` を付けた。引数の形の誤りが SDK の文で返ることを、案内（`instructions`）に書いた（S2c2-5 (b)）。
  * Tailwind の除外（`@source not '../mcp'`）は、今の `src/mcp/` では CSS を変えない（外しても `index-rqMcn_Tp.css` のまま）。英語の説明の語が増えても、サイトの CSS に入らないための守り。
* テスト（新規 3 ファイルと、足したもの。97 件）:
  * `tests/mcp/boundaries.test.ts`（55 件）: `src/mcp/` が import してよいのは、中・5 つの層の公開の入口・SDK の 2 つの入口・`zod`・`node:` の組み込みだけ（使ってよいものをどれも使っていることも見る）。ブラウザだけの名前と `require` に触らない。`process`・`Buffer` は組み込みのモジュールから import して使う（型だけの import・別の名前での import は数えない）。`src/` のほかのどのフォルダーと、直下のファイルも `src/mcp/` を import しない。`theme.css` の `@source not` の行。規則そのもののテスト（許す行き先・違反の行き先・名前の違反）。
  * `tests/mcp/server.test.ts`（13 件）: SDK のメモリーの中の通り道で、初期化（名前・版・案内）、ツールの一覧（10 の名前の順・題・説明・注記・引数の名前）、読み込みと Run（UART の出力、文と `structuredContent` が同じ）、ツールの誤りの形、引数の形の誤り（ツールの関数を呼ばない）、Run の間に頼んだ状態の読み出しが Run の後の状態を返す、取り消しで Run が止まる、知らないツール。`toCallToolResult` の形、`CallQueue` の順（失敗の後・同期に投げた後も続く）。
  * `tests/scripts/vite-mcp-config.test.ts`（16 件）: 印の読み方（版の後ろの `_…`・スコープの `+`・CRLF・読めない印・行の途中の印）、足す節の形（重なり・並び・表の値）、プラグイン（偽の依存のファイルと組み立ての結果で: 書き出した依存だけを読む、`?` の後ろを除く、包みが無ければ表記を変えない、表に無い包み・読めない印・表記が無いときに止める）、今の SDK の配布物の印をすべて読め、まとめて入っている包みが表と同じ（SDK の版を上げたら見直す）、`dist-mcp/` を git に入れない。
  * `tests/scripts/check-dist.test.ts`（13 件）: MCP の目印のそれぞれを入れた偽の `dist/` で 1 になる（語の一部の `mcp__z80-lens__z80_step` でも）、`dist-mcp/` のファイルの名前でも 1。
* 確かめ: 組み立てたファイルを `node` で起こし、標準入力に初期化・読み込み・Run の JSON-RPC を流すと、標準出力に答えの JSON の行だけが出て、標準エラーは空、入力を閉じると 0 で終わる（手で 1 回。自動のテストはステップ 5）。変異チェック 41 件（結果の形 2・順番待ち 3・取り消しの合図・セッション・名前・版・案内・題・説明、`check:dist` の目印 4、印の読み方と節とプラグイン 15、`.gitignore`、境界 9（`fs`・core の中のファイル・`zod/v4`・`window`・大域の `process`・`node:process` の import を消す・画面と share からの import・Tailwind の除外））を、すべてテストが見つけた（初めは 40/42。順番待ちの `.catch` は `then` の 2 つ目の引数と同じ働きで要らなかったので消した。`check:dist` の目印を語として探す変異は、語の一部の例をテストに足して見つけた。意味の無い 1 件は外した）。型の検査・lint・ビルド（CSS は `index-rqMcn_Tp.css` の 27.63 kB のまま）・`check:dist`・`build:mcp` が通る。テストは 198 ファイル、7,970 件が通る（ほかに 1 件を飛ばす）。

**ステップ 5: 標準入出力の結合テスト**（2026-12-17）

* `tests/mcp/stdio.test.ts`（新規。4 件）: `vite.mcp.config.ts` で一時のフォルダーへ組み立て（Vite の `build()`。`dist-mcp/` は変えない）、そのフォルダーを作業のフォルダーにして `node` で起こす。置き場所の上に `node_modules` が無いことを先に確かめる（依存を中に入れたことの確かめの前提）。`initialize`（名前と `package.json` の版）→ `notifications/initialized` → `tools/list`（10 のツールの順）→ `tools/call`（載せる前の `z80_run` は `no-program` → `z80_load_program` → `z80_run` で UART の出力 `Hi\r\n`。文と `structuredContent` が同じ）。標準入力を閉じると 0 で終わる、標準エラーは空、標準出力は答えの JSON-RPC の行だけ（id の順）。組み立てたものが import するのは `node:` の組み込みだけ（構文木の走査。ajv がコードを作るときの文字列の中の `require` は数えない）。ライセンスの表記に、中に入れた依存 5 つの節と、SDK の中にまとめて入っている包みの表（`@cfworker/json-schema` を除く表の名前と同じ）。組み立てと 4 件で 1 秒かからない。
* CI（`deploy.yml`）は変えない。`npm run test` の中で組み立てる（S2c2-6）。
* 確かめ: 変異チェック 7 件（標準出力に知らせを書く、標準エラーに知らせを書く、入力を閉じても終わらない、依存を外に残す（`ssr.noExternal` を外す）、版を入れない、まとめて入っている包みの表を足さない、ライセンスの表記を作らない）を、すべてテストが見つけた。型の検査・lint・ビルド（CSS は変わらない）・`check:dist`・`build:mcp` が通る。テストは 199 ファイル、7,974 件が通る（ほかに 1 件を飛ばす）。

**ステップ 6: 仕上げ**（2026-12-17）

* README（日英）: 「ローカル MCP サーバー」の節（ライセンスの節の前）を足した。何ができるか（標準入出力だけ、1 プロセスにボード 1 つ、ファイルを読み書きしない、npm に公開しない）、組み立てと起動、Claude Code（`claude mcp add`）と Claude Desktop（`claude_desktop_config.json`）への登録の例（組み立てたファイルを省かない道筋で）、`npm run --silent mcp`、10 のツールの表、結果と誤りの形。ライセンスの節に、MCP のサーバーに組み込んだライブラリ 5 つ（包み・版・ライセンス）と、`@modelcontextprotocol/server` のファイルの中にまとめて入っている包み 6 つ（と出どころ）の一覧を足した（S2c2-11 の 2）。
* テスト（6 件と、直したもの）: `tests/mcp/readme.test.ts`（新規。4 件）: 日英のツールの表が一覧の順の 10 のツール、組み立て・起動・登録の例のコードが、組み立てたファイルの名前とサーバーの名前を使う（Claude Desktop の例は JSON として読む）。`tests/mcp/stdio.test.ts` に 2 件: 日英のライセンスの一覧が、組み立てたものの一覧（中に入れた依存の見出しと、まとめて入っている包みの表）と同じ。`tests/scripts/repository-files.test.ts`: README の `npm run` の名前の読み取りが、`--silent` などの印を飛ばす（`mcp` を読むことも見る）。
* ブラウザでの確かめ（Chrome、組み立てたもの、`vite preview`。利用者のクリップボードを上書きしないよう、ページの中で `navigator.clipboard.writeText` を渡された URL を覚えるだけの関数に替えた。初めと終わりで `z80-lens.` の付く localStorage は無い）: LED カウンタで「URL をコピー」を押すと `?sample=led-counter` の URL と「コピーしました」。1 行目に書き足して押すと `#code=` の URL（706 文字）。同じソース（24 行、930 文字）で MCP の `z80_build_share_url`（`baseUrl` は `http://localhost:4173/`）が作る URL と、SHA-256 が同じ（ステップ 2 で符号化を `src/share/` に移した後も、画面と MCP が同じ URL を作る）。その URL を開くと、書き足したソースがエディタに入り、「Assemble を押すと、ボードに載ります」の案内が出る（URL のソースは自動でアセンブルしない。今の仕様のとおり）。
* 実際のクライアントでの確かめ（勧め。完了の条件ではない）は、まだしていない。手元の Claude Code への登録（`claude mcp add`）は利用者の設定を変えるので、了解を得てから行う。
* 設計とコードの突き合わせ: S2c2-6 の「`bsp/` を入れない守りもサイトの組み立てと同じ」を直した（上）。ほかの節（S2c2-5 のファイルと結果の形とツール、S2c2-6 の組み立て・スクリプト・`.gitignore`・Tailwind・`check:dist`・README、S2c2-9 のテスト）は、コードと合っている。
* 確かめ: 変異チェック 11 件（ツールの表の行を落とす・順を替える、登録の名前、Claude Desktop の道筋、起動の例のファイル、依存の版、まとめて入っている包みの行を落とす、ライセンスの種類、出どころ、知らない依存の行を足す、`npm run` の名前）を、すべてテストが見つけた。型の検査・lint・ビルド（CSS は `index-rqMcn_Tp.css` の 27.63 kB のまま。README と設計書の語を Tailwind が拾っても変わらない）・`check:dist`・`build:mcp` が通る。テストは 200 ファイル、7,980 件が通る（ほかに 1 件を飛ばす）。
* 相談事（答えは、下の「利用者の答えと、実際のクライアントでの確かめ」）: `z80_step` の結果の大きさ（1,000 ステップで 1.2〜1.6 MB。ステップ 3 の測った値）。SDK の中にまとめて入っている包みのライセンスの全文（今は名前・版・種類・出どころの一覧だけ）。

**Codex の初回レビュー**（2026-12-17。HEAD `6055c01`、対象は `880ecbd..HEAD` の 8 コミット。3 つの単位: 1 = import の走査と境界・`src/share/`・`check:dist`、2 = ツールの関数、3 = サーバー・組み立て・README）

指摘は Critical 1（単位 2 と 3 が同じものを挙げた）・Major 5・Minor 7・参考 1。Critical と Major は、SDK と core のコードを読み、直しを外すとテストが落ちることで、すべて確かめた。指摘として取り込む基準は S2c1-12 のもの（製品のコードの誤りと、今の `src/` での見逃しを直す。テストの道具の作為的な入力の誤りは記録する）。

| 単位 | 番号 | 指摘 | 扱い |
| :--- | :--- | :--- | :--- |
| 2・3 | Critical | 順番を待つ間に取り消した呼び出しが、後で実行されてボードを変える（取り消した Reset が先の Run の結果を消す、など）。SDK は取り消した呼び出しの答えを送らないので、クライアントは気づけない。`z80_run` も、始める前に取り消されていると、DIP・UART を変えて初めの区切りを走らせる | 直した。`server.ts`: 順番が来たときに取り消し済みなら、ツールを呼ばない（`signal.throwIfAborted()`）。`run.ts`: 検査の後、ボードを変える前に取り消しを見て、取り消し済みなら 0 ステップ・`'limit'` で返す。テスト: 走り出してから取り消すと区切りで止まる（走り出しを待ってから取り消す形に直した。前は、取り消しの知らせが間に合うかに頼っていた）、順番を待つ間に取り消した 6 つのツール（Reset・読み込み・Run・Step・入力・履歴）が累計・履歴・DIP・受信・載せたプログラムを変えない、取り消し済みで呼んだ Run がボードを変えない |
| 2 | Major 1 | `z80_history` の `step` が、履歴の記録でなく `Board.lastStep`（直前の未実装の命令の結果を先に返す）から来る。位置 0 でも `null` にならず、同じ答えの `explained.result` と食い違う | 直した。`history.ts` の `resultOf` は、その位置の記録（`history.resultAt`）から読む。テスト: 未実装の命令の後の `latest`・`back`・`forward`・`explain` の `step`、初めの命令が未実装のときの位置 0 |
| 2 | Major 2 | 「ブレークポイントと Watchpoint を覚えない」のテストが、止まらない条件（命令の途中の番地、起きない割り込み）で書かれていて、覚えていても通る | テストを直した。ブレークポイント（0x0002）とポート 0x10 への出力の Watchpoint に分け、1 回目に止まる・省いた 2 回目は止まらない・もう一度渡すと止まる。製品のコードは正しかった |
| 1 | Major | 対になっていないサロゲートのあるソースでも共有の URL ができ、開くと置き換え文字に化けた別のソースになる（符号化は前からの動き。MCP から文字列を渡せる道が新しくできた） | 直した。`z80_build_share_url` の `source` で断る（引数の形の誤り）。画面の動きは変えない（エディタに、対になっていないサロゲートを入れる道が普通は無い。変えるなら別の作業） |
| 3 | Major 1 | 組み立てのライセンスの検査が、`constructor` のような、オブジェクトが受け継ぐ名前の包みを「調べ済み」として通す（`in`） | 直した。`Object.hasOwn` で見る（節を作るところも） |
| 3 | Major 2 | 版の確かめが先頭だけを見るので、`8.18.0broken`・`8.18.0.1` も通る | 直した。版の全体が SemVer の形（前の版の印・組み立ての情報も）のものだけを読む。ほかは読めない印として、組み立てを止める |
| 1 | Minor 1 | S2c2-3 (a) の動的 import の説明が、前の形（「ほかは undefined」）のまま | 直した（設計書） |
| 1 | Minor 2 | 走査の `start`（位置）の単位を、テストが見ていない | 記録する。位置は参照を書かれた順に並べるのにだけ使い、並びはテストが見ている。今の `src/` の判定には響かない |
| 2 | Minor 1 | `position` の引数の説明が、`explain` でも「0 から」と読める。`run.ts` の `last` のコメントが、初めの命令が未実装のときを書いていない | 直した（説明のテストも足した） |
| 2 | Minor 2 | DIP と UART の順を入れ替えても、テストが通る | 記録する。CPU が動く前の 2 つの操作で、互いに響かない（順は、ボードの状態から見分けられない）。順は設計の文のとおりに書いてある |
| 2 | Minor 3 | ボードの仕様の、UART のビットと 7 セグのセグメントの、名前とマスクの組を確かめていない | テストを足した。要件の値をじかに書いて比べ、仕様の名前で引いたマスクで本物のボードがそのとおりに動くことも見る |
| 3 | Minor 1 | README の誤りの説明が、引数の形の誤り（英語の文だけ。`structuredContent` は無い）も `{"error": …}` で返ると読める | 直した（日英。段落のテストも足した） |
| 3 | Minor 2 | README の `npm run --silent mcp` を `npm run mcp` に書き換えても、テストが通る | テストを足した |
| 1 | 参考 | `globalThis.process`・`globalThis.Buffer` は、`src/mcp/` の名前の検査を通る（今の `src/mcp/` には無い） | 取り込んだ。`src/mcp/` の触れない名前に `global`・`globalThis` を足した（`src/share/` と同じ） |

* 単位 3 の「SDK の版を上げたとき、印の無い形で新しい包みが入ると、走査では見つからない」は、Codex も指摘に数えていない。SDK の版を上げるときは、配布物の作り（まとめて入っている包み）を見直す（`BUNDLED_INSIDE_LICENSES` のコメントと、今の配布物との突き合わせのテスト）。
* 確かめ: 直しを外すと、足したテストが落ちる（サーバーの直しで 5 件、履歴の直しで 4 件）。Codex の再現の手順（Run 65,537 ステップ → Reset → Reset を取り消す → 状態を読む）を、組み立て直したサーバーの標準入出力で流すと、取り消した Reset の答えは無く、累計は 65,537 のまま。変異チェック 20 件（順番が来たときに取り消しを見ない・ツールを呼んだ後に見る、Run が始める前の取り消しを見ない・DIP を置いた後に見る、ブレークポイントを覚える・Watchpoint を覚える、履歴の `step` を `lastStep` から読む、サロゲートを断らない・`u` の無い正規表現・高いほうだけを見る、`position` の説明、表にあるかを `in` で見る、版の終わりを見ない・前の版の印を読まない、仕様のビット 3 件、README の `--silent` と引数の形の誤りの文、`globalThis` から大域の `process` に届く）を、すべてテストが見つけた。型の検査・lint・ビルド（CSS は `index-rqMcn_Tp.css` の 27.63 kB のまま）・`check:dist`・`build:mcp`（1,497 kB）が通る。テストは 200 ファイル、8,019 件が通る（ほかに 1 件を飛ばす。前は 7,980 件）。

**Codex の 1 回目の再レビュー**（2026-12-17。HEAD `8eec320`、対象は `880ecbd..HEAD` の 9 コミット。単位は初回と同じ 3 つ）

初回の指摘は、単位 3 の Major 2（版の確かめ）を除いて、すべて閉じたと判定された。新しい指摘は Major 1・Minor 5。製品のコードの直しは 1 件（版の確かめ）で、ほかは設計書とテストの直し。

| 単位 | 番号 | 指摘 | 扱い |
| :--- | :--- | :--- | :--- |
| 3 | Major 1 | 版の確かめが、数字の先頭の 0（`08.18.0`・`8.18.00`・`8.18.0-01`）を通す。SemVer の形でない（初回の Major 2 の直しが足りない） | 直した。semver.org の正規表現（SemVer 2.0.0）に替えた。数字だけの部分の先頭の 0、空の部分（`-beta..1`・終わりの `+`）は読めない印として、組み立てを止める。組み立ての情報の先頭の 0（`+001`）と、数字で始まる英数字（`-01a`）は、形のとおりなので通す |
| 1 | Minor 1 | S2c2-3 (c) の `src/mcp/` の触れない名前の一覧が、`global`・`globalThis` と `Buffer` の決まりを書いていない | 直した（設計書） |
| 2 | Minor 1 | 始める前に取り消した Run のテストが、まだ集めていない UART の出力を取ってしまう誤りと、検査より先に取り消しを見る誤りを見つけられない | テストを足した。出力が溜まったボードで取り消した Run を呼び、出力が残ること（次に集める側に渡ること）と、ボードが変わらないことを見る。取り消し済みでも、検査の誤り（プログラムが無い・ASCII でない・UART に入りきらない・過去の位置）がそのまま返ることを見る。製品のコードは正しかった |
| 2 | Minor 2 | 7 セグを、本物のボードで確かめていない（UART のビットは確かめている） | テストを足した。仕様の初めのポートと桁の数・セグメントのマスク 8 つを、4 桁のそれぞれに書き、その桁だけがその値になることを見る |
| 3 | Minor 1 | 順番を待つ間に取り消した `z80_run` のテストは、サーバーの直しを外しても通る（`z80_run` が自分でボードを変えずに返すので）。取り消した呼び出しに答えが来ないことも見ていない | テストを直した。ツールの関数が初めに呼ぶセッションの関数（`requireProgram`・`seekLatest`）が呼ばれていないことを 6 つのツールで見る。取り消した呼び出しの答えが、後の呼び出しの答えの後も来ないことを見る |
| 3 | Minor 2 | README の誤りの説明のテストが語の数だけを見るので、「`structuredContent` は無い」を「ある」に書き換えても通る | テストを直した。引数の形の誤りの文そのものが、段落の終わりにあることを日英で見る |

* 確かめ: 型・lint は 0。テストは 200 ファイル・8,031 件（1 件は飛ばす）。変異チェック 22 件をすべて検出（版の数字の先頭の 0 を通す・パッチだけ通す、前の版の印の先頭の 0 を通す・空の部分を通す・数字で始まる英数字を断る、空の組み立ての情報を通す・組み立ての情報の先頭の 0 を断る、取り消しで UART の出力を取る、取り消しを検査の前に見る 3 通り・UART の入力を入れた後に見る、順番が来たときに取り消しを見ない（`z80_run` の場合だけ・全部）、README の文 4 件、7 セグの初めのポート・桁の数・DP 2 件）。
* 取り消した呼び出しに答えを送らないのは SDK の動きで、`src/mcp/` のコードを変えても答えは出ない。テストは、SDK の版を上げたときに動きが変わったことに気づくためのもの。

**Codex の 2 回目の再レビュー**（2026-12-17。HEAD `a432b55`、対象は `880ecbd..HEAD` の 10 コミット。単位は同じ 3 つ）

1 回目の再レビューの 6 件は、すべて閉じたと判定された。3 つの単位とも Critical・Major は無し。新しい指摘は Minor 4 件で、製品のコードの直しは無い（設計書の文 2 件、テスト 2 件）。

| 単位 | 指摘 | 扱い |
| :--- | :--- | :--- |
| 1 | S2c2-6 の版の確かめの文が、組み立ての情報の先頭の 0（`+001`）も認めないと読める（コードとテストは認める。1 回目の再レビューへの対応で入れた文） | 直した（設計書）。認めないのは、版の 3 つの数字と前の版の印の数字だけの部分 |
| 1 | S2c2-5 (f) の `z80_load_program` の順が、コードと逆（設計書は「最新へ戻し、アセンブルし…」。コードは、検査に通ってから最新へ戻す。誤りのときに履歴を動かさない、正しい側） | 直した（設計書）。コードは変えない |
| 2 | 7 セグの桁の順を言葉で伝えるところ（仕様の `order` の文、ポートの名前の桁の番号）を逆にしても、テストが通る | テストを足した。`order` の文と、ポート 0x12〜0x15 の名前を、じかに書いて比べる |
| 3 | README の誤りの説明のテストが、段落でなく 1 行を見ているので、空行の無い次の行に逆の文を足しても通る | テストを直した。空行で区切った段落の全体を見る |

* 確かめ: 変異チェック 5 件をすべて検出（`order` の文を逆に、ポートの名前の桁の番号を逆に・1 から数える、README の日英で空行の無い次の行に逆の文を足す）。同じ段落の中で文の前に改行を入れるだけの書き換え（中身は同じ）は、通る（通るのが正しい）。
* レビューはここで終える。2 回続けて製品のコードに誤りが見つからず、残った指摘は文とテストの細部だった。

**利用者の答えと、実際のクライアントでの確かめ**（2026-12-17）

* `z80_step` の結果の大きさ（1,000 ステップで 1.2〜1.6 MB）: **今のまま**。上限（1,000 ステップ）も、結果の形も変えない。大きさの目安と、遠くへ進めるときは `z80_run` を使うことは、ツールの説明に書いてある。
* SDK の配布物の中にまとめて入っている 6 つの包みのライセンスの全文: **今のまま**（入れない）。組み立てた `third-party-licenses.md` と README には、名前・版・種類・出どころの一覧を書く（S2c2-6）。
* 実際のクライアントでの確かめ: 利用者の OK を受けて、Claude Code に登録して確かめた（README の書き方のとおり、`claude mcp add z80-lens -- node <組み立てたファイル>`。この作業フォルダーだけの設定）。
  * 登録の後、状態は「接続済み」。クライアントには 10 のツールが、設計の名前のとおりに出る。
  * 別の Claude Code（対話なしの実行）に、ツールだけを使う手順を渡した。仕様を読み、自分で書いたプログラム（LED に 0xA5、UART に「OK」、HALT）を読み込み、Run（7 ステップ、`halted`、UART の出力は「OK」）、状態（LED は 0xA5）、履歴を 1 つ戻る（位置 6／7）、Step（記録をなぞって HALT のステップ）、共有の URL（118 文字）まで、誤りなく進んだ。
  * 引数の形の誤り（`maxSteps: 0`）は、`isError` と英語の文（"Input validation error: …"）で返った（README と `SERVER_INSTRUCTIONS` の説明のとおり）。
  * 呼んだのは 10 のうち 7 つ（`z80_assemble`・`z80_input`・`z80_reset` は、この確かめでは呼んでいない。標準入出力の結合テストが 10 のすべてを呼ぶ）。

### S2c2-13. v1.4.0

Codex の初回レビューと 2 回の再レビューへの対応、実際のクライアントでの確かめの後、利用者が版を 1.4.0 にすることを決めた（2026-12-17。「Go」。要件の目標版）。

* `package.json`・`package-lock.json` の `version` を `1.4.0` にした（版を確かめるテストも）。機能を足した版なので、2 つ目の数を上げた。MCP のサーバーが名乗る版（`serverInfo.version`）は、組み立てのときに `package.json` から入るので、組み立て直すと 1.4.0 になる（標準入出力の結合テストが確かめる）。
* サイトの動きは、v1.3.0 から変わらない（MCP のサーバーはサイトに入れない。`check:dist` が確かめる。共有の URL の符号化は `src/share/` へ移しただけで、動きは同じ）。
* 注釈付きのタグ `v1.4.0` と、GitHub のリリースを作る。リリースの文は、前の版と同じく日本語と英語で書き、利用者が読んでから作る。push・タグ・リリースは、それぞれ利用者の承認の後。
* **公開**（2026-12-17）: 利用者の「Go」を受けて、`main` を push した（`880ecbd..5560c7d`。Stage 2c-2 の設計から版 1.4.0 までの 13 コミット）。push で走った `deploy.yml`（型検査・lint・テスト・ビルド・`dist` の確かめ・公開）は通り、公開したサイトは応答する（CSS のファイルの名前は、手元のビルドと同じ `index-rqMcn_Tp.css`）。その後、利用者がリリースの文（日本語と英語）を読んでから、`5560c7d` に注釈付きのタグ `v1.4.0` を付けて push し、リリース「v1.4.0 — ローカル MCP サーバー」を作った。
* 公開の前に手元で確かめたこと: 型検査・lint・ビルド・`check:dist`・`build:mcp` は問題なし。テストは 200 ファイルで、8,031 件が通り、1 件を飛ばす（合わせて 8,032 件。飛ばすのは、大文字と小文字を区別するファイルシステムだけで走るもの）。CI（Linux）では 8,027 件が通り、5 件を飛ばす（大文字と小文字を区別しないファイルシステムだけで走るもの。前の版と同じ）。
* 次の Gemini への引き継ぎで伝えること: SDK は、要件の文（`@modelcontextprotocol/sdk`）と違い、`@modelcontextprotocol/server` 2.5.0 と `zod` 4.6.7（S2c2-11 の 1 の答え）。`z80_step` の結果の大きさと、SDK の中にまとめて入っている包みのライセンスの全文は、今のまま（S2c2-12）。

## Stage 3a: 簡易 VRAM & キー入力

**状況: 実装完了（S3a-9 のステップ 0〜6）。Codex の初回レビューと 2 回の再レビューの指摘に対応した（S3a-12）。版は 1.5.0（S3a-13）。設計の合意は 2026-12-17（利用者が「Go」と答え、確認事項はすべて勧める案にした）。** 要件は、引き継ぎ `docs/gemini-handoff-stage3.md` への Gemini の答え（2026-12-17）。答えは要件書に「反映した」としていたが、届いたファイルには入っていなかったので、ステップ 0 で答えの文を入れた（Stage 2c-1・2c-2 と同じ）。S3a-9 のステップ 0 から実装し、1 ステップを 1 コミットにした。Codex のレビューの後、版を 1.5.0 にする（要件の目標版）。Stage 3b（CP/M モード）は、3a の完了と v1.5.0 の後に、別に設計する。

### S3a-1. 範囲

| # | 作るもの | 完了の条件 |
| :--- | :--- | :--- |
| 1 | キー入力のデバイス（core） | ポート `0x20` を読むと、押されているキーのビットが 1 の 8 ビットの値。書いても何も起きない。割り込みは無い。変化は履歴に届き、巻き戻すと当時のキーの状態に戻る |
| 2 | 画面（VRAM）の決まり（core） | 番地 `0xF000`–`0xF3FF` の RAM を、128 × 64 ドットの画面として読む決まり（定数と、座標から番地とビットを出す関数）。メモリの仕組みは変えない |
| 3 | 画面とキーのパネル（UI） | 開閉できるパネル。開くと、VRAM の中身を点で描き、キー（画面の上のボタンと、パネルにフォーカスがあるときのキーボード）を受ける。過去の位置では、その時点の画面を描き、キーは受けない |
| 4 | サンプル | VRAM とキーを使う、このプロジェクトのために作る小さなゲーム（アセンブリ）を 1 本 |
| 5 | MCP | `z80_get_board_spec` に画面とキーの仕様。`z80_input` でキーの状態を置ける。`z80_get_state` にキーの状態 |
| 6 | SDCC の BSP | 画面とキーのための小さな関数とマクロ。使う C のサンプルと、ビルド済みの `.ihx` |
| 7 | 案内 | ルートの README（英・日）と BSP の README に、画面とキーの説明 |

変える場所: `src/core/devices/`（キー入力・ポートの名前）、`src/core/board/`（ボードへの取り付け、画面の決まり）、`src/core/index.ts`、`src/explain/`（ポート 0x20 のデバイスの種類）、`src/ui/`（モデル・パネル・辞書・配置）、`src/roms/samples/`、`src/mcp/`、`bsp/sdcc/`、README、テスト。**変えない場所: `src/core/cpu/`（要件）、`src/core/bus/`、`src/core/history/`、`src/assembler/`、`src/loader/`、`src/share/`。** 標準のメモリの地図（ROM `0x0000`–`0x3FFF`、RAM `0x4000`–`0xFFFF`）も変えない。

### S3a-2. 今の作りとのつながり

* デバイスは共通の形（`Device`。ポートの番号・`read`・`write`・状態・変化の届け先）で、`Board` が I/O のバスに取り付け、履歴に渡す。DIP スイッチ（`DipSwitch`）が、人が動かす入力のデバイスの手本になる（`read` だけを持ち、値が変わると、戻し方とやり直し方を届ける）。
* 命令の実行の外で届いたデバイスの変化（人の入力）は、履歴のいちばん新しい記録の後ろに付く。巻き戻すと入力の前に戻り、進めると入力の後になる。記録が 1 つも無いときの入力は記録しない（それより前へは戻れない）。過去の位置での入力は、UI と MCP が受け付けない（P3-8 (a)）。
* `Board.reset()` は CPU・UART・LED・7 セグ・履歴を初期化し、メモリと DIP スイッチを残す。`loadProgram` はメモリを消してから置き、Reset する。
* RAM の使われ方: サンプルと BSP のスタックは `0xFFFF` から下へ伸びる。BSP の変数は `0x4000` から。Tiny BASIC は `0x4000`–`0x7FFF`（プログラム・変数・スタック）。**`0xF000`–`0xF3FF` を使っているものは無い**（スタックが `0xF400` まで伸びるには 3,072 バイトが要る）。
* ポート `0x20` は、今は予約（`PORT_RESERVED_KEYPAD`）。デバイスは無く、読むと `0xFF`。解説の層（`src/explain/`）は、このポートのデバイスの種類を `'reserved'` と返し、UI の辞書が「予約」と出す。MCP の仕様は `Reserved` と返す。
* UI は、ボードの状態の写し（`WorkbenchSnapshot`）を `requestAnimationFrame` の単位で作り直す。デバイスの状態は写しに入れ、メモリは、パネルが見えている範囲だけを `board.memory.peek` で読む（メモリのパネル・スタックのパネル）。開閉を覚えるのは、図（`z80-lens.flow`）だけ。
* サンプルは `src/roms/samples/` のデータ（id・題・説明・ソース・勧める速度）で、ブラウザの中でアセンブルする。今は 9 本と BASIC。サンプルのテストは、すべてを Node.js の上で走らせる。
* MCP の `z80_input` は、DIP スイッチ → UART の文字 → Break の順に入れる（過去の位置では誤り）。
* BSP のサンプル（`hello`・`counter`）は、`crt0.rel`・`z80lens.rel` とリンクする。SDCC のリンカは、渡した `.rel` を丸ごと入れるので、`z80lens.c` に関数を足すと、今のサンプルの `.ihx` も変わる。

### S3a-3. core

**(a) キー入力（`src/core/devices/key-input.ts`。新規）**

* `KeyInput` は `Device<KeyInputState>`。ポートは `0x20`（`PORT_KEY_INPUT`）。`read()` は今の値、`write` は持たない（CPU が書いても何も起きない。DIP スイッチと同じ）。
* ビットは、押されている間 1（要件）。並びは S3a-10 の 1 の答えで決める。勧める並び:

  | ビット | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
  | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
  | キー | 上 | 下 | 左 | 右 | A | B | C | D |
  | 定数 | `KEY_UP` | `KEY_DOWN` | `KEY_LEFT` | `KEY_RIGHT` | `KEY_A` | `KEY_B` | `KEY_C` | `KEY_D` |

* ホストの側の操作: `setValue(value)`（8 ビットをまとめて置く）、`setKey(bit, pressed)`（1 つを押す・離す）。値が変わったときだけ、変化（戻し方とやり直し方）を届ける。`getState()` は `{ value }`。
* `reset()` は構築時の値（0。何も押していない）に戻す。**ボードの Reset は呼ばない**（キーは人が押しているもの。DIP スイッチと同じ扱い。離し忘れは、UI がフォーカスを失ったときにすべて離すことで防ぐ。S3a-4 (c)）。
* 割り込みは出さない（要件）。INT の線は UART だけのまま。

**(b) ポートの名前（`src/core/devices/ports.ts`）**

* `PORT_RESERVED_KEYPAD` を `PORT_KEY_INPUT`（値は同じ `0x20`）に替える。予約のポートは無くなる。

**(c) 画面の決まり（`src/core/board/screen.ts`。新規）**

* 定数: `SCREEN_START = 0xF000`、`SCREEN_WIDTH = 128`、`SCREEN_HEIGHT = 64`、`SCREEN_BYTES_PER_ROW = 16`、`SCREEN_SIZE = 0x0400`（1,024 バイト）。
* 点 (x, y)（左上が (0, 0)）は、番地 `SCREEN_START + y × 16 + (x >> 3)` の、ビット `0x80 >> (x & 7)`（1 バイトが横 8 点、MSB が左。要件）。ビットが 1 なら点く。関数 `screenAddressOf(x, y)`・`screenMaskOf(x)` を置く（UI・MCP・テストが同じ決まりを使う）。
* **デバイスではない。** メモリの地図・`MappedMemory`・履歴は変えない。VRAM はふつうの RAM で、CPU の書き込みは今のまま履歴に入り、巻き戻すと画面も戻る（要件）。`loadProgram` はメモリを消すので、画面も消える。Reset は RAM を残すので、画面は残る（次のプログラムが消すまで）。

**(d) ボード（`src/core/board/board.ts`）**

* `readonly keys = new KeyInput()` を足し、I/O のバスに取り付け、履歴に渡すデバイスの並びに足す。`reset()`・`loadProgram()` はキーを変えない。
* `src/core/index.ts` から、`KeyInput`・キーの定数・`PORT_KEY_INPUT`・画面の定数と関数を出す。

**(e) 解説の層（`src/explain/state.ts` ほか）**

* ポート `0x20` のデバイスの種類を `'reserved'` から `'key-input'` に替える（`'reserved'` は無くなる）。解説のデータの形（MCP が返すもの）では、このポートの種類の名前だけが変わる。UI の辞書の「予約」を「キー入力」に替える。

### S3a-4. UI

**(a) モデル**

* `DeviceSnapshot` に `keys`（8 ビットの値）を足す（変わっていなければ、前の写しを使い回す。今の作りと同じ）。
* `Workbench`: `setKey(bit, pressed)` と `releaseAllKeys()`。連続実行中でも受ける。過去の位置では、ボードを変えない（DIP スイッチと同じ）。押すのは受けない。離すのは覚えておき、最新の位置に着いたとき（最新へ・Step・Run・読み込み・Reset のどれで着いても。写しを作り直す前）に離す。最新の位置では押されたままなので、覚えておかないと、戻ったときに押しっぱなしになる。履歴の中の当時の値は変えない（離したのは、最新の位置での出来事になる）。
* `src/ui/model/held-keys.ts`（新規。純粋なクラス `HeldKeys`）: 押している入力元（キーボードのキーの場所・ポインターの番号・ボタンの上の Space と Enter）ごとに、押しているキーを覚える。1 つのキーは、どれかの入力元が押している間、1 にする（(c)）。
* `src/ui/model/screen-view.ts`（新規。純粋な関数）: メモリの 1,024 バイトを写し取る（`readScreenBytes`）、前の写しと同じ中身かを比べる（`sameScreenBytes`。同じなら描き直さない）、RGBA の画素にする（`fillScreenRgba`）、点いている点を数える（`countLitPixels`）。キーボードのキーとビットの対応（`keyBitOf`。配列や IME によらないよう、キーの場所 `KeyboardEvent.code` で見る。Ctrl・⌘・Alt と一緒のキーは受けない）と、キーの表示（`keysOf`）もここに置く。
* `src/ui/browser-screen.ts`（新規）: パネルの開閉を `localStorage`（キー `z80-lens.screen`、値 `open`／`closed`）に覚える。図の `browser-flow.ts` と同じ形（読めなければ閉じている、書けなければ覚えない）。

**(b) パネル（`src/ui/panels/ScreenPanel.tsx`。新規）**

* 置く場所: デバイスの段（ターミナルと LED などの段）のすぐ下に、横いっぱいの 1 つの段として置く（S3a-10 の 3）。閉じているときは、見出し（開閉のボタンを兼ねる）と場所の表示だけの細い帯。**既定は閉じている。**

  ```text
  ┌ ▾ 画面とキー ───────────────────── 0xF000–0xF3FF・ポート 0x20 ┐
  │ ┌─────────────────────────────┐   [▲]            [A] [B]     │
  │ │      128 × 64 の画面         │   [◀] [▼] [▶]    [C] [D]     │
  │ │    （点を整数倍に広げる）     │   0x20 → 00（0000 0000）     │
  │ └─────────────────────────────┘   キーボード: 矢印・Z X C V   │
  └────────────────────────────────────────────────────────────┘
  ```

* 画面は `<canvas>`（128 × 64 の画素を、CSS で整数倍に広げる。にじませない）。広げる倍は、ページの幅に合わせて 2 倍・3 倍・4 倍（256・384・512 px）。枠線は幅に入れない（入れると中身が 2 px 狭くなり、点の大きさがそろわない）。色はテーマの色（点いている点は明るい色、消えている点は暗い灰色。純黒は使わない）。開いている間だけ、写しが変わるたびに VRAM を読み、中身が変わったときだけ描き直す。写しが変わるのは、連続実行では 1 フレームに 1 回（4 MHz でも、1 フレームに 1,024 バイト）と、キーの値が変わったとき（押した・離したごとに 1 回。値が変わらない出来事では読まない）。キーで読んだときは、画面の中身が同じなので、描き直さない。読む合図を画面とキーで分けることはしない（読むのは 1,024 バイトで、キーの出来事は 1 フレームに数回までなので、仕組みを増やすほどの重さが無い）。読み上げには、画面であること（「128 × 64 ドットの画面」）だけを伝える。
* 過去の位置では、その位置の VRAM を描く（メモリが履歴で戻るので、特別な仕組みは要らない）。

**(c) キー**

* 画面の上のボタン 8 つ: 押している間だけ、そのビットを 1 にする（ポインターを押す・離す・外れる・取り消し）。押したポインターを捕まえて、ボタンの外へ出ても離すまで受け続ける。捕まえられないとき（そのポインターがもう無い、など）も押すのは受け、そのときは、ボタンの外へ出たところで離す。離すのは、そのポインターが今このボタンのキーを押しているときだけ（同じ番号のポインターが、離した知らせの無いまま別のボタンを押した後に、前のボタンへ遅れて届いた知らせは、新しいキーを離さない）。ボタンには、押されているかを伝える（`aria-pressed`）。フォーカスのあるボタンは、`Space`・`Enter` でも、押している間だけ押せる（ふつうのボタンと同じキー。Ctrl・⌘・Alt と一緒のときは受けない）。ボタンからフォーカスが外れたら、その上で押していたキーを離す。
* キーボード: **パネルの中（画面とボタンの入った領域）にフォーカスがあるときだけ**受ける。矢印キーが上下左右、`Z`・`X`・`C`・`V` が A・B・C・D（S3a-10 の 1）。受けたキーは、ページのスクロールなどの既定の動きを止める。押しっぱなしの繰り返しは無視する。日本語入力などの変換中のキーは受けない（既定の動きも止めない）。押した後に変換が始まったキーは、離せば離れるが、既定の動きは止めない（ボタンの上の `Space`・`Enter` も同じ）。エディタとターミナルにフォーカスがあるときは、何も受けない（要件の「競合させない」）。
* **入力元ごとに覚える**（`HeldKeys`）: キーボードのキー（場所 `code`）、ポインター（番号 `pointerId`）、ボタンの上の `Space`・`Enter` を、別々の入力元として覚え、1 つのキーは、どれかの入力元が押している間、1 にする。キーボードの `Z` と画面の A のボタンを重ねて押して片方を離しても、同じボタンを 2 本の指で押して 1 本を離しても、押されたまま。離すのは、押したと覚えた入力元だけ: 離すときに Ctrl・⌘・Alt が押されていても離す（押したときと修飾キーの状態が違っても、押しっぱなしにしない）。覚えの無い入力元の「離した」（受けなかったキー、2 度目の知らせ）は、ほかの入力元のキーを離さない。
* ⌘（Windows キー）を押したら、キーボードで押していたキーを離す（macOS は、⌘ を押している間、ほかのキーを離した知らせを届けないことがある）。変換中でも離す（離すだけなので、変換のじゃまはしない）。ポインターで押しているキーは、そのまま。
* 離し忘れを防ぐ: 領域がフォーカスを失ったとき（領域の中での移動は除く）、ページが見えなくなったとき（`visibilitychange`）、パネルを閉じたときに、すべてのキーを離す（入力元の覚えも消す）。ウィンドウがフォーカスを失ったときは、領域がフォーカスを失う出来事として届く。
* 過去の位置では、ボタンを押せなくし、理由を出す（DIP スイッチと同じ文）。キーボードのキーも受けず、押したと覚えない。押したまま過去の位置へ動いて離したキーは、最新の位置に着いたときに離れる（(a) の `Workbench`）。
* 今あるキーボードの操作は、どれも場所ごと（エディタ・ターミナル・履歴の検索など）で、ページ全体のものは無い。パネルのキーも同じく、パネルの中だけで受ける。README の「キーボードの操作」の表に、行を足す。

**(d) 自動で開く**

* サンプルのデータに「画面を使う」の印（`usesScreen`）を足す。一覧からその印のあるサンプルを読み込んだとき、パネルを開く（要件）。自動で開いたことは覚えない（覚えるのは、利用者が自分で開閉したときだけ）。エディタの内容が失われるときの確かめでは、「読み込む」を押してから開く。
* URL の `?sample=star-catch` で開いたときも、同じサンプルの読み込みなので、パネルを開いて始める（`openStartup` の結果の `usesScreen` → `App` の `startupScreenOpen`。覚えない）。
* 共有 URL（`#code=`）や Intel HEX のプログラムが VRAM を使っていても、自動では開かない（利用者が開く）。

**(e) 文言**: 日英の辞書に、パネルの題・開閉・キーの名前・キーボードの案内・読み上げの文を足す。

### S3a-5. サンプル（`src/roms/samples/`）

* このプロジェクトのために新しく作るゲームを 1 本（S3a-10 の 2 の答えで中身を決める）。**実在のゲームの名前・キャラクター・絵・面の作りは写さない**（要件の「著作権クリーンなオリジナル」）。
* 勧める中身（「流れ星キャッチ」。id は `star-catch`）: 画面の下の受け皿を左右のキーで動かし、上から落ちてくる星を受ける。受けると得点（7 セグメントに出す）、落とすと残りの数（LED に出す）が減り、無くなると終わり。A で始める・やり直す。
* 学習用のサンプルなので、読める大きさにする（200 行ほどを目安）。絵は 8 × 8 の点の形を、横は 8 点の単位（バイトの境目）、縦は 1 点の単位で動かす（ビットをずらす処理を入れず、VRAM の番地の計算が見えるようにする）。星の出る位置は、足し算とシフトだけの擬似乱数。速さは、空回りのループで合わせる（勧める速度は 4 MHz）。割り込みは使わない。
* 決めた細部（ステップ 3）:
  * 始める前と終わった後は、画面の中央に星を 1 つ描いて A を待つ。待っているあいだ、乱数の種を進める（待った長さで、星の出る列が変わる）。乱数は「種 × 5 + 1」（256 通りを一巡する）で、列は上位 4 ビット。
  * 星の絵は、上の 1 行を空にする。1 点下に描くと、上に残る行が消えるので、落ちるあいだは消す処理が要らない（ちらつかない）。受け皿は、新しい場所に描いてから古いほうを消す（消えた瞬間が無い）。
  * 受け皿は、動いた後に 2 フレーム休む（3 フレームに 1 列）。軽く押すと 1 列、押し続けると端から端まで 45 フレームで、星が落ちる 48 フレームに間に合う（どの星も、すぐに動けば受けられる）。休んでいる 2 フレームは、キーを読まない。左右を一緒に押しているあいだは、動かない（端にいても動かず、休みにも入らない。初めに「両方なら戻る」を判定する）。
  * 1 フレームは、4 MHz で約 1/30 秒（待ちの値 40）。1 つ受けるごとに 1 ずつ速くなり、約 1/60 秒（値 20）で止まる。得点は BCD（`DAA`）で、7 セグメントの右の 2 桁。99 の次は 00。
  * 残りの数は LED 3 つ（`0x07` → `0x03` → `0x01` → `0x00`）。3 つめをのがすと終わりで、`START` へ飛ぶ（呼び出しの途中なので、そこでスタックを空にし直す）。得点は出したまま。
  * 変数は RAM の `0x4000`〜`0x4007`。機械語は 363 バイト、ソースは 235 行ほど（目安の 200 行より、絵と数字の表・説明のコメントの分だけ長い）。
* コメントは英語（今のサンプルと同じ）。題と説明は日英。`usesScreen` を付ける。

### S3a-6. MCP（`src/mcp/`）

| ツール | 変えること |
| :--- | :--- |
| `z80_get_board_spec` | ポートの一覧の `0x20` を、予約からキー入力に（読む: ビットが 1 の間、そのキーが押されている）。`keys`（ポートと、8 つのキーの名前とマスク）と `screen`（始めの番地・大きさ・幅・高さ・1 行のバイト数・ビットの並び・「ふつうの RAM で、`z80_get_state` のメモリで読める」こと）を足す |
| `z80_input` | 引数 `keys`（0〜255。押されているキーの値を置く。次に置くまで、そのまま）を足す。順は DIP スイッチ → キー → UART の文字 → Break。過去の位置では誤り（`past-position`）。どれも渡さないときの誤りの `argument` に `keys` を足す。結果に `keys`（置いた値か null） |
| `z80_get_state` | `devices.keys`（今の値） |
| `z80_reset`・`z80_load_program` | 動きは変えない（キーはそのまま）。説明の文に、キーも残ることを書く |

* VRAM の読み出しは、今の `z80_get_state` のメモリ（`0xF000` から 1,024 バイト。上限の 4,096 バイトに入る）で行う（要件）。画面を文字の絵にして返すツールは足さない。
* `z80_run` には `keys` の引数を足さない（要件は `z80_input`。キーを押して走らせて離すのは、`z80_input` → `z80_run` → `z80_input`）。
* 誤りの種類は増えない。

### S3a-7. SDCC の BSP（`bsp/sdcc/`）

* `z80lens.h`: `KEY_PORT`（`0x20`）、キーのマスク（`KEY_UP` など）、`key_read()`（マクロ）、画面の定数（`VRAM_START`・`VRAM_WIDTH`・`VRAM_HEIGHT`・`VRAM_BYTES_PER_ROW`）、`VRAM`（先頭を指すポインター）、関数の宣言。
* `z80lens_vram.c`（新規）: `vram_clear()`（画面を消す）、`vram_plot(x, y, on)`（1 点を点ける・消す。画面の外は何もしない）。**`z80lens.c` には足さない**（今のサンプルの `.ihx` を 1 バイトも変えないため。S3a-2）。`Makefile` は、画面を使うサンプルだけに `z80lens_vram.rel` をリンクする。
* サンプル `examples/sketch.c`（新規）: 矢印のキーで点を動かして線を描き、A で消す。ビルド済みの `sketch.ihx` と `sketch.noi` をリポジトリに入れる（S3a-10 の 4）。手元の SDCC 4.6.0 でビルドする（Stage 2c-1 と同じ版）。
* スタックは `0xFFFF` から下へ伸び、`0xF400` を越えると画面を壊す。README に書く。
* テスト: リポジトリの `sketch.ihx` を loader → `Board` で走らせ、キーを置いて VRAM の点を見る。`.noi` の番地で `vram_clear`・`vram_plot` を直接呼ぶ（Stage 2c-1 の関数のテストと同じ形）。`hello.ihx`・`counter.ihx` が変わっていないこと（今のテストが通ること）。

### S3a-8. テスト方針

| 対象 | 観点 |
| :--- | :--- |
| キー入力（core） | 読む・書いても変わらない・値の検査・1 つを押す／離す・変わらないときは変化を届けない・`reset()`。ボード: ポート `0x20` で読める、ボードの Reset と読み込みで変わらない、割り込みを出さない |
| 履歴 | キーを押してから進め、巻き戻すと当時の値、進めると後の値。プログラムが `IN A,(0x20)` で読んだ値が、なぞり直しても同じ。VRAM への書き込みが、巻き戻しで戻る |
| 画面の決まり | 四隅と境目の点の番地とビット。範囲の外 |
| 標準のモードの互換（要件の完了条件） | 今のサンプル 9 本・BASIC・BSP の 2 本・共有 URL・MCP のテストが、変えずに通る（ポート `0x20` を読む今のプログラムは無い。予約のポートを読むと `0xFF` だったのが `0x00` になる点だけが変わる） |
| UI のモデル | 写しの `keys`、過去の位置では押す操作を受けず、離す操作は最新の位置に着いたときに反映する（過去の位置の値は変えない）、入力元の覚え、点の並び（同じなら使い回す）、開閉を覚える |
| パネル | 閉じているときは描かない・読まない。開くと描く。ボタンを押している間だけビットが立つ。フォーカスがあるときだけキーボードを受ける。フォーカスを失うと離す。過去の位置。印のあるサンプルで開く。エディタ・ターミナルにフォーカスがあるときは受けない |
| サンプル | アセンブルできる。キーを決めた順に置いて走らせ、画面・得点・残りの数が決めたとおりになる（Node.js の上で）。履歴で巻き戻すと画面も戻る |
| MCP | 仕様の値が core の定数と同じ（本物のボードでも確かめる）。`z80_input` の `keys`（順・過去の位置・引数の形）。`z80_get_state`。標準入出力の結合テストに、キーと VRAM の 1 往復 |
| BSP | S3a-7 |
| README | 日英の見出し・表・コードが同じ（今のテスト）。ポートの表、サンプルの数、MCP のツールの表 |
| 性能 | パネルを開いたまま、4 MHz の連続実行で、前と同じ速さ（ブラウザで測る。約 4.00 M T-states/s） |

### S3a-9. 実装計画

| ステップ | 内容 | 主な場所 |
| :--- | :--- | :--- |
| 0 | 要件書に Gemini の答えを入れる（Stage 2c-2 の節の直し、4 節のメモリとポートの表、Stage 3 の節）。この設計の合意の結果（S3a-10 の答え）を入れる | `docs/requirements.md`、`docs/architecture.md`、（`CLAUDE.md`） |
| 1 | core: キー入力のデバイス、ポートの名前、画面の決まり、ボードへの取り付け。解説の層のポートの種類。単体テストと履歴のテスト | `src/core/`、`src/explain/`、`tests/core/` |
| 2 | UI: 写しとモデル、パネル（画面・ボタン・キーボード・開閉）、辞書、配置 | `src/ui/`、`tests/ui/` |
| 3 | サンプルのゲームと、自動で開く印。サンプルのテスト | `src/roms/samples/`、`tests/roms/` |
| 4 | MCP: 仕様・`z80_input`・`z80_get_state`・説明。テスト | `src/mcp/`、`tests/mcp/` |
| 5 | BSP: ヘッダ・`z80lens_vram.c`・`Makefile`・サンプル `sketch`（SDCC でビルド）・README。テスト | `bsp/sdcc/`、`tests/bsp/` |
| 6 | 仕上げ: ルートの README（英・日）、ブラウザでの確かめ（画面・キー・巻き戻し・4 MHz）、設計とコードの突き合わせ | README、`docs/architecture.md` |

各ステップで、型の検査・lint・テスト・ビルド・`check:dist`・`build:mcp` を通し、変異チェックで足したテストを確かめる。記録は S3a-11 に書く。

### S3a-10. 確認事項

1. **キーの並びと、キーボードの割り当て**（要件は「8 ビットの状態」まで）
   * 案 A（勧める）: ビット 0〜3 が上・下・左・右、ビット 4〜7 が A・B・C・D。キーボードは、矢印キーと `Z`・`X`・`C`・`V`。特定の機種の名前（Start・Select など）を使わない、このボードだけの並び。
   * 案 B: ビット 0〜3 が左・右・上・下（ほかは同じ）。
   * **答え**（2026-12-17）: 案 A。
2. **サンプルのゲームの中身**（要件は「オリジナルのミニゲーム（インベーダー風等）」）
   * 案 A（勧める）: 「流れ星キャッチ」（S3a-5）。落ちてくるものを受けるだけなので、200 行ほどで読める。
   * 案 B: 自機を左右に動かして、上から来る的を撃つゲーム（弾と当たりの判定が入り、400 行ほどになる見込み）。形・名前・面の作りは新しく作り、実在のゲームに似せない。
   * どちらでも、実在のゲームの名前・キャラクター・絵・面の作りは写さない。
   * **答え**（2026-12-17）: 案 A（流れ星キャッチ）。
3. **パネルの置き場所**
   * 案 A（勧める）: デバイスの段のすぐ下に、横いっぱいの段（S3a-4 (b)）。画面を大きく出せる。閉じているときは細い帯。
   * 案 B: LED・DIP スイッチ・7 セグメントの列の中（幅 22rem）。画面は 2 倍（256 × 128）まで。
   * **答え**（2026-12-17）: 案 A。
4. **BSP に C のサンプルを足すか**（要件は「薄いヘルパーを追記」）
   * 案 A（勧める）: 足す（`sketch`。ビルド済みの `.ihx`・`.noi` つき）。足した関数を、本物の SDCC が作ったコードでテストできる。手元の SDCC（4.6.0。入っている）でビルドする。
   * 案 B: 関数とマクロだけを足す（テストは、ヘッダの値が core の定数と同じことだけ）。
   * **答え**（2026-12-17）: 案 A（`sketch` を足す）。
5. **要件書に入れる文**: Gemini の答えの (a)（Stage 2c-2 の節の直し）は、入れる文でなく要点で書かれている。要件書の今の文（SDK の名前の 2 か所、「ツールの動作細部」）を、答えの要点のとおりに書き直して入れる。2.2 節の「16 進キーパッド（ポート `0x20` は予約のみ…）」と、4 節の表の `0x20` の行は、答えの (b) に合わせて書き直す（16 進キーパッドは対象外のまま、ポート `0x20` は Stage 3a のキー入力）。これでよいか。
   * **答え**（2026-12-17）: よい（ステップ 0 で入れた）。
6. **CLAUDE.md の構成図**: `devices/` の行（`UART (FIFO/Break), LED, DIP, 7-Seg`）に、キー入力を足すか（CLAUDE.md は利用者のファイルなので、聞く）。
   * **答え**（2026-12-17）: 足す（ステップ 0 で足した）。

設計の中で決めたこと（変えたければ言ってください）:

* ボードの Reset と読み込みは、キーを変えない（DIP スイッチと同じ）。離し忘れは、UI がフォーカスを失ったときに離して防ぐ。
* VRAM はデバイスにしない（定数と関数だけ）。読み込みで消え、Reset では残る（RAM の今の動き）。
* ポート `0x20` を読む値は、何も押していないとき `0x00`（予約だったときは `0xFF`）。解説の層の種類は `'reserved'` から `'key-input'` に。
* パネルは既定で閉じていて、開閉を覚える。印のあるサンプルを読み込むと開く（覚えない）。共有 URL と Intel HEX では自動で開かない。
* 開いている間だけ VRAM を読み、変わったときだけ描く。
* キーボードは、パネルにフォーカスがあるときだけ。
* MCP: `keys` は `z80_input` だけ（`z80_run` には足さない）。画面を返す専用のツールは足さない。
* BSP: 画面の関数は別のファイルにし、今のサンプルの `.ihx` を変えない。
* サンプルは 8 点の単位で横に動かす（読みやすさを優先）。

### S3a-11. 実装の記録

**ステップ 0: 要件と設計**（2026-12-17）

* `requirements.md`:
  * Stage 2c-2 の節（Gemini の答えの (a)。要点を今の文に入れた）: SDK の名前の 2 か所を `@modelcontextprotocol/server`（Apache-2.0）と `zod`（MIT）等（計 4 パッケージ）に。ライセンスの記載の場所（`dist-mcp/third-party-licenses.md` と README の一覧）。過去の位置からの Step・Run（記録をなぞり、最新に着いたら続ける）。誤りの 2 つの形。`z80_build_share_url` の `baseUrl`・`#code=`・サロゲートの項を足した。
  * 4 節（答えの (b)）: メモリの構成を「標準モード（既定）と CP/M モード」に。ポートの表の `0x20` の行をキー入力に替え、仮想ディスクの行（Stage 3b）を足した。表の下の「将来拡張」の文を、Stage 3a の VRAM の文に替えた。2.2 節の 16 進キーパッドの文を、対象外のまま・ポート `0x20` はキー入力、に直した（S3a-10 の 5）。
  * Stage 3 の節（答えの (c)）を、答えの文のまま、ロードマップの前に足した。
* `architecture.md`: 確認事項の答え（S3a-10）と、状態の行。
* `CLAUDE.md`: 構成図の `devices/` の行に、キー入力を足した（S3a-10 の 6）。

**ステップ 1: core のキー入力と画面の決まり**（2026-12-17）

* `src/core/devices/key-input.ts`（新規）: `KeyInput`（S3a-3 (a)）。`setValue`・`setKey`・`isPressed`・`reset`、キーの定数（`KEY_UP`〜`KEY_D`、`KEY_COUNT`）。
* `src/core/devices/ports.ts`: `PORT_RESERVED_KEYPAD` を `PORT_KEY_INPUT` に替えた。
* `src/core/board/screen.ts`（新規）: 画面の定数と `screenAddressOf`・`screenMaskOf`（画面の外は `RangeError`）。
* `src/core/board/board.ts`: `keys` を足し、バスに取り付け、履歴に渡す。`reset()`・`loadProgram()` はキーを変えない。`src/core/history/`・`src/core/bus/`・`src/core/cpu/` は変えていない。
* `src/explain/`: ポート `0x20` の種類を `'key-input'` に（`'reserved'` は無くなった）。UI の辞書の「予約」を「キー入力」に。
* `src/mcp/spec.ts`: ポートの一覧の `0x20` を、予約からキー入力に替えた（名前の付け替えで要る分だけ。`keys`・`screen` の仕様と `z80_input` はステップ 4）。
* テスト（新規 3 ファイル、41 件）: `tests/core/devices/key-input.test.ts`、`tests/core/board/screen.test.ts`、`tests/core/board/stage3a.test.ts`（ポート `0x20` で読める・書いても変わらない・`IN A,(0x20)`・Reset と読み込みで変わらない・割り込みを出さない、巻き戻すと当時のキーの状態・なぞり直しても読んだ値は当時のまま・連続実行の途中の変更、VRAM が巻き戻しで戻る・Reset で残り読み込みで消える）。今あるテストは、予約のポートの 4 か所を直した（何も無いポートの例を `0x21` に）。
* 確かめ: 変異チェック 21 件（キーの読み・押す・離す・変化の届け方・戻す・やり直す・値とキーの番号の検査・CPU からの書き込み・ビットの並び、ボードへの取り付け・履歴・Reset、画面の先頭・番地・ビットの向き・画面の外・高さ、解説の種類、ポートの番号）を、すべてテストが見つけた。型の検査・lint・ビルド（CSS は変わらない）・`check:dist`・`build:mcp` が通る。テストは 203 ファイル、8,072 件が通る（ほかに 1 件を飛ばす）。

**ステップ 2: UI（画面とキーのパネル）**（2026-12-17）

* `src/ui/model/screen-view.ts`（新規）: S3a-4 (a) の関数。色は、点いている点が `#50fa7b`（テーマの LED の色）、消えている点が `#21222c`（テーマの地の色。純黒ではない）。
* `src/ui/browser-screen.ts`（新規）: 開閉を `localStorage` の `z80-lens.screen` に覚える。
* `src/ui/model/device-view.ts`: 写しに `keys`。`src/ui/model/workbench.ts`: `setKey`・`releaseAllKeys`（過去の位置では何もしない。値が変わったときだけ知らせる）。このステップの時点の作りで、初回レビューの後に、過去の位置での「離す」を覚えて最新の位置で反映するように変えた（S3a-12、S3a-4 (a)）。
* `src/ui/panels/ScreenPanel.tsx`（新規）: 見出しのボタンで開閉。開いている間だけ、写しが変わるたびに VRAM を読み、中身が変わったときだけ canvas に描く（点の数を `data-lit-pixels` に出す）。ボタン 8 つ（ポインターを押す・離す・取り消し・外れる）と、領域の中でのキーボード。過去の位置では、ボタンを押せなくし、DIP スイッチと同じ文を出す。
* `src/ui/App.tsx`: デバイスの段とメモリの段の間に置く。閉じている間は、写しの番号を渡さない（パネルを描き直さない）。
* 辞書: `screen` の組（題・場所・読み上げ・方向の名前・キーの名前・キーボードの案内）。A〜D の文字は、どの言語でも同じなので、辞書ではなく `LETTER_KEYS` に置く。
* 設計からの違い: 画面の比べは「点の並びを作って比べる」ではなく、写したバイトのまま比べる（作るものが 1 つ減る）。キーの値の行は、LED・DIP スイッチと同じ形（`0x20 → 00（0000 0000）`）。
* テスト（新規 4 ファイル、50 件）: `tests/ui/model/screen-view.test.ts`、`tests/ui/browser-screen.test.ts`、`tests/ui/model/workbench-keys.test.ts`、`tests/ui/panels/screen-panel.test.tsx`（開閉と覚え、閉じている間は読まない、描く・描き直さない・巻き戻し・開き直し、ボタン、キーボード、領域の外のキー、フォーカスを失う・ページが見えなくなるで離す、過去の位置）。今あるテストは、写しの `keys` とパネルの題の 3 ファイルを直した。
* 確かめ: 変異チェック 69 件のうち 68 件を、テストが見つけた。残る 1 件（閉じているときの読み飛ばしの条件から `open` を外す）は、閉じている間は canvas が無いので、動きが変わらない（等価）。型の検査・lint・ビルド・`check:dist`・`build:mcp` が通る。サイトの CSS は、パネルのクラスの分だけ増えた（`index-C81QC6jB.css` 28.09 kB）。ソースやテストに書いた語を Tailwind がクラスとして拾うので、ウィンドウの出来事の名前などを足すときは、ビルドして CSS が増えていないかを見る（ページが見えなくなったかは `document.hidden` で見て、余計なクラスを作らない）。テストは 207 ファイル、8,122 件が通る（ほかに 1 件を飛ばす）。実際の見た目・キーボード・ポインターは、ステップ 6 でブラウザで確かめる。

**ステップ 3: サンプルのゲームと、自動で開く印**（2026-12-17）

* `src/roms/samples/star-catch.ts`（新規）: 「流れ星キャッチ」（S3a-5）。このプロジェクトのために書いた、落ちてくる星を受け皿で受けるだけのゲームで、実在のゲームの名前・キャラクター・絵・面の作りは使っていない。勧める速度は 4 MHz、`usesScreen` の印つき。一覧の最後（BASIC の前）に置いた。サンプルは 10 本になった。
* `src/roms/samples/types.ts`: `usesScreen`。`src/ui/panels/SampleSelect.tsx`: 印のあるサンプルを読み込むときに `onScreenSample` を呼ぶ。`src/ui/App.tsx`: 開く（覚えない）。`src/ui/url-share.ts`・`src/ui/main.tsx`: URL の `sample` で開いたときも開く（S3a-4 (d)。設計では「一覧から」だけだったのを、同じ読み込みなので合わせた）。
* README（英・日）: サンプルの数（README の検査が、一覧の数と合わせて見る）。ほかの節はステップ 6。
* テスト: `tests/roms/star-catch.test.ts`（新規、23 件。始める前、始める、星が落ちる・受ける・のがす、25 個を続けて受けたときの列・得点・速さ、受け皿の動きと端、動く途中で消えない、終わりとやり直し、4 MHz での 1 フレームの長さ、履歴）。待ちのループは 1 フレームに 1 万命令ほどあるので、時間を測るテストのほかは、待ちの入口で値を 1 に書き換えて縮める。`tests/ui/panels/screen-panel.test.tsx` に、自動で開く 6 件（選ぶと開く・覚えない・閉じたと覚えていても開く・ほかのサンプルでは開かない・確かめの後・起動の印・画面の上で A と左のキーで遊べる）。`tests/ui/url-startup.test.ts` に `usesScreen`。今あるテストは、サンプルの数・並び・勧める速度・組み立てた結果の書き留め（358 バイト）を直した。
* 確かめ: 変異チェック 91 件（ゲームの命令・定数・絵・表 79 件、印の配線 12 件）のうち 90 件を、テストが見つけた。残る 1 件（得点を `ADD A,1` でなく `INC A` で足す）は、直前の比べ（`CP (HL)` が等しい）でキャリーが 0 に決まっているので、動きが変わらない（等価。ソースは、前の命令によらない `ADD` のままにする）。型の検査・lint・ビルド（CSS は変わらない）・`check:dist`・`build:mcp` が通る。テストは 208 ファイル、8,179 件が通る（ほかに 1 件を飛ばす）。

**ステップ 4: MCP（キーと画面）**（2026-12-17）

* `src/mcp/spec.ts`: `keys`（ポート、8 つのキーのマスクと名前 `UP`・`DOWN`・`LEFT`・`RIGHT`・`A`〜`D`、注）と `screen`（`start`・`end`・`size`・`width`・`height`・`bytesPerRow`、ビットの向き、点の番地とマスクの式、注）を足した。値は core の定数から作る。ポートの一覧の `0x20` の文に「see keys」。Reset の文と、過去の位置の文に、キーを足した。メモリの注に、画面が RAM の一部であること。
* `src/mcp/tools/input.ts`・`schemas.ts`: `z80_input` の引数 `keys`（0〜255）。順は DIP スイッチ → キー → UART の文字 → Break。検査（プログラムの有無・過去の位置・文字・FIFO の空き）がすべて済んでから置く。どれも渡さないときの誤りの `argument` は `uartText, sendBreak, dipSwitch or keys`。結果に `keys`（置いた値か null）。
* `src/mcp/tools/get-state.ts`: `devices.keys`。`src/mcp/tools/index.ts`・`server.ts`: ツールの説明と案内の文（読み込み・Reset でキーが残る、画面は RAM の `0xF000`〜`0xF3FF`）。`z80_run` には `keys` を足していない（S3a-6）。誤りの種類は増えていない。
* README（英・日）: ツールの表の 4 行（仕様・Reset・状態・入力）。
* テスト: 仕様のキーと画面（値は要件の決まりをじかに書き、本物のボードで、仕様のポート・マスク・番地の式のとおりに動くことを見る）、`z80_input` の順（呼ばれた順を記録する）・置いたままになること・0 で離す・過去の位置・ほかの引数の誤りのときに置かないこと、`z80_get_state` のキーと画面の 1,024 バイト、読み込みと Reset で残ること、引数の形（0〜255、`z80_run` に無い）、順番を待つ間に取り消した `z80_input` がキーを変えないこと、標準入出力の結合テストに 1 往復（キーを置く → 走らせる → 画面をメモリとして読む → 仕様）。
* 確かめ: 変異チェック 33 件（仕様のマスク・名前・ポート・画面の値と文、`z80_input` の順・検査の前後・結果、`z80_get_state`、引数の形）を、すべてテストが見つけた。型の検査・lint・ビルド（CSS は変わらない）・`check:dist`・`build:mcp`（`z80-lens-mcp.mjs` 1,501.87 kB）が通る。テストは 208 ファイル、8,184 件が通る（ほかに 1 件を飛ばす）。

**ステップ 5: SDCC の BSP（キーと画面）**（2026-12-17）

* `bsp/sdcc/z80lens.h`: `KEY_PORT`（`0x20`）、キーのビット（`KEY_UP`〜`KEY_D`）、`key_read()`、画面の定数（`VRAM_START`・`VRAM_WIDTH`・`VRAM_HEIGHT`・`VRAM_BYTES_PER_ROW`・`VRAM_SIZE`）、`VRAM`（先頭を指すポインター）、`vram_clear`・`vram_plot` の宣言。
* `bsp/sdcc/z80lens_vram.c`（新規）: `vram_clear()` と `vram_plot(x, y, on)`（画面の外は何もしない）。`z80lens.c` には足していない。
* `bsp/sdcc/Makefile`: `VRAM_EXAMPLES`（今は `examples/sketch.ihx` だけ）に挙げたものだけに、`z80lens_vram.rel` をリンクする（その的だけの変数 `VRAM_REL`）。`make clean` は `z80lens_vram.asm` も消す。
* `bsp/sdcc/examples/sketch.c`（新規）と、ビルド済みの `sketch.ihx`・`sketch.noi`: 矢印のキーで点を動かして線を描き、A で画面を消す。押しているキーを LED に、点の位置を 7 セグ（左 2 桁が x、右 2 桁が y）に出す。手元の SDCC 4.6.0 でビルドした（Stage 2c-1 と同じ版）。作り直しても、同じバイト列になる。
* **`hello.ihx`・`counter.ihx`（と `.noi`）は、1 バイトも変わっていない**（ヘッダに宣言を足しただけ。作り直して確かめ、SHA-256 をテストに書き留めた）。
* `bsp/sdcc/README.md`・`README.ja.md`: メモリの表に画面の行、スタックが `0xF400` より下まで伸びると画面を書き換えること、ポートの表にキー、新しい節「画面とキー」（名前の表、`VRAM_EXAMPLES` への足し方）、サンプルの表、ライセンスの節のファイルの名前。
* `scripts/check-dist.mjs`: サイトに BSP が紛れ込んでいないかの目印に、新しい 4 つのファイルと、関数の名前（`vram_plot`・`vram_clear`）を足した（`sketch.c` は、そのままの文字が長く続くところが無いので、文字として入ったときは関数の名前で見つける）。
* テスト: `tests/bsp/vram.test.ts`（新規、82 件）。`sketch.ihx` を loader → `Board` で走らせる（RAM をでたらめな値で埋めてから。始めに画面を消して中央に点、キーごとの動きと線、斜め、端で止まる、A で消す、B〜D では何も起きない、1 周の長さ）。`.noi` の番地で `vram_clear`・`vram_plot` を直接呼ぶ（戻り先とスタックを変えた 2 組で。四隅・バイトの境目・同じバイトのほかの点・消す・`on` が 1 でない値・画面の外ではメモリのどこも変えない。3 つ目の引数は、SDCC の規約どおりスタックで渡し、呼ばれた側が片付けることも見る）。`tests/bsp/files.test.ts` に、ヘッダの値が core の定数と同じこと・`Makefile` の決まり・README の名前。
* 確かめ: 変異チェック 40 件（C のソースとヘッダと `Makefile` の 33 件は、1 件ごとに SDCC で作り直してからテストを走らせた。`check-dist` の目印の 7 件）を、すべてテストが見つけた。変異の後に作り直したファイルは、元と同じ。型の検査・lint・ビルド（CSS は変わらない）・`check:dist`・`build:mcp` が通る。テストは 209 ファイル、8,275 件が通る（ほかに 1 件を飛ばす）。

**ステップ 6: 仕上げ**（2026-12-17）

* ルートの README（英・日）: ボードの表にキー（ポート `0x20`）と画面（RAM の `0xF000`〜`0xF3FF`）の行、機能の一覧に「画面とキー」、キーボードの操作の表に 2 行（矢印キーと `Z`・`X`・`C`・`V`。パネルにフォーカスがあるとき）、BSP の文（キーと画面、サンプル 3 本）。
* 設計とコードの突き合わせ: S3a-4 (b) の図と文を、作ったもの（見出しが開閉のボタン、右に場所の表示、キーの値の行の形、広げる倍）に合わせた。ステップ 5 の記録のテストの数（82 件）を直した。状態の行を「実装完了」にした。
* 実際のブラウザ（Chrome。ビルドしたサイトを手元で配って開いた。窓の幅は 1,680 px）:
  * 開閉: 初めは閉じていて、画面もボタンも無い。一覧から「流れ星キャッチ」を選ぶと、パネルが開き、速度が 4 MHz になる。このとき `localStorage` には何も書かれない。見出しを押して閉じると `z80-lens.screen` が `closed`、開くと `open` になり、開いたと覚えた後に読み込み直すと、開いて始まる。
  * 画面: Run すると、始める前の星（25 点）が出る。A のボタンを押すと、得点 `00` が 7 セグメントに出て、受け皿が描かれ、星が落ち始める。星は 33 ミリ秒ごとに 1 点ずつ落ちる（S3a-5 の「約 1/30 秒」のとおり）。色はテーマの緑と暗い灰色で、点はにじまない。
  * キー: キーボードの `Z` で値の行が `0x20 → 10（0001 0000）` になり、離すと `00` に戻る。左の矢印は `04`、右は `08`。矢印キーを押しても、ページは動かない。押し続ける長さを変えて試すと、100 ミリ秒で受け皿が 1 列、500 ミリ秒で 5 列、50 ミリ秒と 30 ミリ秒でも 1 列動いた（3 フレームに 1 列。S3a-5 のとおり）。
  * **短い押しは、プログラムが見逃すことがある。** 操作の道具が出すキーは、押すと離すが 1 ミリ秒より短く、ポートの値は変わる（値の行に出る）が、ゲームは動かなかった。ゲームがポートを読むのは、受け皿が動けるフレームに 1 回で、動いた直後の 2 フレームは読まない。初めの速さ（4 MHz、待ちの値 40）では、1 フレームは約 34 ミリ秒（134,723 T ステート = 33.68 ミリ秒）なので、止まっているときは約 34 ミリ秒ごとに読み、動き続けているときは約 100 ミリ秒ごとに読む。星を受けて速くなると、この間隔も縮む（いちばん速い待ちの値 20 で、約 17 ミリ秒と約 51 ミリ秒）。読むのと読むのの間に押して離したキーは、長さによらず見逃す: 止まっているときでも 34 ミリ秒より短い押しは見逃すことがあり、動いた直後は、約 67 ミリ秒の押しでも見逃すことがある。ポーリングで読む作り（要件）の性質で、本物のボードと同じ。押した印を覚えておく仕組み（ラッチ）は、要件に無いので足していない。
  * 巻き戻し: Pause して Step Back を押すと、8 つのボタンが押せなくなり、「過去を表示中です。最新へ戻ると入力できます。」が出る。この間は、キーボードのキーでも値は変わらない。履歴の位置を 10,000 命令前へ動かすと、星が 1 点上にある画面になる。位置を挟んで調べると、8,165 と 8,166 の間で、星の絵の最後の行が書かれる（39 点 → 43 点）。「最新へ」で、止めたときの画面に戻り、ボタンも押せるようになる。
  * 速さ: パネルを開いたまま、4 MHz の連続実行で 4.00 M T-states/s（ゲーム中は 385 k inst/s ほど）。
  * 英語の表示: 題「Screen and keys」、案内「Keyboard (while this panel has focus): arrow keys, Z X C V = A B C D」（1 回目の再レビューの後に、ボタンの上の Space・Enter の文を足した。S3a-12）、ボタンの読み上げ（「Up key (bit 0)」など）、画面の読み上げ（「128 × 64 dot screen (RAM 0xF000–0xF3FF)」）。
  * コンソールに誤りや警告は出ない。横のはみ出しも無い。確かめで作った `localStorage` のキー（`z80-lens.screen`・`z80-lens.lang`）は消し、開いたタブは閉じ、手元のサーバーは止めた。
* ブラウザで見つけて直したこと: 画面の `<canvas>` は、枠線を幅に入れる指定のままだったので、4 倍のとき中身が 510 × 254 px で、点の大きさがそろっていなかった（128 列のうち数列が 1 画素細い）。枠線を幅に入れない指定を足し、中身がちょうど 512 × 256 px になることを、ブラウザで確かめた。テストに 1 件を足した（`tests/ui/panels/screen-panel.test.tsx`）。この分だけ、サイトの CSS が変わった（`index-Rfdu4-Oh.css` 28.12 kB）。
* 確かめ: 型の検査・lint・ビルド・`check:dist`（9 ファイル）・`build:mcp`（`z80-lens-mcp.mjs` 1,501.87 kB）が通る。テストは 209 ファイル、8,276 件が通る（ほかに 1 件を飛ばす）。足したテストは、指定を外す変異で落ちることを確かめた。

### S3a-12. Codex のレビューへの対応

**Codex の初回レビュー**（2026-12-17。HEAD `14aa849`、対象は `86e2e6a..14aa849` の 8 コミット。3 つの単位: 1 = core と UI のパネル、2 = サンプルのゲーム・自動で開く印・MCP、3 = BSP・`check:dist`・文書）

指摘は延べ 23 件（Critical 1・Major 9・Minor 13）で、重なりを除くと 19 件。core のデバイスと履歴、画面の決まり、MCP の動き、BSP の関数とビルド済みのファイル、今までのサンプル・BASIC・BSP の 2 本の回帰は「指摘なし」だった。取り込む基準は S2c1-12 のとおり（製品のコードの誤りと、今の `src/` での見逃しを取り込む）。

| # | 指摘（単位と番号） | 中身 | 扱い |
| :--- | :--- | :--- | :--- |
| 1 | 単位 1 の C-1、単位 3 の M-1 | `Z` を押したまま Ctrl・⌘・Alt を押して `Z` を離すと、押されたまま残る（離すときにも、修飾キーがあれば受けない判定をしていた） | 直した。押したと覚えたキーは、修飾キーによらず離す（S3a-4 (c)）。⌘ を押したときは、キーボードのキーを先に離す |
| 2 | 単位 1 の M-1、単位 3 の M-2 | キーボードの `Z` と画面の A のボタンを重ねて押し、片方を離すと、両方が離れる。同じボタンを 2 本の指で押したときも同じ | 直した。入力元ごとに覚える `HeldKeys`（`src/ui/model/held-keys.ts`）を作り、どれかが押している間はビットを 1 にする |
| 3 | 単位 1 の M-2 | 押したまま過去の位置へ動いて離すと、最新へ戻ったときに押されたまま残る（過去の位置での「離す」を捨てていた） | 直した。`Workbench` が覚え、最新の位置に着いたときに離す（S3a-4 (a)）。履歴の中の当時の値は変えない |
| 4 | 単位 1 の M-3 | 日本語入力などの変換中のキーも受けていた | 直した。変換中のキーは受けず、既定の動きも止めない |
| 5 | 単位 1 の M-4 | ボタンに Tab でフォーカスを置いても、Space・Enter で押せない | 直した。押している間だけ押せる（利用者の答え: 押せるようにする）。README のキーボードの表に 1 行を足した |
| 6 | 単位 1 の M-5 | 連続実行中にキーを押す・離すと、そのたびに VRAM の 1,024 バイトを読む（設計の「1 フレームに 1 回」と合わない） | コードは変えず、設計の文を直した（利用者の答え）。読むのは、連続実行のフレームごとと、キーの値が変わったときに 1 回ずつ（S3a-4 (b)）。上限を見るテストを足した |
| 7 | 単位 2 の M-1 | 「流れ星キャッチ」で左右を一緒に押すと、端にいる受け皿だけが内側へ 1 列動き、2 フレーム休む（左と右を、動く前の列で別々に判定していた） | 直した。`MOVE1` の初めに 3 命令（`AND 0x0C`・`CP 0x0C`・`RET Z`）を足し、両方なら動かない。機械語は 358 → 363 バイトで、書き留めた SHA-256 を直した |
| 8 | 単位 3 の M-3 | BSP の「B・C・D では何も起きない」のテストが、線の無い画面で見ていて、B で画面を消す誤りを通す | テストを直した。線を引いてから、B・C・D を 1 つずつ押して、画面の全体が変わらないことを見る |
| 9 | 単位 1 の m-1 | キーの繰り返しを無視する処理を消しても、テストが通る | テストを足した（すべて離した後の、繰り返しだけの知らせでは押されない） |
| 10 | 単位 1 の m-2 | 連続実行の区切りの直後の `IN` と、なぞり直しを見ていない | テストを足した（区切りで変えたキーを、すぐ次の `IN` が読む。戻してなぞると、同じ命令から見える。記録は増えない） |
| 11 | 単位 1 の m-3 | 整数倍のテストが、幅の指定を見ていない | テストを足した（2・3・4 倍の 3 つの幅の指定） |
| 12 | 単位 1 の m-4、単位 3 の m-3・m-5 | 設計書の Stage 3a の節の先頭が「実装中」のまま。README の「閉じた状態で始まり」が、開閉を覚えることを書いていない | 文を直した |
| 13 | 単位 2 の m-1 | ステップ 6 の記録の「50 ミリ秒より長ければ受ける」が不正確（動いた直後の 2 フレームは、キーを読まない） | 記録の文を直した（S3a-11 のステップ 6、S3a-5） |
| 14 | 単位 2 の m-2 | 履歴のテストが、得点と LED の変わらない 3 フレームしか見ていない | テストを足した（星が着くところをまたぐ。受ける: 得点 09 → 10、のがす: LED `0x07` → `0x03`。巻き戻し・進め直し・1 命令ずつのなぞり直し） |
| 15 | 単位 2 の m-3 | 受け皿の描く途中を調べるテストのループに、命令の数の上限が無い | 上限（10,000 命令）を置き、着いた番地を確かめる |
| 16 | 単位 2 の m-4 | MCP の `keys` の注が、「`keys: 0` を送るまで、前のビットが残る」とも読める | 文を直した（値の全体を置き換える。渡さなかったビットは離れる） |
| 17 | 単位 3 の m-1 | スタックの検査が、最後の位置だけを見ている | テストを直した（どの命令の後でも見た、いちばん深い位置。`0xFFF6`） |
| 18 | 単位 3 の m-2 | 「128 個のすべての点」というテストが、3 点おきの 43 点しか見ていない | 名前を中身に合わせ、128 個を 1 つずつ点けて消すテストと、1 列の 64 個のテストを足した |
| 19 | 単位 3 の m-4 | 要件書の Stage 2c-2 の節の、`src/mcp/` が import してよい層の一覧（初めのほう）に `src/share/index.ts` が無い（補足の項にはある） | 要件書に足した（利用者の答え。次の引き継ぎで Gemini に伝える） |

直しの中で決めたこと:

* **入力元の名前**: キーボードは `key:` とキーの場所、ポインターは `pointer:` と番号、ボタンの上のキーは `button:` とビットの番号とキーの場所。離した知らせが届かないまま、同じ入力元が別のキーを押したら、前のキーは離す（1 つのポインターが、2 つのボタンを押していることは無い）。
* **過去の位置での押す**: 受けないし、押したと覚えない（最新へ戻ってから離しても、ほかの入力元のキーを離さない）。過去の位置での「離す」は、キーの番号が 0〜7 のときだけ覚える（そのほかは、今までどおり何もしない）。
* **最新に着いたときに離す場所**: `Workbench` の、写しを作り直すところ（`publish`）の初め。位置を動かす操作は、どれもここを通る。連続実行で過去からなぞって最新に着いたときは、そのフレームの終わりに離れる（キーの出来事は、いつもフレームの合間に届くので、同じ細かさ）。
* **ゲームの左右の同時押し**: ほかのキー（上・下・A〜D）が一緒でも、左右が両方なら動かない。

対応の確かめの中で見つけて直したこと（Codex の指摘には無い）:

* **ポインターを捕まえる処理が失敗すると、ボタンが押せない**: ブラウザでの確かめで、作った出来事（そのポインターが実際には無い）を送ると、`setPointerCapture` が例外を出し、キーを押す処理まで進まなかった。ふつうのマウスや指では起きないが、補助の道具などが出来事を作って送るときに起きる。失敗しても押すのは受け、そのときは、ボタンの外へ出たところで離すようにした（S3a-4 (c)）。

確かめ（初回レビューへの対応）:

* テスト: 新しいファイル `tests/ui/model/held-keys.test.ts`（9 件）。`tests/ui/panels/screen-panel.test.tsx` に、入力元の組（後から押した修飾キー、⌘、重ね押しの両方の順、受けなかったキー、2 本の指、繰り返し、変換中、Space・Enter・テンキーの Enter、ボタンからのフォーカスの移動、過去の位置で離す・閉じる、過去の位置での押す、すべて離したときの覚え、捕まえの失敗、読む回数）と、幅の指定。`tests/ui/model/workbench-keys.test.ts` に、過去の位置で離したキーが、最新に着く 7 つの道（最新へ・スライダー・Step・Run・Reset・読み込み（アセンブルと Intel HEX）・記録を切る）のどれでも離れること。`tests/roms/star-catch.test.ts` に、両端での左右の同時押しと、星が着くところをまたぐ履歴。`tests/core/board/stage3a.test.ts` に、区切りの直後の `IN`。`tests/bsp/vram.test.ts` に、線を引いてからの B・C・D、スタックのいちばん深い位置、1 行の 128 点と 1 列の 64 点。今あるテストは、2 つのボタンを押すところを、指ごとに違うポインターの番号にした（同じ番号で 2 つのボタンを押すと、前のキーが離れるようになったため）。
* 変異チェック: UI とゲームの 90 件（入力元の覚え 18、パネル 49、`Workbench` 16、ゲーム 7）のうち 89 件を、テストが見つけた。初めは 76/86 で、残った 10 件のうち 9 件は、テストを足して見つけた（過去の位置での押す、すべて離したときの覚え、2 つを順に離す、番号の検査（シフトの数が回る番号を選ぶ）、ほかのキーと一緒の左右）。残る 1 件（覚えの無い入力元の「離す」で、ビット 0 を離そうとする）は、ボードのビットが、いつも覚えている入力元のビットに含まれるので、動きが変わらない（等価）。BSP の 8 件（B・C・D でも消す、B で動く、待ちがスタックを深く使う、1 点だけ打たない・消さない）は、1 件ごとに SDCC で作り直して走らせ、足したテストがすべて見つけた。作り直した後のファイルは、元と同じ。
* 実際のブラウザ（Chrome。ビルドしたサイトを手元で配って開いた）: `Z` を押してから Ctrl を押して `Z` を離すと `00` に戻る。`Z` と A のボタンを重ねて、どちらを先に離しても、もう片方が残っているあいだは `10`。同じボタンを 2 つのポインターで押して 1 つを離すと `80` のまま、もう 1 つを離すと `00`。⌘ を押すと、押していた矢印のキーが離れる。変換中のキーは受けない。フォーカスを置いた A のボタンで、本物の Space と Enter を押すと `10` → `00`（ページは動かない）。A のボタンを押したまま外へ引きずって離すと、離したところで `00` になる。`V` を押して 1 命令進め、1 つ戻して離すと、その位置では `80` のまま、「最新へ」で `00` になり、もう一度戻すと `80`（当時の値は変わっていない）。コンソールに誤りは出ない。確かめで作った `localStorage` のキーは消し、タブは閉じ、手元のサーバーは止めた。
* 型の検査・lint・ビルド（CSS は `index-Rfdu4-Oh.css` 28.12 kB のまま）・`check:dist`・`build:mcp`（`z80-lens-mcp.mjs` 1,501.93 kB。`keys` の注の文の分だけ増えた）が通る。テストは 210 ファイル、8,330 件が通る（ほかに 1 件を飛ばす）。

**Codex の 1 回目の再レビュー**（2026-12-18。HEAD `42caa03`、対象は `14aa849..42caa03`。単位は初回と同じ 3 つ）

初回の 19 件は、すべて対応済みと確かめられた（Critical は 0 件）。新しい指摘は延べ 9 件（Major 3・Minor 6）で、重なりを除くと 7 件。ゲーム（受け皿の全 16 列 × キーの全 256 値の 4,096 通りで、動きの食い違いが無い。相対ジャンプ 13 個は無事）、BSP の足したテスト（Codex が入れた 10 種類の誤りをすべて見つけた）、過去の位置で離したキーを反映する場所（最新へ着く 9 つの道のすべて）、S3a-12 の数字（19 行、テストの数、変異の数）は「指摘なし」だった。

| # | 指摘（単位と番号） | 中身 | 扱い |
| :--- | :--- | :--- | :--- |
| 1 | 単位 1 の M-1 | 同じ番号のポインターが、離した知らせの無いまま別のボタンを押した後、前のボタンへ遅れて届いた知らせ（捕まえが外れた・外へ出た）が、新しいキーを離す（`01` → `02` → 前のボタンの知らせで `00`） | 直した。`HeldKeys.releaseIfHolding`（その入力元が今押しているキーを名指しして離す）を足し、ボタンの 4 つの知らせ（離した・取り消し・捕まえが外れた・外へ出た）は、ボタンのキーの番号を渡して離す（S3a-4 (c)） |
| 2 | 単位 1 の M-2 の前半、単位 3 の M-1 | 変換中かの判定が ⌘ の処理より先にあり、変換中に ⌘ を押しても、キーボードのキーが離れない | 直した。⌘ の処理を先にする（変換中の新しい押しは、今までどおり受けない） |
| 3 | 単位 1 の M-2 の後半、単位 3 の m-1 | 押した後に変換が始まると、離すときに既定の動きを止める（設計の「変換中は止めない」と合わない）。ボタンの上の Space・Enter も同じ。キーは正しく離れる | 直した。離すのはそのまま行い、既定の動きを止めるのは、変換中でないときだけ |
| 4 | 単位 1 の m-1 | Run のテストが Pause の後だけを見ていて、「最新に着いたフレームで離す」を押さえていない | テストを直した（フレームを 1 つずつ進め、最新に着いた直後、Pause の前に、ボードと写しの値を見る） |
| 5 | 単位 1 の m-2 | ポインターを捕まえるテストの名前が、確かめている中身（捕まえる呼び出し）より大きい | 名前を中身に合わせた。外へ出た後の動きは、ブラウザで確かめる（初回の対応の記録） |
| 6 | 単位 2 の m-1、単位 3 の m-3 | ステップ 6 の記録の「33 ミリ秒より長い押しを受ける」は成り立たない（1 フレームは 33.68 ミリ秒で、読むのと読むのの間に収まる押しは見逃す）。速くなると間隔が縮むことも書いていない | 記録の文を直した（S3a-11 のステップ 6） |
| 7 | 単位 3 の m-2 | S3a-8 のテストの表と、S3a-11 のステップ 2 に、「過去の位置では何もしない」が残っている | 文を直した（S3a-8 は今の動きに。ステップ 2 は当時の記録なので、後で変えたことを添えた） |

利用者と決めたこと（2026-12-18。「Go」。どちらも勧めた案）:

* **ボタンの上の Space・Enter の案内を、パネルの中にも出す**（Codex の勧め。必ず直すものではない、としていた）: 案内の行に「ボタンの上では Space か Enter（押している間）」（英語は「On a focused key button, hold Space or Enter.」）を足した。README にしか書いていなかったので、Tab で操作する人が気づけなかった。
* **連続実行で過去からなぞって最新に着いたフレームは、今のまま**（指摘ではなく、初回の対応で決めたことの帰結として挙げられた）。下の「知っている限界」に書く。

知っている限界:

* **過去の位置で離して、そのまま Run したとき、最新に着いたフレームの中で新しく実行した `IN` は、離す前の値を読むことがある。** 離すのは、最新に着いたフレームの終わり（写しを作り直すところ）なので、同じフレームの中で、なぞり直しに続けて実行した命令は、まだ押されている値を見る（4 MHz で、画面の更新が毎秒 60 回のとき、1 フレームに約 66,000 T ステート。実行する量は、フレームの間の時間で決まるので、毎秒 120 回の画面では約半分になる。Run を始めた初めのフレームは 1 命令だけ進む）。次のフレームからは、離れた値を読む。Codex が短いプログラム（`NOP`・`NOP`・`IN A,(0x20)`・`OUT (0x10),A`・`HALT`）で確かめ、LED に `0x10` が残った。命令の境目で離すには、`src/core/board/` の連続実行に、なぞり直しと新しい実行の境目で止まる仕組みが要る。押したまま過去へ動いて離し、そのまま Run するという狭い場面のために core を変えることはしない（「最新へ」・Step・スライダーで着いたときは、次の命令の前に離れる）。

確かめ（1 回目の再レビューへの対応）:

* テスト: `tests/ui/panels/screen-panel.test.tsx` に 4 件（前のボタンへ遅れて届いた 4 種類の知らせ、変換中の ⌘、押した後に変換が始まったキーを離す（領域とボタンの上）、案内の文）。`tests/ui/model/held-keys.test.ts` に 1 件（名指しして離す）。`tests/ui/model/workbench-keys.test.ts` の Run のテストを直した（件数は同じ）。
* 変異チェック: 29 件（入力元の覚え 5、パネル 21（ポインターを離す処理 3、4 つの知らせのそれぞれで「ボタンを確かめない」と「受けない」の 8、⌘ と変換中の順 3、領域の離す 4、ボタンの上の離す 3）、案内の文 1、`Workbench` 2（実行中は離さず Pause で離す、写しを作った後に離す））を、テストがすべて見つけた。前の作りに戻す変異（ボタンを確かめずに離す、変換中の判定が先、変換中でも既定の動きを止める）も入っている。
* 実際のブラウザ（Chrome。ビルドしたサイトを手元で配って開いた。読み込んだのは新しい `index-DJbMGHRN.js`）: 作った出来事で、番号 4 のポインターが上のボタン（`01`）→ 下のボタン（`02`）と押した後、上のボタンへの「捕まえが外れた」「外へ出た」「離した」のどれでも `02` のまま、下のボタンで離すと `00`。`Z`（`10`）と D のボタン（`90`）を押して、変換中の ⌘ を送ると `80`（キーボードのキーだけが離れる）。`Z` を押してから、変換中の「離した」を送ると `00` になり、既定の動きは止まらない（ボタンの上の Space も同じ）。ふつうの「離した」は、今までどおり既定の動きを止める。変換中の新しい押しは受けない。本物のクリックで A のボタンを押すと、値の行が `10` → `00` と変わる。案内は、日本語・英語とも Space・Enter の文が出て、日本語は 1 行に収まる。コンソールに誤りは出ない。確かめで作った `localStorage` のキーは消し、タブは閉じ、手元のサーバーは止めた。
* 型の検査・lint・ビルド（CSS は `index-Rfdu4-Oh.css` 28.12 kB のまま）・`check:dist`・`build:mcp`（`z80-lens-mcp.mjs` 1,501.93 kB のまま）が通る。テストは 210 ファイル、8,335 件が通る（ほかに 1 件を飛ばす）。

**Codex の 2 回目の再レビュー**（2026-12-18。HEAD `f884956`、対象は `42caa03..f884956`。差分が小さいので、2 つの単位にした: 1 = キーの処理の直しとテスト、2 = 文書の整合）

1 回目の再レビューの 7 件は、すべて対応済みと確かめられた。**製品のコードへの指摘は 0 件**（Critical 0・Major 0）。新しい指摘は Minor 3 件で、テストの見方が 2 件、設計書の文が 1 件。ポインターを離す処理（捕まえの成功・失敗・途中で外れる、2 本の指、キーボードとの重ね押し、同じ番号での置き換えで、離れなくなる道が無い）、変換中の ⌘ と離す処理、キーを読む間隔の 4 つの数字（Codex がゲームを走らせて測った値と合う）、「知っている限界」の再現（Run で着いたときだけ LED に `0x10` が残る）、記録の数字は「指摘なし」だった。

| # | 指摘（単位と番号） | 中身 | 扱い |
| :--- | :--- | :--- | :--- |
| 1 | 単位 1 の m-1 | ⌘ のテストが、領域のキーとポインターの組み合わせしか見ていない。⌘ でボタンの上の Space・Enter を離さなくなっても、パネルのテストが通る | テストを足した（領域のキー・ボタンの上のキー・ポインターを一緒に押して ⌘。Space・Enter・テンキーの Enter のそれぞれで、ふつうの ⌘ と変換中の ⌘） |
| 2 | 単位 1 の m-2 | 案内の文のテストが日本語だけを見ている。英語の文だけを前に戻しても通る | テストを足した（英語の表示で、Space・Enter と、押している間のことが出る）。日本語のテストにも、「押している間」を足した |
| 3 | 単位 2 の m-1 | 「知っている限界」の「4 MHz では、1 フレームに約 66,000 T ステート」は、画面の更新が毎秒 60 回のときの数。実行する量はフレームの間の時間で決まり、毎秒 120 回の画面では約半分になる | 文を直した |

確かめ（2 回目の再レビューへの対応）:

* テスト: `tests/ui/panels/screen-panel.test.tsx` に 7 件（⌘ とボタンの上のキーの 6 件、英語の案内の 1 件）。製品のコードは変えていない。
* 変異チェック: 8 件（⌘ でボタンの上のキーを離さない、領域のキーを離さない、ポインターのキーも離す、変換中は離さない、⌘ の既定の動きを止める、英語の案内を前の文に戻す、英語・日本語の案内から「押している間」を消す）を、テストがすべて見つけた。
* 型の検査・lint・ビルド（CSS は `index-Rfdu4-Oh.css` 28.12 kB のまま。サイトの JavaScript も `index-DJbMGHRN.js` のまま）・`check:dist`・`build:mcp`（`z80-lens-mcp.mjs` 1,501.93 kB のまま）が通る。テストは 210 ファイル、8,342 件が通る（ほかに 1 件を飛ばす）。
* 製品のコードへの指摘が無くなり、残った指摘もテストと文だけだったので、レビューは収束したと見る（S2c1-12 の基準。次の再レビューは、利用者が求めたときに行う）。

### S3a-13. v1.5.0

Codex の初回レビューと 2 回の再レビューへの対応、実際のブラウザでの確かめの後、利用者が版を 1.5.0 にすることを決めた（2026-12-18。「版を 1.5.0 にして」。引き継ぎへの Gemini の答えの目標版）。

* `package.json`・`package-lock.json` の `version` を `1.5.0` にした（版を確かめるテストも）。機能を足した版なので、2 つ目の数を上げた。MCP のサーバーが名乗る版（`serverInfo.version`）は、組み立てのときに `package.json` から入るので、組み立て直すと 1.5.0 になる（標準入出力の結合テストが確かめる）。
* v1.4.0 から変わること: サイトに「画面とキー」のパネル（128 × 64 の点の画面と、8 つのキー）と、サンプル「流れ星キャッチ」が入る。ボードに、キー入力のポート `0x20` と、画面として映す RAM `0xF000`〜`0xF3FF` が入る（今までのプログラムは、この番地を画面として使っていなければ、動きは変わらない）。MCP のサーバーは、`z80_input` の引数 `keys`、状態の `devices.keys`、仕様の `keys`・`screen` が入る（画面は、メモリとして読む）。BSP は、画面の関数（`z80lens_vram.c`）と C のサンプル `sketch` が入る。`src/core/cpu/` は変えていない。
* 注釈付きのタグ `v1.5.0` と、GitHub のリリースを作る。リリースの文は、前の版と同じく日本語と英語で書き、利用者が読んでから作る。push・タグ・リリースは、それぞれ利用者の承認の後。
* **公開**（2026-12-18）: 利用者の「push して」を受けて、`main` を push した（`86e2e6a..17d24f3`。Stage 3a の設計から版 1.5.0 までの 12 コミット）。push で走った `deploy.yml`（型検査・lint・テスト・ビルド・`dist` の確かめ・公開）は通り、公開したサイトは応答する（ファイルの名前は、手元のビルドと同じ `index-DJbMGHRN.js`・`index-Rfdu4-Oh.css`）。その後、利用者がリリースの文（日本語と英語）を読んでから（「この文で作る」）、`17d24f3` に注釈付きのタグ `v1.5.0` を付けて push し、リリース「v1.5.0 — 画面とキー」を作った。リリースを作る呼び出しは HTTP 500 を返したが、リリースは 1 つだけできていて（下書きは無い）、公開された文は、利用者が読んだ文と同じ（取り出して比べた）。
* 手元で確かめたこと: 型検査・lint・ビルド・`check:dist`・`build:mcp` は問題なし。テストは 210 ファイルで、8,342 件が通り、1 件を飛ばす（大文字と小文字を区別するファイルシステムだけで走るもの。CI の Linux で走る）。
* 次の Gemini への引き継ぎで伝えること:
  * 要件書の Stage 2c-2 の節の、`src/mcp/` が import してよい層の一覧に、`src/share/index.ts` を足した（補足の項には前からあった。S3a-12 の初回レビューの 19）。
  * レビューの中で決めた、要件に書いていない動き: フォーカスのあるキーのボタンは、Space・Enter で、押している間だけ押せる。キーは、入力元（キーボードのキー・ポインター・ボタンの上のキー）ごとに覚え、どれかが押している間、ビットを 1 にする。過去の位置では、押す操作を受けず、離す操作は最新の位置に着いたときに反映する。変換中のキーは受けない。⌘ を押したら、キーボードで押していたキーを離す。
  * 知っている限界: 連続実行で過去からなぞって最新に着いたフレームでは、過去の位置で離したキーを、同じフレームの中の `IN` が、離す前の値で読むことがある（S3a-12）。ポーリングで読む作りなので、短い押しは、プログラムが見逃すことがある（S3a-11 のステップ 6。ラッチは足していない）。

## Stage 3b: CP/M モード

**状況: 実装完了（S3b-11 のステップ 0〜8）。Codex の初回レビューと 3 回の再レビューの指摘に対応した（S3b-14）。版は 1.6.0（S3b-15）。その後、利用者の依頼で、CCP に `HELP` を足した（S3b-16）。v1.6.0 として公開した（S3b-15）。設計の合意は 2026-12-18（利用者が「Go」と答え、確認事項はすべて勧める案にした）。** 要件は、引き継ぎ `docs/gemini-handoff-stage3b.md` への Gemini の答え（2026-12-18）。答えの文（Stage 3 の前書き・Stage 3a の節の直し・Stage 3b の節の改訂）は、答えの指示のとおり、この設計の前に要件書へ入れた（S3b-12 の 9）。合意の後、S3b-11 のステップ 0 から実装し、1 ステップを 1 コミットにした。Codex の再レビューの後、版を 1.6.0 にした（要件の目標版）。

### S3b-1. 範囲

| # | 作るもの | 完了の条件 |
| :--- | :--- | :--- |
| 1 | ボードのモード（core） | `new Board({ mode: 'cpm' })` で、全 64 KB が RAM のボードになる。UART・LED・DIP スイッチ・7 セグメントと仮想ディスクがつながり、キー入力（`0x20`）はつながらない。既定（標準モード）は今と同じ |
| 2 | 仮想ディスクのデバイス（core） | ポート `0x30`–`0x34`。ドライブ・トラック・セクタを選び、128 バイトのセクタを、データのポートで 1 バイトずつ読み書きする。レジスタとセクタのバッファは履歴で巻き戻り、ディスクの中身は巻き戻らない |
| 3 | ディスクの形と中のファイル（`src/disk/`） | 生のセクタのイメージ（256,256 バイト）の検査、空のディスク、ファイルの一覧・読み出し・書き込み・削除。純粋 TypeScript |
| 4 | OS（`os/cpm/`） | C（SDCC）と薄いアセンブリで書いた、CP/M 2.2 互換の小さな OS（CCP・BDOS・BIOS）。`0xD000` から上に置き、TPA は `0x0100`–`0xCFFF`。ソース・`Makefile`・ビルド済みのイメージ |
| 5 | 初期ディスクと `.COM` のサンプル | 自作の `.COM` が 2 本と、テキストのファイルが 1 つ入った A: ドライブ |
| 6 | サイトへの入れ方 | OS のイメージと初期ディスクのもとは、CP/M モードを選んだときに初めて読む、別のファイル |
| 7 | UI | モードの切り替え、`?mode=cpm`、ディスクのパネル（一覧・イメージを開く・保存・ファイルを入れる・初期に戻す）、エディタなどの案内、過去の位置での注意 |
| 8 | 案内 | ルートの README（英・日）と `os/cpm/README.md` |

変える場所: `src/core/devices/`（仮想ディスク・ポートの名前）、`src/core/board/`（モード）、`src/core/index.ts`、`src/explain/`（ボードの形を受け取る）、`src/disk/`（新しい層）、`src/roms/cpm/`（新しい）、`src/ui/`、`os/cpm/`（新しい）、`scripts/check-dist.mjs`、`vite.config.ts`、README、テスト。**変えない場所: `src/core/cpu/`（要件）、`src/core/bus/`、`src/core/history/`、`src/assembler/`、`src/loader/`、`src/share/`、`src/mcp/`（標準モードのまま）、`bsp/sdcc/`。** 標準モードの動き（サンプル 10 本・BASIC・BSP のサンプル 3 本・共有 URL・MCP のツール）は変えない。

**完了の条件にしないもの:** 世の中にある CP/M のソフトが動くこと。確かめるのは、この OS の組み込みコマンドと、自作の `.COM` だけ（ほかのソフトは手元に置かないので、確かめられない）。

### S3b-2. 今の作りとのつながり

* `Board` は、メモリ（`MappedMemory(STANDARD_MEMORY_MAP)`）・I/O のバス・デバイス・CPU・履歴を、作るときに 1 度だけ組む（フィールドはどれも `readonly`）。メモリの領域は、作った後は変えられない。だから、モードは「作るときの選択」にし、切り替えは、ボードを作り直して行う（要件の「履歴を跨いだメモリマップ変更は行わない」と合う）。
* デバイスは共通の形（`Device`）で、状態が変わると、戻し方とやり直し方（`DeviceChange`）を履歴に届ける。読むと状態が変わるデバイス（UART のデータのポートは、読むと受信 FIFO が 1 つ減る）も、同じ仕組みで巻き戻る。
* 履歴は 1 本道。過去の位置で Step や Run をすると、記録を先へ進めるだけで、命令を実行し直さない（I/O も起きない）。新しい実行は、いつも最新の位置から。過去の位置での入力（DIP スイッチ・ターミナル・キー）は受け付けない。**だから、巻き戻らないディスクの中身は、いつも最新の位置の状態と合っている。** 食い違うのは、過去の位置を「見ている」間の表示だけ（要件の注意の表示）。
* UI は、`main.tsx` が `Workbench` を 1 つ作り、`App` に渡す。`Workbench` は `readonly board = new Board()` を持ち、UI は `workbench.board` を 37 か所ほどで読む。`App` は、`Workbench` が入れ替わっても動く作り（ファイルのドロップの受け口など）。
* ターミナルは、最後の行にだけ書く行の端末で、CR・LF・BS・TAB だけを解釈する。既定の設定（Enter は CR を送る、LF で次の行・CR で行頭）は、CP/M のコンソールにそのまま合う。BS は 1 桁戻るので、「BS・空白・BS」で 1 文字を消せる。Break のボタンは `0x03`（Ctrl+C）を送る。
* 解説の層（`src/explain/state.ts`）と図（`src/ui/model/flow-view.ts`）は、番地の領域を `STANDARD_MEMORY_MAP` から、ポートの機器をポートの番号から、決め打ちで出している。CP/M モードでは、どちらも違う答えになる（`0x0000`–`0x3FFF` は ROM でなく RAM、`0x20` は無し、`0x30`–`0x34` はディスク）。
* サイトの JS は、今は 1 度に全部読む。引き継ぎ（7.1 の 4）に「BASIC は、選んだときにだけ読む別のファイル」と書いたが、正しくは、別のファイルではあるが `index.html` が先読みする（`modulepreload`）。**選んだときに初めて読むファイルは、Stage 3b が初めて**（`import()`。`src/` には、今は 1 つも無い）。
* SDCC の BSP（`bsp/sdcc/`）は、`Makefile` とビルド済みの `.ihx`・`.noi` をリポジトリに置き、テストはビルド済みのファイルを読む（CI に SDCC は無い）。`src/` は `bsp/` を読まず、`check:dist` が、できあがったサイトに BSP の中身が無いことを見る。OS は、同じ置き方にするが、**サイトに入れる**ところが違う。
* Intel HEX の読み込み（`src/loader/`）は、`.ihx` の文字を、番地つきのバイトの並び（`ProgramImage` のもと）にする。OS のイメージと `.COM` のサンプルは、SDCC が出す `.ihx` のまま置き、この層で読む。

### S3b-3. ボードのモード（`src/core/board/`）

* `BoardOptions` に `mode?: 'standard' | 'cpm'`（型 `BoardMode`。既定は `'standard'`）を足す。`board.mode` で読める。既定になるのは、省いたとき（`undefined`）だけ。2 つの値のどちらでもないもの（`null` を含む）は `RangeError`。
* メモリの地図: `CPM_MEMORY_MAP` = RAM `0x0000`–`0xFFFF` の 1 領域（書き込み保護は無い）。`STANDARD_MEMORY_MAP` は変えない。
* つなぐデバイス:

  | デバイス | 標準 | CP/M |
  | :--- | :--- | :--- |
  | UART `0x00`・`0x01`、LED `0x10`、DIP スイッチ `0x11`、7 セグメント `0x12`–`0x15` | つなぐ | つなぐ |
  | キー入力 `0x20` | つなぐ | つながない（読むと `0xFF`。`board.keys` は残るが、バスにも履歴にも渡さない） |
  | 仮想ディスク `0x30`–`0x34` | つながない（読むと `0xFF`。今と同じ） | つなぐ（`board.disk`。標準モードでは `undefined`） |

* 画面（VRAM）の決まり（`0xF000`–`0xF3FF`）は、標準モードだけのもの。CP/M モードでは、その番地は OS が使うただの RAM。
* OS の置き方: ROM が無いので、ホスト（UI・テスト）が、OS のイメージを `board.loadProgram(image)` で RAM に置く（メモリを消す → 置く → 入口を覚える → Reset。今の動きのまま）。入口は OS のコールドブート（`0xD003`）。ディスクから読む起動（ブートセクタ）は作らない。
* `board.reset()` は今と同じ（CPU・UART・LED・7 セグメント・履歴を初期化、メモリと DIP スイッチは残す）で、ディスクのレジスタとバッファも初期化する（ディスクの中身は残す）。OS は RAM にあり、プログラムが壊しうるので、**CP/M モードの UI の Reset は、OS のイメージを置き直す**（`loadProgram`。コールドブート。S3b-8 (a)）。

### S3b-4. 仮想ディスクのデバイス（`src/core/devices/disk-controller.ts`）

実在の FDC は模さない。命令は、すぐに終わる（待ち・割り込みは無い）。

| ポート | R / W | 名前 | 中身 |
| :--- | :--- | :--- | :--- |
| `0x30` | R / W | ドライブ | `0` = A:、`1` = B: |
| `0x31` | R / W | トラック | `0`〜`76` |
| `0x32` | R / W | セクタ | `1`〜`26` |
| `0x33` | W | コマンド | `0x00` = バッファの位置を先頭へ、`0x01` = 読む（ディスク → バッファ）、`0x02` = 書く（バッファ → ディスク）、`0x03` = 選んだドライブの「入れ替わった」の印を消す |
| `0x33` | R | ステータス | bit0 = 直前のコマンドが誤り（ドライブ・トラック・セクタが範囲の外、知らないコマンド）。bit7 = 選んだドライブのディスクを、ホストが入れ替えた・書き換えた。ほかのビットは 0 |
| `0x34` | R / W | データ | バッファ（128 バイト）の今の位置を読む・書く。位置は 1 つ進み、128 で先頭へ戻る |

`0x35`–`0x3F` は空けておく（読むと `0xFF`）。

* **受け渡しは、データのポートで 1 バイトずつ**（1 セクタは、`INIR`・`OTIR` で 128 回）。前の要件にあった「DMA」（デバイスが、ホストの側からメモリへ直に書く）は使わない。理由: メモリへの書き込みが、CPU の命令のメモリアクセスとして履歴に残るので、巻き戻しと、メモリの Watchpoint・図・解説が、ほかの命令と同じに働く。デバイスが直にメモリを書くと、履歴に「命令でないメモリの変化」を足す必要があり、`src/core/history/` を変えることになる。
* 範囲の外の値をレジスタに書くのは受ける（8 ビットをそのまま持つ）。検査は、読む・書くコマンドのとき。誤りなら、ディスクもバッファも変えない。
* 読む・書くコマンドは、バッファの位置を先頭へ戻す。
* **履歴:** レジスタ（ドライブ・トラック・セクタ・ステータス・位置・「入れ替わった」の印）と、バッファの中身は、変化を届けて巻き戻す（読むコマンドは、バッファの前の 128 バイトと後の 128 バイトを持つ）。**ディスクの中身は巻き戻さない**（書くコマンドを巻き戻しても、書いたまま）。S3b-2 のとおり、最新の位置では食い違わない。
* ホストの側の口（UI・テストが使う）: `setMedium(drive, bytes)`（写しを持つ。大きさが違えば例外。「入れ替わった」の印を立て、版の番号を 1 つ進める）、`readMedium(drive)`（写しを返す）、`mediumVersion(drive)`（書くコマンドと `setMedium` で進む番号。UI が一覧を作り直すかを決める）。作ったときは、どちらのドライブにも、空の（`0xE5` で埋めた）ディスクが入っている。
* 形の定数（core）: 77 トラック、26 セクタ、128 バイト、ドライブ 2 つ。番地の出し方は `(トラック × 26 + (セクタ − 1)) × 128`。デバイスは、CP/M のファイルの形（ディレクトリ・スキュー）を知らない。

### S3b-5. ディスクの形と `src/disk/`

* **形は 1 つ:** 8 インチ・片面・単密度の、CP/M の標準の形（cpmtools の定義 `ibm-3740` と同じ並び）。

  | 項目 | 値 |
  | :--- | :--- |
  | 大きさ | 77 トラック × 26 セクタ × 128 バイト = 256,256 バイト（ヘッダ無し） |
  | 予約 | 先頭の 2 トラック（使わない。OS はホストが RAM に置く） |
  | 割り当ての単位 | 1 KB。243 個（うち 2 個がディレクトリ）。ファイルに使えるのは 241 KB |
  | ディレクトリ | 64 件（1 件 32 バイト）。1 件で 16 KB まで。大きいファイルは、件を足す（エクステント） |
  | スキュー | 6（1 トラックの中のセクタの並びを、表で入れ替える） |
  | 空き | `0xE5`（全部 `0xE5` のイメージが、空のディスク） |

* `src/disk/`（純粋 TypeScript。**何も import しない**。要件は core の型までを認めているが、要らない。core の形の定数と大きさが合うことは、テストが見る）の主な口:
  * `DISK_IMAGE_SIZE`、`checkDiskImage(bytes)`（大きさだけを見る。中身が別の形でも、大きさが合えば受ける — 見分ける印が無い）
  * `createBlankDisk()`、`buildDisk(files)`（初期ディスクを作る）
  * `listFiles(image)`（名前・大きさ）、`readFile(image, name)`、`writeFile(image, name, data)`（同じ名前があれば置き換える。誤りは種類で返す: 名前が使えない・ディスクがいっぱい・ディレクトリがいっぱい）、`deleteFile(image, name)`。渡したイメージは書き換えない（結果は、新しいバイト列。写しは `new Uint8Array(image)` で作る。Node.js の `Buffer` の `slice` は、同じメモリを指すので使わない）
  * `toCpmFileName(name)`（ホストのファイルの名前を、8 文字 + 3 文字の大文字の名前に。収まらない・使えない文字は誤り。ASCII でない文字は、大文字にする前に断る — `ß` は大文字にすると `SS` になり、別の名前のファイルを置き換えてしまう）
* 入れるファイルは、128 バイトの倍数になるよう、最後を `0x1A`（CP/M のファイルの終わりの印）で埋める。
* ユーザー番号は 0 だけを見る（ほかの番号の件は、一覧に出さず、消さない）。属性のビット（読み取り専用など）は、名前を比べるときに落とし、守らない。
* 使うのは、UI（ディスクのパネル、初期ディスクの組み立て）とテスト。core と MCP は使わない。層の境界は、`tests/disk/boundaries.test.ts` が見る（`src/disk/` は中だけを import する。ほかの層は、`src/ui/` のほかは `src/disk/` を import しない）。`tests/mcp/boundaries.test.ts` の `LAYERS` は、MCP が import してよい層の一覧なので、`disk` は足さない（設計の提示のときは「足す」と書いていた。誤り）。

### S3b-6. OS（`os/cpm/`）

このプロジェクトのために新しく書く（MIT）。元の CP/M や、ほかの互換 OS のソース・バイナリは、写さない・取り込まない。合わせるのは、広く知られた外から見える決まり（ページ 0 の並び、BDOS の機能の番号と引数、FCB とディレクトリの形、BIOS の入口の並び）だけ。

**(a) メモリの使い方**

| 番地 | 中身 |
| :--- | :--- |
| `0x0000`–`0x00FF` | ページ 0。`0x0000` `JP` ウォームブート、`0x0003` IOBYTE（コールドブートで 0 にする。OS は使わない）、`0x0004` 今のドライブ、`0x0005` `JP` BDOS、`0x005C`・`0x006C` 既定の FCB、`0x0080` 既定の DMA とコマンドの残り |
| `0x0100`–`0xCFFF` | TPA（52,992 バイト = 51.75 KB）。`.COM` は `0x0100` に読む |
| `0xD000` | `JP` BDOS の入口（`0x0006` の値が `0xD000` になり、プログラムは、これを使える番地の上の端として読む） |
| `0xD003`〜 | BIOS の入口の並び（17 個の `JP`。先頭がコールドブート = ホストが置く入口）、続けて BIOS・BDOS・CCP のコードと定数 |
| 〜`0xFFFF` | OS の変数、ディレクトリ用のセクタのバッファ、OS のスタック（上の端から下へ） |

* OS の全部（コード・定数・変数・スタック）を 12 KB（`0xD000`–`0xFFFF`）に収める。**大きさは、ステップ 3 で測る。**（再レビュー（1 回目）への対応の後の値: コードと定数 4,948 バイト、変数 474 バイト。S3b-14。`HELP` を足した後は、コードと定数 5,306 バイト。S3b-16） 収まらなければ、始まりを `0xC900` まで下げてよいことにする（TPA は 50 KB = 要件の「約 50 KB 以上」を保つ）。それでも収まらなければ、止めて相談する。
* CCP は OS のイメージの中にいて、TPA の外にある。プログラムが CCP を上書きすることは無く、ウォームブートは、ディスクから読み直さない（ページ 0 の入口・スタック・DMA を戻し、ディスクを選び直して、プロンプトへ）。

**(b) 作り**

* `head.s`（アセンブリ。`sdasz80`）: `0xD000` の `JP`、BIOS の入口の並び、コールドブート（変数を 0 に、ページ 0 を作る、挨拶を出す）、BDOS の入口（呼んだ側のスタックを覚えて OS のスタックへ切り替え、`C`・`DE` を C の関数の引数に移し、戻り値を `A`・`HL`（`A` = `L`、`B` = `H`）に移して戻る）、ポートの読み書き、セクタの受け渡し（`INIR`・`OTIR`）、`.COM` へ飛ぶところ。
* C（SDCC 4.6.0、`-mz80 --no-std-crt0 --nostdlib --opt-code-size`）: BDOS のコンソール、BDOS のファイル、CCP。引数の受け渡しは、SDCC の今の決まり（`__sdcccall(1)`）に合わせ、ステップ 3 で、SDCC が出したコードで確かめる。
* `--nostdlib` なので、SDCC のライブラリの助けの関数（16 ビットの掛け算・割り算など）は無い。C は、それを呼ばない書き方にする（シフトと足し算・引き算。割り算が要るところは、自前の小さな関数）。初めの値を持つ書き換える変数も使わない（コールドブートが、変数の領域を 0 にするだけで済むように）。
* 割り込みは使わない（禁止のまま。プログラムが使うのは自由）。

**(c) BIOS**（CP/M 2.2 の 17 個の入口の並びと、レジスタの決まり）

コールドブート、ウォームブート、コンソールの状態・入力・出力（UART）、リスト・パンチ（何もしない）、リーダー（`0x1A` を返す）、HOME、ドライブ・トラック・セクタ・DMA を選ぶ、セクタを読む・書く、リストの状態（0）、セクタの入れ替え（スキューの表）。ドライブを選ぶ入口は、CP/M 2.2 の形のディスクの表（DPH・DPB）の番地を返す。

**(d) BDOS**（`CALL 0x0005`、`C` = 番号、`DE` = 引数）

| 番号 | 機能 | 中身 |
| :--- | :--- | :--- |
| 0 | System Reset | ウォームブート（プログラムの終わり）。**要件の一覧に無いので、足すことを確認したい（S3b-12 の 1）** |
| 1 | Console Input | 1 文字を待って読み、そのまま出す |
| 2 | Console Output | `E` を出す |
| 6 | Direct Console I/O | `E` = `0xFF` なら入力（無ければ 0）、ほかは出力 |
| 9 | Print String | `DE` から `$` の前まで出す |
| 10 | Read Console Buffer | 1 行を読む。BS・DEL は 1 文字消す。行の頭の Ctrl+C はウォームブート。CR・LF で終わり |
| 11 | Console Status | 入力があれば `0xFF`、無ければ `0x00` |
| 12 | Return Version | `HL` = `0x0022` |
| 13 | Reset Disk System | A: を選び（ページ 0 の `0x0004` も 0 にする）、DMA を `0x0080` に戻し、ディスクについての覚え（割り当て、ディレクトリのレコード、「探す」の続き）を捨てる。割り当ては、そのドライブを次に使うときに、ディレクトリを読んで作り直す。ディスクの世代は、そのまま |
| 14 | Select Disk | `E` = 0（A:）・1（B:） |
| 15・16 | Open File・Close File | Close は、開いてから書いていない FCB では、ディレクトリを変えない（CP/M 2.2 と同じ） |
| 17・18 | Search First・Search Next | `?` は、どの文字にも合う。DMA に、ディレクトリのセクタ。`A` = 0〜3（何件目か）、無ければ `0xFF` |
| 19 | Delete File | `?` を使える |
| 20・21 | Read Sequential・Write Sequential | 128 バイトずつ。16 KB を越えると、次の件へ移る・足す。終わり・いっぱいは、0 でない値 |
| 22・23 | Make File・Rename File | |
| 25・26 | Return Current Disk・Set DMA Address | |

* 番号が上の一覧に無いときは、何もせず、`A` = `0xFF`（`HL` = `0xFFFF`）を返す（3〜5・7・8・24・27〜40 と、それより上）。
* 作らないもの: ランダムアクセス（33〜36・40）、ユーザー番号（いつも 0）、属性を守ること、IOBYTE、リスト・パンチ・リーダー、Ctrl+S（一時停止）・Ctrl+P（プリンター）、行の編集の Ctrl+X・Ctrl+U・Ctrl+R・Ctrl+E。
* ファイルを扱う機能の入口で、ステータスの bit7（ホストがディスクを入れ替えた）を見て、立っていれば、印を消してから、割り当ての覚えを作り直す（作り直している間にまた入れ替わったら、次の機能で、もう一度作り直す）。**印を消すのは、立っているのを見たときだけ**（機能 13 の後の作り直しのように、印を見ていないときは消さない。見ていない印を消すと、その入れ替えに気づけない）。このとき、そのドライブの「世代」（1 バイト）を次へ進める。世代は、**A: が奇数（1・3…255 の次は 1）、B: が偶数（2・4…254 の次は 2）**で、2 つのドライブが同じ値にならない。0 にはしない。初めて使うドライブには、印が立っていなくても、最初の値（A: は 1、B: は 2）を付ける。世代が進むのは、BDOS が印を見つけたとき（見つける前に何回入れ替えても、進むのは 1 つ）。
* **FCB の中の、BDOS が使うバイト**（CP/M 2.2 の S1・S2 の場所。ディレクトリの件には書かない）:
  * 13 バイト目: 開いた・作ったときの、ディスクの世代。読む・書く・閉じるときに、今の世代と違えば（= 開いた後に、ホストがディスクを入れ替えた・ファイルを入れた）、`Bdos Err: Disk Changed` を出してウォームブートする。FCB が持つブロックの番号は前のディスクのものなので、そのまま使うと、新しいディスクのほかのファイルを壊す。ドライブの欄が 0（今のドライブ）の FCB を開いた後に、今のドライブを替えて（機能 14。機能 13 は A: に戻す）その FCB を使ったときも、世代がドライブごとに違う値なので、同じ文で止まる（もう片方のドライブの、同じ番号のブロックを読み書きしない）。使う前に今のドライブを戻せば、そのまま使える。0 は「付けていない」（プログラムが自分で組み立てた FCB）で、見ない。
  * 14 バイト目: 開いてから、まだ書いていない印。書く・作ると消える。印のある FCB の Close は、ディレクトリを変えない（同じファイルを 2 つの FCB で開いて、読んだだけの側を後から閉じても、大きさが戻らない）。件に書き戻すのは、15〜31 バイト目（レコードの数とブロックの番号）だけ。
* 読む・書くときに、これから読む・書くブロックの番号が、0 でなく、ファイルに使える範囲（2〜242）にも無ければ、`Bdos Err: Bad Sector` を出してウォームブートする（壊れた件の番号を信じて、ディレクトリの領域やディスクの外へ読み書きしない）。番号の 0 は「割り当てていない」で、誤りにしない: 読むと、そこでファイルの終わり。書くと、新しいブロックを割り当てる。確かめるのは、実際に読む・書くブロックだけ（壊れた件のあるディスクでも、`DIR`・`ERA` は動く。割り当てを数えるときと、消すときは、範囲の外の番号を飛ばす）。
* **FCB は、プログラムの持ち物**（OS は、開いているファイルの一覧を持たない）。ファイルを消した・名前を変えた後に、そのファイルを開いていた FCB で書く、書いている途中のファイルを閉じずに機能 13 を呼んでから書き続ける、といった使い方は、ほかのファイルを壊しうる（CP/M 2.2 と同じ。守りは足さず、`os/cpm/` の README に、プログラムを書く人への注意として書く。S3b-14 の 8）。BIOS の入口でディレクトリのセクタをじかに書いた後は、機能 13 を呼ぶ（BDOS は、ディレクトリのセクタと割り当てを覚えている。同じく README に書く）。
* 起きないはずの誤り（デバイスが誤りを返した、選べないドライブ）は、短い文を出してウォームブートする。

**(e) CCP**

* プロンプトは `A>`・`B>`。1 行を読み（BDOS 10）、大文字にする。ASCII でない文字（`0x80` 以上）のある行は受けず、初めの語に `?` を付けて答える（名前の最上位のビットは、属性の場所なので）。
* 組み込み: `DIR [名前]`（`*`・`?` を使える）、`TYPE 名前`、`ERA 名前`（`*.*` のときは確かめる）、`REN 新しい名前=今の名前`（名前の本体が空のもの — `.TXT` など — は受けない）、`A:`・`B:`（ドライブを替える）、`HELP`（ここのコマンドの一覧を出す。ディスクは使わない。後ろに何を書いても同じ。S3b-16）。組み込みになるのは、ドライブも拡張子も付けていないときだけ（`A:DIR`・`A:HELP` は、その名前の `.COM` を呼ぶ）。
* コールドブートのとき、挨拶（名前と TPA の大きさ）に続けて、`Type HELP for a list of commands.` と出す（S3b-16）。
* ほかは、`名前.COM` を今の（または `B:名前` のように書いた）ドライブから `0x0100` に読み、`0x005C`・`0x006C` に引数の 2 つを FCB の形で、`0x0080` に残りの文字（長さ + 文字）を置いて、呼ぶ。プログラムは、`RET`・`JP 0`・BDOS 0 のどれでも CCP に戻る（どれも、ウォームブートを通る）。TPA に入らない `.COM` と、空（0 バイト）の `.COM` は、呼ばずに `Bad load` を出す（CP/M 2.2 は、空の `.COM` で、メモリに残っている前のプログラムをもう一度走らせる。ここでは走らせない。S3b-14 の確認事項 2）。
* 作らないもの: `SAVE`・`USER`、SUBMIT（`$$$.SUB`）。

**(f) 初期ディスク（A:）に入れるもの**

| 名前 | 中身 |
| :--- | :--- |
| `HELLO.COM` | C。挨拶と、コマンドの残りの文字を出す（BDOS 9・2）。`.COM` の作り方の手本 |
| `COPY.COM` | C。`COPY 元 先` で、ファイルを写す（BDOS 9・15・16・19・20・21・22・25）。ファイルの読み書きの手本と、完了の条件の確かめ |
| `README.TXT` | 短い英語の説明（`TYPE` で読む） |

B: の初めは、空のディスク。

**(g) フォルダー**

    os/cpm/
    ├── Makefile            # sdasz80・sdcc で組み立てる（途中のファイルは obj/。git には入れない。.ihx と .noi のどちらかが無ければ、つなぎ直す。make -j でも、リンクは 1 回）。make clean
    ├── README.md           # 作り・組み立て方・対応する機能（英語。日本語は README.ja.md）
    ├── src/                # head.s、os.h、bdos.c（振り分けとコンソール）、bdos_file.c（ファイル）、ccp.c
    ├── apps/               # com_crt0.s、cpm.h（BDOS を呼ぶ関数）、hello.c、copy.c
    ├── disk/               # README.TXT（初期ディスクに入れるテキスト）
    └── build/              # ビルド済み（リポジトリに置く）: OS の zlos.ihx・zlos.noi（記号の一覧）、サンプルの hello.ihx・hello.noi・copy.ihx・copy.noi、sources.cksum（OS とサンプルのソースの検査の値）

ビルド済みのものは `.ihx`（文字）で置く。`.COM`（バイナリ）は置かず、初期ディスクを組み立てるときに、`.ihx` の `0x0100` からのバイトを取り出して `.COM` にする。

### S3b-7. サイトへの入れ方

* `src/roms/cpm/index.ts`: `os/cpm/build/` の 3 つの `.ihx` と `os/cpm/disk/README.TXT` を、文字として読む（`?raw`）だけのモジュール。部品をまとめた `CPM_PARTS`（OS の HEX、初期ディスクに入れるプログラムの名前と HEX、テキストの名前と中身）を出す。`src/` で `os/` を指すのは、ここだけ（テストが見る）。`?raw` の型は、となりの `raw-text.d.ts`（`*.ihx?raw`・`*.TXT?raw` だけ。画面の型の設定には Vite の型があるが、根とテストの設定には無い）。
* 組み立ては `src/ui/model/cpm-kit.ts`（React・DOM を使わない）の `buildCpmKit(parts)`: 部品は引数で受け取り、`src/roms/` は読まない（`sample-choice.ts` と同じ形）。`.ihx` を `src/loader/` で読み、OS の `ProgramImage`（入口 `0xD003`）と、`src/disk/` の `buildDisk` で初期ディスクを作る。返すのは、OS のイメージと、初期ディスクを新しく作る関数（呼ぶたびに別のバイト列）。
  * OS のイメージは、いちばん小さい番地が `0xD000` であること。プログラムは、`0x0100` からのひと続きであること（そのバイトが `.COM`）。テキストは ASCII（印字できる文字・タブ・改行）で、改行（LF・CR LF・CR）を CR LF にして入れる。合わなければ投げる（部品の作りの誤り）。
  * `src/ui/model/` が読んでよい層に、`src/disk/` の公開の入口を足す（境界のテスト）。
* **読むのは、CP/M モードを選んだとき**: `src/ui/cpm-kit-loader.ts` の `loadCpmKit()` が、`import('../roms/cpm')` で読んで組み立てる。Vite が別のファイルに分け、`index.html` は先読みしない。`src/roms/cpm/` を読むのは、この `import()` だけ（テストが見る）。読めなかったとき（オフラインなど）は、標準モードのままにして、知らせを出す。
* `check:dist` に足す確かめ: OS のイメージの目印（`zlos.ihx` の頭の 45 バイト。そのままの文字・16 進の文字・Base64）が、**始めに読むファイル**の中に無く、`dist/` のほかのファイルの中にちょうど 1 つあること。始めに読むファイルは、`index.html` が読むファイル（先読みを含む）と、そこから普通の import（`import … from`・`import "…"`・`export … from`）でたどれる JavaScript（`import()` はたどらない）。
* `src/ui/theme.css` に `@source not '../../os'` を足す（Tailwind が、C のソースの語をクラスの名前と取り違えないように。`bsp/` と同じ）。`vite.config.ts` は変えない（`os/` を断つ仕組みは無く、プロジェクトの根の下なので、開発サーバーも読める。`tests/` を断つ仕組みは、そのまま）。
* MCP のまとまり（`dist-mcp/`）には入れない（`src/mcp/` は `src/roms/cpm/` も `src/disk/` も import しない。境界のテストが見る）。

### S3b-8. UI

**(a) モードと `Workbench`**

* `Workbench` の作るときの選択に、CP/M の部品（`cpm`: OS のイメージと、初期ディスクを作る関数。`buildCpmKit` の結果）を足す。渡せば CP/M モード（渡さなければ標準モード。モードだけを別に渡す口は無い）。CP/M モードの `Workbench` は、`new Board({ mode: 'cpm' })` を作り、OS を置き、A: に初期ディスクを入れ（B: は、デバイスの始めのままの空のディスク）、速度を 4 MHz（`CPM_SPEED_ID`）にする。写し（`WorkbenchSnapshot`）に、ボードのモード（`mode`）を入れる。
* `App` の外の部品 `ModeShell`（`src/ui/ModeShell.tsx`。`main.tsx` が描く）が、今のモードと、2 つの `Workbench` を持つ。出す画面は、どちらか 1 つ（標準モードの `App` か、CP/M モードの `CpmApp`）。
  * **標準モードの `Workbench` は、ずっと残す。** CP/M モードへ入るときは、Reset する（実行も止まる。要件の「Reset と履歴の消去」）。エディタのソース・ブレークポイント・メモリは残るので、戻ったときに、書きかけのソースが消えない。
  * CP/M モードの `Workbench` は、入るたびに新しく作り（`loadCpm`。`main.tsx` が、部品を読んで作る関数を渡す）、出るときに捨てる（`dispose`。ディスクの変更は消える。保存していない変更があれば、ページの中で確かめる）。`ModeShell` そのものを外すときも、出していた CP/M モードの `Workbench` を捨てる（始めに受け取った `initialCpm` も。連続実行のフレームの予約を残さない）。開発のときの StrictMode は、後始末のすぐ後につなぎ直すので、後始末の処理が終わってから、外れたままかを確かめて捨てる。同じ `Workbench` を、二度は捨てない（つなぎ直した直後に外れると、確かめが 2 つ走るので、捨てたものを覚えておく）。**`ModeShell` に渡した `Workbench`（`initialCpm` と、`loadCpm` が返したもの）は、`ModeShell` のもの**: 渡した側は、その後は使わず、ほかの `ModeShell` にも渡さない（外した直後に、同じ `Workbench` を別の `ModeShell` に渡すと、前の後始末が捨てる。S3b-14 の再レビュー（1 回目）の 6）。
  * 画面（`App`・`CpmApp`）は、モードを切り替えるたびに作り直す。画面だけが持つ状態（出している帯、パネルの中の位置や入力など）は、持ち越さない。標準モードのボードの側（ソース・ブレークポイント・速度・Watchpoint・ターミナル）は `Workbench` が持つので、残る。
  * 言語の選択は、`ModeShell` が今の値を覚えて、作り直した画面に渡す（覚え方・URL の `lang` の書き換えは、今と同じ。2 つの画面が、同じ hook `useLangState` を使う）。
  * 部品を読んでいる間に続けて押されても、読むのは 1 回。読んでいる間に画面が外れたら、読み終わった `Workbench` は使わずに捨てる。
* CP/M モードの Reset のボタン: OS のイメージを置き直して、コールドブートする（メモリは消える。ディスクの中身とターミナルの画面は残る）。
* CP/M モードで使わない操作（エディタのソース・アセンブル・サンプルの読み込み・Intel HEX）は、UI が呼ばない。呼ばれたら例外（`Workbench.<操作> is not available in CP/M mode`。作りの誤り）。
* 足す操作（どれも、過去の位置では受けない。標準モードで呼ぶと例外 `Workbench.<操作> is only available in CP/M mode`。ドライブは 0 = A:・1 = B:。ほかの番号は `RangeError`）:
  * `loadDiskImage(drive, name, bytes)`: ディスクのイメージを入れる。256,256 バイトでなければ、何も変えずに断る（過去の位置なら、そちらを先に知らせる）。連続実行中でも受ける（OS は、次にディスクを使うときに、入れ替わったディスクを読む）。
  * `addDiskFile(drive, name, data)`: ファイルを入れる（`src/disk` の `writeFile`。名前を 8 + 3 文字の大文字にする。同じ名前は置き換える）。入らないときは、何も変えず、画面にも知らせない。
  * `saveDiskImage(drive, deliver?)`: 今の中身の写しと、保存する名前を返す。`deliver`（ブラウザのダウンロード）を渡すと、名前と中身を渡してから、保存していない変更は無いものとし、もとを、保存したファイルにする。`deliver` が例外を投げたら、何も変えずに、その例外を投げる（渡せなかったのに、変更が無いことにしない）。保存したことにするのは、取り出したときの中身だけ（中身と、その版の番号を、同じときに取る）: 渡している間にそのドライブのディスクが変わったら、その分は、保存していない変更として残る。渡している間に、そのドライブの「保存した版」が変わったら（ディスクの入れ替えか、変更のあるディスクの別の保存。渡す前の値と比べる）、その後のもとと状態には触らず、知らせも出さない。保存した版が変わらない保存し直し（変更の無いディスクを、渡している間にもう一度保存する）は、外の保存を妨げない。同じ名前で保存し直したときは、もとを作り直さない（変更が無ければ、写しの `disks` は前と同じオブジェクト）。名前は、開いたイメージならその名前（`.img`・`.dsk` で終わっていなければ `.img` を足す）、ほかは `z80-lens-a.img`・`z80-lens-b.img`。
  * `resetDisk(drive, kind)`: 初期ディスク（`initial`）・空のディスク（`blank`）にする。
  * `readDisk(drive)`: 今の中身の写し。過去の位置でも読める（ディスクの中身は巻き戻らない）。
* 写し（`WorkbenchSnapshot`）の `disks` に、ドライブごとの「もと（初期・空・ファイルの名前）」「版の番号」「保存していない変更があるか」を入れる（標準モードでは空）。変わっていなければ、前の写しと同じオブジェクト（並びも、中のドライブも）。ファイルの一覧は、版の番号が変わったときだけ、パネルが作り直す。
  * 「保存していない変更がある」は、デバイスの版の番号が、入れたとき・保存したときの番号と違うこと。OS が書いても、画面からファイルを入れても、変更になる。読むだけ（`DIR`・`TYPE`・実行）では、ならない。Reset と履歴の移動では、ディスクの中身も、もとも、変更の有無も変わらない。

**(b) 画面**

* ヘッダーに、モードの切り替え（「標準」「CP/M」の 2 つのボタン。言語の切り替えと同じ形で、今のモードに `aria-pressed`）。ボタンのツールチップは、モードの中身（CP/M は「64 KB すべてが RAM。Z80 Lens DOS と、2 台の仮想ディスクドライブ」）。OS がディスクから動く、とは書かない（OS は、ホストが RAM に置く。S3b-3）。CP/M を選ぶと、部品を読んでいる間は「読み込み中」を出して（急がない読み上げ）ボタンを止め、読めたら切り替える。読めなければ、標準モードのまま、ヘッダーの下に知らせの帯（閉じられる）。
* CP/M モードで変わるところ:

  | 場所 | CP/M モードでは |
  | :--- | :--- |
  | エディタ | 出さない。かわりに「CP/M モードでは、エディタは使えません」と、標準モードへ戻るボタン（コードの段のすぐ上の、横いっぱいの帯。ソースのパネルと同じ名前の区画） |
  | コードの段 | 逆アセンブル \| フラグとレジスタ（幅の広い画面）。狭い画面では、縦に積む |
  | Assemble・共有・「Intel HEX を開く…」 | 出さない |
  | サンプルの選択 | 出す（どれも選んでいない。最初の項目は「選ぶと標準モードで開く」）。選ぶと「標準モードへ切り替えて、「…」を開きますか」と、ページの中で確かめる |
  | 「画面とキー」のパネル | 出さない。同じ場所（デバイスの段のすぐ下・横いっぱい）に、「ディスク」のパネル |
  | ファイルのドロップ | 受けない（ブラウザがファイルを開くのは止めて、「ディスクのパネルから入れてください」と知らせる。運んでいるあいだの案内の枠は出さない） |
  | メモリ・解説・図 | 番地の領域とポートの機器を、ボードの形から出す（全部 RAM、`0x30`–`0x34` はディスク） |
  | ほか（レジスタ・逆アセンブル・スタック・履歴・Watchpoint・ターミナル・LED・DIP・7 セグメント） | 今と同じ。ただし、履歴の検索の「ソースの行」は使えない（ソースが無い）。欄とボタンを止めて、CP/M モードの理由（「CP/M モードにはソースが無いので…」）を出す。Assemble・Intel HEX の言葉は出さない |

* 標準モードへ切り替える前の確かめは、一度に 1 つだけ出す（サンプルの確かめ、URL のソースの確かめ、ディスクの変更の確かめ。後から出すほうに替える）。
* **ディスクに保存していない変更があるあいだ**（A:・B: のどちらかに「変更あり」がある）:
  * 何も開かずに標準モードへ戻ろうとしたら（モードの切り替えの「標準」・案内の「標準モードへ戻る」）、ヘッダーの下の帯で確かめる（「ディスクに保存していない変更があります。標準モードへ戻ると、失われます。」「標準モードへ戻る」「やめる」）。変更が無ければ、確かめずに戻る。確かめを出したまま、保存や入れ替えで変更が無くなったら、確かめを閉じる（標準モードへは切り替えない）。
  * サンプルの確かめと、URL のソースの確かめの文の後ろに、「ディスクの保存していない変更は失われます。」を足す（変更が無くなったら、足した文だけが消える。確かめは残る）。
  * ページを離れる（閉じる・読み直す）前に、ブラウザに確かめさせる（`beforeunload`。聞き手は、変更があるあいだだけ付ける）。
* **サンプルを選んで戻ったとき:** 標準モードのエディタに、失われると困る内容（サンプルそのものでないソース）があれば、標準モードのサンプルの選択と同じ確かめ（「エディタの内容は失われます」）を出した状態で始める。無ければ、すぐに載せる（勧める速度にして。画面を使うサンプルなら、「画面とキー」のパネルを開いて始める）。
* 「ディスク」のパネル: A:・B: を横に並べる。ドライブごとに、もと（「初期ディスク」「空のディスク」・ファイルの名前）と「変更あり」の印、ファイルの一覧（名前・大きさ）と空き、ボタン（「イメージを開く…」「イメージを保存」「ファイルを入れる…」「空のディスクにする」、A: には「初期ディスクに戻す」）。
  * 「イメージを開く…」は `.img`・`.dsk`。大きさが 256,256 バイトでなければ、誤りを出して入れない（選んだファイルの大きさを見て、中身を読む前に断る。読んだ後にも、`Workbench` が確かめる）。
  * 「ファイルを入れる…」は、名前を 8 + 3 文字の大文字にして書く。同じ名前があれば置き換え、知らせに書く。入らない（いっぱい・名前が使えない）ときは、誤りを出して何も変えない（名前が使えないファイルと、241 KB を超えるファイルは、中身を読む前に断る）。
  * 「イメージを保存」は、今の中身をイメージとして保存する（ブラウザのダウンロード。`src/ui/browser-disk-file.ts`。名前は、開いたイメージならその名前で、`.dsk` のこともある。ファイルを 1 つずつ取り出す口は作らない）。**ブラウザに渡せたところで**、「変更あり」は消え、もとの表示は、保存したファイルの名前になる。ブラウザが保存を終えたか、利用者が取りやめたかは、ページからは分からない。結果の文は「「…」のダウンロードを始めました。」とし、ボタンの説明と README に、取りやめたときは保存し直すことを書く。渡せなかった（例外）ときは、何も変えずに、誤り（「ダウンロードを始められませんでした。ディスクと、保存していない変更は、そのままです。」）を出し、理由をコンソールに出す。`downloadBytes` は、URL を作った後は、リンクを作れない・付けられない・押せないの、どこで例外になっても、URL を捨てる予約をし、作ったリンクを外そうとする。リンクを外すところが例外を投げても、予約は済んでいる。予約（`setTimeout`）そのものが例外を投げたときまでは、守らない（S3b-14 の再レビュー（2 回目）の 2）。
  * **ディスクを入れ替える操作**（「イメージを開く…」「空のディスクにする」「初期ディスクに戻す」）は、そのドライブに保存していない変更があれば、ドライブの区画の中で確かめる（「A: の保存していない変更は失われます。」「入れ替える」「やめる」）。ファイルを入れる・同じ名前を置き換えるときは、確かめない。イメージを読んでいる間に変更ができたとき（OS が書いた・ファイルを入れた）も、入れる直前にもう一度見て、確かめる（読んだ中身は持っておき、「入れ替える」で、読み直さずに入れる）。先に確かめてある読み込みは、読んでいる間に変更が増えても、もう確かめない。
  * 操作の結果は、ドライブの区画の中に 1 つだけ出す（誤りは、すぐに読み上げる。ほかは、急がない読み上げ）。確かめを出すときは、前の結果を消す。
  * ファイルを読んでいる途中に、同じドライブで次の操作を始めたら、前のファイルは使わない（パネルを外した後に読み終わったときも）。読んでいる間に過去の位置を通ったら（読み終わったときに、最新の位置へ戻っていても）、入れずに知らせる（読んでいる間だけ、`Workbench` の知らせをじかに聞く。描き直しを待たない）。確かめを出した後で過去の位置へ動いたら、「入れ替える」を押しても、読み始めずに知らせる。
  * 過去の位置では、ボタンを止め、「ディスクの中身は巻き戻りません（今の中身を出しています）」と出す。
  * 表示のための組み立ては `src/ui/model/disk-view.ts`（一覧・空き・保存の名前・読む前の確かめ）と `src/ui/model/disk-text.ts`（結果の文）。パネルは `src/ui/panels/DiskPanel.tsx`。
* ターミナルは変えない（ベル `0x07` などの制御文字は、今のとおり `·`。OS が出すのは CR・LF・BS・TAB だけ）。

**(c) URL**

* 読むのは `src/ui/url-mode.ts`（ブラウザに触れない。`planStartupMode`・`openStartupMode`）。`mode` は、`?` の部分だけを読む（`#` の後ろは読まない。2 つ以上あれば、最初のもの）。
* `?mode=cpm` で、CP/M モードで始める（部品を読んでから描く。読めなければ、標準モードと知らせ）。標準モードの側には、いつもどおり最初のサンプルを載せておく。`?mode=standard` は、`mode` が無いときと同じ。知らない値（`?mode=x`・空・大文字）は、標準モードと警告（知らないサンプルと同じ扱い。`code`・`sample` が一緒でも）。
* `?mode=cpm` と、`code`・`sample` が一緒のときは、`code`・`sample` を開き（標準モード）、`mode` を使わなかったことを知らせる（`code`・`sample` が開けたかどうかは見ない。開けなければ、その警告も出る）。
* CP/M モードの間に `#code=` が届いたら、「URL のソースが届きました。標準モードへ切り替えて開きますか」と確かめる（`src/ui/hooks/use-code-arrival.ts`。CP/M モードでは、ほどかない）。
  * 「切り替えて開く」: 標準モードの画面に、`#` の後ろが無い URL を「起動のときの URL」として渡す。標準モードの画面が、今の `#code=` を、変わったものとして扱う（S1-4 (g)。ほどいてエディタに入れる・手を加えた内容があれば確かめる・読めなければ警告。アセンブルはしない）。
  * 「やめる」: CP/M モードのまま。後で自分で標準モードへ戻っても、そのソースは開かない（CP/M モードへ入る前からあった `#code=` も同じ）。`#code=` の無い変化が届いたら、出している確かめを閉じる。
  * `?mode=cpm` で始めたときは、起動の処理の間に `#` の後ろが変わっていれば、描いたときに同じように確かめる。
* モードは、URL に書き戻さず、ブラウザにも覚えない（要件）。

**(d) 辞書**: 足す文は、日本語と英語の両方。

### S3b-9. ほかの層

* **解説の層（`src/explain/`）:** 番地の領域とポートの機器を出す関数に、ボードの形（モード）を渡せるようにする（既定は標準。MCP は渡さないので、答えは今と同じ）。ポートの機器の種類に、ディスクの 5 つ（ドライブ・トラック・セクタ・コマンド／ステータス・データ）を足す。
* **MCP（`src/mcp/`）:** 変えない（要件）。`new Board()` は標準モードのまま。
* **履歴（`src/core/history/`）:** 変えない。ディスクは、ほかのデバイスと同じに、変化を届けるだけ。
* **CLAUDE.md の構成図:** `os/cpm/`・`src/disk/` の行と、`devices/`・`roms/` の行への追記（S3b-12 の 8）。

### S3b-10. テスト方針

| 対象 | 見ること |
| :--- | :--- |
| 仮想ディスク（core） | ポートごとの読み書き、4 つのコマンド、範囲の外（ディスクもバッファも変わらない）、位置が 128 で戻る、「入れ替わった」の印、`setMedium` の大きさの検査。変化ごとの、戻す・やり直す |
| ボードのモード | CP/M: 全部 RAM、`0x20` は `0xFF`、ディスクがつながる。標準: 地図・ポートが今と同じ（`0x30`–`0x34` は `0xFF`） |
| 履歴 | データのポートの読み・書き、読むコマンド、書くコマンドをまたいで戻る・進む（レジスタ・バッファ・メモリは戻り、ディスクの中身は戻らない） |
| `src/disk/` | 形の値（スキューの表は、作り方の式からも出して比べる）、空、書く → 一覧 → 読むの往復、16 KB を越えるファイル、いっぱい（ディスク・ディレクトリ）、名前の直し、大きさの検査、ユーザー番号が 0 でない件 |
| OS（ヘッドレスの結合テスト。Vitest・Node.js） | 起動して `A>`。`DIR`・`TYPE`・`REN`・`ERA`・`B:`。`HELLO`・`COPY` の実行。知らないコマンド。Ctrl+C。`RET`・`JP 0`・BDOS 0 での戻り。`0x0006` の値。テストの中でアセンブルした小さな `.COM` で、BDOS の機能を 1 つずつ（一覧に無い番号を含む） |
| OS と `src/disk/` の突き合わせ | `src/disk/` が書いたファイルを OS が読む（`TYPE`・実行）。OS が書いたファイル（`COPY`）を `src/disk/` が読む。別々に書いた 2 つ（C と TypeScript）が、同じ形として合う |
| OS のファイル | `Makefile` の中身、ビルド済みのファイルがある、イメージが `0xD000`–`0xFFFF`（または下げた始まり）に収まる、`src/` で `os/` を指すのは `src/roms/cpm/` だけ |
| 境界 | `disk` の層。`src/roms/cpm/` を読むのは `import()` だけ（始めから読むファイルが、普通の import でたどり着かない）。`src/mcp/` は `disk`・`roms/cpm` を読まない |
| UI | `Workbench` の CP/M モード（起動・Reset・ディスクの操作・過去の位置で受けない）、モードの切り替え（標準の側が残る）、ディスクのパネル、URL（`mode`）、辞書（日・英の鍵がそろう） |
| できあがったサイト | `check:dist`（S3b-7）。CSS が変わらないこと（足したクラスの分を除く） |
| ブラウザ | 起動、コマンド、ファイルを入れる、イメージの保存 → 開くの往復、モードの切り替え、過去の位置の注意、4 MHz（起動と `DIR` の間の実測） |

既存のテストは、すべて通ったままにする。足したテストは、変異チェックで確かめる。ZEXDOC は走らせない。

### S3b-11. 実装計画

| ステップ | 内容 | 主な場所 |
| :--- | :--- | :--- |
| 0 | 合意の結果（S3b-12 の答え）を設計書に。要件書の残り（4 節のポートの表の `0x30`–`0x37`（例）を `0x30`–`0x34` に、ロードマップの行）。CLAUDE.md の構成図（よければ）。`theme.css` の `@source not` | `docs/`、（`CLAUDE.md`）、`src/ui/theme.css` |
| 1 | core: 仮想ディスク、ポートの名前、ボードのモード。解説の層にボードの形。単体テストと履歴のテスト | `src/core/`、`src/explain/`、`tests/core/`、`tests/explain/` |
| 2 | `src/disk/`: 形とファイルの読み書き。境界のテスト | `src/disk/`、`tests/disk/`、`tests/mcp/boundaries.test.ts` |
| 3 | OS その 1: `head.s`・BIOS・コンソールの BDOS・CCP のプロンプトまで。`Makefile` とビルド済み。**大きさの見込みを測る**。起動して `A>` が出るテスト | `os/cpm/`、`tests/os/` |
| 4 | OS その 2: ディスクとファイルの BDOS、CCP の組み込みと `.COM` の実行。結合テスト | `os/cpm/`、`tests/os/` |
| 5 | `.COM` のサンプル（`HELLO`・`COPY`）と `README.TXT`、`src/roms/cpm/`、部品の組み立て、`check:dist`・`vite.config.ts` | `os/cpm/apps/`、`src/roms/cpm/`、`src/ui/model/`、`scripts/` |
| 6 | UI その 1: モードの切り替え、`Workbench` のモード、`?mode=cpm`、Reset、速度、エディタなどの案内、標準モードへの確かめ | `src/ui/`、`tests/ui/` |
| 7 | UI その 2: ディスクのパネル、過去の位置の注意、離れるときの確かめ、辞書 | `src/ui/`、`tests/ui/` |
| 8 | 仕上げ: README（英・日）、`os/cpm/README.md`、ブラウザでの確かめ、4 MHz、設計とコードの突き合わせ | README、`docs/architecture.md` |

各ステップで、型の検査・lint・テスト・ビルド・`check:dist`・`build:mcp` を通し、変異チェックで足したテストを確かめる。記録は S3b-13 に書く。OS のビルドは、手元の SDCC 4.6.0（入っている）で行う。新しく入れる道具は無い。

### S3b-12. 確認事項

1. **BDOS の機能 0（System Reset）を足すか**（要件の一覧は 1・2・6・9・10・11 と 12〜23・25・26。「必要に応じて微調整可」）
   * 案 A（勧める）: 0 だけを足す。プログラムの終わり方として広く使われ、中身はウォームブートへ飛ぶだけ。
   * 案 B: 0 に加えて、24（ログイン中のドライブ）と 32（ユーザー番号。いつも 0）も足す（どちらも数行）。
   * 案 C: 足さない（0 を呼ぶと `0xFF` が返り、プログラムは終わらない）。
   * **答え**（2026-12-18）: 案 A（0 だけを足す。要件書の一覧にも入れた）。
2. **OS の名前と、起動のときの表示**（「CP/M」は、もとの製品の名前なので、この OS の名前にはしない。モードの名前は、要件のとおり「CP/M」）
   * 案 A（勧める）: 「Z80 Lens DOS」。起動のとき `Z80 Lens DOS (CP/M 2.2 compatible subset)` と TPA の大きさを出す。
   * 案 B: 名前を付けない（`CP/M 2.2 compatible OS for Z80 Lens` とだけ出す）。
   * **答え**（2026-12-18）: 案 A（「Z80 Lens DOS」）。
3. **ディスクの形**（要件は「自作 BIOS の 1 フォーマットに固定」）
   * 案 A（勧める）: 8 インチ・片面・単密度（S3b-5。256,256 バイト、ファイルに 241 KB）。CP/M のいちばん標準の形で、cpmtools などの道具の定義（`ibm-3740`）と同じ並びなので、外で作ったイメージと行き来できる見込みがある。
   * 案 B: 同じ大きさで、スキュー無し。作りは少し簡単（表が 1 つ減る）だが、外の道具とは合わない。
   * 案 C: もっと大きい形（数 MB）。ディレクトリの形が変わり（16 ビットの番号）、OS と `src/disk/` が大きくなる。
   * 案 A でも、cpmtools との行き来を実際に確かめるには、cpmtools を入れる必要がある（入れるには承認が要る）。**入れずに、形の値と式でのテストまで**にするつもり。
   * **答え**（2026-12-18）: 案 A。cpmtools は入れない。
4. **「ファイルを入れる…」が受けるファイル**（要件は「単体 `.COM` ファイル」）
   * 案 A（勧める）: どのファイルでも（`.COM`・テキストなど。名前が 8 + 3 文字に収まるもの）。`TYPE` や `COPY` を試す材料を入れられる。
   * 案 B: `.COM` だけ。
   * **答え**（2026-12-18）: 案 A（要件書の文も「単体のファイル（`.COM`・テキスト等）」にした）。
5. **保存していないディスクの変更があるときの、ページを離れる前の確かめ**（要件は「設計に委任」）
   * 案 A（勧める）: 出す（ブラウザの標準の確かめ。変更があるときだけ）。CP/M モードから標準モードへ戻るときも、ページの中で確かめる。
   * 案 B: 出さない（変更は、黙って消える）。
   * **答え**（2026-12-18）: 案 A。
6. **B: ドライブの初め**
   * 案 A（勧める）: 空のディスクが入っている（`COPY A:… B:…` をすぐ試せる。「ディスクが入っていない」の誤りの道を作らずに済む）。
   * 案 B: 入っていない（イメージを開くまで、B: は誤り）。
   * **答え**（2026-12-18）: 案 A。
7. **標準モードの状態を残すか**（要件は「モード切替時はボードの Reset と履歴の消去を伴う」）
   * 案 A（勧める）: 標準モードの `Workbench` を残し、CP/M モードへ入るときに Reset する（S3b-8 (a)）。エディタのソースとブレークポイントが残る。
   * 案 B: どちらの向きも、作り直す（標準モードへ戻ると、最初のサンプルから。書きかけのソースは消えるので、入る前に確かめを出す）。
   * **答え**（2026-12-18）: 案 A。
8. **CLAUDE.md の構成図**に足してよいか（CLAUDE.md は利用者のファイルなので、聞く）: `os/cpm/`（CP/M 互換 OS のソースとビルド済み）、`src/disk/`（ディスクの形とファイル。純粋 TS）、`devices/` の行に仮想ディスク、`roms/` の行に CP/M の部品。
   * **答え**（2026-12-18）: 足す（ステップ 0 で足した）。
9. **要件書に入れた文**（この設計の前に入れた。答えの指示のとおり）: Stage 3b の節は、答えの改訂版をそのまま。Stage 3 の前書き・キー入力・サンプルの 3 か所は、答えの要点のとおりに書き足した。**Stage 3a の UI の段落は、答えの文に置き換えるときに、元の文にあった 3 点（既定は閉じる・自動で開く、4 MHz の維持、エディタやターミナルと競合させない）を残した**（答えは「微修正」としていて、この 3 点を外す意図は読み取れなかった）。これでよいか。
   * **答え**（2026-12-18）: よい。ステップ 0 で、合意の結果も要件書に入れた（BDOS の 0、ポート `0x30`–`0x34`、入れられるファイル、4 節のポートの表、ロードマップの行）。

設計の中で決めたこと（変えたければ言ってください）:

* セクタの受け渡しは、データのポートで 1 バイトずつ（DMA にしない。S3b-4）。
* ポートは `0x30`–`0x34` の 5 つ。
* OS は `0xD000` から。収まらなければ `0xC900` まで下げ、それでも無理なら相談（S3b-6 (a)）。
* CCP は TPA の外にいて、ウォームブートで読み直さない。起動は、ホストが OS を RAM に置く（ブートセクタは無い）。
* CP/M モードの Reset は、OS を置き直すコールドブート。ディスクとターミナルの画面は残る。
* 世の中の CP/M のソフトが動くことは、完了の条件にしない。BIOS の入口とディスクの表は標準の形で置くが、確かめるのは自作のものだけ。
* ランダムアクセス・ユーザー番号・属性・SUBMIT は作らない。
* ディスクの操作（開く・入れる・戻す）は、実行中でも受ける（プロンプトで待っている間に使うものなので）。プログラムがディスクに書いている最中に重なると、中身が壊れうる（実機で、書いている最中にディスクを抜くのと同じ。既知の限界として README に書く）。過去の位置では受けない。
* 同じ名前のファイルを入れると、置き換える（知らせに書く）。ファイルを 1 つずつ取り出す口は作らない。
* `?mode=cpm` と `code`・`sample` が一緒なら、標準モードで開く。モードは URL に書き戻さない。
* CP/M モードでは、ファイルのドロップを受けない。
* ターミナルは変えない（ベルは、今のとおり `·`）。
* MCP は変えない。

### S3b-13. 実装の記録

**ステップ 0（合意の結果）** — `80f351c`

* 設計書に確認事項の答え（すべて勧める案）、要件書に合意の結果（BDOS の 0、ポート `0x30`–`0x34`、入れられるファイル、4 節のポートの表、ロードマップの行）、CLAUDE.md の構成図（`os/cpm/`・`src/disk/`・`devices/`・`roms/`）、`theme.css` の `@source not '../../os'`。
* **このコミットでは、テストが 1 件落ちていた**（`tests/mcp/boundaries.test.ts` が、`theme.css` の `@source` の行の並びを見ている。ステップ 0 では `tests/scripts`・`tests/bsp` だけを走らせて、気づかなかった）。ステップ 1 で、期待する並びに `os` の行を足して直した。ステップの終わりには、テストの全部を走らせる。

**ステップ 1（core: 仮想ディスク・ボードのモード、解説の層）**

* `src/core/devices/disk-controller.ts`（新しい）: `DiskController`。S3b-4 のとおり。決めた細部:
  * 電源を入れたときのレジスタは、ドライブ 0・トラック 0・セクタ 1。バッファは 0 で埋まっている。
  * 読むコマンドは、新しい配列に読む（前のバッファの配列は、戻すときのために、変化が持つ）。データのポートの読み書きは、1 回につき変化を 1 つ届ける（読みは位置だけ、書きは位置と前の値）。
  * コマンド 1 つの変化（誤りの印・位置・「入れ替わった」の印・バッファ）は、1 つにまとめて届ける。何も変わらないコマンドは、届けない。
  * `reset()` は「入れ替わった」の印も消す（ボードの Reset の後、OS はどのみちディスクを選び直す）。ディスクの中身と版の番号は残す。
  * 先頭のポートを替えられる（`basePort`。ほかのデバイスと同じ）。5 つが `0xFF` までに収まらなければ断る。
* `src/core/devices/ports.ts`: `PORT_DISK_BASE`・`PORT_DISK_DRIVE`・`PORT_DISK_TRACK`・`PORT_DISK_SECTOR`・`PORT_DISK_COMMAND`・`PORT_DISK_DATA`。
* `src/core/board/board.ts`: `BoardMode`、`CPM_MEMORY_MAP`、`memoryMapOf(mode)`、`BoardOptions.mode`、`board.mode`・`board.disk`。`mode` が 2 つの値のどちらでもなければ `RangeError`。CP/M モードでは、キー入力をバスにも履歴にも渡さない（デバイスの並びは、標準モードでは今までと同じ）。`reset()` がディスクのレジスタを戻す。
* `src/explain/`: `explainStep(step, after, mode = 'standard')`、`memoryArea(address, mode)`、`portDevice(port, direction, mode)`。ポートの機器の種類に 6 つ（`'disk-drive'`・`'disk-track'`・`'disk-sector'`・`'disk-status'`（`0x33` を読む）・`'disk-command'`（`0x33` へ書く）・`'disk-data'`）を足した。UI の辞書（日・英）にも足した。**UI が `explainStep` にモードを渡すのは、ステップ 6**（今は、UI は標準モードだけ）。
* テスト（足したもの）: `tests/core/devices/disk-controller.test.ts`（44 件）、`tests/core/board/stage3b.test.ts`（17 件）、`tests/explain/stage3b.test.ts`（12 件）、`tests/explain/state.test.ts`（CP/M モードの領域とポート）、`tests/ui/model/explain-text.test.ts`（辞書の使い残しの確かめに、ディスクのポートの場合）。
* 確かめ: 型の検査 0、lint 0。テストは 213 ファイル・8,439 件が通過（1 件はスキップ）。ビルドの CSS は `index-Rfdu4-Oh.css` 28.12 kB のまま。JS は `index-OY_Xuaia.js` 330.39 kB（325.87 kB から。ディスクのデバイスと、辞書の文の分）。`check:dist` は問題なし（9 ファイル）。`build:mcp` は 1,513.32 kB。
* 変異チェック: 49 件を当てて、48 件を検出。残る 1 件（命令の取り出しの矢印で、領域にモードを渡さない）は、同じ動きになる変異（矢印を作るところで、領域をモードから出し直すので、結果が変わらない）。途中で、解説の層の 3 件が生き残った（テストの助けの関数が、同じ番地の領域を、後に出てきた値で上書きしていた）ので、出てきた領域をすべて集める形に直した。

**ステップ 2（`src/disk/`: ディスクの形とファイルの読み書き）**

* `src/disk/format.ts`（形の定数、スキューの表、`recordOffset`・`blockRecordOffset`）、`file-name.ts`（`toCpmFileName` と、件の 11 バイトとの行き来）、`file-system.ts`（`checkDiskImage`・`createBlankDisk`・`listFiles`・`diskUsage`・`readFile`・`writeFile`・`deleteFile`・`buildDisk`）、`index.ts`。何も import しない。
* 設計に足した・決めた細部:
  * `diskUsage(image)`（使っている・空いているブロックと件の数。パネルの「空き」に使う）を足した。
  * どの関数も、渡したイメージを書き換えない。`writeFile`・`deleteFile` は、新しいイメージを返す（書けなかったときは理由だけを返し、何も変わらない）。大きさの違うイメージを渡すと例外（UI は、先に `checkDiskImage` で見る）。
  * 名前に使えない文字は `< > . , ; : = ? * [ ]`・空白・制御文字・ASCII でない文字。`_`・`-`・`$`・`#` などは使える（この OS の CCP も、同じ区切りにする）。区切りは最後の `.`。
  * 一覧の大きさは、番号のいちばん大きい件まで（番号 × 128 + その件のレコードの数）。名前の順に返す。
  * 使っているブロックと件は、どのユーザー番号の件も数える（ほかの番号のファイルを上書きしない）。ディレクトリのブロック（0・1）と範囲の外の番号は、ファイルのブロックとして数えず、読むときは 0 で埋める。レコードの数が 128 を越える値は 128 として読む。でたらめな中身でも例外を出さない。
  * 空のファイルは、件が 1 つ（レコード 0、ブロック無し）。16 KB ちょうどは 1 件（レコード 128）。
* テスト: `tests/disk/format.test.ts`（形の値、core の値と同じこと、スキューの表を作り方の式からも出して比べる、レコードの位置）、`tests/disk/file-system.test.ts`（名前、往復、件の中身、いっぱい、置き換え、消す、ほかの道具が作った形、でたらめな中身）、`tests/disk/boundaries.test.ts`。合わせて 91 件（ほかに、`tests/mcp/boundaries.test.ts` の「`src/` のほかのフォルダーは `src/mcp` を import していない」が、`src/disk` の分で 1 件増えた）。
* 確かめ: 型の検査 0、lint 0。テストは 216 ファイル・8,531 件が通過（1 件はスキップ）。ビルドの CSS は `index-Rfdu4-Oh.css` 28.12 kB、JS は `index-OY_Xuaia.js` 330.39 kB のまま（`src/disk/` は、まだ UI から使っていない）。`check:dist` は問題なし。`build:mcp` は 1,513.32 kB のまま。
* 変異チェック: 53 件を当てて、52 件を検出。残る 1 件（名前を、最後でなく最初の `.` で分ける）は、同じ動きになる変異（`.` が 2 つ以上ある名前は、どちらの分け方でも、片方に `.` が残って断られる）。途中で 1 件（件の番号の上位を読まない）が生き残ったので、上位が 1 の件のテストを足した。

**ステップ 3（OS その 1: 入口・BIOS・コンソールの BDOS・CCP のプロンプト）**

* `os/cpm/`（新しい）: `Makefile`、`.gitignore`（`obj/`）、`src/head.s`・`os.h`・`bdos.c`・`ccp.c`、`build/zlos.ihx`・`zlos.noi`・`zlos.cksum`（ステップ 5 で、サンプルのソースも入れて `sources.cksum` に名前を替えた）。
  * `head.s`: `0xD000` の `JP`、BIOS の入口の 17 個、コールドブート（変数を 0 に、`0x0003`・`0x0004` を 0 に、挨拶）、ウォームブート（ページ 0 の 2 つの `JP` を作り直す）、BDOS の入口（スタックの切り替え、IX・IY を守る）、コンソール、セクタの読み書き、BIOS のディスクの入口、スキューの表、DPB・DPH。
  * `bdos.c`: 振り分けと、機能 0・1・2・6・9・10・11・12・13・14・25・26。一覧に無い番号は `0xFFFF`。**ファイルの機能（15〜23）は、ステップ 4**（今は、一覧に無い番号と同じ答え）。
  * `ccp.c`: プロンプト、1 行を読む、大文字にする、`A:`・`B:`、ほかは「名前`?`」。**組み込みのコマンドと `.COM` の実行は、ステップ 4。**
* **大きさ（測った値）:** コードと定数 1,464 バイト（`0xD000`–`0xD5B7`）、変数 459 バイト（`0xF800`–`0xF9CA`）。コードに使えるのは `0xF800` までの 10,240 バイトで、今は 14%。スタックには、変数の上に 1,588 バイトが残る。ステップ 4 で足す分（ファイルの BDOS と、CCP の組み込み）を入れても、`0xD000` のままで収まる見込み（始まりを下げる話は、要らなそう）。
* 決めた・確かめた細部:
  * **SDCC 4.6.0 の引数の受け渡し**（小さな C を組み立てて、出たコードで確かめた）: 1 つ目が 8 ビットなら `A`、16 ビットなら `HL`。2 つ目は、（8, 16）なら `DE`、（16, 16）なら `DE`、（8, 8）なら `L`。3 つ目からはスタック。戻りは、8 ビットが `A`、16 ビットが `DE`。`IX` は呼ばれた側が守り、`IY` は壊してよい。`head.s` は、この決まりで C とつなぐ（BDOS の入口は、`C` を `A` に移して `bdos(u8, u16)` を呼び、戻りの `DE` を `HL` へ）。
  * `--opt-code-size` のコードは、関数の入口で `___sdcc_enter_ix` を呼ぶ。`--nostdlib` なので、`head.s` に置いた。定数での割り算は、ライブラリの関数を呼ぶので書かない（掛け算とシフトは、その場のコードになる）。
  * OS のスタックは `0xFFFF` から下へ。BDOS の入口は、呼ぶたびに OS のスタックの上の端から使う（BDOS の中から BDOS を呼ぶことは無い）。
  * 改行の決まり: プロンプトの前に CRLF。1 行を読み終えると CR だけを出す。出すものがあるコマンドは、自分で CRLF を出してから始める（何も出さないコマンド（`B:`）の後に、空の行ができない）。
  * `0x0004` の上の 4 ビット（CP/M のユーザー番号）は見ない。下の 4 ビットが無いドライブなら、ウォームブートは A: にする。
  * ステータスのビットとコマンドの値は、`head.s` で名前を付けた（テストが、ボードの実装の値と比べる）。
  * **`build/zlos.cksum`**（設計に足した）: `make` が、`Makefile` とソースの `cksum`（POSIX の決まりの値）を書き出す。テストが、今のファイルから同じ値を計算して比べるので、ソースを直して `make` し忘れた（ビルド済みが古い）ことを、SDCC の無い場所でも見つけられる。足した理由は下の変異チェックの項。
  * `Makefile`: 途中のファイルは `obj/` に作り、`build/` には 3 つだけを写す（`build/` が無ければ作る）。`make clean` は `obj/` だけを消す。`bsp/sdcc/` の `Makefile` にある `.SECONDARY:` は、ここでは使わない（`make clean` の後の `make` が、何も作り直さなくなるので）。（後で: サンプルの `.rel` だけは、名前を並べた `.SECONDARY` に入れた。OS の C の `.rel` は、`.SECONDARY` に入れず、名前を挙げた規則で作る（入れると、`make clean` の後の `make` が OS を作り直さない）。S3b-14 の再レビュー（1 回目）の 4）
* テスト（`tests/os/`。95 件）: `machine.ts`（助け: ビルド済みのイメージを CP/M モードのボードに載せ、コンソールの入力待ち（記号の一覧にある、入力を待つ輪の番地）まで走らせる。テストの中の小さな `.COM` は、このプロジェクトのアセンブラで作る）、`boot.test.ts`（イメージの並び、起動（RAM が何で埋まっていても）、変数を 0 にする、行の入力、ドライブの切り替え、コンソールの BDOS を 1 つずつ、BIOS のコンソール）、`bios.test.ts`（BIOS のディスクの入口、DPH・DPB とスキューの表が `src/disk/` の形と合う）、`files.test.ts`（ライセンスの行、`Makefile`、`make clean`、`head.s`・`os.h` の値がボードと `src/disk/` の値と合う、ビルド済みがソースと合う）。
* 確かめ: 型の検査 0、lint 0。テストは 219 ファイル・8,626 件が通過（1 件はスキップ）。ビルドの CSS は `index-Rfdu4-Oh.css` 28.12 kB、JS は `index-OY_Xuaia.js` 330.39 kB のまま（OS は、まだサイトに入れていない）。`check:dist` は問題なし（9 ファイル）。`build:mcp` は 1,513.32 kB のまま。
* 変異チェック（ソースを 1 か所変えて、SDCC で作り直し、`tests/os` が落ちるかを見る）: OS のソース 105 件を当てて、104 件を検出。残る 1 件（BDOS の入口で IY を守らない）は、今は同じ動きになる変異（今の BDOS の C のコードは、IY を使わない。使うようになれば、「BDOS は IX・IY を変えない」のテストが見つける）。定数・`Makefile`・`.gitignore` の 26 件は、すべて検出。
  * 途中で 9 件が生き残ったので、テストを足した: 書く前にデータのポートの位置を戻す、DPH の置き場と C の変数が重ならない、`0x0004` が 2（境目）・上の 4 ビット、`B:FOO`・`B:.X`・`B: X`・`B`（切り替えではない）。
  * **1 回目の変異チェックは、結果が当てにならなかった。** macOS の `make`（3.81）は、ファイルの新しさを秒の単位で比べるので、1 秒の中で書き換えて作り直すと、古いままのことがあった（終わった後の `build/` も、変異の入ったソースから作ったものになっていて、チェックサムの比べで気づいた）。検査の道具を、必ず作り直す形（`make -B`）に直してやり直し、ビルド済みが古いことを見つけるテスト（`zlos.cksum`）を足した。

**ステップ 4（OS その 2: ファイルの BDOS、CCP の組み込みと `.COM` の実行）**

* `os/cpm/src/bdos_file.c`（新しい）: 機能 15〜23。`bdos.c` の振り分けに足した。`ccp.c`: `DIR`・`TYPE`・`ERA`・`REN` と、`.COM` の実行。`head.s`: ディレクトリの置き場と割り当ての場所を C の変数に移した（DPH は、その番地を指す）。
* **大きさ:** コードと定数 4,537 バイト（`0xD000`–`0xE1B8`。使える 10,240 バイトの 44%）、変数 472 バイト。`0xD000` のままで収まった（始まりを下げる話は、無くなった）。
* **速さ（4 MHz に直した時間。ヘッドレスで測った T ステートから）:** 起動 0.02 秒、`DIR`（3 件）0.08 秒、`DIR`（64 件）0.45 秒、52 KB の `.COM` の読み込み 0.6 秒、30,000 文字の `TYPE` 1.7 秒。
* 決めた細部（BDOS）:
  * 覚えるのは、ディレクトリのレコード 1 つと、ドライブごとの割り当てのビット（CP/M と同じ向き: ブロック b は、b / 8 バイト目の、上から b % 8 桁目）。割り当ては、そのドライブを初めて使うとき・機能 13 とウォームブートの後・ホストがディスクを入れ替えたとき（ステータスの bit7）に、ディレクトリを読んで作り直す。「入れ替わった」の印は、読む前に消す（読んでいる間にまた入れ替わったら、次の機能で、もう一度作り直す）。
  * ディレクトリを書き換えたら、ほかのレコードへ移る前と、機能の終わりに、ディスクへ書く（ホストが見るディスクの中身は、機能が終わるたびに正しい）。書いている途中のファイルのブロックは、閉じるか、16 KB を越えて次の件へ移るまで、ディレクトリに載らない（CP/M と同じ）。
  * 空きは、ブロックも件も、番号の小さい方から使う（`src/disk/` と同じ。**同じファイルを書いたディスクは、OS が書いても `src/disk/` が書いても、1 バイトも違わない** ことを、テストが見る）。
  * 割り当てを数えるときは、どのユーザー番号の件も数える。範囲の外のブロックの番号（ディレクトリのブロックと、243 から上）は、数えない・空きに戻さない（ビットの置き場の外を書かない）。探す・開く・消すのは、ユーザー番号 0 の件だけ。名前の上の桁（属性）は、比べるときに落とす。
  * 開く（15）は、件の名前も FCB に写す。作る（22）・名前を替える（23）は、名前に `?` があれば `0xFF`（CP/M は、そのまま作ってしまう）。作るは、件の番号が 31 を越えていても `0xFF`。同じ名前のファイルがあっても、作るは断らない（CP/M と同じ。プログラムが、先に消す）。
  * 書く（21）の戻り: 0 = 書けた、1 = ディレクトリがいっぱい（次の件を作れない・今の件が無い・件の番号が上限）、2 = ディスクがいっぱい。読む（20）の戻り: 0 = 読めた、1 = 終わり（次の件が無い・レコードの数を越えた・ブロックが無い）。終わりの後も、FCB は最後の件のまま。
  * 探す（17・18）は、FCB の件の番号が `?` なら、すべての件を返す。そうでなければ、その番号の件だけ（`DIR` は 0 で探すので、16 KB を越えるファイルも 1 回だけ出る）。18 は、17 が受け取った FCB を使う。ウォームブートと機能 13 の後は、17 を呼ぶまで `0xFF`。**FCB のドライブに `?` を書く形（消した件も含めて、すべてを返す）は、持たない**（無いドライブとして扱う）。
  * デバイスが誤りを返したとき（壊れたディレクトリが、範囲の外のブロックを指している、など）は、`Bdos Err: Bad Sector` を出してウォームブート。FCB のドライブが無いドライブなら、`Bdos Err: Select`。
* 決めた細部（CCP）:
  * 名前の区切りは、空白と `= . : ; < > , [ ]`（`src/disk/` が名前に使わせない文字と同じ）。`*` は、残りを `?` で埋める（後ろに続く文字は捨てる）。名前の 9 文字目から・拡張子の 4 文字目からは、捨てる。
  * `DIR`: 1 行に 4 つ、`A: NAME     EXT : NAME     EXT` の形（ディレクトリの順）。行の頭の文字は、見たドライブ。無ければ `No file`。名前を書かなければ、すべて。拡張子を書かなければ、拡張子の無いファイルだけ（CP/M と同じ）。
  * `TYPE`: `0x1A` の前まで出す。出している間にキーを押すと、そのレコード（128 バイト）で止まる（押したキーは捨てる）。無ければ `No file`。名前が無い・`*` や `?` があるときは、引数の語に `?` を付けて答える。
  * `ERA`: 無ければ `No file`。`*.*`（名前も拡張子も、すべて `?`）のときは `ALL (Y/N)?` と聞き、`Y`・`y` の 1 文字だけで消す。
  * `REN 新=今`: 新しい名前のファイルがあれば `File exists`、今の名前のファイルが無ければ `No file`。ドライブは、どちらの側に書いてもよい（2 つが違えば、`?` を付けて答える）。`=` が無い・名前が空・`*` や `?` があるときも、`?`（レビューの後: 名前の本体だけが空のもの — `.TXT` — も `?`。S3b-14 の 13）。
  * 組み込みのコマンドは、ドライブも拡張子も付けていないときだけ（`A:DIR` は、`DIR.COM` を探す）。
  * `.COM` の実行: 拡張子を付けた名前・`*` や `?` のある名前・無い名前は、「名前`?`」。読んだら、改行してから呼ぶ。TPA（52,992 バイト）にちょうど入る大きさまで読める。入らなければ、呼ばずに `Bad load`（OS の上には読まない。レビューの後: 空の `.COM` も `Bad load`。S3b-14 の 11）。引数は、`0x0080` に長さ・文字（大文字。コマンドの名前の後ろの空白から）・0、`0x005C`・`0x006C` に FCB の形（16 バイトずつ）、`0x007C` に 0。読んだ後、DMA は `0x0080` に戻す。
  * **プログラムが `RET` で戻っても、ウォームブートを通る**（`JP 0`・BDOS 0 と同じ道。設計では CCP に直に戻るとしていた）。閉じなかったファイルが取ったブロックを、ディレクトリから数え直して空きに戻すため。プログラムに渡すスタックは、OS の変数の中の 64 バイト（戻り先を 1 つ積んである）。
* テスト（`tests/os/`。足したもの 130 件、合わせて 225 件）: `ccp.test.ts`（61 件。コマンドごとの出力と、ディスクの結果を `src/disk/` で読む。`.COM` の読み込み・引数・戻り方・大きさの境目。ホストがディスクを入れ替える）、`bdos-file.test.ts`（69 件。テストの中でアセンブルしたプログラムから、機能を 1 つずつ。書く → `src/disk/` で読む、`src/disk/` で書く → 読む、`src/disk/` が書いたものと 1 バイトも違わないこと、ディスクいっぱい（1,928 レコード）、ディレクトリいっぱい、16 KB の境目、2 つのドライブ、壊れた件）。
* 確かめ: 型の検査 0、lint 0。テストは 221 ファイル・8,756 件が通過（1 件はスキップ）。ビルドの CSS は `index-Rfdu4-Oh.css` 28.12 kB、JS は `index-OY_Xuaia.js` 330.39 kB のまま。`check:dist` は問題なし（9 ファイル）。`build:mcp` は 1,513.32 kB のまま。
* 変異チェック: ステップ 4 のコードに 207 件を当てて、206 件を検出。残る 1 件（次の件を作れなかったときに、前の件を書き戻さない）は、同じ動きになる変異（その前に、次の件と空きの件を探してディレクトリを端まで読むので、レコードを移るところで、もう書き戻されている）。ステップ 3 の「BDOS の入口で IY を守らない」は、ファイルの機能を足した後も、同じ動きのまま（SDCC が出した BDOS のコードは、IY を使っていない）。
  * 途中で 10 件が生き残ったので、テストを足した: ほかのユーザー番号の件・33 件目から後ろの件のブロックを数える、ウォームブートの後に割り当てを作り直す（閉じなかったファイルのブロックが空きに戻る。A:・B:）、`*` の後ろの文字、英字でない文字と `:`、名前が空のコマンド、`TYPE` の後の `.COM` の実行。
  * 止まらなくなる変異（読み書きの位置を進めない、など）では、テストが上限（240,000,000 T ステート）まで走るので、変異チェックのときは、最初の失敗で止める（`--bail=1`）。
  * テストのプログラムの FCB は、後ろの 20 バイトも 0 を書く（`DS` は、プログラムのバイト列に入らない。前のプログラムの値が残って、位置が 0 でなくなった）。

**ステップ 5（`.COM` のサンプル、CP/M モードの部品、`check:dist`）**

* `os/cpm/apps/`（新しい）: `com_crt0.s`（`.COM` の起動コード）、`cpm.h`（BDOS を呼ぶ関数・機能の番号・ページ 0 の場所）、`hello.c`、`copy.c`。`os/cpm/disk/README.TXT`（初期ディスクに入れる説明。ASCII、1 行 64 文字まで、改行は LF）。`Makefile` に、サンプルの組み立てを足した。
  * **大きさ:** `HELLO.COM` 155 バイト、`COPY.COM` 495 バイト（変数 36 バイトは、ファイルに入らない）。
  * 起動コード: スタックを TPA の上の端（`0x0006` の値）から下へ取り、変数を 0 にして、`main()` を呼ぶ。戻ったら `JP 0`。`bdos()` は、IX を守ってから `0x0005` を呼ぶ。SDCC が呼ぶ助け（`___sdcc_enter_ix`）も置く（今の 2 つのサンプルは使わないが、C で `.COM` を書く人のプログラムが、リンクで止まらないように）。
  * サンプルは `--code-loc 0x0100 --data-loc 0` でリンクする（変数が、コードと定数のすぐ後ろに続く）。起動コードに領域の並びを書かなくても、同じイメージになる（書いたものと 1 バイトも違わないことを確かめて、外した）。
  * `COPY 元 先`: 名前が足りなければ使い方、`*`・`?` があれば `Wildcards are not supported`、同じファイル（ドライブと名前）なら `Same file`、元が無ければ `No file`（先に同じ名前のファイルがあっても、消さない）。先を消して作り直し、128 バイトずつ写す。作れなければ `Directory full`、書けなくなったら、途中までのファイルを閉じて消し、`Disk full`。終わりに閉じて `Copied`。
  * **`build/` に置くものが変わった:** サンプルの `hello.ihx`・`copy.ihx` と、その記号の一覧（`hello.noi`・`copy.noi`。テストが、関数と変数の番地を名前で読む。BSP のサンプルと同じ）。ソースの検査の値は、サンプルのソースも入れて、`zlos.cksum` から `sources.cksum` に名前を替えた。
* `src/roms/cpm/`（新しい）: `index.ts`（`CPM_PARTS`）と `raw-text.d.ts`。`src/ui/model/cpm-kit.ts`（`buildCpmKit`）、`src/ui/cpm-kit-loader.ts`（`loadCpmKit`）。作りは S3b-7 のとおり（設計の文を、できたものに合わせて直した）。
  * 設計と違えたところ: 組み立て（`src/ui/model/`）は、部品を引数で受け取る。`import()` は、`src/ui/` の直下の別のファイルに置いた（`src/ui/model/` は、`src/roms/` を読まない決まりのまま）。
  * **画面は、まだ `loadCpmKit` を呼ばない**（ステップ 6）。今のサイトには、部品も組み立ても入らない（JS は変わらない）。
* `scripts/check-dist.mjs`: OS のイメージ（`zlos.ihx` の頭の 45 バイト。そのままの文字・16 進の文字・Base64・Base64URL）が、始めに読むファイルに無いこと、ほかのファイルのうち OS があるのは 1 つまでであること。**「ちょうど 1 つある」にするのは、画面が部品を読むようになるステップ 6**（今は、どこにも無いのが正しい）。
  * 始めに読むファイル: `index.html` が読むファイル（先読みも）と、そこから普通の import でたどれる JavaScript。たどるのは、`from "./x.js"`・`import "./x.js"` の形（正規表現。文字列の中の同じ形にも当たるので、多めに数える側にずれる）。`import("./x.js")` はたどらない。
  * 目印にするのは OS のイメージだけ（初期ディスクの 3 つは、同じモジュールが読むので、OS と一緒に動く）。
  * **本物の Vite で確かめた**（`main.tsx` を一時的に書き換えて、別のフォルダーへ組み立てた。終わりに元へ戻した）: `loadCpmKit` を使うと、OS は別のファイル（`cpm-….js` 13.09 kB）に分かれ、`index.html` は先読みせず、`check:dist` は通る。`CPM_PARTS` を普通の import で読むと、最初の JS に入り、`check:dist` が止める。
* `vite.config.ts` は変えていない（`os/` を断つ仕組みは無い）。`src/ui/theme.css` の `@source not '../../os'` は、ステップ 0 で入れたもの。
* 境界のテスト:
  * `src/roms/`: `cpm/index.ts` だけが、決めた 4 つの行き先（`?raw` まで同じ文字）を読める（`tests/roms/boundaries.test.ts`）。
  * `src/` で `os/` を指すのは、その 4 つだけ。`src/roms/cpm/` を読むのは、`src/ui/cpm-kit-loader.ts` の `import()` だけ（`tests/roms/cpm.test.ts`。構文木で拾った参照を、行き先で見る）。
  * `src/ui/`・`src/ui/model/` は、`src/disk/` の公開の入口を読める（中のファイルは読めない）。`src/mcp/` は、`roms/cpm`・`disk`・`cpm-kit` を読めない（規則の例を足した）。
  * `src/disk/` の境界のテストは、相対パスを行き先で見る形に直した（`os/cpm/disk/README.TXT` の道筋に `disk` の区切りがあり、文字だけの見分けでは `src/disk/` と取り違えた）。
* テスト（足したもの 193 件）: `tests/os/apps.test.ts`（34 件。`HELLO` の出力・引数・スタック、`COPY` の写し方と断り方、起動コードの `bdos()`・`___sdcc_enter_ix`・変数を 0 にするところを、記号の一覧の番地で直に呼ぶ）、`tests/ui/model/cpm-kit.test.ts`（35 件。OS のイメージ、初期ディスクの中身、改行の直し方、壊れた部品、組み立てたもので OS が起動して `DIR`・`HELLO`・`TYPE`・`COPY` が動く、読み込みの入口）、`tests/roms/cpm.test.ts`（44 件）、`tests/scripts/check-dist.test.ts`（OS の置き場所の 30 件）、`tests/os/files.test.ts` と境界のテストへの追加。
* 確かめ: 型の検査 0、lint 0。テストは 224 ファイル・8,949 件が通過（1 件はスキップ）。ビルドの CSS は `index-Rfdu4-Oh.css` 28.12 kB、JS は `index-OY_Xuaia.js` 330.39 kB のまま。`check:dist` は問題なし（9 ファイル）。`build:mcp` は 1,513.32 kB のまま。
* 変異チェック:
  * サンプルと `Makefile`（1 件ごとに SDCC で作り直した）: 96 件を当てて、93 件を検出。残る 3 件は、同じ動きになる変異（文字を出す機能を 2 から 6 に替える: 印字できる文字では同じ。ディスクがいっぱいのときに、閉じずに消す: 閉じていない件のブロックは、プログラムが終わった後のウォームブートで空きに戻る。`___sdcc_enter_ix` の終わりを `PUSH HL`・`RET` にする: `JP (HL)` と同じ）。
  * 初めは 12 件が生き残ったので、直した: `bdos()` が IX を守ること・`___sdcc_enter_ix` は、記号の一覧を `build/` に置いて、テストから直に呼ぶ。起動コードが変数を 0 にすることは、`COPY` が自分で 0 を書いていて見えなかったので、`COPY` の重なった処理を外し、使い方の確かめを先にした（引数が無ければ、変数に触れずに終わる）。`COPY` の境目（名前の 1 文字目・拡張子の最後の文字の `?` と違い、1 つ目の名前だけが無い）と、`Makefile` の頼り先の行は、テストを足した。
  * TypeScript（組み立て・部品・読み込みの入口・`check:dist`・境界の規則）: 78 件を当てて、すべて検出（初めは 2 件が生き残り、規則の例を足した）。

**ステップ 6（UI その 1: モードの切り替え、CP/M モードの画面、`?mode=cpm`）**

* `Workbench`（`src/ui/model/workbench.ts`）: 作るときの選択 `cpm`（`CpmKit`）、写しの `mode`、`CPM_SPEED_ID`（`4mhz`）。Reset は、CP/M モードでは OS のイメージを置き直す（`board.loadProgram`）。標準モードだけの操作（`setSource`・`loadSource`・`loadPreset`・`assemble`・`loadHex`）は、CP/M モードでは例外。
  * B: には、何も入れない（デバイスの始めの中身が、空のディスクと同じ。入れる行を足しても同じ動きだったので、外した）。
* 解説と図: `buildExplainBand` が、写しのモードを `explainStep` に渡す。図の ROM・RAM の箱の番地の範囲は `memoryRangesOf(mode)`（CP/M モードは、RAM が `0x0000–0xFFFF`、ROM は空）。命令の解説のパネルと図は、モードを必ず受け取る（既定の値は持たない）。メモリのパネルは、もとからボードの領域を読んでいるので、変えていない。
* 画面（作りは S3b-8 のとおり。設計の文を、できたものに合わせて直した）:
  * `src/ui/ModeShell.tsx`（モードと 2 つの `Workbench`）、`src/ui/CpmApp.tsx`（CP/M モードの画面）、`src/ui/panels/` の `ModeToggle`・`ModeNotice`・`CpmSwitch`（サンプルの選択と、切り替える前の確かめ）・`CpmNotes`（エディタの代わりの案内、ドロップの知らせ）・`BoardRows`（2 つの画面で同じ、デバイスの段とメモリの段）。
  * `src/ui/url-mode.ts`（URL の `mode`）、`src/ui/hooks/use-code-arrival.ts`（CP/M モードの間の `#code=`）、`src/ui/hooks/use-lang-state.ts`（言語の持ち方。`App` から取り出して、2 つの画面で使う）。
  * `App` に足した props は 4 つ（どれも、無くてもよい）: `onLangChange`、`modeControl`（ヘッダーに置く切り替え）、`modeNotice`（ヘッダーの下の帯）、`startupPendingSampleId`（始めから出しておく、サンプルの確かめ）。`App` を直に描くテストは、変えずに通る。
  * `main.tsx`: CP/M モードの `Workbench` を作る関数（部品を読む `loadCpmKit` を呼ぶ）を `ModeShell` に渡す。`?mode=cpm` なら、描く前に読む。
  * 辞書: `mode` のまとまり（日・英）。「CP/M」のボタンの表示は、言語によらず同じなので、辞書に置かない（言語の切り替えの `JA`・`EN` と同じ）。
* 設計から決め直した・足したところ:
  * エディタの代わりの案内は、コードの段の上の、横いっぱいの帯にした（ソースのパネルの場所に置くと、広い画面で、ほとんど空の大きなパネルになる）。CP/M モードのコードの段は、逆アセンブル | フラグとレジスタ。
  * CP/M モードでサンプルを選んで戻るとき、標準モードのエディタに書いた内容があれば、標準モードの側で、読み込む前の確かめを出す（黙って上書きしない）。
  * `?mode=standard` を受ける（`mode` が無いときと同じ）。
  * 画面は、モードを切り替えるたびに作り直す（2 つの画面は別の部品）。`key` で作り直す仕組みは、要らなかった。
* `scripts/check-dist.mjs`: OS のイメージが、**どのファイルにも無ければ問題**にする（画面が部品を読むようになったので。ステップ 5 の「1 つまで」から、「始めに読むファイルには無く、ほかのファイルにちょうど 1 つ」になった）。テストの偽の dist には、後から読むファイルに OS を 1 つ置いた。
* **サイトの大きさ:** 最初の JS は `index-p4guMHn-.js` 348.35 kB（ステップ 5 の 330.39 kB から +17.96 kB。画面の部品・`src/disk/`・組み立て）。OS と初期ディスクは、別のファイル `cpm-By69hl9j.js` 13.06 kB（CP/M モードを選んだときに読む）。CSS は `index-Rfdu4-Oh.css` 28.12 kB のまま（足した画面は、今あるクラスだけで組んだ）。
* テスト（足したもの 115 件）: `tests/ui/model/workbench-cpm.test.ts`（19 件。作ったとき、起動して `A>`、`DIR`・`HELLO`・`COPY`、Step と戻る、Reset、断る操作、解説の領域と機器）、`tests/ui/url-mode.test.ts`（36 件）、`tests/ui/panels/mode-shell.test.tsx`（57 件。本物の `Workbench`・本物の OS・偽の時計で、画面の入れ替わり、読み込み中と失敗、標準モードの Reset と残るもの、言語、サンプルと `#code=` の確かめ、ドロップ、`?mode=cpm` で始める、モードの知らせ、ページに付ける受け取り手の数）、`tests/scripts/check-dist.test.ts`（3 件）。
* 確かめ: 型の検査 0、lint 0。テストは 227 ファイル・9,064 件が通過（1 件はスキップ）。`check:dist` は問題なし（10 ファイル）。`build:mcp` は 1,513.32 kB のまま。
* 変異チェック: 209 件を当てて、206 件を検出。残る 3 件は、同じ動きになる変異:
  * 読み込み中の重ねての読み込みを、`ModeShell` の側で断らない: 切り替えのボタンが止まっているので、画面からは 2 回目が届かない（ボタンを止めない変異は、検出される）。`ModeShell` の側の断りは、ボタンに頼らないための備え。
  * 一覧に無いサンプルの `id` で戻る・何も開かない戻り方をサンプルとして扱う: どちらも、画面からは起きない（選択には一覧の `id` しか無い。型も通らない）。
  * 初めは 7 件が生き残った。直したもの: 案内の「標準モードへ戻る」が、やめた `#code=` を開かないこと（テストを足した）、命令の解説のパネルが、モードを解説に渡すこと（ページ 0 への書き込みで、図の RAM の箱が光るテストを足した）、図の既定のモード（既定を無くして、必ず渡す形にした）、B: に空のディスクを入れる行（同じ動きなので外した）。
  * **変異チェックを、並列にした。** プロジェクトの写しを一時フォルダーに作り（`node_modules` は本体へのリンク。`git ls-files` を使うテストのために、写しを別のリポジトリにする）、8 つに分けて当てる。最初の失敗で止める（`--bail=1`）。始めに、写しの上で変異なしのテストが通ることを確かめる（通らなければ、すべてが検出に見える）。209 件が 113 秒（1 つずつでは 17 分）。走っている間も、本体のソースを書き換えられる。

**ステップ 7（UI その 2: ディスクのパネル、ディスクの操作、離れるときの確かめ）**

* `Workbench`: ディスクの操作 5 つ（`readDisk`・`loadDiskImage`・`addDiskFile`・`saveDiskImage`・`resetDisk`）と、写しの `disks`（S3b-8 (a)）。ドライブごとに、もとと「入れたとき・保存したときの版の番号」を持ち、デバイスの今の番号と比べて、保存していない変更があるかを決める。
* 画面: `src/ui/panels/DiskPanel.tsx`（「ディスク」のパネル。`CpmApp` の、デバイスの段のすぐ下）、`src/ui/model/disk-view.ts`・`disk-text.ts`（表示のための組み立てと、結果の文）、`src/ui/browser-disk-file.ts`（ファイルを読む・保存する。ブラウザとの間の薄い層）。
* 離れるときの確かめ（`CpmApp`・`CpmSwitch`）: 何も開かずに戻るときの帯、サンプル・URL のソースの確かめに足す文、`beforeunload`（S3b-8 (b)）。
* 辞書: `disk` のまとまりと、`mode.withDiskLoss`・`mode.leaveDirty`（日・英）。足す文は、文をつなぐ関数にした（英語は、あいだに空白が要る。前後に空白のある文は、辞書の決まりで置けない）。
* 設計から決め直した・足したところ:
  * ディスクを入れ替える操作は、そのドライブに保存していない変更があれば、先に確かめる（設計には、モードを切り替えるときの確かめだけがあった。黙って変更を捨てない）。
  * 「イメージを保存」の後は、もとの表示を、保存したファイルの名前にする（「初期ディスク」のままだと、変更の入った中身と合わない）。
  * 開く前の確かめは、大きさだけ（設計のとおり。中身がディスクの形かは、見ない。形でないイメージは、ファイルの一覧が空や乱れた名前になるだけで、OS は動く）。
  * 選んだファイルは、読む前に、名前と大きさで断る（大きなファイルを読んでから断らない）。
* **サイトの大きさ:** 最初の JS は `index-Dj05MZBD.js` 363.70 kB（ステップ 6 の 348.35 kB から +15.35 kB）。CSS は `index-qtoGqeRI.css` 28.19 kB（+0.07 kB。増えたクラスは、ドライブを横に並べる `lg:grid-cols-2` の 1 つだけ。前のコミットを別の場所で作り、クラスの一覧を比べて確かめた）。`cpm-By69hl9j.js` 13.06 kB は変わらない。
* テスト（足したもの 178 件）: `tests/ui/model/workbench-disk.test.ts`（46 件。本物のボード・本物の OS で、5 つの操作、OS が書いたときの変更、OS から見えること、Reset と履歴、過去の位置、作りの誤り）、`tests/ui/model/disk-view.test.ts`（34 件）、`tests/ui/model/disk-text.test.ts`（12 件）、`tests/ui/browser-disk-file.test.ts`（8 件。偽のブラウザ）、`tests/ui/panels/disk-panel.test.tsx`（78 件。パネルの表示と操作、入れ替える前の確かめ、読んでいる途中のファイル、過去の位置、`CpmApp` の中での離れるときの確かめと `beforeunload`）。
* 確かめ: 型の検査 0、lint 0。テストは 232 ファイル・9,242 件が通過（1 件はスキップ）。`check:dist` は問題なし（10 ファイル）。`build:mcp` は 1,513.32 kB のまま。
* 変異チェック（並列。51 秒）: 241 件を当てて、240 件を検出。残る 1 件は、同じ動きになる変異（ドライブの状態を前のものと比べるときに、「変更があるか」を比べない: もとと版の番号が同じなら、変更の有無も同じ）。
  * 初めは 3 件が生き残った。直したもの: ファイルを選ばずに閉じたときの扱い（例外が起きても React が受けて画面は変わらないので、例外が起きていないことを、テストで別に確かめる）。
  * 変異を書く前に、足りないテストを 3 つ見つけて足した: 変更の無いディスクを保存したときのもと、すでに変更があるディスクがまた変わったときの一覧、読んでいる途中に確かめを出したとき。
* 実機のブラウザでの確かめ（パネルの見え方、イメージの保存と開き直し、`beforeunload`）は、ステップ 8 で行う。

**ステップ 8（仕上げ: README、`os/cpm/` の README、ブラウザでの確かめ、4 MHz）**

* ルートの README（英・日）: 特徴に「CP/M モード」の項目、新しい節「CP/M モード」（番地とポートの表、コマンド、ディスクのパネル、ディスクがページの中だけにあること、書いている最中の入れ替えで中身が壊れうること（S3b-12 の既知の限界）、履歴とディスクの中身、標準モードだけのもの）、URL の `mode` の行と注意、MCP サーバーは標準モードのボードだけであること、ライセンスの表に Z80 Lens DOS の行（MIT。CP/M や、ほかの互換システムのコードは入っていない）。
* `os/cpm/README.md` と `README.ja.md`（新しい。ほかの README と同じに、英・日の 2 つ）: 必要なもの、ビルド、ファイル、メモリ、コマンド、BDOS の機能、ディスクの形と機器のポート、自分のプログラムの書き方。
  * 自分のプログラムの手順（`apps/mine.c` を作る → `make build/mine.ihx` → SDCC に付いている `sdobjcopy` で `.COM` にする → ディスクのパネルから入れる）は、書く前に通して試した: `sdobjcopy` の出力は、サイトが初期ディスクに入れる `HELLO.COM`・`COPY.COM` のバイトと同じ。試しに作った `MINE.COM` は、B: に入れて `B:MINE` で動いた。試したファイルは消した。
  * ディスクの形は、cpmtools の `ibm-3740` の定義と数を見比べただけで、cpmtools そのものでは試していないことを、README に書いた（S3b-12 の 3 のとおり）。
* テスト（足したもの 19 件）: `tests/os/files.test.ts`（10 件。`os/cpm/` の README の日英の対応と、書いた内容がコードと合うこと: ファイルの表、メモリの番地、CCP のコマンドと文、BDOS の番号と名前（振り分けの `case` と突き合わせる）、ディスクの形の数、機器のポートとコマンド、自分のプログラムの手順、リンクの印）、`tests/scripts/repository-files.test.ts`（9 件。ルートの README の CP/M モードの節: URL の `mode`、番地とポート、初期ディスクのファイル、イメージの大きさ、ライセンスの行）。
* **ブラウザでの確かめ**（Chrome。`npm run build` したものを `vite preview` で開いた。幅 1,680）:
  * `?mode=cpm` で開くと、CP/M モードで始まる（「CP/M」が押された状態。パネルは、命令の解説・ソース（案内）・逆アセンブル・フラグ・レジスタ・UART ターミナル・LED・DIP スイッチ・7 セグメント LED・ディスク（ドライブ A:・B:）・メモリ・スタック）。逆アセンブルは、フラグとレジスタの列と同じ高さで出る。ドライブは、横に 2 つ並ぶ。
  * Run で、挨拶と `A>`。キーボードから `DIR`・`COPY README.TXT B:COPY.TXT`・`DIR B:`・`HELLO world`・`TYPE NOTE.TXT` が動く。`COPY` の後、B: の一覧に `COPY.TXT`（640 バイト）と「変更あり」が出る。
  * ファイルを入れる: ファイルの欄にファイルを渡すと（ブラウザのファイルの選択の窓は、道具から操作できないので、欄に直に渡した）、一覧に出て、OS の `DIR`・`TYPE` から読める。名前が使えないファイル・大きさの違うイメージは、赤い文で断る。
  * イメージの保存 → 開くの往復: B: の「イメージを保存」が作った中身（256,256 バイト）を、A: の「イメージを開く…」の欄に渡すと、A: の一覧と、OS の `DIR` が、B: にあったファイルになる。**ファイルは、ダウンロードしていない**（保存のリンクを押すところだけを、ページの中で受け止めて、中身を読んだ。確かめの後に、もとに戻した）。保存の後、B: のもとの表示は `z80-lens-b.img` になり、「変更あり」は消える。
  * 過去の位置（Pause → Step Back）: 注意が出て、ドライブのボタン 9 つがすべて止まる。一覧は今の中身のまま。「最新へ」で戻る。
  * 保存していない変更があるとき: 「空のディスクにする」は、ドライブの区画の中で確かめる。「標準」を押すと、ヘッダーの下の帯で確かめ、「やめる」で CP/M モードのまま。`beforeunload` は、変更があるあいだだけ止める（作った `beforeunload` のイベントで見た。ブラウザの確かめの窓は、出していない。タブを閉じる前に、ディスクを変更の無い状態にした）。
  * 標準モードへ戻ると、エディタが出て、ディスクのパネルは無い。もう一度 CP/M モードへ入ると、ターミナルは空、A: は初期ディスクに戻っている。URL の `?mode=cpm` は、そのまま残る（書き戻さない）。
  * 英語に切り替えると、パネル・ボタン・結果の文・案内が英語になる。
  * コンソールに、誤りと警告は無い。確かめのために増えた `localStorage` の鍵（`z80-lens.lang`）は消した（始める前は、鍵が無かった）。
  * 見ていないもの: 幅の狭い画面（窓の大きさは変えない決まり）、ブラウザの本物の「ページを離れますか」の窓、ファイルの選択の窓、本物のダウンロード。
* **4 MHz:** ディスクのパネルを出したまま、プロンプトで待っているあいだの実測は 4.00 M T-states/s（400 k inst/s）。起動から `A>` まで・`DIR` の応答は、待つ間もなく出る（ヘッドレスで測った値は、ステップ 4 の記録: 起動 0.02 秒、`DIR` 0.08 秒）。
* 設計とコードの突き合わせ: S3b-8 は、ステップ 6・7 で、できたものに合わせて直してある。S3b-6 (g) の図に、日本語の README を足した。
* 変異チェック（README の文を書き換えて、足したテストが見つけるか）: 34 件を当てて、すべて検出（番地・ポート・BDOS の番号と名前・ディスクの形の数・コマンドと文・手順・日英のずれ・ライセンスの行）。
* 確かめ: 型の検査 0、lint 0。テストは 232 ファイル・9,261 件が通過（1 件はスキップ）。サイトは、ステップ 7 と同じ（`index-Dj05MZBD.js` 363.70 kB、`index-qtoGqeRI.css` 28.19 kB、`cpm-By69hl9j.js` 13.06 kB。README の文は、CSS のクラスを増やしていない）。`check:dist` は問題なし（10 ファイル）。`build:mcp` は 1,513.32 kB のまま。

### S3b-14. Codex のレビューへの対応

**Codex の初回レビュー**（2026-12-18。HEAD `9a298f2`、対象は Stage 3b の 13 コミット。4 つの単位: 1 = core と `src/disk/`、2 = OS、3 = UI のモードと画面、4 = ディスクのパネル・README・`check:dist`。単位 2 は、Codex の側の内容の検査の誤判定で 1 度止まったので、同じ内容を 2a = BIOS・BDOS と 2b = CCP・サンプル・ビルド・README に分けて、走らせ直した）

指摘は延べ 37 件（Critical 9・Major 11・Minor 16・参考 1。単位 1: 6 件、2a: 8 件、2b: 8 件、3: 7 件、4: 8 件）で、重なりを除くと 34 件。下の表は、同じ直しになるものをまとめた 27 行。ディスクの機器と履歴（書くコマンドをまたいで戻る・進むでも、二重に書かない）、ボードのモードと標準モードの回帰、ディスクの形とエクステント、BDOS の入口とスタック、コンソールの機能、DPB の値、メモリの配置、後から読む仕組み、URL の扱いは「指摘なし」だった。取り込む基準は S2c1-12 のとおり（製品のコードの誤りと、今の `src/` での見逃しを取り込む）。手元では、単位 1 の 3 件を動かして確かめ（`ß.txt` → `SS.TXT`、`Buffer` を渡して入らなかったときにファイルが消える、`mode: null` が標準モードになる）、OS と UI の指摘は、該当のコードを読んで確かめた（OS の再現は、Codex が走らせた結果による）。

| # | 指摘（単位と番号） | 中身 | 扱い |
| :--- | :--- | :--- | :--- |
| 1 | 単位 1 の C-1 | `ß.txt` を入れると `SS.TXT` になり、前からある `SS.TXT` を置き換える（大文字にしてから、文字を検査していた） | 直した。ASCII でない文字は、大文字にする前に断る（S3b-5） |
| 2 | 単位 1 の C-2 | Node.js の `Buffer` を渡すと、入らなかったときに、渡したイメージからファイルが消える（`slice` が、同じメモリを指す） | 直した。写しは `new Uint8Array(image)`。サイトは普通の配列を渡すので起きていなかったが、「渡したイメージを書き換えない」決まりに反していた |
| 3 | 単位 1 の m-1 | `new Board({ mode: null })` が、誤りにならずに標準モードになる | 直した（S3b-3） |
| 4 | 単位 1 の M-1・m-3 | テストが弱い（誤った書き込みの後のバッファ、届け先を途中でつないだときの変化） | テストを足した |
| 5 | 単位 2a の C-3 | 壊れた件のブロックの番号（1・243 など）を信じて、ディレクトリの領域やディスクの外へ読み書きする | 直した（`Bdos Err: Bad Sector`。S3b-6 (d)）。どんな 256,256 バイトのファイルも開けるので、届く |
| 6 | 単位 2a の C-4 | 読んだだけの FCB を閉じても、件を FCB の古い中身で上書きする（同じファイルを 2 つの FCB で開くと、大きさが戻る） | 直した。書いていない FCB の Close は、ディレクトリを変えない（S3b-6 (d)） |
| 7 | 単位 2a の C-1 | プログラムがファイルを開いたまま待っている間に、画面からディスクを入れ替えると、古い FCB で、新しいディスクの別のファイルを読み書きできる | 直した（確認事項 1）。ディスクの世代を FCB に覚え、違えば `Bdos Err: Disk Changed`（S3b-6 (d)） |
| 8 | 単位 2a の C-2、C-4 の再現 B | 消した・名前を変えたファイルや、機能 13 の後の閉じていないファイルを、古い FCB で書くと、別のファイルを壊す | **見送り**（コードは直さない）。下の「見送ったもの」 |
| 9 | 単位 2a の M-1、単位 2b の M-2 | 機能 13 の後、今のドライブとページ 0 の `0x0004` が食い違う（次のウォームブートで `B>` に戻る） | 直した（機能 13 が `0x0004` も 0 にする） |
| 10 | 単位 2a の M-2 | BIOS の入口でディレクトリをじかに書くと、BDOS が古い覚えを使う | コードは変えず、`os/cpm/` の README に書いた（BIOS で書いた後は、機能 13 を呼ぶ） |
| 11 | 単位 2b の C-1 | 0 バイトの `.COM` を実行すると、メモリに残っている前のプログラムが、もう一度走る | 直した（確認事項 2）。`Bad load` |
| 12 | 単位 2b の C-2 | `COPY` の「同じファイルか」の比べ方が BDOS と違い、最上位のビットの立った名前で、元のファイルを壊せる | 直した（`COPY` は最上位のビットを落として比べる。CCP は、`0x80` 以上の文字のある行を受けない）。画面のターミナルは ASCII でない文字を通さないので、今は届かなかった |
| 13 | 単位 2b の M-1 | `REN .TXT=X.COM` で、名前の本体が空のファイルができる | 直した |
| 14 | 単位 2b の M-3 | `Makefile` が、`.noi` だけが無いときに作り直さない | 直した（`.ihx` と `.noi` を、同じ規則の出力にした） |
| 15 | 単位 2a の m-1・m-2、単位 2b の m-1・m-2・m-3 | テストが弱い（機能 13 が割り当てを作り直すこと、TPA にちょうど入る `.COM` が実際に走ること）。設計書の 2 か所（「入れ替わった」の印を消す順、`COPY` が使う BDOS の番号）。README の「IOBYTE はいつも 0」 | テストを足し、文を合わせた（S3b-6 (d)・(f)、`os/cpm/` の README） |
| 16 | 単位 4 の C-1 | イメージを読んでいる間に OS がディスクに書くと、確かめずに入れ替える | 直した。入れる直前にもう一度見て、変更があれば確かめる（S3b-8 (b)） |
| 17 | 単位 4 の M-1・M-2 | 読んでいる間に過去の位置へ動いて戻ると、古い読み込みが入る。過去の位置でも、確かめの「入れ替える」から読み始められる | 直した（S3b-8 (b)） |
| 18 | 単位 4 の M-3 | ダウンロードを始められなかったときも、「変更あり」が消える | 直した。ブラウザに渡せてから消す。渡せなければ、誤りを出す |
| 19 | 単位 3 の m-1、単位 4 の m-1 | 標準モードへ戻る確かめを出したまま保存すると、古い警告が残る | 直した。変更が無くなったら、確かめを閉じる |
| 20 | 単位 4 の m-2 | 「保存しました」は、利用者が保存を取りやめても出る。README にも注意が無い。開いた `.dsk` は `.dsk` で保存するのに、ボタンの説明は `.img` だけ | 直した。「ダウンロードを始めました」にし、ボタンの説明と README（英・日）に、取りやめたときのことを書いた |
| 21 | 単位 4 の m-3 | 同じイメージを続けて保存すると、変わっていない写しを作り直す | 直した |
| 22 | 単位 3 の M-2 | CP/M モードの履歴の検索で「ソースの行」を選べ、「Assemble してから」と案内する | 直した。CP/M モードの理由を出して止める |
| 23 | 単位 1 の m-2、単位 3 の m-2 | CP/M のボタンのツールチップが、「仮想ディスクから OS が動く」と読める | 直した（日・英） |
| 24 | 単位 3 の M-1 | CP/M モードの画面ごと外したとき、`Workbench` が捨てられない | 直した。サイトではこの部品を外さないので影響は無かったが、後始末として |
| 25 | 単位 3 の m-3 | 標準モードへ切り替える前の確かめの帯へ、フォーカスが移らない。文が `aria-describedby` でつながっていない | **見送り**（確認事項 3）。下の「見送ったもの」 |
| 26 | 単位 3 の m-4、単位 4 の m-4 | テストが弱い（起動の最初の `JP` の、番地の領域。README の初期ディスクのファイルの一覧） | テストを足した |
| 27 | 単位 3 の参考 | `check:dist` が、`index.html` そのものに埋めた OS を数えない | **見送り**。下の「見送ったもの」 |

利用者に聞いて決めたこと（2026-12-18。利用者が「Go」と答え、3 つとも勧める案にした）:

1. **入れ替えた後の古い FCB（7）**: OS に守りを足す。足した文は `Bdos Err: Disk Changed` の 1 つ。ファイルを開いているプログラムの実行中に、画面からそのディスクへファイルを入れると、そのプログラムは、次に読む・書く・閉じるところで止まる（ウォームブート）。
2. **0 バイトの `.COM`（11）**: `Bad load` にする。CP/M 2.2 は、メモリに残っている前のプログラムをそのまま走らせる。学ぶ人が空のファイルを入れただけで前のコマンドが走るのは危ないので、互換より安全を取った。違いは `os/cpm/` の README に書いた。
3. **確かめの帯のフォーカス（25）**: 見送る。

見送ったもの（理由）:

* **8（消した・名前を変えた後、機能 13 の後の古い FCB）**: FCB はプログラムの持ち物で、OS は開いているファイルの一覧を持たない、という CP/M の決まりのとおり。本物の CP/M 2.2 も同じ動きで、守るには、開いている FCB を OS の側で覚える仕組みが要る（OS の作りを変える）。7（ホストがディスクを入れ替える）は、プログラムの知らないところで起きるので守りを足したが、こちらは、プログラムが自分で呼んだ機能の結果。`os/cpm/` の README（英・日）に、プログラムを書く人への注意として書いた。
* **25（確かめの帯のフォーカスと `aria-describedby`）**: Stage 2 からあるサンプルの確かめ・URL のソースの確かめも、同じ作り（`alertdialog` の役割と名前を持つ帯。フォーカスは動かさない）。Stage 3b の帯だけを変えると、4 つの確かめがそろわなくなる。直すなら、4 つをまとめて、別の作業にする。
* **27（`check:dist` と `index.html`）**: 今のビルドは、`index.html` に JavaScript を埋めない。作った入力でだけ起きるので、S2c1-12 の基準（今のファイルで起きないものは取り込まない）のとおり。

直しの中で決めたこと:

* **ディスクの世代**: ドライブごとの 1 バイト（0 は「付けていない」の印に使うので、飛ばす）。そのドライブを初めて使うときに、最初の値になる（始めにホストがディスクを入れたときの印を、ここで受ける）。再レビュー（1 回目）の後は、A: が奇数（1・3…255）、B: が偶数（2・4…254）を回る（下の「再レビュー（1 回目）」の 1）。世代が進むのは、BDOS が「入れ替わった」の印を見つけたとき（見つける前に何回入れ替えても、1 つ）。A: は 128 回、B: は 127 回、BDOS が入れ替えを見つけると一回りするので、ファイルを開いたまま、ちょうどその回数だけ入れ替えを見つけた後の古い FCB は見分けられない（そういう使い方は、考えない）。
* **FCB の 13・14 バイト目**: CP/M 2.2 が中で使う場所（S1・S2）で、プログラムは 0 にして渡す決まり。件には書かないので、ディスクの形は変わらない（`src/disk/` が書いたものと、1 バイトも違わないままであることを、テストが見る）。
* **イメージを読んでいる間の変更**: 読み終わったときの、そのドライブの「変更あり」を `Workbench` に聞く（読み始めたときの値は使わない）。確かめのあいだは、読んだ中身（256,256 バイト）を持つ。ほかの操作を始めたら、捨てる。確かめの後で入れられなかったとき（大きさが違う・過去の位置）は、誤りを出して、ディスクはそのまま。
* **読んでいる間の過去の位置**: 読み始めたときに過去の位置にいた場合も、入れない（ボタンは止まっているが、ファイルを選ぶ窓を開いた後で、過去の位置になることはある）。聞き手は、読み終わった・読めなかったところで外す（捨てた読み込みも、パネルを外した後も）。
* **保存の順**: ブラウザに渡す（`deliver`）→ もとを変える → 保存したときの版の番号を覚える → 知らせる。渡すところで例外が出たら、どれも行わない。（再レビュー（1 回目）の後: 覚える版の番号は、中身を取り出したときのもの。渡した後に読み直さない。下の「再レビュー（1 回目）」の 5）
* **確かめを閉じる場所**: `CpmApp` が描くときに、「戻る確かめを出している」かつ「どのドライブにも変更が無い」なら、確かめを消す（描いている間に状態を合わせる、今までと同じ書き方）。後からまた変更ができても、閉じた確かめは出直さない。
* **履歴の検索**: 「ソースの行」の種類は、一覧に残す（標準モードと同じ並び）。選ぶと、欄とボタンを止めて、理由を出す（Intel HEX のときと同じ形）。

コミットごとの中身と確かめ（どれも、型の検査 0・lint 0・`check:dist` 問題なし・`build:mcp` 通過。CSS は `index-qtoGqeRI.css` 28.19 kB のまま）:

* **`aee4061`（1〜4。`src/disk/` と core）**: `src/disk/file-name.ts`・`file-system.ts`、`src/core/board/board.ts`。テストは 232 ファイル・9,271 件が通過（1 件はスキップ。足したもの 10 件）。変異チェックは 10 件を当てて、すべて検出。
* **`c0edb6d`（5〜7・9・11〜15 と、8・10 の README。OS）**: `os/cpm/src/os.h`・`bdos_file.c`・`bdos.c`・`ccp.c`、`os/cpm/apps/copy.c`、`Makefile`、ビルド済みのファイル、`os/cpm/` の README（英・日）。OS の大きさは、コードと定数 4,926 バイト（前は 4,537）、変数 474 バイト（前は 472）。`COPY.COM` は 514 バイト（前は 495）、`HELLO.COM` は 155 バイトのまま。サイトの `cpm-C-ZQOhKT.js` は 14.02 kB（前は 13.06 kB）。`tests/os/` は 299 件、全体は 9,295 件が通過（足したもの 24 件）。変異チェックは、OS のソースに 43 件を当て（1 件ごとに `make` で作り直して走らせる）、すべて検出。
* **`63f0492`（16〜24・26。UI）**: `src/ui/panels/DiskPanel.tsx`・`HistorySearchBar.tsx`・`CpmSwitch.tsx`、`src/ui/CpmApp.tsx`・`ModeShell.tsx`・`browser-disk-file.ts`、`src/ui/model/workbench.ts`・`disk-text.ts`・`history-search.ts`、辞書（日・英）、README（英・日）。最初の JS は `index-D01yi0Pl.js` 365.33 kB（前は 363.79 kB）。テストは 9,340 件が通過（足したもの 45 件）。変異チェックは 79 件を当てて、すべて検出（初めは 77 件。残った 2 件 — 渡す前にもとを書き換える、読み始めたときの位置を見ない — は、テストを足して見つけた）。
* **実際のブラウザ**（Chrome。`63f0492` をビルドして、手元で配って開いた。`?mode=cpm`）:
  * CP/M のボタンのツールチップと、「イメージを保存」の説明が、新しい文。
  * 履歴の検索で「ソースの行」を選ぶと、欄と 2 つのボタンが止まり、CP/M モードの理由が出る（Assemble・Intel HEX の言葉は無い）。「PC（番地）」に替えると、探せる。
  * B: にファイルを入れて「標準」を押すと、確かめの帯が出る。そのまま B: を空のディスクに入れ替えると、帯が閉じ、CP/M モードのまま。
  * 変更のある B: にイメージを渡すと確かめが出て（まだ読まない）、過去の位置へ動いてから「入れ替える」を押すと、読み始めずに、過去の位置の知らせが出る。「最新へ」で戻っても、読み始めない。
  * 読むのに時間のかかるファイル（ページの中で作った、遅く読み終わるもの）を A: に渡し、読んでいる間に過去の位置へ行って戻ると、入れずに知らせる。
  * Run してから、同じ遅いファイルを A: に渡し、読んでいる間にターミナルから `ERA README.TXT` を打つと、読み終わったところで確かめが出る（黙って入れ替えない）。「やめる」で、A: は `README.TXT` の無い「変更あり」のまま。
  * 見ていないもの: 本物のダウンロード（「イメージを保存」は押していない。保存の順と、渡せなかったときの動きは、テストだけ）、ファイルの選択の窓（欄に直に渡した）、英語の表示、コンソールの誤り（記録を取り始めたのが、確かめの後だった）。確かめの後、2 つのディスクを変更の無い状態に戻し、タブを閉じ、手元のサーバーを止めた。`localStorage` に増えた鍵は無い。

**Codex の再レビュー（1 回目）**（2026-12-18。HEAD `4974f2f`、対象は、初回レビューへの対応の 4 コミット `9a298f2..4974f2f`。3 つの単位: 1 = core・`src/disk/`・設計書、2 = OS、3 = UI）

指摘は延べ 14 件（Critical 3・Major 3・Minor 8。単位 1: Minor 4、単位 2: Critical 3・Major 1・Minor 1、単位 3: Major 2・Minor 3）で、重なりを除くと 13 件。初回の指摘は、どれも「解消」か「記録のとおり」とされ、上の表の 7・14・24 だけが「一部」（下の 1〜4・6・7 が、その続き）。S3b-14 の数と大きさは、Codex が実際の値と合うことを確かめた。手元では、単位 2 の C-1・C-3 と M-1 を、該当のコードを読んで確かめ、M-1 は、直す前の `Makefile` を `make -j8` で走らせて、OS のリンクが 2 回走ることを見た。

| # | 重さ | 指摘（単位と番号） | 中身 | 扱い |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Critical | 単位 2 の C-1 | ドライブの欄が 0 の FCB を A: で開き、今のドライブを B: に替えてから書くと、B: の別のファイルに書く（2 つのドライブの世代が同じ値だと、確かめを通る） | 直した。世代を、ドライブごとの別の並びにした（A: は奇数、B: は偶数。S3b-6 (d)）。`Bdos Err: Disk Changed` で止まる |
| 2 | Critical | 単位 2 の C-2 | 世代を確かめた後、セクタを書く前（CPU が止まっている間）に、画面からディスクを入れ替えると、古い FCB のブロックの番号で、新しいディスクに書く | **見送り**（確認事項。コードは直さない）。README の文を広げた。下の「見送ったもの」 |
| 3 | Critical | 単位 2 の C-3 | 割り当ての作り直し（`login`）が、「入れ替わった」の印を、見ていなくても消す（機能 13 の後の作り直しの途中に入れ替わると、その入れ替えに気づかない） | 一部を直した。印は、立っているのを見たときだけ消す（次の機能が、必ず気づく）。機能の途中の入れ替えそのものは、2 と同じ扱い |
| 4 | Major | 単位 2 の M-1 | `Makefile` の OS の規則は、型の無い 2 つのターゲットで、別々の 2 つの規則になる（`make -j` で、同じリンクが 2 つ同時に走る）。テストが、その書き方を正しいものとして見ていた | 直した。型の決まりの 1 つの規則にした（S3b-6 (g)。GNU make 3.81 でも使える）。テストは、偽の道具で `make -j8` を走らせて、リンクの回数を見る |
| 5 | Major | 単位 3 の M-1 | `saveDiskImage` が、`deliver` の間のディスクの変更まで、保存したことにする。その間にイメージを開くと、新しいディスクのもとを、古い名前で上書きする | 直した。保存したことにするのは、取り出したときの版まで。もとが変わっていたら、触らない（S3b-8 (a)） |
| 6 | Major | 単位 3 の M-2 | `ModeShell` を外した直後に、同じ CP/M モードの `Workbench` を別の `ModeShell` に渡すと、前の後始末が、それを捨てる | **見送り**。下の「見送ったもの」。決まりを、props のコメントと S3b-8 (a) に書いた |
| 7 | Minor | 単位 3 の m-1 | StrictMode で描いた直後に外すと、`dispose` が 2 回呼ばれる | 直した。同じ `Workbench` を、二度は捨てない |
| 8 | Minor | 単位 3 の m-2 | `downloadBytes` で、リンクを作るところが例外を投げると、作った URL が残る | 直した。URL を作った後は、どこで例外になっても、捨てる予約をする |
| 9 | Minor | 単位 3 の m-3 | 保存に失敗したときのテストが、「保存した版を、渡す前に覚える」誤りを見つけられない | テストを足した（失敗の後、ディスクを変えずに知らせを出させても「変更あり」） |
| 10 | Minor × 5 | 単位 1 の m-1〜m-4、単位 2 の m-1 | 設計書と README の文: ページ 0 の表の「IOBYTE（0 のまま）」、`COPY` が使う BDOS の番号に 9 が無い、ブロックの番号の 0 の扱い（割り当てていない）と、確かめる範囲、世代が一回りする数え方、`bdos_file.c` の世代のコメント | 文を合わせた（S3b-6 (a)・(d)・(f)、この節の「直しの中で決めたこと」、`os/cpm/` の README（英・日）、`bdos_file.c`） |

利用者に聞いて決めたこと（2026-12-18。利用者が「Go」と答え、どちらも勧める案にした）:

1. **機能の途中の入れ替え（2）**: 今のまま、知られた限界として残す（案 A）。README の「書いている最中に入れ替えると、壊れることがある」の文を、一時停止・ステップ実行でファイルを書いている途中に止めているあいだも含む、と広げる。
2. **外した直後に、同じ `Workbench` を別の `ModeShell` に渡す（6）**: 見送る。

見送ったもの（理由）:

* **2（機能の途中の入れ替え）**: BDOS の 1 つの機能は、世代を確かめてから、何回かセクタを読み書きする。その間に画面からディスクを入れ替えると（連続実行のフレームの切れ目でも、一時停止・ステップ実行の間でも起きる）、確かめた後の読み書きは、新しいディスクに当たる。守るには、セクタを読み書きするたびに印を見て、途中まで進んだ機能を取り消す仕組みか、画面の側で「機能の途中」を見分けてディスクの操作を待たせる仕組みが要る（どちらも、作りが大きく変わる）。本物のディスクを、書いている最中に抜くのと同じで、S3b-12 で決めた「実行中もディスクの操作を受ける。書いている最中に重なると、壊れることがある」の範囲。根の README（英・日）と `os/cpm/` の README（英・日）に書いた。
* **3 の残り**: 見ていない印を消す誤りは直した。作り直しの途中の入れ替えで、その 1 回の機能が、前のディスクと新しいディスクの混ざった中身を見ることは、2 と同じ限界（次の機能は、必ず気づく）。
* **6（同じ `Workbench` を、別の `ModeShell` に渡す）**: `ModeShell` に渡した `Workbench` は、`ModeShell` のもの（出るとき・外すときに、`ModeShell` が捨てる）。サイトは、`ModeShell` を 1 つだけ描き、外さない。テストも、渡した `Workbench` を使い回さない。持ち主を数える仕組みを足すより、決まりを書くことにした（props のコメントと、S3b-8 (a)）。

直しの中で決めたこと:

* **世代の並び**: A: は 1・3…255 の次が 1、B: は 2・4…254 の次が 2。進める式は 1 つ（今の値に 2 を足し、2 以下になったら — 初めてと、端を越えたとき — 最初の値にする）。文は、今ある `Bdos Err: Disk Changed` を使う（文を増やさない）。Codex の案のうち、「開いたときに、FCB のドライブの欄へ、使ったドライブを書き込む」は取らなかった（同じ FCB を、今のドライブを替えて開き直すプログラムが、動かなくなる）。
* **`Makefile`**: OS のリンクの規則は `%/zlos.ihx %/zlos.noi: $(OS_OBJECTS)`（`%` は、フォルダーの `build` に合う。型の決まりのターゲットを 2 つ並べると、make は、1 回のレシピで両方ができるものとして扱う）。リンクの規則を型の決まりにすると、型の決まりだけで作る C の `.rel` を、make が途中のファイルとして、リンクの後に消す。初めは、`.rel` を `.SECONDARY` に入れた（`a6653bc`）が、`make clean` の後の `make` が OS を作り直さず、GNU make 3.81 の `make -j8` では止まったままになった（設計書を直している途中に、手元で `make clean` を試して見つけた）。C の `.rel` を、名前を挙げた規則（`$(filter-out obj/head.rel,$(OS_OBJECTS)): obj/%.rel: …`）にして、`.SECONDARY` から外した（`50bf3ff`）。
* **保存の間にディスクが入れ替わったとき**: もと（`DiskOrigin` のオブジェクト）が変わっていたら、新しいディスクのもと・保存した版には触らず、知らせも出さない（入れ替えた側が、もう知らせている）。保存したファイルの名前と中身は、返す。（再レビュー（2 回目）の後: 見るのは、もとのオブジェクトでなく、そのドライブの「保存した版」。下の「再レビュー（2 回目）」の 1）
* **`downloadBytes` の後始末の順**: URL を捨てる予約 → リンクを外す（リンクを外すところで例外になっても、予約は済んでいる）。予約そのものが例外を投げたときまでは、守らない（下の「再レビュー（2 回目）」の 2）。
* **二度捨てない**: `ModeShell` が、捨てた `Workbench` を覚える（`WeakSet`）。出るとき・外すとき・外れた後に読み終わったときの 3 か所が、同じ関数を通る。

コミットごとの中身と確かめ（どれも、型の検査 0・lint 0・`check:dist` 問題なし・`build:mcp` 通過。CSS は `index-qtoGqeRI.css` 28.19 kB のまま）:

* **`a6653bc`（1・3・4。OS）**: `os/cpm/src/bdos_file.c`、`Makefile`、ビルド済みのファイル（`zlos.ihx`・`zlos.noi`・`sources.cksum`）。OS の大きさは、コードと定数 4,948 バイト（前は 4,926）、変数 474 バイトのまま。`COPY.COM`・`HELLO.COM` は変わらない。サイトの `cpm-CCFvmRZg.js` は 14.07 kB（前は 14.02 kB）。`tests/os/` は 310 件、全体は 9,350 件が通過（1 件はスキップ。足したもの 10 件: ドライブの欄が 0 の FCB と今のドライブ、機能 13 の後の作り直しの途中の入れ替え — 記号の一覧の番地で CPU を止めて、そこでディスクを入れ替える —、世代の並びと端、`make -j8` のリンクの回数）。変異チェックは、OS のソースと `Makefile` に 25 件を当てて、すべて検出（初めは 24 件。残った 1 件 — 254 の次を 0 にしない守りを外す — は、後ろの作り直しが同じ値を付け直すので、結果が変わらなかった。世代を進める式を 1 つにまとめて、重なりをなくした）。
* **`b5b53c8`（5・7〜9 と、6 のコメント。UI）**: `src/ui/model/workbench.ts`、`src/ui/browser-disk-file.ts`、`src/ui/ModeShell.tsx`。最初の JS は `index-BsE0c3g4.js` 365.45 kB（前は 365.33 kB）。テストは 9,357 件が通過（足したもの 7 件）。直す前のコードでは、足したテストのうち 6 件が失敗することを見た。変異チェックは 26 件を当てて、すべて検出（初めは 24 件。残った 2 件のうち、「入れ替わったときに、版だけを覚える」は、知らせを出させるテストを足して見つけた。「URL を捨てる予約を、リンクを外す前にする」は、結果が変わらない書き換えだったので、コードの方をその順にして、入れ子の `try` をなくした）。
* **`50bf3ff`（4 の続き。`Makefile`）**: `os/cpm/Makefile`、`build/sources.cksum`（OS のイメージは変わらない）。テストは 9,358 件が通過（足したもの 1 件: `make clean` の後の `make -j8`。make の実行には、20 秒の時間切れを入れた）。`a6653bc` の `Makefile` では、このテストが時間切れで失敗することを見た。変異チェックは、`Makefile` に 6 件を当てて、すべて検出。本物の SDCC（4.6.0）・GNU make 3.81 でも、写しのフォルダーで確かめた（何も無いところからの `make -j8` で OS のリンクは 1 回、次の `make` は何もしない、`.rel` は 7 つ残る、`make clean` の後の `make -j8` はコンパイルからやり直す、`.noi` だけを消すとリンクし直す。できたイメージと検査の値は、リポジトリのものと同じ）。
* **文書（10 と、上の記録）**: `docs/architecture.md`、`README.md`・`README.ja.md`、`os/cpm/README.md`・`README.ja.md`。
* **実際のブラウザでは、確かめていない。** UI の 3 つの直しは、普通の操作では通らない道（保存の途中の割り込み、リンクを作れないブラウザ、描いた直後に外す）で、テストだけで確かめた。OS の直しは、`tests/os/` が、ビルド済みのイメージを CP/M モードのボードに載せて確かめる。

**Codex の再レビュー（2 回目）**（2026-12-18。HEAD `cfe7b52`、対象は、1 回目の再レビューへの対応の 4 コミット `4974f2f..cfe7b52`。3 つの単位: 1 = 設計書・README・コメント、2 = OS と `Makefile`、3 = UI）

指摘は 8 件（Critical 0・Major 1・Minor 7。単位 1: Minor 3、単位 2: Minor 2、単位 3: Major 1・Minor 2）。1 回目の再レビューの 13 件は、どれも「解消」か「判断どおり」とされた。単位 1 は、この節の数（指摘の数、テストの数、OS の大きさ、サイトのファイルの大きさ）が、互いに、またリポジトリと合うことを確かめた（変異チェックの中身は、確かめていない）。単位 2 は、ビルド済みの OS を動かして世代の直しを確かめたが、`make` は走らせていない（`Makefile` は、読んだ範囲で「指摘なし」。`a6653bc` の `Makefile` が GNU make 3.81 の `make -j8` で止まった直接の理由は、分からないまま）。手元では、単位 3 の M-1 を、該当のコードを読んで確かめた。

| # | 重さ | 指摘（単位と番号） | 中身 | 扱い |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Major | 単位 3 の M-1 | 開いたイメージを保存している途中（`deliver` の中）で、同じドライブをもう一度保存すると、外の保存が、保存した版を古い値に戻す（保存済みなのに「変更あり」になる。同じ名前で保存し直すときは、もとのオブジェクトを使い回すので、もとを比べる確かめを通る） | 直した。渡している間に、そのドライブの「保存した版」が変わったら（入れ替え・別の保存）、その後の状態には触らない（S3b-8 (a)） |
| 2 | Minor | 単位 3 の m-1 | `downloadBytes` で、URL を捨てる予約（`setTimeout`）そのものが例外を投げると、URL もリンクも残る | **見送り**（確認事項）。下の「見送ったもの」。文を正確にした |
| 3 | Minor | 単位 1 の m-2 | 設計書とコメントが「例外でもリンクと URL を残さない」と言い切っている（リンクを外すところが例外を投げると、リンクは残りうる） | 文を直した（S3b-8 (b)、`browser-disk-file.ts` のコメント） |
| 4 | Minor | 単位 3 の m-2 | テストが弱い（同じ名前のイメージを開き直しただけのときの「変更なし」、入れ替わったときに知らせを足さないこと） | テストを足した |
| 5 | Minor | 単位 2 の m-1 | テストが弱い（印を消すのが、ディレクトリを読む前であること。消すのを最初のセクタの後まで遅らせても、テストが通る） | テストを足した（最初のセクタを読むところで CPU を止めて、もう一度入れ替える）。製品のコードは、正しかった |
| 6 | Minor | 単位 2 の m-2 | テストの道具 `fakeBuild` が、用意の途中で止まると、一時のフォルダーを残す | 直した |
| 7 | Minor | 単位 1 の m-1 | 機能 13 の説明（S3b-6 (d) の表と、`os/cpm/` の README）が、割り当てを作り直すのは次に使うときであること、世代はそのままであることを言っていない | 文を合わせた |
| 8 | Minor | 単位 1 の m-3 | `Makefile` の先頭のコメントの `.rel` の場所が違う（`src/head.rel`・`apps/com_crt0.rel`。前からあるもの） | コメントを直した（`obj/`）。`Makefile` が変わるので、検査の値を作り直した（OS のイメージは同じ） |

利用者に聞いて決めたこと（2026-12-18。利用者が「Go」と答え、勧める案にした）:

1. **URL を捨てる予約が例外を投げたとき（2）**: 見送る。設計書とコメントは、守る範囲を正確に書く。

見送ったもの（理由）:

* **2（`setTimeout` が例外を投げる）**: 普通のブラウザでは起きない。1 回目の再レビューで、リンクを作るところ・外すところの例外に備えを足し、その備えの中の順（予約 → 外す）に、また指摘が出た。後始末の後始末を重ねるより、守る範囲を決めて書く: **URL を作った後は、リンクを作れない・付けられない・押せないの、どこで例外になっても、URL を捨てる予約をし、作ったリンクを外そうとする。リンクを外すところが例外を投げても、予約は済んでいる。予約そのものが例外を投げたときまでは、守らない。**

直しの中で決めたこと:

* **保存の途中の確かめは、「保存した版」の 1 つだけ**: 渡す前に、そのドライブの「保存した版」を覚え、渡した後に違っていたら、何も変えずに戻る。ディスクを入れる（`insertDisk`）と、必ず新しい版を覚えるので、入れ替えも、これで分かる（1 回目の再レビューの後の「もとのオブジェクトを比べる」は、やめた。2 つを並べると、片方が要らない確かめになる）。渡している間の、変更の無い保存し直し（保存した版が変わらない）は、外の保存を妨げない。
* **印を消す順のテスト**: 記号の一覧の `_disk_read` の番地で CPU を止める（OS を作り直して番地が変わっても、名前で引く）。止めたところで、印が消えていること・世代が進んでいることを見てから、もう一度入れ替える。

コミットごとの中身と確かめ（どれも、型の検査 0・lint 0・`check:dist` 問題なし・`build:mcp` 通過。CSS は `index-qtoGqeRI.css` 28.19 kB のまま）:

* **`afa8067`（1・4。UI）**: `src/ui/model/workbench.ts`。最初の JS は `index-Dn-Sv2rs.js` 365.48 kB（前は 365.45 kB）。テストは 9,362 件が通過（1 件はスキップ。足したもの 4 件）。直す前のコードでは、足したテストのうち 1 件（開いたイメージの入れ子の保存）が失敗することを見た。変異チェックは 12 件を当てて、すべて検出。
* **`a8adc7e`（5・6・8。OS のテストと `Makefile` のコメント）**: `tests/os/bdos-file.test.ts`・`files.test.ts`、`os/cpm/Makefile`、`build/sources.cksum`。テストは 9,363 件が通過（足したもの 1 件）。変異チェックは、OS のソースに 4 件（印を消すのを、最初のセクタの後・最後のセクタの後・作り直しの後に遅らせる。世代を進めるのを、作り直しの後にする）を当てて、すべて検出。
* **文書（2・3・7 と、上の記録）**: `docs/architecture.md`、`os/cpm/README.md`・`README.ja.md`、`src/ui/browser-disk-file.ts`（コメントだけ）。
* **実際のブラウザでは、確かめていない**（1 回目の再レビューのときと同じ理由）。

**Codex の再レビュー（3 回目）**（2026-12-18。HEAD `c524801`、対象は、2 回目の再レビューへの対応の 3 コミット `cfe7b52..c524801`。2 つの単位: 1 = UI、2 = OS のテスト・`Makefile` のコメント・文書）

指摘は 3 件（Critical 0・Major 0・Minor 3。単位 1: Minor 2、単位 2: Minor 1）。2 回目の再レビューの 8 件は、どれも「解消」か「記録どおり」とされ、製品のコードには、新しい誤りは見つからなかった（単位 1 は、本物の `Workbench` とビルド済みの OS で、保存の途中の操作を 1 つずつ確かめた。単位 2 は、足した印を消す順のテストが、前回示した変異を見つけることを、ビルド済みの OS で確かめた）。

| # | 重さ | 指摘（単位と番号） | 中身 | 扱い |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Minor | 単位 1 の m-1 | 「変更の無い保存し直しは、外の保存を妨げない」のテストが、先にファイルを入れていて、その条件（保存した版が変わらない）を作っていない | テストを直した（変更の無いディスクで、外の保存が知らせを 1 回出すことを見る）。前のテストは、名前を中身に合わせて残した |
| 2 | Minor | 単位 1 の m-2 | S3b-8 (a) と `saveDiskImage` のコメントの「別の保存が済んだら、触らない」が、保存した版の変わらない保存し直し（外の保存は、そのまま進む）も含むように読める | 文を直した（「保存した版が変わったら」を条件にして、変わらない保存し直しは妨げないと書く） |
| 3 | Minor | 単位 2 の m-1 | `index-Dn-Sv2rs.js` の大きさ 365.48 kB が、ファイルの大きさ（365,488 バイト）を四捨五入した値（365.49）と違う | 数は変えない。**この節と S3b-13 のサイトのファイルの大きさは、ビルド（Vite）が出した表示のまま**（Vite は、kB の小数の 3 桁目を切り捨てて出す）と、ここに書く |

確かめ（型の検査 0・lint 0・`check:dist` 問題なし・`build:mcp` 通過。CSS は `index-qtoGqeRI.css` 28.19 kB、最初の JS は `index-Dn-Sv2rs.js` 365.48 kB のまま）: テストは 9,364 件が通過（1 件はスキップ。足したもの 1 件）。変異チェックは、`saveDiskImage` に 3 件（変更の無いイメージの保存を、途中でやめる。保存した版が変わらないときに、知らせを出さない。保存した版が変わったときも、知らせを出す）を当てて、すべて検出。

### S3b-15. v1.6.0

Codex の初回レビューと 3 回の再レビューへの対応の後、利用者が版を 1.6.0 にすることを決めた（2026-12-18。「版を 1.6.0 にして」。要件の Stage 3b の目標版）。

* `package.json`・`package-lock.json` の `version` を `1.6.0` にした（版を確かめるテストも）。機能を足した版なので、2 つ目の数を上げた。MCP のサーバーが名乗る版（`serverInfo.version`）は、組み立てのときに `package.json` から入るので、組み立て直すと 1.6.0 になる（標準入出力の結合テストが確かめる）。
* v1.5.0 から変わること: サイトに、ボードのモードの切り替え（標準 / CP/M）が入る。CP/M モードは、64 KB がすべて RAM のボードで、自作の小さな CP/M 2.2 互換 OS「Z80 Lens DOS」（C と薄いアセンブリ。MIT。`os/cpm/`）が、仮想ディスク（8 インチ・片面・単密度の形。A: と B:）の上で動く。ディスクのパネルで、イメージを開く・保存する、ファイルを入れる、空にする・初期に戻す、ができる。標準モードは、今までどおり（ボードの既定は標準モードで、ディスクのポート `0x30`〜`0x34` は、CP/M モードのボードにだけある）。部品（OS のイメージと初期ディスクの中身）は、CP/M モードへ入るときに、後から読む。`?mode=cpm` で、CP/M モードから始められる。MCP のサーバー・BSP・`src/core/cpu/` は、変えていない。
* 知られた限界（README に書いたもの）: ディスクがあるのは、ページの中だけ（残すには、イメージを保存する）。プログラムがディスクに書いている最中（一時停止・ステップ実行で、その途中に止めているあいだも）に、そのディスクを入れ替えたりファイルを入れたりすると、ディスクの中身が壊れることがある。OS に無いもの（ランダムアクセス、ユーザー番号、IOBYTE ほか）は、`os/cpm/` の README。
* 版を 1.6.0 にして push した後（タグとリリースを作る前）に、利用者の依頼で、CCP に `HELP` と、起動のときの 1 行を足した（S3b-16）。v1.6.0 のタグは、それを含むコミットに付ける。
* 注釈付きのタグ `v1.6.0` と、GitHub のリリースを作る。リリースの文は、前の版と同じく日本語と英語で書き、利用者が読んでから作る。push・タグ・リリースは、それぞれ利用者の承認の後。
* **公開**（2026-12-18）: 利用者の「push して」を受けて、`main` を push した（`09e540d..c45ec62`。Stage 3b の設計から版 1.6.0 までの 26 コミット）。push で走った `deploy.yml`（型検査・lint・テスト・ビルド・`dist` の確かめ・公開）は通り、公開したサイトは応答する。その後、`HELP` のコミット（S3b-16）も、利用者の「push して」で push した（`c45ec62..48c0124`。`deploy.yml` は通った。公開された CP/M の部品 `cpm-DBdWaplq.js` は、手元のビルドとバイトまで同じ）。続けて、利用者がリリースの文（日本語と英語）を読んでから（「この文で作る」）、`48c0124` に注釈付きのタグ `v1.6.0` を付けて push し、リリース「v1.6.0 — CP/M モード」を作った（下書きでも、試しの版でもない。公開された文は、利用者が読んだ文と同じ。取り出して比べた）。タグの push では、ワークフローは走らない。
* **公開したサイトの本体のファイルの名前は、手元の普通のビルドと違う**（`c45ec62` では、公開が `index-BhnMcBMq.js`、手元が `index-Dn-Sv2rs.js`。`48c0124` では、公開が `index-Cw1ZKiyo.js`、手元が `index-DQLvYBfH.js`）。不具合ではない。Stage 3b で、本体が CP/M の部品を後から読む（`import()`）ようになり、その読み込みの先を作るために、サイトの基準のパス（`vite.config.ts` の `base`）が本体に入るようになった。`deploy.yml` は `VITE_BASE_PATH=/z80-lens/` でビルドし、手元は `/` でビルドするので、中身が 9 バイト（`z80-lens/`）だけ違い、名前のハッシュも違う。`c45ec62` で、手元で `VITE_BASE_PATH=/z80-lens/` を付けてビルドすると `index-BhnMcBMq.js` ができ、公開されたファイルとバイトまで同じだった（その設定の `check:dist` も通る）。CSS と CP/M の部品には基準のパスが入らないので、名前は手元と同じ。v1.5.0 までは、本体に後から読むものが無かったので、名前は手元と同じだった（S3a-13）。
* 手元で確かめたこと（版を 1.6.0 にしたとき。`HELP` を足した後の値は S3b-16）: 型検査・lint・ビルド・`check:dist`・`build:mcp` は問題なし。テストは 232 ファイルで、9,364 件が通り、1 件を飛ばす（大文字と小文字を区別するファイルシステムだけで走るもの。CI の Linux で走る）。実際のブラウザでは、初回レビューへの対応までを確かめた（S3b-14）。再レビューへの対応（OS の世代、保存の途中の扱い、後始末）は、テストだけ。公開したサイトの上では、ファイルが配られていることと中身までを確かめ、実際のブラウザでの操作は確かめていない（`HELP` は、同じ中身の手元のビルドで確かめた。S3b-16）。
* 次の Gemini への引き継ぎで伝えること:
  * CCP に、要件に書いていない `HELP` と、起動のときの案内の 1 行を足した（利用者の依頼。S3b-16）。要件書の Stage 3b の節（CCP の基本コマンド）は、直していない。
  * レビューの中で決めた、要件に書いていない動き: ディスクの世代（ホストが入れ替えたディスクを、開いたままの FCB で使うと `Bdos Err: Disk Changed`）、空の `.COM` は呼ばない（`Bad load`）（S3b-14）。
  * 知っている限界: プログラムがディスクに書いている最中（一時停止・ステップ実行で、その途中に止めているあいだも）に、そのディスクを入れ替えたりファイルを入れたりすると、ディスクの中身が壊れることがある。履歴をさかのぼっても、ディスクに書いてあるものは戻らない。

### S3b-16. `HELP` コマンド

利用者の依頼（2026-12-18。「CP/M で利用できるコマンドがわからない。HELP コマンドを追加できるか？」）で、CCP に組み込みの `HELP` を足した。版は 1.6.0 のまま（このときは、タグとリリースを、まだ作っていなかった。v1.6.0 のタグは、このコミットに付けた。S3b-15）。

**決めたこと**

* **組み込みにする（`HELP.COM` にしない）。** 使えるコマンドは OS で決まり、ディスクでは決まらない。`.COM` にすると、B:（空のディスク）や、利用者が開いたイメージでは出せない。組み込みなら、どのディスクでも、ディスクを読まずに出せる。CP/M 2.2 の CCP に `HELP` は無いが、Z80 Lens DOS は「互換の小さなシステム」で、CCP の中身まで同じにする決まりは無い（S3b-6 (e)）。
* **出す文は、初期ディスクの `README.TXT` の「Commands」の所と同じ**（1 行に 1 つ、名前と短い説明。英語。どの行も 80 桁より短い）。`README.TXT` にも `HELP` の行を足した。2 つが同じ文であることは、テストが比べる。コマンドを足すときは、`ccp.c` の `HELP_TEXT` と `README.TXT` の両方に足す（`ccp.c` のコメントに書いた）。
* **後ろに何を書いても、同じ一覧**（`HELP DIR` で、コマンドごとの説明は出さない。一覧が 8 行で足りるので）。
* **ほかの組み込みと同じ決まり**: ドライブも拡張子も付けていないときだけ、組み込み。ディスクに `HELP.COM` があっても、`HELP` は一覧を出す。`A:HELP` は、そのファイルを呼ぶ。`HELP.X` は、`?` を付けて答える。
* **起動の挨拶に、1 行を足した**: `Type HELP for a list of commands.`（挨拶の次の行。コールドブートだけ。ウォームブートでは出さない）。`HELP` があることを知らなければ、打てないので。挨拶の文（`BANNER`）は変えず、別の文（`HINT`）として続けて出す（S3b-12 の 2 で決めた挨拶 — 名前と TPA の大きさ — は、そのまま）。
* **要件書は、変えていない。** 要件（Stage 3b の CCP）の基本コマンドは `DIR`・`TYPE`・`ERA`・`REN` で、`HELP` は書いていない。利用者が足すと決めたものなので、次の Gemini への引き継ぎで伝える（要件書は Gemini が書くので、ここでは直さない）。

**変えたもの**

* `os/cpm/src/ccp.c`: `HELP_TEXT`（行を分けて並べた 1 つの文字列）と、振り分けの 1 つ。`os/cpm/src/bdos.c`: `HINT` と、コールドブートで出す 1 行。`os/cpm/disk/README.TXT`: `HELP` の行と、`.COM` の行に `(try DIR *.COM)`。ビルド済みのファイル（`zlos.ihx`・`zlos.noi`・`sources.cksum`）。
* OS の大きさ: コードと定数 5,306 バイト（前は 4,948。足した 358 バイトは、ほとんどが文）、変数 474 バイトのまま。OS の領域（`0xD000` から変数の `0xF800` の前まで。10,240 バイト）の、半分ほど。BIOS・BDOS の入口と、変数の番地（`_generation` は `0xF925`）は、変わらない。`HELLO.COM`・`COPY.COM` は変わらない。初期ディスクの `README.TXT` は 584 バイト（前は 534。ディスクの上では、どちらも 5 レコード = 640 バイト）。
* README（ルートの英・日、`os/cpm/` の英・日）: コマンドの所に `HELP` を足し、「まず打ってみる」の例に `HELP` を入れた。`os/cpm/` の README には、起動のときの 1 行も書いた。
* サイトのファイル（Vite が出す名前と大きさ）: CP/M の部品は `cpm-DBdWaplq.js` 14.97 kB（前は `cpm-CCFvmRZg.js` 14.07 kB）。本体は `index-DQLvYBfH.js` 365.48 kB（大きさは同じ。部品の名前が入っているので、名前が変わる）。CSS は `index-qtoGqeRI.css` 28.19 kB のまま。

**テスト**

* `tests/os/ccp.test.ts` に「HELP」の 7 件: 出す文（改行の位置まで）、小文字・後ろに何か書いたとき・B: でも同じ、80 桁に収まる、ディスクを使わない（ホストが入れ替えた印が残り、中身もそのまま）、`HELP.COM` があるときの 3 通り、一覧にある名前はどれも組み込みで・無い名前（`SAVE`・`USER` ほか）は `?`、`README.TXT` と同じ文。
* `tests/os/files.test.ts`: 起動の 1 行（`HINT` の文と、コールドブートで挨拶に続けて出すこと）の 1 件を足した。「ソースの中の文字列は、どれもイメージの中にある」は、行を分けて並べた文字列をつないでから見るようにした（C では 1 つの文字列なので）。README のコマンドの所の確かめは、`HELP` を入れ、日本語の README も同じコマンドであること・起動の 1 行を書いてあることを足した。
* 挨拶を見ていたテスト（`tests/os/boot.test.ts`、`tests/ui/model/cpm-kit.test.ts`、`tests/ui/model/workbench-cpm.test.ts`）は、次の 1 行を入れた形に直した。
* 変異チェック（写しの上で、OS をビルドし直して走らせる。15 通り。すべて、テストが気づいた）: 別の名前で振り分ける・振り分けない・ドライブと拡張子の確かめの前で振り分ける、改行せずに出す・終わりに改行を足す・1 行を書き換える・1 行を落とす、ディスクを使う（BDOS 17 を呼ぶ）、引数があると受けない、起動の 1 行を出さない・挨拶の前に出す・文を変える・ウォームブートでも出す、`README.TXT` から `HELP` の行を落とす・`.COM` の行を前の文に戻す。
* 手元で確かめたこと: 型検査・lint・ビルド・`check:dist`・`build:mcp` は問題なし。テストは 232 ファイルで、9,372 件が通り、1 件を飛ばす。
* 実際のブラウザ（手元のビルドを `127.0.0.1:4173` で開いた。`?mode=cpm`）: Run すると、挨拶の次に `Type HELP for a list of commands.` が出て、`help` と打つと 8 行の一覧が出て、プロンプトに戻る。ディスクのパネルは、A: が「初期ディスク」のまま（変更の印は出ない）。コンソールに誤りは無い。

---

## Stage 3c: CP/M の開発・観察の仕上げ

**状況: 実装完了・Codex の初回レビューと再レビューに対応済み（2026-12-18。S3c-8 のステップ 0〜6 が完了。記録は S3c-11。レビューへの対応は S3c-12 と S3c-14）。版は 1.7.0 で、v1.7.0 として公開した（S3c-15）。v1.x の機能の追加は、ここで一区切り（S3c-16）。設計の合意は 2026-12-18（利用者が「Go」と答え、確認事項はすべて勧める案にした）。** 要件は、引き継ぎ `docs/gemini-handoff-stage3b-done.md` への Gemini の答え（2026-12-18）。答えの指示のとおりに、要件書の Stage 3b の節の 6 か所を直し、Stage 3c の節を足した（S3c-9 の 7）。目標の版は v1.7.0。Gemini は、これを Z80 Lens v1.x の区切りとしている。

### S3c-1. 範囲

| # | 作るもの | 完了の条件 |
| :--- | :--- | :--- |
| 1 | サイトの中のアセンブラから `.COM` を入れる | 標準モードのエディタのソースをアセンブルし、`0x0100` から始まって TPA に収まるなら、A: に `名前.COM` として入れて、CP/M モードへ切り替える（区切りの間の隙間は `0x00` で埋める）。条件に合わないソースは、理由を出して断る |
| 2 | 命令の解説に、BDOS の機能の名前 | CP/M モードで `CALL 0x0005` を実行したステップの解説に、`C` の値から「BDOS 9: Print String」と出す。Z80 Lens DOS に無い番号は、無いと出す。標準モードでは出さない |
| 3 | ディスクから、ファイルを 1 つずつ取り出す | ディスクのパネルのファイルの一覧から、ファイルを 1 つずつ保存できる。過去の位置でも保存できる（ディスクを変える操作は、止めたまま） |
| 4 | 確かめの帯のフォーカス | 標準モードへ戻る前の確かめの帯が出たら、フォーカスを帯へ移す |
| 5 | 案内 | README（英・日）と `os/cpm/` の README に、サイトの中で `.COM` を作る道と、ファイルの取り出しを書く |

変える場所: `src/explain/`（BDOS の機能の一覧と、解説のデータ）、`src/ui/`（Workbench、解説の文、ソースのパネル、モードの切り替え、ディスクのパネル、確かめの帯、文言）、README、テスト。**変えない場所: `src/core/`（CPU もボードもデバイスも）、`src/assembler/`、`src/loader/`、`src/share/`、`src/mcp/`、`bsp/sdcc/`、`os/cpm/`（OS は 1 バイトも変えない）。** `src/disk/` は、初めの設計では変えない場所だった。Codex のレビューの後、利用者に聞いて、一覧の名前そのままで読む口（`readListedFile`）だけを足した（S3c-5、S3c-12 の 1。ほかの口の動きは、変えていない）。

**作らないもの**（要件の「対象外」）: MCP のサーバーの CP/M 対応、BDOS の機能の追加、CCP のコマンドの追加。

### S3c-2. 今の作りとのつながり

* **アセンブルの結果**は、番地の昇順の区切り（`segments`）の並び。ソースの途中の `DS` と、2 つ目の `ORG` は、区切りの間の隙間になる（測った: `ORG 0x0100` / `LD A,1` / `DS 4` / `RET` は、`0x0100` からの 2 バイトと `0x0106` からの 1 バイトの 2 つ。終わりの `DS` は、何も出さない。`ORG` の無いソースは `0x0000` から）。
* **標準モードの Assemble は、ボードに載せる**（Reset・履歴の消去・ブレークポイントを外す）。`ORG 0x0100` のソースは、標準モードでは ROM の領域に載り、`0x0005` に BDOS が無いので、動かしても意味が無い。`.COM` を作るのに、ボードに載せる必要は無い。
* **CP/M モードの Workbench は、入るたびに新しく作る**（`loadCpm`）。A: は初期ディスク、B: は空。前の CP/M モードの状態は残っていない。
* **逆アセンブルのパネルは、`PC` の周りだけを出す**（番地を指定して見に行く口は無い）。CP/M モードで、これから読むプログラムの先頭（`0x0100`）に、画面からブレークポイントを置く方法が、今は無い。
* **解説の層は、もうモードを受け取っている**（`explainStep(step, after, mode)`。番地の領域とポートの機器を、モードで答える）。
* **`src/disk/` には、ファイルの一覧（`listFiles`）と、1 つのファイルの読み出し（`readFile`）が、もうある**（Stage 3b で作った。ディスクのパネルの一覧と、テストが使っている）。
* **ディスクのパネルは、過去の位置では、すべてのボタンを止めている**（「イメージを保存」も。保存すると「変更あり」の印が消えるので）。
* **確かめの帯**（`CpmBandConfirm`）は、`role="alertdialog"` で、文とボタン 2 つ。出てもフォーカスは動かず、文とは `aria-describedby` でつながっていない（S3b-14 で見送ったもの）。

### S3c-3. サイトの中のアセンブラから `.COM` を入れる

**(a) 入口**

* 標準モードのソースのパネルの、Assemble の並びに「CP/M へ送る…」のボタンを足す（英語は「Send to CP/M…」）。Intel HEX を出しているあいだは、Assemble と同じく押せない。
* 押すと、ソースのパネルの中に、小さな欄が開く: 名前の欄（後ろに `.COM` と出す。初めは `PROG`）、「A: に入れて CP/M モードへ」、「やめる」。Enter で進み、Esc でやめる。名前は、ページを開いているあいだ覚える（`ModeShell` が持つ。`localStorage` には残さない）。送っている途中（アセンブルと、CP/M モードの部品の読み込み）は、名前の欄は読むだけにする（送る名前と、欄の名前を食い違わせない。フォーカスは残す）。欄の案内の文は、「標準モードのボードには載せません。CP/M モードへ切り替えると、標準モードのボードは Reset され、履歴は消えます（ソースは残ります）」（S3c-12 の 3・4）。
* 名前の決まり: 1〜8 文字。使える文字は、ディスクのパネルの「ファイルを入れる…」と同じ（`toCpmFileName`。大文字にする）。**組み込みのコマンドの名前（`DIR`・`TYPE`・`ERA`・`REN`・`HELP`）は断る**（打っても、組み込みのほうが動くので）。一覧は UI の側に持ち、`os/cpm/src/ccp.c` の振り分けと同じであることを、テストが比べる。

**(b) アセンブルと確かめ**

* `Workbench.assembleCom()`（標準モードだけ）: エディタの今のソースをアセンブルする。**ボードには載せない**（ボード・履歴・ブレークポイント・載っているプログラムは、そのまま）。アセンブルの誤りは、Assemble と同じく `assembleErrors` に入れて、エディタに出す。成功したら、誤りの表示を消して、区切りを返す。
* `comImageOf(segments)`（`src/ui/model/com-image.ts`。純粋な関数）が、区切りを `.COM` のバイト列にする。**区切りの間の隙間（途中の、埋める値を付けない `DS`、2 つ目の `ORG`）は、`0x00` で埋める**（確認事項 1 の答え）。終わりの、埋める値を付けない `DS` は、アセンブラが何も出さないので、ファイルに入らない。埋める値を付けた `DS`（`DS 3,0xAA`。`DS 3,0` も）は、アセンブラがその値のバイトを出すので、隙間にならず、終わりに置いても入る。断る理由は、次の 3 つ（番地を入れた文で出す）:

  | 理由 | 条件 | 文（日本語の例） |
  | :--- | :--- | :--- |
  | `empty` | 区切りが 1 つも無い | 「機械語が 1 バイトもありません」 |
  | `start` | いちばん小さい番地が `0x0100` でない | 「プログラムが 0x0000 から始まっています。CP/M のプログラムは 0x0100 から始めます（ソースの初めに `ORG 0x0100`）」 |
  | `too-large` | 終わりが TPA（`0xCFFF`）を越える | 「プログラムが 0xD123 まであります。CP/M モードで使えるのは 0xCFFF までです」 |

* 断ったときは、欄を開いたまま、その下に文を出す（標準モードのまま。何も変えない）。

**(c) CP/M モードへ**

* 通ったら、`ModeShell` が CP/M モードへ入る。今の「CP/M」のボタンと同じ道（部品を読む → 標準モードのボードを Reset → 画面を替える）で、違いは、**A: に `名前.COM` が入った状態で始まる**こと。
* **部品を読んでいる間に欄を閉じたら、切り替えをやめる**（S3c-12 の 2）。欄は、閉じたこと（「やめる」・Esc・開くボタン・HEX を出した・パネルが消えた）を `ComSendControl.onCancel` で伝える。`ModeShell` は、読み込みの回に番号を付け、送りのための読み込みの途中なら、番号を進めて「読み込み中」を消す。前の回が後から読み終わっても、その `Workbench` は捨て、標準モードのボードには触らない（Reset しない）。読めなかったときの知らせも出さない（理由は `report` へ）。やめたすぐ後に、「CP/M」のボタンでも、もう一度送っても、入れる。「CP/M」のボタンで始めた読み込みは、欄を閉じても、やめない。
* `WorkbenchOptions` に `cpmFiles`（名前とバイト列の並び）を足す。作るときに、初期ディスクへ書いてから、A: に入れる。同じ名前のファイル（`HELLO.COM` など）があれば、置き換える。ディスクに入らなければ（今の初期ディスクには 238 KB の空きがあり、`.COM` は 52,992 バイトまでなので、起きない）、例外にして、標準モードのまま知らせる。
* **入れた `.COM` は、「保存していない変更」に数えない**（確認事項 2）。ディスクのもとの表示は「初期ディスク + PROG.COM」。「初期ディスクに戻す」は、素の初期ディスクに戻す（入れた `.COM` も消える）。
* **`0x0100` にブレークポイントを置いて始める**（確認事項 3）。CP/M モードには、これから読むプログラムの先頭にブレークポイントを置く方法が無いので（S3c-2）、置かないと、プログラムは止まらずに終わりまで走る。
* 始まったら、ヘッダーの下に知らせの帯: 「A: に PROG.COM を入れました。Run を押して、ターミナルで PROG と打ってください。プログラムの先頭（0x0100）で止まります」。閉じられる。**帯は、A: の出どころが「初期ディスク + そのファイル」のあいだだけ出す**（S3c-12 の 8）。A: を入れ替えたら（初期ディスクに戻す・空にする・イメージを開く）、プログラムはもう無いので、帯も消える。Reset、B: の操作、A: にファイルを足すことでは、消えない。OS の `ERA` で消したときは、出どころが変わらないので、残る。
* **自動では Run しない・コマンドも打ち込まない**（止まったまま始まる。今の CP/M モードと同じ）。
* ソースマップは持ち込まない（要件）。CP/M モードの画面は、今のまま（エディタは無く、逆アセンブルで見る）。標準モードへ戻ると、エディタのソースは残っている（今のまま）ので、直して、もう一度送れる。

### S3c-4. 命令の解説に、BDOS の機能の名前

* `src/explain/bdos.ts`（新しい）: BDOS の入口の番地（`0x0005`）と、Z80 Lens DOS が持つ 21 個の機能の番号 → 名前（`os/cpm/` の README の表と同じ英語の名前: `System Reset`・`Console Input`・…・`Set DMA Address`）。OS のソース（`bdos.c` の振り分け）と同じであることを、テストが比べる（README の表を比べている今のテストと同じやり方）。
* `explainStep` は、次の 3 つがそろったときだけ、説明のデータ（`InstructionExplanation`）に `bdos` を入れる: モードが `'cpm'`、命令が `CALL`（条件付きも）で実際に呼んだ、飛び先が `0x0005`。中身は `{ number: 実行の前の C, name: 一覧にあれば名前・無ければ undefined }`。標準モードと、ほかの命令（`JP 0x0005`、呼ばなかった条件付きの `CALL`）では `undefined`。
* 解説の帯は、「実際の値」の行の初めに、1 行を足す:
  * 一覧にある番号: 「BDOS 9: Print String（`DE` からの文字を、`$` の前まで出す）」。名前は英語のまま（CP/M の決まった呼び名）、かっこの中の短い説明は、表示の言語（21 個 × 日・英）。
  * 一覧に無い番号: 「BDOS 40: Z80 Lens DOS には無い機能（何もせず、`A` = `0xFF` を返す）」。
* 図（Instruction Flow）は変えない。履歴の過去の位置でも、遅い連続実行（毎秒 10 命令まで）でも、今の解説と同じに出る。
* `src/explain/` が import するものは増えない（一覧は、層の中のデータ）。

### S3c-5. ディスクから、ファイルを 1 つずつ取り出す

* **`src/disk/` に、`readListedFile(image, name)` を足す**（Codex のレビューの後。S3c-12 の 1。初めの設計は「`src/disk/` は変えない。`listFiles`・`readFile` で足りる」だった）。一覧（`listFiles`）に出ている名前そのままのファイルを読む。`readFile` は、名前を大文字にしてから探すので、プログラムが小文字の名前で作ったファイル（BDOS は、FCB の名前を大文字にしない）を、一覧の名前で読めない（`a.TXT` で、`A.TXT` を読んでしまう）。`readFile` は変えていない。`Workbench.readDiskFile` は、`readListedFile` を使う（名前は、一覧のそのまま。大文字と小文字を区別する）。
* ディスクのパネルのファイルの一覧に、3 つ目の列を足し、ファイルごとに「保存」のボタンを置く（読み上げの名前は「README.TXT を保存」）。押すと、今のディスクからそのファイルを読み、ディスクの上の名前（`README.TXT`）で保存する（ブラウザのダウンロード。イメージの保存と同じ `downloadBytes`）。
* **保存する中身は、ディスクにあるまま**（確認事項 4）: 128 バイトの倍数。CP/M は、ファイルの大きさを 128 バイトの単位でしか持たない。最後のレコードの詰め物は、取り除かない。詰め物が `0x1A` なのは、このアプリがディスクに入れたファイル（初期ディスク、「ファイルを入れる…」、「CP/M へ送る…」。どれも `writeFile` を通る）で、長さがちょうど 128 バイトの倍数なら、詰め物は無い。プログラムが BDOS 21 で書いたレコードは、書いたとおり（BDOS は、DMA の 128 バイトをそのまま書く。データの後ろが何かは、プログラムしだい）。README とツールチップも、この書き分けに合わせた（ツールチップは、値を言わずに「最後のレコードの詰め物も、そのまま」。S3c-14 の 3）。
* **過去の位置でも押せる**（要件）。止めるのは、今と同じく、ディスクを変える操作と「イメージを保存」（「変更あり」の印を消すので、状態が変わる）。過去の位置の注意の文に、「ファイルの保存はできます」を足す。断るときの知らせの文も、「ディスクを変える操作と「イメージを保存」はできません（この操作は、行いませんでした）。最新の位置で、もう一度操作してください。ファイルごとの「保存」は、過去の位置でもできます」にする（S3c-12 の 9）。
* OS が動いているあいだも押せる（ほかのボタンと同じ）。プログラムが書いている途中のファイルは、その時点でディスクにある分だけが出る。
* 保存しても、「変更あり」の印は変わらない（ディスクは変わっていないし、ディスクの全部を保存したのでもない）。
* 押したときには、もうファイルが無い（一覧を描いた後に、プログラムが消した）: 「README.TXT は、もうありません」と知らせる。ブラウザに渡せなかったとき: イメージの保存と同じ知らせ。

### S3c-6. 確かめの帯のフォーカス

* 標準モードへ戻る前の確かめ（ディスクに保存していない変更があるとき）の帯が出たら、**「やめる」のボタンへフォーカスを移す**（消えるものがある操作なので、Enter でそのまま進まないほうへ）。文に `id` を付け、帯の `aria-describedby` でつなぐ。
* Esc で、やめる。やめたら、フォーカスを、帯を出したボタン（「標準」か、エディタの案内の「標準モードへ戻る」）へ戻す。
* **移すのは、利用者が押して出した帯だけ**（「標準」・「標準モードへ戻る」）。URL のソースが届いて出る帯（`#code=`）は、同じ部品だが、フォーカスは移さない（ターミナルに打っている途中に、フォーカスを取らない）。`aria-describedby` は、どちらにも付ける。
* 標準モードの確かめ（サンプルの選択、URL のソース）と、ディスクのパネルの中の確かめは、今のまま（要件は、標準モードへ戻る帯だけ）。

### S3c-7. テスト方針

* **解説の層**（`tests/explain/`）: 21 個の番号と名前、OS のソースと同じ一覧、`CALL 0x0005`・条件付き（呼んだ・呼ばなかった）・`JP 0x0005`・ほかの番地への `CALL`・標準モードの `CALL 0x0005`、無い番号、`C` は実行の前の値。
* **`.COM` のイメージ**（`tests/ui/model/`）: 3 つの理由の境目（`0x00FF`・`0x0100`・`0x0101` から、終わりが `0xCFFF`・`0xD000`）、隙間を `0x00` で埋めること、名前の決まり（長さ、文字、組み込みの名前。`ccp.c` と同じ一覧）。
* **Workbench**: `assembleCom` は、ボード・履歴・ブレークポイント・載っているプログラムを変えない。誤りは `assembleErrors` に入る。CP/M モードでは例外。`cpmFiles` を渡した Workbench は、A: にそのファイルがあり、変更の印が無く、`0x0100` にブレークポイントがあり、「初期ディスクに戻す」で素の初期ディスクになる。
* **往復の結合テスト**（要件の完了条件）: ファイルを作る小さなアセンブリのソース → `assembleCom` → `comImageOf` → `cpmFiles` を渡した CP/M モードの Workbench → Run → コマンドを打つ → `0x0100` で止まる → 続ける → ディスクにファイルができる → `Workbench.readDiskFile` で読んだ中身が、ソースの書いたものと同じ（初めの設計は `readFile`。一覧の名前そのままで読むようにした後は、`readListedFile` を通る。S3c-5）。途中の `CALL 0x0005` のステップで、解説に BDOS の名前が出る。
* **画面**（happy-dom）: 「CP/M へ送る…」の欄（名前の誤り・断る理由・Enter・Esc・HEX を出しているあいだ）、モードの切り替えと知らせ、ファイルごとの「保存」（名前と中身・過去の位置・無くなったファイル・渡せなかったとき）、帯のフォーカス（移る・戻る・`#code=` では移らない・Esc）。
* 前からのテスト・import の境界のテスト・`check:dist` は、そのまま通す。足したコードには、変異チェックをかける。
* **実際のブラウザ**: 送る → CP/M モード → Run → `0x0100` で止まる → Step で BDOS の名前を見る、帯のフォーカス。**ファイルの「保存」は、押さない**（本物のダウンロードになる。押すなら、先に承認をもらう）。
* 4 MHz: 連続実行の道には手を入れない（解説は、止まっているときと遅い連続実行のときだけ作る。ディスクのパネルの一覧は、ディスクが変わったときだけ作り直す）。CP/M モードで、パネルを出したまま測り直す。

### S3c-8. 実装計画

| ステップ | 内容 | 主なファイル |
| :--- | :--- | :--- |
| 0 | 合意の結果を、要件書と設計書に入れる（確認事項の答え） | `docs/` |
| 1 | BDOS の機能の名前（解説の層 → 解説の文 → 帯） | `src/explain/bdos.ts`・`explain.ts`・`types.ts`、`src/ui/model/explain-text.ts`、文言 |
| 2 | `.COM` のイメージと名前の決まり、`Workbench.assembleCom`、`cpmFiles`（A: に入れて始める・変更に数えない・`0x0100` のブレークポイント） | `src/ui/model/com-image.ts`・`workbench.ts`・`disk-view.ts` |
| 3 | 「CP/M へ送る…」の欄と、モードの切り替え、始まりの知らせ | `src/ui/panels/SourcePanel.tsx`・新しい欄の部品、`ModeShell.tsx`・`CpmApp.tsx`・`main.tsx`、文言 |
| 4 | ファイルごとの「保存」（過去の位置でも） | `src/ui/panels/DiskPanel.tsx`・`src/ui/model/disk-view.ts`・`disk-text.ts`、文言 |
| 5 | 確かめの帯のフォーカス | `src/ui/panels/CpmSwitch.tsx`・`CpmApp.tsx` |
| 6 | 仕上げ: 往復の結合テスト、README（英・日）と `os/cpm/` の README、実際のブラウザ、4 MHz、記録 | `tests/`、README、`docs/architecture.md` |

1 ステップ = 1 コミット。各ステップの終わりに、型検査・lint・全テスト・ビルド・`check:dist`・`build:mcp` と、変異チェック。OS（`os/cpm/`）は変えないので、SDCC でのビルドは要らない。

### S3c-9. 確認事項

1. **区切りの間の隙間**（途中の `DS`、2 つ目の `ORG`）
   * 案 A: 断る（要件の文のとおり。「複数セグメントの隙間等は理由を示して拒否」）。途中に `DS` を書いたソースは、`DS` を終わりへ動かすか、`DB 0,0,…` に書き直す必要がある。
   * 案 B（勧める）: `0x00` で埋めて、ひと続きにする。`.COM` はひと続きのファイルなので、隙間には何かを入れるしかなく、ソースは中身を決めていない。CP/M の道具（`LOAD`）や、Intel HEX をバイナリにする道具と同じ扱い。途中の `DS` は、バッファを取る、ふつうの書き方。**要件の文とは違う**ので、選ぶなら、要件書の「複数セグメントの隙間等」を外して、「隙間は `0x00` で埋める」と書く。
   * **答え**（2026-12-18）: 案 B（`0x00` で埋める）。ステップ 0 で、要件書の文も直した。
2. **入れた `.COM` を、「保存していない変更」に数えるか**
   * 案 A（勧める）: 数えない（S3c-3 (c)）。直して送り直す、を繰り返すたびに、「変更が失われます」の確かめが出ないように。ソースは標準モードのエディタに残っているので、失うものは無い。CP/M モードの中でディスクを変えたら（ファイルを作った・消した・入れた）、今までどおり「変更あり」になり、戻る前に確かめる。
   * 案 B: 数える（入った時点で「変更あり」。戻るたびに確かめる）。
   * **答え**（2026-12-18）: 案 A（数えない）。
3. **`0x0100` にブレークポイントを置いて始めるか**
   * 案 A（勧める）: 置く。CP/M モードには、プログラムの先頭にブレークポイントを置く方法が、今は無い（S3c-2）。置かないと、送ったプログラムを、初めから 1 命令ずつ追えない。知らせの帯に書き、逆アセンブルの行で外せる。ほかの `.COM`（`HELLO` など）を実行しても、ここで止まる（Run で続けられる）。
   * 案 B: 置かない（止めたければ、ウォッチポイントで `0x0100` の読み出しを見張る、などの回り道）。
   * **答え**（2026-12-18）: 案 A（置く）。
4. **取り出したファイルの中身**
   * 案 A（勧める）: ディスクにあるまま（128 バイトの倍数）。バイナリを壊さず、決まりが 1 つで済む。テキストは、終わりに `0x1A` の詰め物が付く（README に書く）。〈注: 合意のときの文。`0x1A` なのは、このアプリが入れたファイルで、プログラムが書いたレコードは書いたとおり。S3c-5〉
   * 案 B: テキストに見えるファイルだけ、最初の `0x1A` の前で切る（`TYPE` と同じ決まり）。テキストかどうかを中身から推し量るので、バイナリを切ってしまうことがありうる。
   * **答え**（2026-12-18）: 案 A（ディスクにあるまま）。
5. **CP/M のプログラムのサンプル**（要件には無い）
   * 案 A（勧める）: 足さない。README（英・日）に、いちばん小さいソース（`ORG 0x0100`、BDOS 9 で 1 行を出して `RET`）を書く。今のサンプルは、選ぶと標準モードのボードに載せて動かす作りで、CP/M のプログラムをそこに入れるには、サンプルの種類を増やす必要がある。
   * 案 B: サンプルを 1 本足す（選ぶと、エディタに入れるだけで、ボードには載せない。「CP/M へ送る…」を促す）。サンプルの選択・確かめ・URL（`?sample=`）に手が入る。
   * **答え**（2026-12-18）: 案 A（足さない。README に、いちばん小さいソースを書く）。
6. **「CP/M へ送る…」を、ボードに載せずに行うこと**（S3c-3 (b)）: Assemble を押していなくても、エディタの今のソースを送る。標準モードのボードに載っているもの（とブレークポイント）は、変えない。これでよいか。
   * **答え**（2026-12-18）: よい。
7. **要件書に入れた文**（この設計の前に入れた。答えの指示のとおり）: Stage 3b の節の 6 か所（モードの切り替えで残すものと捨てるもの、SDCC 4.6.0、`HELP` と起動の案内、ディスクのパネルの場所、B: の空のディスクと「変更あり」の確かめ、完了条件の `HELP`）と、Stage 3c の節（答えの文のまま）。加えて、Stage 3 の前書きの「2 つのサブステージ（3a・3b）」を「3 つ（3a・3b・3c）」に、ロードマップの Stage 3 の行に 3c の中身を足した（答えには無いが、節を足したことに合わせた）。これでよいか。
   * **答え**（2026-12-18）: よい。

設計の中で決めたこと（変えたければ言ってください）:

* 送る名前は、利用者が打つ（初めは `PROG`）。組み込みのコマンドの名前は断る。初期ディスクのファイルと同じ名前（`HELLO`・`COPY`）は、置き換える。
* 送った後、自動では Run しない。コマンドも打ち込まない。
* BDOS の名前を出すのは、実際に呼んだ `CALL`（条件付きも）だけ。`JP 0x0005` では出さない（要件が `CALL` としている）。名前は英語のまま、短い説明を表示の言語で足す。
* 過去の位置で許すのは、ファイルごとの「保存」だけ。「イメージを保存」は、今のまま止める。
* フォーカスを移すのは、利用者が押して出した帯だけ。移す先は「やめる」。
* `src/disk/` と `os/cpm/` は変えない。`src/core/` も変えない。〈注: 合意のときの文。Codex のレビューの後、`src/disk/` に `readListedFile` だけを足した。S3c-5、S3c-12 の 1〉

### S3c-10. Gemini の 2 つの質問への答え（今の作りの確かめ。直しは無い）

**1. ボードのモードの型**

* core の型は `BoardMode = 'standard' | 'cpm'`（`src/core/board/board.ts`。文字列の合併型）。真偽値ではない。`Board` は、知らない値を渡されると例外を投げる。
* 3 つ目のモードを足すと、型の検査が教えてくれる所: 図の番地の範囲（`Record<BoardMode, …>`）。
* **型の検査が教えてくれない所**（2 つに分ける書き方。3 つ目は、黙って「CP/M でないほう」として扱われる）:
  * `src/core/board/board.ts`: メモリの地図（`mode === 'cpm' ? … : …`）、ディスクの機器をつなぐか、キー入力をつなぐか。
  * `src/explain/state.ts`: 番地の領域とポートの機器。
  * `src/ui/model/workbench.ts`: **モードを、CP/M の部品（`cpm`）を渡したかどうかで決めている**（渡せば CP/M、渡さなければ標準）。ここは、実質 2 つに 1 つ。CP/M モードだけの操作（ディスク）と、標準モードだけの操作（エディタ・アセンブル）を、それで分けている。
  * `src/ui/ModeShell.tsx`: 出す画面（標準モードの `App` か、CP/M モードの `CpmApp`）。画面は、モードごとに別の部品。
  * `src/ui/url-mode.ts`（`?mode=cpm` だけを読む）、`ModeToggle`（一覧 `BOARD_MODES` は 2 つ）、履歴の検索の「ソースの行」を止める所。
* まとめ: 型は足せる形。足すときは、core の 3 か所、解説の層の 1 か所、Workbench の作り方（部品を渡す形を、モードを名指しする形へ）、画面の部品（3 つ目の画面か、`CpmApp` の使い回しか）に手が入る。

**2. Z80 Lens DOS のスタックと、ポートの受け渡し**

* **OS のスタック**: `0xFFFF` から下へ。変数の終わり（`0xF9DA`）までの 1,574 バイトが使える。**測った使用量は、最大 61 バイト**（RAM を `0xAA` で埋めて起動し、`HELP`・`DIR`・`TYPE`・`HELLO`・`COPY`（A: から B:、同じドライブ）・`REN`・`ERA`・ドライブの切り替えを実行した後に、書き換わったいちばん下の番地は `0xFFC3`。誤りの道（`Bdos Err`）は測っていない）。BDOS の入口は、呼んだ側のスタックを覚えて、OS のスタックの上の端から使う（BDOS の中から BDOS を呼ばないので、積み重ならない）。
* **プログラムに渡すスタック**: OS の変数の中の 64 バイト（戻り先を 1 つ積んである）。C のサンプルの起動コードは、自分でスタックを TPA の上の端（`0x0006` の値）へ移す。
* **セクタの受け渡し**: アセンブリ（`os/cpm/src/head.s`）の `INIR`・`OTIR`。128 バイトを、データのポート（`0x34`）で 1 バイトずつ。C の輪ではない。ポートの読み書き（コンソールも）は、すべて `head.s` にあり、C の側は関数として呼ぶ。

### S3c-11. 実装の記録

**ステップ 1（BDOS の機能の名前）**

* `src/explain/bdos.ts`（新しい）: 入口の番地 `BDOS_ENTRY`、21 個の機能の番号 → 名前 `BDOS_FUNCTIONS`、見分ける関数 `bdosCallOf`。`explainStep` は、命令の説明（`InstructionExplanation`）に `bdos`（`{ number, name }` か undefined）を入れる。公開の入口（`src/explain/index.ts`）から、`BDOS_ENTRY`・`BDOS_FUNCTIONS` と型 `BdosCall` を出す。import するものは増えていない（core の型だけ）。
* 解説の文（`src/ui/model/explain-text.ts`）: `bdos` があれば、「実際の値」の初めの行に 1 行を足す（条件付きの `CALL` では、判定の文の前）。文言（`explain.bdos`）は、形（`known`・`unknown`）と、機能ごとの短い説明 21 個（日・英）。
* **設計から変えたこと**: 説明の無い機能のための予備の文（名前だけを出す）は、作らなかった。21 個のすべてに説明があることをテストが確かめ、もし抜けていたら、その命令は「説明できませんでした」になる（ほかの誤りと同じ扱い。画面は止まらない）。使われない文を辞書に置かないため（辞書の文がすべて使われることを確かめるテストがある）。
* テスト（足したもの 55 件。`tests/explain/stage3c.test.ts` と、`tests/ui/model/explain-text.test.ts` の「BDOS の呼び出し」）: 一覧が `os/cpm/src/bdos.c` の振り分けと同じ（番号も名前も）、21 個の機能・無い番号・`C` の 8 ビットだけを見る、標準モードでは見分けない（決めるのは、解説に渡したモード）、ほかの番地への `CALL`・条件付き（呼んだ・呼ばなかった）・`JP 0x0005`・`JP (HL)`・`RET` で `0x0005` へ、ほかの説明はふつうの `CALL` と同じ、日英の文、説明の抜け。
* 確かめ: 型検査 0・lint 0・テスト 9,427 件が通過（1 件はスキップ）・ビルド・`check:dist`・`build:mcp`。最初の JS は `index-aHGWwwmH.js` 369.06 kB（前は 365.48 kB。機能の説明の文が入った）。CSS は `index-qtoGqeRI.css` 28.19 kB のまま。変異チェックは 22 件を当てて、すべて検出（モード・命令・呼んだか・飛び先を見ない、入口の番地、名前を変える・機能を落とす・足す、番号をずらす・`B` を読む、行を出さない、ある・無いを取り違える、番号を 16 進で書く、文言を変える・落とす・別の番号に付ける）。

**ステップ 2（`.COM` のイメージ、`assembleCom`、`cpmFiles`）**

* `src/ui/model/com-image.ts`（新しい）: `comImageOf(segments)`（3 つの理由 `empty`・`start`・`too-large`。隙間は `0x00`）、`comFileNameOf(打った名前)`（`PROG` → ターミナルで打つ名前 `PROG` と、ディスクでの名前 `PROG.COM`。理由は `bad-name`・`built-in`）、`CPM_TPA_END`（`0xCFFF`）、`DEFAULT_COM_NAME`（`PROG`）、`CCP_BUILT_IN_COMMANDS`（`ccp.c` の振り分けと同じことを、テストが比べる）。
* `Workbench.assembleCom()`: 標準モードだけ。ボードには載せず、区切りを返す（`'assembled'`）。エラーは `assembleErrors` に残してエディタを出す（`'failed'`）。通ったら、前のエラーの表示を消す（消すものが無ければ、知らせも出さない）。
* `WorkbenchOptions.cpmFiles`（名前とバイト列の並び）: A: の初期ディスクに足してから入れる（入れた後の版を「保存した版」として覚えるので、変更には数えない）。ディスクのもと（`DiskOrigin`）の `initial` に、足したファイルの名前（`added`）を持たせ、表示は `describeDiskOrigin` が「初期ディスク + PROG.COM」にする（ディスクのパネルが使う）。「初期ディスクに戻す」は、今までどおり素の初期ディスクを入れるので、`added` は消える。
* **設計に足したこと**:
  * `assembleCom` の 3 つ目の結果 `'superseded'`: アセンブルを待っているあいだに、エディタのソースが変わったか、ボードに別のものを載せ始めた（`loadSource`・`loadPreset`・`loadHex`）ら、何も変えずに捨てる（古いソースのプログラムを送らない）。逆に、`assembleCom` は、待っている Assemble を捨てさせない（載せるほうは、そのまま進む）。（注: ソースは、終わったときの文と、始めたときの文を比べる。途中で変えて同じ文に戻したときは、捨てない。S3c-12 の 5）
  * `0x0100` のブレークポイントは、足したファイルに `.COM` があるときだけ置く（`cpmFiles` は、ファイルの種類を決めていない口なので）。
  * `cpmFiles` を標準モードで渡したら、例外（空の並びは、よい）。入らないファイル（名前が使えない・いっぱい）も、例外。
  * 名前の欄に `PROG.COM` と打ったら、断る（`bad-name`。`.` は名前に使えない。欄の後ろに `.COM` と出すので、打つのは名前だけ）。前後の空白は落とす。空・9 文字以上・使えない文字は、どれも `bad-name`（文は 1 つ。ステップ 3）。
  * `comImageOf` は、バイトの無い区切りを数えない。断る理由が 2 つ当てはまるときは、`start` が先。
* テスト（足したもの 99 件）: `tests/ui/model/com-image.test.ts`（境目 `0x00FF`・`0x0100`・`0x0101`、終わり `0xCFFF`・`0xD000`、隙間、区切りの順、本物のアセンブラの結果〈途中の `DS`・2 つ目の `ORG`・終わりの `DS`・`ORG` 無し・命令無し〉、名前の決まり、`ccp.c` との比べ）、`tests/ui/model/workbench-com.test.ts`（`assembleCom` がボード・履歴・ブレークポイント・載っているプログラム・連続実行・写しを変えないこと、エラー、待っているあいだの変化 5 通り、CP/M モードでは例外。`cpmFiles` の A: の中身・もと・変更の印・ブレークポイント・置き換え・例外、本物の OS で `PROG` と打つと `0x0100` で止まり、続けると最後まで動くこと、Reset・「初期ディスクに戻す」・その後の変更・イメージの保存）、`disk-text.test.ts` と `disk-panel.test.tsx`（もとの表示）。
* 確かめ: 型検査 0・lint 0・テスト 9,526 件が通過（1 件はスキップ）・ビルド・`check:dist`・`build:mcp`。最初の JS は `index-UJ7Cc5LZ.js` 370.21 kB（前は 369.06 kB）。CSS は `index-qtoGqeRI.css` 28.19 kB のまま。変異チェックは 65 件を当てて、すべて検出（1 回目は 64 件。「通ったときに、HEX の表示をエディタに変える」が残ったので、次の知らせの後にも HEX のままであることを見るテストを足した）。

**ステップ 3（「CP/M へ送る…」の欄、モードの切り替え、始まりの知らせ）**

* `src/ui/panels/ComSendForm.tsx`（新しい）: 名前の欄（後ろに `.COM`）・「A: に入れて CP/M モードへ」・「やめる」・案内の文。送ると、名前を確かめ（`comFileNameOf`）、`Workbench.assembleCom()` → `comImageOf` で `.COM` にして、`onSend` に渡す。できなければ、欄を開いたまま理由を出す（`role="alert"`。名前の理由のときは、名前の欄に `aria-invalid` を付けてフォーカスを戻す）。
* `SourcePanel`: 「CP/M へ送る…」のボタン（共有と Assemble の間。`aria-expanded`・`aria-controls`）。押すと、エディタの上に欄を開く（もう一度押すと閉じる）。開いたら、名前の欄へフォーカスを移して、名前を全部選ぶ。「やめる」と Esc（変換の途中を除く）で閉じて、フォーカスをボタンへ戻す。Intel HEX を出しているあいだは押せず（理由は、パネルの案内の文。文に「CP/M へ送る」を足した）、開いていた欄は閉じる。つなぎ（`comSend`）を渡さない画面には、ボタンを置かない。
* `ModeShell`: 名前の欄の値を覚える（初めは `PROG`）。`enterCpm(program?)` が、「CP/M」のボタンと同じ道で入る（部品を読む → 標準モードのボードを Reset → 画面を替える）。違いは、`loadCpm(files)` にプログラムを渡すことと、入った画面に、入れたプログラムの名前（`sent`）を渡すこと。`main.tsx` の `loadCpm` は、渡されたファイルを `cpmFiles` に入れる。
* `CpmApp`: `sent` があれば、ヘッダーのすぐ下に帯（`CpmSentNotice`）: 「A: に PROG.COM を入れました。Run を押して、ターミナルで PROG と打ってください。プログラムの先頭（0x0100）で止まります。」と「閉じる」。
* **設計に足したこと**:
  * 理由の文は、そのときの名前（名前の理由）・そのときのソース（ソースの理由）と一緒に覚え、欄の名前・エディタのソースが変わったら出さない（直している途中に、古い理由を残さない）。
  * アセンブルを待っているあいだは、送るボタンを止める（部品を読んでいる間も）。待っているあいだに欄を閉じたら、送らない。待っているあいだにソースが変わったら（`'superseded'`）、何も出さずに、送らない。（注: 名前の欄も止める・部品を読んでいる間に閉じたときも切り替えない、は、レビューの後で足した。S3c-12 の 2・3）
  * 部品を読めなかったときは、今の「CP/M モードの部品を読み込めませんでした」の帯を、そのまま使う（欄は開いたまま。もう一度送れる）。
  * 組み込みの名前の理由の文は、一覧（`CCP_BUILT_IN_COMMANDS`）から作る。
  * 始まりの帯は、急がない知らせ（`role="status"`）にした（警告ではないので。色は、URL のソースを入れたときの帯と同じ）。
* テスト（足したもの 57 件）: `tests/ui/panels/com-send.test.tsx`（ボタンの場所・開閉・フォーカス・Esc、送る中身、名前の誤り、ソースの誤り 5 通り、理由が消えるとき、待っているあいだ、HEX を出しているあいだ、英語の文）、`tests/ui/panels/mode-shell.test.tsx` の「CP/M へ送る…」（A: の中身・帯・もとの表示・ブレークポイント、自動では Run しないこと、Run → 名前を打つ → `0x0100` で止まる → 続けて最後まで、標準モードのボードの Reset とエディタのソース、名前を覚えること、送り直し、断られたソース、読み込み中、読めなかったとき、「CP/M」のボタンで入ったとき、`?mode=cpm`、英語）。
* 確かめ: 型検査 0・lint 0・テスト 9,583 件が通過（1 件はスキップ）・ビルド・`check:dist`・`build:mcp`。最初の JS は `index-NRUUflyt.js` 377.36 kB（前は 370.21 kB）。**CSS は `index-DdxMwN5O.css` 28.22 kB になった**（前は `index-qtoGqeRI.css` 28.19 kB。増えたのは、名前の欄の幅のクラス 1 つ〈`.w-28`〉だけ: 幅を今までのクラスに替えてビルドすると、前の CSS に戻ることを確かめた）。変異チェックは 83 件を当てて、すべて検出（1 回目は 84 件のうち 81 件。残った 3 件のうち、「名前の理由を出したときに、フォーカスを戻さない」と「拡張子を出さない」は、テストを強めた。「ボタンの並びを、見た目だけ替える」は、DOM が変わらない変異だったので、外した）。

**ステップ 4（ファイルごとの「保存」）**

* `Workbench.readDiskFile(drive, name)`: ディスクにあるままの中身（新しいバイト列）。何も変えず、知らせも出さない。過去の位置でも、連続実行中でも読める。無ければ undefined。
* ディスクのパネル: 一覧に 3 つ目の列（「保存」）。行ごとのボタンは、文が「保存」、読み上げの名前が「README.TXT を保存」、ツールチップに「ディスクにあるまま（128 バイトの倍数。テキストの終わりには 0x1A の詰め物）」〈注: この文は、レビューの後で 2 度直した。今は「128 バイトの倍数。最後のレコードの詰め物も、そのまま」。S3c-12 の 10、S3c-14 の 3〉。押すと、`readDiskFile` → `download`（イメージの保存と同じ口）→「「README.TXT」のダウンロードを始めました。」。過去の位置でも押せる（ほかのボタンは、今までどおり止める）。過去の位置の注意の文を、「ディスクを変える操作と「イメージを保存」はできません。ファイルごとの「保存」はできます。」に変えた。
* もう無いファイルは「README.TXT は、もうありません。」（誤りの知らせ）。ブラウザに渡せなかったときは、イメージの保存と同じ知らせ（理由は `report` へ）。
* **設計に足したこと**: ファイルごとの「保存」は、出している確かめ（入れ替える前の「変更は失われます」）も、読んでいる途中のファイルも、そのままにする（何も変えない操作なので。確かめを見てから、先にファイルを保存する、という使い方ができる）。
* テスト（足したもの 23 件。前からのテストは、一覧の行の読み取りを初めの 2 つの欄にし、過去の位置のテストを「ファイルごとの「保存」だけは押せる」に直した）: `workbench-disk.test.ts`（中身・名前の大文字と小文字〈注: このときは「区別しない」。レビューの後、一覧の名前そのままに変えた。S3c-12 の 1〉・無いファイル・ドライブ・新しいバイト列・何も変えない・過去の位置・連続実行中と OS が作ったファイル・標準モードと無いドライブの例外）、`disk-panel.test.tsx`（列とボタンの名前、中身〈128 バイトの倍数と `0x1A`〉、押した行のファイル、何も変えない、過去の位置、連続実行中、後から入れたファイル、もう無いファイル、渡せなかったとき、確かめを閉じない、読んでいる途中のファイルを捨てない、英語）、`disk-text.test.ts`。
* 確かめ: 型検査 0・lint 0・テスト 9,606 件が通過（1 件はスキップ）・ビルド・`check:dist`・`build:mcp`。最初の JS は `index-CqT8Olie.js` 379.30 kB（前は 377.36 kB）。CSS は `index-DdxMwN5O.css` 28.22 kB のまま。変異チェックは 35 件を当てて、すべて検出（1 回目は 34 件。「読むときに、保存した版を動かす」が残ったので、次の知らせの後にも「変更あり」のままであることを見るテストを足した）。

**ステップ 5（確かめの帯のフォーカス）**

* `SwitchConfirm`（`CpmSwitch.tsx`）: 文に `id` を付けて、確認（`role="alertdialog"`）の `aria-describedby` でつなぐ。確認の中にフォーカスがあるあいだの Esc で、やめる。`focusRequest`（押した回の番号）が渡されたら、出たときと、番号が変わったときに、「やめる」へフォーカスを移す。
* `CpmBandConfirm`: 2 つの種類（`code`・`leave`）を、同じ部品・同じ場所に描くようにした（種類が替わっても、ボタンは同じ要素のまま。フォーカスを失わない）。
* `CpmApp`: 「標準」と「標準モードへ戻る」は、押したボタンを渡す（`ModeToggle.onSelect` の 2 つ目の引数、`CpmEditorNote.onBack` の引数）。`leave` の確かめを出すたびに、押したボタンと、押した回の番号を覚える。やめたら（「やめる」か Esc）、押したボタンへフォーカスを戻す。届いた URL のソースの帯（`code`）には番号を渡さないので、フォーカスは動かない（やめたときも、戻さない）。
* **設計に足したこと**:
  * 帯が出ているあいだに、もう一度「標準」か「標準モードへ戻る」を押したら、また「やめる」へ移す（戻す先は、後から押したほう）。
  * `aria-describedby` と Esc は、同じ部品を使うサンプルの確かめ（ヘッダーの中）にも付く（フォーカスは移さない）。
  * 戻る前の確かめが出ているあいだに URL のソースが届くと、帯は替わるが、フォーカスは「やめる」に残る。
  * 押したボタンは、クリックの出来事から受け取る（`document.activeElement` は使わない。Safari は、クリックしたボタンにフォーカスを置かない）。
* テスト（足したもの 22 件。`tests/ui/panels/cpm-confirm-focus.test.tsx`）: 2 つの入口のそれぞれで「やめる」へ移ること・やめたら戻ること・Esc、ほかのキーと帯の外の Esc では閉じないこと、もう一度押したとき、変更が無いとき、英語、URL のソースの帯（移さない・説明の文・Esc・やめても戻さない・種類が替わるときの 2 通り）、サンプルの確かめ。
* 確かめ: 型検査 0・lint 0・テスト 9,628 件が通過（1 件はスキップ）・ビルド・`check:dist`・`build:mcp`。最初の JS は `index-gTw3q_Nt.js` 379.70 kB（前は 379.30 kB）。CSS は `index-DdxMwN5O.css` 28.22 kB のまま。変異チェックは 28 件を当てて、すべて検出。

**ステップ 6（仕上げ）**

* 往復の結合テスト（`tests/ui/model/stage3c-roundtrip.test.ts`。5 件）: 本物のアセンブラと本物の OS のイメージで、要件の完了条件を端から端まで通す。
  * 標準モードの `assembleCom` → `comImageOf` → CP/M モードの `Workbench`（`cpmFiles`）→ Run → `PROG` と打つ → `0x0100` で止まる → `0x0005` にもブレークポイントを置いて進め、止まるたびに解説の 1 行目を集める（`BDOS 19: Delete File`・`22: Make File`・`26: Set DMA Address`・`21: Write Sequential`・`16: Close File`・`9: Print String` の順）→ 最後まで動かす → `readDiskFile(0, 'OUT.TXT')` が、ソースに書いた 128 バイト（文と `0x1A` の詰め物）と同じ → `TYPE OUT.TXT` でも読める。ソースの途中の `DS 24`（FCB の残り）は、ファイルの中でも、メモリの上でも `0x00`。
  * 標準モードでは、同じ `CALL 0x0005` に BDOS の行が出ない。
  * README のいちばん小さいプログラム: 4 つの README（ルートの英・日、`os/cpm/` の英・日）に同じものが載っていること、エディタから送ると `0x0100` で止まり、続けると `Hello from the editor!` を出してプロンプトへ戻ること（入れたプログラムは、ディスクの変更に数えない）、終わりの `DS` がファイルに入らないこと。
* README（英・日）: 機能の一覧に「CP/M へ送る…」、HEX を出しているあいだ使えないボタンに 3 つ目、CP/M モードの節に、ファイルごとの「保存」（128 バイトの倍数・`0x1A` の詰め物・「変更あり」は変わらない）、解説の BDOS の名前、過去の位置で使えるボタン、「CP/M のプログラムを、エディタで書く」の項目、いちばん小さいソース（`ORG 0x0100`・BDOS 9・`RET`）。
* `os/cpm/` の README（英・日）: 「自分のプログラムを書く」の節に、小見出しを 2 つ（アセンブリで書く〈SDCC は要らない〉、ファイルを取り出す）。OS のコードは変えていない。
  * **書く前に、OS のソースで確かめたこと**: プログラムは、システムの中の 64 バイトのスタックで始まり、その底にはウォームブートの番地が積んである（`head.s` の `_run_program`）。README には「`RET` で、プロンプトへ戻る（`JP 0` と同じウォームブート）。`SP` を自分で決めたら、終わりは `JP 0`」と書いた。
* 前からのテストを 2 つ直した（README が変わったため）: `tests/os/files.test.ts`（`os/cpm/` の README のコードの囲みは 3 つ）、`tests/scripts/repository-files.test.ts`（CP/M モードの節に書いたファイルの名前のうち、エディタから送るプログラムの初めの名前 `PROG.COM` は、初期ディスクのものとして数えない。節に `PROG.COM` があることも見る）。
* 実際のブラウザ（Chrome。ローカルのビルドを `vite preview` で出した。日本語の画面）:
  * 標準モードのエディタに README のソースを入れる →「CP/M へ送る…」→ フォームが開き、名前の欄（`PROG`）が選ばれている → Enter → CP/M モードになり、知らせ「A: に PROG.COM を入れました。…」が出る。ディスクの出どころは「初期ディスク + PROG.COM」。URL に `?mode=` は付かない。
  * Run →ターミナルで `PROG` → 「ブレークポイントで停止（0x0100）」。Step を 3 回 → 解説に「BDOS 9: Print String（DE からの文字を、$ の前まで出す）」。
  * Step Back で過去の位置にすると、ファイルごとの「保存」の 4 つだけが押せて、ほかのディスクのボタンは止まる（「保存」と「イメージを保存」は、押していない。ダウンロードになるため）。最新へ戻して Run → `Hello from the editor!` → `A>`。
  * `ERA HELLO.COM` でディスクを変えてから「標準」→ 確かめの帯が出て、フォーカスは「やめる」（説明の文は `aria-describedby` でつながっている）。Esc → 帯が消えて、フォーカスは「標準」へ戻る。もう一度出して「標準モードへ戻る」→ 標準モードに戻り、エディタのソースは残っている。
  * コンソールのエラーは無し。`localStorage` に `z80-lens.` で始まるキーは、前にも後にも無し。
* 4 MHz（CP/M モード。パネルはすべて開いたまま。普通の測り方）: 実測の速度の表示は「400 k inst/s・4.00 M T-states/s」（OS がキーを待っているあいだと、プログラムを読んで `0x0100` で止まったところ）。
* 確かめ: 型検査 0・lint 0・テスト 238 ファイル 9,633 件が通過（1 件はスキップ）・ビルド・`check:dist`・`build:mcp`。製品のコードは変えていないので、最初の JS は `index-gTw3q_Nt.js` 379.70 kB のまま、CSS も `index-DdxMwN5O.css` 28.22 kB のまま（README の文で、CSS は増えていない）。変異チェックは 15 件（製品のコード 8 件: 隙間を `0xFF` で埋める・1 つ目の区切りだけ・`0x0100` のブレークポイント無し・入れたファイルを変更に数える・出どころに名前無し・BDOS の行をどのモードでも出す / 出さない・別のドライブを読む。README 7 件: `ORG` 違い・4 つのどれかが違う・機能の番号違い・asm の囲みが 2 つ・初期ディスクに無いファイル）を当てて、すべて検出。
* **確かめていないこと**: Safari と Windows（範囲の外）。ファイルごとの「保存」と「イメージを保存」を、実際のブラウザで押すこと（ダウンロードになるので、押していない。中身は、happy-dom のテストで見ている）。

### S3c-12. Codex のレビューへの対応

**Codex の初回レビュー**（2026-12-18。HEAD `b9f5437`、対象は Stage 3c の 8 コミット `fa40469..b9f5437`。3 つの単位: 1 = 解説の BDOS の名前・`.COM` のイメージ・`Workbench` の口、2 = UI の部品、3 = 端から端の流れ・README・文書とコードの合い方）

指摘は延べ 17 件（Critical 1・Major 6・Minor 10。単位 1: 6 件、単位 2: 5 件、単位 3: 6 件）で、重なりを除くと 15 件。BDOS の辞書と名前を出す条件、`comImageOf`・`comFileNameOf` の境界、`cpmFiles`、ファイルごとの「保存」が何も変えないこと、確かめの帯のフォーカス、層の境界、S3c-11 の数字、往復のテストは「指摘なし」だった。取り込む基準は S2c1-12 のとおり。Codex は、テストとビルドを走らせていない（コードを読んでの指摘）。手元でコードを読んで、15 件とも事実であることを確かめ、直しのテストで再現した。

| # | 指摘（単位と番号） | 中身 | 扱い |
| :--- | :--- | :--- | :--- |
| 1 | 単位 1 の C-1 | ディスクに小文字の名前のファイルがあると、ファイルごとの「保存」が、大文字の同じ名前のファイルを渡すか、「もうありません」になる（プログラムが、BDOS 22 に小文字の FCB を渡すと作れる） | 直した（確認事項 1）。`src/disk/` に `readListedFile`（S3c-5）。重さは Major と見た（ディスクは壊れず、小文字の FCB を書くプログラムが要る） |
| 2 | 単位 2 の M-2、単位 3 の M-1 | CP/M モードの部品を読んでいる間に「やめる」を押しても、読み終わると、標準モードのボードが Reset されて、切り替わる | 直した（確認事項 2）。欄を閉じたら、切り替えをやめる（S3c-3 (c)） |
| 3 | 単位 2 の M-1 | アセンブルの途中も、名前の欄を打てる（送る名前と、欄に残る名前が食い違う） | 直した。送っている途中は、読むだけ（`readOnly`。`disabled` にすると、フォーカスを失う） |
| 4 | 単位 3 の M-2 | 欄の案内「標準モードのボードは変わりません」が誤り（切り替えると Reset され、履歴が消える） | 文を直した（日・英。README も） |
| 5 | 単位 1 の M-1 | アセンブルの途中でソースを変えて、同じ文に戻すと、「変わった」と見ない | 動きはそのまま（確認事項 3）。文を合わせ、テストで固定した |
| 6 | 単位 1 の M-2 | 「モードを渡さないとき」のテストが、実は `'standard'` を渡している（既定の引数に `undefined` を渡しても、既定の値になる） | テストを直した（`explainStep` の 3 つ目の引数を、省いて呼ぶ） |
| 7 | 単位 1 の m-1 | `cpmFiles` に同じ名前が 2 つあると、出どころに名前が 2 回並ぶ | 直した（中身は後のもの。名前は 1 回） |
| 8 | 単位 2 の m-2 | A: を初期ディスクに戻しても、「PROG と打ってください」の帯が残る | 直した（S3c-3 (c)） |
| 9 | 単位 2 の m-1 | 過去の位置で断るときの文「ディスクの操作はできません」が、ファイルごとの「保存」はできることと合わない | 文を直した（日・英。S3c-5） |
| 10 | 単位 3 の m-4 | README とツールチップが、`0x1A` の詰め物が必ず付くように読める | 文を直した（README 4 つ、ツールチップ、S3c-5） |
| 11 | 単位 3 の m-2 | README の `DS` の説明に、埋める値を付けた `DS` の場合が無い（その値のバイトが入る） | 文を直し、テストを足した |
| 12 | 単位 1 の m-3、単位 3 の m-1 | S3c-4 の `{ function, name }` が、実装の `{ number, name }` と違う | 設計書を直した |
| 13 | 単位 3 の m-3 | README のテストが、`PROG.COM` を節の全体から除くので、初期ディスクの一覧に `PROG.COM` と書いても通る | テストを直した（初期ディスクの名前は「コマンド」の項目から読む。`PROG.COM` は「エディタで書く」の項目にだけ） |
| 14 | 単位 2 の m-3 | フォーカスのテストが、押す前に必ずそのボタンへフォーカスを置くので、`document.activeElement` に頼る書き方に戻っても通る | テストを足した |
| 15 | 単位 1 の m-2 | BDOS の英語の説明が空でも、21 個の説明のテストが通る | テストを強めた（空でないこと、行の全体） |

**利用者に聞いて決めたこと**（3 つとも、勧めた案）

1. **小文字の名前のファイル（#1）**: `src/disk/` に、一覧の名前そのままで読む口（`readListedFile`）を足す。Stage 3c の設計では `src/disk/` を変えないと決めていたが、ここだけ変える。`readFile` は変えない。
2. **部品を読んでいる間の「やめる」（#2）**: 取り消せるようにする（「やめる」を止める案は、採らない）。
3. **変えて元に戻したソース（#5）**: 動きは今のまま（送る中身は、今のエディタのソースと同じなので、害は無い）。`assembleCom` の説明を「終わったときのソースが、始めたときと違えば捨てる」に直し、この動きをテストで固定する（編集の世代の番号は、足さない）。

**直しの中で決めたこと**

* `Workbench.readDiskFile(drive, name)` の名前は、**一覧のそのまま**にした（大文字にしない。前は `hello.com` でも読めた）。呼ぶのは、一覧の行のボタンだけなので、1 つの決まりにした（「大文字にして探し直す」をすると、押した後にそのファイルが消えたとき、大文字の同じ名前のファイルを渡してしまう）。
* 本物の OS で確かめた: FCB の名前を小文字にしたプログラムを送って動かすと、ディスクに `out.txt` ができ（`OUT.TXT` は無い）、`readDiskFile(0, 'out.txt')` で、書いた 128 バイトが読める。
* 欄が閉じたことは、部品が消えるときに伝える（閉じ方ごとに書かない）。開発のときの StrictMode は、開いた直後に 1 度つなぎ直すので、そのときも呼ばれるが、読み込みの途中でなければ何もしない。送って切り替わったとき（欄も消える）は、読み終わった印を先に付けるので、やめたことにならない。
* 送りのための読み込みをやめた後は、すぐに次の読み込みを始められる（「読み込み中」を、やめたときに消す）。前の回の結果は、番号が違うので、成功でも失敗でも使わない。
* 入れたプログラムの帯を出すかは、A: の出どころ（スナップショットにある）で決める。ディスクの中のファイルの一覧は、見ない（連続実行中の毎フレームに、ディレクトリを読まない）。
* 過去の位置で断るときの文は、「この操作は、行いませんでした。最新の位置で、もう一度」とした（読んでいる途中に過去の位置を通って、最新へ戻ってから出ることもあるので、「最新の位置へ戻ってから」とは言わない）。
* `os/cpm/` の README に、小文字の名前のファイル（CCP に名前を打っても届かないが、「保存」では取り出せる。〈注: 初めは「CCP からは使えない」と書いた。`DIR` には出て、`ERA *.*` では消えるので、再レビューの後で直した。S3c-14 の 1〉）と、プログラムが書いたレコードは書いたとおりに出ることを足した。

**コミットと確かめ**

| コミット | 中身 | 確かめ |
| :--- | :--- | :--- |
| `ea573f3` | #1・#5・#6・#7・#15（`src/disk/file-system.ts`・`index.ts`、`src/ui/model/workbench.ts`、テスト） | 型検査 0・lint 0・テスト 9,646 件が通過（1 件はスキップ）・ビルド・`check:dist`・`build:mcp`。最初の JS は `index-lS4lFQts.js` 379.72 kB。変異チェックは 12 件を当てて、すべて検出 |
| `4812548` | #2・#3・#4・#8・#9・#14 と、#10 のツールチップ（`ComSendForm.tsx`・`ModeShell.tsx`・`CpmApp.tsx`・`i18n/`、テスト） | 同じ確かめ。テスト 9,675 件。最初の JS は `index-TqaN56I3.js` 380.75 kB。変異チェックは 29 件を当てて、すべて検出（1 回目は 30 件のうち 28 件。「欄が、初めに渡された `onCancel` を呼び続ける」が残ったので、描き直した後の関数を呼ぶことを見るテストを足した。「何も読んでいないときにも、番号を進める」は、動きが同じになるので、一覧から外した） |
| この記録のコミット | #10・#11・#12・#13（README 4 つ、設計書、`tests/scripts/repository-files.test.ts`・`tests/ui/model/stage3c-roundtrip.test.ts`） | 同じ確かめ。テスト 9,677 件。JS は変わらない。変異チェックは 8 件を当てて、すべて検出 |

CSS は、3 つとも `index-DdxMwN5O.css` 28.22 kB のまま。

**実際のブラウザ**（Chrome。ローカルのビルド `index-TqaN56I3.js`）で確かめたのは、2 つ: 欄の案内の文が新しい文であること、送って入った後に A: の「初期ディスクに戻す」を押すと、帯が消えて、出どころが「初期ディスク」に戻ること。コンソールのエラーは無し。

**確かめていないこと**: 読み込みの途中の「やめる」の、実際のブラウザでの動き（部品の読み込みが速いので、手では再現しにくい。happy-dom のテストで、読み込みを待たせて見ている）。小文字の名前のファイルの「保存」を、実際のブラウザで押すこと（ダウンロードになるので、押していない）。Safari・Windows。

### S3c-13. 利用者の報告への対応（公開の前）

**連続実行中に、ページが細かく上下に揺れる**（2026-12-18。利用者の報告。CP/M モードで Run したまま、ページを少し下へスクロールしたとき）

* **起きていたこと**: ページの上端が、逆アセンブルのパネルにかかる位置までスクロールしてあると、連続実行中に、ページのスクロール位置が 1 行分（24 px）か 2 行分ずつ、上下に動く。ほかの位置では起きない。
* **原因**: ブラウザの「スクロール位置の固定」（scroll anchoring）。ブラウザは、ページの上端の近くにある要素を目印に選び、その要素が動いたら、動いたぶんだけページをスクロールし直す。目印には、中でスクロールする枠の中の要素も選ばれる。CP/M モードには、プログラムとソースの対応が無いので、逆アセンブルの一覧は `PC` から始まる。OS がキーを待つあいだ、`PC` は `0xD0A7`・`0xD0A9`・`0xD0AB` を回るので、フレームごとに、一覧の行が 1〜2 行ずれる（行は番地で見分けるので、同じ番地の行が上下に動く）。枠の中の行が目印になっていると、そのずれが、ページのスクロールになる。
* **直し**: 逆アセンブルのスクロールする枠に `overflow-anchor: none` を付けて、枠の中を目印の候補から外す（`DisassemblyPanel.tsx`）。枠の大きさは変わらないので、枠の中の行を目印にする意味は、もともと無い。標準モードの同じパネルにも付く（同じ部品）。
* **ほかのパネル**: 実際のブラウザで、ページの上から下まで 60 px おきに止めて、連続実行中のスクロール位置を見た。動いたのは、逆アセンブルにかかる位置だけ（24 か所のうち 8 か所）。ターミナル（出力で、中の行が流れる）は、`HELP` と `DIR` を続けて打っても、ページは動かなかった。メモリ・ディスク・レジスタの枠は、連続実行中に行が動かない。ほかの枠には付けていない。
* **確かめ**: 直した後、同じ 24 か所で、ページのスクロール位置は動かない（`PC` は、前と同じ 3 つの番地を回っている）。コンソールのエラーは無し。happy-dom はレイアウトを持たないので、テストは、枠が目印から外れていること（クラス）だけを見る（`tests/ui/panels/disassembly-scroll-boundaries.test.tsx`。1 件）。
* サイトの CSS は、規則が 1 つ増えて `index-DlFMP8uP.css` 28.27 kB（前は `index-DdxMwN5O.css` 28.22 kB。**これからは、これが比べるもと**）。最初の JS は `index-CS0Llgrm.js` 380.77 kB。
* **確かめていないこと**: 利用者の環境（Windows の Chrome と見られる）での動き。確かめたのは macOS の Chrome。Safari と Firefox（どちらも、動かして確かめていない）。変異チェックは 1 件（枠から指定を外す）を当てて、検出。

### S3c-14. Codex の再レビューへの対応

**Codex の再レビュー（1 回目）**（2026-12-18。HEAD `87dd412`、対象は初回レビューへの対応と利用者の報告の直しの 4 コミット `b9f5437..87dd412`。単位は初回と同じ 3 つ）

**結果**: 製品のコードの誤りは、無い。初回の 15 件は、どれも「解消」か「判断どおり」。`overflow-anchor: none`（S3c-13）も、仕様に合い、付ける場所も妥当、という判定。新しい指摘は、延べ 9 件（単位 1: Minor 3、単位 2: Minor 2、単位 3: Major 1・Minor 3）、重なりを除いて 7 件。どれも、文書・コメントと、テストの強さ。該当の場所を読んで、7 件とも事実と確かめた（1 の OS の動きは、`ccp.c`・`bdos_file.c` を読み、直しのときに本物の OS で動かした）。

| # | 指摘（単位と番号） | 中身 | 扱い |
|---|---|---|---|
| 1 | 単位 3 の M-1、単位 1 の m-1 | `os/cpm/` の README の「小文字の名前のファイルは、CCP からは使えません」が誤り。BDOS の照合は `?` を何にでも合わせるので、`DIR` には出て、`ERA *.*` では消える（初回の対応で入れた文） | 文を直した（README 2 つ、S3c-12 の注）。本物の OS で確かめるテストを足した。重さは Minor と見た（`ERA *.*` は、確かめを出したうえで全部を消す操作で、動きは変わらない） |
| 2 | 単位 1 の m-2 | `src/disk/file-system.ts` のコメント（冒頭と `DiskFile.name`）が、名前は「大文字」と書いている。`listFiles` は、小文字の名前も返す | コメントを直した（確認事項 1）。コードは変えていない |
| 3 | 単位 1 の m-3、単位 3 の m-3 | `0x1A` の詰め物が、誰が書いたファイルにも入るように読める（`readDiskFile` のコメント、README 4 つ、ツールチップ）。`0x1A` で埋めるのは `writeFile` だけで、BDOS 21 は書いたとおり | 文を直した（確認事項 2）。S3c-5 も合わせた |
| 4 | 単位 3 の m-1 | S3c-1・S3c-9 に「`src/disk/` は変えない」、S3c-7 に「`readFile` で読む」が、注なしで残っている | 設計書を直した（S3c-1 と S3c-7 は本文。S3c-9 は合意の記録なので、注を足した） |
| 5 | 単位 3 の m-2 | `comImageOf` のコメントと S3c-3 (b) が、埋める値を付けた `DS` に合わない（「終わりの `DS` は入らない」は、値を付けないものだけ） | コメントと設計書を直した。`DS 3` と `DS 3,0` が違うことのテストを足した |
| 6 | 単位 2 の m-1 | `mode-shell.test.tsx` の `loader` が、古い呼び出しからしか終わらせられず、「やめた回が、後から始めた回より後に終わる」順を見ていない（番号の比べ方を壊しても通る） | テストを足した（`finishLatest`・`failLatest` と、8 通り） |
| 7 | 単位 2 の m-2 | 「開いただけでは `onCancel` を呼ばない」のテストが、開いた後の回数をもとにするので、開いた瞬間の余計な 1 回を見つけない | テストを足した（StrictMode で包まずに、初めから数える） |

**利用者に聞いて決めたこと**（2026-12-18。どちらも、勧めた案）

1. **`src/disk/file-system.ts` のコメント（#2）**: 直す。「`src/disk/` に足すのは `readListedFile` だけ」と決めた場所だが、コメントだけで、コードは変えない。
2. **`0x1A` の文（#3）**: README は、「このサイトが入れたファイルは、最後のレコードの余りが `0x1A`。プログラムが書いたものは、書いたとおり」と書き分ける。ツールチップは、値を言わない短い文にする（「128 バイトの倍数。最後のレコードの詰め物も、そのまま」/ “any padding in the last record is kept”）。

**直しの中で確かめたこと**（本物の OS。`tests/ui/model/stage3c-roundtrip.test.ts`）

* 小文字の名前のファイル `out.txt` があるとき: `TYPE out.txt` は `No file`（CCP が `OUT.TXT` にして探す）。`ERA OUT.TXT` も `No file`（BDOS は、大文字と小文字を区別して探す）。`DIR` は、`A: out      txt` と、ディレクトリにある文字のまま出す。`DIR ???.TXT` は `No file`、`DIR ???.???` は、その 1 つだけを出す。`ERA *.*` は、`ALL (Y/N)?` に `Y` と答えると、そのファイルも消す。
* データが `A`・`0x1A` の 2 バイトで、残りの 126 バイトを `0x00` のまま BDOS 21 で書いたレコードは、`readDiskFile` で、そのまま出る（`0x1A` に変わらない）。`TYPE` は `A` だけを出す。
* 終わりの `DS 3` は、`.COM` に入らない。`DS 3,0` は、`0x00` が 3 バイト入る。`DS 3,0xAA` の後ろの `DS 3` は、後ろの 3 バイトだけが入らない。

**コミットと確かめ**（どれも、型検査・lint・全テスト・ビルド・`check:dist`・`build:mcp` が通る。飛ばすテストは、前と同じ 1 件）

| コミット | 中身 | テスト | 変異チェック |
|---|---|---|---|
| `a73a4af` | #1〜#5（README 4 つ、ツールチップ、コメント 3 か所、設計書の S3c-1・3・5・7・9・11・12、テスト） | 238 ファイル・9,681 件 | 6 通りのすべてを検出（ツールチップを前の文に戻す 2、README から `DIR`・`ERA *.*`・`OUT.TXT` を落とす・前の文に戻す 4） |
| この記録のコミット | #6・#7（テストだけ）と、この記録 | 238 ファイル・9,690 件 | 6 通りのすべてを検出（やめた回の成功を、後の回が入った後なら使う・後の回が読んでいる間だけ捨てる、やめた回の失敗を知らせに出す・記録しない、`onCancel` を開いたときにも呼ぶ・閉じたときに 2 回呼ぶ） |

* #6・#7 の変異のうち、Codex が挙げた 2 通り（やめた回の成功を、後の回が入った後なら使う。`onCancel` を開いたときにも呼ぶ）は、足す前のテストだけでは通り（147 件が通る）、足したテストが落ちることを確かめた。
* サイトのファイル: ツールチップの文が短くなって、最初の JS は `index-CCr0o2lz.js` 380.68 kB（前は `index-CS0Llgrm.js` 380.77 kB）。CSS は `index-DlFMP8uP.css` 28.27 kB のまま。

**確かめていないこと**: 直した文を、実際のブラウザで見ること（ツールチップは、happy-dom のテストで文を見ている）。S3c-12・S3c-13 の「確かめていないこと」は、そのまま。

### S3c-15. v1.7.0

Codex の初回レビューと再レビューへの対応の後、利用者が版を 1.7.0 にすることを決めた（2026-12-18。「版を 1.7.0 にして」。要件の Stage 3c の目標版）。

* `package.json`・`package-lock.json` の `version` を `1.7.0` にした（版を確かめるテストも）。機能を足した版なので、2 つ目の数を上げた。MCP のサーバーが名乗る版（`serverInfo.version`）は、組み立てのときに `package.json` から入るので、組み立て直すと 1.7.0 になる（標準入出力の結合テストが確かめる）。
* v1.6.0 から変わること（どれも CP/M モードまわり。OS のコードとビルド済みのファイルは、1 バイトも変えていない）:
  * **エディタで書いたプログラムを CP/M へ送る**: 標準モードのソースのパネルの「CP/M へ送る…」で、エディタのソース（`ORG 0x0100`）をアセンブルして `.COM` にし、A: に入れた CP/M モードへ切り替える。プログラムの最初の命令（`0x0100`）にブレークポイントが付く。SDCC が無くても、CP/M のプログラムを書いて、1 命令ずつ見られる。
  * **解説に BDOS の機能の名前**: CP/M モードで `CALL 0x0005` を実行すると、解説に「BDOS 9: Print String（…）」の行が出る（21 個の機能。標準モードでは出ない）。
  * **ファイルを 1 つずつ取り出す**: ディスクのパネルの一覧に、ファイルごとの「保存」。ディスクにあるままの中身（128 バイトの倍数）をダウンロードする。履歴の過去の位置でも押せる。
  * **確かめの帯のフォーカス**: 標準モードへ戻る前の確かめの帯（ディスクに保存していない変更があるとき）が出たら「やめる」へフォーカスが移り、やめたら、押したボタンへ戻る（S3c-6。ディスクのパネルの中の確かめは、今のまま）。
  * **利用者の報告の直し**: 連続実行中に、スクロールの位置によってページが細かく上下に揺れるのを直した（S3c-13）。
* 知られた限界（README に書いたもの）: 送れるのは、`0x0100` から始まるプログラム（`0x0100` から始まらないソース、`0xCFFF` を越えるソースは、理由を出して断る。組み込みのコマンドの名前は、付けられない）。小文字の入った名前のファイル（プログラムが作ったもの）は、CCP のコマンドで名前を打っても届かない（「保存」では取り出せる）。MCP のサーバーは、標準モードのボードだけ（CP/M モードは無い）。CP/M のプログラムのサンプルは、プリセットに入れていない（S3c-9 の 5。README の小さいソースを写して使う）。
* 注釈付きのタグ `v1.7.0` と、GitHub のリリースを作る。リリースの文は、前の版と同じく日本語と英語で書き、利用者が読んでから作る。push・タグ・リリースは、それぞれ利用者の承認の後。
* **公開**（2026-12-18）: 利用者の「push して」を受けて、`main` を push した（`b3fdb46..942e801`。Gemini への引き継ぎ・Stage 3c の設計から版 1.7.0 までの 16 コミット）。push で走った `deploy.yml`（型検査・lint・テスト・ビルド・`dist` の確かめ・公開）は通り、公開したサイトは応答する。続けて、利用者がリリースの文（日本語と英語）を読んでから（「この文で作る」）、`942e801` に注釈付きのタグ `v1.7.0` を付けて push し、リリース「v1.7.0 — エディタから CP/M へ」を作った（下書きでも、試しの版でもない。公開された文は、利用者が読んだ文と同じ。取り出して比べた）。タグの push では、ワークフローは走らない。
* **リリースの文の直し**（2026-12-18。公開の後）: 「確かめの帯のフォーカス」の 1 行（日本語と英語）が、「変更のあるディスクを捨てる前などに出る確かめの帯」と、ほかの確かめの帯にも当てはまるように読めた。フォーカスを移すのは、標準モードへ戻る前の確かめの帯だけ（S3c-6）。利用者の「リリースの文を直して」を受けて、「変更のあるディスクがあるまま標準モードへ戻ろうとすると出る確かめの帯で、フォーカスが「やめる」へ移り、やめると、押したボタンへ戻ります」に直した（ほかの行は、変えていない。直す前と後を取り出して比べ、違いは、この 2 行だけ）。題・タグ・公開の日時は、そのまま。
* 公開したサイトのファイル: 本体は `index-O6pCImsF.js`（手元の普通のビルドは `index-CCr0o2lz.js`。名前が違うのは、基準のパスが本体に入るため。S3b-15）。手元で `VITE_BASE_PATH=/z80-lens/` を付けてビルドすると `index-O6pCImsF.js` ができ、公開されたファイルとバイトまで同じだった。CSS は `index-DlFMP8uP.css` で、手元と同じ名前。CP/M の部品は `cpm-DBdWaplq.js` で、v1.6.0 と同じ名前（OS と初期ディスクの中身を、変えていない）。公開したサイトを、実際のブラウザで開いての確かめは、していない。
* 手元で確かめたこと: 型検査・lint・ビルド・`check:dist`・`build:mcp` は問題なし。テストは 238 ファイルで、9,690 件が通り、1 件を飛ばす（大文字と小文字を区別するファイルシステムだけで走るもの。CI の Linux で走る）。実際のブラウザ（macOS の Chrome）では、ステップ 6 までの流れ（S3c-11）、初回レビューへの対応の文と帯（S3c-12）、揺れの直し（S3c-13）を確かめた。再レビューへの対応（文とテスト）は、テストだけ。Safari・Windows・Firefox は、確かめていない。

### S3c-16. 完了報告への Gemini の答え（要件書への反映と、この先）

引き継ぎ `docs/gemini-handoff-stage3c-done.md` への Gemini の答え（2026-12-18。利用者が貼った）。

**決まったこと**

* **要件の文と実装の違い（引き継ぎの 2 節の 5 件）**: すべて承認。要件書の Stage 3c の節に入れた（下）。
* **設計とレビューで決めた細部（3 節の 8 件）**: すべて承認。この設計書を正として、要件書には重ねて書かない。
* **知っている限界（4 節の 5 件）**: すべて、今のまま受け入れる。小文字の入った名前のファイルは、CP/M 2.2 と同じ動きなので、OS は変えない。
* **この先（7 節）**: 7.1（ここで一区切り）。**v1.7.0 で、Z80 Lens v1.x の機能の追加は終わり。この先は、不具合の報告があったときの直し（v1.7.x）だけ。** 7.2・7.3 の候補（MCP の CP/M 対応、CCP のコマンド、OS の機能、CP/M モードのラベル、逆アセンブルの一覧、CP/M のサンプル）は、作らない。（その後、画面の改善だけは、Stage UI として続けることになった。Stage UI-1 の節の SU1-0。）

**要件書に入れた文**（Stage 3c の節。答えの文案のとおり。3 つの項目の 5 行）

* 1（`.COM` の投入）: 「CP/M へ送る…」の実行時に、エディタの現在のソースをその場でアセンブルする（標準モードのボードへは載せない）。隙間は「埋める値を付けない `DS`」。ソース末尾の、埋める値を付けない `DS` は、バイナリに含めない。
* 2（BDOS の機能の名前）: 機能名は、表示言語によらず英語のまま。括弧内の短い説明を、表示言語で。
* 3（ファイルの取り出し）: `src/disk/` の既存の一覧取得・読み出しに加え、`readListedFile` を追加。過去位置では「ファイルごとの保存」のみ許可し、「イメージを保存」を含む、ディスクの状態や変更の印を変える操作は禁止のまま。
* **答えの文案から、残したもの**（文案に無いが、前の文にあって、実装もそのままのもの。消すと、要件と実装が食い違う）: 名前の「8.3 形式」、隙間の 2 つ目の例「2 つ目以降の `ORG`」、過去位置の「ディスクが最新時点のままの旨を明示したうえで」、「A: / B: 内の」。足したもの: 「埋める値を付けた `DS` は、その値のバイトが出るので、隙間ではない」（引き継ぎの 2 節の 5 の中身）。

**Gemini の 3 つの質問への答え**（今の作りの確かめ。コードは変えていない。1・2 は、S3c-10 と同じ中身。OS は v1.6.0 から変えていないので、値も同じ）

1. **ボードのモードの型**: `BoardMode = 'standard' | 'cpm'`（`src/core/board/board.ts`。文字列の合併型。TypeScript の `enum` でも、真偽値でもない）。`Board` は、知らない値を渡されると例外を投げる。3 つ目を足すときに、型の検査が教えてくれない所（2 つに分ける書き方）は、S3c-10 の 1 の一覧のまま。
2. **OS のスタックと、ポート `0x34` の受け渡し**: OS のスタックは `0xFFFF` から下へ、変数の終わり（`0xF9DA`）までの 1,574 バイトが使え、**測った使用量は最大 61 バイト**（組み込みのコマンドと、同梱の 2 つのプログラムを実行した後。誤りの道は測っていない）。プログラムに渡すスタックは、OS の変数の中の 64 バイト。**セクタの受け渡しは、アセンブリ（`os/cpm/src/head.s`）の `INIR`・`OTIR`** で、128 バイトをデータのポート（`0x34`）で 1 バイトずつ。C の輪ではない。
3. **過去の位置からの Step・Run で、デバイスの `read`・`write` は、もう一度は呼ばれない**（`src/core/history/history.ts` の `History.advance`）。
   * 過去の位置では、CPU に実行させず、**次の記録を当てて、位置を 1 つ進める**。当てるのは、記録にあるメモリの書き込み（番地と新しい値）と、デバイスの変化（`DeviceChange.redo()`。デバイスの中の状態を、変化の直後のものに戻すだけで、ポートの `read`・`write` も、変化の届け先〈ターミナルへの出力など〉も呼ばない）。CPU の状態は、進んだ先の記録の「実行前の状態」から入れる（最新に着いたときは、最新を離れるときに控えた状態）。UART の出力が 2 度出ることは無い。
   * 位置が最新に着いたら、そこから先は、CPU に実行させる（ここで初めて、デバイスの `read`・`write` が呼ばれ、新しい記録が足される）。連続実行（Run）も、同じ `advance` を 1 命令ずつ通る。
   * **例外は、人の入力**: 過去の位置で、命令の実行の外からデバイスが変わると（ターミナルに打つ・DIP スイッチ・キー）、そこから先の記録を捨てて（先の記録は「その入力が無かった場合」のもの）、その位置を最新にする。その後の Step・Run は、ふつうの実行になる。
   * 巻き戻らないもの: ターミナルの画面（出た文字）と、ディスクに書いてあるもの（S3b-6）。ディスクの機器のレジスタとセクタのバッファは、巻き戻る。

## Stage UI-1: 実行の操作と履歴の行を、上に残す

**状況: 実装完了（2026-12-18。SU1-5 のステップ 0〜3 が完了。記録は SU1-7）。Codex の初回レビューの指摘 7 件への対応は SU1-8、再レビュー（1 回目）の指摘 4 件への対応は SU1-9、再レビュー（2 回目）の指摘 5 件への対応は SU1-10、再レビュー（3 回目）の指摘 2 件への対応は SU1-11（どれも 2026-12-19）。版は 1.8.0 で、v1.8.0 として公開した（SU1-12）。設計の合意は 2026-12-18（利用者が「Go」と答え、確認事項はすべて勧める案にした）。** 要件は、引き継ぎ `docs/gemini-handoff-ui-workspace.md` への Gemini の答え（2026-12-18）。答えの文案のとおりに、要件書に「Stage UI」の節（UI-1〜UI-3）と、Stage 3c の節の注記を足した。目標の版は v1.8.0。この節は UI-1 だけを扱う（UI-2・UI-3 の設計は、UI-1 の公開の後）。

### SU1-0. 経緯と、Gemini の答え

* **利用者の報告**（2026-12-18）: 画面が縦に長くて使いにくい。縦にスクロールしていると、Run・Step のボタンが見えない。LrexOS の開発で CP/M モードの画面を使っているときの話。
* **検討**: 利用者と Claude Code で案を出し、利用者が ChatGPT にも評価させた（2 回）。結論と理由は、引き継ぎの 2 節。
* **Gemini の答え**（2026-12-18。引き継ぎの 4 つの問いと、細部の 5 件）:

| 問い | 答え |
| :--- | :--- |
| 凍結の見直し | `src/ui/` に閉じた画面・レイアウトの改善だけを、行ってよいことにする。CPU・ボード・OS・アセンブラ・MCP への機能の追加は、止めたまま（S3c-16 の「この先」は、機能の追加については、そのまま） |
| LrexOS の要件 REL-07 | 「LrexOS のための変更で、利用者に見える動きを変えない」に絞る。Phase 5a まで lrexos モードを画面に出さないことは、変えない（LrexOS のリポジトリの要件書 0.9・設計書 0.9 に入れた） |
| 段の名前と版 | Stage UI-1（v1.8.0）・UI-2（v1.9.0）・UI-3（v1.10.0）。v2.0.0 は、LrexOS の統合（Stage 4）に残す |
| 細部 1〜5 | すべて、勧めた案。見えていないパネルの状態は保つ（UI-2）。選んだ並びは、モードごとにブラウザに覚える（UI-3）。パネルを一時的に広げる機能は、後の段。広い画面でも縦に積む並びを選べる（UI-3）。区画の数と割り当ては、測ってから設計で決める（UI-2） |

### SU1-1. 範囲

| # | 作るもの | 完了の条件 |
| :--- | :--- | :--- |
| 1 | 実行の行と履歴の行を、上に残す | 幅 1024 px 以上（既定の文字の大きさのとき。境目の決め方は SU1-3 (c)）の画面で、ページをスクロールしても、実行の行（Run・Pause・Step Back・Step・Reset・速度・過去を表示中のしるし）と、履歴の行（スライダー・位置の文・「最新へ」・記録の切り替え）が、画面の上に見えていて、そのまま押せる |
| 2 | 狭い画面 | 幅 1024 px 未満では、実行の行だけが上に残る。履歴の行は、今までどおり流れる |
| 3 | フォーカスが隠れない | Tab・Shift+Tab でフォーカスが移った先が、上に残った帯の下に隠れない |

変える場所: `src/ui/`（`panels/ControlPanel.tsx`、`App.tsx`、`CpmApp.tsx`、新しいフック 1 つ。実装の途中と、レビューへの対応で、`editor/covered-margins.ts`（新規）・`editor/source-editor-view.ts`・`editor/hex-viewer-view.ts` が加わった。SU1-7 のステップ 3、SU1-8）、テスト、`docs/`。**変えない場所: `src/core/`・`src/assembler/`・`src/explain/`・`src/loader/`・`src/disk/`・`src/share/`・`src/mcp/`・`src/roms/`・`bsp/`・`os/`。** 文言（`src/ui/i18n/`）は、足さないし、変えない。README も変えない。

**作らないもの**（要件の「対象外」）: 履歴の検索の欄・Watchpoint の一覧・状態の行を上に残すこと、パネルの並びや中身の変更、キーの割り当て、パネルの折りたたみ。

### SU1-2. 今の作りと、測った値

* **骨組み**: 標準モード（`App.tsx`）も CP/M モード（`CpmApp.tsx`）も、ページの入れ物の中に、ヘッダー（枠 1 つ）→ 知らせの帯 → `<main>`（パネル）が、縦に並ぶ。ヘッダーの中は、題の行（題・サンプル・Intel HEX・モード・言語）と、`ControlPanel`。`ControlPanel` の中は、上から、実行の行 → 履歴の行（終わりに「検索」の開閉のボタン）→ 検索の欄（開いているとき）→ Watchpoint の一覧 → 状態の行。
* **スクロールするのは、ページ全体**。ヘッダーは、ページと一緒に流れる。パネルの中でスクロールする場所もある。縦にスクロールする枠: ソースのエディタと HEX の表示（CodeMirror の枠）・誤りの一覧・逆アセンブル・メモリ・ターミナル・ディスクの一覧・連続実行中の「直前の命令での変化」の欄。これらは、どれも、中身が幅に収まらないときは、横にもスクロールできる（縦のスクロールを指定した枠は、CSS の決まりで、横も「はみ出したら、スクロールする」になる）。横のスクロールのために作った枠は、レジスタの表と、データの流れの図。（初めは「逆アセンブル・メモリ・ターミナル・ディスクの一覧だけ」と書いていた。SU1-8 の #7、SU1-9 の #4、SU1-10 の #4。）
* **過去を表示中のしるしは、もう実行の行にある**（`data-history="past"`）。
* **測った値**（2026-12-18。macOS の Chrome、ビルドしたサイト。幅を決めた枠の中にページを出して測った。行の 1 行ぶんの高さは、実行の行が 34 px、履歴の行が 30 px）:

| 幅（px） | 実行の行（日 / 英） | 履歴の行（日 / 英） |
| ---: | :--- | :--- |
| 360 | 155 / 155 | 82 / 120 |
| 480 | 75 / 75 | 82 / 82 |
| 640 | 75 / 75 | 58 / 58 |
| 768・800 | 72 / 72 | 68 / 68 |
| 832 | 34 / 72 | 68 / 68 |
| 864 | 34 / 72 | 30 / 68 |
| 900 | 34 / 34 | 30 / 68 |
| 960・1024・1280 | 34 / 34 | 30 / 30 |

  * 表は、過去の位置を表示しているとき（しるしが出て、いちばん幅を取るとき）の高さ。標準モードと CP/M モードで、値は同じ。**幅 960 px 以上なら、どちらの言語でも、2 つの行が 1 行ずつに収まる。**
  * 幅 360〜390 px では、実行の行が、最新の位置で 117 px（3 行）、過去の位置で 155 px（4 行）。
  * ページの高さ（標準モード・日本語・最新の位置。画面の高さ 900 px のとき）: 幅 1024 px で 2,681 px、1280〜1440 px で 2,275 px、1536 px 以上で 2,067 px。ターミナルのパネルの上の端は、それぞれ 1,595・1,243・1,036 px（どの幅でも、初めの 1 画面には入らない）。CP/M モードの幅 1280 px は、ページが 2,399 px、ターミナルの上の端が 1,094 px。ヘッダーの高さは、幅 1152 px 以上で 212 px。

### SU1-3. 設計

**(a) ヘッダーを、3 つの部分に分ける**

* ヘッダーの中を、上から、**題の部分**（題の行）・**残す部分**（実行の行と履歴の行）・**流れる部分**（「検索」の開閉のボタン・検索の欄・Watchpoint の一覧・状態の行）にする。
* `ControlPanel` は、残す部分と流れる部分の 2 つを、続けて出す（呼ぶ側の `App.tsx`・`CpmApp.tsx` は、今までどおり `ControlPanel` を 1 つ置く）。検索の欄の開閉の状態は、流れる部分が持つ。
* **`<header>` の要素は、今のまま 3 つの部分を包む**（「知らせの帯はヘッダーのすぐ下」「実行の操作はヘッダーの中」という、今のテストが確かめている並びを変えない）。
* **操作の順（Tab の順）は、変わらない。**「検索」のボタンは、今は履歴の行の最後にあり、流れる部分の最初へ移るので、文書の中の順は同じ。

**(b) 上に残す仕方**

* CSS の「スクロールしても、決めた位置に残る」位置の指定だけで行う（スクロールの出来事を聞くコードは書かない。連続実行の道には手を入れない）。
* この指定は、親の箱の中でしか効かない。残す部分の親が、高さの小さいヘッダーの箱だと、ヘッダーが画面の外に出たところで、一緒に出ていく。そこで、**`<header>` には箱を作らせず**（中の 3 つの部分が、ページの入れ物の直接の中身として並ぶ指定にする）、残す部分が、ページの入れ物（ページ全体の高さがある）の中で残るようにする。
* 残す位置は、画面の上の端（すき間なし）。

**(c) 幅 1024 px を境にする**

* **1024 px 以上**: 残す部分（2 つの行）が、まとめて残る。
* **1024 px 未満**: 残す部分にも箱を作らせず、実行の行だけに「残る」指定を付ける（履歴の行は、その下で流れる）。
* 境目を 1024 px にする理由: 測った値（SU1-2）で、2 つの行が 1 行ずつに収まるのは 960 px から。今の画面が並びを変える幅（1024・1280・1536 px）のうち、それを越える最小のもの。1024 px 以上で残る帯の高さは、約 100 px（2 行と余白）。
* **境目は、px の決まった値ではなく、文字の大きさに合わせた単位（64rem）で決めている**（今の画面が並びを変える幅と、同じ決め方）。ブラウザの既定の文字の大きさ（16 px）で 1024 px。既定の文字の大きさを変えている利用者では、境目も同じ割合で動く（20 px なら 1280 px）。行の中身（文字・ボタン・余白）も同じ割合で大きくなるので、「2 つの行が 1 行ずつに収まる幅より上で、まとめて残す」という関係は、保たれる。この設計書と要件書の「1024 px」は、既定の文字の大きさのときの値（SU1-8 の #1）。
* 幅の判定は CSS だけで行う（画面の幅を JavaScript で調べない）。

**(d) 見た目**

* ヘッダーは、今と同じ 1 つの枠に見えるようにする（3 つの部分を、すき間なしで縦につなぎ、角の丸みは上の端と下の端だけ）。部分の境目に、細い線が 2 本入る。
* 残っている帯は、下のパネルが透けないように、パネルと同じ色で塗り、上下に線を持つ。
* 重なりの順: パネルの中で残る表の見出し（メモリ）より上、共有の結果の吹き出しと、ファイルを運んでいるあいだの案内より下。
* ページの高さは、「検索」のボタンが 1 行を使うぶんと、境目の余白のぶんで、数十 px 増える見込み（実装で測って、記録する）。

**(e) フォーカスが、帯の下に隠れないようにする**

* キーボードでフォーカスを移すと、ブラウザは、移った先が見える位置までスクロールする。上に帯が残っていると、移った先が帯の下に入って見えないことがある。
* ページのスクロールに「上の端から、この高さぶんは空ける」と伝える指定（スクロールの余白）を、**残っている帯の実際の高さ**にする。高さは、折り返しで変わる（SU1-2 の表）ので、決めた値にはせず、新しいフックが `ResizeObserver` で測って、ページの根の要素に入れる。画面を外すとき（モードの切り替えを含む）に、入れた指定を消す。
* `ResizeObserver` の無い環境では、何もしない（今のパネルと同じ扱い）。

**(f) 変えないこと**

* パネルの並び・中身・文言。履歴の検索・Watchpoint・状態の行の中身。
* 各パネルの「過去を表示中は入力できない」の注意書き。
* 連続実行の進め方と、描き直しの回数（残す部分の中身は、今と同じものを、今と同じときに描く）。

**(g) うまくいかなかったときの道**

* (b) の「`<header>` に箱を作らせない」指定で、実際のブラウザが、ヘッダーを目印（読み上げの「バナー」）として扱わなくなる、または帯が残らないことが分かったら、残す部分と流れる部分を `<header>` の外（`<main>` の先頭）へ出す。この場合は、今のテストが確かめている並び（3 本）が変わるので、実装の前に利用者に確かめる。

### SU1-4. テスト方針

* **画面**（happy-dom。標準モードと CP/M モードの両方）:
  * 残す部分に入っているもの（Run・Pause・Step Back・Step・Reset・速度・過去を表示中のしるし・スライダー・位置の文・「最新へ」・記録の切り替え）と、入っていないもの（「検索」のボタン・検索の欄・Watchpoint の一覧・状態の行）。
  * 操作の順（文書の中の順）が、変える前と同じ。
  * 「検索」のボタンと検索の欄のつながり（`aria-expanded`・`aria-controls`）が、今までどおり。
  * `<header>` が、題・残す部分・流れる部分を包んでいること、知らせの帯がヘッダーのすぐ下にあること（今のテストは、そのまま通す）。
  * happy-dom は、位置の指定の効き目を計算しない。指定が付いていること（残す部分と実行の行）だけを確かめ、効き目は実際のブラウザで見る。
* **フック**（にせの `ResizeObserver`）: 測った高さが、ページの根の要素のスクロールの余白に入る。高さが変わると、入れ直す。外すと消える。標準モードから CP/M モードへ切り替えても、前の画面の値が残らない。`ResizeObserver` が無ければ、何もしない。
* **エディタ**（happy-dom。枠の位置を偽る。レビューへの対応で足した。SU1-8）: ソースのエディタと HEX の表示が、帯の下の端を、画面の座標で CodeMirror に伝える。ページ単位のカーソルの移動の前に、帯の下に入っている枠の上の端を出し、後で、カーソルを見える所に出す（SU1-9、SU1-10）。
* 前からのテスト・import の境界のテスト・`check:dist` は、そのまま通す。足したコードには、変異チェックをかける。
* **実際のブラウザ**（macOS の Chrome。ウィンドウの大きさは変えず、幅を決めた枠の中にページを出す）: 幅 390・768・1024・1280・1680 px × 標準・CP/M × 日本語・英語で、
  * いちばん下までスクロールしても、帯が上に残り、Run・Step・Step Back・Reset・速度・スライダー・「最新へ」が効く。
  * 幅 1024 px 未満では、実行の行だけが残る。
  * Tab・Shift+Tab で、フォーカスが帯の下に隠れない。ソースの行へ飛ぶ動き（誤りの行・ブレークポイント）で、行が帯の下に隠れない。
  * 共有の結果の吹き出しが、帯の上に出る。
  * CP/M モードの連続実行中に、スクロールの位置を変えても、ページが揺れない（S3c-13 の直しが、効いたまま）。
  * 読み上げの目印として、ヘッダーが残っている（ブラウザのアクセシビリティの木で見る）。
* **4 MHz**: 標準モードと CP/M モードで、ページをスクロールして帯が残っている状態で、実測の速度を測る（今までと同じ測り方）。
* 確かめられないもの: Safari・Firefox・Windows（今までと同じ）。

### SU1-5. 実装計画

| ステップ | 内容 | 主なファイル |
| :--- | :--- | :--- |
| 0 | 合意の結果を、設計書に入れる（確認事項の答え） | `docs/` |
| 1 | ヘッダーを 3 つの部分に分け、残す部分（狭い幅では実行の行）を上に残す。「検索」のボタンを、流れる部分へ移す | `src/ui/panels/ControlPanel.tsx`、`src/ui/App.tsx`、`src/ui/CpmApp.tsx`、テスト |
| 2 | フォーカスが帯の下に隠れないようにする（帯の高さを測るフック） | `src/ui/hooks/`（新しいフック）、`ControlPanel.tsx`、テスト |
| 3 | 仕上げ: 実際のブラウザ、4 MHz、ページの高さの測り直し、記録 | `docs/architecture.md` |

1 ステップ = 1 コミット。各ステップの終わりに、型検査・lint・全テスト・ビルド・`check:dist`・`build:mcp` と、変異チェック。版を 1.8.0 にするのは、利用者の指示の後（今までと同じ）。

### SU1-6. 確認事項

1. **「検索」の開閉のボタンの置き場所**
   * 案 A（勧める）: 流れる部分の最初（検索の欄のすぐ上）へ移す。ボタンと、開く欄が、いつも隣にある。操作の順は変わらない。ページは、ボタンの 1 行ぶん、長くなる。
   * 案 B: 残る履歴の行に置いたままにする。ページをスクロールした先で押すと、開く欄は画面の外（上）なので、押したら欄までスクロールする動きを足すことになる。要件は「履歴検索は固定しない」。
   * **答え**（2026-12-18）: 案 A。
2. **ヘッダーの見た目**
   * 案 A（勧める）: 今と同じ 1 つの枠。部分の境目に、細い線が 2 本入る。
   * 案 B: 3 つの枠に分ける（題・操作の帯・そのほか）。作りは少し単純になるが、枠のあいだのすき間のぶん、ページが 50 px ほど長くなる。
   * **答え**（2026-12-18）: 案 A。
3. **2 つの行を残す境目の幅**
   * 案 A（勧める）: 1024 px（SU1-3 (c)）。
   * 案 B: 1280 px。1024〜1279 px の画面では、履歴の行が流れる。
   * **答え**（2026-12-18）: 案 A。（境目は、文字の大きさに合わせた単位で決めていて、既定の文字の大きさで 1024 px。レビューの後の確認でも、そのままにした。SU1-3 (c)、SU1-8 の #1。）
4. **とても狭い画面（幅 480 px 未満）**
   * 案 A（勧める）: 要件のとおり、実行の行を残す。行は 3〜4 行に折り返すので、残る帯は、余白を入れて 140〜180 px ほどになる（画面の高さの 2 割前後）。
   * 案 B: 幅 640 px 未満では、何も残さない（今のまま）。**要件の文とは違う**ので、選ぶなら、要件書に書き足す。
   * **答え**（2026-12-18）: 案 A（要件書は、変えない）。
5. **フォーカスが隠れない仕組み（SU1-3 (e)）**
   * 案 A（勧める）: 入れる。キーボードだけで使う人が、今より困らないようにする。
   * 案 B: 入れない（CSS だけで済み、フックは要らない）。Shift+Tab で戻るときなどに、移った先が帯の下に隠れることがある。
   * **答え**（2026-12-18）: 案 A。
6. **README**
   * 案 A（勧める）: 変えない（見れば分かる動きで、使い方は変わらない）。
   * 案 B: 英・日の README に、1 行ずつ足す。
   * **答え**（2026-12-18）: 案 A。

### SU1-7. 実装の記録

**ステップ 1（骨組みと、上に残す指定）**

| ファイル | 内容 |
| :--- | :--- |
| `src/ui/panels/ControlPanel.tsx` | `ControlPanel` が、残す部分（`data-control="bar"`。中に、実行の行 `data-control="run"` と、履歴の行 `data-history="controls"`）と、流れる部分（`data-control="rest"`）を、続けて出す。「検索」の開閉のボタンと、開閉の状態は、流れる部分へ移した |
| `src/ui/App.tsx`・`src/ui/CpmApp.tsx` | `<header>` は箱を作らず、中は、題の部分（`data-control="title"`）と `ControlPanel`。ページの入れ物のすき間は、直接の中身（知らせの帯・`<main>`）の上の余白で取る |
| `tests/ui/panels/control-bar.test.tsx`（新規） | 骨組み（SU1-4 の「画面」）。標準モードと CP/M モードで、18 件 |
| `tests/ui/panels/history-search.test.tsx`・`hex-load.test.tsx`・`mode-shell.test.tsx` | 「検索」の開閉のボタンを、履歴の行ではなく、流れる部分の中で探すように直した（SU1-6 の 1 の答えによる、置き場所の変更。確かめている中身は、変えていない） |

* **設計からの細かい違い**: 残る帯（広い画面の残す部分と、狭い画面の実行の行）の上下の余白を、ほかの部分より小さくした（表示の領域を取りすぎないように）。
* **実際のブラウザで先に確かめたこと**（macOS の Chrome。SU1-3 (g) の気がかり）: `<header>` に箱を作らせなくても、ブラウザのアクセシビリティの木には「バナー」として出て、中に題と操作が入っている。帯は、ページのいちばん下までスクロールしても、画面の上の端に残る（幅 1024 px 以上では 2 行まとめて。1023 px 以下では実行の行だけ）。横のはみ出しは無い。(g) の別の道は、使わなかった。
* **確かめ**: 型検査・lint は通る。テストは 239 ファイル・9,708 件が通る（1 件を飛ばす。ステップの前は 238 ファイル・9,690 件）。ビルド・`check:dist`・`build:mcp` は通る。CSS は 28.27 kB → 29.65 kB（幅ごとの指定のぶん）、JS は 380.68 kB → 381.53 kB。
* **変異チェック**（mut85）: 16 個を入れて、16 個とも検出（帯が残らない・狭い画面で箱を作る・重なりの順が無い・透ける・実行の行が残らない・履歴の行まで残る・部分の順が逆・流れる部分まで残る・ボタンが欄を指さない・ヘッダーが箱を作る・すき間が戻る・枠が閉じる、を両方のモードで）。

**ステップ 2（フォーカスが、帯の下に隠れないようにする）**

| ファイル | 内容 |
| :--- | :--- |
| `src/ui/hooks/use-scroll-padding.ts`（新規） | `useScrollPadding(bar, row)`。残す部分と実行の行を `ResizeObserver` で見張り、高さの大きいほう（狭い画面では、残す部分は箱を作らず高さ 0 なので、実行の行）を、端数を切り上げて、ページの根の要素のスクロールの余白（上）に入れる。高さが取れなければ、余白を消す。外すときに、見張りをやめて、余白を消す。`ResizeObserver` が無ければ、何もしない |
| `src/ui/panels/ControlPanel.tsx` | 残す部分が、自分と実行の行を、フックに渡す |
| `tests/ui/panels/scroll-padding.test.tsx`（新規） | 標準モードと CP/M モードで、広い画面・狭い画面・測り直し・切り上げ・高さ 0・外したとき・StrictMode・`ResizeObserver` の無い環境と、画面の取り替え。17 件 |

* **実際のブラウザで先に確かめたこと**（macOS の Chrome、幅 1680 px）: 帯の下に入る位置（上の端から 80 px。帯の下の端は 94 px）へスクロールしてから、その位置の押せるものにフォーカスを移すと、余白が無いときは、ページが動かず、帯の下に隠れたまま。余白（94 px）を入れると、帯のすぐ下（94 px）まで出てくる。
* **確かめ**: 型検査・lint は通る。テストは 240 ファイル・9,725 件が通る（1 件を飛ばす）。ビルド・`check:dist`・`build:mcp` は通る。CSS は 29.65 kB のまま、JS は 382.06 kB。
* **変異チェック**（mut86）: 16 個を入れて、16 個とも検出（片方の高さだけを使う・小さいほうを使う・切り捨てる・高さ 0 で前の値を残す・高さ 0 で 0px を書く・初めに測らない・片方を見張らない・外しても見張る・外しても余白を残す・`ResizeObserver` を確かめない・別の向きの余白・フックを呼ばない・要素を渡さない）。

**ステップ 3（仕上げ: 実際のブラウザ、4 MHz、記録）**

実際のブラウザで、設計に無かった退行を 1 つ見つけて、直した。

* **見つけたもの**: ソースのパネルの誤りの一覧から「行 N」を押すと、エディタは、その行を枠の真ん中へ動かす。エディタの上半分がページのスクロールで画面の外へ出ているとき、枠の真ん中は、画面の上の端の近くにある。帯が無かったときは、行は画面の上の端に見えていた。帯が残るようになると、行は帯の下に入り、CodeMirror は「画面の中にある」と数えるので、ページを動かさない（測った: エディタの上の端が −250 px のとき、行は上から 6 px。帯の下の端は 94 px）。
* **直し**:

| ファイル | 内容 |
| :--- | :--- |
| `src/ui/model/scroll.ts` | `coveredTop(overlay, top, height)`。画面の上に残る帯が、枠を覆っている高さ（覆っていなければ 0。枠の高さまで） |
| `src/ui/editor/source-editor-view.ts` | CodeMirror の、スクロールの余白を伝える口（`EditorView.scrollMargins`）に、帯がエディタを覆っている高さを渡す。帯の高さは、ページの根の要素のスクロールの余白（ステップ 2 のフックが入れる）から読むので、エディタは操作の帯を知らない。帯がエディタを覆っていなければ、何も渡さない（今までの動きのまま） |
| `tests/ui/model/scroll.test.ts`・`tests/ui/editor/source-editor-view.test.tsx` | 覆っている高さの境目（15 件）と、エディタが渡す余白（4 件） |

  * 直した後（測った）: エディタの上の端が −250〜−560 px のどの位置でも、「行 40」を押すと、ページが上へ動いて、行は帯の下（上から 347〜531 px）に見える。帯がエディタを覆っていない位置では、ページは動かず、今までと同じ。
  * **この直しは、Codex のレビューの後で、作り直した（SU1-8 の (a)）。** 上の表の `coveredTop` と、`EditorView.scrollMargins` に渡す作りは、もう無い。余白は、`src/ui/editor/covered-margins.ts` が、画面の座標で渡す。
  * **直していないもの**: 実行中の行を追いかける動き（Step・遅い連続実行）。枠の中だけを動かす作り（ページは動かさない）なので、エディタの上が帯の下にあるとき、実行中の行が帯の下に入ることがある。（初めは「帯が無かったときも見えていなかったので、悪くなってはいない」と書いたが、正しくなかった。画面の上の端から帯の高さまでにある行は、前は見えていた。知っている限界として、SU1-8 の (c) に書き直した。）

**実際のブラウザで確かめたこと**（2026-12-18。macOS の Chrome、ビルドしたサイト。ウィンドウの幅は 1680 px。ほかの幅は、幅を決めた枠の中にページを出した）

| 確かめたこと | 結果 |
| :--- | :--- |
| 幅 390・768・1024・1280・1680 px × 標準・CP/M × 日本語・英語（20 通り）で、いちばん下までスクロールする | 幅 1024 px 以上では、残す部分（2 行）が上の端に残る。1023 px 以下では、実行の行だけが残り、履歴の行は流れる。帯の上に、ほかのものは重ならない。横のはみ出しは無い |
| 残っている帯の操作（同じ 20 通り） | Step（3 回）・Step Back・速度の選択・Reset が効く。過去を表示中のしるしが、帯の中に出る。幅 1024 px 以上では「最新へ」も効く。押した後も、ページは、いちばん下の近くのまま（上へ飛ばない） |
| スライダー（幅 1680 px。ページのいちばん下で） | 値を動かすと、位置の文としるしが変わり、「最新へ」で戻る（値は、スクリプトで入れた。マウスで引く動きは、していない） |
| ページのスクロールの余白（同じ 20 通り） | 残っている帯の高さと、いつも同じ（過去の位置で、行が折り返して高さが変わった後も） |
| フォーカス（幅 1680 px。`<main>` の中の押せるもの 27 個） | 帯の下に入る位置へスクロールしてからフォーカスを移すと、帯のすぐ下まで出てくる。隠れたままのものは無い（フォーカスは、スクリプトで移した。Tab のキーは、押していない） |
| エディタとの重なり | エディタを帯の下へスクロールしても、帯が上に見える（エディタの行番号の列が、帯の上に出ない） |
| 誤りの行へ移る | 上のとおり（直した後） |
| 読み上げの目印 | `<header>` は、ブラウザのアクセシビリティの木に「バナー」として出る（ステップ 1 の記録） |
| CP/M モードの連続実行中（4 MHz）に、7 つの位置へスクロールする | ページのスクロールの位置も、ページの高さも、1.5 秒のあいだ変わらない（揺れない。S3c-13 の直しは、効いたまま） |
| 4 MHz | CP/M モード: 7 つの位置すべてで、実測 4.00 M T-states/s。標準モード（LED カウンタ）: 3 つの位置すべてで、実測 4.00 M T-states/s |

**測った値**

| | 前（v1.7.0） | 後 |
| :--- | ---: | ---: |
| 残る帯の高さ（幅 1024 px 以上） | — | 94 px |
| 残る帯の高さ（幅 768 px。最新の位置 / 過去の位置） | — | 52 / 90 px |
| 残る帯の高さ（幅 390 px。最新の位置 / 過去の位置） | — | 135 / 173 px |
| ページの高さ（標準モード・日本語・幅 1024 px） | 2,681 px | 2,741 px |
| ページの高さ（同・幅 1280 px） | 2,275 px | 2,335 px |
| ページの高さ（同・幅 1680 px） | 2,067 px | 2,127 px |
| ページの高さ（CP/M モード・日本語・幅 1280 px） | 2,399 px | 2,459 px |

ページは、60 px 長くなった（「検索」のボタンの 1 行と、部分の境目の余白）。

* **確かめ**: 型検査・lint は通る。テストは 240 ファイル・9,744 件が通る（1 件を飛ばす。Stage UI-1 の前は 238 ファイル・9,690 件）。ビルド・`check:dist`・`build:mcp` は通る。CSS は 29.65 kB（`index-BYZNBgkx.css`。前は 28.27 kB）、JS は 382.36 kB（前は 380.68 kB）。CP/M の部品（`cpm-DBdWaplq.js`）は、変わっていない。
* **変異チェック**（mut87）: 13 個を入れて、13 個とも検出（覆っている高さの計算の 7 個と、エディタが渡す余白の 6 個）。Stage UI-1 の合計は、45 個を入れて、45 個とも検出。
* **確かめていないもの**: Safari・Firefox・Windows。マウスでスライダーを引く動きと、Tab のキーを押す動き（スクリプトで代えた）。ウィンドウそのものの大きさを変えたときの動き（幅を決めた枠で代えた）。タッチの画面。

### SU1-8. Codex のレビューへの対応

**初回レビュー**（2026-12-19。HEAD `f797dbb`、対象は Stage UI-1 の実装のコミット。2 つの単位: 1 = ヘッダーの骨組みと上に残す指定（ステップ 1）、2 = 帯の高さを余白にするフックと、エディタに渡す余白（ステップ 2・3））

指摘は 7 件（Critical 0、Major 3、Minor 4）。どれも、コードを読んで確かめてから扱った。確認事項 2 件の答えは、どちらも勧める案（利用者の答え、2026-12-19）。

| # | 指摘 | 中身 | 対応 |
| :--- | :--- | :--- | :--- |
| 1 | 単位 1 の M-1 | 2 つの行を残す境目が、決まった 1024 px ではなく、文字の大きさに合わせた単位（64rem）。ブラウザの既定の文字の大きさを変えている利用者では、境目が動く。設計書と要件の「1024 px」と、文が合わない | 作りは変えない（確認事項 1 の答え: 案 A）。今の画面が並びを変える幅と同じ決め方で、行の中身も同じ割合で大きくなるので、「2 つの行が 1 行ずつに収まる幅より上」という関係は保たれる。設計書の文を直した（SU1-1、SU1-3 (c)、SU1-6 の 3） |
| 2 | 単位 2 の M-1 | エディタに渡す余白が、エディタの上が画面の外へ出ているとき、出たぶんまで足して数えられる（CodeMirror は、前からの口の値を、画面の中に切り詰めた枠の上の端からの距離として読む）。見えている行まで「隠れている」と数え、ページが要らないぶんまで動く | 直した（下の (a)） |
| 3 | 単位 2 の M-2 | HEX の表示には、余白が入っていない。カーソルを上へ動かすと、帯の下に入る | 直した（下の (a)） |
| 4 | 単位 2 の m-1 | SU1-7 の「実行中の行を追いかける動きは、悪くなってはいない」は、正しくない。画面の上の端から帯の高さまでにある行は、前は見えていた。逆アセンブルとメモリのパネルも同じ | コードは変えない（確認事項 2 の答え: 案 A）。文を直し、知っている限界として書いた（下の (c)） |
| 5 | 単位 1 の m-1 | 操作の順のテストが、題の部分の中の順を見ていない。標準モードのテストに、モードの切り替えが入っていない | テストを足した（下の (b)） |
| 6 | 単位 1 の m-2 | 残る帯と履歴の行の、枠・塗り・縦に並べる指定を落としても、テストが通る | テストを足した（下の (b)） |
| 7 | 単位 1 の m-3 | SU1-2 の「中でスクロールするのは、逆アセンブル・メモリ・ターミナル・ディスクの一覧だけ」に、漏れがある | 文を直した（SU1-2） |

**(a) エディタと HEX の表示に渡す余白（#2・#3）**

* 帯の下の端を、CodeMirror の新しい口（`EditorView.coveredMargins`）で、**画面の座標**として渡す（上の端から、帯の下の端まで）。CodeMirror は、それぞれのスクロールの枠と比べて、覆われているぶんだけを除く。エディタの位置を、こちらで計算しない。前の作り（`EditorView.scrollMargins` と `coveredTop`）は、消した。
* 置き場所は、`src/ui/editor/covered-margins.ts`（新規）。ソースのエディタと HEX の表示の両方が、同じものを使う。帯の高さは、今までどおり、ページの根の要素のスクロールの余白から読む。
* **直しの途中に、実際のブラウザで見つけたもの**: ページ単位のカーソルの移動（PageUp・PageDown、macOS の Ctrl+↑・Ctrl+↓・Ctrl+V）は、カーソルを、枠の上の端から同じ距離に保とうとする。CodeMirror のこの動きは、前からの口の余白しか読まず、新しい口で伝えた「覆われている範囲」を数えない。枠の上が帯の下に入っていると、覆われたぶんだけ下にずれ、カーソルが枠の下の外に出て見えなくなった（測った: 枠の上の端が −250 px、カーソルが 142 px のとき、PageDown の後のカーソルは 499 px。枠の下の端は 278 px）。前の作り（#2 の誤りのある作り）でも、枠の上が画面の外へ出ているときは、同じずれが起きる計算になる（こちらは、実際のブラウザでは確かめていない）。
  * 直し: ページ単位でカーソルを動かすキーでは、先に、ページを動かして、枠の上の端を帯のすぐ下に出す（`revealEditorTop`）。その後、同じキーの元の動きが、そのまま走る（キーは取らない。**再レビューの後で、キーを受けて、もとの動きを呼ぶ作りに変えた。SU1-9 の (a)**）。枠の上が帯より下にあるとき、帯が無いときは、何もしない。Shift を押した版（選択を伸ばす）は、行を見せるふつうの動きを使うので、触らない。
  * 拾うキーは、`@codemirror/commands` の標準のキーのうち、ページ単位でカーソルを動かすもの、すべて（テストが、標準のキーの表と突き合わせる。ライブラリがキーを足したら、テストが落ちる）。

**(b) テスト（#5・#6 と、(a) のぶん）**

| ファイル | 内容 |
| :--- | :--- |
| `tests/ui/editor/sticky-bar-margins.test.tsx`（新規、66 件） | ソースのエディタと HEX の表示の両方で。CodeMirror が余白を使うときの決まり（前からの口は、切り詰めた枠の上の端からの距離。新しい口は、画面の座標）をなぞって、「見えている範囲の上の端」を出し、枠の位置 12 通りで確かめる（渡した数だけを見ると、#2 の誤りを見逃す）。枠が画面の外へ出たぶんを足さないこと、前からの口には何も渡さないこと、余白が無い・読めないときは伝えないこと、帯の高さが変わったときの値、HEX の中身を入れ替えた後。ページ単位のカーソルの移動の前に、入っているぶんだけページを戻すこと（境目、帯が無いとき、Shift を押した版とほかのキーでは動かさない、元の動きが後で走る、標準のキーをすべて拾う） |
| `tests/ui/panels/control-bar.test.tsx`（18 → 20 件） | 題の部分の中の順（サンプル → Intel HEX → モード → 言語）を、並びそのもので確かめる。標準モードの描画に、実際の画面と同じモードの切り替えを入れた。残る帯・実行の行・履歴の行の、枠・塗り・内側の余白・縦に並べる指定と、角の丸みが無いこと、どの幅でも効く枠・塗りの指定が行に無いこと |
| `tests/ui/model/scroll.test.ts`・`tests/ui/editor/source-editor-view.test.tsx` | 消した `coveredTop` と、前の作りの余白のテストを外した |

**(c) 知っている限界（#4）**

* **枠の中だけを動かす「行を見せる」動き**（ソースのエディタと逆アセンブルの、実行中の行を追いかける動き。メモリのパネルの、番地へ移る動き）は、ページを動かさない（連続実行中にページが揺れないようにするための作り。S3c-13）。枠の上が帯の下に入る位置までページをスクロールしていると、見せたい行が、帯の下に入ることがある。帯が無かったときは、画面の上の端から帯の高さ（幅 1024 px 以上で 94 px）までにある行は見えていたので、**その範囲では、前より見えにくくなった**。ページを少し戻せば、見える。広い画面で主な操作を 1 画面に収める Stage UI-2 で、起きにくくなる見込み。
* **ページ単位のカーソルの移動**（(a)）: 枠の上が帯の下に入っているときは、キーを押すと、先にページが動く（枠の上の端が、帯のすぐ下に出る）。その後のページの位置は、CodeMirror の決まりのまま（カーソルが枠の中の同じ高さに来るように、ページも動くことがある。帯が無いときからの動き）。その結果、カーソルが帯の下か画面の外に来たときだけ、ページを要るぶんだけ動かす（再レビューの後で足した。SU1-9 の (a)）。
* **境目の幅**（#1）: 既定の文字の大きさ（16 px）で 1024 px。文字の大きさを変えているブラウザでは、同じ割合で動く。

**実際のブラウザで確かめたこと**（2026-12-19。macOS の Chrome、ビルドしたサイト。標準モード・日本語・ウィンドウの幅のまま。帯の下の端は 94 px）

| 確かめたこと | 結果 |
| :--- | :--- |
| 誤りの一覧から「行 N」を押す（エディタの上の端が 200〜−560 px。エディタの中のスクロールが、先頭のときと終わりのとき） | 行は、いつも帯の下に見える。行が帯の下に見える位置に収まるときは、ページは動かない（前の作りでは動いた。上の端が −250 px のとき、ページの位置は 694 → 694 px のまま）。エディタのほとんどが帯より上にあるときは、ページが、要るぶんだけ動く（行は、帯のすぐ下の 97 px） |
| PageUp・PageDown（エディタの上の端が −250・50・200 px。80 行のソース） | 直す前: カーソルが、枠の下の外に出て見えなくなることがある。直した後: どの位置でも、カーソルは、帯より下・枠の中に見える。上の端が帯より下（200 px）のときは、先にページを動かさない |
| Ctrl+↑・Ctrl+↓（macOS。上の端が −250 px） | PageUp・PageDown と同じ |
| Shift+PageUp（上の端が −250 px） | ページは動かず、選択の端は、帯のすぐ下（99 px）に見える |
| 文書の終わりの近く・終わりで PageDown、カーソルが枠の外にあるときの PageDown | カーソルは、帯より下・枠の中に見える |
| HEX の表示（81 行の HEX。ページに落とす出来事を、スクリプトで作って載せた）で、上の端が −100 px のとき、↑ を 6 回、Shift+↑ を 3 回 | カーソルと選択の端は、帯のすぐ下（99 px）に見える（直す前は、余白が無かった） |
| HEX の表示で PageDown・PageUp（上の端が 9 px・−250 px） | 枠の上の端が帯のすぐ下（94 px）に出て、カーソルは、枠の中（184 px）に見える |

終わった後、このサイトがブラウザに残した設定（`z80-lens.*`）は、0 件。

**変えたファイル**

| コミット | ファイル | 内容 |
| :--- | :--- | :--- |
| レビュー対応 1 | `src/ui/editor/covered-margins.ts`（新規） | 帯の下の端を画面の座標で渡す余白と、ページ単位のカーソルの移動の前に枠の上の端を出すキー |
| | `src/ui/editor/source-editor-view.ts`・`src/ui/editor/hex-viewer-view.ts` | 上のものを入れる（ソースのエディタは、前の作りの余白を外した） |
| | `src/ui/model/scroll.ts` | `coveredTop` を消した（Stage UI-1 の前の中身に戻った） |
| | `tests/ui/editor/sticky-bar-margins.test.tsx`（新規）ほか | (b) |
| レビュー対応 2 | `tests/ui/panels/control-bar.test.tsx` | (b) |
| | `docs/architecture.md` | SU1-1・SU1-2・SU1-3 (c)・SU1-4・SU1-6・SU1-7 の文と、この節 |

* **確かめ**: 型検査・lint は通る。テストは 241 ファイル・9,793 件が通る（1 件を飛ばす）。ビルド・`check:dist`・`build:mcp` は通る。CSS は 29.65 kB（`index-BYZNBgkx.css`）のまま。JS は 382.61 kB（前は 382.36 kB）。CP/M の部品（`cpm-DBdWaplq.js`）は、変わっていない。
* **変異チェック**（mut88）: 45 個を入れて、44 個を検出（渡す余白 10 個、ページ単位の移動の前の動き 16 個、帯の枠・塗り 15 個、題の部分の順 4 個）。残る 1 個は、動きが変わらない変異（帯の高さが数として読めないとき、0 ではなく読めない値のまま返す。使う側が、正の数かをもう一度見る）。
* **確かめていないもの**: Safari・Firefox・Windows（Windows の PageUp・PageDown を含む）。macOS の Ctrl+V（Ctrl+↓ と同じ動きに結んである。キーの一覧はテストで確かめた）。マウスで選択を引いているあいだの自動のスクロール。狭い幅（1024 px 未満）での、エディタの中の動き（余白は、同じ値を同じ所から読む）。

### SU1-9. Codex の再レビュー（1 回目）への対応

**再レビュー（1 回目）**（2026-12-19。HEAD `b5c73d3`、対象は初回レビューの後の 2 コミット。単位は、初回と同じ 2 つ）

初回の 7 件は、すべて対応済みと確かめられた。新しい指摘は 4 件（Critical 0、Major 1、Minor 3）。どれも、コードを読んで確かめ、#1 は実際のブラウザでも再現した。確認事項 1 件の答えは、勧める案（利用者の答え、2026-12-19）。

| # | 指摘 | 中身 | 対応 |
| :--- | :--- | :--- | :--- |
| 1 | 単位 2 の M-1 | 高さの低い画面で、ページ単位のカーソルの移動（PageDown など）の後、カーソルが帯の下に隠れる | 直した（下の (a)） |
| 2 | 単位 2 の m-1 | 実際のソースのエディタと HEX の表示で、ページを戻した後に、もとのページ送りが走ることを、テストが見ていない | テストを足した（下の (b)） |
| 3 | 単位 1 の m-1 | 実行の行・履歴の行の、横に並べる・折り返す指定と、流れる部分の縦に並べる指定を落としても、骨組みのテストが通る | テストを足した（下の (b)） |
| 4 | 単位 1 の m-2 | SU1-2 の「横にスクロールする場所」に、ソースのエディタ・HEX の表示・逆アセンブル・メモリ・ターミナルが無い | 文を直した（SU1-2） |

**(a) ページ送りの後、カーソルを見える所に出す（#1）**

* **再現**（測った。高さ 450 px の枠にページを出した）: エディタの上の端が −250 px、カーソルが 122〜139 px のとき、PageDown の後のカーソルは 62〜78 px（帯の下の端は 94 px）。続けて PageUp・PageDown を押しても、62〜78 px のまま。
* **原因**: CodeMirror は、ページ送りの後、カーソルが枠の中の同じ高さに来るように、ページも動かす。そのとき、枠の中でのカーソルの高さを、ページの側の「端から空ける高さ」にも使うので、カーソルは、画面の下の端から、その高さだけ上に置かれる。帯が無いころからの動きで、SU1-8 の直し（先に枠の上の端を出す）が入れたものではない。帯が無ければ、同じ位置（62 px）のカーソルは見えていた。帯を足したことで、隠れる範囲が、帯の高さのぶん広がった。
* **起きる条件**: 画面の高さが、おおよそ「枠の中でのカーソルの深さ + カーソルの高さ + 帯の高さ」より低いとき。測った条件（エディタの枠の高さが 414〜602 px、帯の高さが 94 px）では、高さ 700 px 以上の画面では起きない（SU1-8 の実際のブラウザの確かめは、高さ 943 px だけだった）。ただし、エディタの枠は、高さの下の限り（26rem）だけが決まっていて、帯の高さも、幅と文字の大きさで変わる（測った値で、狭い画面の 173 px まで）ので、「700 px 以上なら起きない」とは、言い切れない。下の直しは、画面の高さではなく、カーソルの位置を見るので、この数には頼らない（初めは、条件を付けずに「起きない」と書いていた。SU1-10 の #5）。計算では、逆に、カーソルが画面の下の端より下に出る形もある。
* **直し**（確認事項の答え: 案 A）: ページ送りの描き直しの後で、カーソルの位置を確かめ（`keepCursorVisible`）、帯の下（帯の下の端 + 5 px より上）か、画面の下の端の外（下の端 − 5 px より下）にあれば、ページを、要るぶんだけ動かす。5 px は、CodeMirror が行を見せるときの既定の余白と同じ。画面の高さは、CodeMirror と同じ読み方（見えている範囲の高さがあれば、それ）。帯が無いときは、何もしない。（再レビュー（2 回目）の後: あいだにカーソルが収まらないほど低い画面では、いつも、帯のすぐ下に出す。次の描画までに文書が入れ替わったら、確かめをやめる。SU1-10 の (a)。）
  * ページ送りそのもの（どこへカーソルが動くか、枠の中をどれだけ送るか、ページをどう動かすか）は、CodeMirror のもとの動きのまま。その結果、カーソルが見えない所に来たときだけ、手を足す。
  * 確かめるのは、次の描画のとき（CodeMirror が自分の描き直しを頼んだ後に頼むので、その後に走る。CodeMirror は、位置を読まれたときにも、待っているスクロールを先に済ませる）。同じ描画の中で動かすので、隠れたカーソルが見える間は無い。
* **作りの変更**: ページ送りのキーは、「先に枠の上の端を出す → CodeMirror のもとの動き（`cursorPageUp`・`cursorPageDown`）を呼ぶ → カーソルを確かめる」を 1 つにまとめて、受ける（`pageMove`）。SU1-8 の (a) の「キーは取らずに、後ろへ渡す」作りでは、もとの動きの後に手を足せない。キーの割り当て（どのキーが、どのページ送りか）は、同じ。カーソルが動かなかったとき（文書の端）は、今までどおり「扱っていない」を返す。
* **選ばなかった案 B**: ページ送りを自前で書き、ページを動かさない。帯が無いころからの「ページも動く」動きも消えるが、CodeMirror の動きを書き写すことになり、ライブラリの更新に付いていく手間が増える。

**(b) テスト（#2・#3 と、(a) のぶん）**

| ファイル | 内容 |
| :--- | :--- |
| `tests/ui/editor/sticky-bar-margins.test.tsx`（66 → 101 件） | ページ送りのテストを、書き直した。縦に動いた先と、カーソルの位置を偽り、CodeMirror のもとの動きは本物を走らせる（ソースのエディタと HEX の表示の両方で）。先にページを戻してから、もとの動きが **1 回だけ**走って、カーソルが動く。Shift を押した版は、ページを動かさず、選択が伸びる。カーソルが帯の下・画面の下の外にあるとき、描き直しの後で動かす量（境目、帯の高さと画面の高さを変えたとき、見えている範囲の高さがあるとき、上にも下にも収まらないとき）。キーを受けた時点では、まだ動かさない。位置が読めない・画面から外した後・帯が無い・カーソルが動かなかったときは、動かさない。選択の、動かす側の端の位置を読む。標準のキーの表との突き合わせは、向きも見る |
| `tests/ui/panels/control-bar.test.tsx`（20 → 22 件） | 実行の行と履歴の行が、横に並んで折り返すこと（折り返さない・縦に並べる・隠す指定が、幅ごとの指定も含めて、無いこと）。流れる部分が、縦に並ぶこと |

**実際のブラウザで確かめたこと**（2026-12-19。macOS の Chrome、ビルドしたサイト。標準モード・日本語。ウィンドウの大きさは変えず、幅 1300 px・高さを決めた枠の中にページを出した。120 行のソース。帯の下の端は 94 px。エディタの枠の高さは 414 px）

| 画面の高さ | 始めの位置（枠の上の端 / カーソル） | キー | 後のカーソル |
| ---: | :--- | :--- | :--- |
| 450 px | −250 px / 122〜139 px | PageDown | 99〜116 px（直す前は 62〜78 px で、帯の下）。続けて PageUp・PageDown を押しても、99〜116 px |
| 450 px | 100 px / 430〜447 px（枠の中の深い所） | PageDown | 104〜120 px |
| 450 px | 100 px / 94〜111 px（枠の中の浅い所） | PageDown | 429〜445 px（画面の下の端 − 5 px に収まる） |
| 400 px | −250 px / 122〜139 px | PageDown、続けて PageUp | 99〜116 px |
| 400 px | 100 px / 367〜384 px | PageUp | 117〜133 px |
| 600 px | −250 px / 143〜160 px | PageDown、続けて PageUp | 191〜207 px |
| 600 px | 100 px / 493〜510 px | PageDown | 191〜207 px |
| 800 px | −250 px / 143〜160 px | PageDown | 391〜407 px |
| 800 px | 100 px / 493〜510 px | PageDown、続けて PageUp | 391〜407 px |
| 950 px | −250 px / 143〜160 px | PageDown | 487〜504 px（枠の上の端は、帯のすぐ下の 94 px） |
| 450 px | −250 px / 122〜139 px | Ctrl+↓（macOS） | 99〜116 px |
| 450 px | −250 px / 122〜139 px | Shift+PageDown | ページは動かず、選択の端は 143〜159 px。選択が伸びる |
| 450 px（HEX の表示。121 行） | −250 px / 122〜139 px | PageDown、続けて PageUp | 99〜116 px |
| 450 px（HEX の表示） | 100 px / 430〜447 px | PageDown | 104〜120 px |

どの行でも、後のカーソルは、帯より下・枠の中・画面の中にある。終わった後、このサイトがブラウザに残した設定（`z80-lens.*`）は、0 件。

* **確かめ**: 型検査・lint は通る。テストは 241 ファイル・9,830 件が通る（1 件を飛ばす）。ビルド・`check:dist`・`build:mcp` は通る。CSS は 29.65 kB（`index-BYZNBgkx.css`）のまま。JS は 383.17 kB（前は 382.61 kB）。CP/M の部品（`cpm-DBdWaplq.js`）は、変わっていない。
* **変異チェック**（mut89）: 59 個を入れて、59 個とも検出（カーソルを確かめる動き 19 個、ページ送りを包む作りとキー 18 個、枠の上の端を出す動き 6 個、2 つのエディタに入っていること 2 個、行の並びと折り返し 14 個）。初めは 1 個が残り（カーソルの位置を、選択の始まりの側で読む）、テストを 1 件足した。
* **確かめていないもの**: Safari・Firefox・Windows。実際に低いウィンドウ（高さを決めた枠で代えた）。カーソルが画面の下の端より下に出る形の、直す前の再現（計算だけ。直した後、下の端 − 5 px に収まる形は、上の表の 3 行目）。macOS の Ctrl+V。指で拡大した画面（見えている範囲の高さが、ページの高さと違うとき。テストでは確かめた）。マウスで選択を引いているあいだの自動のスクロール。

### SU1-10. Codex の再レビュー（2 回目）への対応

**再レビュー（2 回目）**（2026-12-19。HEAD `eb1574a`、対象は再レビュー（1 回目）の後の 2 コミット `ab6572e`・`eb1574a`。単位は、初回と同じ 2 つ）

再レビュー（1 回目）の 4 件は、すべて対応済みと確かめられた。新しい指摘は 5 件（Critical 0、Major 1、Minor 4）。どれも、コードを読んで確かめた。確認事項は無い（利用者の「Go」、2026-12-19）。

| # | 指摘 | 中身 | 対応 |
| :--- | :--- | :--- | :--- |
| 1 | 単位 2 の M-1 | 帯の下の端と画面の下の端のあいだに、カーソルが収まらないほど低い画面で、カーソルを確かめる動き（`keepCursorVisible`）が、カーソルを帯の下へ押し戻すことがある。続けて呼ぶと、ページが行き来する | 直した（下の (a)） |
| 2 | 単位 2 の m-1 | ページ送りのキーの後、次の描画までに文書が入れ替わると（別のソース・別の HEX を出した）、前の文書のための確かめが、新しい文書でページを動かす | 直した（下の (a)） |
| 3 | 単位 2 の m-2 | 確かめが読むカーソルの位置が、キーを受けた時のものでも、描き直しの時のものでも、テストが通る | テストを足した（下の (b)） |
| 4 | 単位 1 の m-1 | SU1-2 の「横にもスクロールする枠」に、誤りの一覧・ディスクの一覧・「直前の命令での変化」の欄が無い（縦のスクロールを指定した枠は、中身がはみ出せば、横にも動く） | 文を直した（SU1-2） |
| 5 | 単位 1 の m-2 | SU1-9 の「高さ 700 px 以上の画面では起きない」は、測った条件（枠の高さ・帯の高さ）のときだけの話で、言い切れない | 文を直した（SU1-9 の (a)） |

**(a) とても低い画面と、文書の入れ替え（#1・#2）**

* **#1 の原因**: 直す前は、「カーソルの上の端が、帯の下の端 + 5 px より上なら、そこまで下げる。そうでなく、カーソルの下の端が、画面の下の端 − 5 px より下なら、そこまで上げる」の順で見ていた。あいだの高さが、カーソルの高さ（測った値で 17 px）より低いと、帯のすぐ下に出したカーソルは、画面の下の端から 5 px を空けられないので、次に呼ばれたときに、上げる側へ回り、帯とのあいだが 5 px より狭くなる（その次は、また下げる側へ回るので、位置が行き来する）。さらに低い画面では、帯の下に入る。帯の高さが 94 px、カーソルの高さが 17 px のとき、位置が行き来するのは、画面の高さが 121 px より低いとき（94 + 5 + 17 + 5）、カーソルが帯の下に入るのは、116 px より低いとき（94 + 17 + 5）。（初めは、どちらも「121 px より低いと、帯の下に入る」と書いていた。SU1-11 の #1。）
* **#1 の直し**: あいだに収まるかを、先に見る（`fits`）。収まらないときは、いつも、カーソルの上の端を、帯の下の端 + 5 px に合わせる（下の端からはみ出すのは、そのままにする。文字を打つ場所の始まりが見えるほうを取る）。動かす量が 0 なら、ページを動かさない。続けて呼んでも、同じ位置に留まる。収まるときの動きは、変えていない。
* **#2 の直し**: キーを受けたときの文書を覚えておき、次の描画のときに、エディタの文書が同じものでなければ、確かめをやめる（`pageMove`）。ソースのエディタと HEX の表示は、中身を入れ替えるときに、状態ごと新しくする（`setSource`・`setText`）ので、文書も別のものになる。文書を変えない変化（カーソルだけが動いた）では、確かめる。
* 続けてキーが来たときは、キーごとに 1 回ずつ確かめる（どれも、描き直しの時の、同じカーソルの位置を読むので、動かすのは 1 回だけ）。

**(b) テスト（#3 と、(a) のぶん）**

| ファイル | 内容 |
| :--- | :--- |
| `tests/ui/editor/sticky-bar-margins.test.tsx`（101 → 129 件） | とても低い画面（高さ 100・115・120.5・121 px。カーソルが帯の下・あいだ・下の端の外にあるとき）で、動かす量。収まらないときは、帯のすぐ下に合わせ、続けて確かめても、ページが行き来しない。ちょうど収まる高さ（121 px）からは、もとの動き。確かめが読むのは、描き直しの時のカーソルの位置（キーを受けた時と、描き直しの時とで、位置を変えて確かめる。上へ・下への両方）。文書が入れ替わったら、確かめない。文書を変えない変化があっても、確かめる。続けてキーが来ても、動かすのは 1 回 |

**実際のブラウザで確かめたこと**（2026-12-19。macOS の Chrome、ビルドしたサイト（`index-CTsN-oeo.js`）。標準モード・日本語。SU1-9 と同じやり方: 幅 1300 px・高さを決めた枠の中にページを出した。120 行のソース。帯の下の端は 94 px。カーソルの高さは 17 px）

| 画面の高さ | 始めの位置（枠の上の端 / カーソル） | キー | 後のカーソル |
| ---: | :--- | :--- | :--- |
| 450 px | −250 px / 122〜139 px | PageDown、続けて PageUp | 99〜116 px（SU1-9 と同じ。収まるときの動きは、変わっていない） |
| 200 px | −250 px / 122〜139 px | PageDown、続けて PageUp | 99〜116 px |
| 110 px（収まらない高さ） | −250 px / 101〜118 px | PageDown、PageUp、PageDown の順 | どれも 99〜116 px。ページの位置は、3 回とも同じ（行き来しない）。カーソルの下の端は、画面の下の端（110 px）からはみ出す（決めたとおり） |

終わった後、このサイトがブラウザに残した設定（`z80-lens.*`）は、0 件。

* **確かめ**: 型検査・lint は通る。テストは 241 ファイル・9,858 件が通る（1 件を飛ばす）。ビルド・`check:dist`・`build:mcp` は通る。CSS は 29.65 kB（`index-BYZNBgkx.css`）のまま。JS は 383.24 kB（前は 383.17 kB）。CP/M の部品（`cpm-DBdWaplq.js`）は、変わっていない。
* **変異チェック**（mut90）: 19 個を入れて、18 個を検出（収まるかの見方 6 個、動かす量 6 個、文書の見比べ 5 個、確かめる時 2 個）。直す前の作り（収まるかを見ない）に戻す変異も、検出する。残る 1 個は、同じ動き（「ちょうど収まる」を「収まらない」に入れる。カーソルの高さが、あいだの高さと同じときは、上に合わせても、下に合わせても、動かす量が同じ）。
* **確かめていないもの**: Safari・Firefox・Windows。実際に低いウィンドウ（高さを決めた枠で代えた）。とても低い画面での、直す前の行き来の、実際のブラウザでの再現（テストと変異チェックだけ）。キーと次の描画のあいだの、文書の入れ替え（テストだけ。実際のブラウザで、そのあいだに入れ替えるのは、手では難しい）。指で拡大した画面（テストだけ）。

### SU1-11. Codex の再レビュー（3 回目）への対応

**再レビュー（3 回目）**（2026-12-19。HEAD `6859455`、対象は再レビュー（2 回目）の後の 2 コミット `7b54f43`・`6859455`。単位は、初回と同じ 2 つ）

再レビュー（2 回目）の 5 件は、すべて対応済みと確かめられた。製品のコードへの指摘は無い。新しい指摘は 2 件（Critical 0、Major 0、Minor 2）。確認事項は無い（利用者の「Go」、2026-12-19）。

| # | 指摘 | 中身 | 対応 |
| :--- | :--- | :--- | :--- |
| 1 | 単位 1 の m-1 | SU1-10 の (a) の「画面の高さが 121 px より低いと、帯の下に入る」が、正しくない。121 px より低いときに起きるのは、位置の行き来で、カーソルが帯に隠れるのは、116 px より低いとき | 文を直した（SU1-10 の (a)） |
| 2 | 単位 2 の m-1 | ページ送りの後、描き直しまでに選択が動いたとき、キーの時の文字の位置を測る作りに壊しても、テストが通る（テストの偽物が、どの文字の位置でも、同じ座標を返す） | テストを足した（下） |

* **#2 の確かめ**: 指摘の壊し方（キーを受けたときの選択の位置を覚えておき、描き直しのときに、その位置を測る）を入れて、テストを走らせた。直す前は 129 件とも通り、テストを足した後は 8 件が落ちる。今のコードは、描き直しのときの選択の位置を読むので、動きは正しい。
* **足したテスト**（`tests/ui/editor/sticky-bar-margins.test.tsx`、129 → 137 件）: 文字の位置ごとに、違う座標を返す偽物（`cursorBy`）を足した。ページ送りの後、文書を変えずに選択を動かし、キーの時の位置と、今の位置とで、座標を変える。動かす量は、今の位置で決まる（PageDown・PageUp のそれぞれで、今の位置が隠れている・見えている、の 4 つ。ソースのエディタと HEX の表示の両方）。
* **取り込まなかったもの**（参考として挙がった。重要度なし）: テストが、画面の高さ（`innerHeight`）を書き換えて戻すとき、もとの定義の形までは戻さない。今回の差分のものではなく、誤った判定も確かめられていないので、基準（S2c1-12）のとおり、見送った。
* **確かめ**: 型検査・lint は通る。テストは 241 ファイル・9,866 件が通る（1 件を飛ばす）。ビルド・`check:dist`・`build:mcp` は通る。製品のコードは変えていないので、サイトの大きさは、SU1-10 と同じ（CSS 29.65 kB、JS 383.24 kB）。
* **変異チェック**: mut90 の 19 個を、足したテストでもう 1 度走らせて、18 個を検出（残る 1 個は、SU1-10 と同じ、同じ動きのもの）。上の「#2 の確かめ」の壊し方も、検出する。
* **確かめていないもの**: SU1-10 と同じ（今回は、設計書とテストだけを変えた）。

### SU1-12. v1.8.0

Codex の初回レビューと 3 回の再レビューへの対応の後、利用者が版を 1.8.0 にすることを決めた（2026-12-19。「版を 1.8.0 にして」。要件の Stage UI-1 の目標版）。

* `package.json`・`package-lock.json` の `version` を `1.8.0` にした（版を確かめるテストも）。画面の動きを足した版なので、2 つ目の数を上げた。MCP のサーバーが名乗る版（`serverInfo.version`）は、組み立てのときに `package.json` から入るので、組み立て直すと 1.8.0 になる（標準入出力の結合テストが確かめる）。
* v1.7.0 から変わること（どれも画面の作り。CPU・アセンブラ・解説・ディスク・MCP・OS・文言は、変えていない）:
  * **実行の操作と履歴の行が、上に残る**: ページを下へスクロールしても、Run・Pause・Step Back・Step・Reset・速度の行と、履歴のスライダーの行が、画面の上に残る（既定の文字の大きさで、幅 1024 px 以上）。それより狭い画面では、実行の操作の行だけが残る。標準モードと CP/M モードの両方。
  * **見せたい場所が、残した行の下に隠れない**: ソースの誤りの行へ移る動き、キーボードでのフォーカスの移動、エディタの中のカーソルの移動（ページ単位の移動を含む）で、行き先が、残した行の下に入らないようにした。
* 知られた限界（SU1-8 の (c)。README は、Stage UI-1 では変えていない）: 実行中の行を追いかける動き（ソースのエディタと逆アセンブル）と、メモリの番地へ移る動きは、枠の中だけを動かすので、枠の上が残した行の下に入る位置までページをスクロールしていると、見せたい行が、その下に入ることがある（ページを少し戻せば、見える）。履歴の検索の欄・Watchpoint の一覧・状態の行は、上に残さない（要件のとおり）。主な操作を 1 画面に収める作りは、Stage UI-2。
* 注釈付きのタグ `v1.8.0` と、GitHub のリリースを作る。リリースの文は、前の版と同じく日本語と英語で書き、利用者が読んでから作る。push・タグ・リリースは、それぞれ利用者の承認の後。
* **公開**（2026-12-19）: 利用者の「push して」を受けて、`main` を push した（`5cde5d0..781c2e0`。Stage UI-1 の引き継ぎ・要件と設計から版 1.8.0 までの 15 コミット）。push で走った `deploy.yml`（型検査・lint・テスト・ビルド・`dist` の確かめ・公開）は通り、公開したサイトは応答する。続けて、利用者がリリースの文（日本語と英語）を読んでから（「この文で作る」）、`781c2e0` に注釈付きのタグ `v1.8.0` を付けて push し、リリース「v1.8.0 — 実行の操作を、上に残す」を作った（下書きでも、試しの版でもない。公開された文は、利用者が読んだ文と同じ。取り出して比べた）。タグの push では、ワークフローは走らない。
* 公開したサイトのファイル: 本体は `index-DiP1l8JD.js`（手元の普通のビルドは `index-CTsN-oeo.js`。名前が違うのは、基準のパスが本体に入るため。S3b-15）。手元で `VITE_BASE_PATH=/z80-lens/` を付けてビルドすると `index-DiP1l8JD.js` ができ、公開されたファイルとバイトまで同じだった（CSS と CP/M の部品も）。CSS は `index-BYZNBgkx.css` で、手元と同じ名前。CP/M の部品は `cpm-DBdWaplq.js` で、v1.6.0 と同じ名前（OS と初期ディスクの中身を、変えていない）。公開したサイトを、実際のブラウザで開いての確かめは、していない。
* 手元で確かめたこと: 型検査・lint・ビルド・`check:dist`・`build:mcp` は問題なし。テストは 241 ファイルで、9,866 件が通り、1 件を飛ばす（大文字と小文字を区別するファイルシステムだけで走るもの。CI の Linux で走る）。実際のブラウザ（macOS の Chrome）では、ステップ 3 までの流れ（SU1-7）、初回レビューへの対応（SU1-8）、低い画面でのページ単位の移動（SU1-9・SU1-10）を確かめた。再レビュー（3 回目）への対応（文とテスト）は、テストだけ。Safari・Windows・Firefox は、確かめていない。

---

## Stage UI-2: 1 画面に収める枠と、デバッグ用の並び

**状況: 実装完了・Codex の初回レビューと 2 回の再レビューに対応済み（2026-12-19。記録は SU2-7、レビューへの対応は SU2-8）。版は 1.9.0 で、v1.9.0 として公開した（SU2-9）。設計の合意は 2026-12-19（利用者が「Go」と答え、確認事項はすべて勧める案にした）。** 要件は、引き継ぎ `docs/gemini-handoff-ui1-done.md` への Gemini の答え（2026-12-19）。 目標の版は v1.9.0。この節は UI-2 だけを扱う（UI-3 の設計は、UI-2 の公開の後）。

### SU2-0. 経緯と、Gemini の答え

* **Gemini の答え**（2026-12-19。Stage UI-1 の完了報告と、Stage UI-2 の前の確認への答え）:

| 問い | 答え |
| :--- | :--- |
| 要件の文と実装の違い 3 件（引き継ぎの 2 節） | すべて承認。要件書に反映する |
| 設計とレビューで決めた細部 7 件（3 節） | すべて承認。この設計書を正とし、要件書には重ねて書かない（文字の大きさに合わせた単位のことだけ、要件書に書く） |
| 知っている限界 4 件（4 節） | すべて、そのまま受け入れる。実行中の行が、残った行の下に入ることがあるのは、縦に積む並びの限界として残す（直さない） |
| 「操作の帯」に入るもの（7 節の 1） | 上に置くのは、題の部分と、実行の行・履歴の行まで。検索の欄・Watchpoint の一覧・状態の行の置き場所は、測ってから設計で決める（状態の行は Step のたびに見えるように。Watchpoint を足しても、区画の高さを押さないように） |
| 境目の単位（7 節の 2） | 文字の大きさに合わせた単位でよい。要件書の px の値は、ブラウザの既定の文字の大きさ（16 px）のときの値と読む |
| 実行中の行が隠れる限界（7 節の 3） | 今のまま。1 画面の並びでは起きないことを、完了の確かめに入れる |

* **要件書に入れたもの**（Gemini の文案のとおり。2026-12-19）: Stage UI の前文に、共通の決まり（上に残した帯が、フォーカスとカーソルの行き先を隠さないこと。px の値の読み方）。Stage UI-1 の「対象外」に、「検索」のボタンの移動のただし書き。Stage UI-2 の「共通の枠」の文の差し替えと、完了条件の追記。

### SU2-1. 範囲

要件書の Stage UI-2 の節を、次のものとして作る。

| # | 作るもの | 完了の条件 |
| :--- | :--- | :--- |
| 1 | 共通の枠 | 広くて高い画面で、ページ全体がスクロールしない。題の部分・実行の行・履歴の行が上にあり、その下が区画に分かれ、区画の中でスクロールする |
| 2 | 並びの定義の表 | 「どの区画に、どのパネルを置くか」と、区画の割合を、1 つの表（データ）として持つ。枠の作りは 1 つで、並びを足すときは、表に足す |
| 3 | デバッグ用の並び | 標準モードと CP/M モードで、Step のたびに、解説・コード（ソースか逆アセンブル）・フラグとレジスタ・スタックが、スクロールなしで見える |
| 4 | 低い・狭い画面 | 境目より小さい画面では、今の縦に積む並び（Stage UI-1 の、上に残る行が付いたもの）になる。ウィンドウの大きさを変えると、自動で切り替わる |
| 5 | 状態を保つ | 並びが切り替わっても（自動の切り替え、区画の中の切り替え）、CPU・メモリ・履歴・実行の状態と、パネルの表示の状態（メモリの表示の番地と追いかけ、ターミナルのスクロールの位置、スタックの基準、エディタのカーソルとスクロール、検索の欄の中身、ほか）が変わらない。連続実行中でも切り替えられる |
| 6 | 見えていないパネルは描かない | 見えていないパネルは、描き直さない。4 MHz の実測の速度を保つ |
| 7 | 実行中の行が隠れない | 1 画面の並びでは、実行中の行を追いかける動きが、上の帯に隠れない（要件の完了条件の追記） |

変える場所: `src/ui/`（`App.tsx`・`CpmApp.tsx`・`panels/`・`hooks/`・`model/`）、テスト、`docs/`。確認事項の答えにより、`src/ui/i18n/` に文を 2 つ足し（SU2-6 の 4）、README に短い節を足す（SU2-6 の 8）。**変えない場所: `src/core/`・`src/assembler/`・`src/explain/`・`src/loader/`・`src/disk/`・`src/share/`・`src/mcp/`・`src/roms/`・`bsp/`・`os/`。**

**作らないもの**（要件の「対象外」と、Stage UI-3 のもの）: パネルを自由に動かす仕組み、利用者が並びを作る機能、パネルを一時的に画面いっぱいに広げる機能。CPU の学習用・OS の操作用の並び、並びを選ぶ操作、選んだ並びを覚えること（Stage UI-3）。パネルの中身の機能は、変えない。

### SU2-2. 今の作りと、測った値

* **今の骨組み**（v1.8.0）: ページの入れ物の中に、ヘッダー（題の部分・残る帯・流れる部分）→ 知らせの帯 → `<main>` が縦に並ぶ。`<main>` の中は、解説 → コードの段（ソース・逆アセンブル・フラグとレジスタ）→ デバイスの段（ターミナル｜LED・DIP スイッチ・7 セグメント）→ 画面とキー（CP/M モードではディスク）→ メモリの段（メモリ｜スタック）。段ごとに、幅で並びが変わる（CSS だけ）。
* **パネルが自分で持っている表示の状態**（部品の中の状態。部品を作り直すと、消える）: 逆アセンブル・メモリ・ターミナルのスクロールの位置、メモリの番地の欄・追いかけの切り替え・移った先、ターミナルの「いちばん下に付いていく」、スタックの基準、解説の開閉、検索の欄の開閉と中身、Watchpoint の一覧の開閉と中身、ソースのパネルの「CP/M へ送る…」の欄、エディタのカーソル・スクロール・取り消しの履歴、ディスクのパネルの知らせ。
* **測った値**（2026-12-19。macOS の Chrome、v1.8.0 のビルド。幅を決めた枠の中にページを出して測った。日本語。px）:

| パネル | 今の大きさ（幅 1680。標準モード） | 中身が横にはみ出さない最小の幅 | 見出しや欄のぶんの高さ | 1 行の高さ |
| :--- | :--- | :--- | ---: | ---: |
| 命令の解説 | 1656 × 83（Step の前）。Step の後は 124。図を開くと 468（図は 800 × 336） | 図は 560 から（それより狭いと、横にスクロール） | — | — |
| ソース | 656 × 701（エディタの枠は 416 以上） | 決まりなし（エディタの中で横にスクロール） | 97 | 21 |
| 逆アセンブル | 352 × 701 | 約 330（行は 300） | 63 | 24 |
| フラグ | 624 × 112 | 456 で 1 行（316 では 2 行で 168） | — | — |
| レジスタ | 624 × 577 | 624（2 列に並ぶ幅。1 列だと高さ 1,003） | — | — |
| UART ターミナル | 1292 × 416（14 行ぶん） | 約 718（80 桁。文字のぶんは 674） | 128 | 20 |
| LED / DIP スイッチ / 7 セグメント LED | 352 × 107 / 131 / 163 | 352 | — | — |
| 画面とキー | 1656 × 38（閉じているとき）。開くと 321（画面は 514 × 258） | — | — | — |
| メモリ | 1292 × 533（17 行ぶん） | 約 667（表は 639） | 157 | 22 |
| スタック | 352 × 437（13 行） | 352 | — | 24 |
| ディスク（CP/M モード） | 1656 × 274（幅 1024〜1280 では 312） | 2 つのドライブが横に並ぶ | — | — |

  * ヘッダー（幅 1680。検索の欄は閉じ、Watchpoint は 0 件）: 題の部分 58、残る帯 94、流れる部分 119（「検索」のボタン 30、Watchpoint の開閉 20、状態の行 20 と、すき間）。検索の欄を開くと +84、Watchpoint の一覧を開くと +84（0 件のとき。1 件ごとに、さらに伸びる）。
  * ページの高さ: 標準モードで 2,135（幅 1536〜1920）・2,343（1280）・2,749（1024）、CP/M モードで 2,429（1536〜1920）・2,467（1280）・2,948（1024）。
  * 幅 1920 では、ページの入れ物の幅の上限（1792）が効いて、左右に余白ができる。
* **1 画面に使える高さ**: 画面の高さから、上下の余白（12 × 2）・題の部分（58）・残る帯（94）・状態の行を入れる細い行（見込みで約 46。SU2-3 (c)）・すき間（12）を引いた残り。画面の高さ 943（利用者の画面）で約 709、800 で約 566。
* **測って分かったこと**:
  * フラグとレジスタは、合わせて 701（幅 624）。高さ 943 の画面で、ちょうど 1 列に収まる。レジスタを 2 列に並べるには 624 の幅が要るので、右の列の幅は、今と同じ 624 にする。
  * ソース・ターミナル・メモリは、どれも 650 以上の幅と、400 前後の高さが要る。高さ 709 の中に、解説と一緒に 2 つは並べられない。**同じ区画に置いて、切り替えて見る**しかない（SU2-3 (b)）。
  * ターミナルとメモリの枠は、高さが決まっている（14 行ぶんと 17 行ぶん）。区画の高さに合わせて伸び縮みさせないと、区画が余るか、二重にスクロールする（SU2-3 (e)）。
  * 解説は、図を開くと 468 になり、ほかの区画を押しつぶす（SU2-3 (e)）。

### SU2-3. 設計

**(a) 作りの考え方: 画面の部品は 1 組のまま、置き場所だけを変える**

* 縦に積む並びと、1 画面の並びで、**同じパネルの部品を、同じ親の下に置いたまま**にする。並びが切り替わっても、パネルは作り直されない。パネルが自分で持っている状態（SU2-2）は、何もしなくても残る（状態をパネルの外へ移す作り替えは、しない）。
* そのために、今の段の入れ物（コードの段・デバイスの段・メモリの段）は残し、1 画面の並びのときだけ「箱を作らない」指定にする（Stage UI-1 で、ヘッダーに使ったのと同じ手）。段の中の**置き場所**（パネル、またはパネルの組を包む今の入れ物）が、`<main>` の直接の中身として並び、表で決めた区画に置かれる。
* 縦に積む並びのときの指定は、今のままにする（1 文字も変えない）。縦に積む並びの見た目と動きは、v1.8.0 と同じ。
* **置き場所は 9 つ**（モードごと）: 解説、ソース（CP/M モードでは、エディタの代わりの案内）、逆アセンブル、フラグとレジスタ、ターミナル、デバイス（LED・DIP スイッチ・7 セグメント）、画面とキー（CP/M モードでは、ディスク）、メモリ、スタック。

**(b) 区画と、区画の中の切り替え**

* 区画は、`<main>` の格子のマス。1 つの区画に、置き場所を 1 つ以上割り当てる。
* **複数を割り当てた区画は、1 つずつ切り替えて見る**（区画の上に、切り替えの行を出す。名前は、パネルの見出し）。選ばれていない置き場所は、同じマスに重ねて置いたまま、見えなくする（場所の大きさは持ったままなので、スクロールの位置が残る。押せない・フォーカスが入らない・読み上げない）。
* 切り替えの行は、読み上げとキーボードに、タブの並びとして伝える（役割の指定、選ばれているものの印、左右の矢印・Home・End での移動）。
* 切り替えの行は、文書の中では、画面の部品の順で、区画の初めの置き場所のすぐ前に置く。区画の置き場所は、行のぶん、上を空ける（SU2-7 のステップ 3）。
* 始めに選ばれているのは、表で決める（区画の初めの置き場所。標準モードはソース、CP/M モードはターミナル）。利用者が選んだ置き場所を、新しい順に 1 本の並びとして持ち、区画ごとに、その並びの中で、その区画に入っている初めのものを選ぶ。形が変わっても（3 列 ⇔ 2 列）、同じ並びから決めるので、見ていたものが残る。モードを切り替えると、始めの選択に戻る（モードの切り替えは、今までどおり、画面を作り直すので。ブラウザにも覚えない。覚えるのは Stage UI-3）。（初めは「モードごとに覚える」と書いていた。SU2-7 のステップ 1。）
* **フォーカスを失わない**: 並びが自動で切り替わったとき、フォーカスのあるものが、見えなくなる置き場所の中にあれば、その置き場所を選んだ状態にする。切り替えのボタンにあったフォーカスは、新しい形の、同じ置き場所のボタンへ移す。新しい形で、その置き場所が 1 つだけの区画に入るなら（2 列の形の逆アセンブル → 3 列の形）、置き場所そのものへ移す（SU2-8）。
* **置き場所のフォーカス**（SU2-8）: 1 画面の並びの置き場所は、フォーカスを受けられる（Tab の順には入らない）。中に Tab で入るもの（ボタン・入力）の無い置き場所（スタック、フラグとレジスタ）は、見えているあいだ、Tab の順にも入る（区画の中でスクロールするとき、キーボードで動かせるように）。過去の位置でボタンが止まる置き場所（デバイス、CP/M モードのディスク）も、過去の位置のあいだは同じ（SU2-8 の 1 回目の再レビュー）。見えていない置き場所の中へフォーカスを戻すとき（CP/M モードの、戻る前の確かめを、やめたとき）は、その置き場所を選んでから戻す。

**(c) 上の部分**

* 上から、題の部分・残る帯（実行の行と履歴の行）・**状態の行を入れる細い行**。ページの入れ物を画面の高さにして、はみ出しを切る（ページはスクロールしない）。
* 細い行は、今の「流れる部分」（「検索」のボタン・検索の欄・Watchpoint の一覧・状態の行）を、同じ部品のまま、1 行に並べ替えたもの。閉じているときは「▸ 検索」「▸ ウォッチポイント (0/16)」・状態・累計・実測の速度が、1 行に並ぶ（幅が足りなければ、状態・累計・実測の速度が、その列の中で折り返す）。
* 検索の欄と Watchpoint の一覧は、開くと、この行の下に伸びる。**伸びる高さに上限を付け、その中でスクロールする**ので、Watchpoint を足しても、下の区画は、それ以上は押されない（確認事項 3）。
* 知らせの帯（共有の結果、確かめ、ほか）は、今までどおり、ヘッダーと `<main>` のあいだに出る（出ているあいだ、区画は、そのぶん低くなる）。
* Stage UI-1 の、ページのスクロールの余白を入れるフックは、1 画面の並びのあいだは、余白を入れない（ページがスクロールせず、何も隠れないので）。エディタの仕組み（SU1-8 の (a)）は、余白が無ければ何もしないので、そのまま。

**(d) デバッグ用の並び**

幅で 2 つの形を持つ（どちらも、高さ 800 px 以上のとき。値は、ブラウザの既定の文字の大きさのとき）。

* **幅 1536 px 以上: 3 列**（列の幅は、残り｜352｜624。今のコードの段と同じ）

```
+--------------------------+----------------+------------------------+
| 解説                     | 逆アセンブル   | フラグ                 |
+--------------------------+                +------------------------+
| ［ソース｜ターミナル｜   |                | レジスタ               |
|   メモリ｜画面とキー］   +----------------+                        |
|                          | ［スタック｜   |                        |
|                          |   デバイス］   |                        |
+--------------------------+----------------+------------------------+
```

  * 左の列: 解説（中身の高さ）と、切り替えの区画（残りの高さ）。標準モードは「ソース｜UART ターミナル｜メモリ｜画面とキー」、CP/M モードは「UART ターミナル｜メモリ｜ディスク｜ソース（案内）」。
  * 中の列: 逆アセンブル（6 割）と、切り替えの区画「スタック｜デバイス」（4 割）。
  * 右の列: フラグとレジスタ（今の入れ物のまま。高さが足りなければ、列の中でスクロール）。
  * 高さ 943 の画面での見込み: ターミナルは 19 行ぶん前後（今は 14 行）、ソースのエディタは今と同じくらい、メモリは 16 行前後、逆アセンブルは 14 行、スタックは 8 行ぶんが見えて残りはスクロール。フラグとレジスタは、スクロールなしで全部見える。
* **幅 1280〜1535 px: 2 列**（列の幅は、残り｜624）

```
+-------------------------------------------+------------------------+
| 解説                                      | フラグ                 |
+-------------------------------------------+------------------------+
| ［ソース｜逆アセンブル｜ターミナル｜      | レジスタ               |
|   メモリ｜スタック｜デバイス｜画面とキー］|                        |
+-------------------------------------------+------------------------+
```

  * 左の列の幅は、画面の幅 1280 で約 620、1440 で約 780（ターミナルの 80 桁とメモリの表が、横にスクロールせずに入るのは、約 1,380 から）。
* **どちらにも当てはまらない画面**（幅 1280 px 未満、または高さ 800 px 未満）は、縦に積む並び。
* 区画のすき間は、今と同じ 12 px。ページの入れ物の幅の上限（1792 px）は、今のまま。

**(e) パネルの高さを、区画に合わせる**（1 画面の並びのときだけ。CSS の指定だけで、中身と機能は同じ）

* ソース・逆アセンブル・ターミナル・メモリは、区画の高さいっぱいに広がる。ターミナルとメモリの、行を出す枠の「決まった高さ」と、ソースと逆アセンブルの「最小の高さ」は、1 画面の並びのあいだ、外す。3 つの一覧（逆アセンブル・メモリ・ターミナル）は、もともと、枠の高さを測って、見える行だけを描く作りなので、そのまま働く。
* そのほかの置き場所（フラグとレジスタ、スタック、デバイス、画面とキー、ディスク）は、中身の高さのまま。区画より高ければ、区画の中でスクロールする。
* 解説の区画は、高さに上限を付ける（区画全体の高さの 45%。確認事項 6）。図を開いて上限を越えたら、解説の中でスクロールする。

**(f) 見えていないパネルは、描き直さない**

* 置き場所ごとに、中身を包む薄い部品を置く。見えていない（選ばれていない）あいだは、新しい写し（スナップショット）が来ても、中身を描き直さない。見えるようになった時に、その時の写しで描き直す。
* 縦に積む並びでは、すべての置き場所が見えているので、今と同じ（何も止めない）。

**(g) どの並びを使うかの判定**

* 画面の幅と高さから、「3 列」「2 列」「縦に積む」を返す、純粋な関数を 1 つ持つ（境目は、表の値）。
* ブラウザへの問い合わせは、CSS の条件の問い合わせ（`matchMedia`）を、フックで包む。条件は、文字の大きさに合わせた単位（96rem・80rem・50rem）で書く。問い合わせの口が無い環境では、縦に積む並びにする（今のパネルの `ResizeObserver` と同じ扱い）。
* 切り替えは、条件が変わった知らせを受けたときだけ（スクロールや、連続実行の描き直しのたびには、調べない）。問い合わせは、表から入れ物を作る時に、形ごとに 1 つ作る。表が同じあいだの、ふつうの描き直しでは、同じ入れ物を使う（開発中の StrictMode では 2 度作ることがあり、React が覚えた値を捨てた時（開発中の Fast Refresh など）は作り直す。どの場合も、聞くのは、使っている入れ物だけ）。形の名前を調べるのは、作った時、聞き始める時、知らせを受けた時だけ（SU2-8 の #5。初めは、描き直しのたびに、問い合わせを作り直していた。文は 1 回目と 2 回目の再レビューで直した）。

**(h) 並びの定義の表**（`src/ui/model/layout.ts`。React も DOM も使わない、データと純粋な関数）

* 並び（今は `debug` の 1 つ）ごとに、形（3 列・2 列）を持つ。形ごとに、使う条件（最小の幅と高さ）、列の幅と行の割合、区画の一覧。区画ごとに、格子の中の場所と、割り当てる置き場所の順（モードごと）と、始めに選ぶもの。
* 表を確かめる関数を持つ（どの形でも、モードごとに、すべての置き場所が、ちょうど 1 回ずつ割り当てられている。区画の場所が重ならない）。テストが、今の表で呼ぶ。
* Stage UI-3 の並び（CPU の学習用・OS の操作用）と、LrexOS のパネル（Stage 4）は、この表に行を足す。

**(i) 変えないこと**

* パネルの中身と機能、文言（確認事項 4 で足す 2 つを除く）、キーの割り当て。
* 縦に積む並びの見た目と動き（v1.8.0 と同じ。知っている限界 SU1-8 の (c) も、そのまま）。
* 連続実行の進め方。モードの切り替え（今までどおり、画面を作り直す）。

**(j) 気がかり**

* 見えなくした置き場所の中の、スクロールの位置とエディタの状態が、実際のブラウザで残るか（ステップ 3 の初めに確かめる。残らなければ、置き方を変える）。
* `<main>` の中の段の入れ物に「箱を作らない」指定をしたとき、読み上げの木がどう見えるか（Stage UI-1 のヘッダーと同じく、実際のブラウザで確かめる）。
* 区画が低いとき（高さ 800 px の画面で、検索の欄を開いたまま、知らせの帯も出ている、など）の見え方。区画には、最小の高さを決めない（押されたら、中でスクロールする）。

### SU2-4. テスト方針

* **表と判定**（node）: 表を確かめる関数（すべての置き場所が 1 回ずつ、場所が重ならない）。幅と高さからの判定の境目（1279・1280・1535・1536 px、799・800 px、文字の大きさを変えたとき）。区画の中の切り替えの状態（始めの値、選ぶ、モードごとに別、無い名前は断る）。
* **画面**（happy-dom。CSS の問い合わせを偽る）: 縦に積む並びでは、置き場所と段の入れ物の指定が、v1.8.0 と同じ（今のテストは、そのまま通す）。1 画面の並びでは、ページの入れ物・上の部分・格子・区画の指定、区画への割り当てが、表のとおり。標準モードと CP/M モードで。
* **切り替えても、部品が同じ**: 並びを切り替える前と後で、パネルの要素が同じもの（作り直されていない）。メモリの追いかけの切り替え・番地の欄、検索の欄の中身、解説の開閉が、切り替えの後も残る。
* **区画の中の切り替え**: 役割と印、キー（左右・Home・End）、選ばれていない置き場所が見えない・フォーカスが入らないこと、フォーカスのある置き場所が選ばれること。
* **描き直さない**: 見えていない置き場所の中身が、写しが変わっても描き直されず、見えるようになった時に、最新の写しで描かれること（描いた回数を数える）。縦に積む並びでは、毎回描かれること。
* **実際のブラウザ**（macOS の Chrome）: 幅 1280・1440・1536・1680・1920 × 高さ 800・943・1080 × 標準・CP/M × 日本語・英語で、ページがスクロールしないこと、区画がはみ出さないこと、パネルの大きさ（測って記録）。ウィンドウの大きさを境目の上下に動かして、状態が残ること（スクロールの位置、エディタのカーソル）。連続実行中の切り替え。実行中の行を追いかける動きが、上の帯に隠れないこと（要件の完了条件）。4 MHz の実測の速度（標準・CP/M。見えていないパネルがあるとき）。縦に積む並びが、v1.8.0 と同じ大きさであること（SU2-2 の値と比べる）。
* **変異チェック**: ステップごとに、足したコードへ。

### SU2-5. 実装計画

1 ステップを 1 コミットにする。ステップごとに、型検査・lint・テスト・ビルド・`check:dist`・`build:mcp` を通し、変異チェックをかけ、SU2-7（実装の記録）に書く。

| # | ステップ | 見た目の変化 |
| :--- | :--- | :--- |
| 0 | 合意の結果を、この節に書く | なし |
| 1 | 並びの定義の表と、判定の関数、CSS の問い合わせのフック（(g)・(h)） | なし |
| 2 | 置き場所に名前を付け、描き直さないための包みを入れる（(a)・(f)）。縦に積む並びの指定は、変えない | なし |
| 3 | 1 画面の枠（3 列）: ページの入れ物、上の細い行、格子と区画、区画の中の切り替え、フォーカス（(b)・(c)・(d)）。初めに、(j) の 1 つ目を実際のブラウザで確かめる | 幅 1536 px 以上・高さ 800 px 以上で、1 画面になる |
| 4 | パネルの高さを区画に合わせる、解説と、検索・Watchpoint の上限（(e)） | 区画いっぱいに広がる |
| 5 | 2 列の形（(d)） | 幅 1280〜1535 px でも、1 画面になる |
| 6 | 仕上げ: 実際のブラウザ（SU2-4）、4 MHz、測った値と記録。答えによっては、README | なし |

* ステップ 3 の後から、広い画面の見た目が変わる。ステップ 3〜5 は、続けて入れてから公開する（途中のコミットは、push しない）。
* 版は、すべてのステップと、Codex のレビューへの対応の後で、利用者の指示を受けて 1.9.0 にする。

### SU2-6. 確認事項

1. **1 画面の並びを使う画面の大きさ**
   * 案 A（勧める）: 幅 1280 px 以上で、高さ 800 px 以上。幅 1536 px 以上は 3 列、1280〜1535 px は 2 列（(d)）。13〜14 型のノートの多く（幅 1470〜1512、見える高さ 830〜860 前後）が、2 列に入る。
   * 案 B: 幅 1536 px 以上で、高さ 800 px 以上だけ（3 列だけ。ステップ 5 を作らない）。確かめる組み合わせは減るが、ノートの多くは、縦に積む並びのまま。
   * 高さの境目 800 px は、使える高さが約 566 px になる所（ターミナルが 12 行前後）。これより低いと、今の縦に積む並びのほうが見やすいと考えた。
   * **答え**（2026-12-19）: 案 A。
2. **3 列の形の、区画の割り当て**
   * 案 A（勧める）: (d) の図のとおり。逆アセンブルとスタックを、いつも見えるようにする。ソース・ターミナル・メモリは、切り替えて見る。
   * 案 B: 中の列を、逆アセンブルだけにする（高さいっぱい。26 行前後）。スタックとデバイスは、左の列の切り替えに入れる。
   * **答え**（2026-12-19）: 案 A。
3. **検索の欄と Watchpoint の一覧を、開いたとき**
   * 案 A（勧める）: 上の細い行の下に伸びる。高さに上限（176 px）を付け、中でスクロールする。開いているあいだ、下の区画は、そのぶん低くなる（上限まで）。
   * 案 B: 区画の上に重ねて出す（区画の高さは変わらないが、開いているあいだ、下が隠れる）。
   * 案 C: 左の列の切り替えに「検索とウォッチポイント」を足す（開閉のボタンを、部品の外へ移す作り替えが要る）。
   * **答え**（2026-12-19）: 案 A。
4. **区画の中の切り替えと、足す文言**
   * 案 A（勧める）: 切り替えを使う（(b)）。名前は、パネルの今の見出し。**文言を 2 つ足す**: LED・DIP スイッチ・7 セグメントをまとめた名前（「デバイス」/ "Devices"）と、切り替えの行の、読み上げのための名前（「パネルの切り替え」/ "Panels"）。今ある文言は、変えない。
   * 案 B: 切り替えを使わず、1 つの区画に縦に並べて、区画の中でスクロールする（文言は足さない）。左の区画の中で、ソースからターミナルへスクロールすることになり、1 画面に収める効き目は小さい。
   * **答え**（2026-12-19）: 案 A。
5. **パネルの高さを区画に合わせる（(e)）**
   * 案 A（勧める）: 合わせる（ソース・逆アセンブル・ターミナル・メモリの、枠の高さの指定に手を入れる。1 画面の並びのときだけ）。
   * 案 B: 今の高さのまま。区画が余るか、区画とパネルで二重にスクロールする。
   * **答え**（2026-12-19）: 案 A。
6. **解説の図を開いたときの高さ**
   * 案 A（勧める）: 解説の区画に上限（区画全体の 45%）を付け、越えたら解説の中でスクロールする。
   * 案 B: 上限を付けない（図を開くと、下の区画が 100 px ほどまで縮む）。
   * **答え**（2026-12-19）: 案 A。
7. **並びを選ぶ操作**
   * 案 A（勧める）: Stage UI-2 では付けない（要件のとおり。広い画面では、いつも 1 画面の並び。縦に積む並びを選べるのは Stage UI-3）。v1.9.0 から v1.10.0 までのあいだ、広い画面で縦に積む並びを見るには、ウィンドウを小さくする。
   * 案 B: 「縦に積む並びへ戻す」切り替えだけを、先に付ける（文言が要る。覚えない）。
   * **答え**（2026-12-19）: 案 A。
8. **README**
   * 案 A（勧める）: 英・日の README の「特徴」の近くに、1 画面の並びと、切り替わる画面の大きさを、短く足す（見た目が大きく変わるので）。Stage UI の「`src/ui/` に閉じた変更」の外になるが、説明だけ。
   * 案 B: 変えない（リリースの文にだけ書く）。
   * **答え**（2026-12-19）: 案 A。

### SU2-7. 実装の記録

**ステップ 1（並びの定義の表、判定、CSS の問い合わせのフック）**

| ファイル | 内容 |
| :--- | :--- |
| `src/ui/model/layout.ts`（新規） | 置き場所（10 種。モードごとに 9 つ）、区画、形、並びの型。デバッグ用の並びの表 `DEBUG_LAYOUT`（3 列の `wide` と、2 列の `medium`）。画面の大きさから形を選ぶ `chooseShape`、CSS の問い合わせの文を作る `shapeQuery`、区画の中で選ばれている置き場所 `activeSlot`、選んだことを入れる `selectSlot`、見えている置き場所 `visibleSlots`、置き場所の入っている区画 `regionOf`、表を確かめる `layoutProblems`。React も DOM も使わない |
| `src/ui/hooks/use-layout-shape.ts`（新規） | `useLayoutShape(layout)`。形ごとの条件を、ブラウザに問い合わせ、当てはまる初めの形を返す（無ければ、縦に積む並び）。条件が変わった知らせで、調べ直す。問い合わせの口が無ければ、縦に積む並び |
| `tests/ui/model/layout.test.ts`（新規、48 件） | 表の中身（形・列・行・区画・割り当て）、表を確かめる関数（抜け・重なり・格子の外・空・選ばれない形）、形を選ぶ境目（1279・1280・1535・1536 px、高さ 799・800 px、文字の大きさ 20 px）、区画の中の切り替え |
| `tests/ui/panels/layout-shape.test.tsx`（新規、9 件） | フック（問い合わせを偽る）。当てはまる形、知らせでの切り替え、同じ形なら描き直さない、外したら聞くのをやめる、StrictMode、問い合わせの口が無い環境 |

* **表の作り**: 区画は、格子の線の番号（列と行）で場所を持つ。3 列の形は、行を「解説の高さ｜残りの半分｜残りの半分」にして、左の列は「解説（1 行目）｜切り替えの区画（2〜3 行目）」、中の列は「逆アセンブル（1〜2 行目）｜スタック・デバイス（3 行目）」、右の列は、全部の行。逆アセンブルは、解説の高さのぶんだけ、下の区画より高くなる（SU2-3 (d) の「6 割と 4 割」は、解説が 150 px 前後のときの、おおよその割合）。
* **設計からの違い**: 区画の中の選択を「モードごとに覚える」のを、やめた（SU2-3 (b) を直した）。モードの切り替えは、今も画面を作り直す（前の画面の状態は持ち越さない）ので、選択だけを別に覚える作りは足さない。代わりに、形が変わったとき（3 列 ⇔ 2 列）に、見ていたものが残るようにした（利用者が選んだ置き場所の、新しい順の並びを 1 本持つ）。
* **確かめ**: 型検査・lint は通る。テストは 243 ファイル・9,923 件が通る（1 件を飛ばす。Stage UI-2 の前は 241 ファイル・9,866 件）。ビルド・`check:dist`・`build:mcp` は通る。まだ画面からは使っていないので、サイトのファイルは v1.8.0 と同じ（CSS `index-BYZNBgkx.css` 29.65 kB、JS `index-CTsN-oeo.js` 383.24 kB）。
* **変異チェック**（mut92）: 56 個を入れて、55 個を検出（形を選ぶ条件 6 個、表の値 11 個、問い合わせの文 2 個、区画の中の切り替え 10 個、表を確かめる関数 19 個、置き場所の一覧 1 個、フック 7 個）。残る 1 個は、入れ方の誤りで、動きが変わらない（フックが返す名前を、同じ文字列に作り直すだけ）。

**ステップ 2（置き場所に名前を付け、描き直さないための包みを入れる）**

| ファイル | 内容 |
| :--- | :--- |
| `src/ui/panels/Slot.tsx`（新規） | 置き場所の入れ物 `Slot`（`data-slot` に名前、縦に積む並びの指定を、そのまま受け取る）。中身を包む `SlotBody`（見えていないあいだは、親が描き直しても、中身を描き直さない）。並びの枠が置き場所に伝えることを入れる文脈 `SlotFrameContext`（今は、見えている置き場所の集まりだけ。値が無ければ、すべて見えている） |
| `src/ui/App.tsx`・`src/ui/CpmApp.tsx`・`src/ui/panels/BoardRows.tsx` | 9 つの置き場所を `Slot` にした。もとから入れ物のあった 6 つ（標準モードはソース・逆アセンブル・フラグとレジスタ、共通の段はターミナル・デバイス・メモリ・スタック。CP/M モードは逆アセンブル・フラグとレジスタ）は、入れ物を `Slot` に替えただけで、指定は同じ文字列。`<main>` の直接の中身だった 3 つ（解説、画面とキー / ディスク、CP/M モードのソースの案内）は、指定の無い入れ物を 1 つ足した |
| `tests/ui/panels/slots.test.tsx`（新規、16 件） | 包み（名前と指定、見えている・いない・変わった時の描き直し、作り直さないこと、中の状態と文脈は止めないこと）。画面（標準・CP/M で、置き場所の名前と順が表と同じ、指定・親・中のパネルが v1.8.0 のまま、`<main>` の中身） |
| `tests/ui/panels/explain-panel.test.tsx` | 「解説は `<main>` の先頭」の確かめを、足した入れ物に合わせた（`<main>` の初めの中身が、解説の置き場所で、その中身が解説の帯だけ） |

* **縦に積む並びは、変えていない**: もとからあった指定は、1 文字も変えていない（テストが、置き場所と段の入れ物の指定を、v1.8.0 の文字列と比べる）。足した 3 つの入れ物は、指定を持たない `div`。`<main>` は縦に並べる入れ物なので、その直接の中身は、どれも横いっぱいに伸びる。入れ物を 1 つはさんでも、中のパネルの幅と高さは変わらない（実際のブラウザでの大きさの確かめは、ステップ 3 の初めに、気がかり（SU2-3 (j)）と一緒に行う）。
* **描き直さない包みの決まり**: 「次に描くときに、見えていないなら、描き直さない」だけ。見えているあいだは、今までどおり、親と一緒に毎回描き直す（止めるものを増やさない）。見えなくなる時の中身も描かない（前に描いたままにする）。初めの 1 回は、見えていなくても描く。中のパネルが自分で持つ状態の変化と、文脈（言語）の変化は、止まらない。
* **このステップでは、まだ何も止まらない**: 並びの枠（文脈に値を入れるもの）は、ステップ 3 で作る。今は値が無いので、どの画面の大きさでも、すべての置き場所が、今までどおり描き直される。
* **既存のテストの直し 1 件**: 上の表の `explain-panel.test.tsx`。確かめていること（解説が、実行の操作の下・ソースの上にある）は同じ。
* **確かめ**: 型検査・lint は通る。テストは 244 ファイル・9,939 件が通る（1 件を飛ばす。ステップ 1 から 16 件増）。ビルド・`check:dist`・`build:mcp` は通る。CSS は `index-BYZNBgkx.css` 29.65 kB のまま（指定を足していない）。JS は `index-DUUDyNQk.js` 383.80 kB（ステップ 1 の画面は 383.24 kB。包みのぶん）。`cpm-DBdWaplq.js` は同じ。
* **変異チェック**（mut93）: 42 個を入れて、42 個を検出（描き直さない条件 6 個、見えているかの判定 4 個、入れ物の属性 4 個、中身の扱い 2 個、置き場所の名前と指定 26 個）。

**ステップ 3（1 画面の枠: 3 列の形）**

| ファイル | 内容 |
| :--- | :--- |
| `src/ui/hooks/use-layout-frame.ts`（新規） | `useLayoutFrame(mode)`。今の形（ステップ 3 では、3 列の形だけを使う）、区画の中で選んだ置き場所（新しい順の 1 本の並び）、置き場所ごとの置き方、選ぶ操作を、1 つの「枠」にして返す。縦に積む並びなら `undefined`。形が変わる時に、フォーカスのある置き場所を選ぶ |
| `src/ui/model/layout.ts` | 置き場所ごとの置き方 `placeSlots`（区画、切り替えて見るか、選ばれているか、区画の初めか）、格子の場所の値 `gridLines`、切り替えの行のキー `tabKeyTarget` |
| `src/ui/panels/Slot.tsx` | ページの入れ物 `BoardPage`、`<main>` の `BoardMain`、段の入れ物 `SlotRow`、置き場所 `Slot`（1 画面の並びでの置き方）、切り替えの行 `SlotTabs`、1 画面の並びかを返す `useOneScreen` |
| `src/ui/App.tsx`・`src/ui/CpmApp.tsx`・`src/ui/panels/BoardRows.tsx` | ページの入れ物・`<main>`・段の入れ物を、上の部品に替えた（縦に積む並びの指定は、同じ文字列）。フラグとレジスタ、デバイスの置き場所には、1 画面の並びでの、中の並べ方を渡す |
| `src/ui/panels/ControlPanel.tsx`・`HistorySearchBar.tsx`・`WatchpointList.tsx` | 1 画面の並びでは、流れる部分を、細い 1 行にする（同じ部品のまま、指定だけを替える） |
| `src/ui/hooks/use-scroll-padding.ts` | 入れるかどうかの引数を足した。1 画面の並びでは、余白を入れず、見張りもしない |
| `src/ui/i18n/en.ts`・`ja.ts` | 文言を 2 つ足した（確認事項 4）: `layout.devices`（「デバイス」/ "Devices"）、`layout.tabs`（「パネルの切り替え」/ "Panels"） |
| `tests/helpers/fake-media.ts`（新規） | ブラウザへの問い合わせを偽る、テストの道具（答えの変わった問い合わせにだけ、知らせる） |
| `tests/ui/panels/layout-frame.test.tsx`（新規、42 件） | 枠の指定と属性（標準・CP/M）、切り替えの行（役割・印・文・キー）、並びが切り替わっても部品が同じこと、パネルの状態が残ること、フォーカス、描き直さないこと、上の細い行 |
| `tests/ui/model/layout.test.ts`（+10 件）・`scroll-padding.test.tsx`（+4 件）・`theme.test.ts`（+2 件）・`slots.test.tsx` | 置き方・格子の値・キー。1 画面の並びでの余白。クラスの指定のテンプレート（下の「見つけた不具合」）。ステップ 2 のテストは、枠の作りに合わせて、枠の渡し方だけを直した |

* **枠の指定**（1 画面の並びのとき）: ページの入れ物は、画面の高さ（動的な表示領域の高さ）にして、はみ出しを切る。`<main>` は、残りの高さを取る格子で、列と行は、表の値を、要素の `style` に入れる。段の入れ物は、箱を作らない。置き場所は、最小の幅と高さを 0 にして、はみ出したら、置き場所の中でスクロールする。格子の中の場所（列と行の線の番号）は、要素の `style` に入れる（縦に積む並びの、幅ごとの場所の指定より強い）。縦に積む並びの指定は、1 画面の並びのあいだ、付けない（最小の高さの指定などが、残らないように）。フラグとレジスタ、デバイスの置き場所は、中のパネルを縦に並べる指定だけを、別に受け取る。
* **切り替えの行**: 区画に置き場所が 2 つ以上あるとき、その区画の上の端に出す（高さ 2rem）。その区画の置き場所は、行とすき間のぶん（2.5rem）、上を空ける（行が、中身の上に重なることは無い）。文書の中では、**画面の部品の順で、区画の初めの置き場所のすぐ前**に置く（キーボードで進むと、切り替えの行、その次に区画の中身、の順になる。3 列の形では、左の区画の行はソースの前、中の列の下の区画の行はデバイスの前）。役割は、タブの並び・タブ・タブの中身。フォーカスが入るのは、選ばれているボタンだけで、左右の矢印（端では、反対の端へ回る）・`Home`・`End` で、選ぶものとフォーカスが移る（修飾キーを押しているときは、何もしない）。入りきらなければ、行の中で横にスクロールする。
* **選ばれていない置き場所**: 同じ区画に重ねたまま、見えなくする指定と、`inert` を付ける（場所の大きさは持ったまま。押せない・フォーカスが入らない・読み上げない・ページ内の検索に当たらない）。中身は、ステップ 2 の包みが、描き直さない。
* **フォーカス**: 形が変わる描画の中で、まだ画面が前の形のうちに、フォーカスの場所を見て、その置き場所を、選んだ並びの先頭に入れる（画面を書き換えた後では、見えなくなった置き場所から、フォーカスが外れているため）。切り替えのボタンにフォーカスがあったときは、新しい形の、同じ置き場所のボタンへ移す（3 列 ⇔ 2 列で働く。ステップ 5 で確かめた。**新しい形にボタンが無い置き場所（逆アセンブル）では、フォーカスが外れていた**。初回レビューへの対応で、置き場所そのものへ移すようにした。SU2-8）。**縦に積む並びになった時は、ボタンが無くなるので、フォーカスは外れる**（知っている限界）。
* **上の細い行**: 流れる部分を、3 列の格子にする（「検索」のボタン｜Watchpoint の開閉のボタン｜状態・累計・実測の速度）。Watchpoint の一覧の入れ物は、箱を作らない（開閉のボタンと一覧が、じかに格子に入る）。開いた検索の欄と Watchpoint の一覧は、横いっぱいの行として、下に入る（検索の欄が上。文書の中の順のまま）。高さは、閉じていて 43 px、Watchpoint の一覧を開いて 127 px（0 件）、両方を開いて 207 px（幅 1680。縦に積む並びは、119・203・287 px で、v1.8.0 と同じ）。高さの上限は、ステップ 4。
* **気がかり（SU2-3 (j)）を、実際のブラウザ（macOS の Chrome、1680 × 943）で確かめた**:
  * 見えなくした置き場所の中の、スクロールの位置（エディタ、メモリの表）と、エディタのカーソルは、切り替えて戻しても残る。パネルの要素も同じもの。置き方は、変えなくてよい。
  * 幅を 1500 px にすると縦に積む並びになり（ページの高さ 2,343 px。v1.8.0 と同じ）、1680 px に戻すと 1 画面になる。高さ 790 px でも縦に積む並び（2,135 px。v1.8.0 と同じ）。そのあいだ、メモリの表のスクロールの位置と、番地の欄のフォーカスが残る。縦に積む並びでターミナルにフォーカスを置いて 1 画面にすると、ターミナルが選ばれていて、フォーカスも残る。ページのスクロールの余白は、1 画面のあいだ、入らない。
  * 読み上げの木（操作できるものの一覧）には、選ばれていない置き場所の中身が出ない。切り替えのボタンは、タブとして出る。
  * 大きさ（標準モード、1680 × 943）: `<main>` は 1656 × 711（上の部分は 220 px まで）。解説 656 × 83。左の区画 656 × 576（切り替えの行 32 を含めて 616）。逆アセンブル 352 × 397。中の列の下の区画 352 × 262（同じく 302）。フラグとレジスタ 624 × 711。ページは、スクロールしない（文書の高さ = 画面の高さ）。高さ 800 px では、`<main>` は 568 px。
* **見つけた不具合（直した）**: クラスの指定を、テンプレートの中で、名前のすぐ後ろに `${…}` を付けて書くと（「…の余白の指定`${`条件…」の形）、Tailwind が、その名前を拾えず、CSS に出ない。検索の欄と Watchpoint の一覧の、内側の余白が消えていた（ビルドした CSS に、ソースから拾われるはずの指定が無いことで気づいた。同じ文字列が、テストのファイルにあると、そこから拾われて、隠れる）。指定を定数に分けて直し、同じ書き方を見つけるテストを、`theme.test.ts` に足した。ビルドした CSS が、新しいテストのファイルの有無で変わらないことも、比べて確かめた。
* **知っている限界**: (1) 切り替えのボタンにフォーカスがあるまま、縦に積む並びになると、フォーカスが外れる（上）。(2) 切り替えの行と、その区画の中身は、文書の中で隣り合わないことがある（左の区画でメモリを選んでいると、切り替えの行の次に、逆アセンブル、フラグとレジスタ…と進み、その後でメモリに入る。部品を作り直さないために、文書の中の順は変えない）。(3) 2 つの切り替えの行は、読み上げの名前が同じ（「パネルの切り替え」）。(4) このステップでは、パネルの高さは今のまま（区画より高ければ、区画の中でスクロールする。合わせるのは、ステップ 4）。
* **確かめ**: 型検査・lint は通る。テストは 245 ファイル・9,997 件が通る（1 件を飛ばす。ステップ 2 から 58 件増）。ビルド・`check:dist`・`build:mcp` は通る。CSS は `index-DV39xXOs.css` 30.28 kB（v1.8.0 は 29.65 kB。枠と切り替えの行の指定のぶん）、JS は `index-DJ33vRDY.js` 390.22 kB（ステップ 2 は 383.80 kB）。`cpm-DBdWaplq.js` は同じ。
* **変異チェック**（mut94・mut95）: 142 個を入れて、138 個を検出。残った 4 個のうち、2 個はテストを足して検出（フォーカスのある置き場所を、選んだ並びの先頭に入れること。そのモードにだけある置き場所の名前）。1 個は、使っていない既定の値だったので、引数を必ず渡す形にして無くした。**残る 1 個**は、切り替えのボタンのフォーカスを移す処理（3 列の形だけでは、通らない。ステップ 5 でテストする）。

**ステップ 4（パネルの高さを区画に合わせる、解説と、検索・Watchpoint の上限）**

| ファイル | 内容 |
| :--- | :--- |
| `src/ui/panels/TerminalPanel.tsx`・`MemoryPanel.tsx` | 1 画面の並びのあいだ、パネルを、置かれた場所の高さいっぱいに広げ、行を出す枠が、残りの高さを取る（縦に積む並びの、枠の決まった高さは、そのまま） |
| `src/ui/panels/SourcePanel.tsx`・`DisassemblyPanel.tsx` | 1 画面の並びのあいだ、エディタの枠・行を出す枠の、最小の高さを小さくする（パネルは、もとから、高さいっぱいに広がる） |
| `src/ui/model/layout.ts` | 解説の行の高さを、「中身の高さ。ただし、区画全体の 45% まで」にした（3 列の形・2 列の形） |
| `src/ui/panels/ControlPanel.tsx`・`HistorySearchBar.tsx`・`WatchpointList.tsx`・`Slot.tsx` | 上の細い行の、下に伸びる高さの上限 |
| `tests/ui/panels/layout-frame.test.tsx`（+6 件）・`tests/ui/model/layout.test.ts` | パネルの枠の指定（縦に積む並びは今までのまま、1 画面の並びは区画に合わせる、切り替わっても要素は同じ）。行の割合と、上限の指定 |

* **区画に合わせるパネル**: ソース・逆アセンブル・ターミナル・メモリ。行を出す枠は、区画が低くても、10rem（160 px）の高さを保つ（それでも入らなければ、置き場所の中でスクロールする）。3 つの一覧（逆アセンブル・メモリ・ターミナル）は、枠の高さを測って見える行だけを描く今の作りが、そのまま働く。フラグとレジスタ・スタック・デバイス・画面とキー・ディスクは、中身の高さのまま（設計のとおり）。
* **解説の上限**: 行の高さを、格子の「中身に合わせる。ただし、決めた値まで」の指定（上限は、`<main>` の高さの 45%）にした。解説の置き場所は、はみ出したぶんを、中でスクロールする。置き場所ではなく、行の高さで決めるのは、置き場所の高さの割合が、行そのものの高さを基準にして、上限にならないため。
* **検索・Watchpoint の上限**: 上の細い行の全体に、高さの上限（13.75rem = 220 px。1 行目の 43 px を除いて、下に伸びるのは 177 px まで）を付けた。1 行目は中身の高さのまま、下の行は、上限を越えるぶんだけ縮む。開いた検索の欄と Watchpoint の一覧は、行の高さいっぱいに伸び縮みし、はみ出したぶんを、中でスクロールする。**初めに書いた形では、効かなかった**: 行は縮むが、中身が行に合わせて縮まず、下の区画の上にはみ出した（細い行が、中身を縦の中央にそろえる指定のため。実際のブラウザで、Watchpoint を 8 件足して気づいた）。行に合わせて伸び縮みする指定を足して直した。
* **実際のブラウザ**（macOS の Chrome、標準モード）で測った大きさ（px）:

| 画面 | `<main>` | ソース（エディタ） | 逆アセンブル（一覧） | ターミナル（画面） | メモリ（表） | フラグとレジスタ | スタックの区画 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1680 × 943 | 711 | 576（477。22 行） | 397（334。13 行） | 576（412。20 行） | 576（391。16 行） | 711（中身 701。スクロールなし） | 262（中身 437。スクロール） |
| 1680 × 800 | 568 | 433（334。15 行） | 326（263。10 行） | 433（269。13 行） | 433（248。10 行） | 568（スクロール 133） | 191 |

  * 4 つのパネルは、どれも、置き場所からはみ出さない（二重にスクロールしない）。ページは、スクロールしない。
  * 解説: 3 命令を Step して、図を開いた状態（中身 396 px）で、高さは 320 px（711 の 45%）。残りは、解説の中でスクロールする。このとき、ソースの区画は 339 px、逆アセンブルは 515 px、スタックの区画は 144 px。
  * Watchpoint を 8 件足すと、細い行は 133 → 163 → 193 → 220 px で止まり（一覧は 169 px で、中でスクロール）、`<main>` は 397 px から始まる。検索の欄も開くと、検索の欄は 72 px のまま、一覧が 89 px に縮む（細い行は 220 px のまま）。
* **確かめ**: 型検査・lint は通る。テストは 245 ファイル・10,003 件が通る（1 件を飛ばす。ステップ 3 から 6 件増）。ビルド・`check:dist`・`build:mcp` は通る。CSS は `index-O2d3C1zO.css` 30.51 kB（ステップ 3 は 30.28 kB）、JS は `index-4RYqz9q7.js` 390.75 kB。`cpm-DBdWaplq.js` は同じ。CSS は、新しいテストのファイルを外してビルドしても、同じ（指定が、テストの文字列から拾われていない）。
* **変異チェック**（mut96）: 35 個を入れて、35 個を検出（解説の行 4 個、上の細い行の上限 6 個、ターミナル 10 個、メモリ 7 個、ソース 4 個、逆アセンブル 4 個）。

**ステップ 5（2 列の形）**

| ファイル | 内容 |
| :--- | :--- |
| `src/ui/hooks/use-layout-frame.ts` | 使う形を、表のすべて（3 列の形と、2 列の形）にした。ステップ 3 の「3 列の形だけ」の絞り込みを外した |
| `tests/ui/panels/layout-frame.test.tsx`（+12 件）・`scroll-padding.test.tsx`（+2 件） | 2 列の形（格子、区画への割り当て、7 つの置き場所の切り替えの行、見えていない逆アセンブルを描き直さないこと）。3 列 ⇔ 2 列（部品が同じ、選んだものが残る、フォーカスのある置き場所を選ぶ、切り替えのボタンのフォーカスが移る）。2 列の形でも、ページのスクロールの余白を入れないこと |

* **コードの変更は、絞り込みを外しただけ**: 枠・置き場所・切り替えの行は、ステップ 3 で、表から作る形にしてあるので、2 列の形のための部品は足していない（並びを足すときは、表に足す、という要件のとおり）。
* **切り替えのボタンのフォーカス**（ステップ 3 で残した 1 個）: 3 列の形の、中の列の下の区画（スタック｜デバイス）のボタンにフォーカスがあるまま、2 列の形になると、左の区画の行の、同じ置き場所のボタンへ移る（逆の向きも）。左の区画の行は、どちらの形でも、ソースの置き場所の前に出すので、同じ要素のまま（フォーカスは、何もしなくても残る）。
* **実際のブラウザ**（macOS の Chrome、標準モード、日本語）で測った大きさ（px）:

| 画面 | `<main>` | 左の列の幅 | 切り替えの区画 | エディタ | ターミナルの画面 | メモリの表 | フラグとレジスタ |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1280 × 800 | 1256 × 568 | 620 | 620 × 433 | 334 | 269 | 248（横に 47 px スクロール） | 624 × 568（スクロール 133） |
| 1440 × 900 | 1416 × 668 | 780 | 780 × 533 | 434 | 369 | 348 | 624 × 668（スクロール 33） |

  * どの大きさでも、ページはスクロールしない。切り替えの行（7 つ）は、幅 620 px に、折り返しも横のスクロールも無しで入る（日本語）。スタックのパネル（437 px）は、高さ 800 の画面で、区画（433 px）から 4 px はみ出して、置き場所の中でスクロールする。
* **確かめ**: 型検査・lint は通る。テストは 245 ファイル・10,017 件が通る（1 件を飛ばす。ステップ 4 から 14 件増）。ビルド・`check:dist`・`build:mcp` は通る。CSS は `index-O2d3C1zO.css` 30.51 kB のまま、JS は `index-BRrm8tYV.js` 390.69 kB。`cpm-DBdWaplq.js` は同じ。
* **変異チェック**（mut97）: 14 個を入れて、14 個を検出（使う形 2 個、切り替えのボタンのフォーカス 5 個、形が変わったときの選択 2 個、切り替えの行の文 1 個、表の値 4 個）。ステップ 3 で残した 1 個も、検出する。

**ステップ 6（仕上げ）**

| ファイル | 内容 |
| :--- | :--- |
| `src/ui/panels/Slot.tsx` | 実際のブラウザで見つけた 2 つを直した。切り替えのボタンの左右の余白を 0.75rem から 0.5rem にし、切り替えの行のスクロールバーを出さない。ページの入れ物と置き場所を、中の要素の位置の基準にする |
| `tests/ui/panels/layout-frame.test.tsx` | 上の指定に合わせて、期待する値を直した（件数は同じ） |
| `README.md`・`README.ja.md` | 「特徴」に、1 画面の並びと、切り替わる画面の大きさを 1 項目ずつ足した（確認事項 8 の案 A） |

* **実際のブラウザで見つけて、直したこと**
  * **切り替えの行が、9 px はみ出す**: 幅 1280 px・英語・2 列の形で、7 つのボタンが、左の列（620 px）に入りきらず、行が横にスクロールし、スクロールバーが行の中に出た。ボタンの余白を狭くして、入るようにした（直した後は、60 通りのすべてで、はみ出しは 0）。文字を大きくしたときなど、それでも入りきらない場合は、行が横にスクロールする。そのとき、行の高さが変わらないように、スクロールバーは出さない（フォーカスの移ったボタンは、ブラウザが、見える所までスクロールする）。
  * **ページが、スクロールできるようになる**: CP/M モード・3 列の形・高さ 943 px で、実行した後、文書の高さが 1,077 px になり、ページをスクロールできた（1 画面の並びの要件に反する）。スタックのパネルの中の、読み上げ専用の文（場所を決めて置く要素）が、置き場所のスクロールの中に入らず、パネルの中の元の高さの所（画面の下の外）に置かれて、文書を伸ばしていた。置き場所と、ページの入れ物を、位置の基準にして、置き場所のスクロール・ページの入れ物の切り取りの中に入れた。**happy-dom では、配置を計算しないので、この不具合は、テストでは見つからない**（テストは、指定の文字列だけを見る）。置き場所の中に、場所を決めて置く要素を足すときは、実際のブラウザで、文書の高さを見る。
* **実際のブラウザ**（macOS の Chrome。ウィンドウの大きさは変えず、同じページの中の、大きさを決めた枠で測った）
  * **60 通り**（幅 1280・1440・1536・1680・1920 × 高さ 800・943・1080 × 標準・CP/M × 日本語・英語）: どれも、ページはスクロールしない。置き場所は、すべて `<main>` の中に収まる。区画に合わせる 4 つのパネル（ソース・逆アセンブル・ターミナル・メモリ）は、置き場所からはみ出さない。幅 1280・1440 は 2 列の形、1536 以上は 3 列の形。
  * **区画が低いとき**（SU2-3 (j) の 3 つ目）: 3 命令を Step し、解説の図を開き、検索の欄と Watchpoint の一覧を開き、区画の中の置き場所を、すべて 1 回ずつ選ぶ。30 通り（5 つの幅 × 3 つの高さ × 標準の日本語・CP/M の英語）で、文書のはみ出しは 0 px、スクロールの指示を出しても、ページは動かない。`<main>` は、上から 383〜384 px の所から始まり、解説の高さは、画面の高さ 800・943・1080 px で、182・246・308 px（`<main>` の 45%）。
  * **形の切り替え**: 3 列 ⇔ 2 列 ⇔ 縦に積む並びで、パネルの要素は同じもの。エディタとメモリの表のスクロールの位置、エディタのカーソル、フォーカスが残る（ステップ 3・5 の記録）。
  * **連続実行**: 100 命令/秒で走らせて、実行中の行は、逆アセンブルの一覧の、見える範囲に居つづける（12 回見て、12 回）。見えていないデバイスのパネルは、描き直されず、選ぶと、その時の値になる。走らせたまま、3 列 → 2 列 → 縦に積む並び → 3 列と変えても、実行は続き、要素は同じ。
  * **4 MHz**: 状態の行の表示は、標準モードで「329 k inst/s · 4 MHz」、CP/M モードで「400 k · 4 MHz」。3 列・2 列・縦に積む並びで、同じ。
  * **縦に積む並び**: ページの高さは、v1.8.0 と同じ（SU2-2 の値。標準モード 2,749・2,343・2,135 px、CP/M モード 2,948・2,467・2,429 px）。上の流れる部分の高さも同じ（閉じた状態 119 px、検索の欄か Watchpoint の一覧を開くと 203 px、両方で 287 px）。
* **知っている限界**（ステップ 3 の記録に書いたものを含む）
  * 縦に積む並びになった時、切り替えのボタンにあったフォーカスは、外れる（ボタンが無くなる）。
  * 区画には、最小の高さを決めていない。画面が低く、上の部分を大きく開くと、区画は低くなり、中でスクロールする（ページは、スクロールしない）。
  * 2 列の形では、逆アセンブルとソースを、同時には見られない（どちらも、左の区画の切り替えの中）。
  * 区画の中の選択は、モードを切り替えるか、ページを読み直すと、始めの選択に戻る（覚えるのは Stage UI-3）。
* **確かめていないこと**: Safari・Firefox・Windows。ウィンドウそのものの大きさを変える操作（枠の大きさを変えて確かめた）。読み上げソフトでの実際の読み上げ（読み上げの木の中身は、ステップ 3 で確かめた）。ブラウザの文字の大きさを変えたとき（境目の計算は、テストで確かめた）。
* **確かめ**: 型検査・lint は通る。テストは 245 ファイル・10,017 件が通る（1 件を飛ばす。件数はステップ 5 と同じ）。ビルド・`check:dist`・`build:mcp` は通る。CSS は `index-w3lCK7Ah.css` 30.56 kB（ステップ 5 は 30.51 kB。足したクラスは、位置の基準・スクロールバーを出さない指定）、JS は `index-DCMU38YH.js` 390.73 kB。`cpm-DBdWaplq.js` は同じ。CSS は、新しいテストのファイルを外してビルドしても、同じ。README と、この記録を足した後も、CSS は同じ。
* **変異チェック**（mut98）: 8 個を入れて、8 個を検出（位置の基準 3 個、スクロールバー 2 個、ボタンの余白 2 個、縦に積む並びのページの入れ物 1 個）。
* **Stage UI-2 の変異チェックのまとめ**（mut92〜mut98。ステップごとの数は、各ステップの記録）: 今のテストが検出しないのは、ステップ 1 の 1 個（入れ方の誤りで、動きが変わらない）だけ。ステップ 3 で残った 4 個は、テストを足して検出するもの 3 個（うち 1 個はステップ 5）と、コードを変えて無くしたもの 1 個（使っていない既定の値）。

### SU2-8. Codex のレビューへの対応

**初回レビュー**（2026-12-19。HEAD `db9c020`、対象は `2db964a..db9c020` の 8 コミット。3 つの単位: 1 = 並びの表・形の判定・枠のフック、2 = 置き場所・枠の部品・区画の中の切り替え、3 = 上の細い行・パネルの高さ・スクロールの余白のフック・CSS・README）

指摘は、重なりを除いて 11 件（Critical 0）。どれも、コードを読んで確かめてから扱った。#1 の逆アセンブルの分は、確かめている途中で見つけた、同じ形の不具合。確認事項 2 件の答えは、どちらも勧める案（利用者の答え、2026-12-19）。

| # | 指摘 | 中身 | 対応 |
| :--- | :--- | :--- | :--- |
| 1 | 単位 3 の M-1（＋逆アセンブル） | メモリの表の高さが変わると（解説の図・検索の欄を開く、形が変わる）、番地の欄で移った場所から、直前の命令が読み書きした場所へ戻る。追いかけの処理が、高さが変わっただけでも走っていた（v1.8.0 は、枠の高さが決まっていたので、起きなかった）。逆アセンブルも同じで、手で動かした一覧が、実行中の行へ戻る | 直した（下の (a)。確認事項 1 の答え: 案 A） |
| 2 | 単位 1 の M-2、単位 2 の M-1 | 2 列の形で「逆アセンブル」のボタンにフォーカスがあるまま 3 列の形になると、フォーカスが外れる（3 列の形には、逆アセンブルのボタンが無い） | 直した（下の (b)） |
| 3 | 単位 2 の M-2 | CP/M モードで、戻る前の確かめを出した後に、別のタブを選んでから「やめる」を押すと、フォーカスが外れる（戻し先の「標準モードへ戻る」のボタンが、見えていない置き場所の中にある）。縦に積む並びで確かめを出して、1 画面の並びになった時も同じ | 直した（下の (b)） |
| 4 | 単位 2 の M-3 | スタック、フラグとレジスタの置き場所に、キーボードで入れない。中に Tab で入るものが無いのに、1 画面の並びでは、置き場所がスクロールする（Chrome 130 以降と Firefox は、スクロールする箱を、自分で Tab の順に入れる。困るのは、主に Safari。確かめていない） | 直した（下の (b)。確認事項 2 の答え: 案 A） |
| 5 | 単位 1 の M-1 | 描き直しのたびに（連続実行中も）、画面の大きさの問い合わせを作り直していた。SU2-3 (g) とコメントに反する | 直した。問い合わせは、表から入れ物を作る時に、形ごとに 1 つ作り、同じ表のあいだの、ふつうの描き直しでは作り直さない。形の名前を調べるのは、作った時、聞き始める時、知らせを受けた時だけ。読む口は、覚えた名前を返すだけ。作ってから聞き始めるまでのあいだの変化も、聞き始める時に拾う（SU2-3 (g)。文は 1 回目と 2 回目の再レビューで直した） |
| 6 | 単位 1 の m-2、単位 2 の m-4、単位 3 の m-1 | README の「コードはいつも見える」「3 列ではスタックもいつも見える」は誤り（2 列の形では、ソースも逆アセンブルもタブの中。3 列の形では、スタックとデバイスを切り替える） | 英・日の文を直した |
| 7 | 単位 1 の m-1 | 初めの描画から、今の形で描くことを、テストが押さえていない | テストを足した（下の (c)） |
| 8 | 単位 2 の m-1 | 「部品が作り直されない」テストが、要素を `toEqual` で比べていた（Vitest は、DOM の要素どうしを中身で比べるので、同じ形の別の要素でも通る） | 1 つずつ `toBe` で比べるようにした |
| 9 | 単位 2 の m-2 | 見えていなかったパネルが「その時の値」になったかを、中身が変わったかでしか見ていない | LED の値と、次に実行する行の番地で見るようにした。見えていないあいだに何度も変わった時も見る |
| 10 | 単位 2 の m-3、単位 3 の m-3 | メモリの追いかけのチェックと、実際に表示している位置が残るかを、テストが見ていない（#1 があっても通る） | テストを足した（下の (c)） |
| 11 | 単位 3 の m-2 | ページのスクロールの余白のフックが、外す時に、ほかの所が入れた値まで消す | 見送り（取り込む基準の外）。今の `src/` には、ほかに、この値を入れる所が無い。指摘のもとになった「自分が入れた値だけを消す」という決まりは、記録に無い（レビューの依頼文に、誤って書いた） |

参考として挙がったもの（重要度なし）は、直していない: 同じ書き方を探すテスト（`theme.test.ts`）が、クラスの指定を書き始める行だけを見ること、表を確かめる関数が、形の名前の重なりと、線の番号の小数を見ないこと、テストの道具が、イベントの種類を見ないこと、ターミナルの末尾の追いかけ（Codex も確かめていない）。

**(a) 高さだけが変わったときの追いかけ（#1）**

* メモリ: 命令（直前の命令の結果）も、追いかけの設定も変わらず、枠の高さだけが変わったときは、**前の高さで、追いかける場所が見えていた時だけ**、見え続けるように動かす。見えていなければ（番地の欄やスクロールで、利用者が動かした）、動かさない。新しい命令、追いかけをオンにしたとき、初めに測ったときは、今までどおり。見えているのは、行の全体が枠の中に入っているとき（1 回目の再レビューの #2 で直した）。
* 逆アセンブル: 同じ決まり。次に実行する行（PC、プログラム、一覧の中の行の位置）が変わらず、枠の高さだけが変わったときは、前の高さで見えていた時だけ動かす。PC がプログラムの外にあって、一覧を PC から並べるとき（行の位置が変わらない）も、PC が変われば、今までどおり追いかける。
* 案 B（高さだけの変化では、動かさない）にしなかったのは、実行中の行が、枠が低くなって隠れたままになるため（要件の完了条件「実行中の行の追従表示が隠れない」）。

**(b) フォーカス（#2・#3・#4）**

* 1 画面の並びの置き場所は、フォーカスを受けられる（`tabIndex` が −1。Tab の順には入らない）。形が変わって、切り替えのボタンが無くなったとき（新しい形で、1 つだけの区画に入った）は、置き場所そのものへ移す。縦に積む並びでは、置き場所はフォーカスを受けられないので、今までどおり外れる（知っている限界）。
* 枠に「要素へフォーカスを戻す」操作（`focusInSlot`）を足した。要素が、見えていない置き場所の中にあれば、その置き場所を選んで、描いた後に移す。CP/M モードの、戻る前の確かめを、やめたときに使う（縦に積む並びでは、今までどおり、すぐに移す）。
* 中に Tab で入るものの無い置き場所（スタック、フラグとレジスタ）は、見えているあいだ、Tab の順に入る（`tabIndex` が 0。切り替えて見る区画のスタックは、タブの中身として。置き場所の `focusable` の指定）。ほかの置き場所には、ボタン・入力・エディタがある（過去の位置でボタンが止まる置き場所は、1 回目の再レビューの (d)）。
* 置き場所がフォーカスを受けられるので、1 画面の並びで、パネルの中のボタンなどの無い所を押すと、フォーカスは、ページではなく、その置き場所に入る（縁取りは出ない。形が変わる時に、その置き場所が選ばれたままになる）。

**(c) テスト**

| ファイル | 内容 |
| :--- | :--- |
| `tests/ui/panels/follow-on-resize.test.tsx`（新規、7 件） | 枠の高さ（`clientHeight`）を偽り、大きさの知らせを自分で送る。メモリ: 番地の欄で移った場所が、高さを変えても残る（次の命令では追いかける）。前の高さで見えていた場所は、低くなって隠れるなら動かす。新しい高さでも見えていれば動かさない。追いかけがオフなら動かさない。逆アセンブル: スクロールで動かした一覧が、高さを変えても戻らない（次の命令では追いかける）。前の高さで見えていた行は、隠れるなら動かす。一覧を PC から並べるときも、命令を進めれば追いかける |
| `tests/ui/panels/layout-frame.test.tsx`（60 → 67 件） | 置き場所の `tabIndex`（3 列の形のすべての置き場所、2 列の形、縦に積む並びでは付かない）。2 列の形の逆アセンブルのボタン → 3 列の形で、置き場所へ移り、後から奪い返さない。CP/M モードの、戻る前の確かめ（タブを替えてから、縦に積む並びから、ヘッダーのボタンから）。要素が同じかを `toBe` で。LED の値と次に実行する行の番地。メモリの追いかけのチェックが、見えていない・2 列・縦に積む並びを経ても残る |
| `tests/ui/panels/layout-shape.test.tsx`（9 → 14 件） | 初めの描画から今の形（3 通り。StrictMode で、画面に出した時の形をすべて見る）。親が描き直しても、問い合わせを作らず、答えも読まない。描いてから聞き始めるまでのあいだの変化を、取りこぼさない |
| `tests/ui/panels/slots.test.tsx` | 手で作る枠に、足した操作を入れた（件数は同じ） |

* **確かめ**: 型検査・lint は通る。テストは 246 ファイル・10,036 件が通る（1 件を飛ばす。ステップ 6 から 19 件増）。ビルド・`check:dist`・`build:mcp` は通る。CSS は `index-w3lCK7Ah.css` 30.56 kB のまま（クラスは足していない）、JS は `index-FxjzIoBw.js` 391.55 kB（ステップ 6 は 390.73 kB）。`cpm-DBdWaplq.js` は同じ。README と、この記録を足した後も、CSS は同じ。
* **変異チェック**（mut99）: 27 個を入れて、初めは 25 個を検出。残った 2 個（作ってから聞き始めるまでの変化を拾う処理、逆アセンブルの PC の比べ）は、テストを足して検出（最後の 2 件のテスト）。
* **実際のブラウザ**（macOS の Chrome。ステップ 6 と同じく、同じページの中の、大きさを決めた枠で）:
  * メモリ（CP/M モード、1680 × 943）: 9 回 Step して、スタックへの書き込みを追いかけた後、番地の欄で `8000` へ移る。検索の欄と Watchpoint の一覧を開いて（表の見えている高さ 350 → 186 px）、閉じても、位置は `8000` のまま（直す前は、書き込んだ場所へ戻っていた）。書き込んだ場所を、見えている 14 行の下から 2 行目に置いて、7 行の高さにすると、見えるように動いた。
  * 逆アセンブル（CP/M モード）: 一覧をいちばん下までスクロールして（実行中の行は見えない）、高さを変えても、位置はそのまま。次の Step で、実行中の行へ戻った。実行中の行が見えている時に低くしても、見えたまま。
  * フォーカス: 1440 × 900（2 列）で「逆アセンブル」のボタンにフォーカスを置いて、1680 × 943（3 列）にすると、逆アセンブルの置き場所にフォーカスが移った（縁取りが出る）。
  * スタックの置き場所: 見出しの文字を押すと、フォーカスは置き場所に入り、縁取りは出ない。Shift+Tab でスタックのボタン、Tab で置き場所に戻り（縁取りが出る）、↓ のキーで、置き場所の中がスクロールした（ページはスクロールしない）。
* **確かめていないこと**: CP/M モードの、戻る前の確かめを、やめたとき（ディスクに変更を作るのに、ファイルを選ぶ画面が要るので、テストだけ）。Safari・Firefox での Tab の順。

**1 回目の再レビュー**（2026-12-19。HEAD `aee7afc`、対象は `db9c020..aee7afc`。単位は初回と同じ 3 つ）

初回の 11 件の扱いは、3 つの単位とも、記録どおりで、元の問題は閉じていると判定された（#11 の見送りも妥当）。依頼文では、初回の依頼文の誤り（#11 のもとになった決まり）を訂正した。新しい指摘は 7 件（Critical 0・Major 2・Minor 5）。どれも、コードを読んで確かめてから扱った。確認事項 1 件の答えは、勧める案（利用者の答え、2026-12-19）。

| # | 指摘 | 中身 | 対応 |
| :--- | :--- | :--- | :--- |
| 1 | 単位 2 の M-1 | 履歴の過去を見ているあいだ、デバイスの置き場所に Tab で入れない（DIP スイッチが 8 個とも止まり、中に Tab で入るものが無くなる）。CP/M モードのディスクも、両方のドライブにファイルが無いと同じ。初回の (b) で「ほかの置き場所には、ボタンがある」としたのは、ボタンが止まる場合を見落としていた | 直した（下の (d)。確認事項の答え: 案 A） |
| 2 | 単位 3 の M-1 | メモリで、行の途中までスクロールしていると、下の端に 1 ピクセルしか見えていない行を、見えていると数える。そのため、高さを縮めても、追いかける場所が見えるように動かない（初回の (a) の決まりが、この場合に成り立たない）。数え方は Phase 2 からのもので、縦に積む並びの Step の追いかけでも起きていた | 直した。見えているかを、行の上と下の端と、見えている範囲とを、ピクセルで比べて決める（行の全体が入っているときだけ、見えている）。高さが測れないときは 16 行、1 行に満たない高さは 1 行とみなす（今までどおり）。スクロールの位置が行の高さの倍数のときは、今までと同じ答え。下の端が欠けた行を「見えている」としていた既存のテストの 1 か所を直した |
| 3 | 単位 1 の m-1 | 問い合わせを、作る時・聞き始める時・知らせの時に余計に作っても、テストが通る | テストを足した（StrictMode を使わずに描き、作った問い合わせが、知らせを何度受けても 2 つのまま） |
| 4 | 単位 1 の m-2 | コメントと SU2-3 (g)・#5 の「表ごとに 1 度だけ作る」「作った時と知らせの時だけ決め直す」が、作りと合わない（開発中の StrictMode では、入れ物を 2 度作る。聞き始める時にも調べる） | コメントと SU2-3 (g)・#5 の文を直した |
| 5 | 単位 2 の m-1 | 置き場所の `tabIndex` を、数で見ていた。happy-dom は、属性が無くても −1 を返すので、属性が抜けても通る | 属性の値で見るようにした |
| 6 | 単位 3 の m-1 | 逆アセンブルのテストが、スクロールの向きしか見ていない（1 ピクセルだけ動かしても通る） | 実行中の行の全体が見えていることを見るようにした |
| 7 | 単位 3 の m-2 | テストの偽の大きさの知らせが、見張る要素を覚えていない（パネルの見張りの登録を消しても通る） | 見張る要素を覚え、その要素の知らせだけを送るようにした |

**(d) 過去の位置で、中のボタンが止まる置き場所（#1）**

* デバイスの置き場所と、CP/M モードのディスクの置き場所は、過去の位置を見ているあいだ、見えていれば、Tab の順に入る（置き場所の `focusable` の指定を、過去の位置のときだけ付ける）。最新の位置へ戻れば、外れる。
* ディスクは、ファイルがあれば、ファイルごとの「保存」のボタンが過去の位置でも押せるが、そのときも入れる（止まる所が 1 つ増えるだけ）。ファイルが無い時だけ入れる案（案 B）は、ファイルの数をパネルの外でも数えることになるので、採らなかった。1 画面の並びの、すべての置き場所をいつも入れる案（案 C）は、止まる所が 8 つほど増えるので、採らなかった。
* ほかの置き場所は、過去の位置でも、中に Tab で入るものが残る（ソースのエディタ、逆アセンブルのブレークポイントのボタン、解説の開閉のボタン、ターミナルの「クリア」のボタン、メモリの番地の欄、画面とキーの領域、CP/M モードのソースの案内の戻るボタン）。

**(e) テスト**

| ファイル | 内容 |
| :--- | :--- |
| `tests/ui/model/memory-view.test.ts`（1 件増） | 下の端が欠けた行は、見えていない（行の途中までスクロールしたとき、ちょうど入るとき、1 ピクセル足りないとき、高さが測れないとき、1 行に満たない高さ） |
| `tests/ui/panels/follow-on-resize.test.tsx`（7 → 9 件） | 偽の大きさの知らせは、見張っている要素にだけ送る（見張っていなければ、テストが落ちる）。メモリ: 行の途中までスクロールしていて、縮めると上の 1 ピクセルだけが残るなら、動かす。前の高さで上の 1 ピクセルしか見えていなければ、動かさない。逆アセンブル: 実行中の行の全体が見えていること（一覧の中の位置も見る） |
| `tests/ui/panels/layout-frame.test.tsx`（67 → 71 件） | 置き場所の `tabindex` を、属性の値で見る。過去の位置（3 列と 2 列の形、両方のモード）: DIP スイッチが止まり、デバイス（CP/M モードではディスクも）が、見えているあいだ、Tab の順に入る。区画の切り替えのボタンを 1 つずつ押して、すべての置き場所の属性を見る。最新の位置では入らない。縦に積む並びでは、属性が無い |
| `tests/ui/panels/layout-shape.test.tsx`（14 → 15 件） | 作った問い合わせを、すべて数える |

* **確かめ**: 型検査・lint は通る。テストは 246 ファイル・10,044 件が通る（1 件を飛ばす。初回の対応から 8 件増）。ビルド・`check:dist`・`build:mcp` は通る。CSS は `index-w3lCK7Ah.css` 30.56 kB のまま、JS は `index-G7r6rRbV.js` 391.56 kB。`cpm-DBdWaplq.js` は同じ。
* **変異チェック**（mut100）: 17 個を入れて、17 個を検出（デバイスとディスクの指定を外す・いつも付ける、タブの中身の置き場所から属性を外す、問い合わせを余計に作る（2 通り）、見え方の判定を前の数え方に戻す・端の比べ方を変える（7 通り）、パネルの見張りの登録を消す（2 つ）、逆アセンブルを 1 ピクセルずつしか動かさない）。2 つは、落ちたテストの名前まで見て、確かめの誤りで落ちたこと（読み込みの誤りなどではないこと）を確かめた。
* **実際のブラウザ**（macOS の Chrome。同じページの中の、大きさを決めた枠で）:
  * 標準モード、1680 × 943（3 列）: 2 回 Step して 1 回戻り、デバイスを選ぶと、DIP スイッチは 8 個とも止まり、置き場所が Tab の順に入った。デバイスのボタンから Tab で置き場所に入り（縁取りが出る）、↓ のキーで、置き場所の中がスクロールした（449 px の中身を 242 px の高さで見ていて、200 px。ページはスクロールしない）。「最新へ」で、Tab の順から外れた。
  * CP/M モード、1680 × 943: 9 回 Step して追いかけた行（`0xF800`）の全体が見えたまま、行の途中（87,051 px）までスクロールした。検索の欄を開くと（表の見えている高さ 326 → 246 px。そのままなら、行の上の 1 ピクセルだけが残る）、その行の 2 行上をいちばん上にする位置（87,252 px）へ動いた。ただし、この条件では、前の数え方でも同じ位置へ動く（縮めた後の高さが行の倍数でないため、前の数え方でも、見えていないと数える）。前の数え方との違いは、2 回目の再レビューの確かめで見た（2 回目の再レビューで分かった、記録の誤り）。
* **確かめていないこと**: CP/M モードのディスクの置き場所への Tab（テストだけ）。Safari・Firefox。

**2 回目の再レビュー**（2026-12-19。HEAD `f261ebc`、対象は `aee7afc..f261ebc`。単位は初回と同じ 3 つ）

1 回目の再レビューの 7 件の扱いは、3 つの単位とも、記録どおりで、元の問題は閉じていると判定された。製品の動きの誤りと、直しによる回帰は無かった。新しい指摘は 5 件（Critical 0・Major 0・Minor 5）で、テストの穴が 3 件、コメントと記録のずれが 2 件。どれも、コードを読んで確かめてから扱った。製品のコードは、コメントのほかは変えていない。

| # | 指摘 | 中身 | 対応 |
| :--- | :--- | :--- | :--- |
| 1 | 単位 3 の m-1 | 1 回目の再レビューで足した、逆アセンブルのテストの「一覧の中の位置」が、区切りの行を数えていない（読み上げ用の行番号は、区切りの行を数えない）。`JP 0x8000` の場合、実行中の行は 3 行目（位置 2）なのに、位置 1 を見ていた。余白の取り方のおかげで、たまたま通っていた | 位置を、表の中の並びを上から数えて出す（前の空き行は、その高さの行数ぶん、区切りの行も 1 行）。`JP` の場合は、位置が 2 で、すぐ前が区切りの行であることも見る。前の空き行を数える場合のテストを足した |
| 2 | 単位 3 の m-2 | メモリのテストが、スクロールの位置と高さの、両方の端数が打ち消し合う場合を見ていない（高さを行の倍数に切り捨てる誤りを見逃す。実際のブラウザの高さも、行の倍数とは限らない） | ちょうど下の端に届く場合と、その前後（1 px、0.25 px）のテストを足した。表の最後の行も |
| 3 | 単位 2 の m-1 | 両方のドライブが空の場合（1 回目の再レビューの #1 の再現の手順）を、テストが通っていない（ファイルがある時だけ Tab の順に入れる、のような壊れ方を見逃す） | テストを足した（3 列と 2 列。見えていないあいだに過去へ移り、選ぶと入る。最新へ戻ると外れる） |
| 4 | 単位 3 の m-3 | 上の細い行のコメント（1 行目 2.75rem、下に伸びるのは 176 px）が、SU2-7 のステップ 4 で測った値（43 px、177 px）と違う。メモリ・逆アセンブル・テストのコメントが、高さだけが変わったときの決まりを SU2-7 としていた（決まりは SU2-8 (a)） | コメントを直した（クラスの指定は変えていない） |
| 5 | 単位 1 の m-1 | 「表が同じあいだ、描き直しても作り直さない」は言い切りすぎ（React が覚えた値を捨てた時、開発中の Fast Refresh などでは、作り直す） | コメントと SU2-3 (g)・初回の表の #5 の文を直した |

* **記録の誤り**: 1 回目の再レビューの、実際のブラウザでのメモリの確かめは、前の数え方との違いを示していなかった（その条件では、前の数え方でも同じ位置へ動く）。前の数え方が誤るのは、縮めた後の高さの端数より多く、行が見えている時（下の実際のブラウザの確かめ）。1 回目の記録に、その旨を書き足した。
* **テスト**: 合わせて 10 件増（`memory-view.test.ts` が 7 件、`follow-on-resize.test.tsx` が 9 → 10 件、`layout-frame.test.tsx` が 71 → 73 件）。
* **確かめ**: 型検査・lint は通る。テストは 246 ファイル・10,054 件が通る（1 件を飛ばす）。ビルド・`check:dist`・`build:mcp` は通る。CSS は `index-w3lCK7Ah.css` 30.56 kB、JS は `index-G7r6rRbV.js` 391.56 kB、`cpm-DBdWaplq.js` で、どれも 1 回目の再レビューへの対応と同じ（コメントだけの変更なので）。
* **変異チェック**（mut101）: 7 個を入れて、7 個を検出（見えている高さを行の倍数に切り捨てる・丸める・切り上げる、スクロールの位置を行の倍数に切り捨てる・丸める、ディスクの置き場所を、ファイルがある時だけ・無い時だけ Tab の順に入れる）。高さの切り捨てと、ファイルがある時だけの 2 つは、落ちたテストの名前まで見て、今回足したテストだけが落とすことを確かめた。
* **実際のブラウザ**（macOS の Chrome。CP/M モード、1680 × 943）: 9 回 Step して追いかけた行（`0xF800`）の全体が見えたまま、検索の欄を開くと（表の見えている高さ 326 → 246 px）その行の 10 px だけが残る位置（87,060 px）までスクロールした。前の数え方なら、この行を見えていると数えて動かさない（測った値から計算して確かめた）。検索の欄を開くと、その行の 2 行上をいちばん上にする位置（87,252 px）へ動き、行の全体が見えた。
* **確かめていないこと**: 1 回目の再レビューと同じ。

### SU2-9. v1.9.0

Codex の初回レビューと 2 回の再レビューへの対応の後、利用者が版を 1.9.0 にすることを決めた（2026-12-19。「版を 1.9.0 にして」。要件の Stage UI-2 の目標版）。

* `package.json`・`package-lock.json` の `version` を `1.9.0` にした（版を確かめるテストも）。画面の動きを足した版なので、2 つ目の数を上げた。MCP のサーバーが名乗る版（`serverInfo.version`）は、組み立てのときに `package.json` から入るので、組み立て直すと 1.9.0 になる（標準入出力の結合テストが確かめる）。
* v1.8.0 から変わること（どれも画面の作り。CPU・アセンブラ・解説・ディスク・MCP・OS は、変えていない。文言は 2 つ足した）:
  * **広くて高い画面では、全体を 1 画面に収める**: 既定の文字の大きさで、幅 1280 px 以上・高さ 800 px 以上のとき、ページはスクロールせず、パネルを区画に並べる（幅 1536 px から 3 列、それより狭ければ 2 列）。いつも見えるのは、実行の操作、解説、フラグとレジスタ。ソース・逆アセンブル・ターミナル・メモリ・スタックなどは、区画の上のタブで切り替える（3 列では、逆アセンブルはいつも見え、スタックとデバイスは自分の区画で切り替える）。標準モードと CP/M モードの両方。それより小さい画面は、v1.8.0 と同じ、縦に積む並び。
  * **上の細い行**: 「検索」のボタン、Watchpoint の開閉、状態の行を 1 行に並べる。開いた検索の欄と Watchpoint の一覧は、その下に伸び、上限を越えるぶんは、中でスクロールする。
  * **見えていないパネルは、描き直さない**（選ぶと、その時の値になる）。パネルの中の状態（メモリの番地、検索の欄、エディタ）は、並びが切り替わっても残る。
  * **キーボード**: タブの並びは、左右の矢印・Home・End で選ぶ。中に Tab で入るものの無い区画（フラグとレジスタ、スタック。過去の位置では、デバイスとディスクも）は、Tab で入って、矢印のキーでスクロールできる。並びが変わっても、フォーカスは失わない（縦に積む並びになる時の、切り替えのボタンを除く）。
  * **メモリと逆アセンブルの追いかけ**: 枠の高さだけが変わったときは、前の高さで見えていた時だけ動かす（番地の欄やスクロールで動かした場所から、戻らない）。メモリは、行の途中までスクロールしていて、下の端が欠けている行を、見えていないとして動かす（縦に積む並びでも）。
* 知られた限界（SU2-7 のステップ 3・6、SU2-8）: 縦に積む並びになる時、切り替えのボタンにあったフォーカスは外れる。切り替えの行と、その区画の中身は、文書の中で隣り合わないことがある。2 つの切り替えの行は、読み上げの名前が同じ。区画には、最小の高さを決めていない。2 列の形では、逆アセンブルとソースを同時には見られない。区画の中の選択は、モードの切り替え・ページの読み直しで、始めに戻る。並びを選ぶ操作と、選んだものを覚えることは、Stage UI-3。
* 注釈付きのタグ `v1.9.0` と、GitHub のリリースを作る。リリースの文は、前の版と同じく日本語と英語で書き、利用者が読んでから作る。push・タグ・リリースは、それぞれ利用者の承認の後。
* **公開**（2026-12-19）: 利用者の「push して」を受けて、`main` を push した（`2db964a..fac5516`。Stage UI-2 の要件と設計から版 1.9.0 までの 12 コミット）。push で走った `deploy.yml`（型検査・lint・テスト・ビルド・`dist` の確かめ・公開）は通り、公開したサイトは応答する。続けて、利用者がリリースの文（日本語と英語）を読んでから（「この文で作る」）、`fac5516` に注釈付きのタグ `v1.9.0` を付けて push し、リリース「v1.9.0 — 広い画面では、1 画面に収める」を作った（下書きでも、試しの版でもない。公開された文は、利用者が読んだ文と同じ。取り出して比べた）。タグの push では、ワークフローは走らない。
* 公開したサイトのファイル: 本体は `index-DzuqaNCr.js`（手元の普通のビルドは `index-G7r6rRbV.js`。名前が違うのは、基準のパスが本体に入るため。S3b-15）。手元で `VITE_BASE_PATH=/z80-lens/` を付けてビルドすると `index-DzuqaNCr.js` ができ、公開されたファイルとバイトまで同じだった（`index.html`・CSS・CP/M の部品も）。CSS は `index-w3lCK7Ah.css` で、手元と同じ名前。CP/M の部品は `cpm-DBdWaplq.js` で、v1.6.0 と同じ名前（OS と初期ディスクの中身を、変えていない）。公開したサイトを、実際のブラウザで開いての確かめは、していない。
* 手元で確かめたこと: 型検査・lint・ビルド・`check:dist`・`build:mcp` は問題なし。テストは 246 ファイルで、10,054 件が通り、1 件を飛ばす（大文字と小文字を区別するファイルシステムだけで走るもの。CI の Linux で走る）。実際のブラウザ（macOS の Chrome）では、ステップ 6 の組み合わせ（SU2-7）と、初回レビューと 2 回の再レビューへの対応（SU2-8）を、同じページの中の、大きさを決めた枠で確かめた。Safari・Windows・Firefox、ウィンドウそのものの大きさを変える操作、ブラウザの文字の大きさを変えたとき（境目の計算は、テストで確かめた）、読み上げソフトでの実際の読み上げは、確かめていない。

---

## Stage UI-3: 用途別の並びと、選んだ並びを覚えること

**状況: 実装完了・Codex の初回レビューと 2 回の再レビューに対応済み（2026-12-19。SU3-5 のステップ 0〜4 が完了。記録は SU3-7、レビューへの対応は SU3-8）。版は 1.10.0 で、v1.10.0 として公開した（SU3-9）。完了報告への Gemini の答え（2026-12-19）で、Stage UI を閉じた（SU3-10）。設計の合意は 2026-12-19（利用者が「Go」と答え、確認事項はすべて勧める案にした）。** 要件は、引き継ぎ `docs/gemini-handoff-ui2-done.md` への Gemini の答え（2026-12-19）。目標の版は v1.10.0。LrexOS の Phase 2 に入る前に、Z80 Lens の画面の改善（Stage UI）を、ここで閉じる（Gemini の答え）。

### SU3-0. 経緯と、Gemini の答え

* **Gemini の答え**（2026-12-19。Stage UI-2 の完了報告と、Stage UI-3 の前の確認への答え）:

| 問い | 答え |
| :--- | :--- |
| 要件の文と実装の違い 3 件（引き継ぎの 2 節） | すべて承認。要件書に反映する（区画の高さが変わっても、利用者が動かした位置を戻さないことは、Stage UI の共通の決まりにする） |
| 設計とレビューで決めた細部 10 件（3 節） | すべて承認。この設計書を正とし、要件書には重ねて書かない |
| 知っている限界 7 件（4 節） | 3（2 つの切り替えの行の、読み上げの名前が同じ）だけを Stage UI-3 で直す。ほかは受け入れる |
| いつも見えるもの（7 節の 1） | 勧めのとおり。実際の画面で測って、設計で決める |
| すべてのパネルを、どこかに置く（7 節の 2） | 勧めのとおり（表の決まりを保つ） |
| 選ぶ操作の場所（7 節の 3） | 勧めのとおり（題の部分の、モードと言語の切り替えの隣。入らない画面では縦に積み、選んだものは覚えたまま） |
| 覚えるもの（7 節の 4） | 勧めのとおり（モードごとの並びの名前だけ。タブの選択は覚えない） |
| 直す限界（7 節の 5） | 勧めのとおり（区画ごとに、読み上げの名前を付ける） |

* **要件書に入れたもの**（2026-12-19。Gemini の答えを、Claude Code が要件書の文にした）: Stage UI の共通の決まりの追記（区画の高さだけが変わったとき）。Stage UI-2 の「実装との差分の承認」と「既知の限界」。Stage UI-3 の、いつも見えるものの軸、すべてのパネルを置く決まり、選ぶ操作の場所と入らない画面での扱い、覚えるもの、区画ごとの読み上げの名前。

### SU3-1. 範囲

要件書の Stage UI-3 の節を、次のものとして作る。

| # | 作るもの | 完了の条件 |
| :--- | :--- | :--- |
| 1 | CPU の学習用の並び | 両方のモードで、解説（図を開いた状態）・コード（標準モードはソース、CP/M モードは逆アセンブル）・フラグとレジスタ・スタックが、タブを替えずに見える |
| 2 | OS の操作用の並び（CP/M モードだけ） | ターミナルが大きく（80 桁が、横にスクロールせずに入る）、ディスクと状態の行が、いつも見える |
| 3 | 並びを選ぶ操作 | 題の部分の、モードと言語の切り替えの隣。標準モードは「デバッグ・CPU の学習・縦に積む」、CP/M モードは、それに「OS の操作」を足す |
| 4 | 縦に積む並びを選べる | 広い画面でも、v1.8.0 と同じ、縦に積む並びになる |
| 5 | 入らない画面 | 選んだ並びの形に当てはまらない大きさの画面では、縦に積む並びで見せる。選んだものは覚えたままで、画面が広がれば、選んだ並びに戻る。画面の大きさでの自動の切り替え（Stage UI-2）は、そのまま |
| 6 | 覚えること | モードごとに、選んだ並びの名前を、ブラウザに覚える。読めない・書けないときは、既定。ボードモードと、タブの選択は、覚えない |
| 7 | 読み上げの名前 | 区画の切り替えの行に、区画ごとに違う名前を付ける |
| 8 | 状態と速度 | 並びを替えても、パネルは作り直されず、状態が残る（Stage UI-2 と同じ）。4 MHz の速度を保つ |

変える場所: `src/ui/`（`model/layout.ts`、`hooks/`、`panels/Slot.tsx`、`App.tsx`・`CpmApp.tsx` の題の部分、選ぶ欄の部品、ブラウザとの間の層）、`src/ui/i18n/`（文言。SU3-3 (g)）、テスト、`docs/`。README（確認事項 8）。**変えない場所: `src/core/`・`src/assembler/`・`src/explain/`・`src/loader/`・`src/disk/`・`src/share/`・`src/mcp/`・`src/roms/`・`bsp/`・`os/`。**

**作らないもの**（要件の「対象外」と、答えで決めたもの）: パネルを自由に動かす仕組み、利用者が並びを作る機能、パネルを一時的に画面いっぱいに広げる機能。タブの選択を覚えること。区画の大きさを、利用者が変える操作。

### SU3-2. 今の作りと、測った値

* **今の作り**（v1.9.0）: 並びの表は、デバッグ用の `DEBUG_LAYOUT` だけ。`useLayoutFrame(mode)` が、`useLayoutShape(DEBUG_LAYOUT)` で形（`wide`・`medium`）を決める。縦に積む並びは、表に無い（どの形にも当てはまらないとき）。ブラウザに覚えている値は、`z80-lens.flow`（解説の図の開閉）・`z80-lens.screen`（画面とキーの開閉）・`z80-lens.lang`（言語）で、それぞれ、読み書きを包む小さな層（`browser-flow.ts` など）がある。区画の切り替えの行の読み上げの名前は、どの区画も同じ（`layout.tabs`。「パネルの切り替え」/ "Panels"）。
* **区画に使える大きさ**（`<main>`。標準モード、上の部分を閉じ、知らせの帯が無いとき。SU2-7）: 高さは、画面の高さ 800 で 568、943 で 711、1080 で 848。幅は、画面の幅から 24 を引いた値（幅 1920 では、上限の 1,768）。
* **測った値**（2026-12-19。macOS の Chrome、v1.9.0 のビルド。同じページの中の、大きさを決めた枠で測った。日本語。px）:

解説（図を開いた状態。標準モードで、12 回 Step するあいだの、高さの最小〜最大）

| 解説の幅 | 584 | 620 | 656 | 780 | 876 以上 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 図の大きさ | 560 × 235 | 594 × 249 | 630 × 265 | 754 × 317 | 800 × 336 |
| 高さ | 367〜479 | 381〜471 | 396〜464 | 448〜516 | 468〜514 |

  * 図は、解説の幅に合わせて縮む（800 まで。560 より狭いと、横にスクロールする）。幅が狭いと、文が折り返して高くなるので、高さは、あまり変わらない。CP/M モードは、幅 624 で 383〜451、876 で 468〜514。

ディスク（CP/M モード。1 画面の並びの中で、区画の幅だけを変えて測った。2 つのドライブは、画面の幅 1024 px 以上で横に並ぶので、1 画面の並びでは、いつも横に並ぶ）

| 区画の幅 | 352 | 456・584 | 624・656 | 876 | 1,656（SU2-2） |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 高さ | 502 | 426 | 388 | 350 | 274 |

フラグとレジスタ（同じく、区画の幅だけを変えて）

| 区画の幅 | 352 | 456 | 560・624 |
| :--- | :--- | :--- | :--- |
| 高さ | 865 | 771 | 701 |

  * 幅 560 でも、レジスタは 2 列のまま、横にはみ出さない（今の右の列の 624 より、64 狭くできる）。
* **スタック**: 見出しから 1 行目まで 50、1 行 24（区画の幅 352 でも 592 でも同じ）。置き場所の高さ h で、およそ (h − 50) ÷ 24 行が見える。
* **ターミナル**: 80 桁が、横にスクロールせずに入るのは、幅 約 718 から（SU2-2）。1 画面の並びでは、置き場所の高さから 約 164 を引いた高さに、1 行 20 で並ぶ（SU2-7 のステップ 4 の値から）。
* **ソースと逆アセンブル**: 1 画面の並びで、エディタの高さは、置き場所の高さから 約 99 を引いた値。1 行 21。逆アセンブルは、見出しなど 63、1 行 24、幅の最小 約 330（SU2-2）。サンプルのソースは、コメントを含めると、80 文字前後の行が多い。
* **測って分かったこと**:
  * 図を開いた解説には、幅によらず、およそ 370〜515 の高さが要る。高さ 711（画面 943）の区画で、解説の下にコードを縦に並べると、コードは 200 前後しか残らない。**解説とコードは、横に並べる**。
  * 横に並べるには、解説 584 以上（図が横にスクロールしない）・コード 336 以上（逆アセンブルの最小 約 330）・フラグとレジスタ 560 と、すき間 24 で、1,504 以上の幅が要る。**幅 1536 px の画面（中身 1,512）で入る。** 幅 1280〜1535 px では、解説を上に置くしかなく、それは、デバッグ用の 2 列の形と、ほとんど同じになる（解説の上限と、タブの順が違うだけ）。
  * ディスクは、幅 624 で 388。ターミナルの 80 桁（約 718）と、右の列 624 と、すき間 12 で、1,354 の幅が要る。**幅 1440 px の画面（中身 1,416）から入る。**

### SU3-3. 設計

**(a) 並びと、選ぶ操作**

| 並び | 名前（覚える値） | 出すモード | 形（どれも、高さ 800 px 以上） |
| :--- | :--- | :--- | :--- |
| デバッグ用 | `debug` | 両方 | 3 列（幅 1536 px 以上）と、2 列（1280〜1535 px）。v1.9.0 と同じ |
| CPU の学習用 | `learn` | 両方 | 3 列（幅 1536 px 以上）だけ（確認事項 1） |
| OS の操作用 | `os` | CP/M モード | 2 列（幅 1440 px 以上）だけ（確認事項 2） |
| 縦に積む | `stacked` | 両方 | 形を持たない（v1.8.0 と同じ、縦に積む並び） |

* 値は、ブラウザの既定の文字の大きさのとき（境目は、今までどおり、文字の大きさに合わせた単位で書く）。
* **選ぶ欄**: 題の部分の、モードの切り替えのすぐ前に置く（右に、モード・言語と続く）。見える名前を付けた選ぶ欄（サンプルの選択と同じ形。確認事項 3）。選べるものは、モードごと。
* **入らない画面**: 選んだ並び（縦に積むを除く）の形の、どれにも当てはまらない大きさの画面では、縦に積む並びで見せ、選ぶ欄の隣に、短い文を出す（確認事項 4）。選ぶ欄の値は、選んだ並びのまま。画面が広がって形に当てはまれば、選んだ並びになる。
* **並びを替えたとき**: パネルは作り直さない（同じ部品の、置き場所を変えるだけ。Stage UI-2 の作り）。**区画の中の選択は、その並びの始めに戻す**（学習用を選んだら、コードの区画では、コードが見えるように）。形だけが変わったとき（3 列 ⇔ 2 列、画面の大きさで縦に積む並びとの行き来）は、今までどおり、見ていたものを残す。フォーカスは、選ぶ欄にあるので、そのまま。

**(b) CPU の学習用の並び（3 列。幅 1536 px 以上・高さ 800 px 以上）**

```
+--------------------+------------------------------+----------------------+
| ［ソース｜逆アセン | 解説（図を開いた状態）         | フラグ               |
|   ブル｜メモリ｜   |                              +----------------------+
|   ターミナル］     |                              | レジスタ             |
|                    +------------------------------+                      |
|                    | ［スタック｜デバイス｜       |                      |
|                    |   画面とキー］               |                      |
+--------------------+------------------------------+----------------------+
```

* 列の幅は、コード（残り）｜37rem（592）｜35rem（560）。行は、解説の高さ（中身。ただし、区画全体の 65% まで）｜残り。
* 左の列（高さいっぱい）: 標準モードは「ソース｜逆アセンブル｜メモリ｜UART ターミナル」、CP/M モードは「逆アセンブル｜ソース（案内）｜メモリ｜UART ターミナル」。始めは、初めのもの（コード）。
* 中の列: 上に解説、下に、標準モードは「スタック｜デバイス｜画面とキー」、CP/M モードは「スタック｜デバイス｜ディスク」。始めは、スタック。
* 右の列（高さいっぱい）: フラグとレジスタ（幅 560。SU3-2）。
* 見込み（標準モード。測った値からの計算。px）:

| 画面 | コードの区画 | ソースの行 | 解説 | 下の区画 | スタックの行 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1536 × 800 | 336 × 568 | 約 20 | 592 × 369 まで（越えたぶんは、中でスクロール） | 592 × 187 | 約 4 |
| 1536 × 943 | 336 × 711 | 約 27 | 592 × 370〜462 | 592 × 237〜329 | 約 6〜9 |
| 1680 × 943 | 480 × 711 | 約 27 | 同じ | 同じ | 同じ |
| 1920 × 1080 | 592 × 848 | 約 33 | 592 × 370〜480 | 592 × 356〜466 | 約 11〜15 |

  * 解説の上限を 65% にするのは、下の区画に、スタックの数行を残すため。図を閉じているとき、解説は 83〜124 になり、下の区画が広がる（図の開閉は、利用者が決めたまま。確認事項 6）。
  * 幅 1536 では、コードの区画が 336 で、ソースは、行の初めの 35 文字ほどが見える見込み（コメントは、エディタの中で横にスクロール）。CP/M モードの逆アセンブル（最小 約 330）は入る。
  * フラグとレジスタは、高さ 943 以上では、スクロールなしで全部見える（800 では、列の中で 133 スクロール。デバッグ用と同じ）。

**(c) OS の操作用の並び（CP/M モードだけ。2 列。幅 1440 px 以上・高さ 800 px 以上）**

```
+----------------------------------------+------------------------+
| ［UART ターミナル｜解説｜ソース（案内）］  | ディスク               |
|                                        +------------------------+
|                                        | ［逆アセンブル｜フラグと|
|                                        |   レジスタ｜メモリ｜    |
|                                        |   スタック｜デバイス］  |
+----------------------------------------+------------------------+
```

* 列の幅は、ターミナル（残り）｜39rem（624）。行は、ディスクの高さ（中身。ただし、区画全体の 60% まで）｜残り。
* 左の列（高さいっぱい）: 「UART ターミナル｜解説｜ソース（案内）」。始めは、ターミナル。
* 右の列: 上にディスク、下に「逆アセンブル｜フラグとレジスタ｜メモリ｜スタック｜デバイス」。始めは、逆アセンブル。
* 状態の行は、上の細い行に、いつも見えている（Stage UI-2）。
* 見込み（px）:

| 画面 | ターミナルの区画 | ターミナルの行 | ディスク | 右の下の区画 |
| :--- | :--- | :--- | :--- | :--- |
| 1440 × 800 | 780 × 568 | 約 18 | 624 × 341 まで（越えたぶんは、中でスクロール） | 624 × 215 |
| 1440 × 900 | 780 × 668 | 約 23 | 624 × 388 | 624 × 268 |
| 1680 × 943 | 1,020 × 711 | 約 25 | 624 × 388 | 624 × 311 |
| 1920 × 1080 | 1,132 × 848 | 約 32 | 624 × 388 | 624 × 448 |

  * 解説を左の切り替えに入れるのは、幅（780 以上）があって、図が縮まないため。右の下に入れると、6 つのボタンになり、英語では、長い名前（"Instruction explanation"）のぶん、幅 624 に入りきらない見込み。
  * 幅 1440 px より小さい画面では、右の列を狭めると、ディスクが高くなり（幅 456〜584 で 426）、右の下の区画とボタンが入りにくいので、形を作らない（縦に積む並び。確認事項 2）。

**(d) 表の作り**（`src/ui/model/layout.ts`）

* 並び（`LayoutDef`）に、出すモードの一覧を足す。表を確かめる関数は、出すモードだけを見る（OS の操作用は、CP/M モードだけ。どの形でも、そのモードの置き場所を、ちょうど 1 回ずつ割り当てる、という決まりは同じ）。
* 区画（`RegionDef`）に、切り替えの行の読み上げの名前（文言の鍵）を足す。表を確かめる関数は、同じ形の中で、置き場所が 2 つ以上ある区画どうしの名前が、重ならないことも見る。
* 並びの一覧と、モードで選べる並び（縦に積むを含む）を返す関数を足す。形の名前（`wide`・`medium`）は、そのまま使う（並びごとに、持つ形が違う）。
* ページの入れ物に、並びの名前を表す属性を足す（今の `data-layout` は、形の名前のまま）。
* `useLayoutShape` は、並びが無いとき（縦に積むを選んだ）、問い合わせを作らずに、縦に積む並びを返す。並びを替えると、その並びの問い合わせを作る（替えた時だけ。Stage UI-2 の決まりのまま）。

**(e) 区画の読み上げの名前**（確認事項 5）

| 区画 | 名前（日本語 / 英語の案） |
| :--- | :--- |
| どの並びでも、左の列の切り替えの区画（デバッグ用の 3 列・2 列、学習用、OS 用） | 「主なパネルの切り替え」/ "Main panels" |
| デバッグ用の 3 列の中の列の下、学習用の中の列の下、OS 用の右の列の下 | 「ほかのパネルの切り替え」/ "Other panels" |

* どの形も、切り替えの区画は 2 つまでなので、この 2 つで重ならない。今の `layout.tabs` は、この 2 つに置き換えて、消す。

**(f) 覚えること**

* ブラウザとの間の層を足す（`browser-flow.ts` と同じ形）。鍵は、モードごとに `z80-lens.layout.standard`・`z80-lens.layout.cpm`。値は、並びの名前（`debug`・`learn`・`os`・`stacked`）。
* **読む**: 画面を作る時に、そのモードの値を読む（モードを切り替えると、画面を作り直すので、切り替えた先のモードの値になる）。そのモードで選べる名前なら、それ。無い・知らない名前・そのモードで選べない名前（標準モードの `os`）・読めないときは、既定（確認事項 7）。
* **書く**: 利用者が選んだ時だけ（読んだ時や、画面の大きさで縦に積んだ時は、書かない）。書けなければ、その画面のあいだは、選んだ並びのまま（次に開いたときは、前に覚えた値か、既定）。
* ボードモードと、区画の中の選択（タブ）は、今までどおり覚えない。

**(g) 選ぶ欄と、文言**

* 部品を足す（選ぶ欄）。見える名前は「並び」/ "Layout"。選べるもの: 標準モードは「デバッグ」「CPU の学習」「縦に積む」、CP/M モードは「デバッグ」「CPU の学習」「OS の操作」「縦に積む」（英語の案: "Debug"・"CPU learning"・"OS"・"Stacked"）。
* 入らないときの文（確認事項 4）: 「画面が小さいので、縦に積んでいます」/ "Stacked: the window is too small"。選ぶ欄の説明として、読み上げにも伝える。
* 文言は、選ぶ欄の名前 1、選べるもの 4、入らないときの文 1、区画の名前 2 の、8 つを足し、1 つ（`layout.tabs`）を消す。今ある、ほかの文言は変えない。

**(h) 変えないこと**

* デバッグ用の並び（表の値は v1.9.0 と同じ。区画の名前だけを足す）。縦に積む並び（v1.8.0 と同じ）。
* パネルの中身と機能、キーの割り当て。連続実行の進め方。モードの切り替え（今までどおり、画面を作り直す）。
* 解説の図の開閉（利用者が決めたまま。確認事項 6）。

**(i) 気がかり**

* 学習用の左の列（幅 336。画面 1536 のとき）に、4 つのボタンが入るか。日本語で約 330 の見込み。入らなければ、行の中で横にスクロールする（Stage UI-2 と同じ）。実際のブラウザで確かめ、入らなければ、割り当てを見直す。
* 学習用の解説の上限 65% で、高さ 800 の画面では、図の下のほうが、解説の中でスクロールする（最大 約 110）。
* OS 用の右の下の、5 つのボタンが、英語で幅 624 に入るか（約 400 の見込み）。
* 実際のブラウザでの確かめでは、選ぶ欄で並びを替えるので、利用者のブラウザに `z80-lens.layout.*` が書かれる。確かめの前の値を控え、終わったら、元に戻す（無かったものは、消す）。

### SU3-4. テスト方針

* **表と判定**（node）: 3 つの並びの表を、表を確かめる関数で（出すモードごと、区画の名前の重なり）。形を選ぶ境目（学習用は幅 1535・1536 px、OS 用は 1439・1440 px、高さ 799・800 px、文字の大きさを変えたとき）。モードで選べる並び。
* **覚えること**（node。ブラウザの部分を偽る）: 読む（無い・知らない名前・そのモードで選べない名前・例外）、書く（例外のときは覚えない）。鍵と値。
* **画面**（happy-dom。CSS の問い合わせを偽る）: 選ぶ欄（モードごとの選べるもの、選ぶと並びが変わる、選んだ時だけ書く、読んだ値で始まる）。並びごとの、区画への割り当てと、格子の値（標準・CP/M）。並びを替えても、部品が同じで、パネルの状態が残る。並びを替えると、区画の中の選択が始めに戻り、形だけが変わったときは残る。縦に積むを選ぶと、v1.8.0 と同じ指定。入らない画面では、縦に積み、文が出て、選んだものが残る。区画の読み上げの名前が、区画ごとに違う。
* **描き直さない**: 学習用・OS 用でも、見えていない置き場所の中身を描き直さない。
* **実際のブラウザ**（macOS の Chrome。同じページの中の、大きさを決めた枠で）: 並び（デバッグ・学習・OS・縦に積む）× モード × 画面の大きさ（1280 × 800、1440 × 800、1440 × 900、1536 × 800、1680 × 943、1920 × 1080）× 日本語・英語で、ページがスクロールしないこと（1 画面の並び）、区画がはみ出さないこと、切り替えの行が入ること、パネルの大きさ（測って記録）。選ぶ欄での切り替え（連続実行中も）。入らない大きさでの、縦に積む並びと文。覚えた値（読み直すと戻る、モードごとに別）。4 MHz（並びごと）。
* **変異チェック**: ステップごとに、足したコードへ。

### SU3-5. 実装計画

1 ステップを 1 コミットにする。ステップごとに、型検査・lint・テスト・ビルド・`check:dist`・`build:mcp` を通し、変異チェックをかけ、実装の記録（SU3-7）に書く。

| # | ステップ | 見た目の変化 |
| :--- | :--- | :--- |
| 0 | 合意の結果を、この節に書く | なし |
| 1 | 表を広げる: 出すモード、区画の名前、学習用と OS 用の表、選べる並び、表を確かめる関数（(a)〜(e)） | なし |
| 2 | 覚える層と、選んだ並びで枠を作るフック（(f)。`useLayoutShape` と `useLayoutFrame` を、選んだ並びに合わせる。並びを替えたときの選択とフォーカス）。区画ごとの読み上げの名前 | 読み上げの名前だけ（選ぶ欄が無いので、まだデバッグ用だけ） |
| 3 | 選ぶ欄と、入らないときの文（(g)）。文言 | 題の部分に選ぶ欄。学習用・OS 用・縦に積むが選べる |
| 4 | 仕上げ: 実際のブラウザ（SU3-4）、表の値の見直し、4 MHz、README（確認事項 8）、記録 | 値を見直したときだけ |

* ステップ 3 から、見た目が変わる。ステップ 1〜4 は、続けて入れてから公開する（途中のコミットは、push しない）。
* 版は、すべてのステップと、Codex のレビューへの対応の後で、利用者の指示を受けて 1.10.0 にする。

### SU3-6. 確認事項

1. **CPU の学習用の並びの形**
   * 案 A（勧める）: 3 列の形だけ（幅 1536 px 以上・高さ 800 px 以上。(b)）。それより小さい画面では、縦に積む並び（文を出す）。幅 1280〜1535 px で作れる形は、デバッグ用の 2 列とほとんど同じなので、作らない。
   * 案 B: 幅 1280〜1535 px にも、2 列の形を作る（解説を上に置き、上限を 50% にする。下はタブの区画、右はフラグとレジスタ）。デバッグ用の 2 列との違いは、解説の上限とタブの順だけ。高さ 800 の画面では、図の半分ほどが、解説の中でスクロールする。
   * 案 C: 3 列の形を、幅 1680 px 以上にする（コードの区画が 480 以上になり、ソースのコメントまで見えやすい）。1536〜1679 px は、縦に積む並び。
   * **答え**（2026-12-19）: 案 A。
2. **OS の操作用の並びの形**
   * 案 A（勧める）: 2 列の形だけ（幅 1440 px 以上・高さ 800 px 以上。(c)）。1440 px より小さい画面では、縦に積む並び（文を出す）。
   * 案 B: 幅 1280〜1439 px にも形を作る（右の列を 32rem に狭める。ディスクが 426 に高くなり、右の下の区画が低くなる。ボタンは、横にスクロールすることがある）。
   * **答え**（2026-12-19）: 案 A。
3. **選ぶ欄の形**
   * 案 A（勧める）: 選ぶ欄（サンプルの選択と同じ形）に、見える名前「並び」を付ける。題の部分の幅を、あまり取らない。
   * 案 B: ボタンの組（モードの切り替えと同じ形）。CP/M モードでは 4 つ並ぶので、題の部分が折り返しやすい。
   * **答え**（2026-12-19）: 案 A。
4. **入らない画面での文**
   * 案 A（勧める）: 選ぶ欄の隣に、短い文を出す（「画面が小さいので、縦に積んでいます」）。選んだのに並びが変わらない理由が分かるように。
   * 案 B: 文は出さない（選ぶ欄は、選んだ並びのまま）。文言が 1 つ減る。
   * **答え**（2026-12-19）: 案 A。
5. **区画の読み上げの名前**
   * 案 A（勧める）: 役目の名前を 2 つ（「主なパネルの切り替え」「ほかのパネルの切り替え」。(e)）。
   * 案 B: 位置の名前（「左のパネルの切り替え」「右下のパネルの切り替え」など）。並びによって位置が違うので、名前が増える。
   * **答え**（2026-12-19）: 案 A。
6. **学習用を選んだときの、解説の図**
   * 案 A（勧める）: 図の開閉は変えない（利用者が決めたまま。閉じていれば、下の区画が広がる）。
   * 案 B: 学習用を選んだら、図を開く（覚えている開閉の値も変わる）。
   * **答え**（2026-12-19）: 案 A。
7. **既定の並び**（覚えた値が無いとき）
   * 案 A（勧める）: どちらのモードも、デバッグ用（v1.9.0 と同じ見た目）。
   * 案 B: CP/M モードの既定を、OS の操作用にする（v1.9.0 から、CP/M モードの見た目が変わる）。
   * **答え**（2026-12-19）: 案 A。
8. **README**
   * 案 A（勧める）: 英・日の README の「1 画面の並び」の項に、並びを選べること（3 つと、縦に積む）と、それぞれを使える画面の大きさを、短く足す。
   * 案 B: 変えない（リリースの文にだけ書く）。
   * **答え**（2026-12-19）: 案 A。

### SU3-7. 実装の記録

**ステップ 1（表を広げる）**

| ファイル | 内容 |
| :--- | :--- |
| `src/ui/model/layout.ts` | 表を持つ並びの名前 `LayoutId`（`debug`・`learn`・`os`）と、選ぶ並び `LayoutChoice`（それと `stacked`）。並びに、選べるモード `modes` を足した。区画に、切り替えの行の読み上げの名前 `label`（`main`・`other`）を足した（デバッグ用は、左の切り替えの区画が `main`、3 列の中の列の下が `other`）。CPU の学習用の表 `LEARN_LAYOUT`、OS の操作用の表 `OS_LAYOUT`、並びの一覧 `LAYOUTS`、既定 `DEFAULT_LAYOUT_CHOICE`（`debug`）、モードで選べる並び `layoutChoices`、文字列を選ぶ並びにする `parseLayoutChoice`、選んだ並びの表 `layoutOf`。表を確かめる関数は、選べるモードだけを見て、切り替えの区画の読み上げの名前（無い・重なる）も見る |
| `tests/ui/model/layout.test.ts`（58 → 99 件） | 学習用と OS 用の表（形、列と行、区画の場所・割り当て・名前、標準モードでも選べることにすると誤り）。選べる並び（順、モードごと、既定、文字列から、表）。読み上げの名前の誤り（無い、1 つのモードでだけ切り替える区画、重なる、置き場所が 1 つの区画には要らない）。形を選ぶ境目（学習用 1535・1536 px、OS 用 1439・1440 px、高さ 799・800 px）。学習用と OS 用の、始めの置き方。すべての並び・形・選べるモードで、置き方が揃うこと。表を確かめる関数の、置き場所が 2 回ある場合のテストは、区画に名前が無い誤りも出るようになったので、期待を足した |

* **区画の割り当て**: 今までどおり、両方のモードの値を持つ。OS の操作用の標準モードは、空の一覧（表を確かめる関数は、選べないモードを見ない）。
* **まだ画面からは使っていない**: 枠は、今もデバッグ用の表だけを見る。読み上げの名前も、まだ今の文言（ステップ 2 で替える）。
* **確かめ**: 型検査・lint は通る。テストは 246 ファイル・10,095 件が通る（1 件を飛ばす。Stage UI-3 の前から 41 件増）。ビルド・`check:dist`・`build:mcp` は通る。CSS は `index-w3lCK7Ah.css` 30.56 kB のまま。JS は `index-BU2AHVvu.js` 391.62 kB（v1.9.0 は 391.56 kB。デバッグ用の表に足した、モードと名前のぶん。新しい表は、まだ使っていないので入らない）。`cpm-DBdWaplq.js` は同じ。
* **変異チェック**（mut102）: 26 個を入れて、26 個を検出（表を確かめる関数 6 個、学習用の表 7 個、OS 用の表 5 個、選べる並び・文字列から・表・既定 6 個、デバッグ用の名前 1 個、並びの順 1 個）。1 つは、手で入れて、確かめの誤り（AssertionError）で落ちることを見た。

**ステップ 2（覚える層と、選んだ並びで枠を作るフック。区画の読み上げの名前）**

| ファイル | 内容 |
| :--- | :--- |
| `src/ui/browser-layout.ts`（新） | モードごとのキー `LAYOUT_STORAGE_KEYS`。読む `readLayoutChoice`（無い・知らない名前・そのモードで選べない名前・例外のときは、既定）。覚える `rememberLayoutChoice`（例外は捨てる）。`browser-flow.ts` と同じ形 |
| `src/ui/hooks/use-layout-choice.ts`（新） | 選んだ並び。画面を作る時に 1 回だけ読む。選ぶ関数は、選んだ時だけ覚える（書けなくても、その画面のあいだは、選んだ並び） |
| `src/ui/hooks/use-layout-shape.ts` | 並びが無いとき（縦に積む並びを選んだ）は、問い合わせを作らずに、縦に積む並び。形は、今の並びの表から引く（学習用・OS 用の形も、名前は `wide` なので） |
| `src/ui/hooks/use-layout-frame.ts` | 選んだ並び（`choice`）を受け取り、その並びの表で枠を作る。前の描画で見た、並びと形を持ち、並びが変わったら、区画の中の選択を始めに戻す（形だけなら残す）。フォーカスを失わない決まりは、並びを替えた時も同じ（フォーカスのある置き場所を選ぶ。切り替えのボタンなら、新しい並びの同じボタンへ。無ければ、置き場所へ） |
| `src/ui/panels/Slot.tsx` | ページの入れ物に `data-layout-choice`（選んだ並び。画面に入らなくて縦に積んでいても、選んだもの）。切り替えの行の読み上げの名前を、区画の名前（`main`・`other`）から引く |
| `src/ui/App.tsx`・`CpmApp.tsx` | 選んだ並びのフックを使い、枠のフックと、ページの入れ物に渡す |
| `src/ui/i18n/en.ts`・`ja.ts` | `layout.tabs` を消し、`layout.tabLists` を足した（`main`: 「主なパネルの切り替え」/ "Main panels"、`other`: 「ほかのパネルの切り替え」/ "Other panels"） |
| `tests/ui/browser-layout.test.ts`（新。20 件） | キー。読む（覚えていない、モードごとの選べる名前、標準モードの `os`、知らない名前、ほかのモードのキー、例外）。覚える（そのモードのキー、ほかのモードの値を変えない、例外） |
| `tests/ui/panels/layout-choice.test.tsx`（新。20 件） | 並びを外から渡す小さな画面で、並びを替えたとき（始めの選択に戻り、部品は同じ。形だけなら残す。縦に積んでいるあいだに替えた。縦に積むを選んだ。フォーカスが、置き場所の中・切り替えのボタン・置き場所の外）。OS 用との行き来（ディスクのボタンにあったフォーカスは、ディスクの置き場所へ）。選んだ並びのフック（始めの値、読んだだけでは書かない、選ぶと覚える、描き直しでは読み直さない、書けなくても選んだまま） |
| `tests/ui/panels/layout-shape.test.tsx`（15 → 18 件） | 並びが無いとき（問い合わせを作らない）。並びを替えたとき（その並びの問い合わせを作り、それだけを聞く。同じ名前の形でも、今の並びの表） |
| `tests/ui/panels/layout-frame.test.tsx`（73 → 91 件）・`tests/helpers/fake-media.ts` | 切り替えの行の名前を、区画ごとの名前にした。覚えた並びで始まる（モードごと: 既定のときと、読んだだけでは書かないこと、学習用の格子・区画・始めの選択、英語、縦に積む、知らない名前、ほかのモードの値）。CP/M モードの OS 用（格子・区画・始めの選択、英語）。偽の問い合わせの口に、OS 用の条件を足した |

* **見た目の変化**: 切り替えの行の、読み上げの名前だけ。選ぶ欄は、まだ無い（ステップ 3）。ただし、ブラウザに `z80-lens.layout.*` があれば、その並びで始まる（この時点では、画面から書くことは無い）。
* **並びを替えた時のフォーカス**: 設計（SU3-3 (a)）では、フォーカスは選ぶ欄にあるので、そのまま。フォーカスが置き場所の中にあるときも失わないように、形が変わった時と同じ決まりを使う（その置き場所を選び、ほかの区画は、始めに戻す）。
* **テストの書き方**: localStorage への書き込みの失敗を偽るのに、`Storage.prototype.setItem` を置き換えても、happy-dom では書き込まれた（理由は調べていない）。localStorage そのものの `setItem` を置き換えた。
* **確かめ**: 型検査・lint は通る。テストは 248 ファイル・10,156 件が通る（1 件を飛ばす。ステップ 1 から 61 件増）。ビルド・`check:dist`・`build:mcp` は通る。CSS は `index-w3lCK7Ah.css` 30.56 kB のまま。JS は `index-yM07ZDGU.js` 393.60 kB（ステップ 1 は 391.62 kB。学習用・OS 用の表と、フックのぶん）。`cpm-DBdWaplq.js` は同じ。
* **変異チェック**（mut103）: 31 個を入れて、31 個を検出（覚える層 8 個、選んだ並びのフック 4 個、形のフック 2 個、枠のフック 7 個、置き場所とページ 3 個、画面 5 個、文言 2 個）。1 つ（並びを替えても、区画の中の選択を戻さない）は、手で入れて、確かめの誤り（AssertionError。`'1000'` を期待して `'0010'`）で落ちることを見た。

**ステップ 3（選ぶ欄と、入らないときの文。文言）**

| ファイル | 内容 |
| :--- | :--- |
| `src/ui/panels/LayoutSelect.tsx`（新） | 並びの選ぶ欄。見える名前は「並び」/ "Layout"。選べるものは、モードごと（`layoutChoices`）。選んだ時だけ、選ぶ関数を呼ぶ（覚える）。選んだ並び（縦に積むを除く）が入らず、縦に積んでいるときは、隣に文を出し、選ぶ欄の説明（`aria-describedby`）にする。入るかどうかは、枠の文脈（`useOneScreen`）から知る（ページの入れ物の中に置くので） |
| `src/ui/App.tsx`・`CpmApp.tsx` | 題の部分の、モードの切り替えのすぐ前に置く（標準モード: サンプル・HEX・並び・モード・言語。CP/M モード: サンプル・並び・モード・言語） |
| `src/ui/i18n/en.ts`・`ja.ts` | `layout.choice`（`label`、`options` の 4 つ、`tooSmall`）。ステップ 2 の 2 つと合わせて、8 つを足し、1 つを消した |
| `tests/ui/panels/layout-select.test.tsx`（新。17 件） | モードごとに: 置く場所（題の部分の、モードの切り替えのすぐ前）・名前・選べるもの・見た目、英語、選ぶと並びが変わり、選んだ時だけ覚え、フォーカスは選ぶ欄のまま、覚えた値で始まる、区画の中の選択は戻り、パネルの部品と状態は残る、入らない画面の文（出る・消える・説明になる・縦に積むを選べば出ない）、英語の文、連続実行のあいだも替えられる。CP/M モードの OS の操作（幅 1440〜1535 px では、学習用は入らない） |
| `tests/ui/panels/mode-shell.test.tsx`（+1 件） | モードごとに覚え、モードを切り替えると、切り替えた先のモードで覚えた並びになる |
| `tests/ui/panels/control-bar.test.tsx` | 題の部分の操作の順に、並びの選ぶ欄を足した |

* **見た目の変化**: 題の部分に、選ぶ欄。どの形にも入らない画面（既定のデバッグ用なら、幅 1280 px より狭いか、高さ 800 px より低い）では、今までどおり縦に積み、選ぶ欄の隣に「画面が小さいので、縦に積んでいます」が出る。設計 (a) のとおり、既定の並びでも出る（縦に積むを選べば、出ない）。
* **読み上げ**: 文は、選ぶ欄の説明。知らせる領域（`aria-live`）にはしていない（画面の大きさが変わるたびに読み上げないように）。選んだ直後に読み上げるかは、読み上げソフトによる（確かめていない）。
* **問い合わせの口（`matchMedia`）が無い環境**: 縦に積むので、文が出る（実際のブラウザには、口がある）。
* **CSS**: 使ったクラスは、すでに使っているものだけ（CSS は同じ）。
* **確かめ**: 型検査・lint は通る。テストは 249 ファイル・10,174 件が通る（1 件を飛ばす。ステップ 2 から 18 件増）。ビルド・`check:dist`・`build:mcp` は通る。CSS は `index-w3lCK7Ah.css` 30.56 kB のまま。JS は `index-Cj9I1NnE.js` 394.73 kB（ステップ 2 は 393.60 kB）。`cpm-DBdWaplq.js` は同じ。
* **変異チェック**（mut104）: 23 個を入れて、23 個を検出（選ぶ欄 13 個、画面に置くこと 6 個、文言 4 個）。1 つ（画面に入っていても、文を出す）は、手で入れて、確かめの誤り（AssertionError。文の要素が無いことを期待）で落ちることを見た。

**ステップ 4（仕上げ）**

| ファイル | 内容 |
| :--- | :--- |
| `README.md`・`README.ja.md` | 「1 画面の並び」の項に、題の部分の「並び」で選べる並び（CPU の学習は幅 1536 px 以上、OS の操作は CP/M モードだけで幅 1440 px 以上、縦に積む）と、モードごとに覚えること、入らないときの文を足した（確認事項 8 の案 A） |

* **実際のブラウザ**（macOS の Chrome。ウィンドウの大きさは変えず、同じページの中の、大きさを決めた枠で測った。ブラウザの既定の文字の大きさ）
  * **84 通り**（標準モードは 3 つの並び、CP/M モードは 4 つの並び × 幅と高さ 1280 × 800・1440 × 800・1440 × 900・1536 × 800・1680 × 943・1920 × 1080 × 日本語・英語）: 1 画面の並びでは、どれも、ページはスクロールしない。見えている置き場所は、すべて `<main>` の中に収まる。切り替えの行は、どれも、はみ出さない（学習用の左の列の 4 つのボタンは、幅 334 px に、日本語でも英語でも入る。OS 用の右の下の 5 つのボタンも、幅 622 px に、英語でも入る。SU3-3 (i) の 1 つ目と 3 つ目は、どちらも心配なし）。形は、デバッグ用が幅 1280・1440 で 2 列、1536 以上で 3 列。学習用は、幅 1536 以上で 3 列、それより狭いと縦に積み、文が出る。OS 用は、幅 1440 以上で 2 列、1280 では縦に積み、文が出る。縦に積むを選ぶと、どの大きさでも縦に積み、文は出ない。題の部分の高さは、1 画面の並びでは、どの大きさでも 59 px（選ぶ欄を足しても、折り返さない）。
  * **学習用の大きさ**（標準モード、日本語。3 命令を Step して、解説の図が開いている。px。置き場所の高さは、切り替えの行を除く。括弧は、置き場所の中でスクロールする量）:

| 画面 | ソース（左の列） | エディタ | 解説 | スタック（中の列の下） | フラグとレジスタ |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1536 × 800 | 336 × 528 | 379 | 592 × 369 | 592 × 147（290） | 560 × 568（147） |
| 1680 × 943 | 480 × 671 | 522 | 592 × 369 | 592 × 290（147） | 560 × 711（4） |
| 1920 × 1080 | 592 × 808 | 709 | 592 × 369 | 592 × 427（10） | 560 × 848 |

  * **OS 用の大きさ**（CP/M モード、日本語。OS を走らせて、プロンプトが出ている。px）:

| 画面 | ターミナルの置き場所 | ターミナルの画面 | 行 | ディスク | 逆アセンブル（右の下） |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1440 × 800 | 780 × 530 | 752 × 366 | 18 | 624 × 342（46） | 624 × 176（34） |
| 1440 × 900 | 780 × 630 | 752 × 466 | 23 | 624 × 388 | 624 × 230 |
| 1536 × 800 | 876 × 530 | 848 × 402 | 20 | 624 × 342（46） | 624 × 176（34） |
| 1680 × 943 | 1,020 × 673 | 992 × 545 | 27 | 624 × 388 | 624 × 273 |
| 1920 × 1080 | 1,132 × 810 | 1,104 × 682 | 34 | 624 × 388 | 624 × 410 |

  * **表の値の見直し**: 測った値は、設計の見込み（SU3-3 (b)・(c)）とほぼ同じ（高さ 800 の画面で、学習用のスタックは約 4 行、OS 用のターミナルは 18 行、ディスクは上限の 60% で中でスクロール）。解説は、図を開いて 369 px で、上限（65%）より低い。フラグとレジスタは、見込み（SU3-3 (b)）と違い、高さ 800 で、列の中で 147 スクロールし（見込みは 133）、高さ 943 でも 4 スクロールが残る（見込みは、スクロールなし）。中身の高さが、SU3-2 で測った 701 より 14 高い 715 だった（わけは調べていない。SU3-8 の #7 で書き足した）。どちらも列の中のスクロールで、ページには響かない。どの値も、変えない。CP/M モードの学習用（OS を走らせた後）も、解説は 369 px、ページはスクロールしない。
  * **区画が低いとき**: 学習用（標準モード）と OS 用（CP/M モード）で、検索の欄と Watchpoint の一覧を開き、区画の中の置き場所を、すべて 1 回ずつ選ぶ。1 画面に入る大きさのすべてで、文書のはみ出しは 0 px、スクロールの指示を出しても、ページは動かない（`<main>` は、上から 383〜384 px の所から始まる）。
  * **選ぶ欄での切り替え（連続実行中）**: CP/M モードで OS を走らせたまま、デバッグ → 学習 → OS → 縦に積む → OS、標準モードを 4 MHz で走らせたまま、デバッグ → 学習 → 縦に積む → デバッグと替えた。実行は続き、置き場所の要素は同じもの。
  * **4 MHz**: 状態の行の実測の速度は、標準モードで「329 k inst/s・4.00 M T-states/s」（デバッグ・学習・縦に積む）、CP/M モードで「400 k inst/s・4.00 M T-states/s」（デバッグ・学習・OS・縦に積む）。v1.9.0 と同じ。
  * **覚えた値**: 読み直すと、モードごとに、選んだ並びで始まる（標準モードは学習用、CP/M モードは OS 用）。CP/M モードで OS 用を覚えたまま、1280 × 800 で開くと、縦に積み、選ぶ欄は「OS の操作」のまま、隣に文が出て、選ぶ欄の説明になる。1440 × 800 に広げると、OS 用の並びになり、文は消える。文が出ているときは、題の部分が 2 行に折り返す（59 → 95 px。縦に積む並びなので、ページはスクロールする）。
  * **ブラウザに覚えている値**: 確かめの前は `z80-lens.flow`・`z80-lens.screen`（どちらも `open`）だけ。確かめで書いた `z80-lens.layout.standard`・`z80-lens.layout.cpm` は、終わった後に消した（URL の `lang` と、速度の選択は、書かない）。
* **気づいたこと**: 解説の図の中のレジスタの枠（`FlowDiagram.tsx`）も、`data-slot` の属性を持つ（Stage 2b から。値はレジスタの名前）。中にフォーカスを受けるものが無いので、フォーカスのある置き場所を探す処理（`closest('[data-slot]')`）には影響しない。測る側では、置き場所の名前で絞った。
* **確かめていないこと**: Safari・Firefox・Windows。ウィンドウそのものの大きさを変える操作（枠の大きさを変えて確かめた）。読み上げソフトでの実際の読み上げ（選ぶ欄の名前と説明の属性は、確かめた）。ブラウザの文字の大きさを変えたとき（境目の計算は、テストで確かめた）。スマートフォン（どの並びの形にも入らないので、いつも縦に積む。文は、縦に積むを選んでいるとき以外に出る。SU3-8 の #8 で直した）。
* **コードの変更は無い**ので、このステップの変異チェックは無い。**Stage UI-3 の変異チェックのまとめ**: mut102〜mut104 で、80 個を入れて、80 個を検出。
* **確かめ**: 型検査・lint は通る。テストは 249 ファイル・10,174 件が通る（1 件を飛ばす。件数はステップ 3 と同じ。Stage UI-3 の前から 120 件増）。ビルド・`check:dist`・`build:mcp` は通る。CSS は `index-w3lCK7Ah.css` 30.56 kB（Stage UI-3 の前と同じ）、JS は `index-Cj9I1NnE.js` 394.73 kB（v1.9.0 は 391.56 kB）。`cpm-DBdWaplq.js` は同じ。README と、この記録を足した後も、CSS は同じ。

### SU3-8. Codex のレビューへの対応

**初回レビュー**（2026-12-19。HEAD `31cc32f`、対象は `32f10f0..31cc32f` の 6 コミット。3 つの単位: 1 = 並びの表と覚える層、2 = 選んだ並びと枠のフック、3 = 選ぶ欄・置き場所・画面・文言・README・記録）

指摘は、重なりを除いて 9 件（Critical 0）。製品の動きの誤りは無く、テストの穴が 5 件、記録・README・コメントのずれが 4 件。どれも、コードを読んで確かめてから扱った。製品のコード（`src/`）は変えていない。

| # | 指摘 | 中身 | 対応 |
| :--- | :--- | :--- | :--- |
| 1 | 単位 1 の M-1 | 覚える層のテストが、戻り値だけを見ている。ほかのモードのキーも読む、同じキーを 2 回読む、読んだ時に既定の値を書き戻す、といった壊れ方を見逃す | 偽のブラウザに、呼んだ順（読む・書く、キー、値）を残して見る。読むのは、そのモードのキーを 1 回だけ。読むだけでは書かない（覚えていない・選べない名前でも、直さない）。例外では、やり直さず、ほかのキーも読まない。覚える時は、1 回書くだけ（前の値を読まない） |
| 2 | 単位 2 の M-1 | 覚えた値を読むのは画面を作る時だけ（SU3-3 (f)）、ということを、テストが確かめていない。`useState` の始めの値を関数で渡さず、描き直しのたびに読む壊れ方を見逃す（画面に出る値は変わらない） | localStorage の読み出しを数える。選ぶ・描き直す・画面の大きさが変わる時には増えず、作り直した時に 1 回増える |
| 3 | 単位 2 の M-2 | デバッグ用の 3 列と、学習用の形は、問い合わせの条件が同じ。並びを替えた後に聞いている問い合わせを、条件の文で見ていたので、同じ条件の古い問い合わせを聞いていても通る | 聞いている問い合わせを、同じものかどうかで見る（新しい問い合わせだけが聞かれ、古いものは聞かれていない） |
| 4 | 単位 3 の M-1 | 連続実行中の切り替えのテストが、実行中の印だけを見ていて、替えた後も命令が進むことを見ていない。また、テストは選ぶ欄に値を直接入れるので、選べない選択肢でも選べてしまう | 選ぶ前に、選ぶ欄と、その選択肢が選べる状態かを見る。連続実行中に、モードで選べる並びを順に選び、選ぶだけでは命令が進まず、その後のフレームで進むことを見る |
| 5 | 単位 3 の M-2 | 覚えた並びが、画面の大きさで入らなくなった時や、また入った時に、同じ値を書き直しても、覚えた値は変わらないので、テストが見逃す（ほかのタブで選び直した値を、古い画面が上書きしてしまう） | 学習用（両モード）と OS 用（CP/M モード）を覚えて開き、入らない → どの条件にも当てはまらない → 入る、と往復するあいだ、並びのキーへの書き込みが 0 回であることを見る |
| 6 | 単位 2 の m-1、単位 3 の m-1 | README の「データの流れの図を開いた命令の解説」（英語版も同じ）は、学習用を選ぶと図が開くように読める。図の開閉は、並びとは別（SU3-6 の確認事項 6） | README の文を直した（日本語・英語） |
| 7 | 単位 1 の M-2 | 学習用のフラグとレジスタのスクロールの量が、設計の見込みと違うことが、記録に無い（高さ 800 で 147、943 でも 4。見込みは 133 と 0） | SU3-7 のステップ 4 の「表の値の見直し」に書き足した（SU3-3 の見込みは、そのまま残す） |
| 8 | 単位 1 の M-3 | SU3-7 の「確かめていないこと」で、スマートフォンでは「いつも文が出る」としている。縦に積むを選んでいれば、文は出ない（SU3-3 (a)） | 直した |
| 9 | 単位 2 の m-2、単位 3 の m-2 | テストのコメントが、今と合わない。「選ぶ欄は、まだ無い」（ステップ 2 の時のまま）。「幅 1280〜1535 px（2 列にだけ入る）」は、OS 用の条件ができたので、1280〜1439 px。「OS 用の条件にだけ当てはまる」は、デバッグ用の 2 列にも当てはまる | 直した。同じずれが、UI-2 からあるテストのコメント（2 列の形の節）にもあったので、合わせて直した |

* **変異チェック**（mut105）: 12 個を入れた（覚える層 6、読む時期 2、同じ条件の古い問い合わせを聞く 1、選べない選択肢 1、画面の大きさで書き直す 2）。直す前のテストでは、11 個が通ってしまった（入る大きさに戻った時に書き直すものだけは、前からある「覚えるのは、選んだ時だけ」のテストで見つかる）。直した後のテストでは、12 個とも検出。Stage UI-3 の変異チェックは、mut102〜mut105 で、92 個を入れて、92 個を検出。
* 指摘に付いてきたテストの案は、そのままは入れず、今あるテストのファイルに、同じことを確かめる検査を足した（新しいファイルは作らない）。
* **確かめ**: 型検査・lint は通る。テストは 249 ファイル・10,182 件が通る（1 件を飛ばす。ステップ 4 から 8 件増）。ビルド・`check:dist`・`build:mcp` は通る。CSS は `index-w3lCK7Ah.css`、JS は `index-Cj9I1NnE.js`、`cpm-DBdWaplq.js` で、どれもステップ 4 と同じ（製品のコードを変えていないので）。

**1 回目の再レビュー**（2026-12-19。HEAD `ddcec28`、対象は `31cc32f..ddcec28`。単位は初回と同じ 3 つ）

初回の 9 件の扱いは、3 つの単位とも、記録どおりで、元の問題は閉じていると判定された（単位 1 の #1 だけは、主な変異は検出するが、下の #1 の穴が残る、という判定）。製品の動きの誤りは無かった。単位 2 は、新しい指摘なし。新しい指摘は 2 件（Critical 0・Major 2）で、どちらも、初回の対応で足した・書き換えたテストの穴。コードを読んで確かめてから扱った。製品のコード（`src/`）は変えていない。

| # | 指摘 | 中身 | 対応 |
| :--- | :--- | :--- | :--- |
| 1 | 単位 1 の M-1 | 初回の #1 で足した「例外では、やり直さない」の検査に穴がある。偽のブラウザが、`localStorage` を取り出したことを残していないので、取り出すだけで例外になる場合に、取り出しをやり直しても通る。覚える時の書き込みの失敗は、CP/M モードでしか見ていないので、標準モードでだけ、やり直しても通る | 偽のブラウザに、`localStorage` を取り出したことも、呼んだ順に残す。読む時と覚える時の両方で、両モードについて、取り出すだけで例外（取り出しは 1 回）と、呼ぶと例外（取り出しも呼び出しも 1 回）を見る。初回の #1 の記録が、検査と合うようになった |
| 2 | 単位 3 の M-1 | 初回の #4 で、連続実行中の切り替えのテストを書き換えた時に、学習用を選んだ後の、実際の形と格子の列を見る検査が無くなった（見ていたのは、選んだ名前 `data-layout-choice` だけ）。実行中だけ、デバッグ用の枠で描く、のような壊れ方を見逃す（書き換えで入れた、テストの回帰） | 選ぶたびに、選んだ直後と、命令が進んで描き直した後の両方で、選んだ名前・形・格子の列を、並びごとの表の値と比べる（デバッグ用・学習用・OS 用・縦に積む） |

* **変異チェック**（mut106）: 8 個を入れた（覚える層で、取り出しをやり直す〈読む時・書く時・標準モードの書く時だけ〉、標準モードでだけ書き込みをやり直す、実行中だけ、学習用・OS 用・縦に積むを、デバッグ用の枠で描く〈標準モード・CP/M モード〉）。直す前のテストでは、8 個とも通ってしまい、直した後のテストでは、8 個とも検出。初回の mut105 の 12 個も、直した後のテストで、すべて検出のまま。Stage UI-3 の変異チェックは、mut102〜mut106 で、100 個を入れて、100 個を検出。
* 指摘に付いてきたテストの案は、初回と同じく、そのままは入れず、今あるテストのファイルに、同じことを確かめる検査を足した。
* **確かめ**: 型検査・lint は通る。テストは 249 ファイル・10,183 件が通る（1 件を飛ばす。初回への対応から 1 件増）。ビルド・`check:dist`・`build:mcp` は通る。CSS は `index-w3lCK7Ah.css`、JS は `index-Cj9I1NnE.js`、`cpm-DBdWaplq.js` で、どれも初回への対応と同じ。

**2 回目の再レビュー**（2026-12-19。HEAD `c8bbcbf`、対象は `ddcec28..c8bbcbf`。単位 2 は 1 回目の再レビューで完了と判定されたので、単位 1 と単位 3 の 2 つ）

1 回目の再レビューの 2 件の扱いは、2 つの単位とも、記録どおりで、元の問題は閉じていると判定された。製品の動きの誤りは無かった。単位 3 は、新しい指摘なしで、完了と判定された。新しい指摘は 1 件（Critical 0・Major 1）で、1 回目の再レビューの対応で書き換えたテストの回帰。コードを読んで確かめてから扱った。製品のコード（`src/`）は変えていない。

| # | 指摘 | 中身 | 対応 |
| :--- | :--- | :--- | :--- |
| 1 | 単位 1 の M-1 | 1 回目の再レビューの #1 で、覚える時の失敗のテストを両モードに広げた時に、書く値を両方とも `learn` にした。前のテストは、CP/M モードで `os` を書いていたので、「`os` を書けなかった時だけ、書き直す」という壊れ方を見つけられたが、それを見逃すようになった（書き換えで入れた、テストの回帰） | 失敗のテストを、そのモードで選べるすべての並び（標準モードは 3 つ、CP/M モードは 4 つ）について回す。並びごとに、新しい偽のブラウザで、取り出すだけで例外（取り出しは 1 回）と、呼ぶと例外（取り出しも書き込みも 1 回）を見る |

* **変異チェック**（mut107）: 5 個を入れた（選んだ並びが `os`・`stacked`・`debug` の時だけ、書き込みの失敗をやり直す。`os`・`stacked` の時だけ、取り出しをやり直す）。直す前のテストでは、5 個とも通ってしまい、直した後のテストでは、5 個とも検出。mut105 の 12 個と mut106 の 8 個も、直した後のテストで、すべて検出のまま。Stage UI-3 の変異チェックは、mut102〜mut107 で、105 個を入れて、105 個を検出。
* **確かめ**: 型検査・lint は通る。テストは 249 ファイル・10,183 件が通る（1 件を飛ばす。件数は 1 回目の再レビューへの対応と同じ。1 つのテストの中で回す並びを増やした）。ビルド・`check:dist`・`build:mcp` は通る。CSS は `index-w3lCK7Ah.css`、JS は `index-Cj9I1NnE.js`、`cpm-DBdWaplq.js` で、どれも初回への対応と同じ。

### SU3-9. v1.10.0

Codex の初回レビューと 2 回の再レビューへの対応の後、利用者が版を 1.10.0 にすることを決めた（2026-12-19。「版を 1.10.0 にして」。要件の Stage UI-3 の目標版）。2 回目の再レビューへの対応（テスト 1 つの直し。製品のコードは変えていない）は、再レビューにかけずに、版を上げた。

* `package.json`・`package-lock.json` の `version` を `1.10.0` にした（版を確かめるテストも）。画面の動きを足した版なので、2 つ目の数を上げた。MCP のサーバーが名乗る版（`serverInfo.version`）は、組み立てのときに `package.json` から入るので、組み立て直すと 1.10.0 になる（標準入出力の結合テストが確かめる）。
* v1.9.0 から変わること（どれも画面の作り。CPU・アセンブラ・解説・ディスク・MCP・OS は、変えていない。文言は 8 つ足し、1 つ消した）:
  * **並びを選べる**: 題の部分の、モードの切り替えのすぐ前の「並び」で、デバッグ（v1.9.0 の並び。既定）・CPU の学習・OS の操作（CP/M モードだけ）・縦に積むを選ぶ。連続実行中も選べ、実行・履歴・パネルの中の状態は、そのまま。
  * **CPU の学習**: 幅 1536 px 以上・高さ 800 px 以上で、左にコード（標準モードはソース、CP/M モードは逆アセンブルから。ほかに、メモリ・ターミナルをタブで切り替える）、中の上に命令の解説、中の下にスタック・デバイス・画面とキー（CP/M モードはディスク）、右にフラグとレジスタを並べる。解説の図の開閉は、並びを替えても変わらない。
  * **OS の操作**（CP/M モード）: 幅 1440 px 以上・高さ 800 px 以上で、左に UART ターミナルを大きく（解説・ソースとタブで切り替える）、右の上にディスク、右の下で逆アセンブル・フラグとレジスタ・メモリ・スタック・デバイスを切り替える。
  * **縦に積む**: 広い画面でも、小さい画面と同じ、パネルを縦に積む並びにする（ページをスクロールしても、実行の操作は上に残る）。
  * **覚える**: 選んだ並びは、モードごとにブラウザに覚え（`z80-lens.layout.standard`・`z80-lens.layout.cpm`）、次に開いた時に戻す。覚えるのは、利用者が選んだ時だけ。
  * **入らない画面**: 選んだ並び（縦に積むを除く）が入らない大きさのときは、縦に積み、「並び」の隣に、そのことを出す（選ぶ欄の説明にもなる）。広げれば、選んだ並びに戻る。
  * **区画ごとの読み上げの名前**: 切り替えの行の名前を、区画ごとに分けた（「主なパネルの切り替え」「ほかのパネルの切り替え」）。v1.9.0 の、2 つの行の名前が同じ、という限界を直した。
* 知られた限界（SU3-7・SU3-8）: 入らない画面で文が出ているときは、題の部分が 2 行に折り返す（縦に積む並びのとき）。問い合わせの口（`matchMedia`）が無い環境では、縦に積み、文が出る。学習用のフラグとレジスタは、高さ 943 px でも、列の中で 4 px スクロールする。区画の中の選択（タブ）は、覚えない（モードの切り替え・ページの読み直し・並びの替え〈フォーカスのある置き場所を除く〉で、始めに戻る）。Stage UI-2 の限界（縦に積む並びになる時の、切り替えのボタンのフォーカス、文書の中の順、区画の最小の高さ）は、そのまま。
* 注釈付きのタグ `v1.10.0` と、GitHub のリリースを作る。リリースの文は、前の版と同じく日本語と英語で書き、利用者が読んでから作る。push・タグ・リリースは、それぞれ利用者の承認の後。
* 手元で確かめたこと: 型検査・lint・ビルド・`check:dist`・`build:mcp` は問題なし。テストは 249 ファイルで、10,183 件が通り、1 件を飛ばす（大文字と小文字を区別するファイルシステムだけで走るもの。CI の Linux で走る）。実際のブラウザ（macOS の Chrome）では、ステップ 4 の 84 通りの組み合わせと、4 MHz、覚えた値、入らない画面の文を、同じページの中の、大きさを決めた枠で確かめた（SU3-7）。レビューへの対応では、製品のコードを変えていないので、測り直していない。Safari・Windows・Firefox、ウィンドウそのものの大きさを変える操作、ブラウザの文字の大きさを変えたとき（境目の計算は、テストで確かめた）、読み上げソフトでの実際の読み上げ、スマートフォンは、確かめていない。
* **公開**（2026-12-19）: 利用者の「push して」を受けて、`main` を push した（`235ccc0..2fd1d80`。Gemini への引き継ぎから版 1.10.0 までの 11 コミット）。push で走った `deploy.yml`（型検査・lint・テスト・ビルド・`dist` の確かめ・公開）は通った。続けて、利用者がリリースの文（日本語と英語）を読んでから（「この文で作る」）、`2fd1d80` に注釈付きのタグ `v1.10.0` を付けて push し、リリース「v1.10.0 — 並びを選べる（CPU の学習・OS の操作）」を作った（下書きでも、試しの版でもない。公開された文は、利用者が読んだ文と同じ。取り出して比べた。違いは、終わりの空行だけ）。タグの push では、ワークフローは走らない。
* 公開したサイトのファイル: 手元で `VITE_BASE_PATH=/z80-lens/` を付けてビルドすると、本体は `index-CBbY3TB1.js`（手元の普通のビルドは `index-Cj9I1NnE.js`。名前が違うのは、基準のパスが本体に入るため。S3b-15）。公開したサイトでは、ページと、この本体・CSS（`index-w3lCK7Ah.css`）・CP/M の部品（`cpm-DBdWaplq.js`）が応答し、v1.9.0 の本体（`index-DzuqaNCr.js`）は無い。今回は、応答の頭だけを見て、名前で確かめた（ファイルの名前は中身から決まる。バイトの比べは、していない）。公開したサイトを、実際のブラウザで開いての確かめは、していない。

### SU3-10. Gemini の答えと、Stage UI を閉じること

* **Gemini の答え**（2026-12-19。引き継ぎ `docs/gemini-handoff-ui3-done.md` への答え）:

| 問い | 答え |
| :--- | :--- |
| 要件の文と実装の違い 4 件（引き継ぎの 2 節） | すべて承認。要件書に反映する |
| 設計で決めた細部 8 件（3 節） | すべて承認。この設計書を正とし、要件書には重ねて書かない |
| 知っている限界 8 件（4 節） | すべて受け入れ、今は直さない |
| Stage UI を閉じるか（7 節の 1） | 勧めのとおり。要件書の上で閉じ、ロードマップに、v1.8.0〜v1.10.0 で終えたことを書く |
| Stage 4 までの扱い（7 節の 2） | 勧めのとおり。Z80 Lens 自体への機能の追加は、再び止める（不具合の直しだけ） |
| 限界のうち直すもの（7 節の 3） | 勧めのとおり。今は直さない。要るなら、Stage 4 でまとめて考える |

* **要件書に入れたもの**（2026-12-19。Gemini の答えを、Claude Code が要件書の文にした）: Stage UI の節の、完了と、その後の扱い（Stage 4 まで、機能の追加を止め、不具合の直しだけにする）。Stage UI-3 の「実装との差分の承認」（4 点）と「既知の限界」。ロードマップの、Stage UI の完了と、Stage 4 の項。
* **この後**: Z80 Lens は、Stage 4（LrexOS の統合、目標版 v2.0.0）まで、不具合の直し（とその公開）だけを行う。Stage 4 の要件は、LrexOS の側の進み具合を見て、着手の前に、要件書の節として決める。LrexOS の Phase 2 は、この後の `main` を出発点にする（Gemini の答え）。

---

## Stage 4a: lrexos モードの土台

**状況: 実装中（S4a-5 のステップ 0〜3 が完了。Codex のレビューの 1 回目（Z-02）と、3 度の再レビューの指摘に対応した（S4a-10〜S4a-13。4 回目の読みでは、Critical は 0 件）。ステップ 3（`HostFsService` の型と `src/hostfs/`）の設計は S4a-7（確認事項は、すべて勧める案）。ステップ 3 も、Codex のレビューを 3 回受けて、指摘に対応した（S4a-14〜S4a-16。2 回目・3 回目の読みでは、Critical は 0 件）。実装の記録と、設計から変えた点は S4a-9）。設計の合意は 2026-12-19（オーナーが「コミットして、ステップ 1 に進めてください」と答え、確認事項は、すべて勧める案にした。S4a-6）。** 要件は、要件書の Stage 4 の節（2026-12-19。オーナーが確かめた）。もとは、LrexOS のリポジトリ（`rex0220/lrexos`）の設計書 `docs/architecture.md`（版 0.25）の 7 章・9 章・付録 A.4 と、`docs/hostfs-protocol.md`（設計の合意の時点は版 0.11。ステップ 3 で版 0.12。S4a-7 (k) の 3）。括弧の中の `Z-xx`・`AD-xx`・`HIS-xx` は、LrexOS の側の番号。

この節は、今は、範囲（S4a-1）、今の作り（S4a-2）、履歴の分岐の禁止の設計（S4a-3）、そのテスト（S4a-4）、計画（S4a-5）、確認事項（S4a-6）、`HostFsService` の型と `src/hostfs/` の設計（S4a-7）、実装の記録（S4a-9）、Codex のレビューへの対応（Z-02 は S4a-10〜S4a-13。ステップ 3 は S4a-14〜S4a-16）を持つ。HostFS のデバイスの設計（S4a-8）は、ステップ 4 の前に足す。

### S4a-1. 範囲

| # | 作るもの | 完了の条件 | 要求 |
| :--- | :--- | :--- | :--- |
| 1 | 門（`BoardGate`）と、部品の入口の検査（core） | 状態を変える公開の入口が、すべて、状態を変える前に門を確かめる。どのボードも門は開いたままで、動きは今と同じ | Z-02 |
| 2 | 履歴の分岐の禁止（core） | `'forbid'` のボードで、過去位置と「Reset が要る」の間、S4a-3 (h) の表の変更がすべて拒否され、状態が変わらない。記録の再生と読み出しは通る。再生の失敗の後、Reset で立て直せる | Z-02 |
| 3 | lrexos モード（core） | `new Board({ mode: 'lrexos' })` で、全 64 KB が RAM、UART・LED・DIP スイッチ・7 セグメント・HostFS がつながり、ディスクとキー入力はつながらない。方針は `'forbid'`。ポートの割り当ては、作った後は変えられない | Z-01 |
| 4 | `HostFsService` の型（core）と `src/hostfs/` | ファイルの木・上限・パスの検証・ハンドル・`/dev`・FS イメージ（JSON）の読み書きと検査。純粋 TypeScript | Z-04 |
| 5 | HostFS のデバイス（core）と、ホスト側の変更の検査 | ポート `0x40`–`0x4F`。履歴に変化を届けない。状態を変えるポートの操作と Reset は門に従う。アップロード・Import・初期化の可否を、Board が答える | Z-03、AD-10 |

* **変える場所:** `src/core/gate.ts`（新しい）、`src/core/cpu/z80.ts`（公開の入口の検査と、内部の道だけ。命令の実行・デコード・フラグは変えない）、`src/core/bus/`、`src/core/devices/`、`src/core/history/history.ts`、`src/core/board/`、`src/core/index.ts`、`src/hostfs/`（新しい層）、テスト、import 境界のテスト。画面の型を通すための 2 か所（S4a-6 の 2。合意が要る）。
* **変えない場所:** `src/core/cpu/` の命令の表と実行、`src/assembler/`、`src/disk/`、`src/explain/`、`src/loader/`、`src/mcp/`、`src/roms/`、`src/share/`、`src/ui/`（上の 2 か所を除く）、`os/`、`bsp/`、`package.json` の版。
* **完了の条件にしないもの:** 画面、URL、解説の層、LrexOS の成果物の取り込み、履歴の容量の見直し（Stage 4b）。LrexOS そのものの動き（LrexOS のリポジトリのテストが確かめる）。

### S4a-2. 今の作りとのつながり（`87e86b9` で確かめた）

* `Board` は、部品（メモリ・I/O のバス・デバイス・CPU）を、フィールドの初期化とコンストラクターで作り、`History` に、CPU・メモリ・デバイスの並びを渡す。部品はどれも公開（`board.cpu`・`board.memory`・`board.io`・`board.uart` など）で、テストは、これらを直接使う。
* `History` は、記録を当てるのに、部品の **公開の入口** を使う（`memory.write`、`cpu.loadPackedState`、デバイスの `changeListener` への代入）。デバイスの巻き戻しとやり直し（`DeviceChange` の `undo`・`redo`）は、デバイスの中の関数で、公開の入口を通らない。
* **今の分岐の道**（標準モード・CP/M モードでは、このまま残す）:
  * 過去位置で、デバイスに入力が届くと（`Uart.receive` など）、`History.handleDeviceChange` が、そこから先の記録を捨てる（`truncate`）。今の位置が最新になり、次の `advance()` は、新しい命令を実行する。
  * `History.setRecording`・`clear()`・`reset()` は、どの位置でも記録を捨てる。`Board.reset()` は、過去位置では、メモリがその位置の内容のままになる。
* **History が気づけない変更がある。** 変化（`DeviceChange`）を届けないもの: すべてのデバイスの `reset()`、値が変わらない操作（DIP スイッチに同じ値を置く）、`DiskController.setMedium` のディスクの中身、CPU の `setState`・`reset`・`requestNmi`・`step`・`advance`・`loadPackedState`、メモリの `write`・`load`・`clear`、`PortIOBus.attach`。だから、変化が届いてから戻す方式（LrexOS の Phase 0 の方式 A）では止められず、**入口で、状態を変える前に** 拒否する（方式 B）。HostFS は、変化を届けないデバイスなので、とくにこれが要る。
* 書き換えられる公開のプロパティは、デバイスの `changeListener` だけ（6 種類のデバイス）。ほかの公開のフィールドは、どれも `readonly`。
* 引数を読むときに、呼び出し元のコードが動きうる入口（getter を持つオブジェクトなどを渡せる）: `Board.loadProgram`（`image`）、`MappedMemory.load`（`data`）、`Uart.receive`（`data`）、`Z80Cpu.setState`（`patch`）、`PortIOBus.attach`（`ports`）、`runBatch`（`limits`。ブレークポイントの `has` と Watchpoint の `match` は、1 命令ごとに呼ぶ）。`loadProgram` と `load` は、今も、検査した写しだけを置く。
* `BoardMode` の型に `'lrexos'` を足すと、画面の 2 か所で型の誤りが出る（**実測**。`src/ui/model/flow-view.ts` の 137 行の表と、`src/ui/panels/ModeToggle.tsx` の 45 行の表。`src/mcp` は通る）。
* **基準**（`87e86b9`。2026-12-19）: `npm run typecheck` は通る。`npm test` は、249 ファイル・10,183 件が通り、1 件がスキップ。
* LrexOS の Phase 0 で、方式 B の試作を、Z80-Lens の作業用の複製に当てて確かめた（`src` の 10 ファイル・約 81 行。その時の全テスト 9,702 件が通った）。差分は、LrexOS のリポジトリの履歴にある（`git show 3b587df:prototypes/phase0/history-guard/design-b-reject-before-change.patch`）。試作は、検査の関数を、公開の書き換えられるプロパティに入れていたので、外から外せた。下の設計は、そこを門に替え、試作に無かった入口（部品の直接の変更、内部の道、知らせ先の固定、ポートの固定、履歴の消去、再生の失敗）を足す。

### S4a-3. 履歴の分岐の禁止（Z-02）

#### (a) 方針と、門の 3 つの状態

* 履歴の方針は 2 つ。`'truncate'`（今の動き。標準モード・CP/M モード）と `'forbid'`（lrexos モード）。方針は **モードから決まり**、`BoardOptions` では選べない。`board.branchPolicy` で読める。
* ボードは、門（`BoardGate`）を 1 つ持つ。門の状態は 3 つで、`board.gateState` で読める。

  | 状態 | `gateState` | なるとき |
  | :--- | :--- | :--- |
  | 開（最新位置） | `'open'` | 作ったとき。最新位置に着いたとき。立て直しを終えたとき |
  | 過去位置 | `'past'` | `'forbid'` のボードが、最新位置を離れたとき |
  | Reset が要る | `'reset-required'` | `'forbid'` のボードで、記録を当てるのに失敗したとき。最新位置での命令の実行の途中に、例外が出たとき。立て直しの途中で失敗したとき |

* `'truncate'` のボードの門は、いつも開。閉じる操作を呼ばないので、今の動きは変わらない。
* 操作と状態の表（`'forbid'` のボード）:

  | 操作 | 開 | 過去位置 | Reset が要る |
  | :--- | :--- | :--- | :--- |
  | 記録の再生（過去位置の `advance`・`step`・`runBatch`、`seek`・`stepBack`・`stepForward`） | — | 許す（内部の道） | —（履歴は空） |
  | 新しい実行（`advance`・`step`・`runBatch`）、外からの入力、部品の直接の変更 | 許す | 拒否 | 拒否 |
  | 履歴の消去（`History.clear`・`reset`）、記録の切り替え（`setRecording`） | 許す | 拒否 | 拒否 |
  | ホスト側のファイルの変更（アップロード・Import・初期化） | 条件つきで許す（ステップ 4 で設計） | 拒否 | 拒否 |
  | `Board.reset`・`Board.loadProgram` | 許す | 拒否 | **許す**（立て直しの道） |
  | 状態を変えない読み出し、`Uart.takeOutput` | 許す | 許す | 許す |

* 拒否は、例外で知らせる。過去位置は `PastPositionError`、Reset が要るは `ResetRequiredError`（どちらも `src/core/index.ts` から出す）。文には、呼ばれた入口の名前を入れる（英語。例: `Uart.receive is not allowed at a past history position`）。拒否したとき、ボードの状態は一切変わっていない。
* **拒否は、操作の種類で決める。** 値が変わるかどうかは見ない（DIP スイッチに同じ値を置く、空の受信 FIFO を読む、も拒否する）。

#### (b) 門（`src/core/gate.ts`）

* `BoardGate` は、状態を 1 つ持つだけの小さなクラス。部品が呼ぶのは、2 つの検査だけ。
  * `assertOpen(entry)`: **普通の変更の検査。** 開でなければ投げる（過去位置は `PastPositionError`、Reset が要るは `ResetRequiredError`）。
  * `assertNotPast(entry)`: **立て直しの始めの検査。** 過去位置のときだけ投げる。`Board.reset` と `Board.loadProgram` だけが使う。
* 状態を変える操作（`GateControl`）は、門を作ったときに 1 度だけ手に入る（`BoardGate.create()` が、門と操作の組を返す）。操作を持つのは、`Board` と、その `History` だけ。門そのものからは、状態を変えられない。
* 部品を単体で作ったとき（`new Uart()`・`new MappedMemory(...)` など。今のテストの作り方）は、共通の「いつも開の門」を使う。操作は捨ててあるので、閉じられない。
* 検査は、数を 1 つ比べるだけ。1 命令ごとに通るのは、新しい命令を実行する前の 1 回と、メモリへの書き込み 1 回につき 1 回（性能は S4a-4 (d)）。新しい命令を実行する前に門を確かめる場所は、道によって違う。

  | 道 | 新しい命令を実行する前に、門を確かめる場所 |
  | :--- | :--- |
  | 公開の CPU を、直接進める（`cpu.step()`・`cpu.advance()`） | `Z80Cpu.advance`（門に従う CPU だけ。単体で作った CPU は、門がいつも開なので、確かめずに実行する） |
  | `'truncate'` の履歴（公開のコンストラクター） | 確かめない（門は、いつも開）。CPU の公開の `advance()` を呼ぶ |
  | `'forbid'` の履歴（`forBoard`） | `History.advance` の中身。CPU は、内部の道で実行する（公開の `advance()` は、固定してあって通らない） |
  | 記録の再生 | 新しい命令を実行しない（門を確かめない） |

  命令ごとに通る 2 か所（`Z80Cpu.advance`・門に従うメモリの `write`）と、`History.advance` は、門の状態の番号（`gate.code`。読めるフィールド）を、メソッドを呼ばずに直接比べ、開いていれば何も呼ばない（S4a-9 の「設計から変えた点」の 2）。同じ比べ方をするのは、`src/core/cpu/z80.ts`（`advance`）、`src/core/bus/mapped-memory.ts`（門に従うメモリの `write`）、`src/core/history/history.ts`（`advance`・門の切り替え・最後の守り）の 3 つのファイルで、それぞれが、番号 0（開）の写しの定数を持つ。番号を変えるときは、この 3 つと `gate.ts` を合わせる（テストが、`GATE_OPEN` が 0 であることを確かめる）。
* `BoardGate`・`GateControl` は、`src/core/index.ts` からは出さない（core の中の約束）。出すのは、2 つの例外と、`GateState` の型だけ。

#### (c) 部品の作り方と、内部の道

* 門に従う部品（`Z80Cpu`・`MappedMemory`・`PortIOBus`・6 種類のデバイス。ステップ 4 で HostFS のデバイス）に、静的な作り方 `gated(…, gate)` を足す。返すのは、部品と、その **内部の道** の組。公開のコンストラクターは、引数も動きも今のまま（いつも開の門）。
* 内部の道は、門を見ない操作の束で、部品の中の関数を指す。`gated()` の戻り値でしか手に入らないので、持つのは、作った側（`Board`）と、`Board` が渡した `History` だけ。部品からは取り出せない。

  | 部品 | 内部の道 | 使うところ |
  | :--- | :--- | :--- |
  | `Z80Cpu` | `reset()`、`setState(patch)`、`loadPackedState(source, offset)`、`advance()`、`lockExecution()`（公開の `step()`・`advance()` を固定する） | `Board.reset`（立て直し）、`History`（記録を当てた後の CPU の状態。`'forbid'` の履歴は、命令の実行も） |
  | `MappedMemory` | `write(address, value)`、`load(address, bytes)`、`clear()` | `History`（記録の書き戻し）、`Board.loadProgram` |
  | `PortIOBus` | `seal()`（割り当てを固定する） | `Board`（lrexos モード） |
  | 各デバイス | `reset()`、`setChangeListener(listener)`、`lockChangeListener()` | `Board.reset`、`History`（記録の切り替え） |

* 公開の入口は、「門を確かめる → 内部の道と同じ関数を呼ぶ」の形にする（中身を 2 つ書かない）。
* **門に従う部品は、本物のインスタンスで動かす。** 部品を `Proxy` で包んで公開の入口を呼ぶと、入口の中の `this` は `Proxy` になり、部品のメンバーを読む・書くたびに、呼び出し元のコードが動きうる（門を確かめた後で位置を動かされると、過去位置で状態が変わる。S4a-11 の 1）。そこで、`gated()`（履歴は `forBoard`、ボードは lrexos モードのコンストラクター）は、**状態を変える公開の入口の中身を、作ったばかりの本物のインスタンスを閉じ込めた関数の組**（`entries`）にして、部品に持たせる。公開の入口は、`entries` があれば、受け手（`this`）を使わずに、その関数を呼ぶだけ。関数の中は、閉じ込めた本物のインスタンスだけを使うので、どんな `Proxy` で包まれても、門を確かめた後に、呼び出し元のコードが動く場所が無い。`entries` が無い部品（公開のコンストラクターで作ったもの）は、Stage 4a の前と同じに、渡された受け手のまま動く（`Proxy` で包んでも、今までどおり動く）。

  | 部品 | 本物のインスタンスで動かす入口 |
  | :--- | :--- |
  | `Z80Cpu` | `reset`・`requestNmi`・`setState`・`advance`（`step` は `advance` を通る）・`loadPackedState` |
  | `MappedMemory` | `write`・`load`・`clear` |
  | `PortIOBus` | `attach`（`read`・`write` は、デバイスへ渡すだけ） |
  | 6 種類のデバイス | 状態を変える入口のすべて（`read`・`write`・`receive`・`sendBreak`・`setValue`・`toggle`・`setKey`・`setMedium`・`reset`。デバイスによる） |
  | `History`（`forBoard`） | `advance`・`seek`・`stepBack`・`stepForward`・`clear`・`reset`・`setRecording`。読み出しの `resultAt`・`traceAt`（下） |
  | `Board`（lrexos モード） | `reset`・`loadProgram`・`step`（進めることと、結果の読み出しを、1 つの操作にする。`advance` は、履歴の `advance` を呼ぶだけ） |

  * **読み出しの入口の決まり**（S4a-12 の 1、S4a-13 の 1・5）:
    1. 読み出しは、**履歴の記録と、後で状態を戻すための領域** に、書かない（リングの記録。最新の位置へ戻るための控え `latestState`。控えを書くのは、最新の位置を離れるときの `seek` だけ。`resultAt` は、最新の位置では、CPU の今の状態を、結果を作るための領域へ、じかに写す）。始めは、`resultAt` が、控えに書いてから読んでいた。`Proxy` で包んで、途中で位置を戻すと、控えが、戻した後の状態で上書きされ、最新の位置へ戻っても、CPU が戻らなかった。
    2. **表示のための使い回しの領域** への書き込みは、許す（履歴の `scratch`・`resultAfter`。CPU の `lastResult()` が結果を作る領域）。この領域は、状態を戻すことにも、記録の根拠にも、使わない。
    3. 使い回しの領域を埋めながら読む `History.resultAt`・`traceAt` は、`forBoard` の履歴では、**本物のインスタンスで動かす**（埋めている途中に、受け手を通して、別の読み出しや位置の移動が割り込むと、2 つの記録が混ざった中身・別の位置の中身になる）。返す中身は、いつも、1 件の記録として、つじつまが合う。
    4. `Board.lastStep`・`lastTrace` は、位置を読んでから、その位置の中身を読む、2 つの読み出し。受け手のまま動く。間で位置を動かされると、別の位置の 1 件を返すことがある（状態は、変えない。中身は、1 件の記録として、つじつまが合う）。
* 6 種類のデバイスは、門・変化の届け先・届け先の固定・`entries` を、共通の部品（`DeviceCore`。`src/core/devices/device.ts`）にまとめ、**各デバイスが、`private` のフィールドに持つ**（継承ではなく、持たせる形）。門を見ない初期化（`resetState`）も、各デバイスの `private`。デバイスのクラスを継承したクラスからも、届かない（始めは、共通の土台のクラスの `protected` だった。継承したクラスから、ボードのデバイスの内部の初期化と届け先に届いたので、変えた。S4a-10 の 2）。門を付けるのは、作ったときの 1 度だけ（付け替えは、例外）。
* 公開のコンストラクターで作った CPU・メモリ・ディスク（門は、いつも開。`entries` が無い）では、`MappedMemory.write`・`Z80Cpu.advance`・`Z80Cpu.loadPackedState`・`DiskController.setMedium` は、Stage 4a の前と同じ道を通る（引数の読み方も、変えない）。
* **引数を読むときの順**（(g)）: 引数の取り出しと検証 → 門の検査 → 検証を済ませた写しだけで変更。数の引数（番地・値）も、先に数にしてから門を確かめる（`valueOf` を持つ値を渡されると、数にするときに、呼び出し元のコードが動きうる）。

#### (d) `History`

* 公開のコンストラクター（`new History(cpu, memory, devices, options)`）は、今のまま。方針は `'truncate'` で、部品の公開の入口を使う（単体のテストの作り方）。`'forbid'` の履歴は、公開のコンストラクターからは作れない。
* lrexos モードの `Board` は、静的な作り方 `History.forBoard(…)` で作る（標準モード・CP/M モードは、公開のコンストラクター。(e)）。渡すのは、部品と、その内部の道、方針、門の操作。返すのは、履歴と、履歴の内部の道（`reset()`。`Board.reset` が使う）。
* 記録を当てる道（`undoRecord`・`redoRecord`・`restoreCpu`）は、渡された道を通して書く（公開のコンストラクターでは公開の入口、`forBoard` では内部の道）。過去位置で門が閉じていても、再生は通る。
* **実行の入口の固定**（`'forbid'` だけ）: `forBoard` は、CPU の公開の `step()`・`advance()` を固定し（`lockExecution()`）、命令を、CPU の内部の道（`advance()`）で実行する。固定した CPU の公開の `step()`・`advance()` は、門が開いていても、拒否する（ふつうの `Error`。`Z80Cpu.advance is not allowed: this CPU is driven by its board (use Board.step or Board.advance)`。門が閉じていれば、門の例外が先）。命令を進められるのは、そのボードの履歴（`Board.step`・`advance`・`runBatch`）だけになる。命令の途中の例外と、実行中の印を、履歴が 1 か所で見るため（S4a-10 の 6）。別の `History` を作って、ボードの CPU を渡しても、進められない。
* **門の切り替え**（`'forbid'` だけ）:
  * 最新位置を離れるとき（`seek` で、`cursor === count` から戻る）: 最初の記録を戻す **前** に、門を「過去位置」にする。
  * 最新位置に着いたとき（`seek`・`advance` の再生で `cursor === count`）: 最後の記録を当て終え、CPU の状態を入れ終えた **後** に、門を「開」にする（位置の数だけを見て、早く開けない）。
  * 履歴が切り替えるのは、「開」→「過去位置」と、「過去位置」→「開」だけ。**「Reset が要る」は、位置の移動では、変えない**（開くのは、ボードの立て直しだけ。S4a-10 の 5）。
* **再生の失敗**（`advance`・`seek`・`stepBack`・`stepForward` で、記録を当てる途中に例外）: 今と同じに、履歴を捨て、累計を移る前の値に戻す。そのうえで、`'forbid'` は、門を「Reset が要る」にする。`'truncate'` は今のまま（今の位置が、新しい出発点）。
* **新しい実行**: `advance()` は、`'forbid'` で門が「Reset が要る」なら、何もせずに `ResetRequiredError` を投げる。過去位置では再生、開では実行（今のまま）。
* **実行の途中の例外**（最新位置で、`cpu.advance()` の中から、バスやデバイスが例外を投げたとき）: 今と同じに、履歴を捨てて投げ直す。そのうえで、`'forbid'` は、門を「Reset が要る」にする（命令が途中まで進んだ状態から、記録なしで続けない。S4a-6 の 3）。`'truncate'` は今のまま。
* **履歴の消去と記録の切り替え**: 公開の `clear()`・`reset()`・`setRecording()` は、始めに `assertOpen` を呼ぶ。`setRecording()` は、今と同じ設定を渡されたときも、先に門を確かめる（拒否は、操作の種類で決める。S4a-9 のステップ 2 の「設計から変えた点」の 2）。中で履歴を捨てる道（再生の失敗、実行中の例外、`Board.reset`）は、公開しない別の関数にする。ただし、**公開のコンストラクターで作った履歴** は、Stage 4a の前と同じに、中の後始末でも公開の `clear()` を呼ぶ（`clear()` を差し替えた・継承したコードから見える呼び出しを、変えないため。S4a-10 の 9）。`advance()` も、公開のコンストラクターで作った履歴は、Stage 4a の前のコードのままの道を通り、`forBoard` の履歴だけが、別の関数（再入の拒否・門の切り替え・例外のときの「Reset が要る」を持つ）を通る。
* **最後の守り**: `handleDeviceChange` に、命令の実行の外で、**門が閉じている間**（過去位置と、Reset が要る間）に変化が届いたら（門を確かめ忘れたデバイスがある）、`'forbid'` は、その変化を `undo()` してから、内部の誤りとして投げる（`History: a device changed its state while the board gate was closed`）。先の記録は、捨てない。変化を戻せなかったとき（`undo()` が例外）は、デバイスが記録と食い違ったままになるので、履歴を捨て、門を「Reset が要る」にしてから、同じ文の例外を投げる（もとの例外は、`cause` に入れる）。**記録を当てている途中** に最後の守りが働いたときは、投げる例外を控えておき、当てている側（`undoRecord`・`redoRecord`）が、その記録のデバイスの変化を当てた後で確かめて、投げ直す（当てている `DeviceChange` が例外を握りつぶしても、再生の失敗として扱う: 履歴を捨て、累計を移る前に戻し、門を「Reset が要る」にする。S4a-11 の 4）。`'truncate'` は今のまま（先の記録を捨てる）。
* **知らせ先の固定**（`'forbid'` だけ）: `forBoard` は、デバイスの知らせ先を、内部の道（`setChangeListener`）で入れ、`lockChangeListener()` で固定する。固定したデバイスは、公開の `changeListener` への代入を拒否し（例外）、読むと `undefined` を返す。だから、別の `History` を公開のコンストラクターで作って、ボードのデバイスを渡すと、作るときに例外になり、知らせ先は変わらない。固定していないデバイス（`'truncate'` のボード、単体）は、今のまま。
* **再入の拒否**（`'forbid'` だけ）: 命令の実行中と、記録を当てている途中に、`advance`・`seek`・`stepBack`・`stepForward`・`clear`・`reset`・`setRecording` が呼ばれたら、拒否する（デバイスやサービスの中から、履歴を動かせないようにする。HostFS のサービスは、core の外のコードなので）。例外は、ふつうの `Error`（`History.seek is not allowed while a step is in progress` の形）。これも、操作の種類で決める: 動かない移動（同じ位置への `seek`、位置 0 での `stepBack`、最新位置での `stepForward`）と、今と同じ設定の `setRecording` も断る。記録を切っているときの実行中も、同じ。`Board.reset`・`Board.loadProgram` も、同じ間は断る（(e)）。履歴の内部の道に、今がその間かを答える `isBusy()` を足した。

#### (e) `Board`

* **lrexos モードのボード**（`'forbid'`）は、部品を、門と内部の道で組む。作る順: モードと方針を決める → 門 → メモリ・I/O のバス・デバイス（`gated()`。門を渡す）→ キー入力の届け先の固定 → ポートの割り当て → CPU（`gated()`）→ `History.forBoard`（内部の道と、門の操作を渡す。ここで、デバイスの届け先と、CPU の実行の入口を固定する）→ ポートの固定（`seal()`）。固定の後の `io.attach` は、例外になる。キー入力は、バスにも履歴にもつながないが、届け先は、空のまま固定する（届け先に渡る変化の `undo`・`redo` は、門を見ずに値を書き換えるので、外へ渡さない。S4a-10 の 3）。
* **標準モード・CP/M モードのボード**（`'truncate'`）は、**今の作り方のまま**にする（公開のコンストラクターで部品を作り、`History` も公開のコンストラクター。履歴と `Board.reset` は、今と同じ公開の入口を呼ぶ）。「今のまま」と言うのは、公開のコンストラクターを使うこと、デバイスをバスへつなぐ順、履歴へ渡す順、`reset()`・`loadProgram()` が部品の公開の入口を呼ぶ順のこと（`loadProgram()` は、今までどおり、公開の `reset()` を呼ぶ）。部品のオブジェクトを作る順（メモリが先か、バスが先か）と、`historyCapacity` を読む時点は、変わっている（動きには出ない）。部品の門は「いつも開の門」なので、検査は必ず通る。**`reset()`・`loadProgram()` は、Stage 4a の前と同じ本文**（部品を、受け手の公開のプロパティ（`this.cpu` など）から読み、公開の入口を、同じ順に呼ぶ。`loadProgram()` の最後は、公開の `reset()`）。内部の道の束を持つのは、lrexos モードのボードだけ（始めは、公開の入口から同じ形の束を作り、2 つのモードを 1 つの書き方にしていた。束は、作ったときの部品を閉じ込めるので、ボードを `Proxy` で包んで、部品を包み直して返す・継承したクラスが部品のフィールドを置き直す、といったコードから見える呼び出しが、前と違った。S4a-12 の 3）。
* lrexos モードの `reset()`（標準モード・CP/M モードは、上のとおり、前と同じ本文で、下の 1〜3 を通らない）:
  1. `assertNotPast`（過去位置なら、何も変えずに拒否）。続けて、別の立て直しの間でないこと（その間なら、`Board.reset is not allowed while the board is being rebuilt`）と、命令の実行中・記録を当てている途中でないこと（その間なら、`Board.reset is not allowed while a step is in progress`）を確かめる。どちらも、何も変えずに投げる。
  2. **立て直しの印を立て、門を「Reset が要る」にする**（開いていたボードでも）。印は、履歴が持つ（内部の道で、立てる・下ろす）。
  3. 内部の道で、今と同じものを、今と同じ順に初期化する（CPU、開始番地、UART、LED、7 セグメント、ディスク。ステップ 4 で HostFS）。続けて、履歴の内部の道で、記録と累計を消す。
  4. すべて終えてから、印を下ろし、門を「開」にする。途中で例外が出たら、**履歴を捨ててから**、印を下ろして、投げ直す（門は「Reset が要る」のまま。履歴を残すと、位置を動かせてしまう。S4a-10 の 5）。
  * **立て直しの間（2〜4）は、外のコードから、状態を変えられず、位置も動かせない**（S4a-13 の 4）。デバイスの初期化は、ステップ 4 から、外のコード（HostFS のサービス）を呼びうる。その中から、(1) 部品の、状態を変える公開の入口は、門が「Reset が要る」なので、断る。(2) 履歴を動かす公開の入口（`advance`・`seek`・`stepBack`・`stepForward`・`clear`・`reset`・`setRecording`。(h) の表で「許す」の、位置の移動も）は、立て直しの印で、断る（`History.seek is not allowed while the board is being rebuilt` など）。古い履歴を、初期化の途中の CPU・メモリに当てさせないため（門だけでは、位置の移動が通る。履歴を消すのは、初期化の最後）。(3) `Board.reset`・`loadProgram` も、1 のとおり断る。読み出しは、通る。
* lrexos モードの `loadProgram(image)`: `image` の検査と写し（今のまま。ここで外のコードが動きうる）→ `reset()` の 1 と同じ検査 → 立て直しの印と門（`reset()` の 2）→ 内部の道でメモリを消し、写しを置き、開始番地を覚える → `reset()` の 3・4 と同じ。検査と門で拒否したときは、何も変わっていない（今の約束のまま）。
* `step()`・`advance()` は、今のまま `History.advance()` を呼ぶ。lrexos モードの `step()` は、進めることと、その結果の読み出し（`lastStep`）を、本物のインスタンスで、1 つの操作として行う（受け手を通して、間で位置を動かされると、別の記録の結果を返すことになる。S4a-12 の 4）。`advance()` は、履歴の `advance` を 1 度呼ぶだけなので、受け手のまま。
* `runBatch`: 始めに `board.gateState` を見て、「Reset が要る」なら、止まった理由（HALT・ブレークポイント）を返す前に `ResetRequiredError` を投げる。過去位置では、今のとおり、記録を再生して進む。
* メモリは、`reset()` では変えない（今のまま）。再生の失敗の後のメモリは、途中まで当たっていることがある。lrexos モードで OS を置き直すのは、ホスト（`loadProgram`。CP/M モードの画面の Reset と同じ）。

#### (f) デバイスの入口

* 状態を変える入口は、始めに `assertOpen` を呼ぶ。状態を変えない読み出しは、呼ばない。
* I/O のバス（`PortIOBus.read`・`write`）は、そのままデバイスへ渡す。**拒否するかどうかは、デバイスが、ポートごとに決める**（UART のステータスの読み出しは通し、データの読み出しは拒否する、など。バスで一律に止めると、状態を変えない読み出しまで止まるため）。何もつながっていないポートと、書き込みを受けないデバイスへの書き込みは、今のとおり何も起きない。
* `Uart.takeOutput` は、どの状態でも通す。送信バッファは、ゲストから見えず（送信の準備のビットは、いつも 1）、履歴の対象でもないので、分岐にならない。
* **デバイスを足すときの決まり**（ステップ 4 の HostFS のデバイスから）:
  1. 状態を変える公開の入口（状態を変える読み出しを含む）は、**メソッドで書く**（インスタンスのフィールドに置いた関数にしない。入口の数え方に出ないため）。名前を、そのデバイスの `…Entries`（`Pick`）に入れ、`gated()` で、本物のインスタンスを閉じ込めた関数を渡す。公開の入口は、`entries` の有無で振り分けるだけにし、中身は `private` の `…Now` に置く。
  2. `…Now` の中は、引数を読み・数にし・写しを取ってから、門を確かめ、その直後に状態を変える（(g)）。
  3. 届け先は、変数に取ってから、ふつうの関数として呼ぶ（`listener(change)`。届け先のプロパティを読まない）。
  4. `tests/core/gated-parts.test.ts` の入口の表に足す。表に無い公開のメンバーと、フィールドに置いた関数は、テストが失敗する。表の入口は、門を閉じた 2 つの状態での拒否と、受け手を `Proxy` で包んで、読み書きの途中で門を閉じる確認が、自動で付く（入口を `entries` に入れ忘れると、ここで失敗する）。`…Entries` に名前を入れて、`gated()` で渡し忘れると、型のエラーになる。
  5. **履歴で巻き戻らない、外の状態を持つデバイス**（HostFS。ホストのファイル）は、次も守る（S4a-13 の Codex の勧め。ステップ 4 の設計 S4a-8 で、形を決める）:
     * **外のサービスを呼ぶこと自体を、状態を変える操作に数える**（ファイルの中身の書き込みだけでなく、ハンドルを取る・返す、読み出しの位置を進める、も）。門を確かめるのは、サービスを呼ぶ前。
     * テストは、試験用のサービスに、呼び出しの記録と、外の状態の写しを持たせ、入口の表の「状態の写し」に入れる。**拒否のときに、サービスが 1 度も呼ばれていないこと** を確かめる（デバイスのレジスタを比べるだけでは、サービスを呼んだ後に例外になる形を、見逃す）。
     * **記録の再生で、サービスの呼び出しが増えないこと** を確かめる（`stepForward`・`seek`・`Board.step`・`runBatch`）。
     * **サービスの中からの再入** を、3 つの場面で確かめる: 命令の実行中、公開のデバイスの操作の中、立て直しの間（(e)）。

#### (g) 検査の時点

* 門は、**最初に状態を変える直前** に確かめる。引数の取り出しと検証を先に終え、門の後は、検証を済ませた写しだけを使う（引数の getter の中から `seek()` を呼ばれても、過去位置で状態が変わらない）。門の後に呼び出し元のコードが動く場所は、引数のほかに、受け手（`this`）がある。受け手は、(c) の「本物のインスタンスで動かす」で塞ぐ。

  | 入口 | 先に済ませること | 門の後 |
  | :--- | :--- | :--- |
  | `Board.loadProgram` | `image` の検査と写し（今のまま） | 写しを置く |
  | `MappedMemory.load` | 番地・長さ・値の検査と写し（今のまま） | 写しを置く |
  | `Uart.receive` | 値の写しと検査（今のまま） | FIFO に入れる |
  | `Z80Cpu.setState` | フィールドの検査と写し（今のまま） | 状態に入れる |
| `Z80Cpu.loadPackedState` | 範囲の検査と、**値の写し**（門に従う CPU だけ。渡された並びを、門の後で読まない） | 写しを入れる |
| `MappedMemory.write`、`Uart.write`、`LedArray.write`、`SevenSegmentDisplay.write` | 番地と値を、数にする（`& 0xFFFF`・`& 0xFF`） | 数だけを使う |
  | `PortIOBus.attach` | ポートの並びの写しと検査（今のまま） | 割り当てる |
  | `DiskController.setMedium` | 長さの検査と、**中身の写し**（門に従うディスクだけ。単体で作ったディスクは、Stage 4a の前と同じに、渡された並びを、読みながら、そのまま置く） | 写しを置く |
  | `runBatch` | 上限の読み取りと検査（今のまま） | 1 命令ごとに `board.advance()`（履歴が、位置と門を毎回見る） |

* 入口の始めで、先に門を見て早く断ることは、してよい（大きな入力を読む前に断れる）。ただし、最後の検査は、必ず、状態を変える直前に置く。

#### (h) 入口の棚卸し（`87e86b9` の `src/core`）

種類: **実** = 新しい実行、**入** = 外からの入力、**直** = 部品の直接の変更、**履** = 履歴の消去と切り替え、**立** = 立て直し、**再** = 記録の再生、**読** = 状態を変えない読み出し。

| 部品 | 入口 | 種類 | 過去位置 | Reset が要る |
| :--- | :--- | :--- | :--- | :--- |
| `Board` | `step`・`advance` | 実 / 再 | 再生 | 拒否 |
| | `reset`・`loadProgram` | 立 | 拒否 | 許す |
| | `mode`・`branchPolicy`・`gateState`・`entry`・`lastStep`・`lastTrace`・`totalSteps`・`totalTStates` | 読 | 許す | 許す |
| `runBatch` | — | 実 / 再 | 再生 | 拒否（止まった理由より先） |
| `History` | `advance` | 実 / 再 | 再生 | 拒否 |
| | `seek`・`stepBack`・`stepForward` | 再 | 許す | 許す（履歴は空で、動かない） |
| | `clear`・`reset`・`setRecording`（今と同じ設定でも） | 履 | 拒否 | 拒否 |
| | `capacity`・`branchPolicy`・`recording`・`length`・`position`・`isAtLatest`・`totalSteps`・`totalTStates`・`resultAt`・`traceAt`・`find` | 読 | 許す | 許す |
| `Z80Cpu` | `step`・`advance` | 実 | 拒否 | 拒否（lrexos モードのボードの CPU は、最新位置でも拒否。実行の入口の固定。(d)） |
| | `reset`・`setState`・`requestNmi`・`loadPackedState` | 直 | 拒否 | 拒否 |
| | `getState`・`pc`・`halted`・`iff1`・`interruptPending`・`lastResult`・`lastTrace`・`savePackedState` | 読 | 許す | 許す |
| `MappedMemory` | `write`・`load`・`clear` | 直 | 拒否 | 拒否 |
| | `read`・`peek`・`regions` | 読 | 許す | 許す |
| `PortIOBus` | `attach` | 直 | 拒否 | 拒否（lrexos モードは、固定の後は、いつも拒否） |
| | `read`・`write` | — | デバイスが決める | デバイスが決める |
| `Uart` | `read`（データ）・`write`（データ・制御） | 直 | 拒否 | 拒否 |
| | `receive`・`sendBreak` | 入 | 拒否 | 拒否 |
| | `reset` | 直 | 拒否 | 拒否 |
| | `read`（ステータス）・`interruptRequested`・`peekReceived`・`getState`・`ports` | 読 | 許す | 許す |
| | `takeOutput` | 出力の引き取り | 許す | 許す |
| `LedArray` | `write`・`reset` | 直 | 拒否 | 拒否 |
| | `value`・`isOn`・`getState`・`ports` | 読 | 許す | 許す |
| `SevenSegmentDisplay` | `write`・`reset` | 直 | 拒否 | 拒否 |
| | `digitAt`・`getState`・`ports` | 読 | 許す | 許す |
| `DipSwitch` | `setValue`・`toggle` | 入 | 拒否 | 拒否 |
| | `reset` | 直 | 拒否 | 拒否 |
| | `read`・`value`・`isOn`・`getState`・`ports` | 読 | 許す | 許す |
| `KeyInput` | `setValue`・`setKey` | 入 | 拒否 | 拒否 |
| | `reset` | 直 | 拒否 | 拒否 |
| | `read`・`value`・`isPressed`・`getState`・`ports` | 読 | 許す | 許す |
| `DiskController` | `read`（データ）・`write`（5 つのポート） | 直 | 拒否 | 拒否 |
| | `setMedium` | 入 | 拒否 | 拒否 |
| | `reset` | 直 | 拒否 | 拒否 |
| | `read`（ドライブ・トラック・セクタ・ステータス）・`status`・`readMedium`・`mediumVersion`・`peekBuffer`・`getState`・`ports` | 読 | 許す | 許す |
| 6 種類のデバイス | `changeListener`（書き換えられるプロパティ） | 直 | 代入は拒否（固定） | 代入は拒否（固定。lrexos モードのボードでは、最新位置でも。キー入力も） |

* lrexos モードのボードには、`DiskController` は無く、`KeyInput` は、バスにも履歴にもつながっていない（`board.keys` は、CP/M モードと同じく残る）。どちらも、ほかのデバイスと同じ形で門に従わせ、`DiskController` は、`'forbid'` の門と組み合わせた単体のテストで確かめる（LrexOS の Phase 0 の R6）。
* 読み出しが返すものは、写しか、凍らせた値（`getState`・`regions`・`ports`・`readMedium`・`peekBuffer`・`peekReceived`・`resultAt`・`lastStep`）。例外は、`Z80Cpu.lastTrace`・`Board.lastTrace`・`History.traceAt` が返す使い回しの領域（中身を書ける。「書き換えてはならない」と決めてある）。書き換えても、変わるのは、直前のステップの表示（`lastResult`・`lastStep`）だけで、CPU・メモリ・デバイス・履歴の記録は変わらない（履歴は、命令の実行の中で、記録を写し終えている）。だから、門の対象にしない。
* `src/core/index.ts` が出す、ほかのもの（`decodeInstruction`・`getInstructionInfo`・`screenAddressOf`・`screenMaskOf`・`WatchSet`・定数）は、ボードの状態を持たない。
* HostFS のデバイスの入口は、ステップ 4 の設計で、この表に足す。
* 入口を足したとき・変えたときは、この表とテスト（S4a-4 (b)）を直す。

#### (i) 知っている限界

1. **守るのは、型のついた公開の API まで。** TypeScript の `private`・`readonly` は、実行時には破れる（`as any`、プロパティの書き換え）。そこまでは守らない（今の `private` のフィールドと同じ扱い）。部品を `Proxy` で包んで呼ぶことは、守る範囲に入れる（読み書きをそのまま渡す `Proxy` も、読んだ値を包んで返す `Proxy` も。(c)）。ただし、**`private` のメンバーを、名前で指して読む・すり替えるコード** は、`as any` と同じに、守る範囲の外とする（`Reflect.get(board.memory, 'bytes')` で中の並びを取り出す、`Proxy` が `entries` という名前を見て別の値を返す、など）。
2. **最新位置での部品の直接の変更は、命令の実行を除いて、今のとおり許す。** 履歴を通さずに `board.cpu.setState()` や `board.memory.write()` を呼ぶと、今と同じに、記録と状態がずれうる（`Board` の説明の「直接書き換えたときは、`history.clear()` を呼ぶこと」のまま）。禁止するのは、過去位置と Reset が要る間だけ（LrexOS の要件 HIS-02 の範囲）。**命令の実行だけは別** で、lrexos モードのボードの CPU は、最新位置でも、直接は進められない（(d) の「実行の入口の固定」）。
3. **`board.reset()` はメモリを変えない。** 再生の失敗の後は、ホストが OS を置き直す（`loadProgram`）。
4. **標準モード・CP/M モードで「今のまま」と約束する範囲。** 約束するのは、公開のメソッドとプロパティを呼んだときの動きと、部品が互いの公開の入口を呼ぶつながり（`Board.loadProgram` → `reset()`、`History` → `clear()`・`memory.write`・`cpu.loadPackedState`・デバイスの `changeListener`）まで。届け先（`changeListener`）を呼ぶときの `this` も、前と同じ（Stage 4a の前に `this.changeListener?.(...)` の形で呼んでいた 5 か所は、デバイスを `this` にして呼ぶ。ほかは、`this` なし。S4a-11 の 3）。次は、約束しない: (a) デバイスの `changeListener` は、Stage 4a から、インスタンスのフィールドではなく、クラスのアクセサー（`Object.keys(device)` に出ない。デバイスの中は、アクセサーを通さずに届け先を読むので、継承して差し替えても効かない）。(b) 数の引数に、`valueOf` を持つオブジェクトを渡したときの、変換の時点（`Uart.write` は、送信バッファの古い 1 バイトを捨てる前に、値を数にする）。(c) 公開の入口の中身は、名前の違う `private` のメソッド（`…Now`・`…Guarded`）に移っている（公開の入口は、それを呼ぶだけ。受け手を `Proxy` で包んだときに `Proxy` から見える、メンバーの読み書きの並びは、前と違う。動きは、同じ）。履歴が、作ったときに渡された CPU・メモリを呼ぶときの参照（前は、`private` のフィールドを、受け手から読んでいた。今は、作ったときの参照）も、ここに入る。(d) 履歴が、CPU の `savePackedState` に渡す並びが、どれか（`resultAt` は、最新の位置では、最新の位置へ戻るための控えではなく、結果を作るための領域を渡す。`savePackedState` を継承して、渡された並びを比べれば、見える。返す結果・履歴の検索・位置の移動と状態の戻し方は、前と同じ。S4a-13 の 3）。**ボードの `reset()`・`loadProgram()` が、部品を、受け手の公開のプロパティから読むこと** と、**届け先を、呼ぶだけで、届け先のプロパティ（`call` など）を読まないこと** は、前と同じ（S4a-12 の 2・3）。`DiskController.setMedium` の読み出しの途中の動き（1 回目のレビューの後は、約束しないとしていた）は、前と同じに戻した（S4a-11 の 2）。

### S4a-4. テスト（Z-02 の分）

#### (a) 要求 R1〜R12（LrexOS の Phase 0 と同じ番号）

lrexos モードのボードで、何命令か実行してから過去位置へ戻り、操作が拒否されることと、**PC・レジスタ・RAM・デバイスの状態・履歴の長さと位置が変わらない** ことを確かめる。

| # | 操作 | 期待 |
| :--- | :--- | :--- |
| R1 | UART へ文字を送る（`receive`） | 拒否 |
| R2・R3 | Break を送る（Break の印が無いとき・あるとき） | 拒否 |
| R4 | DIP スイッチを切り替える | 拒否 |
| R5 | DIP スイッチに、今と同じ値を置く | 拒否（変化が無くても） |
| R6 | ディスクを入れ替える | 拒否。中身と版の番号も変わらない（`'forbid'` の履歴と `DiskController` を、ボードを通さずに組む） |
| R7 | 変化を届けないデバイスへの、ホスト側の変更 | 拒否（ステップ 2 では、門に従う試験用のデバイス。ステップ 4 で、HostFS のアップロード） |
| R8 | 記録を止める（`setRecording(false)`） | 拒否 |
| R9 | `Board.reset` | 拒否 |
| R10 | `Board.loadProgram` | 拒否 |
| R11 | 過去位置からの Step・Run（記録の再生）と、最新位置での入力 | 動く。再生で、デバイスの `read`・`write` が呼ばれない |
| R12 | 標準モード・CP/M モード | 今までどおり、過去位置の入力で、先の記録を捨てる |

#### (b) 棚卸しの表の入口

* (h) の表の「拒否」の入口を、1 つずつ、過去位置と Reset が要る状態で呼び、例外の種類と、状態が変わらないことを確かめる。「許す」の入口は、同じ 2 つの状態で通ることを確かめる。
* 表とテストがずれないように、テストは、入口の一覧（部品・入口・種類）を 1 つの表として持ち、そこから作る。部品の公開のメソッドとプロパティの名前を実行時に数え、一覧に無い名前があれば失敗にする（入口を足して、表に書き忘れたときに気づく）。数えるのは、クラスのメソッドとアクセサー。インスタンスのフィールドに置いた関数は、数え方に出ないので、「門に従う部品のインスタンスに、関数のフィールドが無いこと」を、別に確かめる（S4a-12 の 5）。
* 少なくとも、次を名指しで確かめる（LrexOS の Z-09）: 過去位置での `History.clear()`・`reset()`、`board.io.write(0, 65)`・`board.io.attach()`、`board.uart.write()`・`board.uart.reset()`、`board.cpu.step()`・`advance()`・`setState()`・`loadPackedState()`、`board.memory.write()`・`load()`。HostFS のポート（`board.io.read(0x42)`・`board.io.write(0x40, 0x01)`）と HostFS の `reset()` は、ステップ 4。

#### (c) 再生の失敗、知らせ先、検査の時点

* 再生の失敗の後: `advance`・`step`・`runBatch`・外からの入力・`History.clear()`・`reset()`・`setRecording()` が拒否される。`runBatch` は、HALT・ブレークポイントの判定より先に拒否する。`Board.reset`・`loadProgram` は通り、RAM（`loadProgram`）・PC・デバイス・履歴が初期化されてから、新しい命令を実行できる。
* 立て直しの途中で例外が出たら、Reset が要るままである（試験用の、Reset で投げるデバイスで確かめる）。
* 別の `History` を作ってボードのデバイスを渡しても、知らせ先が変わらない。`changeListener` への代入も同じ。
* `MappedMemory.load`・`Board.loadProgram`・`Uart.receive`・`Z80Cpu.setState`・`PortIOBus.attach` の引数の getter から `seek()` を呼んでも、過去位置で状態が変わらない。
* 最新位置に着く途中（最後の記録を当てている間）は、門が開かない。
* lrexos モードで、作った後の `io.attach` が拒否される。
* **lrexos モードの道の確認（2 つのモードを比べる）:** 同じプログラムと同じ操作の並び（実行・戻る・進む・`seek`・入力・記録の切り替え・Reset・プログラムの配置）を、CP/M モードのボードと lrexos モードのボードで行い、分岐にならない操作では、CPU・メモリ・デバイス・履歴の位置と累計が、1 操作ごとに同じになることを確かめる（lrexos モードだけが通る内部の道を、今の動きと照らす。S4a-9 の「設計から変えた点」の 1）。

#### (d) 回帰と性能

* **標準モード・CP/M モードの回帰:** 既存のテスト（249 ファイル・10,183 件）を、テストを変えずに通す。変えるのは、足すテストだけ。
* **性能:** ステップ 1 の前と後、ステップ 2 の後に、同じ機械で、ヘッドレスの連続実行（標準モード。記録あり・なし。`runBatch` で、決まったプログラムを決まった命令数）の速さを測り、実装の記録に書く。連続実行の進み方のテスト（`tests/ui/model/run-scheduler.test.ts`）が通ること。ブラウザでの 4 MHz の確認（画面の実測の速度）は、ステップ 4 の後に 1 回行う。

### S4a-5. 計画

1 ステップを 1 コミットにする。各ステップは、`typecheck`・`lint`・`test`・`build`・`check:dist` を通し、オーナーが確かめてからコミットする。`main` に入れる（画面には出ない。要件書の Stage 4 の「公開サイトとの関係」）。

| ステップ | 中身 | 主なテスト |
| :--- | :--- | :--- |
| 0 | 文書だけ。要件書の Stage 4 の節（確認の後）と、この節。コードは変えない | — |
| 1 | 門と部品。`src/core/gate.ts`、各部品の `gated()` と入口の検査（(c)・(f)・(g)）、`History.forBoard` と内部の道。**`Board` は変えない**（どのボードも、今の作り方のまま。門は開いたまま）。動きは今と同じ | 既存の全テスト（変えない）。門を閉じた部品の単体のテスト。性能の前後 |
| 2 | 分岐の禁止。`History` の `'forbid'`（門の切り替え、再生の失敗、実行の途中の例外、履歴の消去の検査、最後の守り、知らせ先の固定、再入の拒否）、`Board` の作る順（lrexos モードだけ、`gated()` と `forBoard`）と立て直しの道、`runBatch`。lrexos モードの骨組み（全 RAM、デバイス、方針、ポートの固定。HostFS は、まだ無い） | R1〜R12、棚卸しの表の全入口、(c)（2 つのモードを比べる確認を含む） |
| — | Codex のレビュー（Z-02。1 回目と、3 度の再レビュー）と反映（S4a-10〜S4a-13）。ステップ 2 と合わせて、1 つのコミット | — |
| 3 | `HostFsService` の型（core）と `src/hostfs/`（Z-04）。始めに、設計（S4a-7）を足して示す | 単体、FS イメージの検査、import 境界 |
| 4 | HostFS のデバイス（Z-03）、lrexos モードへの接続（Z-01 の完成）、ホスト側の変更の検査（AD-10）。始めに、設計（S4a-8）を足して示す | プロトコル、境界の長さの転送、転送の途中のアップロードの拒否、棚卸しの表の HostFS の行、ブラウザでの 4 MHz の確認 |
| — | Codex のレビュー（2 回目。HostFS）と反映。実装の記録 | — |

* この後は、LrexOS のリポジトリの作業（`z80-lens.ref` を、ステップ 4 の後の `main` のコミットに更新 → BIOS のファイルの関数と転送 → ファイルシステムと FD → `cd`・`pwd`）。
* ステップ 2 で、lrexos モードを骨組みだけ先に入れるのは、`'forbid'` のボードを、公開の作り方（モード）で作ってテストするため。方針を外から選ぶ入口は、作らない。

### S4a-6. 確認事項

| # | 決めること | 勧める答え | 理由 |
| :--- | :--- | :--- | :--- |
| 1 | サブステージの分け方と名前 | 4a（core と `src/hostfs/`。版を上げない。画面に出さない）と、4b（取り込み・画面・解説。v2.0.0）。4b の詳細は、着手の前に定める | LrexOS の Phase 2〜4 と Phase 5a の分かれ目に合う。4b の画面は、LrexOS のシェルとコマンドがそろってから決めるほうが、手戻りが無い |
| 2 | `'lrexos'` を `BoardMode` に足すと、画面の 2 か所（`flow-view.ts`・`ModeToggle.tsx`）で型の誤りが出る（実測） | ステップ 2 で足し、その 2 か所に、**型を通すだけの項目** を足す（番地の領域の名前は CP/M モードと同じ値、モードの名前は仮の文字列）。画面からは選べないので、利用者には見えない。Stage 4b で、正しい中身に替える | 「Stage 4a は core と `src/hostfs/` だけ」の、小さな例外になる。型を広げずに済ます案（lrexos モードだけ別の型にする）は、`board.mode` の型が 2 通りになり、Stage 4b で戻す手間が増える |
| 3 | 最新位置での実行中に、バスやデバイスが例外を投げたとき（今は、履歴を消して投げ直し、そのまま続けられる） | `'forbid'` では、門を「Reset が要る」にする。`'truncate'` は今のまま | 命令が途中まで進んだ状態から、記録なしで続けることになるため。LrexOS の要件 HIS-02 の文は「記録を当てるのに失敗したとき」だけを挙げているので、広げる扱いになる（LrexOS の要件の文も合わせて直す） |
| 4 | 固定したデバイスの `changeListener` を読んだときの値 | `undefined`（代入は例外） | 知らせ先の関数を外へ渡すと、にせの変化を履歴へ届けられる |
| 5 | 標準モード・CP/M モードのボードの作り方 | lrexos モードと同じ道（`gated()`・`forBoard`。門は開いたまま）に一本化する | 道が 1 本なら、既存の 10,183 件が、内部の道も確かめる。2 本にすると、`'forbid'` の道は、足したテストだけが通る |
| 6 | 検査の置き場所 | 門の 2 つのメソッド（`assertOpen`・`assertNotPast`）。LrexOS の設計書は「`History` の 2 つの検査」と書いているが、部品が `History` を知らずに済むよう、門に置く。動きは同じ | 部品（CPU・メモリ・デバイス）は、`History` より先に作る |
| 7 | 再入の拒否（(d)）の範囲 | `'forbid'` だけ | 標準モード・CP/M モードの動きを変えない |
| 8 | Codex のレビューの回数 | 2 回（ステップ 2 の後に Z-02、ステップ 4 の後に HostFS） | Z-02 は、既存の全モードの土台を触る。HostFS を載せる前に、独立した目で確かめる |

* **答え（2026-12-19）:** オーナーが、8 件とも、勧める答えにした。3 は、LrexOS の要件 HIS-02 にも加えた（LrexOS の要件書 0.14）。要件書の Stage 4a の「Reset が要る」の説明にも入れた。
* **5 は、ステップ 1 の中で変えた**（2026-12-19）: 一本化せず、標準モード・CP/M モードは、今の作り方のままにする。理由は S4a-9 の「設計から変えた点」の 1。
* **2 は、ステップ 2 で行った**: `MEMORY_RANGES_BY_MODE`（`src/ui/model/flow-view.ts`）に `lrexos` の項目を足し、`BOARD_MODES`（`src/ui/panels/ModeToggle.tsx`）の型を、画面から選べるモードだけ（`Exclude<BoardMode, 'lrexos'>`）にした。モードの名前の文字列は、足していない（切り替えに並ばないので、要らなかった）。画面の動きは変わらない。

### S4a-7. `HostFsService` の型（core）と `src/hostfs/`（Z-04）

**状況: 実装した（2026-12-19。設計を示したのも、合意も、同じ日。確認事項 (k) は、3 つとも勧める案）。実装の記録と、設計から変えた点は、S4a-9 のステップ 3。Codex のレビューの指摘と、直し方は、S4a-14〜S4a-16（下の (d)・(e)・(f)・(h)・(i)・(j)・(l) は、直した後の形）。** 合わせる正本は、LrexOS のリポジトリの `docs/hostfs-protocol.md`（版 0.12。設計を示した時点は版 0.11 で、確認事項の 3 の答えで 0.12 にした。下では「正本」と書き、章の番号で指す）。

#### (a) 範囲

* **作るもの:** core の型と定数（`src/core/devices/host-fs-service.ts`。`src/core/index.ts` から出す）、`src/hostfs/`（新しい層）、そのテスト（`tests/hostfs/`）、import 境界のテスト、`tsconfig.json` の `include`、`CLAUDE.md` の 3 章の配置の行。
* **作らないもの（ステップ 4。設計は S4a-8）:** HostFS のデバイス、`Board` と `BoardOptions` の変更、Board がサービスへ渡す検査の中身（門・CPU の停止・転送の途中）。ステップ 3 では、core の動くコードは変わらない（型と、定数の表が増えるだけ）。
* **入れないもの（Stage 4b）:** 「Export していない変更」の印、画面、文言。

#### (b) 分担と、検査の順

正本 10 章の分担のとおり。正本 4.0 の検査の順を、次のように割り当てる。

| 順（正本 4.0） | 検査 | 受け持つ側 |
| :--- | :--- | :--- |
| 0〜4 | RESET、あふれの印、未定義の番号、RENAME・RMDIR、入力のバッファの数と LENGTH | デバイス（ステップ 4） |
| 5 | ハンドル（EBADF） | サービス（ハンドルの表を持つ） |
| 6 | パスの形（正本 3.3） | サービス |
| 7 | 操作そのもの（各コマンドの表の順） | サービス |

* デバイスは、パスと書くデータを **バイト列のまま** 渡す。サービスは、STAT と READDIR の結果を、**値**（種類・大きさ・名前）で返す。ポートに並べる形（5 バイトの記録）にするのは、デバイス。
* サービスは、ファイルの木とハンドルの表を持つ。レジスタ・転送のバッファ・記録（コマンドの数など）は、持たない。

#### (c) core の型（`src/core/devices/host-fs-service.ts`）

```ts
/** エラーのコード（正本 5 章）。 */
export const HOST_FS_ERROR = {
  ENOENT: 2, EBADF: 9, EBUSY: 16, EEXIST: 17, ENOTDIR: 20, EISDIR: 21, EINVAL: 22,
  EMFILE: 24, ENOSPC: 28, ENAMETOOLONG: 36, ENOSYS: 38,
  PROTOCOL: 0x80, BAD_COMMAND: 0x81, INTERNAL: 0x82,
} as const;
/** OPEN のモードのビット（正本 4.4）。 */
export const HOST_FS_OPEN_MODE = { READ: 0x01, WRITE: 0x02, CREATE: 0x04, TRUNCATE: 0x08, APPEND: 0x10 } as const;
/** 種類（正本 4.8）。 */
export const HOST_FS_NODE_KIND = { FILE: 1, DIRECTORY: 2 } as const;
/** デバイスとサービスの両方が使う上限（正本 7 章）。 */
export const HOST_FS_PROTOCOL_LIMITS = { HANDLES: 16, TRANSFER_BYTES: 256 } as const;

/** サービスが返すエラー（ENOSYS と、0x80 以上は、デバイスだけが返す）。 */
export type HostFsServiceError = 2 | 9 | 16 | 17 | 20 | 21 | 22 | 24 | 28 | 36;
export type HostFsResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: HostFsServiceError };

/** デバイスが呼ぶ、同期の操作。結果は値で返す。 */
export interface HostFsService {
  /** すべてのハンドルを閉じる（RESET、ボードの Reset）。ファイルの木は変えない。 */
  reset(): void;
  open(path: Uint8Array, mode: number): HostFsResult<{ readonly handle: number; readonly size: number }>;
  close(handle: number): HostFsResult<undefined>;
  read(handle: number, length: number): HostFsResult<Uint8Array>;
  /** 値は、受け取った長さ（1 以上）。 */
  write(handle: number, data: Uint8Array): HostFsResult<number>;
  /** 値は、新しい位置。 */
  seek(handle: number, position: number): HostFsResult<number>;
  stat(path: Uint8Array): HostFsResult<HostFsNodeInfo>;
  unlink(path: Uint8Array): HostFsResult<undefined>;
  mkdir(path: Uint8Array): HostFsResult<undefined>;
  /** 値は、ハンドル。 */
  openDirectory(path: Uint8Array): HostFsResult<number>;
  /** 値は、次の 1 件。一覧の終わりは undefined。 */
  readDirectory(handle: number): HostFsResult<HostFsDirectoryEntry | undefined>;
  closeDirectory(handle: number): HostFsResult<undefined>;
  /** ハンドルの表の写し（状態を変えない）。 */
  handles(): readonly HostFsHandleState[];
}

/** ボードへ渡すもの。ボード（のデバイス）が、作るときに 1 度だけ `connect` を呼ぶ。 */
export interface HostFsProvider {
  connect(link: HostFsBoardLink): HostFsService;
}
/** ボードがサービスへ渡す、検査と知らせ。 */
export interface HostFsBoardLink {
  /** ホスト側の変更の前に、サービスが呼ぶ。許さないときは、例外を投げる。 */
  assertHostChange(kind: 'upload' | 'replace'): void;
  /** 木の全体を置き換えた直後に、サービスが呼ぶ（デバイスが、レジスタと転送の状態を初期化する）。 */
  replaced(): void;
}
```

* `HostFsNodeInfo` は `{ kind: 1 | 2; size: number }`、`HostFsDirectoryEntry` は、それに `name: Uint8Array` を足したもの。`HostFsHandleState` は、番号・種類・パス（文字列）と、ファイルならモードと位置、ディレクトリなら位置と件数。
* **`src/hostfs/` は、core から型だけを import する**（要件書の Stage 4a）。定数の値は、`src/hostfs/` にも書き、`typeof HOST_FS_ERROR` などの型を付ける（名前と値が 1 つでも違えば、型のエラーになる）。

#### (d) 受け渡しの決まり

* **バイト列は、どちらの向きも写し。** サービスの入口は、受け取ったバイト列を、**始めに 1 度だけ、サービスの持ち物の、ふつうの `Uint8Array` に写し**、その後は、写しだけを使う（受け取ったものは、2 度と読まない）。写すときに、呼び出し元のコードを動かさない: 受け取るのは、本物の `Uint8Array`（派生クラスのインスタンスを含む）だけで、長さと中身は、言語が持つ、型付き配列の元の読み方で読む（`bytes.ts`）。`Proxy` で包んだものは、読まずに断る（`TypeError`）。渡されたものの `length`・`slice`・`subarray`・イテレーターは、読まない（S4a-14 の 1・2・4）。サービスは、ファイルの中身の写しを返す。受け取った側が、後で書き換えても、渡した側は変わらない（転送のバッファと、ファイルの中身を、境界の向こうへ貸さない）。ゲストのコマンドは、1 回が 256 バイトまでなので、写しの負担は小さい。ホスト側の `writeFile`（1 MiB まで）と `importImage`（8 MiB まで）は、検査（`assertHostChange`）の前に、その大きさを写す（上限を超えるものは、写さずに、本物の長さだけを見る。S4a-15 の 3、S4a-16 の 12）。切り離された（detached）領域の上の配列は、受け取らない（S4a-16 の 9）。
* **ゲストが起こせる誤りは、値で返す**（正本 10 章「結果は値で返し、例外を使わない」）。**呼ぶ側の約束の違反は、例外**（`RangeError`・`TypeError`）にする。約束は、パスが 0〜256 バイトの `Uint8Array`、モードと位置が 0〜`0xFFFFFFFF` の整数、ハンドルが 0〜255 の整数、READ の長さが 1〜256 の整数、WRITE のデータが 1〜256 バイトの `Uint8Array`。デバイスは、正本 4.0 の 0〜4 でこれを満たしてから呼ぶので、例外が出たら Z80-Lens の不具合（デバイスが INTERNAL にする。HP-09）。
* **コマンドの仕事は、ファイルの大きさに比例しない**（正本 10 章）。ファイルの中身は、4 KiB のかたまりの並びで持つ（READ・WRITE は、多くて 2 つのかたまりに触れる。TRUNCATE と UNLINK は、中身を写さない）。開いているかどうかは、ファイルごとの数（読むハンドルの数・書くハンドルの数）で答える。OPENDIR は、一覧を名前のバイト順に並べて写す（多くて 1,024 件）。

#### (e) `connect` と、ホスト側の変更の守り

* **ゲストの操作（`HostFsService`）は、`connect` が返す 1 つだけ。** サービスの公開の面（下の (h)）には、ゲストの操作が無い。ボードにつないだ後は、デバイスだけが、ファイルを開く・読む・書く・位置を進める、を呼べる。
  * 理由: 画面やテストが、過去位置で、サービスのゲストの操作を直接呼ぶと、巻き戻らない HostFS だけが進み、最新位置に戻ったときに CPU・メモリと食い違う（Z-02 が防ぐものと同じ）。デバイスの入口の門（ステップ 4）を通らない道を、作らない。
* `connect` は、**1 度だけ**（2 度目は例外）。1 つのサービスを、2 つのボードにつながせない（片方が過去位置でも、もう片方から変えられるため）。`link` の 2 つの関数を読む途中で、中から `connect` が呼ばれたら、先につながったほうだけが残る（読んだ後に、もう 1 度確かめる）。2 つの関数は、つないだときに読んだものを、使い続ける（受け手は、渡された `link`。S4a-14 の 3）。`link` は、2 つの関数を持つものなら、関数でもよい（S4a-16 の 10）。
* **ホスト側の変更**（アップロード・全体の置き換え）は、つないだ後は、変える前に `link.assertHostChange(kind)` を呼ぶ。例外が出たら、断られた操作は、何も変えていない（検査の中から呼ばれた、別の操作の結果は、残る。サービスは、入れ子の操作を、まとめて取り消さない）。つなぐ前は、検査なしで通る（初期 FS を入れる。LrexOS の道具とテストが、ボードなしで使う）。`connect` が、`link` の 2 つの関数を読んでいる間も、まだ、つなぐ前（S4a-16）。
* **順:** 引数の写し（呼び出し元のコードは、動かない。(d)）→ `assertHostChange` → 検証 → 変更 →（全体の置き換えなら）`link.replaced()`。検証を検査の後に置くので、検査の中から再入されても、古い検証の結果で変えない。
* **`link.replaced()` は、例外を投げない約束**（ボードの側）。呼ばれた時点で、木の入れ替えと、ハンドルを捨てることは、済んでいる。投げても、サービスは木を戻さず、例外を、`importImage` を呼んだ側へ、そのまま伝える（S4a-14 の 5）。知らせの後で、サービスは、木にもハンドルにも触れない（知らせの中で成功した操作の結果は、残る。知らせの中から、もう 1 度、全体を置き換えたら、内側の木が残る。S4a-15 の 5、S4a-16 の 8）。
* **公開の面は、関数の組**（`createHostFs()` が返す、凍結したオブジェクト。どの関数も、中の状態を閉じ込めていて、受け手（`this`）を使わない）。`Proxy` で包んでも、検査と変更の間に、呼び出し元のコードは入らない（S4a-3 (c) の「本物のインスタンスで動かす」と同じ考え方）。`connect` が返すゲストの操作も、同じ作り。
* `link` が何を確かめるか（門・立て直しの間・CPU の停止・転送の途中）と、`replaced()` でデバイスが何をするかは、ステップ 4（S4a-8）。

#### (f) `src/hostfs/` のファイル

| ファイル | 中身 |
| :--- | :--- |
| `index.ts` | 公開の入口 |
| `limits.ts` | 上限（正本 7 章・9.3）と、core の表と同じ値の定数 |
| `utf8.ts` | UTF-8 の厳しい検査（最短の形・サロゲートなし・`U+10FFFF` まで）、文字列との変換（孤立したサロゲートのある文字列は、変換できないと答える）、バイト列の順の比較 |
| `base64.ts` | 正規の base64（RFC 4648）の符号化と、検査つきの復号 |
| `bytes.ts` | 受け取ったバイト列を、呼び出し元のコードを動かさずに、サービスの持ち物に写す（S4a-14 で足した） |
| `path.ts` | パスの形の検査（正本 3.3 の表を、上の行から、パス全体に当てる） |
| `file-data.ts` | ファイルの中身（4 KiB のかたまり） |
| `tree.ts` | ファイルの木（ディレクトリ・ファイル、内容の合計、数、深さ、予約のディレクトリ） |
| `host-fs.ts` | `createHostFs`。ハンドルの表、ゲストの操作、ホスト側の入口、`connect` |
| `image.ts` | FS イメージ（JSON）の読み込みの検査（正本 9.3）と、正規の形の書き出し（正本 9.2） |
| `types.ts` | 公開の型（結果と、誤りの種類） |

* **ブラウザーと Node.js の API を使わない**（`TextEncoder`・`TextDecoder`・`atob`・`btoa` も）。UTF-8 と base64 は、自前で書く。`tsconfig.json`（`lib` は ES2022 だけ、`types` は空）の `include` に `src/hostfs` を足し、型検査で確かめる（型検査が防ぐのは、ES2022 に無い大域の名前を使うこと。import の行き先（React、core の値、ほかの層）は、境界のテストが、構文木で確かめる。行き先が式の、動的な import は、境界のテストも、行き先までは追わない。S4a-14 の 8）。`JSON.parse` は使う（HP-13）。
* 名前の比べ方と並べ方は、UTF-8 のバイト列（HP-02）。JavaScript の文字列の順（UTF-16）は、補助面の文字で食い違うので、使わない。書き出しの並びは、**パス全体** のバイト列の順（`/a`・`/a-b`・`/a/b` の順。木をたどる順とは違う）。
* 上限は、正本の値に固定する（作るときに変えられない）。予約のディレクトリだけが、作るときの設定（`reservedDirectories`。LrexOS の値 `['/dev']` を、定数で出す）。サービスは、予約のディレクトリを作らない（正本 9.2 のとおり、空のサービスの書き出しは、LrexOS の検査 11 で拒否される形になる）。

#### (g) ゲストの操作

正本 4.4〜4.11 の表の行を、そのままの順で検査する。足して決めることは無い。確かめる点だけを挙げる。

* OPEN の順: モード → 途中の名前 → EISDIR → ENOENT → 予約（EINVAL）→ EBUSY → EMFILE → 作る（ENOSPC）・TRUNCATE。パスの形（順 6）は、モードの検査（順 7）より先。
* WRITE が受け取る長さ: 終わりを `min(位置 + 長さ, 1 MiB, 今の大きさ + 全体の空き)` までにする。0 以下なら ENOSPC で、位置も大きさも変えない。APPEND は、先に位置を末尾にする。位置が大きさを超えていたら、大きさに合わせる（HP-05）。
* MKDIR の深さは、作るディレクトリの名前の数（17 以上は ENOSPC）。数の上限は、ルートを除いて 1,024。

#### (h) ホスト側の入口（`createHostFs()` が返すもの）

| 入口 | すること | 検査（`link`） |
| :--- | :--- | :--- |
| `connect(link)` | ゲストの操作を返す（1 度だけ） | — |
| `stat(path)`・`list(path)`・`readFile(path)` | 種類と大きさ、一覧（名前のバイト順）、中身の写し | 無し（読むだけ） |
| `exportImage()` | 正規の形の FS イメージ（バイト列） | 無し（読むだけ） |
| `handles()`・`isOpen(path)` | ハンドルの表の写し、開かれているか | 無し（読むだけ） |
| `writeFile(path, data)` | アップロード（正本 9.4） | `'upload'` |
| `importImage(image)` | 全体の置き換え（Import と、初期 FS への初期化）。成功したら、ハンドルをすべて捨てる | `'replace'` |

* パスは、文字列で受ける。結果は、値（`{ ok: true, value }` か `{ ok: false, error }`）。誤りは、種類の名前だけを持ち、文は持たない（画面の辞書が作る。Intel HEX の読み込みと同じ）。
* `writeFile` の検査の順: パスの形（`invalid-path`・`name-too-long`）→ 途中の名前（`not-found`・`not-directory`）→ ディレクトリ（`is-directory`。ルートを含む）→ 新しくて、親が予約（`reserved`）→ 開かれている（`busy`）→ 1 MiB を超える（`file-too-large`）→ 新しくて、数の上限（`too-many-entries`）→ 全体の上限（`no-space`。置き換える前の大きさを引いて数える）。
* 全体の置き換えは、検査（下の (i)）をすべて通ってから、木を入れ替える。拒否したとき（誤りを値で返すとき）、その操作は、今の木もハンドルも変えない。ボードの検査が例外を投げたときも、同じ（検査の中から呼ばれて成功した、別の操作の結果は、残る。(e)。S4a-16 の 11）。

#### (i) FS イメージ

* **読み込み**（正本 9.3）: 大きさ（8 MiB）→ UTF-8（先頭の BOM は取る）→ `JSON.parse` → 検査 3〜11。誤りは、種類と、何番目のエントリーかと、そのパス（分かるとき）を返す。
* **検査の当て方:** 番号 1 つを、すべてのエントリーに、並びの順に当ててから、次の番号へ進む（パスの規則（正本 3.3）と同じ当て方。確認事項の 3）。番号の中の順は、5: オブジェクト → `type` → キー、6: 文字列 → 孤立したサロゲート → 正本 3.3（ルート `/` は誤り）、7: 文字列 → 正規の base64 → 1 MiB、10: 深さ → 合計、11: あるか（予約のディレクトリの設定の順）→ 中にエントリーが無いか（エントリーの並びの順。S4a-14 の 6）。
* 検査 11（LrexOS の約束）は、サービスの予約のディレクトリのそれぞれに当てる（`'dir'` のエントリーとしてあり、中にエントリーが無い）。予約のディレクトリが無い設定では、何も確かめない。
* **書き出し**（正本 9.2）: 文字列を組み立ててから、UTF-8 にする。JSON の文字列のエスケープは、`"`・`\` と、制御文字（`\u00xx`。名前に制御文字は無いので、木からの書き出しでは出ない）。

#### (j) テスト（`tests/hostfs/`）

| ファイル | 確かめること |
| :--- | :--- |
| `utf8.test.ts`・`base64.test.ts` | 境界（長すぎる形、サロゲート、`U+10FFFF` の次、途中で切れた並び。正規でない base64 の各形）。往復 |
| `path.test.ts` | 正本 3.3 の表の各行と、複数の誤りに当たる場合（正本の例の 2 つを含む） |
| `guest.test.ts` | 正本 4.4〜4.11 の表の各行と、その順。HP-04 の組み合わせ、ハンドルの番号、すべてか無しか（失敗の前後で、木とハンドルの表が同じ）、転送の境界（1・255・256 バイト、長さ 0・1・255・256・257・512・1 MiB のファイル）、上限のちょうどと 1 つ超え、空きが 255・256・257 バイトのときの 512 バイト、予約のディレクトリ |
| `host.test.ts` | (h) の表の各入口、`writeFile` の検査の順、`connect` の 1 度きり、**検査が例外を投げたら、断られた操作は、何も変えないこと**（検査の中で成功した、別の操作の結果は、残ること。S4a-16 の 6）、検査の中からの再入、`replaced()` の呼ばれる時点、`Proxy` で包んだ受け手、渡したバイト列・返ったバイト列を書き換えても中が変わらないこと |
| `image.test.ts` | 正本 9.3 の各検査の失敗と、その順。往復の 2 通り（正規の形は、同じバイト列。正規でないが受け入れる形は、2 度目から同じバイト列）。書き出しの並び（`/a`・`/a-b`・`/a/b`、補助面の文字） |
| `boundaries.test.ts` | `src/hostfs/` が import するのは、中と、core の公開の入口の型だけ。core などのほかの層は、`src/hostfs/` を import しない |
| `protocol-constants.test.ts` | core の定数の値と、サービスの上限の値が、正本の表と同じ。`src/hostfs/` の表が、core の表と同じ（設計では `tests/core/devices/host-fs-service.test.ts` だった。S4a-9 のステップ 3 の「設計から変えた点」の 1） |

* 各テストに、正本の章と `HP-` の番号を書く。既存のテストは、変えない。
* 連続実行の道（CPU・履歴・バス）は変わらないので、このステップでは、性能を測らない（ステップ 4 で測る）。

#### (k) 確認事項

| # | 決めること | 勧める答え | 理由 |
| :--- | :--- | :--- | :--- |
| 1 | サービスを、ボードへ渡す形 | `HostFsProvider.connect(link)` が、ゲストの操作（`HostFsService`）を 1 度だけ返す形（(e)）。ホスト側の変更は、`link` の検査を通す | 過去位置で、サービスを直接呼んで HostFS だけを進める道が、作りとして無くなる。別の案（1 つのオブジェクトにゲストの操作も載せ、変更のたびに検査を呼ぶ）は、命令の実行中のデバイスからの呼び出しと、ホストからの呼び出しを、検査が見分ける必要があり、抜けやすい |
| 2 | UTF-8 と base64 | 自前で書く（`TextEncoder`・`atob` などを使わない） | 要件書の「React・DOM・Node 非依存」のうち、大域の API を使わないことを、`tsconfig.json` の型検査で、機械的に守れる（import の行き先は、境界のテスト。S4a-14 の 8）。正本が求める厳しい検査（最短の形、正規の base64）は、どちらにしても自前の確認が要る |
| 3 | FS イメージの検査（正本 9.3）の当て方 | 番号 1 つを、全エントリーに当ててから、次の番号へ進む。**正本に、この 1 文と、番号の中の順（(i)）を足す**（LrexOS の `hostfs-protocol.md` を版 0.12 に。動きの約束は変えない） | 正本は「上から順に検査し、最初に当たった誤り」とだけ書いていて、2 つ目のエントリーの検査 5 の誤りと、1 つ目のエントリーの検査 7 の誤りの、どちらを返すかが決まらない。パスの規則（正本 3.3）は、この当て方を明記している |

* **答え**（2026-12-19。オーナー）: 3 つとも、勧める案。3 は、正本を版 0.12 にした（9.3 に「検査の当て方」と、番号の中の順を足した。動きの約束は変えていない）。

#### (l) 選んだ点（正本と要件に無い細部）

1. バイト列の受け渡しは、どちらの向きも写し（(d)）。
2. 呼ぶ側の約束の違反は、例外にする（(d)）。
3. ファイルの中身を、4 KiB のかたまりで持つ（(d)）。
4. 公開の面を、関数の組にする（クラスのインスタンスにしない。(e)）。
5. ホスト側の入口の誤りを、種類の名前で返す。`writeFile` の検査の順（(h)）。
6. 上限は固定し、予約のディレクトリだけを設定にする。サービスは、予約のディレクトリを作らない（(f)）。
7. `HostFsBoardLink` に、`replaced()` を持たせる（正本 8 章の「全体の置き換えは、RESET と同じ初期化をする」を、デバイスへ届けるため。(c)）。
8. バイト列は、本物の `Uint8Array` だけを受け取り、`Proxy` で包んだものは断る。つなぎの関数は、つないだときのものを使い続ける。`replaced()` の例外では、木を戻さない（Codex のレビューの後に選んだ。S4a-14 の「選んだ点」）。
9. つなぎは、2 つの関数を持つものなら、関数でも受け取る。切り離された領域の上の配列は、受け取らない（S4a-16 の「選んだ点」）。

### S4a-9. 実装の記録

（S4a-8 は、HostFS のデバイスの設計のために空けてある）

#### ステップ 1（門と部品。2026-12-19）

* **作ったもの:**
  * `src/core/gate.ts`（新しい）: `BoardGate`（`assertOpen`・`assertNotPast`・`state`・`isOpen`・`code`）、`BoardGate.create()`（門と、状態を変える操作の組）、いつも開の門（`OPEN_GATE`）、`PastPositionError`・`ResetRequiredError`、`Gated`（部品と内部の道の組）。
  * `Z80Cpu`・`MappedMemory`・`PortIOBus`・6 種類のデバイスに、`gated()` と、状態を変える公開の入口の検査。デバイスは、共通の土台 `GatedDevice`（`src/core/devices/device.ts`）に載せた（→ Codex のレビューの後、土台のクラスをやめ、各デバイスが `DeviceCore` を持つ形に変えた。S4a-10 の 2）。
  * `History.forBoard`（部品の内部の道で記録を当てる）と、公開の `clear()`・`reset()`・`setRecording()` の検査。履歴の中の後始末は、門を見ない `discard()`・`resetRecords()` に分けた。
  * `src/core/index.ts` から、2 つの例外と `GateState` の型を出した。`BoardGate` などは出していない。
* **変えていないもの:** `Board`（`src/core/board/`）、命令の実行（`src/core/cpu/` の `z80.ts` の外）、`src/core` の外。標準モード・CP/M モードの動き。方針（`'forbid'`）と門の切り替えは、まだ無い（ステップ 2）。
* **設計から変えた点:**
  1. **標準モード・CP/M モードのボードは、今の作り方のままにする**（S4a-6 の 5 は、一本化だった）。一本化を試すと、既存のテスト 3 件が落ちた（**実測**。`tests/core/board/time-travel-boundaries.test.ts` の「履歴の適用失敗と累計」）。この 3 件は、公開の `board.memory.write` を差し替えて、記録の再生の失敗を作る。履歴が内部の道で書くと、差し替えが効かない。要件書の完了条件は「既存の全テストが、**テストを変えずに** 通ること」なので、要件に合わせた。標準モード・CP/M モードは、履歴が呼ぶ公開の入口まで、今と同じになる。lrexos モードだけが通る内部の道は、足すテスト（S4a-4 (c) の「2 つのモードを比べる」）で確かめる。
  2. **1 命令ごとに通る 2 か所（`Z80Cpu.advance`・`MappedMemory.write`）の検査は、門の状態の番号（`gate.code`）を直接比べる。** `assertOpen` の呼び出しのままでは、記録なしの連続実行が約 9% 遅くなった（**実測**。下の表）。そのため、`code` を、読めるフィールド（型の上は `readonly`）にした。比べる相手の定数は、各ファイルに写しを置く（import した定数を 1 命令ごとに読むと、テストの実行環境（Vitest・vite-node）では、読むたびにモジュールをたどり、約 15% 遅くなった。**実測**）。写しと `gate.ts` の値が同じことは、テストが確かめる。
  3. `DiskController.setMedium` は、渡された並びの写しを先に取り、門の後は、写しだけを置く（S4a-3 (g) のとおり）。標準モード・CP/M モードの動きは変わらない。（後で直した: 写しを先に取ると、標準・CP/M でも、読み出しの途中の動きが変わっていた。今は、門に従うディスクだけが、写しを取る。S4a-11 の 2）
* **性能**（ヘッドレス。標準モード。`runBatch` で 3,000,000 命令を 7 回測った中央の値。同じ機械で、変更の前と後を続けて測った。プログラムは、メモリへの書き込み 1 回と LED への出力 1 回を含む 7 命令のループ。Apple シリコンの Mac、Node 24、vite-node）:

  | 状態 | 記録あり | 記録なし |
  | :--- | :--- | :--- |
  | 変更の前（`92ac6a8`） | 15.6〜15.9 M 命令 / 秒 | 27.7〜28.6 M 命令 / 秒 |
  | 検査をメソッドの呼び出しにした形 | 15.6〜15.8 | 25.3〜26.0（約 9% 遅い） |
  | 検査を、import した定数との比較にした形 | 14.1〜14.7 | 22.8〜23.6 |
  | 変更の後（今の形） | 15.7〜16.8 | 27.5〜28.2 |

  * 4 MHz の連続実行に要るのは、約 0.4 M 命令 / 秒（T ステートで 4 M / 秒）。どの形でも、35 倍以上の余裕がある（表の最小の 14.1 ÷ 0.4。始めは「50 倍以上」と書いていた。計算の誤り。S4a-12 の 6）。変更の後は、変更の前と、測り方のぶれの中で同じ。
  * ブラウザでの 4 MHz の確認は、ステップ 4 の後（計画のとおり）。
* **テスト:** 既存のテスト（249 ファイル・10,183 件・スキップ 1 件）は、テストを変えずに通る。足したテストは 2 ファイル・274 件（`tests/core/gate.test.ts`・`tests/core/gated-parts.test.ts`）。合わせて 251 ファイル・10,457 件が通り、1 件がスキップ。`typecheck`・`lint`・`build`・`check:dist` も通る。
  * 足したテストは、部品ごとの入口の表から作る。門の 2 つの閉じた状態で、状態を変える入口が、何も変えずに拒否すること、読み出しが通ること、内部の道が門を見ないこと、引数を読む途中で門が閉じたら何も変えないこと、届け先の固定、ポートの固定を確かめる。部品のメンバーの名前を実行時に数え、表に無い名前があれば失敗にする。
  * 足したテストが効くことの確認: 検査を 1 つずつ外す・内部の道を公開の入口に替えるなど、25 通りの変更を 1 つずつ入れ、どれも、足したテストが失敗になることを確かめた（確かめた後、元に戻した）。
* **測るのに使った道具:** `npx vite-node`（Vitest が使う実行の仕組みと同じもの）。リポジトリには足していない（`package.json` は変えていない）。

#### ステップ 2（分岐の禁止と、lrexos モードの骨組み。2026-12-19）

* **作ったもの:**
  * `History` の `'forbid'`（`src/core/history/history.ts`）: 門の切り替え（最新位置を離れる前に閉じ、最後の記録を当て終えてから開く）、再生の失敗と実行の途中の例外で「Reset が要る」、Reset が要る間の新しい実行の拒否、再入の拒否、最後の守り、届け先の固定。`branchPolicy`（読むだけ）を足した。
  * `Board`（`src/core/board/board.ts`）: `'lrexos'` のモード（`LREXOS_MEMORY_MAP`。全 64 KB が RAM）、2 つの作り方（標準・CP/M は今のまま。lrexos は、`gated()`・`History.forBoard`・ポートの固定）、`branchPolicy`・`gateState`、立て直しの道（`reset()`・`loadProgram()`）。
  * `runBatch`（`src/core/board/run.ts`）: Reset が要るボードを、上限を読んだ後、止まった理由より先に断る。
  * `src/core/index.ts` から、`HistoryBranchPolicy` の型、`LREXOS_MEMORY_MAP`、`branchPolicyOf` を出した。
  * 画面の型を通すための 2 か所（S4a-6 の 2）。
* **まだ無いもの:** HostFS のデバイス（lrexos モードのポート `0x40`〜`0x4F` には、何もつながっていない）と、`src/hostfs/`（ステップ 3・4）。lrexos モードは、画面・URL・MCP からは作れない（`new Board({ mode: 'lrexos' })` を呼ぶのは、テストだけ。**確かめた**: `src/core` の外で `Board` を作るのは `workbench.ts`（標準か CP/M）と `mcp/session.ts`（標準）の 2 か所）。
* **設計から変えた点:**
  1. **再入の拒否を、動かない移動にも広げた。** 設計は「`advance`・`seek`・`stepBack`・`stepForward`・`clear`・`reset`・`setRecording` を断る」だった。実装の始めは、同じ位置への `seek`、位置 0 での `stepBack`、最新位置での `stepForward` が、検査の前に戻っていた。門の拒否と同じに、操作の種類で断るようにそろえた。
  2. **`setRecording()` は、今と同じ設定でも、門を確かめる。** ステップ 1 では、同じ設定なら、検査の前に戻っていた（ステップ 1 のテストも、そう書いていた）。S4a-3 (a) の「拒否は、操作の種類で決める」に合わせ、ステップ 1 で足したテストの 1 か所を直した（Stage 4a の前からあるテストは、変えていない）。標準モード・CP/M モードでは、門がいつも開いているので、動きは変わらない。
  3. **`Board.reset`・`loadProgram` も、命令の実行中と、記録を当てている途中は断る**（`'forbid'` だけ）。設計は、履歴の入口だけを挙げていた。デバイスやサービスの中から立て直しを呼ばれると、実行の途中の CPU と履歴を、内部の道で初期化してしまうため。履歴の内部の道に `isBusy()` を足した。
  4. **最後の守りの条件を、「過去位置」から「門が閉じている間」に広げた**（Reset が要る間に届いた変化も、戻して投げる）。
  5. **記録を切っているときの 1 命令は、`'forbid'` だけ、別の関数（`advanceUnrecorded`）を通す。** 実行中の印と、例外のときの「Reset が要る」のために `try` が要るが、`'truncate'` の道に置くと、記録なしの連続実行が 1〜3% 遅くなった（**実測**）。`'truncate'` の道は、Stage 4a の前と同じ形に戻した。
  6. **モードの名前の仮の文字列は、足さなかった**（S4a-6 の 2 の答えの一部）。`BOARD_MODES` の型を狭めるだけで、型が通ったため。
* **性能**（測り方は、ステップ 1 と同じ。ステップ 1 のコミット `ec92a73` を別の場所に取り出し、同じ機械で、前と後を交互に 2 回ずつ測った）:

  | 状態 | 記録あり | 記録なし |
  | :--- | :--- | :--- |
  | ステップ 1 の後（`ec92a73`。標準モード） | 15.6〜15.7 M 命令 / 秒 | 27.4〜29.2 M 命令 / 秒 |
  | ステップ 2 の後（標準モード） | 16.6〜16.7 | 29.1〜29.5 |
  | ステップ 2 の後（CP/M モード） | 16.6 | 29.6 |
  | ステップ 2 の後（lrexos モード） | 15.5 | 27.6 |

  * 標準モードは、ステップ 1 の後と、測り方のぶれの中で同じ。lrexos モードは、CP/M モードより約 7% 遅い（内部の道と、`'forbid'` の検査の分）。4 MHz に要る約 0.4 M 命令 / 秒の、35 倍以上。
* **テスト:** 255 ファイル・10,640 件が通り、1 件がスキップ。Stage 4a の前からある 249 ファイル・10,183 件は、テストを変えずに通る（**確かめた**: `git diff 87e86b9 -- tests` に出るのは、Stage 4a で足したファイルだけ）。ステップ 2 で足したのは 4 ファイル・183 件。`typecheck`・`lint`・`build`・`check:dist` も通る。

  | ファイル | 件数 | 確かめること |
  | :--- | :--- | :--- |
  | `tests/core/history/forbid.test.ts` | 36 | 部品と `History.forBoard` を、ボードを通さずに組む。門の切り替えの時点、再生の失敗、実行の途中の例外、再入の拒否、最後の守り、`'truncate'` が今までどおりであること |
  | `tests/core/history/forbid-devices.test.ts` | 6 | R6（ディスクの入れ替え）と R7（変化を届けない、試験用のデバイスへの、ホスト側の変更） |
  | `tests/core/board/lrexos-mode.test.ts` | 137 | lrexos モードの骨組み、R1〜R5・R8〜R12、棚卸しの表の入口（過去位置と Reset が要る状態で、拒否 42・読み出し 63）、立て直し、検査の時点（引数を読む途中の `seek()`） |
  | `tests/core/board/lrexos-differential.test.ts` | 4 | 2 つのモードを比べる（決めた並びと、種の決まった乱数の並び 3 本 × 600 操作。1 操作ごとに、CPU・メモリの全体・デバイス・履歴の位置と累計・直前の結果・UART の出力を比べる） |

  * **テストの中だけで行う差し替え:** lrexos モードのボードには、ステップ 2 では、公開の API から、記録の再生を失敗させる道も、立て直しを失敗させる道も無い（届け先は固定で、履歴と Reset は内部の道を通り、今のデバイスは例外を投げない。投げうるのは、ステップ 4 の HostFS のサービス）。そこで、ボードのテストは、(1) 実行の途中の例外を、I/O のバスが呼ぶデバイスの公開のメソッドの差し替えで作り、(2) 再生の失敗と、立て直しの失敗を、`private` を破って作る（履歴に、失敗する変化を届ける。Reset の道に、投げる関数を足す）。部品だけで組むテスト（`forbid.test.ts`）は、差し替えを使わず、試験用の「デバイスの内部の道」で同じことを確かめる。ステップ 4 で、HostFS のサービスを使う形のテストを足す。
  * 足したテストが効くことの確認: `history.ts`・`board.ts`・`run.ts` の検査を 1 つずつ外す・順を変える・内部の道を公開の入口に替えるなど、60 通りの変更を 1 つずつ入れ、どれも、足したテストが失敗になることを確かめた（始めは 4 通りが通ってしまったので、テストを足した。確かめた後、元に戻した）。
* **知っていること:** lrexos モードの `board.keys` は、バスにも履歴にもつながっていないので、届け先は固定していない（門には従う。値を変えても、CPU からは見えない）。→ **Codex のレビューの後、空のまま固定する形に変えた**（S4a-10 の 3）。このステップの記録の件数と速さは、レビューの反映の前のもの。反映の後の数は、S4a-10。

#### ステップ 3（`HostFsService` の型と `src/hostfs/`。2026-12-19）

（この記録は、Codex のレビューの前のもの。レビューの後に、`src/hostfs/bytes.ts` を足し、引数の受け取り方・`connect`・検査 11 の順を直した。直した後の件数と、変異の数は、S4a-14〜S4a-16。今の `src/hostfs/` は 11 ファイル（S4a-7 (f) の表）。型検査だけで分かることの範囲は、S4a-14 の 8 のとおり。）

* **作ったもの:**
  * `src/core/devices/host-fs-service.ts`（新しい）: 定数の表 4 つ（`HOST_FS_ERROR`・`HOST_FS_OPEN_MODE`・`HOST_FS_NODE_KIND`・`HOST_FS_PROTOCOL_LIMITS`）と、型（`HostFsService`・`HostFsProvider`・`HostFsBoardLink`・`HostFsResult` など）。`src/core/index.ts` から出した。動くコードは無い。
  * `src/hostfs/`（新しい層。10 ファイル）: S4a-7 (f) の表のとおり。入口は `createHostFs(options)`（`index.ts`）。
  * `tsconfig.json` の `include` に `src/hostfs` を足した（`lib` が ES2022 だけの設定で型検査が通るので、`TextEncoder`・`atob`・DOM・Node.js の API を使っていないことが、機械的に分かる）。`CLAUDE.md` の 3 章に、`hostfs/` の行を足した。
  * 正本（LrexOS のリポジトリの `docs/hostfs-protocol.md`）を、版 0.12 にした（9.3 に、検査の当て方と、番号の中の順を足した。S4a-7 (k) の 3）。
* **変えていないもの:** core の動くコード（`Board`・CPU・バス・履歴・デバイス）、`src/ui/`、`src/mcp/`、`package.json`（足した包みは無い）。標準モード・CP/M モード・lrexos モードの動きは、ステップ 2 の後と同じ（lrexos モードのポート `0x40`〜`0x4F` には、まだ何もつながっていない。HostFS のデバイスは、ステップ 4）。`src/hostfs/` を import するのは、テストだけ。
* **設計から変えた点:**
  1. **定数のテストの置き場所。** 設計は `tests/core/devices/host-fs-service.test.ts` だった。`src/hostfs/limits.ts` の表が core の表と同じ値であることも、同じテストで比べるので、`tests/hostfs/protocol-constants.test.ts` に置いた（core のテストが、`src/hostfs/` を import しない）。
  2. **孤立したサロゲートを調べるだけの関数は、作らなかった。** 設計の (f) は、`utf8.ts` に「孤立したサロゲートの検査」を挙げていた。文字列を UTF-8 にする関数（`encodeUtf8`）が、孤立したサロゲートのある文字列に undefined を返すので、同じ検査が 2 つになる。1 つにした。
  3. **FS イメージの `version` の検査は、厳密な比較 1 つ**（`!== 1`）。始めは、数値であることの検査を別に書いていた（同じ結果になるので、外した）。
* **選んだ点（実装で決めた細部。S4a-7 (l) の 7 つに足すもの）:**
  1. `connect` の 2 度目は `Error`、`link` に `assertHostChange`・`replaced` の関数が無ければ `TypeError`。
  2. `writeFile` の 1 MiB を超えるデータと、`importImage` の 8 MiB を超えるイメージは、写しを取らない（長さだけを見る）。その場合も、`assertHostChange` は呼ぶ（拒否は、操作の種類で決める。S4a-3 (a)）。
  3. 予約のディレクトリの設定（`reservedDirectories`）は、正本 3.3 の形のパスで、ルート以外。違えば `RangeError`。同じパスの重なりは、1 つにする。深い場所（`/a/b/dev` など）も、パスの全部で見分ける。
  4. FS イメージを検査する関数（`parseFsImage`）は、呼ぶ側（`importImage`）が長さを見た後でも、自分で大きさを確かめる（正本 9.3 の検査 1〜11 を、1 つの関数で言い切るため）。
* **知っていること:**
  * **HP-05 の「位置が大きさを超えていたら、大きさに合わせる」は、今の版では通らない。** 位置が大きさを超えるには、開いている間にファイルが縮む必要があるが、縮む操作は OPEN の TRUNCATE だけで、書くハンドルは 1 つだけ（HP-04）、ホスト側の変更は、開いているファイルを断る。コードは、正本のとおりに残した（READ・WRITE の 2 か所）。
  * 同じ理由で、MKDIR の「予約（EINVAL）より EEXIST が先」の順も、区別のつく入力が無い（予約のディレクトリは、いつも空）。
  * 大きなバイト列（1 MiB）を `toEqual` で比べるテストは、失敗したときに、Vitest が差分を作るのに数分かかる（通るときは速い。変異の確認で 1 件、これに当たった）。
* **性能:** 測っていない。連続実行の道（CPU・履歴・バス）は変わらない（S4a-7 (j)）。ステップ 4 で測る。
* **テスト:** 264 ファイル・11,589 件が通り、1 件がスキップ。`typecheck`・`lint`・`build`・`check:dist` も通る。ステップ 3 の前からあるテストは、テストを変えずに通る（**確かめた**: `git status` に出るテストの変更は、新しい `tests/hostfs/` と `tests/helpers/host-fs.ts` だけ）。ステップ 3 で足したのは 8 ファイル・647 件。ほかに、前からある `tests/mcp/boundaries.test.ts` が、`src/` の層を数えて作るテストが 1 件増えた（`src/hostfs` は `src/mcp` を import していない）。

  | ファイル | 件数 | 確かめること |
  | :--- | :--- | :--- |
  | `tests/hostfs/utf8.test.ts` | 61 | 厳しい UTF-8（長すぎる形、サロゲート、`U+10FFFF` の次、途中で切れた並び）、文字列との往復、バイト列の順 |
  | `tests/hostfs/base64.test.ts` | 42 | 正規の base64 と、正規でない各形。往復 |
  | `tests/hostfs/path.test.ts` | 55 | 正本 3.3 の表の各行と、複数の誤りに当たる場合 |
  | `tests/hostfs/guest.test.ts` | 198 | 正本 4.4〜4.11 の表の各行と順、HP-04、ハンドルの番号、すべてか無しか、転送の境界、上限、予約のディレクトリ |
  | `tests/hostfs/host.test.ts` | 89 | ホスト側の入口、`writeFile` の検査の順、`connect` の 1 度きり、検査が例外を投げたら何も変わらないこと、検査の中からの再入、`replaced()` の時点、`Proxy` で包んだ受け手と引数、写し |
  | `tests/hostfs/image.test.ts` | 147 | 正本 9.3 の各検査と順（当て方を含む）、往復の 2 通り、書き出しの並び |
  | `tests/hostfs/boundaries.test.ts` | 47 | `src/hostfs/` の import は、中と、core の公開の入口の型だけ。ほかの層は、`src/hostfs/` を import しない |
  | `tests/hostfs/protocol-constants.test.ts` | 8 | core の定数・サービスの上限・LrexOS の予約のディレクトリが、正本の表と同じ |

  * 期待する値は、Node.js の `TextEncoder`・`TextDecoder`・`Buffer` で作る（自前の UTF-8・base64 を、別の実装で確かめる）。
  * 足したテストが効くことの確認: `src/hostfs/` の検査を 1 つずつ外す・順を変える・境界を 1 つずらすなど、235 通りの変更を 1 つずつ入れた（確かめた後、元に戻した）。始めの走りでは、225 通りが失敗になり、10 通りが通ってしまった。10 通りの内訳:
    * **テストを足したもの 7 通り**: OPEN の「EMFILE は、数の上限（ENOSPC）より先」、APPEND のハンドルの WRITE が ENOSPC のときに位置が動かないこと、`reset` が最後の番号のハンドルまで閉じること、`parseFsImage` 自身の大きさの検査、BOM を 3 バイトで見分けること、UNLINK が戻す空きがちょうどであること、イメージの上限の値（定数の値を、数で書いて比べるテストが無かった）。
    * **コードを変えたもの 1 通り**: `tree.ts` の、節のパスを作る関数の「ルートなら `/`」の枝は、どこからも通らなかった。予約の判定に使う形（ルートは空の文字列）だけにした。変えた後の形に当てた変更（親を 1 段しかたどらない）も通ってしまったので、深い場所の予約のディレクトリのテストを足した。
    * **同じ動きになるもの 2 通り**: base64 の「長さが 4 の倍数」の検査を外す（範囲の外の文字が「base64 でない文字」になり、後ろの検査で同じ結果になる。読みやすさのために残した）。MKDIR の予約と EEXIST の順を入れ替える（上の「知っていること」）。
  * 変異を入れる前に、同じ結果になる検査を 2 つ見つけて、外した（設計から変えた点の 2・3）。

### S4a-10. Codex のレビューへの対応（1 回目。Z-02。2026-12-19）

ステップ 2 までの変更（コミットの前の作業ツリー）を、2 つの単位に分けて、Codex に読んでもらった（P1: 門・部品・履歴。P2: ボード・連続実行・回帰）。どちらも、読むだけの設定で動かした。

* **指摘の数:** P1 は Critical 4・Major 3・Minor 1。P2 は Critical 3・Major 3・Minor 2。合わせて 16 件。P2 の Critical 3 件は、P1 の Critical と同じ内容なので、1 つに数えると 13 件。
* **裁定:** 13 件すべてを、採った。Critical と Major は、直す前に、小さな再現のスクリプトで、指摘どおりに起きることを確かめた（**実測**）。直した後、同じスクリプトで、起きなくなったことを確かめた。
* S4a-9 に書いた「設計から変えた点」（ステップ 1 の 3 つと、ステップ 2 の 6 つ）は、Codex も、筋が通っていると見た。

#### 指摘と、直し方

| 番号 | 指摘 | 重さ | 直し方 |
| :--- | :--- | :--- | :--- |
| 1 | P1-C01・P2-C01: `Z80Cpu.loadPackedState` が、門を確かめた後で、渡された並びを読む。`Proxy` などを渡すと、読む途中のコードが位置を動かし、過去位置で CPU の状態が変わる | Critical | 門に従う CPU は、範囲を確かめ、値を新しい `Uint16Array` に写してから、門を確かめ、写しだけを入れる。門に従わない CPU は、Stage 4a の前と同じ道 |
| 2 | P1-C02・P2-C03: デバイスの共通の土台（`GatedDevice`）の `protected` のメンバーに、継承したクラスの `static` のメソッドから届く。ボードのデバイスの、門を見ない初期化と、履歴の届け先が、型を破らずに取れる | Critical | 土台のクラスをやめた。門・届け先・固定を `DeviceCore` にまとめ、各デバイスが `private` のフィールドに持つ。門を見ない初期化も、各デバイスの `private`。継承したクラスからの参照が、型のエラーになることを、テストに置いた（`@ts-expect-error`） |
| 3 | P1-C03・P2-C02: lrexos モードの `board.keys` の届け先が、固定されていない。届け先を置き、最新位置でキーを変えて `DeviceChange` を取り、過去位置で `undo()` を呼ぶと、門を通らずに値が変わる | Critical | キー入力の届け先を、空のまま固定する（作ってすぐ）。代入は、最新位置でも例外 |
| 4 | P1-C04: 番地・値を数にする変換（`& 0xFFFF`・`& 0xFF`）が、門の後。`valueOf` を持つ値を渡すと、変換の途中のコードが位置を動かし、過去位置で RAM と UART が変わる | Critical | 門に従うメモリの `write`、`Uart.write`、`LedArray.write`、`SevenSegmentDisplay.write` は、先に数にしてから、門を確かめる。門の後は、数だけを使う |
| 5 | P2-M01: 立て直し（`Board.reset`・`loadProgram`）が途中で失敗すると、門は「Reset が要る」になるが、履歴が残る。その後の `seek()` が、最新位置で門を開けてしまう | Major | 2 つ直した。(1) 立て直しの失敗では、履歴を捨ててから、門を閉じる。(2) 履歴が切り替えるのは「開」と「過去位置」の間だけにし、「Reset が要る」は、位置の移動では変えない |
| 6 | P2-M02: lrexos モードの `board.cpu.step()` を直接呼ぶと、命令の途中の例外で「Reset が要る」にならず、実行中の印も立たない（デバイスの中からの再入を断れない） | Major | lrexos モードのボードの CPU は、公開の `step()`・`advance()` を固定する（最新位置でも拒否）。命令を進めるのは、ボードの履歴だけ。下の「選んだ点」の 1 |
| 7 | P1-M01: 最後の守りで、届いた変化を戻す `undo()` が例外を投げると、門が「過去位置」のまま、デバイスが記録と食い違う | Major | 戻せなかったときは、履歴を捨て、門を「Reset が要る」にしてから投げる。もとの例外は、`cause` に入れる |
| 8 | P1-M02: `DiskController.setMedium` の写し方を変えたため、標準・CP/M でも、渡された並びの読み方が変わった（イテレーターを読む形になっていた） | Major | 写し方を、Stage 4a の前と同じ読み方（長さと添字で読む `set(bytes)`）に戻した。写しを先に取ることは、変えない |
| 9 | P1-M03・P2-M03: 標準・CP/M でも、公開のメソッドを差し替えた・継承したコードから見える呼び出しが変わった（履歴の中の後始末が、公開の `clear()` を呼ばない。`loadProgram()` が、公開の `reset()` を呼ばない。`MappedMemory.write` の中の道） | Major | 公開のコンストラクターで作った履歴・ボード・部品は、Stage 4a の前と同じ公開の入口を、同じ回数・同じ順で呼ぶ形に戻した。門に従う部品だけが、別の道を通る（`guarded` の印、`plain` の印。後で、`guarded` の印は、`entries` の有無に変えた。S4a-11。ボードの `reset()`・`loadProgram()` は、Stage 4a の前の本文に戻した。S4a-12 の 3） |
| 10 | P1-m01・P2-m01: 設計書の記述が、実装より古い（門の番号を比べる場所、部品を作る順） | Minor | S4a-3 の (b)・(e) を直した |
| 11 | P2-m02: 2 つのモードを比べるテストが、キー入力を比べていない。止まった理由を確かめていない。ブレークポイントの操作が、ブレークポイントに着いていなかった | Minor | キー入力の値を比べる。止まった理由を、操作ごとに確かめる。ブレークポイントに着くように、先に UART へ 1 バイト入れる。Reset と `loadProgram` の後に、キー・DIP スイッチ・記録の設定が残ることも比べる |

#### 選んだ点（指摘の直し方のうち、設計として選んだもの）

1. **lrexos モードのボードでは、CPU を直接は進められない**（6）。S4a-3 (i) の 2 は「最新位置での部品の直接の変更は、今のとおり許す」だった。命令の実行だけを、ここから外した。別の案は、CPU に「例外を知らせる先」を足して、直接の実行でも履歴が後始末をする形。入口が 1 つのほうが、実行中の印と例外の扱いを 1 か所で見られるので、固定を選んだ。lrexos モードは新しいモードなので、今までのコードは影響を受けない。要件書は、過去位置と Reset が要る間の拒否だけを決めている（最新位置で CPU の直接の実行を許すことは、求めていない）。
2. **デバイスの内部は、TypeScript の `private`**（2）。ECMAScript の `#private` は使っていない。S4a-3 (i) の 1（守るのは、型のついた公開の API を通る範囲）と同じ線。
3. **門に従わない部品は、Stage 4a の前と同じ道を通す**（1・4・9）。数を先に変換する形にそろえるのではなく、`guarded` の印で分けた（今は、`entries` の有無で分ける。S4a-11）。標準・CP/M の動きを、引数の読み方まで変えないため。
4. **標準・CP/M で「今のまま」と約束する範囲を、設計に書いた**（S4a-3 (i) の 4）。約束しないものが 3 つ残る（`changeListener` がクラスのアクセサーになったこと、`valueOf` を持つ値の変換の時点、`setMedium` の読み出しが途中で例外になったとき）。どれも、リポジトリの中のコードとテストは使っていない（**確かめた**: 既存のテストは、変えずに通る）。（今の「約束しないもの」は、S4a-3 (i) の 4。`setMedium` は、S4a-11 の 2 で、前の動きに戻した）

#### 確かめたこと（指摘を直した後）

* **テスト:** 256 ファイル・10,669 件が通り、1 件がスキップ。Stage 4a の前からある 249 ファイル・10,183 件は、テストを変えずに通る（**確かめた**: `git diff 87e86b9 -- tests` に出るのは、Stage 4a で足したファイルだけ）。Stage 4a で足したテストは 7 ファイル・486 件。`typecheck`・`lint`・`build`・`check:dist` も通る。

  | ファイル | 件数 | 足した・変えたこと |
  | :--- | :--- | :--- |
  | `tests/core/gate.test.ts` | 10 | 変えていない |
  | `tests/core/gated-parts.test.ts` | 264 | 隠すメンバーの名前の表を、今の形に合わせた。門の付け替えの確認を、`DeviceCore` の形に合わせた |
  | `tests/core/history/forbid.test.ts` | 40 | 最後の守りで戻せなかったとき、位置の移動が「Reset が要る」を開けないこと、実行の入口の固定 |
  | `tests/core/history/forbid-devices.test.ts` | 6 | 試験用のデバイスを、`DeviceCore` の形に合わせた |
  | `tests/core/board/lrexos-mode.test.ts` | 146 | 実行の入口の固定、継承したクラスから届かないこと（型）、キー入力の届け先、立て直しの失敗の後の履歴、`loadPackedState` と数の変換の途中の `seek()` |
  | `tests/core/board/lrexos-differential.test.ts` | 4 | 11 のとおり |
  | `tests/core/stage4a-compat.test.ts`（新しい） | 16 | 標準・CP/M の、公開の入口どうしのつながり（`loadProgram` が公開の `reset()` を 1 回呼ぶ、Reset が部品の公開の入口を呼ぶ順、履歴の後始末が公開の `clear()` を呼ぶ、届け先の読み書き、`setMedium` の読み方と写し）を、決めた期待で確かめる |

  * `stage4a-compat.test.ts` は、Stage 4a の前のコミット（`87e86b9`）を別の場所に取り出して動かしても、16 件すべてが通る（**実測**）。期待が、前の動きと合っていることの確認。
* **足したテストが効くことの確認:** 82 通りの変更（ステップ 2 の 60 通りに、指摘の直しの分を足した）を 1 つずつ入れ、どれも、Stage 4a で足したテストが失敗になることを確かめた（作業ツリーの写しを 6 つ作って、並べて動かした。作業ツリーは変えていない）。
* **性能**（測り方は、ステップ 1 と同じ。ほかの確認と重ならないように、単独で測った）:

  | 状態 | 記録あり | 記録なし |
  | :--- | :--- | :--- |
  | Stage 4a の前（`87e86b9`。標準モード） | 15.4〜15.6 M 命令 / 秒 | 26.7〜28.9 M 命令 / 秒 |
  | 指摘を直した後（標準モード） | 16.3〜16.4 | 29.1〜29.3 |
  | 指摘を直した後（CP/M モード） | 16.3 | 29.7 |
  | 指摘を直した後（lrexos モード） | 16.0 | 25.6 |

  * 標準モード・CP/M モードは、Stage 4a の前と、測り方のぶれの中で同じ。
  * lrexos モードは、記録なしで、CP/M モードより約 14% 遅い（ステップ 2 の後は、約 7%）。増えた分は、命令の実行が内部の道（関数を 1 つ多く通る）になったことと、メモリの書き込みで数を先に作ることの分と見ている（**推定**。切り分けては、測っていない）。4 MHz に要る約 0.4 M 命令 / 秒に対して、記録ありで 40 倍、記録なしで 60 倍以上。
* **まだのこと:** Codex の再レビュー。ブラウザでの 4 MHz の確認（ステップ 4 の後）。

### S4a-11. Codex の再レビューへの対応（2 回目。Z-02。2026-12-19）

S4a-10 の直しを入れた作業ツリー（コミットの前）を、もう 1 度、2 つの単位に分けて、Codex に読んでもらった（R1: 門・部品・履歴。R2: ボード・連続実行・回帰）。どちらも、読むだけの設定で動かした。

* **1 回目の指摘の確認:** Codex は、1 回目の 13 件を、「直っている」か「一部が残る」と見た。「一部が残る」としたものは、下の新しい指摘になっている。lrexos モードの実行の入口の固定（S4a-10 の「選んだ点」の 1）と、ほかの「選んだ点」は、筋が通っていると見た。ボードの段では、門を通らない道は、見つからなかった。
* **指摘の数:** R1 は Critical 3・Major 2・Minor 1。R2 は Critical 2・Minor 2。合わせて 10 件。R2 の Critical 2 件は、R1 の指摘と同じ内容なので、1 つに数えると 8 件。
* **裁定:** 8 件すべてを、採った。Critical と Major は、直す前に、小さな再現のスクリプトで、指摘どおりに起きることを確かめた（**実測**）。直した後、同じ再現をテストに置き、起きなくなったことを確かめた。

#### 指摘と、直し方

| 番号 | 指摘 | 重さ | 直し方 |
| :--- | :--- | :--- | :--- |
| 1 | R1-C01・R1-C02: 部品を、すべてを中へ渡す `Proxy` で包んで公開の入口を呼ぶと、入口の中の `this` が `Proxy` になる。門を確かめた後の、メンバーの読み書きの途中で、呼び出し元のコード（`Proxy` の罠）が位置を動かせる。メモリは、過去位置で RAM が変わる（R1-C01）。履歴の `advance()` は、過去位置から、新しい命令を実行する（R1-C02） | Critical | 門に従う部品は、**本物のインスタンスで動かす**（S4a-3 (c)）。状態を変える公開の入口の中身を、本物のインスタンスを閉じ込めた関数の組（`entries`）にして持たせ、公開の入口は、受け手を使わずに、それを呼ぶだけにした。メモリ・CPU・ポートの束・6 つのデバイス・履歴・lrexos モードのボードの、すべての入口。下の「選んだ点」の 1・2 |
| 2 | R1-C03・R2-C01: `DiskController.setMedium` が、標準・CP/M でも、前と違う（写しを先に取るため、読み出しの途中に見えるディスクの中身が違う。長さが、2 度目に読むと短くなる入力では、残りが 0 になる） | Critical | 公開のコンストラクターで作ったディスクは、Stage 4a の前と同じに、渡された並びを、そのまま置く（`set(bytes)`）。門に従うディスクだけが、写しを取ってから、門を確かめて、写しを置く |
| 3 | R1-M01・R2-C02: 届け先（`changeListener`）を呼ぶときの `this` が、標準・CP/M でも、前と違う（デバイスではなく、中の `DeviceCore` になる） | Major（R2 は Critical） | Stage 4a の前に `this.changeListener?.(...)` の形で呼んでいた 5 か所（UART の受信データの読み出し。ディスクのレジスタの設定・データの読み書き・入れ替え）は、デバイスを `this` にして呼ぶ。ほか（届け先を変数に取ってから呼んでいた所）は、前と同じに、`this` なし |
| 4 | R1-M02: 記録を当てている途中に、最後の守りが投げた例外を、当てている `DeviceChange` が握りつぶすと、再生が成功した扱いになり、位置が、記録の数を越える | Major | 最後の守りは、記録を当てている途中なら、投げる例外を控えておく。当てている側が、その記録のデバイスの変化を当てた後で確かめて、投げ直す（再生の失敗として扱う: 履歴を捨て、累計を移る前に戻し、門を「Reset が要る」にする。S4a-3 (d)） |
| 5 | R1-m01: 設計書の、門を確かめる場所の説明が、実装と合っていない（S4a-3 (b)） | Minor | (b) に、道ごとの、門を確かめる場所の表を置いた |
| 6 | R2-m01: `Board` の、部品を作る所のコメントが、作る順と合っていない | Minor | コメントを、今の順に直した |
| 7 | R2-m02: `Board.loadProgram` の説明の「失敗したら、状態は変わらない」が、広すぎる（lrexos モードでは、立て直しの途中の失敗で、途中までの状態が残る） | Minor | 説明を、狭めた（変わらないのは、入力の検査と、門の拒否のとき。立て直しの途中の失敗は、途中までの状態が残り、門は「Reset が要る」になる） |

#### 選んだ点（指摘の直し方のうち、設計として選んだもの）

1. **「本物のインスタンスで動かす」の形は、閉じ込めた関数の組**（1）。ほかの 2 つの案は、採らなかった。
   * **本物への参照を持たせ、受け手が違えば、本物で呼び直す形。** 最初に試した。値を包み直す `Proxy`（読んだ値が、もとの部品と同じなら、自分を返すもの）では、参照を読んだ結果も `Proxy` になり、見分けられない（**実測**: 呼び直しが終わらずに、スタックがあふれた）。
   * **ECMAScript の `#private`。** 受け手が本物でなければ、読むだけで例外になる。このリポジトリは、どこにも使っていない。ビルドの設定によっては、別の形（`WeakSet` を使う補助の関数）に書き直され、1 命令ごとに通る道の速さが、設定に左右される。S4a-10 の「選んだ点」の 2（内部は、TypeScript の `private`）とも、そろえた。
2. **守る範囲の線**（S4a-3 (i) の 1）。型のついた公開の API を通るコードは、受け手を `Proxy` で包んだ場合まで、守る。`private` のメンバーを、名前の文字列で取るコード（`Reflect.get(part, 'bytes')`。`entries` について、うそを返す `Proxy`）は、`as any` と同じに、範囲の外。
3. **公開のコンストラクターで作った部品は、受け手のまま動かす**（1・2・3）。`entries` を持たないので、`Proxy` で包んでも、Stage 4a の前と同じに動く。標準・CP/M の動きを変えないため（S4a-3 (i) の 4）。公開の入口の中身が、名前の違う `private` のメソッド（`…Now`・`…Guarded`）に移ったことだけが、前と違う（`Proxy` から見える、メンバーの読み書きの並び。動きは、同じ）。
4. **履歴の `advance()` と CPU の `advance()` の、入口の形は、速さを測って選んだ。** 1 命令ごとに通る入口に、`entries` の振り分けが入ったため、最初の形では、標準モードの記録ありが、Stage 4a の前より約 3% 遅かった（**実測**: 15.15 対 15.71 M 命令 / 秒。交互に 8 回ずつ）。公開のコンストラクターで作った履歴は、記録を切っているときの道（最新の位置で、実行するだけ）を `advance()` に置き、残り（記録の再生と、記録ありの実行）を `advancePlain` に分けた。CPU は、振り分けを、1 つの式にした。動きは、変えていない。
   * もっと速い形も、あった（`advancePlain` に、届かなくなった「記録を切っているとき」の分岐を残す形。記録ありが、約 6% 速い。**実測**: 16.5 対 15.5）。届かないコードを、速さのために残すことになるので、採らなかった。
5. **足したテストが効くことの確認から、1 通りを外した。** 「公開のコンストラクターで作った履歴も、`forBoard` の道を通る」という変更は、**約束する範囲（S4a-3 (i) の 4）では**、動きが、変える前と同じになる（`forBoard` の道の中で、公開のコンストラクターで作った履歴は、公開の `clear()` を呼び、門は、動かさない）。違いは、受け手を `Proxy` で包んだときに見える、中のメンバーの読み書き（再生の間の印の書き込み）だけで、これは、約束しないもの。その違いを見るテストは、置かない（始めは「失敗するテストを書けない」と書いていた。言いすぎ。S4a-12 の 7）。

#### 確かめたこと（指摘を直した後）

* **テスト:** 256 ファイル・10,900 件が通り、1 件がスキップ。Stage 4a の前からある 249 ファイル・10,183 件は、テストを変えずに通る（**確かめた**: `git diff 87e86b9 -- tests` に出るのは、Stage 4a で足したファイルだけ）。Stage 4a で足したテストは 7 ファイル・717 件（S4a-10 の後は、486 件）。`typecheck`・`lint`・`build`・`check:dist` も通る。

  | ファイル | 件数 | 足した・変えたこと |
  | :--- | :--- | :--- |
  | `tests/core/gate.test.ts` | 10 | 変えていない |
  | `tests/core/gated-parts.test.ts` | 354 | 部品ごとに、受け手を 2 種類の `Proxy`（中へ渡すだけのものと、値を包み直すもの）で包み、読み書きの n 回目で門を閉じる。閉じた時点から、状態が変わらないこと。門に従うディスクの `setMedium` の、検査の時点。隠すメンバーの名前の表 |
  | `tests/core/history/forbid.test.ts` | 67 | 握りつぶされた最後の守り（4。進む・先へ移る・前へ移る × 戻せる・戻せない）。立て直した後に、控えが残らないこと。受け手を `Proxy` で包んだ履歴の入口（10 通り × 2 種類） |
  | `tests/core/history/forbid-devices.test.ts` | 6 | 試験用のデバイスを、`entries` の形に合わせた |
  | `tests/core/board/lrexos-mode.test.ts` | 250 | lrexos モードのボードと部品を `Proxy` で包み、読み書きの途中で、過去の位置へ移す（結果は、「先に移ってから呼んだ」か「呼んでから移った」と同じ）。Codex の再現（1）。継承したクラスから届かないこと（型）を、6 つのデバイスに広げた |
  | `tests/core/board/lrexos-differential.test.ts` | 4 | 変えていない |
  | `tests/core/stage4a-compat.test.ts` | 26 | 届け先を呼ぶときの `this`（3）。`setMedium` の、読み出しの途中に見える中身と、長さが短くなる入力（2）。公開のコンストラクターで作った部品が、`Proxy` で包んでも動くこと。`advance()` での再生の失敗が、公開の `clear()` を呼ぶこと |

  * `stage4a-compat.test.ts` は、Stage 4a の前のコミット（`87e86b9`）を別の場所に取り出して動かしても、26 件すべてが通る（**実測**）。
* **足したテストが効くことの確認:** 129 通りの変更（S4a-10 の 82 通りに、今回の直しの分を足し、「選んだ点」の 5 の 1 通りを外した）を 1 つずつ入れ、どれも、Stage 4a で足したテストが失敗になることを確かめた（作業ツリーの写しを 6 つ作って、並べて動かした。作業ツリーは変えていない）。途中の回では、3 通りが見逃された（門に従うディスクの `setMedium` で、門を先に確かめる変更。公開のコンストラクターで作った履歴の、`advance()` での再生の失敗の後始末を外す変更。履歴の `seek` を、受け手のまま動かす変更）。それぞれにテストを足してから、129 通りを、やり直した。
* **性能**（測り方は、ステップ 1 と同じ。単独で測った。Stage 4a の前と、今の作業ツリーを、交互に 6 回ずつ。CP/M・lrexos は、3 回。数は、中央値と、幅）:

  | 状態 | 記録あり | 記録なし |
  | :--- | :--- | :--- |
  | Stage 4a の前（`87e86b9`。標準モード） | 15.68（15.46〜15.95）M 命令 / 秒 | 28.43（25.33〜29.74）M 命令 / 秒 |
  | 再レビューの指摘を直した後（標準モード） | 15.54（15.32〜15.78） | 30.02（28.30〜30.30） |
  | 再レビューの指摘を直した後（CP/M モード） | 15.46（15.45〜15.50） | 29.25（28.79〜30.22） |
  | 再レビューの指摘を直した後（lrexos モード） | 15.61（15.50〜15.67） | 26.18（26.15〜26.24） |

  * 標準モード・CP/M モードは、Stage 4a の前と、測り方のぶれの中で同じ（記録ありは、中央値で約 1% 低く、幅は重なる。記録なしは、低くない）。S4a-10 の表の「記録あり 16.3〜16.4」は、その時の入口の形での値で、今の値は、Stage 4a の前と同じ水準（「選んだ点」の 4）。
  * 1 命令ごとに通る入口は、形を少し変えるだけで、数 % 動く（**実測**。同じ動きの形を 9 通り測って、記録ありが 15.0〜16.6）。Node.js の上での値で、ブラウザでは、違うかもしれない（測っていない）。
  * lrexos モードは、記録なしで、CP/M モードより約 10% 遅い。4 MHz に要る約 0.4 M 命令 / 秒に対して、記録ありで約 39 倍、記録なしで 65 倍。
* **まだのこと:** もう 1 度の Codex の再レビュー。ブラウザでの 4 MHz の確認（ステップ 4 の後）。

### S4a-12. Codex の再レビューへの対応（3 回目の読み。Z-02。2026-12-19）

S4a-11 の直しを入れた作業ツリー（コミットの前）を、もう 1 度、2 つの単位に分けて、Codex に読んでもらった（S1: 門・部品・履歴。S2: ボード・連続実行・回帰）。どちらも、読むだけの設定で動かした。

* **2 回目の指摘の確認:** Codex は、2 回目の 8 件のうち、届け先の `this`（S4a-11 の 3）だけを「一部が残る」と見た（下の 2）。ほかは、直っていると見た。「本物のインスタンスで動かす」形（`entries`）は、対象にした入口では、効いていると見た。**ボードの段では、門を通らない道は、見つからなかった**（`Board` を `Proxy` で包む形、`runBatch` に `Proxy` を渡す形、ボードの部品で別の CPU・履歴を作る形を含む）。`stage4a-compat.test.ts` が、Stage 4a の前のコードでも通ることは、Codex も、別に確かめた。
* **指摘の数:** S1 は Critical 2・Minor 1。S2 は Critical 1・Major 2・Minor 2。合わせて 8 件。S2 の Critical は、S1 の Critical の 1 つと同じ内容なので、1 つに数えると 7 件。
* **裁定:** 7 件すべてを、採った。動きに関わる 3 件（下の 1・2・3）は、直す前に、Codex の再現のコードで、指摘どおりに起きることを確かめた（**実測**）。直した後、同じ再現が、Stage 4a の前と同じ結果になることを確かめた。

#### 指摘と、直し方

| 番号 | 指摘 | 重さ | 直し方 |
| :--- | :--- | :--- | :--- |
| 1 | S1-C01: `History.resultAt()` は、読み出しに数えていたが、最新の位置では、CPU の状態を、最新の位置へ戻るための控え（`latestState`）に書いてから読む。`forBoard` の履歴を `Proxy` で包み、位置を確かめた後の読み出しの途中で位置を戻すと、控えが、戻した後の状態で上書きされる。その後、最新の位置へ進めると、再生が成功した扱いで門が開くのに、CPU は戻っていない | Critical | 2 つ直した。(1) `resultAt` も、`forBoard` の履歴では、本物のインスタンスで動かす（`entries` に足した）。(2) 読み出しは、控えに書かない（最新の位置では、CPU の状態を、結果を作るための領域へ、じかに写す）。S4a-3 (c) |
| 2 | S1-C02・S2-C01: 届け先を `listener?.call(this, …)` で呼ぶ形は、届け先の関数から `call` というプロパティを読む。届け先が、関数の `Proxy` で、プロパティの読み出しが例外になるものだと、標準・CP/M でも、前は届いた変化が、届かない（UART は、受信データを取り出した後で、例外になる） | Critical | 5 か所とも、`Reflect.apply(listener, this, [変化])` にした（デバイスを `this` にして呼び、届け先のプロパティは読まない。前の `this.changeListener?.(…)` と、同じ呼び出しになる） |
| 3 | S2-M01: 標準・CP/M のボードの `reset()`・`loadProgram()` が、作ったときの部品を閉じ込めた関数の束を通る。前は、受け手の公開のプロパティ（`this.cpu` など）から部品を読んでいた。ボードを `Proxy` で包み、読み出した部品を包み直して返すと、前は、包んだ部品の公開の入口を通ったのに、今は、通らない | Major | 標準・CP/M の `reset()`・`loadProgram()` を、Stage 4a の前と同じ本文に戻した（部品を、受け手から読む）。内部の道の束と、立て直しの道（`assertMayRebuild`・`rebuild`・`resetParts`）は、lrexos モードだけが持つ。S4a-3 (e) |
| 4 | S2-M02: ボードの `Proxy` のテスト（「先に移ってから呼んだ」か「呼んでから移った」と同じ）は、履歴で巻き戻らない状態（キー入力・UART の出力）では、門を確かめた後に移ってから書いても、「呼んでから移った」と同じになり、見逃す（部品のテストは、見つける）。戻り値も、比べていない | Major | (1) 拒否する入口は、罠の中で位置を移した時点の状態を写しておき、呼び終えた後の状態と比べる。(2) 戻り値と、最新の位置まで再生した後の状態も比べる。(3) 入口に `resultAt`・`lastStep`・`runBatch` を足した。戻り値を比べたところ、`Board.step()` が、進めた後、結果を読むまでの間に位置を動かされると、別の記録の結果を返すことが分かったので、lrexos モードの `step()` も、本物のインスタンスで動かす（下の「選んだ点」の 3） |
| 5 | S2-m01: 入口の棚卸し（クラスのメソッドとアクセサーの名前を数える）は、インスタンスのフィールドに置いた関数を、数えない。新しいデバイスが、入口を、フィールドに置いた関数で足すと、表への書き忘れに気づけない | Minor | 門に従う部品のインスタンスに、関数のフィールドが無いことを、部品ごとに確かめる。「デバイスを足すときの決まり」を、S4a-3 (f) に書いた |
| 6 | S2-m02: 設計に、今の作りと合わない説明が残る（S4a-3 (d) の「`Board` は `History.forBoard` で作る」の主語。S4a-9・S4a-10 の、`setMedium` の写し・`guarded` の印・約束しないもの。S4a-9 の「50 倍以上」の計算） | Minor | (d) の主語を、lrexos モードに限った。S4a-9・S4a-10 の該当の記述に、後で変えたことの注記を足した。「50 倍以上」は、「35 倍以上」に直した |
| 7 | S1-m01: S4a-11 の「選んだ点」の 5 の「失敗するテストを書けない」は、言いすぎ（受け手を `Proxy` で包めば、中のメンバーへの書き込みの違いは、見える。約束しない範囲なので、判断は、妥当） | Minor | 「約束する範囲では、動きが同じ」と書き直した |

#### 選んだ点（指摘の直し方のうち、設計として選んだもの）

1. **読み出しは、履歴を戻すための中身に書かない**（1）。本物のインスタンスで動かすだけでも、再現は止まる。そのうえで、控え（`latestState`）を書く所を、最新の位置を離れるときの `seek` だけにした（読み出しと、履歴を戻すことで、書く先を分ける）。この本文は、公開のコンストラクターで作った履歴でも同じ（控えは、最新の位置を離れるときに必ず書き直すので、返す結果・履歴の検索・位置の移動と状態の戻し方は、前と同じ。CPU の `savePackedState` に渡す並びが、どれかは、前と違う。約束しないものに入れた。S4a-13 の 3）。`traceAt`・`lastStep`・`lastTrace` は、表示のための使い回しの領域を使うだけなので、本物のインスタンスで動かす形には、していない（後で、`traceAt` は、本物のインスタンスで動かす形にした。S4a-13 の 1）。
2. **届け先の呼び方は `Reflect.apply`**（2）。別の案は、届け先を、もう 1 度、各デバイスのフィールドに持たせて、前と同じ字面（`this.changeListener?.(…)`）で呼ぶ形。届け先と固定を `DeviceCore` にまとめた形（S4a-10 の 2）を崩すので、採らなかった。`Reflect.apply` は、`this` と引数を渡して関数を呼ぶだけで、前の呼び出しと、同じ動きになる。
3. **lrexos モードの `Board.step()` は、本物のインスタンスで動かす。`advance()`・`lastStep`・`runBatch` は、そのまま**（4）。`step()` は、進めることと、結果を読むことの 2 つを行うので、1 つの操作にした。`advance()` は、履歴の `advance` を 1 度呼ぶだけ（連続実行が 1 命令ごとに通るので、振り分けを足さない）。`lastStep` と `runBatch` は、受け手を通して、間で位置を動かされると、別の位置の結果・「いくつか実行 → 移る → 再生」の並びになるが、どの 1 命令も、門と位置を、本物の履歴で確かめる（過去の位置から、新しい命令を実行しない。記録に無い変化が無い）。テストは、`runBatch` を、「新しく実行した数と、今の位置が同じになるように、ふつうに動かしたボード」と比べる。
4. **履歴が、渡された CPU・メモリを呼ぶ参照は、戻さない**（3 のとなり）。公開のコンストラクターで作った履歴は、前は、`private` のフィールドを、受け手から読んでいた。今は、作ったときの参照を使う。Codex も、ボードの公開のプロパティとは区別して、指摘にしていない。受け手を `Proxy` で包んだときに見える、中のメンバーの読み書きの違いなので、約束しないものに入れた（S4a-3 (i) の 4）。戻すには、1 命令ごとに通る道に、振り分けが要る。

#### 確かめたこと（指摘を直した後）

* **テスト:** 256 ファイル・10,926 件が通り、1 件がスキップ。Stage 4a の前からある 249 ファイル・10,183 件は、テストを変えずに通る（**確かめた**: `git diff 87e86b9 -- tests` に出るのは、Stage 4a で足したファイルだけ）。Stage 4a で足したテストは 7 ファイル・743 件（S4a-11 の後は、717 件）。`typecheck`・`lint`・`build`・`check:dist` も通る。

  | ファイル | 件数 | 足した・変えたこと |
  | :--- | :--- | :--- |
  | `tests/core/gate.test.ts` | 10 | 変えていない |
  | `tests/core/gated-parts.test.ts` | 354 | 門に従う部品のインスタンスに、関数のフィールドが無いこと（5。入口の表の確認の中に足した）。隠すメンバーの名前の表 |
  | `tests/core/history/forbid.test.ts` | 75 | `Proxy` で包んだ履歴の入口に、`resultAt` を足した（3 通り × 2 種類）。結果に、最新の位置まで再生した後の状態を足した。Codex の再現（1）。`resultAt` が、どの位置から見ても同じ結果を返すこと |
  | `tests/core/history/forbid-devices.test.ts` | 6 | 変えていない |
  | `tests/core/board/lrexos-mode.test.ts` | 260 | 4 のとおり（拒否する入口は、移った時点の状態と比べる。戻り値と、再生した後の状態も比べる。`resultAt`・`lastStep`・`runBatch` を足した）。立て直しの途中の失敗を起こす仕掛けを、今の作りに合わせた |
  | `tests/core/board/lrexos-differential.test.ts` | 4 | 変えていない |
  | `tests/core/stage4a-compat.test.ts` | 34 | 届け先が、関数の `Proxy` のとき（呼ぶだけで、プロパティを読まない。6 つのデバイス。2）。ボードが返す部品を包む `Proxy`（`reset()`・`loadProgram()` が、受け手から読んだ部品の公開の入口を、前と同じ順に呼ぶ。途中の例外で、そこで止まる。標準・CP/M。3） |

  * `stage4a-compat.test.ts` は、Stage 4a の前のコミット（`87e86b9`）を別の場所に取り出して動かしても、34 件すべてが通る（**実測**）。
* **足したテストが効くことの確認:** 140 通りの変更（S4a-11 の 129 通りに、今回の直しの分の 11 通りを足した: 届け先の `call` を読む 5 通り、`resultAt`・`Board.step` を受け手のまま動かす 2 通り、標準・CP/M のボードが、部品を受け手から読まない 4 通り。ボードの作りを変えたので、前からの 5 通りは、今の形に書き直した）を 1 つずつ入れ、どれも、Stage 4a で足したテストが失敗になることを確かめた（作業ツリーの写しを 6 つ作って、並べて動かした。作業ツリーは変えていない）。4 の見逃し（キー入力の `setValue` を、受け手のまま動かす変更）は、ボードのテストのファイルだけを動かしても、失敗になることを、別に確かめた。
* **性能**（測り方は、S4a-11 と同じ。単独で測った。Stage 4a の前と、今の作業ツリーを、交互に 6 回ずつ。CP/M・lrexos は、3 回。数は、中央値と、幅）:

  | 状態 | 記録あり | 記録なし |
  | :--- | :--- | :--- |
  | Stage 4a の前（`87e86b9`。標準モード） | 15.25（15.16〜15.38）M 命令 / 秒 | 27.82（26.72〜28.28）M 命令 / 秒 |
  | 3 回目の指摘を直した後（標準モード） | 15.08（15.07〜15.24） | 29.29（29.16〜29.52） |
  | 3 回目の指摘を直した後（CP/M モード） | 15.05（14.96〜15.13） | 29.11（29.04〜29.44） |
  | 3 回目の指摘を直した後（lrexos モード） | 15.27（15.25〜15.27） | 23.53（23.27〜25.47） |

  * 標準モードは、S4a-11 と同じ見え方（記録ありは、中央値で約 1% 低く、幅は重なる。記録なしは、低くない）。CP/M モードの記録ありも、中央値で約 1% 低い。幅は、表の「Stage 4a の前」（標準モード）の幅を、わずかに下回る（15.13 と 15.16。始めは、まとめて「幅は重なる」と書いていた。誤り。この回は、Stage 4a の前の CP/M モードを測っていない。同じモードどうしの比べ方は、S4a-13）。今回の直しは、1 命令ごとに通る道を変えていない（届け先の呼び方は、UART の受信データの読み出しと、ディスクだけ）。同じ日の中でも、測るたびに、全体が数 % 動く（Stage 4a の前の値が、S4a-11 の 15.68 から、15.25 になっている）。比べるのは、同じ回の中の、前と今。
  * lrexos モードの記録なしは、回によって、23〜26（S4a-11 では 26.18）。CP/M モードより、約 10〜20% 遅い。4 MHz に要る約 0.4 M 命令 / 秒に対して、記録ありで約 38 倍、記録なしで約 59 倍。
* **まだのこと:** ブラウザでの 4 MHz の確認（ステップ 4 の後）。もう 1 度の Codex の再レビューを行うかは、オーナーの判断。

### S4a-13. Codex の再レビューへの対応（4 回目の読み。Z-02。2026-12-19）

S4a-12 の直しを入れた作業ツリー（コミットの前）を、もう 1 度、2 つの単位に分けて、Codex に読んでもらった（T1: 門・部品・履歴。T2: ボード・連続実行・回帰）。どちらも、読むだけの設定で動かした。

* **Critical は、0 件。** Codex は、3 回目の 7 件を、ボードの `Proxy` のテスト（S4a-12 の 4）だけ「一部が残る」と見て（下の 2）、ほかは、直っていると見た。**lrexos モードで、過去の位置・Reset が要る状態に、型のついた公開の API から状態を変えられる道は、どちらの単位でも、見つからなかった**（門に従う部品の公開のメンバーを、読み出しを含めて、すべて並べ直したうえで）。**標準・CP/M は、約束する範囲で、Stage 4a の前からの違いが、見つからなかった**（`Board` を、前のコミットと 1 行ずつ比べた）。`stage4a-compat.test.ts` が、Stage 4a の前のコードでも通ることは、Codex も、別に確かめた。
* **指摘の数:** T1 は Major 1・Minor 2。T2 は Major 2・Minor 2。合わせて 7 件（重なりは、無い）。
* **裁定:** 7 件すべてを、採った。動きに関わる 2 件（下の 1・4）は、直す前に、Codex の再現で、指摘どおりに起きることを確かめた（4 は、Codex の実測の読み。1 は、直しを外す変更を入れて、足したテストが失敗することで確かめた）。

#### 指摘と、直し方

| 番号 | 指摘 | 重さ | 直し方 |
| :--- | :--- | :--- | :--- |
| 1 | T1-M01: `History.traceAt()` は、受け手のまま動き、使い回しの領域を、何度かに分けて埋める。`Proxy` で包み、埋めている途中に、別の `resultAt()` を呼ぶと、同じ領域が埋め直され、**2 つの記録が混ざった、どの位置にも無い中身** を返す（状態は、変わらない。設計は「別の位置の中身を返すことがある」としか書いていなかった） | Major | `traceAt` も、`forBoard` の履歴では、本物のインスタンスで動かす（`entries` に足した。中身は `private traceAtNow`）。S4a-3 (c) の「読み出しの入口の決まり」 |
| 2 | T2-M01: `runBatch` の `Proxy` のテストは、戻り値と例外を比べず、比べる相手を、調べるボードの結果（記録の数・位置）から作る。途中で例外を投げて止まる・再生を途中でやめる誤りを、見逃す（`runBatch` に、その誤りを入れて、実測） | Major | 比べる相手を、罠が動いた時点までに実行した数だけから作る（「そこまで実行 → 位置 14 へ移る → 残りを再生」）。例外が無いこと、進めた数・止まった理由、記録の数、終わりの位置（14 ＋ 残り）を、別々に確かめる |
| 3 | T1-m01: `resultAt` が控えに書かない直し（S4a-12 の 1 の (2)）を、足したテストが、単独では見つけない（直しを外しても、75 件すべてが通る。本物のインスタンスで動かす直しが、先に効くため）。テストの名前も、確かめている中身と合わない | Minor | CPU の状態を写す先（`savePackedState` に渡す並び）を集めるテストを足した（最新の位置での読み出しの先と、最新の位置を離れるときの控えが、別の並び）。名前の合わなかったテストは、名前を直した |
| 4 | T2-M02: lrexos モードの立て直し（`Board.reset`・`loadProgram`）は、開いていたボードでは、途中も、門が開いたまま。履歴を消すのは、初期化の最後。デバイスの初期化が、外のコードを呼ぶようになると（ステップ 4 の HostFS）、その中から `history.seek()` を呼べ、初期化の途中の CPU・メモリに、古い履歴を当てられる（Reset が成功したのに、`PC` が開始番地でない。試験の仕掛けで実測。今の公開の API には、ここに外のコードを入れる道が無いので、今のすり抜けでは、ない） | Major | 立て直しの始めに、**立て直しの印を立て、門を「Reset が要る」にする**。印が立っている間は、履歴を動かす公開の入口を、すべて断り、`Board.reset`・`loadProgram` も断る。終えたら、印を下ろして、門を開く。S4a-3 (e) |
| 5 | T2-m02: 設計の「`traceAt`・`lastStep`・`lastTrace` は、使い回しの領域を読むだけ」は、実装と合わない（`traceAt` は、使い回しの領域に書く。CPU の `lastResult()` も、結果を作る領域に書く）。決まりが広すぎて、新しい入口を、どう扱うかが、決めにくい | Minor | 決まりを、書き分けた（読み出しは、履歴の記録と、状態を戻すための領域に、書かない。表示のための使い回しの領域への書き込みは、許す。その領域は、状態を戻すことにも、記録の根拠にも、使わない）。S4a-3 (c) |
| 6 | T1-m02: S4a-12 の「公開のコンストラクターで作った履歴でも、公開の API から見える動きは、前と同じ」は、広すぎる（`Z80Cpu.savePackedState` を継承して、渡された並びを比べると、前は、同じ並び。今は、別の並び） | Minor | 今の実装のまま、説明を限った（返す結果・履歴の検索・位置の移動と状態の戻し方は、前と同じ。渡す並びが、どれかは、約束しない）。S4a-3 (i) の 4 の (d) |
| 7 | T2-m01: S4a-12 の速さの表の説明の「標準・CP/M とも、幅は重なる」は、CP/M については、誤り（表の値では、わずかに重ならない） | Minor | 説明を、書き分けた。この回は、Stage 4a の前の CP/M モードも測り、同じモードどうしで比べた（下） |

Codex が「指摘ではない」として挙げた、確かめていないことのうち、4 つを、互換のテストに足した（標準・CP/M の `step()` が、継承した `advance`・`lastStep` を呼ぶこと。`runBatch` が、1 命令ごとに、公開の `advance()` を 1 回呼ぶこと。`loadProgram()` の 2 つ目の `load()` が失敗したときに残る状態。公開のコンストラクターで作った履歴の、最後の記録の結果が、どの位置から見ても同じこと）。HostFS のデバイスのための勧め（外のサービスを呼ぶこと自体を、状態を変える操作に数える。拒否のときに、サービスが呼ばれていないことを確かめる。再生で、呼び出しが増えないこと。サービスの中からの再入）は、S4a-3 (f) の「デバイスを足すときの決まり」の 5 に書いた（形は、ステップ 4 の設計で決める）。

#### 選んだ点（指摘の直し方のうち、設計として選んだもの）

1. **立て直しの間は、門を閉じ、履歴を動かす入口も断る**（4）。門だけでは、足りない（(h) の表は、Reset が要る間の、位置の移動を許す。履歴が空だから、動かない、という前提。立て直しの途中は、古い履歴が、まだ残る）。履歴を、初期化の最初に消す形も考えたが、Reset が部品を初期化する順（最後に、履歴）を、標準・CP/M と変えたくないので、印にした。公開の門の状態（`GateState`）は、3 つのまま（立て直しの間は、「Reset が要る」に見える）。立て直しの間に、外のコードが、部品を直接変えることも、断る（許す範囲を作ると、初期化の順との関係を、入口ごとに決めることになる）。読み出しは、通る。
2. **`traceAt` も、本物のインスタンスで動かす**（1）。S4a-12 では、受け手のままにしていた（状態は、変わらない）。混ざった中身は、連続実行の Watchpoint の照合にも使うので（混ざった中身で、止まり方が変わる所までは、確かめていない）、返す中身が、いつも 1 件の記録になる形にした。公開のコンストラクターで作った履歴は、受け手のまま。`Board.lastStep`・`lastTrace` は、そのまま（別の位置の 1 件を返すことはあるが、混ざらない）。
3. **`resultAt` の本文は、公開のコンストラクターで作った履歴でも、今のまま**（6）。前と同じ並びを渡す形に戻すと、読み出しが、控えに書く形に戻る。渡す並びが、どれかを、約束しないものに入れた。

#### 確かめたこと（指摘を直した後）

* **テスト:** 256 ファイル・10,941 件が通り、1 件がスキップ。Stage 4a の前からある 249 ファイル・10,183 件は、テストを変えずに通る（**確かめた**: `git diff 87e86b9 -- tests` に出るのは、Stage 4a で足したファイルだけ）。Stage 4a で足したテストは 7 ファイル・758 件（S4a-12 の後は、743 件）。`typecheck`・`lint`・`build`・`check:dist` も通る。

  | ファイル | 件数 | 足した・変えたこと |
  | :--- | :--- | :--- |
  | `tests/core/gate.test.ts` | 10 | 変えていない |
  | `tests/core/gated-parts.test.ts` | 354 | 隠すメンバーの名前の表 |
  | `tests/core/history/forbid.test.ts` | 81 | `Proxy` で包んだ履歴の入口に、`traceAt` を足した（2 通り × 2 種類）。Codex の再現（1。埋めている途中の、どの読み出しで割り込んでも、1 件の記録と同じ）。控えに書かないこと（3） |
  | `tests/core/history/forbid-devices.test.ts` | 6 | 変えていない |
  | `tests/core/board/lrexos-mode.test.ts` | 262 | `runBatch` の判定（2）。立て直しの間に、18 通りの入口（履歴・ボード・`runBatch`・部品）を呼び、どれも断ること、ふつうの立て直しと同じ結果になること（開いていたボード・Reset が要るボード × `reset`・`loadProgram`。4）。立て直しの途中の門（開いていたボードも、閉じている）。失敗の後に、印が残らないこと |
  | `tests/core/board/lrexos-differential.test.ts` | 4 | 変えていない |
  | `tests/core/stage4a-compat.test.ts` | 41 | 上の、足した 4 つ（標準・CP/M のそれぞれ） |

  * `stage4a-compat.test.ts` は、Stage 4a の前のコミット（`87e86b9`）を別の場所に取り出して動かしても、41 件すべてが通る（**実測**）。
* **足したテストが効くことの確認:** 150 通りの変更（S4a-12 の 140 通りに、今回の直しの分の 10 通りを足した: `traceAt` を受け手のまま動かす、`resultAt` が控えに書く、立て直しの印と門の 6 通り、`runBatch` が途中でやめる 2 通り。再入の検査と立て直しの形を変えたので、前からの 5 通りは、今の形に書き直した）を 1 つずつ入れ、どれも、Stage 4a で足したテストが失敗になることを確かめた（作業ツリーの写しを 6 つ作って、並べて動かした。作業ツリーは変えていない）。
* **性能**（測り方は、S4a-11 と同じ。単独で測った。Stage 4a の前と、今の作業ツリーを、交互に。標準モードは 6 回ずつ、CP/M・lrexos は 4 回ずつ。数は、中央値と、幅）:

  | 状態 | 記録あり | 記録なし |
  | :--- | :--- | :--- |
  | Stage 4a の前（`87e86b9`。標準モード） | 15.52（15.27〜15.58）M 命令 / 秒 | 27.73（25.49〜29.08）M 命令 / 秒 |
  | 4 回目の指摘を直した後（標準モード） | 15.36（15.24〜16.41） | 29.65（29.35〜29.75） |
  | Stage 4a の前（`87e86b9`。CP/M モード） | 15.53（15.42〜15.66） | 28.81（27.60〜28.88） |
  | 4 回目の指摘を直した後（CP/M モード） | 15.34（15.20〜15.50） | 29.36（28.09〜29.87） |
  | 4 回目の指摘を直した後（lrexos モード） | 15.38（15.22〜15.70） | 24.66（23.37〜25.98） |

  * **記録ありは、標準・CP/M とも、中央値で、約 1% 低い**（標準 −1.0%、CP/M −1.2%）。幅は、重なる。S4a-11（−0.9%）・S4a-12（−1.1%）と、3 回続けて、同じ向きに、同じくらい低いので、測り方のぶれではなく、**約 1% の、本当の差と見ている**（**推定**。1 命令ごとに通る、履歴と CPU の入口の、`entries` の振り分けの分）。記録なしは、低くない（標準 +7%、CP/M +2%）。**オーナーは、この約 1% を、受け入れると決めた**（2026-12-19。「1% を受け入れる」）。
  * lrexos モードの記録なしは、CP/M モードより、約 16% 遅い（回によって、10〜20%）。4 MHz に要る約 0.4 M 命令 / 秒に対して、記録ありで約 38 倍、記録なしで約 62 倍。
* **まだのこと:** ブラウザでの 4 MHz の確認（ステップ 4 の後）。

### S4a-14. Codex のレビューへの対応（ステップ 3。HostFS のサービス。2026-12-19）

ステップ 3 の作業ツリー（コミットの前）を、2 つの単位に分けて、Codex に読んでもらった（H1: ゲストの操作・パスの形・木・上限。H2: `connect`・ホスト側の入口・FS イメージ・UTF-8・base64・層の境界）。どちらも、読むだけの設定で動かした。正本（LrexOS のリポジトリの `docs/hostfs-protocol.md`。版 0.12）も、Codex が読んだ。

* **ふつうの `Uint8Array` を渡す使い方では、正本と違う結果は、見つからなかった**（正本 4.4〜4.11 の表の各行と順、パスの形、上限、HP-04・HP-05・HP-06、FS イメージの検査 1〜11 と正規の形、UTF-8 と base64。UTF-8 と base64 は、Codex が、Node.js の実装と、乱数 20,000 回で比べた）。S4a-9 の「同じ動きになる 2 通り」と、「HP-05 は、今の版では通らない」も、Codex は、妥当と見た。
* **指摘は、外から渡されたものを読む時点と、中の状態を決める時点の関係に、集まった。** H1 は Critical 4・Major 1。H2 は Critical 4・Major 2・Minor 1。重なりを除くと、**8 件**（Critical 4、Major 3、Minor 1）。
* **裁定:** 8 件すべてを、採った。Critical の 4 件には、Codex が、型のついた公開の API だけを使う再現のコードと、動かした結果を付けている（Codex の実測）。書いた側は、直す前のコードでは動かしていない。直しを外す変更を入れると、足したテストが失敗することで、指摘の道があったことと、直しが効いていることを確かめた（下の「確かめたこと」）。

#### 指摘と、直し方

| 番号 | 指摘 | 重さ | 直し方 |
| :--- | :--- | :--- | :--- |
| 1 | H1-C01・H2-C04: ゲストの WRITE は、長さを確かめた後も、渡されたデータの `length` と `subarray` を読む。`Proxy` で包むと、(a) 1 バイトのデータで、257 バイトを「書いた」と返す、(b) かたまりの境界をまたぐ書き込みの途中で例外を投げさせ、1 つ目のかたまりだけが書かれる、(c) `length` の読み出しの中から `importImage` を呼ぶと、古い木のファイルに書いた分が、新しい木の合計に足される（空の木なのに、4 MiB が入らない） | Critical | サービスの入口は、受け取ったバイト列を、**始めに 1 度だけ、サービスの持ち物の、ふつうの `Uint8Array` に写す**（新しい `src/hostfs/bytes.ts`）。その後は、写しだけを使い、受け取ったものは、2 度と読まない。ゲストの WRITE は、写してから、ハンドルと木を見る。S4a-7 (d) |
| 2 | H1-C02・H2-C03: パスの名前を `bytes.slice()` で取っていた。`Uint8Array` の派生クラスの `slice` は、写しを返すとは限らない（Node.js の `Buffer` の `slice` は、同じ領域の別の見え方）。`Buffer` でパスを渡すと、木の名前のバイト列が、渡した側と領域を分け合い、後から書き換えると、READDIR の返す名前が変わる（探すときの名前とは、食い違う）。READDIR の返した名前を書き換えても、木の名前が変わる | Critical | 1 と同じ直し。写しは、言語が持つ、型付き配列の元の読み方（`%TypedArray%.prototype` の `length` のアクセサーと `set`）で作る。渡されたものの `length`・`slice`・`subarray`・`constructor`・イテレーターは、読まない |
| 3 | H1-C03・H2-C01: `connect` は、「つないであるか」を確かめた後に、`link` の 2 つの関数を読み、その後で、つないだことにしていた。読み出しの中（`Proxy`・アクセサー）から、もう 1 度 `connect` を呼ぶと、**ゲストの操作が 2 組できる**。後から終わる外側が、先につながった内側の検査（`assertHostChange`）を、上書きする | Critical | 関数を読んだ後に、もう 1 度「つないであるか」を確かめる（その後は、呼び出し元のコードが動かない）。先につながったほうだけが残り、外側は例外。あわせて、**2 つの関数は、つないだときに読んだものを、使い続ける**（呼ぶたびに `link` から読まない。受け手は、渡された `link`）。S4a-7 (e) |
| 4 | H1-C04・H2-C02: `writeFile` は、`data.length` を見てから `new Uint8Array(data)` で写し、写しの長さを確かめていなかった。`length` を偽る `Proxy` で、**1 MiB を超えるファイルが、木に入る**（自分で書き出した FS イメージを、自分で読み込めなくなる） | Critical | 1 と同じ直し（長さは、元の読み方で読んだ、本物の長さ。その長さの分だけを写す）。`Proxy` で包んだバイト列は、読まずに断る（`TypeError`。検査 `assertHostChange` も呼ばない） |
| 5 | H2-M01: 全体の置き換えの知らせ（`link.replaced()`）が例外を投げたときの扱いが、決まっていなかった（木の入れ替えと、ハンドルを捨てることは、もう済んでいる。例外は、そのまま外へ出る） | Major | 決めて、書いた: **`replaced()` は、例外を投げない約束**（ボードの側）。投げても、サービスは木を戻さず、例外を、そのまま伝える（置き換えは、済んだまま）。core の型の説明、`importImage` の説明、S4a-7 (e)。テストを足した |
| 6 | H2-M02: FS イメージの検査 11 の「中にエントリーが無いか」は、予約のディレクトリを外側の繰り返しにしていた。予約のディレクトリが 2 つ以上の設定では、返すエントリーが、エントリーの並びの順ではなく、設定の順で決まる（正本 9.3 の「検査の当て方」と合わない。LrexOS の設定は `/dev` の 1 つなので、LrexOS では差が出ない） | Major | エントリーを外側の繰り返しにした（「あるか」は、設定の順。「中にエントリーが無いか」は、エントリーの並びの順）。S4a-7 (i) |
| 7 | H1-M01: 2 つの条件に同時に当たる入力の順のテストに、抜けがあった（ハンドルが 16 個とも使用中のときの TRUNCATE。数が上限のときの MKDIR の、ENOENT・ENOTDIR・EEXIST・予約）。見出しに「数の上限より前」と書いたテストが、数を上限にしていなかった。失敗の前後の比較（書き出したイメージと、ハンドルの表）では、中の数え方（内容の合計・数・開いている数）だけが変わる誤りを、見つけられない（実装は、どれも正本どおり。Codex が、1 つずつ動かして確かめた） | Major | テストを足した（下の表）。中の数え方は、失敗する操作を並べた後で、残りの空き・残りの数・開ける組み合わせを、ちょうどまで使って確かめる |
| 8 | H2-m01: 設計の「層の非依存を、型検査で、機械的に守れる」は、広すぎる。型検査（`lib` が ES2022 だけ、`types` が空）が防ぐのは、ES2022 に無い大域の名前を使うこと。React の import や、core の値の import は、型検査では防げない（境界のテストが見る）。行き先が式の、動的な import は、境界のテストも、行き先を追わない | Minor | 説明を、書き分けた（S4a-7 (f)・(k)）。今のコードに、境界の違反は無い（Codex も、見つけていない） |

Codex が、ステップ 4 に向けて確かめたこと: `HostFsBoardLink` の 2 つの関数と、変更の種類（`'upload'`・`'replace'`）に、足りない情報は、見つからなかった（過去位置・Reset が要る状態・立て直しの間は、ボードの門。CPU の停止は、ボード。転送の途中は、デバイス。対象のファイルが開かれているかは、サービス）。S4a-3 (f) の 5 の決まり（サービスを呼ぶ前の拒否、再生で呼ばれないこと、立て直しの間の再入）は、デバイスが無いので、まだ確かめられない（ステップ 4）。

#### 選んだ点（指摘の直し方のうち、設計として選んだもの）

1. **`Proxy` で包んだバイト列は、受け取らない**（`TypeError`。1・4）。写すために読めば、そこで、呼び出し元のコードが動く。読まずに見分けて、断る形にした（見分けには、型付き配列の種類の名前を返す、元のアクセサーを使う。`Proxy` は、型付き配列の中身を持たないので、`undefined` が返る）。`instanceof` は、`Proxy` を通すので、使わない。**派生クラスのインスタンス（`Buffer` など）は、受け取る**（中身は、本物の型付き配列なので、元の読み方で、呼び出し元のコードを動かさずに写せる）。
2. **写しは、入口で 1 度**（1・2）。ゲストの操作のパスと WRITE のデータ、`writeFile` のデータ、`importImage` のイメージ。上限を超える `writeFile`・`importImage` のデータは、今までどおり、写さない（本物の長さだけを見る）。`parsePath` の中の写し（結果のバイト列と、名前）は、残した（名前ごとのバイト列を、別の並びとして持つため）。`parsePath` に渡すのは、サービスの持ち物の、ふつうの `Uint8Array` に限る（呼び出し元から受け取ったものを、そのまま渡すと、派生クラスの `slice` が、写しを返さないことがある。S4a-15 の 7）。
3. **つなぎの関数の固定**（3）。つないだ後に、`link` の関数を差し替えても、使われない。履歴の届け先の固定（S4a-3 (d)）と、同じ考え方。
4. **つないである後の `connect` は、渡されたものを読む前に断る**（3）。形の正しくない `link` を渡しても、「もうつないである」の例外になる。
5. **`replaced()` の例外では、木を戻さない**（5）。戻すと、知らせの中から呼ばれた操作の結果や、デバイスが途中まで初期化した状態と、食い違う（Codex の勧めも同じ）。ボードの側が、`replaced()` を、例外を投げない形に作る（ステップ 4。S4a-8 で、形を決める）。
6. **検査 `assertHostChange` の中で、別の操作を成功させてから、例外を投げた場合**、その中の操作の結果は、残る（サービスは、入れ子の操作を、まとめて取り消さない）。「例外が出たら、何も変わらない」は、断られた操作そのものについての約束、と書き直した（S4a-7 (e)）。

#### 確かめたこと（指摘を直した後）

* **テスト:** 264 ファイル・11,609 件が通り、1 件がスキップ。ステップ 3 の前からあるテストは、テストを変えずに通る。`tests/hostfs/` は 8 ファイル・667 件（レビューの前は 647 件）。`typecheck`・`lint`・`build`・`check:dist` も通る。

  | ファイル | 件数 | 足した・変えたこと |
  | :--- | :--- | :--- |
  | `tests/hostfs/host.test.ts` | 104 | `connect` の再入（2 つの関数のそれぞれの読み出しの中から。3）、つなぎの関数の固定と受け手、つないである後は、読む前に断ること。`Proxy` で包んだバイト列を、読まずに断ること（触られた記録が空。検査も呼ばれない。ゲストの 6 つの入口と、ホストの 2 つの入口）。`length`・イテレーター・`slice`・`Symbol.species` を偽る派生クラスで、上限をすり抜けないこと（4）。`Buffer` を渡した後で書き換えても、中が変わらないこと（パス・WRITE のデータ・`writeFile`・`importImage`。2）。WRITE が、渡されたものの `length`・`subarray` を読まないこと（かたまりの境界をまたぐ書き込み。1）。`replaced()` の例外（5）。ステップ 3 で足した「`Proxy` で包んだ引数でも、検査の後には読まれない」のテストは、「読まずに断る」に書き直した |
  | `tests/hostfs/image.test.ts` | 149 | 予約のディレクトリが 2 つの設定での、検査 11 の順（6） |
  | `tests/hostfs/guest.test.ts` | 201 | ハンドルが 16 個とも使用中のときの TRUNCATE（中身が空にならない）。数が上限のときの MKDIR の順。予約の順のテストを、数も上限にして確かめる形に直した。失敗を並べた後の、中の数え方（7） |
  | ほかの 5 ファイル | 213 | 変えていない |

* **足したテストが効くことの確認:** 252 通りの変更（S4a-9 の 235 通りを、今の形に書き直したものに、17 通りを足した: 今回の直しを外す 11 通り（`connect` の 2 つの検査、関数を呼ぶたびに読む、受け手なしで呼ぶ、写さない、渡されたものの `length`・`slice`・イテレーターを使う、`instanceof` で見分ける、検査 11 の順、`replaced()` の例外をのみ込む）と、表の順・失敗の道の数え方を変える 6 通り）を、1 つずつ入れた。**250 通りで、テストが失敗になった。** 残る 2 通りは、S4a-9 に書いた、同じ動きになるもの（base64 の長さの検査、MKDIR の予約と EEXIST の順）。失敗に数えたうちの 3 通りは、テストが 90 秒で終わらなかったもの（読む位置が進まず、終わりまで読む繰り返しが止まらない 2 通りと、1 MiB の並びの差分に時間がかかる 1 通り）。作業ツリーの写しの上で動かした（作業ツリーは変えていない）。
* **性能:** 測っていない（連続実行の道は、変わらない）。写しは、1 回の転送で、多くて 256 バイト。
* **正本:** 変えていない（版 0.12 のまま）。検査 11 の順は、正本 9.3 の「検査の当て方」に、もう書いてある。

### S4a-15. Codex の再レビューへの対応（ステップ 3 の 2 回目の読み。2026-12-19）

S4a-14 の直しを入れた作業ツリー（コミットの前）を、もう 1 度、2 つの単位に分けて、Codex に読んでもらった（J1: 引数の受け取り方と、ゲストの操作。J2: `connect`・ホスト側の入口・FS イメージ・設計との突き合わせ）。どちらも、読むだけの設定で動かした。

* **Critical は、0 件。** 1 回目の 8 件は、テストの抜け（S4a-14 の 7）だけ「一部が残る」と見て（下の 1）、ほかの 7 件は、直っていると見た（1 回目の再現のコードを、もう 1 度動かして）。**型に合う値で、公開の入口を呼んで、正本と違う結果を返させる道も、木を壊す道も、検査をすり抜ける道も、どちらの単位でも、見つからなかった。**
* **`bytes.ts` の読み方**（呼び出し元のコードを動かさずに、長さと中身を読む）は、Codex が、ECMAScript の仕様の手順と、実行（Node.js 24）の両方で確かめた: `Proxy`（2 重・取り消したものを含む）は、罠を 1 度も動かさずに断る。アクセサー・メソッド・イテレーターを差し替えた派生クラス、同じ名前の自分のプロパティを持つもの、`Buffer`、プロトタイプを替えた本物の配列、別の文脈（`node:vm`）で作った配列は、本物の長さと中身で受け取る。ほかの型付き配列・`DataView`・`ArrayBuffer`・`Object.create(Uint8Array.prototype)` は断る。切り離された領域の上の配列は、長さは 0 と読める（写すときに `TypeError` になり、受け取らない。空の配列と同じ扱いではない。S4a-16 の 9）。
* **指摘の数:** J1 は Major 2・Minor 2。J2 は Major 3・Minor 2。合わせて 9 件（重なりは、無い）。**Major の 5 件は、どれも、今の動きの誤りではなく、テストの見逃し**（Codex が、直しを誤った形に変えても、テストがすべて通ることを、実際に動かして示した）。
* **裁定:** 9 件すべてを、採った。

#### 指摘と、直し方

| 番号 | 指摘 | 重さ | 直し方 |
| :--- | :--- | :--- | :--- |
| 1 | J1-M01: 「失敗を並べた後も、開いている数は元のまま」のテストは、UNLINK が EBUSY で失敗するときに、書くハンドルの数を 1 つ減らす誤りを、見逃す（その後の `reset()` で、数が負になり、「0 より大きいか」の判定を、そのまま通る）。失敗の並びに、容量・数・深さの ENOSPC が無い | Major | 失敗の **1 つごとに**、開いている数を確かめる（ハンドルを 1 つ空けて、読むハンドルのあるファイルが、書くために開けないこと、書くハンドルのあるファイルが、読むためにも書くためにも開けないこと、読むだけなら開けること、`isOpen`）。失敗の並びに、深さの ENOSPC を足し、空きも数も無くなった後に、WRITE・CREATE・MKDIR の ENOSPC の後の確認を足した（1 つごとに分かるのは、開いている数が 0 に減ることと、読む数と書く数の入れ替わり。数が増えすぎる誤りは、最後に、すべて閉じた後で、書くために開けて、消せることで確かめる。空きも数も無いときの 3 つの失敗の後は、まとめて 1 度。S4a-16 の 5） |
| 2 | J1-M02: `Buffer` のテストは、MKDIR で作ったディレクトリの名前のバイト列だけを確かめる。OPEN だけが、写しではなく、渡されたパスを使う形に戻っても、テストがすべて通る（ホスト側の一覧と、パスをたどる所は、文字列の名前を使うので、バイト列の共有に気づかない） | Major | OPEN で作ったファイルのあるディレクトリを開き、READDIR の名前（バイト列）を確かめる。返った名前を書き換えて、もう 1 度確かめる |
| 3 | J2-M01: 引数の写しを、検査（`assertHostChange`）の**後**に取る形に変えても、テストがすべて通る（前からのテストは、操作が終わった後で、渡したバイト列を書き換えている） | Major | 検査の中で、元のバイト列を書き換えるテストを足した（`writeFile` は、渡した時点の中身が入る。`importImage` は、検査の中で壊しても、渡した時点のイメージが読み込まれる） |
| 4 | J2-M02: `replaced()` の例外のテストは、容量を確かめる前に、書き出して読み込み直していたので、例外の時点で、内容の合計が壊れていても、見つけない。`toThrow(failure)` は、同じ文を持つ、別の例外に替えても通る | Major | 例外を受けて、同じオブジェクトであること（`toBe`）を確かめる。読み込み直す前に、残りの空きを、ちょうどまで使う |
| 5 | J2-M03: `replaced()` の中で成功した操作（アップロード・OPEN）が、`importImage` から戻った後も残ることを、確かめていない（知らせの後で、もう 1 度ハンドルを捨てる形に変えても、テストがすべて通る） | Major | 知らせの中で、ファイルを置いて開くテストを足した（ふつうに戻る場合と、成功させてから例外を投げる場合）。戻った後の、ハンドルの表・`isOpen`・中身・閉じた後に置き換えられること |
| 6 | J1-m01: 数の引数の約束の検査（`assertInteger`）は、例外の文を作るときに、渡されたものを文字列にする。オブジェクトを渡すと、呼び出し元のコード（`Symbol.toPrimitive` など）が動き、そこで投げた例外が、そのまま出る（型に合う値では、起きない） | Minor | 数でないものは、型の名前だけを文に入れる（文字列にしない）。テストを足した |
| 7 | J1-m02: S4a-14 は「`parsePath` の中の写しは、`parsePath` だけを使う所の約束として残す」と書いたが、`parsePath` に `Buffer` をじかに渡すと、`slice` は写しを返さない（`parsePath` は、層の外へは出していない。サービスの入口は、先に写すので、今の道では起きない） | Minor | `parsePath` の引数は、サービスの持ち物の、ふつうの `Uint8Array` に限る、と関数の説明に書いた。S4a-14 の「選んだ点」の 2 の書き方も直した |
| 8 | J2-m01: つないである後の `connect` が、渡されたものを読まないことを、形の正しくない値（`undefined`）でしか確かめていない（形の正しいつなぎの関数を読む形に変えても、テストが通る） | Minor | 読み出しを記録する、形の正しいつなぎを渡して、例外と、読み出しが 0 回であることを確かめる |
| 9 | J2-m02: 公開の型の説明の「何も変わらない」「何も変えずに」は、検査の中から呼ばれて成功した、別の操作の結果が残る、という決め方（S4a-14 の「選んだ点」の 6）を、表していない | Minor | 型の説明を、「断られた操作は、何も変えない。検査の中から呼ばれて成功した、別の操作の結果は、残る」にそろえた（core の `HostFsBoardLink`、`writeFile`・`importImage`） |

#### Codex が挙げた、指摘ではないこと

* **入れ子の予約のディレクトリ**（`/a` と `/a/b` の両方を予約にする設定）は、どんな FS イメージも、検査 11 を通らない。Codex は、今の段階では指摘にしなかった（正本に、設定どうしの食い違いを、作るときに断る決まりは無い）。今のままにする（LrexOS の設定は `/dev` だけ。設定を足すときに、決める）。
* **伸ばせる `SharedArrayBuffer`** の上の配列を、別の実行の主体が、長さを読んだ後に伸ばすと、写しは `RangeError` になる（短く写って成功することは、無い）。同時に書き換えられたときに、ある 1 つの時点の中身になる保証は、無い。設計は、それを約束していない。
* 2 つの引数の約束に、同時に違反したときに、どちらの例外になるかは、決めていない（デバイスが、先に満たす約束の違反なので、正本 4.0 の順とは、別のもの）。今のままにする。
* **ステップ 4 の設計（S4a-8）で、必ず決めること**（Codex の挙げた 6 つ）: (1) サービスを呼ぶ前の拒否（DATA の読み出し・書き込み・`reset()` を含む。S4a-3 (f) の 5）。(2) `assertHostChange` の中身と順（門・CPU の停止・転送の途中）。検査の途中に、外のコードを入れない。(3) `replaced()` を、例外を投げない形に作る（レジスタ・バッファ・転送の記録の初期化。途中に、断られうる公開の操作を挟まない）。(4) 全体の置き換えの後の、OS の再起動と履歴の消去の、受け持ちと順。(5) 初期 FS が成り立つ条件（`/dev` を持つ、正しい初期イメージの検査と、つなぐ・ポートに置く・実行を始める、の順。拒否されたときのボードの状態）。(6) 再生と再入のテスト（呼び出しの回数を数える、試験用のサービス）。

#### 確かめたこと（指摘を直した後）

* **テスト:** 264 ファイル・11,613 件が通り、1 件がスキップ。ステップ 3 の前からあるテストは、テストを変えずに通る。`tests/hostfs/` は 8 ファイル・671 件（S4a-14 の後は 667 件）。`typecheck`・`lint`・`build`・`check:dist` も通る。

  | ファイル | 件数 | 足した・変えたこと |
  | :--- | :--- | :--- |
  | `tests/hostfs/host.test.ts` | 108 | 検査の中で、元のバイト列を書き換える（3）。`replaced()` の例外の同一性と、読み込み直す前の空き（4）。知らせの中で成功した操作が残ること（2 通り。5）。数の引数に、文字列にすると動くオブジェクトを渡す（8 つの入口。6）。つないである後の `connect` が、読まないこと（8）。OPEN で作ったファイルの名前のバイト列（2） |
  | `tests/hostfs/guest.test.ts` | 201 | 失敗の 1 つごとの、開いている数の確認。深さの ENOSPC。空きも数も無いときの失敗の後の確認（1）。件数は、変わらない |
  | ほかの 6 ファイル | 362 | 変えていない |

* **足したテストが効くことの確認:** 265 通りの変更（S4a-14 の 252 通りに、13 通りを足した: Codex が「テストがすべて通る」と示した 8 通り（上の 1〜5・8 の、それぞれの変更）、数の引数を文字列にする形に戻す 1 通り（6）、失敗の道で、開いている数・数を変える 4 通り）を、1 つずつ入れた。**263 通りで、テストが失敗になった。** 残る 2 通りは、S4a-9 に書いた、同じ動きになるもの。失敗に数えたうちの 3 通りは、テストが 90 秒で終わらなかったもの。作業ツリーの写しの上で動かした。
* **コードの変更は、小さい**: `assertInteger` の例外の文（6）と、説明の文（7・9）だけ。ゲストの操作と、ホスト側の入口の動きは、S4a-14 の後から、変えていない。
* **性能:** 測っていない（連続実行の道は、変わらない）。
* **正本:** 変えていない（版 0.12 のまま）。

### S4a-16. Codex の再レビューへの対応（ステップ 3 の 3 回目の読み。2026-12-19）

S4a-15 の直しを入れた作業ツリー（コミットの前）を、もう 1 度、2 つの単位に分けて、Codex に読んでもらった（K1: ゲストの操作と、失敗の道。K2: `connect`・再入の組み合わせ・ホスト側の入口・FS イメージ・公開の面・設計の読み直し）。どちらも、読むだけの設定で動かした。

* **Critical は、0 件。** 2 回目の 9 件は、どちらの単位も、すべて「直った」と見た（直しを誤った形に戻すと、足したテストが失敗になることを、Codex が、もう 1 度動かして確かめた）。**今の実装に、正本と違う結果を返す所も、木を壊す道も、検査をすり抜ける道も、見つからなかった。** K2 の結論は「サービスの本体に、作り直しの要る問題は無い。見つけた 3 つのテストの見逃しを閉じてから、ステップ 3 を確定するのがよい」。
* **指摘の数:** K1 は Major 2・Minor 3。K2 は Major 3・Minor 4。合わせて 12 件（重なりは、無い）。**Major の 5 件は、どれも、今の動きの誤りではなく、テストの見逃し**（Codex が、1 行を誤った形に変えても、671 件がすべて通ることを、実際に動かして示した）。Minor は、テストの見逃しが 2 件、説明の正確さが 4 件、受け取る形の食い違いが 1 件。
* **裁定:** 12 件すべてを、採った。

#### 指摘と、直し方

| 番号 | 指摘 | 重さ | 直し方 |
| :--- | :--- | :--- | :--- |
| 1 | K1-M01: 入る分だけ受け取った WRITE（部分 WRITE）の直後の位置を、確かめていない（位置を、渡された長さの分だけ進める形に変えても、テストがすべて通る。次の READ・WRITE が、進みすぎた位置を、大きさに合わせるため）。今の大きさの中の書き換えから、広げるほうへ移る WRITE の、受け取る長さも、確かめていない（全体の空きを、書き始める位置から数える形に変えても、通る） | Major | 部分 WRITE の直後に、ハンドルの表の位置を確かめる（1 ファイルの上限、全体の上限の、どちらのテストにも）。書き換えから広げるほうへ移る WRITE のテストを足した（終わりの 12 バイト手前から 256 バイトを書く。全体の空きが 3 バイトなら 15 バイト、13 バイトなら、1 ファイルの上限が先に効いて 20 バイト。受け取った長さ・位置・大きさ・中身・次の 1 バイトの ENOSPC） |
| 2 | K1-M02: READ を許さないハンドルへの READ（EBADF）のテストは、そのハンドルの位置が 0 のまま（失敗のときに、位置を 0 に戻す形に変えても、テストがすべて通る。WRITE の側は、見つける） | Major | EBADF のテストで、3 つのハンドル（読む・一覧・書く）の位置を、先に進めておく。失敗の後に、同じ位置から続くこと（読む側の続きの中身、書く側が 4 バイト目に書くこと）も確かめる。「失敗を並べた後も…」のテストでも、読むハンドルと書くハンドルの位置を、先に進めておき、失敗の 1 つごとに、ハンドルの表（位置を含む）を比べる |
| 3 | K1-m01: 数の引数は 9 か所あるが、SEEK のハンドルだけ、約束の検査を確かめていない（検査の行を消しても、数に直してから確かめる形に変えても、通る） | Minor | `seek(256, 0)` が `RangeError` になること、`seek` のハンドルに、文字列にすると動くオブジェクトを渡しても、呼び出し元のコードが動かないこと、を足した（数の引数の 9 か所が、そろった） |
| 4 | K1-m02: 「失敗を並べた後も…」に入っていない失敗の道（OPEN の不正なモード・途中の名前・ディレクトリ・CREATE 無しの ENOENT、STAT・UNLINK・MKDIR・OPENDIR の途中の名前、UNLINK・OPENDIR の ENOENT、ファイルに対する OPENDIR、ファイルのハンドルへの READDIR）で、中の数だけを変える誤りを、見逃す（10 通りを、実際に動かして示した） | Minor | 失敗の並びに、17 個を足した（上の道のすべてと、STAT の ENOENT、一覧のハンドルへの SEEK）。失敗の 1 つごとに、開いていないファイルが、開いていないままであることも確かめる |
| 5 | K1-m03: テストの説明と S4a-15 の「失敗の 1 つごとに、開いている数を確かめる」は、広すぎる。1 つごとに分かるのは、数が 0 に減ることと、読む数と書く数の入れ替わり。数が増えすぎる誤りは、最後に、すべて閉じた後でしか分からない。空きも数も無いときの 3 つの失敗の後は、まとめて 1 度だけ確かめている | Minor | テストの説明を、失敗の直後に確かめることと、最後に確かめることに、書き分けた。S4a-15 の 1 にも、同じ書き分けを足した |
| 6 | K2-M01: 検査（`assertHostChange`）の中で、別の操作を成功させてから、検査が例外を投げる場合（S4a-14 の「選んだ点」の 6）を、確かめていない（検査の例外で、ハンドルの表を、検査の前に戻す形に変えても、テストがすべて通る。ハンドルの表と、ファイルの開いている数が、食い違う） | Major | アップロードと、全体の置き換えの両方で、検査の中から、別のファイルを置いて開き、その後で断るテストを足した（例外が、同じオブジェクト。外側の変更は、していない。内側のファイル・ハンドルの表・`isOpen`・READ・閉じた後に置き換えられること） |
| 7 | K2-M02: `replaced()` の例外の後の確認は、内容の合計だけで、数（エントリーの数）を確かめていない（例外のときに、数を 1 つ足す形に変えても、通る） | Major | 読み込み直す前に、空のファイルで、ちょうど 1,024 個まで埋め、次の 1 個が `too-many-entries` になることを確かめる |
| 8 | K2-M03: `replaced()` の中から、もう 1 度、全体を置き換える場合を、確かめていない（知らせの後で、外側が、自分の木に戻す形に変えても、通る。ホストは外側の木、ゲストのハンドルは内側の木のファイル、という食い違いになる） | Major | 知らせの中から、1 度だけ、別のイメージを読み込んで、ファイルを開くテストを足した（呼ばれる順は、検査 → 知らせ → 検査 → 知らせ。ホストから読んでも、ゲストから読んでも、内側の木。`isOpen`・閉じた後に置き換えられること） |
| 9 | K2-m01: S4a-15 は「切り離された領域の上の配列は、長さ 0 として扱う」と書いたが、入口の結果は、空の配列と同じではない（長さは 0 と読めるが、写すときに、言語の `set` が `TypeError` を投げる。`writeFile` は、空のファイルを作らずに `TypeError`） | Minor | 今の動き（受け取らない）を、約束にして、書いた（下の「選んだ点」の 2）。S4a-15 の文を直し、`bytes.ts`・公開の型の説明に足し、テストを足した |
| 10 | K2-m02: `HostFsBoardLink` は、2 つのメソッドを持つ、という形だけの型なのに、`connect` は、2 つのメソッドを持つ関数を、「2 つの関数が無い」という文で断る。`HostFsProvider.connect` の `@throws` に、形の違いの `TypeError` が無い | Minor | 関数も、受け取る（下の「選んだ点」の 1）。`@throws` に、形の違いを足した。テストを足した |
| 11 | K2-m03: S4a-7 (h) の「拒否したときは、今の木もハンドルも変えない」、(j) の「検査が例外を投げたら何も変わらないこと」、`importImage` の説明の本文の「拒否したときは、何も変えない」は、検査の中で成功した、別の操作の結果が残ること（S4a-14 の「選んだ点」の 6）と、合わない読み方ができる | Minor | 3 か所を、「その操作は、変えない。検査の中から呼ばれて成功した、別の操作の結果は、残る」の形に、そろえた |
| 12 | K2-m04: S4a-7 (d) の「1 回は 256 バイトまでなので、写しの負担は小さい」は、ゲストのコマンドの話。ホスト側の `writeFile`（1 MiB まで）と `importImage`（8 MiB まで）も、検査の前に写す | Minor | (d) を、ゲストのコマンドと、ホスト側の入口に、書き分けた |

#### 選んだ点（要件と設計に無かった細部）

1. **`connect` は、2 つの関数を持つものなら、関数でも受け取る**（10）。型（`HostFsBoardLink`）に合う値を、実行のときだけ断る理由が無い。2 つの関数を持たない関数は、今までどおり `TypeError`。
2. **切り離された（detached）領域の上の配列は、受け取らない**（9）。パス・`writeFile` のデータ・`importImage` のイメージは `TypeError`、ゲストの WRITE のデータは、長さ 0 と読めるので、長さの約束（1〜256 バイト）の違反の `RangeError`。どれも、検査（`assertHostChange`）を呼ぶ前で、何も変えない。空のバイト列として受け取ると、渡した側が「中身を渡した」つもりの配列から、空のファイルができる。動きは、前から同じで、変えていない（約束として書いて、テストで固定しただけ）。

#### Codex が挙げた、指摘ではないこと

* **`replaced()` の中から、無条件に、全体の置き換えを始めると、止まらない**（Codex の実行では、1,934 回で、スタックがあふれて `RangeError`）。サービスの指摘にはしなかった（`replaced()` は、ボードが渡す、例外を投げない約束の知らせ）。**ステップ 4 の設計（S4a-8）で、`replaced()` の中から、全体の置き換えを始めないこと（デバイスの中の初期化だけで終わること）を、書く。**
* **`connect` が、`link` の 2 つの関数を読んでいる間は、まだ「つなぐ前」**（中からのホスト側の変更は、検査なしで通り、つないだ後も残る）。S4a-7 (e) の「つなぐ前は、検査なしで通る」から決まる動き。Codex は、指摘にしなかったが、書いてあることとテストが無かったので、(e) に 1 文と、テストを足した。
* **上限いっぱいの正しい木を書き出したイメージは、必ず 8 MiB に収まる**（正本 3.5 の「操作の後の Export を、Import できる」と、9.3 の大きさの上限が、両立する）。Codex の見積もりは、base64 の部分が多くて 5,595,136 バイト、パス（`"` と `\` が 2 倍になっても 254 バイト）と書式を足して、多くて 5,920,896 バイト。実際に作った例（1,024 個・4 MiB・深さ 16・`"` と `\` の並ぶ長い名前・`/dev`）は 5,879,560 バイトで、読み込み直して、同じバイト列になった。
* **`writeFile` の検査の順**のうち、「途中の名前 → ディレクトリ」「ディレクトリ → 新しくて親が予約」「新しくて親が予約 → 開かれている」は、2 つの誤りが同時に成り立つ木が無い（順を見分けるテストは、作れない）。ほかの隣り合う組は、テストがある。
* **`isOpen` が、形の正しくないパス・無いパス・ディレクトリに `false` を返すこと**は、妥当（アップロードの可否は、`isOpen` の答えではなく、`writeFile` 自身の検査で決まる）。
* **Codex が確かめられなかったこと:** 読むだけの設定では、Vitest の一時ファイルが作れず、`tests/hostfs/` の 671 件は、K1 は設定を変えた実行で、K2 はテストの本体をメモリ上で動かして確かめた（K2 は、通常の実行では 7 ファイル・624 件まで）。プロジェクト全体のテスト・`lint`・`build`・`check:dist` と、こちらの 265 通りの変異の再実行は、Codex は確かめていない。2 回目の Codex の回答の全文を渡していないので、S4a-15 の「指摘ではないこと」が、元の回答を弱めていないかは、Codex は確かめていない。
* **ステップ 4 の設計（S4a-8）へ送ること**（S4a-15 の 6 つに、足すもの）: (7) `replaced()` の中から、全体の置き換えを始めない（上）。(8) 再生と再入のテストは、S4a-15 の要約からではなく、S4a-3 (f) の 5（`stepForward`・`seek`・`Board.step`・`runBatch` と、再入の 3 つの場面）を、じかに見て作る。

#### 確かめたこと（指摘を直した後）

* **テスト:** 264 ファイル・11,623 件が通り、1 件がスキップ。ステップ 3 の前からあるテストは、テストを変えずに通る。`tests/hostfs/` は 8 ファイル・681 件（S4a-15 の後は 671 件）。`typecheck`・`lint`・`build`・`check:dist` も通る。

  | ファイル | 件数 | 足した・変えたこと |
  | :--- | :--- | :--- |
  | `tests/hostfs/guest.test.ts` | 204 | 部分 WRITE の直後の位置。書き換えから広げるほうへ移る WRITE（2 通り。1）。EBADF の前に位置を進めておくことと、失敗の後の続き（2）。`seek(256, 0)`（3）。失敗の並びの 17 個と、1 つごとのハンドルの表の比較（2・4）。説明の書き分け（5） |
  | `tests/hostfs/host.test.ts` | 115 | 検査の中で成功した操作が、外側が断られた後も残ること（2 通り。6）。知らせの例外の後の、数の上限（7）。知らせの中からの、全体の置き換え（8）。切り離された領域（9）。関数のつなぎ（10）。`seek` のハンドルの罠（3）。つなぎの関数を読んでいる間の、ホスト側の変更（2 通り） |
  | ほかの 6 ファイル | 362 | 変えていない |

* **足したテストが効くことの確認:** 291 通りの変更（S4a-15 の 265 通りに、26 通りを足した: Codex が「テストがすべて通る」と示した変更（1〜4・6〜8 の、それぞれ）と、その近くの形（数を引く・WRITE の EBADF・EBUSY で相手の位置を戻す）、関数のつなぎを断る形（10）、切り離された領域を空として受け取る形（9））を、1 つずつ入れた。**289 通りで、テストが失敗になった。** 残る 2 通りは、S4a-9 に書いた、同じ動きになるもの。失敗に数えたうちの 3 通りは、テストが 90 秒で終わらなかったもの。作業ツリーの写しの上で動かした（動かしたのは、最後の 2 件（つなぎの関数を読んでいる間の、ホスト側の変更）を足す前の、679 件の時点。その後は、テストを足しただけで、`src/` は変えていない）。
* **コードの変更は、小さい**: `connect` が、関数のつなぎを受け取ること（10）と、説明の文（9〜12）だけ。ゲストの操作と、ホスト側の入口の動きは、変えていない。
* **性能:** 測っていない（連続実行の道は、変わらない）。
* **正本:** 変えていない（版 0.12 のまま）。

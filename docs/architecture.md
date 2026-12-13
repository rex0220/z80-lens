# Z80 Lens 詳細設計書

要件の正本は `docs/requirements.md`。この文書はそれを実装へ落とすための設計を Phase ごとに記録し、コードと同期させる。

| Phase | 状態 |
| :--- | :--- |
| Phase 1: コア基盤（MVP） | **実装完了**（8 節の全ステップが完了。Codex レビュー待ち） |
| Phase 2〜4 | 未着手（各 Phase の着手時に節を追加する） |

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
| Git | `git init`、既定ブランチは `main`。最初のコミットは文書（`CLAUDE.md`、`docs/requirements.md`、`docs/architecture.md`）と下記の設定ファイル。`docs/codex-review-prompt.md` は Gemini 側が用意して初期構成に加える |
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
├── bus/
│   ├── types.ts                # MemoryBus / IOBus インターフェース
│   ├── mapped-memory.ts        # MappedMemory（ROM / RAM マッピング実装）
│   └── port-io-bus.ts          # PortIOBus（256 ポートへのデバイス割り当て）
└── cpu/
    ├── state.ts                # CpuState 型、初期値、レジスタペアの読み書き
    ├── flags.ts                # フラグのビット定数、条件 cc の判定、パリティの判定
    ├── alu.ts                  # 8bit / 16bit 演算の純粋関数（結果とフラグを返す）
    ├── step-result.ts          # StepResult 型、状態の差分、記録係（StepRecorder）
    ├── context.ts              # 命令から使う操作（InstructionContext とその実装）
    ├── opcode-table.ts         # オペコード表（定義の登録と重複検出）
    ├── z80.ts                  # Z80Cpu 本体（reset / step / getState / setState）
    └── instructions/           # 命令グループごとに 1 ファイル
        ├── index.ts            # 各グループの登録を呼び、プレフィックスなしの表を組み立てる
        ├── operands.ts         # オペコード中のオペランドのコード（r・dd・qq）と名前の対応
        ├── load8.ts            # 8bit 転送
        ├── load16.ts           # 16bit 転送、PUSH / POP
        ├── arithmetic8.ts      # 8bit 算術・論理、INC / DEC
        ├── arithmetic16.ts     # INC ss / DEC ss / ADD HL,ss
        ├── jump.ts             # JP / JR / CALL / RET
        ├── control.ts          # NOP / HALT
        └── io.ts               # IN A,(n) / OUT (n),A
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
        ├── *.test.ts           # 状態・フラグ・演算・記録係・操作・オペコード表・Z80Cpu
        ├── instructions/       # 命令グループごと（load8 / load16 / arithmetic8 / …）
        ├── opcode-coverage.test.ts  # 256 オペコードの網羅（7 節）
        └── programs.test.ts    # 結合テスト（7 節）
```

`devices/`（Phase 2）と `history/`（Phase 3）は、その Phase で追加する。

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

状態は素のオブジェクト（`CpuState`）で持つ。`BC` `DE` `HL` `AF` は 8bit の 2 本から組み立てる読み書き関数（`getBC` / `setBC` など）として提供し、状態としては持たない。書き込みはすべて `& 0xFF` または `& 0xFFFF` を通す。

全フィールド名の一覧（`CPU_STATE_KEYS`）と、表示名への変換表（`REGISTER_LABELS`。`A_` → `A'`）を公開する。

**リセット時の値**: `PC = 0x0000`、`SP = 0xFFFF`、`A = F = 0xFF`、`I = R = 0`、`IFF1 = IFF2 = false`、`IM = 0`、`halted = false`。これは実機のリセットに合わせた値。実機で不定の残り（`B`〜`L`、裏レジスタ、`IX`、`IY`）は、再現性のため `0` にする。リセットは CPU の状態だけを初期化し、メモリには触れない。

#### 5.2 `Z80Cpu` の公開 API

```ts
class Z80Cpu {
  constructor(memory: MemoryBus, io: IOBus);
  reset(): void;
  step(): StepResult;                       // 1 命令（または停止中の 1 サイクル）を実行
  getState(): CpuState;                     // コピーを返す
  setState(patch: Partial<CpuState>): void; // テストの初期値設定、Phase 3 の状態復元用
}
```

`setState` は `MappedMemory.load` と同じくホスト側の操作なので、値を黙ってマスクしない。フィールドの幅に収まらない値、型の違う値、存在しないフィールド名は例外にし、その場合は状態を一切変えない。フィールドごとの種類（8bit / 16bit / 真偽値 / `IM`）は `CPU_STATE_FIELD_TYPES` として公開する。

#### 5.3 `step()` の処理順

1. **（Phase 4 で追加）割り込みの受け付け。** NMI / INT を受け付けたら `halted` を解除して割り込み処理に入る。Phase 1 ではこの段は空。
2. **停止中の処理。** `halted` が真なら命令を取り出さず、`R` を +1、4 T ステートを消費して `status: 'halted'` を返す。
3. **未実装の判定。** `PC` のオペコードを副作用のない `peek` で調べ、オペコード表を引く。定義が無ければ状態を何も変えずに `status: 'unimplemented'` を返す（5.4）。
4. **実行。** オペコードをバスの `read` で取り出して `PC` と `R` を進め、命令の処理を呼ぶ。処理は消費した T ステート数を返す。
5. **結果の組み立て。** 記録係が集めたアクセスと、実行前後の状態の差分から `StepResult` を作る。

`HALT` 命令そのものは通常の命令として実行され（`status: 'executed'`）、`PC` は `HALT` の次のアドレスへ進み、`halted` が真になる。以後の `step()` は 2 の経路に入り、`reset()` まで続く。Phase 4 では 1 の段を足すだけで割り込み復帰につながり、復帰時にスタックへ積む `PC` も正しい値（`HALT` の次）になっている。

連続実行のループ（Phase 2）は、`StepResult.halted` が真になったら止める。

#### 5.4 未実装オペコード

1.1 の (b) に出会うと、`step()` は `status: 'unimplemented'` と該当アドレス・オペコードを返し、状態を一切変えない。`PC` はフェッチ前の値（そのオペコードのアドレス）のままで、`R` も進めない。例外は投げない。UI が「未対応の命令で停止」と表示できるようにするためで、同じ場所で `step()` を呼び直しても同じ結果になる。

判定は `peek` だけで行うので、バスの `read` / `write` も起きない。`StepResult` の `bytes` にはそのオペコード 1 バイトが入り、`memoryReads` は空になる。

#### 5.5 オペコード表と命令モジュール

巨大な `switch` は作らない。256 要素の表に「命令の処理」を登録し、`step()` は表を引いて呼ぶだけにする。

* 命令グループごとのモジュール（`instructions/*.ts`）が、自分の担当オペコードを表に登録する関数を 1 つ公開する。
* 規則的な命令は、マニュアルと同じビットフィールドでループして登録する。たとえば `LD r,r'` は `01 ddd sss`、`ADD A,r` は `10 000 sss` の形で、`r` の符号は `B=0, C=1, D=2, E=3, H=4, L=5, (HL)=6, A=7`。この対応は `instructions/operands.ts` に置き、命令グループ間で共有する。16bit レジスタの 2bit のコードも同じ場所に置く: `dd` / `ss` は `BC=0, DE=1, HL=2, SP=3`、`qq` は `BC=0, DE=1, HL=2, AF=3`（3 だけが違う）。
* 登録の時点でオペランドを決め、オペコードごとに専用の処理（クロージャ）を作る。実行時にオペコードのビットを解読し直すことはしない。
* 登録時に表示用のニーモニックも持たせる。レジスタと条件は具体的な名前、即値は記号のままにする（`'LD B,C'`、`'JP NZ,nn'` など）。重複登録のエラーメッセージや、表の網羅テストで使う。
* 同じオペコードを二重に登録したら、表の構築時に例外にする（担当の重複を早期に検出する）。
* Phase 4 のプレフィックス命令は、プレフィックスごとに別の表を足して対応する。その詳細は Phase 4 で設計する。

命令の処理は `(cpu: InstructionContext) => number` の関数で、消費した T ステート数を返す。`InstructionContext` は CPU の状態（`state`）と次の操作を持ち、命令の処理はこの操作だけを通してメモリと I/O に触れる。マスク、リトルエンディアン、アクセスの記録をこの 1 か所（`context.ts` の `ExecutionContext`）に集めるため。`Z80Cpu` の公開 API にはこれらの操作を出さない。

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
| `add16(a, b, flags)` | `ADD HL,ss`。`flags` は現在の F で、S・Z・P/V を引き継ぐ | `{ value, flags }` |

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

* `CP` は `SUB` と同じ計算をして結果を捨てる。
* `LD`、`PUSH`、`POP`（`POP AF` は `F` を丸ごと読み込む）、`INC ss` / `DEC ss`、分岐、`NOP`、`HALT`、`IN A,(n)`、`OUT (n),A` はフラグを変えない。
* **未定義ビット 3 と 5**: `F` は 8bit すべてを保持し、`PUSH AF` / `POP AF` で失われない。上の表の演算では、実機と同じく結果の bit3 / bit5 を写す（`CP` だけはオペランドから、`ADD HL,ss` は結果の上位バイトから）。追加の状態を必要としない範囲の再現で、`ZEXDOC` はこの 2 ビットを判定に使わない。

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

1 回の `step()` で起きたことをすべて載せる。UI のハイライト（Phase 2）と、巻き戻し用の履歴（Phase 3）の両方がこの 1 つの型から作れるよう、変更はすべて「旧値と新値の組」で持つ。

```ts
export interface StepResult {
  /** 'executed': 1 命令を実行 / 'halted': 停止中の 1 サイクル / 'unimplemented': 未実装で何もしていない */
  status: 'executed' | 'halted' | 'unimplemented';
  /** この step の開始時の PC（実行した命令の先頭アドレス）。 */
  pc: number;
  /** 命令のバイト列（オペコードと即値）。'halted' では空、'unimplemented' ではそのオペコード 1 バイト。 */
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

* `stateChanges` は、実行前に取った状態の控えと実行後を比べて作る（`diffState`）。命令の処理は記録を意識しなくてよい。
* `memoryWrites` の `newValue` は書き込もうとした値で、`status` が `'written'` 以外ならメモリは `oldValue` のまま。
* 配列は step ごとに新しく作るので、以前の `StepResult` が後の step で書き換わることはない（履歴にそのまま積める）。
* `memoryWrites` の `oldValue` は、書き込みの直前に `peek` で取る（`read` を使うと、将来のメモリマップド I/O で副作用が出るため）。
* ROM への書き込みは `status: 'rom-protected'` の項目として残るので、UI は保護違反を表示できる。
* Phase 1 では毎回すべてを記録する。高速実行時の記録の間引きは、連続実行ループを作る Phase 2 で実測してから決める。記録は記録係（`StepRecorder`）1 か所に閉じているので、命令の処理を変えずに切り替えられる。
  * 参考値（Phase 1 完了時点、開発機の Node.js 24、すべて記録したまま）: メモリを埋めるループで約 190 万命令 / 秒、約 1,300 万 T ステート / 秒。実機 4MHz（400 万 T ステート / 秒）の 3 倍ほどで、ブラウザ上での値は Phase 2 で測り直す。
* **巻き戻しとやり直し**: `stateChanges` と、`status` が `'written'` の `memoryWrites` を新しい順に旧値へ戻すと、実行前の状態とメモリに一致する。古い順に新値を当て直すと、実行後に一致する（結合テストで確認している）。`'rom-protected'` と `'unmapped'` の書き込みは、メモリが変わっていないので戻す対象にしない。
* `ioEvents` はポートの読み書きの記録で、デバイス側の内部状態（受信バッファの残りなど）は含まない。デバイスの巻き戻しは、デバイスを作る Phase 2 と履歴を作る Phase 3 で設計する。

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
| オペコード表（`opcode-coverage.test.ts`） | Z80 のオペコード表を手で書き写した 256 個の期待値と、実際の表を 1 つずつ突き合わせる（1.1 の (a) の 229 個が期待どおりのニーモニックで定義済み、(b) の 27 個が未定義）。定義済みの全命令を 1 回ずつ実行し、ニーモニックの即値の記号（`nn` = 3 バイト、`n` / `e` = 2 バイト）どおりの長さを読むこと、T ステートが 4〜17 であること、`R` が 1 進むこと、どのフィールドも幅からはみ出さないことを確かめる。(b) の 27 個は、すべて `'unimplemented'` を返して状態・メモリ・I/O が変わらないことを確かめる |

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
| `docs/codex-review-prompt.md` | Gemini 側が用意し、初期構成に加える（Phase 1 完了時点で未配置） |
| リセット時の値（5.1） | 承認。実機に合わせて `A = F = 0xFF`、`SP = 0xFFFF` |
| 未定義ビット 3 / 5（5.6） | 承認。演算結果から写す |
| T ステート（5.7） | 承認。Phase 1 から数え、条件付き命令は成立・不成立に応じた値を計上する |
| 未割り当て領域の読み出し（4.1、4.2） | 承認。`0xFF` を返す |
| 未実装オペコード（5.4） | 承認。状態を変えず、`PC` もフェッチ前の値のまま `status: 'unimplemented'` を返す |

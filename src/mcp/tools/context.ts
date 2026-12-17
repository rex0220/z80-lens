// ツールの関数が受ける、呼び出しの情報。

export interface ToolContext {
  /** 呼び出しの取り消し。`z80_run` が区切りごとに見る。 */
  readonly signal?: AbortSignal | undefined;
}

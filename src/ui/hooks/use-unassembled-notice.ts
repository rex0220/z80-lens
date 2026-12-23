import { useState } from 'react';
import type { LoadedProgram, Workbench, WorkbenchSnapshot } from '../model/workbench';

/** ボードに載っているもの。`empty` は何も載っていないか 0 バイトのプログラム、`loaded` は前に載せたプログラムがある。 */
export type BoardContent = 'empty' | 'loaded';

/** Run か Step を押したときの、ボードのプログラムとエディタのソース。 */
interface Pressed {
  readonly program: LoadedProgram | undefined;
  readonly source: string;
  /** 知らせを閉じた。同じソースのあいだは、もう一度押しても出さない。 */
  readonly dismissed: boolean;
}

export interface UnassembledNoticeState {
  /** 出す知らせ。無ければ undefined。 */
  readonly shown: BoardContent | undefined;
  /** Run か Step を押したことを受け取る。ソースがボードに載っていなければ、知らせを出す。 */
  readonly notePress: () => void;
  /** 知らせを閉じる。 */
  readonly dismiss: () => void;
}

/**
 * エディタのソースがボードに載っていないまま Run か Step を押したことの知らせ（docs/architecture.md NA-2）。
 *
 * - 押すまでは出さない（ソースのパネルの「未反映の変更あり」は、今までどおり、いつも出る）
 * - ソースを載せた・書き換えた・別のプログラムを載せたら、消す。書き換えた後に、また押したら、また出す
 * - 閉じたら、同じソースのあいだは出さない（1 命令ずつ何度も Step を押すときに、毎回は出さない）。
 *   モードを切り替えると、標準モードの画面を作り直すので、忘れる
 */
export function useUnassembledNotice(workbench: Workbench, snapshot: WorkbenchSnapshot): UnassembledNoticeState {
  const [pressed, setPressed] = useState<Pressed>();
  const current = pressed !== undefined && isSameSource(pressed, snapshot);
  // 押したときと変わったら、忘れる（元のソースに戻しただけでは、出し直さない）。載っている Intel HEX を
  // 表示しているあいだは、`dirty` でなくなるだけで、変わってはいないので、忘れない。
  if (pressed !== undefined && !current) {
    setPressed(undefined);
  }

  const notePress = (): void => {
    const now = workbench.getSnapshot();
    // 載っているもの（ソースか、表示している Intel HEX）を動かすのなら、覚えない。
    if (!now.dirty) {
      return;
    }
    setPressed((previous) =>
      previous !== undefined && isSameSource(previous, now)
        ? previous
        : { program: now.program, source: now.source, dismissed: false },
    );
  };

  const dismiss = (): void => setPressed((previous) => previous && { ...previous, dismissed: true });

  const shown = current && snapshot.dirty && !pressed.dismissed ? boardContent(snapshot.program) : undefined;
  return { shown, notePress, dismiss };
}

/** コメントだけや ORG だけのソースも載せられる（0 バイト）。そのときのボードは、何も載せていないときと同じ。 */
function boardContent(program: LoadedProgram | undefined): BoardContent {
  if (program === undefined) {
    return 'empty';
  }
  const { segments } = program.kind === 'hex' ? program.hex : program.assembled;
  return segments.length === 0 ? 'empty' : 'loaded';
}

function isSameSource(pressed: Pressed, snapshot: WorkbenchSnapshot): boolean {
  return pressed.program === snapshot.program && pressed.source === snapshot.source;
}

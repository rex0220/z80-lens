import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { HexFile } from '../browser-file';
import { checkHexFiles } from '../model/hex-load-text';
import type { HexLoadFailure } from '../model/hex-load-text';
import type { LoadedProgram, Workbench } from '../model/workbench';

export interface HexLoad {
  /** 読み込めなかったこと（帯に出す）。無ければ undefined。 */
  readonly failure: HexLoadFailure | undefined;
  /** 選んだ・落としたファイルを読み込む（確かめる → 文字として読む → ボードに載せる）。 */
  readonly load: (files: readonly HexFile[]) => void;
  /** 帯を閉じる。 */
  readonly dismiss: () => void;
}

/**
 * Intel HEX のファイルの読み込み（docs/architecture.md S2c1-5 (c)(d)）。
 *
 * - 読んでいるあいだに次のファイルが来たら、後のほうだけを使う（前のほうは、読めても載せない）
 * - 読んでいるあいだに画面を外した・Workbench が替わったら、読めても載せない
 * - 画面を外した後・Workbench が替わった後に、前の `load` を呼んでも何もしない（前の Workbench に載せない）
 * - 次の読み込み（HEX・サンプル・アセンブル）が載ったら、帯を消す（`program` が替わったとき）
 */
export function useHexLoad(workbench: Workbench, program: LoadedProgram | undefined): HexLoad {
  const [failure, setFailure] = useState<HexLoadFailure>();
  const request = useRef(0);
  /**
   * いまの画面の寿命（Workbench ごと・付けるたびに新しく作る。外したら undefined）。読み終えたときに、読み始めた
   * ときと同じ寿命かを見る（画面を外した・Workbench が替わったら、読めても載せない。帯も出さない。S2c1-12 の M-1）。
   */
  const life = useRef<{ readonly workbench: Workbench } | undefined>(undefined);

  // 描いた直後（ブラウザが出来事を渡す前）に入れ替える。
  useLayoutEffect(() => {
    life.current = { workbench };
    return () => {
      life.current = undefined;
    };
  }, [workbench]);

  const shownProgram = useRef(program);
  useEffect(() => {
    if (shownProgram.current === program) {
      return;
    }
    shownProgram.current = program;
    setFailure(undefined);
  }, [program]);

  const load = useCallback(
    (files: readonly HexFile[]): void => {
      // 前の Workbench の `load` を後から呼んでも、前の Workbench に載せず、今の読み込みも捨てない（S2c1-12 の再レビュー）。
      const started = life.current;
      if (started?.workbench !== workbench) {
        return;
      }
      const check = checkHexFiles(files);
      if (check === undefined) {
        return;
      }
      const id = ++request.current;
      if (!check.ok) {
        setFailure(check.failure);
        return;
      }
      const { file } = check;
      file.text().then(
        (text) => {
          if (id !== request.current || life.current !== started) {
            return;
          }
          const outcome = workbench.loadHex(file.name, text);
          // 載せられたら、プログラムが替わるので、上の効果が帯を消す。
          if (outcome.status === 'failed') {
            setFailure({ kind: 'hex', name: file.name, error: outcome.error });
          }
        },
        () => {
          if (id === request.current && life.current === started) {
            setFailure({ kind: 'file', problem: 'unreadable', name: file.name });
          }
        },
      );
    },
    [workbench],
  );

  const dismiss = useCallback(() => setFailure(undefined), []);
  return { failure, load, dismiss };
}

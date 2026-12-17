import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { HexFile } from '../browser-file';
import { checkHexFiles } from '../model/hex-load-text';
import type { HexLoadFailure } from '../model/hex-load-text';
import type { LoadedProgram, Workbench } from '../model/workbench';

/** 画面の寿命の印（Workbench ごとに作る。比べるのは、同じオブジェクトか）。 */
interface HexLoadLife {
  readonly workbench: Workbench;
}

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
   * この描画の寿命の印。Workbench が替わるたびに新しく作る（A → B → A と戻っても、前の A の印とは別のもの）。
   * `load` は作ったときの印を持ち、呼ばれたときと読み終えたときに、いまの寿命（`life`）と同じ印かを見る
   * （S2c1-12 の M-1 と、再レビュー・2 回目の再レビューの Minor）。React が覚えた値を捨てて作り直しても、
   * 印と `load` が一緒に替わるので、読み途中のものを捨てるだけで、別の Workbench には載せない。
   */
  const token = useMemo<HexLoadLife>(() => ({ workbench }), [workbench]);
  /** いまの寿命の印（付けている間だけ。外したら undefined）。 */
  const life = useRef<HexLoadLife | undefined>(undefined);

  // 描いた直後（ブラウザが出来事を渡す前）に入れ替える。StrictMode の付け外しでは、同じ印を付け直す。
  useLayoutEffect(() => {
    life.current = token;
    return () => {
      life.current = undefined;
    };
  }, [token]);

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
      // 前の寿命の `load` を後から呼んでも（同じ Workbench に戻った後も）、何もしない。今の読み込みも捨てない。
      if (life.current !== token) {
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
      readText(file).then(
        (text) => {
          if (id !== request.current || life.current !== token) {
            return;
          }
          const outcome = workbench.loadHex(file.name, text);
          // 載せられたら、プログラムが替わるので、上の効果が帯を消す。
          if (outcome.status === 'failed') {
            setFailure({ kind: 'hex', name: file.name, error: outcome.error });
          }
        },
        () => {
          if (id === request.current && life.current === token) {
            setFailure({ kind: 'file', problem: 'unreadable', name: file.name });
          }
        },
      );
    },
    [token, workbench],
  );

  const dismiss = useCallback(() => setFailure(undefined), []);
  return { failure, load, dismiss };
}

/**
 * ファイルの中身を文字として読む。`text` がその場で例外を投げても、文字でないものを返しても（合成のファイル）、
 * 拒否された Promise にする（読めないものとして帯を出す。5 回目の再レビューの Minor-3）。
 */
async function readText(file: HexFile): Promise<string> {
  const text: unknown = await file.text();
  if (typeof text !== 'string') {
    throw new TypeError(`${file.name} の中身が文字でない`);
  }
  return text;
}

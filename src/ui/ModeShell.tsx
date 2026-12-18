import { useCallback, useEffect, useRef, useState } from 'react';
import { PRESET_PROGRAMS } from '../roms/presets';
import { App } from './App';
import { CpmApp } from './CpmApp';
import type { LeaveCpmRequest } from './CpmApp';
import type { Lang } from './i18n';
import { DEFAULT_COM_NAME } from './model/com-image';
import type { ComProgram, SentProgram } from './model/com-image';
import { loadSample, wouldLoseEdits } from './model/sample-choice';
import type { CpmStartFile, Workbench } from './model/workbench';
import { ModeNotice } from './panels/ModeNotice';
import { ModeToggle } from './panels/ModeToggle';
import type { ModeNoticeKind } from './url-mode';
import { withoutHash } from './url-mode';
import type { ShareNotice } from './url-share';

/** 標準モードの画面を作るときに渡すもの（App の起動のときの props）。 */
export interface StandardStartup {
  /** 起動のときの帯。 */
  readonly notice?: ShareNotice | undefined;
  /** 起動のときに読んだ URL（`#` の後ろがこれと違えば、標準モードの画面が扱う）。 */
  readonly href?: string | undefined;
  /** 画面とキーのパネルを開いておくか。 */
  readonly screenOpen?: boolean | undefined;
  /** 読み込む前に確かめるサンプルの `id`。 */
  readonly pendingSampleId?: string | undefined;
}

/**
 * 出している画面。2 つの画面は別の部品なので、モードを切り替えるたびに、画面は作り直される
 * （前の画面の状態は持ち越さない）。
 */
type View =
  | { readonly mode: 'standard'; readonly startup: StandardStartup }
  | {
      readonly mode: 'cpm';
      readonly workbench: Workbench;
      readonly startupHref: string | undefined;
      /** 「CP/M へ送る…」で入ったときの、A: に入れたプログラム。 */
      readonly sent: SentProgram | undefined;
    };

interface ModeShellProps {
  /** 標準モードの Workbench。ずっと残す（CP/M モードの間も、エディタのソースなどを持っている）。 */
  readonly standard: Workbench;
  /** 最初の言語。 */
  readonly initialLang: Lang;
  /** 起動のときに、標準モードの画面に渡すもの。CP/M モードで始めたときは、`href` だけを使う。 */
  readonly startup?: StandardStartup | undefined;
  /**
   * CP/M モードの Workbench を作る（部品を読んで、新しい Workbench を返す）。CP/M モードへ入るたびに呼ぶ。
   * `files` を渡したら、A: の初期ディスクに足して始める（「CP/M へ送る…」。`WorkbenchOptions.cpmFiles`）。
   */
  readonly loadCpm: (files?: readonly CpmStartFile[]) => Promise<Workbench>;
  /**
   * 起動のときに読んでおいた CP/M モードの Workbench（`?mode=cpm`）。あれば、CP/M モードで始める。
   * 渡した Workbench は、この部品のものになる（CP/M モードを出るときと、この部品を外すときに、ここが捨てる）。
   * 渡した側は、その後は使わない（ほかの ModeShell にも渡さない）。
   */
  readonly initialCpm?: Workbench | undefined;
  /** 起動のときの、モードについての知らせ。 */
  readonly initialModeNotice?: ModeNoticeKind | undefined;
  /** 部品を読めなかった理由を渡す先。 */
  readonly report?: ((error: unknown) => void) | undefined;
}

/**
 * ボードのモード（標準 / CP/M）と、2 つの Workbench を持つ（docs/architecture.md S3b-8 (a)）。
 * 出す画面は、どちらか 1 つ（標準モードの App か、CP/M モードの CpmApp）。
 *
 * - **標準モードの Workbench は、ずっと残す。** CP/M モードへ入るときに、実行を止めて Reset する（履歴は消える）。
 *   エディタのソース・ブレークポイント・メモリは残るので、戻ったときに、書きかけのソースが消えない
 * - CP/M モードの Workbench は、入るたびに `loadCpm` で新しく作り、出るとき（と、この部品を外すとき）に捨てる
 *   （ディスクの変更は消える）。`initialCpm` も、ここが捨てる（渡された Workbench は、この部品のもの）。
 *   同じ Workbench を、二度は捨てない
 * - 部品を読んでいる間は「読み込み中」を出し、読めたら切り替える。読めなければ、標準モードのまま知らせを出す
 * - 言語は、ここで今の値を覚え、作り直した画面に渡す
 * - 「CP/M へ送る…」（docs/architecture.md S3c-3）: ソースのパネルが作ったプログラムを、A: に入れた状態で
 *   CP/M モードへ入る（入り方は「CP/M」のボタンと同じ）。名前の欄の値は、ここで覚える（ページを開いているあいだ）
 *
 * モードは、URL に書き戻さず、ブラウザにも覚えない。
 */
export function ModeShell({
  standard,
  initialLang,
  startup,
  loadCpm,
  initialCpm,
  initialModeNotice,
  report = console.error,
}: ModeShellProps) {
  const [lang, setLang] = useState(initialLang);
  const [view, setView] = useState<View>(() =>
    initialCpm === undefined
      ? { mode: 'standard', startup: startup ?? {} }
      : { mode: 'cpm', workbench: initialCpm, startupHref: startup?.href, sent: undefined },
  );
  const [comName, setComName] = useState(DEFAULT_COM_NAME);
  const [loading, setLoading] = useState(false);
  const [modeNotice, setModeNotice] = useState(initialModeNotice);
  // 出している画面と、読み込み中かどうか。続けて押されたときに、描き直しを待たずに見る。
  const current = useRef(view);
  const loadingNow = useRef(false);
  // 読み込みの回の番号と、今の読み込みが「CP/M へ送る…」のものか。欄を閉じて送りをやめたら、番号を進める
  // （前の回の読み込みが後から終わっても、切り替えない）。
  const loadRequest = useRef(0);
  const sendLoading = useRef(false);
  // 画面を外した後に読み終わった Workbench は、使わずに捨てる。
  const mounted = useRef(false);
  // ここが捨てた Workbench。同じものを、二度は捨てない（後始末の確かめが 2 つ残っていても、捨てるのは 1 回）。
  const [discarded] = useState(() => new WeakSet<Workbench>());
  const discard = useCallback(
    (workbench: Workbench) => {
      if (!discarded.has(workbench)) {
        discarded.add(workbench);
        workbench.dispose();
      }
    },
    [discarded],
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // 外すときに出していた CP/M モードの Workbench も、捨てる（連続実行のフレームの予約を残さない）。
      // 開発のときの StrictMode は、後始末のすぐ後に、もう一度つなぐ。本当に外れたときだけ捨てるように、
      // 今の処理が終わってから確かめる（つなぎ直した直後に外れると、確かめは 2 つ走る）。
      queueMicrotask(() => {
        const shown = current.current;
        if (!mounted.current && shown.mode === 'cpm') {
          discard(shown.workbench);
        }
      });
    };
  }, [discard]);

  const show = useCallback((next: View) => {
    current.current = next;
    setView(next);
  }, []);

  /** CP/M モードへ入る。`program` を渡したら、A: に入れた状態で入る（「CP/M へ送る…」）。 */
  const enterCpm = useCallback(
    (program?: ComProgram) => {
      if (loadingNow.current || current.current.mode !== 'standard') {
        return;
      }
      const request = ++loadRequest.current;
      loadingNow.current = true;
      sendLoading.current = program !== undefined;
      setLoading(true);
      setModeNotice(undefined);
      void loadCpm(program === undefined ? undefined : [{ name: program.fileName, data: program.bytes }])
        .then(
          (workbench) => {
            // 画面を外した後と、やめた回（`cancelSend`）の Workbench は、使わずに捨てる。標準モードの
            // ボードにも触らない。
            if (!mounted.current || request !== loadRequest.current) {
              discard(workbench);
              return;
            }
            loadingNow.current = false;
            // 要件の「Reset と履歴の消去」。実行も止まる。
            standard.reset();
            show({
              mode: 'cpm',
              workbench,
              startupHref: undefined,
              sent: program === undefined ? undefined : { command: program.command, fileName: program.fileName },
            });
          },
          (error: unknown) => {
            report(error);
            // やめた回の失敗は、知らせない（もう、切り替えようとしていない）。
            if (mounted.current && request === loadRequest.current) {
              setModeNotice('cpmLoadFailed');
            }
          },
        )
        .finally(() => {
          // やめた回は、やめたときに戻してある（その後に始めた回の「読み込み中」を、消さない）。
          if (request !== loadRequest.current) {
            return;
          }
          loadingNow.current = false;
          if (mounted.current) {
            setLoading(false);
          }
        });
    },
    [discard, loadCpm, report, show, standard],
  );

  /**
   * 「CP/M へ送る…」の欄が閉じた。送りのための読み込みの途中なら、切り替えをやめる（読み終わった
   * Workbench は捨てる。標準モードのボードは、そのまま）。「CP/M」のボタンで始めた読み込みは、やめない。
   */
  const cancelSend = useCallback(() => {
    if (!loadingNow.current || !sendLoading.current) {
      return;
    }
    loadRequest.current += 1;
    loadingNow.current = false;
    if (mounted.current) {
      setLoading(false);
    }
  }, []);

  const leaveCpm = useCallback(
    (request: LeaveCpmRequest) => {
      const shown = current.current;
      if (shown.mode !== 'cpm') {
        return;
      }
      discard(shown.workbench);
      show({ mode: 'standard', startup: startupFor(request, standard) });
    },
    [discard, show, standard],
  );

  if (view.mode === 'cpm') {
    return (
      <CpmApp
        workbench={view.workbench}
        initialLang={lang}
        onLangChange={setLang}
        onLeave={leaveCpm}
        startupHref={view.startupHref}
        sent={view.sent}
      />
    );
  }
  return (
    <App
      workbench={standard}
      initialLang={lang}
      onLangChange={setLang}
      startupNotice={view.startup.notice}
      startupHref={view.startup.href}
      startupScreenOpen={view.startup.screenOpen}
      startupPendingSampleId={view.startup.pendingSampleId}
      modeControl={<ModeToggle mode="standard" loading={loading} onSelect={() => enterCpm()} />}
      comSend={{ name: comName, onNameChange: setComName, busy: loading, onSend: enterCpm, onCancel: cancelSend }}
      modeNotice={
        modeNotice === undefined ? null : <ModeNotice kind={modeNotice} onDismiss={() => setModeNotice(undefined)} />
      }
    />
  );
}

/**
 * CP/M モードから戻るときに、標準モードで開くものを決める（サンプルは、ここで載せ始める）。
 *
 * - サンプル: 標準モードのエディタに、失われると困る内容があれば、読み込む前に確かめる（標準モードの
 *   サンプルの選択と同じ確かめを、出した状態で始める）。無ければ、すぐに載せ始める
 * - URL のソース: 標準モードの画面に、`#` の後ろが無い URL を「起動のときの URL」として渡す
 *   （今の `#code=` を、変わったものとして扱う: ほどく・手を加えた内容があれば確かめる・読めなければ警告）
 */
function startupFor(request: LeaveCpmRequest, standard: Workbench): StandardStartup {
  if (request.kind === 'code') {
    return { href: withoutHash(window.location.href) };
  }
  if (request.kind === 'sample') {
    const sample = PRESET_PROGRAMS.find((candidate) => candidate.id === request.id);
    if (sample === undefined) {
      return {};
    }
    if (wouldLoseEdits(PRESET_PROGRAMS, standard.getSnapshot().source)) {
      return { pendingSampleId: sample.id };
    }
    void loadSample(standard, sample);
    return { screenOpen: sample.usesScreen === true };
  }
  return {};
}

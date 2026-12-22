import { useCallback, useEffect, useRef, useState } from 'react';
import { PRESET_PROGRAMS } from '../roms/presets';
import { App } from './App';
import { CpmApp } from './CpmApp';
import type { LeaveCpmRequest } from './CpmApp';
import { LrexosApp } from './LrexosApp';
import type { Lang } from './i18n';
import { DEFAULT_COM_NAME } from './model/com-image';
import type { ComProgram, SentProgram } from './model/com-image';
import { INITIAL_HELP_VIEW } from './model/help';
import { recheckFiles, seeFiles } from './model/mode-switch';
import type { ModeSwitchControl, OsMode, SwitchLoss } from './model/mode-switch';
import { loadSample, wouldLoseEdits } from './model/sample-choice';
import type { CpmStartFile, Workbench } from './model/workbench';
import { HelpButton } from './panels/HelpButton';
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
 * `?mode=lrexos` で起動のときに作った Workbench の入れ物（docs/architecture.md S4b-5 (a)。4B2-M07）。
 * ModeShell は、最初の描画で読み、つないだ後に空にする（props に Workbench を直に持ち続けない）。
 */
export interface StartupWorkbench {
  workbench?: Workbench | undefined;
}

/**
 * 出している画面。3 つの画面は別の部品なので、モードを切り替えるたびに、画面は作り直される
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
    }
  | { readonly mode: 'lrexos'; readonly workbench: Workbench; readonly startupHref: string | undefined };

/**
 * 切り替えの状態（docs/architecture.md S4b-5 (a)）。新しい要求は `idle` からだけ始まる（読み込みの間と、確かめの間は、
 * モードのボタンを止める）。`request` は要求の番号、`source` は出発元（要求の時に表示中の Workbench）。
 */
type Switching =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'loading';
      readonly request: number;
      readonly source: Workbench;
      readonly target: OsMode;
      /** 「CP/M へ送る…」の回なら、A: に入れたプログラム。 */
      readonly sent: SentProgram | undefined;
    }
  | {
      readonly kind: 'confirming';
      readonly request: number;
      readonly source: Workbench;
      readonly target: OsMode;
      readonly sent: SentProgram | undefined;
      /** 作った行き先の Workbench（確かめの間は、ModeShell が持つ）。 */
      readonly candidate: Workbench;
      /** 確かめに出した文の種類。 */
      readonly loss: SwitchLoss;
      /** その時の出発元の `revision`（lrexos から出るとき）。 */
      readonly revision: number | undefined;
      /**
       * 帯の回（確かめを出し直すたびに進める）。帯は、この値が変わるたびに「やめる」へフォーカスを移し、
       * 「切り替える」は、描いた時の値を添えて呼ぶ（古い帯からの確定を止める。4B9-C01）。
       */
      readonly focusRequest: number;
    };

const IDLE: Switching = Object.freeze({ kind: 'idle' });

interface ModeShellProps {
  /** 標準モードの Workbench。ずっと残す（CP/M・lrexos モードの間も、エディタのソースなどを持っている）。 */
  readonly standard: Workbench;
  /** 最初の言語。 */
  readonly initialLang: Lang;
  /** 起動のときに、標準モードの画面に渡すもの。CP/M・lrexos モードで始めたときは、`href` だけを使う。 */
  readonly startup?: StandardStartup | undefined;
  /**
   * CP/M モードの Workbench を作る（部品を読んで、新しい Workbench を返す）。CP/M モードへ入るたびに呼ぶ。
   * `files` を渡したら、A: の初期ディスクに足して始める（「CP/M へ送る…」。`WorkbenchOptions.cpmFiles`）。
   */
  readonly loadCpm: (files?: readonly CpmStartFile[]) => Promise<Workbench>;
  /** lrexos モードの Workbench を作る。lrexos モードへ入るたびに呼ぶ。無ければ、読めなかったときと同じに扱う。 */
  readonly loadLrexos?: (() => Promise<Workbench>) | undefined;
  /**
   * 起動のときに読んでおいた CP/M モードの Workbench（`?mode=cpm`）。あれば、CP/M モードで始める。
   * 渡した Workbench は、この部品のものになる（CP/M モードを出るときと、この部品を外すときに、ここが捨てる）。
   * 渡した側は、その後は使わない（ほかの ModeShell にも渡さない）。
   */
  readonly initialCpm?: Workbench | undefined;
  /**
   * 起動のときに読んでおいた lrexos モードの Workbench の入れ物（`?mode=lrexos`）。中にあれば、lrexos モードで
   * 始める。中の Workbench は、この部品のものになる（`initialCpm` と同じ）。つないだ後に、入れ物を空にする。
   */
  readonly initialLrexos?: StartupWorkbench | undefined;
  /** 起動のときの、モードについての知らせ。 */
  readonly initialModeNotice?: ModeNoticeKind | undefined;
  /** 部品を読めなかった理由を渡す先。 */
  readonly report?: ((error: unknown) => void) | undefined;
  /** サイトの置き場所（`import.meta.env.BASE_URL`。lrexos モードの画面に渡す）。既定は `/`。 */
  readonly siteBase?: string | undefined;
}

/**
 * 起動のときの入れ物を空にする（ModeShell が、最初の描画で読んだ後。4B2-M07）。入れ物は、渡した側と ModeShell が
 * 分け持つ受け渡しの箱で、画面の状態ではない（描く値に使うのは、最初の描画の時だけ）。
 */
function releaseStartup(container: StartupWorkbench | undefined): void {
  if (container !== undefined) {
    container.workbench = undefined;
  }
}

/** 表示中の Workbench（標準モードなら、標準モードの Workbench）。 */
function shownWorkbench(view: View, standard: Workbench): Workbench {
  return view.mode === 'standard' ? standard : view.workbench;
}

/** 部品を読めなかったときの知らせ（行き先と、今のモードで選ぶ。4B2-m04）。 */
function loadFailedNotice(target: OsMode, mode: View['mode']): ModeNoticeKind {
  if (target === 'cpm') {
    return mode === 'lrexos' ? 'cpmLoadFailedStayLrexos' : 'cpmLoadFailed';
  }
  return mode === 'cpm' ? 'lrexosLoadFailedStayCpm' : 'lrexosLoadFailed';
}

/**
 * 出る側で失うもの（docs/architecture.md S4b-5 (a)）。標準: 無し。CP/M: ディスクの保存していない変更。
 * lrexos: Export していない変更（「分からない」も含む）と、その時の `revision`。
 */
function lossOf(view: View): { readonly loss: SwitchLoss; readonly revision: number | undefined } | undefined {
  if (view.mode === 'standard') {
    return undefined;
  }
  const snapshot = view.workbench.getSnapshot();
  if (view.mode === 'cpm') {
    return snapshot.disks.some((drive) => drive.dirty) ? { loss: 'disk', revision: undefined } : undefined;
  }
  const seen = seeFiles(snapshot.files);
  return seen.loss === undefined ? undefined : { loss: seen.loss, revision: seen.revision };
}

/**
 * ボードのモード（標準 / CP/M / lrexos）と、その Workbench を持つ（docs/architecture.md S3b-8 (a)・S4b-5 (a)）。
 * 出す画面は、どれか 1 つ（標準モードの App、CP/M モードの CpmApp、lrexos モードの LrexosApp）。
 *
 * - **標準モードの Workbench は、ずっと残す。** ほかのモードへ入るときに、実行を止めて Reset する（履歴は消える）。
 *   エディタのソース・ブレークポイント・メモリは残るので、戻ったときに、書きかけのソースが消えない
 * - CP/M・lrexos モードの Workbench は、入るたびに `loadCpm`・`loadLrexos` で新しく作り、出るとき（と、この部品を
 *   外すとき）に捨てる（ディスク・ファイルの変更は消える）。`initialCpm`・`initialLrexos` の中身も、ここが捨てる。
 *   同じ Workbench を、二度は捨てない
 * - 切り替えの順: 行き先を作る（読んでいる間は「読み込み中」。今の画面は使える）→ 出る側に失うものがあれば、
 *   出る側の画面の帯で確かめる（作った行き先は、確かめの間、ここが持つ）→ 確定で、出る側を捨て、標準モードの
 *   Workbench を Reset し、行き先を出す。読めなければ、今のモードのまま知らせを出す
 * - 読み込みの間と、確かめの間は、モードのボタンを止める。その間に来る要求（「CP/M へ送る…」の欄を閉じる・
 *   出る側の画面で始めた、標準モードへ戻る要求・この部品を外す）は、要求の番号を進めて、今の切り替えをやめる
 * - 言語は、ここで今の値を覚え、作り直した画面に渡す
 * - 「CP/M へ送る…」（docs/architecture.md S3c-3）: ソースのパネルが作ったプログラムを、A: に入れた状態で
 *   CP/M モードへ入る（入り方は「CP/M」のボタンと同じ）。名前の欄の値は、ここで覚える（ページを開いているあいだ）
 *
 * - 使い方の案内（docs/architecture.md HL-3 (a)）: 開いているか・選んでいるタブ・読んでいた所を、ここで覚え、
 *   `?` のボタンを、出している画面に渡す（モードを切り替えて画面を作り直しても、続きから読める）
 *
 * モードは、URL に書き戻さず、ブラウザにも覚えない。
 */
export function ModeShell({
  standard,
  initialLang,
  startup,
  loadCpm,
  loadLrexos,
  initialCpm,
  initialLrexos,
  initialModeNotice,
  report = console.error,
  siteBase,
}: ModeShellProps) {
  const [lang, setLang] = useState(initialLang);
  const [view, setView] = useState<View>(() => {
    if (initialCpm !== undefined) {
      return { mode: 'cpm', workbench: initialCpm, startupHref: startup?.href, sent: undefined };
    }
    const startLrexos = initialLrexos?.workbench;
    if (startLrexos !== undefined) {
      return { mode: 'lrexos', workbench: startLrexos, startupHref: startup?.href };
    }
    return { mode: 'standard', startup: startup ?? {} };
  });
  const [comName, setComName] = useState(DEFAULT_COM_NAME);
  const [switching, setSwitchingView] = useState<Switching>(IDLE);
  const [modeNotice, setModeNotice] = useState(initialModeNotice);
  const [help, setHelp] = useState(INITIAL_HELP_VIEW);
  // 出している画面と、切り替えの状態。続けて押されたときに、描き直しを待たずに見る（描くための state は、その写し）。
  const current = useRef(view);
  const switchingNow = useRef<Switching>(IDLE);
  // 要求の番号。新しい要求・やめる要求のたびに進める（前の回の読み込みが後から終わっても、切り替えない）。
  const requestNumber = useRef(0);
  // 画面を外した後に読み終わった Workbench は、使わずに捨てる。
  const mounted = useRef(false);
  // ここが捨てた Workbench。同じものを、二度は捨てない（後始末の確かめが 2 つ残っていても、捨てるのは 1 回）。
  // 標準モードの Workbench は、ここへ来ない（捨てるのは、読み込む関数が作った Workbench と、起動のときに渡された
  // CP/M・lrexos モードの Workbench だけ）。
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

  const setSwitching = useCallback((next: Switching) => {
    switchingNow.current = next;
    if (mounted.current) {
      setSwitchingView(next);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    // 起動のときの入れ物は、読んだので空にする（StrictMode が初めの値を二度読んでも、同じものを読む）。
    releaseStartup(initialLrexos);
    return () => {
      mounted.current = false;
      // 外すときに出していた CP/M・lrexos モードの Workbench と、確かめ中の候補も、捨てる（連続実行のフレームの
      // 予約を残さない）。開発のときの StrictMode は、後始末のすぐ後に、もう一度つなぐ。本当に外れたときだけ
      // 捨てるように、今の処理が終わってから確かめる（つなぎ直した直後に外れると、確かめは 2 つ走る）。
      queueMicrotask(() => {
        if (mounted.current) {
          return;
        }
        // 読み込みの途中なら、読み終わったものを捨てる（番号が古くなる）。
        requestNumber.current += 1;
        const shown = current.current;
        if (shown.mode !== 'standard') {
          discard(shown.workbench);
        }
        const state = switchingNow.current;
        if (state.kind === 'confirming') {
          discard(state.candidate);
        }
        switchingNow.current = IDLE;
      });
    };
  }, [discard, initialLrexos]);

  const show = useCallback((next: View) => {
    current.current = next;
    setView(next);
  }, []);

  /**
   * 切り替えを確定する。出発元を捨て（標準モードの Workbench は、捨てずに Reset する）、行き先を出す。
   */
  const commit = useCallback(
    (target: OsMode, candidate: Workbench, sent: SentProgram | undefined) => {
      const shown = current.current;
      if (shown.mode !== 'standard') {
        discard(shown.workbench);
      }
      // 要件の「Reset と履歴の消去」。実行も止まる。
      standard.reset();
      setSwitching(IDLE);
      show(
        target === 'cpm'
          ? { mode: 'cpm', workbench: candidate, startupHref: undefined, sent }
          : { mode: 'lrexos', workbench: candidate, startupHref: undefined },
      );
    },
    [discard, setSwitching, show, standard],
  );

  /**
   * CP/M・lrexos モードへの切り替えを始める（今のモードと違う行き先。ModeToggle は、今のモードのボタンでは呼ばない）。
   * `program` を渡したら、A: に入れた状態で CP/M モードへ入る（「CP/M へ送る…」）。読み込み中・確かめ中は、何もしない
   * （新しい要求は `idle` からだけ。画面は、その間、モードのボタンと送りの欄を止めている）。
   */
  const requestMode = useCallback(
    (target: OsMode, program?: ComProgram) => {
      if (switchingNow.current.kind !== 'idle') {
        return;
      }
      const request = ++requestNumber.current;
      const source = shownWorkbench(current.current, standard);
      const sent = program === undefined ? undefined : { command: program.command, fileName: program.fileName };
      setSwitching({ kind: 'loading', request, source, target, sent });
      setModeNotice(undefined);
      const loading =
        target === 'cpm'
          ? loadCpm(program === undefined ? undefined : [{ name: program.fileName, data: program.bytes }])
          : loadLrexos === undefined
            ? Promise.reject(new Error('ModeShell: loadLrexos is not given'))
            : loadLrexos();
      void loading.then(
        (workbench) => {
          const state = switchingNow.current;
          // 画面を外した後と、やめた回（番号が古い）の Workbench は、候補にせず、すぐに捨てる。
          if (!mounted.current || state.kind !== 'loading' || state.request !== request) {
            discard(workbench);
            return;
          }
          // 読んでいる間にできた変更を、確かめずに捨てないように、作った後に失うものを見る。
          const lost = lossOf(current.current);
          if (lost === undefined) {
            commit(target, workbench, state.sent);
            return;
          }
          setSwitching({
            kind: 'confirming',
            request,
            source: state.source,
            target,
            sent: state.sent,
            candidate: workbench,
            loss: lost.loss,
            revision: lost.revision,
            focusRequest: 0,
          });
        },
        (error: unknown) => {
          report(error);
          const state = switchingNow.current;
          // やめた回の失敗は、知らせない（もう、切り替えようとしていない）。
          if (mounted.current && state.kind === 'loading' && state.request === request) {
            setSwitching(IDLE);
            setModeNotice(loadFailedNotice(target, current.current.mode));
          }
        },
      );
    },
    [commit, discard, loadCpm, loadLrexos, report, setSwitching, standard],
  );

  /**
   * 確かめの「切り替える」。状態が確かめ中で、要求の番号が今のもの、出発元が表示中のまま、押した帯の回
   * （`shownRound`。確かめ直すたびに進める）が今のもののときだけ、確定する（違えば、何もしない）。
   * - 二度押しの二度目は、状態が確かめ中でないので止まる
   * - 確かめ直した後に、描き直す前の古い帯の「切り替える」が届いても、帯の回が古いので止まる（新しい文を
   *   見ずに確定しない。4B9-C01）
   * - 番号と出発元は、設計の約束として確かめる（画面は、確かめの間モードのボタンを止めるので、古い帯が
   *   残ったまま次の確かめになることは無い）
   *
   * lrexos から出るときは、確かめを出した時からファイルが変わっていないかを見て、変わっていれば、確定せずに、
   * もう一度確かめる（docs/architecture.md S4b-5 (a)「確かめた後の変更」）。
   */
  const confirmSwitch = useCallback(
    (request: number, shownRound: number) => {
      const state = switchingNow.current;
      const shown = current.current;
      if (
        state.kind !== 'confirming' ||
        state.request !== request ||
        request !== requestNumber.current ||
        shownWorkbench(shown, standard) !== state.source ||
        state.focusRequest !== shownRound
      ) {
        return;
      }
      if (shown.mode === 'lrexos') {
        const again = recheckFiles({ loss: state.loss, revision: state.revision }, state.source.getSnapshot().files);
        if (again?.loss !== undefined) {
          setSwitching({ ...state, loss: again.loss, revision: again.revision, focusRequest: state.focusRequest + 1 });
          return;
        }
      }
      commit(state.target, state.candidate, state.sent);
    },
    [commit, setSwitching, standard],
  );

  /** 確かめの「やめる」。候補だけを捨てる（今のモードのまま）。 */
  const cancelSwitch = useCallback(() => {
    const state = switchingNow.current;
    if (state.kind !== 'confirming') {
      return;
    }
    requestNumber.current += 1;
    discard(state.candidate);
    setSwitching(IDLE);
  }, [discard, setSwitching]);

  /**
   * 「CP/M へ送る…」の欄が閉じた。送りのための読み込みの途中なら、切り替えをやめる（読み終わった
   * Workbench は捨てる。標準モードのボードは、そのまま）。「CP/M」のボタンで始めた読み込みは、やめない。
   */
  const cancelSend = useCallback(() => {
    const state = switchingNow.current;
    if (state.kind !== 'loading' || state.sent === undefined) {
      return;
    }
    requestNumber.current += 1;
    setSwitching(IDLE);
  }, [setSwitching]);

  /**
   * CP/M・lrexos モードの画面が、標準モードへ戻る要求を始めた。要求の番号を進め、読み込み中・確かめ中の
   * 切り替えをやめる（候補は捨てる）。返す番号を、画面が確かめに覚える。
   */
  const startLeave = useCallback(() => {
    const state = switchingNow.current;
    const ticket = ++requestNumber.current;
    if (state.kind === 'confirming') {
      discard(state.candidate);
    }
    if (state.kind !== 'idle') {
      setSwitching(IDLE);
    }
    return ticket;
  }, [discard, setSwitching]);

  /**
   * CP/M・lrexos モードの画面が、標準モードへ戻る確かめを閉じた。その確かめの番号が今のものなら、番号を進める
   * （閉じた確かめの、描き直す前の古いボタンでは、もう戻れない）。後の要求があれば（番号が今のものでない）、
   * 何もしない（後の要求の番号は進めない。docs/architecture.md S4b-5 (a)。4B10-M02）。
   */
  const cancelLeave = useCallback((ticket: number | undefined) => {
    if (ticket !== undefined && ticket === requestNumber.current) {
      requestNumber.current += 1;
    }
  }, []);

  /**
   * 標準モードへ戻る。画面が覚えた番号が今のもので、まだ CP/M・lrexos モードを出しているときだけ戻る
   * （違えば、何もしない）。番号を受け取った後に表示を替える操作（切り替えの確定）は、どれも、その前に番号を
   * 進めている（新しい要求）ので、番号が今のものなら、出発元は表示中のまま。戻るときは、読めなかった知らせも
   * 消す（「…CP/M モードのままです」などは、標準モードの画面に合わない。4B9-M02）。
   */
  const leaveMode = useCallback(
    (request: LeaveCpmRequest, ticket?: number) => {
      const shown = current.current;
      if (shown.mode === 'standard' || ticket !== requestNumber.current) {
        return;
      }
      discard(shown.workbench);
      setModeNotice(undefined);
      show({ mode: 'standard', startup: startupFor(request, standard) });
    },
    [discard, show, standard],
  );

  const notice =
    modeNotice === undefined ? null : <ModeNotice kind={modeNotice} onDismiss={() => setModeNotice(undefined)} />;
  const loadingTarget = switching.kind === 'loading' ? switching.target : undefined;
  // この部品を描き直した時にだけ、新しくなる。連続実行中に、画面がフレームごとに描き直されても、案内は描き直されない。
  const helpControl = <HelpButton mode={view.mode} view={help} onChange={setHelp} />;

  if (view.mode !== 'standard') {
    const confirming = switching.kind === 'confirming' ? switching : undefined;
    const modeSwitch: ModeSwitchControl = {
      loading: loadingTarget,
      confirm:
        confirming === undefined
          ? undefined
          : {
              target: confirming.target,
              loss: confirming.loss,
              focusRequest: confirming.focusRequest,
              onConfirm: () => confirmSwitch(confirming.request, confirming.focusRequest),
              onCancel: cancelSwitch,
            },
      onSelect: (target) => requestMode(target),
      onLeaveStart: startLeave,
      onLeaveCancel: cancelLeave,
    };
    if (view.mode === 'cpm') {
      return (
        <CpmApp
          workbench={view.workbench}
          initialLang={lang}
          onLangChange={setLang}
          onLeave={leaveMode}
          startupHref={view.startupHref}
          sent={view.sent}
          modeSwitch={modeSwitch}
          helpControl={helpControl}
          modeNotice={notice}
        />
      );
    }
    return (
      <LrexosApp
        workbench={view.workbench}
        initialLang={lang}
        onLangChange={setLang}
        onLeave={leaveMode}
        startupHref={view.startupHref}
        modeSwitch={modeSwitch}
        helpControl={helpControl}
        modeNotice={notice}
        siteBase={siteBase}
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
      modeControl={
        <ModeToggle
          mode="standard"
          loading={loadingTarget !== undefined}
          loadingMode={loadingTarget}
          onSelect={(mode) => {
            if (mode !== 'standard') {
              requestMode(mode);
            }
          }}
        />
      }
      helpControl={helpControl}
      comSend={{
        name: comName,
        onNameChange: setComName,
        busy: loadingTarget !== undefined,
        onSend: (program) => requestMode('cpm', program),
        onCancel: cancelSend,
      }}
      modeNotice={notice}
    />
  );
}

/**
 * CP/M・lrexos モードから戻るときに、標準モードで開くものを決める（サンプルは、ここで載せ始める）。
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

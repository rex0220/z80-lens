import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { listenForFileDrop } from './browser-file';
import type { HexFile } from './browser-file';
import { readScreenOpen, rememberScreenOpen } from './browser-screen';
import { useHashShare } from './hooks/use-hash-share';
import { useHexLoad } from './hooks/use-hex-load';
import { useLayoutChoice } from './hooks/use-layout-choice';
import { useLayoutFrame } from './hooks/use-layout-frame';
import { LangContext } from './hooks/use-lang';
import { useLangState } from './hooks/use-lang-state';
import { useUnassembledNotice } from './hooks/use-unassembled-notice';
import { useWorkbench } from './hooks/use-workbench';
import type { Lang } from './i18n';
import { isInPast } from './model/history-view';
import type { Workbench } from './model/workbench';
import { DeviceRow, MemoryRow } from './panels/BoardRows';
import { ControlPanel } from './panels/ControlPanel';
import { DisassemblyPanel } from './panels/DisassemblyPanel';
import { ExplainPanel } from './panels/ExplainPanel';
import { FlagPanel } from './panels/FlagPanel';
import { HexLoadNotice } from './panels/HexLoadNotice';
import { HexOpenButton } from './panels/HexOpenButton';
import { LangToggle } from './panels/LangToggle';
import { LayoutSelect } from './panels/LayoutSelect';
import { RegisterPanel } from './panels/RegisterPanel';
import { SampleSelect } from './panels/SampleSelect';
import { ScreenPanel } from './panels/ScreenPanel';
import { BoardMain, BoardPage, Slot, SlotRow } from './panels/Slot';
import type { ComSendControl } from './panels/ComSendForm';
import { SourcePanel } from './panels/SourcePanel';
import { UnassembledNotice } from './panels/UnassembledNotice';
import { UrlConfirm } from './panels/UrlConfirm';
import { UrlNotice } from './panels/UrlNotice';
import type { ShareNotice } from './url-share';

interface AppProps {
  readonly workbench: Workbench;
  /** 最初の言語。main.tsx が、URL・覚えた言語・ブラウザの言語から決める（docs/architecture.md S1-3 (c)）。 */
  readonly initialLang: Lang;
  /**
   * 起動のときの帯（docs/architecture.md S1-4 (b)）。URL から受け取ったものを開けなかったときの警告か、
   * URL のソースをエディタに入れた（アセンブルはしていない）ことの知らせ。無ければ帯を出さない。
   */
  readonly startupNotice?: ShareNotice | undefined;
  /**
   * 起動のときに読んだ URL（docs/architecture.md S1-4 (g)）。画面を描くまでに `#` の後ろが変わっていたら、
   * 変わったときと同じように扱う。無ければ、この確かめはしない。
   */
  readonly startupHref?: string | undefined;
  /**
   * 起動のときに、画面とキーのパネルを開いておくか（URL の `sample` で、画面を使うサンプルを開いたとき。
   * docs/architecture.md S3a-4 (d)）。覚えた開閉より先に見る。覚えはしない。
   */
  readonly startupScreenOpen?: boolean | undefined;
  /**
   * 始めから、読み込む前の確かめを出しておくサンプルの `id`（CP/M モードでサンプルを選んで戻ってきて、
   * エディタに、失われると困る内容があったとき。docs/architecture.md S3b-8 (b)）。
   */
  readonly startupPendingSampleId?: string | undefined;
  /** 言語を切り替えたときに呼ぶ（モードを持つ部品が、今の言語を覚える）。描くたびに変わらない関数を渡す。 */
  readonly onLangChange?: ((lang: Lang) => void) | undefined;
  /** ヘッダーに置く、ボードのモードの切り替え（docs/architecture.md S3b-8 (b)）。無ければ、置かない。 */
  readonly modeControl?: ReactNode;
  /** ヘッダーの最後（言語の切り替えの後ろ）に置く、使い方の案内のボタン（docs/architecture.md HL-3 (a)）。無ければ、置かない。 */
  readonly helpControl?: ReactNode;
  /** ヘッダーの下に置く、モードについての知らせの帯。無ければ、置かない。 */
  readonly modeNotice?: ReactNode;
  /** ソースのパネルの「CP/M へ送る…」のつなぎ（docs/architecture.md S3c-3）。無ければ、ボタンを置かない。 */
  readonly comSend?: ComSendControl | undefined;
}

/** 画面全体のレイアウト。画面の言語を持ち、切り替えるとボードの状態はそのままで文だけが変わる。 */
export function App({
  workbench,
  initialLang,
  startupNotice,
  startupHref,
  startupScreenOpen,
  startupPendingSampleId,
  onLangChange,
  modeControl,
  helpControl,
  modeNotice,
  comSend,
}: AppProps) {
  const snapshot = useWorkbench(workbench);
  const inPast = isInPast(snapshot.history);
  const langState = useLangState(initialLang, onLangChange);
  const [layoutChoice, chooseLayout] = useLayoutChoice('standard');
  const frame = useLayoutFrame('standard', layoutChoice);
  const [notice, setNotice] = useState(startupNotice);
  // サンプルの選択の確かめ。URL のソースの確かめと、一度に 1 つだけ出す（docs/architecture.md S1-4 (g)）。
  const [pendingSampleId, setPendingSampleId] = useState(startupPendingSampleId);
  const closeSampleConfirm = useCallback(() => setPendingSampleId(undefined), []);
  // 開いた後に URL の `#` の後ろが変わったら、`#code=` のソースをエディタに入れる（docs/architecture.md S1-4 (g)）。
  const hashShare = useHashShare(workbench, setNotice, { startupHref, closeOtherConfirm: closeSampleConfirm });
  // ソースを載せないまま Run か Step を押したことの知らせ（docs/architecture.md NA-2）。
  const unassembled = useUnassembledNotice(workbench, snapshot);
  // Intel HEX の読み込み（docs/architecture.md S2c1-5）。ボタンからも、ページへのドロップからも。
  const hexLoad = useHexLoad(workbench, snapshot.program);
  const [draggingFile, setDraggingFile] = useState(false);
  // 画面とキーのパネルの開閉（docs/architecture.md S3a-4）。利用者が開閉したときだけ覚える。
  const [screenOpen, setScreenOpen] = useState(() => startupScreenOpen === true || readScreenOpen());
  const changeScreenOpen = useCallback((open: boolean) => {
    setScreenOpen(open);
    rememberScreenOpen(open);
  }, []);
  // 画面を使うサンプルを読み込んだら、開く（覚えない。覚えるのは、利用者が自分で開閉したときだけ）。
  const openScreenForSample = useCallback(() => setScreenOpen(true), []);
  const loadHexFiles = hexLoad.load;
  // 落とされたファイルは、いつも今の `load` に渡す。ページへのドロップは 1 回だけ受け始める（Workbench が替わっても
  // 受け直さず、ドラッグの数をなくさない。受け直すと、案内の枠が消えなくなる。S2c1-12 の 2 回目の再レビュー）。
  const dropHexFiles = useEffectEvent((files: readonly HexFile[]) => loadHexFiles(files));
  useEffect(
    () =>
      listenForFileDrop(window, {
        onDraggingChange: setDraggingFile,
        onDrop: (files) => dropHexFiles(files),
      }),
    [],
  );

  // プログラムが載ったら（Assemble・サンプルの読み込み）、「Assemble を押すと載る」帯は役目を終える。
  const shownProgram = useRef(snapshot.program);
  useEffect(() => {
    if (shownProgram.current === snapshot.program) {
      return;
    }
    shownProgram.current = snapshot.program;
    setNotice((current) => (current?.kind === 'sourceInEditor' ? undefined : current));
  }, [snapshot.program]);

  return (
    <LangContext value={langState}>
      {/*
        ページの入れ物。縦に積む並びでは、ヘッダーの残す部分が、ページ全体の高さの中で、画面の上に残る
        （docs/architecture.md SU1-3）。広くて高い画面では、1 画面の並びになる（SU2-3）。
      */}
      <BoardPage frame={frame} choice={layoutChoice}>
        <header className="contents">
          <div
            data-control="title"
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-t-lg border border-b-0 border-line bg-panel px-4 py-3"
          >
            <div className="flex flex-wrap items-baseline gap-x-3">
              <h1 className="m-0 text-xl font-bold">Z80 Lens</h1>
              {/*
                1 画面の並びになる幅の始めのほう（80〜90rem）では、副題を出さない。サンプル・HEX・並び・モード・言語を
                題と同じ 1 行に収めて、下の区画の高さを減らさないため（docs/architecture.md S4b-40）。
              */}
              <p className="m-0 text-sm text-muted xl:max-[90rem]:hidden">See inside every instruction.</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <SampleSelect
                workbench={workbench}
                snapshot={snapshot}
                pendingId={pendingSampleId}
                onPendingIdChange={setPendingSampleId}
                closeOtherConfirm={hashShare.closePending}
                onScreenSample={openScreenForSample}
              />
              <HexOpenButton onFiles={loadHexFiles} />
              <LayoutSelect mode="standard" choice={layoutChoice} onChoose={chooseLayout} />
              {modeControl}
              <LangToggle />
              {helpControl}
            </div>
          </div>
          <ControlPanel
            workbench={workbench}
            snapshot={snapshot}
            onExecute={unassembled.notePress}
            notice={
              unassembled.shown === undefined ? undefined : (
                <UnassembledNotice board={unassembled.shown} onDismiss={unassembled.dismiss} />
              )
            }
          />
        </header>

        {modeNotice}
        {notice === undefined ? null : <UrlNotice notice={notice} onDismiss={() => setNotice(undefined)} />}
        {hexLoad.failure === undefined ? null : (
          <HexLoadNotice failure={hexLoad.failure} onDismiss={hexLoad.dismiss} />
        )}
        {hashShare.pendingSource === undefined ? null : (
          <UrlConfirm onOpen={hashShare.openPending} onCancel={hashShare.cancelPending} />
        )}

        <BoardMain>
          {/* 命令の解説の帯。実行コントロールの下、ソースと逆アセンブルの上に、横いっぱいに置く（S2b-6）。 */}
          <Slot id="explain">
            <ExplainPanel snapshot={snapshot} />
          </Slot>

          {/*
            コードとレジスタ。幅に応じた並べ方（なるべく 1 画面に収まるようにする）:
            - 2xl 以上: ソース | 逆アセンブル | フラグとレジスタ
            - xl: ソース | フラグとレジスタ。逆アセンブルはソースの下
            - lg: ソース | 逆アセンブル。フラグとレジスタはその下
            - それより狭い画面: 縦に積む
          */}
          <SlotRow className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_39rem] 2xl:grid-cols-[minmax(0,1fr)_22rem_39rem]">
            <Slot id="source" className="min-w-0 xl:col-start-1 xl:row-start-1">
              <SourcePanel workbench={workbench} snapshot={snapshot} comSend={comSend} />
            </Slot>
            <Slot
              id="disassembly"
              className="min-w-0 xl:col-start-1 xl:row-start-2 2xl:col-start-2 2xl:row-start-1"
            >
              <DisassemblyPanel workbench={workbench} snapshot={snapshot} />
            </Slot>
            <Slot
              id="cpu"
              frameClassName="grid content-start gap-3"
              focusable
              className="grid min-w-0 content-start gap-3 lg:col-span-2 xl:col-span-1 xl:col-start-2 xl:row-span-2 xl:row-start-1 2xl:col-start-3 2xl:row-span-1"
            >
              <FlagPanel snapshot={snapshot} />
              <RegisterPanel snapshot={snapshot} />
            </Slot>
          </SlotRow>

          {/* デバイス（ターミナルと LED など）。プログラムの出力なので、コードのすぐ下に置く。 */}
          <DeviceRow workbench={workbench} snapshot={snapshot} inPast={inPast} />

          {/* 画面（VRAM）とキー入力。デバイスの段のすぐ下に、横いっぱいに置く。閉じているあいだは、写しの番号を渡さない（描き直さない）。 */}
          <Slot id="screen">
            <ScreenPanel
              workbench={workbench}
              version={screenOpen ? snapshot.version : 0}
              keys={snapshot.devices.keys}
              inPast={inPast}
              open={screenOpen}
              onOpenChange={changeScreenOpen}
            />
          </Slot>
          <MemoryRow workbench={workbench} snapshot={snapshot} />
        </BoardMain>
      </BoardPage>

      {/*
        ファイルを運んでいるあいだの案内の枠（docs/architecture.md S2c1-5 (b)）。見た目だけのもので、読み上げない
        （キーボードと読み上げの道は「Intel HEX を開く…」のボタン）。下の画面の出来事を妨げないように、
        ポインターを通す。
      */}
      {draggingFile ? (
        <div
          aria-hidden="true"
          data-hex-drop=""
          className="pointer-events-none fixed inset-0 z-[400] flex items-center justify-center bg-canvas/80 p-6"
        >
          <p className="m-0 rounded-lg border-2 border-dashed border-accent bg-panel px-6 py-4 text-lg font-semibold text-ink">
            {langState.messages.hexLoad.dropHint}
          </p>
        </div>
      ) : null}
    </LangContext>
  );
}

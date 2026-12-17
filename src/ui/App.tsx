import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { listenForFileDrop } from './browser-file';
import type { HexFile } from './browser-file';
import { rememberLang } from './browser-lang';
import { readScreenOpen, rememberScreenOpen } from './browser-screen';
import { useHashShare } from './hooks/use-hash-share';
import { useHexLoad } from './hooks/use-hex-load';
import { LangContext } from './hooks/use-lang';
import type { LangState } from './hooks/use-lang';
import { useWorkbench } from './hooks/use-workbench';
import { MESSAGES } from './i18n';
import type { Lang } from './i18n';
import { isInPast } from './model/history-view';
import type { Workbench } from './model/workbench';
import { ControlPanel } from './panels/ControlPanel';
import { DipSwitchPanel } from './panels/DipSwitchPanel';
import { DisassemblyPanel } from './panels/DisassemblyPanel';
import { ExplainPanel } from './panels/ExplainPanel';
import { FlagPanel } from './panels/FlagPanel';
import { HexLoadNotice } from './panels/HexLoadNotice';
import { HexOpenButton } from './panels/HexOpenButton';
import { LangToggle } from './panels/LangToggle';
import { LedPanel } from './panels/LedPanel';
import { MemoryPanel } from './panels/MemoryPanel';
import { RegisterPanel } from './panels/RegisterPanel';
import { SampleSelect } from './panels/SampleSelect';
import { ScreenPanel } from './panels/ScreenPanel';
import { SevenSegmentPanel } from './panels/SevenSegmentPanel';
import { SourcePanel } from './panels/SourcePanel';
import { StackPanel } from './panels/StackPanel';
import { TerminalPanel } from './panels/TerminalPanel';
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
}

/** 画面全体のレイアウト。画面の言語を持ち、切り替えるとボードの状態はそのままで文だけが変わる。 */
export function App({ workbench, initialLang, startupNotice, startupHref, startupScreenOpen }: AppProps) {
  const snapshot = useWorkbench(workbench);
  const inPast = isInPast(snapshot.history);
  const [lang, setLang] = useState(initialLang);
  const [notice, setNotice] = useState(startupNotice);
  // サンプルの選択の確かめ。URL のソースの確かめと、一度に 1 つだけ出す（docs/architecture.md S1-4 (g)）。
  const [pendingSampleId, setPendingSampleId] = useState<string>();
  const closeSampleConfirm = useCallback(() => setPendingSampleId(undefined), []);
  // 開いた後に URL の `#` の後ろが変わったら、`#code=` のソースをエディタに入れる（docs/architecture.md S1-4 (g)）。
  const hashShare = useHashShare(workbench, setNotice, { startupHref, closeOtherConfirm: closeSampleConfirm });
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
  const langState = useMemo<LangState>(
    () => ({
      lang,
      messages: MESSAGES[lang],
      setLang: (next) => {
        setLang(next);
        rememberLang(next);
      },
    }),
    [lang],
  );

  // 読み上げや文字の選び方（字形）が、画面の言語に合うように。
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return (
    <LangContext value={langState}>
      <div className="mx-auto flex min-h-screen max-w-[112rem] flex-col gap-3 p-3">
        <header className="rounded-lg border border-line bg-panel px-4 py-3">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <h1 className="m-0 text-xl font-bold">Z80 Lens</h1>
              <p className="m-0 text-sm text-muted">See inside every instruction.</p>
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
              <LangToggle />
            </div>
          </div>
          <ControlPanel workbench={workbench} snapshot={snapshot} />
        </header>

        {notice === undefined ? null : <UrlNotice notice={notice} onDismiss={() => setNotice(undefined)} />}
        {hexLoad.failure === undefined ? null : (
          <HexLoadNotice failure={hexLoad.failure} onDismiss={hexLoad.dismiss} />
        )}
        {hashShare.pendingSource === undefined ? null : (
          <UrlConfirm onOpen={hashShare.openPending} onCancel={hashShare.cancelPending} />
        )}

        <main className="flex flex-col gap-3">
          {/* 命令の解説の帯。実行コントロールの下、ソースと逆アセンブルの上に、横いっぱいに置く（S2b-6）。 */}
          <ExplainPanel snapshot={snapshot} />

          {/*
            コードとレジスタ。幅に応じた並べ方（なるべく 1 画面に収まるようにする）:
            - 2xl 以上: ソース | 逆アセンブル | フラグとレジスタ
            - xl: ソース | フラグとレジスタ。逆アセンブルはソースの下
            - lg: ソース | 逆アセンブル。フラグとレジスタはその下
            - それより狭い画面: 縦に積む
          */}
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_39rem] 2xl:grid-cols-[minmax(0,1fr)_22rem_39rem]">
            <div className="min-w-0 xl:col-start-1 xl:row-start-1">
              <SourcePanel workbench={workbench} snapshot={snapshot} />
            </div>
            <div className="min-w-0 xl:col-start-1 xl:row-start-2 2xl:col-start-2 2xl:row-start-1">
              <DisassemblyPanel workbench={workbench} snapshot={snapshot} />
            </div>
            <div className="grid min-w-0 content-start gap-3 lg:col-span-2 xl:col-span-1 xl:col-start-2 xl:row-span-2 xl:row-start-1 2xl:col-start-3 2xl:row-span-1">
              <FlagPanel snapshot={snapshot} />
              <RegisterPanel snapshot={snapshot} />
            </div>
          </div>

          {/*
            デバイス。lg 以上: UART ターミナル | LED・DIP スイッチ・7 セグ（縦に並べる）。
            それより狭い画面: ターミナルの下に、LED などを 2 列（sm 未満は 1 列）で並べる。
            プログラムの出力なので、コードのすぐ下に置く（メモリとスタックより上）。
          */}
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="min-w-0">
              <TerminalPanel
                workbench={workbench}
                screen={snapshot.terminal}
                settings={snapshot.terminalSettings}
                uart={snapshot.devices.uart}
                inPast={inPast}
              />
            </div>
            <div className="grid min-w-0 content-start gap-3 sm:grid-cols-2 lg:grid-cols-1">
              <LedPanel value={snapshot.devices.leds} />
              <DipSwitchPanel workbench={workbench} value={snapshot.devices.dip} inPast={inPast} />
              <SevenSegmentPanel digits={snapshot.devices.sevenSegment} />
            </div>
          </div>

          {/* 画面（VRAM）とキー入力。デバイスの段のすぐ下に、横いっぱいに置く。閉じているあいだは、写しの番号を渡さない（描き直さない）。 */}
          <ScreenPanel
            workbench={workbench}
            version={screenOpen ? snapshot.version : 0}
            keys={snapshot.devices.keys}
            inPast={inPast}
            open={screenOpen}
            onOpenChange={changeScreenOpen}
          />
          {/* メモリとスタック。lg 以上: メモリ | スタック。それより狭い画面: 縦に積む。 */}
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="min-w-0">
              <MemoryPanel workbench={workbench} snapshot={snapshot} />
            </div>
            <div className="min-w-0">
              <StackPanel workbench={workbench} snapshot={snapshot} />
            </div>
          </div>
        </main>
      </div>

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

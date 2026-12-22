import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { listenForFileDrop } from './browser-file';
import { useCodeArrival } from './hooks/use-code-arrival';
import { LangContext } from './hooks/use-lang';
import { useLayoutChoice } from './hooks/use-layout-choice';
import { useLayoutFrame } from './hooks/use-layout-frame';
import { useLangState } from './hooks/use-lang-state';
import { useModeSwitch } from './hooks/use-mode-switch';
import { useWorkbench } from './hooks/use-workbench';
import type { Lang } from './i18n';
import type { LeaveCpmRequest } from './CpmApp';
import { isInPast } from './model/history-view';
import { closesPending, recheckFiles, seeFiles } from './model/mode-switch';
import type { ModeSwitchControl, SeenFiles } from './model/mode-switch';
import type { Workbench } from './model/workbench';
import { DeviceRow, MemoryRow } from './panels/BoardRows';
import { ControlPanel } from './panels/ControlPanel';
import { CpmDropNotice, CpmEditorNote } from './panels/CpmNotes';
import { CpmBandConfirm, CpmSampleSelect, ModeSwitchBand } from './panels/CpmSwitch';
import { DisassemblyPanel } from './panels/DisassemblyPanel';
import { ExplainPanel } from './panels/ExplainPanel';
import { FilesPanel } from './panels/FilesPanel';
import { FlagPanel } from './panels/FlagPanel';
import { LangToggle } from './panels/LangToggle';
import { LayoutSelect } from './panels/LayoutSelect';
import { LrexosResetBand } from './panels/LrexosNotes';
import { ModeToggle } from './panels/ModeToggle';
import { RegisterPanel } from './panels/RegisterPanel';
import { BoardMain, BoardPage, Slot, SlotRow } from './panels/Slot';

/**
 * 標準モードへ切り替える前に、確かめているもの。一度に 1 つだけ出す（CpmApp と同じ）。`seen` は、確かめを
 * 出した時（出し直した時）に見た、ファイルの状態（押した時に、変わっていないかを比べる。S4b-5 (a)）。
 * `ticket` は、この確かめを始めた時に ModeShell が返した番号（確かめ直しても変えない。4B9-C02）。
 */
type PendingSwitch =
  | { readonly kind: 'code'; readonly seen: SeenFiles; readonly ticket: number | undefined }
  | { readonly kind: 'leave'; readonly request: number; readonly seen: SeenFiles; readonly ticket: number | undefined }
  | { readonly kind: 'sample'; readonly id: string; readonly seen: SeenFiles; readonly ticket: number | undefined };

interface LrexosAppProps {
  /** lrexos モードの Workbench（`WorkbenchOptions.lrexos` を渡して作ったもの）。 */
  readonly workbench: Workbench;
  /** 最初の言語（モードの外で持っている、今の言語）。 */
  readonly initialLang: Lang;
  /** 言語を切り替えたときに呼ぶ。描くたびに変わらない関数を渡す。 */
  readonly onLangChange?: ((lang: Lang) => void) | undefined;
  /** 標準モードへ戻るときに呼ぶ（`ticket` は、CpmApp と同じ）。 */
  readonly onLeave: (request: LeaveCpmRequest, ticket?: number) => void;
  /** 起動のときに読んだ URL（`?mode=lrexos` で始めたとき。CpmApp と同じ）。 */
  readonly startupHref?: string | undefined;
  /** モードの切り替えの状態と要求（CpmApp と同じ）。 */
  readonly modeSwitch?: ModeSwitchControl | undefined;
  /** ヘッダーの最後（言語の切り替えの後ろ）に置く、使い方の案内のボタン（docs/architecture.md HL-3 (a)）。無ければ、置かない。 */
  readonly helpControl?: ReactNode;
  /** モードについての知らせ。ヘッダーの下に出す。 */
  readonly modeNotice?: ReactNode;
  /** サイトの置き場所（`import.meta.env.BASE_URL`。著作権の表示へのリンクに使う）。既定は `/`。 */
  readonly siteBase?: string | undefined;
}

/**
 * lrexos モードの画面全体（docs/architecture.md S4b-5 (b)）。CP/M モードの画面（CpmApp）と同じ作りで、違うのは:
 *
 * - 「ディスク」のパネルの場所に、「ファイル」のパネル（S4b-6）
 * - ターミナルの Ctrl+D（キーとボタン）で、ファイルの終わり（`0x04`）を送る
 * - 門が「Reset が要る」の間は、ヘッダーの下に閉じられない帯を出し、Step・Run・入力を止める
 * - 標準モードへ戻る前の確かめは、Export していないファイルの変更（「分からない」も含む）で出す。押した時に、
 *   確かめを出した時からファイルが変わっていれば、確定せずに、もう一度確かめる（S4b-5 (a)）
 * - ページを離れる前（`beforeunload`）にも、Export していない変更（「分からない」も含む）があれば、ブラウザに
 *   確かめさせる（出すかは、ブラウザが決める。S4b-5 (b)）
 */
export function LrexosApp({
  workbench,
  initialLang,
  onLangChange,
  onLeave,
  startupHref,
  modeSwitch,
  helpControl,
  modeNotice,
  siteBase = '/',
}: LrexosAppProps) {
  const snapshot = useWorkbench(workbench);
  const inPast = isInPast(snapshot.history);
  const resetRequired = snapshot.gate === 'reset-required';
  const langState = useLangState(initialLang, onLangChange);
  const [layoutChoice, chooseLayout] = useLayoutChoice('lrexos');
  const frame = useLayoutFrame('lrexos', layoutChoice);
  const [pending, setPending] = useState<PendingSwitch>();
  const [dropNotice, setDropNotice] = useState(false);
  // 「Export していない変更があります」の確かめを出したまま、変更が無くなったら（Export した）、確かめを閉じる
  // （標準モードへは、切り替えない。CpmApp の、ディスクを保存したときと同じ）。
  if (pending?.kind === 'leave' && snapshot.files?.changes === 'none') {
    setPending(undefined);
  }
  // ページを離れる前に、Export していない変更（「分からない」も含む）があれば、ブラウザに確かめさせる。いつも聞き、
  // イベントの時に、最新の写しを読む（描いた時の値を閉じ込めない。docs/architecture.md S4b-5 (b)・S4b-12）。
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      const changes = workbench.getSnapshot().files?.changes;
      if (changes === undefined || changes === 'none') {
        return;
      }
      event.preventDefault();
      // 古いブラウザは、この値を見る（CpmApp と同じ）。
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [workbench]);

  // 実行中は、ファイルが変わり続けることがある。失うものを書いた確かめに、「Pause してから」を添える。
  const pauseFirstFor = (seen: SeenFiles): boolean => snapshot.running && seen.loss !== undefined;

  useEffect(
    () =>
      listenForFileDrop(window, {
        // 運んでいるあいだの案内の枠は出さない（落としても読み込まない）。
        onDraggingChange: () => undefined,
        onDrop: () => setDropNotice(true),
      }),
    [],
  );

  // 「戻る前の確かめ」を出したボタン（やめたときに、フォーカスを戻す先）と、押した回の番号。
  const leaveOpener = useRef<HTMLElement | null>(null);
  const leaveRequests = useRef(0);
  /** 標準モードへ戻る要求を始めた（CpmApp と同じ）。返った番号は、始めた確かめに覚える。 */
  const startLeave = (): number | undefined => modeSwitch?.onLeaveStart();
  /**
   * 出している確かめ `shown` を閉じる（やめた。CpmApp と同じ。docs/architecture.md S4b-5 (a)。4B10-M02）。
   * `shown` を確かめ直した確かめ（同じ番号）が出ていれば、それも閉じる（番号は、親が古くした。4B11-M01）。
   */
  const closePending = (shown: PendingSwitch): void => {
    modeSwitch?.onLeaveCancel(shown.ticket);
    setPending((current) => (closesPending(current, shown) ? undefined : current));
  };
  /** 今のファイルの状態（確かめを出す時・押した時に読む。描いた時の値を使わない）。 */
  const filesNow = () => workbench.getSnapshot().files;

  /**
   * 何も開かずに、標準モードへ戻る。失うものがあれば、先に確かめる（帯の「やめる」へフォーカスを移す）。
   */
  const leave = (opener: HTMLElement): void => {
    const ticket = startLeave();
    const seen = seeFiles(filesNow());
    if (seen.loss === undefined) {
      onLeave({ kind: 'plain' }, ticket);
      return;
    }
    leaveOpener.current = opener;
    leaveRequests.current += 1;
    setPending({ kind: 'leave', request: leaveRequests.current, seen, ticket });
  };
  const switching = useModeSwitch(modeSwitch, leave, () => setPending(undefined));

  /**
   * 確かめで押した。確かめを出した時からファイルが変わっていなければ、標準モードへ戻る。変わっていれば、
   * 見たものを覚え直して、もう一度確かめる（標準モードへ戻る帯は、「やめる」へフォーカスを移し直す）。
   * 覚え直すのは、押した確かめが、まだ出ているときだけ（描き直す前の古い確かめで、後の要求の確かめを
   * 上書きしない。docs/architecture.md S4b-5 (a)。4B10-M01）。
   */
  const confirmPending = (shown: PendingSwitch): void => {
    const again = recheckFiles(shown.seen, filesNow());
    if (again !== undefined) {
      let next: PendingSwitch = { ...shown, seen: again };
      if (shown.kind === 'leave') {
        leaveRequests.current += 1;
        next = { ...shown, request: leaveRequests.current, seen: again };
      }
      setPending((current) => (current === shown ? next : current));
      return;
    }
    onLeave(
      shown.kind === 'sample' ? { kind: 'sample', id: shown.id } : { kind: shown.kind === 'code' ? 'code' : 'plain' },
      shown.ticket,
    );
  };

  // URL のソースが届いたら、サンプルの確かめを閉じて、こちらを出す。`#code=` が消えたら、こちらだけを閉じる。
  const onCodeChange = (hasCode: boolean): void => {
    if (hasCode) {
      const ticket = startLeave();
      setPending({ kind: 'code', seen: seeFiles(filesNow()), ticket });
      return;
    }
    // 出していた URL の確かめの番号を返し、今の URL の確かめを閉じる（CpmApp と同じ）。
    if (pending?.kind === 'code') {
      modeSwitch?.onLeaveCancel(pending.ticket);
    }
    setPending((current) => (current?.kind === 'code' ? undefined : current));
  };
  useCodeArrival(onCodeChange, startupHref);

  return (
    <LangContext value={langState}>
      <BoardPage frame={frame} choice={layoutChoice}>
        <header className="contents">
          <div
            data-control="title"
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-t-lg border border-b-0 border-line bg-panel px-4 py-3"
          >
            <div className="flex flex-wrap items-baseline gap-x-3">
              <h1 className="m-0 text-xl font-bold">Z80 Lens</h1>
              <p className="m-0 text-sm text-muted">See inside every instruction.</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <CpmSampleSelect
                pendingId={pending?.kind === 'sample' ? pending.id : undefined}
                onPendingIdChange={(id) => {
                  if (id === undefined) {
                    if (pending?.kind === 'sample') {
                      closePending(pending);
                    }
                    return;
                  }
                  const ticket = startLeave();
                  setPending({ kind: 'sample', id, seen: seeFiles(filesNow()), ticket });
                }}
                onOpen={() => {
                  if (pending?.kind === 'sample') {
                    confirmPending(pending);
                  }
                }}
                diskDirty={false}
                loss={pending?.kind === 'sample' ? pending.seen.loss : undefined}
                pauseFirst={pending?.kind === 'sample' && pauseFirstFor(pending.seen)}
                ignoreRepeatClicks
              />
              <LayoutSelect mode="lrexos" choice={layoutChoice} onChoose={chooseLayout} />
              <ModeToggle
                mode="lrexos"
                loading={modeSwitch?.loading !== undefined}
                loadingMode={modeSwitch?.loading}
                busy={modeSwitch?.confirm !== undefined}
                onSelect={switching.select}
              />
              <LangToggle />
              {helpControl}
            </div>
          </div>
          <ControlPanel workbench={workbench} snapshot={snapshot} />
        </header>

        {resetRequired ? <LrexosResetBand /> : null}
        {modeNotice}
        {dropNotice ? <CpmDropNotice mode="lrexos" onDismiss={() => setDropNotice(false)} /> : null}
        {pending?.kind === 'code' || pending?.kind === 'leave' ? (
          <CpmBandConfirm
            kind={pending.kind}
            diskDirty={false}
            loss={pending.seen.loss}
            pauseFirst={pauseFirstFor(pending.seen)}
            focusRequest={pending.kind === 'leave' ? pending.request : undefined}
            ignoreRepeatClicks
            onOpen={() => confirmPending(pending)}
            onCancel={() => {
              closePending(pending);
              // 押して出した帯をやめたら、押したボタンへフォーカスを戻す（CpmApp と同じ）。
              const opener = leaveOpener.current;
              if (pending.kind === 'leave' && opener !== null) {
                if (frame === undefined) {
                  opener.focus();
                } else {
                  frame.focusInSlot(opener);
                }
              }
            }}
          />
        ) : null}
        {modeSwitch?.confirm === undefined ? null : (
          <ModeSwitchBand
            target={modeSwitch.confirm.target}
            loss={modeSwitch.confirm.loss}
            pauseFirst={snapshot.running}
            focusRequest={modeSwitch.confirm.focusRequest}
            ignoreRepeatClicks
            onConfirm={modeSwitch.confirm.onConfirm}
            onCancel={switching.cancel}
          />
        )}

        <BoardMain>
          <Slot id="explain">
            <ExplainPanel snapshot={snapshot} />
          </Slot>
          <Slot id="source">
            <CpmEditorNote mode="lrexos" onBack={leave} />
          </Slot>

          <SlotRow className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_39rem]">
            <Slot id="disassembly" className="min-h-[26rem] min-w-0">
              <DisassemblyPanel workbench={workbench} snapshot={snapshot} />
            </Slot>
            <Slot id="cpu" className="grid min-w-0 content-start gap-3" frameClassName="grid content-start gap-3" focusable>
              <FlagPanel snapshot={snapshot} />
              <RegisterPanel snapshot={snapshot} />
            </Slot>
          </SlotRow>

          <DeviceRow
            workbench={workbench}
            snapshot={snapshot}
            inPast={inPast}
            inputBlocked={snapshot.inputBlocked}
            endOfFile
          />
          {/*
            ファイル。CP/M モードの「ディスク」と同じ場所（デバイスの段のすぐ下・横いっぱい）。中に、いつも Tab で
            入れるもの（著作権の表示へのリンク）があるので、置き場所そのものは Tab の順に入れない。
          */}
          <Slot id="files">
            {snapshot.files === undefined ? null : (
              <FilesPanel
                workbench={workbench}
                files={snapshot.files}
                snapshotVersion={snapshot.version}
                running={snapshot.running}
                inPast={inPast}
                version={workbench.lrexosVersion ?? ''}
                baseUrl={siteBase}
              />
            )}
          </Slot>
          <MemoryRow workbench={workbench} snapshot={snapshot} />
        </BoardMain>
      </BoardPage>
    </LangContext>
  );
}

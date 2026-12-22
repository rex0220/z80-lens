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
import type { SentProgram } from './model/com-image';
import { isInPast } from './model/history-view';
import { closesPending } from './model/mode-switch';
import type { ModeSwitchControl } from './model/mode-switch';
import type { Workbench } from './model/workbench';
import { DeviceRow, MemoryRow } from './panels/BoardRows';
import { ControlPanel } from './panels/ControlPanel';
import { CpmDropNotice, CpmEditorNote, CpmSentNotice } from './panels/CpmNotes';
import { CpmBandConfirm, CpmSampleSelect, ModeSwitchBand } from './panels/CpmSwitch';
import { DisassemblyPanel } from './panels/DisassemblyPanel';
import { DiskPanel } from './panels/DiskPanel';
import { ExplainPanel } from './panels/ExplainPanel';
import { FlagPanel } from './panels/FlagPanel';
import { LangToggle } from './panels/LangToggle';
import { LayoutSelect } from './panels/LayoutSelect';
import { ModeToggle } from './panels/ModeToggle';
import { RegisterPanel } from './panels/RegisterPanel';
import { BoardMain, BoardPage, Slot, SlotRow } from './panels/Slot';

/**
 * CP/M モードから標準モードへ戻るときに、標準モードで開くもの。
 *
 * - `plain`: 何も開かない（標準モードのエディタとボードは、CP/M モードへ入ったときのまま）
 * - `sample`: サンプルを開く
 * - `code`: URL の `#code=` のソースを開く（標準モードの画面が、ほどいてエディタに入れる）
 */
export type LeaveCpmRequest =
  | { readonly kind: 'plain' | 'code' }
  | { readonly kind: 'sample'; readonly id: string };

/**
 * 標準モードへ切り替える前に、確かめているもの。一度に 1 つだけ出す。`leave` は、ディスクに保存していない
 * 変更があるまま、何も開かずに戻ろうとしたとき（`request` は、押した回の番号。押すたびに、帯の「やめる」へ
 * フォーカスを移す。docs/architecture.md S3c-6）。`ticket` は、この確かめを始めた時に ModeShell が返した番号
 * （確定のときに `onLeave` へ渡す。確かめごとに持つ。docs/architecture.md S4b-5 (a)。4B9-C02）。
 */
type PendingSwitch =
  | { readonly kind: 'code'; readonly ticket: number | undefined }
  | { readonly kind: 'leave'; readonly request: number; readonly ticket: number | undefined }
  | { readonly kind: 'sample'; readonly id: string; readonly ticket: number | undefined };

interface CpmAppProps {
  /** CP/M モードの Workbench（`WorkbenchOptions.cpm` を渡して作ったもの）。 */
  readonly workbench: Workbench;
  /** 最初の言語（モードの外で持っている、今の言語）。 */
  readonly initialLang: Lang;
  /** 言語を切り替えたときに呼ぶ。描くたびに変わらない関数を渡す。 */
  readonly onLangChange?: ((lang: Lang) => void) | undefined;
  /**
   * 標準モードへ戻るときに呼ぶ。`ticket` は、戻る要求を始めた時に `modeSwitch.onLeaveStart` が返した番号
   * （`modeSwitch` が無ければ undefined）。
   */
  readonly onLeave: (request: LeaveCpmRequest, ticket?: number) => void;
  /**
   * 起動のときに読んだ URL（`?mode=cpm` で始めたとき）。画面を描くまでに `#` の後ろが変わっていたら、
   * 変わったときと同じように扱う。無ければ、この確かめはしない。
   */
  readonly startupHref?: string | undefined;
  /**
   * 「CP/M へ送る…」で A: に入れたプログラム（docs/architecture.md S3c-3 (c)）。あれば、ヘッダーの下に、
   * 入れたことと動かし方の帯を出す（閉じられる）。
   */
  readonly sent?: SentProgram | undefined;
  /**
   * モードの切り替えの状態と要求（ModeShell が渡す。docs/architecture.md S4b-5 (a)）。無ければ、モードのボタンを
   * 止めず、ほかの OS のモードへは切り替えない。
   */
  readonly modeSwitch?: ModeSwitchControl | undefined;
  /** ヘッダーの最後（言語の切り替えの後ろ）に置く、使い方の案内のボタン（docs/architecture.md HL-3 (a)）。無ければ、置かない。 */
  readonly helpControl?: ReactNode;
  /** モードについての知らせ（部品を読めなかったときなど）。ヘッダーの下に出す。 */
  readonly modeNotice?: ReactNode;
}

/**
 * CP/M モードの画面全体（docs/architecture.md S3b-8 (b)）。標準モードの画面（App）と同じパネルを使い、
 * エディタ・Assemble・共有・Intel HEX の読み込み・「画面とキー」のパネルを出さない。
 *
 * - エディタの場所には、案内と「標準モードへ戻る」
 * - サンプルの選択と、届いた URL のソース（`#code=`）は、標準モードへ切り替えるかを確かめる
 * - ページへのファイルのドロップは受けない（ブラウザがファイルを開くのは止めて、知らせを出す）
 * - 「画面とキー」のパネルの場所に、「ディスク」のパネル
 * - ディスクに保存していない変更があるあいだは、標準モードへ戻る前にページの中で確かめ、ページを離れる
 *   （閉じる・読み直す）前にブラウザが確かめる（`beforeunload`）
 */
export function CpmApp({
  workbench,
  initialLang,
  onLangChange,
  onLeave,
  startupHref,
  sent,
  modeSwitch,
  helpControl,
  modeNotice,
}: CpmAppProps) {
  const snapshot = useWorkbench(workbench);
  const inPast = isInPast(snapshot.history);
  const langState = useLangState(initialLang, onLangChange);
  const [layoutChoice, chooseLayout] = useLayoutChoice('cpm');
  const frame = useLayoutFrame('cpm', layoutChoice);
  const [pending, setPending] = useState<PendingSwitch>();
  const [dropNotice, setDropNotice] = useState(false);
  const [sentNotice, setSentNotice] = useState(sent !== undefined);
  // 送ったプログラムの知らせは、A: が「初期ディスク + そのファイル」のあいだだけ出す。A: を入れ替えたら
  // （初期ディスクに戻す・空にする・イメージを開く）、そのプログラムは、もう無い。
  const originA = snapshot.disks[0]?.origin;
  const sentOnDisk =
    sent !== undefined && originA?.kind === 'initial' && originA.added?.includes(sent.fileName) === true;
  const diskDirty = snapshot.disks.some((drive) => drive.dirty);
  // 「保存していない変更があります」の確かめを出したまま、保存して変更が無くなったら、確かめを閉じる
  // （標準モードへは、切り替えない。サンプルと URL の確かめは、残す）。
  if (pending?.kind === 'leave' && !diskDirty) {
    setPending(undefined);
  }

  // 保存していない変更があるあいだだけ、ページを離れる前に、ブラウザに確かめさせる。
  useEffect(() => {
    if (!diskDirty) {
      return undefined;
    }
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      // 古いブラウザは、この値を見る。
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [diskDirty]);

  // 「戻る前の確かめ」を出したボタン（やめたときに、フォーカスを戻す先）と、押した回の番号。
  const leaveOpener = useRef<HTMLElement | null>(null);
  const leaveRequests = useRef(0);
  /**
   * 標準モードへ戻る要求を始めた（ModeShell に知らせ、読み込み中・確かめ中の切り替えを、やめてもらう）。
   * 返った番号は、始めた確かめに覚える（docs/architecture.md S4b-5 (a)）。
   */
  const startLeave = (): number | undefined => modeSwitch?.onLeaveStart();
  /**
   * 出している確かめ `shown` を閉じる（やめた）。その番号を ModeShell に返し（閉じた確かめでは、もう戻れない）、
   * `shown`（同じ要求の確かめを含む。`closesPending`）がまだ出ているときだけ閉じる（描き直す前の古い確かめの
   * 「やめる」で、後の要求の確かめを消さない。docs/architecture.md S4b-5 (a)。4B10-M02・4B11-M01）。
   */
  const closePending = (shown: PendingSwitch): void => {
    modeSwitch?.onLeaveCancel(shown.ticket);
    setPending((current) => (closesPending(current, shown) ? undefined : current));
  };

  /**
   * 何も開かずに、標準モードへ戻る。ディスクに保存していない変更があれば、先に確かめる（帯の「やめる」へ
   * フォーカスを移す）。`opener` は、押したボタン。
   */
  const leave = (opener: HTMLElement): void => {
    const ticket = startLeave();
    if (diskDirty) {
      leaveOpener.current = opener;
      leaveRequests.current += 1;
      setPending({ kind: 'leave', request: leaveRequests.current, ticket });
    } else {
      onLeave({ kind: 'plain' }, ticket);
    }
  };
  const switching = useModeSwitch(modeSwitch, leave, () => setPending(undefined));

  // URL のソースが届いたら、サンプルの確かめを閉じて、こちらを出す。`#code=` が消えたら、こちらだけを閉じる。
  const onCodeChange = (hasCode: boolean): void => {
    if (hasCode) {
      const ticket = startLeave();
      setPending({ kind: 'code', ticket });
      return;
    }
    // 出していた URL の確かめの番号を返す（後の要求があれば、ModeShell は何もしない）。閉じるのは、描き直す前に
    // 届いた URL の確かめも含めて、今の URL の確かめ（`#code=` が、もう無い）。
    if (pending?.kind === 'code') {
      modeSwitch?.onLeaveCancel(pending.ticket);
    }
    setPending((current) => (current?.kind === 'code' ? undefined : current));
  };
  useCodeArrival(onCodeChange, startupHref);

  useEffect(
    () =>
      listenForFileDrop(window, {
        // 運んでいるあいだの案内の枠は出さない（落としても読み込まない）。
        onDraggingChange: () => undefined,
        onDrop: () => setDropNotice(true),
      }),
    [],
  );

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
              <p className="m-0 text-sm text-muted">See inside every instruction.</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <CpmSampleSelect
                pendingId={pending?.kind === 'sample' ? pending.id : undefined}
                onPendingIdChange={(id) => {
                  if (id !== undefined) {
                    setPending({ kind: 'sample', id, ticket: startLeave() });
                  } else if (pending?.kind === 'sample') {
                    closePending(pending);
                  }
                }}
                onOpen={(id) => onLeave({ kind: 'sample', id }, pending?.kind === 'sample' ? pending.ticket : undefined)}
                diskDirty={diskDirty}
              />
              <LayoutSelect mode="cpm" choice={layoutChoice} onChoose={chooseLayout} />
              <ModeToggle
                mode="cpm"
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

        {modeNotice}
        {sent !== undefined && sentNotice && sentOnDisk ? (
          <CpmSentNotice program={sent} onDismiss={() => setSentNotice(false)} />
        ) : null}
        {dropNotice ? <CpmDropNotice onDismiss={() => setDropNotice(false)} /> : null}
        {pending?.kind === 'code' || pending?.kind === 'leave' ? (
          <CpmBandConfirm
            kind={pending.kind}
            diskDirty={diskDirty}
            focusRequest={pending.kind === 'leave' ? pending.request : undefined}
            onOpen={() => onLeave({ kind: pending.kind === 'code' ? 'code' : 'plain' }, pending.ticket)}
            onCancel={() => {
              closePending(pending);
              // 利用者が押して出した帯をやめたら、押したボタンへフォーカスを戻す。1 画面の並びで、ボタンが
              // 見えていない置き場所の中にあれば（帯を出した後に、別のタブを選んだ）、その置き場所を選んでから戻す。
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
            focusRequest={modeSwitch.confirm.focusRequest}
            onConfirm={modeSwitch.confirm.onConfirm}
            onCancel={switching.cancel}
          />
        )}

        <BoardMain>
          <Slot id="explain">
            <ExplainPanel snapshot={snapshot} />
          </Slot>
          <Slot id="source">
            <CpmEditorNote onBack={leave} />
          </Slot>

          {/*
            コードとレジスタ。xl 以上: 逆アセンブル | フラグとレジスタ。それより狭い画面: 縦に積む。
            逆アセンブルは、置かれた場所の高さいっぱいに広がるので、場所に最小の高さを与える。
          */}
          <SlotRow className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_39rem]">
            <Slot id="disassembly" className="min-h-[26rem] min-w-0">
              <DisassemblyPanel workbench={workbench} snapshot={snapshot} />
            </Slot>
            <Slot id="cpu" className="grid min-w-0 content-start gap-3" frameClassName="grid content-start gap-3" focusable>
              <FlagPanel snapshot={snapshot} />
              <RegisterPanel snapshot={snapshot} />
            </Slot>
          </SlotRow>

          <DeviceRow workbench={workbench} snapshot={snapshot} inPast={inPast} />
          {/* ディスク。標準モードの「画面とキー」と同じ場所（デバイスの段のすぐ下・横いっぱい）。 */}
          {/* 過去の位置では、ディスクの操作が止まり、中に Tab で入るものが無くなることがある。 */}
          <Slot id="disk" focusable={inPast}>
            <DiskPanel workbench={workbench} disks={snapshot.disks} inPast={inPast} />
          </Slot>
          <MemoryRow workbench={workbench} snapshot={snapshot} />
        </BoardMain>
      </BoardPage>
    </LangContext>
  );
}

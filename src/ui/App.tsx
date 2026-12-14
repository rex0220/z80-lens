import { useWorkbench } from './hooks/use-workbench';
import { isInPast } from './model/history-view';
import type { Workbench } from './model/workbench';
import { ControlPanel } from './panels/ControlPanel';
import { DipSwitchPanel } from './panels/DipSwitchPanel';
import { DisassemblyPanel } from './panels/DisassemblyPanel';
import { FlagPanel } from './panels/FlagPanel';
import { LedPanel } from './panels/LedPanel';
import { MemoryPanel } from './panels/MemoryPanel';
import { RegisterPanel } from './panels/RegisterPanel';
import { SampleSelect } from './panels/SampleSelect';
import { SevenSegmentPanel } from './panels/SevenSegmentPanel';
import { SourcePanel } from './panels/SourcePanel';
import { StackPanel } from './panels/StackPanel';
import { TerminalPanel } from './panels/TerminalPanel';

interface AppProps {
  readonly workbench: Workbench;
}

/** 画面全体のレイアウト。 */
export function App({ workbench }: AppProps) {
  const snapshot = useWorkbench(workbench);
  const inPast = isInPast(snapshot.history);

  return (
    <div className="mx-auto flex min-h-screen max-w-[112rem] flex-col gap-3 p-3">
      <header className="rounded-lg border border-line bg-panel px-4 py-3">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h1 className="m-0 text-xl font-bold">Z80 Lens</h1>
            <p className="m-0 text-sm text-muted">See inside every instruction.</p>
          </div>
          <SampleSelect workbench={workbench} snapshot={snapshot} />
        </div>
        <ControlPanel workbench={workbench} snapshot={snapshot} />
      </header>

      <main className="flex flex-col gap-3">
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
  );
}

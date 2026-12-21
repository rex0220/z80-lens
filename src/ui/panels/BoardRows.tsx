import { inputBlockOf } from '../model/device-view';
import type { InputBlock, Workbench, WorkbenchSnapshot } from '../model/workbench';
import { DipSwitchPanel } from './DipSwitchPanel';
import { LedPanel } from './LedPanel';
import { MemoryPanel } from './MemoryPanel';
import { SevenSegmentPanel } from './SevenSegmentPanel';
import { Slot, SlotRow } from './Slot';
import { StackPanel } from './StackPanel';
import { TerminalPanel } from './TerminalPanel';

// 標準モードの画面（App）・CP/M モードの画面（CpmApp）・lrexos モードの画面（LrexosApp）で同じ、パネルの段。

interface BoardRowProps {
  readonly workbench: Workbench;
  readonly snapshot: WorkbenchSnapshot;
}

interface DeviceRowProps extends BoardRowProps {
  /** 過去の位置を表示しているか（入力は受けない）。 */
  readonly inPast: boolean;
  /**
   * 入力を受けない理由（写しの `inputBlocked`。lrexos モード。docs/architecture.md S4b-4 (c)）。標準・CP/M モード
   * では渡さない（`inPast` で止める）。
   */
  readonly inputBlocked?: InputBlock | undefined;
  /** ターミナルで Ctrl+D を送れるか（lrexos モード）。標準・CP/M モードでは渡さない。 */
  readonly endOfFile?: boolean | undefined;
}

/**
 * デバイスの段。lg 以上: UART ターミナル | LED・DIP スイッチ・7 セグ（縦に並べる）。
 * それより狭い画面: ターミナルの下に、LED などを 2 列（sm 未満は 1 列）で並べる。
 * プログラムの出力なので、コードのすぐ下に置く（メモリとスタックより上）。
 */
export function DeviceRow({ workbench, snapshot, inPast, inputBlocked, endOfFile }: DeviceRowProps) {
  const blocked = inputBlockOf(inPast, inputBlocked) !== undefined;
  return (
    <SlotRow className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Slot id="terminal" className="min-w-0">
        <TerminalPanel
          workbench={workbench}
          screen={snapshot.terminal}
          settings={snapshot.terminalSettings}
          uart={snapshot.devices.uart}
          inPast={inPast}
          inputBlocked={inputBlocked}
          endOfFile={endOfFile}
        />
      </Slot>
      {/* 過去の位置（と「Reset が要る」の間）では、DIP スイッチが押せなくなり、中に Tab で入るものが無くなる。 */}
      <Slot
        id="devices"
        focusable={blocked}
        className="grid min-w-0 content-start gap-3 sm:grid-cols-2 lg:grid-cols-1"
        frameClassName="grid content-start gap-3"
      >
        <LedPanel value={snapshot.devices.leds} />
        <DipSwitchPanel
          workbench={workbench}
          value={snapshot.devices.dip}
          inPast={inPast}
          inputBlocked={inputBlocked}
        />
        <SevenSegmentPanel digits={snapshot.devices.sevenSegment} />
      </Slot>
    </SlotRow>
  );
}

/** メモリとスタックの段。lg 以上: メモリ | スタック。それより狭い画面: 縦に積む。 */
export function MemoryRow({ workbench, snapshot }: BoardRowProps) {
  return (
    <SlotRow className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Slot id="memory" className="min-w-0">
        <MemoryPanel workbench={workbench} snapshot={snapshot} />
      </Slot>
      <Slot id="stack" className="min-w-0" focusable>
        <StackPanel workbench={workbench} snapshot={snapshot} />
      </Slot>
    </SlotRow>
  );
}

import type { ReactNode } from 'react';
import {
  describeMeasuredSpeed,
  describeNextInstruction,
  describeRunState,
  describeTotals,
} from '../model/messages';
import { SPEED_OPTIONS } from '../model/run-scheduler';
import type { Workbench, WorkbenchSnapshot } from '../model/workbench';

interface ControlPanelProps {
  readonly workbench: Workbench;
  readonly snapshot: WorkbenchSnapshot;
}

interface ControlButtonProps {
  readonly onClick: () => void;
  readonly disabled?: boolean;
  /** 主な操作（Run）を目立たせる。 */
  readonly primary?: boolean;
  readonly children: ReactNode;
}

function ControlButton({ onClick, disabled = false, primary = false, children }: ControlButtonProps) {
  const tone = primary
    ? 'border-ok text-ok enabled:hover:bg-ok/15'
    : 'border-line text-ink enabled:hover:bg-raised';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`min-w-18 rounded border px-3 py-1.5 text-sm font-semibold disabled:cursor-not-allowed disabled:border-line disabled:text-faint ${tone}`}
    >
      {children}
    </button>
  );
}

interface StatusProps {
  readonly label: string;
  readonly children: ReactNode;
}

function Status({ label, children }: StatusProps) {
  return (
    <div className="flex min-w-0 items-baseline gap-2">
      <dt className="shrink-0 text-xs text-muted">{label}</dt>
      <dd className="m-0 min-w-0 font-mono text-sm break-words">{children}</dd>
    </div>
  );
}

/** 実行コントロール: Run / Pause / Step / Reset、速度の選択、実行の状態の表示。 */
export function ControlPanel({ workbench, snapshot }: ControlPanelProps) {
  const { running, stop } = snapshot;
  const stopped = !running && stop !== undefined;
  const peek = (address: number): number => workbench.board.memory.peek(address);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <ControlButton primary onClick={() => workbench.run()} disabled={running}>
          ▶ Run
        </ControlButton>
        <ControlButton onClick={() => workbench.pause()} disabled={!running}>
          ⏸ Pause
        </ControlButton>
        <ControlButton onClick={() => workbench.step()} disabled={running}>
          Step
        </ControlButton>
        <ControlButton onClick={() => workbench.reset()}>Reset</ControlButton>

        <label className="ml-2 flex items-center gap-2 text-sm text-muted">
          速度
          <select
            value={snapshot.speedId}
            onChange={(event) => workbench.setSpeed(event.target.value)}
            className="rounded border border-line bg-raised px-2 py-1.5 font-mono text-sm text-ink"
          >
            {SPEED_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <dl className="m-0 grid gap-x-6 gap-y-1 md:grid-cols-2">
        <Status label="状態">
          <span
            role="status"
            className={running ? 'text-ok' : stopped ? 'text-changed' : 'text-ink'}
          >
            {describeRunState(running, stop)}
          </span>
        </Status>
        <Status label="次の命令">
          <span className="whitespace-pre">{describeNextInstruction(peek, snapshot.cpu.PC)}</span>
        </Status>
        <Status label="累計">{describeTotals(snapshot.totalSteps, snapshot.totalTStates)}</Status>
        <Status label="実測の速度">{describeMeasuredSpeed(snapshot.measuredSpeed)}</Status>
      </dl>
    </div>
  );
}

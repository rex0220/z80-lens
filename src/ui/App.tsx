import { useWorkbench } from './hooks/use-workbench';
import type { Workbench } from './model/workbench';
import { ControlPanel } from './panels/ControlPanel';
import { FlagPanel } from './panels/FlagPanel';
import { RegisterPanel } from './panels/RegisterPanel';

interface AppProps {
  readonly workbench: Workbench;
}

/** 画面全体のレイアウト。 */
export function App({ workbench }: AppProps) {
  const snapshot = useWorkbench(workbench);

  return (
    <div className="mx-auto flex min-h-screen max-w-screen-2xl flex-col gap-3 p-3">
      <header className="rounded-lg border border-line bg-panel px-4 py-3">
        <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
          <h1 className="m-0 text-xl font-bold">Z80 Lens</h1>
          <p className="m-0 text-sm text-muted">See inside every instruction.</p>
        </div>
        <ControlPanel workbench={workbench} snapshot={snapshot} />
      </header>

      <main className="grid gap-3">
        <FlagPanel snapshot={snapshot} />
        <RegisterPanel snapshot={snapshot} />
      </main>
    </div>
  );
}

import { useSyncExternalStore } from 'react';
import type { Workbench, WorkbenchSnapshot } from '../model/workbench';

/**
 * Workbench のスナップショットを購読する。
 *
 * スナップショットが作り直されたときだけ、コンポーネントが描き直される
 * （連続実行中は 1 フレームに 1 回まで）。
 */
export function useWorkbench(workbench: Workbench): WorkbenchSnapshot {
  return useSyncExternalStore(workbench.subscribe, workbench.getSnapshot);
}

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createAsm80Adapter } from '../assembler';
import { PRESET_PROGRAMS } from '../roms/presets';
import { App } from './App';
import { browserClock } from './browser-clock';
import { detectInitialLang } from './browser-lang';
import { Workbench } from './model/workbench';
import { openStartup } from './url-share';
import './theme.css';

// ボードと実行状態は React の外に 1 つだけ作る（StrictMode の二重実行の影響を受けない）。
const workbench = new Workbench({ clock: browserClock, assembler: createAsm80Adapter() });

const container = document.getElementById('root');
if (container === null) {
  throw new Error('Root element #root was not found');
}

/**
 * URL の `code`・`sample` で開くものを決めて載せてから、画面を描く（docs/architecture.md S1-4 (b)）。
 * どちらも無ければ一覧の最初のサンプルを載せる（開いてすぐ Step や Run を試せるように）。
 * 開けなかったものがあれば、画面に警告の帯を出す。URL は書き換えない。
 */
async function start(root: HTMLElement): Promise<void> {
  const { notice } = await openStartup(workbench, window.location.href, PRESET_PROGRAMS);
  createRoot(root).render(
    <StrictMode>
      <App workbench={workbench} initialLang={detectInitialLang()} startupNotice={notice} />
    </StrictMode>,
  );
}

void start(container);

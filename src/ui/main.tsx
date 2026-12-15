import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createAsm80Adapter } from '../assembler';
import { SAMPLE_PROGRAMS } from '../roms/samples';
import { App } from './App';
import { browserClock } from './browser-clock';
import { detectInitialLang } from './browser-lang';
import { Workbench } from './model/workbench';
import './theme.css';

// ボードと実行状態は React の外に 1 つだけ作る（StrictMode の二重実行の影響を受けない）。
const workbench = new Workbench({ clock: browserClock, assembler: createAsm80Adapter() });

// 起動時に最初のサンプルを載せておく（開いてすぐ Step や Run を試せるように）。
const firstSample = SAMPLE_PROGRAMS[0];
if (firstSample !== undefined) {
  void workbench.loadSource(firstSample.source);
}

const container = document.getElementById('root');
if (container === null) {
  throw new Error('Root element #root was not found');
}

createRoot(container).render(
  <StrictMode>
    <App workbench={workbench} initialLang={detectInitialLang()} />
  </StrictMode>,
);

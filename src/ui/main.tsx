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
 * URL の `code`・`sample` で開くものを決めて入れてから、画面を描く（docs/architecture.md S1-4 (b)）。
 * `code` のソースはエディタに入れるだけ（アセンブルは、利用者が Assemble を押してから）。
 * サンプルはボードに載せる。どちらも無ければ一覧の最初のサンプルを載せる（開いてすぐ Step や Run を試せるように）。
 * 画面を使うサンプル（`?sample=star-catch`）なら、画面とキーのパネルを開いて始める（S3a-4 (d)）。
 * 開けなかったものがあれば警告の、`code` のソースを入れたらその知らせの帯を出す。URL は書き換えない。
 * 画面を描くまでに `#` の後ろが変わっていたら、App が受け取り始めたときに扱う（S1-4 (g)）。
 */
async function start(root: HTMLElement): Promise<void> {
  const startupHref = window.location.href;
  const { notice, usesScreen } = await openStartup(workbench, startupHref, PRESET_PROGRAMS);
  createRoot(root).render(
    <StrictMode>
      <App
        workbench={workbench}
        initialLang={detectInitialLang()}
        startupNotice={notice}
        startupHref={startupHref}
        startupScreenOpen={usesScreen}
      />
    </StrictMode>,
  );
}

void start(container);

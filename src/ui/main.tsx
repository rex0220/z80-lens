import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createAsm80Adapter } from '../assembler';
import { PRESET_PROGRAMS } from '../roms/presets';
import { ModeShell } from './ModeShell';
import type { StartupWorkbench } from './ModeShell';
import { browserClock } from './browser-clock';
import { detectInitialLang } from './browser-lang';
import { loadCpmKit } from './cpm-kit-loader';
import { loadLrexosKit } from './lrexos-kit-loader';
import { Workbench } from './model/workbench';
import type { CpmStartFile } from './model/workbench';
import { openStartupMode } from './url-mode';
import { openStartup } from './url-share';
import './theme.css';

// ボードと実行状態は React の外に作る（StrictMode の二重実行の影響を受けない）。
// 標準モードの Workbench は 1 つだけで、ずっと残す。CP/M・lrexos モードの Workbench は、入るたびに新しく作る
// （OS のイメージと初期ディスク・初期 FS は、そのときに読む。docs/architecture.md S3b-7・S3b-8 (a)・S4b-5 (a)）。
const assembler = createAsm80Adapter();
const workbench = new Workbench({ clock: browserClock, assembler });

async function loadCpm(files?: readonly CpmStartFile[]): Promise<Workbench> {
  return new Workbench({ clock: browserClock, assembler, cpm: await loadCpmKit(), cpmFiles: files });
}

async function loadLrexos(): Promise<Workbench> {
  return new Workbench({ clock: browserClock, assembler, lrexos: await loadLrexosKit() });
}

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
 *
 * `?mode=cpm`・`?mode=lrexos` なら、そのモードの部品を読んでから、そのモードで描く（S3b-8 (c)・S4b-5 (a)）。
 * 標準モードの側には、いつもどおり最初のサンプルを載せておく（戻ったときに、すぐ試せる）。`code`・`sample` が
 * 一緒にあれば、そちらを標準モードで開く。部品を読めなければ、標準モードで描いて、知らせを出す。
 * lrexos モードの Workbench は、入れ物に入れて渡す（ModeShell が、つないだ後に空にする。4B2-M07）。
 */
async function start(root: HTMLElement): Promise<void> {
  const startupHref = window.location.href;
  const { notice, usesScreen } = await openStartup(workbench, startupHref, PRESET_PROGRAMS);
  const startupMode = await openStartupMode(startupHref, loadCpm, console.error, loadLrexos);
  const initialLrexos: StartupWorkbench = { workbench: startupMode.lrexos };
  createRoot(root).render(
    <StrictMode>
      <ModeShell
        standard={workbench}
        initialLang={detectInitialLang()}
        startup={{ notice, href: startupHref, screenOpen: usesScreen }}
        loadCpm={loadCpm}
        loadLrexos={loadLrexos}
        initialCpm={startupMode.cpm}
        initialLrexos={initialLrexos}
        initialModeNotice={startupMode.notice}
        siteBase={import.meta.env.BASE_URL}
      />
    </StrictMode>,
  );
}

void start(container);

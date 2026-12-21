import { useMessages } from '../hooks/use-lang';
import type { FilesSnapshot } from '../model/files-view';
import { Panel } from './Panel';

// lrexos モードの「ファイル」のパネル（docs/architecture.md S4b-6）。
//
// ステップ 4 は、置き場所の最小の部品: 変更の印・いつも出す注意（UI-07）・過去位置の注意（UI-08）・LrexOS の版と
// 著作権の表示へのリンク。一覧と操作（ダウンロード・ファイルを置く・Export・Import・初期 FS に戻す）は、
// ステップ 5 で足す（S4b-10）。

/** LrexOS の著作権の表示（`dist/lrexos-LICENSE.txt`。docs/architecture.md S4b-3 (c)）の、サイトの中の名前。 */
export const LREXOS_LICENSE_FILE = 'lrexos-LICENSE.txt';

/** 著作権の表示へのリンクの文（ライセンスの名前）。言語によらず同じ。 */
export const LREXOS_LICENSE_NAME = 'MIT License';

interface FilesPanelProps {
  /** 写しの `files`（lrexos モード）。 */
  readonly files: FilesSnapshot;
  /** 履歴の過去の位置を表示中か（ファイルは巻き戻らない、と添える）。 */
  readonly inPast: boolean;
  /** 取り込んだ LrexOS の版（`Workbench.lrexosVersion`）。 */
  readonly version: string;
  /** サイトの置き場所（`import.meta.env.BASE_URL`。公開のサイトは、ベースのパスの下にある。末尾は `/`）。 */
  readonly baseUrl: string;
}

/** 「ファイル」のパネル（ステップ 4 の、最小の部品）。 */
export function FilesPanel({ files, inPast, version, baseUrl }: FilesPanelProps) {
  const t = useMessages();
  return (
    <Panel title={t.files.title} aside={<span className="text-xs text-muted">{t.files.location}</span>}>
      <div className="flex flex-col gap-2 text-sm">
        {files.changes === 'changed' ? (
          <p data-files="changes" data-changes="changed" className="m-0 font-semibold text-changed">
            {t.files.changed}
          </p>
        ) : files.changes === 'unknown' ? (
          <p data-files="changes" data-changes="unknown" className="m-0 font-semibold text-changed">
            {t.files.unknown}
          </p>
        ) : null}
        <p data-files="note" className="m-0 text-muted">
          {t.files.note}
        </p>
        {inPast ? (
          <p data-files="past-notice" className="m-0 text-changed">
            {t.files.pastNotice}
          </p>
        ) : null}
        <p data-files="about" className="m-0 flex flex-wrap gap-x-3 text-xs text-muted">
          <span>{t.files.version(version)}</span>
          <a
            href={`${baseUrl}${LREXOS_LICENSE_FILE}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent underline"
          >
            {LREXOS_LICENSE_NAME}
          </a>
        </p>
      </div>
    </Panel>
  );
}

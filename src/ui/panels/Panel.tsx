import type { ReactNode } from 'react';

interface PanelProps {
  readonly title: string;
  /** 見出しの右側に置くもの（補足や操作）。 */
  readonly aside?: ReactNode;
  /** 置かれた場所の高さいっぱいに広げ、中身を縦に並べる（中にスクロールする領域を持つパネル用）。 */
  readonly fill?: boolean;
  readonly children: ReactNode;
}

/** パネルの枠。見出しと中身を持つ、画面の 1 区画。 */
export function Panel({ title, aside, fill = false, children }: PanelProps) {
  return (
    <section
      aria-label={title}
      className={`rounded-lg border border-line bg-panel ${fill ? 'flex h-full min-w-0 flex-col' : ''}`}
    >
      <header className="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
        <h2 className="text-sm font-semibold text-muted">{title}</h2>
        {aside}
      </header>
      <div className={fill ? 'flex min-h-0 flex-1 flex-col gap-2 p-3' : 'p-3'}>{children}</div>
    </section>
  );
}

import type { ReactNode } from 'react';

interface PanelProps {
  readonly title: string;
  /** 見出しの右側に置くもの（補足や操作）。 */
  readonly aside?: ReactNode;
  readonly children: ReactNode;
}

/** パネルの枠。見出しと中身を持つ、画面の 1 区画。 */
export function Panel({ title, aside, children }: PanelProps) {
  return (
    <section
      aria-label={title}
      className="rounded-lg border border-line bg-panel"
    >
      <header className="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
        <h2 className="text-sm font-semibold text-muted">{title}</h2>
        {aside}
      </header>
      <div className="p-3">{children}</div>
    </section>
  );
}

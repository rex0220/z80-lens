import { useMessages } from '../hooks/use-lang';
import { EFFECT_FLASH_CLASS, effectClass, effectKey } from '../model/effects';
import { hex8 } from '../model/format';
import { buildFlagBadges } from '../model/register-view';
import type { WorkbenchSnapshot } from '../model/workbench';
import { Panel } from './Panel';

interface FlagPanelProps {
  readonly snapshot: WorkbenchSnapshot;
}

/** フラグ: `S Z H P/V N C` を独立したバッジで表示し、直前の命令で変化したものを強調する。 */
export function FlagPanel({ snapshot }: FlagPanelProps) {
  const t = useMessages();
  const badges = buildFlagBadges(snapshot.cpu, snapshot.lastStep, t.flags);

  return (
    <Panel
      title={t.flagPanel.title}
      aside={<span className="font-mono text-xs text-muted">F = {hex8(snapshot.cpu.F)}</span>}
    >
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {badges.map((badge) => {
          const state = badge.on ? 'border-ok text-ok' : 'border-line text-faint';
          const emphasis = badge.changed ? 'ring-2 ring-changed' : '';
          return (
            <li
              key={effectKey(badge.name, snapshot.effect, badge.changed)}
              title={badge.description}
              data-flag={badge.name}
              data-on={badge.on ? 'true' : 'false'}
              data-changed={badge.changed ? 'true' : undefined}
              className={`flex min-w-14 flex-col items-center rounded border px-2 py-1 font-mono ${state} ${emphasis} ${effectClass(
                EFFECT_FLASH_CLASS,
                snapshot.effect,
                badge.changed,
              )}`}
            >
              <span className="text-xs">{badge.name}</span>
              <span className="text-lg leading-tight font-semibold">{badge.on ? '1' : '0'}</span>
              <span className="sr-only">
                {badge.description}
                {badge.changed ? ` ${t.flagPanel.changed}` : ''}
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

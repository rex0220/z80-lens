import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { useMessages } from '../hooks/use-lang';
import { formatCount } from '../model/format';
import { MAX_WATCHPOINTS, describeWatchTarget, parseWatchDraft } from '../model/watchpoints';
import type { WatchDraft, WatchDraftError, Watchpoint } from '../model/watchpoints';
import type { Workbench, WorkbenchSnapshot } from '../model/workbench';
import { STRIP_ROW_CLASS, useOneScreen } from './Slot';

interface WatchpointListProps {
  readonly workbench: Workbench;
  readonly snapshot: WorkbenchSnapshot;
}

const EMPTY_DRAFT: WatchDraft = {
  kind: 'memory',
  access: 'write',
  start: '',
  end: '',
  direction: 'out',
  port: '',
  interrupt: 'INT',
};

const KINDS: readonly WatchDraft['kind'][] = ['memory', 'io', 'interrupt'];
const ACCESSES: readonly WatchDraft['access'][] = ['write', 'read', 'readwrite'];
const DIRECTIONS: readonly WatchDraft['direction'][] = ['out', 'in', 'both'];
const INTERRUPTS: readonly WatchDraft['interrupt'][] = ['INT', 'NMI', 'both'];

const FIELD = 'rounded border border-line bg-raised px-2 py-1 text-sm text-ink';
const HEX_FIELD = `${FIELD} w-20 font-mono`;
const SMALL_BUTTON =
  'rounded border border-line px-2 py-0.5 text-sm font-semibold text-ink hover:bg-raised';

/**
 * 足せなかった理由。読めない入力は、入力を変えるまで出す。同じもの・上限は一覧で決まるので、
 * そのときの一覧と、今の一覧が同じあいだだけ出す。文は描くときに、今の言語で作る。
 */
type AddFailure =
  | { readonly reason: WatchDraftError }
  | { readonly reason: 'duplicate' | 'full'; readonly watchpoints: readonly Watchpoint[] };

type AddFailureReason = AddFailure['reason'];

/** 足せなかった理由ごとの、誤りのある欄（同じもの・上限は、欄の誤りではない）。 */
const INVALID_FIELDS: Readonly<Record<AddFailureReason, readonly ('start' | 'end' | 'port')[]>> = {
  start: ['start'],
  end: ['end'],
  order: ['start', 'end'],
  port: ['port'],
  duplicate: [],
  full: [],
};

/** 一覧の枠。1 画面の並びでは、上の細い行の下に、横いっぱいに入る（docs/architecture.md SU2-3 (c)）。 */
const LIST_CLASS = 'flex flex-col gap-2 rounded border border-line p-2';

/**
 * Watchpoint の一覧（docs/architecture.md S2a-6 (b)）: 開閉のボタン、1 件 1 行の一覧（有効と無効、
 * 条件の文、消す）、足すための 1 行。当たって止まった行には印を付ける。
 */
export function WatchpointList({ workbench, snapshot }: WatchpointListProps) {
  const t = useMessages();
  const strip = useOneScreen();
  const text = t.watchpointList;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<WatchDraft>(EMPTY_DRAFT);
  const [failure, setFailure] = useState<AddFailure>();
  const id = useId();
  const listId = `${id}-list`;
  const errorId = `${id}-error`;
  const { watchpoints } = snapshot;
  const hitId = snapshot.stop?.watch?.id;
  const error: AddFailureReason | undefined =
    failure === undefined || ('watchpoints' in failure && failure.watchpoints !== watchpoints)
      ? undefined
      : failure.reason;
  const errorText = (() => {
    switch (error) {
      case undefined:
        return undefined;
      case 'duplicate':
        return text.duplicate;
      case 'full':
        return text.full(formatCount(MAX_WATCHPOINTS));
      default:
        return t.watchpoints.draftErrors[error];
    }
  })();

  const update = (patch: Partial<WatchDraft>): void => {
    setDraft((current) => ({ ...current, ...patch }));
    setFailure(undefined);
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const parsed = parseWatchDraft(draft);
    if (!parsed.ok) {
      setFailure({ reason: parsed.error });
      return;
    }
    const result = workbench.addWatchpoint(parsed.target);
    if (result === 'added') {
      // 種類と選んだものは残し、番地とポートだけ空にする（続けて別の番地を足しやすいように）。
      setDraft((current) => ({ ...current, start: '', end: '', port: '' }));
      setFailure(undefined);
    } else {
      // 足せなければ一覧は変わらないので、今の一覧を控える。
      setFailure({ reason: result, watchpoints: workbench.getSnapshot().watchpoints });
    }
  };

  /** 欄の誤りの印（`aria-invalid` と、理由の文への `aria-describedby`）。 */
  const invalidProps = (field: 'start' | 'end' | 'port') => {
    const invalid = error !== undefined && INVALID_FIELDS[error].includes(field);
    return {
      'aria-invalid': invalid,
      'aria-describedby': invalid ? errorId : undefined,
    };
  };

  return (
    <div data-watchpoints="" className={strip ? 'contents' : 'flex flex-col gap-2'}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen((current) => !current)}
        className={`${strip ? 'col-start-2 row-start-1' : 'self-start'} rounded px-1 text-sm font-semibold text-ink hover:bg-raised`}
      >
        <span aria-hidden="true">{open ? '▾ ' : '▸ '}</span>
        {text.toggle(formatCount(watchpoints.length), formatCount(MAX_WATCHPOINTS))}
      </button>

      {open ? (
        <div
          id={listId}
          className={strip ? `${LIST_CLASS} ${STRIP_ROW_CLASS}` : LIST_CLASS}
        >
          {watchpoints.length === 0 ? (
            <p className="m-0 text-sm text-muted">{text.empty}</p>
          ) : (
            <ul aria-label={text.listLabel} className="m-0 flex list-none flex-col gap-1 p-0">
              {watchpoints.map((watchpoint) => {
                const label = describeWatchTarget(watchpoint.target, t.watchpoints);
                const hit = watchpoint.id === hitId;
                return (
                  <li
                    key={watchpoint.id}
                    data-watchpoint-id={watchpoint.id}
                    data-hit={hit ? 'true' : undefined}
                    className={`flex flex-wrap items-center gap-2 rounded px-1 ${hit ? 'bg-changed/15' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={watchpoint.enabled}
                      aria-label={text.enable(label)}
                      onChange={(event) => workbench.setWatchpointEnabled(watchpoint.id, event.target.checked)}
                      className="accent-accent"
                    />
                    <span className={`font-mono text-sm ${watchpoint.enabled ? 'text-ink' : 'text-faint'}`}>
                      {label}
                    </span>
                    {hit ? (
                      <span className="rounded border border-changed px-1 text-xs font-semibold text-changed">
                        {text.hit}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      aria-label={text.removeLabel(label)}
                      onClick={() => workbench.removeWatchpoint(watchpoint.id)}
                      className={`ml-auto ${SMALL_BUTTON}`}
                    >
                      {text.remove}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <form
            onSubmit={submit}
            noValidate
            aria-label={text.addLabel}
            className="flex flex-wrap items-center gap-2 text-sm text-muted"
          >
            <label className="flex items-center gap-1">
              {text.kind}
              <select
                value={draft.kind}
                onChange={(event) => update({ kind: event.target.value as WatchDraft['kind'] })}
                className={FIELD}
              >
                {KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {text.kinds[kind]}
                  </option>
                ))}
              </select>
            </label>

            {draft.kind === 'memory' ? (
              <>
                <label className="flex items-center gap-1">
                  {text.access}
                  <select
                    value={draft.access}
                    onChange={(event) => update({ access: event.target.value as WatchDraft['access'] })}
                    className={FIELD}
                  >
                    {ACCESSES.map((access) => (
                      <option key={access} value={access}>
                        {t.watchpoints.access[access]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1">
                  {text.start}
                  <input
                    type="text"
                    value={draft.start}
                    onChange={(event) => update({ start: event.target.value })}
                    placeholder="8000"
                    maxLength={6}
                    spellCheck={false}
                    autoComplete="off"
                    {...invalidProps('start')}
                    className={HEX_FIELD}
                  />
                </label>
                <label className="flex items-center gap-1">
                  {text.end}
                  <input
                    type="text"
                    value={draft.end}
                    onChange={(event) => update({ end: event.target.value })}
                    maxLength={6}
                    spellCheck={false}
                    autoComplete="off"
                    {...invalidProps('end')}
                    className={HEX_FIELD}
                  />
                </label>
              </>
            ) : null}

            {draft.kind === 'io' ? (
              <>
                <label className="flex items-center gap-1">
                  {text.direction}
                  <select
                    value={draft.direction}
                    onChange={(event) => update({ direction: event.target.value as WatchDraft['direction'] })}
                    className={FIELD}
                  >
                    {DIRECTIONS.map((direction) => (
                      <option key={direction} value={direction}>
                        {t.watchpoints.direction[direction]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1">
                  {text.port}
                  <input
                    type="text"
                    value={draft.port}
                    onChange={(event) => update({ port: event.target.value })}
                    placeholder="10"
                    maxLength={4}
                    spellCheck={false}
                    autoComplete="off"
                    {...invalidProps('port')}
                    className={HEX_FIELD}
                  />
                </label>
              </>
            ) : null}

            {draft.kind === 'interrupt' ? (
              <label className="flex items-center gap-1">
                {text.interrupt}
                <select
                  value={draft.interrupt}
                  onChange={(event) => update({ interrupt: event.target.value as WatchDraft['interrupt'] })}
                  className={FIELD}
                >
                  {INTERRUPTS.map((interrupt) => (
                    <option key={interrupt} value={interrupt}>
                      {interrupt === 'both' ? t.watchpoints.interruptBoth : interrupt}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <button type="submit" className={SMALL_BUTTON}>
              {text.add}
            </button>
          </form>

          {errorText === undefined ? null : (
            <p id={errorId} role="alert" className="m-0 text-sm text-error">
              {errorText}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

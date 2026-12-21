import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { useMessages } from '../hooks/use-lang';
import { programSourceMap } from '../model/code-view';
import {
  SEARCH_FLAGS,
  SEARCH_KINDS,
  SEARCH_REGISTERS,
  buildSearchControls,
  describeSearchDraftError,
  parseSearchDraft,
  registerTargetLabel,
  searchKindBlocked,
} from '../model/history-search';
import type { SearchDirection, SearchDraft, SearchDraftError } from '../model/history-search';
import type { HistorySnapshot } from '../model/history-view';
import type { Workbench, WorkbenchSnapshot } from '../model/workbench';
import { STRIP_ROW_CLASS, useOneScreen } from './Slot';

interface HistorySearchBarProps {
  readonly workbench: Workbench;
  readonly snapshot: WorkbenchSnapshot;
  /** 開いているか。閉じているあいだも、入力は残す（描かないだけ）。 */
  readonly open: boolean;
  /** 欄の `id`（開閉のボタンの `aria-controls`）。 */
  readonly id: string;
}

const EMPTY_DRAFT: SearchDraft = {
  kind: 'pc',
  address: '',
  line: '',
  access: 'write',
  start: '',
  end: '',
  direction: 'out',
  port: '',
  interrupt: 'INT',
  register: 'A',
};

const ACCESSES: readonly SearchDraft['access'][] = ['write', 'read'];
const DIRECTIONS: readonly SearchDraft['direction'][] = ['out', 'in'];
const INTERRUPTS: readonly SearchDraft['interrupt'][] = ['INT', 'NMI', 'both'];

const FIELD = 'rounded border border-line bg-raised px-2 py-1 text-sm text-ink';
const HEX_FIELD = `${FIELD} w-20 font-mono`;
const BUTTON =
  'rounded border border-line px-3 py-1 text-sm font-semibold text-ink enabled:hover:bg-raised disabled:cursor-not-allowed disabled:text-faint';

/**
 * 当たらなかったときの履歴の写しと、それまでの命令の数。今のものが両方とも同じあいだだけ、知らせを出す
 * （履歴がいっぱいのまま走ると、写しは同じオブジェクトのままで、中身だけが入れ替わるため）。
 */
interface SearchMiss {
  readonly history: HistorySnapshot;
  readonly totalSteps: number;
}

/**
 * 読めなかった理由と、そのときのプログラムと書き換えの有無。行で探すときの理由（`lineDirty`・`lineHex`・
 * `lineNoCode`）は入力だけでは決まらないので、プログラムか書き換えの有無が変わったら捨てる
 * （後で同じ値に戻っても、もう出さない）。ほかの理由は、入力を変えるまで出す。
 */
interface DraftFailure {
  readonly error: SearchDraftError;
  readonly program: WorkbenchSnapshot['program'];
  readonly dirty: boolean;
}

/** 控えたプログラムか書き換えの有無が今と違って、もう出さない理由か。 */
function isStaleFailure(failure: DraftFailure, snapshot: WorkbenchSnapshot): boolean {
  return (
    (failure.error === 'lineDirty' || failure.error === 'lineHex' || failure.error === 'lineNoCode') &&
    (failure.program !== snapshot.program || failure.dirty !== snapshot.dirty)
  );
}

/** 読めなかった理由ごとの、誤りのある欄。 */
const INVALID_FIELDS: Readonly<Record<SearchDraftError, readonly (keyof SearchDraft)[]>> = {
  address: ['address'],
  line: ['line'],
  lineDirty: ['line'],
  lineHex: ['line'],
  lineNoSource: ['line'],
  lineNoCode: ['line'],
  start: ['start'],
  end: ['end'],
  order: ['start', 'end'],
  port: ['port'],
};

/** 検索の欄の枠。1 画面の並びでは、上の細い行の下に、横いっぱいに入る（docs/architecture.md SU2-3 (c)）。 */
const FORM_CLASS = 'flex flex-col gap-2 rounded border border-line p-2';

/**
 * 履歴の検索の欄（docs/architecture.md S2a-6 (a)）: 条件の種類 → 種類ごとの入力 →
 * 「◀ 前を探す」「次を探す ▶」。欄の中で Enter を押すと「前を探す」。
 * 当たらなければ、位置を動かさずに知らせる（履歴の位置・長さ・記録の切り替え・命令の数が変わるまで）。
 */
export function HistorySearchBar({ workbench, snapshot, open, id }: HistorySearchBarProps) {
  const t = useMessages();
  const strip = useOneScreen();
  const text = t.historySearch;
  const [draft, setDraft] = useState<SearchDraft>(EMPTY_DRAFT);
  const [failure, setFailure] = useState<DraftFailure>();
  const [notFoundAt, setNotFoundAt] = useState<SearchMiss>();
  const baseId = useId();
  // 古くなった行の理由は、気づいた描画で捨てる（閉じているあいだも。前の描画の情報から state を
  // 直す React の書き方で、効果は使わない）。捨てる前のこの描画でも、下の `error` で出さない。
  if (failure !== undefined && isStaleFailure(failure, snapshot)) {
    setFailure(undefined);
  }
  if (!open) {
    return null;
  }

  const errorId = `${baseId}-error`;
  const backwardReasonId = `${baseId}-backward`;
  const forwardReasonId = `${baseId}-forward`;
  // ソースの無いモード（CP/M・lrexos モード）。
  const noSource = snapshot.mode !== 'standard';
  // 読めない理由の文。lrexos モードの「ソースの行」は、モードの名前を替えた文（docs/architecture.md S4b-5 (b)）。
  const describeError = (draftError: SearchDraftError): string =>
    draftError === 'lineNoSource' && snapshot.mode === 'lrexos'
      ? t.historySearch.lineNoSourceLrexos
      : describeSearchDraftError(draftError, t);
  // 条件の種類そのもので探せない（CP/M モード・Intel HEX のときの「ソースの行」）なら、その理由をボタンの理由にする。
  const blocked = searchKindBlocked(draft.kind, snapshot.program?.kind === 'hex', noSource);
  const controls = buildSearchControls(
    snapshot.history,
    snapshot.running,
    text.unavailable,
    blocked === undefined ? undefined : describeError(blocked),
  );
  const notFound =
    notFoundAt !== undefined &&
    notFoundAt.history === snapshot.history &&
    notFoundAt.totalSteps === snapshot.totalSteps;
  const error = failure !== undefined && !isStaleFailure(failure, snapshot) ? failure.error : undefined;
  // 2 つの理由が同じなら、1 つだけ出して、両方のボタンから指す。
  const forwardReasonShared = controls.forward !== undefined && controls.forward === controls.backward;

  const update = (patch: Partial<SearchDraft>): void => {
    setDraft((current) => ({ ...current, ...patch }));
    setFailure(undefined);
    setNotFoundAt(undefined);
  };

  const search = (direction: SearchDirection): void => {
    if ((direction === 'backward' ? controls.backward : controls.forward) !== undefined) {
      return;
    }
    const parsed = parseSearchDraft(draft, {
      sourceMap: programSourceMap(snapshot.program),
      dirty: snapshot.dirty,
      hex: snapshot.program?.kind === 'hex',
      noSource,
    });
    if (!parsed.ok) {
      setFailure({ error: parsed.error, program: snapshot.program, dirty: snapshot.dirty });
      setNotFoundAt(undefined);
      return;
    }
    setFailure(undefined);
    const result = workbench.searchHistory(parsed.query, direction);
    // 当たらなければ何も変えないので、今のスナップショットのものを控える。
    setNotFoundAt(
      result === 'notFound' ? { history: snapshot.history, totalSteps: snapshot.totalSteps } : undefined,
    );
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    // 逆向きに探すのが主な使い方なので、Enter は「前を探す」。
    search('backward');
  };

  /** 欄の誤りの印（`aria-invalid` と、理由の文への `aria-describedby`）。 */
  const invalidProps = (field: keyof SearchDraft) => {
    const invalid = error !== undefined && INVALID_FIELDS[error].includes(field);
    return {
      'aria-invalid': invalid,
      'aria-describedby': invalid ? errorId : undefined,
    };
  };

  const hexInput = (field: 'address' | 'start' | 'end' | 'port', placeholder: string | undefined) => (
    <input
      type="text"
      value={draft[field]}
      onChange={(event) => update({ [field]: event.target.value })}
      placeholder={placeholder}
      maxLength={field === 'port' ? 4 : 6}
      spellCheck={false}
      autoComplete="off"
      {...invalidProps(field)}
      className={HEX_FIELD}
    />
  );

  return (
    <form
      id={id}
      onSubmit={submit}
      noValidate
      aria-label={text.formLabel}
      data-history="search"
      className={strip ? `${FORM_CLASS} ${STRIP_ROW_CLASS}` : FORM_CLASS}
    >
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <label className="flex items-center gap-1">
          {text.kind}
          <select
            value={draft.kind}
            onChange={(event) => update({ kind: event.target.value as SearchDraft['kind'] })}
            className={FIELD}
          >
            {SEARCH_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {text.kinds[kind]}
              </option>
            ))}
          </select>
        </label>

        {draft.kind === 'pc' ? (
          <label className="flex items-center gap-1">
            {text.address}
            {hexInput('address', '0100')}
          </label>
        ) : null}

        {draft.kind === 'line' ? (
          <label className="flex items-center gap-1">
            {text.line}
            <input
              type="text"
              inputMode="numeric"
              value={draft.line}
              onChange={(event) => update({ line: event.target.value })}
              placeholder="12"
              maxLength={7}
              spellCheck={false}
              autoComplete="off"
              {...invalidProps('line')}
              // 押せないボタンと同じ理由の文を指す（理由は 1 つだけ出る）。
              disabled={blocked !== undefined}
              {...(blocked === undefined ? {} : { 'aria-describedby': backwardReasonId })}
              className={`${HEX_FIELD} disabled:cursor-not-allowed disabled:text-faint`}
            />
          </label>
        ) : null}

        {draft.kind === 'memory' ? (
          <>
            <label className="flex items-center gap-1">
              {t.watchpointList.access}
              <select
                value={draft.access}
                onChange={(event) => update({ access: event.target.value as SearchDraft['access'] })}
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
              {t.watchpointList.start}
              {hexInput('start', '8000')}
            </label>
            <label className="flex items-center gap-1">
              {t.watchpointList.end}
              {hexInput('end', undefined)}
            </label>
          </>
        ) : null}

        {draft.kind === 'io' ? (
          <>
            <label className="flex items-center gap-1">
              {t.watchpointList.direction}
              <select
                value={draft.direction}
                onChange={(event) => update({ direction: event.target.value as SearchDraft['direction'] })}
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
              {t.watchpointList.port}
              {hexInput('port', '10')}
            </label>
          </>
        ) : null}

        {draft.kind === 'interrupt' ? (
          <label className="flex items-center gap-1">
            {t.watchpointList.interrupt}
            <select
              value={draft.interrupt}
              onChange={(event) => update({ interrupt: event.target.value as SearchDraft['interrupt'] })}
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

        {draft.kind === 'register' ? (
          <label className="flex items-center gap-1">
            {text.register}
            <select
              value={draft.register}
              onChange={(event) => update({ register: event.target.value as SearchDraft['register'] })}
              className={`${FIELD} font-mono`}
            >
              <optgroup label={text.registers}>
                {SEARCH_REGISTERS.map((target) => (
                  <option key={target} value={target}>
                    {registerTargetLabel(target)}
                  </option>
                ))}
              </optgroup>
              <optgroup label={text.flags}>
                {SEARCH_FLAGS.map((target) => (
                  <option key={target} value={target}>
                    {registerTargetLabel(target)}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        ) : null}

        {/* 最初の submit のボタンが、Enter の行き先になる（押せないあいだは、Enter でも探さない）。 */}
        <button
          type="submit"
          disabled={controls.backward !== undefined}
          aria-describedby={controls.backward === undefined ? undefined : backwardReasonId}
          className={BUTTON}
        >
          <span aria-hidden="true">◀ </span>
          {text.backward}
        </button>
        <button
          type="button"
          onClick={() => search('forward')}
          disabled={controls.forward !== undefined}
          aria-describedby={
            controls.forward === undefined ? undefined : forwardReasonShared ? backwardReasonId : forwardReasonId
          }
          className={BUTTON}
        >
          {text.forward}
          <span aria-hidden="true"> ▶</span>
        </button>
        {/*
          知らせの枠は、いつも置いておく（中身が変わったときに読み上げられるように）。
          role="status" は実行の状態の表示が使っているので、aria-live で（ShareButton と同じ）。
        */}
        <span aria-live="polite" data-history="search-notice" className="text-changed">
          {notFound ? text.notFound : ''}
        </span>
      </div>

      {controls.backward === undefined ? null : (
        <p id={backwardReasonId} className="m-0 text-xs text-muted">
          {controls.backward}
        </p>
      )}
      {controls.forward === undefined || forwardReasonShared ? null : (
        <p id={forwardReasonId} className="m-0 text-xs text-muted">
          {controls.forward}
        </p>
      )}
      {error === undefined ? null : (
        <p id={errorId} role="alert" className="m-0 text-sm text-error">
          {describeError(error)}
        </p>
      )}
    </form>
  );
}

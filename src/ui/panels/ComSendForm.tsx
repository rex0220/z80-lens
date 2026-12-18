import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useMessages } from '../hooks/use-lang';
import type { Messages } from '../i18n';
import { CCP_BUILT_IN_COMMANDS, COM_EXTENSION, comFileNameOf, comImageOf } from '../model/com-image';
import type { ComProgram } from '../model/com-image';
import { hex16 } from '../model/format';
import type { Workbench } from '../model/workbench';

/** 「CP/M へ送る…」を、モードを持つ部品（ModeShell）とつなぐもの。 */
export interface ComSendControl {
  /** 名前の欄の値（ページを開いているあいだ、覚えている）。 */
  readonly name: string;
  readonly onNameChange: (name: string) => void;
  /** CP/M モードの部品を読んでいる間（送れない）。 */
  readonly busy: boolean;
  /** プログラムができたときに呼ぶ（A: に入れて、CP/M モードへ切り替える）。 */
  readonly onSend: (program: ComProgram) => void;
  /**
   * 欄が閉じたときに呼ぶ（「やめる」・Esc・開くボタン・HEX を出した・パネルが消えた）。`onSend` の後で、
   * CP/M モードの部品を読んでいる途中なら、その切り替えをやめる。途中でなければ、何もしない。
   */
  readonly onCancel: () => void;
}

/**
 * 送れなかった理由。名前の理由は、そのときの名前（`name`）と、ソースの理由は、そのときのソース（`source`）と
 * 一緒に覚え、欄の名前・エディタのソースが変わったら、出さない（直している途中に、古い理由を残さない）。
 */
type Problem =
  | { readonly kind: 'bad-name' | 'built-in'; readonly name: string }
  | { readonly kind: 'assemble-failed' | 'empty'; readonly source: string }
  | { readonly kind: 'start'; readonly source: string; readonly address: number }
  | { readonly kind: 'too-large'; readonly source: string; readonly end: number };

function describeProblem(problem: Problem, t: Messages['source']['com']['problems']): string {
  switch (problem.kind) {
    case 'bad-name':
      return t.badName;
    case 'built-in':
      return t.builtIn(CCP_BUILT_IN_COMMANDS.join(', '));
    case 'assemble-failed':
      return t.assembleFailed;
    case 'empty':
      return t.empty;
    case 'start':
      return t.start(hex16(problem.address));
    case 'too-large':
      return t.tooLarge(hex16(problem.end));
  }
}

const FIELD = 'rounded border border-line bg-raised px-2 py-1 text-sm text-ink';
const BUTTON =
  'rounded border border-line px-3 py-1 text-sm font-semibold text-ink enabled:hover:bg-raised disabled:cursor-not-allowed disabled:text-faint';

interface ComSendFormProps {
  /** 欄の `id`（開くボタンの `aria-controls`）。 */
  readonly id: string;
  /** 標準モードの Workbench。 */
  readonly workbench: Workbench;
  /** エディタの今のソース。 */
  readonly source: string;
  readonly control: ComSendControl;
  /** 「やめる」と Esc で呼ぶ（欄を閉じて、開いたボタンへフォーカスを戻すのは、呼ばれた側）。 */
  readonly onClose: () => void;
}

/**
 * 「CP/M へ送る…」の欄（docs/architecture.md S3c-3 (a)(b)）。ソースのパネルの中に開く。
 *
 * 名前を確かめ、エディタの今のソースをアセンブルして（ボードには載せない）、`.COM` にできたら `onSend` を呼ぶ。
 * できなければ、欄を開いたまま、理由を出す（何も変えない）。Enter で進み、Esc でやめる。
 */
export function ComSendForm({ id, workbench, source, control, onClose }: ComSendFormProps) {
  const t = useMessages();
  const nameId = useId();
  const hintId = useId();
  const problemId = useId();
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(false);
  const [problem, setProblem] = useState<Problem>();
  const [assembling, setAssembling] = useState(false);
  // 閉じたときに呼ぶ `onCancel` の、いちばん新しいもの（下の effect は、初めの 1 回だけなので）。
  const cancel = useRef(control.onCancel);
  useEffect(() => {
    cancel.current = control.onCancel;
  });

  useEffect(() => {
    alive.current = true;
    // 開いたら、名前の欄へ（そのまま打ち直せるように、全部を選ぶ）。
    input.current?.focus();
    input.current?.select();
    return () => {
      alive.current = false;
      // 閉じたら、送りの途中の切り替えをやめる（アセンブルの途中なら、上の `alive` で送らない）。
      cancel.current();
    };
  }, []);

  const shown =
    problem === undefined || ('name' in problem ? problem.name !== control.name : problem.source !== source)
      ? undefined
      : problem;
  const nameProblem = shown !== undefined && 'name' in shown;
  const busy = assembling || control.busy;

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (busy) {
      return;
    }
    const name = comFileNameOf(control.name);
    if (!name.ok) {
      setProblem({ kind: name.reason, name: control.name });
      input.current?.focus();
      return;
    }
    setProblem(undefined);
    setAssembling(true);
    void workbench
      .assembleCom()
      .then((outcome) => {
        if (!alive.current || outcome.status === 'superseded') {
          return;
        }
        if (outcome.status === 'failed') {
          setProblem({ kind: 'assemble-failed', source });
          return;
        }
        const image = comImageOf(outcome.segments);
        if (!image.ok) {
          setProblem(
            image.reason === 'start'
              ? { kind: 'start', source, address: image.address }
              : image.reason === 'too-large'
                ? { kind: 'too-large', source, end: image.end }
                : { kind: 'empty', source },
          );
          return;
        }
        control.onSend({ command: name.command, fileName: name.fileName, bytes: image.bytes });
      })
      .finally(() => {
        if (alive.current) {
          setAssembling(false);
        }
      });
  };

  return (
    <form
      id={id}
      aria-label={t.source.com.formLabel}
      data-com-send=""
      noValidate
      onSubmit={submit}
      onKeyDown={(event) => {
        // 変換の途中の Esc は、変換をやめるだけ。
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          onClose();
        }
      }}
      className="flex flex-col gap-2 rounded border border-line px-3 py-2 text-sm"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label htmlFor={nameId} className="text-muted">
          {t.source.com.nameLabel}
        </label>
        <span className="flex items-center gap-1 font-mono">
          <input
            id={nameId}
            ref={input}
            type="text"
            value={control.name}
            // 送っている途中（アセンブル・部品の読み込み）は、名前を変えられない（送る名前と、欄の名前を
            // 食い違わせない）。フォーカスは残したいので、`disabled` ではなく、読むだけにする。
            readOnly={busy}
            onChange={(event) => control.onNameChange(event.target.value)}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="characters"
            aria-invalid={nameProblem ? true : undefined}
            aria-describedby={shown === undefined ? hintId : `${problemId} ${hintId}`}
            className={`${FIELD} w-28 font-mono`}
          />
          <span className="text-muted">.{COM_EXTENSION}</span>
        </span>
        <button type="submit" disabled={busy} className={BUTTON}>
          {t.source.com.submit}
        </button>
        <button type="button" onClick={onClose} className="rounded border border-line px-3 py-1 text-sm text-ink hover:bg-raised">
          {t.source.com.cancel}
        </button>
      </div>
      {shown === undefined ? null : (
        <p id={problemId} role="alert" data-com-problem={shown.kind} className="m-0 text-error">
          {describeProblem(shown, t.source.com.problems)}
        </p>
      )}
      <p id={hintId} className="m-0 text-xs text-muted">
        {t.source.com.hint}
      </p>
    </form>
  );
}

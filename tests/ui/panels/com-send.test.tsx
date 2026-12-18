import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { AssembleResult, AssemblerAdapter } from '../../../src/assembler';
import { useWorkbench } from '../../../src/ui/hooks/use-workbench';
import type { Lang } from '../../../src/ui/i18n';
import type { ComProgram } from '../../../src/ui/model/com-image';
import { Workbench } from '../../../src/ui/model/workbench';
import { SourcePanel } from '../../../src/ui/panels/SourcePanel';
import { FakeClock } from '../../helpers/fake-clock';
import { langWrapper } from '../../helpers/lang-wrapper';

// ソースのパネルの「CP/M へ送る…」の欄（docs/architecture.md S3c-3 (a)(b)）。本物の Workbench・本物のアセンブラ。
// モードの切り替えは、tests/ui/panels/mode-shell.test.tsx。

/** 標準モードのボードに載せておくプログラム。 */
const COUNTER = `
        ORG  0x0000
        XOR  A
LOOP:   INC  A
        JR   LOOP
`;

/** CP/M のプログラム。 */
const HELLO = `
        ORG  0x0100
        LD   C,9
        RET
`;

const BROKEN = '        ORG  0x0100\n        LD   A,\n';

/** 1 バイト（HALT）を 0x0000 に置く Intel HEX。 */
const HEX_TEXT = ':010000007689\n:00000001FF\n';

afterEach(() => {
  cleanup();
});

interface Options {
  readonly lang?: Lang;
  readonly source?: string;
  readonly busy?: boolean;
  readonly assembler?: AssemblerAdapter;
  /** 「CP/M へ送る…」のつなぎを渡さない。 */
  readonly withoutControl?: boolean;
  readonly name?: string;
  /** StrictMode で包まない（開発のときのつなぎ直しを入れずに、呼ばれた回数を初めから数える）。 */
  readonly plain?: boolean;
}

interface HarnessProps {
  readonly workbench: Workbench;
  readonly sent: ComProgram[];
  /** `onCancel` が呼ばれるたびに、そのときの名前の欄の値を足す。 */
  readonly cancelled: string[];
  readonly options: Options;
}

function Harness({ workbench, sent, cancelled, options }: HarnessProps) {
  const snapshot = useWorkbench(workbench);
  const [name, setName] = useState(options.name ?? 'PROG');
  return (
    <SourcePanel
      workbench={workbench}
      snapshot={snapshot}
      comSend={
        options.withoutControl === true
          ? undefined
          : {
              name,
              onNameChange: setName,
              busy: options.busy === true,
              onSend: (program) => sent.push(program),
              // 描くたびに、新しい関数を渡す（部品は、いちばん新しいものを呼ぶ）。
              onCancel: () => cancelled.push(name),
            }
      }
    />
  );
}

async function renderPanel(options: Options = {}) {
  const workbench = new Workbench({ clock: new FakeClock(), assembler: options.assembler ?? createAsm80Adapter() });
  // ボードには別のプログラムを載せておき、エディタには、送るソースを書いた状態にする。
  if (options.assembler === undefined) {
    expect((await workbench.loadSource(COUNTER)).status).toBe('loaded');
  }
  workbench.setSource(options.source ?? HELLO);
  const sent: ComProgram[] = [];
  const cancelled: string[] = [];
  const harness = <Harness workbench={workbench} sent={sent} cancelled={cancelled} options={options} />;
  const { unmount } = render(options.plain === true ? harness : <StrictMode>{harness}</StrictMode>, {
    wrapper: langWrapper(options.lang ?? 'ja'),
  });
  return { workbench, sent, cancelled, unmount };
}

function opener(): HTMLButtonElement {
  return screen.getByRole('button', { name: /^(CP\/M へ送る…|Send to CP\/M…)$/ }) as HTMLButtonElement;
}

function form(): HTMLFormElement | null {
  return screen.queryByRole('form', { name: /^(CP\/M へ送る|Send to CP\/M)$/ }) as HTMLFormElement | null;
}

function openForm(): HTMLFormElement {
  fireEvent.click(opener());
  const element = form();
  if (element === null) {
    throw new Error('The form did not open');
  }
  return element;
}

function nameField(): HTMLInputElement {
  return screen.getByRole('textbox', { name: /^(プログラムの名前|Program name)$/ }) as HTMLInputElement;
}

function submitButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: /^(A: に入れて CP\/M モードへ|Put on A: and switch to CP\/M mode)$/ }) as HTMLButtonElement;
}

function problem(): { kind: string | null; text: string } | undefined {
  const element = document.querySelector('[data-com-problem]');
  return element === null
    ? undefined
    : { kind: element.getAttribute('data-com-problem'), text: element.textContent ?? '' };
}

/** 欄を送って（Enter と同じ）、アセンブルが終わるまで待つ。 */
async function submit(): Promise<void> {
  const element = form();
  if (element === null) {
    throw new Error('The form is not open');
  }
  await act(async () => {
    fireEvent.submit(element);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

function typeName(value: string): void {
  fireEvent.change(nameField(), { target: { value } });
}

/** 好きなときに結果を返せる、偽のアセンブラ。 */
function deferredAssembler() {
  const real = createAsm80Adapter();
  const sources: string[] = [];
  const resolvers: ((result: AssembleResult) => void)[] = [];
  const assembler: AssemblerAdapter = {
    name: 'deferred',
    assemble: (source) => {
      sources.push(source);
      return new Promise<AssembleResult>((resolve) => {
        resolvers.push(resolve);
      });
    },
  };
  return {
    assembler,
    sources,
    finish: async (index: number) => {
      const source = sources[index];
      const resolve = resolvers[index];
      if (source === undefined || resolve === undefined) {
        throw new Error(`No such call: ${index}`);
      }
      const result = await real.assemble(source);
      await act(async () => {
        resolve(result);
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
    },
  };
}

describe('開くボタン', () => {
  it('Assemble の並びにある。初めは、欄を閉じている', async () => {
    await renderPanel();
    const panel = screen.getByRole('region', { name: 'ソース' });
    const names = within(panel)
      .getAllByRole('button')
      .map((button) => button.textContent);
    expect(names.slice(-2)).toEqual(['CP/M へ送る…', 'Assemble']);
    expect(opener().getAttribute('aria-expanded')).toBe('false');
    expect(opener().hasAttribute('aria-controls')).toBe(false);
    expect(opener().disabled).toBe(false);
    expect(form()).toBeNull();
  });

  it('つなぎを渡さなければ、ボタンを置かない', async () => {
    await renderPanel({ withoutControl: true });
    expect(screen.queryByRole('button', { name: 'CP/M へ送る…' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Assemble' })).toBeDefined();
  });

  it('押すと欄が開き、名前の欄にフォーカスが移る（初めの名前を、全部選んで）', async () => {
    await renderPanel();
    const element = openForm();
    expect(opener().getAttribute('aria-expanded')).toBe('true');
    expect(opener().getAttribute('aria-controls')).toBe(element.id);
    expect(element.id).not.toBe('');
    expect(nameField().value).toBe('PROG');
    expect(document.activeElement).toBe(nameField());
    expect([nameField().selectionStart, nameField().selectionEnd]).toEqual([0, 4]);
    // 名前の欄のすぐ後ろに、拡張子を出す（打つのは、名前だけ）。
    expect(nameField().nextElementSibling?.textContent).toBe('.COM');
    expect(within(element).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'A: に入れて CP/M モードへ',
      'やめる',
    ]);
    expect(problem()).toBeUndefined();
  });

  it('欄は、エディタの上（パネルの中）に開く', async () => {
    await renderPanel();
    const element = openForm();
    const panel = screen.getByRole('region', { name: 'ソース' });
    expect(panel.contains(element)).toBe(true);
    const editor = panel.querySelector('.z80-editor');
    expect(editor).not.toBeNull();
    expect(element.compareDocumentPosition(editor as Element) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it('もう一度押すと、閉じる', async () => {
    await renderPanel();
    openForm();
    fireEvent.click(opener());
    expect(form()).toBeNull();
    expect(opener().getAttribute('aria-expanded')).toBe('false');
  });

  it('案内の文が、名前の欄につながっている', async () => {
    await renderPanel();
    const element = openForm();
    const hint = within(element).getByText(/^エディタのソースをアセンブルして/);
    expect(hint.textContent).toBe(
      'エディタのソースをアセンブルして、CP/M モードの A: に .COM のファイルとして入れます。標準モードのボードには載せません。CP/M モードへ切り替えると、標準モードのボードは Reset され、履歴は消えます（ソースは残ります）。ソースは ORG 0x0100 で始めてください。',
    );
    expect(nameField().getAttribute('aria-describedby')).toBe(hint.id);
    expect(nameField().hasAttribute('aria-invalid')).toBe(false);
  });
});

describe('やめる', () => {
  it('「やめる」で閉じて、開いたボタンへフォーカスを戻す。何も送らない', async () => {
    const { sent } = await renderPanel();
    openForm();
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
    expect(form()).toBeNull();
    expect(document.activeElement).toBe(opener());
    expect(sent).toEqual([]);
  });

  it('Esc で閉じて、開いたボタンへフォーカスを戻す', async () => {
    await renderPanel();
    openForm();
    const event = fireEvent.keyDown(nameField(), { key: 'Escape' });
    expect(event).toBe(false);
    expect(form()).toBeNull();
    expect(document.activeElement).toBe(opener());
  });

  it('変換の途中の Esc では、閉じない', async () => {
    await renderPanel();
    openForm();
    fireEvent.keyDown(nameField(), { key: 'Escape', isComposing: true });
    expect(form()).not.toBeNull();
  });

  it('ほかのキーでは、閉じない', async () => {
    await renderPanel();
    openForm();
    fireEvent.keyDown(nameField(), { key: 'a' });
    expect(form()).not.toBeNull();
  });

  it('開き直しても、打った名前は残る', async () => {
    await renderPanel();
    openForm();
    typeName('test');
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
    openForm();
    expect(nameField().value).toBe('test');
  });
});

describe('送る', () => {
  it('アセンブルして、名前とバイト列を渡す。ボードには載せない', async () => {
    const { workbench, sent } = await renderPanel();
    const before = workbench.getSnapshot();
    openForm();
    await submit();
    expect(sent).toHaveLength(1);
    expect(sent[0]?.command).toBe('PROG');
    expect(sent[0]?.fileName).toBe('PROG.COM');
    expect(Array.from(sent[0]?.bytes ?? [])).toEqual([0x0E, 0x09, 0xC9]);
    expect(problem()).toBeUndefined();
    expect(workbench.getSnapshot().program).toBe(before.program);
    expect(workbench.getSnapshot().dirty).toBe(true);
    expect(workbench.board.memory.peek(0x0100)).toBe(0x00);
    // 切り替えるのは、渡した先。欄は、開いたまま。
    expect(form()).not.toBeNull();
  });

  it('打った名前を、大文字にして使う', async () => {
    const { sent } = await renderPanel();
    openForm();
    typeName(' test1 ');
    await submit();
    expect(sent.map(({ command, fileName }) => [command, fileName])).toEqual([['TEST1', 'TEST1.COM']]);
  });

  it('送るボタンを押しても、同じ', async () => {
    const { sent } = await renderPanel();
    openForm();
    expect(submitButton().type).toBe('submit');
    expect(submitButton().form).toBe(form());
    await submit();
    expect(sent).toHaveLength(1);
  });

  it('隙間のあるソースは、0x00 で埋めて渡す', async () => {
    const { sent } = await renderPanel({ source: '        ORG  0x0100\n        RET\n        DS   2\n        DB   0x55\n' });
    openForm();
    await submit();
    expect(Array.from(sent[0]?.bytes ?? [])).toEqual([0xC9, 0x00, 0x00, 0x55]);
  });
});

describe('名前の誤り', () => {
  it('使えない名前は、理由を出して、アセンブルもしない', async () => {
    const deferred = deferredAssembler();
    const { sent } = await renderPanel({ assembler: deferred.assembler });
    openForm();
    typeName('too-long-name');
    // 送るボタンを押したときのように、フォーカスを名前の欄の外に置いてから送る。
    submitButton().focus();
    await submit();
    expect(problem()).toEqual({
      kind: 'bad-name',
      text: '名前は、1〜8 文字の英数字・記号で入れてください。空白と < > . , ; : = ? * [ ] は使えません。',
    });
    expect(deferred.sources).toEqual([]);
    expect(sent).toEqual([]);
    expect(nameField().getAttribute('aria-invalid')).toBe('true');
    const alert = document.querySelector('[data-com-problem]');
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(nameField().getAttribute('aria-describedby')?.split(' ')[0]).toBe(alert?.id);
    expect(document.activeElement).toBe(nameField());
    expect(submitButton().disabled).toBe(false);
  });

  it.each(['', 'prog.com', 'a b'])('「%s」は bad-name', async (value) => {
    const { sent } = await renderPanel();
    openForm();
    typeName(value);
    await submit();
    expect(problem()?.kind).toBe('bad-name');
    expect(sent).toEqual([]);
  });

  it('組み込みのコマンドの名前は、一覧を出して断る', async () => {
    const { sent } = await renderPanel();
    openForm();
    typeName('dir');
    await submit();
    expect(problem()).toEqual({
      kind: 'built-in',
      text: 'DIR, TYPE, ERA, REN, HELP は、CP/M の組み込みのコマンドの名前です。ほかの名前にしてください。',
    });
    expect(nameField().getAttribute('aria-invalid')).toBe('true');
    expect(sent).toEqual([]);
  });

  it('名前を打ち直すと、理由は消える。直せば、送れる', async () => {
    const { sent } = await renderPanel();
    openForm();
    typeName('dir');
    await submit();
    typeName('dir2');
    expect(problem()).toBeUndefined();
    expect(nameField().hasAttribute('aria-invalid')).toBe(false);
    await submit();
    expect(sent.map(({ fileName }) => fileName)).toEqual(['DIR2.COM']);
  });
});

describe('ソースの誤り', () => {
  it('アセンブルのエラーは、エディタの下の一覧に出て、欄にも理由が出る', async () => {
    const { workbench, sent } = await renderPanel({ source: BROKEN });
    openForm();
    await submit();
    expect(problem()).toEqual({
      kind: 'assemble-failed',
      text: 'ソースに、アセンブルのエラーがあります。直してから、もう一度送ってください。',
    });
    expect(workbench.getSnapshot().assembleErrors.length).toBeGreaterThan(0);
    expect(screen.getByText(/^アセンブルエラー/)).toBeDefined();
    expect(nameField().hasAttribute('aria-invalid')).toBe(false);
    expect(sent).toEqual([]);
    expect(submitButton().disabled).toBe(false);
  });

  it('ORG の無いソース: 始まりの番地を出して断る', async () => {
    const { sent } = await renderPanel({ source: '        LD   A,1\n        RET\n' });
    openForm();
    await submit();
    expect(problem()).toEqual({
      kind: 'start',
      text: 'プログラムが 0x0000 から始まっています。CP/M のプログラムは 0x0100 から始めます（ソースの初めに ORG 0x0100）。',
    });
    expect(sent).toEqual([]);
  });

  it('ORG が 0x0100 でないソース: その番地を出す', async () => {
    await renderPanel({ source: '        ORG  0x8000\n        RET\n' });
    openForm();
    await submit();
    expect(problem()?.text).toContain('プログラムが 0x8000 から始まっています。');
  });

  it('TPA を越えるソース: 終わりの番地を出して断る', async () => {
    const { sent } = await renderPanel({ source: '        ORG  0x0100\n        RET\n        ORG  0xD122\n        DW   0\n' });
    openForm();
    await submit();
    expect(problem()).toEqual({
      kind: 'too-large',
      text: 'プログラムが 0xD123 まであります。CP/M モードで使えるのは 0xCFFF までです。',
    });
    expect(sent).toEqual([]);
  });

  it('命令の無いソース', async () => {
    const { sent } = await renderPanel({ source: '; nothing here\n' });
    openForm();
    await submit();
    expect(problem()).toEqual({ kind: 'empty', text: '機械語が 1 バイトもありません。' });
    expect(sent).toEqual([]);
  });

  it('エディタのソースを直すと、理由は消える。直せば、送れる', async () => {
    const { workbench, sent } = await renderPanel({ source: '        LD   A,1\n        RET\n' });
    openForm();
    await submit();
    expect(problem()?.kind).toBe('start');
    act(() => workbench.setSource(HELLO));
    expect(problem()).toBeUndefined();
    await submit();
    expect(sent).toHaveLength(1);
  });

  it('名前を打ち直しても、ソースの理由は残る', async () => {
    await renderPanel({ source: '        LD   A,1\n        RET\n' });
    openForm();
    await submit();
    typeName('other');
    expect(problem()?.kind).toBe('start');
  });
});

describe('待っているあいだ', () => {
  it('アセンブルを待っているあいだは、送るボタンを押せない。もう一度送っても、アセンブルは 1 回', async () => {
    const deferred = deferredAssembler();
    const { sent } = await renderPanel({ assembler: deferred.assembler });
    openForm();
    await submit();
    expect(submitButton().disabled).toBe(true);
    await submit();
    expect(deferred.sources).toEqual([HELLO]);
    await deferred.finish(0);
    expect(sent).toHaveLength(1);
    expect(submitButton().disabled).toBe(false);
  });

  it('待っているあいだにソースが変わったら、送らない（理由も出さない）', async () => {
    const deferred = deferredAssembler();
    const { workbench, sent } = await renderPanel({ assembler: deferred.assembler, source: BROKEN });
    openForm();
    await submit();
    act(() => workbench.setSource(HELLO));
    await deferred.finish(0);
    expect(sent).toEqual([]);
    expect(problem()).toBeUndefined();
    expect(submitButton().disabled).toBe(false);
  });

  it('待っているあいだに欄を閉じたら、送らない（やめた）', async () => {
    const deferred = deferredAssembler();
    const { sent, unmount } = await renderPanel({ assembler: deferred.assembler });
    openForm();
    await submit();
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
    await deferred.finish(0);
    expect(sent).toEqual([]);
    unmount();
  });

  it('アセンブルを待っているあいだは、名前を変えられない（読むだけ。フォーカスは残る）。終わったら、変えられる', async () => {
    const deferred = deferredAssembler();
    const { sent } = await renderPanel({ assembler: deferred.assembler });
    openForm();
    expect(nameField().readOnly).toBe(false);
    nameField().focus();
    await submit();
    expect(nameField().readOnly).toBe(true);
    expect(nameField().disabled).toBe(false);
    expect(document.activeElement).toBe(nameField());
    // 「やめる」は、押せるまま。
    expect((screen.getByRole('button', { name: 'やめる' }) as HTMLButtonElement).disabled).toBe(false);
    await deferred.finish(0);
    expect(sent.map(({ fileName }) => fileName)).toEqual(['PROG.COM']);
    expect(nameField().readOnly).toBe(false);
  });

  it('CP/M モードの部品を読んでいる間も、名前を変えられない', async () => {
    await renderPanel({ busy: true });
    openForm();
    expect(nameField().readOnly).toBe(true);
    expect(nameField().disabled).toBe(false);
  });

  it('CP/M モードの部品を読んでいる間は、送るボタンを押せない（送っても、何もしない）', async () => {
    const deferred = deferredAssembler();
    const { sent } = await renderPanel({ assembler: deferred.assembler, busy: true });
    openForm();
    expect(submitButton().disabled).toBe(true);
    await submit();
    expect(deferred.sources).toEqual([]);
    expect(sent).toEqual([]);
  });
});

describe('欄が閉じたことを、外へ伝える（onCancel。読み込みの途中の切り替えを、やめさせる）', () => {
  it('開いただけでは、伝えない（開発のときの StrictMode のつなぎ直しの分を除く）', async () => {
    const { cancelled } = await renderPanel();
    openForm();
    const opened = cancelled.length;
    fireEvent.change(nameField(), { target: { value: 'ABC' } });
    expect(cancelled).toHaveLength(opened);
  });

  it('呼ぶのは、欄が消えたときだけ（つなぎ直しの無い描き方で、初めから数える）', async () => {
    // 上のテストは、開いた後の回数をもとにするので、開いた瞬間の余計な 1 回を見つけない。ここでは、
    // StrictMode で包まずに、呼ばれたものを初めから全部見る。
    const { cancelled, unmount } = await renderPanel({ plain: true });
    expect(cancelled).toEqual([]);
    openForm();
    expect(cancelled).toEqual([]);
    fireEvent.change(nameField(), { target: { value: 'ABC' } });
    expect(cancelled).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
    expect(cancelled).toEqual(['ABC']);
    // もう一度開いても、呼ばない。
    openForm();
    fireEvent.change(nameField(), { target: { value: 'XYZ' } });
    expect(cancelled).toEqual(['ABC']);
    // パネルごと消えたら、1 回。
    unmount();
    expect(cancelled).toEqual(['ABC', 'XYZ']);
  });

  it('呼ぶのは、いちばん新しく渡された関数（開いた後に描き直されていても）', async () => {
    const { cancelled } = await renderPanel();
    openForm();
    fireEvent.change(nameField(), { target: { value: 'ABC' } });
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
    expect(cancelled.at(-1)).toBe('ABC');
  });

  it.each([
    ['「やめる」', () => fireEvent.click(screen.getByRole('button', { name: 'やめる' }))],
    ['Esc', () => fireEvent.keyDown(nameField(), { key: 'Escape' })],
    ['開くボタン', () => fireEvent.click(opener())],
  ] as const)('%s で閉じたら、伝える', async (_, close) => {
    const { cancelled } = await renderPanel();
    openForm();
    const opened = cancelled.length;
    close();
    expect(form()).toBeNull();
    expect(cancelled).toHaveLength(opened + 1);
  });

  it('Intel HEX を出して閉じたときも、伝える', async () => {
    const { workbench, cancelled } = await renderPanel();
    openForm();
    const opened = cancelled.length;
    act(() => {
      expect(workbench.loadHex('one.hex', HEX_TEXT).status).toBe('loaded');
    });
    expect(form()).toBeNull();
    expect(cancelled).toHaveLength(opened + 1);
  });

  it('パネルが消えたときも、伝える', async () => {
    const { cancelled, unmount } = await renderPanel();
    openForm();
    const opened = cancelled.length;
    unmount();
    expect(cancelled).toHaveLength(opened + 1);
  });

  it('アセンブルの途中で閉じたら、伝えて、送らない', async () => {
    const deferred = deferredAssembler();
    const { sent, cancelled } = await renderPanel({ assembler: deferred.assembler });
    openForm();
    await submit();
    const opened = cancelled.length;
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
    expect(cancelled).toHaveLength(opened + 1);
    await deferred.finish(0);
    expect(sent).toEqual([]);
  });
});

describe('Intel HEX を出しているあいだ', () => {
  it('ボタンを押せない。理由は、パネルの案内の文', async () => {
    const { workbench } = await renderPanel();
    act(() => {
      workbench.loadHex('one.ihx', HEX_TEXT);
    });
    expect(opener().disabled).toBe(true);
    const hint = screen.getByText(/^Intel HEX を表示しています。/);
    expect(hint.textContent).toContain('Assemble・共有・「CP/M へ送る」は、アセンブリのソースのときだけ使えます');
    expect(opener().getAttribute('aria-describedby')).toBe(hint.id);
  });

  it('エディタに戻れば、押せる（案内の文は、指さない）', async () => {
    const { workbench } = await renderPanel();
    act(() => {
      workbench.loadHex('one.ihx', HEX_TEXT);
      workbench.showEditor();
    });
    expect(opener().disabled).toBe(false);
    expect(opener().hasAttribute('aria-describedby')).toBe(false);
  });

  it('開いていた欄は閉じる。エディタに戻っても、開き直さない', async () => {
    const { workbench } = await renderPanel();
    openForm();
    act(() => {
      workbench.loadHex('one.ihx', HEX_TEXT);
    });
    expect(form()).toBeNull();
    expect(opener().getAttribute('aria-expanded')).toBe('false');
    act(() => workbench.showEditor());
    expect(form()).toBeNull();
  });
});

describe('英語', () => {
  it('ボタンと欄', async () => {
    await renderPanel({ lang: 'en' });
    expect(opener().textContent).toBe('Send to CP/M…');
    const element = openForm();
    expect(element.getAttribute('aria-label')).toBe('Send to CP/M');
    expect(within(element).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Put on A: and switch to CP/M mode',
      'Cancel',
    ]);
    expect(within(element).getByText(/^Assembles the source/).textContent).toBe(
      'Assembles the source in the editor and puts it on drive A: in CP/M mode as a .COM file. The program is not loaded onto the Standard board. Switching to CP/M mode resets the Standard board and clears its history (the source is kept). Start the source with ORG 0x0100.',
    );
  });

  it.each([
    ['too-long-name', HELLO, 'Enter a name of 1 to 8 letters, digits or symbols. Spaces and < > . , ; : = ? * [ ] cannot be used.'],
    ['help', HELLO, 'DIR, TYPE, ERA, REN, HELP are built-in CP/M commands. Choose another name.'],
    ['prog', BROKEN, 'The source has assembly errors. Fix them and send again.'],
    ['prog', '; nothing\n', 'The source has no machine code.'],
    [
      'prog',
      '        RET\n',
      'The program starts at 0x0000. A CP/M program starts at 0x0100 (put ORG 0x0100 at the top of the source).',
    ],
    [
      'prog',
      '        ORG  0x0100\n        RET\n        ORG  0xD000\n        NOP\n',
      'The program reaches 0xD000. CP/M mode can use up to 0xCFFF.',
    ],
  ])('理由の文（%s）', async (name, source, text) => {
    await renderPanel({ lang: 'en', source });
    openForm();
    typeName(name);
    await submit();
    expect(problem()?.text).toBe(text);
  });
});

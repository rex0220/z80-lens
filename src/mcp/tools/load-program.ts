// z80_load_program: アセンブリか Intel HEX を読み、最新へ戻してから `Board.loadProgram`（メモリを消し、置き、
// Reset）。DIP スイッチは変えない。誤りのときは、ボードを何も変えない。

import type { ProgramImage } from '../../core';
import { parseIntelHex } from '../../loader';
import { fail, succeed } from '../errors';
import type { ToolError, ToolOutcome } from '../errors';
import { MAX_INTEL_HEX_BYTES } from '../limits';
import type { LoadProgramArgs } from '../schemas';
import type { LoadedProgramJson, Session } from '../session';
import { checkTextSize } from '../text-size';
import { assembleSource, byteCountOf, segmentsJson, symbolsJson } from './assemble';
import type { SymbolJson } from './assemble';

export type LoadProgramResultJson = LoadedProgramJson & {
  /** アセンブリのときだけ。 */
  readonly symbols?: readonly SymbolJson[];
  /** Intel HEX のときだけ: 開始番地を、開始のレコードから取ったか、いちばん小さい番地にしたか。 */
  readonly entrySource?: 'start-record' | 'lowest-address';
};

type Prepared =
  | { readonly ok: true; readonly image: ProgramImage; readonly extra: Partial<LoadProgramResultJson> }
  | { readonly ok: false; readonly error: ToolError };

async function prepare(session: Session, args: LoadProgramArgs): Promise<Prepared> {
  if (args.format === 'assembly') {
    const assembled = await assembleSource(session, args.text);
    if (!assembled.ok) {
      return assembled;
    }
    const { program } = assembled;
    return {
      ok: true,
      image: { segments: program.segments, entry: program.entry },
      extra: { symbols: symbolsJson(program) },
    };
  }
  const tooLarge = checkTextSize(args.text, MAX_INTEL_HEX_BYTES);
  if (tooLarge !== undefined) {
    return { ok: false, error: tooLarge };
  }
  const parsed = parseIntelHex(args.text);
  if (!parsed.ok) {
    return { ok: false, error: { kind: 'intel-hex-invalid', error: parsed.error } };
  }
  return { ok: true, image: parsed.program, extra: { entrySource: parsed.program.entrySource } };
}

export async function loadProgram(session: Session, args: LoadProgramArgs): Promise<ToolOutcome<LoadProgramResultJson>> {
  const prepared = await prepare(session, args);
  if (!prepared.ok) {
    return fail(prepared.error);
  }
  const { board } = session;
  const { history } = board;
  const position = history.position;
  try {
    session.seekLatest();
    board.loadProgram(prepared.image);
  } catch (error) {
    // アセンブラと読み込みが検査した形なので、ふつうは来ない。来たら、履歴の位置を戻す（ボードは変わっていない）。
    if (position <= history.length) {
      history.seek(position);
    }
    if (args.format === 'assembly') {
      const message = error instanceof Error ? error.message : String(error);
      return fail({ kind: 'assemble-failed', errors: [{ line: null, message }] });
    }
    throw error;
  }
  const segments = segmentsJson(prepared.image.segments);
  const program: LoadedProgramJson = {
    format: args.format,
    entry: prepared.image.entry,
    segments,
    byteCount: byteCountOf(segments),
  };
  session.program = program;
  return succeed({ ...program, ...prepared.extra });
}

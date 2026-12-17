// z80_assemble: アセンブルだけ（ボードは変えない）。z80_load_program も、ここでアセンブルする。

import type { AssembledProgram } from '../../assembler';
import { fail, succeed } from '../errors';
import type { ToolError, ToolOutcome } from '../errors';
import { MAX_ASSEMBLY_SOURCE_BYTES } from '../limits';
import type { AssembleArgs } from '../schemas';
import type { Session } from '../session';
import { checkTextSize } from '../text-size';

export type SegmentJson = { readonly address: number; readonly length: number };
export type SymbolJson = { readonly name: string; readonly value: number };
export type SourceLineJson = {
  readonly line: number;
  readonly address: number;
  readonly length: number;
  readonly kind: 'code' | 'data';
};

export type AssembleResultJson = {
  readonly entry: number;
  readonly segments: readonly SegmentJson[];
  readonly byteCount: number;
  readonly symbols: readonly SymbolJson[];
  readonly lines: readonly SourceLineJson[];
};

export function segmentsJson(segments: readonly { readonly address: number; readonly bytes: ArrayLike<number> }[]): SegmentJson[] {
  return segments.map((segment) => ({ address: segment.address, length: segment.bytes.length }));
}

export function byteCountOf(segments: readonly SegmentJson[]): number {
  return segments.reduce((total, segment) => total + segment.length, 0);
}

export function symbolsJson(program: AssembledProgram): SymbolJson[] {
  return Array.from(program.symbols, ([name, value]) => ({ name, value }));
}

/** ソースを、大きさを確かめてからアセンブルする。 */
export async function assembleSource(
  session: Session,
  source: string,
): Promise<{ readonly ok: true; readonly program: AssembledProgram } | { readonly ok: false; readonly error: ToolError }> {
  const tooLarge = checkTextSize(source, MAX_ASSEMBLY_SOURCE_BYTES);
  if (tooLarge !== undefined) {
    return { ok: false, error: tooLarge };
  }
  const result = await session.assembler.assemble(source);
  if (!result.ok) {
    return {
      ok: false,
      error: {
        kind: 'assemble-failed',
        errors: result.errors.map((error) => ({ line: error.line ?? null, message: error.message })),
      },
    };
  }
  return { ok: true, program: result.program };
}

export async function assemble(session: Session, args: AssembleArgs): Promise<ToolOutcome<AssembleResultJson>> {
  const assembled = await assembleSource(session, args.source);
  if (!assembled.ok) {
    return fail(assembled.error);
  }
  const { program } = assembled;
  const segments = segmentsJson(program.segments);
  return succeed({
    entry: program.entry,
    segments,
    byteCount: byteCountOf(segments),
    symbols: symbolsJson(program),
    lines: program.sourceMap.entries.map(({ line, address, length, kind }) => ({ line, address, length, kind })),
  });
}

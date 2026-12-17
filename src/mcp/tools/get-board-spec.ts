// z80_get_board_spec: ボードの仕様（決まった中身）。

import { succeed } from '../errors';
import type { ToolOutcome } from '../errors';
import type { JsonObject } from '../json';
import { BOARD_SPEC } from '../spec';

export function getBoardSpec(): Promise<ToolOutcome<JsonObject>> {
  return Promise.resolve(succeed(BOARD_SPEC));
}

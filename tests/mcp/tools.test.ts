// MCP のツールの一覧（docs/architecture.md S2c2-5 (f)）: 要件の 10 のツール、英語の説明、引数の形。

import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import { TOOL_DEFINITIONS } from '../../src/mcp/tools';

/** 要件（docs/requirements.md の Stage 2c-2「提供ツール」）の順。 */
const REQUIRED_TOOLS = [
  'z80_get_board_spec',
  'z80_assemble',
  'z80_load_program',
  'z80_reset',
  'z80_step',
  'z80_run',
  'z80_get_state',
  'z80_input',
  'z80_history',
  'z80_build_share_url',
];

describe('TOOL_DEFINITIONS', () => {
  it('lists the ten required tools in order', () => {
    expect(TOOL_DEFINITIONS.map((tool) => tool.name)).toEqual(REQUIRED_TOOLS);
  });

  it('describes each tool and argument in English', () => {
    for (const tool of TOOL_DEFINITIONS) {
      const text = JSON.stringify([tool.title, tool.description, z.toJSONSchema(tool.inputSchema)]);
      expect(text, tool.name).toMatch(/^[\x20-\x7E]*$/);
      expect(tool.title.length, tool.name).toBeGreaterThan(0);
      expect(tool.description.length, tool.name).toBeGreaterThan(40);
    }
  });

  it('marks the read-only tools', () => {
    const readOnly = TOOL_DEFINITIONS.filter((tool) => tool.annotations.readOnlyHint).map((tool) => tool.name);
    expect(readOnly).toEqual(['z80_get_board_spec', 'z80_assemble', 'z80_get_state', 'z80_build_share_url']);
    expect(TOOL_DEFINITIONS.every((tool) => !tool.annotations.openWorldHint)).toBe(true);
  });
});

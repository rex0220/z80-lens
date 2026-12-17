[English](./README.md) | [日本語](./README.ja.md)

# Z80 Lens

> See inside every instruction.

Z80 Lens is a Z80 CPU simulator and virtual single-board computer that runs in the browser. It is written in TypeScript. You write Z80 assembly, assemble it, and run it one instruction at a time or at 4 MHz, while you watch the registers, flags, memory and stack change. You can also step back through what has run.

Everything runs in the browser. There is no server.

**Demo:** <https://rex0220.github.io/z80-lens/>

## Features

- **Z80 CPU core**
  - All documented instructions, including the `CB`, `DD`, `ED`, `FD`, `DDCB` and `FDCB` prefixes, the shadow registers, and interrupts (`IM 0/1/2`, NMI).
  - Passes all 67 tests of ZEXDOC (the instruction set exerciser that checks the documented flags).
  - The core is plain TypeScript with no DOM, and runs headless under Node.js.
- **See inside**
  - Registers in hex, decimal and binary, with the ones that changed highlighted. Flags `S Z H P/V N C`.
  - Memory dump that follows memory accesses. Stack view. Disassembly linked to the lines of your source.
  - Breakpoints.
  - Watchpoints (up to 16): stop right after an instruction reads or writes memory (an address or a range), uses an I/O port, or when an interrupt is accepted. The status line says what was accessed and by which instruction. **Watch writes** in the memory dump adds one in a click.
  - **Instruction explanation**: after each Step (and after Step Back, the slider or a search), a band explains the instruction that ran: what it does, the actual values (`A(0xFF) + B(0x01) → A = 0x00`), why each flag was set, and the T-states.
  - **Data flow diagram** (open it from the band): the parts of the CPU (registers, ALU, flags, PC, SP, control unit) next to ROM, RAM and the I/O ports, with arrows for the values that moved. While the program runs fast, the band waits until you stop it; at 10 instructions per second or slower, it explains as it runs.
- **Time travel**
  - Step Back, and a slider to jump to any point in the history (up to 10,000 instructions).
  - **Search** the history: jump to the previous or next step where the PC reaches an address or source line, memory is read or written, an I/O port is used, an interrupt is accepted, or a register or flag changes.
- **Virtual board**

  | Part | Address / port |
  | :--- | :--- |
  | ROM / RAM | ROM `0x0000`–`0x3FFF` (write-protected), RAM `0x4000`–`0xFFFF` |
  | UART | ports `0x00` (data) and `0x01` (status / control). Receive FIFO, Break, receive interrupt |
  | 8 LEDs | port `0x10` |
  | DIP switches | port `0x11` |
  | 7-segment LED (4 digits) | ports `0x12`–`0x15` (`0x12` is the leftmost digit) |
  | 8 keys | port `0x20` (a bit is 1 while that key is held: Up, Down, Left, Right, A, B, C, D) |
  | Screen (128 × 64 dots) | RAM `0xF000`–`0xF3FF` (1 bit per dot; bit 7 of a byte is its leftmost dot) |

- **Screen and keys**: the **Screen and keys** panel shows RAM `0xF000`–`0xF3FF` as a 128 × 64 dot screen, with 8 buttons for the keys. A program draws by writing to that RAM, so going back through the history rewinds the screen too. The panel is closed at first and remembers whether you left it open; choosing the sample game opens it.
- **Speed**: 1 to 10,000 instructions per second, 4 MHz (4,000,000 T-states per second), or Max.
- **Assembler**: [ASM80](https://github.com/asm80/asm80-core) (`@asm80/core`). Errors are listed with their line numbers.
- **Samples**: 10 small programs (LEDs, flags, stack, shadow registers, UART, 7-segment, interrupts, and a small game for the screen and keys) and **Palo Alto Tiny BASIC 2.0**. BASIC runs as Z80 machine code on the simulated CPU; type `PRINT 1+2` in the terminal.
- **Share a link**: **Copy URL** copies a link that opens your current source. An unchanged sample is shared by its name.
- **Intel HEX and C**: load an Intel HEX file (`.ihx` / `.hex`), for example a C program built with SDCC and the board support package in [`bsp/sdcc/`](./bsp/sdcc/).
- **English and Japanese** (the `EN` / `JA` toggle in the header).

## Keyboard shortcuts

| Where | Key | Action |
| :--- | :--- | :--- |
| Source editor | <kbd>F9</kbd> | Toggle a breakpoint on the current line (clicking a line number does the same) |
| Source editor | <kbd>Ctrl</kbd>+<kbd>Enter</kbd> (<kbd>⌘</kbd>+<kbd>Enter</kbd> on macOS) | Assemble |
| Source editor | <kbd>Tab</kbd> | Insert spaces up to the next tab stop |
| UART terminal | <kbd>Ctrl</kbd>+<kbd>C</kbd> | Send a Break |
| UART terminal | <kbd>Enter</kbd> | Send CR, LF or CR+LF (the **Enter key** setting) |
| UART terminal | <kbd>Backspace</kbd> | Send BS (`0x08`) |
| Screen and keys panel | <kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> | Hold the Up, Down, Left and Right keys of the board (only while the panel has the focus) |
| Screen and keys panel | <kbd>Z</kbd> <kbd>X</kbd> <kbd>C</kbd> <kbd>V</kbd> | Hold the A, B, C and D keys of the board |
| Screen and keys panel | <kbd>Space</kbd> or <kbd>Enter</kbd> on a key button | Hold that key of the board |
| History search | <kbd>Enter</kbd> | Find previous |
| Copy URL result | <kbd>Escape</kbd> | Close ("Copied" goes away by itself) |

## URL parameters

| Parameter | Example | Meaning |
| :--- | :--- | :--- |
| `lang` | `?lang=en` | Language (`en` or `ja`) |
| `sample` | `?sample=tiny-basic` | Open a sample by its id |
| `code` | `#code=1.…` | Open a shared source (made by **Copy URL**). It goes after `#`, so it is not sent to the server |

- `code` wins over `sample`. `?code=` is also read.
- A shared source opens in the editor but is not assembled: press **Assemble** to load it onto the board. A sample (`sample`) opens loaded on the board. Nothing runs until you press **Run**.
- If a link cannot be read when the page opens, a notice says why and a sample opens instead.
- A shared source can be up to 256 KiB (UTF-8).
- In a tab that already has Z80 Lens open, pasting a link that differs only after `#` (`#code=`) puts the source in the editor without a reload. If that would discard your edits, it asks first; if the link cannot be read, the editor is left unchanged. A link that also differs before `#` reloads the page and your edits are lost, so open it in a new tab.

## Assembler notes

Z80 Lens reads the bytes that ASM80 produces back through the CPU's instruction table, and reports a line as an error if they do not match the source. So some ways of writing are errors, mostly ones that ASM80 would otherwise turn into different bytes without a warning:

| Write | Not |
| :--- | :--- |
| `BIT 7,A` (a bit number in decimal, 0–7) | `BIT 0x07,A`, `BIT 1+1,A`, `BIT 8,A` |
| `DB 3 DUP (1)`, `DW 2 DUP (0x1234)` (`DUP` only as the whole operand list of `DB` / `DW`) | `DB 5,2 DUP (3)`, `DUP` in an instruction or in a macro argument |
| `RST 38h`, `IM 2` (a number) | `RST 7*8`, `IM 1+1` |
| `JP 0x1234` (no parentheses around a value) | `JP (0x1234)`, `CALL (0x1234)`, `JR (L1)` |
| `IN A,(3)`, `OUT (3),A` | `IN A,3`, `OUT 3,A` |

Unbalanced parentheses (`LD A,(`), an empty index offset (`LD A,(IX+)`), and a constant named like a register inside parentheses with spaces (`HL EQU 42`, then `LD A,( HL )`) are errors too. The messages are in English and say what ASM80 produced, for example `Operands not understood (the assembler produced SRL A)`.

## Intel HEX and C (SDCC)

Besides assembly source, Z80 Lens loads Intel HEX files (`.ihx`, `.hex`). Press **Open Intel HEX…** in the header and choose a file, or drop the file onto the page.

- The bytes are written to the board as they are (ROM too, like burning a ROM). The program starts at the start address in the file, or at the lowest address if the file has none.
- The source panel shows the file read-only, with line numbers. While it is shown, **Assemble** and **Copy URL** are off. **Back to editing the source** brings back your assembly source, which is kept. The disassembly, address breakpoints, watchpoints, the history and the explanation work as usual; breakpoints on source lines and history search by source line do not.
- Records `00` (data) and `01` (end of file) are read, `02` and `04` only with the value 0, and `03` and `05` as the start address. Addresses above `0xFFFF`, an address written twice, a wrong checksum and a missing end-of-file record are errors: a notice gives the line number, and the board is left unchanged.
- Files up to 1 MiB. Symbol files (`.map`, `.noi`) are not read.

[`bsp/sdcc/`](./bsp/sdcc/) is a minimal board support package for writing programs in C with SDCC 4.2 or later: startup code, a header with the ports, functions for the UART, LEDs, DIP switches, 7-segment display, keys and screen, and three examples with their built `.ihx` files.

```sh
cd bsp/sdcc
make
```

## Local development

Requires Node.js 22.x from 22.12.0, or 24.0.0 or later.

```sh
npm ci
npm run dev          # development server
npm run typecheck    # TypeScript (app, UI and tests)
npm run lint         # oxlint
npm run test         # Vitest
npm run test:zexdoc  # ZEXDOC (takes several minutes)
npm run build        # build into dist/
npm run check:dist   # check dist/ (no GPL test files, required files present)
```

To build for a sub-path, such as GitHub Pages:

```sh
VITE_BASE_PATH=/z80-lens/ npm run build
node scripts/check-dist.mjs dist --base /z80-lens/
```

## Local MCP server

Z80 Lens also runs as a local MCP server, so that an AI client such as Claude Code can assemble, load and run programs on the same virtual board and read its state. It talks over standard input and output only (it opens no network port), keeps one board per process, and reads or writes no files. It is not published to npm: build it from this repository (Node.js as above) and run it with `node`.

```sh
npm ci
npm run build:mcp    # build into dist-mcp/ (run it again after updating the repository)
node dist-mcp/z80-lens-mcp.mjs
```

Register the built file with your client by its full path. With Claude Code:

```sh
claude mcp add z80-lens -- node /path/to/z80-lens/dist-mcp/z80-lens-mcp.mjs
```

With Claude Desktop, in `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "z80-lens": {
      "command": "node",
      "args": ["/path/to/z80-lens/dist-mcp/z80-lens-mcp.mjs"]
    }
  }
}
```

`npm run mcp` starts the same file, but `npm run` first prints a header line to standard output, which breaks the JSON-RPC messages. If you start it through npm, use `npm run --silent mcp` in the repository folder.

| Tool | What it does |
| :--- | :--- |
| `z80_get_board_spec` | Memory map, I/O ports, UART, keys, screen, limits, error kinds and the assembler notes. Call it first |
| `z80_assemble` | Assemble source without touching the board |
| `z80_load_program` | Put assembly source or Intel HEX text on the board, then reset |
| `z80_reset` | Reset the CPU and devices (memory, DIP switches and keys stay) |
| `z80_step` | Run 1 to 1,000 steps, with the explanation of each step (about 1–2 KB of JSON per step) |
| `z80_run` | Run up to 10,000,000 steps; stops at HALT, breakpoints and watchpoints |
| `z80_get_state` | Registers, flags, devices, history position, totals and memory (the screen is RAM `0xF000`–`0xF3FF`) |
| `z80_input` | Send text or Break to the UART, set the DIP switches, set the held keys |
| `z80_history` | Move through the history (back, forward, seek, latest, find) and explain a step |
| `z80_build_share_url` | Make a `#code=` URL that opens the source in the web app |

Results are JSON, in the text and in `structuredContent`. A call that the tool refuses has `isError` set and returns `{"error": {"kind": ...}}` in the same two places; `z80_get_board_spec` lists the kinds. Arguments that do not match the tool's input schema (type, range, a missing argument) come back with `isError` and an English message only, without `structuredContent`.

## License

| What | License |
| :--- | :--- |
| Z80 Lens itself | MIT ([`LICENSE`](./LICENSE)) |
| Palo Alto Tiny BASIC 2.0 (`src/roms/basic/`) | The original notice is "@COPYLEFT ALL WRONGS RESERVED". It is based on `tiny2.a80` in [maly/arduino8080basic](https://github.com/maly/arduino8080basic), which is under the MIT License (Copyright (c) 2017 Martin Malý). Where it comes from, what was changed and the license text are kept in the comment at the top of the source, which is included in the build |
| ZEXDOC (`tests/fixtures/zexdoc/`) | GPL v2 or later (Frank D. Cringle). Used only by the tests. It is **not** included in `dist/`; `npm run check:dist` checks this |
| Bundled libraries (React, CodeMirror, `@asm80/core` and others) | Their licenses are written to `dist/third-party-licenses.md` by `npm run build` |
| Libraries built into the MCP server | Listed below. `npm run build:mcp` writes their licenses to `dist-mcp/third-party-licenses.md` |

Libraries built into the MCP server (`dist-mcp/z80-lens-mcp.mjs`):

| Package | Version | License |
| :--- | :--- | :--- |
| `@asm80/core` | 1.3.0 | MIT |
| `@modelcontextprotocol/core` | 2.5.0 | Apache-2.0 |
| `@modelcontextprotocol/server` | 2.5.0 | Apache-2.0 |
| `@opentelemetry/api` | 1.9.1 | Apache-2.0 |
| `zod` | 4.6.7 | MIT |

Packages compiled into the files of `@modelcontextprotocol/server`. That package does not include their license texts; see each repository:

| Package | Version | License | Repository |
| :--- | :--- | :--- | :--- |
| `ajv` | 8.18.0 | MIT | <https://github.com/ajv-validator/ajv> |
| `ajv-formats` | 3.0.1 | MIT | <https://github.com/ajv-validator/ajv-formats> |
| `content-type` | 1.0.5 | MIT | <https://github.com/jshttp/content-type> |
| `fast-deep-equal` | 3.1.3 | MIT | <https://github.com/epoberezkin/fast-deep-equal> |
| `fast-uri` | 3.1.9 | BSD-3-Clause | <https://github.com/fastify/fast-uri> |
| `json-schema-traverse` | 1.0.0 | MIT | <https://github.com/epoberezkin/json-schema-traverse> |

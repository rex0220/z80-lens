[English](./README.md) | [日本語](./README.ja.md)

# Z80 Lens

> See inside every instruction.

Z80 Lens is a Z80 CPU simulator and virtual single-board computer that runs in the browser. It is written in TypeScript. You write Z80 assembly, assemble it, and run it one instruction at a time or at 4 MHz, while you watch the registers, flags, memory and stack change. You can also step back through what has run.

Everything runs in the browser. There is no server.

**Demo:** <https://rex0220.github.io/z80-lens/>

https://github.com/user-attachments/assets/210562a1-88ce-4052-abf1-112a96944cb0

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
  - Step Back, and a slider to jump to any point in the history (up to 10,000 instructions; 500,000 in LrexOS mode).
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
- **CP/M mode**: the **Standard** / **CP/M** switch in the header turns the board into a CP/M machine with 64 KB of RAM and two virtual floppy disk drives, and starts **Z80 Lens DOS**, a small CP/M 2.2 compatible system written for this project ([`os/cpm/`](./os/cpm/)). At the `A>` prompt, type `HELP` to see the commands, or `DIR`. **Send to CP/M…** in the Source panel puts the program in the editor on a disk as a `.COM` file. See **CP/M mode** below.
- **LrexOS mode**: **LrexOS** in the header starts **LrexOS**, a small Unix-like OS with a shell, redirection and pipes, on a board with 64 KB of RAM. Its files are kept by Z80 Lens in the page (HostFS): the **Files** panel lists them, puts files from your computer in, and exports all the files to one file and imports them back. See **LrexOS mode** below.
- **One-screen layout**: in a window at least 1280 px wide and 800 px high, everything fits in one screen and the page does not scroll. The run controls, the instruction explanation, and the flags and registers are always in view; the other panels (Source, Disassembly, UART terminal, Memory, Stack and so on) are switched with tabs. From 1536 px wide there are three columns: the disassembly is always in view too, and Stack and Devices are switched in an area of their own. A window less than 1280 px wide or less than 800 px high keeps the layout where the panels are stacked and the page scrolls, with the run controls staying at the top. With **Layout** in the header you can choose another arrangement: **CPU learning** puts the code, the instruction explanation, and the flags and registers side by side (from 1536 px wide; the data-flow diagram in the explanation stays open or closed as it was); **OS** (CP/M and LrexOS modes) gives most of the screen to the UART terminal, with the disk (CP/M) or the Files panel (LrexOS) next to it (from 1440 px wide); **Stacked** always stacks the panels. The choice is remembered for each mode. When the window is too small for the chosen layout, the panels are stacked and a note next to **Layout** says so. The sizes are for the browser's default font size (16 px).
- **Built-in help**: `?` at the right end of the header opens a help dialog: numbered steps to get started in the current mode, what each panel shows, how to go back, stop and find, what is lost and how to keep it, and the keyboard shortcuts. A running program keeps running behind it. Close it to try a step, and open it again to read on from the same place.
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
| UART terminal (LrexOS mode) | <kbd>Ctrl</kbd>+<kbd>D</kbd> | Send `0x04` (end of input) |
| Files panel, confirmation | <kbd>Escape</kbd> | Cancel |
| Screen and keys panel | <kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> | Hold the Up, Down, Left and Right keys of the board (only while the panel has the focus) |
| Screen and keys panel | <kbd>Z</kbd> <kbd>X</kbd> <kbd>C</kbd> <kbd>V</kbd> | Hold the A, B, C and D keys of the board |
| Screen and keys panel | <kbd>Space</kbd> or <kbd>Enter</kbd> on a key button | Hold that key of the board |
| History search | <kbd>Enter</kbd> | Find previous |
| Copy URL result | <kbd>Escape</kbd> | Close ("Copied" goes away by itself) |
| Help dialog | <kbd>←</kbd> <kbd>→</kbd> <kbd>Home</kbd> <kbd>End</kbd> | Switch tabs (only while a tab has the focus) |
| Help dialog | <kbd>Escape</kbd> | Close |

## URL parameters

| Parameter | Example | Meaning |
| :--- | :--- | :--- |
| `lang` | `?lang=en` | Language (`en` or `ja`) |
| `sample` | `?sample=tiny-basic` | Open a sample by its id |
| `code` | `#code=1.…` | Open a shared source (made by **Copy URL**). It goes after `#`, so it is not sent to the server |
| `mode` | `?mode=cpm` | Start in CP/M mode (`cpm`) or LrexOS mode (`lrexos`) |

- `code` wins over `sample`. `?code=` is also read.
- A shared source opens in the editor but is not assembled: press **Assemble** to load it onto the board. If you press **Run** or **Step** first, a notice tells you that the source is not on the board yet. A sample (`sample`) opens loaded on the board. Opening a link never runs anything.
- If a link cannot be read when the page opens, a notice says why and a sample opens instead.
- A shared source can be up to 256 KiB (UTF-8).
- `mode` is not used when the link also has `code` or `sample`: they open in Standard mode, and a notice says that `mode` was not used. A value that is not known opens Standard mode with a notice. The mode is not written to the URL, and the browser does not remember it.
- In a tab that already has Z80 Lens open, pasting a link that differs only after `#` (`#code=`) puts the source in the editor without a reload. If that would discard your edits, it asks first; if the link cannot be read, the editor is left unchanged. A link that also differs before `#` reloads the page and your edits are lost, so open it in a new tab.

## Assembler notes

Z80 Lens reads the bytes that ASM80 produces back through the CPU's instruction table, and reports a line as an error if they do not match the source. It also reports a number that ASM80 would read as a different value. So some ways of writing are errors, mostly ones that ASM80 would otherwise turn into different bytes without a warning:

| Write | Not |
| :--- | :--- |
| `LD A,1010B`, `LD A,%1010` (binary), `LD A,17Q` (octal) | `LD A,0b1010`, `LD A,0o17`, `LD A,12B`, `LD A,1.5` |
| `BIT 7,A` (a bit number in decimal, 0–7) | `BIT 0x07,A`, `BIT 1+1,A`, `BIT 8,A` |
| `DB 3 DUP (1)`, `DW 2 DUP (0x1234)` (`DUP` only as the whole operand list of `DB` / `DW`) | `DB 5,2 DUP (3)`, `DUP` in an instruction or in a macro argument |
| `RST 38h`, `IM 2` (a number) | `RST 7*8`, `IM 1+1` |
| `JP 0x1234` (no parentheses around a value) | `JP (0x1234)`, `CALL (0x1234)`, `JR (L1)` |
| `IN A,(3)`, `OUT (3),A` | `IN A,3`, `OUT 3,A` |

Unbalanced parentheses (`LD A,(`), an empty index offset (`LD A,(IX+)`), and a constant named like a register inside parentheses with spaces (`HL EQU 42`, then `LD A,( HL )`) are errors too. The messages are in English and say what ASM80 produced or how to write the line, for example `Operands not understood (the assembler produced SRL A)`.

A line where ASM80 would give a name (a label, or one set with `EQU`, `=` or `:=`) a value other than its definition is an error too, for example an `EQU` used before its line inside a `.BLOCK`. `.IFDEF` and `.IFNDEF` look only at the names defined up to that line.

## Intel HEX and C (SDCC)

Besides assembly source, Z80 Lens loads Intel HEX files (`.ihx`, `.hex`). Press **Open Intel HEX…** in the header and choose a file, or drop the file onto the page.

- The bytes are written to the board as they are (ROM too, like burning a ROM). The program starts at the start address in the file, or at the lowest address if the file has none.
- The source panel shows the file read-only, with line numbers. While it is shown, **Assemble**, **Copy URL** and **Send to CP/M…** are off. **Back to editing the source** brings back your assembly source, which is kept. The disassembly, address breakpoints, watchpoints, the history and the explanation work as usual; breakpoints on source lines and history search by source line do not.
- Records `00` (data) and `01` (end of file) are read, `02` and `04` only with the value 0, and `03` and `05` as the start address. Addresses above `0xFFFF`, an address written twice, a wrong checksum and a missing end-of-file record are errors: a notice gives the line number, and the board is left unchanged.
- Files up to 1 MiB. Symbol files (`.map`, `.noi`) are not read.

[`bsp/sdcc/`](./bsp/sdcc/) is a minimal board support package for writing programs in C with SDCC 4.2 or later: startup code, a header with the ports, functions for the UART, LEDs, DIP switches, 7-segment display, keys and screen, and three examples with their built `.ihx` files.

```sh
cd bsp/sdcc
make
```

## CP/M mode

Press **CP/M** in the header (or open the page with `?mode=cpm`), then press **Run**. The terminal shows `A>`, the prompt of **Z80 Lens DOS**. Z80 Lens DOS is a small system that is compatible with a subset of CP/M 2.2. It was written for this project, and has no code from CP/M or from other compatible systems. Its source is in [`os/cpm/`](./os/cpm/).

| Part | Address / port |
| :--- | :--- |
| RAM | `0x0000`–`0xFFFF` (there is no ROM). Programs are loaded at `0x0100`; the system is at `0xD000` and above |
| UART (the console) | ports `0x00` and `0x01`, as in Standard mode |
| Disk drives A: and B: | ports `0x30` (drive), `0x31` (track), `0x32` (sector), `0x33` (command / status) and `0x34` (data) |
| LEDs, DIP switches, 7-segment LED | the same ports as in Standard mode |

- **Commands**: `DIR`, `TYPE`, `ERA`, `REN`, `HELP` (shows this list of commands), `A:` and `B:`, and the name of a `.COM` file to run it. Disk A: starts with `HELLO.COM` and `COPY.COM` (both written in C), `LED.COM`, `DIP.COM` and `SEG7.COM` (they use the LEDs, the DIP switches and the 7-segment LED until you press Enter or any other key), the assembly source of those three (`LED.ASM`, `DIP.ASM`, `SEG7.ASM`) and `README.TXT`. Disk B: starts blank. Try `LED`, `TYPE README.TXT`, or `COPY README.TXT B:COPY.TXT` and then `DIR B:`.
- **Disks panel**: for each drive, it lists the files and the free space, and has the buttons **Open image…**, **Save image**, **Add file…**, **Make blank** and (for A:) **Restore initial disk**. A disk image (`.img` / `.dsk`) is 256,256 bytes: 77 tracks of 26 sectors of 128 bytes, the standard 8-inch single-density CP/M format. A file that you add gets a name of up to 8 + 3 characters in capital letters. Each file in the list has a **Save** button, which downloads that one file as it is on the disk: the size is a multiple of 128 bytes. In a file that you added, the rest of the last record is `0x1A` padding; what a CP/M program wrote comes out as the program wrote it. Saving a file does not change the disk or the **Modified** mark.
- **Disks are kept only in the page.** A drive whose disk has changed is marked **Modified**; save the image to keep it. The mark goes away as soon as the download starts; if you cancel the download, save the image again. Z80 Lens asks before it replaces a modified disk and before it goes back to Standard mode, and the browser asks before the page is closed or reloaded. The buttons of the Disks panel also work while the system is running. If you replace a disk or add a file while a program is writing to that disk, what is on the disk can be damaged, as when a real disk is pulled out while it is being written. This is also true while the program is paused, or run one step at a time, in the middle of writing a file.
- **See inside, as in Standard mode**: Step, Step Back, the history, watchpoints, the explanation and the diagram all work. You can follow a BDOS call (`CALL 0x0005`), or watch a sector arrive one byte at a time through port `0x34`. The explanation of a `CALL 0x0005` names the function from the value in `C`, for example `BDOS 9: Print String`. Going back through the history rewinds the CPU, the memory and the registers of the disk device, but not what is on the disks. At a past position, the buttons that change a disk and **Save image** are off; the **Save** button of a file still works.
- **Write a CP/M program in the editor**: in Standard mode, write a program that starts with `ORG 0x0100`, press **Send to CP/M…** in the Source panel, choose a name (`PROG` at first) and press **Put on A: and switch to CP/M mode**. Z80 Lens assembles the source in the editor, puts it on disk A: as `PROG.COM`, and switches to CP/M mode. The program is not loaded onto the Standard board, but going into CP/M mode resets that board and clears its history, as always (the source stays in the editor). Closing the form while CP/M mode is still loading cancels the switch. Then press **Run** and type `PROG`: execution stops at the first instruction of the program (a breakpoint is set at `0x0100`), so you can step through it from the start. The program is not counted as a change of the disk, and **Restore initial disk** removes it. A source that does not start at `0x0100`, or that goes past `0xCFFF`, is refused with the reason. Space in the middle of the source (a `DS` without a fill value, or a second `ORG`) becomes `0x00` in the file. The names of the built-in commands cannot be used.
- **Standard mode only**: the editor, **Assemble**, **Copy URL**, the samples and Intel HEX. Choosing a sample, or pasting a `#code=` link, asks whether to switch to Standard mode. Going into CP/M mode resets the Standard board; the source in the editor is kept.
- The speed starts at 4 MHz. **Reset** starts the system again (a cold boot) and leaves the disks as they are.
- To write your own program in C and put it on a disk, see [`os/cpm/`](./os/cpm/).

```sh
cd os/cpm
make
```

The smallest program to send from the editor prints one line with BDOS function 9 and returns to the prompt:

```asm
BDOS    EQU  0x0005
        ORG  0x0100
        LD   DE,TEXT
        LD   C,9             ; BDOS 9: Print String
        CALL BDOS
        RET
TEXT:   DB   "Hello from the editor!",0x0D,0x0A,"$"
```

## LrexOS mode

Press **LrexOS** in the header (or open the page with `?mode=lrexos`), then press **Run**. The terminal shows `LrexOS v1.0.0` and the prompt `lrex:/$`. Type `help` to see the commands, or `ls -1 /bin`. Four small samples are ready to try: `led` counts up on the LEDs until you press <kbd>Ctrl</kbd>+<kbd>C</kbd>, `guess` finds the number you are thinking of (0–255) in 8 questions, `memo buy milk` adds a line to `/home/memo.txt` (`memo` alone shows the notes), and `primes 1000 | wc` counts the prime numbers up to 1000. LrexOS is a small Unix-like OS, written in C (SDCC), with a shell that has redirection (`>`) and pipes (`|`). It is a separate project under the MIT License: its source and its manual (in Japanese) are in the [LrexOS repository](https://github.com/rex0220/lrexos). The built files that Z80 Lens uses, and the version and commit they were built from, are in [`os/lrexos/`](./os/lrexos/).

| Part | Address / port |
| :--- | :--- |
| RAM | `0x0000`–`0xFFFF` (there is no ROM). Programs run at `0x0100`–`0x9FFF`; the OS is at `0xA000` and above. The Memory panel names these areas |
| UART (the console) | ports `0x00` and `0x01`, as in Standard mode |
| HostFS (the files) | ports `0x40`–`0x4F` |
| LEDs, DIP switches, 7-segment LED | the same ports as in Standard mode |

- **The terminal**: **Break** (<kbd>Ctrl</kbd>+<kbd>C</kbd>) stops the command that is running, or throws away the line you are typing. A program that keeps running without calling the OS does not stop: press **Reset**. <kbd>Ctrl</kbd>+<kbd>D</kbd> (or the **Ctrl+D** button next to **Break**) sends `0x04`: at the start of a line, it ends the input of a command that reads the terminal.
- **Files panel**: it lists the files of a directory: type a path and press **Open**, or press the name of a directory; **Up** goes to the parent. Each file has a **Download** button, which downloads it as it is. **Put a file…** puts a file from your computer into the directory shown (up to 1 MiB; a file with the same name is replaced). **Export** downloads all the files as one FS image (named after the image the files were imported from, or `lrexos-fs.json`). **Import…** replaces all the files with an FS image (up to 8 MiB) and loads the OS again; an image that is not valid is refused with the reason, and nothing changes. **Restore the initial FS** goes back to the files that LrexOS comes with, and loads the OS again. In both cases the OS waits at its start, as after **Reset**: press **Run** to boot it. The file system holds up to 1,024 files and directories and 4 MiB in all; a name can be up to 63 bytes, and a path up to 127 bytes.
- **Files are kept only in the page.** When a command or **Put a file…** changes the files, the panel shows **Unexported changes**: export them to keep them. The mark goes away as soon as the download starts; if you cancel the download, export again. Z80 Lens asks before **Import…** or **Restore the initial FS** replaces files with unexported changes, and before it leaves LrexOS mode. The browser may also ask before the page is closed or reloaded, but it does not always (on a phone, a page can be closed without asking).
- **Pause first**: **Put a file…**, **Import…** and **Restore the initial FS** work only while the OS is paused, and **Export** and **Download** while it is not running. The panel says why a button is off. Put files after a command has finished and the prompt is back: a pipe keeps its data in temporary files in `/tmp`, and a file put there while a pipe is paused may be overwritten or removed by the pipe when it goes on.
- **See inside, as in the other modes**: Step, Step Back, the history, watchpoints, the explanation and the diagram all work. The explanation names the HostFS ports and the area of memory, for example "OS variables and buffers". The history keeps the last 500,000 instructions. The OS keeps running while it waits for input, so at 4 MHz that is about the last second: to step back through a command, pause soon after it ends. Going back through the history does not rewind the files: at a past position the panel shows the latest files, **Export** and **Download** still work, and the buttons that change the files are off.
- **Standard mode only**: the editor, **Assemble**, **Copy URL**, the samples and Intel HEX, as in CP/M mode.
- The speed starts at 4 MHz. **Reset** loads the OS again and stops at its start (press **Run** to boot it); the files are kept, and the history is cleared. The history takes about 50 MB of memory while LrexOS mode is open, and is dropped when you leave the mode.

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

To update the built files of LrexOS in `os/lrexos/`, see [`os/lrexos/README.md`](./os/lrexos/README.md).

To build for a sub-path, such as GitHub Pages:

```sh
VITE_BASE_PATH=/z80-lens/ npm run build
node scripts/check-dist.mjs dist --base /z80-lens/
```

## Local MCP server

Z80 Lens also runs as a local MCP server, so that an AI client such as Claude Code can assemble, load and run programs on the same virtual board (the Standard board; there is no CP/M mode or LrexOS mode here) and read its state. It talks over standard input and output only (it opens no network port), keeps one board per process, and reads or writes no files. It is not published to npm: build it from this repository (Node.js as above) and run it with `node`.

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
| Z80 Lens DOS and its sample programs (`os/cpm/`) | MIT, like Z80 Lens itself. Written for this project; it has no code from CP/M or from other CP/M compatible systems |
| LrexOS (`os/lrexos/`) | MIT (Copyright (c) 2026 rex0220; [`os/lrexos/LICENSE`](./os/lrexos/LICENSE)). The site serves it as `lrexos-LICENSE.txt`, linked from the Files panel |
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

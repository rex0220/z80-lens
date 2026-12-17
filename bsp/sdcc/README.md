[English](./README.md) | [日本語](./README.ja.md)

# SDCC BSP for Z80 Lens

A minimal board support package for writing Z80 Lens programs in C with [SDCC](https://sdcc.sourceforge.net/).
Build a program into an Intel HEX file (`.ihx`) and load it into Z80 Lens.

## Requirements

- SDCC 4.2 or later (it uses the default calling convention, `__sdcccall(1)`). The `.ihx` files in `examples/` were built with SDCC 4.6.0.
- `make`
- A POSIX `awk` (the build uses `check-rom.awk` to check that the program fits in ROM)

## Build

```sh
cd bsp/sdcc
make                      # build the examples (examples/hello.ihx, counter.ihx and sketch.ihx)
make examples/mine.ihx    # build your own examples/mine.c
make clean                # remove intermediate files (keeps the .ihx files, the examples' .noi files and hand-written assembly)
```

`make` stops with an error if a program does not fit in ROM: after linking, `check-rom.awk` checks the addresses in the `.ihx` file (the linker does not).

## Load into Z80 Lens

1. Open [Z80 Lens](https://rex0220.github.io/z80-lens/).
2. Press **Open Intel HEX…** and choose the `.ihx` file, or drop the file onto the page.
3. Press Step or Run. The source panel shows the HEX file (read-only). The disassembly, address breakpoints, watchpoints, the history and the explanation work as usual.

## Memory

| Address | Contents |
| :--- | :--- |
| `0x0000` | Startup code (`crt0.s`). Up to `0x00FF` is left free, for interrupt entries later |
| `0x0100`–`0x3FFF` | ROM: code, constants and the initial values of global variables |
| `0x4000`– | RAM: global variables |
| `0xF000`–`0xF3FF` | RAM: the screen (see "Screen and keys") |
| –`0xFFFF` | RAM: the stack, growing down from the end of RAM |

The HEX file holds only ROM. Before calling `main`, the startup code clears the global variables that have no initial value, and copies the initial values from ROM to RAM.

Apart from the startup header at `0x0000` (`_HEADER`), everything in the HEX file (the code, the constants, the initial values and the startup code's `gsinit`) must fit in ROM, from `0x0100` to `0x3FFF` (16,128 bytes). The `.map` file written next to the `.ihx` shows the address of each area. Global variables grow up from `0x4000` and the stack grows down from the end of RAM; the BSP does not check that they stay apart. A stack that gets below `0xF400` overwrites the screen.

## Ports and functions

| Port | Name in `z80lens.h` | Functions and bits |
| :--- | :--- | :--- |
| `0x00` | `UART_DATA` | `putchar`, `getchar`, `uart_print` |
| `0x01` | `UART_STATUS` | Status: `UART_RX_READY`, `UART_TX_READY`, `UART_BREAK`. Control: `UART_CLEAR_RX`, `UART_CLEAR_BREAK`, `UART_RX_INTERRUPT` |
| `0x10` | `LED_PORT` | `led_write` |
| `0x11` | `DIP_PORT` | `dip_read` |
| `0x12`–`0x15` | `SEG0_PORT`–`SEG3_PORT` (left to right) | `seg_write`, `seg_hex16`, `SEG_HEX` |
| `0x20` | `KEY_PORT` | `key_read`. Bits: `KEY_UP`, `KEY_DOWN`, `KEY_LEFT`, `KEY_RIGHT`, `KEY_A`, `KEY_B`, `KEY_C`, `KEY_D` |

## Screen and keys

The screen is plain RAM: 128 × 64 dots at `0xF000`–`0xF3FF`, 16 bytes for each row. Bit 7 of a byte is its leftmost dot, and a 1 bit is a lit dot. To see it, open the **Screen and keys** panel in Z80 Lens. The keys are the 8 buttons of that panel (or the arrow keys and Z X C V while the panel has the focus); a bit of `KEY_PORT` is 1 while that key is held.

| Name in `z80lens.h` | What it is |
| :--- | :--- |
| `VRAM` | Pointer to the first byte of the screen. The dot (x, y) is the bit `0x80 >> (x & 7)` of `VRAM[y * VRAM_BYTES_PER_ROW + (x >> 3)]` |
| `VRAM_START`, `VRAM_SIZE` | Address (`0xF000`) and size in bytes (1,024) |
| `VRAM_WIDTH`, `VRAM_HEIGHT`, `VRAM_BYTES_PER_ROW` | 128, 64 and 16 |
| `vram_clear` | Clears the screen |
| `vram_plot` | `vram_plot(x, y, on)` lights one dot (or clears it when `on` is 0). Does nothing outside the screen |

`vram_clear` and `vram_plot` are in `z80lens_vram.c`. The `Makefile` links that file only into the programs listed in `VRAM_EXAMPLES`, so that the other examples' `.ihx` files stay the same. To use the functions in your own program, add it to the list: `VRAM_EXAMPLES := examples/sketch.ihx examples/mine.ihx`.

## Rules

- `main` takes no arguments. When it returns, the startup code disables interrupts and stops with `HALT`.
- Maskable interrupts stay disabled (`DI`). The BSP has no interrupt entry, and `getchar` waits by reading the UART status. To use `IM 1` interrupts, add a handler at `0x0038` to `crt0.s`, set the interrupt mode, and enable them with `EI`. `DI` does not stop an NMI: to use one, add a handler at `0x0066` that returns with `RETN`. The Z80 Lens board has nothing that raises an NMI.
- `putchar` sends `'\n'` as CR LF and every other byte as it is. Lines then start at the left edge with either newline setting of the Z80 Lens terminal (by default, LF only moves down one line). To send a byte as it is (LF alone, for example), wait until `UART_STATUS` has `UART_TX_READY` set, then write it to `UART_DATA`.
- Write hand-written assembly in `.s` files, like `crt0.s`. Git ignores `.asm` files (SDCC writes one for each C file), and `make clean` removes the ones made from C.
- The examples do not use the SDCC library (`--nostdlib`), so their `.ihx` files contain only MIT code. Your own programs may use the SDCC library (`printf` and so on, which print through `putchar`): remove `--nostdlib` from `LDFLAGS` in the `Makefile`. The SDCC library has its own license (GPL with a linking exception); check it before you distribute the result.

## Examples

| File | What it does |
| :--- | :--- |
| `examples/hello.c` | Prints a greeting on the UART, waits for one key, prints it back, and stops |
| `examples/counter.c` | Counts 16 times from the DIP switch value, showing the count on the LEDs and on the 7-segment display (4 hexadecimal digits), prints `counter: done` and stops |
| `examples/sketch.c` | Moves a dot with the arrow keys, drawing a line on the screen; the A key clears the screen. Shows the keys on the LEDs and the position of the dot on the 7-segment display. Does not stop |

Each example's `.noi` file (the linker's list of symbols) is kept with its `.ihx`: the repository's tests read the function addresses from it.

## License

MIT (the repository's [`LICENSE`](../../LICENSE)). The source files (`crt0.s`, `z80lens.h`, `z80lens.c`, `z80lens_vram.c`, `Makefile` and the examples) start with an SPDX line.

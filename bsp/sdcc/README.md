[English](./README.md) | [日本語](./README.ja.md)

# SDCC BSP for Z80 Lens

A minimal board support package for writing Z80 Lens programs in C with [SDCC](https://sdcc.sourceforge.net/).
Build a program into an Intel HEX file (`.ihx`) and load it into Z80 Lens.

## Requirements

- SDCC 4.2 or later (it uses the default calling convention, `__sdcccall(1)`). The `.ihx` files in `examples/` were built with SDCC 4.6.0.
- `make`

## Build

```sh
cd bsp/sdcc
make                      # build examples/hello.ihx and examples/counter.ihx
make examples/mine.ihx    # build your own examples/mine.c
make clean                # remove intermediate files (the .ihx files are kept)
```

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
| –`0xFFFF` | RAM: the stack, growing down from the end of RAM |

The HEX file holds only ROM. Before calling `main`, the startup code clears the global variables that have no initial value, and copies the initial values from ROM to RAM.

## Ports and functions

| Port | Name in `z80lens.h` | Functions and bits |
| :--- | :--- | :--- |
| `0x00` | `UART_DATA` | `putchar`, `getchar`, `uart_print` |
| `0x01` | `UART_STATUS` | Status: `UART_RX_READY`, `UART_TX_READY`, `UART_BREAK`. Control: `UART_CLEAR_RX`, `UART_CLEAR_BREAK`, `UART_RX_INTERRUPT` |
| `0x10` | `LED_PORT` | `led_write` |
| `0x11` | `DIP_PORT` | `dip_read` |
| `0x12`–`0x15` | `SEG0_PORT`–`SEG3_PORT` (left to right) | `seg_write`, `seg_hex16`, `SEG_HEX` |

## Rules

- `main` takes no arguments. When it returns, the startup code disables interrupts and stops with `HALT`.
- Interrupts stay disabled. The BSP has no interrupt entry, and `getchar` waits by reading the UART status. To use interrupts, add the entry to `crt0.s` (`0x0038` for `IM 1`, `0x0066` for NMI) and enable them with `EI`.
- `putchar` sends `'\n'` as CR LF and every other byte as it is. Lines then start at the left edge with either newline setting of the Z80 Lens terminal (by default, LF only moves down one line). To send a byte as it is (LF alone, for example), wait until `UART_STATUS` has `UART_TX_READY` set, then write it to `UART_DATA`.
- The examples do not use the SDCC library (`--nostdlib`), so their `.ihx` files contain only MIT code. Your own programs may use the SDCC library (`printf` and so on, which print through `putchar`): remove `--nostdlib` from `LDFLAGS` in the `Makefile`. The SDCC library has its own license (GPL with a linking exception); check it before you distribute the result.

## Examples

| File | What it does |
| :--- | :--- |
| `examples/hello.c` | Prints a greeting on the UART, waits for one key, prints it back, and stops |
| `examples/counter.c` | Counts 16 times from the DIP switch value, showing the count on the LEDs and on the 7-segment display (4 hexadecimal digits), prints `counter: done` and stops |

## License

MIT (the repository's [`LICENSE`](../../LICENSE)). The source files (`crt0.s`, `z80lens.h`, `z80lens.c`, `Makefile` and the examples) start with an SPDX line.

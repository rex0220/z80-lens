[English](./README.md) | [日本語](./README.ja.md)

# Z80 Lens DOS

A small operating system for the CP/M mode of [Z80 Lens](https://rex0220.github.io/z80-lens/). It is compatible with a subset of CP/M 2.2: programs call it in the same way (`CALL 0x0005`), and it reads and writes disks in the CP/M format.

Z80 Lens DOS was written for Z80 Lens, in C (SDCC) with a thin layer of assembly, and is under the MIT License. It has no code from CP/M or from any other CP/M compatible system. It follows only the widely documented interface: the layout of page zero, the BDOS function numbers and their arguments, the formats of the FCB and the directory, and the order of the BIOS entries.

## Requirements

You need these only to rebuild. The built files are in `build/`, and the web app uses them as they are.

- SDCC 4.2 or later (it uses the default calling convention, `__sdcccall(1)`). The files in `build/` were built with SDCC 4.6.0.
- `make`
- A POSIX `cksum`

## Build

```sh
cd os/cpm
make          # build the system (build/zlos.ihx) and the sample programs (build/hello.ihx, build/copy.ihx)
make clean    # remove intermediate files (obj/); build/ is kept
```

- No SDCC library and no SDCC startup code is linked (`--nostdlib`, `--no-std-crt0`). The C code does not use 16-bit multiplication or division from the library, or global variables with an initial value.
- `make` also writes `build/sources.cksum`, the checksums of the sources that the built files came from. `npm run test` fails if a source was changed and `make` was not run.
- After `make`, `npm run build` puts the new system into the web app. The web app reads the files in `build/`, `disk/` and `samples/`, and nothing else from this folder.
- `make` does not build the assembly samples in `samples/`. `npm run test` assembles each `.ASM` file with the assembler of Z80 Lens and compares the result with the `.ihx` file next to it. After you change a source, run `npx vitest run tests/os/samples.test.ts -u` at the top of the repository to write the `.ihx` files again.

## Files

| Path | Contents |
| :--- | :--- |
| `Makefile` | Builds everything with `sdasz80` and `sdcc` |
| `src/head.s` | The entries at `0xD000`, the cold boot, the BDOS entry (it switches to the system's stack), the BIOS, and reading and writing the ports |
| `src/bdos.c` | The BDOS: choosing the function, and the console functions |
| `src/bdos_file.c` | The BDOS: disks and files |
| `src/ccp.c` | The CCP: the prompt, the built-in commands, and loading a `.COM` file |
| `src/os.h` | Constants and declarations shared by the files above |
| `apps/com_crt0.s`, `apps/cpm.h` | Startup code and a header for `.COM` programs in C |
| `apps/hello.c`, `apps/copy.c` | The sample programs on the initial disk |
| `disk/README.TXT` | The text file on the initial disk |
| `samples/LED.ASM`, `samples/DIP.ASM`, `samples/SEG7.ASM` | The assembly samples on the initial disk. The disk has both the source and the `.COM` file |
| `samples/led.ihx`, `samples/dip.ihx`, `samples/seg7.ihx` | Built files of the assembly samples |
| `build/` | Built files: `zlos.ihx` (the system), `hello.ihx`, `copy.ihx`, their symbol lists (`.noi`) and `sources.cksum` |

## Memory

| Address | Contents |
| :--- | :--- |
| `0x0000`–`0x00FF` | Page zero. `0x0000` `JP` warm boot, `0x0003` IOBYTE (set to 0 at cold boot; the system does not use it), `0x0004` current drive, `0x0005` `JP` BDOS, `0x005C` and `0x006C` default FCBs, `0x0080` default DMA and the command tail |
| `0x0100`–`0xCFFF` | TPA (52,992 bytes). A `.COM` file is loaded at `0x0100` |
| `0xD000` | `JP` to the BDOS entry. The address at `0x0006` is `0xD000`, the top of the memory a program may use |
| `0xD003`– | The BIOS entries (17 `JP` instructions, in the order of CP/M 2.2; the first is the cold boot), then the code and constants of the BIOS, the BDOS and the CCP |
| `0xF800`–`0xFFFF` | The system's variables, the directory buffer and the system's stack (growing down from the end) |

- Z80 Lens puts the system into RAM and starts it at `0xD003`. Nothing is loaded from the reserved tracks of a disk.
- The CCP is part of the system and is outside the TPA, so a program cannot overwrite it. A warm boot does not read the disk: it sets up page zero, the stack and the DMA again, and shows the prompt.
- The system does not use interrupts.

## Commands

The prompt is `A>` or `B>`. A line is read with BDOS function 10 and changed to capital letters. A line with a character that is not ASCII (`0x80` or above) is not accepted (its first word is shown again with `?`).

| Command | What it does |
| :--- | :--- |
| `DIR [name]` | Lists files. `*` and `?` are wildcards. `No file` if there are none |
| `TYPE name` | Shows a text file (up to the first `0x1A`). Pressing a key stops it |
| `ERA name` | Erases files. `*` and `?` are wildcards. `ERA *.*` asks `ALL (Y/N)?` first |
| `REN new=old` | Renames a file. `File exists` if the new name is taken. A name with an empty name part (`.TXT`) is not accepted |
| `HELP` | Shows the list of these commands. It does not use the disk, and anything written after it is ignored. With a drive before the name (`A:HELP`), a `HELP.COM` file is called instead |
| `A:`, `B:` | Changes the current drive |
| `name [arguments]` | Loads `name.COM` at `0x0100` and calls it. A drive may be written before the name (`B:name`) |

- At the cold boot, after its name and the size of the TPA, the system shows `Type HELP for a list of commands.`
- Before calling a program, the CCP puts the first two arguments at `0x005C` and `0x006C` as FCBs, and the rest of the line at `0x0080` (its length, then the characters).
- A program ends with `RET`, `JP 0` or BDOS function 0. All three go through the warm boot.
- A `.COM` file that does not fit in the TPA, and an empty (0-byte) `.COM` file, are not called (`Bad load`). CP/M 2.2 runs the program that is still in memory again for an empty `.COM` file; Z80 Lens DOS does not. A name that is neither a command nor a `.COM` file is shown again with `?`.
- `SAVE`, `USER` and SUBMIT are not there.

## BDOS functions

Call `0x0005` with the function number in `C` and the argument in `DE`. The result is in `A` (and in `HL`, with `L` = `A`).

| Number | Function | Notes |
| :--- | :--- | :--- |
| 0 | System Reset | Warm boot |
| 1 | Console Input | Waits for a character and shows it |
| 2 | Console Output | Shows the character in `E` |
| 6 | Direct Console I/O | `E` = `0xFF`: input (0 if there is none). Other values are shown |
| 9 | Print String | From `DE` up to the character before `$` |
| 10 | Read Console Buffer | Reads a line. Backspace and Delete remove a character. CR or LF ends the line. Ctrl+C at the start of a line is a warm boot |
| 11 | Console Status | `0xFF` if a character is waiting, otherwise `0x00` |
| 12 | Return Version | `HL` = `0x0022` |
| 13 | Reset Disk System | Selects A: (and sets `0x0004` to 0), sets the DMA to `0x0080`, and forgets what it remembers about the disks. The directory of a drive is read again the next time that drive is used. The generation numbers of the disks are kept |
| 14 | Select Disk | `E` = 0 (A:) or 1 (B:) |
| 15, 16 | Open File, Close File | Closing an FCB that was not written since it was opened leaves the directory as it is |
| 17, 18 | Search First, Search Next | `?` matches any character. The directory sector is put at the DMA; `A` is 0 to 3, or `0xFF` if there is no more |
| 19 | Delete File | `?` matches any character |
| 20, 21 | Read Sequential, Write Sequential | 128 bytes at a time. A result other than 0 is the end of the file, or a full disk |
| 22, 23 | Make File, Rename File | |
| 25, 26 | Return Current Disk, Set DMA Address | |

- Any other function number does nothing and returns `A` = `0xFF`.
- Not there: random access (functions 33 to 36 and 40), user numbers (always 0), file attributes (they are not protected), IOBYTE, the list, punch and reader devices, Ctrl+S and Ctrl+P, and the other line-editing keys.
- When the Disks panel of Z80 Lens replaces a disk or adds a file, the next file function notices it (bit 7 of the disk status) and reads the directory again. The check is made when a file function starts. If the disk is replaced while a file function is in the middle of its work (for example, while Z80 Lens is paused inside it), the function goes on with what it has already read, and the new disk can be damaged.
- When a disk is replaced (or a file is added to it) after a file on it was opened, reading, writing or closing with that FCB shows `Bdos Err: Disk Changed` and does a warm boot. The block numbers in the FCB belong to the disk that was there before, so using them would damage other files on the new disk. The same message appears when a file is opened with an FCB whose drive byte is 0 (the current drive) and the FCB is then used after the current drive was changed (function 14, or function 13, which goes back to A:). The system keeps a different generation number for each drive, so the FCB is not used on the other drive. Change the current drive back before the FCB is used, or write the drive into the FCB.
- An error that should not happen (the disk device reports an error, a block that is about to be read or written has a number that is not valid (not 0, and outside the file blocks 2 to 242), or a drive that does not exist is selected) shows `Bdos Err: Bad Sector` or `Bdos Err: Select` and does a warm boot. Block number 0 means "not allocated" and is not an error: reading stops there as the end of the file, and writing allocates a new block. Only the blocks that are read or written are checked, so `DIR` and `ERA` still work on a disk that has such an entry.
- Bytes 13 and 14 of an FCB (S1 and S2 in CP/M) belong to the system (the generation of the disk when the file was opened, and a "not written yet" mark). A program must not change them after it opens the file.
- An FCB belongs to the program. The system keeps no list of open files. Writing with the FCB of a file after that file was deleted or renamed, or calling function 13 while a file is being written and not yet closed and then writing on with its FCB, can damage other files (as in CP/M 2.2).
- If you write a directory sector directly through the BIOS entries, call function 13 before you use a BDOS file function again (the BDOS remembers a directory sector and the block allocation).

## Disks

There is one disk format: the standard 8-inch, single-sided, single-density CP/M format.

| Item | Value |
| :--- | :--- |
| Size | 77 tracks × 26 sectors × 128 bytes = 256,256 bytes (an image file has no header) |
| Reserved | The first 2 tracks (not used) |
| Allocation | Units of 1 KB. 243 units, of which 2 hold the directory, so files can use 241 KB |
| Directory | 64 entries of 32 bytes. One entry covers up to 16 KB; a larger file uses more entries |
| Skew | 6 |
| Free space | `0xE5` (an image filled with `0xE5` is a blank disk) |

The numbers are the same as in the `ibm-3740` definition of cpmtools. They were checked against that definition by hand; the images have not been tried with cpmtools itself.

The disk device of the virtual board is not a real floppy disk controller. A command is done at once, and a sector goes through the data port one byte at a time (so `INIR` and `OTIR` move a sector, and every byte is in the history of Z80 Lens).

| Port | Read / write | Contents |
| :--- | :--- | :--- |
| `0x30` | R / W | Drive: 0 = A:, 1 = B: |
| `0x31` | R / W | Track: 0 to 76 |
| `0x32` | R / W | Sector: 1 to 26 |
| `0x33` | W | Command: `0x00` go to the start of the buffer, `0x01` read the sector into the buffer, `0x02` write the buffer to the sector, `0x03` clear the "disk changed" mark of the selected drive |
| `0x33` | R | Status: bit 0 = the last command failed, bit 7 = the disk in the selected drive was replaced or changed by the host |
| `0x34` | R / W | Data: the byte at the current place in the 128-byte buffer; the place moves on by one |

## Writing your own program

`apps/hello.c` is the smallest example, and `apps/copy.c` reads and writes files. A program includes `cpm.h` and calls `bdos(function, argument)`.

```sh
cd os/cpm
cp apps/hello.c apps/mine.c
make build/mine.ihx
sdobjcopy -I ihex -O binary build/mine.ihx MINE.COM
```

1. `make build/mine.ihx` builds `apps/mine.c` into an Intel HEX file that starts at `0x0100`.
2. `sdobjcopy` (it comes with SDCC) turns it into the bytes of a `.COM` file.
3. In Z80 Lens, switch to CP/M mode, press **Add file…** in the **Disks** panel and choose `MINE.COM`. Then type `MINE` (or `B:MINE`) in the terminal.

- The startup code (`apps/com_crt0.s`) puts the stack at the top of the TPA, clears the global variables, calls `main`, and does a warm boot when `main` returns.
- Global variables with an initial value do not work (the startup code does not copy the values), and there is no C library: no `printf`, and no 16-bit multiplication or division.
- The tests of this repository expect only the bundled files in `apps/` and `build/`, so keep your own files out of a commit.

### In assembly, without SDCC

A program in Z80 assembly needs no tools: write it in the editor of Z80 Lens (Standard mode) and press **Send to CP/M…** in the Source panel. Z80 Lens assembles it, puts it on disk A: as a `.COM` file with the name you choose, and switches to CP/M mode, with a breakpoint at `0x0100`.

```asm
BDOS    EQU  0x0005
        ORG  0x0100
        LD   DE,TEXT
        LD   C,9             ; BDOS 9: Print String
        CALL BDOS
        RET
TEXT:   DB   "Hello from the editor!",0x0D,0x0A,"$"
```

- The source must start at `0x0100` and end at `0xCFFF` or below. Space in the middle (a `DS` without a fill value, or a second `ORG`) is `0x00` in the file; such a `DS` at the end is not in the file. A `DS` with a fill value (`DS 3,0xAA`) puts those bytes in the file, wherever it is.
- `RET` goes back to the prompt (through a warm boot, like `JP 0`). The program starts with a small stack of the system (64 bytes); set `SP` yourself if you need more, and then end with `JP 0`.
- In the explanation of Z80 Lens, a `CALL 0x0005` shows the name of the function, as in the table above.
- The initial disk has three samples in this form: `LED.COM`, `DIP.COM` and `SEG7.COM`, with their source. To change one, press **Save** next to `LED.ASM` in the **Disks** panel, open the downloaded file in a text editor, copy all of it, paste it into the editor of Z80 Lens (Standard mode) and press **Send to CP/M…**. If you choose the name `LED`, your program takes the place of the `LED.COM` on disk A:.

### Getting a file out

Each file in the list of the **Disks** panel has a **Save** button. It downloads that one file as it is on the disk. CP/M keeps the size of a file in records of 128 bytes, so the downloaded file is a multiple of 128 bytes. A file that the site put on the disk (the initial disk, **Add file…**, **Send to CP/M…**) has the rest of its last record filled with `0x1A` (`TYPE` stops at the first `0x1A`); when its length is a multiple of 128, there is no padding. The `.ASM` files of the initial disk are filled with spaces instead, because the assembler of Z80 Lens does not accept `0x1A`; delete the `0x1A` at the end of any other source before you paste it. What a program wrote with BDOS 21 comes out as the program wrote it, whatever the program left after its data.

The list shows each name as it is in the directory. The BDOS does not change the name in an FCB, so a program can make a file with small letters in its name. The CCP makes what you type capital letters, so a command cannot name such a file (`TYPE out.txt` looks for `OUT.TXT`). `DIR` still lists it, and a wildcard still matches it: `ERA *.*` erases it too. **Save** gets it.

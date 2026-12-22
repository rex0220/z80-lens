Z80 Lens DOS
============
A small CP/M 2.2 compatible system, written for Z80 Lens.

Commands
  DIR [name]       list files (* and ? are wildcards)
  TYPE name        show a text file
  ERA name         erase files
  REN new=old      rename a file
  A:  B:           change the drive
  name [args]      run name.COM (try DIR *.COM)
  HELP             show this list

Programs on this disk
  HELLO [text]     a tiny C program
  COPY src dst     copy a file
  LED              count up on the LEDs
  DIP              copy the DIP switches to the LEDs
  SEG7             show 0 to F on the 7-segment LED
Press Enter to stop LED, DIP or SEG7. TYPE LED.ASM shows
the source of LED (see also DIP.ASM and SEG7.ASM).

Try:  COPY README.TXT B:COPY.TXT   then   DIR B:

Use the disk panel to put your own files on a disk
and to save a disk image.

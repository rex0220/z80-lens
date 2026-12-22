// 使い方の案内の文（英語。docs/architecture.md HL-4）。形と、文の中の印は help.ts。

import type { HelpTexts } from './help';

export const helpEn: HelpTexts = {
  open: 'Help',
  titles: {
    standard: 'Help (Standard mode)',
    cpm: 'Help (CP/M mode)',
    lrexos: 'Help (LrexOS mode)',
  },
  close: 'Close',
  tabList: 'Help topics',
  tabs: {
    start: 'Getting started',
    screen: 'The screen',
    time: 'Go back, stop, find',
    modes: 'Modes and saving',
    keys: 'Keys',
  },
  links: {
    readme: 'More details (README)',
    manual: 'LrexOS manual (in Japanese)',
    newTab: '(opens in a new tab)',
  },

  start: {
    intro: {
      standard:
        'Watch the Z80 CPU work, one instruction at a time. The board usually starts with the LED counter sample. Try these steps in order.',
      cpm:
        'CP/M is an operating system from the 1970s that you use by typing. Here, a small CP/M 2.2 compatible system runs on the Z80. Each time you close this help, click the terminal before you type.',
      lrexos:
        'LrexOS is a small Unix-like operating system that runs on the Z80. You type commands to run programs and make files. Each time you close this help, click the terminal before you type.',
    },
    steps: {
      standard: [
        { action: 'Press [Step]', result: 'One instruction runs. [Instruction explanation] says what it did.' },
        {
          action: 'Press [Step] a few more times',
          result:
            'The [Registers] and [Flags] that changed are colored. In [Disassembly], a mark shows the instruction that runs next.',
        },
        {
          action: 'Press [Step Back]',
          result: 'You go back one instruction. Registers and memory return to their values at that time.',
        },
        {
          action: 'Press [Run]',
          result:
            'The program keeps running. The [LED] panel (under the [Devices] tab, if there is one) counts in binary. [Speed] sets the speed.',
        },
        {
          action: 'Press [Pause]',
          result: 'It stops. From there you can use [Step] and [Step Back] again, one instruction at a time.',
        },
        {
          action: 'Choose another program in [Sample]',
          result: 'Press [Step] or [Run] to try it from the beginning. If your changes to the source would be lost, you are asked first.',
        },
        {
          action: 'Change the [Source] and press [Assemble]',
          result:
            'Your program is loaded. If there is a mistake, you see the line number and the reason, and the board stays as it was.',
        },
      ],
      cpm: [
        { action: 'Press [Run]', result: 'The system starts, and `A>` appears in the [UART terminal].' },
        { action: 'Click the terminal, type `HELP` and press {Enter}', result: 'You see the list of commands.' },
        {
          action: 'Type `DIR` and press {Enter}',
          result: 'You see the files on disk A:. A file marked `COM` is a program. Type its name to run it.',
        },
        {
          action: 'Type `LED` and press {Enter}',
          result: 'The [LED] panel (under the [Devices] tab, if there is one) counts. To stop, go back to the terminal, click it and press {Enter} again. You return to `A>`.',
        },
        {
          action: 'Press [Pause], then press [Step] a few times',
          result:
            'The system runs one instruction at a time, and [Instruction explanation] describes each. [Step Back] goes back. [Run] continues.',
        },
      ],
      lrexos: [
        { action: 'Press [Run]', result: 'The system starts, and `lrex:/$` appears in the [UART terminal].' },
        { action: 'Click the terminal, type `help` and press {Enter}', result: 'You see the list of commands.' },
        {
          action: 'Type `ls -1 /bin` and press {Enter}',
          result:
            'You see the programs you can run by name, one per line. `led`, `guess`, `memo` and `primes` are samples to try.',
        },
        {
          action: 'Think of a number from 0 to 255, type `guess` and press {Enter}',
          result: 'Answer 8 questions with `y` or `n`, and it finds your number.',
        },
        {
          action: 'Make a file (if a file with the same name already exists, its contents are lost, so use another name): type `echo Hello > /home/hello.txt` and press {Enter}, then type `cat /home/hello.txt` and press {Enter}',
          result:
            'The first command makes a file, and the second shows its text, `Hello`. You also find the file in the [Files] panel, under `home`.',
        },
        {
          action: 'Press [Pause], then press [Export] in [Files]',
          result: 'All the files are downloaded to your computer as one file. Next time, bring them back with [Import…].',
        },
      ],
    },
    notes: [
      'Close this help to try a step. When you open it again, you can read on from the same place.',
      'Depending on the [Layout], some panels are behind tabs. If you cannot find a panel, click the tab with its name.',
      'To see how to start another mode, switch with [Standard], [CP/M] or [LrexOS] at the top of the page, then open this help.',
    ],
  },

  screen: {
    intro: 'What you see in each panel. Only the panels of the current mode are listed.',
    rows: {
      explain: {
        name: '[Instruction explanation]',
        text:
          'What the last instruction means, with the real values it used. Open [Data flow diagram] to see the values move along arrows.',
      },
      flags: {
        name: '[Flags]',
        text:
          'Flags describe the result of an operation. For example, `Z` becomes 1 when the result is 0. Point at a flag to see its meaning.',
      },
      registers: {
        name: '[Registers]',
        text:
          'The places inside the CPU that hold values. Registers changed by the last instruction are colored. `PC` is the address of the next instruction.',
      },
      source: { name: '[Source]', text: 'Where you write a program. [Assemble] loads it onto the board.' },
      disassembly: {
        name: '[Disassembly]',
        text: 'The machine code in memory, shown as instructions. A mark shows the one that runs next.',
      },
      memory: { name: '[Memory]', text: 'The value at each address. The places the instruction read and wrote are colored.' },
      stack: { name: '[Stack]', text: 'The values that `PUSH` and `CALL` put there. `POP` and `RET` take them off.' },
      terminal: {
        name: '[UART terminal]',
        text: 'Where you exchange text with the program. Click it, then type on your keyboard.',
      },
      devices: {
        name: '[LED], [DIP switches], [7-segment LED]',
        text: 'Parts on the board. Click a DIP switch to change it. If there is a [Devices] tab, they are under it.',
      },
      screen: {
        name: '[Screen and keys]',
        text: 'A 128 × 64 dot screen and 8 keys, used by the sample game "Star catch (screen and keys)".',
      },
      disk: { name: '[Disks]', text: 'The files on A: and B:. You can add files from your computer and save the disks.' },
      files: { name: '[Files]', text: 'The files of LrexOS. You can put files from your computer here and save them all.' },
      status: { name: '[Status]', text: 'Whether the board is running, and why it stopped.' },
      layout: {
        name: '[Layout]',
        text:
          'Choose how the panels are arranged. When the window is too small for your choice, the panels are stacked.',
      },
    },
  },

  time: {
    sections: [
      {
        heading: 'Go back',
        rows: [
          { name: '[Step Back]', text: 'Goes back one instruction.' },
          {
            name: 'The history slider',
            text: 'Moves to the point where you drag it. [Go to latest] returns to the newest point.',
          },
          { name: 'After going back', text: 'Press [Step] or [Run] to go forward again from there. Until you reach the newest point, this only replays the record, so you cannot type in the terminal.' },
        ],
        note:
          'You can go back over the last 10,000 instructions (500,000 in LrexOS mode). Pressing [Reset] or turning off [Record history] clears the history. The contents of the disks (CP/M) and the files (LrexOS) do not go back.',
      },
      {
        heading: 'Stop',
        rows: [
          {
            name: 'Breakpoint',
            text:
              'Click the left end of a row in [Disassembly] (or, in Standard mode, a line number in [Source]). After you press [Run], the board stops just before that instruction. If you set it on the instruction where the board is now, the board stops the next time it gets there. Click again to remove it.',
          },
          {
            name: '[Watchpoints]',
            text:
              'Open it, choose a memory address, an I/O port or an interrupt, and press [Add]. The board stops right after the instruction that uses it.',
          },
          {
            name: '[Watch writes]',
            text: 'In [Memory], enter an address and press this. The board stops when that address is written.',
          },
        ],
      },
      {
        heading: 'Find',
        rows: [
          {
            name: '[Search]',
            text:
              'Finds a point in the history, such as "when did the CPU write to this address?". Choose a condition and press [Find previous] or [Find next] to go there. Writes that did not change the value, such as writes to ROM, are found too.',
          },
        ],
      },
    ],
  },

  modes: {
    sections: [
      {
        heading: 'The three modes',
        rows: [
          {
            name: '[Standard]',
            text: 'Write a program and check it one instruction at a time. The samples are here too.',
          },
          { name: '[CP/M]', text: 'Run a small CP/M 2.2 compatible system with two disk drives.' },
          { name: '[LrexOS]', text: 'Run a small Unix-like system. Make files, and connect commands together.' },
        ],
      },
      {
        heading: 'What is lost, and how to keep it',
        rows: [
          {
            name: 'Source (Standard)',
            text:
              'Lost when you close or reload the page. [Copy URL] gives you a link that opens the current source. The source stays when you switch modes.',
          },
          {
            name: 'Disks (CP/M)',
            text:
              'Lost when you switch modes, or close or reload the page. Keep them with [Save image] (A: and B: are saved separately), and bring them back with [Open image…].',
          },
          {
            name: 'Files (LrexOS)',
            text:
              'Lost when you switch modes, or close or reload the page. Press [Pause], keep them with [Export], and bring them back with [Import…].',
          },
          {
            name: 'The board and its history',
            text: 'Lost when you switch modes, or close or reload the page. They cannot be saved.',
          },
        ],
        note: 'Before you close the page, check that the saved file is on your computer. The browser remembers the display language and the [Layout].',
      },
    ],
  },

  // README の「キーボードの操作」の表と、行も文も同じ（tests/scripts/repository-files.test.ts が比べる）。
  keys: {
    columns: { where: 'Where', key: 'Key', action: 'Action' },
    rows: [
      {
        where: 'Source editor',
        key: '{F9}',
        action: 'Toggle a breakpoint on the current line (clicking a line number does the same)',
      },
      { where: 'Source editor', key: '{Ctrl}+{Enter} ({⌘}+{Enter} on macOS)', action: 'Assemble' },
      { where: 'Source editor', key: '{Tab}', action: 'Insert spaces up to the next tab stop' },
      { where: 'UART terminal', key: '{Ctrl}+{C}', action: 'Send a Break' },
      { where: 'UART terminal', key: '{Enter}', action: 'Send CR, LF or CR+LF (the [Enter key] setting)' },
      { where: 'UART terminal', key: '{Backspace}', action: 'Send BS (`0x08`)' },
      { where: 'UART terminal (LrexOS mode)', key: '{Ctrl}+{D}', action: 'Send `0x04` (end of input)' },
      { where: 'Files panel, confirmation', key: '{Escape}', action: 'Cancel' },
      {
        where: 'Screen and keys panel',
        key: '{↑} {↓} {←} {→}',
        action: 'Hold the Up, Down, Left and Right keys of the board (only while the panel has the focus)',
      },
      { where: 'Screen and keys panel', key: '{Z} {X} {C} {V}', action: 'Hold the A, B, C and D keys of the board' },
      {
        where: 'Screen and keys panel',
        key: '{Space} or {Enter} on a key button',
        action: 'Hold that key of the board',
      },
      { where: 'History search', key: '{Enter}', action: 'Find previous' },
      { where: 'Copy URL result', key: '{Escape}', action: 'Close ("Copied" goes away by itself)' },
      { where: 'Help dialog', key: '{←} {→} {Home} {End}', action: 'Switch tabs (only while a tab has the focus)' },
      { where: 'Help dialog', key: '{Escape}', action: 'Close' },
    ],
  },
};

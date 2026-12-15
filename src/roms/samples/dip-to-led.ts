import type { SampleProgram } from './types';

export const dipToLed: SampleProgram = {
  id: 'dip-to-led',
  title: { en: 'DIP switches to LEDs', ja: 'DIP スイッチ → LED' },
  description: {
    en: 'Reads the DIP switches and shows them on the LEDs. Turning switch 7 ON inverts the display. Shows IN, CPL and a polling loop.',
    ja: 'DIP スイッチの状態を読んで LED に映します。スイッチ 7 を ON にすると表示が反転します。IN と CPL、ポーリングのループを見られます。',
  },
  source: `; DIP switches to LEDs
;
; Keeps copying the DIP switches (port 0x11) to the LEDs (port 0x10).
; While switch 7 (the top bit) is ON, every bit is inverted before it is shown.
; Leave it running and click the DIP switches on the screen.

LED:    EQU  0x10            ; LED port
DIP:    EQU  0x11            ; DIP switch port

        ORG  0x0000
START:
LOOP:   IN   A,(DIP)         ; Read the switches (ON bits are 1)
        LD   B,A             ; Keep a copy in B
        AND  0x80            ; Keep only switch 7 (Z = 1 if it is OFF)
        LD   A,B             ; Restore A (LD does not change the flags)
        JR   Z,SHOW          ; Switch 7 is OFF: show the value as is
        CPL                  ; Switch 7 is ON: invert every bit of A
SHOW:   OUT  (LED),A
        JR   LOOP            ; Read and show, over and over (polling)
`,
};

import type { SampleProgram } from './types';

export const dipToLed: SampleProgram = {
  id: 'dip-to-led',
  title: 'DIP スイッチ → LED',
  description:
    'DIP スイッチの状態を読んで LED に映します。スイッチ 7 を ON にすると表示が反転します。IN と CPL、ポーリングのループを見られます。',
  source: `; DIP スイッチ → LED
;
; ポート 0x11 の DIP スイッチを読み、ポート 0x10 の LED に映し続ける。
; スイッチ 7（一番上のビット）が ON のあいだは、全部のビットを反転して表示する。
; 実行したまま、画面の DIP スイッチをクリックしてみよう。

LED:    EQU  0x10            ; LED のポート
DIP:    EQU  0x11            ; DIP スイッチのポート

        ORG  0x0000
START:
LOOP:   IN   A,(DIP)         ; スイッチの状態を読む（ON のビットが 1）
        LD   B,A             ; 読んだ値を B に取っておく
        AND  0x80            ; スイッチ 7 のビットだけを残す（結果が 0 なら Z = 1）
        LD   A,B             ; A を元に戻す（LD はフラグを変えない）
        JR   Z,SHOW          ; スイッチ 7 が OFF なら、そのまま表示
        CPL                  ; ON なら、A の全ビットを反転
SHOW:   OUT  (LED),A
        JR   LOOP            ; 読んでは映す、を繰り返す（ポーリング）
`,
};

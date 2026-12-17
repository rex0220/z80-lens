import { useEffect, useRef } from 'react';
import { createHexViewerView } from './hex-viewer-view';
import type { HexViewerController } from './hex-viewer-view';

interface HexViewerProps {
  /** 出す Intel HEX の文字（読み込んだファイルの中身そのまま）。 */
  readonly text: string;
  /** 読み上げ用の名前。変わっても、表示は作り直さない（名前だけを入れ替える）。 */
  readonly label: string;
}

/** Intel HEX の読み取り専用の表示（CodeMirror。docs/architecture.md S2c1-5 (e)）。 */
export function HexViewer({ text, label }: HexViewerProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<HexViewerController | null>(null);

  // 表示は一度だけ作る。作るときは今の文字と名前を使い、その後は下の効果で入れ替える。
  const initialRef = useRef({ text, label });
  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    const controller = createHexViewerView(host, initialRef.current.text, initialRef.current.label);
    controllerRef.current = controller;
    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    initialRef.current = { ...initialRef.current, text };
    controllerRef.current?.setText(text);
  }, [text]);

  useEffect(() => {
    initialRef.current = { ...initialRef.current, label };
    controllerRef.current?.setLabel(label);
  }, [label]);

  return <div ref={hostRef} data-hex-viewer="" className="h-full min-h-0 overflow-hidden rounded border border-line" />;
}

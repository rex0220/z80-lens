import { useRef } from 'react';
import type { HexFile } from '../browser-file';
import { useMessages } from '../hooks/use-lang';
import { HEX_FILE_ACCEPT } from '../model/hex-load-text';

interface HexOpenButtonProps {
  /** 選んだファイル（選ばずに閉じたときは、空の並びで呼ぶことがある）。 */
  readonly onFiles: (files: readonly HexFile[]) => void;
}

/**
 * 「Intel HEX を開く…」のボタン（docs/architecture.md S2c1-5 (a)）。押すと、見えないファイルの欄を開く。
 * キーボードと読み上げで読み込む道（ページへのドロップは、見た目だけの案内）。
 */
export function HexOpenButton({ onFiles }: HexOpenButtonProps) {
  const t = useMessages();
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <button
        type="button"
        title={t.hexLoad.openTitle}
        onClick={() => inputRef.current?.click()}
        className="rounded border border-line px-3 py-1.5 text-sm text-ink hover:bg-raised"
      >
        {t.hexLoad.open}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={HEX_FILE_ACCEPT}
        hidden
        tabIndex={-1}
        aria-hidden="true"
        data-hex-file=""
        onChange={(event) => {
          // 欄の値を空にすると選んだファイルの一覧も空になるので、先に写す。
          const files = Array.from(event.currentTarget.files ?? []);
          // 同じファイルを続けて選んでも、次の選択が届くように。
          event.currentTarget.value = '';
          onFiles(files);
        }}
      />
    </>
  );
}

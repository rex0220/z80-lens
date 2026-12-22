// `?raw` を付けて、文字として読むファイルの型（Vite が、ファイルの中身を文字列にする）。
// src/roms/cpm/index.ts が読むものだけを書く（画面の型の設定には Vite の型があるが、ほかの設定には無い）。

declare module '*.ihx?raw' {
  const content: string;
  export default content;
}

declare module '*.TXT?raw' {
  const content: string;
  export default content;
}

declare module '*.ASM?raw' {
  const content: string;
  export default content;
}

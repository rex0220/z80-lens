// `?raw` を付けて、文字として読むファイルの型（Vite が、ファイルの中身を文字列にする）。
// src/roms/lrexos/index.ts が読む os/lrexos/ の 3 つだけに当たる形で書く（docs/architecture.md S4b-12）。
// CP/M の部品の `*.ihx?raw` と同じ形を、もう 1 つ置くと、型の検査で名前が重なる。

declare module '*/os/lrexos/lrexos.ihx?raw' {
  const content: string;
  export default content;
}

declare module '*/os/lrexos/rootfs.json?raw' {
  const content: string;
  export default content;
}

declare module '*/os/lrexos/manifest.json?raw' {
  const content: string;
  export default content;
}

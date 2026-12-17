// README の日英を比べるための、Markdown の部分の取り出し（tests/scripts/repository-files.test.ts と
// tests/bsp/files.test.ts）。文の中身は比べず、並びと、コード・キー・リンクを取り出す。

/** `## ` で始まる見出しで分けた節（最初の見出しの前も 1 つの節）。 */
export function sections(markdown: string): string[] {
  return markdown.split(/^## /m);
}

/** コードのブロックの中身。行の終わりの `# ...`（説明）は除く。 */
export function codeBlocks(markdown: string): string[] {
  return [...markdown.matchAll(/^```\w*\n([\s\S]*?)^```/gm)].map(([, body]) =>
    (body ?? '')
      .split('\n')
      .map((line) => line.replace(/\s+#.*$/, '').trimEnd())
      .join('\n'),
  );
}

/** コードのブロックの外の、`...` で囲んだ部分。 */
export function inlineCode(markdown: string): string[] {
  const outside = markdown.replace(/^```[\s\S]*?^```/gm, '');
  return [...outside.matchAll(/`([^`\n]+)`/g)].map(([, code]) => code ?? '').sort();
}

export function keys(markdown: string): string[] {
  return [...markdown.matchAll(/<kbd>([^<]+)<\/kbd>/g)].map(([, key]) => key ?? '');
}

export function links(markdown: string): string[] {
  return [...markdown.matchAll(/\]\(([^)\s]+)\)|<(https?:\/\/[^>\s]+)>/g)]
    .map(([, link, url]) => link ?? url ?? '')
    .sort();
}

/** 表の行（区切りの行を含む）の数。 */
export function tableRows(section: string): number {
  return section.split('\n').filter((line) => line.trimStart().startsWith('|')).length;
}

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// ブラウザのタブのアイコン（docs/architecture.md S1-18）。public/favicon.svg を、index.html の
// <link rel="icon"> で読む。Vite は public/ の中身を dist/ の直下へそのまま写し、href を公開する場所
// （/z80-lens/ など）に合わせて書き換える。dist/ の中にあることは、check-dist.mjs が確かめる。

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const svg = readFileSync(join(ROOT, 'public', 'favicon.svg'), 'utf8');
const theme = readFileSync(join(ROOT, 'src', 'ui', 'theme.css'), 'utf8');

describe('タブのアイコン', () => {
  it('index.html が、public/ の SVG をアイコンとして読む', () => {
    expect(html).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg" />');
  });

  it('SVG だけで描き、ほかのものを読まない（文字はフォントに頼らず、線で描く）', () => {
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">')).toBe(true);
    expect(svg).not.toMatch(/href|url\(|@import|<script|<image|<text|<style|<foreignObject/i);
  });

  it('色は、画面のテーマ（theme.css）の色だけを使う（純黒を使わない）', () => {
    const themeColors = new Set(
      [...theme.matchAll(/--color-[a-z0-9-]+:\s*(#[0-9a-f]{6})\b/gi)].map((match) => (match[1] ?? '').toLowerCase()),
    );
    const used = [...svg.matchAll(/\b(?:fill|stroke)="([^"]*)"/g)]
      .map((match) => (match[1] ?? '').toLowerCase())
      .filter((color) => color !== 'none');
    expect(used.length).toBeGreaterThan(0);
    for (const color of used) {
      expect(themeColors, color).toContain(color);
    }
    expect(svg).not.toMatch(/#000(?:000)?\b|\bblack\b|\bcolor=|style=/i);
  });
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('light theme tokens remain compatible and define the M1 motion and typography foundation', async () => {
  const tokens = await read('../src/styles/tokens.css');
  const tailwind = await read('../tailwind.config.js');
  const animations = await read('../src/styles/animations.css');
  const entry = await read('../src/main.tsx');

  assert.match(tokens, /color-scheme:\s*light/);
  assert.doesNotMatch(tokens, /prefers-color-scheme|\[data-theme=['"]dark/);
  assert.match(tokens, /--color-text-primary:\s*#0f172a/);
  assert.match(tokens, /--color-success-accent:\s*#059669/);
  assert.match(tokens, /--font-family-sinhala:\s*"Noto Sans Sinhala"/);
  assert.match(tokens, /--motion-fast:\s*100ms/);
  assert.match(tokens, /--motion-normal:\s*150ms/);
  assert.match(tokens, /--motion-standard:\s*200ms/);
  assert.match(tokens, /--motion-slow:\s*300ms/);
  assert.match(tailwind, /tailwindcss/);
  assert.match(tailwind, /var\(--color-brand-primary\)/);
  assert.match(tailwind, /var\(--font-family-sans\)/);
  assert.match(entry, /styles\/animations\.css/);
  assert.match(animations, /\.motion-fade-in/);
  assert.match(animations, /\.motion-dropdown/);
  assert.match(animations, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(animations, /transition:\s*all/);
});

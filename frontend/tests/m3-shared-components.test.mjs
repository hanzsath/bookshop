import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('shared controls use M1 tokens and preserve accessible disabled and error styling', async () => {
  const [styles, tokens, button, input] = await Promise.all([
    read('../src/styles/index.css'), read('../src/styles/tokens.css'),
    read('../src/components/ui/Button.tsx'), read('../src/components/ui/Input.tsx'),
  ]);
  assert.match(button, /ButtonHTMLAttributes<HTMLButtonElement>/);
  assert.match(button, /<button className=\{cls\} \{\.\.\.rest\} \/>/);
  assert.match(button, /'outline'/);
  assert.match(styles, /\.btn-outline:hover:not\(:disabled\)/);
  assert.match(styles, /\.btn:disabled/);
  assert.match(styles, /\.form-input:focus-visible/);
  assert.match(styles, /\.form-input\.error/);
  assert.match(styles, /\.form-input\[disabled\]/);
  assert.match(tokens, /--height-touch-target:\s*2\.75rem/);
  assert.match(input, /aria-invalid=\{error \? true : ariaInvalid\}/);
  assert.match(input, /aria-describedby=\{describedBy\}/);
});

test('semantic badges and negative numeric values remain explicitly non-success styles', async () => {
  const [badge, styles] = await Promise.all([
    read('../src/components/ui/Badge.tsx'), read('../src/styles/index.css'),
  ]);
  assert.match(badge, /tone\?: Tone/);
  assert.match(badge, /info: 'badge-info'/);
  assert.match(styles, /\.badge-success[^\n]*var\(--color-success-text\)/);
  assert.match(styles, /\.badge-danger[^\n]*var\(--color-danger-text\)/);
  assert.match(styles, /\.badge-info[^\n]*var\(--color-info-foreground\)/);
  assert.match(styles, /\.numeric-negative\s*\{[^}]*var\(--color-danger-foreground\)/);
});

test('feedback components preserve announcements and dismiss timing while using reduced-motion styling', async () => {
  const [toast, styles, motion] = await Promise.all([
    read('../src/components/ui/Toast.tsx'), read('../src/styles/index.css'), read('../src/styles/animations.css'),
  ]);
  assert.match(toast, /role=\{t\.tone === 'error' \? 'alert' : 'status'\}/);
  assert.match(toast, /window\.setTimeout\([\s\S]*?4000\)/);
  assert.match(toast, /aria-label="Dismiss notification"/);
  assert.match(toast, /motion-slide-in/);
  assert.match(styles, /\.empty-state__title/);
  assert.match(styles, /@media \(prefers-reduced-motion:\s*reduce\)/);
  assert.match(motion, /\.motion-slide-in/);
  assert.match(motion, /prefers-reduced-motion:\s*reduce/);
});

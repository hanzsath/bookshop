import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const tokensCss = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const declarations = new Map(
  [...tokensCss.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]),
);

function resolveToken(name, seen = new Set()) {
  assert.ok(declarations.has(name), `Missing token ${name}`);
  assert.ok(!seen.has(name), `Circular token reference at ${name}`);
  seen.add(name);
  const value = declarations.get(name);
  const reference = value.match(/^var\((--[\w-]+)\)$/);
  return reference ? resolveToken(reference[1], seen) : value;
}

function luminance(hex) {
  const channels = hex.slice(1).match(/.{2}/g).map((part) => parseInt(part, 16) / 255);
  const linear = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground, background) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test('design tokens retain legacy names and expose the new semantic roles', () => {
  const requiredTokens = [
    '--color-primary', '--color-primary-hover', '--color-primary-soft', '--color-background',
    '--color-surface', '--color-text-primary', '--color-text-secondary', '--color-text-muted',
    '--color-success', '--color-success-text', '--color-warning', '--color-warning-text',
    '--color-danger', '--color-danger-text', '--font-size-page-title', '--font-size-table',
    '--space-1', '--space-12', '--radius-control', '--radius-card', '--shadow-focus',
    '--focus-ring-width', '--motion-fast',
  ];
  for (const name of requiredTokens) assert.ok(declarations.has(name), `Missing token ${name}`);

  for (const name of [
    '--color-brand-primary', '--color-brand-primary-active', '--color-page-background',
    '--color-surface-elevated', '--color-text-disabled', '--color-text-inverse',
    '--color-success-accent', '--color-success-foreground', '--color-success-background',
    '--color-warning-foreground', '--color-danger-foreground', '--color-info-foreground',
    '--font-size-card-title', '--font-size-metadata', '--font-size-numeric', '--space-8',
    '--radius-pill', '--shadow-standard', '--shadow-overlay', '--color-focus-ring',
  ]) assert.ok(declarations.has(name), `Missing semantic token ${name}`);

  assert.match(tokensCss, /color-scheme:\s*light/);
});

test('normal text token pairs meet WCAG AA contrast targets', () => {
  const pairs = [
    ['--color-brand-primary-foreground', '--color-brand-primary'],
    ['--color-text-primary', '--color-page-background'],
    ['--color-text-secondary', '--color-surface'],
    ['--color-text-muted', '--color-page-background'],
    ['--color-success-foreground', '--color-success-background'],
    ['--color-warning-foreground', '--color-warning-background'],
    ['--color-danger-foreground', '--color-danger-background'],
    ['--color-info-foreground', '--color-info-background'],
  ];

  for (const [foregroundToken, backgroundToken] of pairs) {
    const ratio = contrast(resolveToken(foregroundToken), resolveToken(backgroundToken));
    assert.ok(ratio >= 4.5, `${foregroundToken} on ${backgroundToken} has contrast ${ratio.toFixed(2)}:1`);
  }
});

test('focus styling and reduced-motion rules remain in the base stylesheet', () => {
  const baseCss = readFileSync(new URL('../src/styles/index.css', import.meta.url), 'utf8');
  assert.match(baseCss, /:focus-visible\s*\{/);
  assert.match(baseCss, /var\(--focus-ring-width\)/);
  assert.match(baseCss, /prefers-reduced-motion:\s*reduce/);
  assert.match(baseCss, /@media print/);
});

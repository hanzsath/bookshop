import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const readSource = (relativePath) =>
  readFile(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');

const statCard = await readSource('../src/components/ui/StatCard.tsx');
const badge = await readSource('../src/components/ui/Badge.tsx');
const styles = await readSource('../src/styles/index.css');
const tokens = await readSource('../src/styles/tokens.css');

test('StatCard preserves its public props, default tone, and existing tone mapping', () => {
  assert.match(statCard, /interface StatCardProps[\s\S]*?label: string;[\s\S]*?value: ReactNode;[\s\S]*?hint\?: ReactNode;[\s\S]*?icon\?: ReactNode;[\s\S]*?tone\?: StatTone/);
  assert.match(statCard, /type StatTone = 'brand' \| 'emerald' \| 'amber' \| 'red'/);
  assert.match(statCard, /tone = 'brand'/);
  assert.match(statCard, /emerald: 'stat-card--success'/);
  assert.match(statCard, /amber: 'stat-card--warning'/);
  assert.match(statCard, /red: 'stat-card--danger'/);
  assert.match(statCard, /aria-hidden="true"/);
  assert.match(statCard, /stat-card__value/);
});

test('Badge retains all supported variants and custom class support', () => {
  assert.match(badge, /type Tone = 'neutral' \| 'success' \| 'warning' \| 'danger' \| 'brand' \| 'info'/);
  for (const tone of ['neutral', 'success', 'warning', 'danger', 'brand', 'info']) {
    assert.match(badge, new RegExp(`${tone}: 'badge-${tone}'`));
  }
  assert.match(badge, /className = ''/);
  assert.match(styles, /\.badge-(neutral|success|warning|danger|brand|info)/);
});

test('shared cards, tables, and pagination use semantic tokens without changing table mechanics', () => {
  assert.match(styles, /\.card\s*\{[\s\S]*?var\(--color-border\)[\s\S]*?var\(--color-surface\)[\s\S]*?var\(--shadow-card\)/);
  assert.match(styles, /\.stat-card__value[\s\S]*?font-variant-numeric:\s*var\(--font-variant-numeric\)/);
  assert.match(styles, /\.table-base thead th[\s\S]*?var\(--color-border\)[\s\S]*?var\(--color-surface-subtle\)/);
  assert.match(styles, /\.table-base tbody tr:hover[\s\S]*?var\(--color-surface-subtle\)/);
  assert.match(styles, /\.table-base thead th[\s\S]*?sticky top-0/);
  assert.match(styles, /\.pagination-controls :is\(button, select\):focus-visible/);
  assert.match(tokens, /--space-card-padding:\s*1\.25rem/);
  assert.match(tokens, /--space-card-padding-wide:\s*1\.5rem/);
});

test('pagination class adoption retains existing record controls and page-size selectors', async () => {
  for (const path of [
    '../src/pages/StudentsPage.tsx',
    '../src/pages/SalesPage.tsx',
    '../src/pages/OtherInvoicesPage.tsx',
    '../src/pages/AuditPage.tsx',
    '../src/pages/AlertsPage.tsx',
  ]) {
    const source = await readSource(path);
    assert.match(source, /pagination-bar/);
    assert.match(source, /pagination-controls/);
  }
  const students = await readSource('../src/pages/StudentsPage.tsx');
  assert.match(students, /PAGE_SIZE_OPTIONS\.map/);
  assert.match(students, /setOffset\(0\)/);
  assert.match(students, /disabled=\{fetching \|\| currentPage <= 1\}/);
});

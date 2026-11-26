import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const readSource = (path) => readFile(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const modal = await readSource('../src/components/ui/Modal.tsx');
const toast = await readSource('../src/components/ui/Toast.tsx');
const emptyState = await readSource('../src/components/ui/EmptyState.tsx');
const routeContent = await readSource('../src/components/RouteContent.tsx');
const styles = await readSource('../src/styles/index.css');
const routeStyles = await readSource('../src/components/RouteContent.css');
const tokens = await readSource('../src/styles/tokens.css');

test('Modal keeps its public API, dialog naming, focus handling, dismissal, and close protection', () => {
  assert.match(modal, /size = 'md'/);
  assert.match(modal, /size\?: 'sm' \| 'md' \| 'lg' \| 'xl'/);
  assert.match(modal, /closeDisabled\?: boolean/);
  assert.match(modal, /role="dialog"/);
  assert.match(modal, /aria-modal="true"/);
  assert.match(modal, /aria-labelledby=\{titleId\}/);
  assert.match(modal, /aria-describedby=\{description \? descriptionId : undefined\}/);
  assert.match(modal, /focusableElements/);
  assert.match(modal, /event\.key === 'Escape'/);
  assert.match(modal, /document\.body\.style\.overflow = 'hidden'/);
  assert.match(modal, /previousFocus\.focus\(\)/);
  assert.match(modal, /!closeDisabled && onClose\(\)/);
  assert.match(styles, /\.modal-panel\s*\{[^}]*var\(--color-surface-elevated\)[^}]*var\(--shadow-overlay\)/);
  assert.match(styles, /\.modal-close:focus-visible/);
});

test('Toast retains types, roles, message duration, dismissal, and clears timers on cleanup', () => {
  assert.match(toast, /type Tone = 'success' \| 'error' \| 'info'/);
  assert.match(toast, /role=\{t\.tone === 'error' \? 'alert' : 'status'\}/);
  assert.match(toast, /aria-atomic="true"/);
  assert.match(toast, /window\.setTimeout\([\s\S]*?4000\)/);
  assert.match(toast, /aria-label="Dismiss notification"/);
  assert.match(toast, /timers\.current\.forEach\(\(timer\) => window\.clearTimeout\(timer\)\)/);
  assert.match(toast, /timers\.current\.delete\(id\)/);
  assert.match(styles, /\.toast-success[^\n]*var\(--color-success-soft\)[^\n]*var\(--color-success-text\)/);
  assert.match(styles, /\.toast-error[^\n]*var\(--color-danger-soft\)[^\n]*var\(--color-danger-text\)/);
  assert.match(styles, /\.toast-info[^\n]*var\(--color-info-background\)[^\n]*var\(--color-info-foreground\)/);
  assert.match(styles, /\.toast-dismiss:focus-visible/);
});

test('EmptyState retains its props and content while using readable shared roles', () => {
  assert.match(emptyState, /icon\?: ReactNode; title: string; description\?: string; action\?: ReactNode/);
  assert.match(emptyState, /empty-state__title/);
  assert.match(emptyState, /empty-state__description/);
  assert.match(emptyState, /empty-state__action/);
  assert.match(emptyState, /aria-hidden="true"/);
  assert.match(styles, /\.empty-state__title[^\n]*var\(--color-text-primary\)/);
  assert.match(styles, /\.empty-state__description[^\n]*var\(--color-text-muted\)/);
});

test('RouteContent keeps shell-compatible loading and manual chunk recovery contracts', () => {
  assert.match(routeContent, /<Suspense fallback=\{<RouteLoadingFallback \/>\}>/);
  assert.match(routeContent, /role="status" aria-live="polite" aria-label="Loading page"/);
  assert.match(routeContent, /role="alert" aria-labelledby="route-load-error-title"/);
  assert.match(routeContent, /window\.location\.reload\(\)/);
  assert.doesNotMatch(routeContent, /setTimeout\([^)]*reload/);
  assert.match(routeStyles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(routeStyles, /var\(--color-border\)/);
  assert.match(tokens, /--color-overlay-backdrop:/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.modal-backdrop/);
});

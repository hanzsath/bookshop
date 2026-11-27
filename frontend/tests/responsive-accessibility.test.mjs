import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const layout = await read('../src/components/Layout.tsx');
const sidebar = await read('../src/components/Sidebar.tsx');
const sidebarCss = await read('../src/components/Sidebar.css');
const header = await read('../src/components/Header.tsx');
const headerCss = await read('../src/components/Header.css');
const globalCss = await read('../src/styles/index.css');
const pageHeaderCss = await read('../src/components/ui/PageHeader.css');
const maintenanceCss = await read('../src/pages/MaintenancePage.css');

test('responsive breakpoints and established shell dimensions remain unchanged', async () => {
  assert.match(layout, /useState\(\(\) =>[\s\S]*?window\.matchMedia\('\(max-width: 639px\)'\)\.matches/);
  assert.match(layout, /matchMedia\('\(max-width: 639px\)'\)/);
  assert.match(sidebar, /open\s*\?\s*'w-60'\s*:\s*'w-\[72px\]'/);
  assert.match(sidebar, /w-\[min\(18rem,calc\(100vw-3rem\)\)\]/);
  assert.match(sidebar, /max-sm:hidden/);
  assert.match(header, /h-16[\s\S]*?max-sm:h-auto/);
  assert.match(headerCss, /@media \(min-width: 640px\) and \(max-width: 1023px\)/);
  assert.match(headerCss, /@media \(min-width: 1024px\) and \(max-width: 1440px\)/);
  assert.match(layout, /px-4 py-4 sm:py-6 lg:px-6 max-\[374px\]:px-3/);
  assert.match(await read('../src/components/Layout.css'), /max-width:\s*1600px/);
});

test('mobile drawer modality and focus lifecycle are scoped to the existing mobile mode', () => {
  assert.match(sidebar, /aria-modal=\{isMobile && mobileOpen \? true : undefined\}/);
  assert.match(sidebar, /role=\{isMobile && mobileOpen \? 'dialog' : undefined\}/);
  assert.match(sidebar, /aria-hidden=\{isMobile && !mobileOpen\}/);
  assert.match(layout, /document\.getElementById\('mobile-navigation-close'\)\?\.focus\(\)/);
  assert.match(layout, /event\.key === 'Escape'[\s\S]*?setMobileOpen\(false\)/);
  assert.match(layout, /event\.key !== 'Tab'/);
  assert.match(layout, /event\.shiftKey[\s\S]*?last\.focus\(\)/);
  assert.match(layout, /!event\.shiftKey[\s\S]*?first\.focus\(\)/);
  assert.match(layout, /addEventListener\('focusin'/);
  assert.match(layout, /removeEventListener\('focusin'/);
  assert.match(layout, /if \(!mediaQuery\.matches\) setMobileOpen\(false\)/);
});

test('drawer cleanup preserves the existing body overflow value and focus return behavior', () => {
  assert.match(layout, /const previousOverflow = document\.body\.style\.overflow/);
  assert.match(layout, /document\.body\.style\.overflow = 'hidden'/);
  assert.match(layout, /document\.body\.style\.overflow = previousOverflow/);
  assert.match(layout, /mobileWasOpen\.current && isMobile[\s\S]*?mobile-navigation-toggle[\s\S]*?\.focus\(\)/);
  assert.match(sidebar, /onNavigate=\{isMobile \? \(\) => onCloseMobile\(false\) : undefined\}/);
  assert.match(layout, /restoreDrawerFocus\.current = restoreFocus/);
  assert.match(layout, /mobileWasOpen\.current && isMobile && restoreDrawerFocus\.current/);
});

test('drawer height supports dynamic viewport units with a legacy viewport fallback', () => {
  assert.match(sidebarCss, /\.app-sidebar\s*\{\s*height:\s*100vh;\s*height:\s*100dvh;/);
  assert.match(globalCss, /\.app-shell\s*\{[\s\S]*?height:\s*100vh;\s*height:\s*100dvh;/);
  assert.match(sidebar, /overflow-y-auto/);
});

test('responsive controls, overlays, tooltip, and page headings retain constrained layouts', () => {
  assert.match(headerCss, /min-width: 44px/);
  assert.match(headerCss, /header-company-picker \{[^}]*max-width/);
  assert.match(headerCss, /global-search-dropdown \{ max-width: calc\(100vw - 1\.5rem\)/);
  assert.match(headerCss, /header-account-dropdown \{ width: min\(16rem, calc\(100vw - 1\.5rem\)\)/);
  assert.match(sidebarCss, /\.sidebar-tooltip\s*\{[\s\S]*?z-index:\s*45[\s\S]*?pointer-events:\s*none/);
  assert.match(pageHeaderCss, /overflow-wrap:\s*anywhere/);
  assert.match(pageHeaderCss, /@media \(max-width: 639px\)/);
});

test('maintenance boundaries, layer order, print, and reduced-motion rules remain intact', () => {
  assert.match(layout, /<MaintenanceBanner \/>/);
  assert.match(maintenanceCss, /z-index:\s*200/);
  assert.match(maintenanceCss, /z-index:\s*210/);
  assert.match(globalCss, /@media print[\s\S]*?\.app-sidebar[\s\S]*?display:\s*none/);
  assert.match(sidebarCss, /prefers-reduced-motion:\s*reduce/);
  assert.match(headerCss, /prefers-reduced-motion:\s*reduce/);
});

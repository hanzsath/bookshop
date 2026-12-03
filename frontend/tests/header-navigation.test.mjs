import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { getInitialCompanyOptionIndex, moveCompanyOption } from '../src/components/company-selector-navigation.ts';

const source = await readFile(new URL('../src/components/Header.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/components/Header.css', import.meta.url), 'utf8');
const search = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
const calculator = await readFile(new URL('../src/components/Calculator.tsx', import.meta.url), 'utf8');

test('company listbox movement clamps, supports Home and End, and does not select', () => {
  assert.equal(getInitialCompanyOptionIndex([{ id: 'a' }, { id: 'b' }], 'b'), 1);
  assert.equal(getInitialCompanyOptionIndex([{ id: 'a' }], 'missing'), 0);
  assert.equal(moveCompanyOption('ArrowDown', 0, 3), 1);
  assert.equal(moveCompanyOption('ArrowUp', 1, 3), 0);
  assert.equal(moveCompanyOption('Home', 2, 3), 0);
  assert.equal(moveCompanyOption('End', 0, 3), 2);
  assert.equal(moveCompanyOption('ArrowDown', 2, 3), 2);
  assert.equal(moveCompanyOption('ArrowUp', 0, 3), 0);
  assert.equal(moveCompanyOption('ArrowDown', 0, 0), null);
});

test('company picker uses a single focused listbox with separate active and selected state', () => {
  assert.match(source, /aria-haspopup="listbox"/);
  assert.match(source, /aria-expanded=\{companyMenuOpen\}/);
  assert.match(source, /aria-controls=\{companyMenuOpen \? 'company-listbox' : undefined\}/);
  assert.match(source, /role="listbox"[\s\S]*?aria-activedescendant=/);
  assert.match(source, /role="option"[\s\S]*?aria-selected=\{selected\}/);
  assert.match(source, /const focused = safeCompanyActiveIndex === index/);
  assert.match(source, /moveCompanyOption\(event\.key, safeCompanyActiveIndex, availableCompanies\.length\)/);
  assert.match(source, /event\.key === 'Enter' \|\| event\.key === ' '/);
  assert.match(source, /event\.key === 'Escape'[\s\S]*?closeCompanyMenu\(true\)/);
  assert.match(source, /setActive\(id\)/);
  assert.match(source, /document\.getElementById\(`company-option-\$\{activeOption\.id\}`\)\?\.scrollIntoView/);
  assert.match(source, /companyListboxRef\.current\?\.focus\(\)/);
  assert.match(source, /onMouseDown=\{\(event\) => event\.preventDefault\(\)\}/);
});

test('company selection policy, context ownership, and empty-state behavior remain intact', () => {
  assert.match(source, /const \{ companies, active, setActive \} = useCompany\(\)/);
  assert.match(source, /const availableCompanies = companies\.filter\(\(company\) => company\.isActive\)/);
  assert.match(source, /if \(!availableCompanies\.some\(\(company\) => company\.id === id\)\) return/);
  assert.match(source, /onClick=\{\(\) => selectCompany\(company\.id\)\}/);
  assert.match(source, /No companies available\./);
  assert.match(source, /active\?\.name \?\? 'Select company'/);
});

test('search contract and request lifecycle remain unchanged', () => {
  assert.match(search, /params\.set\('companyId', active\.id\)/);
  assert.match(search, /submitImmediately\.current \? 0 : 220/);
  assert.match(search, /controller\.abort\(\)/);
  assert.match(search, /requestId !== ordinaryRequestId\.current/);
  assert.match(search, /navigate\(`\/sales\/\$\{hit\.id\}`\)/);
  assert.match(search, /Student number or barcode/);
  assert.match(search, /setSubmitVersion/);
  assert.match(search, /Show more invoices/);
  assert.match(search, /aria-label="Clear search"/);
  assert.match(search, /buildSmartSearchUrl/);
  assert.match(search, /getClientRects\(\)\.length/);
});

test('Viewer header exposes invoice lookup on desktop and through the existing mobile search control', () => {
  assert.match(source, /<div className="header-search-slot hidden min-w-0 sm:block">\s*<GlobalSearch \/>/);
  assert.match(source, /aria-label=\{mobileSearchOpen \? 'Close search' : 'Open search'\}/);
  assert.match(source, /mobileSearchOpen && \([\s\S]*?<GlobalSearch \/>/);
  assert.match(source, /matchMedia\('\(max-width: 639px\)'\)/);
  assert.match(source, /!isViewer && <Link[\s\S]*to="\/alerts"/);
});

test('alerts, calculator, profile, logout, and mobile navigation controls remain', () => {
  assert.match(source, /to="\/alerts"/);
  assert.match(source, /useAlertsCount\(\)/);
  assert.match(calculator, /aria-label="Calculator"/);
  assert.match(source, /aria-label=\{`Account menu for \$\{displayName\}`\}/);
  assert.match(source, /role="menuitem"[\s\S]*?onClick=\{handleLogout\}/);
  assert.match(source, /id="mobile-navigation-toggle"[\s\S]*?onToggleMobileNavigation\(\)/);
});

test('header retains its dimensions, breakpoints, token styling, reduced motion and maintenance layers', () => {
  assert.match(source, /relative z-30 flex h-16/);
  assert.match(css, /\.header-company-picker \{[^}]*310px/);
  assert.match(css, /@media \(min-width: 640px\) and \(max-width: 1023px\)/);
  assert.match(css, /@media \(min-width: 1024px\) and \(max-width: 1440px\)/);
  assert.match(css, /@media \(max-width: 639px\)/);
  assert.match(css, /var\(--color-surface\)/);
  assert.match(css, /var\(--color-primary-soft\)/);
  assert.match(css, /var\(--focus-ring-width\)/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /\.header-company-dropdown/);
  assert.match(source, /z-50/);
  assert.match(source, /className="app-header no-print relative z-30/);
});

test('Header does not add routes, API calls, storage preferences, or dependencies', async () => {
  const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.doesNotMatch(source, /localStorage|sessionStorage|fetch\(|api\./);
  assert.equal(packageJson.dependencies['@headlessui/react'], undefined);
  assert.equal(packageJson.dependencies['@floating-ui/react'], undefined);
});

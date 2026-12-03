import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');

test('ordinary global search keeps the active-company route, debounce, and viewer pagination', () => {
  assert.match(source, /params\.set\('companyId', active\.id\)/);
  assert.match(source, /limit: isViewer \? '10' : '8'/);
  assert.match(source, /if \(isViewer\) params\.set\('offset', '0'\)/);
  assert.match(source, /submitImmediately\.current \? 0 : 220/);
  assert.match(source, /Show more invoices/);
  assert.match(source, /navigate\(`\/sales\/\$\{hit\.id\}`\)/);
});

test('plain input uses the ordinary route while explicit recognized Superadmin input uses the Smart API', () => {
  assert.match(source, /detectUiSearchMode\(query, user\?\.role\)/);
  assert.match(source, /if \(!value \|\| searchMode === 'smart'\)/);
  assert.match(source, /if \(!isSuperadmin \|\| searchMode !== 'smart'/);
  assert.match(source, /buildSmartSearchUrl\(expression, 1, PAGE_LIMIT\)/);
  assert.match(source, /api\.get<OrdinaryResults>\(`\/search\?/);
});

test('ordinary sale rendering preserves identifiers, statuses, amounts, and Colombo dates', () => {
  assert.match(source, /sale\.student\.studentNumber/);
  assert.match(source, /sale\.student\.barcode \|\| '—'/);
  assert.match(source, /sale\.saleNumber/);
  assert.match(source, /sale\.createdAt/);
  assert.match(source, /sale\.status/);
  assert.match(source, /formatColomboDate\(sale\.createdAt\)/);
  assert.match(source, /formatOrdinaryAmount\(sale\.grandTotal\)/);
});

test('stale requests are cancelled, privileged state clears on identity changes, and IME input is respected', () => {
  assert.match(source, /controller\.signal\.aborted \|\| requestId !== ordinaryRequestId\.current/);
  assert.match(source, /controller\.signal\.aborted \|\| requestId !== smartRequestId\.current/);
  assert.match(source, /\[user\?\.id, user\?\.role\]/);
  assert.match(source, /event\.nativeEvent\.isComposing \|\| composingRef\.current/);
});

test('palette exposes an accessible combobox, clear action, shortcut, and palette labels', () => {
  assert.match(source, /role="combobox"/);
  assert.match(source, /aria-autocomplete="list"/);
  assert.match(source, /aria-activedescendant=/);
  assert.match(source, /aria-label="Clear search"/);
  assert.match(source, /global-search-shortcut/);
  assert.match(source, /role="dialog" aria-labelledby=/);
});

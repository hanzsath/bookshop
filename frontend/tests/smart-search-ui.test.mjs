import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import jitiFactory from 'jiti';

const jiti = jitiFactory(import.meta.url);
const ui = jiti('../src/lib/smart-search-ui.ts');

test('mode detection matches SS1 command opt-in and protects ordinary colon identifiers', () => {
  assert.equal(ui.detectUiSearchMode('', 'superadmin'), 'empty');
  assert.equal(ui.detectUiSearchMode('00125', 'superadmin'), 'ordinary');
  assert.equal(ui.detectUiSearchMode('ABC-001', 'superadmin'), 'ordinary');
  assert.equal(ui.detectUiSearchMode('ABC:001', 'superadmin'), 'ordinary');
  assert.equal(ui.detectUiSearchMode('bogus:value', 'superadmin'), 'ordinary');
  assert.equal(ui.detectUiSearchMode('amount:1', 'superadmin'), 'smart');
  for (const role of ['admin', 'user', 'viewer', null, undefined]) {
    assert.equal(ui.detectUiSearchMode('amount:1', role), 'ordinary');
  }
});

test('UI command catalogs match supported backend keys and expose active investigations separately', async () => {
  const registry = await readFile(new URL('../../backend/src/modules/search/smart-search-command-registry.ts', import.meta.url), 'utf8');
  const backendKeys = [...registry.matchAll(/\{ key: '([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(ui.SMART_SEARCH_UI_COMMANDS.map(({ key }) => key).sort(), backendKeys.filter((key) => !['duplicate', 'missing'].includes(key)).sort());
  assert.deepEqual(ui.SMART_SEARCH_INVESTIGATION_COMMANDS.map(({ key }) => key), ['duplicate', 'missing']);
  const backendExamples = new Map([...registry.matchAll(/\{ key: '([^']+)'[^}]*examples: \[([^\]]*)\]/g)]
    .map(([, key, examples]) => [key, [...examples.matchAll(/'([^']+)'/g)].map((match) => match[1])]));
  for (const command of ui.SMART_SEARCH_UI_COMMANDS) assert.ok(backendExamples.get(command.key)?.includes(command.example), `example drift for ${command.key}`);
});

test('quoted values and ranges tokenize without whitespace splitting or losing leading zeros', () => {
  const parsed = ui.tokenizeUiCommands('name:"Student Name" barcode:00100-00200');
  assert.equal(parsed.error, undefined);
  assert.deepEqual(parsed.tokens.map(({ key, value, raw }) => ({ key, value, raw })), [
    { key: 'name', value: 'Student Name', raw: 'name:"Student Name"' },
    { key: 'barcode', value: '00100-00200', raw: 'barcode:00100-00200' },
  ]);
});

test('UI tokenizer rejects malformed quotes, mixed input, duplicate and unknown command keys', () => {
  assert.match(ui.tokenizeUiCommands('name:"Student Name').error, /Close the quoted/);
  assert.match(ui.tokenizeUiCommands('amount:1 plain').error, /command:value/);
  assert.match(ui.tokenizeUiCommands('amount:1 amount:2').error, /only once/);
  assert.match(ui.tokenizeUiCommands('amount:1 mystery:x').error, /Unknown command/);
  assert.match(ui.tokenizeUiCommands('amount:').error, /Add a value/);
});

test('removing a chip preserves quoted names and the remaining command values', () => {
  assert.equal(ui.removeUiCommand('name:"Student Name" barcode:00125 status:completed', 0), 'barcode:00125 status:completed');
  assert.equal(ui.removeUiCommand('name:"Student Name" barcode:00125', 1), 'name:"Student Name"');
});

test('autocomplete supports command prefixes, status values, and authorized company suggestions', () => {
  assert.deepEqual(ui.getUiSuggestions('amo', []).map(({ value }) => value), ['amount:']);
  assert.deepEqual(ui.getUiSuggestions('status:d', []).map(({ label }) => label), ['draft']);
  assert.deepEqual(ui.getUiSuggestions('company:alp', [{ code: 'ALPHA1', name: 'Alpha One' }]).map(({ value }) => value), ['company:ALPHA1']);
  assert.deepEqual(ui.getUiSuggestions('company:zzz', [{ code: 'ALPHA1', name: 'Alpha One' }]), []);
  assert.deepEqual(ui.getUiSuggestions('duplicate:', []).map(({ value }) => value), ['duplicate:barcode', 'duplicate:student']);
  assert.deepEqual(ui.getUiSuggestions('missing:b', []).map(({ value }) => value), ['missing:barcode']);
  assert.ok(ui.getUiSuggestions('dup', []).some(({ value }) => value === 'duplicate:'));
  assert.deepEqual(ui.getUiSuggestions('duplicate:b', []).map(({ value }) => value), ['duplicate:barcode']);
  assert.deepEqual(ui.getUiSuggestions('missing:s', []).map(({ value }) => value), ['missing:sale']);
  assert.deepEqual(ui.getUiSuggestions('status:comp', []).map(({ value }) => value), ['status:completed']);
  for (const complete of ['duplicate:barcode', 'missing:sale', 'status:completed', 'company:ALPHA1', 'company:all']) {
    assert.deepEqual(ui.getUiSuggestions(complete, [{ code: 'ALPHA1', name: 'Alpha One' }]), [], `${complete} must be submit-ready`);
  }
  assert.deepEqual(ui.getUiSuggestions('amount:7154', []), []);
});

test('Enter accepts an active value suggestion instead of submitting an incomplete recognized command', async () => {
  const source = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  const enterSelectionGuard = source.match(/if \(currentSuggestions\.length > 0 && ([^\n]+)\) \{/);
  assert.equal(enterSelectionGuard, null, 'Enter should accept any visible selected suggestion, including partial command values');
  assert.match(source, /if \(currentSuggestions\.length > 0\) \{[\s\S]*?chooseSuggestion\(currentSuggestions\[highlight\]/);
  assert.ok(source.indexOf('chooseSuggestion(currentSuggestions[highlight]') < source.indexOf('void submitSmartSearch()'),
    'suggestion acceptance must happen before Smart Search submission');
  assert.match(source, /if \(!isSuperadmin \|\| searchMode !== 'smart' \|\| loading \|\| composingRef\.current\) return/,
    'duplicate submissions and IME composition must not trigger Smart Search requests');
});

test('autocomplete keyboard contract preserves Tab, arrow navigation, ordinary scanner input, and Escape', async () => {
  const source = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  assert.match(source, /event\.key === 'Tab' && currentSuggestions\.length > 0 && isSuperadmin/);
  assert.match(source, /event\.key === 'ArrowDown' && currentSuggestions\.length > 0/);
  assert.match(source, /event\.key === 'ArrowUp' && currentSuggestions\.length > 0/);
  assert.match(source, /event\.key === 'Escape'[\s\S]*?setOpen\(false\)/);
  assert.match(source, /searchMode !== 'smart' && ordinaryHits\.length > 0/);
  assert.match(source, /searchMode === 'smart'\) \{[\s\S]*?void submitSmartSearch\(\)/);
  assert.match(source, /event\.nativeEvent\.isComposing \|\| composingRef\.current/);
});

test('autocomplete retains quoted clauses when completing investigation and status values', () => {
  assert.equal(ui.completeUiSuggestion('name:"Student Name" duplicate:b', 'duplicate:barcode'), 'name:"Student Name" duplicate:barcode');
  assert.equal(ui.completeUiSuggestion('name:"Student Name" status:comp', 'status:completed'), 'name:"Student Name" status:completed');
});

test('investigation results expand group members and open unique SS4 records', async () => {
  const source = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  assert.match(source, /global-search-investigation-group/);
  assert.match(source, /aria-expanded=\{expanded\}/);
  assert.match(source, /loadMoreGroup\(record\)/);
  assert.match(source, /setSelectedSmartRecord\(\{ type: 'student', id: student\.id \}\)/);
  assert.match(source, /setSelectedSmartRecord\(\{ type: 'sale', id: sale\.id \}\)/);
});

test('completion replaces only the current clause and keeps prior quoted filters', () => {
  assert.equal(ui.completeUiSuggestion('name:"Student Name" amo', 'amount:'), 'name:"Student Name" amount:');
  assert.equal(ui.completeUiSuggestion('name:"Student Name"\tamo', 'amount:'), 'name:"Student Name"\tamount:');
});

test('Smart Search request URL encodes Unicode and quotes with bounded pagination', () => {
  const url = ui.buildSmartSearchUrl('amount:7154±20 name:"A Student"', 2, 25);
  const parsed = new URL(url, 'https://bookshop.test');
  assert.equal(parsed.pathname, '/search/smart');
  assert.equal(parsed.searchParams.get('q'), 'amount:7154±20 name:"A Student"');
  assert.equal(parsed.searchParams.get('page'), '2');
  assert.equal(parsed.searchParams.get('limit'), '25');
});

test('LKR formatting preserves exact decimal digits without Number conversion', () => {
  assert.equal(ui.formatExactLkr('7154'), 'Rs 7,154.00');
  assert.equal(ui.formatExactLkr('9999999999.99'), 'Rs 9,999,999,999.99');
  assert.equal(ui.formatExactLkr('00125.5'), 'Rs 125.50');
});

test('sale dates are formatted in Asia/Colombo', () => {
  assert.equal(ui.formatColomboDate('2026-12-03T18:29:00.000Z'), 'Dec 3, 2026');
  assert.equal(ui.formatColomboDate('2026-12-03T18:30:00.000Z'), 'Dec 4, 2026');
});

test('global search separates ordinary and explicit Smart Search requests and clears private results', async () => {
  const source = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  assert.match(source, /if \(!value \|\| searchMode === 'smart'\)/);
  assert.match(source, /api\.get<SmartResults>\(buildSmartSearchUrl/);
  assert.match(source, /api\.get<OrdinaryResults>\(`\/search\?/);
  assert.match(source, /\[user\?\.id, user\?\.role\]/);
  assert.match(source, /smartController\.current\?\.abort\(\)/);
});

test('search palette preserves ordinary debounce and scanner Enter selection boundaries', async () => {
  const source = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  assert.match(source, /submitImmediately\.current \? 0 : 220/);
  assert.match(source, /ordinarySelected\) \{[\s\S]*?goToOrdinary\(ordinarySelected\)/);
  assert.match(source, /event\.nativeEvent\.isComposing \|\| composingRef\.current/);
  assert.match(source, /event\.key === 'Escape'[\s\S]*?setOpen\(false\)/);
  assert.match(source, /requestId !== ordinaryRequestId\.current/);
});

test('Smart Search results preserve all record IDs and open the read-only detail panel without company navigation', async () => {
  const source = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  assert.match(source, /key=\{`\$\{record\.type\}-\$\{record\.id\}`\}/);
  assert.match(source, /formatExactLkr\(record\.amounts\.grandTotal\)/);
  assert.match(source, /setSelectedSmartRecord\(\{ type: record\.type, id: record\.id \}\)/);
  assert.doesNotMatch(source, /navigate\(`\/sales\/\$\{record\.id\}`\)/);
  assert.match(source, /pagination\.hasMore/);
  assert.match(source, /records\.length\} loaded/);
  assert.doesNotMatch(source, /pagination\.total\}/);
});

test('ordinary roles never get Smart Search commands or call the Smart Search route', async () => {
  const source = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  assert.match(source, /if \(!isSuperadmin \|\| searchMode !== 'smart'/);
  assert.match(source, /if \(!isSuperadmin \|\| !open \|\| !suggestionEnabled\) return \[\]/);
  assert.match(source, /placeholder=\{isSuperadmin \? 'Search records or commands\.\.\.'/);
});

test('pagination authorization failures immediately clear privileged search and detail state', async () => {
  const source = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  assert.match(source, /function isAuthorizationFailure\(error: unknown\): boolean/);
  assert.match(source, /if \(isAuthorizationFailure\(error\)\) \{\s*setSmartResults\(null\);\s*setExpandedGroups\(new Set\(\)\);\s*setSelectedSmartRecord\(null\);\s*\}/);
  assert.equal((source.match(/if \(isAuthorizationFailure\(error\)\)/g) ?? []).length, 2,
    'both result pagination and group expansion must clear privileged state on 401/403');
});

test('palette styling is separate, token-based, responsive, light-theme, and reduced-motion aware', async () => {
  const css = await readFile(new URL('../src/components/GlobalSearch.css', import.meta.url), 'utf8');
  assert.match(css, /var\(--color-brand-primary\)/);
  assert.match(css, /var\(--shadow-overlay\)/);
  assert.match(css, /@media \(max-width: 639px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /:focus-visible/);
  assert.doesNotMatch(css, /prefers-color-scheme:\s*dark/);
});

test('backend authorization errors, ambiguous companies, unknown companies, and deferred commands get safe messages', async () => {
  const source = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  for (const phrase of ['session has expired', 'not authorized', 'not available yet', 'explicit company codes', 'could not be resolved']) {
    assert.ok(source.includes(phrase), `missing safe message: ${phrase}`);
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { detectSearchMode } from '../src/modules/search/smart-search-mode.js';
import { parseSmartSearch } from '../src/modules/search/smart-search-parser.js';

const superadmin = 'superadmin';
const parse = (query: string) => parseSmartSearch(query, superadmin);
const filter = (query: string) => {
  const result = parse(query);
  assert.equal(result.mode, 'smart', JSON.stringify(result.errors));
  return result.filters;
};
const invalid = (query: string, code: string) => {
  const result = parse(query);
  assert.equal(result.mode, 'invalid-smart', query);
  assert.ok(result.errors.some((error) => error.code === code), `${query}: ${JSON.stringify(result.errors)}`);
};

test('empty, ordinary, and explicitly recognized Smart Search modes are deterministic', () => {
  assert.equal(detectSearchMode('', superadmin), 'empty');
  for (const value of ['00125', '123456789', 'ABC-001', 'ABC:001', 'foo:bar']) {
    assert.equal(detectSearchMode(value, superadmin), 'ordinary', value);
  }
  assert.equal(detectSearchMode('amount:7154', superadmin), 'smart');
  assert.equal(detectSearchMode('AMOUNT:7154', superadmin), 'smart');
  assert.equal(detectSearchMode('amount:7154', 'admin'), 'ordinary');
  assert.equal(parseSmartSearch('amount:7154', 'viewer').filters.length, 0);
});

test('ordinary identifiers are not parsed or normalized', () => {
  for (const value of ['00125', '123456789', 'ABC-001', '001-ABC', 'X:Y']) {
    const result = parseSmartSearch(value, superadmin);
    assert.equal(result.mode, 'ordinary');
    assert.deepEqual(result.filters, []);
  }
});

test('financial exact values normalize decimal strings without floating point', () => {
  assert.deepEqual(filter('amount:7154')[0], { kind: 'amount', operator: 'exact', value: '7154.00' });
  assert.deepEqual(filter('amount:7154.50')[0], { kind: 'amount', operator: 'exact', value: '7154.50' });
  assert.deepEqual(filter('subtotal:000.1')[0], { kind: 'subtotal', operator: 'exact', value: '0.10' });
  assert.deepEqual(filter('packing:20')[0], { kind: 'packing', operator: 'exact', value: '20.00' });
  assert.deepEqual(filter('amount:7100-7200')[0], { kind: 'amount', operator: 'range', min: '7100.00', max: '7200.00' });
  assert.deepEqual(filter('subtotal:7100.25-7200.75')[0], { kind: 'subtotal', operator: 'range', min: '7100.25', max: '7200.75' });
});

test('approximate amount defaults to plus or minus 50.00 and accepts custom tolerance', () => {
  assert.deepEqual(filter('amount:~7154')[0], { kind: 'amount', operator: 'approx', value: '7154.00', tolerance: '50.00' });
  assert.deepEqual(filter('amount:7154±20.25')[0], { kind: 'amount', operator: 'approx', value: '7154.00', tolerance: '20.25' });
});

test('financial parser rejects negatives, excess precision, exponent, invalid values and overflow', () => {
  for (const value of ['-1', '1.001', '1e3', 'Infinity', 'NaN', '10000000000']) invalid(`amount:${value}`, 'INVALID_AMOUNT');
  invalid('amount:7200-7100', 'REVERSED_RANGE');
  invalid('amount:~20', 'APPROXIMATION_OUT_OF_RANGE');
  invalid('amount:9999999999.99±0.01', 'APPROXIMATION_OUT_OF_RANGE');
});

test('identifier exact values preserve leading zeroes, hyphens, and quoted barcode text', () => {
  assert.deepEqual(filter('barcode:00125')[0], { kind: 'barcode', operator: 'exact', value: '00125', quoted: false });
  assert.deepEqual(filter('barcode:"ABC-001"')[0], { kind: 'barcode', operator: 'exact', value: 'ABC-001', quoted: true });
  assert.deepEqual(filter('barcode:ABC-001')[0], { kind: 'barcode', operator: 'exact', value: 'ABC-001', quoted: false });
  assert.deepEqual(filter('student:00125')[0], { kind: 'student', operator: 'exact', value: '00125', quoted: false });
});

test('numeric identifier ranges are magnitude comparisons and preserve source bounds', () => {
  assert.deepEqual(filter('barcode:00100-00200')[0], { kind: 'barcode', operator: 'numericRange', min: '00100', max: '00200' });
  assert.deepEqual(filter('student:00100-00200')[0], { kind: 'student', operator: 'numericRange', min: '00100', max: '00200' });
  // Numerically equivalent stored identifiers remain separate records; both have magnitude 125.
  assert.deepEqual(filter('student:00125-00125')[0], { kind: 'student', operator: 'numericRange', min: '00125', max: '00125' });
  invalid('barcode:200-100', 'REVERSED_RANGE');
  assert.deepEqual(filter('barcode:ABC-001')[0], { kind: 'barcode', operator: 'exact', value: 'ABC-001', quoted: false });
});

test('company values support all, code/name values, multiple values, and reject conflicts', () => {
  assert.deepEqual(filter('company:all')[0], { kind: 'company', operator: 'all' });
  assert.deepEqual(filter('company:ALPHA1,ALPHA2')[0], { kind: 'company', operator: 'codesOrPartial', values: ['ALPHA1', 'ALPHA2'] });
  invalid('company:all,ALPHA1', 'COMPANY_ALL_CONFLICT');
  invalid('company:one,ONE', 'DUPLICATE_COMPANY_VALUE');
  invalid(`company:${Array.from({ length: 11 }, (_, i) => `C${i}`).join(',')}`, 'TOO_MANY_COMPANIES');
});

test('dates validate real Colombo calendar dates and produce exclusive end dates', () => {
  assert.deepEqual(filter('date:2026-12-03')[0], { kind: 'date', operator: 'day', start: '2026-12-03', endExclusive: '2026-12-04' });
  assert.deepEqual(filter('date:2026-12-01..2026-12-03')[0], { kind: 'date', operator: 'range', start: '2026-12-01', endInclusive: '2026-12-03', endExclusive: '2026-12-04' });
  invalid('date:2026-02-29', 'INVALID_DATE');
  invalid('date:2026-12-03..2026-12-01', 'REVERSED_RANGE');
});

test('sale commands validate statuses and exact original creator/sale selectors', () => {
  assert.deepEqual(filter('status:completed')[0], { kind: 'status', value: 'completed' });
  assert.deepEqual(filter('status:all')[0], { kind: 'status', value: 'all' });
  assert.deepEqual(filter('bill:SL-00125')[0], { kind: 'bill', operator: 'exact', value: 'SL-00125' });
  assert.deepEqual(filter('seller:username')[0], { kind: 'seller', operator: 'exact', value: 'username' });
  invalid('status:pending', 'INVALID_STATUS');
});

test('quoted names and command combinations form typed AND filters', () => {
  const result = parse('company:siriyo amount:7154 status:completed', superadmin);
  assert.equal(result.mode, 'smart');
  assert.equal(result.category, 'sales');
  assert.deepEqual(result.filters.map(({ kind }) => kind), ['company', 'amount', 'status']);
  assert.deepEqual(filter('name:"Student Name" company:alpha').map(({ kind }) => kind), ['name', 'company']);
  assert.deepEqual(filter('seller:username date:2026-12-03').map(({ kind }) => kind), ['seller', 'date']);
  assert.deepEqual(filter('company:ALPHA1,ALPHA2 status:void').map(({ kind }) => kind), ['company', 'status']);
});

test('quoted escapes are accepted and malformed or mixed input is rejected', () => {
  assert.deepEqual(filter('name:"A \\"quoted\\" Name"')[0], { kind: 'name', operator: 'contains', value: 'A "quoted" Name' });
  invalid('amount:1 name:"unfinished', 'MALFORMED_QUOTES');
  invalid('amount:1 extra', 'MIXED_PLAIN_TEXT');
  invalid('amount:', 'MISSING_VALUE');
  invalid('amount:"x"tail', 'TRAILING_QUOTED_TEXT');
});

test('unknown, repeated, too many, and excessive-length commands fail closed', () => {
  invalid('amount:1 unknown:x', 'UNKNOWN_COMMAND');
  invalid('amount:1 amount:2', 'REPEATED_COMMAND');
  invalid(Array.from({ length: 13 }, () => 'status:all').join(' '), 'TOO_MANY_COMMANDS');
  invalid('amount:1'.padEnd(513, ' '), 'INPUT_TOO_LONG');
  invalid(`barcode:${'B'.repeat(101)}`, 'VALUE_TOO_LONG');
});

test('investigations are typed and enforce the compatibility matrix', () => {
  assert.deepEqual(filter('company:siriyo duplicate:barcode').map(({ kind }) => kind), ['company', 'duplicate']);
  assert.deepEqual(filter('company:omega1 missing:sale').map(({ kind }) => kind), ['company', 'missing']);
  assert.deepEqual(filter('name:"Student Name" missing:barcode').map(({ kind }) => kind), ['name', 'missing']);
  for (const query of ['duplicate:barcode amount:1', 'duplicate:student status:void', 'missing:sale bill:SL-1', 'duplicate:barcode barcode:00125', 'duplicate:barcode missing:sale']) {
    invalid(query, query.includes('missing:sale') && query.includes('duplicate:barcode') ? 'INCOMPATIBLE_INVESTIGATIONS' : 'INCOMPATIBLE_FILTERS');
  }
});

test('SQL-like input remains inert typed data or fails validation; no query fragments are produced', () => {
  const injection = parse('name:"\'; DROP TABLE sales; --"');
  assert.equal(injection.mode, 'smart');
  assert.equal(injection.filters[0]?.kind, 'name');
  assert.equal(JSON.stringify(injection).includes('DROP TABLE'), true);
  assert.equal(JSON.stringify(injection).includes('SELECT'), false);
  invalid('amount:1;DROP', 'INVALID_AMOUNT');
  const quoted = parse('name:"SELECT * FROM sales"');
  assert.equal(quoted.mode, 'smart');
  assert.equal(JSON.stringify(quoted.filters).includes('SELECT * FROM sales'), true);
});

test('metadata is returned for future help and autocomplete without data access', () => {
  const result = parse('amount:1');
  assert.ok(result.commands.length >= 13);
  assert.ok(result.commands.find(({ key }) => key === 'amount')?.description);
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('header search presents invoice records only and opens existing bill details', async () => {
  const source = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  assert.match(source, /const flatHits: SaleHit\[\] = results\?\.sales \?\? \[\]/);
  assert.match(source, /navigate\(`\/sales\/\$\{hit\.id\}`\)/);
  assert.match(source, /No invoices found\./);
  assert.match(source, /Student number or barcode/);
  assert.doesNotMatch(source, /navigate\(`\/students/);
  assert.doesNotMatch(source, /interface StudentHit/);
  assert.doesNotMatch(source, /results\.students/);
});

test('invoice suggestions show identifier labels and never render student names', async () => {
  const source = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  const suggestion = source.slice(source.indexOf('function renderSale('), source.indexOf('\n  return (', source.indexOf('function renderSale(')));
  assert.match(suggestion, /Student No:/);
  assert.match(suggestion, /sale\.student\.studentNumber/);
  assert.match(suggestion, /Barcode:/);
  assert.match(suggestion, /sale\.student\.barcode \|\| '—'/);
  assert.match(suggestion, /sale\.saleNumber/);
  assert.match(suggestion, /sale\.createdAt/);
  assert.match(suggestion, /sale\.status/);
  assert.match(suggestion, /sale\.grandTotal/);
  assert.doesNotMatch(source, /getStudentDisplayName|sale\.student\.fullName/);
});

test('search remains debounced, bounded, and ignores stale responses', async () => {
  const source = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  assert.match(source, /limit:\s*isViewer\s*\?\s*'10'\s*:\s*'8'/);
  assert.match(source, /submitImmediatelyRef\.current\s*\?\s*0\s*:\s*220\)/);
  assert.match(source, /requestId !== requestIdRef\.current/);
  assert.match(source, /clearTimeout\(timer\)/);
  assert.match(source, /params\.set\('companyId', active\.id\)/);
});

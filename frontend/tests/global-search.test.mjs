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

test('search remains debounced, bounded, and ignores stale responses', async () => {
  const source = await readFile(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  assert.match(source, /limit:\s*'8'/);
  assert.match(source, /}, 220\)/);
  assert.match(source, /requestId !== requestIdRef\.current/);
  assert.match(source, /clearTimeout\(timer\)/);
  assert.match(source, /params\.set\('companyId', active\.id\)/);
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('Users page explains blocked deletion and offers safe deactivation', async () => {
  const page = await readFile(new URL('../src/pages/UsersPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /historical business or audit records/);
  assert.match(page, /Deactivate instead/);
  assert.match(page, /toast\.error\(message\)/);
  assert.match(page, /role="alert"/);
  assert.match(page, /User deactivated\. Historical records were preserved\./);
});

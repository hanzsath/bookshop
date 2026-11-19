import test from 'node:test';
import assert from 'node:assert/strict';
import { selectStudentLookupMatch } from '../src/lib/student-lookup.ts';

const matches = [
  { id: 'student-1', studentNumber: '1', fullName: 'Alex One', barcode: 'BC100' },
  { id: 'student-2', studentNumber: '2', fullName: 'Alex Two', barcode: 'BC100' },
];

test('reused barcode results remain distinct and selection resolves by student ID', () => {
  assert.equal(matches.length, 2);
  assert.equal(matches[0].barcode, matches[1].barcode);
  assert.equal(selectStudentLookupMatch(matches, 'student-2'), matches[1]);
});

test('student lookup does not fall back to an arbitrary match', () => {
  assert.equal(selectStudentLookupMatch(matches, 'missing-student'), null);
});

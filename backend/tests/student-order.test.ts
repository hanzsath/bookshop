import assert from 'node:assert/strict';
import test from 'node:test';
import { compareStudentNumbers, studentPageOrderQuery } from '../src/modules/students/student-order.js';

test('natural ascending order handles numbers beyond JavaScript safe integer limits', () => {
  const values = ['20', '10', '2', '1', '11', '3', '100', '1000'];
  assert.deepEqual(values.sort(compareStudentNumbers), ['1', '2', '3', '10', '11', '20', '100', '1000']);
});

test('leading-zero numeric IDs retain their original text and sort numerically with deterministic ties', () => {
  const values = ['010', '002', '10', '001', '2'];
  assert.deepEqual(values.sort(compareStudentNumbers), ['001', '002', '2', '010', '10']);
});

test('numeric IDs precede mixed identifiers, which use deterministic lexical order', () => {
  const values = ['B2', '12A', 'A1', '2', '10', '1-A'];
  assert.deepEqual(values.sort(compareStudentNumbers), ['2', '10', '1-A', '12A', 'A1', 'B2']);
});

test('student query sorts and filters globally before applying page limit and offset', () => {
  const query = studentPageOrderQuery({
    companyId: 'company-id',
    q: ' 10 ',
    includeInactive: false,
    limit: 25,
    offset: 50,
  });
  assert.match(query.sql, /st\.company_id/);
  assert.match(query.sql, /st\.is_active = TRUE/);
  assert.match(query.sql, /st\.student_number::numeric/);
  assert.match(query.sql, /st\.student_number COLLATE "C"/);
  assert.match(query.sql, /st\.id ASC/);
  assert.match(query.sql, /POSITION\(LOWER\(/);
  assert.match(query.sql, /LIMIT/);
  assert.match(query.sql, /OFFSET/);
  assert.deepEqual(query.values, ['company-id', ' 10 ', ' 10 ', ' 10 ', 25, 50]);
});

test('includeInactive changes only the status filter and keeps company scoping', () => {
  const query = studentPageOrderQuery({ companyId: 'company-id', includeInactive: true, limit: 20, offset: 0 });
  assert.match(query.sql, /st\.company_id/);
  assert.doesNotMatch(query.sql, /st\.is_active/);
  assert.deepEqual(query.values, ['company-id', 20, 0]);
});

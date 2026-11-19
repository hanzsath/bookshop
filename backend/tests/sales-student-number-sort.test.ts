import assert from 'node:assert/strict';
import test from 'node:test';
import { compareStudentNumbers, saleRecordOrderQuery } from '../src/modules/sales/sale-record-order.js';

test('student numbers sort numerically, including values beyond JavaScript safe integers', () => {
  const values = ['20', '10', '2', '1', '11', '3'];
  assert.deepEqual(values.sort(compareStudentNumbers), ['1', '2', '3', '10', '11', '20']);
});

test('equal student numbers compare equal so date and sale ID can provide stable tie-breaks', () => {
  assert.equal(compareStudentNumbers('007', '7'), 0);
});

test('nonnumeric numbers use lexical order after numeric values; missing values sort last', () => {
  const values = [undefined, 'B2', null, '12A', '2', 'A1', '10'];
  assert.deepEqual(values.sort(compareStudentNumbers), ['2', '10', '12A', 'A1', 'B2', null, undefined]);
});

test('backend order query applies company, student, status, and pagination before loading records', () => {
  const query = saleRecordOrderQuery({
    companyId: 'company-id',
    studentId: 'student-id',
    status: 'completed',
    limit: 20,
    offset: 40,
  });

  assert.match(query.sql, /s\.company_id/);
  assert.match(query.sql, /s\.student_id/);
  assert.match(query.sql, /s\.status/);
  assert.match(query.sql, /st\.student_number::numeric/);
  assert.match(query.sql, /st\.student_number COLLATE "C"/);
  assert.match(query.sql, /s\.created_at ASC/);
  assert.match(query.sql, /s\.id ASC/);
  assert.match(query.sql, /LIMIT/);
  assert.match(query.sql, /OFFSET/);
  assert.deepEqual(query.values, ['company-id', 'student-id', 'student-id', 'completed', 'completed', 20, 40]);
});

test('all status query keeps company filter and pagination', () => {
  const query = saleRecordOrderQuery({ companyId: 'company-id', status: 'all', limit: 50, offset: 0 });
  assert.match(query.sql, /s\.company_id/);
  assert.match(query.sql, /LIMIT/);
  assert.deepEqual(query.values, ['company-id', null, null, 'all', 'all', 50, 0]);
});

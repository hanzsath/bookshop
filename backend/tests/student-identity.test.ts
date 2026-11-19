import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { findStudentNumberConflict } from '../src/modules/students/student-identity.js';
import { SaleStudentSchema } from '../src/modules/sales/sale-student-schema.js';

const students = [
  { id: 'a-1', companyId: 'company-a', studentNumber: '1', barcode: 'BC100' },
  { id: 'a-2', companyId: 'company-a', studentNumber: '2', barcode: 'BC100' },
  { id: 'b-1', companyId: 'company-b', studentNumber: '1', barcode: 'BC100' },
];

function lookup(records = students) {
  const queries: unknown[] = [];
  return {
    queries,
    student: {
      async findFirst({ where }: { where: { companyId: string; studentNumber: string; NOT?: { id: string } } }) {
        queries.push({ where });
        const found = records.find((student) =>
          student.companyId === where.companyId &&
          student.studentNumber === where.studentNumber &&
          student.id !== where.NOT?.id,
        ) ?? null;
        return found ? { id: found.id } : null;
      },
    },
  };
}

test('duplicate student number is rejected within the same company', async () => {
  assert.deepEqual(await findStudentNumberConflict(lookup(), {
    companyId: 'company-a', studentNumber: '1',
  }), { id: 'a-1' });
});

test('the same student number is allowed in a different company', async () => {
  assert.equal(await findStudentNumberConflict(lookup(students.filter((student) => student.companyId === 'company-a')), {
    companyId: 'company-b', studentNumber: '1',
  }), null);
});

test('barcode reuse does not create a student identity conflict', async () => {
  const store = lookup();
  assert.equal(await findStudentNumberConflict(store, {
    companyId: 'company-a', studentNumber: '3',
  }), null);
  assert.deepEqual(store.queries[0], {
    where: { companyId: 'company-a', studentNumber: '3' },
  });
  assert.equal(JSON.stringify(store.queries[0]).includes('barcode'), false);
});

test('student edits ignore their own number but still detect another student conflict', async () => {
  assert.equal(await findStudentNumberConflict(lookup(), {
    companyId: 'company-a', studentNumber: '1', excludeStudentId: 'a-1',
  }), null);
  assert.deepEqual(await findStudentNumberConflict(lookup(), {
    companyId: 'company-a', studentNumber: '2', excludeStudentId: 'a-1',
  }), { id: 'a-2' });
});

test('Prisma and forward migration retain student number uniqueness and remove barcode uniqueness', async () => {
  const schema = await readFile(new URL('../prisma/schema.prisma', import.meta.url), 'utf8');
  const migration = await readFile(
    new URL('../prisma/migrations/20261119120000_allow_duplicate_student_barcodes/migration.sql', import.meta.url),
    'utf8',
  );

  assert.match(schema, /@@unique\(\[companyId, studentNumber\]\)/);
  assert.doesNotMatch(schema, /@@unique\(\[companyId, barcode\]/);
  assert.match(migration, /DROP CONSTRAINT uq_student_barcode_per_company/);
  assert.doesNotMatch(migration, /DROP CONSTRAINT[^;]*student_number/i);
});

test('New Sale accepts a reused barcode and preserves explicit existing-student IDs', () => {
  const newStudent = SaleStudentSchema.safeParse({
    mode: 'new', studentNumber: '3', barcode: 'BC100',
  });
  assert.equal(newStudent.success, true);
  assert.deepEqual(SaleStudentSchema.parse({
    mode: 'existing', studentId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  }), {
    mode: 'existing', studentId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  });
});

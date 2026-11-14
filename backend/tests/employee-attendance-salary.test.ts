import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EmployeeCreateSchema,
  EmployeeUpdateSchema,
  normalizeNic,
} from '../src/modules/employees/employee-rules.js';
import {
  AttendanceStatusSchema,
  summarizeAttendance,
} from '../src/modules/attendance/attendance-rules.js';
import {
  calculateSalaryCents,
  SalaryStatusSchema,
  SalaryUpsertSchema,
} from '../src/modules/salaries/salary-rules.js';

test('employee NIC accepts Sri Lankan legacy and new formats and normalizes case', () => {
  assert.equal(EmployeeCreateSchema.safeParse({
    employeeNumber: 'EMP-1',
    fullName: 'Test Employee',
    nic: '901234567v',
  }).success, true);
  assert.equal(EmployeeUpdateSchema.safeParse({ nic: '199012345678' }).success, true);
  assert.equal(EmployeeUpdateSchema.safeParse({ nic: '12345V' }).success, false);
  assert.equal(normalizeNic(' 901234567v '), '901234567V');
  assert.equal(normalizeNic('  '), null);
});

test('employee email remains optional and validates supplied addresses', () => {
  const required = { employeeNumber: 'EMP-1', fullName: 'Test Employee' };
  assert.equal(EmployeeCreateSchema.safeParse(required).success, true);
  assert.equal(EmployeeCreateSchema.safeParse({ ...required, email: '' }).success, true);
  assert.equal(EmployeeCreateSchema.safeParse({ ...required, email: 'staff@example.com' }).success, true);
  assert.equal(EmployeeCreateSchema.safeParse({ ...required, email: 'not-an-email' }).success, false);
});

test('attendance accepts all four statuses and summarizes garment days', () => {
  for (const status of ['FULL_DAY', 'HALF_DAY', 'GARMENT_DAY', 'ABSENT']) {
    assert.equal(AttendanceStatusSchema.safeParse(status).success, true);
  }
  assert.equal(AttendanceStatusSchema.safeParse('HOLIDAY').success, false);

  assert.deepEqual(
    summarizeAttendance([
      { status: 'FULL_DAY' },
      { status: 'HALF_DAY' },
      { status: 'GARMENT_DAY' },
      { status: 'ABSENT' },
    ], 31),
    {
      fullDays: 1,
      halfDays: 1,
      garmentDays: 1,
      absentDays: 1,
      recordedDays: 4,
      unrecordedDays: 27,
    },
  );
});

test('salary calculation includes garment-day pay and handles zero garment days', () => {
  const base = {
    fullDays: 20,
    halfDays: 2,
    garmentDays: 4,
    fullDayRate: 1500,
    halfDayRate: 750,
    garmentDayRate: 1000,
    bonus: 2000,
  };
  assert.equal(calculateSalaryCents(base), 3_750_000);
  assert.equal(calculateSalaryCents({ ...base, garmentDays: 0 }), 3_350_000);
});

test('salary calculation and validation allow zero attendance days', () => {
  assert.equal(calculateSalaryCents({
    fullDays: 0,
    halfDays: 0,
    garmentDays: 0,
    fullDayRate: 0,
    halfDayRate: 0,
    garmentDayRate: 0,
    bonus: 0,
  }), 0);

  assert.equal(SalaryUpsertSchema.safeParse({
    employeeId: '00000000-0000-4000-8000-000000000001',
    salaryPeriod: '2026-11',
    fullDays: 0,
    halfDays: 0,
    garmentDays: 0,
    fullDayRate: 0,
    halfDayRate: 0,
    garmentDayRate: 0,
    bonus: 0,
  }).success, true);
});

test('salary day count is limited to 31 and rates retain two-decimal precision', () => {
  const entry = {
    employeeId: '00000000-0000-4000-8000-000000000001',
    salaryPeriod: '2026-11',
    fullDays: 20,
    halfDays: 2,
    garmentDays: 4,
    fullDayRate: '1500.00',
    halfDayRate: '750.00',
    garmentDayRate: '1000.00',
    bonus: '2000.00',
  };
  assert.equal(SalaryUpsertSchema.safeParse(entry).success, true);
  assert.equal(SalaryUpsertSchema.safeParse({ ...entry, garmentDays: 10 }).success, false);
  assert.equal(SalaryUpsertSchema.safeParse({ ...entry, garmentDayRate: '10.001' }).success, false);
});

test('existing salary payment statuses remain valid', () => {
  for (const status of ['unpaid', 'paid', 'cancelled']) {
    assert.equal(SalaryStatusSchema.safeParse(status).success, true);
  }
});

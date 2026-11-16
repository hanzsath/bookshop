import test from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import {
  DASHBOARD_RECENT_SALE_SELECT,
  toDashboardRecentSale,
} from '../src/modules/dashboard/summary-response.js';

test('dashboard recent-sale query selects identifiers and sale summary fields only', () => {
  assert.deepEqual(DASHBOARD_RECENT_SALE_SELECT, {
    id: true,
    saleNumber: true,
    grandTotal: true,
    createdAt: true,
    student: {
      select: {
        studentNumber: true,
        barcode: true,
      },
    },
  });
});

test('dashboard recent-sale response contains student identifiers but no personal details', () => {
  const response = toDashboardRecentSale({
    id: 'sale-id',
    saleNumber: 'S-001',
    grandTotal: new Prisma.Decimal('125.50'),
    createdAt: new Date('2026-11-16T01:00:00.000Z'),
    student: {
      studentNumber: 'ST00125',
      barcode: '1000125001',
    },
  });

  assert.deepEqual(response, {
    id: 'sale-id',
    saleNumber: 'S-001',
    grandTotal: 125.5,
    createdAt: '2026-11-16T01:00:00.000Z',
    student: {
      studentNumber: 'ST00125',
      barcode: '1000125001',
    },
  });
  assert.equal('fullName' in response.student, false);
  assert.equal('phone' in response.student, false);
  assert.equal('email' in response.student, false);
  assert.equal('address' in response.student, false);
});

test('dashboard recent-sale response preserves a missing barcode as null', () => {
  const response = toDashboardRecentSale({
    id: 'sale-id',
    saleNumber: 'S-002',
    grandTotal: new Prisma.Decimal('0.00'),
    createdAt: new Date('2026-11-16T01:00:00.000Z'),
    student: {
      studentNumber: 'ST00126',
      barcode: null,
    },
  });

  assert.equal(response.student.barcode, null);
});
